// Port Meridian v9 — browser client.
// The city generator, vehicle physics and the whole game simulation live in
// packages/shared and are identical to what the server runs. Offline, this tab
// hosts that simulation itself; online, it predicts your own movement with the
// same physics and reconciles against the server's acknowledged input sequence.
import * as W from '@port-meridian/shared/world';
import {
  stepPlayer, collidePair, pushFootOutOfVehicles, vehAxes, vehBaseRaw, initVehicleZ, restoreVehicleState, applyCrash,
  CMD_MAX_DT, WORLD_TO_METERS, KMH_PER_WORLD_SPEED, NEUTRAL_CMD
} from '@port-meridian/shared/physics';
import { createSim, createPlayerState, CLOCK_START, CLOCK_RATE, PAINT_SHOP, WHEEL_STYLES, EMOTES, TYPE_PRICE, GARAGE_LIMIT } from '@port-meridian/shared/sim';
import { VF, PF } from '@port-meridian/shared/protocol';
import { GAME_VERSION, dailySeed, normalizeCitySeed, hashSeed as sharedHashSeed } from '@port-meridian/shared';
import { createNetClient, httpEndpoint } from './net.js';
import { createRadioController, RADIO_STATIONS } from './audio/radio.js';
import { createSfx } from './audio/sfx.js';
import { createGLBackend } from './gl-renderer.js';
import { buildMaterials } from './textures.js';

(() => {
'use strict';
const {
  WORLD, CITY_SCALE, clamp, dist, smooth01, angleWrap, hash3, inRect, rgbaColor, shade, rngFactory,
  buildings, trees, vehicles, peds, lamps, roadPaths, roadPieces, parks, airport, civic, yard, dtBox, RUNWAYS,
  MECHANICS, RAMPS, RACES, TYPES, terrainHeight, riverShoreX, groundZ, surfZ, surfaceOffset, rampHeight,
  physGround, bgrid, BGRID, hkey, districtAt, vehicleById, randomSeedName, sampleRoad
} = W;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const mini = document.getElementById('minimap');
const mctx = mini.getContext('2d');
const $ = id => document.getElementById(id);
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgbStr = c => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
const rnd = Math.random;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } }
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ===========================================================================
// CONSTANTS & SESSION STATE
// ===========================================================================
const PROJECTION_NEAR = 10;
const DRAW_FAR = 8800;
let cw = innerWidth, ch = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
let last = 0, paused = false, gameStarted = false, elapsed = 0, toastTimer = 0, frameNo = 0;
let timeScale = 1, slowmoT = 0, slowmoCool = 0, fovKick = 0;
let keys = Object.create(null);
const touchAxis = { x: 0, y: 0 };

let mode = 'offline';          // 'offline' (this tab hosts the sim) | 'online' (server-authoritative)
let sim = null;                // offline host
let me = createPlayerState({ id: 'local' });
let status = { cash: 0, stats: {}, garage: [] };
let myPid = null;
const roster = new Map();      // pid → {name, color}
const remotePlayers = new Map();
let publicActs = [];
const pings = [], chatLog = [], bubbles = new Map();
let serverTimeOffset = null, serverClock = null, offlineProfileT = 0;
let currentVehicle = null, riding = false;
const syncRefs = () => { currentVehicle = me.vehicle; riding = !!me.riding; };
const towTruck = () => status.tow ? vehicleById.get(status.tow.truck) : null;
const viewVeh = () => currentVehicle || (riding ? towTruck() : null);
let viewPitch = .06, lookYaw = 0, lookIdle = 9, footLookYaw = 0, footLookTouched = false, fovScale = 1, shake = 0, footBobTime = 0, cameraMode = 'third';
let menuOpen = null, chatOpen = false;
const playerToken = (() => { let t = store.get('pm.token.v9', null); if (!/^[a-f0-9]{32}$/.test(t || '')) { const a = new Uint8Array(16); crypto.getRandomValues(a); t = [...a].map(b => b.toString(16).padStart(2, '0')).join(''); store.set('pm.token.v9', t); } return t; })();

// ===========================================================================
// LOCAL AVATAR (third-person figure for the player on foot)
// ===========================================================================
const localAvatar = { x: 0, y: 0, a: 0, phase: 0, panic: 0, speed: 0, ri: 2718,
  shirt: '#397d88', pants: '#27333d', skin: '#c99a76', hair: '#29231f', shoe: '#24282b', sleeve: true, longHair: false, scale: 1.02, build: 1.02 };
function updateLocalAvatar(dt) {
  localAvatar.x = me.x + predOffset.x; localAvatar.y = me.y + predOffset.y; localAvatar.a = me.a;
  localAvatar.speed = Math.hypot(me.vx, me.vy); localAvatar.phase += dt * localAvatar.speed * .42; localAvatar.panic = 0;
}

// ===========================================================================
// INPUT → COMMANDS
// ===========================================================================
let cmdSeq = 0;
const pendingCmds = [];
const predOffset = { x: 0, y: 0 };
let lastTp = -1;
const inputBlocked = () => paused || chatOpen || !!menuOpen || !gameStarted;
function readInput() {
  if (inputBlocked()) return { ...NEUTRAL_CMD, h: currentVehicle ? currentVehicle.a : footLookYaw, hb: !!currentVehicle };
  return {
    f: clamp((keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) - touchAxis.y + pad.f, -1, 1),
    s: clamp((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + touchAxis.x + pad.s, -1, 1),
    h: currentVehicle ? currentVehicle.a : footLookYaw,
    run: !!keys.ShiftLeft || pad.run, hb: !!keys.Space || pad.hb, dn: !!(keys.KeyX || keys.ControlLeft) || pad.dn
  };
}
function makeCmds(dt, input) {
  const out = []; let rem = dt;
  while (rem > 1e-4) { const d = Math.min(rem, CMD_MAX_DT); rem -= d; out.push({ q: ++cmdSeq, dt: Math.round(d * 1e5) / 1e5, ...input }); }
  return out;
}

// ===========================================================================
// OFFLINE HOST
// ===========================================================================
function offlineEmit(target, msg) {
  if (target === '*' || target === 'local') return onServerMessage(msg);
  if (target && target.near) { const q = viewVeh() || me, n = target.near; if (Math.abs(q.x - n.x) < n.r && Math.abs(q.y - n.y) < n.r) onServerMessage(msg); }
}
function offlineRecords(seed) { return new Map(Object.entries(store.get(`pm.records.v9.${seed}`, {}))); }
function startOfflineSim() {
  const prof = store.get('pm.profile.v9', null);
  const seed = W.worldSeed();
  sim = createSim({
    emit: offlineEmit, offline: true, records: offlineRecords(seed),
    onScore: s => {
      const boards = store.get(`pm.scores.v9.${seed}`, {}), list = boards[s.board] || [];
      const mine = list.find(e => e.name === s.name);
      if (!mine) list.push({ name: s.name, value: s.value, better: s.better });
      else if (s.better === 'max' ? s.value > mine.value : s.value < mine.value) mine.value = s.value;
      list.sort((a, b) => s.better === 'max' ? b.value - a.value : a.value - b.value); boards[s.board] = list.slice(0, 5);
      store.set(`pm.scores.v9.${seed}`, boards);
      store.set(`pm.records.v9.${seed}`, Object.fromEntries(sim.records));
    }
  });
  me = sim.addPlayer({ id: 'local', name: $('playerName').value || 'Driver', profile: prof });
  footLookYaw = me.a; status = sim.statusFor('local');
}
function saveOfflineProfile() {
  if (mode !== 'offline' || !sim) return;
  store.set('pm.profile.v9', { cash: me.cash, garage: me.garage, stats: me.stats });
}
function stepOffline(dt) {
  const sdt = dt * timeScale;
  sim.queueCmds('local', makeCmds(sdt, readInput()));
  sim.tick(sdt);
  status = sim.statusFor('local');
  offlineProfileT -= dt; if (offlineProfileT <= 0) { offlineProfileT = 5; saveOfflineProfile(); }
}

// ===========================================================================
// ONLINE: PREDICTION, RECONCILIATION, REPLICATION
// ===========================================================================
const net = createNetClient({
  onStatus: (message, online) => {
    $('netStatus').textContent = message;
    const b = $('networkBadge'); b.textContent = online ? 'ONLINE' : 'OFFLINE'; b.classList.toggle('online', !!online);
  },
  onSnapshot: snap => onSnapshot(snap),
  onMessage: m => onServerMessage(m),
  onPump: () => {
    // Paused or on a menu: keep the server fed with braking commands on a fixed 30 Hz clock.
    if (mode !== 'online' || !gameStarted || !(paused || document.hidden)) return;
    for (const c of makeCmds(1 / 30, { ...NEUTRAL_CMD, h: me.a, hb: true })) { stepPlayer(me, c, c.dt, silentHooks); pendingCmds.push(c); net.queueCmd(c); }
  },
  onClose: () => { if (mode === 'online') leaveOnline('Disconnected from the server — back to your local city.'); }
});
const silentHooks = {};
const predHooks = {
  crash: (v, p) => onFx({ k: 'crash', p, id: v.id }),
  blocked: v => onFx({ k: 'blocked', plane: v.type === 'plane' }),
  dead: () => onFx({ k: 'dead' }),
  land: (v, info) => onFx({ k: 'land', ...info, id: v.id })
};
const serverNow = () => performance.now() / 1000 + (serverTimeOffset || 0);
function stepOnline(dt) {
  for (const c of makeCmds(dt, readInput())) {
    stepPlayer(me, c, c.dt, predHooks); predictCollisions(); pendingCmds.push(c); net.queueCmd(c);
  }
  if (pendingCmds.length > 300) pendingCmds.splice(0, pendingCmds.length - 300);
}
let predCrashCool = 0;
function predictCollisions() {
  const a = me.vehicle;
  if (!a) { pushFootOutOfVehicles(me, vehicles.filter(v => !v.hidden)); return; }
  if (a.type === 'plane' && a.alt > 20) return;
  for (const o of vehicles) {
    if (o === a || o.hidden || o.alt > 20 || o.towed) continue;
    if (Math.abs(o.x - a.x) > 140 || Math.abs(o.y - a.y) > 140) continue;
    if (Math.abs((a.z ?? 0) - (o.z ?? 0)) > 14) continue;
    const rel = collidePair(a, o, true);
    if (rel > 45 && predCrashCool <= 0) { predCrashCool = .4; onFx({ k: 'crash', p: rel, id: a.id }); }
  }
}
function onSnapshot(s) {
  const now = performance.now() / 1000, off = s.time - now;
  serverTimeOffset = serverTimeOffset === null ? off : (off < serverTimeOffset ? serverTimeOffset + (off - serverTimeOffset) * .5 : serverTimeOffset + (off - serverTimeOffset) * .05);
  serverClock = s.clock;
  for (const r of s.players) {
    if (r.id === myPid) continue;
    let p = remotePlayers.get(r.id);
    if (!p) {
      const info = roster.get(r.id) || { name: 'Driver', color: '#55d7d6' };
      p = { id: r.id, name: info.name, x: r.x, y: r.y, a: r.a, tx: r.x, ty: r.y, ta: r.a, phase: 0, panic: 0, speed: 0,
        shirt: info.color, pants: '#202c35', skin: ['#c99a76', '#8d5f3f', '#e7c28a', '#6b4430'][r.id % 4], hair: '#29231f', shoe: '#24282b', sleeve: true, longHair: r.id % 3 === 0, scale: 1.02, build: 1, ri: r.id * 97 };
      remotePlayers.set(r.id, p);
    }
    p.tx = r.x; p.ty = r.y; p.ta = r.a; p.vehicleId = r.vehicleId; p.riding = r.riding; p.speed = r.speed; p.seen = now;
  }
  for (const [id, p] of remotePlayers) if (now - p.seen > 3) remotePlayers.delete(id);
  for (const r of s.vehicles) applyVehicleRecord(r, s.time);
  for (const r of s.peds) {
    const p = peds[r.id]; if (!p) continue;
    const n = p.net || (p.net = {});
    if (n.t === undefined || Math.hypot(r.x - p.x, r.y - p.y) > 300) { p.x = r.x; p.y = r.y; p.a = r.a; }
    n.x = r.x; n.y = r.y; n.a = r.a; n.t = s.time;
    p.hidden = !!(r.flags & PF.HIDDEN); p.panic = r.flags & PF.PANIC ? 1 : 0; p.fare = !!(r.flags & PF.FARE); p.down = r.flags & PF.DOWN ? 1 : 0;
  }
  reconcileSelf(s);
  netStats.snaps++; netStats.bytes += s.bytes;
}
function applyVehicleRecord(r, t) {
  const v = vehicleById.get(r.id); if (!v) return;
  v.hidden = false;
  v.occupied = !!(r.flags & VF.OCCUPIED); v.service = !!(r.flags & VF.SERVICE); v.towed = !!(r.flags & VF.TOWED); v.pursuit = !!(r.flags & VF.PURSUIT);
  v.derby = !!(r.flags & VF.DERBY); v.handbrake = !!(r.flags & VF.HANDBRAKE); v.owned = !!(r.flags & VF.OWNED);
  if (v.predicted) return;
  const n = v.net || (v.net = {});
  const jump = n.t === undefined || n.reset !== r.reset || Math.hypot(r.x - v.x, r.y - v.y) > 600;
  Object.assign(n, { t, x: r.x, y: r.y, a: r.a, speed: r.speed, z: r.z, pitch: r.pitch, roll: r.roll, air: !!(r.flags & VF.AIR), reset: r.reset });
  v.damage = r.damage;
  if (jump) {
    v.x = r.x; v.y = r.y; v.a = r.a; v.pitch = r.pitch; v.roll = r.roll; v.speed = r.speed;
    if (v.type === 'plane') v.alt = r.z; else { v.z = r.z; v.surf = surfaceOffset(r.x, r.y); }
    v.skidL = v.skidR = null;
  }
}
// Remote vehicles are dead-reckoned to the present (so traffic you hit is where you see it).
function updateRemoteVehicles(dt) {
  const tNow = serverNow(), k = 1 - Math.exp(-dt * 14);
  for (const v of vehicles) {
    if (v.predicted || !v.net || v.hidden) continue;
    const n = v.net;
    if (tNow - n.t > 2.5) { v.hidden = true; continue; }
    const lead = clamp(tNow - n.t, 0, .25), tx = n.x + Math.cos(n.a) * n.speed * lead, ty = n.y + Math.sin(n.a) * n.speed * lead;
    v.x += (tx - v.x) * k; v.y += (ty - v.y) * k; v.a = angleWrap(v.a + angleWrap(n.a - v.a) * k);
    v.speed = n.speed; v.vx = Math.cos(v.a) * v.speed; v.vy = Math.sin(v.a) * v.speed; v.air = n.air;
    if (v.type === 'plane') v.alt += (n.z - (v.alt || 0)) * k;
    else {
      v.z = v.z === undefined ? n.z : v.z + (n.z - v.z) * k;
      const so = surfaceOffset(v.x, v.y); v.surf = v.surf === undefined ? so : v.surf + (so - v.surf) * k;
      v.pitch = (v.pitch || 0) + (n.pitch - (v.pitch || 0)) * k; v.roll = (v.roll || 0) + (n.roll - (v.roll || 0)) * k;
    }
  }
  for (const p of peds) {
    const n = p.net; if (!n) continue;
    if (tNow - n.t > 2.5) { p.hidden = true; continue; }
    const ox = p.x, oy = p.y;
    p.x += (n.x - p.x) * k; p.y += (n.y - p.y) * k; p.a = angleWrap(p.a + angleWrap(n.a - p.a) * k);
    const sp = Math.hypot(p.x - ox, p.y - oy) / Math.max(dt, 1e-3); p.speedEst = (p.speedEst || 0) * .9 + sp * .1;
    p.phase += dt * p.speedEst * .42;
  }
  const kp = 1 - Math.exp(-dt * 13);
  for (const p of remotePlayers.values()) {
    p.x += (p.tx - p.x) * kp; p.y += (p.ty - p.y) * kp; p.a = angleWrap(p.a + angleWrap(p.ta - p.a) * kp);
    p.phase += dt * Math.max(2, Math.min(30, p.speed)) * .34;
  }
}
function reconcileSelf(s) {
  while (pendingCmds.length && pendingCmds[0].q <= s.ack) pendingCmds.shift();
  const S = s.self;
  let hard = S.tp !== lastTp; lastTp = S.tp;
  const sv = S.vehicleId !== null ? vehicleById.get(S.vehicleId) || null : null, prev = me.vehicle;
  if (sv !== prev) {
    if (prev) { prev.predicted = false; prev.driver = null; prev.net = null; }
    if (sv) {
      sv.predicted = true; sv.driver = myPid; sv.hidden = false;
      if (sv.z === undefined) initVehicleZ(sv);
      lookYaw = angleWrap(footLookYaw - (S.vehicle ? S.vehicle.a : sv.a)); lookIdle = 0;
    } else if (prev) { footLookYaw = angleWrap(prev.a + lookYaw); footLookTouched = false; lookYaw = 0; lookIdle = 9; }
    me.vehicle = sv; hard = true;
  }
  const v = me.vehicle, bx = v ? v.x : me.x, by = v ? v.y : me.y;
  me.x = S.x; me.y = S.y; me.a = S.a; me.vx = S.vx; me.vy = S.vy; me.riding = S.riding; me.frozen = S.frozen;
  if (v && S.vehicle) restoreVehicleState(v, S.vehicle);
  for (const c of pendingCmds) stepPlayer(me, c, c.dt, silentHooks);
  const ax = v ? v.x : me.x, ay = v ? v.y : me.y, err = Math.hypot(bx - ax, by - ay);
  netStats.err = netStats.err * .9 + err * .1;
  if (!hard && err < 300) { predOffset.x += bx - ax; predOffset.y += by - ay; }
  else { predOffset.x = predOffset.y = 0; if (hard) snapCamera(); }
  syncRefs();
}
const netStats = { snaps: 0, bytes: 0, err: 0, kbps: 0, t: 0 };
function ensureVehicle(e) {
  let v = vehicleById.get(e.id);
  if (!v) {
    v = { id: e.id, type: e.type, x: 0, y: 0, a: 0, speed: 0, vx: 0, vy: 0, steer: 0, throttle: 0, alt: 0, occupied: false, color: e.color || TYPES[e.type]?.color || '#ccc', wheel: e.wheel | 0, damage: 0, ai: null, bumpCooldown: 0, hidden: true };
    vehicles.push(v); vehicleById.set(v.id, v);
  }
  if (e.color) v.color = e.color;
  v.wheel = e.wheel | 0;
  if (e.flags !== undefined) { v.service = !!(e.flags & 1); v.pursuit = !!(e.flags & 2); v.owned = !!(e.flags & 4); }
  return v;
}
function applyCatalog(list) {
  const ids = new Set(list.map(e => e.id));
  for (let i = vehicles.length - 1; i >= 0; i--) if (!ids.has(vehicles[i].id)) { vehicleById.delete(vehicles[i].id); vehicles.splice(i, 1); }
  for (const e of list) ensureVehicle(e);
  for (const v of vehicles) { v.hidden = true; v.ai = null; v.net = null; v.predicted = false; v.driver = null; }
  for (const p of peds) { p.hidden = true; p.net = null; }
}
function removeVehicle(id) {
  const v = vehicleById.get(id); if (!v) return;
  if (me.vehicle === v) { me.vehicle = null; syncRefs(); }
  const i = vehicles.indexOf(v); if (i >= 0) vehicles.splice(i, 1);
  vehicleById.delete(id);
}

// ===========================================================================
// MESSAGES & FEEDBACK
// ===========================================================================
function toast(msg) { const el = $('toast'); el.textContent = msg; el.classList.add('show'); toastTimer = 2.8; }
let bigTimer = 0;
function bigText(text, cls = '', seconds = 1.6) { const el = $('bigText'); el.textContent = text; el.className = 'bigtext show ' + cls; bigTimer = seconds; }
function addChat(name, color, text, system = false) {
  chatLog.push({ name, color, text, system, t: performance.now() });
  if (chatLog.length > 40) chatLog.shift();
  renderChat();
}
function renderChat() {
  const el = $('chatLog'); if (!el) return;
  el.innerHTML = chatLog.slice(-7).map(c => c.system ? `<div class="sys">${esc(c.text)}</div>` : `<div><b style="color:${esc(c.color)}">${esc(c.name)}</b> ${esc(c.text)}</div>`).join('');
}
let crashToastCool = 0, blockedCool = 0, deadCool = 0, lastWanted = 0;
function onFx(m) {
  switch (m.k) {
    case 'crash': {
      const v = vehicleById.get(m.id) || currentVehicle;
      if (v) { const { f } = vehAxes(v), s = TYPES[v.type]; dustBurst(v.x + f[0] * s.length * .45, v.y + f[1] * s.length * .45, vehBaseRaw(v) + 4, 6, m.p / 200); }
      shake = Math.min(1, Math.max(shake, m.p / 260)); sfx.crash(m.p);
      if (crashToastCool <= 0) { toast(v && v.damage >= 1 ? 'Your ride is wrecked — press C for a tow.' : 'Crash!'); crashToastCool = 1; }
      break;
    }
    case 'impact': { const q = viewVeh() || me, d = Math.hypot(m.x - q.x, m.y - q.y); if (d < 1200 && d > 60) sfx.crash(m.p, clamp(1 - d / 1200, .1, .8)); dustBurst(m.x, m.y, groundZ(m.x, m.y) + 4, 4, m.p / 260); break; }
    case 'blocked': if (blockedCool <= 0) { toast(m.plane ? 'Careful — the aircraft needs room.' : 'Blocked. Find another way.'); blockedCool = 1.2; } break;
    case 'dead': if (deadCool <= 0) { toast("The engine's dead — press C to call a tow."); deadCool = 4; } break;
    case 'land':
      if (m.impact > 70) { shake = Math.max(shake, m.impact / 420); sfx.thud(m.impact); }
      if (m.impact > 60) dustBurst(m.x, m.y, m.z, 10, m.impact / 150);
      break;
    case 'horn': { const q = viewVeh() || me, d = Math.hypot((m.x || 0) - q.x, (m.y || 0) - q.y); if (d < 900) sfx.honk(clamp(1 - d / 900, .15, 1) * (m.soft ? .6 : .9), panFor(m.x, m.y)); break; }
    case 'chime': sfx.chime(m.good !== false); break;
    case 'countdown': countdownT = 3.05; break;
    case 'wanted':
      if ((m.level || 0) > lastWanted) { bigText('★'.repeat(m.level), 'gold', 1.1); sfx.siren(0, .7); }
      else if (!m.level) { sfx.chime(true); bigText('CLEAR', 'go', 1); }
      lastWanted = m.level || 0; break;
    case 'busted': bigText('BUSTED', 'red', 2.6); sfx.crash(120, .7); lastWanted = 0; ghostAbort(); break;
    case 'pedhit': { const q = viewVeh() || me, d = Math.hypot(m.x - q.x, m.y - q.y); if (d < 900) sfx.thud(clamp(140 - d / 8, 30, 140)); break; }
    case 'go': bigText('GO!', 'go', 1); sfx.beep(true); ghostStart(); break;
    case 'checkpoint': sfx.checkpoint(); bigText(`${m.n}/${m.of}`, 'cp', .8); break;
    case 'finish': ghostFinish(m.time); sfx.fanfare(); bigText(m.place === 1 ? '1ST!' : `${m.place}${['', 'ST', 'ND', 'RD'][m.place] || 'TH'}`, 'gold', 2.4); break;
  }
}
function onServerMessage(m) {
  switch (m.t) {
    case 'toast': if (m.quiet) addChat('', '', m.text, true); else toast(m.text); break;
    case 'fx': onFx(m); break;
    case 'stunt':
      bigText(m.ramp ? `${m.ramp}` : 'STUNT JUMP', 'gold', 1.8);
      toast(`STUNT JUMP!  ${m.airT.toFixed(1)}s · ${m.d} m · ${m.h} m high  +$${m.bonus}`); sfx.chime(true);
      break;
    case 'record': bigText('NEW RECORD', 'gold', 2.2); toast(m.text); addChat('', '', '🏆 ' + m.text, true); sfx.fanfare(); refreshScores(); break;
    case 'chat': addChat(m.name, m.color, m.text); bubbles.set(m.from, { text: m.text, t: 6 }); break;
    case 'emote': bubbles.set(m.from, { text: EMOTES[m.e] || '👋', t: 3, big: true }); { const n = m.from === myPid || m.from === 'local' ? 'You' : roster.get(m.from)?.name || 'Driver'; addChat(n, roster.get(m.from)?.color || '#fff', EMOTES[m.e] || ''); } break;
    case 'ping': pings.push({ x: m.x, y: m.y, color: m.color || '#55d7d6', name: m.name, t: 12 }); sfx.beep(false); addChat('', '', `📍 ${m.name} pinged ${m.label}`, true); break;
    case 'me': status = m.s || status; me.cash = status.cash; break;
    case 'acts': publicActs = m.a || []; break;
    case 'roster':
      for (const p of m.add || []) { roster.set(p.id, { name: p.name, color: p.color }); }
      for (const id of m.remove || []) { roster.delete(id); remotePlayers.delete(id); }
      updateRosterUI();
      break;
    case 'spawn': ensureVehicle(m.v); break;
    case 'despawn': if (mode === 'online') removeVehicle(m.id); break;
    case 'restyle': { const v = vehicleById.get(m.id); if (v) { v.color = m.color || v.color; v.wheel = m.wheel | 0; if (m.service !== undefined) v.service = m.service; } break; }
  }
}
function updateRosterUI() {
  const n = roster.size;
  if (mode === 'online') $('netStatus').textContent = `Connected · ${n} player${n === 1 ? '' : 's'} in ${W.worldSeed()}`;
}

// ===========================================================================
// TIME OF DAY
// ===========================================================================
const clockMinutes = () => mode === 'online' && serverClock !== null ? serverClock : (sim ? sim.clock : CLOCK_START);
function clockString() { const m = Math.floor(clockMinutes()); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
function environment() {
  const sun = -Math.cos(clockMinutes() / 1440 * Math.PI * 2);
  const day = smooth01((sun + .1) / .45), dusk = clamp(1 - Math.abs(sun + .03) / .28, 0, 1);
  const top = mix3([8, 14, 30], [98, 154, 188], day);
  let hor = mix3([28, 38, 60], [200, 212, 200], day); hor = mix3(hor, [234, 150, 98], dusk * .55);
  const L = .24 + .76 * day, m = clockMinutes(), el = Math.asin(clamp(sun, -1, 1)) * .72, az = (m - 360) / 720 * Math.PI;
  const sunDir = [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)];
  return { day, night: 1 - day, dusk, top, hor, sunDir, fog: hor, fogStart: 760, fogEnd: 8200 + 2200 * day,
    light: [clamp(L + dusk * .1, 0, 1), clamp(L + dusk * .02, 0, 1), clamp(L - dusk * .05, 0, 1)], ground: mix3([20, 28, 27], [80, 99, 79], day) };
}
const starRng = rngFactory(20261130);
const stars = []; for (let i = 0; i < 160; i++) stars.push({ az: starRng() * Math.PI * 2, el: .04 + starRng() * 1.1, s: starRng() < .15 ? 2 : 1, tw: starRng() * 6 });

// ===========================================================================
// PARTICLES & SKID MARKS
// ===========================================================================
const particles = []; let smokeClock = 0;
function puff(x, y, z, vx, vy, vz, life, size, grow, rgb, alpha) { if (particles.length > 260) particles.shift(); particles.push({ x, y, z, vx, vy, vz, life, age: 0, size, grow, rgb, alpha }); }
function dustBurst(x, y, z, n, power) { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + rnd(), s = 20 + rnd() * 30 * power; puff(x + Math.cos(a) * 8, y + Math.sin(a) * 8, z + 2, Math.cos(a) * s, Math.sin(a) * s, 8 + rnd() * 12, .9 + rnd() * .6, 4, 10, [150, 140, 122], .45); } }
const skids = []; let squealLevel = 0;
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.age += dt; if (p.age >= p.life) { particles.splice(i, 1); continue; }
    const d = Math.exp(-dt * 1.8); p.vx *= d; p.vy *= d; p.vz = p.vz * d + 5 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
  }
  for (let i = skids.length - 1; i >= 0; i--) { skids[i].t -= dt; if (skids[i].t <= 0) skids.splice(i, 1); }
  // tyre marks + smoke wherever a car is sliding (own car from physics, others from replicated state)
  let ownSlip = 0;
  for (const v of vehicles) {
    if (v.hidden || v.type === 'plane' || v.air || v.towed) { v.skidL = v.skidR = null; continue; }
    if (Math.abs(v.x - camera.x) > 1200 || Math.abs(v.y - camera.y) > 1200) { v.skidL = v.skidR = null; continue; }
    const sp = Math.abs(v.speed || 0), lat = Math.abs(-Math.sin(v.a) * (v.vx || 0) + Math.cos(v.a) * (v.vy || 0));
    let yawRate = 0; if (v._lastA !== undefined) yawRate = Math.abs(angleWrap(v.a - v._lastA)) / Math.max(dt, 1e-3); v._lastA = v.a;
    const slip = (v === currentVehicle ? lat > 55 : yawRate * sp > 260) || (v.handbrake && sp > 110) || (v === currentVehicle && keys.Space && sp > 110 && !inputBlocked());
    if (v === currentVehicle) ownSlip = slip ? clamp(Math.max(lat / 160, sp / 400), .3, 1) : 0;
    if (!slip) { v.skidL = v.skidR = null; continue; }
    const s = TYPES[v.type], ca = Math.cos(v.a), sa = Math.sin(v.a), back = s.length * .32, side = s.width * .42;
    for (const k of ['skidL', 'skidR']) {
      const sd = k === 'skidL' ? -1 : 1, x = v.x - ca * back - sa * side * sd, y = v.y - sa * back + ca * side * sd, prev = v[k];
      if (prev && Math.hypot(x - prev.x, y - prev.y) > 6) { skids.push({ x0: prev.x, y0: prev.y, x1: x, y1: y, t: 24 }); if (skids.length > 700) skids.shift(); v[k] = { x, y }; }
      else if (!prev) v[k] = { x, y };
    }
    if (rnd() < .5) { const b = vehBaseRaw(v); puff(v.x - ca * back, v.y - sa * back, b + 2, -v.vx * .05, -v.vy * .05, 6, .8, 3, 9, [220, 220, 214], .3); }
  }
  squealLevel += (ownSlip - squealLevel) * (1 - Math.exp(-dt * 10));
  smokeClock -= dt; if (smokeClock > 0) return; smokeClock = .07;
  for (const v of vehicles) {
    if (v.hidden || v.damage < .5 || v.type === 'plane' || Math.abs(v.x - camera.x) > 900 || Math.abs(v.y - camera.y) > 900) continue;
    const s = TYPES[v.type], { f } = vehAxes(v), base = vehBaseRaw(v), dark = v.damage >= 1 ? 45 : 110;
    puff(v.x + f[0] * s.length * .36 + (rnd() - .5) * 6, v.y + f[1] * s.length * .36 + (rnd() - .5) * 6, base + 12, v.vx * .3, v.vy * .3, 14 + rnd() * 8, 1.4 + rnd(), 3, 12, [dark, dark, dark + 6], .5);
  }
}
function drawParticles(c) {
  const rx = -c.sin, ry = c.cos;
  for (const p of particles) {
    const t = p.age / p.life, s = p.size + p.grow * t, a = p.alpha * (1 - t) * (t < .12 ? t / .12 : 1); if (a < .015) continue;
    const pts = []; for (let k = 0; k < 8; k++) { const ang = k / 8 * Math.PI * 2, h = Math.cos(ang) * s, vz = Math.sin(ang) * s; pts.push({ x: p.x + rx * h, y: p.y + ry * h, z: p.z + vz }); }
    worldPolyT(pts, [p.rgb[0], p.rgb[1], p.rgb[2], a], 1, null, 0);
  }
}
function drawSkids(c) {
  for (const s of skids) {
    const mx = (s.x0 + s.x1) / 2, my = (s.y0 + s.y1) / 2; if (Math.abs(mx - c.x) > 1500 || Math.abs(my - c.y) > 1500 || !inFrustum(mx, my, 20)) continue;
    const dx = s.x1 - s.x0, dy = s.y1 - s.y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l * 1.6, ny = dx / l * 1.6, a = .32 * Math.min(1, s.t / 6);
    const P = (x, y) => ({ x, y, z: groundZ(x, y) + .25 });
    worldPoly([P(s.x0 + nx, s.y0 + ny), P(s.x1 + nx, s.y1 + ny), P(s.x1 - nx, s.y1 - ny), P(s.x0 - nx, s.y0 - ny)], `rgba(18,20,22,${a.toFixed(3)})`, null, 1, 9.5);
  }
}

// ===========================================================================
// RENDERER (v8 software pipeline; triangles/lines route to WebGL2 when available)
// ===========================================================================
let activeCamera=null,frameFocal=1,frameHorizon=0,frustumK=1,emitLevel=0,matLevel=0,env=environment();
let depthCanvas=null,depthCtx=null,depthImage=null,depthPixels=null,depthValues=null,emitBuf=null,depthW=0,depthH=0,depthScale=.8;
let pixWorld=1,texNightEmit=0,highQuality=true,curLodK=1,SL=[0,0,1],AMB=.6,DIF=.45,deferredTrans=[];
const camera={x:0,y:0,z:40};
const TEX_BIAS=1048576,WARM=[255,214,150];
const shadeN=(nx,ny,nz)=>{const d=nx*SL[0]+ny*SL[1]+nz*SL[2];return AMB+DIF*(d>0?d:0);};
const gtex=t=>highQuality?t:null;   // ground textures can be switched off with G
// ---- procedural textures ----------------------------------------------------
// Each texture is a 64×64 tile of RGB multipliers (≈1.0 on average) applied on
// top of the polygon's colour, so existing palettes, shading and night lighting
// keep working. Optional cutout alpha (foliage) and emission (lit windows).
// High-resolution procedural materials (colour, bump, gloss, cavity) — see textures.js.
const T=buildMaterials();
const FACADE={block:T.facadeBrick,tower:T.facadeTower,warehouse:T.facadeIndustrial,garage:T.facadeIndustrial};
// ---- frame buffers ------------------------------------------------------------
function ensureDepthFrame(){
  if(GLR){GLR.begin(cw,ch,glScale);return;}
  const w=Math.max(1,Math.floor(cw*depthScale)),h=Math.max(1,Math.floor(ch*depthScale));
  if(!depthCanvas)depthCanvas=document.createElement('canvas');
  if(w!==depthW||h!==depthH){
    depthW=w;depthH=h;depthCanvas.width=w;depthCanvas.height=h;
    depthCtx=depthCanvas.getContext('2d');depthImage=depthCtx.createImageData(w,h);depthPixels=depthImage.data;
    depthValues=new Float32Array(w*h);emitBuf=new Uint8Array(w*h);
  }
  depthPixels.fill(0);depthValues.fill(Infinity);emitBuf.fill(0);
}
const FOGN=256,fogCurve=new Int32Array(FOGN+1),mulR=new Int32Array(256),mulG=new Int32Array(256),mulB=new Int32Array(256);
for(let k=0;k<=FOGN;k++){const f=k/FOGN;fogCurve[k]=(f*(2-f)*256)|0;}
// Post pass: night darkening (except where the emissive buffer says "lit"), then distance fog.
function finishDepthFrame(e){
  if(GLR){const g=GLR.end(e,glFrame);ctx.drawImage(g,0,0,cw,ch);return;}
  const px=depthPixels,dv=depthValues,eb=emitBuf,n=depthW*depthH;
  const lr=e.light[0],lg=e.light[1],lb=e.light[2],fr=e.fog[0]|0,fg=e.fog[1]|0,fb=e.fog[2]|0,fs=e.fogStart,fsc=FOGN/(e.fogEnd-e.fogStart);
  const lit=lr>=.999&&lg>=.999&&lb>=.999;
  for(let k=0;k<256;k++){const t=k/255;mulR[k]=((lr+(1-lr)*t)*256)|0;mulG[k]=((lg+(1-lg)*t)*256)|0;mulB[k]=((lb+(1-lb)*t)*256)|0;}
  for(let i=0;i<n;i++){
    const k=i<<2;if(px[k+3]===0)continue;
    const z=dv[i];let fi=z===Infinity?0:((z-fs)*fsc)|0;if(fi<0)fi=0;else if(fi>FOGN)fi=FOGN;
    const em=eb[i];if(fi===0&&(lit||em===255))continue;
    const f=fogCurve[fi],inv=256-f;
    px[k]=(((px[k]*mulR[em])>>8)*inv+fr*f)>>8;px[k+1]=(((px[k+1]*mulG[em])>>8)*inv+fg*f)>>8;px[k+2]=(((px[k+2]*mulB[em])>>8)*inv+fb*f)>>8;
  }
  depthCtx.putImageData(depthImage,0,0);ctx.drawImage(depthCanvas,0,0,cw,ch);
}
function blendDepthPixel(x,y,z,rgba,tol){
  if(x<0||y<0||x>=depthW||y>=depthH||!Number.isFinite(z))return;
  const idx=y*depthW+x,old=depthValues[idx];if(z>old+tol)return;
  const a=rgba[3];if(a<=0)return;const k=idx*4;
  if(a>=.985){depthPixels[k]=rgba[0];depthPixels[k+1]=rgba[1];depthPixels[k+2]=rgba[2];depthPixels[k+3]=255;if(z<old)depthValues[idx]=z;emitBuf[idx]=emitLevel;}
  else{
    const da=depthPixels[k+3]/255,oa=a+da*(1-a),inv=1-a;
    if(oa>0){depthPixels[k]=(rgba[0]*a+depthPixels[k]*da*inv)/oa;depthPixels[k+1]=(rgba[1]*a+depthPixels[k+1]*da*inv)/oa;depthPixels[k+2]=(rgba[2]*a+depthPixels[k+2]*da*inv)/oa;depthPixels[k+3]=oa*255;}
    if(emitLevel){const e=emitBuf[idx]+emitLevel;emitBuf[idx]=e>255?255:e;}
  }
}
// Triangle rasterizer. Flat path is unchanged; the textured path interpolates
// u/d, v/d and 1/d (perspective-correct) and picks a mip level per pixel from depth.
function rasterTriangle(a,b,c,rgba,mul,tex,depthBias,emitMul){
  if(GLR){GLR.tri(a,b,c,rgba[0]*mul,rgba[1]*mul,rgba[2]*mul,tex?1:rgba[3],tex,depthBias,emitLevel,tex?texNightEmit*emitMul:0,matLevel);return;}
  const sx=depthW/cw,sy=depthH/ch,ax=a.x*sx,ay=a.y*sy,bx=b.x*sx,by=b.y*sy,cx=c.x*sx,cy=c.y*sy;
  const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(area)<.0001)return;
  const minX=Math.max(0,Math.floor(Math.min(ax,bx,cx))),maxX=Math.min(depthW-1,Math.ceil(Math.max(ax,bx,cx)));
  const minY=Math.max(0,Math.floor(Math.min(ay,by,cy))),maxY=Math.min(depthH-1,Math.ceil(Math.max(ay,by,cy)));
  if(maxX<minX||maxY<minY)return;
  const invArea=1/area,da=rgba[3],opaque=da>=.985||!!tex,tolerance=opaque?.035:1.5;
  const R=rgba[0]*mul,G=rgba[1]*mul,B=rgba[2]*mul,em=emitLevel,px=depthPixels,dv=depthValues,eb=emitBuf;
  const waDx=(by-cy)*invArea,waDy=(cx-bx)*invArea,wbDx=(cy-ay)*invArea,wbDy=(ax-cx)*invArea;
  const waStart=((bx-(minX+.5))*(cy-(minY+.5))-(by-(minY+.5))*(cx-(minX+.5)))*invArea;
  const wbStart=((cx-(minX+.5))*(ay-(minY+.5))-(cy-(minY+.5))*(ax-(minX+.5)))*invArea;
  const invA=1/a.d,invB=1/b.d,invC=1/c.d;
  if(!tex){
    for(let y=minY;y<=maxY;y++){
      let wa=waStart+(y-minY)*waDy,wb=wbStart+(y-minY)*wbDy,idx=y*depthW+minX;
      for(let x=minX;x<=maxX;x++,wa+=waDx,wb+=wbDx,idx++){
        const wc=1-wa-wb;if(wa<-.0005||wb<-.0005||wc<-.0005)continue;
        const invD=wa*invA+wb*invB+wc*invC;if(invD<=0)continue;
        const zt=1/invD,old=dv[idx];if(zt-depthBias>old+tolerance)continue;
        const k=idx<<2;
        if(opaque){px[k]=R;px[k+1]=G;px[k+2]=B;px[k+3]=255;dv[idx]=zt;eb[idx]=em;}
        else{
          const inv=1-da,db=px[k+3]/255,oa=da+db*inv;
          if(oa>0){px[k]=(R*da+px[k]*db*inv)/oa;px[k+1]=(G*da+px[k+1]*db*inv)/oa;px[k+2]=(B*da+px[k+2]*db*inv)/oa;px[k+3]=oa*255;}
          if(em){const e=eb[idx]+em;eb[idx]=e>255?255:e;}
        }
      }
    }
    return;
  }
  const mips=tex.mips,maxL=tex.maxL,cut=tex.cutout,lodK=curLodK;
  const ua=a.tu*invA,ub=b.tu*invB,uc=c.tu*invC,va=a.tv*invA,vb=b.tv*invB,vc=c.tv*invC;
  const nightE=texNightEmit*emitMul/255,WR=WARM[0],WG=WARM[1],WB=WARM[2];
  for(let y=minY;y<=maxY;y++){
    let wa=waStart+(y-minY)*waDy,wb=wbStart+(y-minY)*wbDy,idx=y*depthW+minX;
    for(let x=minX;x<=maxX;x++,wa+=waDx,wb+=wbDx,idx++){
      const wc=1-wa-wb;if(wa<-.0005||wb<-.0005||wc<-.0005)continue;
      const invD=wa*invA+wb*invB+wc*invC;if(invD<=0)continue;
      const iz=1/invD,old=dv[idx];if(iz-depthBias>old+.035)continue;
      const fp=iz*lodK;let L=fp<1?0:31-Math.clz32(fp);if(L>maxL)L=maxL;
      const m=mips[L],ti=(((wa*va+wb*vb+wc*vc)*iz|0)>>L&m.mask)*m.size+((((wa*ua+wb*ub+wc*uc)*iz)|0)>>L&m.mask);
      if(cut&&!m.a[ti])continue;
      const t3=ti*3;let r=R*m.c[t3],g=G*m.c[t3+1],bl=B*m.c[t3+2],e=em;
      if(nightE>0&&m.e){const ev=m.e[ti];if(ev){const t=ev*nightE;r+=(WR-r)*t;g+=(WG-g)*t;bl+=(WB-bl)*t;const ee=t*255;if(ee>e)e=ee;}}
      const k=idx<<2;px[k]=r;px[k+1]=g;px[k+2]=bl;px[k+3]=255;dv[idx]=iz;eb[idx]=e;
    }
  }
}
// Lines are clipped to the viewport (Liang–Barsky) and walked pixel by pixel.
function rasterDepthLine(a,b,color,width,depthBias){
  if(GLR){const q=rgbaColor(color);GLR.line(a,b,q[0],q[1],q[2],q[3],width,depthBias,emitLevel);return;}
  const sx=depthW/cw,sy=depthH/ch,ax=a.x*sx,ay=a.y*sy,dx=b.x*sx-ax,dy=b.y*sy-ay;
  let t0=0,t1=1;
  const clip=(p,q)=>{if(p===0)return q>=0;const r=q/p;if(p<0){if(r>t1)return false;if(r>t0)t0=r;}else{if(r<t0)return false;if(r<t1)t1=r;}return true;};
  if(!clip(-dx,ax+1)||!clip(dx,depthW+1-ax)||!clip(-dy,ay+1)||!clip(dy,depthH+1-ay))return;
  const len=Math.hypot(dx,dy)*(t1-t0);if(len<.25)return;
  const steps=Math.ceil(len),rgba=rgbaColor(color),tol=rgba[3]<.985?1.5:.035;
  const rad=Math.max(.5,width*sx*.5),ir=rad<=.75?0:Math.ceil(rad-.5),iA=1/a.d,iB=1/b.d;
  for(let i=0;i<=steps;i++){
    const t=t0+(t1-t0)*i/steps,x=Math.floor(ax+dx*t),y=Math.floor(ay+dy*t),z=1/((1-t)*iA+t*iB)-depthBias;
    if(ir===0)blendDepthPixel(x,y,z,rgba,tol);
    else for(let oy=-ir;oy<=ir;oy++)for(let ox=-ir;ox<=ir;ox++)blendDepthPixel(x+ox,y+oy,z,rgba,tol);
  }
}
function clipNear(poly){
  const out=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],ai=a.d>PROJECTION_NEAR,bi=b.d>PROJECTION_NEAR;
    if(ai)out.push(a);
    if(ai!==bi){
      const t=(PROJECTION_NEAR-a.d)/(b.d-a.d),p={r:a.r+(b.r-a.r)*t,d:PROJECTION_NEAR,z:a.z+(b.z-a.z)*t};
      if(a.tu!==undefined){p.tu=a.tu+(b.tu-a.tu)*t;p.tv=a.tv+(b.tv-a.tv)*t;}
      out.push(p);
    }
  }
  return out;
}
function projectPoly(points){
  const n=points.length;if(n<3)return null;
  const c=activeCamera,q=new Array(n);let minx=Infinity,maxx=-Infinity,miny=Infinity,maxy=-Infinity;
  for(let i=0;i<n;i++){
    const p=points[i],x=cw*.5+p.r*frameFocal/p.d,y=frameHorizon-(p.z-c.z)*frameFocal/p.d;
    if(!Number.isFinite(x)||!Number.isFinite(y))return null;
    q[i]={x,y,d:p.d,tu:p.tu,tv:p.tv};if(x<minx)minx=x;if(x>maxx)maxx=x;if(y<miny)miny=y;if(y>maxy)maxy=y;
  }
  if(maxx<0||minx>cw||maxy<0||miny>ch)return null;
  return q;
}
function toCamera(points,tex,su,sv,ou,ov){
  const c=activeCamera,n=points.length,cp=new Array(n);let anyFront=false;
  for(let i=0;i<n;i++){
    const p=points[i],dx=p.x-c.x,dy=p.y-c.y,d=dx*c.cos+dy*c.sin;if(d>PROJECTION_NEAR)anyFront=true;
    const o={r:-dx*c.sin+dy*c.cos,d,z:p.z};
    if(tex){o.tu=(p.u??p.x)*su+ou+TEX_BIAS;o.tv=(p.v??p.y)*sv+ov+TEX_BIAS;}
    cp[i]=o;
  }
  return anyFront?clipNear(cp):null;
}
function worldPoly(points,color,stroke=null,lw=1,depthBias=0){
  const cp=toCamera(points,null);if(!cp)return;
  const q=projectPoly(cp);if(!q)return;
  const rgba=rgbaColor(color);
  for(let i=1;i<q.length-1;i++)rasterTriangle(q[0],q[i],q[i+1],rgba,1,null,depthBias,1);
  if(stroke)for(let i=0;i<q.length;i++)rasterDepthLine(q[i],q[(i+1)%q.length],stroke,lw,depthBias+.15);
}
// Shaded (and optionally textured) polygon. u/v come from p.u/p.v, or world x/y.
function worldPolyT(points,color,mul,tex,depthBias=0,su=1,sv=1,ou=0,ov=0,emitMul=1){
  const cp=toCamera(points,tex,su,sv,ou,ov);if(!cp)return;
  const q=projectPoly(cp);if(!q)return;
  const rgba=typeof color==='string'?rgbaColor(color):color;
  if(tex)curLodK=pixWorld*Math.max(Math.abs(su),Math.abs(sv))*1.5;
  for(let i=1;i<q.length-1;i++)rasterTriangle(q[0],q[i],q[i+1],rgba,mul,tex,depthBias,emitMul);
}
const fp=(pts,col,mul=1,bias=0)=>worldPolyT(pts,col,mul,null,bias);
function inFrustum(x,y,rad){
  const c=activeCamera,dx=x-c.x,dy=y-c.y,d=dx*c.cos+dy*c.sin;
  if(d<-rad||d>DRAW_FAR+rad)return false;
  return Math.abs(-dx*c.sin+dy*c.cos)<Math.max(0,d)*frustumK+rad+60;
}
// Tapered prism between world points A and B, sides facing away from the camera culled.
// S is any vector across the axis (it is orthonormalised); `aspect` squashes the second axis.
function prismW(A,B,rA,rB,sides,S,col,tex=null,dens=0,cap=false,aspect=1){
  const ax=B.x-A.x,ay=B.y-A.y,az=B.z-A.z,al=Math.hypot(ax,ay,az)||1,dx=ax/al,dy=ay/al,dz=az/al;
  let sx=S[0],sy=S[1],sz=S[2];const dd=sx*dx+sy*dy+sz*dz;sx-=dd*dx;sy-=dd*dy;sz-=dd*dz;const sl=Math.hypot(sx,sy,sz)||1;sx/=sl;sy/=sl;sz/=sl;
  const tx=dy*sz-dz*sy,ty=dz*sx-dx*sz,tz=dx*sy-dy*sx,c=activeCamera,rgba=typeof col==='string'?rgbaColor(col):col;
  const ra=[],rb=[];
  for(let i=0;i<sides;i++){const a=i/sides*Math.PI*2,cs=Math.cos(a),sn=Math.sin(a)*aspect;
    ra.push({x:A.x+(sx*cs+tx*sn)*rA,y:A.y+(sy*cs+ty*sn)*rA,z:A.z+(sz*cs+tz*sn)*rA});
    rb.push({x:B.x+(sx*cs+tx*sn)*rB,y:B.y+(sy*cs+ty*sn)*rB,z:B.z+(sz*cs+tz*sn)*rB});}
  const seg=Math.PI*2*Math.max(rA,rB)/sides;
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides,am=(i+.5)/sides*Math.PI*2,cs=Math.cos(am),sn=Math.sin(am)/aspect,nl=Math.hypot(cs,sn);
    const nx=(sx*cs+tx*sn)/nl,ny=(sy*cs+ty*sn)/nl,nz=(sz*cs+tz*sn)/nl,p=ra[i];
    if((c.x-p.x)*nx+(c.y-p.y)*ny+(c.z-p.z)*nz<=0)continue;
    const pts=tex?[{...ra[i],u:i*seg,v:0},{...ra[j],u:(i+1)*seg,v:0},{...rb[j],u:(i+1)*seg,v:al},{...rb[i],u:i*seg,v:al}]:[ra[i],ra[j],rb[j],rb[i]];
    worldPolyT(pts,rgba,shadeN(nx,ny,nz),tex,0,dens,dens);
  }
  if(cap&&(c.x-B.x)*dx+(c.y-B.y)*dy+(c.z-B.z)*dz>0)worldPolyT(rb,rgba,shadeN(dx,dy,dz),null,0);
}
// Ellipsoid (or a latitude/longitude patch of one): fw/rt are horizontal forward/right unit vectors.
function ellipsoidW(C,fw,rt,rx,ry,rz,nu,nv,col,lat0=-Math.PI/2,lat1=Math.PI/2,lon0=0,lon1=Math.PI*2){
  const c=activeCamera,rgba=typeof col==='string'?rgbaColor(col):col;
  const P=(la,lo)=>{const cl=Math.cos(la),x=cl*Math.cos(lo),y=cl*Math.sin(lo),z=Math.sin(la);
    return{x:C.x+fw[0]*x*rx+rt[0]*y*ry,y:C.y+fw[1]*x*rx+rt[1]*y*ry,z:C.z+z*rz,nx:fw[0]*x+rt[0]*y,ny:fw[1]*x+rt[1]*y,nz:z};};
  for(let j=0;j<nv;j++){
    const la0=lat0+(lat1-lat0)*j/nv,la1=lat0+(lat1-lat0)*(j+1)/nv;
    for(let i=0;i<nu;i++){
      const lo0=lon0+(lon1-lon0)*i/nu,lo1=lon0+(lon1-lon0)*(i+1)/nu,m=P((la0+la1)/2,(lo0+lo1)/2);
      if((c.x-m.x)*m.nx+(c.y-m.y)*m.ny+(c.z-m.z)*m.nz<=0)continue;
      worldPolyT([P(la0,lo0),P(la0,lo1),P(la1,lo1),P(la1,lo0)],rgba,shadeN(m.nx,m.ny,m.nz),null,0);
    }
  }
}
const faceTowardCamera=(x,y,nx,ny,c)=>(c.x-x)*nx+(c.y-y)*ny>0;
// Oriented box, sun-shaded per face; optional texture on the four sides.
function worldBox(center,heading,length,width,z0,z1,color,topColor=null,tex=null,dens=0){
  const cs=Math.cos(heading),sn=Math.sin(heading),L=length/2,W=width/2;
  const col=typeof color==='string'?rgbaColor(color):color,tcol=topColor?(typeof topColor==='string'?rgbaColor(topColor):topColor):col;
  const pt=(lx,ly)=>({x:center.x+cs*lx-sn*ly,y:center.y+sn*lx+cs*ly});
  const P=[pt(-L,-W),pt(L,-W),pt(L,W),pt(-L,W)],lens=[length,width,length,width];
  const outward=[[sn,-cs],[cs,sn],[-sn,cs],[-cs,-sn]];
  for(let i=0;i<4;i++){
    const A=P[i],B=P[(i+1)&3],o=outward[i];
    if(!faceTowardCamera((A.x+B.x)/2,(A.y+B.y)/2,o[0],o[1],activeCamera))continue;
    const len=lens[i];
    worldPolyT([{x:A.x,y:A.y,z:z0,u:0,v:z0},{x:B.x,y:B.y,z:z0,u:len,v:z0},{x:B.x,y:B.y,z:z1,u:len,v:z1},{x:A.x,y:A.y,z:z1,u:0,v:z1}],col,shadeN(o[0],o[1],0),tex,0,dens,dens);
  }
  worldPolyT(P.map(p=>({x:p.x,y:p.y,z:z1})),tcol,shadeN(0,0,1),null,0);
}
// ---- terrain & ground surfaces -------------------------------------------
function terrainColor(h,x,y){
  const v=Math.sin(x*.011+y*.017)*.025>.01;
  if(h>320)return v?'#b2a77d':'#a49b74';
  if(h>270)return v?'#a39b75':'#99916d';
  if(h>225)return v?'#92936f':'#898c69';
  if(h>180)return v?'#858f6c':'#7d8966';
  if(h>100)return v?'#7f936c':'#778b65';
  if(h>55)return v?'#78916d':'#718968';
  return v?'#748b69':'#6e8564';
}
const GRASS_D=64/55,ROCK_D=64/70;
function terrainTri(a,b,c,col){
  const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,wx=c.x-a.x,wy=c.y-a.y,wz=c.z-a.z;
  let nx=uy*wz-uz*wy,ny=uz*wx-ux*wz,nz=ux*wy-uy*wx;const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;if(nz<0){nx=-nx;ny=-ny;nz=-nz;}
  const mul=shadeN(nx,ny,nz);
  if(nz<.86)worldPolyT([a,b,c],nz<.78?'#8d8673':'#83886a',mul,gtex(T.rock),0,ROCK_D,ROCK_D);
  else worldPolyT([a,b,c],col,mul,gtex(T.grass),0,GRASS_D,GRASS_D);
}
function terrainCell(x,y,s){
  const a={x,y,z:terrainHeight(x,y)},b={x:x+s,y,z:terrainHeight(x+s,y)},d={x,y:y+s,z:terrainHeight(x,y+s)},e={x:x+s,y:y+s,z:terrainHeight(x+s,y+s)};
  const mx=x+s*.5,my=y+s*.5,h=(a.z+b.z+d.z+e.z)*.25;
  terrainTri(a,b,e,terrainColor(h,mx,my));terrainTri(a,e,d,terrainColor(h+4,mx+50,my+30));
}
function drawTerrain(c){
  const FINE=140,COARSE=280;
  const x0=Math.max(0,Math.floor((c.x-DRAW_FAR)/COARSE)*COARSE),x1=Math.min(WORLD.w,c.x+DRAW_FAR);
  const y0=Math.max(0,Math.floor((c.y-DRAW_FAR)/COARSE)*COARSE),y1=Math.min(WORLD.h,c.y+DRAW_FAR);
  for(let x=x0;x<x1;x+=COARSE)for(let y=y0;y<y1;y+=COARSE){
    const mx=x+COARSE/2,my=y+COARSE/2;if(!inFrustum(mx,my,COARSE))continue;
    const dd=Math.hypot(mx-c.x,my-c.y);if(dd>DRAW_FAR+200)continue;
    if(dd<1500){for(let i=0;i<2;i++)for(let j=0;j<2;j++)terrainCell(x+i*FINE,y+j*FINE,FINE);}
    else terrainCell(x,y,COARSE);
  }
  const wmul=shadeN(0,0,1)*.95;
  for(let y=Math.max(0,c.y-DRAW_FAR);y<Math.min(WORLD.h,c.y+DRAW_FAR);y+=150){
    const yb=Math.min(WORLD.h,y+150),sx=riverShoreX(y),sxb=riverShoreX(yb);
    if(!inFrustum((sx+WORLD.w)/2,y+75,WORLD.w-sx+200))continue;
    matLevel=3;worldPolyT([{x:sx,y,z:-25},{x:WORLD.w+2000,y,z:-25},{x:WORLD.w+2000,y:yb,z:-25},{x:sxb,y:yb,z:-25}],'#315d6b',wmul,gtex(T.water),0,64/130,64/130,elapsed*7,elapsed*4);matLevel=0;
    const za=terrainHeight(sx-10,y),zb=terrainHeight(sxb-10,yb);
    worldPolyT([{x:sx-10,y,z:za,u:y,v:za},{x:sxb-10,y:yb,z:zb,u:yb,v:zb},{x:sxb,y:yb,z:-25,u:yb,v:-25},{x:sx,y,z:-25,u:y,v:-25}],'#6b6555',shadeN(-1,0,.3),gtex(T.rock),0,64/60,64/40);
  }
}
function surfaceRect(x,y,w,h,offset,color,bias,tex,dens){
  const S=140,col=rgbaColor(color),mul=shadeN(0,0,1),tx=tex?gtex(T[tex]):null;
  for(let gx=Math.floor(x/S)*S;gx<x+w;gx+=S)for(let gy=Math.floor(y/S)*S;gy<y+h;gy+=S){
    const ax=Math.max(x,gx),bx=Math.min(x+w,gx+S),ay=Math.max(y,gy),by=Math.min(y+h,gy+S);
    if(bx-ax<.5||by-ay<.5)continue;
    if(!inFrustum((ax+bx)/2,(ay+by)/2,S))continue;
    worldPolyT([{x:ax,y:ay,z:terrainHeight(ax,ay)+offset},{x:bx,y:ay,z:terrainHeight(bx,ay)+offset},{x:bx,y:by,z:terrainHeight(bx,by)+offset},{x:ax,y:by,z:terrainHeight(ax,by)+offset}],col,mul,tx,bias,dens,dens);
  }
}
let SURFACES=[];
function buildSurfaces(){
  const R=RUNWAYS[0],TW=RUNWAYS[1];
  SURFACES=[
    ...parks.map(p=>[p.x,p.y,p.w,p.h,1.6,'#6b9567',1,'grass',GRASS_D]),
    [civic.x,civic.y,civic.w,civic.h,1.6,'#a3aca0',1,'tiles',64/40],[civic.x+60,civic.y+60,civic.w-120,civic.h-120,1.9,'#8e978d',1.5,'tiles',64/30],
    [airport.x,airport.y,airport.w,airport.h,1.6,'#8e9696',1,'slabs',64/90],[yard.x,yard.y,yard.w,yard.h,1.6,'#9a9b8c',1,'gravel',64/40],
    ...parks.flatMap(p=>[[p.x+45,p.y+54,p.w-90,12,2.1,'#cfc49a',2,'gravel',64/30],[p.x+55,p.y+55,12,p.h-110,2.1,'#cfc49a',2,'gravel',64/30]]),
    [R.x,R.y,R.w,R.h,2.6,'#353e41',5,'asphalt',64/60],[TW.x,TW.y,TW.w,TW.h,2.6,'#465052',5,'asphalt',64/60],
    [R.x+35,R.y+21,R.w-70,2.2,3.1,'#e0e2d8',9],[R.x+35,R.y+145,R.w-70,2.2,3.1,'#e0e2d8',9],
    ...Array.from({length:16},(_,i)=>[R.x+70+i*85,R.y+76,42,5,3.1,'#f0eddb',9])
  ];
}
function drawSurfaces(c){
  for(const s of SURFACES){
    const[x,y,w,h]=s,nx=clamp(c.x,x,x+w),ny=clamp(c.y,y,y+h);
    if(Math.hypot(nx-c.x,ny-c.y)>DRAW_FAR)continue;
    surfaceRect(...s);
  }
  for(const m of MECHANICS){
    const p=m.pad;if(Math.hypot(m.cx-c.x,m.cy-c.y)>DRAW_FAR||!inFrustum(m.cx,m.cy,80))continue;
    surfaceRect(p.x,p.y,p.w,p.h,1.7,'#9fa39b',1.2,'slabs',64/40);
    for(const q of[[p.x,p.y,p.w,2.4],[p.x,p.y+p.h-2.4,p.w,2.4],[p.x,p.y,2.4,p.h],[p.x+p.w-2.4,p.y,2.4,p.h]])surfaceRect(q[0],q[1],q[2],q[3],1.95,'#e0b640',2.2);
  }
  const fx=civic.x+civic.w/2,fy=civic.y+civic.h/2;
  if(inFrustum(fx,fy,100)){
    const base=terrainHeight(fx,fy)+1.9,ring=[],water=[];
    for(let i=0;i<20;i++){const a=i/20*Math.PI*2;ring.push({x:fx+Math.cos(a)*70,y:fy+Math.sin(a)*70,z:base+7});water.push({x:fx+Math.cos(a)*60,y:fy+Math.sin(a)*60,z:base+6.4});}
    for(let i=0;i<20;i++){const a=ring[i],b=ring[(i+1)%20],mx=(a.x+b.x)/2,my=(a.y+b.y)/2;if(faceTowardCamera(mx,my,mx-fx,my-fy,c))worldPolyT([{...a,z:base,u:i*36,v:base},{...b,z:base,u:i*36+36,v:base},{...b,u:i*36+36,v:base+7},{...a,u:i*36,v:base+7}],'#a6ab9d',shadeN((mx-fx)/70,(my-fy)/70,0),T.concrete,0,64/40,64/40);}
    worldPolyT(ring,'#bac0ad',shadeN(0,0,1),T.concrete,0,64/40,64/40);
    matLevel=3;worldPolyT(water,'#5d8f99',shadeN(0,0,1),T.water,1,64/50,64/50,elapsed*9,elapsed*5);matLevel=0;
    worldBox({x:fx,y:fy},0,10,10,base+6,base+20,'#b5baa9');
    worldBox({x:fx,y:fy},0,22,22,base+18,base+21,'#b5baa9');
  }
}

// ---- roads ----------------------------------------------------------------
const ASPHALT='#3d4447',SIDEWALK='#9ea398',CURB_CAP='#c4c4b8',GUTTER='#5a6265',ASPH_D=64/60,SLAB_D=64/48;
// Road ribbons. With s0/s1 the texture runs along the road (u) and across it (v),
// so pavement slabs line up with the kerb; otherwise it is mapped in world x/y.
function roadStrip(a,b,width,offset,color,depthBias=0,lateral=0,crossfall=0,tex=null,dens=0,s0,s1){
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<.01||width<=0)return;
  const nx=-dy/len,ny=dx/len,o=lateral+width*.5,i=lateral-width*.5;
  const x0=a.x+nx*o,y0=a.y+ny*o,x1=b.x+nx*o,y1=b.y+ny*o,x2=b.x+nx*i,y2=b.y+ny*i,x3=a.x+nx*i,y3=a.y+ny*i;
  const along=s0!==undefined;
  const pts=[{x:x0,y:y0,z:terrainHeight(x0,y0)+offset-crossfall},{x:x1,y:y1,z:terrainHeight(x1,y1)+offset-crossfall},
    {x:x2,y:y2,z:terrainHeight(x2,y2)+offset+crossfall},{x:x3,y:y3,z:terrainHeight(x3,y3)+offset+crossfall}];
  if(along){pts[0].u=s0;pts[0].v=o;pts[1].u=s1;pts[1].v=o;pts[2].u=s1;pts[2].v=i;pts[3].u=s0;pts[3].v=i;}
  if(tex||typeof color!=='string'||crossfall)worldPolyT(pts,color,shadeN(0,0,1),tex,depthBias,dens,dens);
  else worldPoly(pts,color,null,1,depthBias);
}
function roadCurbFace(a,b,lateral,side,s0,s1){
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<.01)return;
  const nx=-dy/len,ny=dx/len,ex0=a.x+nx*lateral,ey0=a.y+ny*lateral,ex1=b.x+nx*lateral,ey1=b.y+ny*lateral;
  const ga=terrainHeight(ex0,ey0),gb=terrainHeight(ex1,ey1);
  worldPolyT([{x:ex0,y:ey0,z:ga+2.2,u:s0,v:0},{x:ex1,y:ey1,z:gb+2.2,u:s1,v:0},{x:ex1,y:ey1,z:gb+4.05,u:s1,v:2},{x:ex0,y:ey0,z:ga+4.05,u:s0,v:2}],'#8b918a',shadeN(-nx*side,-ny*side,0),gtex(T.concrete),7,64/40,64/40);
}
function drawRoads(c){
  for(const pc of roadPieces){
    if(!inFrustum(pc.mx,pc.my,80))continue;
    const d=Math.hypot(pc.mx-c.x,pc.my-c.y);if(d>DRAW_FAR)continue;
    const r=pc.road,half=r.half,a=pc.a,b=pc.b,near=d<1600,asph=gtex(T.asphalt),slab=gtex(T.slabs);
    if(near){const hp=(r.width-2)*.5;roadStrip(a,b,hp,2.6,ASPHALT,5,hp*.5,.34,asph,ASPH_D);roadStrip(a,b,hp,2.6,ASPHALT,5,-hp*.5,-.34,asph,ASPH_D);}
    else roadStrip(a,b,r.width-2,2.6,ASPHALT,5,0,0,asph,ASPH_D);
    const L=(t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}),S=t=>pc.s0+(pc.s1-pc.s0)*t;
    for(let si=0;si<2;si++){
      const side=si?1:-1;
      for(const run of pc.side[si]){
        // Sidewalk narrows where another road's asphalt begins (shallow merges taper instead of crossing).
        const ra=L(run.t0),rb=L(run.t1),w=run.w;
        roadStrip(ra,rb,w,4.0,SIDEWALK,3,side*(half+w/2),0,slab,SLAB_D,S(run.t0),S(run.t1));
        if(near){
          roadCurbFace(ra,rb,side*half,side,S(run.t0),S(run.t1));
          roadStrip(ra,rb,2.6,4.15,CURB_CAP,7,side*(half+1),0,gtex(T.concrete),64/40);
          roadStrip(ra,rb,4.5,2.7,GUTTER,6,side*(half-3),0,asph,ASPH_D);
        }
      }
    }
    if(near&&pc.wear)roadStrip(a,b,r.width*.2,2.95,'rgba(27,32,34,.20)',8,r.width*.18);
    if(d<6000)for(const run of pc.markRuns){
      const ra=L(run.t0),rb=L(run.t1);
      if(pc.major){
        roadStrip(ra,rb,1.5,3.1,'#e2c66f',9,-1.5);roadStrip(ra,rb,1.5,3.1,'#e2c66f',9,1.5);
        if(r.width>100){roadStrip(ra,rb,1.1,3.1,'rgba(231,235,223,.72)',9,-r.width*.22);roadStrip(ra,rb,1.1,3.1,'rgba(231,235,223,.72)',9,r.width*.22);}
      }else if(pc.dash){
        const t0=Math.max(run.t0,.2),t1=Math.min(run.t1,.65);
        if(t1>t0)roadStrip(L(t0),L(t1),1.45,3.1,'rgba(232,225,195,.78)',9);
      }
    }
  }
}
// ---- buildings --------------------------------------------------------------
const BAY=172,SHOP_COL='#d6d2c8';
function drawTank(cx,cy,z,r,c){
  for(const[sx,sy]of[[-1,-1],[1,-1],[1,1],[-1,1]])worldBox({x:cx+sx*r*.6,y:cy+sy*r*.6},0,1.4,1.4,z,z+10,'#4a4038');
  worldBox({x:cx,y:cy},0,r*1.6,r*1.6,z+9.5,z+10.5,'#4a4038');
  const N=12,zb=z+10.5,zt=z+26;
  for(let i=0;i<N;i++){
    const a0=i/N*Math.PI*2,a1=(i+1)/N*Math.PI*2,am=(a0+a1)/2,nx=Math.cos(am),ny=Math.sin(am);
    const p0={x:cx+Math.cos(a0)*r,y:cy+Math.sin(a0)*r},p1={x:cx+Math.cos(a1)*r,y:cy+Math.sin(a1)*r};
    worldPolyT([{...p0,z:zt},{...p1,z:zt},{x:cx,y:cy,z:zt+6}],'#3e3530',shadeN(nx*.6,ny*.6,.8),null,0);
    if((c.x-(cx+nx*r))*nx+(c.y-(cy+ny*r))*ny<=0)continue;
    const u0=i*r*.77,u1=u0+r*.77;
    worldPolyT([{...p0,z:zb,u:u0,v:zb},{...p1,z:zb,u:u1,v:zb},{...p1,z:zt,u:u1,v:zt},{...p0,z:zt,u:u0,v:zt}],'#7a5a3e',shadeN(nx,ny,0),T.bark,0,64/18,64/18);
  }
}
function drawRoofProp(p,z,c){
  if(p.t==='ac')worldBox(p,0,p.w,p.h,z,z+p.hz,'#8b9497','#9aa3a6',T.metal,64/20);
  else if(p.t==='hut')worldBox(p,0,p.w,p.h,z,z+15,p.col,null,T.concrete,64/40);
  else if(p.t==='tank')drawTank(p.x,p.y,z,p.r,c);
}
const ROOF_COLS=['#8a4a3a','#7b4536','#5f4c44','#4a4f55','#5b6670','#6e5a4a','#7d6a55'];
// Per-building presentation choices, derived from the building id (same city, same look).
function buildingStyle(b){
  if(b.style)return b.style;
  const cx=b.x+b.w/2,cy=b.y+b.h/2,d=W.districtFor(cx,cy),hh=k=>hash3(b.id,k,71);
  const pitched=b.kind==='block'&&b.levels<=2&&Math.min(b.w,b.h)<190&&!inRect(cx,cy,dtBox)&&(d.type==='suburb'||d.type==='residential')&&hh(1)<.85;
  const setback=b.kind==='tower'&&b.levels>=9;
  return b.style={pitched,setback,roofCol:ROOF_COLS[Math.floor(hh(2)*ROOF_COLS.length)],ridgeH:Math.min(b.w,b.h)*(.32+hh(3)*.12),crown:hh(4)};
}
function facadeSection(b,c,night,near,sec,lowest){
  const{x,y,w,h,z0,z1}=sec,{base,H}=b,col=rgbaColor(b.color);
  const ftex=FACADE[b.kind]||T.facadeBrick,floorH=b.kind==='tower'?38:29,fsu=64/BAY,fsv=64/(4*floorH),emitMul=clamp(b.litRatio*2,0,1);
  const sides=[[0,-1,x,y,x+w,y,b.g00,b.g10],[0,1,x+w,y+h,x,y+h,b.g11,b.g01],[-1,0,x,y+h,x,y,b.g01,b.g00],[1,0,x+w,y,x+w,y+h,b.g10,b.g11]];
  for(let si=0;si<4;si++){const sd=sides[si],[nx,ny,x0,y0,x1,y1,ga,gb]=sd;
    if((c.x-x0)*nx+(c.y-y0)*ny<=0)continue;
    const mul=shadeN(nx,ny,0),u0=nx===0?x0:y0,u1=nx===0?x1:y1;
    if(lowest&&base-Math.min(ga,gb)>.4)worldPolyT([{x:x0,y:y0,z:ga,u:u0,v:ga},{x:x1,y:y1,z:gb,u:u1,v:gb},{x:x1,y:y1,z:base,u:u1,v:base},{x:x0,y:y0,z:base,u:u0,v:base}],col,mul*.72,T.concrete,0,64/60,64/60);
    worldPolyT([{x:x0,y:y0,z:z0,u:u0,v:z0-base},{x:x1,y:y1,z:z0,u:u1,v:z0-base},{x:x1,y:y1,z:z1,u:u1,v:z1-base},{x:x0,y:y0,z:z1,u:u0,v:z1-base}],col,mul,ftex,0,fsu,fsv,b.fou,b.fov,emitMul);
    if(!lowest)continue;
    if(near&&b.kind==='block'){
      // projecting string courses between floors break up the flat box silhouette
      const wl=Math.hypot(x1-x0,y1-y0)||1,ex=(x1-x0)/wl*1.1,ey=(y1-y0)/wl*1.1,ox=nx*1.1,oy=ny*1.1;
      for(let fl=1;fl<b.levels;fl++){
        const z=base+fl*29-.6,A={x:x0-ex+ox,y:y0-ey+oy},Bp={x:x1+ex+ox,y:y1+ey+oy};
        fp([{...A,z},{...Bp,z},{...Bp,z:z+1.8},{...A,z:z+1.8}],b.cornice,mul*1.06,.4);
        if(c.z>z+1.8)fp([{x:x0-ex,y:y0-ey,z:z+1.8},{x:x1+ex,y:y1+ey,z:z+1.8},{...Bp,z:z+1.8},{...A,z:z+1.8}],b.cornice,shadeN(0,0,1),.4);
        else if(c.z<z)fp([{x:x0-ex,y:y0-ey,z},{x:x1+ex,y:y1+ey,z},{...Bp,z},{...A,z}],b.cornice,mul*.55,.4);
      }
    }
    if(b.kind==='garage'&&b.mech&&si===b.mech.doorSide){
      const ux=(x1-x0)/(Math.hypot(x1-x0,y1-y0)||1),uy=(y1-y0)/(Math.hypot(x1-x0,y1-y0)||1),wl=Math.hypot(x1-x0,y1-y0),ox=nx*.5,oy=ny*.5;
      const P=(a,z,o=1)=>({x:x0+ux*a+ox*o,y:y0+uy*a+oy*o,z,u:a,v:z-base});
      for(const[a0,a1]of[[wl*.12,wl*.45],[wl*.55,wl*.88]]){
        emitLevel=night?140:0;fp([P(a0,base),P(a1,base),P(a1,base+18),P(a0,base+18)],'#17191c',1,1);emitLevel=0;
        matLevel=4;worldPolyT([P(a0,base+18),P(a1,base+18),P(a1,base+26),P(a0,base+26)],'#9aa3a6',mul,T.metal,1,64/60,64/12);matLevel=0;
        fp([P(a0-1,base),P(a0,base),P(a0,base+27),P(a0-1,base+27)],'#d6a531',mul,1.2);fp([P(a1,base),P(a1+1,base),P(a1+1,base+27),P(a1,base+27)],'#d6a531',mul,1.2);
      }
      emitLevel=night?220:0;fp([P(wl*.3,base+31,2),P(wl*.7,base+31,2),P(wl*.7,base+40,2),P(wl*.3,base+40,2)],'#2f7d52',mul,1.5);
      fp([P(wl*.47,base+33,3),P(wl*.53,base+33,3),P(wl*.53,base+38,3),P(wl*.47,base+38,3)],'#f2f2ea',mul,2);
      fp([P(wl*.44,base+34.8,3),P(wl*.56,base+34.8,3),P(wl*.56,base+36.2,3),P(wl*.44,base+36.2,3)],'#f2f2ea',mul,2);emitLevel=0;
    }
    if(b.shop&&near){
      const ox=nx*.5,oy=ny*.5,X0=x0+ox,Y0=y0+oy,X1=x1+ox,Y1=y1+oy;
      worldPolyT([{x:X0,y:Y0,z:base,u:u0,v:0},{x:X1,y:Y1,z:base,u:u1,v:0},{x:X1,y:Y1,z:base+13,u:u1,v:13},{x:X0,y:Y0,z:base+13,u:u0,v:13}],SHOP_COL,mul,T.shopfront,1,64/48,64/13,b.fou,0,1);
      emitLevel=night?150:0;
      fp([{x:X0+ox,y:Y0+oy,z:base+13},{x:X1+ox,y:Y1+oy,z:base+13},{x:X1+ox,y:Y1+oy,z:base+16},{x:X0+ox,y:Y0+oy,z:base+16}],b.sign,mul,1.5);
      emitLevel=0;
      if(b.awning){const ax=nx*9,ay=ny*9;fp([{x:X0,y:Y0,z:base+12.5},{x:X1,y:Y1,z:base+12.5},{x:X1+ax,y:Y1+ay,z:base+9},{x:X0+ax,y:Y0+ay,z:base+9}],b.awning,shadeN(nx*.5,ny*.5,.85),1);}
    }
  }
}
// Gable roof along the longer side: two tiled slopes, two gable ends in the wall colour, deep eaves.
function pitchedRoof(b,st,c){
  const{x,y,w,h,top}=b,o=4,rh=st.ridgeH,alongX=w>=h,col=rgbaColor(st.roofCol),wall=rgbaColor(b.color);
  const X0=x-o,X1=x+w+o,Y0=y-o,Y1=y+h+o,z=top+.2,zr=top+rh;
  const td=64/42;
  if(alongX){
    const ym=y+h/2,sl=Math.hypot(h/2+o,rh),n1=[0,-rh/sl,(h/2+o)/sl],n2=[0,rh/sl,(h/2+o)/sl];
    worldPolyT([{x:X0,y:Y0,z,u:X0,v:0},{x:X1,y:Y0,z,u:X1,v:0},{x:X1,y:ym,z:zr,u:X1,v:sl},{x:X0,y:ym,z:zr,u:X0,v:sl}],col,shadeN(...n1),T.roofTiles,0,td,td);
    worldPolyT([{x:X1,y:Y1,z,u:X1,v:0},{x:X0,y:Y1,z,u:X0,v:0},{x:X0,y:ym,z:zr,u:X0,v:sl},{x:X1,y:ym,z:zr,u:X1,v:sl}],col,shadeN(...n2),T.roofTiles,0,td,td);
    for(const[gx,nx]of[[x,-1],[x+w,1]])if((c.x-gx)*nx>0)worldPolyT([{x:gx,y,z:top},{x:gx,y:y+h,z:top},{x:gx,y:ym,z:zr-.5}],wall,shadeN(nx,0,0),null,0);
  }else{
    const xm=x+w/2,sl=Math.hypot(w/2+o,rh),n1=[-rh/sl,0,(w/2+o)/sl],n2=[rh/sl,0,(w/2+o)/sl];
    worldPolyT([{x:X0,y:Y1,z,u:Y1,v:0},{x:X0,y:Y0,z,u:Y0,v:0},{x:xm,y:Y0,z:zr,u:Y0,v:sl},{x:xm,y:Y1,z:zr,u:Y1,v:sl}],col,shadeN(...n1),T.roofTiles,0,td,td);
    worldPolyT([{x:X1,y:Y0,z,u:Y0,v:0},{x:X1,y:Y1,z,u:Y1,v:0},{x:xm,y:Y1,z:zr,u:Y1,v:sl},{x:xm,y:Y0,z:zr,u:Y0,v:sl}],col,shadeN(...n2),T.roofTiles,0,td,td);
    for(const[gy,ny]of[[y,-1],[y+h,1]])if((c.y-gy)*ny>0)worldPolyT([{x,y:gy,z:top},{x:x+w,y:gy,z:top},{x:xm,y:gy,z:zr-.5}],wall,shadeN(0,ny,0),null,0);
  }
  // fascia under the eaves
  if(c.z<z)worldPolyT([{x:X0,y:Y0,z},{x:X1,y:Y0,z},{x:X1,y:Y1,z},{x:X0,y:Y1,z}],shade(b.color,.55),.6,null,0);
}
function drawBuilding(b,c,night,near){
  const{x,y,w,h,top,H,base}=b,st=buildingStyle(b);
  // contact darkening where the walls meet the ground
  if(near){const g=6.5,P=(px,py)=>({x:px,y:py});
    for(const q of[[P(x-g,y-g),P(x+w+g,y-g),P(x+w,y),P(x,y)],[P(x+w,y),P(x+w+g,y-g),P(x+w+g,y+h+g),P(x+w,y+h)],[P(x,y+h),P(x+w,y+h),P(x+w+g,y+h+g),P(x-g,y+h+g)],[P(x-g,y-g),P(x,y),P(x,y+h),P(x-g,y+h+g)]])groundPoly(q,.45,'rgba(10,14,18,.24)',2);}
  if(st.setback){
    const zs=base+Math.round(H*.68/38)*38,ins=Math.min(w,h)*.13;
    facadeSection(b,c,night,near,{x,y,w,h,z0:base,z1:zs},true);
    worldBox({x:x+w/2,y:y+h/2},0,w+2.4,h+2.4,zs-2,zs+1,b.cornice);
    const ux=x+ins,uy=y+ins,uw=w-2*ins,uh=h-2*ins;
    worldPolyT([{x:x+1,y:y+1,z:zs+1.05},{x:x+w-1,y:y+1,z:zs+1.05},{x:x+w-1,y:y+h-1,z:zs+1.05},{x:x+1,y:y+h-1,z:zs+1.05}],b.roofCol,shadeN(0,0,1),T.roof,1,64/60,64/60);
    facadeSection(b,c,night,near,{x:ux,y:uy,w:uw,h:uh,z0:zs+1,z1:top},false);
    worldBox({x:x+w/2,y:y+h/2},0,uw+3,uh+3,top-3,top+1.2,b.cornice);
    worldPolyT([{x:ux+2,y:uy+2,z:top+1.3},{x:ux+uw-2,y:uy+2,z:top+1.3},{x:ux+uw-2,y:uy+uh-2,z:top+1.3},{x:ux+2,y:uy+uh-2,z:top+1.3}],b.roofCol,shadeN(0,0,1),T.roof,1,64/60,64/60);
    if(near)for(const p of b.props)drawRoofProp(p,inRect(p.x,p.y,{x:ux,y:uy,w:uw,h:uh})?top+1.3:zs+1.1,c);
    // crown: a mechanical penthouse with a lit band, or a slim spire
    if(st.crown<.5){worldBox({x:x+w/2,y:y+h/2},0,uw*.45,uh*.45,top+1,top+16,shade(b.color,.75),null,T.metal,64/30);emitLevel=night?200:0;worldBox({x:x+w/2,y:y+h/2},0,uw*.45+.6,uh*.45+.6,top+12,top+14,night?'#cfe6ff':'#8fa2ad');emitLevel=0;}
  }else{
    facadeSection(b,c,night,near,{x,y,w,h,z0:base,z1:top},true);
    if(st.pitched){pitchedRoof(b,st,c);return;}
    worldBox({x:x+w/2,y:y+h/2},0,w+3,h+3,top-3,top+1.2,b.cornice);
    worldPolyT([{x:x+2,y:y+2,z:top+1.3},{x:x+w-2,y:y+2,z:top+1.3},{x:x+w-2,y:y+h-2,z:top+1.3},{x:x+2,y:y+h-2,z:top+1.3}],b.roofCol,shadeN(0,0,1),T.roof,1,64/60,64/60);
    if(near)for(const p of b.props)drawRoofProp(p,top+1.3,c);
  }
  if(b.kind==='tower'){
    worldBox({x:x+w/2,y:y+h/2},0,2,2,top+(st.setback&&st.crown<.5?16:1),top+(st.setback&&st.crown>=.5?60:26),'#596266');
    const tz=top+(st.setback&&st.crown>=.5?60:26);
    emitLevel=night?255:0;worldBox({x:x+w/2,y:y+h/2},0,3.4,3.4,tz,tz+3,night?'#ff5a48':'#a2453a');emitLevel=0;
  }
}

// ---- trees, lamps -------------------------------------------------------------
function drawTreeBillboard(t,c,near){
  if(t.kind===undefined)t.kind=hash3(t.x|0,t.y|0,5)<.28?1:0;
  const rightX=-c.sin,rightY=c.cos,r=t.r||14,cx=t.x,cy=t.y,base=terrainHeight(cx,cy);
  const shadow=[];
  for(let i=0;i<16;i++){const a=i*Math.PI*2/16,px=cx+Math.cos(a)*r*1.5,py=cy+Math.sin(a)*r*1.1;shadow.push({x:px,y:py,z:groundZ(px,py)+.3});}
  worldPoly(shadow,'rgba(20,38,28,.20)');
  const bill=(side,up)=>({x:cx+rightX*side,y:cy+rightY*side,z:base+up,u:side,v:up});
  const lt=shadeN(0,0,1),leaves=near?T.leaves:null,ld=64/(r*2.4);
  const zc=t.kind?30:34+r*1.25;
  const trunkR=Math.max(1.8,r*.17),B0={x:cx,y:cy,z:base},B1={x:cx,y:cy,z:base+zc+4};
  if(near){
    prismW(B0,B1,trunkR,trunkR*.6,9,[1,0,0],'#5f4a36',T.bark,64/12);
    if(!t.kind){const ha=hash3(cx|0,cy|0,9)*6.28;for(const k of[0,2.3]){const a=ha+k,M={x:cx,y:cy,z:base+zc*.55};prismW(M,{x:cx+Math.cos(a)*r*.7,y:cy+Math.sin(a)*r*.7,z:base+zc+2},trunkR*.5,trunkR*.25,7,[0,0,1],'#5f4a36');}}
  }else worldPolyT([bill(-2.6,0),bill(2.6,0),bill(1.5,zc+4),bill(-1.5,zc+4)],'#5f4a36',lt*.9,null,0);
  if(t.kind){
    for(let k=0;k<5;k++){const w=r*(1.65-k*.29),z0=11+k*14,z1=z0+31;worldPolyT([bill(-w,z0),bill(w,z0),bill(0,z1)],k===3?'#3a6b4a':'#2e5a3f',lt*(.88+k*.05),leaves,0,ld,ld,k*20,0);}
    return;
  }
  const ring=(n,ox,oz,rr,rz)=>{const pts=[];for(let i=0;i<n;i++){const a=i*Math.PI*2/n;pts.push(bill(ox+Math.cos(a)*rr,zc+oz+Math.sin(a)*rz));}return pts;};
  worldPolyT(ring(24,0,0,r*1.5,r*1.2),'#34634a',lt*.86,leaves,0,ld,ld);
  worldPolyT(ring(18,-r*.3,r*.45,r*.95,r*.75),'#4d7d52',lt,leaves,-.5,ld,ld,17,9);
  worldPolyT(ring(16,r*.45,-r*.2,r*.72,r*.6),'#3f7049',lt*.94,leaves,-.3,ld,ld,31,23);
}

// ---- trees: seeded recursive (fractal) branching ---------------------------------
// Broadleaf: trunk → 3–4 limbs → 2–3 branches each (depth 3) with phototropism, leaf
// clumps at the tips plus a few inner fill clumps. Conifer: trunk with drooping whorls
// that shorten toward the top, carrying spiky needle sprays. Built once per tree from
// its position (same seed, same forest) and drawn with three levels of detail.
const vnorm3=v=>{const l=Math.hypot(v[0],v[1],v[2])||1;return[v[0]/l,v[1]/l,v[2]/l];};
const vcross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function vrot3(v,k,ang){const c=Math.cos(ang),s=Math.sin(ang),d=k[0]*v[0]+k[1]*v[1]+k[2]*v[2],x=vcross3(k,v);return[v[0]*c+x[0]*s+k[0]*d*(1-c),v[1]*c+x[1]*s+k[1]*d*(1-c),v[2]*c+x[2]*s+k[2]*d*(1-c)];}
const LEAF_PAL=[['#3c6843','#4b7b50','#5d8a4e'],['#477838','#5a8b42','#6c9a4b'],['#33603f','#40714b','#528159'],['#76782f','#8e8738','#a8933d']];
const PINE_PAL=['#22503a','#2b5a40','#386a4a'];
function treeModel(t){
  if(t.model)return t.model;
  if(t.kind===undefined)t.kind=hash3(t.x|0,t.y|0,5)<.28?1:0;
  const rng=rngFactory((hash3(t.x|0,t.y|0,77)*4294967296)>>>0),r=t.r||14,base={x:t.x,y:t.y,z:terrainHeight(t.x,t.y)};
  const segs=[],leaves=[];
  if(!t.kind){
    const pal=LEAF_PAL[rng()<.07?3:Math.floor(rng()*3)],MAXD=3;
    const grow=(p,dir,len,rad,depth,group)=>{
      const e={x:p.x+dir[0]*len,y:p.y+dir[1]*len,z:p.z+dir[2]*len};
      segs.push({a:p,b:e,r0:rad,r1:Math.max(.22,rad*.64),depth});
      if(depth===MAXD){leaves.push({x:e.x,y:e.y,z:e.z,r:r*(.5+rng()*.24),group,seed:rng(),col:pal[Math.floor(rng()*3)]});return;}
      const n=depth===0?3+(rng()<.5?1:0):2+(rng()<.4?1:0),side0=vnorm3(vcross3(dir,Math.abs(dir[2])<.95?[0,0,1]:[1,0,0])),phase=rng()*6.283;
      for(let i=0;i<n;i++){
        const side=vrot3(side0,dir,phase+i*6.283/n+(rng()-.5)*.7),tilt=depth===0?.62+rng()*.35:.36+rng()*.42,ct=Math.cos(tilt),st=Math.sin(tilt);
        const nd=vnorm3([dir[0]*ct+side[0]*st,dir[1]*ct+side[1]*st,dir[2]*ct+side[2]*st+.24]);
        grow(e,nd,len*(.66+rng()*.14),rad*.6,depth+1,depth===0?i:group);
      }
      if(depth===2&&rng()<.75)leaves.push({x:e.x,y:e.y,z:e.z+1,r:r*(.42+rng()*.16),group,seed:rng(),col:pal[0]});
      if(depth===1&&rng()<.45)leaves.push({x:e.x,y:e.y,z:e.z+2,r:r*(.48+rng()*.14),group,seed:rng(),col:pal[0]});
    };
    grow(base,vnorm3([(rng()-.5)*.16,(rng()-.5)*.16,1]),10+r*.85+rng()*6,Math.max(1.6,r*.16),0,0);
  }else{
    const H=56+r*2.5+rng()*12,whorls=6+(rng()<.5?1:0);
    segs.push({a:base,b:{x:base.x,y:base.y,z:base.z+H},r0:Math.max(1.4,r*.13),r1:.3,depth:0});
    for(let i=0;i<whorls;i++){
      const f=i/(whorls-1),h=H*(.2+.68*f),len=r*1.8*Math.pow(1-f*.85,1.05)+3,k=5+(rng()<.5?1:0),droop=.16+.3*(1-f),ph=rng()*6.283;
      for(let j=0;j<k;j++){
        const az=ph+j*6.283/k+(rng()-.5)*.5,d=[Math.cos(az)*Math.cos(droop),Math.sin(az)*Math.cos(droop),-Math.sin(droop)];
        const p={x:base.x,y:base.y,z:base.z+h},e={x:p.x+d[0]*len,y:p.y+d[1]*len,z:p.z+d[2]*len};
        segs.push({a:p,b:e,r0:.6,r1:.2,depth:2});
        leaves.push({x:p.x+d[0]*len*.6,y:p.y+d[1]*len*.6,z:p.z+d[2]*len*.6+1.2,r:len*.6+1.6,group:i,seed:rng(),col:PINE_PAL[Math.floor(rng()*3)],spiky:true});
      }
    }
    leaves.push({x:base.x,y:base.y,z:base.z+H-3,r:r*.5+2.5,group:whorls,seed:rng(),col:PINE_PAL[2],spiky:true});
  }
  const groups=new Map();
  for(const l of leaves){let g=groups.get(l.group);if(!g)groups.set(l.group,g={x:0,y:0,z:0,n:0,col:l.col,spiky:l.spiky,list:[]});g.x+=l.x;g.y+=l.y;g.z+=l.z;g.n++;g.list.push(l);}
  const mids=[...groups.values()].map(g=>{const x=g.x/g.n,y=g.y/g.n,z=g.z/g.n;let rr=0;for(const l of g.list)rr=Math.max(rr,Math.hypot(l.x-x,l.y-y,(l.z-z)*.8)+l.r*.75);return{x,y,z,r:rr,col:g.col,spiky:g.spiky,seed:hash3(x|0,y|0,3)};});
  let top=0;for(const l of leaves)top=Math.max(top,l.z-base.z);
  return t.model={segs,leaves,mids,base,top};
}
// A camera-facing, star/blob-shaped leaf clump, fanned from its centre so concave outlines draw correctly.
function drawLeafClump(l,c,cx,cy,baseZ,top,detail){
  const rx=-c.sin,ry=c.cos,n=l.spiky?12:detail?10:7,sd=(l.seed*997)|0,pts=[{x:l.x,y:l.y,z:l.z,u:0,v:0}];
  for(let i=0;i<=n;i++){
    const k=i%n,a=k/n*6.283+l.seed*6.283,rr=l.r*(l.spiky?(k&1?.48:1):(.74+.36*hash3(k,sd,3))),h=Math.cos(a)*rr,v=Math.sin(a)*rr*(l.spiky?.62:.9);
    pts.push({x:l.x+rx*h,y:l.y+ry*h,z:l.z+v,u:h,v});
  }
  const ox=l.x-cx,oy=l.y-cy,ol=Math.hypot(ox,oy)||1,sun=Math.max(0,(ox*SL[0]+oy*SL[1])/ol);
  const mul=(AMB+DIF*Math.max(0,SL[2]))*(.66+.3*clamp((l.z-baseZ)/(top||1),0,1)+.16*sun)*(.92+.16*l.seed);
  worldPolyT(pts,l.col,mul,detail?T.leaves:null,0,64/(l.r*2.2),64/(l.r*2.2),l.seed*61,l.seed*37);
}
function drawTree(t,c,d2){
  const near=(GLR?1100:550)*treeLod,mid=(GLR?2600:1400)*treeLod;
  if(d2>mid*mid){drawTreeBillboard(t,c,false);return;}
  const M=treeModel(t),r=t.r||14,cx=t.x,cy=t.y,b=M.base;
  if(d2<2500*2500){const ox=shadowDir.x*M.top*.6,oy=shadowDir.y*M.top*.6,ol=Math.hypot(ox,oy),of=ol>r*4?r*4/ol:1,sx=cx+ox*of,sy=cy+oy*of,shadow=[];for(let i=0;i<16;i++){const a=i*Math.PI*2/16,px=sx+Math.cos(a)*r*1.6,py=sy+Math.sin(a)*r*1.25;shadow.push({x:px,y:py,z:groundZ(px,py)+.3});}worldPoly(shadow,`rgba(20,38,28,${(.12+.14*shadowDir.k).toFixed(3)})`);}
  if(d2>near*near){
    if(t.kind){drawTreeBillboard(t,c,false);return;}
    const s0=M.segs[0];prismW(s0.a,s0.b,s0.r0,s0.r1,6,[1,0,0],'#5f4a36');
    for(const m of M.mids)drawLeafClump(m,c,cx,cy,b.z,M.top,false);
    return;
  }
  const vclose=d2<300*300,lt=AMB+DIF*Math.max(0,SL[2]);
  for(const sg of M.segs){
    if(sg.depth===3&&!vclose)continue;
    if(t.kind&&sg.depth===2&&d2>420*420)continue;
    const ax=sg.b.x-sg.a.x,ay=sg.b.y-sg.a.y,az=sg.b.z-sg.a.z,vertical=Math.abs(az)>.9*Math.hypot(ax,ay,az);
    prismW(sg.a,sg.b,sg.r0,sg.r1,sg.depth===0?8:sg.depth===1?6:4,vertical?[1,0,0]:[0,0,1],sg.depth<2?'#5f4a36':'#6a5440',sg.depth===0?T.bark:null,64/12);
  }
  for(const l of M.leaves)drawLeafClump(l,c,cx,cy,b.z,M.top,true);
}
function drawLamp(l,c,night){
  const base=terrainHeight(l.x,l.y)+4,side=[-l.dy,l.dx,0],P=(d,z)=>({x:l.x+l.dx*d,y:l.y+l.dy*d,z:base+z});
  prismW(P(0,0),P(0,3),2.1,1.8,10,side,'#4a5357',null,0,true);
  prismW(P(0,3),P(0,57),1.05,.72,8,side,'#3b4448');
  prismW(P(0,56.5),P(4.5,60.2),.62,.55,7,side,'#3b4448');
  prismW(P(4.5,60.2),P(11,60.6),.55,.5,7,side,'#3b4448');
  emitLevel=night?255:0;
  prismW(P(9.5,59.6),P(16,59.6),2.4,2,10,side,night?'#ffe3a6':'#c9cfc9',null,0,true,.45);
  emitLevel=0;
}
// ---- vehicles -----------------------------------------------------------------
// Bodies are side profiles (x as a fraction of length, z in world units)
// extruded across the width, with a narrower glasshouse above the belt line.
const GLASS=[36,60,72,1],GLASS_LIT=[250,226,170,1],TIRE=[26,30,32,1],HUB=[168,176,178,1],TRIM=[30,34,36,1],PLATE=[232,228,208,1];
const PROFILES={
  compact:{belt:11,pts:[[-.5,8.5],[-.48,10.2],[-.42,10.8],[-.30,11],[-.18,15],[.08,15.5],[.24,11],[.46,10],[.5,8.5]],glass:[3,5],side:[4],lz:[5.5,7.8,5.6,7.6],mirror:.2,axles:[-.31,.31],wheel:3.4},
  sport:{belt:10,pts:[[-.5,7.5],[-.48,9],[-.38,10],[-.16,13.5],[.02,13.5],[.22,10],[.46,8.6],[.5,7.2]],glass:[2,4],side:[3],lz:[4.8,6.6,5,6.8],mirror:.18,axles:[-.32,.32],wheel:3.4,taper:.78},
  pickup:{belt:11.5,pts:[[-.5,11.5],[-.1,11.5],[-.1,18],[.05,18.5],[.18,11.5],[.46,11],[.5,10]],glass:[1,3],side:[2],bed:[0],lz:[6,9,7,10],mirror:.15,axles:[-.32,.3],wheel:4},
  van:{belt:13,pts:[[-.5,24],[-.45,25.5],[.06,25.5],[.18,25.5],[.30,17],[.48,13],[.5,11]],glass:[3],side:[2],lz:[6.5,9.5,7,10],mirror:.27,axles:[-.3,.31],wheel:3.8,taper:.92},
  bus:{belt:15,bottom:3,taper:1,pts:[[-.5,33],[-.48,34.5],[.47,34.5],[.5,32]],glass:[],side:[1],frontGlass:true,gb:2.5,gt:4,litGlass:true,lz:[6,10,7,11],mirror:.49,axles:[-.3,.3],wheel:5},
  truck:{belt:18,bottom:4,pts:[[.16,31],[.40,31],[.46,22],[.5,18]],glass:[1],side:[0],lz:[6,10,8,11],mirror:.42,axles:[-.36,-.22,.33],wheel:5},
  tow:{belt:15,bottom:4,pts:[[.04,26],[.28,26],[.37,19],[.5,15.5]],glass:[1],side:[0],lz:[6.5,10,7,10],mirror:.34,axles:[-.3,.3],wheel:4.6},
  plane:{belt:13,bottom:3,taper:.75,chamfer:.8,pts:[[-.5,9],[-.5,12],[-.36,12.5],[-.06,13],[.08,17],[.22,17],[.32,13.2],[.45,11.5],[.5,9.5]],glass:[3,5],side:[4],gb:.3,gt:.6}
};
function vehAxes(v){
  const ca=Math.cos(v.a),sa=Math.sin(v.a),p=v.pitch||0,ro=v.roll||0,cp=Math.cos(p),sp=Math.sin(p),cr=Math.cos(ro),sr=Math.sin(ro);
  const ux=-sp*ca,uy=-sp*sa,uz=cp;
  return{f:[ca*cp,sa*cp,sp],r:[-sa*cr+ux*sr,ca*cr+uy*sr,uz*sr],u:[ux*cr+sa*sr,uy*cr-ca*sr,uz*cr]};
}
// Body frame: local x forward, y right, z up — pitched and rolled with the vehicle.
function vehicleFrame(v,base){
  const{f,r,u}=vehAxes(v),c=activeCamera,dx=c.x-v.x,dy=c.y-v.y,dz=c.z-base;
  return{f,r,u,
    at:(lx,ly,lz)=>({x:v.x+f[0]*lx+r[0]*ly+u[0]*lz,y:v.y+f[1]*lx+r[1]*ly+u[1]*lz,z:base+f[2]*lx+r[2]*ly+u[2]*lz}),
    clx:dx*f[0]+dy*f[1]+dz*f[2],cly:dx*r[0]+dy*r[1]+dz*r[2],clz:dx*u[0]+dy*u[1]+dz*u[2],
    wn:(nx,ny,nz)=>shadeN(f[0]*nx+r[0]*ny+u[0]*nz,f[1]*nx+r[1]*ny+u[1]*nz,f[2]*nx+r[2]*ny+u[2]*nz)};
}
function localBox(F,lx,ly,len,wid,z0,z1,color,topColor=null,tex=null,dens=0){
  const{at,clx,cly,clz,wn}=F,col=typeof color==='string'?rgbaColor(color):color,tcol=topColor?(typeof topColor==='string'?rgbaColor(topColor):topColor):col;
  const x0=lx-len/2,x1=lx+len/2,y0=ly-wid/2,y1=ly+wid/2;
  const q=(ax,ay,bx,by,ul)=>[{...at(ax,ay,z0),u:0,v:z0},{...at(bx,by,z0),u:ul,v:z0},{...at(bx,by,z1),u:ul,v:z1},{...at(ax,ay,z1),u:0,v:z1}];
  if(clx>x1)worldPolyT(q(x1,y0,x1,y1,wid),col,wn(1,0,0),tex,0,dens,dens);
  if(clx<x0)worldPolyT(q(x0,y1,x0,y0,wid),col,wn(-1,0,0),tex,0,dens,dens);
  if(cly>y1)worldPolyT(q(x1,y1,x0,y1,len),col,wn(0,1,0),tex,0,dens,dens);
  if(cly<y0)worldPolyT(q(x0,y0,x1,y0,len),col,wn(0,-1,0),tex,0,dens,dens);
  if(clz>z1)worldPolyT([at(x0,y0,z1),at(x1,y0,z1),at(x1,y1,z1),at(x0,y1,z1)],tcol,wn(0,0,1),null,0);
  else if(clz<z0)worldPolyT([at(x0,y0,z0),at(x1,y0,z0),at(x1,y1,z0),at(x0,y1,z0)],col,wn(0,0,-1)*.6+.2,null,0);
}
function drawProfileBody(v,P,L,W,F,body,night){
  const hw=W/2,hn=hw*(P.taper||.8),belt=P.belt,bot=P.bottom??2,{at,clx,cly,clz,wn}=F;
  const cL=P.chamfer??1.4,cU=Math.min(1.1,hn*.12);   // bevel on body and roof edges
  const mR=wn(0,1,0),mL=wn(0,-1,0),mUp=wn(0,0,1),lit=night&&P.litGlass;
  const glass=(pts,mul)=>{if(lit)emitLevel=200;const m=matLevel;matLevel=1;fp(pts,lit?GLASS_LIT:GLASS,mul,.5);matLevel=m;emitLevel=0;};
  const pts=P.pts,n=pts.length;
  for(let i=0;i<n-1;i++){
    const x0=pts[i][0]*L,z0=pts[i][1],x1=pts[i+1][0]*L,z1=pts[i+1][1];
    const cabin=Math.max(z0,z1)>belt+.01,bed=P.bed&&P.bed.includes(i),flat=Math.abs(x1-x0)>.01;
    for(const s of[-1,1]){
      const m=s>0?mR:mL,out=s*cly>hw;
      if(flat&&(out||bed)){
        const t0=cabin?Math.min(z0,belt):(bed?z0:z0-cL),t1=cabin?Math.min(z1,belt):(bed?z1:z1-cL);
        fp([at(x0,s*hw,bot),at(x1,s*hw,bot),at(x1,s*hw,t1),at(x0,s*hw,t0)],body,out?m:m*.6);
      }
      if(flat&&!cabin&&!bed&&(s*cly-hw)+(clz-Math.max(z0,z1)+cL)>0)
        fp([at(x0,s*hw,z0-cL),at(x1,s*hw,z1-cL),at(x1,s*(hw-cL),z1),at(x0,s*(hw-cL),z0)],body,wn(0,s*.7,.7));
      if(cabin&&flat){
        const u0=Math.max(belt,z0-cU),u1=Math.max(belt,z1-cU);
        if(s*cly>hn){
          fp([at(x0,s*hn,belt),at(x1,s*hn,belt),at(x1,s*hn,u1),at(x0,s*hn,u0)],body,m);
          if(P.side.includes(i)){const g0=belt+(P.gb??.6),g1=Math.min(z0,z1)-Math.max(P.gt??1.2,cU+.3),yy=s*(hn+.15);if(g1>g0)glass([at(x0+.8,yy,g0),at(x1-.8,yy,g0),at(x1-.8,yy,g1),at(x0+.8,yy,g1)],m*1.05);}
        }
        if((s*cly-hn)+(clz-Math.max(z0,z1)+cU)>0)fp([at(x0,s*hn,u0),at(x1,s*hn,u1),at(x1,s*(hn-cU),z1),at(x0,s*(hn-cU),z0)],body,wn(0,s*.7,.7));
        if(hn<hw&&clz>belt)fp([at(x0,s*hn,belt),at(x1,s*hn,belt),at(x1,s*hw,belt),at(x0,s*hw,belt)],body,mUp);
      }
    }
    if(bed){fp([at(x0,-hw+1,7.5),at(x1,-hw+1,7.5),at(x1,hw-1,7.5),at(x0,hw-1,7.5)],TRIM,mUp);continue;}
    const tx=x1-x0,tz=z1-z0,tl=Math.hypot(tx,tz)||1,nxl=-tz/tl,nzl=tx/tl;
    if(nxl*(clx-x0)+nzl*(clz-z0)>0){
      const wd=cabin?hn-cU:hw-cL,quad=[at(x0,-wd,z0),at(x1,-wd,z1),at(x1,wd,z1),at(x0,wd,z0)];
      if(P.glass.includes(i))glass(quad,wn(nxl,0,nzl)*1.1);else fp(quad,body,wn(nxl,0,nzl));
    }
  }
  // End caps follow the bevelled outline (split at the belt line where the glasshouse narrows).
  const cap=(x,zt,m,frontGlass)=>{
    if(zt<=belt+.01){fp([at(x,hw,bot),at(x,-hw,bot),at(x,-hw,zt-cL),at(x,-hw+cL,zt),at(x,hw-cL,zt),at(x,hw,zt-cL)],body,m);return;}
    fp([at(x,hw,bot),at(x,-hw,bot),at(x,-hw,belt),at(x,hw,belt)],body,m);
    fp([at(x,hn,belt),at(x,-hn,belt),at(x,-hn,zt-cU),at(x,-hn+cU,zt),at(x,hn-cU,zt),at(x,hn,zt-cU)],body,m);
    if(frontGlass)glass([at(x+.2,-hn+1.2,belt-3),at(x+.2,hn-1.2,belt-3),at(x+.2,hn-1.2,zt-1.5),at(x+.2,-hn+1.2,zt-1.5)],m*1.1);
  };
  const xr=pts[0][0]*L,zr=pts[0][1],xf=pts[n-1][0]*L,zf=pts[n-1][1];
  if(clx<xr)cap(xr,zr,wn(-1,0,0),false);
  if(clx>xf)cap(xf,zf,wn(1,0,0),!!P.frontGlass);
  return Object.assign(F,{mR,mL});
}
function vehicleLights(at,xf,xr,W,f0,f1,r0,r1,night){
  emitLevel=night?255:0;
  for(const s of[-1,1])fp([at(xf,s*W*.38,f0),at(xf,s*W*.18,f0),at(xf,s*W*.18,f1),at(xf,s*W*.38,f1)],night?'#fff4d0':'#e9e1bb',1,.8);
  emitLevel=night?170:0;
  for(const s of[-1,1])fp([at(xr,s*W*.42,r0),at(xr,s*W*.22,r0),at(xr,s*W*.22,r1),at(xr,s*W*.42,r1)],night?'#ff5040':'#a84a3e',1,.8);
  emitLevel=0;
}
function drawWheel(F,lx,side,hw,r,wid){
  const A=F.at(lx,side*(hw-wid+.6),r),B=F.at(lx,side*(hw+.6),r);
  const m0=matLevel;matLevel=0;prismW(A,B,r,r,20,F.f,TIRE,null,0,true);matLevel=4;
  if(side*F.cly>hw){
    const o=side*.4,B2={x:B.x+F.r[0]*o,y:B.y+F.r[1]*o,z:B.z+F.r[2]*o};
    prismW(B,B2,r*.6,r*.5,16,F.f,curHub,null,0,true);
  }
  matLevel=m0;
}
function drawVehicleSimple(v,F,L,W,night){
  localBox(F,0,0,L,W,2,12,v.color);
  if(v.type==='bus')localBox(F,0,0,L*.96,W*.96,12,34,v.color);
  else if(v.type==='truck'){localBox(F,-L*.17,0,L*.66,W*.95,6,40,'#a9b4b2');localBox(F,L*.33,0,L*.3,W*.95,12,30,v.color);}
  else{const top=v.type==='van'?25:v.type==='pickup'?18:v.type==='sport'?13.5:15;localBox(F,-L*.04,0,L*.42,W*.8,12,top,'#2d4651');}
  vehicleLights(F.at,L/2+.5,-L/2-.5,W,6,9,6,9,night);
}
function drawPlane(v,night){
  const z=groundZ(v.x,v.y)+v.alt,body=rgbaColor(v.color),F=vehicleFrame(v,z),B=drawProfileBody(v,PROFILES.plane,72,10,F,body,night),at=F.at;
  localBox(F,4,0,20,98,8.5,10.2,'#d8dfe0');
  localBox(F,4,-30,20.4,6,8.4,10.3,'#c0473b');localBox(F,4,30,20.4,6,8.4,10.3,'#c0473b');
  localBox(F,-31,0,8,30,11,12,'#d0d8d8');
  fp([at(-36,0,12),at(-26,0,12.5),at(-31,0,27),at(-36.5,0,27)],body,F.cly>0?B.mR:B.mL);
  emitLevel=night?255:0;
  localBox(F,5,-49.5,3,2,8,10.5,night?'#ff4a3a':'#a84a3e');localBox(F,5,49.5,3,2,8,10.5,night?'#4aff7a':'#4a8a5a');
  emitLevel=0;
  localBox(F,37,0,3,4,9,13,'#30383b');
  if(v===currentVehicle||Math.abs(v.speed)>2){
    const disc=[];for(let k=0;k<20;k++){const a=k/20*Math.PI*2;disc.push(at(38.6,Math.cos(a)*11,11+Math.sin(a)*11));}
    deferredTrans.push(()=>fp(disc,'rgba(40,44,46,.28)'));
  }else{
    fp([at(38.6,-11,10.4),at(38.6,11,10.4),at(38.6,11,11.6),at(38.6,-11,11.6)],TRIM);
    fp([at(38.6,-.6,0),at(38.6,.6,0),at(38.6,.6,22),at(38.6,-.6,22)],TRIM);
  }
  if(v.alt<25)for(const[lx,ly]of[[22,0],[-2,-9],[-2,9]]){localBox(F,lx,ly,1.2,1.2,2,5,'#4a5054');localBox(F,lx,ly,4,1.8,0,3.2,'#181c1e');}
}
function drawTowTruck(v,F,L,W,night){
  const body=rgbaColor(v.damage>.6?shade(v.color,.7):v.color);
  localBox(F,0,0,L*.98,W*.72,3,6.5,'#22282a');
  localBox(F,-L*.24,0,L*.52,W*.96,6.5,10,'#3a3f42','#4a5054',T.metal,64/24);           // rear deck
  localBox(F,-L*.02,0,L*.05,W*.9,6.5,22,'#3a3f42');                                     // headboard
  const B=drawProfileBody(v,PROFILES.tow,L,W,F,body,night),at=F.at;
  // crane boom from the deck out over the tail, with a cable and hook
  const b0=at(-L*.06,0,12),b1=at(-L*.47,0,23),hk=at(-L*.5,0,9);
  prismW(b0,b1,1.6,1.1,6,F.r,'#c9a23a');
  prismW(b1,hk,.25,.25,4,F.r,'#2a2d30');
  localBox(F,-L*.5,0,2.2,6,7,9.5,'#2a2d30');
  // roof light bar, flashing amber while on a call
  const flash=v.service&&Math.sin(elapsed*11)>0;
  localBox(F,L*.16,0,4,W*.7,26,27.2,'#22282a');
  emitLevel=v.service||night?255:0;
  for(const s of[-1,1])localBox(F,L*.16,s*W*.22,3.4,W*.24,27.2,29,(s>0)===flash&&v.service?'#ffb21f':'#7a5410');
  emitLevel=0;
  localBox(F,L/2-1.2,0,3.2,W+.8,2.5,5.8,'#2a2f31');
  if(B.clx>L/2)fp([at(L/2+.45,-W*.14,7),at(L/2+.45,W*.14,7),at(L/2+.45,W*.14,10),at(L/2+.45,-W*.14,10)],TRIM,1,.6);
  vehicleLights(at,L/2+.45,-L/2-.45,W,6.5,10,7,10,night);
  for(const s of[-1,1])localBox(F,L*.34,s*(W/2+1.1),1.3,1.9,17,18.6,body);
  for(const lx of PROFILES.tow.axles)for(const s of[-1,1])drawWheel(F,lx*L,s,W/2,4.6,4);
}
function drawVehicle(v,night,c,near){
  matLevel=2;try{drawVehicleBody(v,night,c,near);}finally{matLevel=0;}
}
function drawVehicleBody(v,night,c,near){
  if(v.type==='plane'){drawPlane(v,night);return;}
  const sp=TYPES[v.type],L=sp.length,W=sp.width,fresh=v.z!==undefined||v.type==='plane',base=fresh?vehBaseRaw(v):groundZ(v.x,v.y);
  const F=vehicleFrame(fresh?v:{x:v.x,y:v.y,a:v.a},base);curHub=HUBS[v.wheel|0]||HUBS[0];
  if(!near){drawVehicleSimple(v,F,L,W,night);return;}
  if(v.type==='tow'){drawTowTruck(v,F,L,W,night);return;}
  const P=PROFILES[v.type],body=rgbaColor(v.damage>.6?shade(v.color,.7):v.color),truck=v.type==='truck';
  if(truck){localBox(F,0,0,L*.98,W*.7,3,6.5,'#22282a');localBox(F,-L*.17,0,L*.66,W*.96,6.5,40,'#a9b4b2','#bcc5c2',T.metal,64/24);}
  const B=drawProfileBody(v,P,L,W*(truck?.94:1),F,body,night),at=F.at;
  localBox(F,L/2-1.2,0,3.2,W+.8,2.5,5.8,'#2a2f31');
  if(!truck)localBox(F,-L/2+1.2,0,3.2,W+.8,2.5,5.8,'#2a2f31');
  if(B.clx>L/2)fp([at(L/2+.45,-W*.14,P.lz[0]),at(L/2+.45,W*.14,P.lz[0]),at(L/2+.45,W*.14,P.lz[1]),at(L/2+.45,-W*.14,P.lz[1])],TRIM,1,.6);
  if(B.clx<-L/2)fp([at(-L/2-.45,-2.6,P.lz[2]+.1),at(-L/2-.45,2.6,P.lz[2]+.1),at(-L/2-.45,2.6,P.lz[3]-.1),at(-L/2-.45,-2.6,P.lz[3]-.1)],PLATE,1,.6);
  vehicleLights(at,L/2+.45,-L/2-.45,W,P.lz[0],P.lz[1],P.lz[2],P.lz[3],night);
  const mz=v.type==='bus'?20:P.belt;
  for(const s of[-1,1])localBox(F,P.mirror*L,s*(W/2+1.1),1.3,1.9,mz+.9,mz+2.4,v.type==='bus'?'#22282a':body);
  if(v.type==='bus'&&B.clx>L/2){emitLevel=night?255:0;fp([at(L/2+.5,-W*.3,29.5),at(L/2+.5,W*.3,29.5),at(L/2+.5,W*.3,31.6),at(L/2+.5,-W*.3,31.6)],night?'#ffb347':'#c98b2a',1,.9);emitLevel=0;}
  if(!truck&&v.type!=='bus'){
    // body detail on the visible flank: wheel arches, door shut-lines, a chrome rubbing strip
    const hw=W/2,s=F.cly>0?1:-1,y=s*(hw+.07),bot=P.bottom??2,arch=shade(v.color,.32),seam=shade(v.color,.5);
    if(s*F.cly>hw){
      for(const ax of P.axles){const cx=ax*L,R=P.wheel+1.5,pts=[];for(let k=0;k<=8;k++){const t=k/8*Math.PI;pts.push(at(cx+Math.cos(t)*R,y,P.wheel+Math.sin(t)*R));}fp(pts,arch,1,.6);}
      const front=P.axles[1]*L-P.wheel-2.2,rear=P.axles[0]*L+P.wheel+2.2,mid=(front+rear)/2,dz=P.belt-.4;
      for(const sx of v.type==='van'||v.type==='pickup'?[front,mid]:[front,mid,rear])fp([at(sx-.2,y+s*.02,bot+1.2),at(sx+.2,y+s*.02,bot+1.2),at(sx+.2,y+s*.02,dz),at(sx-.2,y+s*.02,dz)],seam,1,.7);
      matLevel=4;fp([at(-L*.42,y+s*.03,P.belt-2.6),at(L*.42,y+s*.03,P.belt-2.6),at(L*.42,y+s*.03,P.belt-2.1),at(-L*.42,y+s*.03,P.belt-2.1)],'#c9d0d3',F.wn(0,s,0),.8);matLevel=2;
    }
  }
  for(const lx of P.axles)for(const s of[-1,1])drawWheel(F,lx*L,s,W/2,P.wheel,4);
  if(v.pursuit)drawLightBar(F,L,W,P.pts.reduce((m,p)=>Math.max(m,p[1]),0)+.2,true);
}
// ---- stunt ramps ------------------------------------------------------------------
function drawRamp(r,c){
  const b=r.corners.map(p=>({x:p.x,y:p.y,z:surfZ(p.x,p.y)})),t1={...b[1],z:b[1].z+r.height},t2={...b[2],z:b[2].z+r.height};
  const dx=c.x-r.x,dy=c.y-r.y,clx=dx*r.ca+dy*r.sa,cly=-dx*r.sa+dy*r.ca,tl=Math.hypot(r.len,r.height),nlx=-r.height/tl,nlz=r.len/tl;
  worldPolyT([{...b[0],u:0,v:0},{...t1,u:tl,v:0},{...t2,u:tl,v:r.wid},{...b[3],u:0,v:r.wid}],'#c9a440',shadeN(r.ca*nlx,r.sa*nlx,nlz),T.metal,.5,64/90,64/40);
  if(cly<-r.wid/2)worldPolyT([b[0],b[1],t1],'#8e8a7c',shadeN(r.sa,-r.ca,0),T.concrete,0,64/40,64/40);
  if(cly>r.wid/2)worldPolyT([b[3],b[2],t2],'#8e8a7c',shadeN(-r.sa,r.ca,0),T.concrete,0,64/40,64/40);
  if(clx>r.len/2){
    const m=shadeN(r.ca,r.sa,0);
    for(let i=0;i<10;i++){
      const s0=i/10,s1=(i+1)/10,P=s=>({x:b[1].x+(b[2].x-b[1].x)*s,y:b[1].y+(b[2].y-b[1].y)*s,z:b[1].z+(b[2].z-b[1].z)*s});
      const p0=P(s0),p1=P(s1);
      worldPolyT([p0,p1,{...p1,z:p1.z+r.height},{...p0,z:p0.z+r.height}],i&1?'#22252a':'#e0b640',m,null,0);
    }
  }
  for(let i=0;i<8;i++){                                           // hazard chevrons painted on the lip
    const s0=i/8,s1=s0+1/16,P=(s,back)=>{const x=t1.x+(t2.x-t1.x)*s-r.ca*back,y=t1.y+(t2.y-t1.y)*s-r.sa*back;return{x,y,z:surfZ(x,y)+rampHeight(x,y)+.15};};
    fp([P(s0,0),P(s1,0),P(s1,10),P(s0,10)],'#1f2226',shadeN(r.ca*nlx,r.sa*nlx,nlz),.8);
  }
}
// People: jointed low-poly figures. Thighs/shins and upper/lower arms are tapered
// prisms driven by the walk cycle (knees and elbows bend), with an ellipsoid head,
// hair, eyes, hands and shoes. Three levels of detail by distance.
const SHOES=['#1f2326','#e8e4da','#5a3b28','#2c3e57'];
function drawPed(p,lod){
  if(p.scale===undefined){
    const h=k=>hash3(p.ri*131+k,Math.round(p.phase*1000),Math.round(p.speed*100));
    p.scale=.92+h(1)*.16;p.build=.9+h(2)*.24;p.longHair=h(3)<.38;p.sleeve=h(4)<.55;p.shoe=SHOES[Math.floor(h(5)*4)];
  }
  const base=groundZ(p.x,p.y),ca=Math.cos(p.a),sa=Math.sin(p.a);
  if(lod===0&&p.down>0){worldBox({x:p.x+ca*0,y:p.y+sa*0},p.a,18,5,base+.5,base+3,p.shirt);return;}
  if(lod===0){worldBox(p,p.a,4.2,6,base,base+8.5,p.pants);worldBox(p,p.a,4,6.6,base+8.5,base+15,p.shirt);worldBox(p,p.a,3.4,3.4,base+15.3,base+18.8,p.skin,p.hair);return;}
  const sc=p.scale,bw=p.build,fw=[ca,sa,0],rt=[-sa,ca,0],hi=lod===2,n=hi?8:6;
  const down=p.down>0;
  const L=down?(lx,ly,lz)=>({x:p.x+(ca*(lz-9.5)-sa*ly)*sc,y:p.y+(sa*(lz-9.5)+ca*ly)*sc,z:base+1.4+(lx+1.2)*sc*.55}):(lx,ly,lz)=>({x:p.x+(ca*lx-sa*ly)*sc,y:p.y+(sa*lx+ca*ly)*sc,z:base+lz*sc});
  const run=down?0:p.panic>0?1.5:1,ph=down?0:p.phase,sw=Math.sin(ph)*.42*run,bob=Math.abs(Math.cos(ph))*.35*run;
  for(const s of[-1,1]){
    const a=s*sw,b=a-(.12+.55*Math.max(0,-s*Math.cos(ph))*run);
    const hip=[0,s*1.35*bw,9.4+bob],knee=[Math.sin(a)*4.4,hip[1],hip[2]-Math.cos(a)*4.4],foot=[knee[0]+Math.sin(b)*4.4,hip[1],knee[2]-Math.cos(b)*4.4];
    prismW(L(...hip),L(...knee),1.3*bw,1.05,n,rt,p.pants);
    prismW(L(...knee),L(...foot),1.02,.78,n,rt,p.pants);
    if(hi)prismW(L(foot[0]-.7,foot[1],foot[2]+.1),L(foot[0]+2.3,foot[1],foot[2]+.1),.75,.68,7,[0,0,1],p.shoe,null,0,true,1.1);
  }
  prismW(L(0,0,8.6+bob),L(0,0,10.4+bob),2.35*bw,2.45*bw,n+2,rt,p.pants,null,0,false,.62);
  prismW(L(0,0,10.2+bob),L(.1,0,15.4+bob),2.4*bw,3.2*bw,n+2,rt,p.shirt,null,0,true,.58);
  prismW(L(.1,0,15.3+bob),L(.15,0,16.6+bob),.72,.68,n,rt,p.skin);
  for(const s of[-1,1]){
    const a=-s*sw*.85,e=.3+.25*run,sh=[0,s*3.45*bw,14.9+bob];
    const el=[Math.sin(a)*3.6,sh[1]+s*.3,sh[2]-Math.cos(a)*3.6],ha=[el[0]+Math.sin(a+e)*3.3,el[1]+s*.1,el[2]-Math.cos(a+e)*3.3];
    prismW(L(...sh),L(...el),.95,.78,n,rt,p.shirt);
    prismW(L(...el),L(...ha),.72,.58,n,rt,p.sleeve?p.shirt:p.skin);
    if(hi)ellipsoidW(L(ha[0]+Math.sin(a+e)*.5,ha[1],ha[2]-Math.cos(a+e)*.5),fw,rt,.62*sc,.48*sc,.78*sc,7,3,p.skin);
  }
  const H=L(.2,0,18.15+bob),hu=hi?14:9,hv=hi?9:4;
  ellipsoidW(H,fw,rt,1.7*sc,1.55*sc,2*sc,hu,hv,p.skin);
  const Hb={x:H.x-fw[0]*.18*sc,y:H.y-fw[1]*.18*sc,z:H.z+.12*sc};
  ellipsoidW(Hb,fw,rt,1.84*sc,1.7*sc,2.12*sc,hu,2,p.hair,.42,Math.PI/2);
  ellipsoidW(Hb,fw,rt,1.84*sc,1.7*sc,2.12*sc,hi?9:6,hi?4:3,p.hair,p.longHair?-1.25:-.55,.5,Math.PI*.55,Math.PI*1.45);
  if(hi){
    const c=activeCamera;
    if((c.x-H.x)*fw[0]+(c.y-H.y)*fw[1]>0)for(const s of[-1,1]){
      const e=L(.2+1.6,s*.52,18.4+bob),w=.17*sc,hh=.13*sc;
      fp([{x:e.x-rt[0]*w,y:e.y-rt[1]*w,z:e.z-hh},{x:e.x+rt[0]*w,y:e.y+rt[1]*w,z:e.z-hh},{x:e.x+rt[0]*w,y:e.y+rt[1]*w,z:e.z+hh},{x:e.x-rt[0]*w,y:e.y-rt[1]*w,z:e.z+hh}],'#2a2420',1,.6);
    }
    prismW(L(.2+1.5,0,18.05+bob),L(.2+2.05,0,17.75+bob),.34,.14,6,[0,0,1],shade(p.skin,.88));
  }
}
function groundPoly(pts2,offset,color,bias){worldPoly(pts2.map(p=>({x:p.x,y:p.y,z:groundZ(p.x,p.y)+offset})),color,null,1,bias);}
function lightPool(x,y,r,level){
  const pts=[];for(let i=0;i<16;i++){const a=i/16*Math.PI*2;pts.push({x:x+Math.cos(a)*r,y:y+Math.sin(a)*r});}
  emitLevel=level;groundPoly(pts,.5,'rgba(255,220,160,.06)',1.5);emitLevel=0;
}
function headlightPool(v,night){
  const sp=TYPES[v.type],L=sp.length,W=sp.width,ca=Math.cos(v.a),sa=Math.sin(v.a),at=(lx,ly)=>({x:v.x+ca*lx-sa*ly,y:v.y+sa*lx+ca*ly});
  for(const[spread,lev]of[[1,34],[.55,40]]){
    const sl=[[L/2,W*.42*spread],[L/2+30,W*.95*spread],[L/2+70,W*1.6*spread],[L/2+115,W*2.1*spread],[L/2+165,W*2.5*spread]];
    for(let i=0;i<4;i++){const[l0,w0]=sl[i],[l1,w1]=sl[i+1];emitLevel=Math.round(lev*(1-i*.22)*night);groundPoly([at(l0,-w0),at(l1,-w1),at(l1,w1),at(l0,w0)],.5,'rgba(255,240,200,.04)',1.5);}
  }
  emitLevel=0;
}
function blobShadow(x,y,a,L,W,color){
  const ca=Math.cos(a),sa=Math.sin(a),pts=[],hl=L/2+1.5,hw=W/2+1.5,cr=Math.min(hl,hw)*.45;
  const corners=[[hl-cr,hw],[-hl+cr,hw],[-hl,hw-cr],[-hl,-hw+cr],[-hl+cr,-hw],[hl-cr,-hw],[hl,-hw+cr],[hl,hw-cr]];
  for(const[lx,ly]of corners)pts.push({x:x+ca*lx-sa*ly,y:y+sa*lx+ca*ly});
  groundPoly(pts,.35,color,1.5);
}

// ---- v9.2: sun-projected building shadows -------------------------------------
let shadowDir={x:0,y:0,k:0};
function hull2(pts){
  pts=pts.slice().sort((a,b)=>a.x-b.x||a.y-b.y);
  const cr=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x),lo=[],up=[];
  for(const p of pts){while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p);}
  for(let i=pts.length-1;i>=0;i--){const p=pts[i];while(up.length>=2&&cr(up[up.length-2],up[up.length-1],p)<=0)up.pop();up.push(p);}
  up.pop();lo.pop();return lo.concat(up);
}
// Fill a ground polygon as subdivided triangles so it hugs kerbs and slopes.
function groundFill(poly,off,color,bias,step=110){
  let cx=0,cy=0;for(const p of poly){cx+=p.x;cy+=p.y;}cx/=poly.length;cy/=poly.length;
  const Z=(x,y)=>({x,y,z:groundZ(x,y)+off});
  for(let i=0;i<poly.length;i++){
    const A={x:cx,y:cy},B=poly[i],C=poly[(i+1)%poly.length],n=clamp(Math.ceil(Math.max(Math.hypot(B.x-A.x,B.y-A.y),Math.hypot(C.x-A.x,C.y-A.y))/step),1,5);
    const P=(a,b)=>Z(A.x+(B.x-A.x)*a/n+(C.x-A.x)*b/n,A.y+(B.y-A.y)*a/n+(C.y-A.y)*b/n);
    for(let a=0;a<n;a++)for(let b=0;b<n-a;b++){
      worldPoly([P(a,b),P(a+1,b),P(a,b+1)],color,null,1,bias);
      if(a+b<n-1)worldPoly([P(a+1,b),P(a+1,b+1),P(a,b+1)],color,null,1,bias);
    }
  }
}
function drawBuildingShadows(c){
  const s=env.sunDir;if(s[2]<.05)return;
  const strength=smooth01((s[2]-.05)/.14)*.36;if(strength<.02)return;
  const color=`rgba(14,22,34,${strength.toFixed(3)})`;
  matLevel=255;
  for(const b of buildings){
    const cx=b.x+b.w/2,cy=b.y+b.h/2;if(Math.abs(cx-c.x)>2700||Math.abs(cy-c.y)>2700)continue;
    const st=buildingStyle(b),gmin=Math.min(b.g00,b.g10,b.g11,b.g01),Hh=b.top+(st.pitched?st.ridgeH*.55:0)-gmin;
    const ox=shadowDir.x*Hh,oy=shadowDir.y*Hh,len=Math.hypot(ox,oy);
    if(!inFrustum(cx+ox/2,cy+oy/2,Math.max(b.w,b.h)*.75+len/2))continue;
    const q=[{x:b.x,y:b.y},{x:b.x+b.w,y:b.y},{x:b.x+b.w,y:b.y+b.h},{x:b.x,y:b.y+b.h}];
    groundFill(hull2(q.concat(q.map(p=>({x:p.x+ox,y:p.y+oy})))),.35,color,9.6);
  }
  matLevel=0;
}

// ---- v9.2: street detail — zebra crossings, traffic signals, kerbside furniture --
const STREET={crossings:[],signals:[],props:[],manholes:[]};
function buildStreetDetail(){
  for(const k in STREET)STREET[k].length=0;
  const rr=rngFactory((W.seedNumber()^0x51ab7)>>>0),seen=[];
  for(const r of roadPaths){
    if(!r.grid)continue;
    for(const j of r.junctions){
      const o=roadPaths[j.to];if(!o||!o.grid||j.end)continue;
      for(const sd of[-1,1]){const sc=j.s+sd*(o.half+15);if(sc>12&&sc<r.len-12){const q=sampleRoad(r,sc);STREET.crossings.push({x:q.x,y:q.y,tx:q.tx,ty:q.ty,half:r.half});}}
    }
  }
  for(const S of W.SIGNALS){
    const r=roadPaths[S.roads[0]],o=roadPaths[S.roads[1]],P=sampleRoad(r,S.s[0]),Q=sampleRoad(o,S.s[1]);
    for(const sx of[-1,1])for(const sy of[-1,1]){
      const x=P.x+P.tx*sx*(o.half+9)-P.ty*sy*(r.half+9),y=P.y+P.ty*sx*(o.half+9)+P.tx*sy*(r.half+9);
      const os=Math.sign((x-P.x)*Q.tx+(y-P.y)*Q.ty)||1;
      STREET.signals.push({x,y,f1:Math.atan2(P.ty*sx,P.tx*sx),f2:Math.atan2(Q.ty*os,Q.tx*os),S});
    }
  }
  for(const r of roadPaths){
    for(let s0=60+rr()*120;s0<r.len-60;s0+=150+rr()*170){
      if(r.junctions.some(j=>Math.abs(j.s-s0)<80))continue;
      const p=sampleRoad(r,s0),side=rr()<.5?1:-1,lat=r.half+16,x=p.x-p.ty*side*lat,y=p.y+p.tx*side*lat;
      if(W.onOtherRoad(x,y,r.index,10)||W.overlapsBuilding(x-8,y-8,16,16,4)||x>riverShoreX(y)-40||inRect(x,y,airport,20)||lamps.some(l=>Math.abs(l.x-x)<16&&Math.abs(l.y-y)<16))continue;
      const roll=rr(),major=r.kind!=='local';
      const t=major&&roll<.16&&!W.overlapsBuilding(x-16,y-16,32,32,4)?'shelter':roll<.42?'hydrant':roll<.72?'bin':'bench';
      STREET.props.push({t,x,y,a:Math.atan2(p.ty,p.tx),nx:-p.ty*side,ny:p.tx*side});
    }
    for(let s0=90+rr()*200;s0<r.len-40;s0+=300+rr()*320){const p=sampleRoad(r,s0),l=(rr()<.5?-1:1)*r.width*.2;STREET.manholes.push({x:p.x-p.ty*l,y:p.y+p.tx*l});}
  }
}
function drawStreetGround(c){
  const d2=(x,y)=>(x-c.x)**2+(y-c.y)**2;
  for(const k of STREET.crossings){
    if(d2(k.x,k.y)>1700*1700||!inFrustum(k.x,k.y,60))continue;
    const a={x:k.x-k.tx*8,y:k.y-k.ty*8},b={x:k.x+k.tx*8,y:k.y+k.ty*8};
    for(let l=-k.half+6;l<=k.half-6;l+=7.5)roadStrip(a,b,4.2,3.08,'rgba(238,238,228,.86)',9,l);
    roadStrip({x:k.x-k.tx*11,y:k.y-k.ty*11},{x:k.x-k.tx*10,y:k.y-k.ty*10},k.half*2-6,3.08,'rgba(238,238,228,.6)',9,0);
  }
  for(const m of STREET.manholes){
    if(d2(m.x,m.y)>650*650||!inFrustum(m.x,m.y,10))continue;
    const pts=[];for(let i=0;i<12;i++){const a=i/12*Math.PI*2;pts.push({x:m.x+Math.cos(a)*3.4,y:m.y+Math.sin(a)*3.4});}
    matLevel=4;groundPoly(pts,.25,'#3b4044',8.8);matLevel=0;
  }
}
const sigTime=()=>mode==='online'&&serverTimeOffset!==null?serverNow():(sim?sim.elapsed:elapsed);
const SIG_ON=['#ff3b2f','#ffb000','#3cff7a'],SIG_OFF=['#3a1d1b','#3a2c12','#163021'];
function drawSignalHead(x,y,z,face,state,night){
  const f=[Math.cos(face),Math.sin(face)];
  matLevel=4;worldBox({x:x+f[0]*1.2,y:y+f[1]*1.2},face,2.6,3.8,z,z+10.5,'#23292c');matLevel=0;
  for(let k=0;k<3;k++){const on=state===2-k,zz=z+8.2-k*3;emitLevel=on?255:0;worldBox({x:x+f[0]*2.7,y:y+f[1]*2.7},face,.5,2.2,zz-1,zz+1,on?SIG_ON[2-k]:SIG_OFF[2-k]);emitLevel=0;}
}
function drawStreetProps(c,night){
  const d2=(x,y)=>(x-c.x)**2+(y-c.y)**2;
  for(const s of STREET.signals){
    if(d2(s.x,s.y)>1500*1500||!inFrustum(s.x,s.y,30))continue;
    const g=groundZ(s.x,s.y);
    matLevel=4;prismW({x:s.x,y:s.y,z:g},{x:s.x,y:s.y,z:g+40},1,.8,7,[1,0,0],'#2c3336');matLevel=0;
    const tt=sigTime();
    drawSignalHead(s.x,s.y,g+29,s.f1,W.signalState(s.S,tt,0),night);
    drawSignalHead(s.x,s.y,g+17,s.f2,W.signalState(s.S,tt,1),night);
  }
  for(const p of STREET.props){
    const dd=d2(p.x,p.y);if(dd>760*760||!inFrustum(p.x,p.y,20))continue;
    const g=groundZ(p.x,p.y),B=(l,z)=>({x:p.x+p.nx*l,y:p.y+p.ny*l,z:g+z});
    if(p.t==='hydrant'){
      prismW({x:p.x,y:p.y,z:g},{x:p.x,y:p.y,z:g+5.2},1.5,1.35,8,[1,0,0],'#b8322a');
      prismW({x:p.x,y:p.y,z:g+5.2},{x:p.x,y:p.y,z:g+6.8},1.5,.5,8,[1,0,0],'#c23a30',null,0,true);
      prismW({x:p.x-p.nx*1.2,y:p.y-p.ny*1.2,z:g+3.6},{x:p.x-p.nx*2.6,y:p.y-p.ny*2.6,z:g+3.6},.6,.6,6,[0,0,1],'#9a2a22',null,0,true);
    }else if(p.t==='bin'){
      prismW({x:p.x,y:p.y,z:g},{x:p.x,y:p.y,z:g+6.6},1.9,2.1,9,[1,0,0],'#2f4a3a');
      prismW({x:p.x,y:p.y,z:g+6.6},{x:p.x,y:p.y,z:g+7.4},2.2,2.0,9,[1,0,0],'#1f2b24',null,0,true);
    }else if(p.t==='bench'){
      worldBox(B(0,0),p.a,13,3.2,g+3.4,g+4.2,'#7a5a3a',null,T.bark,64/20);
      worldBox(B(1.6,0),p.a,13,.8,g+4.2,g+8.4,'#7a5a3a',null,T.bark,64/20);
      for(const e of[-5,5]){const cx=p.x+Math.cos(p.a)*e,cy=p.y+Math.sin(p.a)*e;worldBox({x:cx,y:cy},p.a,.8,3,g,g+3.4,'#2d3437');}
    }else{
      const ca=Math.cos(p.a),sa=Math.sin(p.a);
      for(const e of[-10,10]){const cx=p.x+ca*e+p.nx*3,cy=p.y+sa*e+p.ny*3;matLevel=4;worldBox({x:cx,y:cy},p.a,.9,.9,g,g+17,'#3b4448');matLevel=0;}
      worldBox({x:p.x+p.nx*1.5,y:p.y+p.ny*1.5},p.a,25,9,g+17,g+18.4,'#323a3e');
      matLevel=1;worldBox({x:p.x+p.nx*3.4,y:p.y+p.ny*3.4},p.a,20,.5,g+2,g+16,[120,150,160,.42]);matLevel=0;
      worldBox({x:p.x+p.nx*2,y:p.y+p.ny*2},p.a,14,2.6,g+3.6,g+4.4,'#6f7a7e');
      emitLevel=night?180:0;worldBox({x:p.x+p.nx*3.2,y:p.y+p.ny*3.2},p.a,6,.7,g+6,g+13,night?'#e8f0ff':'#c9d4da');emitLevel=0;
    }
  }
}

// ---- v9 props: race start flags, pursuit light bars, objective beams -----------
function drawRaceFlag(R, c) {
  const nx = -Math.sin(R.a), ny = Math.cos(R.a), x = R.x + nx * 62, y = R.y + ny * 62, base = groundZ(x, y);
  worldBox({ x, y }, 0, 2.2, 2.2, base, base + 46, '#d9dde0');
  const ux = Math.cos(R.a), uy = Math.sin(R.a), wave = Math.sin(elapsed * 3 + R.id) * 1.5;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
    const u0 = 1.2 + i * 3.4, u1 = u0 + 3.4, z0 = base + 44 - j * 3.4, z1 = z0 - 3.4, w0 = wave * i / 6, w1 = wave * (i + 1) / 6;
    const P = (u, z, w) => ({ x: x + ux * u + nx * w, y: y + uy * u + ny * w, z });
    fp([P(u0, z0, w0), P(u1, z0, w1), P(u1, z1, w1), P(u0, z1, w0)], (i + j) & 1 ? '#15181b' : '#f4f4ee', 1, .3);
  }
  const live = publicActs.find(a => a.kind === 'race' && a.race === R.id && a.phase === 'lobby');
  if (live) { emitLevel = 200; const ring = []; for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; ring.push({ x: R.x + Math.cos(a) * 230, y: R.y + Math.sin(a) * 230 }); } groundPoly(ring, .6, 'rgba(255,255,255,.16)', 1.5); emitLevel = 0; }
}
function drawLightBar(F, L, W, roofZ, pursuit) {
  const flash = Math.sin(elapsed * 14) > 0;
  localBox(F, L * .02, 0, 4, W * .72, roofZ, roofZ + 1.2, '#1a1d20');
  emitLevel = 255;
  for (const s of [-1, 1]) localBox(F, L * .02, s * W * .2, 3.4, W * .3, roofZ + 1.2, roofZ + 3, (s > 0) === flash ? (pursuit ? '#ff3030' : '#ffb21f') : (pursuit ? '#2f5bff' : '#7a5410'));
  emitLevel = 0;
}
function beam(x, y, rgba, top, label) {
  const base = groundZ(x, y);
  emitLevel = 200;
  worldBox({ x, y }, elapsed * .6, 26, 26, base + 4, base + top, rgba[0], rgba[1]);
  const ring = []; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; ring.push({ x: x + Math.cos(a) * 62, y: y + Math.sin(a) * 62 }); }
  groundPoly(ring, .6, rgba[2], 1.5);
  emitLevel = 0;
}
const BEAM_GOLD = ['rgba(245,197,107,.26)', 'rgba(255,220,140,.35)', 'rgba(245,197,107,.30)'];
const BEAM_GREEN = ['rgba(107,227,143,.26)', 'rgba(150,255,180,.35)', 'rgba(107,227,143,.30)'];
const BEAM_CHECK = ['rgba(240,240,240,.24)', 'rgba(255,255,255,.35)', 'rgba(240,240,240,.28)'];
const BEAM_RED = ['rgba(255,90,80,.22)', 'rgba(255,120,110,.32)', 'rgba(255,90,80,.26)'];
// The single place the HUD, radar and 3D beam agree on "where should I go next".
function objectiveTarget() {
  const s = status;
  if (s.act && s.act.kind === 'race') {
    const R = RACES[s.act.race]; if (!R) return null;
    if (s.act.phase === 'lobby' || s.act.phase === 'countdown') return { x: R.x, y: R.y, beam: BEAM_CHECK, color: '#f4f4ee', label: R.name };
    const cp = R.checkpoints[Math.min(s.act.cp, R.checkpoints.length - 1)];
    return cp && !s.act.done ? { x: cp.x, y: cp.y, beam: s.act.cp === R.checkpoints.length - 1 ? BEAM_GOLD : BEAM_CHECK, color: '#f4f4ee', label: `CP ${s.act.cp + 1}/${s.act.of}` } : null;
  }
  if (s.act && s.act.kind === 'derby') return { x: yard.x + yard.w / 2, y: yard.y + yard.h / 2, beam: BEAM_RED, color: '#ff7a6b', label: 'DERBY', noBeam: s.act.phase === 'running' };
  if (s.act && s.act.kind === 'getaway' && s.act.role === 'chaser') return { x: s.act.rx, y: s.act.ry, beam: BEAM_RED, color: '#ff5a50', label: 'RUNNER', noBeam: true };
  if (s.taxi && s.taxi.x !== undefined && s.taxi.phase !== 'find') return { x: s.taxi.x, y: s.taxi.y, beam: s.taxi.phase === 'ride' ? BEAM_GOLD : BEAM_GREEN, color: s.taxi.phase === 'ride' ? '#f5c56b' : '#6be38f', label: s.taxi.phase === 'ride' ? 'DROP-OFF' : 'FARE' };
  if (s.tow && s.tow.mx !== undefined) return { x: s.tow.mx, y: s.tow.my, beam: BEAM_GREEN, color: '#6be38f', label: s.tow.mech, noBeam: true };
  if (s.job) return { x: s.job.x, y: s.job.y, beam: BEAM_GOLD, color: '#f5c56b', label: s.job.district };
  return null;
}
let curHub = [168, 176, 178, 1];
const HUBS = [[168, 176, 178, 1], [232, 238, 240, 1], [36, 40, 44, 1], [217, 178, 74, 1]];
const visibleVeh = v => !v.hidden;
function drawObjects(c) {
  const night = env.night > .3, dist2 = (x, y) => (x - c.x) ** 2 + (y - c.y) ** 2;
  for (const b of buildings) {
    const x = b.x + b.w / 2, y = b.y + b.h / 2, rad = Math.max(b.w, b.h), d2 = dist2(x, y);
    if (!inFrustum(x, y, rad) || d2 > (DRAW_FAR + rad) ** 2) continue;
    drawBuilding(b, c, night, d2 < 1500 * 1500);
  }
  for (const t of trees) { const d2 = dist2(t.x, t.y); if (inFrustum(t.x, t.y, 90) && d2 < 6800 * 6800) drawTree(t, c, d2); }
  for (const l of lamps) if (inFrustum(l.x, l.y, 40) && dist2(l.x, l.y) < 4200 * 4200) drawLamp(l, c, night);
  for (const r of RAMPS) if (inFrustum(r.x, r.y, r.rad) && dist2(r.x, r.y) < 5600 * 5600) drawRamp(r, c);
  for (const R of RACES) if (inFrustum(R.x, R.y, 120) && dist2(R.x, R.y) < 4000 * 4000) drawRaceFlag(R, c);
  drawStreetProps(c, night);
  const tt = riding ? towTruck() : null;
  for (const v of vehicles) {
    if (v.hidden) continue;
    // Third-person: your vehicle is world geometry. First-person: the cockpit overlay replaces it.
    if ((cameraMode === 'first' && v === currentVehicle) || (cameraMode === 'first' && v === tt)) continue;
    const d2 = dist2(v.x, v.y); if (inFrustum(v.x, v.y, 150) && d2 < 7000 * 7000) drawVehicle(v, night, c, d2 < 1050 * 1050);
  }
  for (const p of peds) { if (p.hidden) continue; const d2 = dist2(p.x, p.y); if (inFrustum(p.x, p.y, 20) && d2 < 3000 * 3000) drawPed(p, d2 < 360 * 360 ? 2 : d2 < 850 * 850 ? 1 : 0); }
  if (cameraMode === 'third' && !currentVehicle && !riding && inFrustum(localAvatar.x, localAvatar.y, 28)) drawPed(localAvatar, 2);
  for (const p of remotePlayers.values()) {
    if (p.vehicleId !== null && p.vehicleId !== undefined || p.riding) continue;
    const d2 = dist2(p.x, p.y); if (!inFrustum(p.x, p.y, 100) || d2 > 4400 * 4400) continue;
    drawPed(p, d2 < 360 * 360 ? 2 : d2 < 850 * 850 ? 1 : 0);
  }
}
function drawTranslucent(c) {
  const n = env.night, dist2 = (x, y) => (x - c.x) ** 2 + (y - c.y) ** 2;
  for (const v of vehicles) {
    if (v.hidden || dist2(v.x, v.y) > 1500 * 1500 || !inFrustum(v.x, v.y, 120)) continue;
    const sp = TYPES[v.type];
    if (v.type === 'plane') { if (v.alt < 120) blobShadow(v.x, v.y, v.a, 54, v.alt < 20 ? 80 : 50, v.alt < 20 ? 'rgba(8,12,14,.26)' : 'rgba(8,12,14,.14)'); }
    else blobShadow(v.x, v.y, v.a, sp.length, sp.width, v.air ? 'rgba(8,12,14,.18)' : 'rgba(8,12,14,.34)');
  }
  for (const p of peds) if (!p.hidden && dist2(p.x, p.y) < 800 * 800 && inFrustum(p.x, p.y, 20)) blobShadow(p.x, p.y, p.a, 4, 5, 'rgba(8,12,14,.26)');
  if (cameraMode === 'third' && !currentVehicle && !riding && dist2(localAvatar.x, localAvatar.y) < 800 * 800 && inFrustum(localAvatar.x, localAvatar.y, 22)) blobShadow(localAvatar.x, localAvatar.y, localAvatar.a, 4, 5, 'rgba(8,12,14,.30)');
  for (const p of remotePlayers.values()) if ((p.vehicleId === null || p.vehicleId === undefined) && !p.riding && dist2(p.x, p.y) < 700 * 700 && inFrustum(p.x, p.y, 30)) blobShadow(p.x, p.y, p.a, 4, 5, 'rgba(8,12,14,.30)');
  if (n > .2) {
    for (const l of lamps) {
      if (!inFrustum(l.x, l.y, 60) || dist2(l.x, l.y) > 1100 * 1100) continue;
      const hx = l.x + l.dx * 12, hy = l.y + l.dy * 12; lightPool(hx, hy, 48, Math.round(55 * n)); lightPool(hx, hy, 26, Math.round(70 * n));
    }
    for (const v of vehicles) {
      if (v.hidden || v.type === 'plane' || !(v.ai || v.occupied || v.predicted || Math.abs(v.speed) > 3)) continue;
      if (dist2(v.x, v.y) > 1500 * 1500 || !inFrustum(v.x, v.y, 200)) continue;
      headlightPool(v, n);
    }
  }
  drawParticles(c);
  drawGhost(c);
  for (const f of deferredTrans) f();
  const T = objectiveTarget();
  if (T && !T.noBeam && dist2(T.x, T.y) < DRAW_FAR * DRAW_FAR) beam(T.x, T.y, T.beam, 420);
  if (status.taxi && status.taxi.phase === 'pickup' && status.taxi.x !== undefined) beam(status.taxi.x, status.taxi.y, BEAM_GREEN, 160);
  for (const p of pings) if (dist2(p.x, p.y) < DRAW_FAR * DRAW_FAR) { const c2 = rgbaColor(p.color); const a = Math.min(1, p.t / 2); beam(p.x, p.y, [`rgba(${c2[0]},${c2[1]},${c2[2]},${(.22 * a).toFixed(3)})`, `rgba(${c2[0]},${c2[1]},${c2[2]},${(.3 * a).toFixed(3)})`, `rgba(${c2[0]},${c2[1]},${c2[2]},${(.26 * a).toFixed(3)})`], 900); }
}

// ---- sky, sun, mountains, overlays -------------------------------------------
let glFrame=null;
function setupFrameLighting(){
  const s=env.sunDir;
  if(s[2]>-.02){SL=s;AMB=.6;DIF=.5*smooth01(s[2]/.18);}
  else{SL=[-s[0],-s[1],-s[2]];AMB=.72;DIF=.2;}
  pixWorld=cw/(frameFocal*depthW);
  texNightEmit=smooth01((env.night-.3)/.4);
  deferredTrans=[];
  {const sd=env.sunDir,k=1/Math.max(sd[2],.2);shadowDir={x:-sd[0]*k,y:-sd[1]*k,k:smooth01((sd[2]-.05)/.14)};}
  const c=activeCamera,up=env.sunDir[2]>-.02,du=env.dusk;
  glFrame={cos:c.cos,sin:c.sin,focal:frameFocal,horizon:frameHorizon,x:c.x,y:c.y,sun:SL,amb:AMB,dif:DIF,time:elapsed,
    sunCol:up?[1.06+.1*du,1.0-.05*du,.9-.14*du]:[.86,.93,1.1]};
}
function skyPoint(dir,c){
  const r=-dir[0]*c.sin+dir[1]*c.cos,d=dir[0]*c.cos+dir[1]*c.sin;if(d<=.05)return null;
  return{x:cw/2+r/d*frameFocal,y:frameHorizon-dir[2]/d*frameFocal};
}
function drawSunMoon(c){
  const s=env.sunDir;
  if(s[2]>-.08){
    const p=skyPoint(s,c);if(!p)return;
    const warm=env.dusk,glow=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,190);
    glow.addColorStop(0,`rgba(255,${(236-50*warm)|0},${(200-90*warm)|0},${(.42*(.4+.6*env.day+warm*.4)).toFixed(3)})`);glow.addColorStop(1,'rgba(255,220,180,0)');
    ctx.fillStyle=glow;ctx.fillRect(p.x-190,p.y-190,380,380);
    ctx.fillStyle=`rgb(255,${(246-60*warm)|0},${(222-110*warm)|0})`;ctx.beginPath();ctx.arc(p.x,p.y,13,0,Math.PI*2);ctx.fill();
  }else{
    const p=skyPoint([-s[0],-s[1],-s[2]],c);if(!p)return;
    const glow=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,90);glow.addColorStop(0,'rgba(200,215,255,.16)');glow.addColorStop(1,'rgba(200,215,255,0)');
    ctx.fillStyle=glow;ctx.fillRect(p.x-90,p.y-90,180,180);
    ctx.fillStyle='#e6ecf5';ctx.beginPath();ctx.arc(p.x,p.y,10,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='rgba(150,162,185,.35)';ctx.beginPath();ctx.arc(p.x-3,p.y-2,3,0,Math.PI*2);ctx.arc(p.x+4,p.y+3,2,0,Math.PI*2);ctx.fill();
  }
}
// Distant ranges ring the city on every side except the sea to the east.
function drawMountains(c){
  const layers=[{D:11000,k:1,col:mix3(env.hor,env.top,.22),seed:0},{D:7000,k:.75,col:mix3(env.fog,mix3(env.top,[40,52,58],.5),.38),seed:2.3}];
  for(const Ly of layers){
    ctx.fillStyle=rgbStr(Ly.col);ctx.beginPath();ctx.moveTo(0,frameHorizon+2);
    for(let x=0;x<=cw+8;x+=8){
      const az=c.yaw+Math.atan((x-cw/2)/frameFocal);
      let h=230+130*Math.sin(3*az+1+Ly.seed)+80*Math.sin(7*az+.4+Ly.seed)+40*Math.sin(17*az+2)+18*Math.sin(41*az+Ly.seed);
      h*=Ly.k*smooth01((Math.abs(angleWrap(az))-.35)/.9);
      ctx.lineTo(x,frameHorizon-Math.max(0,h)*frameFocal/Ly.D);
    }
    ctx.lineTo(cw,frameHorizon+2);ctx.closePath();ctx.fill();
  }
}
function drawSky(c){
  const sky=ctx.createLinearGradient(0,frameHorizon-ch*.75,0,frameHorizon);
  sky.addColorStop(0,rgbStr(env.top));sky.addColorStop(1,rgbStr(env.hor));
  ctx.fillStyle=sky;ctx.fillRect(0,0,cw,Math.max(0,frameHorizon+2));
  if(env.night>.35){
    const a=(env.night-.35)/.65;
    for(const s of stars){
      const rel=angleWrap(s.az-c.yaw),cr=Math.cos(rel);if(cr<.2)continue;
      const x=cw/2+Math.tan(rel)*frameFocal,y=frameHorizon-Math.tan(s.el)/cr*frameFocal;
      if(x<0||x>cw||y<0||y>frameHorizon-6)continue;
      ctx.fillStyle=`rgba(235,240,255,${(a*(.55+.45*Math.sin(elapsed*2+s.tw))).toFixed(3)})`;ctx.fillRect(x,y,s.s,s.s);
    }
  }
  drawSunMoon(c);
  drawMountains(c);
  const ground=ctx.createLinearGradient(0,frameHorizon,0,ch);
  ground.addColorStop(0,rgbStr(env.fog));ground.addColorStop(1,rgbStr(env.ground));
  ctx.fillStyle=ground;ctx.fillRect(0,frameHorizon,cw,ch-frameHorizon);
}
function drawClouds(){
  const t=mix3([60,70,95],[244,249,241],env.day);
  ctx.fillStyle=`rgba(${t[0]|0},${t[1]|0},${t[2]|0},.12)`;
  for(let i=0;i<5;i++){const x=((i*271+elapsed*4)%(cw+240))-120,y=frameHorizon-ch*.3+(i%3)*ch*.055;if(y>frameHorizon)continue;ctx.beginPath();ctx.ellipse(x,y,50+i*8,8+i%2*4,0,0,Math.PI*2);ctx.fill();}
}
function drawMechanicLabels(c){
  ctx.save();ctx.font='800 10px ui-sans-serif,system-ui';ctx.textAlign='center';
  for(const m of MECHANICS){
    const b=m.building,dx=m.cx-c.x,dy=m.cy-c.y,d=dx*c.cos+dy*c.sin,dd=Math.hypot(dx,dy);if(d<PROJECTION_NEAR||dd>700)continue;
    const z=b.base+48,sx=cw/2+(-dx*c.sin+dy*c.cos)*frameFocal/d,sy=frameHorizon-(z-c.z)*frameFocal/d;if(sx<-80||sx>cw+80||sy<0||sy>ch)continue;
    const a=clamp((700-dd)/200,0,1),label='🔧 '+m.name,w=ctx.measureText(label).width+18;
    ctx.globalAlpha=a;ctx.fillStyle='rgba(18,64,42,.88)';ctx.fillRect(sx-w/2,sy-11,w,20);ctx.fillStyle='#e9f7ee';ctx.fillText(label,sx,sy+3);
  }
  ctx.restore();
}
// ---- first-person overlay
function drawFirstPersonOverlay(c){
  if(cameraMode==='third'){
    const cx=cw/2,cy=ch/2;
    const vignette=ctx.createRadialGradient(cx,cy,Math.min(cw,ch)*.28,cx,cy,Math.max(cw,ch)*.78);
    vignette.addColorStop(.55,'rgba(0,0,0,0)');vignette.addColorStop(1,`rgba(0,0,0,${(.22+shake*.2).toFixed(3)})`);
    ctx.fillStyle=vignette;ctx.fillRect(0,0,cw,ch);
    return;
  }
  const currentVehicle=viewVeh(),isPlane=currentVehicle&&currentVehicle.type==='plane';
  if(currentVehicle){
    const g=ctx.createLinearGradient(0,ch*.78,0,ch);g.addColorStop(0,'rgba(10,17,21,0)');g.addColorStop(.28,'rgba(9,15,19,.86)');g.addColorStop(1,'#080d11');
    ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(0,ch);ctx.lineTo(0,ch*.91);ctx.quadraticCurveTo(cw*.5,ch*.74,cw,ch*.91);ctx.lineTo(cw,ch);ctx.fill();
    const glow=env.night>.3?'rgba(255,190,110,.85)':'rgba(139,180,175,.75)';
    if(isPlane){
      ctx.strokeStyle='rgba(32,45,50,.96)';ctx.lineWidth=Math.max(12,cw*.018);ctx.beginPath();ctx.moveTo(cw*.08,ch);ctx.lineTo(cw*.16,ch*.13);ctx.moveTo(cw*.92,ch);ctx.lineTo(cw*.84,ch*.13);ctx.stroke();
      ctx.strokeStyle='rgba(160,184,185,.35)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(cw*.16,ch*.13);ctx.lineTo(cw*.84,ch*.13);ctx.stroke();
      ctx.fillStyle='#18272c';ctx.fillRect(cw*.28,ch*.91,cw*.44,ch*.09);
      ctx.fillStyle=env.night>.3?glow:'#7ec5b8';ctx.font='700 11px ui-monospace,monospace';ctx.textAlign='center';
      ctx.fillText(`ALT ${String(Math.round(currentVehicle.alt*WORLD_TO_METERS)).padStart(2,'0')}M   SPD ${String(Math.round(Math.abs(currentVehicle.speed)*KMH_PER_WORLD_SPEED)).padStart(3,'0')}   HDG ${String(Math.round(((currentVehicle.a*180/Math.PI)+450)%360)).padStart(3,'0')}`,cw*.5,ch*.965);ctx.textAlign='left';
    }else{
      ctx.fillStyle='rgba(15,23,27,.96)';ctx.beginPath();ctx.moveTo(cw*.25,ch);ctx.lineTo(cw*.34,ch*.88);ctx.quadraticCurveTo(cw*.5,ch*.82,cw*.66,ch*.88);ctx.lineTo(cw*.75,ch);ctx.fill();
      if(!riding){ctx.save();ctx.translate(cw*.5,ch*.965);ctx.rotate(currentVehicle.steer*.6);
      ctx.strokeStyle='#11191d';ctx.lineWidth=Math.max(10,cw*.012);ctx.beginPath();ctx.arc(0,0,Math.min(76,cw*.09),Math.PI*1.12,Math.PI*1.88);ctx.stroke();
      ctx.strokeStyle='rgba(160,181,182,.4)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,Math.min(65,cw*.078),Math.PI*1.12,Math.PI*1.88);ctx.stroke();ctx.restore();}
      ctx.fillStyle=glow;ctx.font='700 10px ui-monospace,monospace';ctx.textAlign='center';ctx.fillText(`${Math.round(Math.abs(currentVehicle.speed)*KMH_PER_WORLD_SPEED)} KM/H`,cw*.5,ch*.925);ctx.textAlign='left';
    }
  }else{
    const arm=ctx.createLinearGradient(0,ch*.82,0,ch);arm.addColorStop(0,'#324d5a');arm.addColorStop(1,'#172a35');
    const sway=Math.sin(footBobTime)*Math.min(1,Math.hypot(me.vx,me.vy)/30)*6;
    ctx.fillStyle=arm;ctx.beginPath();ctx.moveTo(0,ch);ctx.lineTo(0,ch*.96);ctx.lineTo(cw*.12,ch*.91+sway);ctx.lineTo(cw*.22,ch);ctx.fill();
    ctx.beginPath();ctx.moveTo(cw,ch);ctx.lineTo(cw,ch*.96);ctx.lineTo(cw*.88,ch*.91-sway);ctx.lineTo(cw*.78,ch);ctx.fill();
  }
  const cx=cw/2,cy=ch*.49;ctx.strokeStyle='rgba(241,247,245,.68)';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(cx-6,cy);ctx.lineTo(cx-2,cy);ctx.moveTo(cx+2,cy);ctx.lineTo(cx+6,cy);ctx.moveTo(cx,cy-6);ctx.lineTo(cx,cy-2);ctx.moveTo(cx,cy+2);ctx.lineTo(cx,cy+6);ctx.stroke();
  const vignette=ctx.createRadialGradient(cx,cy,Math.min(cw,ch)*.2,cx,cy,Math.max(cw,ch)*.72);vignette.addColorStop(.5,'rgba(0,0,0,0)');vignette.addColorStop(1,`rgba(0,0,0,${(.33+shake*.25).toFixed(3)})`);ctx.fillStyle=vignette;ctx.fillRect(0,0,cw,ch);
}
// ---- camera
// ---- camera & frame ---------------------------------------------------------
function eyeHeight(v){const t=v.type;return t==='plane'?26:t==='bus'?23.5:t==='truck'?24.5:t==='van'?19.5:t==='pickup'?18.5:15.5;}
function seatPoint(v,passenger=false){
  const s=TYPES[v.type],fwd=v.type==='plane'?8:(v.type==='bus'?s.length*.38:v.type==='tow'?s.length*.2:s.length*.06),seat=v.type==='plane'?0:s.width*(v.type==='bus'?.22:.18)*(passenger?1:-1);
  const{f,r,u}=vehAxes(v),eye=eyeHeight(v),base=vehBaseRaw(v);
  return{x:v.x+f[0]*fwd+r[0]*seat+u[0]*eye,y:v.y+f[1]*fwd+r[1]*seat+u[1]*eye,z:base+f[2]*fwd+r[2]*seat+u[2]*eye};
}
function cameraTarget(){
  const v=viewVeh();
  if(v)return seatPoint(v,riding);
  return{x:me.x,y:me.y,z:groundZ(me.x,me.y)+16.5};
}
function cameraBuildingAt(x,y,z){
  const bucket=bgrid.get(hkey(Math.floor(x/BGRID),Math.floor(y/BGRID)));
  if(!bucket)return false;
  for(const b of bucket)if(x>b.x-5&&x<b.x+b.w+5&&y>b.y-5&&y<b.y+b.h+5&&z<b.top+7)return true;
  return false;
}
function desiredCameraPose(){
  const v=viewVeh();
  if(cameraMode==='first'){
    const t=cameraTarget();
    return{x:t.x,y:t.y,z:t.z,yaw:v?v.a+lookYaw:footLookYaw,pitch:viewPitch,roll:v?(v.roll||0):0};
  }

  let focus,heading,distance,height,shoulder;
  if(v){
    const base=vehBaseRaw(v);
    focus={x:v.x,y:v.y,z:base+(v.type==='plane'?9:(v.type==='bus'?16:12))};
    heading=angleWrap(v.a+lookYaw);
    if(v.type==='plane'){distance=285;height=88;shoulder=10;}
    else if(v.type==='bus'){distance=205;height=67;shoulder=12;}
    else if(v.type==='truck'||v.type==='tow'){distance=180;height=61;shoulder=12;}
    else{distance=148;height=52;shoulder=13;}
  }else{
    focus={x:me.x,y:me.y,z:groundZ(me.x,me.y)+9.5};
    heading=footLookYaw;
    distance=116;height=41;shoulder=15;
  }

  const fx=Math.cos(heading),fy=Math.sin(heading),rx=-fy,ry=fx;
  const desiredX=focus.x-fx*distance+rx*shoulder;
  const desiredY=focus.y-fy*distance+ry*shoulder;
  let desiredZ=focus.z+height,safe=1;

  // Camera boom collision: stop the camera before walls or terrain that cross
  // the line from the character/vehicle to the desired over-the-shoulder point.
  for(let i=1;i<=16;i++){
    const t=i/16,x=focus.x+(desiredX-focus.x)*t,y=focus.y+(desiredY-focus.y)*t;
    const rayZ=focus.z+(desiredZ-focus.z)*t;
    if(rayZ<groundZ(x,y)+8||cameraBuildingAt(x,y,rayZ)){
      safe=Math.max(.12,t-.055);
      break;
    }
  }
  const x=focus.x+(desiredX-focus.x)*safe;
  const y=focus.y+(desiredY-focus.y)*safe;
  const z=Math.max(desiredZ,groundZ(x,y)+10);
  const dx=focus.x-x,dy=focus.y-y,d=Math.max(1,Math.hypot(dx,dy));
  const yaw=Math.atan2(dy,dx);
  const focal=Math.min(cw,ch)*1.08*fovScale;
  const desiredTargetY=ch*.60;
  const pitch=(desiredTargetY-ch*.405)/focal+(focus.z-z)/d+(viewPitch-.06);
  return{x,y,z,yaw,pitch:clamp(pitch,-.42,.12),roll:0};
}
function updateCamera(dt){
  const pose=desiredCameraPose();
  const follow=cameraMode==='first'?(currentVehicle?40:18):(currentVehicle?9.5:7.5);
  const k=1-Math.exp(-dt*follow);
  camera.x+=(pose.x-camera.x)*k;camera.y+=(pose.y-camera.y)*k;camera.z+=(pose.z-camera.z)*k;
  // If smoothing would leave the camera inside a wall or below a ridge, snap
  // toward the collision-safe boom point rather than allowing a visual clip.
  if(camera.z<groundZ(camera.x,camera.y)+7||cameraBuildingAt(camera.x,camera.y,camera.z)){
    camera.x=pose.x;camera.y=pose.y;camera.z=pose.z;
  }
}
function setCameraMode(mode){
  const next=mode|| (cameraMode==='third'?'first':'third');
  if(next===cameraMode)return;
  cameraMode=next;
  const pose=desiredCameraPose();camera.x=pose.x;camera.y=pose.y;camera.z=pose.z;
  toast(cameraMode==='third'?'Third-person camera':'First-person camera');
}
let debugCam=null;   // set via window.__pm.cam(...) for screenshots / inspection
function cameraState(){
  if(debugCam)return{...debugCam,roll:0,cos:Math.cos(debugCam.yaw),sin:Math.sin(debugCam.yaw)};
  const v=viewVeh();
  if(cameraMode==='first'){
    const pose=desiredCameraPose();
    const fs=Math.hypot(me.vx,me.vy),bob=fs>2?Math.sin(footBobTime)*Math.min(1,fs/48)*1.1:0;
    const z=v?pose.z:groundZ(me.x,me.y)+16.5+bob;
    const yaw=v?v.a+lookYaw:footLookYaw;
    const pitch=pose.pitch+(v?(v.pitch||0)*Math.cos(lookYaw)+(v.roll||0)*Math.sin(lookYaw):0);
    const roll=v?(v.roll||0)*Math.cos(lookYaw)-(v.pitch||0)*Math.sin(lookYaw):0;
    return{x:camera.x,y:camera.y,z,yaw,pitch,roll,cos:Math.cos(yaw),sin:Math.sin(yaw)};
  }
  const dx=(v?v.x:me.x)-camera.x,dy=(v?v.y:me.y)-camera.y;
  const yaw=Math.atan2(dy,dx);
  const targetZ=v?vehBaseRaw(v)+(v.type==='plane'?9:(v.type==='bus'?16:12)):groundZ(me.x,me.y)+9.5;
  const d=Math.max(1,Math.hypot(dx,dy));
  const focal=Math.min(cw,ch)*1.08*fovScale;
  const pitch=clamp((ch*.60-ch*.405)/focal+(targetZ-camera.z)/d+(viewPitch-.06),-.42,.12);
  return{x:camera.x,y:camera.y,z:camera.z,yaw,pitch,roll:0,cos:Math.cos(yaw),sin:Math.sin(yaw)};
}
function updateLook(dt){
  if(viewVeh()){lookIdle+=dt;if(lookIdle>1.1&&!riding)lookYaw*=Math.exp(-dt*3.2);}else lookYaw=0;
  const v=viewVeh(),target=(v?1-.17*clamp(Math.abs(v.speed)/TYPES[v.type].max,0,1):1)-fovKick*.12;
  fovScale+=(target-fovScale)*(1-Math.exp(-dt*3));
  shake=Math.max(0,shake-dt*2.2);
}
// ---- screen-space markers -------------------------------------------------------
function project(x, y, z, c) {
  const dx = x - c.x, dy = y - c.y, d = dx * c.cos + dy * c.sin; if (d < PROJECTION_NEAR) return null;
  return { x: cw / 2 + (-dx * c.sin + dy * c.cos) * frameFocal / d, y: frameHorizon - (z - c.z) * frameFocal / d, d };
}
function drawTargetMarker(c) {
  const T = objectiveTarget(); if (!T) return;
  const z = terrainHeight(T.x, T.y) + 70, dx = T.x - c.x, dy = T.y - c.y, r = -dx * c.sin + dy * c.cos, d = dx * c.cos + dy * c.sin;
  const meters = Math.round(Math.hypot(dx, dy) * WORLD_TO_METERS);
  let sx = 0, sy = 0, on = false;
  if (d > PROJECTION_NEAR) { sx = cw / 2 + r * frameFocal / d; sy = frameHorizon - (z - c.z) * frameFocal / d; on = sx > 30 && sx < cw - 30 && sy > 70 && sy < ch - 140; }
  ctx.save(); ctx.font = '800 10px ui-sans-serif,system-ui'; ctx.textAlign = 'center';
  if (on) {
    ctx.translate(sx, sy); ctx.fillStyle = T.color; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(8, 0); ctx.lineTo(0, 9); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fill();
    const label = `${T.label ? T.label + ' · ' : ''}${meters} m`, w = ctx.measureText(label).width + 14;
    ctx.fillStyle = 'rgba(8,14,22,.75)'; ctx.fillRect(-w / 2, 13, w, 15); ctx.fillStyle = T.color; ctx.fillText(label, 0, 24);
  } else {
    ctx.translate(cw / 2, 98); ctx.rotate(Math.atan2(r, d));
    ctx.fillStyle = T.color; ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(10, 4); ctx.lineTo(0, -1); ctx.lineTo(-10, 4); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
function drawNameTags(c) {
  ctx.save(); ctx.font = '700 10px Inter,system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tag = (id, name, color, x, y, z, d) => {
    const p = project(x, y, z, c); if (!p || p.d < 40 || p.d > 1400) return;
    if (p.x < 18 || p.x > cw - 18 || p.y < 20 || p.y > ch - 40) return;
    ctx.globalAlpha = clamp(1 - p.d / 1500, .3, .95);
    if (name) { const w = ctx.measureText(name).width + 16; ctx.fillStyle = 'rgba(7,15,22,.78)'; ctx.fillRect(p.x - w / 2, p.y - 9, w, 18); ctx.fillStyle = color; ctx.fillRect(p.x - w / 2, p.y - 9, 3, 18); ctx.fillStyle = '#eef7f7'; ctx.fillText(name, p.x, p.y + .5); }
    const b = bubbles.get(id);
    if (b) {
      ctx.globalAlpha = Math.min(1, b.t);
      if (b.big) { ctx.font = '28px system-ui'; ctx.fillText(b.text, p.x, p.y - 30); ctx.font = '700 10px Inter,system-ui,sans-serif'; }
      else { const t = b.text.length > 46 ? b.text.slice(0, 45) + '…' : b.text, w = ctx.measureText(t).width + 18; ctx.fillStyle = 'rgba(244,247,251,.94)'; ctx.fillRect(p.x - w / 2, p.y - 36, w, 20); ctx.beginPath(); ctx.moveTo(p.x - 5, p.y - 16); ctx.lineTo(p.x + 5, p.y - 16); ctx.lineTo(p.x, p.y - 11); ctx.fill(); ctx.fillStyle = '#0b141c'; ctx.fillText(t, p.x, p.y - 26); }
    }
  };
  for (const p of remotePlayers.values()) {
    const v = p.vehicleId !== null && p.vehicleId !== undefined ? vehicleById.get(p.vehicleId) : null;
    if (v && !v.hidden) tag(p.id, p.name, roster.get(p.id)?.color || '#55d7d6', v.x, v.y, vehBaseRaw(v) + 34);
    else if (!p.riding) tag(p.id, p.name, roster.get(p.id)?.color || '#55d7d6', p.x, p.y, groundZ(p.x, p.y) + 27);
  }
  if (ghost.pose) { tag('ghost', `👻 ${ghost.pose.name} · ${fmtT(ghost.pose.time)}`, '#6ee0ff', ghost.pose.x, ghost.pose.y, groundZ(ghost.pose.x, ghost.pose.y) + 26); ghost.pose = null; }
  const selfId = mode === 'online' ? myPid : 'local';
  if (bubbles.has(selfId) && cameraMode === 'third') { const q = viewVeh() || localAvatar; tag(selfId, '', '#fff', q.x, q.y, (viewVeh() ? vehBaseRaw(viewVeh()) + 30 : groundZ(q.x, q.y) + 24)); }
  ctx.restore();
}
let speedLineSeed = 0;
function drawSpeedFx() {
  const v = viewVeh();
  if (v && v.type !== 'plane') {
    const r = Math.abs(v.speed) / TYPES[v.type].max, k = clamp((r - .62) / .38, 0, 1) * (cameraMode === 'third' ? .8 : 1) + fovKick * .6;
    if (k > .02) {
      ctx.save(); ctx.strokeStyle = `rgba(235,242,248,${(.22 * k).toFixed(3)})`; ctx.lineWidth = 1.4;
      const cx = cw / 2, cy = ch * .46, R = Math.max(cw, ch); speedLineSeed++;
      ctx.beginPath();
      for (let i = 0; i < 28; i++) {
        const a = hash3(i, speedLineSeed >> 1, 7) * Math.PI * 2, r0 = R * (.32 + hash3(i, speedLineSeed >> 1, 9) * .15), r1 = r0 + R * (.08 + .18 * k);
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * .7); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * .7);
      }
      ctx.stroke(); ctx.restore();
    }
  }
  if (slowmoT > 0 || fovKick > .05) {
    const a = Math.max(clamp(slowmoT / .3, 0, 1), fovKick) * .9, h = ch * .07 * a;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cw, h); ctx.fillRect(0, ch - h, cw, h);
  }
}
let countdownT = 0;
function drawCountdown(dt) {
  if (countdownT <= 0) return;
  const before = Math.ceil(countdownT); countdownT -= dt; const after = Math.ceil(countdownT);
  if (after !== before && after > 0) sfx.beep(false);
  if (countdownT <= 0) return;
  const n = Math.ceil(countdownT), f = countdownT - Math.floor(countdownT);
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `900 ${Math.round(90 + 60 * f)}px Inter,system-ui`;
  ctx.globalAlpha = .4 + .6 * f; ctx.fillStyle = '#f5c56b'; ctx.fillText(String(n), cw / 2, ch * .4); ctx.restore();
}

// ---- radar ------------------------------------------------------------------
const MAP_SCALE = .25, staticMap = document.createElement('canvas');
staticMap.width = WORLD.w * MAP_SCALE; staticMap.height = WORLD.h * MAP_SCALE;
function buildStaticMap() {
  const g = staticMap.getContext('2d'); g.setTransform(MAP_SCALE, 0, 0, MAP_SCALE, 0, 0);
  for (let x = 0; x < WORLD.w; x += 80) for (let y = 0; y < WORLD.h; y += 80) { const k = clamp(terrainHeight(x + 40, y + 40) / 300, 0, 1); g.fillStyle = `rgb(${100 + k * 55 | 0},${128 + k * 32 | 0},${96 + k * 18 | 0})`; g.fillRect(x, y, 81, 81); }
  g.fillStyle = '#315a67'; g.beginPath(); g.moveTo(riverShoreX(0), 0); for (let y = 0; y <= WORLD.h; y += 55) g.lineTo(riverShoreX(y), y); g.lineTo(WORLD.w, WORLD.h); g.lineTo(WORLD.w, 0); g.closePath(); g.fill();
  g.fillStyle = 'rgba(128,175,117,.95)'; for (const p of parks) g.fillRect(p.x, p.y, p.w, p.h);
  g.fillStyle = '#a7ad9f'; g.fillRect(civic.x, civic.y, civic.w, civic.h);
  g.fillStyle = '#8b9692'; g.fillRect(airport.x, airport.y, airport.w, airport.h); g.fillStyle = '#303a3e'; for (const r of RUNWAYS) g.fillRect(r.x, r.y, r.w, r.h);
  g.fillStyle = 'rgba(150,140,110,.55)'; g.fillRect(yard.x, yard.y, yard.w, yard.h);
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const r of roadPaths) { g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.strokeStyle = '#3f474a'; g.lineWidth = r.width; g.stroke(); }
  for (const r of roadPaths) { g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.strokeStyle = 'rgba(225,221,196,.35)'; g.lineWidth = 5; g.stroke(); }
  g.fillStyle = 'rgba(30,43,47,.72)'; for (const b of buildings) g.fillRect(b.x, b.y, b.w, b.h);
  for (const m of MECHANICS) { g.fillStyle = '#2f9e62'; g.fillRect(m.cx - 55, m.cy - 55, 110, 110); g.fillStyle = '#fff'; g.fillRect(m.cx - 36, m.cy - 10, 72, 20); g.fillRect(m.cx - 10, m.cy - 36, 20, 72); }
  g.fillStyle = '#e0b640'; for (const r of RAMPS) { g.beginPath(); r.corners.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.closePath(); g.fill(); }
  for (const R of RACES) { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) & 1 ? '#111' : '#f4f4ee'; g.fillRect(R.x - 80 + i * 40, R.y - 80 + j * 40, 40, 40); } }
}
function drawMinimap() {
  const w = mini.width, h = mini.height, t = viewVeh() || me, yaw = currentVehicle ? currentVehicle.a : footLookYaw, S = .28, cx = w / 2, cy = h * .6, th = -Math.PI / 2 - yaw;
  mctx.save(); mctx.fillStyle = '#22302e'; mctx.fillRect(0, 0, w, h);
  mctx.translate(cx, cy); mctx.rotate(th); mctx.scale(S, S); mctx.translate(-t.x, -t.y);
  mctx.drawImage(staticMap, 0, 0, WORLD.w, WORLD.h);
  const flash = Math.sin(elapsed * 12) > 0;
  for (const v of vehicles) {
    if (v.hidden || v === currentVehicle || Math.abs(v.x - t.x) > 1100 || Math.abs(v.y - t.y) > 1100) continue;
    mctx.fillStyle = v.pursuit ? (flash ? '#ff3b3b' : '#3b6bff') : v.service ? '#ff9a1f' : v.derby ? '#ff7a6b' : 'rgba(235,240,235,.8)';
    const s = v.pursuit || v.service ? 13 : 8; mctx.fillRect(v.x - s, v.y - s, s * 2, s * 2);
  }
  const act = status.act;
  if (act && act.kind === 'race') { const R = RACES[act.race]; if (R) { mctx.strokeStyle = 'rgba(244,244,238,.55)'; mctx.lineWidth = 22; mctx.setLineDash([60, 50]); mctx.beginPath(); R.path.forEach((p, i) => i ? mctx.lineTo(p.x, p.y) : mctx.moveTo(p.x, p.y)); mctx.stroke(); mctx.setLineDash([]); } }
  if (act && act.kind === 'derby') { mctx.strokeStyle = flash ? '#ff7a6b' : '#f5c56b'; mctx.lineWidth = 30; mctx.strokeRect(yard.x, yard.y, yard.w, yard.h); }
  for (const a of publicActs) if (a.kind === 'race' && a.phase === 'lobby') { mctx.strokeStyle = '#fff'; mctx.lineWidth = 18; mctx.beginPath(); mctx.arc(a.x, a.y, 160 + Math.sin(elapsed * 5) * 40, 0, Math.PI * 2); mctx.stroke(); }
  for (const p of remotePlayers.values()) {
    const v = p.vehicleId !== null && p.vehicleId !== undefined ? vehicleById.get(p.vehicleId) : null, x = v && !v.hidden ? v.x : p.x, y = v && !v.hidden ? v.y : p.y;
    mctx.fillStyle = roster.get(p.id)?.color || '#55d7d6'; mctx.strokeStyle = '#0b141c'; mctx.lineWidth = 8;
    mctx.beginPath(); mctx.arc(x, y, 34, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
  }
  if (status.wanted && status.wanted.level && !status.wanted.seen && status.wanted.lx !== undefined) { mctx.strokeStyle = 'rgba(255,80,70,.75)'; mctx.fillStyle = 'rgba(255,80,70,.12)'; mctx.lineWidth = 16; mctx.setLineDash([70, 50]); mctx.beginPath(); mctx.arc(status.wanted.lx, status.wanted.ly, 900, 0, Math.PI * 2); mctx.fill(); mctx.stroke(); mctx.setLineDash([]); }
  for (const p of pings) { mctx.strokeStyle = p.color; mctx.lineWidth = 14; mctx.beginPath(); mctx.arc(p.x, p.y, 60 + (elapsed * 120 % 160), 0, Math.PI * 2); mctx.stroke(); mctx.fillStyle = p.color; mctx.beginPath(); mctx.arc(p.x, p.y, 30, 0, Math.PI * 2); mctx.fill(); }
  mctx.restore();
  const ct = Math.cos(th), st = Math.sin(th);
  const T = objectiveTarget();
  if (T) {
    const rx = T.x - t.x, ry = T.y - t.y; let sx = (rx * ct - ry * st) * S, sy = (rx * st + ry * ct) * S;
    const k = Math.min(1, (w / 2 - 12) / Math.max(1, Math.abs(sx)), (h * .6 - 12) / Math.max(1, -sy), (h * .4 - 12) / Math.max(1, sy));
    if (k < 1) { sx *= k; sy *= k; }
    mctx.save(); mctx.translate(cx + sx, cy + sy); mctx.fillStyle = T.color; mctx.strokeStyle = '#1b1406'; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.moveTo(0, -10); mctx.lineTo(9, 0); mctx.lineTo(0, 10); mctx.lineTo(-9, 0); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
  }
  mctx.fillStyle = 'rgba(255,255,255,.08)'; mctx.beginPath(); mctx.moveTo(cx, cy); mctx.arc(cx, cy, 120, -Math.PI / 2 - .6, -Math.PI / 2 + .6); mctx.closePath(); mctx.fill();
  mctx.fillStyle = '#e9c46e'; mctx.strokeStyle = '#fff'; mctx.lineWidth = 2; mctx.beginPath(); mctx.moveTo(cx, cy - 11); mctx.lineTo(cx + 8, cy + 8); mctx.lineTo(cx, cy + 3); mctx.lineTo(cx - 8, cy + 8); mctx.closePath(); mctx.fill(); mctx.stroke();
  const nx = st, ny = -ct, rr = Math.min(w, h) * .44, k = Math.min(1, (w / 2 - 14) / Math.max(1e-3, Math.abs(nx * rr)), (Math.min(cy, h - cy) - 12) / Math.max(1e-3, Math.abs(ny * rr)));
  mctx.fillStyle = 'rgba(8,14,22,.8)'; mctx.beginPath(); mctx.arc(cx + nx * rr * k, cy + ny * rr * k, 11, 0, Math.PI * 2); mctx.fill();
  mctx.fillStyle = '#fff'; mctx.font = '800 13px system-ui'; mctx.textAlign = 'center'; mctx.textBaseline = 'middle'; mctx.fillText('N', cx + nx * rr * k, cy + ny * rr * k + 1);
  mctx.strokeStyle = 'rgba(255,255,255,.16)'; mctx.lineWidth = 2; mctx.strokeRect(1, 1, w - 2, h - 2);
  setText('mapCoords', mode === 'online' ? `${Math.round(net.stats.rtt)} ms · ${netStats.kbps} kbit/s` : `${Math.round(t.x)} / ${Math.round(t.y)}`);
}
function snapCamera() { const pose = desiredCameraPose(); camera.x = pose.x; camera.y = pose.y; camera.z = pose.z; }

// ===========================================================================
// FRAME
// ===========================================================================
let rendererPref = store.get('pm.renderer.v9', 'gpu');
try { const q = new URLSearchParams(location.search).get('renderer'); if (q === 'software' || q === 'gpu') rendererPref = q; } catch { /* ignore */ }
let GLR = null, glScale = 1;
function setupRenderer() {
  GLR = null;
  if (rendererPref === 'gpu') { try { GLR = createGLBackend(Object.values(T)); } catch (e) { console.warn('WebGL renderer unavailable', e); GLR = null; } }
  $('rendererName').textContent = GLR ? 'GPU · WebGL2' : 'SOFTWARE';
  if (GLR) console.info('Port Meridian renderer:', GLR.renderer);
}
function render(dt) {
  env = environment();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const c = cameraState(); activeCamera = c;
  frameFocal = Math.min(cw, ch) * 1.08 * fovScale; frameHorizon = ch * .405 + c.pitch * frameFocal; frustumK = (cw * .5 / frameFocal) * 1.12 + .08;
  ensureDepthFrame(); setupFrameLighting();
  const rolled = Math.abs(c.roll) > .002;
  if (rolled) { ctx.save(); ctx.translate(cw / 2, ch / 2); ctx.rotate(c.roll * .8); const sc = 1 + Math.abs(c.roll) * .9; ctx.scale(sc, sc); ctx.translate(-cw / 2, -ch / 2); }
  drawSky(c);
  if (GLR) GLR.setLayer(0);
  drawTerrain(c); drawSurfaces(c); drawRoads(c); drawStreetGround(c); drawSkids(c); drawBuildingShadows(c);
  if (GLR) GLR.setLayer(1);
  drawObjects(c);
  drawTranslucent(c);
  finishDepthFrame(env);
  drawClouds();
  if (rolled) ctx.restore();
  drawMechanicLabels(c); drawTargetMarker(c); drawFirstPersonOverlay(c); drawNameTags(c); drawSpeedFx(); drawCountdown(dt); drawMinimap();
}
function resize() { cw = innerWidth; ch = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2); canvas.width = Math.floor(cw * dpr); canvas.height = Math.floor(ch * dpr); }
addEventListener('resize', resize); resize();

// ===========================================================================
// HUD
// ===========================================================================
const textCache = new Map();
function setText(id, val) { if (textCache.get(id) === val) return; textCache.set(id, val); $(id).textContent = val; }
function setHTML(id, val) { const k = 'h:' + id; if (textCache.get(k) === val) return; textCache.set(k, val); $(id).innerHTML = val; }
const fmtT = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function nearestFlag() { let best = null, bd = Infinity; const q = viewVeh() || me; for (const R of RACES) { const d = Math.hypot(R.x - q.x, R.y - q.y); if (d < bd) { bd = d; best = R; } } return best ? { R: best, d: bd } : null; }
function objectiveHTML() {
  const s = status, q = viewVeh() || me, m = (x, y) => Math.round(Math.hypot(x - q.x, y - q.y) * WORLD_TO_METERS);
  if (s.vote) return `<b>CLOCK VOTE</b>&nbsp;&nbsp; ${esc(s.vote.by)} wants to skip an hour · ${s.vote.yes}/${s.vote.need} · T to agree · ${s.vote.t}s`;
  if (s.wanted && s.wanted.level && !(s.act && s.act.kind !== 'getaway')) {
    const w = s.wanted, st = '★'.repeat(w.level);
    if (w.bust > .3) return `<b class="warn">${st} BUSTED IN ${Math.max(0, 2.6 - w.bust).toFixed(1)}s</b>&nbsp;&nbsp; Move!`;
    return w.seen ? `<b>WANTED ${st}</b>&nbsp;&nbsp; Police have eyes on you · break line of sight` : `<b>WANTED ${st}</b>&nbsp;&nbsp; Searching · stay hidden ${Math.max(0, Math.ceil(w.need - w.unseen))}s · or switch cars unseen`;
  }
  if (s.act) {
    const a = s.act;
    if (a.kind === 'race') {
      if (a.phase === 'lobby') return `<b>🏁 ${esc(a.name)}</b>&nbsp;&nbsp; ${a.n} on the grid · starts in ${a.t}s · others press J at the flag to join`;
      if (a.phase === 'countdown') return `<b>🏁 ${esc(a.name)}</b>&nbsp;&nbsp; Get ready…`;
      if (a.phase === 'running' && !a.done) return `<b>🏁 ${esc(a.name)}</b>&nbsp;&nbsp; CP ${a.cp + 1}/${a.of} · ${fmtT(a.elapsed)}${a.best ? ` · record ${fmtT(a.best.value)} ${esc(a.best.name)}` : ''}`;
      return `<b>🏁 ${esc(a.name)}</b>&nbsp;&nbsp; Finished · waiting for the field`;
    }
    if (a.kind === 'getaway') {
      const heat = Math.round(a.heat * 100);
      return a.role === 'runner' ? `<b>🚨 GETAWAY</b>&nbsp;&nbsp; Lose the interceptors · <span class="${heat > 60 ? 'warn' : ''}">HEAT ${heat}%</span> · ${fmtT(a.t)}` : `<b>🚨 PURSUIT</b>&nbsp;&nbsp; Box in the runner · heat ${heat}% · ${m(a.rx, a.ry)} m · ${fmtT(a.t)}`;
    }
    if (a.kind === 'derby') return a.phase === 'lobby' ? `<b>💥 DERBY</b>&nbsp;&nbsp; Drive into the yard · starts in ${a.t}s` : `<b>💥 DERBY</b>&nbsp;&nbsp; ${a.alive} cars left · ${fmtT(a.t)} · stay in the yard`;
  }
  if (s.taxi) {
    const t = s.taxi;
    if (t.phase === 'find') return '<b>🚕 TAXI</b>&nbsp;&nbsp; On duty · cruising for a fare · J → TAXI to stop';
    if (t.phase === 'pickup') return `<b>🚕 TAXI</b>&nbsp;&nbsp; Pick up the fare · ${m(t.x, t.y)} m · ${t.t}s`;
    return `<b>🚕 TAXI</b>&nbsp;&nbsp; ${esc(t.district)} · ${m(t.x, t.y)} m · <span class="${t.t < 15 ? 'warn' : ''}">${fmtT(t.t)}</span> · $${t.fare}`;
  }
  if (s.tow) {
    const truck = towTruck(), car = vehicleById.get(s.tow.car);
    if (s.tow.phase === 'enroute') return `<b>TOW</b>&nbsp;&nbsp; Meridian Recovery en route${truck && car ? ` · ${Math.round(dist(truck, car) * WORLD_TO_METERS)} m` : ''} · C to cancel`;
    if (s.tow.phase === 'hook') return `<b>TOW</b>&nbsp;&nbsp; Hooking up your car… ${riding ? '' : '· E by the cab to ride along'}`;
    if (s.tow.phase === 'towing') return `<b>TOW</b>&nbsp;&nbsp; Towing to ${esc(s.tow.mech)}${s.tow.mx !== undefined ? ` · ${m(s.tow.mx, s.tow.my)} m` : ''}${riding ? ' · riding along' : ' · E by the cab to ride along'}`;
    return `<b>TOW</b>&nbsp;&nbsp; Unloading at ${esc(s.tow.mech)}…`;
  }
  if (s.mech) return s.mech.cost ? `<b>🔧 ${esc(s.mech.name)}</b>&nbsp;&nbsp; Hold still to repair · $${s.mech.cost} · J → GARAGE to buy, paint or swap wheels` : `<b>🔧 ${esc(s.mech.name)}</b>&nbsp;&nbsp; In good shape · J → GARAGE: buy $${s.mech.price}, paint, wheels`;
  if (s.job) return `<b>DELIVERY</b>&nbsp;&nbsp; ${esc(s.job.district)} · ${m(s.job.x, s.job.y)} m · <span class="${s.job.time < 15 ? 'warn' : ''}">${fmtT(s.job.time)}</span> · $${s.job.reward}`;
  const v = currentVehicle;
  if (v && v.type === 'plane') return '<b>FLIGHT</b>&nbsp;&nbsp; Courier dispatch is ground-only. Enjoy the view.';
  const f = nearestFlag();
  if (v && f && f.d < 700) return `<b>🏁 ${esc(f.R.name)}</b>&nbsp;&nbsp; Press J → RACE to start · ${Math.round(f.R.length * WORLD_TO_METERS / 100) / 10} km`;
  const live = publicActs.find(a => a.phase === 'lobby' || a.kind === 'getaway');
  if (live) return `<b>${live.kind === 'race' ? '🏁 RACE' : live.kind === 'derby' ? '💥 DERBY' : '🚨 GETAWAY'}</b>&nbsp;&nbsp; ${esc(live.name || '')} open · ${m(live.x, live.y)} m away · J to join`;
  if (v) return '<b>COURIER</b>&nbsp;&nbsp; Waiting for dispatch… · J for races, getaways, derby, taxi';
  return '<b>FREE ROAM</b>&nbsp;&nbsp; Grab a car (E) · J opens activities · Q pings · Enter chats';
}
function updateHUD(dt) {
  const t = viewVeh() || me, district = districtAt(t.x, t.y);
  setText('districtName', district); setText('mapDistrict', district); setText('clock', clockString()); setText('cash', `$${(status.cash || 0).toLocaleString()}`);
  const v = viewVeh(), speed = v ? Math.round(Math.abs(v.speed) * KMH_PER_WORLD_SPEED) : Math.round(Math.hypot(me.vx, me.vy) * KMH_PER_WORLD_SPEED);
  setHTML('speedReadout', `${speed}<small>KM/H</small>`);
  const max = v ? TYPES[v.type].max * KMH_PER_WORLD_SPEED : 20;
  $('speedMeter').style.width = `${clamp(speed / max * 100, 0, 100).toFixed(1)}%`;
  if (riding && v) { setText('vehName', 'RIDING ALONG'); setText('vehSub', 'MERIDIAN RECOVERY · E TO HOP OUT'); }
  else if (v) {
    setText('vehName', (v.owner === me.id || v.owned && status.owned === v.id ? '★ ' : '') + TYPES[v.type].label.toUpperCase());
    setText('vehSub', v.air ? `AIRBORNE · ${(v.airT || 0).toFixed(1)}s` : TYPES[v.type].class + (v.type === 'plane' ? ` · ALT ${Math.round(v.alt * WORLD_TO_METERS)}M` : ` · ${Math.round(clamp(1 - v.damage, 0, 1) * 100)}% CONDITION`));
  } else {
    const n = nearbyVehicle();
    if (n) { setText('vehName', 'VEHICLE NEARBY'); setText('vehSub', `E · ${n.ai || n.occupied ? 'JACK' : 'ENTER'} ${TYPES[n.type].label.toUpperCase()}`); }
    else { setText('vehName', 'ON FOOT'); setText('vehSub', 'PEDESTRIAN · EXPLORE'); }
  }
  setHTML('objective', objectiveHTML());
  { const w = status.wanted, lvl = w ? w.level : 0;
    setHTML('wantedStars', lvl ? [1, 2, 3, 4, 5].map(i => `<i class="${i <= lvl ? 'on' : ''}">★</i>`).join('') : '');
    $('wanted').classList.toggle('show', lvl > 0); $('wanted').classList.toggle('seen', !!(w && w.seen));
    setText('wantedSub', lvl ? (w.seen ? 'SPOTTED' : `SEARCHING ${Math.max(0, Math.ceil(w.need - w.unseen))}s`) : ''); }
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').classList.remove('show'); }
  if (bigTimer > 0) { bigTimer -= dt; if (bigTimer <= 0) $('bigText').classList.remove('show'); }
  for (const [id, b] of bubbles) { b.t -= dt; if (b.t <= 0) bubbles.delete(id); }
  for (let i = pings.length - 1; i >= 0; i--) { pings[i].t -= dt; if (pings[i].t <= 0) pings.splice(i, 1); }
  crashToastCool -= dt; blockedCool -= dt; deadCool -= dt; predCrashCool -= dt;
  { const now = performance.now() / 1000; if (!netStats.t) netStats.t = now; if (now - netStats.t > 2) { netStats.kbps = Math.round(netStats.bytes * 8 / 1000 / (now - netStats.t)); netStats.t = now; netStats.bytes = 0; netStats.snaps = 0; } }
  if (menuOpen) renderMenu();
}
function nearbyVehicle() {
  let best = null, bd = 60;
  for (const v of vehicles) {
    if (v.hidden || v.alt > 10 || v.towed || v.service || v.pursuit || (v.occupied && !v.ai && mode === 'online' && remoteDriverOf(v))) continue;
    if (Math.abs(v.x - me.x) > 160 || Math.abs(v.y - me.y) > 160) continue;
    const d = Math.hypot(v.x - me.x, v.y - me.y) - TYPES[v.type].length * .5; if (d < bd) { bd = d; best = v; }
  }
  return best;
}
const remoteDriverOf = v => [...remotePlayers.values()].some(p => p.vehicleId === v.id);


// ===========================================================================
// GAMEPAD (standard mapping): RT/LT throttle/brake, left stick steer/walk, right stick look
// ===========================================================================
const pad = { on: false, f: 0, s: 0, run: false, hb: false, dn: false, lx: 0, ly: 0, prev: [], announced: false };
let menuSel = 0;
function pollGamepad(dt) {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  let g = null; for (const x of list) if (x && x.connected) { g = x; break; }
  if (!g) { pad.on = false; pad.f = pad.s = 0; pad.run = pad.hb = pad.dn = false; return; }
  if (!pad.announced) { pad.announced = true; toast(`🎮 ${g.id.split('(')[0].trim() || 'Gamepad'} connected`); }
  pad.on = true;
  const val = i => g.buttons[i] ? g.buttons[i].value : 0, down = i => !!(g.buttons[i] && g.buttons[i].pressed), ax = i => { const v = g.axes[i] || 0; return Math.abs(v) < .16 ? 0 : (v - Math.sign(v) * .16) / .84; };
  const v = currentVehicle, plane = v && v.type === 'plane';
  if (v) { pad.f = clamp(val(7) - val(6), -1, 1); pad.s = ax(0); pad.hb = down(1); pad.run = false; pad.dn = plane && down(4); }
  else { pad.f = -ax(1); pad.s = ax(0); pad.run = down(1) || val(7) > .5; pad.hb = false; pad.dn = false; }
  pad.lx = ax(2); pad.ly = ax(3);
  if (gameStarted && !paused && !menuOpen && (pad.lx || pad.ly)) applyLook(pad.lx * dt * 1100, pad.ly * dt * 700);
  const edge = i => { const p = down(i), e = p && !pad.prev[i]; pad.prev[i] = p; return e; };
  if (menuOpen) {
    const items = menuItems().filter(it => it.run);
    if (edge(12)) menuSel = (menuSel + items.length - 1) % Math.max(1, items.length);
    if (edge(13)) menuSel = (menuSel + 1) % Math.max(1, items.length);
    if (edge(0) && items[menuSel]) { const it = items[menuSel]; menuKey(it.key === 'Esc' ? 'Escape' : /^\d$/.test(it.key) ? 'Digit' + it.key : 'Key' + it.key); }
    if (edge(1) || edge(8)) menuKey('Escape');
    for (const i of [2, 3, 4, 5, 9]) edge(i);
    textCache.delete('h:actMenuBody'); renderMenu();
    return;
  }
  if (!gameStarted) { if (edge(0) || edge(9)) startGame(); return; }
  if (paused) { if (edge(9) || edge(0)) { setPaused(false); } for (const i of [1, 2, 3, 4, 5, 8, 12, 13]) edge(i); return; }
  const map = { 0: 'KeyE', 2: 'KeyH', 3: 'KeyV', 5: 'KeyQ', 8: 'KeyJ', 9: 'Escape', 12: 'KeyC', 13: 'KeyT', 14: 'KeyM', 15: 'KeyR' };
  if (!plane) map[4] = 'KeyR';
  for (const [i, code] of Object.entries(map)) if (edge(+i)) pressKey(code);
  for (const i of [1, 4, 6, 7]) edge(i);
}

// ===========================================================================
// RACE GHOSTS: record your run at 5 Hz, keep the best, replay it next time
// ===========================================================================
const ghost = { rec: null, recNext: 0, play: null, playStart: 0, raceId: -1, loading: false };
const ghostKey = race => `pm.ghost.v10.${W.worldSeed()}.${race}`;
async function ghostLoad(race) {
  ghost.raceId = race; ghost.play = null;
  let best = store.get(ghostKey(race), null);
  const base = httpEndpoint($('serverUrl').value);
  if (mode === 'online' && base) { try { const r = await fetch(`${base}/ghost?seed=${encodeURIComponent(W.worldSeed())}&race=${race}`); if (r.ok) { const g = await r.json(); if (!best || g.time < best.time) best = g; } } catch { /* none */ } }
  if (ghost.raceId === race && best && Array.isArray(best.data)) { ghost.play = best; addChat('', '', `👻 Racing the ghost of ${best.name} · ${fmtT(best.time)}`, true); }
}
function ghostStart() { const a = status.act; if (!a || a.kind !== 'race') return; ghost.rec = { race: a.race, data: [] }; ghost.recNext = 0; ghost.playStart = sigTime(); }
function ghostAbort() { ghost.rec = null; }
function ghostTick(dt) {
  const a = status.act;
  if (a && a.kind === 'race' && (a.phase === 'lobby' || a.phase === 'countdown') && ghost.raceId !== a.race && !ghost.loading) { ghost.loading = true; ghostLoad(a.race).finally(() => { ghost.loading = false; }); }
  if (!a || a.kind !== 'race') { ghost.rec = null; if (ghost.raceId !== -1) { ghost.raceId = -1; ghost.play = null; } }
  // samples are taken on the sim/server clock (5 Hz), so slow-mo and frame drops don't skew the replay
  const v = currentVehicle;
  if (ghost.rec && v) {
    const t = sigTime() - ghost.playStart;
    while (ghost.rec && t >= ghost.recNext) { ghost.recNext += .2; ghost.rec.data.push(Math.round(v.x * 4), Math.round(v.y * 4), Math.round(angleWrap(v.a) * 1000)); if (ghost.rec.data.length > 8997) ghost.rec = null; }
  }
}
function ghostFinish(time) {
  const r = ghost.rec; ghost.rec = null; if (!r || !Number.isFinite(time) || r.data.length < 30) return;
  const old = store.get(ghostKey(r.race), null), name = (mode === 'online' ? $('playerName').value.trim() : sim?.players.get('local')?.name) || 'You';
  if (!old || time < old.time) { store.set(ghostKey(r.race), { name, time, data: r.data }); addChat('', '', `👻 New personal-best ghost saved · ${fmtT(time)}`, true); }
  if (mode === 'online') net.send({ t: 'ghost', race: r.race, data: r.data });
}
function ghostPose() {
  const g = ghost.play, a = status.act; if (!g || !a || a.kind !== 'race' || a.phase !== 'running' || !ghost.playStart) return null;
  const t = sigTime() - ghost.playStart, f = t * 5, i = Math.floor(f), n = g.data.length / 3;
  if (i < 0 || i >= n - 1) return null;
  const k = f - i, A = i * 3, B = A + 3, d = g.data;
  const a0 = d[A + 2] / 1000, a1 = d[B + 2] / 1000;
  return { x: (d[A] + (d[B] - d[A]) * k) / 4, y: (d[A + 1] + (d[B + 1] - d[A + 1]) * k) / 4, a: a0 + angleWrap(a1 - a0) * k, name: g.name, time: g.time };
}
function drawGhost(c) {
  const p = ghostPose(); if (!p || !inFrustum(p.x, p.y, 80)) return;
  const L = TYPES.sport.length, Wd = TYPES.sport.width, v = { type: 'sport', x: p.x, y: p.y, a: p.a, pitch: 0, roll: 0, z: physGround(p.x, p.y), surf: surfaceOffset(p.x, p.y) };
  const F = vehicleFrame(v, vehBaseRaw(v));
  localBox(F, 0, 0, L, Wd, 2, 9.5, 'rgba(110,220,255,.30)', 'rgba(150,235,255,.34)');
  localBox(F, -L * .06, 0, L * .44, Wd * .8, 9.5, 13.5, 'rgba(170,240,255,.26)');
  ghost.pose = p;
}

// ===========================================================================
// ACTIVITY MENU (J) · GARAGE · CHAT · PINGS · LEADERBOARDS
// ===========================================================================
function sendAction(msg) {
  if (mode === 'online') { net.send(msg); return; }
  const id = 'local';
  switch (msg.t) {
    case 'e': sim.interact(id); break; case 'horn': sim.horn(id); break; case 'tow': sim.callTow(id); break;
    case 'act': sim.activity(id, { kind: msg.kind }); break; case 'garage': sim.garage(id, msg); break;
    case 'chat': sim.chat(id, msg.text); break; case 'emote': sim.emote(id, msg.e); break;
    case 'ping': sim.ping(id, msg.x, msg.y); break; case 'vote': sim.voteHour(id); break;
  }
}
function menuItems() {
  const s = status, v = currentVehicle, items = [];
  if (menuOpen === 'garage') {
    const g = s.garage || [];
    g.forEach((c, i) => items.push({ key: String(i + 1), label: `DELIVER · ${TYPES[c.type]?.label || c.type}`, sub: `<i class="sw" style="background:${esc(c.color)}"></i> ${WHEEL_STYLES[c.wheel | 0]} wheels`, run: () => sendAction({ t: 'garage', op: 'deliver', i }) }));
    if (!g.length) items.push({ key: '–', label: 'GARAGE EMPTY', sub: 'Buy a car at any mechanic’s pad (green wrench)', run: null });
    if (s.mech && s.mech.canGarage) {
      items.push({ key: 'B', label: s.mech.owned ? 'ALREADY YOURS' : `BUY THIS CAR · $${s.mech.price}`, sub: `${g.length}/${GARAGE_LIMIT} slots used`, run: s.mech.owned ? null : () => sendAction({ t: 'garage', op: 'buy' }) });
      items.push({ key: 'P', label: 'RESPRAY · $120', sub: PAINT_SHOP.map((c, i) => `<i class="sw${i === paintPick ? ' on' : ''}" style="background:${c}"></i>`).join('') + ' ← → to choose', run: () => sendAction({ t: 'garage', op: 'paint', c: paintPick }) });
      items.push({ key: 'W', label: 'SWAP WHEELS · $80', sub: `Next: ${WHEEL_STYLES[((v?.wheel | 0) + 1) % WHEEL_STYLES.length]}`, run: () => sendAction({ t: 'garage', op: 'wheels' }) });
    }
    items.push({ key: 'Esc', label: 'BACK', run: () => { menuOpen = 'main'; } });
    return items;
  }
  const f = nearestFlag(), race = publicActs.find(a => a.kind === 'race' && a.phase === 'lobby'), get = publicActs.find(a => a.kind === 'getaway'), derby = publicActs.find(a => a.kind === 'derby');
  if (s.act || s.taxi) items.push({ key: '0', label: s.taxi ? 'GO OFF DUTY' : 'LEAVE ACTIVITY', sub: s.act ? s.act.kind.toUpperCase() : 'TAXI', run: () => sendAction({ t: 'act', kind: 'leave' }) });
  items.push({ key: '1', label: race && !s.act ? `JOIN RACE · ${race.name}` : 'RACE', sub: f ? `${f.R.name} · ${Math.round(f.d * WORLD_TO_METERS)} m away${f.d > 700 ? ' — drive to the 🏁 flag' : ''}` : 'No race routes in this city', run: () => sendAction({ t: 'act', kind: 'race' }) });
  items.push({ key: '2', label: get ? 'JOIN THE PURSUIT' : 'GETAWAY', sub: get ? `${get.n} in the chase` : 'Outrun three interceptors for 2:30', run: () => sendAction({ t: 'act', kind: 'getaway' }) });
  items.push({ key: '3', label: derby ? 'JOIN DERBY' : 'DEMOLITION DERBY', sub: derby ? `${derby.n} signed up · ${derby.phase}` : 'Last car running in the industrial yard', run: () => sendAction({ t: 'act', kind: 'derby' }) });
  items.push({ key: '4', label: s.taxi ? 'TAXI · OFF DUTY' : 'TAXI', sub: 'Pick up fares, beat the meter', run: () => sendAction({ t: 'act', kind: 'taxi' }) });
  items.push({ key: '5', label: 'GARAGE', sub: `${(s.garage || []).length} car${(s.garage || []).length === 1 ? '' : 's'} owned${s.mech ? ' · on a mechanic pad' : ''}`, run: () => { menuOpen = 'garage'; } });
  return items;
}
let paintPick = 0;
function renderMenu() {
  const items = menuItems();
  let k = 0; const sel = pad.on ? menuSel : -1;
  setHTML('actMenuBody', items.map(it => `<button class="menuitem${it.run ? '' : ' off'}${it.run && k++ === sel ? ' sel' : ''}" data-k="${esc(it.key)}"><kbd>${esc(it.key)}</kbd><span><b>${esc(it.label)}</b>${it.sub ? `<small>${it.sub}</small>` : ''}</span></button>`).join(''));
  setText('actMenuTitle', menuOpen === 'garage' ? 'GARAGE' : 'ACTIVITIES');
}
function openMenu(which) { menuOpen = which; $('actMenu').classList.remove('hidden'); textCache.delete('h:actMenuBody'); renderMenu(); if (document.pointerLockElement) document.exitPointerLock?.(); }
function closeMenu() { menuOpen = null; $('actMenu').classList.add('hidden'); }
function menuKey(code) {
  if (code === 'Escape' || code === 'KeyJ') { if (menuOpen === 'garage' && code === 'Escape') { menuOpen = 'main'; renderMenu(); } else closeMenu(); return true; }
  if (menuOpen === 'garage' && (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'KeyA' || code === 'KeyD')) { paintPick = (paintPick + (code === 'ArrowLeft' || code === 'KeyA' ? -1 : 1) + PAINT_SHOP.length) % PAINT_SHOP.length; textCache.delete('h:actMenuBody'); renderMenu(); return true; }
  const key = code.startsWith('Digit') ? code.slice(5) : code.startsWith('Key') ? code.slice(3) : code;
  const it = menuItems().find(i => i.key === key);
  if (it && it.run) { const wasGarage = menuOpen === 'garage'; it.run(); if (menuOpen === 'main' || (!wasGarage && menuOpen !== 'garage')) { if (menuOpen === 'main') { textCache.delete('h:actMenuBody'); renderMenu(); } else closeMenu(); } else { textCache.delete('h:actMenuBody'); renderMenu(); } }
  return true;
}
$('actMenuBody').addEventListener('click', e => { const b = e.target.closest('.menuitem'); if (!b) return; const k = b.dataset.k; menuKey(k === 'Esc' ? 'Escape' : /^\d$/.test(k) ? 'Digit' + k : 'Key' + k); });
$('actMenuClose').addEventListener('click', closeMenu);
function openChat() { chatOpen = true; $('chatPanel').classList.add('open'); const i = $('chatInput'); i.value = ''; i.focus(); keys = Object.create(null); if (document.pointerLockElement) document.exitPointerLock?.(); }
function closeChat() { chatOpen = false; $('chatPanel').classList.remove('open'); $('chatInput').blur(); }
$('chatInput').addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'Enter') { const t = e.target.value.trim(); if (t) { const m = /^\/(\d)$/.exec(t); if (m) sendAction({ t: 'emote', e: +m[1] - 1 }); else sendAction({ t: 'chat', text: t }); } closeChat(); }
  else if (e.key === 'Escape') closeChat();
});
$('emoteRow').innerHTML = EMOTES.map((e, i) => `<button class="emote" data-e="${i}" title="/${i + 1}">${e}</button>`).join('');
$('emoteRow').addEventListener('click', e => { const b = e.target.closest('.emote'); if (b) { sendAction({ t: 'emote', e: +b.dataset.e }); closeChat(); } });
// Ping where the camera is looking (march the view ray to the ground), or just ahead.
function dropPing() {
  const c = cameraState(), dirx = Math.cos(c.yaw), diry = Math.sin(c.yaw), slope = Math.tan(clamp(c.pitch - .05, -.6, .3));
  let x = c.x, y = c.y, z = c.z, hit = null;
  for (let i = 0; i < 160; i++) { x += dirx * 40; y += diry * 40; z += slope * 40; if (z < groundZ(x, y)) { hit = { x, y }; break; } }
  if (!hit) { const q = viewVeh() || me; hit = { x: q.x + dirx * 600, y: q.y + diry * 600 }; }
  sendAction({ t: 'ping', x: hit.x, y: hit.y });
}
async function refreshScores() {
  const seed = W.worldSeed();
  let boards = null;
  const base = httpEndpoint($('serverUrl').value);
  if (mode === 'online' && base) { try { const r = await fetch(`${base}/scores?seed=${encodeURIComponent(seed)}`); if (r.ok) boards = (await r.json()).boards; } catch { /* offline */ } }
  if (!boards) boards = store.get(`pm.scores.v9.${seed}`, {});
  const label = b => { const [k, i] = b.split(':'); return k === 'race' ? `🏁 ${RACES[+i]?.name || 'Race'}` : `🛹 ${RAMPS[+i]?.name || 'Jump'}`; };
  const fmt = (b, e) => b.startsWith('race') ? fmtT(e.value) + '.' + String(Math.round((e.value % 1) * 100)).padStart(2, '0') : `${e.value} m`;
  const rows = Object.entries(boards).sort().slice(0, 12).map(([b, list]) => `<div class="lbrow"><span>${esc(label(b))}</span><b>${esc(list[0].name)} · ${fmt(b, list[0])}</b></div>`).join('');
  const html = rows || `<div class="lbempty">No records in <b>${esc(seed)}</b> yet — set the first one.</div>`;
  $('leaderboard').innerHTML = `<div class="lbhead">RECORDS · ${esc(seed.toUpperCase())}${mode === 'online' ? ' · SERVER' : ' · THIS DEVICE'}</div>` + html;
  $('startBoard').innerHTML = html;
}

// ===========================================================================
// AUDIO
// ===========================================================================
const sfx = createSfx();
const stations = RADIO_STATIONS;
let stationIndex = 0, muted = false;
const radioPlayer = createRadioController({
  onTrackChange: ({ station, stationIndex: index, track }) => {
    stationIndex = index;
    $('stationName').textContent = station.name;
    $('stationTrack').textContent = track ? `${track.title} — ${track.artist}` : 'Selecting track…';
    $('stationGenre').textContent = muted ? `RADIO MUTED · ${station.frequency}` : `${station.genre} · ${station.frequency}`;
    $('radioMute').textContent = muted ? '♪' : 'M';
    $('radioMute').setAttribute('aria-label', muted ? 'Unmute radio' : 'Mute radio');
  },
  onStatus: message => { if (message && message !== 'ON AIR') $('stationTrack').title = message; },
  fadeSeconds: 3.2, initialVolume: .58
});
// Only ask for local files the build actually shipped (scripts/fetch-soundtrack.sh writes the index).
const musicIndex = fetch('/music/index.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : { files: [] }).then(j => radioPlayer.setLocalIndex(Array.isArray(j.files) ? j.files : [])).catch(() => radioPlayer.setLocalIndex([]));
const panFor = (x, y) => { const c = activeCamera; if (!c) return 0; const dx = x - c.x, dy = y - c.y, d = Math.hypot(dx, dy) || 1; return clamp((-dx * c.sin + dy * c.cos) / d, -1, 1) * .8; };
let sirenT = 0;
function updateAudio(dt) {
  radioPlayer.update();
  if (!sfx.ctx) return;
  const v = viewVeh(), live = gameStarted && !(paused && mode === 'offline');
  if (v && live) { const s = TYPES[v.type]; sfx.engine(v.type, Math.abs(v.speed) / s.max, riding ? .2 : v.throttle || 0, true); }
  else sfx.engine(v ? v.type : 'compact', 0, 0, false);
  sfx.squeal(live && currentVehicle && !currentVehicle.air ? squealLevel : 0);
  const list = [];
  if (live) {
    const q = v || me;
    for (const o of vehicles) { if (o === v || o.hidden || o.type === 'plane' || Math.abs(o.speed) < 8) continue; const d = Math.hypot(o.x - q.x, o.y - q.y); if (d < 900) list.push({ type: o.type, ratio: Math.abs(o.speed) / TYPES[o.type].max, dist: d, pan: panFor(o.x, o.y), o }); }
    list.sort((a, b) => a.dist - b.dist);
    sirenT -= dt; if (sirenT <= 0) { sirenT = .44; const cop = list.find(e => e.o.pursuit && e.dist < 800); if (cop) sfx.siren(cop.pan, clamp(1 - cop.dist / 800, .2, 1)); }
  }
  sfx.traffic(list.slice(0, 4));
  radioPlayer.setMuffle(v && !riding ? 0 : 1);
}
function startRadio() {
  if (sfx.init()) { sfx.resume(); radioPlayer.attachAudioGraph(sfx.ctx, sfx.output); }
  musicIndex.finally(() => radioPlayer.start());
}
function setStation(index) {
  const wasPlaying = radioPlayer.getState().playing;
  radioPlayer.setStation(index);
  stationIndex = radioPlayer.getState().stationIndex;
  if (gameStarted && !wasPlaying) startRadio();
}
function toggleMute() {
  muted = radioPlayer.toggleMute();
  const st = stations[stationIndex];
  $('stationGenre').textContent = muted ? 'RADIO MUTED' : `${st.genre} · ${st.frequency}`;
  $('radioMute').textContent = muted ? '♪' : 'M'; $('radioMute').setAttribute('aria-label', muted ? 'Unmute radio' : 'Mute radio');
}
$('radioMute').addEventListener('click', toggleMute);
$('radioVolume').addEventListener('input', e => { const value = radioPlayer.setVolume(Number(e.target.value)); $('radioVolumeValue').textContent = `${Math.round(value * 100)}%`; });
$('nextStation').addEventListener('click', () => setStation(stationIndex + 1));
$('prevStation').addEventListener('click', () => setStation(stationIndex - 1));

// ===========================================================================
// INPUT, PAUSE, SESSIONS
// ===========================================================================
let pointerLocked = false, dragging = false, lastUnlock = -1e9;
function requestLock() { try { const r = canvas.requestPointerLock?.(); r?.catch?.(() => {}); } catch { /* ignore */ } }
function applyLook(mx, my) {
  if (viewVeh()) { lookYaw = clamp(lookYaw + mx * .0024, -2.4, 2.4); lookIdle = 0; }
  else { footLookYaw = angleWrap(footLookYaw + mx * .0024); footLookTouched = true; }
  viewPitch = clamp(viewPitch - my * .0017, -.32, .34);
}
canvas.addEventListener('mousedown', () => { if (!gameStarted || paused || menuOpen || chatOpen) return; dragging = true; if (!pointerLocked) requestLock(); });
addEventListener('mouseup', () => { dragging = false; });
document.addEventListener('mousemove', e => { if (!gameStarted || paused || menuOpen || (!pointerLocked && !dragging)) return; applyLook(e.movementX || 0, e.movementY || 0); });
document.addEventListener('pointerlockchange', () => {
  const was = pointerLocked; pointerLocked = document.pointerLockElement === canvas;
  if (pointerLocked) toast('Mouse look on · ESC to pause.');
  else if (was && gameStarted && !paused && !menuOpen && !chatOpen) { lastUnlock = performance.now(); setPaused(true); }
});
function setPaused(p) {
  if (!gameStarted) return;
  paused = p; $('pauseOverlay').classList.toggle('hidden', !p); keys = Object.create(null); dragging = false;
  $('pauseNote').textContent = mode === 'online' ? 'The shared city keeps moving — your car brakes while you’re here.' : 'The city can wait. Your radio can’t.';
  if (p) {
    const st = status.stats || {};
    $('statCash').textContent = `$${(status.cash || 0).toLocaleString()}`;
    $('pauseStats').innerHTML = [['JOBS', st.jobs], ['STUNTS', st.stunts], ['RACES', st.races], ['FARES', st.fares], ['ESCAPES', st.escapes], ['DERBIES', st.derbies], ['TOWS', st.tows], ['CRASHES', st.crashes]].map(([k, v]) => `<div>${k}<b>${v || 0}</b></div>`).join('');
    refreshScores();
    if (document.pointerLockElement) document.exitPointerLock?.();
  }
}
function startGame() {
  if (gameStarted) return;
  const s = $('seedInput').value.trim();
  if (mode === 'offline' && s && normalizeCitySeed(s) !== W.worldSeed()) newOfflineSession(s);
  if (sim) sim.players.get('local') && (sim.players.get('local').name = $('playerName').value.trim() || 'Driver');
  gameStarted = true; paused = false; $('startOverlay').classList.add('hidden');
  store.set('pm.name.v9', $('playerName').value.trim() || 'Driver');
  startRadio(); toast('Welcome to Port Meridian. Click or drag to look · J for activities.'); requestLock();
}
function toggleFullscreen() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.(); }
function defaultGameServerUrl() {
  const saved = store.get('pm.server.v9', '');
  if (saved) return saved;
  const configured = import.meta.env?.VITE_GAME_SERVER_URL;
  if (configured) return configured;
  const host = location.hostname || 'localhost';
  return `${location.protocol === 'https:' ? 'https' : 'http'}://${host}:8000`;
}
$('serverUrl').value = defaultGameServerUrl();
$('playerName').value = store.get('pm.name.v9', 'Driver');
async function goOnline() {
  const button = $('connectButton');
  if (net.connected) { leaveOnline('Back to your local city.'); return; }
  button.disabled = true; button.textContent = 'CONNECTING…';
  try {
    const endpoint = $('serverUrl').value.trim(); store.set('pm.server.v9', endpoint);
    const name = $('playerName').value.trim() || 'Driver'; store.set('pm.name.v9', name);
    const seed = normalizeCitySeed($('seedInput').value || W.worldSeed());
    const w = await net.connect({ endpoint, roomId: 'port_meridian', seed, name, token: playerToken });
    saveOfflineProfile();
    const fp = buildClientWorld(w.seed);
    if (fp.hash !== w.fingerprint.hash) { console.warn('World fingerprint mismatch', fp, w.fingerprint); toast(`⚠ This browser built a slightly different city than the server (${fp.hash} vs ${w.fingerprint.hash}) — expect corrections.`); }
    mode = 'online'; sim = null; myPid = w.pid;
    roster.clear(); remotePlayers.clear(); for (const p of w.roster) roster.set(p.id, { name: p.name, color: p.color });
    applyCatalog(w.catalog); publicActs = w.acts || [];
    me = createPlayerState({ id: w.pid, name }); me.x = w.x; me.y = w.y; me.a = w.a; footLookYaw = w.a; footLookTouched = false;
    pendingCmds.length = 0; lastTp = -1; serverTimeOffset = null; serverClock = w.clock; status = { cash: 0, stats: {}, garage: [] };
    predOffset.x = predOffset.y = 0; syncRefs(); snapCamera();
    button.textContent = 'LEAVE ONLINE CITY';
    $('roomCode').textContent = `Seed ${w.seed} · ${w.roster.length} in city · share this seed so friends land in the same city.`;
    $('networkBadge').textContent = 'ONLINE'; $('networkBadge').classList.add('online');
    updateRosterUI(); refreshScores();
    toast(`Joined ${w.seed} · ${w.roster.length} player${w.roster.length === 1 ? '' : 's'} · server simulation ${w.simulationHz} Hz`);
    addChat('', '', `You joined ${w.seed}. Press Enter to chat, Q to ping.`, true);
    if (!gameStarted) startGame();
  } catch (error) {
    console.error('Connection failed:', error);
    $('netStatus').textContent = `Connection failed · ${error?.message || 'check server URL'}`;
    button.textContent = 'RETRY ONLINE';
  } finally { button.disabled = false; if (net.connected) button.textContent = 'LEAVE ONLINE CITY'; }
}
function leaveOnline(msg) {
  if (net.connected) net.disconnect(true);
  mode = 'offline'; myPid = null; roster.clear(); remotePlayers.clear(); publicActs = []; pendingCmds.length = 0;
  newOfflineSession(W.worldSeed());
  $('connectButton').textContent = 'PLAY ONLINE'; $('networkBadge').textContent = 'OFFLINE'; $('networkBadge').classList.remove('online');
  $('netStatus').textContent = 'Offline · this tab hosts the city';
  $('roomCode').textContent = 'Same seed + same server = same city for everyone.';
  if (msg) toast(msg);
}
$('connectButton').addEventListener('click', goOnline);
$('startButton').addEventListener('click', startGame);
$('resumeButton').addEventListener('click', () => { setPaused(false); requestLock(); });
$('rendererToggle').addEventListener('click', () => { rendererPref = GLR ? 'software' : 'gpu'; store.set('pm.renderer.v9', rendererPref); setupRenderer(); toast(`Renderer: ${GLR ? 'GPU (WebGL2)' : 'software'}`); });
const KEYMAP = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD', ShiftRight: 'ShiftLeft', ControlRight: 'ControlLeft' };
const PREVENT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);
const ONE_SHOT = new Set(['KeyC', 'KeyG', 'KeyE', 'KeyR', 'KeyM', 'Escape', 'KeyF', 'KeyH', 'KeyT', 'KeyV', 'KeyJ', 'KeyQ', 'Enter', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit0']);
function pressKey(code, repeat = false, raw = code) {
  if (repeat && ONE_SHOT.has(code)) return;
  if (menuOpen) { menuKey(raw.startsWith('Arrow') ? raw : code); return; }
  keys[code] = true;
  if (!gameStarted) { if (code === 'Enter') startGame(); return; }
  if (code === 'Escape') { if (performance.now() - lastUnlock < 450) return; setPaused(!paused); return; }
  if (paused) return;
  switch (code) {
    case 'KeyE': sendAction({ t: 'e' }); break;
    case 'KeyR': setStation(stationIndex + 1); break;
    case 'KeyM': toggleMute(); break;
    case 'KeyF': toggleFullscreen(); break;
    case 'KeyV': setCameraMode(); break;
    case 'KeyH': if (currentVehicle && currentVehicle.type !== 'plane') { sfx.honk(); sendAction({ t: 'horn' }); } break;
    case 'KeyG': highQuality = !highQuality; toast(highQuality ? 'Ground textures on.' : 'Ground textures off — faster on slow machines.'); break;
    case 'KeyC': sendAction({ t: 'tow' }); break;
    case 'KeyT': sendAction({ t: 'vote' }); break;
    case 'KeyJ': keys = Object.create(null); openMenu('main'); break;
    case 'KeyQ': dropPing(); break;
    case 'Enter': openChat(); break;
    case 'Digit1': setStation(0); break; case 'Digit2': setStation(1); break; case 'Digit3': setStation(2); break;
  }
}
addEventListener('keydown', e => { if (e.target && e.target.tagName === 'INPUT') return; if (PREVENT.has(e.code)) e.preventDefault(); pressKey(KEYMAP[e.code] || e.code, e.repeat, e.code); });
addEventListener('keyup', e => { keys[KEYMAP[e.code] || e.code] = false; });
addEventListener('blur', () => { keys = Object.create(null); if (gameStarted && !paused && !chatOpen) setPaused(true); });
addEventListener('beforeunload', saveOfflineProfile);

(function setupTouch() {
  const touchDevice = ('ontouchstart' in window) || (window.matchMedia && matchMedia('(pointer:coarse)').matches);
  if (!touchDevice) return;
  $('touch').classList.add('on');
  const stick = $('stick'), knob = $('knob'); let stickId = null, lookId = null, lx = 0, ly = 0;
  const setStick = t => { const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = (t.clientX - cx) / 52, dy = (t.clientY - cy) / 52; const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    touchAxis.x = Math.abs(dx) < .12 ? 0 : dx; touchAxis.y = Math.abs(dy) < .12 ? 0 : dy; knob.style.transform = `translate(${dx * 40}px,${dy * 40}px)`; };
  stick.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0]; stickId = t.identifier; setStick(t); }, { passive: false });
  addEventListener('touchmove', e => { for (const t of e.changedTouches) { if (t.identifier === stickId) setStick(t); else if (t.identifier === lookId && gameStarted && !paused) { applyLook((t.clientX - lx) * 1.5, (t.clientY - ly) * 1.5); lx = t.clientX; ly = t.clientY; } } }, { passive: true });
  const end = e => { for (const t of e.changedTouches) { if (t.identifier === stickId) { stickId = null; touchAxis.x = touchAxis.y = 0; knob.style.transform = ''; } if (t.identifier === lookId) lookId = null; } };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  canvas.addEventListener('touchstart', e => { const t = e.changedTouches[0]; if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; } }, { passive: true });
  for (const b of document.querySelectorAll('.tbtn')) {
    const code = b.dataset.k;
    b.addEventListener('touchstart', e => { e.preventDefault(); b.classList.add('down'); pressKey(code); }, { passive: false });
    b.addEventListener('touchend', e => { e.preventDefault(); b.classList.remove('down'); keys[code] = false; }, { passive: false });
  }
})();

// Adaptive resolution keeps either renderer near 60 fps on slower machines.
let perfEMA = 16, perfTimer = 0, treeLod = 1;
function adaptQuality(ms, dt) {
  perfEMA = perfEMA * .92 + ms * .08; perfTimer += dt; if (perfTimer < 1.2) return; perfTimer = 0;
  // Tree detail is the first thing to give back on slow machines.
  if (perfEMA > 24) treeLod = Math.max(.45, treeLod - .1); else if (perfEMA < 14) treeLod = Math.min(1, treeLod + .05);
  if (GLR) { if (perfEMA > 22 && glScale > .55) glScale = Math.max(.55, glScale - .1); else if (perfEMA < 11 && glScale < dpr) glScale = Math.min(dpr, glScale + .1); return; }
  if (perfEMA > 24 && depthScale > .5) depthScale = Math.max(.5, depthScale - .06);
  else if (perfEMA < 12 && depthScale < .9) depthScale = Math.min(.9, depthScale + .04);
}
function updateSlowmo(dt) {
  const v = currentVehicle;
  slowmoCool -= dt; fovKick = Math.max(0, fovKick - dt * 1.4);
  if (v && v.air && v.type !== 'plane' && slowmoCool <= 0 && (v.airT || 0) > .3 && Math.abs(v.vz || 0) < 40 && (v.airMax || 0) > 55) {
    slowmoCool = 3.5; sfx.whoosh();
    if (mode === 'offline') slowmoT = .85; else fovKick = 1;
  }
  if (slowmoT > 0) { slowmoT -= dt; timeScale += (.33 - timeScale) * (1 - Math.exp(-dt * 12)); }
  else timeScale += (1 - timeScale) * (1 - Math.exp(-dt * 6));
}
function applyPredOffset(sign) {
  const v = me.vehicle, ox = predOffset.x * sign, oy = predOffset.y * sign;
  if (!ox && !oy) return;
  if (v) { v.x += ox; v.y += oy; } else { me.x += ox; me.y += oy; }
}
function frame(ts) {
  requestAnimationFrame(frame);
  if (!last) last = ts;
  const raw = Math.max(0, (ts - last) / 1000); last = ts;
  const dt = Math.min(mode === 'online' ? .25 : .1, raw);
  if (paused && mode === 'offline') { updateAudio(dt); return; }
  frameNo++;
  pollGamepad(dt);
  if (gameStarted) {
    elapsed += dt;
    updateSlowmo(dt);
    ghostTick(dt);
    if (mode === 'offline') { for (let rem = dt; rem > 1e-4;) { const s = Math.min(rem, .05); rem -= s; stepOffline(s); } }
    else stepOnline(dt);
    updateLook(dt);
  } else {
    if (mode === 'offline' && sim) { sim.tick(Math.min(dt, .05)); status = sim.statusFor('local'); }
    me.a = angleWrap(me.a + dt * .06); if (!footLookTouched) footLookYaw = me.a;
  }
  syncRefs();
  if (mode === 'online') updateRemoteVehicles(dt);
  const decay = Math.exp(-dt * 10); predOffset.x *= decay; predOffset.y *= decay;
  if (me.vehicle === null && !riding && Math.hypot(me.vx, me.vy) > 2) footBobTime += dt * (keys.ShiftLeft ? 12.5 : 9.2);
  updateLocalAvatar(dt); updateParticles(dt);
  if (gameStarted) updateHUD(dt);
  applyPredOffset(1);
  updateCamera(dt);
  const t0 = performance.now(); render(dt); adaptQuality(performance.now() - t0, dt);
  applyPredOffset(-1);
  updateAudio(dt);
}

// ===========================================================================
// SEEDED WORLD (RE)GENERATION
// ===========================================================================
function buildClientWorld(seed) {
  const t0 = performance.now();
  const fp = W.buildWorld(seed || randomSeedName());
  particles.length = 0; skids.length = 0; pings.length = 0;
  buildSurfaces(); buildStaticMap(); buildStreetDetail(); textCache.clear();
  const s = W.worldSeed();
  $('seedInput').value = s; $('pauseSeed').textContent = s; $('mapSeed').textContent = s.toUpperCase(); $('shareLink').value = shareLink();
  $('dailyBadge').classList.toggle('on', s === dailySeed());
  try { history.replaceState(null, '', location.pathname + location.search + '#seed=' + encodeURIComponent(s)); } catch { /* ignore */ }
  console.info(`Port Meridian v${GAME_VERSION}: built "${s}" in ${Math.round(performance.now() - t0)} ms — ${roadPaths.length} roads, ${buildings.length} buildings, ${MECHANICS.length} garages, ${RAMPS.length} ramps, ${RACES.length} races · fp ${fp.hash}`);
  return fp;
}
function newOfflineSession(seed) {
  saveOfflineProfile();
  buildClientWorld(seed);
  startOfflineSim();
  lookYaw = 0; footLookTouched = false; viewPitch = .06; predOffset.x = predOffset.y = 0;
  syncRefs(); snapCamera(); refreshScores();
}
function shareLink() { let base = ''; try { base = location.href.split('#')[0]; } catch { /* ignore */ } return base + '#seed=' + encodeURIComponent(W.worldSeed()); }
function seedFromURL() { try { const m = /[#&]seed=([^&]+)/.exec(location.hash || ''); return m ? decodeURIComponent(m[1]) : null; } catch { return null; } }
$('seedRandom').addEventListener('click', () => { if (mode === 'online') return toast('Leave the online city to roll a new seed.'); newOfflineSession(randomSeedName()); toast(`New city: ${W.worldSeed()}`); });
$('seedDaily').addEventListener('click', () => { if (mode === 'online') return toast('Leave the online city first.'); newOfflineSession(dailySeed()); toast(`Today's city: ${W.worldSeed()} — same for everyone, all day.`); });
$('seedInput').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); startGame(); } });
$('seedInput').addEventListener('change', () => { const s = $('seedInput').value.trim(); if (mode === 'offline' && s && normalizeCitySeed(s) !== W.worldSeed()) newOfflineSession(s); });
$('playerName').addEventListener('keydown', e => e.stopPropagation());
$('serverUrl').addEventListener('keydown', e => e.stopPropagation());
$('copySeed').addEventListener('click', () => {
  const link = shareLink(), field = $('shareLink'); field.value = link;
  const done = () => toast('Share link copied — anyone who opens it gets this exact city.');
  try { navigator.clipboard.writeText(link).then(done, () => { field.select(); document.execCommand('copy'); done(); }); } catch { field.select(); try { document.execCommand('copy'); done(); } catch { toast('Select the link and copy it.'); } }
});
$('newCity').addEventListener('click', () => {
  if (mode === 'online') leaveOnline(null);
  paused = false; gameStarted = false; $('pauseOverlay').classList.add('hidden'); $('startOverlay').classList.remove('hidden');
  newOfflineSession(randomSeedName());
});
addEventListener('hashchange', () => { const s = seedFromURL(); if (s && normalizeCitySeed(s) !== W.worldSeed() && !gameStarted && mode === 'offline') newOfflineSession(s); });
$('versionTag').textContent = `v${GAME_VERSION}`;
setupRenderer();
newOfflineSession(seedFromURL() || randomSeedName());
setStation(0);
requestAnimationFrame(frame);
// Exposed for automated play-tests and debugging in the console.
window.__pm = { get tris() { return GLR ? GLR.triangles : 0; }, cam(x, y, z, yaw, pitch) { debugCam = x === undefined ? null : { x, y, z: z ?? groundZ(x, y) + 40, yaw: yaw ?? 0, pitch: pitch ?? -.2 }; }, get mode() { return mode; }, get me() { return me; }, get status() { return status; }, get sim() { return sim; }, net, netStats, W, get renderer() { return GLR ? 'gpu' : 'software'; }, sendAction, goOnline, leaveOnline, get vehicles() { return vehicles; }, get pending() { return pendingCmds.length; }, get predOffset() { return predOffset; }, ghost };
})();
