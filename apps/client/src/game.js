// Port Meridian — browser client.
// The city generator, vehicle physics and the whole game simulation live in
// packages/shared and are identical to what the server runs. Offline, this tab
// hosts that simulation itself; online, it predicts your own movement with the
// same physics and reconciles against the server's acknowledged input sequence.
import * as W from '@port-meridian/shared/world';
const isAir = t => W.AIR.has(t);   // plane, jet, helicopter (local `W` widths shadow the module in places)
import {
  stepPlayer, collidePair, pushFootOutOfVehicles, vehAxes, vehBaseRaw, initVehicleZ, restoreVehicleState,
  CMD_MAX_DT, WORLD_TO_METERS, KMH_PER_WORLD_SPEED, NEUTRAL_CMD, strideRate, setWetness, planeHeight, vehicleFloorZ
} from '@port-meridian/shared/physics';
import { createSim, CLOCK_RATE, createPlayerState, pedLook, CLOCK_START, PAINT_SHOP, WHEEL_STYLES, EMOTES, GARAGE_LIMIT, TYPE_PRICE } from '@port-meridian/shared/sim';
import { VF, PF } from '@port-meridian/shared/protocol';
import { ISO_H, IN } from '@port-meridian/shared/interiors';
import { CONSOLE_REACH } from '@port-meridian/shared/campaign';
import { SPEAKERS } from '@port-meridian/shared/dialogue';
import { createRelayPuzzle, rotateRelayTile, relayCircuitComplete, relayPoweredCells } from '@port-meridian/shared/relayPuzzle';
import { streetName, lessonSites, cableDistance, continuityPuzzle, probeContinuity, loadPuzzle, breakerAmps, loadCheck, TERMINALS, inductionPuzzle, windingVolts, TAPS, shortPuzzle, splicePuzzle, spliceLoss, FIBER_COLOURS, SPLICE_N, SPLICE_REACH, budgetPuzzle, farSites, farSplicePuzzle, nextCity, titleCase } from '@port-meridian/shared/lessons';
import { addressPuzzle, ADDR_SITES, subnetSize, dotted } from '@port-meridian/shared/systems';
import { createTerminal, termSuggest, termAccept, termBack, termType, termErase, termRun, termComplete, termTokens, TERM_PROMPT } from './terminal.js';
import { PROP_SPEC, vehiclePropContacts, vehicleHitProp, footPropContacts, makeKnock, propPose, FENCE_SPEC, vehicleFenceContacts, vehicleHitFence, makeFenceBreak, fenceFall } from '@port-meridian/shared/props';
import { weatherAt, fixedWeather, lightningAt, flashLevel, WEATHER_KINDS } from '@port-meridian/shared/weather';
import { GAME_VERSION, dailySeed, normalizeCitySeed } from '@port-meridian/shared';
import { createNetClient, httpEndpoint } from './net.js';
import { createRadioController, RADIO_STATIONS } from './audio/radio.js';
import { createSfx } from './audio/sfx.js';
import { createGLBackend } from './gl-renderer.js';
import { packMesh, uvShift, propSteps, stepRuns, MESH_OBJ_STRIDE, REC_SLOTS, OBJ_NEAR, OBJ_FAR, OBJ_DAY, OBJ_NIGHT, OBJ_HOUSE, OBJ_PART, OBJ_SMALL, OBJ_DEEP, DEEP_R } from './mesh.js';
import { createGroundChunks, CHUNK } from './ground-chunks.js';
import { buildMaterials, windowLine } from './textures.js';
import { PROFILES, doorSpan } from './vehicle-shapes.js';
import { BTN, PLAY, QUICK, deadZone, padDrive, padEdges, padNav, padText } from './gamepad.js';
import { TOUCH_SETS, DRAWER_ACTIONS, touchContext, useCaption, RUN_AT, fullscreenPlan, deviceFacts, FULLSCREEN_ACTION } from './touch.js';
import { CB_KEYS, CB_CURSOR_KEYS, CB_PAD, touchButtons, camYaw, bestSide, cursorStep, screenToGround, fogBytes } from './combat-ui.js';
import { reach, pathTo, hitChance, coverAgainst } from '@port-meridian/shared/combat';
import { readModel, readPerson } from './gltf.js';
import { pedPose, heroPose, VS, WS, BONES, SLOTS, restJoints, boneJoints, boneMatrices } from './people.js';
import { buildLights, LL_MAX, LG_N } from './local-lights.js';
import { lightToneOf, glowColour } from './far-data.js';
import { farTownData } from './far-data.js';
import { packFarItems, countAtLeast } from './far-instances.js';
import { TREE_SHAPES, TREE_SHADOW_PTS, TREE_SHADOW_RGBA, packTrees } from './tree-instances.js';

(() => {
'use strict';
const {
  clamp, dist, smooth01, angleWrap, hash3, inRect, rgbaColor, shade, rngFactory,
  buildings, trees, vehicles, peds, lamps, roadPaths, roadPieces,
  MECHANICS, RAMPS, TYPES, terrainHeight, groundZ, surfZ, surfaceOffset, rampHeight,
  physGround, bgrid, BGRID, hkey, districtAt, vehicleById, randomSeedName, sampleRoad
} = W;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const mini = document.getElementById('minimap');
const mctx = mini.getContext('2d');
const $ = id => document.getElementById(id);
// (v21.2) online play is parked: the title shows solo play only. ?online=1 brings the server controls back for development.
const ONLINE_PARKED = !/[?&]online=1/.test(location.search);
if (ONLINE_PARKED) document.body.classList.add('parked');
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
const pings = [], chatLog = [], bubbles = new Map();
let serverTimeOffset = null, serverClock = null, offlineProfileT = 0;
let currentVehicle = null, riding = false;
const boardPrev = { v: null, foot: null };   // (v18) what you were in last frame, and where you last stood
const syncRefs = () => { currentVehicle = me.vehicle; riding = !!me.riding; };
const towTruck = () => status.tow ? vehicleById.get(status.tow.truck) : null;
const viewVeh = () => currentVehicle || (riding ? towTruck() : null);
let orbitRest = 0, orbitE = 0, viewPitch = .06, lookYaw = 0, lookIdle = 9, footLookYaw = 0, footLookTouched = false, fovScale = 1, shake = 0, footBobTime = 0, cameraMode = 'third';
let menuOpen = null, chatOpen = false;
const playerToken = (() => { let t = store.get('pm.token.v9', null); if (!/^[a-f0-9]{32}$/.test(t || '')) { const a = new Uint8Array(16); crypto.getRandomValues(a); t = [...a].map(b => b.toString(16).padStart(2, '0')).join(''); store.set('pm.token.v9', t); } return t; })();

// ===========================================================================
// LOCAL AVATAR (third-person figure for the player on foot)
// ===========================================================================
let avatarPose = null;
const localAvatar = { x: 0, y: 0, a: 0, phase: 0, panic: 0, speed: 0, ri: 2718, hero: true, player: true,
  shirt: '#397d88', pants: '#27333d', skin: '#c99a76', hair: '#29231f', shoe: '#24282b', sleeve: true, longHair: false, scale: 1.02, build: 1.02 };
function updateLocalAvatar(dt) {
  localAvatar.x = me.x + predOffset.x; localAvatar.y = me.y + predOffset.y; localAvatar.a = me.a; localAvatar.z = me.z;
  { const info = roster.get(myPid); if (info && info.color) localAvatar.shirt = info.color; }   // your jacket: your colour, as others see it
  localAvatar.speed = Math.hypot(me.vx, me.vy); localAvatar.phase += dt * strideRate(localAvatar.speed); localAvatar.panic = 0;
  if (avatarPose) { localAvatar.speed = avatarPose.speed; localAvatar.phase = avatarPose.phase; }   // (the screenshot harness)
}

// ===========================================================================
// INPUT → COMMANDS
// ===========================================================================
let cmdSeq = 0;
const pendingCmds = [];
const predOffset = { x: 0, y: 0 };
let lastTp = -1;
const inputBlocked = () => paused || chatOpen || !!menuOpen || !!consoleUI || !!dlg || !gameStarted || mapOpen || cb.on || sceneOn();   // (v22.0: a fight takes the keys itself)
function readInput() {
  if (inputBlocked()) return { ...NEUTRAL_CMD, h: currentVehicle ? currentVehicle.a : footLookYaw, hb: !!currentVehicle };
  return {
    f: clamp((keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) - touchAxis.y + pad.f, -1, 1),
    s: clamp((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + touchAxis.x + pad.s, -1, 1),
    h: me && me.inside ? ISO_H : currentVehicle ? currentVehicle.a : footLookYaw,
    run: !!keys.ShiftLeft || pad.run || touchRun, hb: !!keys.Space || pad.hb, dn: !!(keys.KeyX || keys.ControlLeft) || pad.dn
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
function startOfflineSim() {
  const prof = store.get('pm.profile.v9', null);
  const seed = W.worldSeed();
  const campaignKey = `pm.campaign.v21.${seed}`;
  sim = createSim({
    emit: offlineEmit, offline: true,
    campaign: store.get(campaignKey, null),   // (a solo game keeps its campaign in this browser, per world seed)
    onCampaign: state => store.set(campaignKey, state)
  });
  me = sim.addPlayer({ id: 'local', name: $('playerName').value || 'Driver', profile: prof });
  if (wxPref !== 'live') sim.setWeather(wxPref);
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
    for (const c of makeCmds(1 / 30, { ...NEUTRAL_CMD, h: me.a, hb: true })) { curQ = c.q; stepPlayer(me, c, c.dt, silentHooks); pendingCmds.push(c); net.queueCmd(c); }
  },
  onClose: () => { if (mode === 'online') leaveOnline('Disconnected from the server — back to your local city.'); }
});
// street furniture: offline the tab's sim owns knocks; online the server
// sends them (netKnocks) and this tab predicts its own (predKnocks, tagged with the
// command that caused them so input replay applies the slowdown exactly once).
const netKnocks = new Map(), predKnocks = new Map(); let curQ = 0;
const knockOf = id => { const k = mode === 'online' ? netKnocks.get(id) : sim?.knocked.get(id); if (k) return k; const pk = predKnocks.get(id); return pk ? pk.k : null; };
function forEachKnock(fn) { const src = mode === 'online' ? netKnocks : sim?.knocked; if (src) for (const k of src.values()) fn(k); for (const pk of predKnocks.values()) if (!src || !src.has(pk.k.id)) fn(pk.k); }
const predPropDown = id => { if (netKnocks.has(id)) return true; const pk = predKnocks.get(id); return !!pk && pk.q < curQ; };
function predKnock(p, vx, vy, sp, kicked) {
  if (netKnocks.has(p.id) || predKnocks.has(p.id)) return;
  const k = makeKnock(p, vx, vy, sp, sigTime(), Math.random(), kicked);
  predKnocks.set(p.id, { q: curQ, k, at: performance.now() }); propFx(p, k);
}
// fences work the same way, keyed by segment (see props.js)
const netFences = new Map(), predFences = new Map();
function fenceBreakKeys() { const src = mode === 'online' ? netFences : sim?.broken, out = src ? [...src.keys()] : []; for (const k of predFences.keys()) if (!src || !src.has(k)) out.push(k); return out; }   // (v21.29)
const fenceBreakOf = key => { const k = mode === 'online' ? netFences.get(key) : sim?.broken.get(key); if (k) return k; const pk = predFences.get(key); return pk ? pk.k : null; };
const predFenceDown = key => { if (netFences.has(key)) return true; const pk = predFences.get(key); return !!pk && pk.q < curQ; };
function predBreak(g, L, vx, vy, sp) {
  if (netFences.has(g.key) || predFences.has(g.key)) return;
  const k = makeFenceBreak(g, vx, vy, sp, sigTime());
  predFences.set(g.key, { q: curQ, k, at: performance.now() }); fenceFx(g, L, k, vx, vy);
}
const propPred = {
  fences: v => vehicleFenceContacts(v, predFenceDown, (g, L, c) => vehicleHitFence(v, g, L, c, predBreak)),
  props: v => vehiclePropContacts(v, predPropDown, (p, S, c) => vehicleHitProp(v, p, S, c, predKnock)),
  footProps: Q => footPropContacts(Q, predPropDown, predKnock)
};
const silentHooks = { ...propPred };
const predHooks = {
  crash: (v, p) => onFx({ k: 'crash', p, id: v.id }),
  blocked: v => onFx({ k: 'blocked', plane: isAir(v.type) }),
  dead: () => onFx({ k: 'dead' }),
  land: (v, info) => onFx({ k: 'land', ...info, id: v.id }),
  ...propPred
};
const serverNow = () => performance.now() / 1000 + (serverTimeOffset || 0);
function stepOnline(dt) {
  for (const c of makeCmds(dt, readInput())) {
    curQ = c.q; stepPlayer(me, c, c.dt, predHooks); predictCollisions(); pendingCmds.push(c); net.queueCmd(c);
  }
  if (pendingCmds.length > 300) pendingCmds.splice(0, pendingCmds.length - 300);
}
let predCrashCool = 0;
function predictCollisions() {
  const a = me.vehicle;
  if (!a) { if (!me.inside) pushFootOutOfVehicles(me, vehicles.filter(v => !v.hidden)); return; }
  if (isAir(a.type) && a.alt > 20) return;
  for (const o of vehicles) {
    if (o === a || o.hidden || o.alt > 20 || o.towed) continue;
    if (Math.abs(o.x - a.x) > 140 || Math.abs(o.y - a.y) > 140) continue;
    if (Math.abs(vehicleFloorZ(a) - vehicleFloorZ(o)) > 14) continue;   // same test as the server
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
      p = { id: r.id, name: info.name, x: r.x, y: r.y, a: r.a, tx: r.x, ty: r.y, ta: r.a, phase: 0, panic: 0, speed: 0, hero: true, player: true,
        shirt: info.color, pants: '#202c35', skin: ['#c99a76', '#8d5f3f', '#e7c28a', '#6b4430'][r.id % 4], hair: '#29231f', shoe: '#24282b', sleeve: true, longHair: r.id % 3 === 0, scale: 1.02, build: 1, ri: r.id * 97 };
      remotePlayers.set(r.id, p);
    }
    { const was = p.vehicleId ?? null, is = r.vehicleId ?? null;   // (v18) getting in or out: the door and the figure are animated
      if (p.seen !== undefined && was !== is) { if (is !== null && was === null) boardAnim(p, 'in', vehicleById.get(is), { x: p.x, y: p.y }); else if (was !== null && is === null) boardAnim(p, 'out', vehicleById.get(was)); } }
    if (p.here !== r.here) { p.x = r.x; p.y = r.y; p.a = r.a; }   // (v20.0) through a door: their place jumps between the street and the floor inside
    p.inside = r.inside; p.here = r.here;
    p.tx = r.x; p.ty = r.y; p.ta = r.a; p.tz = r.z; p.vehicleId = r.vehicleId; p.riding = r.riding; p.chute = r.chute; p.speed = r.speed; p.seen = now;
  }
  for (const [id, p] of remotePlayers) if (now - p.seen > 3) remotePlayers.delete(id);
  for (const r of s.vehicles) applyVehicleRecord(r, s.time);
  for (const r of s.peds) {
    let p = netPeds.get(r.id);
    if (!p) { p = { id: r.id, ri: r.id, x: r.x, y: r.y, a: r.a, phase: 0, panic: 0, speed: 0, ...pedLook(r.id) }; peds.push(p); netPeds.set(r.id, p); }
    const n = p.net || (p.net = {});
    if (n.t === undefined || Math.hypot(r.x - p.x, r.y - p.y) > 300) { p.x = r.x; p.y = r.y; p.a = r.a; }
    n.x = r.x; n.y = r.y; n.a = r.a; n.t = s.time;
    p.hidden = !!(r.flags & PF.HIDDEN); p.panic = r.flags & PF.PANIC ? 1 : 0; p.fare = !!(r.flags & PF.FARE); p.down = r.flags & PF.DOWN ? 1 : 0;
  }
  reconcileSelf(s);
  netStats.snaps++; netStats.bytes += s.bytes;
}
const netPeds = new Map();
function applyVehicleRecord(r, t) {
  const v = vehicleById.get(r.id); if (!v) return;
  v.hidden = false;
  v.occupied = !!(r.flags & VF.OCCUPIED); v.service = !!(r.flags & VF.SERVICE); v.towed = !!(r.flags & VF.TOWED);
  v.handbrake = !!(r.flags & VF.HANDBRAKE); v.owned = !!(r.flags & VF.OWNED);
  if (v.predicted) return;
  const n = v.net || (v.net = {});
  const jump = n.t === undefined || n.reset !== r.reset || Math.hypot(r.x - v.x, r.y - v.y) > 600;
  Object.assign(n, { t, x: r.x, y: r.y, a: r.a, speed: r.speed, z: r.z, pitch: r.pitch, roll: r.roll, air: !!(r.flags & VF.AIR), reset: r.reset });
  v.damage = r.damage; v.body = r.body || 0;
  if (jump) {
    v.x = r.x; v.y = r.y; v.a = r.a; v.pitch = r.pitch; v.roll = r.roll; v.speed = r.speed;
    if (isAir(v.type)) v.alt = r.z; else { v.z = r.z; v.surf = surfaceOffset(r.x, r.y); }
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
    if (isAir(v.type)) {   // (v20.3) eased in its true height (alt is over the land below the server's place for it, not ours)
      const tz = groundZ(n.x, n.y) + n.z, g = groundZ(v.x, v.y); v.absZ = v.absZ === undefined || Math.abs(tz - v.absZ) > 400 ? tz : v.absZ + (tz - v.absZ) * k; v.alt = Math.max(0, v.absZ - g);
    }
    else {
      v.z = v.z === undefined ? n.z : v.z + (n.z - v.z) * k;
      const so = surfaceOffset(v.x, v.y); v.surf = v.surf === undefined ? so : v.surf + (so - v.surf) * k;
      v.pitch = (v.pitch || 0) + (n.pitch - (v.pitch || 0)) * k; v.roll = (v.roll || 0) + (n.roll - (v.roll || 0)) * k;
    }
  }
  for (let i = peds.length - 1; i >= 0; i--) {
    const p = peds[i], n = p.net; if (!n) continue;
    if (tNow - n.t > 6) { peds.splice(i, 1); netPeds.delete(p.id); continue; }
    if (tNow - n.t > 2.5) { p.hidden = true; continue; }
    const ox = p.x, oy = p.y;
    p.x += (n.x - p.x) * k; p.y += (n.y - p.y) * k; p.a = angleWrap(p.a + angleWrap(n.a - p.a) * k);
    const sp = Math.hypot(p.x - ox, p.y - oy) / Math.max(dt, 1e-3); p.speedEst = (p.speedEst || 0) * .9 + sp * .1;
    p.phase += dt * p.speedEst * .42;
  }
  const kp = 1 - Math.exp(-dt * 13);
  for (const p of remotePlayers.values()) {
    p.x += (p.tx - p.x) * kp; p.y += (p.ty - p.y) * kp; p.a = angleWrap(p.a + angleWrap(p.ta - p.a) * kp);
    if (p.tz === undefined) p.z = undefined; else p.z = p.z === undefined || Math.abs(p.tz - p.z) > 60 ? p.tz : p.z + (p.tz - p.z) * kp;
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
  me.x = S.x; me.y = S.y; me.a = S.a; me.vx = S.vx; me.vy = S.vy; me.z = S.z; me.vz = S.vz; me.riding = S.riding; me.frozen = S.frozen; me.chute = S.chute;
  if (S.inside) {   // (v20.0) inside a building: the same rooms the server built, from the same building
    // (v21.25) and behind the same door: a shop unit's inside is its door's, which the server
    // doesn't send; we work it out from where we're kept (just inside it), as the server did
    const b = me.inside && me.inside.id === S.inside.id ? me.inside.b : W.buildingById(S.inside.id, S.x, S.y), d = b && W.doorInside(b, S.x, S.y);
    if (!me.inside || me.inside.id !== S.inside.id || me.inside.key !== (b && W.interiorKey(b, d))) { const I = b && W.interiorFor(b, d); me.inside = I ? { id: S.inside.id, key: I.key, b, I } : null; hard = true; }
    me.ix = S.inside.ix; me.iy = S.inside.iy; me.ia = S.inside.ia; me.ivx = S.inside.ivx; me.ivy = S.inside.ivy;
  } else if (me.inside) { me.inside = null; hard = true; }
  if (v && S.vehicle) restoreVehicleState(v, S.vehicle);
  for (const c of pendingCmds) { curQ = c.q; stepPlayer(me, c, c.dt, silentHooks); }
  const ax = v ? v.x : me.x, ay = v ? v.y : me.y, err = Math.hypot(bx - ax, by - ay);
  netStats.err = netStats.err * .9 + err * .1;
  if (!hard && err < Math.max(300, Math.abs(v ? v.speed || 0 : 0) * .12)) { predOffset.x += bx - ax; predOffset.y += by - ay; }   // (a fast aircraft's corrections are eased in too, not snapped)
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
  if (e.flags !== undefined) { v.service = !!(e.flags & 1); v.owned = !!(e.flags & 4); v.dormant = !!(e.flags & 8); v.sale = e.sale || (v.owned ? 0 : v.sale); }
  if (e.pk !== undefined && mode === 'online') {   // someone moved a parked car: the server's copy replaces ours
    wokenPks.add(e.pk);
    for (let i = vehicles.length - 1; i >= 0; i--) { const o = vehicles[i]; if (o.local && o.pk === e.pk) { if (v.hidden) { v.x = o.x; v.y = o.y; v.a = o.a; } vehicleById.delete(o.id); vehicles.splice(i, 1); } }
  }
  return v;
}
function applyCatalog(list) {
  const ids = new Set(list.map(e => e.id));
  for (let i = vehicles.length - 1; i >= 0; i--) if (!ids.has(vehicles[i].id) && !vehicles[i].local) { vehicleById.delete(vehicles[i].id); vehicles.splice(i, 1); }
  for (const e of list) ensureVehicle(e);
  for (const v of vehicles) { if (v.local) continue; v.hidden = true; v.ai = null; v.net = null; v.predicted = false; v.driver = null; }
  peds.length = 0; netPeds.clear();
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
function toast(msg) { const el = $('toast'); el.textContent = padPrompts() ? padText(msg) : msg; el.classList.add('show'); toastTimer = 2.8; }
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
let crashToastCool = 0, blockedCool = 0, deadCool = 0;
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
    case 'bail': sfx.crash(60, .5); shake = Math.max(shake, .25); break;
    case 'aircrash': {
      const q = viewVeh() || me, d = Math.hypot(m.x - q.x, m.y - q.y), z = m.z ?? groundZ(m.x, m.y);
      dustBurst(m.x, m.y, z + 4, 18, 3);
      for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283; puff(m.x + Math.cos(a) * 20, m.y + Math.sin(a) * 20, z + 6, Math.cos(a) * 40, Math.sin(a) * 40, 30 + rnd() * 40, 3 + rnd() * 2, 14, 26, i % 3 ? [52, 50, 48] : [210, 120, 50], .6, -3); }
      if (d < 4000) { sfx.crash(400, clamp(1 - d / 4000, .15, 1)); shake = Math.max(shake, clamp(1 - d / 2500, 0, 1)); }
      if (d < 2500) toast(m.type === 'heli' ? 'The helicopter comes down hard.' : 'The aircraft goes down.');
      break;
    }
    case 'blocked': if (blockedCool <= 0) { toast(m.plane ? 'Careful — the aircraft needs room.' : 'Blocked. Find another way.'); blockedCool = 1.2; } break;
    case 'dead': if (deadCool <= 0) { toast("The engine's dead — press C to call a tow."); deadCool = 4; } break;
    case 'land':
      if (m.impact > 70) { shake = Math.max(shake, m.impact / 420); sfx.thud(m.impact); }
      if (m.impact > 60) dustBurst(m.x, m.y, m.z, 10, m.impact / 150);
      break;
    case 'horn': { const q = viewVeh() || me, d = Math.hypot((m.x || 0) - q.x, (m.y || 0) - q.y); if (d < 900) sfx.honk(clamp(1 - d / 900, .15, 1) * (m.soft ? .6 : .9), panFor(m.x, m.y)); break; }
    case 'chime': sfx.chime(m.good !== false); break;
    case 'walkie': sfx.walkie(); break;
    case 'surge': sfx.surge(); break;
    case 'zap': sfx.smash(.5); shake = Math.max(shake, .35); break;   // (v22.3) the live fence
    case 'countdown': countdownT = 3.05; break;
    case 'prop': {
      const p = W.PROPS[m.id]; if (!p) break;
      const k = { id: m.id, t0: m.t0, dir: m.dir, w: m.w, vx: m.vx, vy: m.vy, vz: m.vz, spin: m.spin, smash: m.smash };
      let fresh = true;
      if (mode === 'online') { netKnocks.set(m.id, k); if (predKnocks.delete(m.id)) fresh = false; }
      if (fresh) propFx(p, k);
      break;
    }
    case 'propfix': if (mode === 'online') netKnocks.delete(m.id); break;
    case 'fence': {
      const f = W.fenceSegOf(m.key); if (!f) break;
      const k = { key: m.key, t0: m.t0, fall: m.fall, w: m.w };
      let fresh = true;
      if (mode === 'online') { netFences.set(m.key, k); if (predFences.delete(m.key)) fresh = false; }
      if (fresh) fenceFx(f.seg, f.lot, k, 0, 0);
      break;
    }
    case 'fencefix': if (mode === 'online') netFences.delete(m.key); break;
    case 'pedhit': { const q = viewVeh() || me, d = Math.hypot(m.x - q.x, m.y - q.y); if (d < 900) sfx.thud(clamp(140 - d / 8, 30, 140)); break; }
  }
}
function onServerMessage(m) {
  switch (m.t) {
    case 'toast': if (m.quiet) addChat('', '', m.text, true); else toast(m.text); break;
    case 'fx': onFx(m); break;
    case 'chat': addChat(m.name, m.color, m.text); bubbles.set(m.from, { text: m.text, t: 6 }); break;
    case 'emote': bubbles.set(m.from, { text: EMOTES[m.e] || '👋', t: 3, big: true }); { const n = m.from === myPid || m.from === 'local' ? 'You' : roster.get(m.from)?.name || 'Driver'; addChat(n, roster.get(m.from)?.color || '#fff', EMOTES[m.e] || ''); } break;
    case 'ping': pings.push({ x: m.x, y: m.y, color: m.color || '#55d7d6', name: m.name, t: 12 }); sfx.beep(false); addChat('', '', `📍 ${m.name} pinged ${m.label}`, true); break;
    case 'me': status = m.s || status; me.cash = status.cash; break;
    case 'console': openConsole(m); break;
    case 'scene': break;   // (the conversation is drawn from status.scene, so a reconnect lands in the right place)
    case 'console-result': consoleResult(m); break;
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
  const top = mix3([10, 6, 34], [98, 154, 188], day);   // (v21.1 neon noir) a violet night
  let hor = mix3([66, 20, 84], [200, 212, 200], day); hor = mix3(hor, [255, 84, 150], dusk * .6);
  const L = .24 + .76 * day, m = clockMinutes(), el = Math.asin(clamp(sun, -1, 1)) * .72, az = (m - 360) / 720 * Math.PI;
  const sunDir = [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)];
  return { day, night: 1 - day, dusk, top, hor, sunDir, fog: hor, fogStart: 760, fogEnd: 8200 + 2200 * day,
    light: [clamp(L + dusk * .1 - .06 * (1 - day), 0, 1), clamp(L + dusk * .0 - .03 * (1 - day), 0, 1), clamp(L - dusk * .02 + .1 * (1 - day), 0, 1)], ground: mix3([22, 22, 36], [80, 99, 79], day), starK: 1 - day };
}
// ===========================================================================
// WEATHER — the shared weatherAt() timeline, applied to sky, light, fog,
// wet roads (shader), rain, lightning and sound. Cosmetic except road grip.
// ===========================================================================
const WX_ORDER = ['live', 'clear', 'cloudy', 'rain', 'fog', 'storm'];
let wxPref = store.get('pm.weather.v11', 'live'), densityPref = store.get('pm.density.v11', 'full'), wx = fixedWeather('clear'), netWeatherFix = null, wxForce = null;
let wxFlash = 0, wxStrike = null, lastStrikeT = -1;
const thunderQ = [];
if (!WX_ORDER.includes(wxPref)) wxPref = 'live';
if (!['full', 'medium', 'light', 'off'].includes(densityPref)) densityPref = 'full';
function updateWeather(dt) {
  const t = sigTime(), sn = W.seedNumber();
  if (wxForce) wx = fixedWeather(wxForce);
  else if (mode === 'offline' && sim) wx = sim.weather;
  else wx = netWeatherFix ? fixedWeather(netWeatherFix) : weatherAt(sn, t);
  if (mode !== 'offline' || wxForce) setWetness(wx.wet);   // offline, the sim tick sets it
  const L = lightningAt(sn, t, wx.storm);
  wxStrike = L && L.age < 1.5 ? L : null;
  wxFlash = wxStrike ? flashLevel(L.age) * (1 - L.dist * .55) * clamp((wx.storm - .3) * 2, 0, 1) : 0;
  if (L && L.t0 !== lastStrikeT) { lastStrikeT = L.t0; const delay = .25 + L.dist * 4.5 - L.age; if (delay > -.4) thunderQ.push({ t: Math.max(0, delay), d: L.dist }); }
  for (let i = thunderQ.length - 1; i >= 0; i--) { thunderQ[i].t -= dt; if (thunderQ[i].t <= 0) { if (gameStarted) sfx.thunder(thunderQ[i].d); thunderQ.splice(i, 1); } }
  updateRain(dt);
  // tyre spray off wet roads
  if (wx.wet > .25 && gameStarted) {
    const c = camera;
    for (const v of vehicles) {
      if (v.hidden || v.air || isAir(v.type)) continue;
      const sp = Math.abs(v.speed || 0); if (sp < 60 || (v.x - c.x) ** 2 + (v.y - c.y) ** 2 > 650 * 650) continue;
      if (Math.random() > dt * 22 * wx.wet * Math.min(1.6, sp / 220)) continue;
      const ca = Math.cos(v.a), sa = Math.sin(v.a), L = TYPES[v.type].length, side = Math.random() < .5 ? -1 : 1, Wd = TYPES[v.type].width * .4;
      const x = v.x - ca * L * .42 - sa * Wd * side, y = v.y - sa * L * .42 + ca * Wd * side, z = groundZ(x, y) + 2;
      puff(x, y, z, -ca * sp * .25 + (Math.random() - .5) * 20, -sa * sp * .25 + (Math.random() - .5) * 20, 8 + Math.random() * 10, .55 + Math.random() * .3, 3, 9, [196, 202, 208], .26, 3);
    }
  }
}
function applyWeather(e) {
  const w = wx, cl = w.cloud, day = e.day;
  const g = mix3(mix3([15, 18, 25], [146, 152, 158], day), mix3([9, 11, 15], [70, 77, 88], day), clamp(w.storm * .85 + w.rain * .25, 0, 1));
  e.top = mix3(e.top, g, cl * .9);
  e.hor = mix3(e.hor, mix3(g, [196, 202, 206], .3 * day), cl * .8);
  const fogCol = mix3([28, 32, 38], [178, 184, 188], day);
  e.hor = mix3(e.hor, fogCol, w.fog * .75); e.top = mix3(e.top, fogCol, w.fog * .55);
  e.fog = e.hor;
  e.fogStart *= 1 - .88 * w.fog; e.fogEnd *= (1 - .83 * w.fog) * (1 - .22 * w.rain);
  const gloom = (cl * .24 + w.storm * .14 + w.fog * .06) * day;
  e.light = e.light.map(v => v * (1 - gloom));
  e.ground = mix3(e.ground, g, cl * .4);
  e.night = Math.max(e.night, clamp(cl * .2 + w.storm * .32 + w.fog * .3 + w.rain * .12, 0, .55));  // street lights, headlights, lit windows
  e.starK *= 1 - cl;
  e.sunVis = 1 - clamp(cl * 1.05, 0, .97);
  e.shadowK = 1 - clamp((cl - .1) * 1.15, 0, .9);
  e.wet = w.wet; e.rain = w.rain;
  if (wxFlash > 0) {
    const f = wxFlash;
    e.light = e.light.map(v => Math.min(1, v + f * .55));
    e.top = mix3(e.top, [205, 212, 238], f * .65); e.hor = mix3(e.hor, [220, 224, 240], f * .55); e.fog = mix3(e.fog, [190, 196, 214], f * .4);
  }
  return e;
}
// Rain: world-space drops in a box around the camera (true parallax when driving),
// splashes where they land.
const drops = [], splashes = []; let rainR = 1;
const rr01 = () => (rainR = (Math.imul(rainR, 1664525) + 1013904223) >>> 0) / 4294967296;
function updateRain(dt) {
  const c = camera, want = Math.round(wx.rain * (treeLod < .8 ? 450 : 900)), R = 230;
  while (drops.length > want) drops.pop();
  while (drops.length < want) drops.push({ x: c.x + (rr01() * 2 - 1) * R, y: c.y + (rr01() * 2 - 1) * R, z: c.z - 60 + rr01() * 260, v: 640 + rr01() * 180 });
  const wvx = (wind.vx || 0) * (1.2 + wx.wind * 2.5), wvy = (wind.vy || 0) * (1.2 + wx.wind * 2.5);
  for (const d of drops) {
    d.x += wvx * dt; d.y += wvy * dt; d.z -= d.v * dt;
    if (d.x < c.x - R) d.x += 2 * R; else if (d.x > c.x + R) d.x -= 2 * R;
    if (d.y < c.y - R) d.y += 2 * R; else if (d.y > c.y + R) d.y -= 2 * R;
    if (d.z < c.z - 90) {
      const gz = groundZ(d.x, d.y);
      if (d.z < gz) {
        if (splashes.length < 140 && (d.x - c.x) ** 2 + (d.y - c.y) ** 2 < 220 * 220) splashes.push({ x: d.x, y: d.y, z: gz + .4, t: 0 });
        d.x = c.x + (rr01() * 2 - 1) * R; d.y = c.y + (rr01() * 2 - 1) * R; d.z = Math.max(c.z, gz) + 90 + rr01() * 140;
      }
    }
    if (d.z > c.z + 260) d.z -= 330;
  }
  for (let i = splashes.length - 1; i >= 0; i--) { splashes[i].t += dt; if (splashes[i].t > .28) splashes.splice(i, 1); }
}
function drawRain(c) {
  if (!drops.length) return;
  const f = frameFocal, near = [], far = [];
  for (const d of drops) {
    const q0 = proj3(d.x, d.y, d.z), dep = q0.d; if (dep < 18) continue;
    const sx = q0.x, sy = q0.y;
    if (sx < -20 || sx > cw + 20 || sy < -40 || sy > ch + 40) continue;
    const k = .055, ws = 1.2 + wx.wind * 2.5, tx = d.x - (wind.vx || 0) * ws * k, ty = d.y - (wind.vy || 0) * ws * k, tz = d.z + d.v * k;
    const q1 = proj3(tx, ty, tz); if (q1.d < 6) continue;
    let s2x = q1.x, s2y = q1.y;
    const ln = Math.hypot(s2x - sx, s2y - sy), mx = 26 + 2400 / dep; if (ln > mx) { s2x = sx + (s2x - sx) * mx / ln; s2y = sy + (s2y - sy) * mx / ln; }
    (dep < 90 ? near : far).push(sx, sy, s2x, s2y);
  }
  ctx.save(); ctx.lineCap = 'round';
  const lit = clamp(env.light[1] + wxFlash, .25, 1), a = clamp(.22 + wx.rain * .28, 0, .55);
  const col = `rgba(${(190 * lit + 40) | 0},${(200 * lit + 40) | 0},${(215 * lit + 40) | 0},`;
  for (const [L, w, m] of [[far, 1, .75], [near, 1.8, 1]]) {
    if (!L.length) continue;
    ctx.strokeStyle = col + (a * m).toFixed(3) + ')'; ctx.lineWidth = w; ctx.beginPath();
    for (let i = 0; i < L.length; i += 4) { ctx.moveTo(L[i], L[i + 1]); ctx.lineTo(L[i + 2], L[i + 3]); }
    ctx.stroke();
  }
  ctx.strokeStyle = col + (a * .9).toFixed(3) + ')'; ctx.lineWidth = 1; ctx.beginPath();
  for (const s of splashes) {
    const q0 = proj3(s.x, s.y, s.z), dep = q0.d; if (dep < 8) continue;
    const sx = q0.x, sy = q0.y, rad = (1 + s.t * 9) * f / dep;
    if (sx < 0 || sx > cw || sy < 0 || sy > ch) continue;
    ctx.moveTo(sx + rad, sy); ctx.ellipse(sx, sy, rad, rad * Math.max(.18, Math.min(1, (c.z - s.z) / dep)), 0, 0, Math.PI * 2);
  }
  ctx.stroke(); ctx.restore();
}
// sky: faint wisps in any weather (v21.15: placed in the sky by direction and drifting; they were drawn on the
// screen after the scene, so they stayed put as you looked round and showed over tall buildings)
const skyWisps = []; { const pr = rngFactory(20261215); for (let i = 0; i < 14; i++) skyWisps.push({ az: (i + pr() * .6) / 14 * Math.PI * 2, el: .22 + pr() * .16, w: .05 + pr() * .035, h: .15 + pr() * .08 }); }
function drawWisps(c) {
  const t = mix3([60, 70, 95], [244, 249, 241], env.day), drift = sigTime() * .002;
  ctx.fillStyle = `rgba(${t[0] | 0},${t[1] | 0},${t[2] | 0},.12)`;
  for (const p of skyWisps) {
    const a = p.az + drift, cr = Math.cos(angleWrap(a - c.yaw)); if (cr < .15) continue;
    const ce = Math.cos(p.el), q = projDir(Math.cos(a) * ce, Math.sin(a) * ce, Math.sin(p.el), c); if (!q) continue;
    const rw = p.w * frameFocal, rh = rw * p.h;
    if (q.x + rw < 0 || q.x - rw > cw || q.y - rh > skyLine) continue;
    ctx.beginPath(); ctx.ellipse(q.x, q.y, rw, rh, 0, 0, Math.PI * 2); ctx.fill();
  }
}
// sky: overcast cloud deck (parallax with yaw), lightning bolts
const skyPuffs = []; { const pr = rngFactory(20261204); for (let i = 0; i < 46; i++) skyPuffs.push({ az: pr() * Math.PI * 2, el: .02 + pr() * pr() * .55, w: .12 + pr() * .32, h: .25 + pr() * .3, s: pr() }); }
function drawOvercast(c) {
  const cl = wx.cloud; if (cl < .12) return;
  const n = Math.round(skyPuffs.length * clamp((cl - .1) * 1.3, 0, 1)), drift = sigTime() * .004 * (.3 + wx.wind);
  const base = mix3(env.top, env.hor, .5), lit = mix3(base, [235, 238, 242], .18 * env.day), dark = mix3(base, [20, 24, 30], .35);
  for (let i = 0; i < n; i++) {
    const p = skyPuffs[i], rel = angleWrap(p.az + drift - c.yaw), cr = Math.cos(rel); if (cr < .15) continue;
    const ce = Math.cos(p.el), pq = projDir(Math.cos(p.az + drift) * ce, Math.sin(p.az + drift) * ce, Math.sin(p.el), c); if (!pq) continue;
    const x = pq.x, y = pq.y, rw = p.w * frameFocal / cr, rh = rw * p.h * (.4 + p.el);
    if (x + rw < 0 || x - rw > cw || y - rh > skyLine) continue;
    const col = mix3(dark, lit, p.s), g = ctx.createRadialGradient(x, y, 0, x, y, rw);
    const al = (.22 + .35 * cl) * (1 - wx.fog * .6);
    g.addColorStop(0, `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${al.toFixed(3)})`); g.addColorStop(1, `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},0)`);
    ctx.save(); ctx.translate(x, y); ctx.scale(1, rh / rw); ctx.translate(-x, -y); ctx.fillStyle = g; ctx.fillRect(x - rw, y - rw, rw * 2, rw * 2); ctx.restore();
  }
}
function drawBolt(c) {
  const L = wxStrike; if (!L || L.age > .3 || L.dist < .08) return;
  const rel = angleWrap(L.az - c.yaw), cr = Math.cos(rel); if (cr < .2) return;
  const x0 = cw / 2 + Math.tan(rel) * frameFocal; if (x0 < -100 || x0 > cw + 100) return;
  const r = rngFactory((L.t0 * 1000) | 0), y1 = skyLine - 4, y0 = Math.max(0, frameHorizon - frameFocal * (.55 - L.dist * .3));
  const pts = [[x0, y0]]; let x = x0; for (let y = y0; y < y1;) { y += 8 + r() * 18; x += (r() - .5) * 26; pts.push([x, Math.min(y, y1)]); }
  const a = flashLevel(L.age);
  ctx.save(); ctx.lineJoin = 'round';
  for (const [w, al] of [[7, .18], [2.2, .95]]) { ctx.strokeStyle = `rgba(235,240,255,${(al * a).toFixed(3)})`; ctx.lineWidth = w * (1.2 - L.dist * .6); ctx.beginPath(); pts.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)); ctx.stroke(); }
  ctx.restore();
}
// ===========================================================================
// HELICOPTER SOUND — the rotor, from the nearest helicopter with its blades turning
// ===========================================================================
function updateHeliViews() {
  let best = null, bd = Infinity; const q = camera;
  // your own helicopter, or a civilian one nearby with its rotor turning
  for (const v of vehicles) if (v.type === 'heli' && !v.hidden && (v === currentVehicle || v.pilotless || (v.throttle || 0) > 0 || planeHeight(v) > 2)) { const z = groundZ(v.x, v.y) + (v.alt || 0), d = v === currentVehicle ? 0 : Math.hypot(v.x - q.x, v.y - q.y, (z - q.z) * .7); if (d < bd) { bd = d; best = { x: v.x, y: v.y, own: v === currentVehicle }; } }
  sfx.rotor(best && gameStarted ? (best.own ? .8 : clamp(1 - bd / 2600, 0, 1) ** 1.6) : 0, best && !best.own ? panFor(best.x, best.y) : 0);
}
const HELI_NAVY = '#1b2b4a', HELI_WHITE = '#e8ecef';
function drawHeli(h, night, main = HELI_NAVY, light = HELI_WHITE, lamp = true) {
  const HELI_NAVY = main, HELI_WHITE = light;
  const v = { x: h.x, y: h.y, a: h.a, pitch: h.pitch, roll: h.roll }, F = vehicleFrame(v, h.z), at = F.at, f = F.f, r = F.r;
  for (const s of [-1, 1]) {   // skids and struts
    localBox(F, 4, s * 11, 50, 1.6, 0, 1.6, '#2a2e33');
    for (const lx of [-6, 16]) localBox(F, lx, s * 9.5, 1.6, 4, 1.2, 8.5, '#33373c');
  }
  const C = at(6, 0, 15);
  ellipsoidW(C, f, r, 23, 11, 10.5, 12, 3, HELI_WHITE, -Math.PI / 2, 0);
  ellipsoidW(C, f, r, 23, 11, 10.5, 12, 3, HELI_NAVY, 0, Math.PI / 2);
  ellipsoidW(at(7.5, 0, 15.5), f, r, 22.6, 11.1, 10.2, 7, 3, '#16222c', -.15, 1.05, -.75, .75);    // canopy glass
  prismW(at(-13, 0, 17.5), at(-55, 0, 21), 4.2, 1.6, 6, F.u, HELI_NAVY);
  fp([at(-50, 0, 19), at(-57, 0, 20.5), at(-60, 0, 34), at(-55, 0, 34)], HELI_NAVY, F.cly > 0 ? 1 : .8);
  fp([at(-48, -7, 21), at(-55, -7, 21.5), at(-55, 7, 21.5), at(-48, 7, 21)], HELI_WHITE, .9);
  localBox(F, 5, 0, 8, 6, 25, 29, '#2a2e33');
  localBox(F, 5, 0, 2.4, 2.4, 29, 31.5, '#1d2023');
  // lights: nav (red port, green starboard), white tail strobe, searchlight lamp under the nose
  const blink = (sigTime() * 1.25) % 1 < .12;
  emitLevel = 255;
  localBox(F, 2, -11.4, 2, 1.2, 9, 11, night ? '#ff4a3a' : '#c0473b'); localBox(F, 2, 11.4, 2, 1.2, 9, 11, night ? '#4aff7a' : '#4a9a5a');
  if (blink) localBox(F, -59, 0, 2, 2, 34, 36, '#ffffff');
  if (lamp) localBox(F, 24, 0, 4, 4, 3, 6, h.seen ? '#fffbe8' : '#f6efd2');
  emitLevel = 0;
  deferredTrans.push(() => {
    // rotor discs + two blades (blurred), tail rotor
    const disc = []; for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; disc.push(at(5 + Math.cos(a) * 47, Math.sin(a) * 47, 31)); }
    fp(disc, 'rgba(30,34,38,.18)');
    for (let b = 0; b < 2; b++) { const a = h.rot + b * Math.PI, ca = Math.cos(a), sa = Math.sin(a), wx2 = -sa * 1.4, wy2 = ca * 1.4; fp([at(5 - wx2, -wy2, 31.2), at(5 + ca * 47 - wx2, sa * 47 - wy2, 31.2), at(5 + ca * 47 + wx2, sa * 47 + wy2, 31.2), at(5 + wx2, wy2, 31.2)], 'rgba(24,26,28,.55)'); }
    const td = []; for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; td.push(at(-56 + Math.cos(a) * 8, 4.5, 26 + Math.sin(a) * 8)); }
    fp(td, 'rgba(30,34,38,.22)');
  });
}
function weatherTag() { const K = WEATHER_KINDS[wx.kind] || WEATHER_KINDS.clear; return `${K.icon} ${K.label}`; }
const starRng = rngFactory(20261130);
const stars = []; for (let i = 0; i < 160; i++) stars.push({ az: starRng() * Math.PI * 2, el: .04 + starRng() * 1.1, s: starRng() < .15 ? 2 : 1, tw: starRng() * 6 });

// ===========================================================================
// PARTICLES & SKID MARKS
// ===========================================================================
const particles = []; let smokeClock = 0;
function puff(x, y, z, vx, vy, vz, life, size, grow, rgb, alpha, g = 5) { if (particles.length > 320) particles.shift(); particles.push({ x, y, z, vx, vy, vz, life, age: 0, size, grow, rgb, alpha, g }); }
function dustBurst(x, y, z, n, power) { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + rnd(), s = 20 + rnd() * 30 * power; puff(x + Math.cos(a) * 8, y + Math.sin(a) * 8, z + 2, Math.cos(a) * s, Math.sin(a) * s, 8 + rnd() * 12, .9 + rnd() * .6, 4, 10, [150, 140, 122], .45); } }
const skids = []; let squealLevel = 0;
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.age += dt; if (p.age >= p.life) { particles.splice(i, 1); continue; }
    const d = Math.exp(-dt * (p.g < 0 ? .6 : 1.8)); p.vx *= d; p.vy *= d; p.vz = p.vz * d + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.g < 0) { const gz = groundZ(p.x, p.y) + .3; if (p.z < gz) { p.z = gz; p.vz *= -.25; p.vx *= .4; p.vy *= .4; } }
  }
  for (let i = skids.length - 1; i >= 0; i--) { skids[i].t -= dt; if (skids[i].t <= 0) skids.splice(i, 1); }
  // tyre marks + smoke wherever a car is sliding (own car from physics, others from replicated state)
  let ownSlip = 0;
  for (const v of vehicles) {
    if (v.hidden || isAir(v.type) || v.air || v.towed) { v.skidL = v.skidR = null; continue; }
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
    if (v.hidden || v.damage < .5 || isAir(v.type) || Math.abs(v.x - camera.x) > 900 || Math.abs(v.y - camera.y) > 900) continue;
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
// RENDERER (scene code builds and culls polygons; WebGL2 projects and draws them)
// ===========================================================================
// frameCenter: the screen row the view axis passes through; the camera can pitch right up and down
// (fPC/fPS its cosine and sine), frameHorizon is where the level horizon falls
let frameCenter=0,fPC=1,fPS=0,frameBack=0;
let activeCamera=null,frameFocal=1,frameHorizon=0,frustumK=1,emitLevel=0,matLevel=0,env=environment();
// Screen door: what's drawn next shows only where the screen's 8×8 Bayer threshold lies in [a,b).
// Two levels of detail given complementary ranges cross-fade pixel by pixel, with no sorting and
// no seams, so detail fades on instead of snapping. doorOpen returns false when nothing would
// show (skip drawing).
let dith0=0,dith1=0,toneLevel=0;   // toneLevel: light tone byte for the next triangles (see lightToneOf)
function doorOpen(a,b){
  const A=Math.round(clamp(a,0,1)*255),B=Math.round(clamp(b,0,1)*255);
  if(B<=A)return false;
  if(A===0&&B===255)dith0=dith1=0;else{dith0=A;dith1=B;}
  return true;
}
function doorClose(){dith0=dith1=0;}
// Coarse spatial index (1.6 km cells) of the loaded world's static lists (road pieces, buildings,
// trees, lamps), rebuilt when a unit loads or unloads: a frame visits only the cells in reach and
// in view, not every one of a metro's hundred thousand road pieces.
let worldVer=0;const VIS=new Map(),VCELL=1600;
// The index follows the world unit by unit (visUnit: a unit's own items in or out); it is only
// rebuilt whole after a reset or if the list changed some other way (its length no longer matches).
const VIS_FIELD={pieces:'pieces',buildings:'buildings',trees:'trees',lamps:'lamps',lots:'lots'};
// (v22.4) cell keys use the world's wide key (W.hkey): ix·65536+iy wrapped within the 30,000 km world
const visKey=p=>W.hkey(Math.floor(p[0]/VCELL),Math.floor(p[1]/VCELL));
function visPut(G,it){const p=G.pos(it),k=visKey(p);let C=G.map.get(k);if(!C){C={cx:(Math.floor(p[0]/VCELL)+.5)*VCELL,cy:(Math.floor(p[1]/VCELL)+.5)*VCELL,items:[]};G.map.set(k,C);G.cells.push(C);}C.items.push(it);G.n++;}
function visUnit(kind,u){
  for(const[name,G]of VIS){
    const items=u[VIS_FIELD[name]];if(!items||!items.length)continue;
    if(kind==='load'){for(const it of items)visPut(G,it);continue;}
    const touched=new Set();for(const it of items){const C=G.map.get(visKey(G.pos(it)));if(C)touched.add(C);}
    let empty=false;
    for(const C of touched){let j=0;for(const it of C.items)if(it._u!==u)C.items[j++]=it;G.n-=C.items.length-j;C.items.length=j;if(!j)empty=true;}
    if(empty){G.cells=G.cells.filter(C=>C.items.length>0);for(const[k,C]of G.map)if(!C.items.length)G.map.delete(k);}
  }
}
function visible(name,list,R,pos){
  let G=VIS.get(name);
  if(!G||G.ver!==worldVer||G.list!==list||G.n!==list.length){
    G={ver:worldVer,list,n:0,pos,map:new Map(),cells:[]};for(const it of list)visPut(G,it);VIS.set(name,G);
  }
  const c=activeCamera,out=[];
  for(const C of G.cells){if(Math.hypot(C.cx-c.x,C.cy-c.y)>R+VCELL||!inFrustumFar(C.cx,C.cy,VCELL*.75+600,R+VCELL))continue;for(const it of C.items)out.push(it);}
  return out;
}
const posXY=t=>[t.x,t.y],posBox=b=>[b.x+b.w/2,b.y+b.h/2],posPiece=p=>[p.mx,p.my];
const FADE_MS=1400;   // a town that has just finished loading fades its detail on over this long
const unitFade=(u,t)=>u&&u.loadedAt!==undefined?smooth01((t-u.loadedAt)/FADE_MS):1;
// share of the screen door the detailed world keeps as it nears DRAW_FAR (the far layer has the rest)
const farBand=d=>1-smooth01((d-(DRAW_FAR-900))/800);
let skipPresent=false;   // __pm.skipPresent: profiling only (draw everything, don't show it)
let gridK=1,texNightEmit=0,highQuality=true,SL=[0,0,1],AMB=.6,DIF=.45,deferredTrans=[];
const camera={x:0,y:0,z:40};
const TEX_BIAS=1048576,WARM=[255,214,150];
// While a mesh is being recorded (meshN: its list of normals) the shade isn't worked out: a marker for the
// normal comes back instead, and the shader applies this same formula with the light of the moment.
let meshN=null;
const shadeN=(nx,ny,nz)=>{if(meshN){if(nz===1)return -1;meshN.push(nx,ny,nz);return -meshN.length/3;}const d=nx*SL[0]+ny*SL[1]+nz*SL[2];return AMB+DIF*(d>0?d:0);};
// A shade times a factor (a darker plinth, a lighter ledge). While recording, the factor goes with a copy of
// the normal (meshNF: factors by normal), since the marker itself can't be multiplied.
let meshNF=null;
const shadeK=(m,f)=>{if(!meshN||m>=0)return m*f;const q=(-m-1)*3;meshN.push(meshN[q],meshN[q+1],meshN[q+2]);const k=meshN.length/3-1;meshNF[k]=f*(meshNF[q/3]??1);return -(k+1);};
const gtex=t=>highQuality?t:null;   // ground textures can be switched off with G
// ---- procedural textures ----------------------------------------------------
// Each texture is a 64×64 tile of RGB multipliers (≈1.0 on average) applied on
// top of the polygon's colour, so existing palettes, shading and night lighting
// keep working. Optional cutout alpha (foliage) and emission (lit windows).
// High-resolution procedural materials (colour, bump, gloss, cavity) — see textures.js.
const T=buildMaterials();
const FACADE={block:T.facadeBrick,tower:T.facadeTower,warehouse:T.facadeIndustrial,garage:T.facadeIndustrial};
// a house in painted siding (terraces stay brick)
const facadeOf=b=>b.house&&!b.terrace?T.facadeHouse:FACADE[b.kind]||T.facadeBrick;
// (v21.24) The height where a wall goes plain (windowLine in textures.js), as a z, or null; and the plain layer
const FACADE_STYLE=t=>t===T.facadeBrick?'brick':t===T.facadeHouse?'house':t===T.facadeIndustrial?'shed':null;
const plainOf=t=>t===T.facadeBrick?T.facadeBrickPlain:t===T.facadeHouse?T.facadeHousePlain:t===T.facadeIndustrial?T.facadeIndustrialPlain:null;
function plainZ(base,top,style){const h=windowLine(top-base,style);return h===null?null:base+h;}
// far facade "textures": drawn procedurally on the GPU (mode 4) in the style of 1 brick, 2 tower, 3 shed, 4 car park, 5 house siding
const FAR_TEX=[0,1,2,3,4,5].map(sty=>({proc:true,glIndex:0,sty}));
const FAR_STYLE=[null,'brick',null,'shed',null,'house'];   // (v21.24) far style → windowLine's
// ---- city lights --------------------------------------------------------------------------
// Every building has its own tone of light (the shader's TONES palette): incandescent, warm or
// soft white, neutral, cool white, daylight LED, office fluorescent, bluish. Each area of a town
// (1.6 km squares) leans warm or cool, offices and sheds lean cool, homes warm; flats and houses
// are "mixed" (each window its own), offices one tone throughout. Near and far use the same byte.
// (v21.26: lightToneOf lives in far-data.js, so the far worker can work out a town's glow from it)
// Street lights by area (2.4 km squares): orange sodium, white LED or warm LED, with the odd
// replacement that doesn't match its neighbours. Lot lamps are white. [tone, head colour]
const LAMP_TYPES=[[9,'#ff9a3c'],[10,'#8cf0ff'],[11,'#ff73c8']],LAMP_RGB=LAMP_TYPES.map(t=>rgbaColor(t[1]));
function lampType(hx,hy,lot){
  if(lot)return 1;
  const a=hash3(Math.floor(hx/2400),Math.floor(hy/2400),717),k=hash3(Math.round(hx),Math.round(hy),719);
  const t=a<.45?0:a<.8?1:2;return k<.08?(t+1+(k<.04?1:0))%3:t;
}
// Red aircraft warning lights: some steady, most flashing, each tower in its own rhythm.
function beaconOn(id,t){const h=hash3(id,14,71);if(h<.3)return true;const per=1.1+h*1.5;return((t*.001+hash3(id,15,71)*per)%per)<per*.42;}
const CROWN_COLS=['#cfe6ff','#cfe6ff','#9cc8ff','#7fe3d2','#ffcf7a','#e2a6ff','#ffffff','#ff9a8a'];
const crownCol=id=>CROWN_COLS[Math.floor(hash3(id,13,71)*CROWN_COLS.length)];
// ---- frame buffers ------------------------------------------------------------
function ensureDepthFrame(){GLR.begin(cw,ch,glScale);GLR.setLights(null);}
// The finishing pass (night, fog, shape, anti-aliasing) runs on the GPU; this only shows the result.
function finishDepthFrame(e){e.wave=waveU;const g=GLR.end(e,glFrame);if(!skipPresent)ctx.drawImage(g,0,0,cw,ch);}
// Polygon pipeline scratch. (v21.3) The GPU projects and clips (bar polygons that cross the near plane,
// trimmed in viewPoly): a polygon only becomes camera-relative
// world vertices here (the camera is subtracted in double precision) after a cheap test that drops
// polygons wholly outside the view. The vertices are reused from this pool rather than allocated.
const PJ_A=[];let pjQ=PJ_A;
function pjGrow(arr,n){while(arr.length<n)arr.push({x:0,y:0,z:0,tu:0,tv:0,sm:0,nx:0,ny:0,nz:1});}
// world points → camera-relative vertices in pjQ (and texture coordinates): the vertex count, or 0 when the
// polygon lies wholly behind the near plane or wholly outside one side of the view (homogeneous plane tests)
function viewPoly(points,tex,su,sv,ou,ov){
  const c=activeCamera,n=points.length,cs=c.cos,sn=c.sin,cx=c.x,cy=c.y,cz=c.z,F=frameFocal,Hz=frameCenter,hw=cw*.5,hb=ch-Hz;
  if(PJ_A.length<n)pjGrow(PJ_A,n);
  // (v22.4) whole texture repeats dropped near the first corner, the same for every corner (mesh.js uvShift)
  const p0=points[0],shU=tex?uvShift(tex,(p0.u??p0.x)*su+ou):0,shV=tex?uvShift(tex,(p0.v??p0.y)*sv+ov):0;
  let out=31,front=0;
  for(let i=0;i<n;i++){
    const p=points[i],dx=p.x-cx,dy=p.y-cy,u=p.z-cz,dh=dx*cs+dy*sn,d=dh*fPC+u*fPS,r=-dx*sn+dy*cs,zc=u*fPC-dh*fPS,o=PJ_A[i];
    if(d!==d||r!==r||zc!==zc)return 0;
    o.x=dx;o.y=dy;o.z=u;if(d>PROJECTION_NEAR)front++;
    const N=p.N;if(N){o.sm=1;o.nx=N[0];o.ny=N[1];o.nz=N[2];}else o.sm=0;   // (v21.31) a smooth surface's direction
    if(tex){o.tu=(p.u??p.x)*su+ou-shU+TEX_BIAS;o.tv=(p.v??p.y)*sv+ov-shV+TEX_BIAS;}
    out&=(d<=PROJECTION_NEAR?1:0)|(r*F+hw*d<0?2:0)|(hw*d-r*F<0?4:0)|(Hz*d-zc*F<0?8:0)|(zc*F+hb*d<0?16:0);
  }
  if(out)return 0;
  if(front===n){pjQ=PJ_A;return n;}
  // The few polygons that cross the near plane are cut here, and trimmed to one screen past each edge:
  // the depth bias is worked out per vertex, so a vertex behind the camera (or far off to the side, hard
  // by the near plane) spoils it, and road markings underfoot sank into the road.
  const D=o=>(o.x*cs+o.y*sn)*fPC+o.z*fPS,X=o=>(o.y*cs-o.x*sn)*F,Y=o=>(o.z*fPC-(o.x*cs+o.y*sn)*fPS)*F;
  let q=PJ_A.slice(0,n);
  for(const f of [o=>D(o)-PROJECTION_NEAR,o=>X(o)+1.5*cw*D(o),o=>1.5*cw*D(o)-X(o),o=>(Hz+ch)*D(o)-Y(o),o=>Y(o)+(2*ch-Hz)*D(o)]){
    const r=[];
    for(let i=0;i<q.length;i++){
      const a=q[i],b=q[(i+1)%q.length],fa=f(a),fb=f(b);
      if(fa>=0)r.push(a);
      if((fa>=0)!==(fb>=0)){const t=fa/(fa-fb),L=k=>a[k]+(b[k]-a[k])*t;r.push({x:L('x'),y:L('y'),z:L('z'),tu:L('tu'),tv:L('tv'),sm:a.sm,nx:L('nx'),ny:L('ny'),nz:L('nz')});}
    }
    q=r;if(q.length<3)return 0;
  }
  pjQ=q;return q.length;
}
// Static geometry recorder: while REC is set, polygons are appended to it (REC_SLOTS each: the arguments
// of worldPolyT, then the emit, tone and material levels and recTag) instead of drawn, to be replayed
// on later frames with recReplay or packed into a GPU mesh (mesh.js).
// recFace: what's recorded next is seen only from one side, +x 1, -x 2, +y 3, -y 4, or of its own plane: the
// upper side 5, the lower 6 (a building mesh's shader drops it from behind)
let REC=null,recTag=0,recFace=0;
// (v21.31) pixelLight: round things and hills carry their own direction at each corner (p.N, a unit vector) and are lit
// per pixel; a polygon with p.N must have been given exactly shadeN of its face (no factor), as prismW, ellipsoidW and
// terrainTri do. __pm.pixelLight=false: per face as before (kept meshes recorded with it keep their directions; the shader
// then lights them by the face).
let pixelLight=true;
const unitN=(x,y,z)=>{const l=Math.hypot(x,y,z)||1;return[x/l,y/l,z/l];};
function worldPoly(points,color,stroke=null,lw=1,depthBias=0){worldPolyT(points,color,1,null,depthBias);}
// Shaded (and optionally textured) polygon. u/v come from p.u/p.v, or world x/y.
function worldPolyT(points,color,mul,tex,depthBias=0,su=1,sv=1,ou=0,ov=0,emitMul=1){
  if(REC){REC.push(points,color,mul,tex,depthBias,su,sv,ou,ov,emitMul,emitLevel|toneLevel<<8|matLevel<<16,recTag|recFace<<4);return;}
  const n=viewPoly(points,tex,su,sv,ou,ov);if(!n)return;
  const q=pjQ,rgba=typeof color==='string'?rgbaColor(color):color,lm=q[0].sm?1:mul,R=rgba[0]*lm,G=rgba[1]*lm,B=rgba[2]*lm,A=tex?1:rgba[3],ne=tex?texNightEmit*emitMul:0;
  for(let i=1;i<n-1;i++)GLR.tri(q[0],q[i],q[i+1],R,G,B,A,tex,depthBias,emitLevel,ne,matLevel,dith0,dith1,toneLevel);
}
// Record what draw() draws (a list for recReplay); nothing is drawn.
function recDraw(draw){const prev=REC,L=REC=[];try{draw();}finally{REC=prev;}return L;}
function recReplay(L,color){
  const e=emitLevel,t=toneLevel,m=matLevel;
  for(let i=0;i<L.length;i+=REC_SLOTS){const st=L[i+10];emitLevel=st&255;toneLevel=st>>8&255;matLevel=st>>16&255;worldPolyT(L[i],color===undefined?L[i+1]:color,L[i+2],L[i+3],L[i+4],L[i+5],L[i+6],L[i+7],L[i+8],L[i+9]);}
  emitLevel=e;toneLevel=t;matLevel=m;
}
// Recorded geometry bakes in the sun shading (shadeN). lightVer changes when the lighting has moved
// enough to see (or ground textures are toggled); stale recordings are then re-recorded a few per
// frame (REC_BUDGET), so a change never costs a spike.
let lightVer=0,lightKey='',recBudget=0;const REC_BUDGET=120;
function recStale(rc){return rc.lv!==lightVer&&recBudget-->0;}
const fp=(pts,col,mul=1,bias=0)=>worldPolyT(pts,col,mul,null,bias);
function inFrustum(x,y,rad){
  const c=activeCamera,dx=x-c.x,dy=y-c.y,d=dx*c.cos+dy*c.sin;
  if(d<-rad-frameBack||d>DRAW_FAR+rad)return false;
  return Math.abs(-dx*c.sin+dy*c.cos)<(Math.max(0,d)+frameBack)*frustumK+rad+60;
}
// Tapered prism between world points A and B, sides facing away from the camera culled.
// S is any vector across the axis (it is orthonormalised); `aspect` squashes the second axis.
function prismW(A,B,rA,rB,sides,S,col,tex=null,dens=0,cap=false,aspect=1){
  const ax=B.x-A.x,ay=B.y-A.y,az=B.z-A.z,al=Math.hypot(ax,ay,az)||1,dx=ax/al,dy=ay/al,dz=az/al;
  let sx=S[0],sy=S[1],sz=S[2];const dd=sx*dx+sy*dy+sz*dz;sx-=dd*dx;sy-=dd*dy;sz-=dd*dz;const sl=Math.hypot(sx,sy,sz)||1;sx/=sl;sy/=sl;sz/=sl;
  const tx=dy*sz-dz*sy,ty=dz*sx-dx*sz,tz=dx*sy-dy*sx,c=activeCamera,rgba=typeof col==='string'?rgbaColor(col):col;
  const ra=[],rb=[],smooth=pixelLight&&sides>=6,tp=(rA-rB)/al;   // (v21.31) round from 6 sides: each corner its own direction
  for(let i=0;i<sides;i++){const a=i/sides*Math.PI*2,cs=Math.cos(a),sn=Math.sin(a)*aspect;let N;
    if(smooth){const s2=sn/(aspect*aspect),l=Math.hypot(cs,s2);N=unitN((sx*cs+tx*s2)/l+dx*tp,(sy*cs+ty*s2)/l+dy*tp,(sz*cs+tz*s2)/l+dz*tp);}
    ra.push({x:A.x+(sx*cs+tx*sn)*rA,y:A.y+(sy*cs+ty*sn)*rA,z:A.z+(sz*cs+tz*sn)*rA,N});
    rb.push({x:B.x+(sx*cs+tx*sn)*rB,y:B.y+(sy*cs+ty*sn)*rB,z:B.z+(sz*cs+tz*sn)*rB,N});}
  const seg=Math.PI*2*Math.max(rA,rB)/sides;
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides,am=(i+.5)/sides*Math.PI*2,cs=Math.cos(am),sn=Math.sin(am)/aspect,nl=Math.hypot(cs,sn);
    const nx=(sx*cs+tx*sn)/nl,ny=(sy*cs+ty*sn)/nl,nz=(sz*cs+tz*sn)/nl,p=ra[i];
    if(!camFree&&(c.x-p.x)*nx+(c.y-p.y)*ny+(c.z-p.z)*nz<=0)continue;
    const pts=tex?[{...ra[i],u:i*seg,v:0},{...ra[j],u:(i+1)*seg,v:0},{...rb[j],u:(i+1)*seg,v:al},{...rb[i],u:i*seg,v:al}]:[ra[i],ra[j],rb[j],rb[i]];
    worldPolyT(pts,rgba,shadeN(nx,ny,nz),tex,0,dens,dens);
  }
  if(cap&&(camFree||(c.x-B.x)*dx+(c.y-B.y)*dy+(c.z-B.z)*dz>0))worldPolyT(smooth?rb.map(p=>({x:p.x,y:p.y,z:p.z})):rb,rgba,shadeN(dx,dy,dz),null,0);   // the cap stays flat
}
// Ellipsoid (or a latitude/longitude patch of one): fw/rt are horizontal forward/right unit vectors.
function ellipsoidW(C,fw,rt,rx,ry,rz,nu,nv,col,lat0=-Math.PI/2,lat1=Math.PI/2,lon0=0,lon1=Math.PI*2){
  const c=activeCamera,rgba=typeof col==='string'?rgbaColor(col):col;
  const P=(la,lo)=>{const cl=Math.cos(la),x=cl*Math.cos(lo),y=cl*Math.sin(lo),z=Math.sin(la);
    const p={x:C.x+fw[0]*x*rx+rt[0]*y*ry,y:C.y+fw[1]*x*rx+rt[1]*y*ry,z:C.z+z*rz,nx:fw[0]*x+rt[0]*y,ny:fw[1]*x+rt[1]*y,nz:z};
    if(sm)p.N=unitN(fw[0]*x/rx+rt[0]*y/ry,fw[1]*x/rx+rt[1]*y/ry,z/rz);   // (v21.31) the true direction at a drawn corner
    return p;};let sm=false;
  for(let j=0;j<nv;j++){
    const la0=lat0+(lat1-lat0)*j/nv,la1=lat0+(lat1-lat0)*(j+1)/nv;
    for(let i=0;i<nu;i++){
      const lo0=lon0+(lon1-lon0)*i/nu,lo1=lon0+(lon1-lon0)*(i+1)/nu,m=P((la0+la1)/2,(lo0+lo1)/2);
      if(!camFree&&(c.x-m.x)*m.nx+(c.y-m.y)*m.ny+(c.z-m.z)*m.nz<=0)continue;
      sm=pixelLight;const q=[P(la0,lo0),P(la0,lo1),P(la1,lo1),P(la1,lo0)];sm=false;
      worldPolyT(q,rgba,shadeN(m.nx,m.ny,m.nz),null,0);
    }
  }
}
// camFree (v21.6): a building being recorded for a GPU mesh, seen from every side at once: every face is kept
// (the depth test hides the far ones), and both the top and the underside of a ledge.
let camFree=false;
const faceTowardCamera=(x,y,nx,ny,c)=>camFree||(c.x-x)*nx+(c.y-y)*ny>0;
const camAbove=(c,z)=>camFree||c.z>z,camBelow=(c,z)=>camFree||c.z<z;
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
function vnoise(x,y,k=7){const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy);
  const a=hash3(ix,iy,k),b=hash3(ix+1,iy,k),c=hash3(ix,iy+1,k),d=hash3(ix+1,iy+1,k);return a+(b-a)*sx+(c-a)*sy+(a-b-c+d)*sx*sy;}
// Inside a metro the ground between the streets is yards, drives and roofs, not fields: tint it
// toward a dry suburban grey-beige (patchy, with greener stretches), so from the air a metro
// reads as one continuous city. Per 1 km cell, cached; fades over the last 1.5 km of the metro.
const URB_K=new Map(),URB_COL=new Map();
function urbanK(x,y){
  const ix=Math.floor(x/1000),iy=Math.floor(y/1000),key=ix*131072+iy;let k=URB_K.get(key);if(k!==undefined)return k;
  const cx=(ix+.5)*1000,cy=(iy+.5)*1000,S=W.settlement(Math.round(cx/W.SET_CELL),Math.round(cy/W.SET_CELL));k=0;
  if(S.metro&&inRect(cx,cy,S.box,0)){
    const e=W.townInset(S,cx,cy);   // the metro's own footprint (shared edges don't fade)
    if(e>0)k=smooth01(e/2500)*(.65+.35*vnoise(cx*.00045,cy*.00045,23));
  }
  if(URB_K.size>60000)URB_K.clear();
  URB_K.set(key,k);return k;
}
// The country's moisture colours the ground: tan desert, yellowed dry grass, deep wetland green.
const MOIST_Q=new Map(),MOIST_COL=new Map();
function moistQ(x,y){
  const ix=Math.floor(x/1000),iy=Math.floor(y/1000),key=ix*131072+iy;let q=MOIST_Q.get(key);if(q!==undefined)return q;
  const m=W.moistureAt((ix+.5)*1000,(iy+.5)*1000);q=Math.round(m*20);
  if(MOIST_Q.size>60000)MOIST_Q.clear();MOIST_Q.set(key,q);return q;
}
function terrainColor(h,x,y){
  let base=terrainColor0(h,x,y);
  const mq=moistQ(x,y),mk=base+'|'+mq;let mc=MOIST_COL.get(mk);
  if(!mc){const m=mq/20,dry=smooth01((.46-m)/.28),wet=smooth01((m-.66)/.26);
    mc=dry>.02?mixHex(base,m<.22?'#c6ae84':'#b3a56f',.82*dry):wet>.02?mixHex(base,'#4f7c4a',.55*wet):base;MOIST_COL.set(mk,mc);}
  base=mc;
  const k=urbanK(x,y);if(k<.06)return base;
  const q=Math.round(k*8),key=base+'|'+q;let col=URB_COL.get(key);
  if(!col){col=mixHex(base,'#aaa595',q/8*.85);URB_COL.set(key,col);}
  return col;
}
function terrainColor0(h,x,y){
  return terrainColorBase(h,false);   // the GPU shader does the variation per pixel
}
function mixHex(a,b,t){const A=rgbaColor(a),B=rgbaColor(b);return`rgb(${Math.round(A[0]+(B[0]-A[0])*t)},${Math.round(A[1]+(B[1]-A[1])*t)},${Math.round(A[2]+(B[2]-A[2])*t)})`;}
function terrainColorBase(h,v){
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
// (v21.31) the ground's direction at a corner, from the neighbouring grid corners 14 m away (heights the cells round it
// take anyway, so cached): the same at a corner every cell shares, so hills shade smoothly across their triangles
// (which still choose grass or rock by their own slope)
const terrainN=(x,y)=>pixelLight?unitN(terrainHeight(x-140,y)-terrainHeight(x+140,y),terrainHeight(x,y-140)-terrainHeight(x,y+140),280):undefined;
function terrainCell(x,y,s){
  const a={x,y,z:terrainHeight(x,y),N:terrainN(x,y)},b={x:x+s,y,z:terrainHeight(x+s,y),N:terrainN(x+s,y)},d={x,y:y+s,z:terrainHeight(x,y+s),N:terrainN(x,y+s)},e={x:x+s,y:y+s,z:terrainHeight(x+s,y+s),N:terrainN(x+s,y+s)};
  const mx=x+s*.5,my=y+s*.5,h=(a.z+b.z+d.z+e.z)*.25;
  terrainTri(a,b,e,terrainColor(h,mx,my));terrainTri(a,e,d,terrainColor(h+4,mx+50,my+30));
}
// ===========================================================================
// FAR LAYER. Past DRAW_FAR the detailed world stops; what's beyond is drawn cheaply, and only as
// far as the haze lets you see. The haze lifts as you climb: on the ground it ends about 1 km
// out as before, from about 150 m up you see 4-5 km, enough for the next town on the horizon.
// ===========================================================================
const FAR_MAX=62000;let farReach=DRAW_FAR,farK=0,farOff=false;   // farOff: __pm.far=false, for comparing
function setFarReach(c){
  const agl=Math.max(0,(c.z??0)-terrainHeight(c.x,c.y));
  farK=farOff?0:smooth01((agl-90)/1400);
  const w=wx,clear=(1-.83*w.fog)*(1-.22*w.rain)*(1-.25*w.storm);
  env.fogEnd+=(Math.max(env.fogEnd,FAR_MAX*1.3*clear)-env.fogEnd)*farK;
  env.fogStart+=(Math.max(env.fogStart,3000*clear)-env.fogStart)*farK;
  env.fogLin=farK;
  farReach=Math.min(FAR_MAX,env.fogEnd);
}
function inFrustumFar(x,y,rad,maxD){
  const c=activeCamera,dx=x-c.x,dy=y-c.y,d=dx*c.cos+dy*c.sin;
  if(d<-rad-frameBack||d>maxD+rad)return false;
  return Math.abs(-dx*c.sin+dy*c.cos)<(Math.max(0,d)+frameBack)*frustumK+rad+60;
}
// Terrain out to the haze in three rings of coarser cells on a fixed grid (so it doesn't swim),
// overlapping the detailed terrain a little and sitting a hair below it.
const FAR_RINGS=[[700,DRAW_FAR-500,17000],[1400,16000,29000],[2800,27500,45000],[4200,43000,FAR_MAX]],farH=new Map();
function farHeight(x,y){const k=x*1e-3*100003+y*1e-3;let h=farH.get(k);if(h===undefined){if(farH.size>120000)farH.clear();h=terrainHeight(x,y)-4;farH.set(k,h);}return h;}
function drawFarTerrain(c){
  if(farReach<DRAW_FAR+300)return;
  const mesh=groundMeshes&&farInst;
  for(let k=0;k<FAR_RINGS.length;k++){
    const[S,r0,r1]=FAR_RINGS[k];
    if(r0>farReach)break;
    const R=Math.min(r1,farReach+S);
    if(mesh){farGroundRing(c,k,S,r0,R);continue;}
    farTerrainCells(c,S,r0,R,c.x-R,c.y-R,c.x+R,c.y+R);
  }
}
// the ring's cells whose middles lie between r0 and R and in [x0,x1)×[y0,y1)
function farTerrainCells(c,S,r0,R,x0,y0,x1,y1){
  const gx0=Math.floor(Math.max(x0,c.x-R)/S)*S,gy0=Math.floor(Math.max(y0,c.y-R)/S)*S,gx1=Math.min(x1,c.x+R),gy1=Math.min(y1,c.y+R);
  for(let x=gx0;x<gx1;x+=S)for(let y=gy0;y<gy1;y+=S){
    const mx=x+S/2,my=y+S/2,d=Math.hypot(mx-c.x,my-c.y);
    if(d<r0||d>R||!inFrustumFar(mx,my,S,R))continue;
    farCell(x,y,S);
  }
}
function farCell(x,y,S){
  const a={x,y,z:farHeight(x,y)},b={x:x+S,y,z:farHeight(x+S,y)},dd={x,y:y+S,z:farHeight(x,y+S)},e={x:x+S,y:y+S,z:farHeight(x+S,y+S)},h=(a.z+b.z+dd.z+e.z)*.25,mx=x+S/2,my=y+S/2;
  terrainTri(a,b,e,terrainColor(h,mx,my));terrainTri(a,e,dd,terrainColor(h+4,mx+50,my+30));
}
// (v21.5) The far ground as GPU meshes: each ring of far terrain in blocks of 16×16 of its cells, and the
// highways' far strips in blocks of FAR_HW_BLOCK, built once (a few a frame, nearest first) and cut to
// their ring per pixel. A block not built yet is drawn the old way.
const FAR_BLOCK_CELLS=16,FAR_HW_BLOCK=11200,FAR_GROUND=new Map(),FAR_GROUND_MS=2;
let farGroundBuilt=0,farGroundSpent=0,farGroundHQ=true;
function farBlockMesh(key,ox,oy,record){
  let B=FAR_GROUND.get(key);
  if(B){B.used=frameNo;return B.mesh;}
  if(farGroundSpent>=FAR_GROUND_MS)return undefined;   // not this frame
  const t0=performance.now(),M={rec:[],normals:[0,0,1]};
  intoMesh(M,record);
  FAR_GROUND.set(key,B={mesh:M.rec.length?GLR.meshCreate(packMesh(M.rec,M.normals,ox,oy,rgbaColor)):null,used:frameNo});
  farGroundSpent+=performance.now()-t0;farGroundBuilt++;
  return B.mesh;
}
function farGroundRing(c,k,S,r0,R){
  const BS=S*FAR_BLOCK_CELLS,bx0=Math.floor((c.x-R)/BS),by0=Math.floor((c.y-R)/BS),bx1=Math.floor((c.x+R)/BS),by1=Math.floor((c.y+R)/BS),todo=[];
  for(let bx=bx0;bx<=bx1;bx++)for(let by=by0;by<=by1;by++){
    const x=bx*BS,y=by*BS,cx=x+BS/2,cy=y+BS/2,near=Math.hypot(Math.max(0,Math.abs(c.x-cx)-BS/2),Math.max(0,Math.abs(c.y-cy)-BS/2)),far=Math.hypot(Math.abs(c.x-cx)+BS/2,Math.abs(c.y-cy)+BS/2);
    if(near>R+S||far<r0-S||!inFrustumFar(cx,cy,BS*.71,R))continue;
    todo.push([near,bx,by,x,y]);
  }
  todo.sort((a,b)=>a[0]-b[0]);
  for(const[,bx,by,x,y]of todo){
    const M=farBlockMesh(`t${k}:${bx}:${by}`,x,y,()=>{for(let i=0;i<FAR_BLOCK_CELLS;i++)for(let j=0;j<FAR_BLOCK_CELLS;j++)farCell(x+i*S,y+j*S,S);});
    if(M===undefined)farTerrainCells(c,S,r0,R,x,y,x+BS,y+BS);
    else if(M)GLR.mesh(M,false,R+S*.5,r0-S*.5);
  }
}
function farGroundFrame(){
  farGroundSpent=0;
  if(highQuality!==farGroundHQ){farGroundHQ=highQuality;for(const[k,B]of FAR_GROUND)if(k[0]==='t'){if(B.mesh)GLR.meshFree(B.mesh);FAR_GROUND.delete(k);}}   // (ground textures switched)
  if(frameNo%240===0)for(const[k,B]of FAR_GROUND)if(frameNo-B.used>600){if(B.mesh)GLR.meshFree(B.mesh);FAR_GROUND.delete(k);}
}
function farGroundReset(lost){if(!lost&&GLR)for(const B of FAR_GROUND.values())if(B.mesh)GLR.meshFree(B.mesh);FAR_GROUND.clear();}
// Highways and country roads as plain strips, so you can follow them to the next town.
function drawFarRoads(c){
  if(farReach<DRAW_FAR+300)return;
  const R=farReach;
  if(groundMeshes&&farInst){   // (v21.5) in blocks, every point (see farGroundRing)
    const BS=FAR_HW_BLOCK,bx0=Math.floor((c.x-R)/BS),by0=Math.floor((c.y-R)/BS),bx1=Math.floor((c.x+R)/BS),by1=Math.floor((c.y+R)/BS),todo=[];
    for(let bx=bx0;bx<=bx1;bx++)for(let by=by0;by<=by1;by++){
      const x=bx*BS,y=by*BS,cx=x+BS/2,cy=y+BS/2,near=Math.hypot(Math.max(0,Math.abs(c.x-cx)-BS/2),Math.max(0,Math.abs(c.y-cy)-BS/2)),far=Math.hypot(Math.abs(c.x-cx)+BS/2,Math.abs(c.y-cy)+BS/2);
      if(near>R||far<DRAW_FAR-400||!inFrustumFar(cx,cy,BS*.71,R))continue;
      todo.push([near,bx,by,x,y]);
    }
    todo.sort((a,b)=>a[0]-b[0]);
    for(const[,bx,by,x,y]of todo){
      const M=farBlockMesh(`h${bx}:${by}`,x,y,()=>farRoadStrips(null,Infinity,x,y,x+BS,y+BS));
      if(M===undefined)farRoadStrips(c,R,x,y,x+BS,y+BS);
      else if(M)GLR.mesh(M,false,R,DRAW_FAR-400);
    }
    return;
  }
  farRoadStrips(c,R,c.x-R,c.y-R,c.x+R,c.y+R);
}
// Far strips of the highways with their segments' middles in [x0,x1)×[y0,y1). With a camera c: coarser
// with distance and only what's in view between DRAW_FAR-400 and R; without (a mesh): every point.
function farRoadStrips(c,R,x0,y0,x1,y1){
  const col=rgbaColor('#4b4f52'),mul=shadeN(0,0,1);
  for(const H of W.highwaysNear({x:x0,y:y0,w:x1-x0,h:y1-y0},0)){
    if(H.ramp)continue;
    for(const lo of H.ist?[-W.IST.off,W.IST.off]:[0]){   // (an interstate: its two carriageways)
    const P=H.pts,n=P.length,hw=H.ist?W.IST.cw*.5:H.width*.5;
    let k=0;while(k<n-1){
      const a=P[k],step=c?Math.max(1,Math.min(24,Math.floor(Math.hypot(a.x-c.x,a.y-c.y)/1400))):1;
      const j=Math.min(n-1,k+step),b=P[j];k=j;
      const mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
      if(mx<x0||mx>=x1||my<y0||my>=y1)continue;
      if(c){const dm=Math.hypot(mx-c.x,my-c.y);if(dm<DRAW_FAR-400||dm>R||!inFrustumFar(mx,my,Math.hypot(b.x-a.x,b.y-a.y),R))continue;}
      const l=Math.hypot(b.x-a.x,b.y-a.y)||1,ux=-(b.y-a.y)/l,uy=(b.x-a.x)/l,nx=ux*hw,ny=uy*hw,za=farHeight(a.x,a.y)+7,zb=farHeight(b.x,b.y)+7,ox=ux*lo,oy=uy*lo;
      worldPolyT([{x:a.x+ox+nx,y:a.y+oy+ny,z:za},{x:b.x+ox+nx,y:b.y+oy+ny,z:zb},{x:b.x+ox-nx,y:b.y+oy-ny,z:zb},{x:a.x+ox-nx,y:a.y+oy-ny,z:za}],col,mul,null,3);
    }
    }
  }
}
// Wind farms past the streamed world (and past DRAW_FAR in it), drawn from the skeleton.
function drawFarTurbines(c){
  if(farReach<DRAW_FAR+300)return;
  const R=farReach,night=env.night>.3;
  for(const F of W.windFarmsNear({x:c.x-R,y:c.y-R,w:2*R,h:2*R},0))for(const q of F.turbines){
    const d=Math.hypot(q.x-c.x,q.y-c.y);if(d<=DRAW_FAR||d>R||!inFrustumFar(q.x,q.y,W.TURBINE.blade,R))continue;
    drawTurbine(q.x,q.y,farHeight(q.x,q.y)+4,F.wind,q.ph,c,night,false,d);
  }
}
// ---- interstate bridges: the deck over a highway (or the other interstate) between its two
// carriageways' approaches: slab, underside, parapets, a median barrier and a pier bent either side
// of the road below (three columns under a cap beam)
const BR_COL=rgbaColor('#a6a39a'),BR_DARK=rgbaColor('#6f6d67'),BR_TOP=rgbaColor('#b8b5ab');
function drawIstBridges(c){
  const R=DRAW_FAR,I=W.IST,hw=I.half+8;
  for(const H of W.interstatesNear({x:c.x-R,y:c.y-R,w:2*R,h:2*R},0))for(const sp of H.spans){
    const mid=W.istAt(H,(sp.s0+sp.s1)/2),d=Math.hypot(mid.x-c.x,mid.y-c.y);
    if(d>R||!inFrustum(mid.x,mid.y,(sp.s1-sp.s0)/2+hw))continue;
    const n=Math.max(2,Math.ceil((sp.s1-sp.s0)/(d<2500?45:120))),P=[];
    for(let k=0;k<=n;k++){const p=W.istAt(H,sp.s0+(sp.s1-sp.s0)*k/n);P.push({x:p.x,y:p.y,nx:-p.ty,ny:p.tx,z:p.z});}
    const at=(p,l,dz)=>({x:p.x+p.nx*l,y:p.y+p.ny*l,z:p.z+dz});
    for(let k=0;k<n;k++){
      const a=P[k],b=P[k+1];
      worldPolyT([at(a,-hw,-16),at(b,-hw,-16),at(b,hw,-16),at(a,hw,-16)],BR_DARK,shadeN(0,0,-1),null,1);   // underside
      worldPolyT([at(a,-55,2),at(b,-55,2),at(b,55,2),at(a,55,2)],BR_TOP,shadeN(0,0,1),null,3);               // the median, decked
      for(const sd of[-1,1]){
        const o=sd*hw,i=sd*(hw-6);
        worldPolyT([at(a,o,-16),at(b,o,-16),at(b,o,11),at(a,o,11)],BR_COL,shadeN(a.nx*sd,a.ny*sd,0),null,2);   // outer face and parapet
        worldPolyT([at(a,o,11),at(b,o,11),at(b,i,11),at(a,i,11)],BR_TOP,shadeN(0,0,1),null,2);
        worldPolyT([at(a,i,11),at(b,i,11),at(b,i,0),at(a,i,0)],BR_COL,shadeN(-a.nx*sd,-a.ny*sd,0),null,2);
        if(d<3000)worldPolyT([at(a,sd*7,9),at(b,sd*7,9),at(b,sd*7,0),at(a,sd*7,0)],BR_COL,shadeN(a.nx*sd,a.ny*sd,0),null,3);   // median barrier
      }
      if(d<3000)worldPolyT([at(a,-7,9),at(b,-7,9),at(b,7,9),at(a,7,9)],BR_TOP,shadeN(0,0,1),null,3);
    }
    // pier bents, either side of what passes under
    const gap=sp.node?I.half+40:((sp.T?sp.T.width/2:62)+40)/Math.max(.5,Math.abs(sp.sin||1));
    for(const sd of[-1,1]){
      const p=W.istAt(H,sp.sc+sd*gap),nx=-p.ty,ny=p.tx,head=Math.atan2(ny,nx);
      worldBox({x:p.x,y:p.y},head,2*hw-10,16,p.z-30,p.z-16,BR_COL);
      if(d<5000)for(const l of[-.68,0,.68]){const q={x:p.x+nx*hw*l,y:p.y+ny*hw*l};worldBox(q,head,15,15,terrainHeight(q.x,q.y)-4,p.z-30,BR_COL);}
    }
  }
}
// ---- rail: viaducts, stations, trains ---------------------------------------------------
// Everything here is drawn from the skeleton (W.railLinesNear, W.stationsNear) and the timetable
// (W.railTrains at the shared clock): the deck with its two tracks and catenary near you, a plain
// strip out to the horizon, the stations' platforms and canopies, and the trains (six cars, a
// nose at each end, the line's colour down the side; lit windows and head- and tail-lights after
// dark). Piers and the station hall are buildings (drawModel).
const RAIL=W.RAIL,RAIL_DECK='#b8bab5',RAIL_SIDE='#a2a49f',RAIL_BALLAST='#8a8278',RAIL_STEEL='#5b5e60';
const flatRect=(x,y,w,h,z,col,bias=0)=>worldPolyT([{x,y,z},{x:x+w,y,z},{x:x+w,y:y+h,z},{x,y:y+h,z}],col,shadeN(0,0,1),null,bias);
// Piers past RAIL_PIER_NEAR: one flat column facing you every span where the deck stands clear of
// the ground (the near ones are buildings, drawModel 'pier').
const RAIL_PIER_NEAR=1600;
function railFarPiers(L,s0,s1,c,step,minD=0){
  const g=L.g;if(!g)return;
  for(let s=Math.ceil(s0/step)*step;s<s1;s+=step){
    if(s<L.sA+RAIL.plat||s>L.sB-RAIL.plat||W.railModeAt(L,s)!==1)continue;
    const p=W.railPoint(L,s),i=Math.min(g.length-1,Math.max(0,Math.round(s/100))),gz=g[i];
    if(p.z-gz<60)continue;
    const dx=p.x-c.x,dy=p.y-c.y,d=Math.hypot(dx,dy);if(d<minD||d>30000||(d>15000&&Math.round(s/step)%2)||!inFrustumFar(p.x,p.y,60,30000))continue;
    const ox=-dy/d*9,oy=dx/d*9;
    worldPolyT([{x:p.x+ox,y:p.y+oy,z:gz-4},{x:p.x-ox,y:p.y-oy,z:gz-4},{x:p.x-ox,y:p.y-oy,z:p.z-24},{x:p.x+ox,y:p.y+oy,z:p.z-24}],'#aeb0ab',shadeN(-dx/d,-dy/d,0),null,0);
  }
}
function railStrip(L,s0,s1,off,half,dz,col,mul,step,tex=null,bias=0){   // a ribbon along a line, at deck height + dz
  for(let s=s0;s<s1-1;s+=step){
    const a=W.railPoint(L,s,off),b=W.railPoint(L,Math.min(s1,s+step),off),ax=-a.ty*half,ay=a.tx*half,bx=-b.ty*half,by=b.tx*half;
    worldPolyT([{x:a.x+ax,y:a.y+ay,z:a.z+dz,u:s,v:0},{x:b.x+bx,y:b.y+by,z:b.z+dz,u:s+step,v:0},{x:b.x-bx,y:b.y-by,z:b.z+dz,u:s+step,v:half*2},{x:a.x-ax,y:a.y-ay,z:a.z+dz,u:s,v:half*2}],col,mul,tex,bias,64/60,64/60);
  }
}
function railWall(L,s0,s1,off,z0,z1,col,step,side){   // a vertical face along a line (side: which way it faces)
  for(let s=s0;s<s1-1;s+=step){
    const a=W.railPoint(L,s,off),b=W.railPoint(L,Math.min(s1,s+step),off),nx=-a.ty*side,ny=a.tx*side;
    if((activeCamera.x-a.x)*nx+(activeCamera.y-a.y)*ny<0)continue;
    worldPolyT([{x:a.x,y:a.y,z:a.z+z0,u:s,v:z0},{x:b.x,y:b.y,z:b.z+z0,u:s+step,v:z0},{x:b.x,y:b.y,z:b.z+z1,u:s+step,v:z1},{x:a.x,y:a.y,z:a.z+z1,u:s,v:z1}],col,shadeN(nx,ny,0),T.concrete,0,64/60,64/60);
  }
}
// the stretch [s0,s1] of a line within reach of the camera, cut into near and far
function railSpans(L,c,R){
  const out=[],P=L.pts,cum=L.cum;let cur=null;
  for(let k=0;k<P.length;k+=4){
    const p=P[k],d=Math.hypot(p.x-c.x,p.y-c.y),band=d<DRAW_FAR?0:d<R?1:2;
    if(!cur||cur.band!==band){if(cur)cur.s1=cum[k];cur={band,s0:cum[k],s1:cum[k]};if(band<2)out.push(cur);}
  }
  if(cur)cur.s1=L.len;
  return out;
}
function drawRail(c){
  const R=Math.max(DRAW_FAR,farReach),box={x:c.x-R,y:c.y-R,w:2*R,h:2*R},night=env.night>.3;
  const lines=W.railLinesNear(box,0,true);
  for(const L of lines){
    if(!inFrustumFar(L.box.x+L.box.w/2,L.box.y+L.box.h/2,Math.hypot(L.box.w,L.box.h)/2,R))continue;
    for(const sp of railSpans(L,c,R)){
      if(sp.band===1){   // far: the deck as a strip with its sides on viaducts, the bed alone at grade, nothing in tunnels
        const mid=W.railPoint(L,(sp.s0+sp.s1)/2),d=Math.hypot(mid.x-c.x,mid.y-c.y),step=d>8000?1600:800;
        for(let s=sp.s0;s<sp.s1;s+=step){
          const s1=Math.min(sp.s1,s+step),m=W.railModeAt(L,(s+s1)/2);if(m===2||s1<2*RAIL.plat||s>L.len-2*RAIL.plat)continue;
          if(m===1){railStrip(L,s,s1,0,RAIL.half,0,RAIL_DECK,shadeN(0,0,1),step);railWall(L,s,s1,RAIL.half,-24,0,RAIL_SIDE,step,1);railWall(L,s,s1,-RAIL.half,-24,0,RAIL_SIDE,step,-1);}
          else railStrip(L,s,s1,0,RAIL.half,0,RAIL_BALLAST,shadeN(0,0,1),step,null,2);
        }
        railFarPiers(L,sp.s0,sp.s1,c,640);   // out to ~3 km, every other one past 1.5 km (then the deck is a line)
        continue;
      }
      railFarPiers(L,sp.s0,sp.s1,c,320,RAIL_PIER_NEAR);   // between the near piers' reach and DRAW_FAR
      // near, in 200-unit pieces (cut where the line changes from viaduct to grade or tunnel)
      for(let s=sp.s0;s<sp.s1;s+=200){
        const p=W.railPoint(L,s+100);if(!inFrustum(p.x,p.y,160))continue;
        const e=Math.min(sp.s1,s+200),d=Math.hypot(p.x-c.x,p.y-c.y);
        let a=s,m=W.railModeAt(L,s+1);
        for(let q=s+100;q<=e;q+=100){const mq=q<e?W.railModeAt(L,q+1):-1;if(mq===m)continue;railPiece(L,a,Math.min(q,e),m,d);a=q;m=mq;}
      }
    }
    if(!L._portals){L._portals=[];for(let k=1;k<L.mode.length;k++)if((L.mode[k]===2)!==(L.mode[k-1]===2))L._portals.push({s:L.cum[k],into:L.mode[k]===2});}
    for(const P of L._portals){const p=W.railPoint(L,P.s);if(Math.hypot(p.x-c.x,p.y-c.y)<Math.max(DRAW_FAR,4000)&&inFrustumFar(p.x,p.y,120,R))drawPortal(L,P.s,P.into);}
  }
  for(const st of W.stationsNear(box,0))if(Math.hypot(st.x-c.x,st.y-c.y)<R)drawStation(st,c,night);
  drawTrains(c,lines,night,R);
}
// One piece of near track: on a viaduct the deck (top, beams, parapets, underside); at grade the
// ballast bed on the graded ground; in a tunnel nothing. Then the tracks and the overhead line.
function railPiece(L,s,s1,m,d){
  if(s1<=2*RAIL.plat-2)return;if(s>=L.len-2*RAIL.plat+2)return;   // (in a station: drawStation lays its tracks)
  s=Math.max(s,2*RAIL.plat);s1=Math.min(s1,L.len-2*RAIL.plat);
  if(m===2||s1-s<1)return;
  const fine=d<450,st=fine?100:200;
  if(m===1){
    railStrip(L,s,s1,0,RAIL.half,0,RAIL_DECK,shadeN(0,0,1),st,T.concrete);
    railWall(L,s,s1,RAIL.half,-24,6,RAIL_SIDE,st,1);railWall(L,s,s1,-RAIL.half,-24,6,RAIL_SIDE,st,-1);
    railWall(L,s,s1,RAIL.half-3,0,6,RAIL_SIDE,st,-1);railWall(L,s,s1,-RAIL.half+3,0,6,RAIL_SIDE,st,1);
    railStrip(L,s,s1,0,-RAIL.half,-24,shade(RAIL_SIDE,.7),.55,st);   // the underside
  }else{   // the bed: a ballast shoulder a little proud of the graded ground, sloping off at the edges
    railStrip(L,s,s1,0,RAIL.half-8,-.6,RAIL_BALLAST,shadeN(0,0,1),st,T.gravel||null,2);
    railWall(L,s,s1,RAIL.half-8,-W.RAIL.bed-1,-.6,shade(RAIL_BALLAST,.85),st,1);railWall(L,s,s1,-RAIL.half+8,-W.RAIL.bed-1,-.6,shade(RAIL_BALLAST,.85),st,-1);
  }
  for(const t of[-RAIL.track,RAIL.track]){
    railStrip(L,s,s1,t,16,1.2,m===1?RAIL_BALLAST:shade(RAIL_BALLAST,.92),shadeN(0,0,1),st,T.gravel||null,3);
    if(fine)for(const r of[-7.2,7.2])railStrip(L,s,s1,t+r,.9,2.4,RAIL_STEEL,1.1,100,null,4);
  }
  if(d<700){   // catenary: masts every 50 m on the outer edges, arms over the tracks, the contact wires
    for(let mm=Math.ceil(s/500)*500;mm<s1;mm+=500){
      for(const side of[-1,1]){const q=W.railPoint(L,mm,side*(RAIL.half-6));worldBox(q,Math.atan2(q.ty,q.tx),2.4,2.4,q.z,q.z+72,'#8a9094');
        const e=W.railPoint(L,mm,side*(RAIL.track-12));fp([{x:q.x,y:q.y,z:q.z+66},{x:e.x,y:e.y,z:e.z+66},{x:e.x,y:e.y,z:e.z+68},{x:q.x,y:q.y,z:q.z+68}],'#8a9094',1);}
    }
    if(fine)for(const t of[-RAIL.track,RAIL.track])railStrip(L,s,s1,t,.35,56,'#3a3d3f',.9,100);
  }
}
// A tunnel portal: a concrete headwall across the cutting with a dark arch-topped opening.
function drawPortal(L,s,into){
  const p=W.railPoint(L,s),a=Math.atan2(p.ty,p.tx),f=into?1:-1,nx=-p.ty,ny=p.tx,hw=RAIL.half+40,z=p.z;
  const P=(lat,up,fwd=0)=>({x:p.x+nx*lat+p.tx*f*fwd,y:p.y+ny*lat+p.ty*f*fwd,z:z+up});
  worldBox({x:p.x+p.tx*f*6,y:p.y+p.ty*f*6},a,14,2*hw,z-W.RAIL.bed-4,z+118,'#a3a5a0','#9a9c97',T.concrete,64/40);
  const o=RAIL.half-4,mul=shadeN(-p.tx*f,-p.ty*f,0);
  worldPolyT([P(-o,0,-1.5),P(o,0,-1.5),P(o,70,-1.5),P(o*.7,88,-1.5),P(-o*.7,88,-1.5),P(-o,70,-1.5)],'#141618',mul,null,3);
  worldBox({x:p.x-p.tx*f*2,y:p.y-p.ty*f*2},a,6,2*hw+12,z+110,z+122,'#b3b5b0',null,T.concrete,64/40);
}
// A station (BART-style, from W.stationGeom): the deck over the strip; island platforms 1.2 m
// above the tracks with a dark granite edge and a yellow strip; a long canopy over each island on a
// row of columns, lit underneath; benches and glass windscreen shelters; hanging departure signs;
// ticket machines; and over the hall a well in every island with an up escalator, stairs and a
// down escalator behind glass balustrades. The hall itself is drawModel 'stationHall'.
const STN_FLOOR='#d6d2c8',STN_EDGE='#55575a',STN_YELLOW='#e8c63a',STN_CANOPY='#d9dcdc',STN_STEEL='#8d9497';
function drawStation(st,c,night){
  const G=W.stationGeom(st),S=W.STN,P=RAIL.plat,X=u=>st.x+u,Y=v=>st.y+v,z=G.zt,zp=G.zp,d=Math.hypot(st.x-c.x,st.y-c.y),w=G.w;
  if(!inFrustumFar(st.x,st.y,P+w,Math.max(DRAW_FAR,farReach)))return;
  const box=(u0,v0,u1,v1,z0,z1,col,top,tex,dens)=>{if(u1-u0<.5||v1-v0<.5)return;worldBox({x:X((u0+u1)/2),y:Y((v0+v1)/2)},0,u1-u0,v1-v0,z0,z1,col,top,tex,dens);};
  const Wl=S.well,uA=Wl.u0,uB=Wl.u0+Wl.run;
  // the deck slab, open over the wells
  box(-P,-w/2,uA,w/2,z-24,z,RAIL_SIDE,RAIL_DECK,T.concrete,64/60);box(uB,-w/2,P,w/2,z-24,z,RAIL_SIDE,RAIL_DECK,T.concrete,64/60);
  {let v=-w/2;for(const q of G.wells){box(uA,v,uB,q.c-Wl.w/2,z-24,z,RAIL_SIDE,RAIL_DECK,T.concrete,64/60);v=q.c+Wl.w/2;}box(uA,v,uB,w/2,z-24,z,RAIL_SIDE,RAIL_DECK,T.concrete,64/60);}
  const far=d>DRAW_FAR;
  // the islands (cut round their wells), their edges
  for(const I of G.islands){
    const q=G.wells[I.k],a=q.c-Wl.w/2,b=q.c+Wl.w/2;
    box(-P,I.lo,uA,I.hi,z,zp,'#bdb8ae',STN_FLOOR,T.concrete,64/30);box(uB,I.lo,P,I.hi,z,zp,'#bdb8ae',STN_FLOOR,T.concrete,64/30);
    box(uA,I.lo,uB,a,z,zp,'#bdb8ae',STN_FLOOR,T.concrete,64/30);box(uA,b,uB,I.hi,z,zp,'#bdb8ae',STN_FLOOR,T.concrete,64/30);
    if(!far&&d<2500)for(const[e,sg]of[[I.lo,1],[I.hi,-1]]){if((sg>0&&I.k===0)||(sg<0&&I.k===G.n))continue;
      flatRect(st.x-P,Y(e+(sg>0?0:-8)),2*P,8,zp+.15,STN_EDGE,3);flatRect(st.x-P,Y(e+(sg>0?8:-14)),2*P,6,zp+.2,STN_YELLOW,4);}
  }
  // the tracks through the station: ballast and rails in every slot
  if(!far)for(const l of G.lines)for(const tv of[l.c-RAIL.track,l.c+RAIL.track]){flatRect(st.x-P,Y(tv-15),2*P,30,z+1.2,RAIL_BALLAST,1);if(d<1500)for(const r of[-7.2,7.2])flatRect(st.x-P,Y(tv+r-.9),2*P,1.8,z+2.4,RAIL_STEEL,2);}
  // canopies: one over each island, on a row of columns down its middle (round the well, a pair)
  const cu0=-P*.82,cu1=P*.82,ch=zp+S.canopy;
  for(const I of G.islands){
    const q=G.wells[I.k],cw=(I.hi-I.lo)+36,cv=I.c;
    // a shallow butterfly roof: low along the middle, up at the edges
    const R=(u,v,dz)=>({x:X(u),y:Y(v),z:ch+dz});
    worldPolyT([R(cu0,cv-cw/2,7),R(cu1,cv-cw/2,7),R(cu1,cv,0),R(cu0,cv,0)],STN_CANOPY,shadeN(0,.18,1),null,0);
    worldPolyT([R(cu0,cv,0),R(cu1,cv,0),R(cu1,cv+cw/2,7),R(cu0,cv+cw/2,7)],STN_CANOPY,shadeN(0,-.18,1),null,0);
    if(far)continue;
    for(const sv of[-1,1])box(cu0,sv>0?cv+cw/2-2:cv-cw/2,cu1,sv>0?cv+cw/2:cv-cw/2+2,ch+3,ch+9,'#b9bebf');   // fascia
    emitLevel=night?200:60;box(cu0+20,cv-2,cu1-20,cv+2,ch-1.5,ch-.5,'#fff7e0');emitLevel=0;   // the strip lights
    for(let u=cu0+60;u<cu1;u+=130){
      const inWell=u>uA-16&&u<uB+16,vs=inWell?[q.c-Wl.w/2-9,q.c+Wl.w/2+9]:[cv];
      for(const v of vs){box(u-3,v-3,u+3,v+3,zp,ch,STN_STEEL);if(d<900)box(u-2,v-24,u+2,v+24,ch-6,ch-1,STN_STEEL);}
    }
  }
  if(far||d>1400)return;
  // the wells: escalators and stairs, glass balustrades round the opening up top
  for(const q of G.wells){
    const gb=q.gb,ramp=f=>gb+(zp-gb)*f,a=q.c-Wl.w/2,b=q.c+Wl.w/2,L0=Wl.lane;
    const lane=(v0,v1,col,steps)=>{
      worldPolyT([{x:X(uA),y:Y(v0),z:ramp(0)+.4},{x:X(uB),y:Y(v0),z:ramp(1)+.4},{x:X(uB),y:Y(v1),z:ramp(1)+.4},{x:X(uA),y:Y(v1),z:ramp(0)+.4}],col,shadeN(-.5,0,.87),null,2);
      if(steps&&d<700)for(let i=1;i<steps;i++){const f=i/steps,u=uA+(uB-uA)*f;flatRect(X(u),Y(v0),1.2,v1-v0,ramp(f)+.6,shade(col,.7),3);}
    };
    lane(a,a+L0,'#4b4f53',24);lane(a+L0,b-L0,'#b8b4aa',40);lane(b-L0,b,'#4b4f53',24);
    for(const v of[a,a+L0,b-L0,b]){   // balustrades: glass with a black handrail along the top
      const g=[{x:X(uA),y:Y(v),z:ramp(0)},{x:X(uB),y:Y(v),z:ramp(1)},{x:X(uB),y:Y(v),z:ramp(1)+10},{x:X(uA),y:Y(v),z:ramp(0)+10}];
      worldPolyT(g,[196,222,230,.35],1,null,1);
      worldPolyT([{x:X(uA),y:Y(v),z:ramp(0)+10},{x:X(uB),y:Y(v),z:ramp(1)+10},{x:X(uB),y:Y(v),z:ramp(1)+11.2},{x:X(uA),y:Y(v),z:ramp(0)+11.2}],'#1d1f21',1,null,1);
    }
    for(const v of[a,b])worldPolyT([{x:X(uA),y:Y(v),z:gb},{x:X(uB),y:Y(v),z:zp},{x:X(uB),y:Y(v),z:gb}],'#c9c6bf',shadeN(0,v<q.c?-1:1,0),T.concrete,0,64/40,64/40);   // the well's sides down to the hall floor
    // up top: glass round three sides of the opening
    for(const v of[a,b])worldPolyT([{x:X(uA),y:Y(v),z:zp},{x:X(uB),y:Y(v),z:zp},{x:X(uB),y:Y(v),z:zp+11},{x:X(uA),y:Y(v),z:zp+11}],[196,222,230,.35],1,null,1);
    worldPolyT([{x:X(uA),y:Y(a),z:zp},{x:X(uA),y:Y(b),z:zp},{x:X(uA),y:Y(b),z:zp+11},{x:X(uA),y:Y(a),z:zp+11}],[196,222,230,.35],1,null,1);
  }
  if(d>1000)return;
  // waiting areas: benches between the columns, glass windscreen shelters with a bench inside
  for(const I of G.islands){
    const cv=I.c;
    for(let u=cu0+125;u<cu1-60;u+=260){
      if(u>uA-40&&u<uB+60)continue;
      for(const sv of[-1,1]){box(u-24,cv+sv*3,u+24,cv+sv*8,zp,zp+4.5,'#6e5a44');box(u-24,cv+sv*7,u+24,cv+sv*8,zp+4.5,zp+9,'#6e5a44');}
      box(u-22,cv-1,u-20,cv+1,zp,zp+4.5,'#3a3c3e');box(u+20,cv-1,u+22,cv+1,zp,zp+4.5,'#3a3c3e');
    }
    for(const su of[-P*.5,P*.5]){   // a shelter: a glass back and ends, a bench inside
      const v0=cv-12,v1=cv+12;
      worldPolyT([{x:X(su-36),y:Y(cv),z:zp},{x:X(su+36),y:Y(cv),z:zp},{x:X(su+36),y:Y(cv),z:zp+26},{x:X(su-36),y:Y(cv),z:zp+26}],[190,214,222,.38],1,null,1);
      for(const e of[-36,36])worldPolyT([{x:X(su+e),y:Y(v0),z:zp},{x:X(su+e),y:Y(v1),z:zp},{x:X(su+e),y:Y(v1),z:zp+26},{x:X(su+e),y:Y(v0),z:zp+26}],[190,214,222,.38],1,null,1);
      box(su-36,v0,su+36,v1,zp+26,zp+28,STN_STEEL);for(const e of[-36,36])box(su+e-1,v0,su+e+1,v1,zp,zp+26,STN_STEEL);
      box(su-30,cv+1,su+30,cv+6,zp,zp+4.5,'#6e5a44');box(su-30,cv-6,su+30,cv-1,zp,zp+4.5,'#6e5a44');
    }
    for(const su of[-P*.32,P*.32]){   // a departures sign hung from the canopy, lit amber
      box(su-26,cv-2,su+26,cv+2,ch-16,ch-6,'#151617');box(su-1,cv-1,su+1,cv+1,ch-6,ch,STN_STEEL);
      emitLevel=220;for(const sv of[-1,1])worldPolyT([{x:X(su-23),y:Y(cv+sv*2.1),z:ch-14},{x:X(su+23),y:Y(cv+sv*2.1),z:ch-14},{x:X(su+23),y:Y(cv+sv*2.1),z:ch-8},{x:X(su-23),y:Y(cv+sv*2.1),z:ch-8}],'#ffb020',1,null,2);emitLevel=0;
    }
  }
  // ticket machines: in the hall and on the islands, a lit screen on the front
  for(const m of G.machines){
    const zm=m.k>=0?zp:groundZ(X(m.u),Y(m.v)),fx=Math.cos(m.a),fy=Math.sin(m.a);
    worldBox({x:X(m.u),y:Y(m.v)},m.a,7,9,zm,zm+17,'#2f4a63','#22384c');
    emitLevel=night?220:140;worldPolyT([{x:X(m.u)+fx*3.6-fy*3,y:Y(m.v)+fy*3.6+fx*3,z:zm+10},{x:X(m.u)+fx*3.6+fy*3,y:Y(m.v)+fy*3.6-fx*3,z:zm+10},{x:X(m.u)+fx*3.6+fy*3,y:Y(m.v)+fy*3.6-fx*3,z:zm+15},{x:X(m.u)+fx*3.6-fy*3,y:Y(m.v)+fy*3.6+fx*3,z:zm+15}],'#7fd0f0',1,null,3);emitLevel=0;
  }
  if(night){   // under the canopy lights: the platform floor lit warm, the lamps themselves
    emitLevel=75;for(const I of G.islands)for(const[v0,v1]of[[I.lo+(I.k===0?2:16),G.wells[I.k].c-Wl.w/2],[G.wells[I.k].c+Wl.w/2,I.hi-(I.k===G.n?2:16)]])worldPolyT([{x:X(cu0),y:Y(v0),z:zp+.3},{x:X(cu1),y:Y(v0),z:zp+.3},{x:X(cu1),y:Y(v1),z:zp+.3},{x:X(cu0),y:Y(v1),z:zp+.3}],'#e6dcc4',1,null,4);emitLevel=0;
    for(const I of G.islands)for(let u=cu0+80;u<cu1;u+=260)farLight(X(u),Y(I.c),ch-2,5,'#fff2d0',c,1.1,230);
  }
}
// The trains: six cars following the curve, a nose at both ends (they reverse at the termini).
const TRAIN_PROF=[[-17,4],[17,4],[17,31],[13,43],[-13,43],[-17,31]];   // the body's cross-section (lateral, up)
function drawTrains(c,lines,night,R){
  const t=sigTime();
  for(const L of lines)for(const tr of W.railTrains(L,t)){
    const mid=W.railPoint(L,tr.s,tr.off),d=Math.hypot(mid.x-c.x,mid.y-c.y);
    if(d>R||!inFrustumFar(mid.x,mid.y,900,R))continue;
    const n=RAIL.cars,len=n*RAIL.carLen;
    for(let k=0;k<n;k++){
      const sc=tr.s+tr.dir*(len/2-(k+.5)*RAIL.carLen),f=W.railPoint(L,sc+tr.dir*(RAIL.carLen/2-3),tr.off),b=W.railPoint(L,sc-tr.dir*(RAIL.carLen/2-3),tr.off);
      const cx=(f.x+b.x)/2,cy=(f.y+b.y)/2;if(d>DRAW_FAR){drawFarCar(f,b,L,night);continue;}
      if(!inFrustum(cx,cy,RAIL.carLen))continue;
      drawCar(f,b,L,k===0,k===n-1,night,tr.v>0,Math.hypot(cx-c.x,cy-c.y));
    }
  }
}
function drawFarCar(f,b,L,night){
  const ax=b.x-f.x,ay=b.y-f.y,l=Math.hypot(ax,ay)||1,nx=-ay/l*17,ny=ax/l*17;
  worldPolyT([{x:f.x+nx,y:f.y+ny,z:f.z+43},{x:b.x+nx,y:b.y+ny,z:b.z+43},{x:b.x-nx,y:b.y-ny,z:b.z+43},{x:f.x-nx,y:f.y-ny,z:f.z+43}],'#eef0ee',shadeN(0,0,1),null,0);
  for(const s of[1,-1])worldPolyT([{x:f.x+nx*s,y:f.y+ny*s,z:f.z+6},{x:b.x+nx*s,y:b.y+ny*s,z:b.z+6},{x:b.x+nx*s,y:b.y+ny*s,z:b.z+43},{x:f.x+nx*s,y:f.y+ny*s,z:f.z+43}],'#e8ebe8',shadeN(nx*s/17,ny*s/17,0),null,0);
  if(night){emitLevel=200;for(const s of[1,-1])worldPolyT([{x:f.x+nx*s*1.02,y:f.y+ny*s*1.02,z:f.z+22},{x:b.x+nx*s*1.02,y:b.y+ny*s*1.02,z:b.z+22},{x:b.x+nx*s*1.02,y:b.y+ny*s*1.02,z:b.z+29},{x:f.x+nx*s*1.02,y:f.y+ny*s*1.02,z:f.z+29}],'#ffe9b8',1,null,0);emitLevel=0;}
}
// One car from its front and back points: the body as the cross-section swept along it (the end
// cars taper to a long nose over their last 9 m), a stripe in the line's colour under the
// windows, the window band, roof, bogies and (cars 2 and 5) a pantograph.
function drawCar(f,b,L,head,tail,night,moving,d){
  const ax=b.x-f.x,ay=b.y-f.y,az=b.z-f.z,l=Math.hypot(ax,ay)||1,ux=ax/l,uy=ay/l,nx=-uy,ny=ux;   // u: front to back; n: to the left of the train's travel
  const P=(t,lat,up)=>({x:f.x+ax*t+nx*lat,y:f.y+ay*t+ny*lat,z:f.z+az*t+up});
  const nose=90/l,taper=t=>{let k=1;if(head&&t<nose)k=Math.pow(t/nose,.55);if(tail&&t>1-nose)k=Math.min(k,Math.pow((1-t)/nose,.55));return k;};
  const segs=head||tail?[0,nose*.25,nose*.5,nose*.75,nose,1-nose,1-nose*.75,1-nose*.5,1-nose*.25,1]:[0,1];
  const ring=(t)=>{const k=taper(t),drop=(1-k)*16;return TRAIN_PROF.map(([lat,up])=>P(t,lat*Math.max(k,.06),Math.max(4,up-drop*(up>20?1:.2))*(k<.06?0:1)+(k<.06?18:0)));};
  const fi=shadeN(-ux,-uy,0);
  for(let i=0;i<segs.length-1;i++){
    if(!head&&!tail&&i>0)break;
    const t0=segs[i],t1=segs[i+1];if(t1-t0<1e-4)continue;
    const A=ring(t0),B=ring(t1);
    for(let e=0;e<TRAIN_PROF.length;e++){
      const e2=(e+1)%TRAIN_PROF.length,[la,ua]=TRAIN_PROF[e],[lb,ub]=TRAIN_PROF[e2],mlat=(la+lb)/2,mup=(ua+ub)/2;
      if(e===0)continue;   // the floor
      const sn=Math.hypot(mlat,mup-20)||1,mul=shadeN(nx*mlat/sn,ny*mlat/sn,(mup-20)/sn);
      worldPolyT([A[e],B[e],B[e2],A[e2]],mup>38?'#d9dcdc':'#f1f3f2',mul,null,0);
    }
  }
  // stripe and windows down each side (along the straight body), lit at night
  const t0=head?nose:0,t1=tail?1-nose:1;
  for(const s of[1,-1]){
    const side=(z0,z1,col,lat=17.3)=>worldPolyT([P(t0,s*lat,z0),P(t1,s*lat,z0),P(t1,s*lat,z1),P(t0,s*lat,z1)],col,shadeN(nx*s,ny*s,0),null,0);
    side(14,18,L.col);
    if(d<1200){if(night){emitLevel=220;side(21,31,'#ffe8b6');emitLevel=0;}else side(21,31,'#2b3a46');}
  }
  if(d<600){
    for(const t of[.12,.88])worldBox(P(t,0,0),Math.atan2(ay,ax),24,26,f.z+az*t-3,f.z+az*t+5,'#2f3335');   // bogies
    if(!head&&!tail)worldBox(P(.5,0,0),Math.atan2(ay,ax),30,10,f.z+az*.5+43,f.z+az*.5+46,'#7d8285');   // roof equipment
  }
  // lights at the ends: white ahead, red behind (on a moving train)
  if(night||d<900){
    if(head)farLight(f.x+nx*9,f.y+ny*9,f.z+12,4,moving?'#ffffff':'#fff6dd',activeCamera,1.6,255),farLight(f.x-nx*9,f.y-ny*9,f.z+12,4,moving?'#ffffff':'#fff6dd',activeCamera,1.6,255);
    if(tail)farLight(b.x+nx*9,b.y+ny*9,b.z+12,3,'#ff2a20',activeCamera,1.4,255),farLight(b.x-nx*9,b.y-ny*9,b.z+12,3,'#ff2a20',activeCamera,1.4,255);
  }
}
// ---- far towns -----------------------------------------------------------------------------
// Every town in view past the streamed world is drawn from a FAR RECORD: its real buildings as
// blocks wearing the far facade (the same window grid and lit windows as up close), its street
// lamps as points of light after dark, a red beacon on each tower and its streets as strips. A
// record comes from the town itself once it has loaded (and is kept after it unloads), or from
// the far worker, which builds towns on the horizon in the background. Until one arrives a
// stand-in from the street grid fills in, and the real one fades over it.
const FAR_REC=new Map(),FAR_REC_MAX=48,FAR_PX=3;   // blocks under ~3 px tall are left out (fading out from 4.2 px)
function farItemOf(b){
  if(b._far)return b._far;
  const sty=b.deck?4:b.kind==='tower'?2:(b.kind==='warehouse'||b.kind==='garage')?3:b.house&&!b.terrace?5:1,fh=sty===2?38:29,cx=b.x+b.w/2,cy=b.y+b.h/2;
  const pitch=b.house?Math.min(b.w,b.h)*(.32+hash3(b.id,3,71)*.12):0,base=b.cols?b.cols[0]:b.color;
  const roof=b.house?ROOF_COLS[Math.floor(hash3(b.id,2,71)*ROOF_COLS.length)]:shade(b.cols?b.cols[b.cols.length-1]:b.color,.82);
  const quiet=b.model==='church'||b.model==='steeple'||b.model==='tank'||b.model==='silo'||INDUSTRY_MODELS.has(b.model);
  return b._far={x:b.x,y:b.y,w:b.w,h:b.h,base:b.base,top:b.top,cx,cy,rad:Math.hypot(b.w,b.h)/2,col:rgbaColor(base),roof:rgbaColor(roof),sty,
    fsv:64/(4*fh),em:quiet?.12:clamp((b.litRatio??.3)*2,0,1),fou:b.fou||0,fov:b.fov||0,pitch,ridgeX:b.ridgeX??(b.w>=b.h),
    m:Math.max(b.top-b.base+pitch*.5,Math.sqrt(b.w*b.h)*.5),prism:b.model==='tank'||b.model==='silo'||FAR_ROUND.has(b.model),tower:b.kind==='tower',part:!!b.part,house:!!b.house,
    // tall towers step in at about two thirds of their height, as buildingStyle's setback does
    sb:b.kind==='tower'&&b.levels>=9&&b.H?{zs:b.base+Math.round(b.H*.68/38)*38,ins:Math.min(b.w,b.h)*.13}:null,id:b.id,tone:lightToneOf(b)};
}
const FW_Q=[{x:0,y:0,z:0,u:0,v:0},{x:0,y:0,z:0,u:0,v:0},{x:0,y:0,z:0,u:0,v:0},{x:0,y:0,z:0,u:0,v:0}];
const fwSet=(o,x,y,z,u,v)=>{o.x=x;o.y=y;o.z=z;o.u=u;o.v=v;};
function farWalls(f,c,x,y,w,h,z0,z1){
  const tex=FAR_TEX[f.sty],base=f.base,Q=FW_Q;
  for(let i=0;i<4;i++){
    const nx=i<2?0:i===2?-1:1,ny=i===0?-1:i===1?1:0,x0=i===1||i===3?x+w:x,y0=i===1||i===2?y+h:y,x1=i===0||i===3?x+w:x,y1=i===0?y:i===2?y:y+h;
    if((c.x-x0)*nx+(c.y-y0)*ny<=0)continue;
    // the same fitted bays as the near facade: u from the wall's own corner
    const su=bayFit(nx===0?w:h),u0=0,u1=nx===0?w:h;   // (every wall runs from its first corner, as the near facade's do)
    fwSet(Q[0],x0,y0,z0,u0,z0-base);fwSet(Q[1],x1,y1,z0,u1,z0-base);fwSet(Q[2],x1,y1,z1,u1,z1-base);fwSet(Q[3],x0,y0,z1,u0,z1-base);
    // (v21.24) above a row of windows the top cuts, plain wall: material 5 tells the far shader
    const zl=plainZ(base,f.top,FAR_STYLE[f.sty]),zc=zl!==null&&zl>z0+.01&&zl<z1-.01?zl:z1;
    if(zc<z1)fwSet(Q[2],x1,y1,zc,u1,zc-base),fwSet(Q[3],x0,y0,zc,u0,zc-base);
    toneLevel=f.tone;worldPolyT(REC?Q.map(o=>({...o})):Q,f.col,shadeN(nx,ny,0),tex,0,su,f.fsv,f.fou,f.fov,f.em);
    if(zc<z1){fwSet(Q[0],x0,y0,zc,u0,zc-base);fwSet(Q[1],x1,y1,zc,u1,zc-base);fwSet(Q[2],x1,y1,z1,u1,z1-base);fwSet(Q[3],x0,y0,z1,u0,z1-base);
      matLevel=5;worldPolyT(REC?Q.map(o=>({...o})):Q,f.col,shadeN(nx,ny,0),tex,0,su,f.fsv,f.fou,f.fov,f.em);matLevel=0;}
    toneLevel=0;
  }
}
// One far block: four walls in the far facade, a flat roof or, for a house, a gable. `tiny`
// (a few pixels): no gable or setback, just the block to about the same height.
function drawFarBox(f,c,tiny=false){
  const{x,y,w,h,base}=f;let top=f.top;
  if(tiny&&!f.prism){if(f.pitch>0)top+=f.pitch*.5;farWalls(f,c,x,y,w,h,base-4,top);
    if(c.z>top)worldPolyT([{x,y,z:top},{x:x+w,y,z:top},{x:x+w,y:y+h,z:top},{x,y:y+h,z:top}],f.roof,shadeN(0,0,1),null,0);return;}
  if(f.prism){const r=Math.min(w,h)/2;prismW({x:f.cx,y:f.cy,z:base},{x:f.cx,y:f.cy,z:top},r,r,6,[1,0,0],f.col,null,0,true);return;}
  if(f.sb){
    const{zs,ins}=f.sb;farWalls(f,c,x,y,w,h,base-4,zs);
    if(c.z>zs)worldPolyT([{x,y,z:zs},{x:x+w,y,z:zs},{x:x+w,y:y+h,z:zs},{x,y:y+h,z:zs}],f.roof,shadeN(0,0,1),null,0);
    farWalls(f,c,x+ins,y+ins,w-2*ins,h-2*ins,zs,top);
    if(c.z>top)worldPolyT([{x:x+ins,y:y+ins,z:top},{x:x+w-ins,y:y+ins,z:top},{x:x+w-ins,y:y+h-ins,z:top},{x:x+ins,y:y+h-ins,z:top}],f.roof,shadeN(0,0,1),null,0);
    return;
  }
  farWalls(f,c,x,y,w,h,base-4,top);
  if(f.pitch>0){
    const zr=top+f.pitch;
    if(f.ridgeX){const ym=y+h/2,l=Math.hypot(h/2,f.pitch),nz=h/2/l,ny=f.pitch/l;
      if(c.y<ym||c.z>top)worldPolyT([{x,y,z:top},{x:x+w,y,z:top},{x:x+w,y:ym,z:zr},{x,y:ym,z:zr}],f.roof,shadeN(0,-ny,nz),null,0);
      if(c.y>ym||c.z>top)worldPolyT([{x:x+w,y:y+h,z:top},{x,y:y+h,z:top},{x,y:ym,z:zr},{x:x+w,y:ym,z:zr}],f.roof,shadeN(0,ny,nz),null,0);
      for(const[gx,nx]of[[x,-1],[x+w,1]])if((c.x-gx)*nx>0)worldPolyT([{x:gx,y,z:top},{x:gx,y:y+h,z:top},{x:gx,y:ym,z:zr}],f.col,shadeN(nx,0,0),null,0);
    }else{const xm=x+w/2,l=Math.hypot(w/2,f.pitch),nz=w/2/l,nx=f.pitch/l;
      if(c.x<xm||c.z>top)worldPolyT([{x,y:y+h,z:top},{x,y,z:top},{x:xm,y,z:zr},{x:xm,y:y+h,z:zr}],f.roof,shadeN(-nx,0,nz),null,0);
      if(c.x>xm||c.z>top)worldPolyT([{x:x+w,y,z:top},{x:x+w,y:y+h,z:top},{x:xm,y:y+h,z:zr},{x:xm,y,z:zr}],f.roof,shadeN(nx,0,nz),null,0);
      for(const[gy,ny]of[[y,-1],[y+h,1]])if((c.y-gy)*ny>0)worldPolyT([{x,y:gy,z:top},{x:x+w,y:gy,z:top},{x:xm,y:gy,z:zr}],f.col,shadeN(0,ny,0),null,0);
    }
  }else if(c.z>top)worldPolyT([{x,y,z:top},{x:x+w,y,z:top},{x:x+w,y:y+h,z:top},{x,y:y+h,z:top}],f.roof,shadeN(0,0,1),null,0);
}
const FAR_ROUND=new Set(['stack','column','sphere','flare','gsilo']);
function farRecord(data,at){
  const items=data.buildings.map(farItemOf).sort((a,b)=>b.m-a.m);
  // its smokestacks and flares, for their plumes and flames at a distance
  const stacks=[];for(const b of data.buildings)if(b.model==='stack'||b.model==='flare')stacks.push({x:b.x+b.w/2,y:b.y+b.h/2,z:b.top+2,mid:b.base+(b.top-b.base)*.55,r:Math.min(b.w,b.h)/2*(b.model==='flare'?.45:.6),id:b.id,k:b.model==='flare'?'flame':b.smoke===0?'none':'smoke'});
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const f of items){x0=Math.min(x0,f.x);y0=Math.min(y0,f.y);x1=Math.max(x1,f.x+f.w);y1=Math.max(y1,f.y+f.h);}
  for(let i=0;i<data.lamps.length;i+=4){x0=Math.min(x0,data.lamps[i]);y0=Math.min(y0,data.lamps[i+1]);x1=Math.max(x1,data.lamps[i]);y1=Math.max(y1,data.lamps[i+1]);}
  if(!(x1>x0)){x0=y0=-1;x1=y1=1;}
  // the beacon on each tower's mast (as drawBuilding puts it), lights on the roof corners of the
  // tallest, and the lit crown band of a setback tower with a penthouse
  const beacons=[],crowns=[];
  for(const f of items){
    if(!f.tower)continue;
    const spire=f.sb&&hash3(f.id,4,71)>=.5;
    beacons.push({x:f.cx,y:f.cy,z:f.top+(spire?61.5:27.5),id:f.id,s:3.4});
    if(f.top-f.base>900){const i=(f.sb?f.sb.ins:0)+3;for(const[ax,ay]of[[f.x+i,f.y+i],[f.x+f.w-i,f.y+i],[f.x+i,f.y+f.h-i],[f.x+f.w-i,f.y+f.h-i]])beacons.push({x:ax,y:ay,z:f.top+3,id:f.id,s:2.4});}
    if(f.sb&&!spire)crowns.push({x:f.cx,y:f.cy,z:f.top+13,w:(f.w-2*f.sb.ins)*.45+.6,h:(f.h-2*f.sb.ins)*.45+.6,col:rgbaColor(crownCol(f.id))});
  }
  const ap=data.airport?airportOf(data.airport,items):null;
  // 4 km tiles (each with its own items, still sorted by size, lamps and streets) so the far layer
  // can skip most of a metro-sized record at once
  const tiles=new Map(),tileAt=(x,y)=>{const k=W.hkey(Math.floor(x/4000),Math.floor(y/4000));let T=tiles.get(k);
    if(!T)tiles.set(k,T={x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity,items:[],lamps:[],roads:[]});return T;};
  const grow=(T,ax,ay,bx,by)=>{T.x0=Math.min(T.x0,ax);T.y0=Math.min(T.y0,ay);T.x1=Math.max(T.x1,bx);T.y1=Math.max(T.y1,by);};
  for(const f of items){const T=tileAt(f.cx,f.cy);T.items.push(f);grow(T,f.x,f.y,f.x+f.w,f.y+f.h);}
  for(let i=0;i<data.lamps.length;i+=4){const x=data.lamps[i],y=data.lamps[i+1],T=tileAt(x,y);T.lamps.push(i);grow(T,x,y,x,y);}
  for(const r of data.roads){let ax=Infinity,ay=Infinity,bx=-Infinity,by=-Infinity;for(let i=0;i<r.pts.length;i+=3){ax=Math.min(ax,r.pts[i]);ay=Math.min(ay,r.pts[i+1]);bx=Math.max(bx,r.pts[i]);by=Math.max(by,r.pts[i+1]);}
    const T=tileAt((ax+bx)/2,(ay+by)/2);T.roads.push(r);grow(T,ax-r.w,ay-r.w,bx+r.w,by+r.w);}
  const tileList=[...tiles.values()].map(T=>({...T,cx:(T.x0+T.x1)/2,cy:(T.y0+T.y1)/2,rad:Math.hypot(T.x1-T.x0,T.y1-T.y0)/2+60}));
  const lampT=new Uint8Array(data.lamps.length/4);for(let i=0;i<lampT.length;i++)lampT[i]=lampType(data.lamps[i*4],data.lamps[i*4+1],data.lamps[i*4+3]);
  return{key:data.key,items,stacks,lamps:data.lamps,lampT,roads:data.roads,tiles:tileList,beacons,crowns,ap,cx:(x0+x1)/2,cy:(y0+y1)/2,rad:Math.hypot(x1-x0,y1-y0)/2+60,at,used:at};
}
// (v21.5) A tile's blocks on the GPU (far-instances.js), made when first drawn and freed once its record
// has gone (sweepFarGPU) or the graphics context was lost (farGPULost).
const FAR_GPU=new Map();let farSweep=0,farInst=true;   // farInst: __pm.farInst=false draws them the old way (as does __pm.meshes=false)
function farTileGPU(L,T){
  if(!T.pack)T.pack=packFarItems(T.items,Math.floor(T.x0),Math.floor(T.y0));
  T.gpu=GLR.instCreate(T.pack);farTrack(L,T);
}
function farLampGPU(L,T){
  const n=T.lamps.length,buf=new ArrayBuffer(n*20),F=new Float32Array(buf),U=new Uint8Array(buf),ox=Math.floor(T.x0),oy=Math.floor(T.y0),Lp=L.lamps;
  T.lamps.forEach((i,k)=>{const o=k*5,col=LAMP_RGB[L.lampT[i>>2]];F[o]=Lp[i]-ox;F[o+1]=Lp[i+1]-oy;F[o+2]=Lp[i+2];F[o+3]=hash3(i,L.items.length,5);U[k*20+16]=col[0];U[k*20+17]=col[1];U[k*20+18]=col[2];});
  T.lampGPU=GLR.lampCreate(U);farTrack(L,T);
}
function farTrack(L,T){if(T.tracked)return;T.tracked=true;let list=FAR_GPU.get(L);if(!list)FAR_GPU.set(L,list=[]);list.push(T);}
function sweepFarGPU(){
  for(const[L,list]of FAR_GPU){
    if(FAR_REC.get(L.key)===L||SKYLINE.get(L.key)===L)continue;
    for(const T of list){if(T.gpu)GLR.instFree(T.gpu);if(T.lampGPU)GLR.instFree(T.lampGPU);if(T.streets)GLR.meshFree(T.streets);T.gpu=T.lampGPU=null;T.streets=undefined;T.tracked=false;}
    FAR_GPU.delete(L);
  }
}
function farGPULost(){for(const list of FAR_GPU.values())for(const T of list){T.gpu=T.lampGPU=null;T.streets=undefined;T.tracked=false;}FAR_GPU.clear();}
function keepFarRecord(rec){
  FAR_REC.set(rec.key,rec);
  if(FAR_REC.size<=FAR_REC_MAX)return;
  let old=null;for(const r of FAR_REC.values()){const u=W.unitOf(r.key);if(u&&u.state==='ready')continue;if(!old||r.used<old.used)old=r;}
  if(old)FAR_REC.delete(old.key);
}
// The far worker (far-worker.js). If workers aren't available the far layer still has stand-ins,
// and every town you have been to keeps its real record.
let farWorker=null,farGen=0,farSeeded=-1,farDensity='full',farWantKey='',farWantAt=0,farMissing=0,farMs=0;
const GLOW_COL=new Map(),GLOW_ASKED={k:''};   // (v21.26) each town's glow colour, by its key (see glowTint)
function farReset(density){FAR_REC.clear();SKYLINE.clear();URB_K.clear();MOIST_Q.clear();TERR_REC.clear();CITY_STYLE.clear();GLOW_COL.clear();GLOW_ASKED.k='';glowAt=null;glowList=[];   // (all by place: a city built in the same page must not show the last one's ground or styles)
  GROUND.reset();farGroundReset();treeReset();bldReset();propReset();PROP_UNITS.clear();worldVer++;farGen++;farDensity=density||'full';farWantKey='';}
function farWorkerUp(){
  if(farWorker===null){
    try{
      farWorker=new Worker(new URL('./far-worker.js',import.meta.url),{type:'module'});
      farWorker.onmessage=e=>{const m=e.data;if(m.gen!==farGen)return;
        if(m.t==='town'){if(m.data.glow)GLOW_COL.set(m.data.key,m.data.glow);if(!FAR_REC.has(m.data.key))keepFarRecord(farRecord(m.data,performance.now()));}
        else if(m.t==='glow'){if(m.rgb)GLOW_COL.set(m.key,m.rgb);}
        else if(m.t==='error')console.warn('[far] could not build',m.key,m.message);};
      farWorker.onerror=e=>{console.warn('[far] worker unavailable; distant towns use stand-ins.',e.message||'');farWorker=false;};
    }catch(e){console.warn('[far] worker unavailable; distant towns use stand-ins.',e);farWorker=false;}
  }
  if(farWorker&&farSeeded!==farGen){farWorker.postMessage({t:'seed',gen:farGen,seed:W.worldSeed(),density:farDensity});farSeeded=farGen;}
  return farWorker;
}
function farWant(list){
  farMissing=list.length;
  if(!list.length)return;
  const t=performance.now();if(t-farWantAt<400)return;
  const keys=list.sort((a,b)=>a[0]-b[0]).map(q=>q[1]),k=keys.join();
  if(k===farWantKey&&t-farWantAt<3000)return;
  const fw=farWorkerUp();if(!fw)return;
  fw.postMessage({t:'want',gen:farGen,keys});farWantKey=k;farWantAt=t;
}
// Stand-in for a town nobody has built yet: blocks on its street grid, towers downtown, low
// blocks toward the edge, scattered houses for a village, a lamp every 260 units along each street.
const SKYLINE=new Map(),SKY_COLS=['#b9b2a6','#a39a8c','#8e9aa3','#c7c1b5','#9c8a78','#7d8a93','#b0a99b','#6f7c86'];
function standinOf(S){
  let L=SKYLINE.get(S.key);if(L)return L;
  const r=rngFactory(((S.num%4294967296)^0x5c71e)>>>0),xs=S.roadXs,ys=S.roadYs,out=[];
  const big=S.kind==='city',town=S.kind==='town',R=Math.max(xs[xs.length-1]-xs[0],ys[ys.length-1]-ys[0])*.5||600;
  let id=1;
  for(let i=0;i+1<xs.length;i++)for(let j=0;j+1<ys.length;j++){
    const bx=xs[i]+48,by=ys[j]+48,bw=xs[i+1]-xs[i]-96,bh=ys[j+1]-ys[j]-96;if(bw<40||bh<40)continue;
    if(!big&&!town&&r()<.45)continue;
    const cx=bx+bw/2,cy=by+bh/2,q=Math.hypot(cx-S.cx,cy-S.cy)/R,n=big?(q<.6?2:1+(r()<.5?1:0)):1;
    for(let k=0;k<n;k++){
      const sw=bw*(n>1?.44:.8)*(.75+r()*.25),sh=bh*(.55+r()*.4),ox=n>1?(k?bw*.27:-bw*.27):0;
      const H=big?(q<.55?140+r()*720*Math.exp(-q*q*3.2):45+r()*95):town?40+r()*(q<.5?150:70):28+r()*40;
      const base=terrainHeight(cx+ox,cy),col=SKY_COLS[(r()*SKY_COLS.length)|0];
      out.push({id:S.num*64+id++,x:cx+ox-sw/2,y:cy-sh/2,w:sw,h:sh,base,top:base+H,color:col,kind:H>150?'tower':'block',litRatio:H>150?.55:.4,fou:((r()*4)|0)*16,fov:((r()*4)|0)*16});
    }
  }
  const lamps=[],roads=[],add=(x,y)=>lamps.push(x,y,terrainHeight(x,y)+63.6,0);
  const line=(ax,ay,bx,by)=>{const l=Math.hypot(bx-ax,by-ay),n=Math.max(1,Math.round(l/260)),pts=[];
    for(let i=0;i<=n;i++){const x=ax+(bx-ax)*i/n,y=ay+(by-ay)*i/n;pts.push(x,y,terrainHeight(x,y));if(i<n)add(x+(by-ay)/l*40,y-(bx-ax)/l*40);}
    roads.push({w:big?150:110,pts:new Float32Array(pts)});};
  for(const x of xs)line(x,ys[0],x,ys[ys.length-1]);
  for(const y of ys)line(xs[0],y,xs[xs.length-1],y);
  L=farRecord({key:S.key,buildings:out,lamps:new Float32Array(lamps),roads},0);
  SKYLINE.set(S.key,L);if(SKYLINE.size>120)SKYLINE.delete(SKYLINE.keys().next().value);
  return L;
}
// A billboard point of light at least ~1.7 px across, so a street lamp still reads 5 km out.
function farLight(x,y,z,size,col,c,minPx=1.7,emit){   // (emit: draw it lit at that level, whatever the caller's emitLevel)
  const s=Math.max(size,minPx*Math.hypot(x-c.x,y-c.y)/frameFocal)*.5,rx=-c.sin*s,ry=c.cos*s,e0=emitLevel;if(emit!==undefined)emitLevel=emit;
  worldPolyT([{x:x-rx,y:y-ry,z:z-s},{x:x+rx,y:y+ry,z:z-s},{x:x+rx,y:y+ry,z:z+s},{x:x-rx,y:y-ry,z:z+s}],col,1,null,2);
  emitLevel=e0;
}
const FAR_BEACON=rgbaColor('#e0402f'),FAR_STREET=rgbaColor('#4f5356');
// Draw one record. Its share of the screen door is [lo,hi) (a stand-in fading out has the top
// part); when the town is loaded, the detailed world owns [0,near) of each block and each lamp
// (near grows as you close in and as freshly loaded detail fades on), so nothing doubles up.
// A far record tile's streets as strips: with a camera c, coarser with distance and only what's in reach
// and view (and, the town loaded, outside DRAW_FAR-400); without, every point (for its mesh).
function farStreets(T,c,R,ready){
  for(const r of T.roads){
    const P=r.pts,n=P.length/3,hw=r.w*.5;
    for(let k=0;k<n-1;){
      const ka=k,ax=P[k*3],ay=P[k*3+1],step=c?Math.max(1,Math.min(12,Math.floor(Math.hypot(ax-c.x,ay-c.y)/2500))):1,j=Math.min(n-1,k+step);
      const bx=P[j*3],by=P[j*3+1],mx=(ax+bx)/2,my=(ay+by)/2,l=Math.hypot(bx-ax,by-ay)||1;k=j;
      if(c){const dm=Math.hypot(mx-c.x,my-c.y);if((ready&&dm<DRAW_FAR-400)||dm>R||!inFrustumFar(mx,my,l,R))continue;}
      const nx=-(by-ay)/l*hw,ny=(bx-ax)/l*hw,za=P[ka*3+2]+5,zb=P[j*3+2]+5;
      worldPolyT([{x:ax+nx,y:ay+ny,z:za},{x:bx+nx,y:by+ny,z:zb},{x:bx-nx,y:by-ny,z:zb},{x:ax-nx,y:ay-ny,z:za}],FAR_STREET,shadeN(0,0,1),null,4);
    }
  }
}
// the tile's streets mesh: made when first wanted (within the far ground's time a frame; undefined until
// then), null when it has none
function farStreetMesh(L,T){
  if(T.streets!==undefined)return T.streets;
  farTrack(L,T);
  if(farGroundSpent>=FAR_GROUND_MS)return undefined;
  const t0=performance.now(),M={rec:[],normals:[0,0,1]},ox=Math.floor(T.x0),oy=Math.floor(T.y0);
  intoMesh(M,()=>farStreets(T,null,0,false));
  T.streets=M.rec.length?GLR.meshCreate(packMesh(M.rec,M.normals,ox,oy,rgbaColor)):null;
  farGroundSpent+=performance.now()-t0;
  return T.streets;
}
function drawFarRecord(L,c,R,lo,hi,ready,uf,lights){
  const share=hi-lo;
  for(const T of L.tiles){   // 4 km tiles: whole tiles out of reach or view are skipped
    const dt=Math.hypot(T.cx-c.x,T.cy-c.y);
    if(dt-T.rad>R||!inFrustumFar(T.cx,T.cy,T.rad,R))continue;
    const dmin=Math.max(1,dt-T.rad);
    if(groundMeshes&&farInst){   // (v21.5) the same tests, per block on the GPU: only how many are big enough is decided here
      if(!T.gpu)farTileGPU(L,T);
      const P=T.pack,thr=FAR_PX*dmin/frameFocal;
      for(let g=0;g<P.groups.length;g++){const n=countAtLeast(P.groups[g].ms,thr);if(n)GLR.inst(T.gpu,g,n,P.ox,P.oy,lo,share,ready?uf:0,ready,R,DRAW_FAR);}
    }else for(const f of T.items){
      if(f.m*frameFocal<FAR_PX*dmin)break;   // sorted by size: the rest are smaller still
      const d=Math.hypot(f.cx-c.x,f.cy-c.y),px=f.m*frameFocal/d;
      if(d>R+f.rad||px<FAR_PX)continue;
      let a=lo;if(ready){if(f.part&&d<DRAW_FAR+f.rad)continue;a=Math.max(a,uf*farBand(d));}
      const b=lo+share*smooth01((px-FAR_PX)/(FAR_PX*.4));   // small far blocks fade out rather than pop
      if(b<=a||!inFrustumFar(f.cx,f.cy,f.rad,R)||!doorOpen(a,b))continue;
      drawFarBox(f,c,px<6);
    }
    doorClose();
    // streets: strips, coarser with distance ((v21.5) or the tile's mesh, every point, cut per pixel)
    if(!(ready&&dt+T.rad<DRAW_FAR-400)&&doorOpen(lo,hi)){
      const M=groundMeshes&&farInst?farStreetMesh(L,T):undefined;
      if(M)GLR.mesh(M,false,R,ready?DRAW_FAR-400:0,dith1?dith0<<8|dith1:0);
      else if(M===undefined)farStreets(T,c,R,ready);
    }
    doorClose();
    if(!lights)continue;
    // street lamps after dark (the real ones are drawn out to 4200, fading from 3600)
    const Lp=L.lamps,lampPx=Math.max(1.1,1.15/glScale);   // at least one rendered pixel, whatever the resolution scale
    if(groundMeshes&&farInst){   // (v21.5) as instances, the same tests per lamp on the GPU
      if(T.lamps.length){if(!T.lampGPU)farLampGPU(L,T);GLR.lamps(T.lampGPU,Math.floor(T.x0),Math.floor(T.y0),share,ready,uf,R,lampPx);}
      continue;
    }
    emitLevel=255;
    for(const i of T.lamps){
      const x=Lp[i],y=Lp[i+1],d=Math.hypot(x-c.x,y-c.y);if(d>R||d<300)continue;
      const thin=d>6000?Math.pow(6000/d,.95):1;if(thin<1&&hash3(i,L.items.length,5)>thin)continue;   // far out, fewer
      let k=share;if(ready)k*=uf*smooth01((d-3600)/600)+(1-uf);
      if(k<.05||!inFrustumFar(x,y,20,R))continue;
      // a lamp's own size, never less than about a pixel: a point of light far off that only grows as you come in
      farLight(x,y,Lp[i+2],8*Math.sqrt(k),LAMP_RGB[L.lampT[i>>2]],c,lampPx);
    }
    emitLevel=0;
  }
  if(!lights)return;
  // aircraft warning lights on the towers, flashing as up close
  emitLevel=255;
  const tb=performance.now();
  for(const B of L.beacons){
    const d=Math.hypot(B.x-c.x,B.y-c.y);if(d>R||!inFrustumFar(B.x,B.y,10,R)||!beaconOn(B.id,tb))continue;
    let k=share;if(ready)k*=1-uf*farBand(d);
    if(k>.05)farLight(B.x,B.y,B.z,B.s*Math.sqrt(k),FAR_BEACON,c,1.15);
  }
  // lit crowns
  emitLevel=200;
  for(const C of L.crowns){
    const d=Math.hypot(C.x-c.x,C.y-c.y);if(d>R||!inFrustumFar(C.x,C.y,C.w,R))continue;
    let k=share;if(ready)k*=1-uf*farBand(d);if(k<.05)continue;
    if(C.w*frameFocal>3*d){if(doorOpen(1-k,1)){worldBox(C,0,C.w,C.h,C.z-1,C.z+1,C.col);doorClose();}}
    else farLight(C.x,C.y,C.z,C.w*Math.sqrt(k),C.col,c,1.4);
  }
  emitLevel=0;
}
function drawFarTowns(c){
  const high=farReach>=DRAW_FAR+300,t=performance.now(),R=high?farReach:DRAW_FAR+300,lights=env.night>.3,want=[];
  for(const S of W.settlementsNear({x:c.x-R,y:c.y-R,w:2*R,h:2*R},0)){
    const u=W.unitOf(S.key),ready=!!u&&u.state==='ready';   // a pending unit has nothing to draw yet
    if(!high&&ready)continue;   // down low the loaded world is all there is
    const rec=FAR_REC.get(S.key);
    if(!rec&&high)want.push([Math.hypot(S.cx-c.x,S.cy-c.y),S.key]);
    if(!rec&&!high)continue;    // down low, stand-ins would look like what they are
    const L=rec||standinOf(S),d=Math.hypot(L.cx-c.x,L.cy-c.y);
    if(d-L.rad>R||!inFrustumFar(L.cx,L.cy,L.rad,R))continue;
    const uf=ready?unitFade(u,t):0,rf=rec?smooth01((t-rec.at)/FADE_MS):0;
    if(rec){rec.used=t;drawFarRecord(rec,c,R,0,rf,ready,uf,lights);if(rec.stacks)for(const q of rec.stacks){const dq=Math.hypot(q.x-c.x,q.y-c.y);if(dq>DRAW_FAR&&dq<R&&inFrustumFar(q.x,q.y,600,R))FAR_STACKS.push(q);}}
    if(rf<1)drawFarRecord(standinOf(S),c,R,rf,1,ready,uf,lights);
  }
  if(high)farWant(want);else farMissing=0;
  if(++farSweep>120){farSweep=0;sweepFarGPU();}
}
// ---- airports ------------------------------------------------------------------------------
// An airport is drawn from its town's far record at every distance, the same rects near and far
// (coarser cells further out), so it no longer builds itself as you come in and a pilot can pick
// the field out from the horizon. At night and in murk it lights up: runway edge lights, threshold
// (green from the approach) and end (red from the runway) bars, a centreline that turns red/white
// then red toward the far end, touchdown-zone bars, an approach light system on posts with a
// crossbar and red side rows, sequenced flashers running in toward the threshold, PAPI that
// shows you white or red by your glide angle (day too), blue taxiway edges, green helipad rings,
// floodlit aprons and a rotating white/green beacon on the control tower.
function airportSurfaces(A){
  const out=[[A.x,A.y,A.w,A.h,1.6,'#8e9696',1,'slabs',64/90]];
  for(const P of A.pads){   // helipad: concrete square, yellow border, white H
    const cx=P.x+P.w/2,cy=P.y+P.h/2;
    out.push([P.x,P.y,P.w,P.h,2.3,'#a8aba5',4,'concrete',64/40],
      [P.x+8,P.y+8,P.w-16,6,3,'#d6b13c',8],[P.x+8,P.y+P.h-14,P.w-16,6,3,'#d6b13c',8],[P.x+8,P.y+8,6,P.h-16,3,'#d6b13c',8],[P.x+P.w-14,P.y+8,6,P.h-16,3,'#d6b13c',8],
      [cx-34,cy-45,14,90,3.05,'#f0eddb',9],[cx+20,cy-45,14,90,3.05,'#f0eddb',9],[cx-20,cy-7,40,14,3.05,'#f0eddb',9]);
  }
  // runway: edge lines, centreline dashes, threshold bars at both ends; a taxiway with its yellow line
  // (a small field's strip has fewer threshold bars and shorter dashes)
  for(const TW of A.taxiways)out.push([TW.x,TW.y,TW.w,TW.h,2.6,'#465052',5,'asphalt',64/60],[TW.x+20,TW.y+TW.h/2-2,TW.w-40,4,3.1,'#d6b13c',9]);
  for(const R of A.runways){
    const cyR=R.y+R.h/2,nb=R.h<260?6:8,dash=R.h<260?100:150,n=Math.floor((R.w-900)/300),bars=[];
    for(const x0 of[R.x+60,R.x+R.w-60-110])for(let k=0;k<nb;k++){const off=(k-(nb-1)/2)*(R.h-60)/nb;bars.push([x0,cyR+off-8,110,14,3.1,'#f0eddb',9]);}
    out.push([R.x,R.y,R.w,R.h,2.6,'#353e41',5,'asphalt',64/60],
      [R.x+20,R.y+12,R.w-40,4,3.1,'#e0e2d8',9],[R.x+20,R.y+R.h-16,R.w-40,4,3.1,'#e0e2d8',9],...bars,
      ...Array.from({length:n},(_,i)=>[R.x+450+i*300,cyR-4,dash,8,3.1,'#f0eddb',9]));
  }
  return out;
}
// Light types: 0 edge, 1 threshold/end (a = end −1 west / +1 east), 2 centreline (a = s from the
// west end), 3 touchdown zone, 4 approach (white), 5 approach side row (red), 6 sequenced flasher
// (a = order, outermost first), 7 PAPI (a = angle in degrees, b = end), 8 taxiway edge, 9 helipad,
// 10 floodlight, 11 rotating beacon.
const AP_SPAN=2400;   // approach lights reach 240 m out from each threshold
function airportOf(A,items){
  const L=[],posts=[],masts=[],field=A.tier==='field';
  const add=(x,y,t,a=0,b=0,z,R)=>L.push({x,y,z:z??terrainHeight(x,y)+3,t,a,b,R});
  // each runway: edge lights, threshold/end bars and PAPI; a jet runway also gets centreline and
  // touchdown-zone lights and the approach light system (a small field's strip has none of those)
  for(const R of A.runways){
    const cy=R.y+R.h/2;
    const ne=Math.round(R.w/200);for(let i=0;i<=ne;i++){const x=R.x+R.w*i/ne;add(x,R.y+6,0);add(x,R.y+R.h-6,0);}
    for(const e of[-1,1]){const tx=e<0?R.x:R.x+R.w,nt=field?6:10;for(let k=0;k<=nt;k++)add(tx,R.y+15+k*(R.h-30)/nt,1,e,0,undefined,R);}
    if(!field){
      for(let s=100;s<R.w;s+=100)add(R.x+s,cy,2,s,0,undefined,R);
      for(const e of[-1,1])for(let s=100;s<=900;s+=100){const x=e<0?R.x+s:R.x+R.w-s;for(const side of[-1,1])for(let j=0;j<3;j++)add(x,cy+side*(30+j*6),3);}
    }
    const papiSide=A.flip?1:-1,papiEdge=papiSide<0?R.y:R.y+R.h;   // away from the taxiway
    for(const e of[-1,1]){
      const tx=e<0?R.x:R.x+R.w,tz=terrainHeight(tx,cy);
      if(!field)for(let s=200;s<=AP_SPAN;s+=200){   // the approach lights stay level with the threshold, on posts
        const x=tx+e*s,g=terrainHeight(x,cy),z=Math.max(tz,g,terrainHeight(x,cy-64),terrainHeight(x,cy+64))+5;   // level with the threshold, clear of the ground under the whole bar
        for(let j=-2;j<=2;j++)add(x,cy+j*7,4,0,0,z);
        if(s===1000)for(const j of[-6,-5,-4,-3,3,4,5,6])add(x,cy+j*10,4,0,0,z);
        if(s<=600)for(const side of[-1,1])for(let j=0;j<3;j++)add(x,cy+side*(40+j*7),5,0,0,z);
        if(s>=1200)add(x,cy,6,(AP_SPAN-s)/200,0,z+5);
        posts.push({x,y:cy,g,z,w:s===1000?124:s<=600?110:32});
      }
      const pd=field?Math.min(600,R.w*.15):900;
      for(let i=0;i<4;i++)add(tx-e*pd,papiEdge+papiSide*(40+i*30),7,3.5-i/3,e,tz+6);
    }
  }
  for(const TW of A.taxiways){const nt=Math.round(TW.w/200);for(let i=0;i<=nt;i++){const x=TW.x+TW.w*i/nt;add(x,TW.y+4,8);add(x,TW.y+TW.h-4,8);}}
  for(const P of A.pads)for(let k=0;k<12;k++){const a=k/12*Math.PI*2;add(P.x+P.w/2+Math.cos(a)*P.w*.47,P.y+P.h/2+Math.sin(a)*P.h*.47,9);}
  for(const M of A.masts){   // apron floodlight masts where the plan stood them, clear of parked aircraft and the helipads
    const g=terrainHeight(M.x,M.y);masts.push({x:M.x,y:M.y,g});add(M.x,M.y,10,0,0,g+252);
  }
  const twr=items.find(f=>f.tower&&inRect(f.cx,f.cy,A,0));
  if(twr)add(twr.x+12,twr.y+12,11,0,0,twr.top+8);
  return{A,surf:airportSurfaces(A),lights:L,posts,masts,cx:A.x+A.w/2,cy:A.y+A.h/2,rad:Math.hypot(A.w,A.h)/2+AP_SPAN};
}
const AP_COL={edge:rgbaColor('#fff3d6'),green:rgbaColor('#46ff74'),red:rgbaColor('#ff3a2c'),white:rgbaColor('#eef3ff'),als:rgbaColor('#fff0cc'),
  blue:rgbaColor('#3f6cff'),flood:rgbaColor('#eef4ff'),strobe:rgbaColor('#ffffff'),beacon:rgbaColor('#3cff6a'),post:rgbaColor('#4a5054')};
// one airport rect at any distance: cells grow with distance, lifted a little more the further
// out it is (the far terrain is coarse); left out when it would be under a pixel wide
function apSurface(s,c,R){
  const[x,y,w,h,offset,color,bias,tex,dens]=s,dn=Math.hypot(clamp(c.x,x,x+w)-c.x,clamp(c.y,y,y+h)-c.y);
  if(dn>R||Math.min(w,h)*frameFocal<.7*dn)return;
  let S=140;while(S<4480&&S*10<dn)S*=2;
  const col=rgbaColor(color),mul=shadeN(0,0,1),tx=tex?gtex(T[tex]):null,b=bias+Math.max(0,dn-DRAW_FAR)/500;
  for(let gx=Math.floor(x/S)*S;gx<x+w;gx+=S)for(let gy=Math.floor(y/S)*S;gy<y+h;gy+=S){
    const ax=Math.max(x,gx),bx=Math.min(x+w,gx+S),ay=Math.max(y,gy),by=Math.min(y+h,gy+S);
    if(bx-ax<.5||by-ay<.5||!inFrustumFar((ax+bx)/2,(ay+by)/2,S,R))continue;
    worldPolyT([{x:ax,y:ay,z:terrainHeight(ax,ay)+offset},{x:bx,y:ay,z:terrainHeight(bx,ay)+offset},{x:bx,y:by,z:terrainHeight(bx,by)+offset},{x:ax,y:by,z:terrainHeight(ax,by)+offset}],col,mul,tx,b,dens,dens);
  }
}
let AP_VIS=[];   // airports in view this frame: [ap, share]
function drawAirportGround(c){
  AP_VIS=[];
  const R=Math.max(farReach,DRAW_FAR),t=performance.now();
  for(const S of W.settlementsNear({x:c.x-R,y:c.y-R,w:2*R,h:2*R},0)){
    if(S.kind!=='city'&&S.kind!=='airfield')continue;
    const rec=FAR_REC.get(S.key),ap=rec&&rec.ap;if(!ap)continue;
    if(Math.hypot(ap.cx-c.x,ap.cy-c.y)-ap.rad>R||!inFrustumFar(ap.cx,ap.cy,ap.rad,R))continue;
    const k=smooth01((t-rec.at)/FADE_MS);AP_VIS.push([ap,k]);
    if(!doorOpen(0,k))continue;
    for(const sf of ap.surf)apSurface(sf,c,R);
    doorClose();
  }
}
function drawAirportLights(c){
  const t=performance.now(),R=Math.max(farReach,DRAW_FAR),on=env.night>.25||wx.fog>.3||wx.storm>.3;
  for(const[ap,k]of AP_VIS){
    const A=ap.A;
    // approach light posts and crossarms, floodlight masts (structures: seen by day too)
    for(const P of ap.posts){const d=Math.hypot(P.x-c.x,P.y-c.y);if(d>2600||!inFrustum(P.x,P.y,P.w))continue;
      worldBox(P,0,2.4,2.4,P.g,P.z-1,AP_COL.post);worldBox(P,0,2.2,P.w,P.z-1.6,P.z-.6,AP_COL.post);}
    for(const M of ap.masts){const d=Math.hypot(M.x-c.x,M.y-c.y);if(d>3200||!inFrustum(M.x,M.y,20))continue;
      prismW({x:M.x,y:M.y,z:M.g},{x:M.x,y:M.y,z:M.g+246},2.6,1.6,6,[1,0,0],'#6d7478');worldBox(M,0,14,6,M.g+246,M.g+254,'#3b4246');}
    emitLevel=255;matLevel=6;
    for(const l of ap.lights){
      const ty=l.t;if(!on&&ty!==7)continue;   // PAPI is lit by day as well
      const dx=l.x-c.x,dy=l.y-c.y,d=Math.hypot(dx,dy);
      if(d>R||((ty===2||ty===3)&&d>7000)||(ty===8&&d>12000)||!inFrustumFar(l.x,l.y,8,R))continue;
      let col,size=2.6,px=1.6;
      switch(ty){
        case 0:col=AP_COL.edge;break;
        case 1:{const Rw=l.R;col=(c.x-(l.a<0?Rw.x:Rw.x+Rw.w))*l.a>0?AP_COL.green:AP_COL.red;size=3;break;}
        case 2:{const Rw=l.R,s=c.x<Rw.x+Rw.w/2?l.a:Rw.w-l.a,far=Rw.w-s;col=far<300?AP_COL.red:far<900&&(Math.round(s/100)&1)?AP_COL.red:AP_COL.white;size=2.2;px=1.3;break;}
        case 3:col=AP_COL.white;size=2;px=1.2;break;
        case 4:col=AP_COL.als;size=3.6;px=1.8;break;
        case 5:col=AP_COL.red;size=3;px=1.6;break;
        case 6:{const ph=(t*.001)%.5,a=l.a*.055;if(ph<a||ph>a+.06)continue;col=AP_COL.strobe;size=8;px=3;break;}
        case 7:{const ang=Math.atan2(c.z-l.z,Math.max(1,d))*180/Math.PI;col=ang>l.a?AP_COL.white:AP_COL.red;size=4;px=2;break;}
        case 8:col=AP_COL.blue;size=2.2;px=1.3;break;
        case 9:col=AP_COL.green;size=2.2;px=1.3;break;
        case 10:col=AP_COL.flood;size=7;px=2;break;
        case 11:{const ph=(t*.001)%2;if(ph<.14)col=AP_COL.strobe;else if(ph>1&&ph<1.14)col=AP_COL.beacon;else continue;size=7;px=2.6;break;}
      }
      farLight(l.x,l.y,l.z,size*Math.sqrt(k),col,c,px);
    }
    emitLevel=0;matLevel=0;
    // the floodlights' pools on the apron
    if(on)for(const M of ap.masts){if(Math.hypot(M.x-c.x,M.y-c.y)>2600||!inFrustum(M.x,M.y,260))continue;
      toneLevel=10<<3;const oy=A.flip?120:-120;lightPool(M.x,M.y+oy,230,60);lightPool(M.x,M.y+oy,130,60);toneLevel=0;}
  }
}
// ---- water ---------------------------------------------------------------------------------
// Lakes are flat disks at their level (the land above it hides the rest, so the shore is the
// land's own contour); a desert hollow is a pale playa instead. Rivers are strips at their water
// level, lifted a little in depth like the roads so the coarse far terrain can't swallow them.
const WATER_COL=rgbaColor('#2c5866'),WATER_WET=rgbaColor('#33604f'),PLAYA_COL=rgbaColor('#d9cdb0');
function drawWater(c){
  const R=Math.max(DRAW_FAR+600,farReach),box={x:c.x-R,y:c.y-R,w:2*R,h:2*R},up=shadeN(0,0,1);
  for(const L of W.lakesNear(box)){
    const d=Math.hypot(L.x-c.x,L.y-c.y);if(d-L.R>R||!inFrustumFar(L.x,L.y,L.R,R))continue;
    const n=d<L.R*3?32:d<20000?20:12,rings=d<L.R*1.6?4:1,col=L.dry?PLAYA_COL:L.m>.7?WATER_WET:WATER_COL,z=L.L+(L.dry?.4:0);
    matLevel=L.dry?0:7;
    for(let k=0;k<n;k++){
      const a0=k/n*Math.PI*2,a1=(k+1)/n*Math.PI*2,c0=Math.cos(a0),s0=Math.sin(a0),c1=Math.cos(a1),s1=Math.sin(a1);
      for(let j=0;j<rings;j++){
        const r0=L.R*j/rings,r1=L.R*(j+1)/rings,mr=(r0+r1)/2,ma=(a0+a1)/2;
        if(rings>1&&!inFrustumFar(L.x+Math.cos(ma)*mr,L.y+Math.sin(ma)*mr,(r1-r0)+r1*3.2/n,R))continue;
        worldPolyT(j===0?[{x:L.x,y:L.y,z},{x:L.x+c0*r1,y:L.y+s0*r1,z},{x:L.x+c1*r1,y:L.y+s1*r1,z}]
          :[{x:L.x+c0*r0,y:L.y+s0*r0,z},{x:L.x+c0*r1,y:L.y+s0*r1,z},{x:L.x+c1*r1,y:L.y+s1*r1,z},{x:L.x+c1*r0,y:L.y+s1*r0,z}],col,up,null,0);
      }
    }
  }
  matLevel=7;
  for(const Rv of W.riversNear(box)){
    const B=Rv.box;if(!inFrustumFar(B.x+B.w/2,B.y+B.h/2,Math.hypot(B.w,B.h)/2,R))continue;
    const P=Rv.pts,n=P.length,col=WATER_COL;
    const nrm=i=>{const a=P[Math.max(0,i-1)],b=P[Math.min(n-1,i+1)],l=Math.hypot(b.x-a.x,b.y-a.y)||1;return{x:-(b.y-a.y)/l,y:(b.x-a.x)/l};};
    for(let i=0;i<n-1;){
      const d=Math.hypot(P[i].x-c.x,P[i].y-c.y),step=d>14000?4:d>6000?2:1,j=Math.min(n-1,i+step);
      const mx=(P[i].x+P[j].x)/2,my=(P[i].y+P[j].y)/2,dm=Math.hypot(mx-c.x,my-c.y);
      if(dm<=R&&inFrustumFar(mx,my,140*step,R)){
        const na=nrm(i),nb=nrm(j),ha=Rv.w[i]/2,hb=Rv.w[j]/2,za=Rv.wl[i]+.35,zb=Rv.wl[j]+.35;
        worldPolyT([{x:P[i].x+na.x*ha,y:P[i].y+na.y*ha,z:za},{x:P[j].x+nb.x*hb,y:P[j].y+nb.y*hb,z:zb},{x:P[j].x-nb.x*hb,y:P[j].y-nb.y*hb,z:zb},{x:P[i].x-na.x*ha,y:P[i].y-na.y*ha,z:za}],col,up,null,3+dm/700);
      }
      i=j;
    }
  }
  matLevel=0;
}
// Terrain cells are static too: recorded once (per lighting version) and replayed, the
// recordings of cells left behind swept out every few seconds.
const TERR_REC=new Map();let terrSweep=0;
function terrainCellRec(x,y,s){
  const k=W.hkey(Math.round(x/70),Math.round(y/70))*2+(s>140?1:0);
  let rc=TERR_REC.get(k);
  if(!rc||recStale(rc)){rc={lv:lightVer,L:recDraw(()=>terrainCell(x,y,s)),f:0};TERR_REC.set(k,rc);}
  rc.f=frameNo;recReplay(rc.L);
}
function drawTerrain(c){
  if(++terrSweep>240){terrSweep=0;for(const[k,rc]of TERR_REC)if(frameNo-rc.f>200)TERR_REC.delete(k);GROUND.sweep(c,DRAW_FAR);}
  if(groundMeshes&&GLR){groundMissing=GROUND.frame(c,DRAW_FAR,DRAW_FAR+200,inFrustum,GROUND_MS);for(const C of groundMissing.terrain)drawTerrainArea(c,C.x,C.y,C.x+CHUNK,C.y+CHUNK);return;}
  drawTerrainArea(c,Math.floor((c.x-DRAW_FAR)/280)*280,Math.floor((c.y-DRAW_FAR)/280)*280,c.x+DRAW_FAR,c.y+DRAW_FAR);
}
function drawTerrainArea(c,x0,y0,x1,y1){
  const FINE=140,COARSE=280;
  for(let x=x0;x<x1;x+=COARSE)for(let y=y0;y<y1;y+=COARSE){
    const mx=x+COARSE/2,my=y+COARSE/2;if(!inFrustum(mx,my,COARSE))continue;
    const dd=Math.hypot(mx-c.x,my-c.y);if(dd>DRAW_FAR+200)continue;
    if(dd<1500){for(let i=0;i<2;i++)for(let j=0;j<2;j++)terrainCellRec(x+i*FINE,y+j*FINE,FINE);}
    else terrainCellRec(x,y,COARSE);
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
// Parks, plazas, the airfield and yards of every loaded town (rebuilt when towns stream in or out).
function buildSurfaces(){
  SURFACES=[];
  for(const L of W.layouts().values()){
    const{parks,civic,yard}=L;
    for(const p of parks)SURFACES.push([p.x,p.y,p.w,p.h,1.6,'#6b9567',1,'grass',GRASS_D],[p.x+45,p.y+54,p.w-90,12,2.1,'#cfc49a',2,'gravel',64/30],[p.x+55,p.y+55,12,p.h-110,2.1,'#cfc49a',2,'gravel',64/30]);
    if(civic.w>0)SURFACES.push([civic.x,civic.y,civic.w,civic.h,1.6,'#a3aca0',1,'tiles',64/40],[civic.x+60,civic.y+60,civic.w-120,civic.h-120,1.9,'#8e978d',1.5,'tiles',64/30]);
    if(yard.w>0)SURFACES.push([yard.x,yard.y,yard.w,yard.h,1.6,'#9a9b8c',1,'gravel',64/40]);
    // the airport is drawn from the town's far record at every distance: drawAirportGround
  }
}
function drawSurfaces(c){
  for(const s of SURFACES){
    const[x,y,w,h]=s,nx=clamp(c.x,x,x+w),ny=clamp(c.y,y,y+h);
    if(Math.hypot(nx-c.x,ny-c.y)>DRAW_FAR)continue;
    surfaceRect(...s);
  }
  drawLanes(c);
  drawLots(c);
  for(const m of MECHANICS){
    const p=m.pad;if(Math.hypot(m.cx-c.x,m.cy-c.y)>DRAW_FAR||!inFrustum(m.cx,m.cy,80))continue;
    surfaceRect(p.x,p.y,p.w,p.h,1.7,'#9fa39b',1.2,'slabs',64/40);
    for(const q of[[p.x,p.y,p.w,2.4],[p.x,p.y+p.h-2.4,p.w,2.4],[p.x,p.y,2.4,p.h],[p.x+p.w-2.4,p.y,2.4,p.h]])surfaceRect(q[0],q[1],q[2],q[3],1.95,'#e0b640',2.2);
  }
  for(const L of W.layouts().values()){const civic=L.civic;if(!(civic.w>0))continue;
  const fx=civic.x+civic.w/2,fy=civic.y+civic.h/2;
  if(Math.hypot(fx-c.x,fy-c.y)<DRAW_FAR&&inFrustum(fx,fy,100)){
    const base=terrainHeight(fx,fy)+1.9,ring=[],water=[];
    for(let i=0;i<20;i++){const a=i/20*Math.PI*2;ring.push({x:fx+Math.cos(a)*70,y:fy+Math.sin(a)*70,z:base+7});water.push({x:fx+Math.cos(a)*60,y:fy+Math.sin(a)*60,z:base+6.4});}
    for(let i=0;i<20;i++){const a=ring[i],b=ring[(i+1)%20],mx=(a.x+b.x)/2,my=(a.y+b.y)/2;if(faceTowardCamera(mx,my,mx-fx,my-fy,c))worldPolyT([{...a,z:base,u:i*36,v:base},{...b,z:base,u:i*36+36,v:base},{...b,u:i*36+36,v:base+7},{...a,u:i*36,v:base+7}],'#a6ab9d',shadeN((mx-fx)/70,(my-fy)/70,0),T.concrete,0,64/40,64/40);}
    worldPolyT(ring,'#bac0ad',shadeN(0,0,1),T.concrete,0,64/40,64/40);
    matLevel=3;worldPolyT(water,'#5d8f99',shadeN(0,0,1),T.water,1,64/50,64/50,elapsed*9,elapsed*5);matLevel=0;
    worldBox({x:fx,y:fy},0,10,10,base+6,base+20,'#b5baa9');
    worldBox({x:fx,y:fy},0,22,22,base+18,base+21,'#b5baa9');
  }}
}

// ---- roads ----------------------------------------------------------------
const ASPHALT='#3d4447',SIDEWALK='#9ea398',CURB_CAP='#c4c4b8',GUTTER='#5a6265',ASPH_D=64/60,SLAB_D=32/22;   // (v21.25) a slab the sidewalk's 2.2 m: square slabs, a joint along the kerb and the back edge
// Road ribbons. With s0/s1 the texture runs along the road (u) and across it (v),
// so pavement slabs line up with the kerb; otherwise it is mapped in world x/y.
// width1/lateral1 (optional) give the far end its own width and offset: a taper.
// na/nb (optional) are the across-road vectors at each end (mitred at bends); else square ends.
// the height a road strip is laid at: the land, or for an interstate on a bridge its deck
let RH=terrainHeight,deckDir;
const deckH=(x,y)=>{const t=terrainHeight(x,y),d=W.istDeckZ(x,y,deckDir);return d!==null&&d>t?d:t;};
function roadStrip(a,b,width,offset,color,depthBias=0,lateral=0,crossfall=0,tex=null,dens=0,s0,s1,width1=width,lateral1=lateral,na=null,nb=null,kerb=null){
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<.01||(width<=0&&width1<=0))return;
  const nx=na?na.x:-dy/len,ny=na?na.y:dx/len,mx=nb?nb.x:nx,my=nb?nb.y:ny,o=lateral+width*.5,i=lateral-width*.5,o1=lateral1+width1*.5,i1=lateral1-width1*.5;
  const x0=a.x+nx*o,y0=a.y+ny*o,x1=b.x+mx*o1,y1=b.y+my*o1,x2=b.x+mx*i1,y2=b.y+my*i1,x3=a.x+nx*i,y3=a.y+ny*i;
  const along=s0!==undefined;
  const pts=[{x:x0,y:y0,z:RH(x0,y0)+offset-crossfall},{x:x1,y:y1,z:RH(x1,y1)+offset-crossfall},
    {x:x2,y:y2,z:RH(x2,y2)+offset+crossfall},{x:x3,y:y3,z:RH(x3,y3)+offset+crossfall}];
  if(along){pts[0].u=s0;pts[0].v=o;pts[1].u=s1;pts[1].v=o1;pts[2].u=s1;pts[2].v=i1;pts[3].u=s0;pts[3].v=i;}
  // (v21.25) kerb {side,ha,hb}: across, measured out from the kerb line (a sidewalk's slabs start at the kerb)
  if(along&&kerb){const k=kerb.side;pts[0].v=k*o-kerb.ha;pts[1].v=k*o1-kerb.hb;pts[2].v=k*i1-kerb.hb;pts[3].v=k*i-kerb.ha;}
  if(tex||typeof color!=='string'||crossfall)worldPolyT(pts,color,shadeN(0,0,1),tex,depthBias,dens,dens);
  else worldPoly(pts,color,null,1,depthBias);
}
function roadCurbFace(a,b,lateral,side,s0,s1,lateral1=lateral,na=null,nb=null){
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<.01)return;
  const nx=na?na.x:-dy/len,ny=na?na.y:dx/len,mx=nb?nb.x:nx,my=nb?nb.y:ny;
  curbFaceW({x:a.x+nx*lateral,y:a.y+ny*lateral},{x:b.x+mx*lateral1,y:b.y+my*lateral1},side,s0,s1);
}
// Kerb face between two world points; side: which way the road lies (to the left of a→b when -1).
function curbFaceW(e0,e1,side,s0,s1){
  const dx=e1.x-e0.x,dy=e1.y-e0.y,len=Math.hypot(dx,dy);if(len<.01)return;
  const nx=-dy/len,ny=dx/len,ga=terrainHeight(e0.x,e0.y),gb=terrainHeight(e1.x,e1.y);
  worldPolyT([{x:e0.x,y:e0.y,z:ga+2.2,u:s0,v:0},{x:e1.x,y:e1.y,z:gb+2.2,u:s1,v:0},{x:e1.x,y:e1.y,z:gb+4.05,u:s1,v:2},{x:e0.x,y:e0.y,z:ga+4.05,u:s0,v:2}],'#8b918a',shadeN(-nx*side,-ny*side,0),gtex(T.concrete),7,64/40,64/40);
}
// Where two roads meet end to end: asphalt patch (a low cone so it meets both cambers),
// rounded outer kerb with its pavement, mitred pavement corner on the inside.
function drawJoint(pc,near,far){
  const C=pc.C,zc=terrainHeight(C.x,C.y)+2.94,asph=gtex(T.asphalt),P=pc.poly,mul=shadeN(0,0,1);
  for(let i=0;i<P.length;i++){const a=P[i],b=P[(i+1)%P.length];
    worldPolyT([{x:C.x,y:C.y,z:zc},{x:a.x,y:a.y,z:terrainHeight(a.x,a.y)+2.26},{x:b.x,y:b.y,z:terrainHeight(b.x,b.y)+2.26}],ASPHALT,mul,asph,4.5,ASPH_D,ASPH_D);}
  if(far)return;
  const slab=gtex(T.slabs),Z=(q,o)=>({x:q.x,y:q.y,z:terrainHeight(q.x,q.y)+o});
  if(pc.ring){const{inn,out}=pc.ring;
    let arc=0;   // (v21.25) round a corner too: across from the kerb, along its arc
    for(let i=0;i+1<inn.length;i++){
      const da=Math.hypot(inn[i+1].x-inn[i].x,inn[i+1].y-inn[i].y),w0=Math.hypot(out[i].x-inn[i].x,out[i].y-inn[i].y),w1=Math.hypot(out[i+1].x-inn[i+1].x,out[i+1].y-inn[i+1].y),U=(q,u,v)=>({...q,u,v});
      worldPolyT([U(Z(inn[i],4),arc,0),U(Z(inn[i+1],4),arc+da,0),U(Z(out[i+1],4),arc+da,w1),U(Z(out[i],4),arc,w0)],SIDEWALK,mul,slab,2.5,SLAB_D,SLAB_D);arc+=da;
      if(near){
        const a=inn[i],b=inn[i+1],sd=((b.x-a.x)*(C.y-a.y)-(b.y-a.y)*(C.x-a.x))>0?-1:1;
        curbFaceW(a,b,sd,i*6,i*6+6);
        // cap and gutter at the same offsets from the kerb line as along the roads
        const R=(q,k)=>{const dx=q.x-C.x,dy=q.y-C.y,l=Math.hypot(dx,dy)||1;return{x:q.x+dx/l*k,y:q.y+dy/l*k};};
        worldPolyT([Z(R(a,-.3),4.15),Z(R(b,-.3),4.15),Z(R(b,2.3),4.15),Z(R(a,2.3),4.15)],CURB_CAP,mul,gtex(T.concrete),7,64/40,64/40);
        worldPolyT([Z(R(a,-5.25),2.7),Z(R(b,-5.25),2.7),Z(R(b,-.75),2.7),Z(R(a,-.75),2.7)],GUTTER,mul,gtex(T.asphalt),6,ASPH_D,ASPH_D);
      }
    }
  }
  if(pc.miter)worldPolyT(pc.miter.map(q=>Z(q,4)),SIDEWALK,mul,slab,2.5,SLAB_D,SLAB_D);
}
// Road pieces are static: each is recorded once per detail band (the distances below at which
// pavements, kerbs, verges and markings come and go) and replayed after that.
// (v21.4) That is now the stand-in, for chunks whose mesh isn't built yet: see GROUND.
const ROAD_REC=new WeakMap();
function recordPiece(pc,d){RH=pc.road.ist?deckH:terrainHeight;deckDir=pc.road.dir;try{drawRoadPiece(pc,d);}finally{RH=terrainHeight;}}
function drawRoads(c){
  if(groundMeshes&&GLR){for(const C of groundMissing.roads)drawRoadList(c,C.pieces);return;}
  drawRoadList(c,visible('pieces',roadPieces,DRAW_FAR,posPiece));
}
function drawRoadList(c,list){
  for(const pc of list){
    if(!inFrustum(pc.mx,pc.my,80))continue;
    const d=Math.hypot(pc.mx-c.x,pc.my-c.y);if(d>DRAW_FAR)continue;
    const band=d<1600?0:d<2400?1:d<3000?2:d<3600?3:d<3800?4:5;
    let rc=ROAD_REC.get(pc);
    if(!rc||rc.band!==band||recStale(rc)){rc={band,lv:lightVer,L:recDraw(()=>recordPiece(pc,d))};ROAD_REC.set(pc,rc);}
    recReplay(rc.L);
  }
}
// ---- the ground as GPU meshes (v21.4) ------------------------------------------------------
// Terrain and roads are recorded once per 140 m chunk and kept on the GPU (ground-chunks.js decides
// which and when, mesh.js packs them, the renderer draws them in a few calls). The light of the moment
// is applied in the shader, so the sun moving or the power going costs nothing here.
const GROUND_MS=3;   // building time per frame, at most (a slice can run a little over)
let groundMeshes=true,groundMissing={terrain:[],roads:[]};
function intoMesh(M,draw){const n=meshN,q=REC,nf=meshNF;meshN=M.normals;meshNF=M.factors||(M.factors=[]);REC=M.rec;try{draw();}finally{meshN=n;meshNF=nf;REC=q;}}
const GROUND=createGroundChunks({
  now:()=>performance.now(),
  startMesh:()=>({rec:[],normals:[0,0,1]}),   // (normal 0 is straight up)
  terrain(M,x,y,size){intoMesh(M,()=>{for(let i=0;i<size;i+=140)for(let j=0;j<size;j+=140)terrainCell(x+i,y+j,140);});},
  // Where roads meet, their pavements overlap at exactly the same height: which one shows would flip from
  // pixel to pixel as the camera moves. A hair of extra bias by road (under half the gap between layers)
  // always puts the same one on top.
  piece(M,pc,d){const i0=M.rec.length,tie=(pc.road.index*7&15)*.015;intoMesh(M,()=>recordPiece(pc,d));for(let i=i0;i<M.rec.length;i+=REC_SLOTS)M.rec[i+4]+=tie;},
  finish:(M,ox,oy)=>M.rec.length?GLR.meshCreate(packMesh(M.rec,M.normals,ox,oy,rgbaColor)):null,
  free:m=>GLR.meshFree(m),draw:(m,near,reach)=>GLR.mesh(m,near,reach)
});
// a knocked-about car's paint: duller the more its body is dented (quantised, so colours cache)
const dentCol=v=>{const b=Math.max(v.body||0,v.damage>=1?.8:0);return b<.15?v.color:shade(v.color,1-Math.round(b*4)/4*.32);};
function drawRoadPiece(pc,d){
  {
    if(pc.joint){drawJoint(pc,d<1600,d>3800);return;}
    const r=pc.road,a=pc.a,b=pc.b,near=d<1600,asph=gtex(T.asphalt),slab=gtex(T.slabs);
    // half-width at t along the piece: constant except where a wide road narrows into a narrow one
    const h0=pc.h0??r.half,h1=pc.h1??r.half,H=t=>h0+(h1-h0)*t,tap=h0!==h1||h0<r.half-.5,U=undefined;
    // outside towns the highways are two-lane roads with shoulders (traffic keeps one lane each way)
    const two=pc.verge&&r.width>100;
    const na=pc.na||null,nb=pc.nb||null,N=t=>na?{x:na.x+(nb.x-na.x)*t,y:na.y+(nb.y-na.y)*t}:null;
    if(near){const p0=h0-1,p1=h1-1;roadStrip(a,b,p0,2.6,ASPHALT,5,p0*.5,.34,asph,ASPH_D,U,U,p1,p1*.5,na,nb);roadStrip(a,b,p0,2.6,ASPHALT,5,-p0*.5,-.34,asph,ASPH_D,U,U,p1,-p1*.5,na,nb);}
    else roadStrip(a,b,2*h0-2,2.6,ASPHALT,5,0,0,asph,ASPH_D,U,U,2*h1-2,0,na,nb);
    const L=(t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}),S=t=>pc.s0+(pc.s1-pc.s0)*t;
    for(let si=0;si<2;si++){
      const side=si?1:-1;
      if(d>3800)break;   // too far to make out the pavements
      for(const run of pc.side[si]){
        // Sidewalk narrows where another road's asphalt begins (shallow merges taper instead of crossing).
        const ra=L(run.t0),rb=L(run.t1),w=run.w,ha=H(run.t0),hb=H(run.t1),qa=N(run.t0),qb=N(run.t1);
        roadStrip(ra,rb,w,4.0,SIDEWALK,3,side*(ha+w/2),0,slab,SLAB_D,S(run.t0),S(run.t1),w,side*(hb+w/2),qa,qb,{side,ha,hb});
        if(near){
          roadCurbFace(ra,rb,side*ha,side,S(run.t0),S(run.t1),side*hb,qa,qb);
          roadStrip(ra,rb,2.6,4.15,CURB_CAP,7,side*(ha+1),0,gtex(T.concrete),64/40,U,U,2.6,side*(hb+1),qa,qb);
          roadStrip(ra,rb,4.5,2.7,GUTTER,6,side*(ha-3),0,asph,ASPH_D,U,U,4.5,side*(hb-3),qa,qb);
        }
      }
    }
    const istR=r.ist||r.ramp,onDeck=r.ist&&W.istDeckZ(pc.mx,pc.my,r.dir)!==null;   // (on a bridge: no gravel verge, the parapet is the edge)
    if(pc.verge&&d<3000&&!onDeck){for(const sd of[-1,1]){roadStrip(a,b,9,1.7,'#8d8670',2.5,sd*(h0+3.6),0,gtex(T.gravel),64/40,U,U,9,sd*(h1+3.6),na,nb);if(near&&!istR){const e0=two?r.width*.32:h0-4.5,e1=two?r.width*.32:h1-4.5;roadStrip(a,b,1.3,2.9,'rgba(232,230,220,.85)',8.5,sd*e0,0,null,0,U,U,1.3,sd*e1,na,nb);}}}
    if(near&&pc.wear&&!tap)roadStrip(a,b,r.width*.2,2.95,'rgba(27,32,34,.20)',8,r.width*.18,0,null,0,U,U,r.width*.2,r.width*.18,na,nb);
    if(istR){   // one way: a white line along the right edge, yellow along the left, a dashed one between the two lanes
      if(d<3600)for(const run of pc.markRuns){
        const ra=L(run.t0),rb=L(run.t1),qa=N(run.t0),qb=N(run.t1),eo=r.ist?r.half-30:r.half-9,ei=r.ist?-(r.half-28):-(r.half-9);
        roadStrip(ra,rb,1.6,3.1,'rgba(236,238,228,.9)',9,eo,0,null,0,U,U,1.6,eo,qa,qb);
        roadStrip(ra,rb,1.6,3.1,YELLOW,9,ei,0,null,0,U,U,1.6,ei,qa,qb);
        if(r.ist){const s0=S(run.t0),s1=S(run.t1),T0=t=>(t-pc.s0)/(pc.s1-pc.s0);for(let q=Math.ceil(s0/150)*150;q<s1;q+=150){const t0=T0(q),t1=T0(Math.min(s1,q+30));roadStrip(L(t0),L(t1),1.3,3.1,'rgba(236,238,228,.85)',9,-1,0,null,0,U,U,1.3,-1,N(t0),N(t1));}}
      }
    }else if(d<(pc.major?3600:2400))for(const run of pc.markRuns){
      const ra=L(run.t0),rb=L(run.t1),qa=N(run.t0),qb=N(run.t1),lw=r.width*.22;
      if(pc.major){
        if(r.pass)centreLine(pc,S(run.t0),S(run.t1),L,N);
        else{roadStrip(ra,rb,1.5,3.1,'#e2c66f',9,-1.5,0,null,0,U,U,1.5,-1.5,qa,qb);roadStrip(ra,rb,1.5,3.1,'#e2c66f',9,1.5,0,null,0,U,U,1.5,1.5,qa,qb);}
        // lane lines stop where the road starts to narrow: the lanes merge
        if(r.width>100&&!tap&&!two){roadStrip(ra,rb,1.1,3.1,'rgba(231,235,223,.72)',9,-lw,0,null,0,U,U,1.1,-lw,qa,qb);roadStrip(ra,rb,1.1,3.1,'rgba(231,235,223,.72)',9,lw,0,null,0,U,U,1.1,lw,qa,qb);}
      }else if(pc.dash){
        const t0=Math.max(run.t0,.2),t1=Math.min(run.t1,.65);
        if(t1>t0)roadStrip(L(t0),L(t1),1.45,3.1,'rgba(232,225,195,.78)',9);
      }
    }
  }
}
// Centre line of a two-lane road with passing zones (US style): double solid where nobody may
// pass, solid beside dashed where one direction may (the line nearest your lane is yours; traffic
// heading +s keeps to the +n side), a single dashed line where both may. Dashes 3 m, gaps 9 m.
const YELLOW='#e2c66f',DASH=30,DASH_GAP=120;
function centreLine(pc,sa,sb,L,N){
  const {p,m}=pc.road.pass,cuts=[sa,sb];
  for(const z of p.concat(m))for(const c of z)if(c>sa&&c<sb)cuts.push(c);
  cuts.sort((x,y)=>x-y);
  const inZ=(zs,s)=>{for(const z of zs){if(s<z[0])return false;if(s<=z[1])return true;}return false;};
  const T=s=>(s-pc.s0)/(pc.s1-pc.s0);
  const line=(s0,s1,lat)=>{const t0=T(s0),t1=T(s1);if(t1-t0<1e-4)return;roadStrip(L(t0),L(t1),1.5,3.1,YELLOW,9,lat,0,null,0,undefined,undefined,1.5,lat,N(t0),N(t1));};
  const dashes=(s0,s1,lat)=>{for(let k=Math.floor(s0/DASH_GAP)*DASH_GAP;k<s1;k+=DASH_GAP){const a=Math.max(s0,k),b=Math.min(s1,k+DASH);if(b>a)line(a,b,lat);}};
  for(let i=0;i+1<cuts.length;i++){
    const s0=cuts[i],s1=cuts[i+1];if(s1-s0<.01)continue;
    const mid=(s0+s1)/2,pp=inZ(p,mid),mm=inZ(m,mid);
    if(pp&&mm)dashes(s0,s1,0);
    else{(pp?dashes:line)(s0,s1,1.5);(mm?dashes:line)(s0,s1,-1.5);}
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
    if(!camFree&&(c.x-(cx+nx*r))*nx+(c.y-(cy+ny*r))*ny<=0)continue;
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
  const pitched=W.isPitched(b,d);   // (v20.0: the shared rule, so the doors you can use are where they're drawn)
  const setback=b.kind==='tower'&&b.levels>=9;
  return b.style={pitched,setback,roofCol:ROOF_COLS[Math.floor(hh(2)*ROOF_COLS.length)],ridgeH:Math.min(b.w,b.h)*(.32+hh(3)*.12),crown:hh(4),shops:W.shopSides(b,pitched,d)};
}
// Which walls have shopfronts (v17.8): W.shopSides (shared since v20.0).
// Fit whole bays to a wall (v17.8): the facade's 4.3 m bays (a texture tile, BAY, is four of them)
// stretch or squeeze a little so each wall holds a whole number, symmetrical from corner to corner,
// instead of being cut off anywhere.
const BAY1=BAY/4,baysOf=L=>Math.max(1,Math.round(L/BAY1)),bayFit=L=>16*baysOf(L)/Math.max(L,1);
const UNIT_SIGNS=['#e0355f','#19c9e8','#ffb23e','#39d98a','#9b6bff','#ff6a3a','#19e0b4','#ff2bd6'],NEON_TONES=[8,5,1,7,6,1,7,8];   // (v21.1 neon noir) the fascia colours and the light tone each one casts at night
// ---- depth at the windows of the lowest floors (v21.14) ----------------------------------------------------
// Near (within 1500) the lowest three floors of a wall (a tower's two) are cut round real openings where the
// facade texture paints its windows: piers and strips of wall, four reveals, the window set back with the
// painted one mapped onto it (curtains, bars and night lights carry over) and a projecting sill. A tower's
// curtain wall stays flush; its mullions and spandrels stand out from it. Positions are in the texture's own
// cells (64 texels a bay, 64 a floor), so the real windows sit exactly on the painted ones above and afar.
// Only within DEEP_R of the building's centre: a mesh records the depth (OBJ_NEAR|OBJ_DEEP) and the flat painted
// wall of the same floors (OBJ_FAR|OBJ_DEEP), and its shader shows one or the other; drawn the old way, the
// same distance picks one here.
const DEEP={
  brick:{floors:3,open:[[9,29],[36,56]],y:[15,54],depth:2.2,sill:[-2,2,12,15,.8]},
  house:{floors:3,open:[[23,41]],y:[18,49],depth:1.6,sill:[-2,2,15,17,.6]},
  shed:{floors:3,open:[[6,58]],y:[40,55],depth:1.5,sill:null},
  tower:{floors:2,fins:[0,2,1.2],span:[0,17,.6]},
};
const deepStyleOf=ftex=>ftex===T.facadeBrick?DEEP.brick:ftex===T.facadeHouse?DEEP.house:ftex===T.facadeIndustrial?DEEP.shed:ftex===T.facadeTower?DEEP.tower:null;
// draws the wall from zf up to the top of the deep floors; returns where the plain wall resumes
function deepWall(b,D,c,P0,ux,uy,nx,ny,u0,u1,Lf,floorH,zf,z1,col,mul,ftex,fsu,fsv,emitMul){
  const base=b.base,f0=Math.ceil((zf-base)/floorH-1e-6),f1=Math.min(D.floors,Math.floor((z1-base)/floorH+1e-6));
  if(f1<=f0)return zf;
  const rec=camFree&&recTag,tag0=recTag;
  if(!rec&&Math.hypot(b.x+b.w/2-c.x,b.y+b.h/2-c.y)>=DEEP_R)return zf;
  const nb=baysOf(Lf),bw=Lf/nb,U=t=>t/64*bw,Vz=(f,t)=>base+(f+t/64)*floorH,ou=b.fou,ov=b.fov;
  const at=(u,z,o=0)=>({x:P0.x+ux*(u-u0)+nx*o,y:P0.y+uy*(u-u0)+ny*o,z,u,v:z-base});
  // faces across the wall (u fixed) or level (z fixed) take their depth into that coordinate, so no face has its texture squeezed to a line
  const atU=(u,z,o=0)=>({...at(u,z,o),u:u-o}),atV=(u,z,o=0,v)=>({...at(u,z,o),v:(v??z-base)-o});
  const quad=(A,B,C,Dd,m,tex=ftex)=>worldPolyT([A,B,C,Dd],col,m,tex,0,fsu,fsv,ou,ov,emitMul);
  const seen=(px,py,pz,qx,qy,qz)=>camFree||(c.x-px)*qx+(c.y-py)*qy+(c.z-pz)*qz>0;
  const rev=rgbaColor(shade(b.color,.82)),zs=Vz(f0,0),zTop=Vz(f1,0);
  toneLevel=lightToneOf(b);
  if(rec){recTag=(tag0&~3)|OBJ_FAR|OBJ_DEEP;quad(at(u0,zf),at(u1,zf),at(u1,zTop),at(u0,zTop),mul);recTag=(tag0&~3)|OBJ_NEAR|OBJ_DEEP;}   // the flat wall, for farther off
  if(zs>zf+.01)quad(at(u0,zf),at(u1,zf),at(u1,zs),at(u0,zs),mul);   // a part floor under the first deep one (over a shopfront)
  for(let f=f0;f<f1;f++){
    const z0=Vz(f,0),z9=Vz(f+1,0);
    if(D.fins){   // a tower: the curtain wall flush, a spandrel ledge and mullion fins standing out from it
      quad(at(u0,z0),at(u1,z0),at(u1,z9),at(u0,z9),mul);
      const[sa,sb,so]=D.span,za=Vz(f,sa),zb=Vz(f,sb);
      quad(at(u0,za,so),at(u1,za,so),at(u1,zb,so),at(u0,zb,so),mul);
      if(seen(P0.x,P0.y,zb,0,0,1))fp([at(u0,zb),at(u1,zb),at(u1,zb,so),at(u0,zb,so)],col,shadeN(0,0,1),.4);
      if(seen(P0.x,P0.y,za,0,0,-1))fp([at(u0,za,so),at(u1,za,so),at(u1,za),at(u0,za)],col,shadeK(mul,.6),.4);
      const[fa,fb,fo]=D.fins;
      for(let j=0;j<=nb*2;j++){const ua=U(j*32+fa),ubb=U(j*32+fb);if(ua<u0+.2||ubb>u1-.2)continue;
        quad(at(ua,z0,fo),at(ubb,z0,fo),at(ubb,z9,fo),at(ua,z9,fo),mul);
        const um=(ua+ubb)/2,sideL=at(ua,z0),sx=sideL.x,sy=sideL.y;
        const FS=(ue,z,o)=>({...at(ue,z,o),u:um-o});   // a fin's side: at its edge, the mullion's texels, depth across them
        if(seen(sx,sy,z0,-ux,-uy,0))worldPolyT([FS(ua,z0,0),FS(ua,z0,fo),FS(ua,z9,fo),FS(ua,z9,0)],col,shadeK(shadeN(-ux,-uy,0),.92),ftex,0,fsu,fsv,ou,ov,0);
        if(seen(sx,sy,z0,ux,uy,0))worldPolyT([FS(ubb,z0,fo),FS(ubb,z0,0),FS(ubb,z9,0),FS(ubb,z9,fo)],col,shadeK(shadeN(ux,uy,0),.92),ftex,0,fsu,fsv,ou,ov,0);
      }
      continue;
    }
    // the openings on this floor, in u along the wall (one too near the wall's end stays painted)
    const za=Vz(f,D.y[0]),zb=Vz(f,D.y[1]),O=[];
    for(let j=0;j<nb;j++)for(const[a,e]of D.open){const ua=U(j*64+a),ue=U(j*64+e);if(ua>u0+.3&&ue<u1-.3)O.push([ua,ue]);}
    quad(at(u0,z0),at(u1,z0),at(u1,za),at(u0,za),mul);   // the strip under the openings
    quad(at(u0,zb),at(u1,zb),at(u1,z9),at(u0,z9),mul);   // and over them
    let u=u0;for(const[ua,ue]of O){if(ua>u+.01)quad(at(u,za),at(ua,za),at(ua,zb),at(u,zb),mul);u=ue;}
    if(u1>u+.01)quad(at(u,za),at(u1,za),at(u1,zb),at(u,zb),mul);
    const d=-D.depth;
    for(const[ua,ue]of O){
      quad(at(ua,za,d),at(ue,za,d),at(ue,zb,d),at(ua,zb,d),mul);   // the window, set back
      // the reveals: plain, in the wall's colour a shade darker
      const Q=(A,B,C,Dd,m)=>worldPolyT([A,B,C,Dd],rev,m,T.concrete,0,64/60,64/60);
      const L=at(ua,za),R=at(ue,za);
      if(seen(L.x,L.y,za,ux,uy,0))Q(atU(ua,za),atU(ua,za,d),atU(ua,zb,d),atU(ua,zb),shadeN(ux,uy,0));
      if(seen(R.x,R.y,za,-ux,-uy,0))Q(atU(ue,za,d),atU(ue,za),atU(ue,zb),atU(ue,zb,d),shadeN(-ux,-uy,0));
      if(seen(L.x,L.y,zb,0,0,-1))Q(atV(ua,zb,d),atV(ue,zb,d),atV(ue,zb),atV(ua,zb),shadeK(mul,.55));
      if(seen(L.x,L.y,za,0,0,1))Q(atV(ua,za),atV(ue,za),atV(ue,za,d),atV(ua,za,d),shadeN(0,0,1));
      if(D.sill){   // the sill: the painted sill's texels on its face and top, standing out from the wall
        const[sa,sb,y0,y1,so]=D.sill,sua=ua+U(sa),sue=ue+U(sb),s0=Vz(f,y0),s1=Vz(f,y1),um=(s0+s1)/2-base;
        quad(at(sua,s0,so),at(sue,s0,so),at(sue,s1,so),at(sua,s1,so),mul);
        if(seen(L.x,L.y,s1,0,0,1))worldPolyT([atV(sua,s1,0,um),atV(sue,s1,0,um),atV(sue,s1,so,um),atV(sua,s1,so,um)],col,shadeN(0,0,1),ftex,0,fsu,fsv,ou,ov,0);
        if(seen(L.x,L.y,s0,0,0,-1))worldPolyT([atV(sua,s0,so,um),atV(sue,s0,so,um),atV(sue,s0,0,um),atV(sua,s0,0,um)],col,shadeK(mul,.5),ftex,0,fsu,fsv,ou,ov,0);
        const E=(uu,sx)=>{const p=at(uu,s0);if(seen(p.x,p.y,s0,sx*ux,sx*uy,0))worldPolyT(sx<0?[atU(uu,s0),atU(uu,s0,so),atU(uu,s1,so),atU(uu,s1)]:[atU(uu,s0,so),atU(uu,s0),atU(uu,s1),atU(uu,s1,so)],col,shadeK(shadeN(sx*ux,sx*uy,0),.9),ftex,0,fsu,fsv,ou,ov,0);};
        E(sua,-1);E(sue,1);
      }
    }
  }
  toneLevel=0;if(rec)recTag=tag0;
  return zTop;
}
function facadeSection(b,c,night,near,sec,lowest){
  const{x,y,w,h,z0,z1}=sec,{base}=b,col=rgbaColor(b.color),st=b.style||buildingStyle(b);
  const ftex=facadeOf(b),floorH=b.kind==='tower'?38:29,fsv=64/(4*floorH),emitMul=clamp(b.litRatio*2,0,1);
  const shops=lowest&&near?st.shops:null;
  // near buildings get chamfered vertical corners: each wall stops k short of the corner and an
  // angled face (in the wall colour, plain) closes the gap, so corners catch the light as a strip
  // instead of meeting on a knife edge; ledges wrap round them
  const k=near?clamp(Math.min(w,h)*.03,2,5.5):0;
  const sides=[[0,-1,x+k,y,x+w-k,y,b.g00,b.g10],[0,1,x+w-k,y+h,x+k,y+h,b.g11,b.g01],[-1,0,x,y+h-k,x,y+k,b.g01,b.g00],[1,0,x+w,y+k,x+w,y+h-k,b.g10,b.g11]];
  const plinth=lowest&&near&&(b.kind==='block'),stone=b.house?'#a19d94':shade(b.color,.7);
  if(k){
    const qcol=rgbaColor(shade(b.color,.95)),corners=[[x,y,-1,-1,b.g00],[x+w,y,1,-1,b.g10],[x+w,y+h,1,1,b.g11],[x,y+h,-1,1,b.g01]];
    for(const[cx,cy,sx,sy,g]of corners){
      const A={x:cx,y:cy-sy*k},B={x:cx-sx*k,y:cy},nx=sx*Math.SQRT1_2,ny=sy*Math.SQRT1_2;   // from the side wall's end to the front wall's start
      if(!camFree&&(c.x-A.x)*nx+(c.y-A.y)*ny<=0)continue;
      const mul=shadeN(nx,ny,0);
      if(lowest&&base-g>.4)worldPolyT([{...A,z:g,u:0,v:g},{...B,z:g,u:k,v:g},{...B,z:base,u:k,v:base},{...A,z:base,u:0,v:base}],col,shadeK(mul,.72),T.concrete,0,64/60,64/60);
      worldPolyT([{...A,z:z0,u:0,v:z0},{...B,z:z0,u:k*1.41,v:z0},{...B,z:z1,u:k*1.41,v:z1},{...A,z:z1,u:0,v:z1}],qcol,mul,T.concrete,0,64/60,64/60);
      if(plinth){const o=.7,PA=zz=>({x:A.x+sx*o,y:A.y+sy*o*.41,z:zz}),PB=zz=>({x:B.x+sx*o*.41,y:B.y+sy*o,z:zz});
        worldPolyT([PA(base-.5),PB(base-.5),PB(base+4.5),PA(base+4.5)],stone,shadeK(mul,.95),T.concrete,0,64/40,64/40);}
      if(lowest&&b.kind==='block'&&!b.house)for(let fl=1;fl<b.levels;fl++){   // the string courses, round the corner
        // the walls' courses stand 1.1 out; the corner piece joins them where their outer lines meet its own
        const z=base+fl*29-.6,PA=zz=>({x:A.x+sx*1.1,y:A.y+sy*.456,z:zz}),PB=zz=>({x:B.x+sx*.456,y:B.y+sy*1.1,z:zz});
        fp([PA(z),PB(z),PB(z+1.8),PA(z+1.8)],b.cornice,shadeK(mul,1.06),.4);
        if(camAbove(c,z+1.8))fp([{...A,z:z+1.8},{...B,z:z+1.8},PB(z+1.8),PA(z+1.8)],b.cornice,shadeN(0,0,1),.4);
      }
    }
  }
  for(let si=0;si<4;si++){const sd=sides[si],[nx,ny,x0,y0,x1,y1,ga,gb]=sd;
    if(!camFree&&(c.x-x0)*nx+(c.y-y0)*ny<=0)continue;
    // u runs from the wall's own corner, and the bays are fitted to the wall
    const Lf=si<2?w:h,fsu=bayFit(Lf),u0=si===0?x0-x:si===1?x+w-x0:si===2?y+h-y0:y0-y,u1=si===0?x1-x:si===1?x+w-x1:si===2?y+h-y1:y1-y;
    const mul=shadeN(nx,ny,0),shop=!!(shops&&shops[si]),zf=shop?Math.max(z0,base+29):z0;
    if(lowest&&base-Math.min(ga,gb)>.4)worldPolyT([{x:x0,y:y0,z:ga,u:u0,v:ga},{x:x1,y:y1,z:gb,u:u1,v:gb},{x:x1,y:y1,z:base,u:u1,v:base},{x:x0,y:y0,z:base,u:u0,v:base}],col,shadeK(mul,.72),T.concrete,0,64/60,64/60);
    // (v21.14) near, the lowest floors have real windows (deepWall); the plain wall resumes above them
    const DS=near&&lowest&&deepOn?deepStyleOf(ftex):null,wl0=Math.hypot(x1-x0,y1-y0)||1;
    const zw=DS?deepWall(b,DS,c,{x:x0,y:y0},(x1-x0)/wl0,(y1-y0)/wl0,nx,ny,u0,u1,Lf,floorH,zf,z1,col,mul,ftex,fsu,fsv,emitMul):zf;
    if(z1>zw+.01){toneLevel=lightToneOf(b);
      // (v21.24) above a row of windows the building's top cuts, plain wall (the same texture without its windows)
      const zl=plainZ(base,b.top,FACADE_STYLE(ftex)),zc=zl!==null&&zl>zw+.01&&zl<z1-.01?zl:z1;
      const wq=(za,zb,t)=>worldPolyT([{x:x0,y:y0,z:za,u:u0,v:za-base},{x:x1,y:y1,z:za,u:u1,v:za-base},{x:x1,y:y1,z:zb,u:u1,v:zb-base},{x:x0,y:y0,z:zb,u:u0,v:zb-base}],col,mul,t,0,fsu,fsv,b.fou,b.fov,emitMul);
      wq(zw,zc,ftex);if(zc<z1)wq(zc,z1,plainOf(ftex));toneLevel=0;}
    if(!lowest)continue;
    const wl=Math.hypot(x1-x0,y1-y0)||1,ux=(x1-x0)/wl,uy=(y1-y0)/wl;
    if(near&&b.kind==='block'&&!b.house){
      // projecting string courses between floors break up the flat box silhouette
      const ee=k?.46:1.1,ex=ux*ee,ey=uy*ee,ox=nx*1.1,oy=ny*1.1;   // (chamfered: meet the corner piece's course)
      for(let fl=shop?2:1;fl<b.levels;fl++){
        const z=base+fl*29-.6,A={x:x0-ex+ox,y:y0-ey+oy},Bp={x:x1+ex+ox,y:y1+ey+oy};
        fp([{...A,z},{...Bp,z},{...Bp,z:z+1.8},{...A,z:z+1.8}],b.cornice,shadeK(mul,1.06),.4);
        if(camAbove(c,z+1.8))fp([{x:x0-ex,y:y0-ey,z:z+1.8},{x:x1+ex,y:y1+ey,z:z+1.8},{...Bp,z:z+1.8},{...A,z:z+1.8}],b.cornice,shadeN(0,0,1),.4);
        if(camBelow(c,z))fp([{x:x0-ex,y:y0-ey,z},{x:x1+ex,y:y1+ey,z},{...Bp,z},{...A,z}],b.cornice,shadeK(mul,.55),.4);
      }
    }
    // a stone plinth along the foot of the wall (a shopfront has its own stall riser)
    if(plinth&&!shop){const o=.7,P=(px,py,z)=>({x:px+nx*o,y:py+ny*o,z,u:px*Math.abs(ny)+py*Math.abs(nx),v:z});
      worldPolyT([P(x0,y0,base-.5),P(x1,y1,base-.5),P(x1,y1,base+4.5),P(x0,y0,base+4.5)],stone,shadeK(mul,.95),T.concrete,0,64/40,64/40);
      if(camAbove(c,base+4.5))fp([{x:x0,y:y0,z:base+4.5},{x:x1,y:y1,z:base+4.5},P(x1,y1,base+4.5),P(x0,y0,base+4.5)],stone,shadeN(0,0,1),.3);}
    if(b.kind==='garage'&&b.mech&&si===b.mech.doorSide){
      const ox=nx*.5,oy=ny*.5;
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
    if(shop)shopfront(b,c,night,x0,y0,ux,uy,wl,nx,ny,mul,si);
  }
}
// Shop signs that stand out from the wall (v18.1): the barber's pole, the pharmacy's lit green
// cross, the pawnshop's three balls, and for others now and then a projecting board with the
// icon of the trade. (`row` is the shop's name in the sign font rows: 0 BAKERY … 15 PIZZA.)
const SHOP_ICON=['loaf','cup','key',null,'book','shirt','loaf','flower','scissors','cup','apple',null,'bottle','boot',null,'slice'];
function drawIcon(kind,P,R,col,m){
  const circ=(cu,cv,r,c,n=12)=>{const q=[];for(let i=0;i<n;i++){const t=i/n*Math.PI*2;q.push(P(cu+Math.cos(t)*r,cv+Math.sin(t)*r));}fp(q,c,m,2.2);};
  const quad=(pts,c=col)=>fp(pts.map(([u,v])=>P(u,v)),c,m,2.2);
  switch(kind){
    case'loaf':{const q=[];for(let i=0;i<=10;i++){const t=i/10*Math.PI;q.push([Math.cos(t)*R,Math.sin(t)*R*.7-R*.2]);}quad(q);break;}
    case'cup':quad([[-R*.6,-R*.6],[R*.4,-R*.6],[R*.55,R*.5],[-R*.75,R*.5]]);circ(R*.62,0,R*.28,col,8);break;
    case'key':circ(-R*.5,0,R*.4,col,10);quad([[-R*.2,-R*.12],[R*.8,-R*.12],[R*.8,R*.12],[-R*.2,R*.12]]);quad([[R*.5,-R*.4],[R*.65,-R*.4],[R*.65,0],[R*.5,0]]);break;
    case'book':quad([[-R*.7,-R*.55],[R*.7,-R*.55],[R*.7,R*.55],[-R*.7,R*.55]]);break;
    case'shirt':quad([[-R*.45,-R*.7],[R*.45,-R*.7],[R*.45,R*.4],[R*.85,R*.2],[R*.7,R*.65],[R*.25,R*.75],[-R*.25,R*.75],[-R*.7,R*.65],[-R*.85,R*.2],[-R*.45,R*.4]]);break;
    case'flower':for(let k=0;k<5;k++){const t=k/5*Math.PI*2;circ(Math.cos(t)*R*.42,Math.sin(t)*R*.42+R*.15,R*.28,col,8);}quad([[-R*.06,-R*.9],[R*.06,-R*.9],[R*.06,R*.1],[-R*.06,R*.1]]);break;
    case'scissors':circ(-R*.45,-R*.45,R*.25,col,8);circ(R*.45,-R*.45,R*.25,col,8);quad([[-R*.35,-R*.3],[-R*.2,-R*.35],[R*.45,R*.8],[R*.3,R*.85]]);quad([[R*.35,-R*.3],[R*.2,-R*.35],[-R*.45,R*.8],[-R*.3,R*.85]]);break;
    case'apple':circ(0,-R*.1,R*.6,col,12);quad([[0,R*.45],[R*.35,R*.8],[R*.15,R*.85],[-R*.05,R*.55]]);break;
    case'bottle':quad([[-R*.3,-R*.85],[R*.3,-R*.85],[R*.3,R*.15],[R*.12,R*.4],[R*.12,R*.85],[-R*.12,R*.85],[-R*.12,R*.4],[-R*.3,R*.15]]);break;
    case'boot':quad([[-R*.5,-R*.6],[R*.8,-R*.6],[R*.8,-R*.25],[0,-R*.15],[-R*.05,R*.7],[-R*.5,R*.7]]);break;
    case'slice':quad([[-R*.7,R*.6],[R*.7,R*.6],[0,-R*.8]]);break;
  }
}
function shopExtras(b,c,night,P,a0,a1,uw,da,row,scol,ux,uy,nx,ny,mul,hu,open){
  const base=b.base,near=(P(a0,0,0).x-c.x)**2+(P(a0,0,0).y-c.y)**2<400*400;if(!near)return;
  const along=Math.atan2(uy,ux);
  if(row===14){   // the barber's pole: a glass cylinder of red, white and blue stripes beside the door
    const a=da+(da-a0>uw/2?-9:9);worldBox(P(a,1.2,0),along,1.6,1.4,base+11.5,base+12.2,'#c9c9c4');worldBox(P(a,1.2,0),along,1.6,1.4,base+20.3,base+21,'#c9c9c4');
    const cols=['#c8231d','#f2f2ee','#1f4f9e','#f2f2ee'];for(let k=0;k<8;k++){const z0=base+12.2+k*1.01;prismW(P(a,1.9,z0),P(a,1.9,z0+1.01),.7,.7,8,[ux,uy,0],cols[(k+Math.floor(performance.now()/350))%4]);}
    return;
  }
  if(row===3){   // the pharmacy's green cross on a bracket, lit
    const a=a0+uw*.5,o=5.5,z=base+36;worldBox(P(a,o/2,0),Math.atan2(ny,nx),o,.4,z-.2,z+.3,'#3b4044');
    emitLevel=night||open?230:120;const C=P(a,o,0);for(const[w,h]of[[4.6,1.5],[1.5,4.6]])worldBox(C,along,w,.9,z-h/2,z+h/2,'#1fa34a');emitLevel=0;return;
  }
  if(row===11){   // the pawnshop's three gold balls
    const a=a0+uw*.5,o=5,z=base+36;worldBox(P(a,o/2,0),Math.atan2(ny,nx),o,.4,z,z+.5,'#3b4044');
    for(const[du,dz]of[[-1.3,-2.6],[1.3,-2.6],[0,-4.8]]){const C=P(a+du,o,z+dz);ellipsoidW(C,[ux,uy,0],[nx,ny,0],1.15,1.15,1.15,8,5,'#d8a838');}return;
  }
  const icon=SHOP_ICON[row];if(!icon||hu(8)>.4)return;
  // a projecting board on a bracket over the pavement, the trade's icon both sides
  const a=a0+uw*(hu(9)<.5?.15:.85),z0=base+31.5,z1=z0+5,o0=1.4,o1=7.4,om=(o0+o1)/2;
  worldBox(P(a,o1/2,0),Math.atan2(ny,nx),o1+.6,.35,z1+.4,z1+.9,'#2a2d30');
  matLevel=4;worldBox(P(a,om,0),Math.atan2(ny,nx),o1-o0,.5,z0,z1,scol);matLevel=0;
  emitLevel=night&&open?160:0;
  for(const fs of[1,-1]){const fx=ux*fs,fy=uy*fs,C=P(a,om,0);if((c.x-C.x)*fx+(c.y-C.y)*fy<=0)continue;
    const rx=fy,ry=-fx;drawIcon(icon,(u,v)=>({x:C.x+rx*u+fx*.32,y:C.y+ry*u+fy*.32,z:(z0+z1)/2+v}),2,'#f4efe0',shadeN(fx,fy,0));}
  emitLevel=0;
}
// Rooftop signs: big letters on a steel frame along the front edge of some downtown roofs, lit at night.
const ROOF_BRANDS=['MERIDIAN TRUST','HARBORLINE','KESTREL','ORCHID LIFE','PIER 9 CAPITAL','LANTERN','ZEPHYR','SUMMITVIEW HOTEL','THE CANAL HOTEL','BEACON','UNION MUTUAL','FERRYLINE','WHARF 9','EMBER'];
const ROOF_LIT=['#ff3b3b','#f4f1e6','#3fd0ff','#ffd23a','#ff6fb5','#7dff8a'];
function drawRoofSign(b,c,night,R=b){
  const h=k=>hash3(b.id,k,6611);if(h(1)>(b.kind==='tower'?.4:.22))return;
  const si=b.front??0,[nx,ny]=SIDE_N[si],L=si<2?R.w:R.h,txt=ROOF_BRANDS[Math.floor(h(2)*ROOF_BRANDS.length)];
  const cx=si<2?R.x+R.w/2:(si===2?R.x:R.x+R.w),cy=si<2?(si===0?R.y:R.y+R.h):R.y+R.h/2,ch=Math.min(b.kind==='tower'?40:22,L*.82/(txt.length*SIGN_FONT_W)),w=textW(txt,ch),top=b.top+1.2;
  if((c.x-cx)*nx+(c.y-cy)*ny<=0)return;
  const x=cx-nx*3,y=cy-ny*3,rx=ny,ry=-nx;matLevel=4;
  for(let k=0;k<=4;k++){const u=-w/2+w*k/4;prismW({x:x+rx*u-nx*1.5,y:y+ry*u-ny*1.5,z:top},{x:x+rx*u-nx*1.5,y:y+ry*u-ny*1.5,z:top+ch*1.5},.45,.45,4,[1,0,0],'#4d5458');}
  worldBox({x:x-nx*1.5,y:y-ny*1.5},Math.atan2(ry,rx),w,.6,top+ch*1.3,top+ch*1.4,'#4d5458');matLevel=0;
  const col=night?ROOF_LIT[Math.floor(h(3)*ROOF_LIT.length)]:['#e8e2d0','#c42b2b','#1f4f9e','#d8a838'][Math.floor(h(4)*4)];
  drawText(txt,x,y,top+ch*.75,[rx,ry,0],[0,0,1],ch,col,night?230:0,1.2);
}
// Graffiti: a tag or two low on a wall, chosen once per building. Warehouses get the most, then
// downtown and uptown walls; houses hardly ever; the front of a building seldom. Each city has its taste.
const TAG_COLS=['#e04a9a','#38c76a','#2fb4e0','#f08a24','#8a4ae0','#f2f2f2','#e03a2a','#f2d23a','#26282a','#7fe0d0'];
function tagsOf(b){
  if(b._tags)return b._tags;const h=k=>hash3(b.id,k,7313),cx=b.x+b.w/2,cy=b.y+b.h/2,st=CITY_STYLE.get(W.townAt(cx,cy))||cityStyle(null);
  const ak=W.areaKind(cx,cy),p=(b.kind==='warehouse'||b.kind==='garage'?.6:b.house?.03:b.kind==='tower'?.05:ak==='downtown'?.22:.1)*st.tags,out=[];
  if(h(1)<p)for(let si=0;si<4;si++){
    const front=si===b.front,shop=b.style&&b.style.shops&&b.style.shops[si];if(shop||front&&h(10+si)>.15||h(20+si)>.55)continue;
    const L=si<2?b.w:b.h,n=L>140&&h(30+si)<.4?2:1;
    // a shed's windows are a high band, so its tags can be big; on a wall with windows they stay low, under the sills
    const shed=b.kind==='warehouse'||b.kind==='garage',wmax=shed?34:13,wmin=shed?18:9;
    for(let k=0;k<n;k++){const w=Math.min(L*.6,wmin+h(40+si*3+k)*(wmax-wmin));if(w<wmin)continue;out.push({si,u:w/2+4+(L-w-8)*h(50+si*3+k),w,z:shed?2+h(60+si*3+k)*4:.6,t:Math.floor(h(70+si*3+k)*8),col:TAG_COLS[Math.floor(h(80+si*3+k)*TAG_COLS.length)]});}
  }
  return b._tags=out;
}
function drawTags(b,c){
  for(const g of tagsOf(b)){
    const[nx,ny]=SIDE_N[g.si],sx=g.si===0?b.x:g.si===1?b.x+b.w:g.si===2?b.x:b.x+b.w,sy=g.si===0?b.y:g.si===1?b.y+b.h:g.si===2?b.y+b.h:b.y;
    const tx=g.si===0?1:g.si===1?-1:0,ty=g.si===2?-1:g.si===3?1:0,cx=sx+tx*g.u+nx*.45,cy=sy+ty*g.u+ny*.45;
    if((c.x-cx)*nx+(c.y-cy)*ny<=0)continue;
    const rx=ny,ry=-nx,hh=g.w/2,z0=b.base+g.z,u0=(g.t&1)*32,v0=(g.t>>1)*16,P=(u,z)=>({x:cx+rx*u,y:cy+ry*u,z});
    worldPolyT([{...P(-g.w/2,z0),u:u0,v:v0},{...P(g.w/2,z0),u:u0+32,v:v0},{...P(g.w/2,z0+hh),u:u0+32,v:v0+16},{...P(-g.w/2,z0+hh),u:u0,v:v0+16}],g.col,shadeN(nx,ny,0),T.graffiti,1.4,1,1,0,0,1);
  }
}
// A shopfront (v17.8), the full ground floor of the wall: split into units (a shop is 5-8 m),
// each with a polished stall riser, display glass on slim mullions, a recessed glazed door, a
// fascia with the shop's name (lit at night) and, on some, a fabric awning at 2.1-2.4 m with a
// valance. Stone piers part the units and a cornice caps the ground floor.
const SHOP_DOOR='#3b4044',FASCIA_TRIM='#2a2d30',SHOP_TONES=[0,2,3,4,11,0,3,2,5];
// shopExtrasPass: only the shops' close-up extras (shopExtras), for a building drawn from its mesh
let shopExtrasPass=false;
function shopExtrasOf(b,c,night){
  const{x,y,w,h}=b,st=b.style||buildingStyle(b),k=clamp(Math.min(w,h)*.03,2,5.5);   // (near: chamfered, as facadeSection)
  const sides=[[0,-1,x+k,y,x+w-k,y],[0,1,x+w-k,y+h,x+k,y+h],[-1,0,x,y+h-k,x,y+k],[1,0,x+w,y+k,x+w,y+h-k]];
  shopExtrasPass=true;
  try{for(let si=0;si<4;si++){if(!st.shops[si])continue;const[nx,ny,x0,y0,x1,y1]=sides[si];
    if((c.x-x0)*nx+(c.y-y0)*ny<=0)continue;
    const wl=Math.hypot(x1-x0,y1-y0)||1;shopfront(b,c,night,x0,y0,(x1-x0)/wl,(y1-y0)/wl,wl,nx,ny,shadeN(nx,ny,0),si);}}
  finally{shopExtrasPass=false;}
}
function shopfront(b,c,night,x0,y0,ux,uy,wl,nx,ny,mul,si){
  const base=b.base,hs=k=>hash3(b.id,k*7+si,173);
  const SU=W.shopUnits(b,si,wl),n=SU.n,uw=SU.uw;   // (v21.25: the units and their doors from world.js, where the way in is worked out)
  const P=(a,o,z)=>({x:x0+ux*a+nx*o,y:y0+uy*a+ny*o,z});
  const Q=(a0,a1,o,z0,z1)=>[{...P(a0,o,z0),u:a0,v:z0-base},{...P(a1,o,z0),u:a1,v:z0-base},{...P(a1,o,z1),u:a1,v:z1-base},{...P(a0,o,z1),u:a0,v:z1-base}];
  for(let i=0;i<n;i++){
    const a0=i*uw,a1=a0+uw,hu=k=>hash3(b.id,i*13+k+si*101,177);
    // the unit's display glass: most shops are lit after dark, warm inside (the odd one cool white)
    const open=night&&hu(6)<.85,row=Math.floor(hu(2)*16),scol=UNIT_SIGNS[Math.floor(hu(3)*UNIT_SIGNS.length)];
    const dw=10,da=SU.units[i].da,dz=base+.6,dh=21.5;
    if(shopExtrasPass){shopExtras(b,c,night,P,a0,a1,uw,da,row,scol,ux,uy,nx,ny,mul,hu,open);continue;}
    toneLevel=SHOP_TONES[Math.floor(hu(7)*SHOP_TONES.length)]<<3;worldPolyT(Q(a0,a1,.5,base,base+24),SHOP_COL,mul,T.shopfront,1,64/48,64/24,(b.id%4)*16,0,open?1:.1);toneLevel=0;
    // recessed door near one end of the unit: a dark reveal, then the glazed door in its frame
    fp([P(da-dw/2-1,1.1,dz),P(da+dw/2+1,1.1,dz),P(da+dw/2+1,1.1,dz+dh+1),P(da-dw/2-1,1.1,dz+dh+1)],SHOP_DOOR,mul,1.6);
    emitLevel=night&&open?150:0;
    fp([P(da-dw/2+1,1.3,dz+1.5),P(da+dw/2-1,1.3,dz+1.5),P(da+dw/2-1,1.3,dz+dh-1.2),P(da-dw/2+1,1.3,dz+dh-1.2)],night&&open?'#f3dfb4':'#55626b',mul,1.8);emitLevel=0;
    fp([P(da-dw/2+1.5,1.5,dz+10),P(da+dw/2-1.5,1.5,dz+10),P(da+dw/2-1.5,1.5,dz+10.8),P(da-dw/2+1.5,1.5,dz+10.8)],'#b9bcbd',mul,2);   // push bar
    // fascia with the name, picked from the sign rows; the letters light at night
    fp([P(a0,.6,base+24),P(a1,.6,base+24),P(a1,.6,base+24.6),P(a0,.6,base+24.6)],FASCIA_TRIM,mul,1.4);
    emitLevel=night?(open?250:110):0;if(night)toneLevel=NEON_TONES[UNIT_SIGNS.indexOf(scol)]<<3;
    worldPolyT([{...P(a0+1.5,.9,base+24.6),u:uw-3,v:0},{...P(a1-1.5,.9,base+24.6),u:0,v:0},{...P(a1-1.5,.9,base+28.4),u:0,v:3.8},{...P(a0+1.5,.9,base+28.4),u:uw-3,v:3.8}],scol,mul,T.signText,1.5,64/(uw-3),4/3.8,0,row*4,1);
    emitLevel=0;toneLevel=0;
    if(!camFree)shopExtras(b,c,night,P,a0,a1,uw,da,row,scol,ux,uy,nx,ny,mul,hu,open);
    // a pier between this unit and the next, and at the ends
    for(const a of i?[a0]:[0,wl])worldBox(P(a,.9,0),Math.atan2(uy,ux),3.2,1.8,base,base+29,b.cornice,null,T.concrete,64/40);
    if(i===n-1)worldBox(P(wl,.9,0),Math.atan2(uy,ux),3.2,1.8,base,base+29,b.cornice,null,T.concrete,64/40);
    // awning: fabric from 2.4 m at the wall out 1.4 m and down to 2.1 m, a valance, closed ends
    if(hu(4)<.55){
      const acol=b.awning||['#a8473b','#2f5f6f','#3f6a46','#c49a3e','#5b4a7a','#7a2f3a'][Math.floor(hu(5)*6)],e0=a0+2,e1=a1-2,zt=base+24,zb=base+21,o=14;
      // one sheet, so the side of its plane the camera is on (out from the wall it carries on down 3 in 13): from
      // across the street at eye level that's still the top. In a mesh both, each seen from its own side only.
      const oc=(c.x-x0)*nx+(c.y-y0)*ny,up=camFree||c.z>zt+(zb-zt)*(oc-1)/(o-1),down=camFree||!up;
      recFace=5;if(up)fp([P(e0,1,zt),P(e1,1,zt),P(e1,o,zb),P(e0,o,zb)],acol,shadeN(nx*.55,ny*.55,.83),1.6);
      recFace=6;if(down)fp([P(e0,o,zb),P(e1,o,zb),P(e1,1,zt),P(e0,1,zt)],shade(acol,.6),.55,1.6);   // its underside
      recFace=0;
      fp([P(e0,o,zb-2.6),P(e1,o,zb-2.6),P(e1,o,zb),P(e0,o,zb)],shade(acol,.85),mul,1.7);       // valance
      for(const e of[e0,e1])fp([P(e,1,zt),P(e,o,zb),P(e,o,zb-2.6),P(e,1,zb-2.6+.4)],shade(acol,.78),shadeN(ux*(e===e0?-1:1),uy*(e===e0?-1:1),0),1.6);
    }
  }
  // the cornice over the ground floor
  const e=1.6;fp([P(-e,2.2,base+28.6),P(wl+e,2.2,base+28.6),P(wl+e,2.2,base+30.4),P(-e,2.2,base+30.4)],b.cornice,shadeK(mul,1.05),1.2);
  if(camAbove(c,base+30.4))fp([P(-e,0,base+30.4),P(wl+e,0,base+30.4),P(wl+e,2.2,base+30.4),P(-e,2.2,base+30.4)],b.cornice,shadeN(0,0,1),1.2);
  if(camBelow(c,base+28.6))fp([P(-e,0,base+28.6),P(wl+e,0,base+28.6),P(wl+e,2.2,base+28.6),P(-e,2.2,base+28.6)],b.cornice,shadeK(mul,.5),1.2);
}
// Gable roof along the longer side: two tiled slopes, two gable ends in the wall colour, deep eaves.
function pitchedRoof(b,st,c){
  const{x,y,w,h,top}=b,o=4,rh=st.ridgeH,alongX=b.ridgeX??(w>=h),col=rgbaColor(st.roofCol),wall=rgbaColor(b.color);
  const X0=x-o,X1=x+w+o,Y0=y-o,Y1=y+h+o,z=top+.2,zr=top+rh;
  const td=64/42;
  if(alongX){
    const ym=y+h/2,sl=Math.hypot(h/2+o,rh),n1=[0,-rh/sl,(h/2+o)/sl],n2=[0,rh/sl,(h/2+o)/sl];
    worldPolyT([{x:X0,y:Y0,z,u:X0,v:0},{x:X1,y:Y0,z,u:X1,v:0},{x:X1,y:ym,z:zr,u:X1,v:sl},{x:X0,y:ym,z:zr,u:X0,v:sl}],col,shadeN(...n1),T.roofTiles,0,td,td);
    worldPolyT([{x:X1,y:Y1,z,u:X1,v:0},{x:X0,y:Y1,z,u:X0,v:0},{x:X0,y:ym,z:zr,u:X0,v:sl},{x:X1,y:ym,z:zr,u:X1,v:sl}],col,shadeN(...n2),T.roofTiles,0,td,td);
    for(const[gx,nx]of[[x,-1],[x+w,1]])if(camFree||(c.x-gx)*nx>0)worldPolyT([{x:gx,y,z:top},{x:gx,y:y+h,z:top},{x:gx,y:ym,z:zr-.5}],wall,shadeN(nx,0,0),null,0);
  }else{
    const xm=x+w/2,sl=Math.hypot(w/2+o,rh),n1=[-rh/sl,0,(w/2+o)/sl],n2=[rh/sl,0,(w/2+o)/sl];
    worldPolyT([{x:X0,y:Y1,z,u:Y1,v:0},{x:X0,y:Y0,z,u:Y0,v:0},{x:xm,y:Y0,z:zr,u:Y0,v:sl},{x:xm,y:Y1,z:zr,u:Y1,v:sl}],col,shadeN(...n1),T.roofTiles,0,td,td);
    worldPolyT([{x:X1,y:Y0,z,u:Y0,v:0},{x:X1,y:Y1,z,u:Y1,v:0},{x:xm,y:Y1,z:zr,u:Y1,v:sl},{x:xm,y:Y0,z:zr,u:Y0,v:sl}],col,shadeN(...n2),T.roofTiles,0,td,td);
    for(const[gy,ny]of[[y,-1],[y+h,1]])if(camFree||(c.y-gy)*ny>0)worldPolyT([{x,y:gy,z:top},{x:x+w,y:gy,z:top},{x:xm,y:gy,z:zr-.5}],wall,shadeN(0,ny,0),null,0);
  }
  // fascia under the eaves
  if(camBelow(c,z))worldPolyT([{x:X0,y:Y0,z},{x:X1,y:Y0,z},{x:X1,y:Y1,z},{x:X0,y:Y1,z}],shade(b.color,.55),.6,null,0);
  // (v17.8) each gable end: rake boards up both slopes and a louvred vent under the apex
  const trim=b.house&&!b.terrace?'#ecebe6':shade(b.color,.86),hb=hash3(b.id,12,71);
  for(const e of[0,1]){
    const nx=alongX?(e?1:-1):0,ny=alongX?0:(e?1:-1),gx=alongX?(e?x+w:x):0,gy=alongX?0:(e?y+h:y);
    if(!camFree&&(c.x-(alongX?gx:x+w/2))*nx+(c.y-(alongX?y+h/2:gy))*ny<=0)continue;
    recFace=nx>0?1:nx<0?2:ny>0?3:4;   // (its rake boards stand proud of the roof: from behind they'd show over it)
    const mul=shadeN(nx,ny,0),G=(t,zz,o=.5)=>alongX?{x:gx+nx*o,y:Y0+(Y1-Y0)*t,z:zz}:{x:X0+(X1-X0)*t,y:gy+ny*o,z:zz};
    for(const[t0,t1]of[[0,.5],[1,.5]]){const za=t0===.5?zr:z,zb=t1===.5?zr:z,ro=o-.3;fp([G(t0,za-2.2,ro),G(t1,zb-2.2,ro),G(t1,zb+.2,ro),G(t0,za+.2,ro)],trim,mul,1.3);}
    const vz=top+rh*.42,vw=Math.min(rh*.5,9);
    fp([G(.5-vw/2/(alongX?h+2*o:w+2*o),vz-vw*.4,.7),G(.5+vw/2/(alongX?h+2*o:w+2*o),vz-vw*.4,.7),G(.5+vw/2/(alongX?h+2*o:w+2*o),vz+vw*.4,.7),G(.5-vw/2/(alongX?h+2*o:w+2*o),vz+vw*.4,.7)],trim,mul,1.4);
    for(let k=0;k<3;k++){const zz=vz-vw*.28+k*vw*.22,hw=(vw/2-1)/(alongX?h+2*o:w+2*o);fp([G(.5-hw,zz,.9),G(.5+hw,zz,.9),G(.5+hw,zz+vw*.1,.9),G(.5-hw,zz+vw*.1,.9)],'#3a3f43',mul,1.5);}
    recFace=0;
  }
  // a brick chimney through the ridge near one end, on most houses
  if(b.house&&hb<.7){
    const t=hb<.35?.2:.8,cx=alongX?x+w*t:x+w/2,cy=alongX?y+h/2:y+h*t,cw=7,cd=9;
    worldBox({x:cx,y:cy},alongX?0:Math.PI/2,cw,cd,top,zr+13,'#8c5e4a','#5a3f33',T.concrete,64/30);
    worldBox({x:cx,y:cy},alongX?0:Math.PI/2,cw+1.6,cd+1.6,zr+13,zr+14.4,'#9d9a92','#8a877f');
  }
}
// A building far off: one block in the far facade (its windows where the near facade has them),
// a gable for a house. The same block the far layer draws, so handing over is seamless.
function drawFarBlock(b){drawFarBox(farItemOf(b),activeCamera);}
function drawBuilding(b,c,night,near){
  const{x,y,w,h,top,H,base}=b,st=buildingStyle(b);
  if(b.deck){drawDeck(b,c,night,near);return;}
  if(b.model){drawModel(b,c,night,near);return;}
  if(!camFree){
    if(near&&b.kind!=='garage'&&(Math.hypot(x+w/2-c.x,y+h/2-c.y)<900))drawEntrance(b,c,night);   // (v21.24) towers too
    if(near&&Math.hypot(x+w/2-c.x,y+h/2-c.y)<420)drawTags(b,c);
  }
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
    if(!camFree&&near&&W.areaKind(x+w/2,y+h/2)==='downtown')drawRoofSign(b,c,night,{x:ux,y:uy,w:uw,h:uh});
    // crown: a mechanical penthouse with a lit band, or a slim spire
    if(st.crown<.5){worldBox({x:x+w/2,y:y+h/2},0,uw*.45,uh*.45,top+1,top+16,shade(b.color,.75),null,T.metal,64/30);emitLevel=night?200:0;worldBox({x:x+w/2,y:y+h/2},0,uw*.45+.6,uh*.45+.6,top+12,top+14,night?crownCol(b.id):'#8fa2ad');emitLevel=0;}
  }else{
    facadeSection(b,c,night,near,{x,y,w,h,z0:base,z1:top},true);
    if(st.pitched){pitchedRoof(b,st,c);return;}
    worldBox({x:x+w/2,y:y+h/2},0,w+3,h+3,top-3,top+1.2,b.cornice);
    worldPolyT([{x:x+2,y:y+2,z:top+1.3},{x:x+w-2,y:y+2,z:top+1.3},{x:x+w-2,y:y+h-2,z:top+1.3},{x:x+2,y:y+h-2,z:top+1.3}],b.roofCol,shadeN(0,0,1),T.roof,1,64/60,64/60);
    if(near)for(const p of b.props)drawRoofProp(p,top+1.3,c);
    if(!camFree&&near&&(b.kind==='tower'||b.levels>=5&&!b.house)&&W.areaKind(x+w/2,y+h/2)==='downtown')drawRoofSign(b,c,night);
  }
  if(b.kind==='tower'){
    worldBox({x:x+w/2,y:y+h/2},0,2,2,top+(st.setback&&st.crown<.5?16:1),top+(st.setback&&st.crown>=.5?60:26),'#596266');
    if(!camFree)towerBeacons(b,st,night);
  }
}
// a tower's red warning lights (they blink, so they are never part of a mesh)
function towerBeacons(b,st,night){
  const{x,y,w,h,top,base}=b,tz=top+(st.setback&&st.crown>=.5?60:26),on=night&&beaconOn(b.id,performance.now());
  emitLevel=on?255:0;worldBox({x:x+w/2,y:y+h/2},0,3.4,3.4,tz,tz+3,on?'#ff5a48':'#7a2c24');
  if(top-base>900){const i=(st.setback?Math.min(w,h)*.13:0)+3;   // the tallest also mark their roof corners
    for(const[ax,ay]of[[x+i,y+i],[x+w-i,y+i],[x+i,y+h-i],[x+w-i,y+h-i]])worldBox({x:ax,y:ay},0,2.4,2.4,top+1.5,top+4,on?'#ff5a48':'#7a2c24');}
  emitLevel=0;
}
// What drawBuilding draws that a building mesh (v21.6) can't hold, drawn each frame for a building whose mesh
// is drawn: what depends on where the camera is (entrance, graffiti and shop signs close up, rooftop signs
// seen only from the front) and what changes by itself (the beacons). The same choices drawBuilding makes.
function drawBuildingExtras(b,c,night,near){
  const{x,y,w,h}=b,st=buildingStyle(b),dc=Math.hypot(x+w/2-c.x,y+h/2-c.y);
  if(near&&b.kind!=='garage'&&dc<900)drawEntrance(b,c,night);
  if(near&&dc<420)drawTags(b,c);
  if(near&&st.shops&&dc<400+Math.hypot(w,h)/2)shopExtrasOf(b,c,night);
  if(st.setback){
    if(near&&W.areaKind(x+w/2,y+h/2)==='downtown'){const ins=Math.min(w,h)*.13;drawRoofSign(b,c,night,{x:x+ins,y:y+ins,w:w-2*ins,h:h-2*ins});}
  }else{
    if(st.pitched)return;
    if(near&&(b.kind==='tower'||b.levels>=5&&!b.house)&&W.areaKind(x+w/2,y+h/2)==='downtown')drawRoofSign(b,c,night);
  }
  if(b.kind==='tower')towerBeacons(b,st,night);
}

// ---- trees, lamps -------------------------------------------------------------
// Distant trees are cards facing the camera, drawn from the same table as the GPU's tree instances
// (tree-instances.js): far ones a handful of triangles, the nearer ones with a crown and a soft shadow.
function drawTreeBillboard(t,c,near,far=false){
  if(t.kind===undefined)t.kind=hash3(t.x|0,t.y|0,5)<.28?1:0;
  const rightX=-c.sin,rightY=c.cos,r=(t.r||14)*TREE_GROW,cx=t.x,cy=t.y,base=terrainHeight(cx,cy),lt=shadeN(0,0,1);
  if(!far){const shadow=[];for(const[sx,sy]of TREE_SHADOW_PTS){const px=cx+sx*r,py=cy+sy*r;shadow.push({x:px,y:py,z:groundZ(px,py)+.3});}worldPolyT(shadow,TREE_SHADOW_RGBA,1,null,0);}
  for(const P of TREE_SHAPES[(far?0:2)+(t.kind?0:1)])worldPolyT(P.pts.map(p=>{const side=p[0]+p[1]*r,up=p[2]+p[3]*r;return{x:cx+rightX*side,y:cy+rightY*side,z:base+up,u:side,v:up};}),P.col,lt*P.k,null,P.bias);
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
// real-sized trees (about 6–14 m tall); t.r is the generator's clearance radius
const TREE_GROW=1.9;
function treeModel(t){
  if(t.model)return t.model;
  if(t.kind===undefined)t.kind=hash3(t.x|0,t.y|0,5)<.28?1:0;
  const rng=rngFactory((hash3(t.x|0,t.y|0,77)*4294967296)>>>0),r=(t.r||14)*TREE_GROW,base={x:t.x,y:t.y,z:terrainHeight(t.x,t.y)};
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
// inst: its cards are drawn as GPU instances (drawTrees), only the 3D model and its sun shadow are drawn here
function drawTree(t,c,d2,inst=false){
  const wild=t.wild||t.hedge,near=(wild?750:1100)*treeLod,mid=(wild?1700:2600)*treeLod;   // woods thin out to cards sooner
  if(d2>mid*mid){if(!inst)drawTreeBillboard(t,c,false,d2>(wild?2400:3400)**2);return;}
  const M=treeModel(t),r=(t.r||14)*TREE_GROW,cx=t.x,cy=t.y,b=M.base;
  if(d2<(wild?1200:2000)**2){const n=d2<600*600?14:8,ox=shadowDir.x*M.top*.6,oy=shadowDir.y*M.top*.6,ol=Math.hypot(ox,oy),of=ol>r*4?r*4/ol:1,sx=cx+ox*of,sy=cy+oy*of,shadow=[];for(let i=0;i<n;i++){const a=i*Math.PI*2/n,px=sx+Math.cos(a)*r*1.6,py=sy+Math.sin(a)*r*1.25;shadow.push({x:px,y:py,z:groundZ(px,py)+.3});}worldPoly(shadow,`rgba(20,38,28,${(.12+.14*shadowDir.k).toFixed(3)})`);}
  if(d2>near*near){
    if(t.kind){if(!inst)drawTreeBillboard(t,c,false);return;}
    const s0=M.segs[0];prismW(s0.a,s0.b,s0.r0,s0.r1,6,[1,0,0],'#5f4a36');
    for(const m of M.mids)drawLeafClump(m,c,cx,cy,b.z,M.top,false);
    return;
  }
  const vclose=d2<300*300;
  for(const sg of M.segs){
    if(sg.depth===3&&!vclose)continue;
    if(t.kind&&sg.depth===2&&d2>420*420)continue;
    const ax=sg.b.x-sg.a.x,ay=sg.b.y-sg.a.y,az=sg.b.z-sg.a.z,vertical=Math.abs(az)>.9*Math.hypot(ax,ay,az);
    prismW(sg.a,sg.b,sg.r0,sg.r1,sg.depth===0?8:sg.depth===1?6:4,vertical?[1,0,0]:[0,0,1],sg.depth<2?'#5f4a36':'#6a5440',sg.depth===0?T.bark:null,64/12);
  }
  for(const l of M.leaves)drawLeafClump(l,c,cx,cy,b.z,M.top,true);
}
// ---- distant trees as GPU instances (v21.6) ---------------------------------------------------------
// Each unit's trees are kept in tiles; a tile's cards (tree-instances.js) are packed once, with the foot's
// and the shadow's heights worked out then, and drawn with a call or two per frame. The tests drawTree
// makes per tree (which version at what distance, the fade at 6 km and the unit's fade-on) are made on the
// GPU. Packing takes up to TREE_MS a frame, nearest first; until a tile is packed it is drawn the old way.
// The 3D models (near trees) are still drawn here, tree by tree.
const TREE_TILE=1600,TREE_MS=1.5,TREE_UNITS=new Map();   // unit → its tiles
let treeInst=true,treeTodo=0;
function treeUnit(kind,u){
  if(kind!=='load'){const L=TREE_UNITS.get(u);if(L)for(const T of L)if(T.gpu)GLR.treeFree(T.gpu);TREE_UNITS.delete(u);return;}
  if(!u.trees||!u.trees.length)return;
  const m=new Map();
  for(const t of u.trees){const ix=Math.floor(t.x/TREE_TILE),iy=Math.floor(t.y/TREE_TILE),k=W.hkey(ix,iy);let T=m.get(k);if(!T)m.set(k,T={u,x:ix*TREE_TILE,y:iy*TREE_TILE,trees:[],pk:null,gpu:null,job:null,dmin:0});T.trees.push(t);}
  TREE_UNITS.set(u,[...m.values()]);
}
function treeReset(){for(const L of TREE_UNITS.values())for(const T of L)if(T.gpu&&GLR)GLR.treeFree(T.gpu);TREE_UNITS.clear();}
function treeGPULost(){for(const L of TREE_UNITS.values())for(const T of L)T.gpu=null;}   // (packed data kept: only the buffers went)
// pack some more of a tile; true when it is done
function treePack(T,until){
  const J=T.job||(T.job={i:0,items:[]});
  while(J.i<T.trees.length){
    const t=T.trees[J.i++],r=(t.r||14)*TREE_GROW,sz=[];
    if(t.kind===undefined)t.kind=hash3(t.x|0,t.y|0,5)<.28?1:0;
    for(const[sx,sy]of TREE_SHADOW_PTS)sz.push(groundZ(t.x+sx*r,t.y+sy*r)+.3);
    J.items.push({x:t.x,y:t.y,z:terrainHeight(t.x,t.y),r,kind:t.kind,wild:!!(t.wild||t.hedge),sz});
    if(performance.now()>=until&&J.i<T.trees.length)return false;
  }
  T.pk=packTrees(J.items,T.x,T.y);T.job=null;return true;
}
function drawOneTree(t,c,tNow,inst){const d2=(t.x-c.x)**2+(t.y-c.y)**2;if(inFrustum(t.x,t.y,90)&&d2<6800*6800&&doorOpen(0,unitFade(t._u,tNow)*(1-smooth01((Math.sqrt(d2)-6000)/800))))drawTree(t,c,d2,inst);}
function drawTrees(c,tNow){
  if(!(groundMeshes&&treeInst)){for(const t of visible('trees',trees,6800,posXY))drawOneTree(t,c,tNow,false);doorClose();return;}
  const near=1100*treeLod,mid=2600*treeLod,nearW=750*treeLod,midW=1700*treeLod,cpu=Math.max(mid,midW),todo=[];
  GLR.treeReach(near,mid,nearW,midW);
  for(const L of TREE_UNITS.values())for(const T of L){
    const ex=Math.max(T.x-c.x,0,c.x-T.x-TREE_TILE),ey=Math.max(T.y-c.y,0,c.y-T.y-TREE_TILE),dmin=Math.hypot(ex,ey);
    if(dmin>=6800)continue;
    T.dmin=dmin;const view=inFrustumFar(T.x+TREE_TILE/2,T.y+TREE_TILE/2,TREE_TILE*.71+90,6800);
    if(!T.pk){todo.push(T);T.view=view;if(view)for(const t of T.trees)drawOneTree(t,c,tNow,false);continue;}
    if(!view)continue;
    if(!T.gpu)T.gpu=GLR.treeCreate(T.pk);
    const dmax=Math.hypot(Math.max(Math.abs(T.x-c.x),Math.abs(T.x+TREE_TILE-c.x)),Math.max(Math.abs(T.y-c.y),Math.abs(T.y+TREE_TILE-c.y)));
    GLR.trees(T.gpu,T.x,T.y,unitFade(T.u,tNow),dmax>Math.min(near,nearW)&&dmin<=3400,dmax>2400);
    if(dmin<=cpu)for(const t of T.trees)drawOneTree(t,c,tNow,true);
  }
  doorClose();
  treeTodo=todo.length;
  if(todo.length){
    todo.sort((a,b)=>a.dmin+(a.view?0:20000)-b.dmin-(b.view?0:20000));
    const until=performance.now()+TREE_MS;
    for(const T of todo){const done=treePack(T,until);if(done)treeTodo--;if(!done||performance.now()>=until)break;}
  }
}
const lampTypeOf=l=>l._lt??(l._lt=lampType(l.x+l.dx*12.5,l.y+l.dy*12.5,l.lot));
const lampHead=l=>LAMP_RGB[lampTypeOf(l)];
function drawLamp(l,c,night){
  const base=terrainHeight(l.x,l.y)+4,side=[-l.dy,l.dx,0],P=(d,z)=>({x:l.x+l.dx*d,y:l.y+l.dy*d,z:base+z}),d=Math.hypot(l.x-c.x,l.y-c.y);
  if(d>900){
    if(d<2400)prismW(P(0,0),P(0,58),1.1,.75,4,side,'#3b4448');
    else if(!night)return;
    emitLevel=night?255:0;worldBox(P(12.5,0),Math.atan2(l.dy,l.dx),7,4,base+58.6,base+60.6,night?lampHead(l):'#c9cfc9');emitLevel=0;return;
  }
  prismW(P(0,0),P(0,3),2.1,1.8,10,side,'#4a5357',null,0,true);
  prismW(P(0,3),P(0,57),1.05,.72,8,side,'#3b4448');
  prismW(P(0,56.5),P(4.5,60.2),.62,.55,7,side,'#3b4448');
  prismW(P(4.5,60.2),P(11,60.6),.55,.5,7,side,'#3b4448');
  emitLevel=night?255:0;
  prismW(P(9.5,59.6),P(16,59.6),2.4,2,10,side,night?lampHead(l):'#c9cfc9',null,0,true,.45);
  emitLevel=0;
}
// ---- vehicles -----------------------------------------------------------------
// Bodies are side profiles (x as a fraction of length, z in world units)
// extruded across the width, with a narrower glasshouse above the belt line.
const GLASS=[36,60,72,1],GLASS_LIT=[250,226,170,1],TIRE=[26,30,32,1],TRIM=[30,34,36,1],PLATE=[232,228,208,1];
// Body frame: local x forward, y right, z up — pitched and rolled with the vehicle.
function vehicleFrame(v,base){
  const{f,r,u}=vehAxes(v),c=activeCamera,dx=c.x-v.x,dy=c.y-v.y,dz=c.z-base;
  return{f,r,u,
    at:(lx,ly,lz)=>({x:v.x+f[0]*lx+r[0]*ly+u[0]*lz,y:v.y+f[1]*lx+r[1]*ly+u[1]*lz,z:base+f[2]*lx+r[2]*ly+u[2]*lz}),
    clx:dx*f[0]+dy*f[1]+dz*f[2],cly:dx*r[0]+dy*r[1]+dz*r[2],clz:dx*u[0]+dy*u[1]+dz*u[2],free:camFree,   // free: recording a props mesh (v21.29), every face
    wn:(nx,ny,nz)=>shadeN(f[0]*nx+r[0]*ny+u[0]*nz,f[1]*nx+r[1]*ny+u[1]*nz,f[2]*nx+r[2]*ny+u[2]*nz)};
}
// (v21.12) a box tilted back by r about the line (px, z0) across the vehicle: thickness len, from t0 to t1 up the tilted axis
function tiltBox(F,px,ly,len,wid,z0,t0,t1,r,color){
  const{at,clx,cly,clz,wn}=F,cr=Math.cos(r),sr=Math.sin(r),y0=ly-wid/2,y1=ly+wid/2;
  const P=(s,t,y)=>at(px+s*cr-t*sr,y,z0+s*sr+t*cr),h=len/2;
  const C=[[-h,t0],[h,t0],[h,t1],[-h,t1]],side=(y,s)=>{const q=C.map(([a,b])=>P(a,b,y));if(s<0)q.reverse();fp(q,color,wn(0,s,0));};   // (its outline from the side, swept across)
  if(F.free||cly>y1)side(y1,1);if(F.free||cly<y0)side(y0,-1);
  for(let k=0;k<4;k++){const[a0,b0]=C[k],[a1,b1]=C[(k+1)%4],mx=(a0+a1)/2,mt=(b0+b1)/2,nx=(a0===a1?Math.sign(a0):0),nt=(b0===b1?Math.sign(b1-(t0+t1)/2):0);
    const ux=nx*cr-nt*sr,uz=nx*sr+nt*cr,cx=px+mx*cr-mt*sr,cz=z0+mx*sr+mt*cr;
    if(F.free||(clx-cx)*ux+(clz-cz)*uz>0)fp([P(a0,b0,y0),P(a1,b1,y0),P(a1,b1,y1),P(a0,b0,y1)],color,wn(ux,0,uz));}
}
function localBox(F,lx,ly,len,wid,z0,z1,color,topColor=null,tex=null,dens=0){
  const{at,clx,cly,clz,wn}=F,col=typeof color==='string'?rgbaColor(color):color,tcol=topColor?(typeof topColor==='string'?rgbaColor(topColor):topColor):col;
  const x0=lx-len/2,x1=lx+len/2,y0=ly-wid/2,y1=ly+wid/2;
  const q=(ax,ay,bx,by,ul)=>[{...at(ax,ay,z0),u:0,v:z0},{...at(bx,by,z0),u:ul,v:z0},{...at(bx,by,z1),u:ul,v:z1},{...at(ax,ay,z1),u:0,v:z1}];
  const fr=F.free;
  if(fr||clx>x1)worldPolyT(q(x1,y0,x1,y1,wid),col,wn(1,0,0),tex,0,dens,dens);
  if(fr||clx<x0)worldPolyT(q(x0,y1,x0,y0,wid),col,wn(-1,0,0),tex,0,dens,dens);
  if(fr||cly>y1)worldPolyT(q(x1,y1,x0,y1,len),col,wn(0,1,0),tex,0,dens,dens);
  if(fr||cly<y0)worldPolyT(q(x0,y0,x1,y0,len),col,wn(0,-1,0),tex,0,dens,dens);
  if(fr||clz>z1)worldPolyT([at(x0,y0,z1),at(x1,y0,z1),at(x1,y1,z1),at(x0,y1,z1)],tcol,wn(0,0,1),null,0);
  // the underside (only off the ground when recording): a shade can't be offset in a mesh, so the offset is folded into its factor
  if(fr?z0>.3:clz<=z1&&clz<z0)worldPolyT([at(x0,y0,z0),at(x1,y0,z0),at(x1,y1,z0),at(x0,y1,z0)],col,fr?shadeK(wn(0,0,-1),.6+.2/AMB):wn(0,0,-1)*.6+.2,null,0);
}
// (v21.30) a frame inside F, moved to (ox, oy) and turned by d about its up axis (a part at its own angle on a tilted thing)
function subFrame(F,ox,oy,d){
  const c=Math.cos(d),s=Math.sin(d),f=[0,1,2].map(i=>F.f[i]*c+F.r[i]*s),r=[0,1,2].map(i=>F.r[i]*c-F.f[i]*s),qx=F.clx-ox,qy=F.cly-oy;
  return{f,r,u:F.u,at:(lx,ly,lz)=>F.at(ox+lx*c-ly*s,oy+lx*s+ly*c,lz),clx:qx*c+qy*s,cly:qy*c-qx*s,clz:F.clz,free:F.free,
    wn:(nx,ny,nz)=>F.wn(nx*c-ny*s,nx*s+ny*c,nz)};
}
// ---- cabins (v18) -----------------------------------------------------------------------
// Each road vehicle's cabin, worked out once from its profile: where the glasshouse runs, the
// driver's door (front edge hinged), the seat (low in the coupe, high in the cabs) and the wheel.
// Left-hand drive: the driver sits on the left (local y < 0).
const CAB_INT='#34373a',CAB_SEAT=['#3b3633','#2d3135','#5a4636','#45403a','#3a3f47'],CAB_TRIM='#1e2123';
const CAB={},GLASS_T=[62,84,98,.68],GLASS_LIT_T=[250,226,170,.82];
function cabinOf(type){
  if(CAB[type]!==undefined)return CAB[type];
  const P=PROFILES[type],sp=TYPES[type];if(!P||!sp||isAir(type)){CAB[type]=null;return null;}
  const L=sp.length,W=sp.width,belt=P.belt,bot=P.bottom??2,pts=P.pts;
  // the cabin runs from the foot of the back glass to the foot of the windscreen: every segment that rises above the belt
  let cx0=Infinity,cx1=-Infinity,roof=0;for(let i=0;i<pts.length-1;i++){if(Math.max(pts[i][1],pts[i+1][1])>belt+.01){cx0=Math.min(cx0,pts[i][0]*L);cx1=Math.max(cx1,pts[i+1][0]*L);}}for(const[,z]of pts)roof=Math.max(roof,z);
  const zAt=x=>{for(let i=0;i<pts.length-1;i++){const x0=pts[i][0]*L,x1=pts[i+1][0]*L;if(x>=x0&&x<=x1)return pts[i][1]+(pts[i+1][1]-pts[i][1])*(x-x0)/((x1-x0)||1);}return x<pts[0][0]*L?pts[0][1]:pts[pts.length-1][1];};
  // the driver's door: between the front wheel arch and the B-pillar (a coupe's runs further back); a cab's under its glass
  const fs=P.axles[1]*L-P.wheel-2.2,rs=P.axles[0]*L+P.wheel+2.2,mid=(fs+rs)/2;
  const[d0,d1]=doorSpan(type,P,L,cx0);   // (shared with the model generator: vehicle-shapes.js)
  // (headroom for the tallest build; v21.12: lower, or reclined, where the model's rounded roof is lower: P.seat)
  const S=P.seat||{},cushion=S.cushion??1.4,recline=S.recline||0,seatZ=clamp(roof-10.6-(S.drop||0),bot+cushion,belt-2),floor=Math.max(bot+.2,Math.min(bot+1.4,seatZ-2.2));
  const hipX=type==='bus'?L*.4:type==='truck'||type==='tow'?d0+(d1-d0)*.42:d0+(d1-d0)*.38;
  const drvY=type==='bus'?-W*.3:-W*.23,hipZ=seatZ+1.1;
  const shin=clamp(Math.acos(clamp(((hipZ-floor)/.877-1.2)/4.3,0,1)),.3,1.45);   // shins steeper where the seat is higher
  return CAB[type]={L,W,belt,bot,roof,cx0,cx1,zAt,d0,d1,door:type!=='bus',seatZ,floor,hipX,hipZ,drvY,shin,cushion,recline,
    wheelX:hipX+4.7-recline*4,wheelZ:hipZ+3.1-recline,rear:type==='compact'||type==='sport'?{x:hipX-(type==='sport'?7.5:9.5)}:null,
    dash:cx1-(type==='van'||type==='bus'?3:4.5)};
}
// pieces of [x0,x1] outside [e0,e1]
const xMinus=(x0,x1,e0,e1)=>e1<=x0||e0>=x1?[[x0,x1]]:[...(e0>x0?[[x0,e0]]:[]),...(e1<x1?[[e1,x1]]:[])];
function drawProfileBody(v,P,L,W,F,body,night,cab=null){
  const hw=W/2,hn=hw*(P.taper||.8),belt=P.belt,bot=P.bottom??2,{at,clx,cly,clz,wn}=F;
  const cL=P.chamfer??1.4,cU=Math.min(1.1,hn*.12);   // bevel on body and roof edges
  const mR=wn(0,1,0),mL=wn(0,-1,0),mUp=wn(0,0,1),lit=night&&P.litGlass;
  const see=!!cab&&cab.inside;   // see-through glass with the cabin behind it (near road vehicles)
  const glass=(pts,mul)=>{if(lit)emitLevel=200;const m=matLevel;matLevel=1;fp(pts,see?(lit?GLASS_LIT_T:GLASS_T):(lit?GLASS_LIT:GLASS),mul,.5);matLevel=m;emitLevel=0;};
  const ds=cab&&cab.ang>0?-1:0,dx0=cab?cab.d0:0,dx1=cab?cab.d1:0;   // the open door's side (the driver's, left) and its span
  const pts=P.pts,n=pts.length;
  for(let i=0;i<n-1;i++){
    const x0=pts[i][0]*L,z0=pts[i][1],x1=pts[i+1][0]*L,z1=pts[i+1][1];
    const cabin=Math.max(z0,z1)>belt+.01,bed=P.bed&&P.bed.includes(i),flat=Math.abs(x1-x0)>.01;
    const lerpZ=(za,zb,x)=>za+(zb-za)*(x-x0)/((x1-x0)||1);
    for(const s of[-1,1]){
      const m=s>0?mR:mL,out=s*cly>hw,cut=s===ds;   // (an open door leaves its opening)
      if(flat&&(out||bed)){
        const t0=cabin?Math.min(z0,belt):(bed?z0:z0-cL),t1=cabin?Math.min(z1,belt):(bed?z1:z1-cL);
        for(const[a,b]of cut?xMinus(x0,x1,dx0,dx1):[[x0,x1]])fp([at(a,s*hw,bot),at(b,s*hw,bot),at(b,s*hw,lerpZ(t0,t1,b)),at(a,s*hw,lerpZ(t0,t1,a))],body,out?m:m*.6);
        if(cut&&dx1>x0&&dx0<x1){const a=Math.max(x0,dx0),b=Math.min(x1,dx1);fp([at(a,s*hw,bot),at(b,s*hw,bot),at(b,s*hw,bot+1.5),at(a,s*hw,bot+1.5)],body,m);}   // the sill
      }
      if(flat&&!cabin&&!bed&&(s*cly-hw)+(clz-Math.max(z0,z1)+cL)>0)
        fp([at(x0,s*hw,z0-cL),at(x1,s*hw,z1-cL),at(x1,s*(hw-cL),z1),at(x0,s*(hw-cL),z0)],body,wn(0,s*.7,.7));
      if(cabin&&flat){
        const u0=Math.max(belt,z0-cU),u1=Math.max(belt,z1-cU),win=P.side.includes(i);
        const g0=belt+(P.gb??.6),g1=Math.min(z0,z1)-Math.max(P.gt??1.2,cU+.3),gx0=x0+.8,gx1=x1-.8,hasG=win&&g1>g0;
        const near=s*cly>hn,yy=s*hn,yi=s*(hn-.3);
        // the glasshouse side as a frame round its window: sill rail, roof rail, the pillars at each end
        const frame=(y,col,mul)=>{for(const[a,b]of cut?xMinus(x0,x1,dx0,dx1):[[x0,x1]]){
          if(!hasG){fp([at(a,y,belt),at(b,y,belt),at(b,y,lerpZ(u0,u1,b)),at(a,y,lerpZ(u0,u1,a))],col,mul);continue;}
          fp([at(a,y,belt),at(b,y,belt),at(b,y,g0),at(a,y,g0)],col,mul);
          fp([at(a,y,g1),at(b,y,g1),at(b,y,lerpZ(u0,u1,b)),at(a,y,lerpZ(u0,u1,a))],col,mul);
          if(a<gx0)fp([at(a,y,g0),at(Math.min(b,gx0),y,g0),at(Math.min(b,gx0),y,g1),at(a,y,g1)],col,mul);
          if(b>gx1)fp([at(Math.max(a,gx1),y,g0),at(b,y,g0),at(b,y,g1),at(Math.max(a,gx1),y,g1)],col,mul);
          const ga=Math.max(a,gx0),gb=Math.min(b,gx1);if(gb>ga)glass([at(ga,s*(hn+.05),g0),at(gb,s*(hn+.05),g0),at(gb,s*(hn+.05),g1),at(ga,s*(hn+.05),g1)],mul*1.05);
        }};
        if(near)frame(yy,body,m);
        else if(see&&s*cly<-hn)frame(yi,CAB_INT,m*.7);   // the far side, seen from inside through the near glass
        if((s*cly-hn)+(clz-Math.max(z0,z1)+cU)>0)fp([at(x0,s*hn,u0),at(x1,s*hn,u1),at(x1,s*(hn-cU),z1),at(x0,s*(hn-cU),z0)],body,wn(0,s*.7,.7));
        if(hn<hw&&clz>belt)for(const[a,b]of cut?xMinus(x0,x1,dx0,dx1):[[x0,x1]])fp([at(a,s*hn,belt),at(b,s*hn,belt),at(b,s*hw,belt),at(a,s*hw,belt)],body,mUp);
      }
    }
    if(bed){fp([at(x0,-hw+1,7.5),at(x1,-hw+1,7.5),at(x1,hw-1,7.5),at(x0,hw-1,7.5)],TRIM,mUp);continue;}
    const tx=x1-x0,tz=z1-z0,tl=Math.hypot(tx,tz)||1,nxl=-tz/tl,nzl=tx/tl;
    if(nxl*(clx-x0)+nzl*(clz-z0)>0){
      const wd=cabin?hn-cU:hw-cL,quad=[at(x0,-wd,z0),at(x1,-wd,z1),at(x1,wd,z1),at(x0,wd,z0)];
      if(P.glass.includes(i)){
        if(see){   // windscreen or back light in its frame: the pillars either side, see-through between
          const pw=1.7;fp([at(x0,-wd,z0),at(x1,-wd,z1),at(x1,-wd+pw,z1),at(x0,-wd+pw,z0)],body,wn(nxl,0,nzl));fp([at(x0,wd-pw,z0),at(x1,wd-pw,z1),at(x1,wd,z1),at(x0,wd,z0)],body,wn(nxl,0,nzl));
          glass([at(x0,-wd+pw,z0),at(x1,-wd+pw,z1),at(x1,wd-pw,z1),at(x0,wd-pw,z0)],wn(nxl,0,nzl)*1.1);
        }else glass(quad,wn(nxl,0,nzl)*1.1);
      }else fp(quad,body,wn(nxl,0,nzl));
    }else if(see&&cabin&&!P.glass.includes(i)&&Math.abs(nzl)>.6){   // the headliner, seen up through a window
      const wd=hn-cU;fp([at(x0,-wd,z0-.6),at(x1,-wd,z1-.6),at(x1,wd,z1-.6),at(x0,wd,z0-.6)],'#9c9a94',.7);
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
  if(see)drawCabin(v,P,F,cab,body,hn,night);
  if(cab&&cab.ang>0)drawOpenDoor(P,F,cab,body,hw,hn,cU);
  return Object.assign(F,{mR,mL});
}
// The inside: floor, door cards, the dash, seats (and a rear bench), the steering wheel.
function drawCabin(v,P,F,c,body,hn,night){
  const{at,clz}=F,iw=hn-.6,trim=c.W/2-1.1,sc=CAB_SEAT[(v.id>>>0)%CAB_SEAT.length];
  fp([at(c.cx0,-iw,c.floor),at(c.cx1,-iw,c.floor),at(c.cx1,iw,c.floor),at(c.cx0,iw,c.floor)],'#26292b',F.wn(0,0,1)*.8);
  for(const s of[-1,1])fp([at(c.cx0,s*trim,c.floor),at(c.cx1,s*trim,c.floor),at(c.cx1,s*trim,c.belt),at(c.cx0,s*trim,c.belt)],CAB_INT,F.wn(0,-s,0)*.8);
  localBox(F,c.dash,0,5,iw*2,c.belt-4.2,c.belt+.5,'#2a2d30','#222527');
  const r=c.recline,seat=(x,y,w,back)=>{localBox(F,x,y,5.2,w,c.seatZ-c.cushion,c.seatZ+.6,sc,shade(sc,1.1));if(back){if(r){tiltBox(F,x-3.1,y,1.6,w*.92,c.seatZ+.6,0,7.4,r,sc);tiltBox(F,x-3.1,y,1.3,w*.55,c.seatZ+.6,7.8,9.8,r,sc);}else{localBox(F,x-3.1,y,1.6,w*.92,c.seatZ+.6,c.seatZ+8,sc);localBox(F,x-3.2,y,1.3,w*.55,c.seatZ+8.4,c.seatZ+10.4,sc);}}};
  if(c.L<70){seat(c.hipX,c.drvY,5.2,true);seat(c.hipX,-c.drvY,5.2,true);}else seat(c.hipX,c.drvY,5.6,true);
  if(c.rear)localBox(F,c.rear.x,0,4.6,iw*1.8,c.seatZ-1,c.seatZ+.8,sc),localBox(F,c.rear.x-2.8,0,1.6,iw*1.8,c.seatZ+.8,c.seatZ+7.5,sc);
  // the wheel: a ring on a tilted column, rim toward the driver
  const C={x:c.wheelX,y:c.drvY,z:c.wheelZ},R=1.85,ex=.38,ez=.92,ring=[];
  for(let k=0;k<=9;k++){const t=k/9*Math.PI*2;ring.push(at(C.x+Math.sin(t)*R*ex,C.y+Math.cos(t)*R,C.z+Math.sin(t)*R*ez));}
  for(let k=0;k<9;k++)prismW(ring[k],ring[k+1],.32,.32,4,F.f,CAB_TRIM);
  prismW(at(C.x,C.y,C.z),at(C.x+3.4,C.y,C.z-1.5),.45,.45,6,F.r,CAB_TRIM);
  prismW(at(C.x-.4,C.y-R*.9,C.z),at(C.x-.4,C.y+R*.9,C.z),.18,.18,4,F.f,CAB_TRIM);
}
// The driver's door swung out on its front hinge by cab.ang: outer skin and window frame, the
// glass, and the trim panel inside.
function drawOpenDoor(P,F,c,body,hw,hn,cU){
  const s=-1,ang=c.ang,ca=Math.cos(ang),sa=Math.sin(ang),hx=c.d1,hy=s*hw;
  const R=(x,y,z)=>{const rx=x-hx,ry=y-hy;return F.at(hx+rx*ca+s*ry*sa,hy+(-s*rx*sa)+ry*ca,z);};   // (rotate about the hinge, the rear edge swinging out)
  const bot=c.bot+1.5,belt=c.belt,g0=belt+(P.gb??.6),x0=c.d0,x1=c.d1,top=x=>Math.max(belt+1,Math.min(c.zAt(x),c.roof)-Math.max(P.gt??1.2,cU+.3));
  const mOut=F.wn(sa,s*ca,0),mIn=F.wn(-sa,-s*ca,0);   // the outward normal (0,s) turned with the door
  for(const[y,col,m]of[[hy,body,mOut],[hy-s*1.1,CAB_INT,mIn]]){
    fp([R(x0,y,bot),R(x1,y,bot),R(x1,y,belt),R(x0,y,belt)],col,m);
    const yu=y-s*(hw-hn),n=4,xs=[];for(let k=0;k<=n;k++)xs.push(x0+(x1-x0)*k/n);
    for(let k=0;k<n;k++){const a=xs[k],b=xs[k+1];fp([R(a,yu,belt),R(b,yu,belt),R(b,yu,g0),R(a,yu,g0)],col,m);
      fp([R(a,yu,top(a)),R(b,yu,top(b)),R(b,yu,top(b)+1.2),R(a,yu,top(a)+1.2)],col,m);}
    fp([R(x0,yu,g0),R(x0+.9,yu,g0),R(x0+.9,yu,top(x0)+1.2),R(x0,yu,top(x0)+1.2)],col,m);
  }
  const yu=hy-s*(hw-hn)-s*.5,n=4;
  for(let k=0;k<n;k++){const a=x0+.9+(x1-x0-.9)*k/n,b=x0+.9+(x1-x0-.9)*(k+1)/n;const m0=matLevel;matLevel=1;fp([R(a,yu,g0),R(b,yu,g0),R(b,yu,top(b)),R(a,yu,top(a))],GLASS_T,mOut,.5);matLevel=m0;}
  fp([R(x0+1.5,hy+s*.2,belt-3.2),R(x0+4,hy+s*.2,belt-3.2),R(x0+4,hy+s*.2,belt-2.4),R(x0+1.5,hy+s*.2,belt-2.4)],CAB_TRIM,mOut,.8);   // the handle
}
// ---- who's at the wheel, and getting in and out (v18) -----------------------------------------
// Everyone in a road vehicle sits in it, seen through the glass: you, other players, and a driver
// for the traffic. Getting in, you walk to the driver's door, it swings open, you drop into the
// seat and it shuts; getting out is the same backwards. All of it is drawn here: the sim still
// puts you in (or out) at once, so nothing about driving waits on it.
const BOARD=new Map(),BOARD_T={in:1.15,out:1.0};
let boardClock=0;const nowS=()=>boardClock;   // (game time: advanced by the frame loop, so a stepped frame steps it too)
const NPC_JACKETS=['#e8e4da','#8fb3d0','#b23b3b','#e0c060','#4f7f5a','#f3f1ea','#6c7fa8','#c47a3a','#3a3f47','#9a5a8a','#d8c8a8','#5a8a9a'],NPC_SKIN=['#c99a76','#8d5f3f','#e7c28a','#6b4430','#d9a982'],NPC_HAIR=['#29231f','#4a3424','#1c1c1e','#7a6a58','#b9b2a6'];
function npcLook(v){
  if(v._npc)return v._npc;const h=k=>hash3(v.id|0,k,557);
  return v._npc={hero:true,shirt:NPC_JACKETS[Math.floor(h(1)*NPC_JACKETS.length)],skin:NPC_SKIN[Math.floor(h(2)*NPC_SKIN.length)],hair:NPC_HAIR[Math.floor(h(3)*NPC_HAIR.length)],scale:.97+h(4)*.08,build:.95+h(5)*.12,ri:(v.id|0)*31};
}
// a traffic car has its driver; a parked one, or one somebody has just left, doesn't
function npcDriven(v){
  if(isAir(v.type)||v.towed||v.left)return false;
  if(v.ai)return true;
  if(v.dormant)return false;
  if(Math.abs(v.speed||0)>3)v.moved=true;
  return !!v.moved||!!v.occupied;
}
function carFrame(v){const fresh=v.z!==undefined||isAir(v.type);return vehicleFrame(fresh?v:{x:v.x,y:v.y,a:v.a},fresh?vehBaseRaw(v):groundZ(v.x,v.y));}
// a figure posed at local (lx,ly) of the car, standing (sit 0) or seated (sit 1), facing a
function poseFigure(look,F,c,lx,ly,sit,a,speed=0,phase=0){
  const sc=look.scale||1.02,hip=9.4*.86*sc,P0=F.at(lx,ly,0),Ps=F.at(lx,ly,c.hipZ);
  return{player:look.player,pants:look.pants,shoe:look.shoe,sleeve:look.sleeve,longHair:look.longHair,shirt:look.shirt,skin:look.skin,hair:look.hair,scale:look.scale,build:look.build,ri:look.ri,recline:c.recline||0,x:P0.x+(Ps.x-P0.x)*sit,y:P0.y+(Ps.y-P0.y)*sit,z:P0.z+(Ps.z-hip-P0.z)*sit,a,sit,shin:c.shin,speed,phase,panic:0,down:0,hero:true};
}
const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
function boardAnim(who,kind,v,from){
  const c=v&&cabinOf(v.type);if(!c||!c.door)return;
  if(kind==='out')v.left=true;else v.left=false;
  BOARD.set(who,{kind,v,t0:nowS(),from});
}
function doorAngleOf(v){
  let ang=0;
  for(const B of BOARD.values()){if(B.v!==v)continue;const t=nowS()-B.t0,open=1.15;
    const k=B.kind==='in'?ease((t-.12)/.3)*(1-ease((t-.78)/.32)):ease(t/.25)*(1-ease((t-.62)/.33));ang=Math.max(ang,open*k);}
  return ang;
}
// the figure partway in or out: walking to (or from) the door, then lowering into (or rising out of) the seat
function drawBoarding(who,B,c0){
  const t=nowS()-B.t0,v=B.v,c=cabinOf(v.type),T=BOARD_T[B.kind];
  if(t>T||!c){BOARD.delete(who);return;}
  const F=carFrame(v),dl=c.d0+(c.d1-c.d0)*.35,doorL={x:dl,y:-(c.W/2+7)},seatL={x:c.hipX,y:c.drvY},ca=Math.cos(v.a),sa=Math.sin(v.a);
  const toLocal=(x,y)=>{const dx=x-v.x,dy=y-v.y;return{x:dx*F.f[0]+dy*F.f[1],y:dx*F.r[0]+dy*F.r[1]};};
  const look=who.hero?who:npcLook(v);
  let lx,ly,sit,a,speed=0,ph=0;
  if(B.kind==='in'){
    const from=B.from?toLocal(B.from.x,B.from.y):doorL,w=ease(t/.4),k=ease((t-.4)/.45);
    if(t<.4){lx=from.x+(doorL.x-from.x)*w;ly=from.y+(doorL.y-from.y)*w;sit=0;speed=Math.hypot(doorL.x-from.x,doorL.y-from.y)>4?48:0;ph=t*strideRate(48);
      const fx=doorL.x-from.x,fy=doorL.y-from.y;a=Math.hypot(fx,fy)>2?Math.atan2(fx*F.f[1]+fy*F.r[1],fx*F.f[0]+fy*F.r[0]):v.a;}
    else{lx=doorL.x+(seatL.x-doorL.x)*k;ly=doorL.y+(seatL.y-doorL.y)*k;sit=k;a=v.a;}
  }else{
    const k=ease((t-.12)/.42),w=ease((t-.55)/.4),to=toLocal(who.x,who.y);
    if(t<.55){lx=seatL.x+(doorL.x-seatL.x)*k;ly=seatL.y+(doorL.y-seatL.y)*k;sit=1-k;a=v.a;}
    else{lx=doorL.x+(to.x-doorL.x)*w;ly=doorL.y+(to.y-doorL.y)*w;sit=0;const fx=to.x-doorL.x,fy=to.y-doorL.y;speed=Math.hypot(fx,fy)>4?48:0;ph=t*strideRate(48);
      a=Math.hypot(fx,fy)>2?Math.atan2(fx*F.f[1]+fy*F.r[1],fx*F.f[0]+fy*F.r[0]):(who.a??v.a);}
  }
  drawPerson(poseFigure(look,F,c,lx,ly,sit,a,speed,ph),2);
}
const boardingOf=(who,kind)=>{const B=BOARD.get(who);return B&&(!kind||B.kind===kind)?B:null;};
// lamps are lit only on a vehicle someone is driving (the same test as its headlight pool); a parked one stays dark
const lampsOn=v=>!!(v.ai||v.occupied||v.predicted||v===currentVehicle||Math.abs(v.speed)>3);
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
  vehicleLights(F.at,L/2+.5,-L/2-.5,W,6,9,6,9,night&&lampsOn(v));
}
function drawPlane(v,night){
  // Cessna-sized: 8.3 m long, 11 m wingspan
  const z=groundZ(v.x,v.y)+v.alt,body=rgbaColor(v.color),F=vehicleFrame(v,z),B=drawProfileBody(v,PROFILES.plane,83,11,F,body,night),at=F.at;
  localBox(F,5,0,22,110,8.5,10.2,'#d8dfe0');
  localBox(F,5,-46,22.4,8,8.4,10.3,'#c0473b');localBox(F,5,46,22.4,8,8.4,10.3,'#c0473b');
  localBox(F,-36,0,9,36,11,12,'#d0d8d8');
  fp([at(-41.5,0,12),at(-30,0,12.5),at(-36,0,29),at(-42,0,29)],body,F.cly>0?B.mR:B.mL);
  emitLevel=night?255:0;
  localBox(F,6,-55.5,3,2,8,10.5,night?'#ff4a3a':'#a84a3e');localBox(F,6,55.5,3,2,8,10.5,night?'#4aff7a':'#4a8a5a');
  emitLevel=0;
  localBox(F,42.5,0,3,4,9,13,'#30383b');
  if(v===currentVehicle||Math.abs(v.speed)>2){
    const disc=[];for(let k=0;k<20;k++){const a=k/20*Math.PI*2;disc.push(at(44.3,Math.cos(a)*9.5,11+Math.sin(a)*9.5));}
    deferredTrans.push(()=>fp(disc,'rgba(40,44,46,.28)'));
  }else{
    fp([at(44.3,-9.5,10.4),at(44.3,9.5,10.4),at(44.3,9.5,11.6),at(44.3,-9.5,11.6)],TRIM);
    fp([at(44.3,-.6,1.5),at(44.3,.6,1.5),at(44.3,.6,20.5),at(44.3,-.6,20.5)],TRIM);
  }
  if(planeHeight(v)<25)for(const[lx,ly]of[[25,0],[-2,-12],[-2,12]]){localBox(F,lx,ly,1.2,1.2,2,5,'#4a5054');localBox(F,lx,ly,4,1.8,0,3.2,'#181c1e');}
}
// The helicopter you can fly: the police helicopter's airframe in civilian paint, rotor turning
// while it's running.
function drawCivHeli(v,night){
  const run=v===currentVehicle||v.pilotless||(v.throttle||0)>0||planeHeight(v)>2||Math.abs(v.speed)>2;
  drawHeli({x:v.x,y:v.y,z:groundZ(v.x,v.y)+(v.alt||0),a:v.a,pitch:v.pitch||0,roll:v.roll||0,rot:run?elapsed*31:(v.id%7)*.45,seen:false},night,rgbaColor(dentCol(v)),'#e8ecef',false);
}
// Business jet: 15 m long, 13.5 m swept wing, two engines on the tail, T-tail.
function drawJet(v,night){
  const z=groundZ(v.x,v.y)+(v.alt||0),body=rgbaColor(dentCol(v)),F=vehicleFrame(v,z),at=F.at;
  const dark=v.color==='#2b343b',stripe=dark?'#c9a54a':'#2f5d8a',low=planeHeight(v)<25;
  drawProfileBody(v,PROFILES.jet,150,19,F,body,night);
  // cabin windows along both sides
  for(const sd of[-1,1])for(let k=0;k<6;k++)localBox(F,30-k*12,sd*9.4,5,.6,16.5,19.5,GLASS);
  for(const sd of[-1,1])localBox(F,-10,sd*9.6,110,.5,11.5,12.8,stripe);
  // swept wings (top and underside), winglets
  const wing=(zz,col)=>{for(const sd of[-1,1])fp([at(14,sd*8,zz),at(-16,sd*8,zz),at(-40,sd*66,zz+3),at(-28,sd*66,zz+3)],col,F.wn(0,0,zz>9?1:-1));};
  wing(9.6,body);wing(8.4,shade(v.color,.78));
  for(const sd of[-1,1])fp([at(-28,sd*66,12),at(-40,sd*66,12),at(-46,sd*67,24),at(-40,sd*67,24)],body,F.cly*sd>0?1:.8);
  // engines on the tail, on pylons
  for(const sd of[-1,1]){localBox(F,-46,sd*11.5,10,4,18,21,shade(v.color,.8));prismW(at(-31,sd*17,22),at(-61,sd*17,22),5.2,4.4,10,F.u,'#c9cdcf',null,0,true);fp([at(-30.5,sd*17,26.6),at(-30.5,sd*17,17.4),at(-30.4,sd*17+.1,22)],'#2a2f31');}
  // T-tail: fin and the tailplane on top
  fp([at(-52,0,22),at(-73,0,24),at(-82,0,50),at(-70,0,50)],body,F.cly>0?1:.8);
  fp([at(-52,.1,22),at(-73,.1,24),at(-82,.1,50),at(-70,.1,50)],stripe,F.cly>0?.9:.7);
  for(const sd of[-1,1])fp([at(-70,0,49.5),at(-82,0,49.5),at(-90,sd*25,50.5),at(-82,sd*25,50.5)],body,F.wn(0,0,1));
  emitLevel=night?255:0;
  localBox(F,-40,-67.5,3,1.5,22,24,night?'#ff4a3a':'#a84a3e');localBox(F,-40,67.5,3,1.5,22,24,night?'#4aff7a':'#4a8a5a');
  if(night&&(elapsed*1.1)%1<.1)localBox(F,-83,0,2,2,50,52,'#ffffff');
  emitLevel=0;
  if(low){   // landing gear down near the ground
    for(const[lx,ly]of[[52,0],[-18,-12],[-18,12]]){localBox(F,lx,ly,1.4,1.4,3,10,'#4a5054');localBox(F,lx,ly,5,ly?3:2.4,0,4,'#181c1e');}
  }
}
// The Meridian Interceptor (v20.2): the experimental warp-drive test aircraft. A flat graphite
// lifting body with a bubble canopy, a cropped delta with glowing leading edges, canards, twin
// canted fins, two warp nacelles and the drive's ring round the tail, its field lit by the lever.
// At speed the nacelles trail a plasma wake.
const XP_GLOW = '#38e8ff';
function drawInterceptor(v, night) {
  const z = groundZ(v.x, v.y) + (v.alt || 0), body = rgbaColor(dentCol(v)), F = vehicleFrame(v, z), at = F.at, low = planeHeight(v) < 25;
  const thr = v.thr || 0, sp = Math.abs(v.speed || 0), pulse = .5 + .5 * Math.sin(elapsed * (6 + 18 * thr)), panel = '#2c343c', glow = XP_GLOW;
  const S = F.u, seg = (x0, x1, r0, r1, col, cap = false) => prismW(at(x0, 0, 15), at(x1, 0, 15), r0, r1, 10, S, col, null, 0, cap, 1.45);
  // the lifting body, nose to tail, wider than it is deep
  seg(86, 60, .7, 5.6, body); seg(60, 24, 5.6, 8.6, body); seg(24, -40, 8.6, 9.2, body); seg(-40, -74, 9.2, 6.4, panel, true);
  ellipsoidW(at(36, 0, 20.4), F.f, F.r, 17, 5.6, 4.6, 12, 4, '#123a4a', 0, Math.PI / 2);   // the canopy
  ellipsoidW(at(44, 0, 22.8), F.f, F.r, 5, 2.2, 1.2, 8, 2, '#5fb8d0', 0, Math.PI / 2);     // its glint
  // the delta: top and underside, the leading edges lit
  for (const sd of [-1, 1]) {
    fp([at(26, sd * 8, 14.6), at(-60, sd * 9, 13.6), at(-70, sd * 46, 11.8), at(-52, sd * 46, 11.8)], body, F.wn(0, 0, 1));
    fp([at(26, sd * 8, 13.2), at(-60, sd * 9, 12.2), at(-70, sd * 46, 10.6), at(-52, sd * 46, 10.6)], shade(v.color, .7), F.wn(0, 0, -1));
    emitLevel = 170 + 85 * thr; fp([at(26, sd * 8, 14.75), at(-52, sd * 46, 11.95), at(-54.5, sd * 45.2, 11.95), at(23, sd * 8.2, 14.75)], glow, 1); emitLevel = 0;
    fp([at(-52, sd * 46, 11.8), at(-70, sd * 46, 11.8), at(-72, sd * 47.5, 20), at(-60, sd * 47.5, 20)], panel, F.cly * sd > 0 ? 1 : .8);   // the tip fences
    fp([at(60, sd * 6, 16.4), at(46, sd * 6, 16.4), at(42, sd * 19, 17.6), at(49, sd * 19, 17.6)], body, F.wn(0, 0, 1));                // canards
    fp([at(-46, sd * 6.5, 21), at(-72, sd * 6.5, 21), at(-80, sd * 17, 41), at(-67, sd * 17, 41)], body, F.cly * sd > 0 ? 1 : .82);        // twin canted fins
    emitLevel = 200; fp([at(-67, sd * 17, 41), at(-80, sd * 17, 41), at(-80.5, sd * 17.2, 42.2), at(-67.5, sd * 17.2, 42.2)], glow, 1); emitLevel = 0;
    // a warp nacelle under each wing root: dark intake, body, the exhaust ring lit by the lever
    prismW(at(-6, sd * 15, 10.5), at(-78, sd * 15, 10.5), 5.2, 6.2, 10, S, panel, null, 0, false);
    prismW(at(-2, sd * 15, 10.5), at(-6, sd * 15, 10.5), 4.2, 5.2, 10, S, '#0c0f12', null, 0, true);
    emitLevel = 140 + 115 * thr; prismW(at(-78, sd * 15, 10.5), at(-80.5, sd * 15, 10.5), 6.2, 5.2, 12, S, glow, null, 0, true); emitLevel = 0;
    emitLevel = night ? 255 : 160; localBox(F, -10, sd * 12.9, 92, .35, 15, 16.2, glow); emitLevel = 0;   // the flank stripe
  }
  // the drive: a ring round the tail on four struts, its field pulsing faster as the lever comes up
  { const cx = -88, R = 20, n = 24, P = k => { const a = k / n * Math.PI * 2; return at(cx, Math.cos(a) * R, 19 + Math.sin(a) * R * .8); };
    const open = planeHeight(v) >= W.AIR_SPEC.interceptor.low.h ? 1 : .55;   // (furled below 200 m: dimmer)
    emitLevel = Math.round((90 + 165 * (.35 + .65 * thr) * (.75 + .25 * pulse)) * open); const rc = thr > .02 ? glow : '#5ab8c8';
    for (let k = 0; k < n; k++) prismW(P(k), P(k + 1), 1.35, 1.35, 6, F.f, rc);
    emitLevel = 0;
    for (const sd of [-1, 1]) { prismW(at(-78, sd * 15, 12), P(sd > 0 ? n * .9 : n * .6), .8, .8, 5, F.f, panel); prismW(at(-78, sd * 15, 13), P(sd > 0 ? n * .1 : n * .4), .8, .8, 5, F.f, panel); }   // struts back from the nacelles
    emitLevel = Math.round(60 + 140 * thr * (.7 + .3 * pulse)); fp([P(0), P(n / 4), P(n / 2), P(3 * n / 4)].map(q => q), `rgba(120,240,255,${(.08 + .14 * thr).toFixed(3)})`, 1); emitLevel = 0; }   // the field across it
  // nav lights and a strobe
  emitLevel = night ? 255 : 0;
  localBox(F, -61, -46.5, 3, 1.4, 11.5, 13, night ? '#ff4a3a' : '#a84a3e'); localBox(F, -61, 46.5, 3, 1.4, 11.5, 13, night ? '#4aff7a' : '#4a8a5a');
  if (night && (elapsed * 1.3) % 1 < .08) localBox(F, -74, 0, 2, 2, 22, 24, '#ffffff');
  emitLevel = 0;
  if (low) for (const [lx, ly] of [[52, 0], [-26, -15], [-26, 15]]) { localBox(F, lx, ly, 1.4, 1.4, 3, 9, '#4a5054'); localBox(F, lx, ly, 4.5, ly ? 3 : 2.4, 0, 4, '#181c1e'); }
  // the plasma wake: two blades of light behind the nacelles, longer the faster it goes
  if (sp > 1200) {
    const L = Math.min(520, 40 + sp * .024), a0 = Math.min(.55, (sp - 1200) / 9000 + .12), col = `rgba(80,232,255,${a0.toFixed(3)})`, col2 = `rgba(200,250,255,${(a0 * .8).toFixed(3)})`;
    emitLevel = 255;
    for (const sd of [-1, 1]) {
      fp([at(-80, sd * 15 - 4.4, 10.5), at(-80, sd * 15 + 4.4, 10.5), at(-80 - L, sd * 15 + .4, 10.5), at(-80 - L, sd * 15 - .4, 10.5)], col, 1);
      fp([at(-80, sd * 15, 6.1), at(-80, sd * 15, 14.9), at(-80 - L, sd * 15, 10.9), at(-80 - L, sd * 15, 10.1)], col, 1);
      fp([at(-80, sd * 15 - 1.4, 10.5), at(-80, sd * 15 + 1.4, 10.5), at(-80 - L * .45, sd * 15 + .2, 10.5), at(-80 - L * .45, sd * 15 - .2, 10.5)], col2, 1);
    }
    emitLevel = 0;
  }
}
// A parachute over someone coming down: a striped canopy and its lines to the harness.
function drawChute(x,y,z,a){
  const F=vehicleFrame({x,y,a,pitch:0,roll:0},z),at=F.at,R=34,top=z+0,n=8,cols=['#d9472f','#f2efe6'];
  const arc=k=>{const t=(k/n-.5)*2.2;return[Math.sin(t)*R,62+Math.cos(t)*R*.55];};
  for(let k=0;k<n;k++){const[a0,h0]=arc(k),[a1,h1]=arc(k+1);fp([at(22,a0,h0-3),at(22,a1,h1-3),at(0,a1,h1+2),at(0,a0,h0+2)],cols[k&1],.95-.25*Math.abs(k/n-.5));fp([at(0,a0,h0+2),at(0,a1,h1+2),at(-22,a1,h1-3),at(-22,a0,h0-3)],cols[k&1],.85-.25*Math.abs(k/n-.5));}
  for(const k of[0,n])for(const lx of[20,-20]){const[ay,ah]=arc(k);prismW(at(lx,ay,ah),at(0,0,top-z+16),.18,.18,3,F.u,'#3a3f42');}
}
function drawTowTruck(v,F,L,W,night){
  const body=rgbaColor(dentCol(v));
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
  vehicleLights(at,L/2+.45,-L/2-.45,W,6.5,10,7,10,night&&lampsOn(v));
  for(const s of[-1,1])localBox(F,L*.34,s*(W/2+1.1),1.3,1.9,17,18.6,body);
  for(const lx of PROFILES.tow.axles)for(const s of[-1,1])drawWheel(F,lx*L,s,W/2,4.6,4);
}
// ---- (v21.8) loaded vehicle models --------------------------------------------------------------
// public/models/index.json names a .glb per vehicle type (dev-tools/make-models.mjs writes them). A type
// with a loaded model is drawn from it when near; everything else (a type without a file, a file that
// failed, the far shape, aircraft, the driver and cabin) stays on the drawing below. __pm.models = false
// turns the models off for comparison.
const MODELS={},MODEL_NOTES=[];let modelsOn=true,doorHold=0,farModels=true;   // doorHold: __pm.door, holds every model's driver's door at that angle (for review shots); farModels: __pm.farModels
const MODEL_MAT={paint:2,hub:4,metal:4,glass:1};
// (v21.10) a primitive that names one of the game's materials (index: textures.js) samples it; an unknown name is noted
function modelTextures(type,data){for(const pt of data.parts)for(const pr of pt.prims){pr.tex=pr.texture?T[pr.texture]||null:null;if(pr.texture&&!pr.tex)MODEL_NOTES.push(type+': no material '+pr.texture+', drawn untextured');}return data;}
function loadModels(){
  return fetch('/models/index.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(ix=>{
    if(!ix||!ix.vehicles)return;
    return Promise.all(Object.entries(ix.vehicles).map(([type,e])=>{
      const sp=TYPES[type];if(!sp||!e||!e.file)return null;
      return fetch('/models/'+e.file).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.arrayBuffer();}).then(buf=>{
        const data=modelTextures(type,readModel(buf,{scale:e.length?sp.length/(e.length*10):1}));
        for(const n of data.notes)MODEL_NOTES.push(type+': '+n);
        MODELS[type]={data,cabin:e.cabin||null,gpu:GLR&&!gfxLost?GLR.modelCreate(data):null,far:null};
        // (v21.9) the same body at lower detail for distant vehicles; without it the full model is drawn at every distance
        if(e.far&&e.far.file)return fetch('/models/'+e.far.file).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.arrayBuffer();}).then(fb=>{
          const fd=modelTextures(type,readModel(fb,{scale:e.length?sp.length/(e.length*10):1}));
          MODELS[type].far={data:fd,from:(+e.far.from||40)*10,gpu:GLR&&!gfxLost?GLR.modelCreate(fd):null};
        }).catch(err=>{MODEL_NOTES.push(type+' (far): '+err.message);console.warn('[models] '+type+' far model not loaded: '+err.message);});
      }).catch(err=>{MODEL_NOTES.push(type+': '+err.message);console.warn('[models] '+type+' not loaded: '+err.message);});
    }));
  }).catch(err=>console.warn('[models] no index: '+err.message));
}
function modelsGPU(){for(const t in MODELS){const M=MODELS[t];M.gpu=GLR.modelCreate(M.data);if(M.far)M.far.gpu=GLR.modelCreate(M.far.data);}}   // (after a graphics reset)
// ---- (v21.28) people from model files ------------------------------------------------------------
// public/models/people.json names each body's file and far file (dev-tools/make-people.mjs writes them). A person
// is posed by people.js from the same formulas as the built-in drawing (drawPed, drawHero), which stays as the
// fallback until the files are in; __pm.peopleModels = false turns the files off for comparison. What a person
// wears comes from their seed (outfitOf): a fitted top, a hoodie or a long coat; trousers, a skirt or a dress;
// cropped, short, long or tied-back hair; a hoodie's hood goes up in the rain, where others may carry an umbrella.
const PEOPLE={},PEOPLE_NOTES=[];let peopleOn=true;
const REST={ped:restJoints('ped'),hero:restJoints('hero')};
function loadPeople(){
  const get=f=>fetch('/models/'+f).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.arrayBuffer();}).then(b=>readPerson(b,{bones:BONES,slots:SLOTS}));
  return fetch('/models/people.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(ix=>{
    if(!ix||!ix.people)return;
    return Promise.all(Object.entries(ix.people).map(([name,e])=>Promise.all([get(e.file),e.far&&e.far.file?get(e.far.file).catch(err=>{PEOPLE_NOTES.push(name+' (far): '+err.message);return null;}):null]).then(([d,fd])=>{
      for(const n of d.notes)PEOPLE_NOTES.push(name+': '+n);
      const up=x=>x&&GLR&&!gfxLost?GLR.personCreate(x):null;
      PEOPLE[name]={data:d,rig:e.rig==='hero'?'hero':'ped',gpu:up(d),far:fd?{data:fd,from:(+e.far.from||36)*10,gpu:up(fd)}:null};
    }).catch(err=>{PEOPLE_NOTES.push(name+': '+err.message);console.warn('[people] '+name+' not loaded: '+err.message);})));
  }).catch(err=>console.warn('[people] no index: '+err.message));
}
function peopleGPU(){for(const n in PEOPLE){const M=PEOPLE[n];M.gpu=GLR.personCreate(M.data);if(M.far)M.far.gpu=GLR.personCreate(M.far.data);}}   // (after a graphics reset)
const COATS=['#2b2f36','#5a4636','#7a6a55','#3d4a5c','#6b2f2f','#8a8f94','#2f4a3a','#b9a88a','#1f2a3a'];
const TIGHTS=['#1d1e22','#3a2f2a','#2a2c3a'];
const TROUSERS=['#27333d','#3a3a3f','#2e4062','#4a4036','#1f2326'];
// what a person wears, from their seed (the player: their own figure). Kept per person; poseFigure's copies share it.
const FITS=new Map();
function outfitOf(p){
  const key=p.player?'player':(p.ri|0);let F=FITS.get(key);if(F)return F;
  if(FITS.size>4000)FITS.clear();
  const h=k=>hash3((p.ri|0)*7+k,91,6067),kid=(p.scale||1)<.8;
  const u=h(1),up=u<.18&&!kid?'coat':u<.4?'hoodie':'top',l=h(2);
  const low=up==='top'&&l<.13?'dress':up!=='hoodie'&&l<.28?'skirt':null;
  const long=p.longHair!==undefined?p.longHair:h(3)<.38;
  F={body:p.player?'player':h(5)<.5?'person-a':'person-b',up,low,hair:long?(h(4)<.6?'hair_long':'hair_tied'):(h(4)<.5?'hair_crop':'hair_short'),
    coat:COATS[Math.floor(h(6)*COATS.length)],tights:h(7)<.45?TIGHTS[Math.floor(h(8)*TIGHTS.length)]:null,trousers:TROUSERS[Math.floor(h(9)*TROUSERS.length)],sleeve:h(10)<.55};
  FITS.set(key,F);return F;
}
// (review) people stood in front of the camera by dev-tools/model-shots.mjs: __pm.stagePeople = [...]; fit: an outfit to wear
let stagePeople=[];
const outfitFor=p=>p.fit?{...outfitOf(p),...p.fit}:outfitOf(p);
const PAL=new Float32Array(27),BONEBUF=new Float32Array(192);
function palSet(i,c){const n=parseInt((c||'#808080').slice(1),16);PAL[i*3]=(n>>16)/255;PAL[i*3+1]=(n>>8&255)/255;PAL[i*3+2]=(n&255)/255;}
// a person from their file: false if there is none (the caller draws the built-in figure). lod as drawPed's: under 2,
// beyond the far file's distance, the far file.
function drawPersonModel(p,lod){
  if(!peopleOn||!GLR)return false;
  const F=outfitFor(p),E=PEOPLE[F.body];if(!E||!E.gpu)return false;
  if(p.scale===undefined)pedInit(p);
  const hero=!!p.hero&&!(p.down>0),base=p.z!==undefined?p.z:groundZ(p.x,p.y),c=activeCamera;
  const far=lod<2&&E.far&&E.far.gpu&&(p.x-c.x)**2+(p.y-c.y)**2>E.far.from**2,M=far?E.far:E,D=M.data.parts,parts=[];
  const add=n=>{const q=D[n];if(q)parts.push(q.first,q.count);};
  add('base');add('legs');
  const sk=p.skin||'#c99a76';
  palSet(0,sk);palSet(1,p.hair||'#29231f');palSet(2,p.shirt||'#3a3d42');palSet(6,p.shoe||'#24282b');
  if(F.body==='player'){add('top');add('hair_crop');}
  else{
    const rain=wx.rain>.2&&!(p.down>0)&&!(p.panic>0)&&!p.sit,hood=rain&&F.up==='hoodie',pants=p.pants||F.trousers;
    add(F.up);if(F.low)add(F.low);add(hood?'hood_up':F.hair);
    if(rain&&!hood&&!hero&&typeof p.ri==='number'&&hash3(p.ri,7,3)<.42){add('umbrella');palSet(8,UMBRELLAS[Math.floor(hash3(p.ri,8,3)*UMBRELLAS.length)]);}
    palSet(3,(p.sleeve??F.sleeve)?p.shirt:sk);
    palSet(4,F.low==='dress'?p.shirt:pants);
    palSet(5,F.low?(F.tights||sk):pants);
    palSet(7,F.coat);
  }
  const P=hero?heroPose(p,base):pedPose(p,base);
  boneMatrices(REST[E.rig],boneJoints(P,hero),hero?P.sc:p.scale,hero?P.bw:p.build,p.x,p.y,base,BONEBUF);
  GLR.person(M.gpu,parts,[p.x,p.y,base],BONEBUF,PAL);
  return true;
}
function drawPerson(p,lod){if(!drawPersonModel(p,lod))drawPed(p,lod);}
const wheelTurn=new WeakMap();   // vehicle → {x, y, a}: how far its wheels have rolled
function drawVehicleModel(v,F,night,M,see,door=0){
  const sp=TYPES[v.type],P=PROFILES[v.type],body=rgbaColor(dentCol(v)),hub=curHub,lit=night&&lampsOn(v),{f,r,u}=F,ax=[f[0],f[1],f[2],r[0],r[1],r[2],u[0],u[1],u[2]];
  let w=wheelTurn.get(v);if(!w)wheelTurn.set(v,w={x:v.x,y:v.y,a:(v.id%7)*.9});
  w.a=(w.a+((v.x-w.x)*f[0]+(v.y-w.y)*f[1])/(P?P.wheel:4))%(Math.PI*2);w.x=v.x;w.y=v.y;
  const c=Math.cos(w.a),s=Math.sin(w.a),wax=[f[0]*c-u[0]*s,f[1]*c-u[1]*s,f[2]*c-u[2]*s,r[0],r[1],r[2],u[0]*c+f[0]*s,u[1]*c+f[1]*s,u[2]*c+f[2]*s];
  // the front wheels turn with the steering before they roll; the driver's door swings about its front edge
  const sd=(v.steer||0)*.5,sc=Math.cos(sd),ss=Math.sin(sd),fs=[f[0]*sc+r[0]*ss,f[1]*sc+r[1]*ss,f[2]*sc+r[2]*ss],rs=[r[0]*sc-f[0]*ss,r[1]*sc-f[1]*ss,r[2]*sc-f[2]*ss];
  const sax=[fs[0]*c-u[0]*s,fs[1]*c-u[1]*s,fs[2]*c-u[2]*s,rs[0],rs[1],rs[2],u[0]*c+fs[0]*s,u[1]*c+fs[1]*s,u[2]*c+fs[2]*s],front='wheel_'+((P?P.axles.length:2)-1)+'_';
  const dc=Math.cos(door),ds=Math.sin(door),dax=door?[f[0]*dc+r[0]*ds,f[1]*dc+r[1]*ds,f[2]*dc+r[2]*ds,r[0]*dc-f[0]*ds,r[1]*dc-f[1]*ds,r[2]*dc-f[2]*ds,u[0],u[1],u[2]]:ax;
  for(const part of M.data.parts){
    const wheel=part.name.startsWith('wheel'),o=part.origin,q=F.at(o[0],o[1],o[2]),at=[q.x,q.y,q.z],pax=wheel?(part.name.startsWith(front)?sax:wax):part.name==='door_driver'?dax:ax;
    for(const pr of part.prims){
      let R=1,G=1,B=1,emit=0;
      if(pr.kind==='paint'){R=body[0]/255;G=body[1]/255;B=body[2]/255;}
      else if(pr.kind==='hub'){R=hub[0]/255;G=hub[1]/255;B=hub[2]/255;}
      else if(pr.kind==='lamp_head'&&lit){emit=1;R=1.09;G=1.08;B=1.11;}        // lit: the built-in drawing's '#fff4d0' over the lens colour
      else if(pr.kind==='lamp_tail'&&lit){emit=170/255;R=1.52;G=1.08;B=1.03;}  // '#ff5040'
      else if(pr.kind==='sign'&&night){emit=1;R=1.27;G=1.29;B=1.69;}           // '#ffb347'
      else if(pr.kind==='beacon'){   // (v21.10) the tow truck's light bar: as the built-in drawing, its halves flash amber in turn while on a call
        const on=v.service&&(pr.material.endsWith('_r')===(Math.sin(elapsed*11)>0));
        if(v.service||night)emit=1; if(on){R=2.09;G=2.12;B=1.94;}                // '#7a5410' lens → '#ffb21f'
      }
      let alpha=1;
      if(pr.kind==='glass'){   // as the built-in drawing: lit from inside on a bus at night, see-through when the cabin is drawn behind it
        if(night&&P&&P.litGlass){emit=200/255;R=6.94;G=3.77;B=2.36;if(see)alpha=.82;}
        else if(see){R=1.72;G=1.4;B=1.36;alpha=.68;}
      }
      GLR.model(M.gpu,pr.first,pr.count,at,pax,R,G,B,emit,MODEL_MAT[pr.kind]||0,alpha,pr.tex);
    }
  }
}
function drawVehicle(v,night,c,near){
  matLevel=2;try{drawVehicleBody(v,night,c,near);}finally{matLevel=0;}
}
function drawVehicleBody(v,night,c,near){
  if(v.type==='plane'){drawPlane(v,night);return;}
  if(v.type==='jet'){drawJet(v,night);return;}
  if(v.type==='interceptor'){drawInterceptor(v,night);return;}
  if(v.type==='heli'){drawCivHeli(v,night);return;}
  const sp=TYPES[v.type],L=sp.length,W=sp.width,fresh=v.z!==undefined||isAir(v.type),base=fresh?vehBaseRaw(v):groundZ(v.x,v.y);
  const F=vehicleFrame(fresh?v:{x:v.x,y:v.y,a:v.a},base);curHub=HUBS[v.wheel|0]||HUBS[0];
  if(!near){drawVehicleSimple(v,F,L,W,night);return;}
  const MD=modelsOn?MODELS[v.type]:null;
  if(MD&&MD.gpu){   // (v21.8) a loaded model; the built-in cabin and driver are still drawn inside it up close
    const P=PROFILES[v.type],cab0=cabinOf(v.type),reach=v.dormant&&!v.occupied&&v!==currentVehicle?320:600,close=!!cab0&&(v.x-c.x)**2+(v.y-c.y)**2<reach*reach;
    // beyond its file's distance, and never while the cabin is drawn inside it, the far model (index.json: far)
    const FM=MD.far,useFar=farModels&&!close&&FM&&FM.gpu&&(v.x-c.x)**2+(v.y-c.y)**2>FM.from*FM.from;
    drawVehicleModel(v,F,night,useFar?FM:MD,close,close&&cab0.door?(doorHold||doorAngleOf(v)):0);
    if(close){   // the cabin's trim is drawn in to fit a model whose body narrows (index.json: cabin)
      const k=MD.cabin,cab=k?{...cab0,inside:true,ang:0,W:cab0.W*k.width,cx0:cab0.cx0+k.inset,cx1:cab0.cx1-k.inset,rear:k.rear===false?null:cab0.rear}:{...cab0,inside:true,ang:0};
      drawCabin(v,P,F,cab,rgbaColor(dentCol(v)),(v.type==='truck'?W*.94:W)/2*(P.taper||.8)*(k?k.width:1),night);drawDriver(v,F,cab0);
    }
    return;
  }
  if(v.type==='tow'){drawTowTruck(v,F,L,W,night);return;}
  const P=PROFILES[v.type],body=rgbaColor(dentCol(v)),truck=v.type==='truck';
  if(truck){localBox(F,0,0,L*.98,W*.7,3,6.5,'#22282a');localBox(F,-L*.17,0,L*.66,W*.96,6.5,40,'#a9b4b2','#bcc5c2',T.metal,64/24);}
  const cab0=cabinOf(v.type),reach=v.dormant&&!v.occupied&&v!==currentVehicle?320:600,close=cab0&&(v.x-c.x)**2+(v.y-c.y)**2<reach*reach,   // (a parked car's inside only up close)
       cab=close?{...cab0,inside:true,ang:cab0.door?doorAngleOf(v):0}:null;
  const B=drawProfileBody(v,P,L,W*(truck?.94:1),F,body,night,cab),at=F.at;
  if(close)drawDriver(v,F,cab0);
  localBox(F,L/2-1.2,0,3.2,W+.8,2.5,5.8,'#2a2f31');
  if(!truck)localBox(F,-L/2+1.2,0,3.2,W+.8,2.5,5.8,'#2a2f31');
  if(B.clx>L/2)fp([at(L/2+.45,-W*.14,P.lz[0]),at(L/2+.45,W*.14,P.lz[0]),at(L/2+.45,W*.14,P.lz[1]),at(L/2+.45,-W*.14,P.lz[1])],TRIM,1,.6);
  if(B.clx<-L/2)fp([at(-L/2-.45,-2.6,P.lz[2]+.1),at(-L/2-.45,2.6,P.lz[2]+.1),at(-L/2-.45,2.6,P.lz[3]-.1),at(-L/2-.45,-2.6,P.lz[3]-.1)],PLATE,1,.6);
  vehicleLights(at,L/2+.45,-L/2-.45,W,P.lz[0],P.lz[1],P.lz[2],P.lz[3],night&&lampsOn(v));
  const mz=v.type==='bus'?20:P.belt;
  for(const s of[-1,1])localBox(F,P.mirror*L,s*(W/2+1.1),1.3,1.9,mz+.9,mz+2.4,v.type==='bus'?'#22282a':body);
  if(v.type==='bus'&&B.clx>L/2){emitLevel=night?255:0;fp([at(L/2+.5,-W*.3,29.5),at(L/2+.5,W*.3,29.5),at(L/2+.5,W*.3,31.6),at(L/2+.5,-W*.3,31.6)],night?'#ffb347':'#c98b2a',1,.9);emitLevel=0;}
  if(!truck&&v.type!=='bus'){
    // body detail on the visible flank: wheel arches, door shut-lines, a chrome rubbing strip
    const hw=W/2,s=F.cly>0?1:-1,y=s*(hw+.07),bot=P.bottom??2,arch=shade(v.color,.32),seam=shade(v.color,.5);
    if(s*F.cly>hw){
      for(const ax of P.axles){const cx=ax*L,R=P.wheel+1.5,pts=[];for(let k=0;k<=8;k++){const t=k/8*Math.PI;pts.push(at(cx+Math.cos(t)*R,y,P.wheel+Math.sin(t)*R));}fp(pts,arch,1,.6);}
      const front=P.axles[1]*L-P.wheel-2.2,rear=P.axles[0]*L+P.wheel+2.2,mid=(front+rear)/2,dz=P.belt-.4,open=cab&&cab.ang>0&&s<0;
      if(!open){   // (with the driver's door open these would hang in the doorway)
        const cuts=v.type==='van'||v.type==='pickup'?[front,mid]:[front,cab0?cab0.d0:mid,...(v.type==='compact'?[rear]:[])];
        for(const sx of cuts)fp([at(sx-.2,y+s*.02,bot+1.2),at(sx+.2,y+s*.02,bot+1.2),at(sx+.2,y+s*.02,dz),at(sx-.2,y+s*.02,dz)],seam,1,.7);
        matLevel=4;fp([at(-L*.42,y+s*.03,P.belt-2.6),at(L*.42,y+s*.03,P.belt-2.6),at(L*.42,y+s*.03,P.belt-2.1),at(-L*.42,y+s*.03,P.belt-2.1)],'#c9d0d3',F.wn(0,s,0),.8);
        // a door handle near the rear edge of each door
        for(const hx of(v.type==='compact'?[cuts[1]+2.4,cuts[2]+2.4]:[cuts[1]+2.4]))fp([at(hx,y+s*.05,P.belt-1.6),at(hx+2.6,y+s*.05,P.belt-1.6),at(hx+2.6,y+s*.05,P.belt-.9),at(hx,y+s*.05,P.belt-.9)],'#2a2f31',F.wn(0,s,0),.9);
        matLevel=2;
      }
    }
  }
  for(const lx of P.axles)for(const s of[-1,1])drawWheel(F,lx*L,s,W/2,P.wheel,4);
}
// who sits at this wheel: you, another player, or the traffic's driver (not while getting in)
function drawDriver(v,F,c){
  let who=null;
  if(currentVehicle===v){if(cameraMode==='first')return;who=localAvatar;}
  else for(const p of remotePlayers.values())if(p.vehicleId===v.id){who=p;break;}
  if(who){if(boardingOf(who,'in'))return;}
  else if(!npcDriven(v))return;
  SEATED.push(poseFigure(who||npcLook(v),F,c,c.hipX,c.drvY,1,v.a));   // (drawn with the people, after the vehicles)
}
const SEATED=[];
// ---- stunt ramps ------------------------------------------------------------------
function drawRamp(r,c){
  const b=r.corners.map(p=>({x:p.x,y:p.y,z:surfZ(p.x,p.y)})),t1={...b[1],z:b[1].z+r.height},t2={...b[2],z:b[2].z+r.height};
  const dx=c.x-r.x,dy=c.y-r.y,clx=dx*r.ca+dy*r.sa,cly=-dx*r.sa+dy*r.ca,tl=Math.hypot(r.len,r.height),nlx=-r.height/tl,nlz=r.len/tl;
  const st=r.style,top=st==='container'?r.col:st==='planks'?'#a8875a':'#c9a440',sideC=st==='container'?shade(r.col,.8):st==='planks'?'#7a5d40':'#8e8a7c',sideT=st==='planks'?null:st?T.metal:T.concrete;
  worldPolyT([{...b[0],u:0,v:0},{...t1,u:tl,v:0},{...t2,u:tl,v:r.wid},{...b[3],u:0,v:r.wid}],top,shadeN(r.ca*nlx,r.sa*nlx,nlz),st==='planks'?null:T.metal,.5,64/90,64/40);
  if(st==='planks'&&Math.hypot(c.x-r.x,c.y-r.y)<700)for(let i=1;i<9;i++){const f=i/9,f2=f+.006,P=(q,g)=>({x:b[0].x+(b[1].x-b[0].x)*q+(b[3].x-b[0].x)*g,y:b[0].y+(b[1].y-b[0].y)*q+(b[3].y-b[0].y)*g});
    const A=P(f,0),B=P(f,1),C=P(f2,1),D=P(f2,0),z=q=>r.height*q+.2;fp([{...A,z:surfZ(A.x,A.y)+z(f)},{...B,z:surfZ(B.x,B.y)+z(f)},{...C,z:surfZ(C.x,C.y)+z(f2)},{...D,z:surfZ(D.x,D.y)+z(f2)}],'#6a5038',shadeN(r.ca*nlx,r.sa*nlx,nlz),.6);}
  if(cly<-r.wid/2)worldPolyT([b[0],b[1],t1],sideC,shadeN(r.sa,-r.ca,0),sideT,0,64/40,64/40);
  if(cly>r.wid/2)worldPolyT([b[3],b[2],t2],sideC,shadeN(-r.sa,r.ca,0),sideT,0,64/40,64/40);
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

// ===========================================================================
// URBAN FILL: lots, fences, wrecks, deck ramps, parking decks, banks,
// store/mall frontages and entrance steps. Layout is shared (world.js); this is
// presentation only.
// ===========================================================================
const SIDE_N=[[0,-1],[0,1],[-1,0],[1,0]];
function decal(pts,off,color,tex,dens,bias){worldPolyT(pts.map(p=>({x:p.x,y:p.y,z:terrainHeight(p.x,p.y)+off})),color,shadeN(0,0,1),tex?gtex(tex):null,bias,dens,dens);}
function blob(cx,cy,rx,ry,seed,n=10){const pts=[];for(let i=0;i<n;i++){const a=i/n*Math.PI*2,k=.7+hash3(seed,i,5)*.45;pts.push({x:cx+Math.cos(a)*rx*k,y:cy+Math.sin(a)*ry*k});}return pts;}
function lotDrive(L){
  if(L.drive!==undefined)return L.drive;
  const cx=L.x+L.w/2,cy=L.y+L.h/2,ns=W.nearestRoadSample(cx,cy,700);if(!ns)return L.drive=null;
  const ex=clamp(ns.x,L.x,L.x+L.w),ey=clamp(ns.y,L.y,L.y+L.h),d=Math.hypot(ns.x-ex,ns.y-ey);
  const nh=W.halfAt(roadPaths[ns.ri],ns.s);if(d<nh+4||d>nh+160)return L.drive=null;
  const ux=(ns.x-ex)/d,uy=(ns.y-ey)/d;
  return L.drive={a:{x:ex-ux*3,y:ey-uy*3},b:{x:ns.x-ux*(nh-2),y:ns.y-uy*(nh-2)}};
}
// which lots get a short drive across the verge to their road
const DRIVE_IN=new Set(['parking','scrap','drive','forecourt','depot','containers','storage']);
// ground of the parcel lots (parcels.js); returns false for kinds drawn elsewhere
function drawParcelLot(L,d,cx,cy){
  const k=L.k,S=(col,off,tex,dens=64/36,bias=1.2,R=L)=>surfaceRect(R.x,R.y,R.w,R.h,off,col,bias,tex,dens);
  switch(k){
    case'garden':if(d>1500)return true;if(L.messy){for(let i=0;i<3;i++){const h=hash3(L.seed,i,8);decal(blob(L.x+L.w*(.25+.5*h),L.y+L.h*(.25+.5*hash3(i,L.seed,9)),L.w*.22,L.h*.2,L.seed*7+i,10),.32,'#8a7b60',T.gravel,64/34,2.4);}}else S('#79a254',.3,'grass',64/40);return true;
    case'drive':S(L.paved?'#a9aaa2':'#9a8f78',1.6,L.paved?'concrete':'gravel',64/30,3);return true;
    case'forecourt':S('#454c4f',1.6,'asphalt',ASPH_D,3);if(d<900)for(const q of[[L.x-2,L.y-2,L.w+4,2.5],[L.x-2,L.y+L.h-.5,L.w+4,2.5],[L.x-2,L.y,2.5,L.h],[L.x+L.w-.5,L.y,2.5,L.h]])surfaceRect(q[0],q[1],q[2],q[3],2.4,'#a8aba0',3.4,'concrete',64/30);return true;
    case'court':{S(shade(L.col,.72),1.6,null,0,3);const ins=12,I={x:L.x+ins,y:L.y+ins,w:L.w-2*ins,h:L.h-2*ins};S(L.col,1.75,null,0,3.4,I);
      if(d<900){const ln=(x,y,w,h)=>surfaceRect(x,y,w,h,1.9,'#eef0ea',4);ln(I.x,I.y,I.w,1.2);ln(I.x,I.y+I.h-1.2,I.w,1.2);ln(I.x,I.y,1.2,I.h);ln(I.x+I.w-1.2,I.y,1.2,I.h);
        if(L.alongX){ln(I.x+I.w/2-.6,I.y,1.2,I.h);if(L.court==='basket')for(const s of[0,1]){const x0=s?I.x+I.w-58:I.x;ln(x0,I.y+I.h/2-24,58,1.2);ln(x0,I.y+I.h/2+23,58,1.2);ln(s?x0:x0+57,I.y+I.h/2-24,1.2,48);}else{ln(I.x+I.w*.23,I.y+10,1.2,I.h-20);ln(I.x+I.w*.77,I.y+10,1.2,I.h-20);ln(I.x+I.w*.23,I.y+I.h/2-.6,I.w*.54,1.2);ln(I.x,I.y+10,I.w,1.2);ln(I.x,I.y+I.h-11,I.w,1.2);}}
        else{ln(I.x,I.y+I.h/2-.6,I.w,1.2);if(L.court==='basket')for(const s of[0,1]){const y0=s?I.y+I.h-58:I.y;ln(I.x+I.w/2-24,y0,1.2,58);ln(I.x+I.w/2+23,y0,1.2,58);ln(I.x+I.w/2-24,s?y0:y0+57,48,1.2);}else{ln(I.x+10,I.y+I.h*.23,I.w-20,1.2);ln(I.x+10,I.y+I.h*.77,I.w-20,1.2);ln(I.x+I.w/2-.6,I.y+I.h*.23,1.2,I.h*.54);ln(I.x+10,I.y,1.2,I.h);ln(I.x+I.w-11,I.y,1.2,I.h);}}}
      return true;}
    case'playground':S('#8a6a4a',.5,'gravel',64/24,2.5);return true;
    case'allotment':case'orchard':case'cemetery':case'green':S(k==='cemetery'?'#6f8f4f':k==='orchard'?'#7a9a50':'#76a050',.3,'grass',64/40);
      if(k==='cemetery'&&d<1000)surfaceRect(L.x+L.w/2-6,L.y+4,12,L.h-8,.5,'#a8a090',2.2,'gravel',64/20);return true;
    case'pitch':{const n=10;for(let i=0;i<n;i++){const t0=i/n;const R=L.alongX?{x:L.x+L.w*t0,y:L.y,w:L.w/n,h:L.h}:{x:L.x,y:L.y+L.h*t0,w:L.w,h:L.h/n};S(i%2?'#6f9a4a':'#7ba852',.35,'grass',64/40,1.4,R);}
      if(d<1200){const ln=(x,y,w,h)=>surfaceRect(x,y,w,h,.6,'#eef0ea',2.6),I={x:L.x+8,y:L.y+8,w:L.w-16,h:L.h-16};ln(I.x,I.y,I.w,1.4);ln(I.x,I.y+I.h-1.4,I.w,1.4);ln(I.x,I.y,1.4,I.h);ln(I.x+I.w-1.4,I.y,1.4,I.h);
        const cx2=I.x+I.w/2,cy2=I.y+I.h/2;if(L.alongX){ln(cx2-.7,I.y,1.4,I.h);for(const s of[0,1]){const x0=s?I.x+I.w-90:I.x;ln(x0,cy2-110,90,1.4);ln(x0,cy2+109,90,1.4);ln(s?x0:x0+89,cy2-110,1.4,220);}}
        else{ln(I.x,cy2-.7,I.w,1.4);for(const s of[0,1]){const y0=s?I.y+I.h-90:I.y;ln(cx2-110,y0,1.4,90);ln(cx2+109,y0,1.4,90);ln(cx2-110,s?y0:y0+89,220,1.4);}}
        for(let i=0;i<20;i++){const a0=i/20*Math.PI*2,a1=(i+1)/20*Math.PI*2,r=60;decal([{x:cx2+Math.cos(a0)*r,y:cy2+Math.sin(a0)*r},{x:cx2+Math.cos(a1)*r,y:cy2+Math.sin(a1)*r},{x:cx2+Math.cos(a1)*(r-1.4),y:cy2+Math.sin(a1)*(r-1.4)},{x:cx2+Math.cos(a0)*(r-1.4),y:cy2+Math.sin(a0)*(r-1.4)}],.6,'#eef0ea',null,0,2.6);}}
      return true;}
    case'containers':S('#8f8a7c',1.6,'gravel',64/36,3);return true;
    case'storage':S('#4a5052',1.6,'asphalt',ASPH_D,3);return true;
    case'depot':S('#9a9c94',1.6,'concrete',64/40,3);if(d<900)for(let i=0;i<6;i++){const h=hash3(L.seed,i,2);decal(blob(L.x+h*L.w,L.y+hash3(i,L.seed,4)*L.h,10,6,L.seed+i),1.7,'rgba(26,24,20,.3)',null,0,3.5);}return true;
    case'site':case'pen':S(k==='pen'?'#6f5a40':'#8a7556',.4,'gravel',64/30,2);if(d<900)for(let i=0;i<4;i++){const h=hash3(L.seed,i,2);decal(blob(L.x+L.w*(.2+.6*h),L.y+L.h*(.2+.6*hash3(i,L.seed,4)),L.w*.14,L.h*.12,L.seed+i),.5,k==='pen'?'#5a4630':'#7a6446',T.gravel,64/30,2.4);}return true;
    case'lumber':case'tankfarm':case'trailers':case'farmyard':S(k==='trailers'?'#958c78':k==='farmyard'?'#9a8f78':'#8f8a7c',.4,'gravel',64/36,2);return true;
    case'verge':return true;
  }
  return false;
}
const FIELD_COL={wheat:['#c2ad66','#a8934f'],corn:['#7c8c40','#5c6c2e'],furrow:['#7a6248','#5c4834'],hay:['#a9a45e','#c4bb72'],green:['#6f8f4a','#5a7a3c']};
// dirt tracks and gravel drives (W.LANES), laid on the terrain in short pieces
const LANE_COL={lane:'#8d7a58',drive:'#a49d8c'},RUT_COL='#6f6146';
function drawLanes(c){
  const far=2200,near=650,tx=gtex(T.gravel);
  for(const L of W.LANES){
    if(!L.bb){const xs=L.pts.map(p=>p.x),ys=L.pts.map(p=>p.y);L.bb={x:Math.min(...xs),y:Math.min(...ys),X:Math.max(...xs),Y:Math.max(...ys)};}
    const b=L.bb,nx=clamp(c.x,b.x,b.X),ny=clamp(c.y,b.y,b.Y),d=Math.hypot(nx-c.x,ny-c.y);if(d>far)continue;
    if(!inFrustum((b.x+b.X)/2,(b.y+b.Y)/2,Math.hypot(b.X-b.x,b.Y-b.y)/2+L.wid))continue;
    for(let i=1;i<L.pts.length;i++){
      const A=L.pts[i-1],B=L.pts[i],len=Math.hypot(B.x-A.x,B.y-A.y);if(len<1)continue;
      const ux=(B.x-A.x)/len,uy=(B.y-A.y)/len,n=Math.max(1,Math.ceil(len/45)),ext=L.wid*.4;   // overlap a little at bends
      for(let k=0;k<n;k++){
        const t0=k/n,t1=(k+1)/n,a={x:A.x+(B.x-A.x)*t0-(k===0?ux*ext:0),y:A.y+(B.y-A.y)*t0-(k===0?uy*ext:0)},e={x:A.x+(B.x-A.x)*t1+(k===n-1?ux*ext:0),y:A.y+(B.y-A.y)*t1+(k===n-1?uy*ext:0)};
        const mx=(a.x+e.x)/2,my=(a.y+e.y)/2;if(!inFrustum(mx,my,40))continue;
        roadStrip(a,e,L.wid,.5,LANE_COL[L.kind]||LANE_COL.lane,1.2,0,0,tx,64/22);
        if(L.kind==='lane'&&Math.hypot(mx-c.x,my-c.y)<near)for(const s of[-1,1])roadStrip(a,e,4,.6,RUT_COL,1.6,s*L.wid*.24);   // wheel ruts
      }
    }
  }
}
function drawLots(c){
  for(const L of visible('lots',W.LOTS,DRAW_FAR+1200,posBox)){
    if(L.k==='yard'||propKept(L))continue;   // (v21.29) a kept lot's ground is in its chunk's ground mesh
    const cx=L.x+L.w/2,cy=L.y+L.h/2,rad=Math.hypot(L.w,L.h)/2,d=Math.hypot(cx-c.x,cy-c.y)-rad;
    if(d>(L.k==='field'?DRAW_FAR:2600)||!inFrustum(cx,cy,rad+40))continue;
    drawLotGround(L,d,c,cx,cy);
  }
  for(const L of W.LOTS)if(L.k==='yard'&&!propKept(L)){const cx=L.x+L.w/2,cy=L.y+L.h/2;if(Math.hypot(cx-c.x,cy-c.y)>1600||!inFrustum(cx,cy,L.w))continue;drawYard(L);}
}
// one lot's ground as drawLots draws it at d (from its edge); a yard's patch of earth
function drawYard(L){const cx=L.x+L.w/2,cy=L.y+L.h/2;decal(blob(cx,cy,L.w*.36,L.h*.34,L.seed,12),.3,'#8a7b60',T.gravel,64/34,2.4);}
function drawLotGround(L,d,c,cx,cy){
  {
    if(L.k==='field'){
      const col=FIELD_COL[L.crop]||FIELD_COL.green;
      surfaceRect(L.x,L.y,L.w,L.h,.45,col[0],1.2,L.crop==='green'||L.crop==='hay'?'grass':'gravel',64/50);
      if(d<1500){if(L.rows)for(let y=L.y+12;y<L.y+L.h-8;y+=26)surfaceRect(L.x+8,y,L.w-16,8,.85,col[1],2);else for(let x=L.x+12;x<L.x+L.w-8;x+=26)surfaceRect(x,L.y+8,8,L.h-16,.85,col[1],2);}
      // round bales left out on a cut hay field (and on some harvested wheat), in loose rows
      if(d<750&&(L.crop==='hay'||(L.crop==='wheat'&&hash3(L.seed,3,11)<.35))){
        const n=4+Math.floor(hash3(L.seed,1,11)*10),a=L.rows?0:Math.PI/2;
        for(let k=0;k<n;k++){const bx=L.x+20+hash3(L.seed,k,12)*(L.w-40),by=L.y+20+hash3(L.seed,k,13)*(L.h-40);drawItem({t:'bale',x:bx,y:by,a:a+(hash3(L.seed,k,14)-.5)*.6,round:true},L,c,false,d);}
      }
      return;
    }
    const dr=DRIVE_IN.has(L.k)&&lotDrive(L);
    if(dr){const gravel=L.k==='drive'&&!L.paved||L.k==='scrap'||L.k==='containers';roadStrip(dr.a,dr.b,L.mall?54:L.k==='drive'?Math.min(L.w,L.h):L.k==='forecourt'?70:30,1.65,gravel?'#9a8f78':L.k==='drive'?'#a9aaa2':'#3b4245',3.2,0,0,gtex(gravel?T.gravel:L.k==='drive'?T.concrete:T.asphalt),ASPH_D);}
    if(drawParcelLot(L,d,cx,cy))return;
    if(L.k==='parking'){
      surfaceRect(L.x,L.y,L.w,L.h,1.6,'#3b4245',3,'asphalt',ASPH_D);
      for(const q of[[L.x-2,L.y-2,L.w+4,2.5],[L.x-2,L.y+L.h-.5,L.w+4,2.5],[L.x-2,L.y,2.5,L.h],[L.x+L.w-.5,L.y,2.5,L.h]])surfaceRect(q[0],q[1],q[2],q[3],2.4,'#a8aba0',3.4,'concrete',64/30);
      if(d<1100)for(const st of L.stalls){const hw=13.5,hd=25;
        if(st.alongX){surfaceRect(st.x-hw-.5,st.y-hd,1.1,2*hd,1.8,'#e2e0d4',4.2);surfaceRect(st.x+hw-.6,st.y-hd,1.1,2*hd,1.8,'#e2e0d4',4.2);}
        else{surfaceRect(st.x-hd,st.y-hw-.5,2*hd,1.1,1.8,'#e2e0d4',4.2);surfaceRect(st.x-hd,st.y+hw-.6,2*hd,1.1,1.8,'#e2e0d4',4.2);}
        if(hash3(Math.round(st.x),Math.round(st.y),3)<.25)decal(blob(st.x,st.y,4,6,Math.round(st.x)),1.82,'rgba(20,22,24,.35)',null,0,4.4);
      }
    }else if(L.k==='plaza'){
      surfaceRect(L.x,L.y,L.w,L.h,1.6,'#a7ab9e',3,'tiles',64/36);
      surfaceRect(L.x+L.w*.32,L.y+L.h*.32,L.w*.36,L.h*.36,1.8,'#959c8e',3.4,'slabs',64/30);
      if(d<1200){const g=terrainHeight(cx,cy)+1.8;worldBox({x:cx,y:cy},0,L.w*.2,L.h*.2,g,g+5,'#8d9488','#6f8a5a',T.concrete,64/30);}
    }else if(L.k==='scrap'){
      surfaceRect(L.x,L.y,L.w,L.h,1.6,'#8b8574',3,'gravel',64/36);
      if(d<1200)for(let i=0;i<5;i++){const h=hash3(L.seed,i,2),x=L.x+h*L.w,y=L.y+hash3(i,L.seed,4)*L.h;decal(blob(x,y,8+h*10,6+h*8,L.seed+i),1.7,'rgba(26,24,20,.42)',null,0,3.5);}
    }else if(L.k==='vacant'){
      for(let i=0;i<4;i++){const h=hash3(L.seed,i,8),x=L.x+L.w*(.2+.6*h),y=L.y+L.h*(.2+.6*hash3(i,L.seed,9));decal(blob(x,y,L.w*(.18+.15*h),L.h*(.16+.14*h),L.seed*7+i,12),.35,'#8f7d5f',T.gravel,64/34,2.5);}
    }
  }
}
// Fences (opaque wooden boards or chain-link posts/rails; the mesh is in the translucent pass).
const FENCE_H={wood:10.5,picket:8,chain:12.5,iron:11,rail:10,hedge:11,wall:9,hoarding:20};
const FENCE_COL={wood:'#76593e',picket:'#ecebe4',chain:'#8a9295',iron:'#24272a',rail:'#7a5a40',hedge:'#3f6a34',wall:'#9a6a52'};
// Standing fence is drawn in runs of unbroken segments; each broken segment lies where it fell.
function fenceRuns(L,fn){
  let run=null;
  for(const g of W.fenceSegs(L)){
    const k=fenceBreakOf(g.key);
    if(k){if(run){fn(run);run=null;}fn(null,g,k);continue;}
    if(run&&run.side===g.side&&Math.abs(run.x1-g.x0)<.01&&Math.abs(run.y1-g.y0)<.01){run.x1=g.x1;run.y1=g.y1;}
    else{if(run)fn(run);run={side:g.side,x0:g.x0,y0:g.y0,x1:g.x1,y1:g.y1,nx:g.nx,ny:g.ny};}
  }
  if(run)fn(run);
}
function drawFences(c){
  const tt=sigTime();
  for(const L of visible('lots',W.LOTS,2800,posBox)){
    const f=L.fence;if(!f||f==='none')continue;
    if(propKept(L)&&!PROP_FB.has(L))continue;   // (v21.29) in its props mesh, unless a segment is down
    const cx=L.x+L.w/2,cy=L.y+L.h/2,d=Math.hypot(cx-c.x,cy-c.y)-Math.max(L.w,L.h)/2;if(d>(f==='hoarding'||f==='hedge'?1600:1100)||!inFrustum(cx,cy,Math.max(L.w,L.h)))continue;
    const near=d<450;
    fenceRuns(L,(r,g,k)=>{if(r)drawFenceRun(L,f,r,near,d);else if(d<900)drawFallenFence(L,f,g,fenceFall(k,tt),k.fall);});
  }
}
function drawFenceRun(L,f,r,near,d){
  const{x0,y0,x1,y1}=r,l=Math.hypot(x1-x0,y1-y0);if(l<1)return;
  const nx=(y1-y0)/l,ny=-(x1-x0)/l,mul=shadeN(nx,ny,0),g0=terrainHeight(x0,y0),g1=terrainHeight(x1,y1),m={x:(x0+x1)/2,y:(y0+y1)/2},ang=Math.atan2(y1-y0,x1-x0),gm=Math.min(g0,g1);
  const band=(z0,z1,col,bias=0)=>fp([{x:x0,y:y0,z:g0+z0},{x:x1,y:y1,z:g1+z0},{x:x1,y:y1,z:g1+z1},{x:x0,y:y0,z:g0+z1}],col,mul,bias);
  if(f==='hedge'){worldBox(m,ang,l,6,gm,gm+11,'#3f6a34','#4f7f3e',T.leaves,64/16);return;}
  if(f==='wall'){worldBox(m,ang,l,3,gm,gm+8,'#9a6a52',null,T.facadeBrick,64/30);worldBox(m,ang,l+.6,4,gm+8,gm+9,'#b8b0a0');return;}
  if(f==='hoarding'){worldBox(m,ang,l,1.2,gm,gm+20,L.hoard||'#2f5b8a');if(near)worldBox(m,ang,l+.2,1.4,gm+18,gm+19,'#e8e6e0');return;}
  const n=Math.max(1,Math.round(l/(f==='rail'?24:16)));
  if(near||(f==='rail'||f==='chain')&&d<700)for(let i=0;i<=n;i++){const x=x0+(x1-x0)*i/n,y=y0+(y1-y0)*i/n,g=terrainHeight(x,y);
    if(f==='wood'||f==='rail')worldBox({x,y},0,1.4,1.4,g,g+(f==='rail'?10:10.5),'#6b5038');
    else if(f==='picket')worldBox({x,y},0,1.6,1.6,g,g+7.6,'#ecebe4');
    else if(f==='iron')worldBox({x,y},0,1,1,g,g+11,'#24272a');
    else{matLevel=4;prismW({x,y,z:g},{x,y,z:g+12.5},.45,.45,6,[1,0,0],'#8a9295');matLevel=0;}}
  if(f==='wood'){
    if(!near){band(.5,9.5,'#76593e');return;}
    for(let i=0;i<n;i++){const a=i/n,b=(i+1)/n,X0=x0+(x1-x0)*a,Y0=y0+(y1-y0)*a,X1=x0+(x1-x0)*b,Y1=y0+(y1-y0)*b,ga=terrainHeight(X0,Y0),gb=terrainHeight(X1,Y1),wv=hash3(Math.round(X0),Math.round(Y0),L.seed%97);
      const col=wv<.15?'#5b4430':wv<.3?'#8a6c4c':'#76593e',top=9.5-(wv<.08?3:0);
      fp([{x:X0,y:Y0,z:ga+.5},{x:X1,y:Y1,z:gb+.5},{x:X1,y:Y1,z:gb+top},{x:X0,y:Y0,z:ga+top}],col,mul);fp([{x:X0,y:Y0,z:ga+top-1.6},{x:X1,y:Y1,z:gb+top-1.6},{x:X1,y:Y1,z:gb+top-1},{x:X0,y:Y0,z:ga+top-1}],shade(col,.75),mul,.3);}
  }else if(f==='picket'){
    band(2.2,3.2,'#e4e3dc',.2);band(5.4,6.4,'#e4e3dc',.2);
    if(near&&d<260){const k=Math.floor(l/4.5);for(let i=0;i<k;i++){const a=(i+.5)/k,px=x0+(x1-x0)*a,py=y0+(y1-y0)*a,g=terrainHeight(px,py),ux=(x1-x0)/l,uy=(y1-y0)/l;fp([{x:px-ux,y:py-uy,z:g+.3},{x:px+ux,y:py+uy,z:g+.3},{x:px+ux,y:py+uy,z:g+7},{x:px,y:py,z:g+8.2},{x:px-ux,y:py-uy,z:g+7}],'#f2f1ea',mul,.4);}}
    else band(.5,7,'#e8e7e0');
  }else if(f==='iron'){band(1.5,2.3,'#24272a',.2);band(9.6,10.4,'#24272a',.2);if(near&&d<300){const k=Math.floor(l/3);for(let i=0;i<k;i++){const a=(i+.5)/k,px=x0+(x1-x0)*a,py=y0+(y1-y0)*a,g=terrainHeight(px,py);worldBox({x:px,y:py},0,.5,.5,g+1.5,g+11.4,'#24272a');}}}
  else if(f==='rail'){band(4,5.2,'#7a5a40',.2);band(8,9.2,'#7a5a40',.2);}
  else{matLevel=4;prismW({x:x0,y:y0,z:g0+12.3},{x:x1,y:y1,z:g1+12.3},.3,.3,5,[0,0,1],'#8a9295');matLevel=0;}
}
// A broken segment: a panel tipped over away from the car (f 0 upright … 1 flat), a flattened
// bit of hedge, or a heap of bricks.
function drawFallenFence(L,f,g,fl,side){
  const g0=terrainHeight(g.x0,g.y0),g1=terrainHeight(g.x1,g.y1),gm=Math.min(g0,g1),m={x:(g.x0+g.x1)/2,y:(g.y0+g.y1)/2},ang=Math.atan2(g.y1-g.y0,g.x1-g.x0);
  if(f==='hedge'){const o=side*fl*4;worldBox({x:m.x+g.nx*o,y:m.y+g.ny*o},ang,g.len*.95,6+fl*6,gm,gm+11-fl*8,'#4a6a30','#5a7a38',T.leaves,64/16);return;}
  if(f==='wall'){const o=side*fl*5;worldBox({x:m.x+g.nx*o,y:m.y+g.ny*o},ang,g.len*.9,5+fl*4,gm,gm+8-fl*5.5,'#8a5e48',null,T.facadeBrick,64/30);
    for(let i=0;i<6;i++){const h=hash3(i,Math.round(m.x),Math.round(m.y)),u=(h-.5)*g.len,v=side*(4+hash3(Math.round(m.y),i,3)*10)*fl;worldBox({x:m.x+Math.cos(ang)*u+g.nx*v,y:m.y+Math.sin(ang)*u+g.ny*v},h*6,4,2,gm,gm+1.6,'#9a6a52');}return;}
  const H=FENCE_H[f]||10,th=fl*Math.PI/2*.97,dx=g.nx*side*Math.sin(th)*H,dy=g.ny*side*Math.sin(th)*H,dz=Math.cos(th)*H;
  const col=f==='hoarding'?(L.hoard||'#2f5b8a'):FENCE_COL[f]||'#76593e',up=shadeN(g.nx*side*Math.cos(th),g.ny*side*Math.cos(th),Math.sin(th));
  const P=[{x:g.x0,y:g.y0,z:g0+.4},{x:g.x1,y:g.y1,z:g1+.4},{x:g.x1+dx,y:g.y1+dy,z:g1+.4+dz},{x:g.x0+dx,y:g.y0+dy,z:g0+.4+dz}];
  if(f==='chain'){worldPolyT(P,[150,160,165,.5],up,null,0);return;}
  fp(P,col,up,.6);
}
function drawFenceMesh(c){
  for(const L of visible('lots',W.LOTS,2000,posBox)){
    if(L.fence!=='chain')continue;const cx=L.x+L.w/2,cy=L.y+L.h/2;if(Math.hypot(cx-c.x,cy-c.y)>900||!inFrustum(cx,cy,Math.max(L.w,L.h)))continue;
    fenceRuns(L,r=>{if(!r)return;const{x0,y0,x1,y1}=r,g0=terrainHeight(x0,y0),g1=terrainHeight(x1,y1);
      worldPolyT([{x:x0,y:y0,z:g0+.5},{x:x1,y:y1,z:g1+.5},{x:x1,y:y1,z:g1+12.2},{x:x0,y:y0,z:g0+12.2}],[150,160,165,.28],1,null,0);});
  }
}
// Splinters, leaves or brick dust when a car goes through a fence.
function fenceFx(g,L,k,vx,vy){
  const q=viewVeh()||me,mx=(g.x0+g.x1)/2,my=(g.y0+g.y1)/2,d=Math.hypot(mx-q.x,my-q.y);if(d>1500)return;
  const vol=clamp(1.15-d/1100,.08,1),gz=groundZ(mx,my),F=FENCE_SPEC[L.fence]||{};
  if(L.fence==='hedge')sfx.knock(vol*.7,.6);else if(L.fence==='wall')sfx.smash(vol*.8);else if(L.fence==='chain'||L.fence==='iron')sfx.clang(vol*.7);else sfx.knock(vol,.75);
  dustBurst(mx,my,gz,L.fence==='wall'?8:4,.6);
  const kind=F.spill==='leaves'?'leaf':F.spill==='splinters'?'splinter':F.spill==='bricks'?'card':null;if(!kind)return;
  const n=kind==='leaf'?18:12;
  for(let i=0;i<n;i++){const a=rnd()*6.28,sp=15+rnd()*55,u=rnd()-.5;addDebris(mx+(g.x1-g.x0)*u,my+(g.y1-g.y0)*u,3+rnd()*6,kind,vx*.3+Math.cos(a)*sp,vy*.3+Math.sin(a)*sp,20+rnd()*50,kind==='leaf'?40:90);}
}
// Rusting wrecks: no wheels, crumpled, some crushed flat and stacked.
function drawWreck(w,stackZ=0){
  const g=groundZ(w.x,w.y)+stackZ,F=vehicleFrame({x:w.x,y:w.y,a:w.a,pitch:0,roll:w.flat?0:.05},g),rust=shade(w.col,.55);
  if(w.flat){localBox(F,0,0,40,18,0,5.5,rust,shade(w.col,.7),T.metal,64/30);localBox(F,0,0,30,16,5.5,7,shade(w.col,.48));return;}
  localBox(F,0,0,42,18.5,1.2,8.6,shade(w.col,.78),null,T.metal,64/30);
  localBox(F,-2,0,20,16,8.6,14,rust,shade(w.col,.65));
  localBox(F,8.5,0,.4,14,9,13.4,'#1a1d20');localBox(F,-12.4,0,.4,14,9,13.2,'#1a1d20');
  for(const[x,y]of[[13,9.4],[13,-9.4],[-13,9.4],[-13,-9.4]])localBox(F,x,y,6,1,1.2,4,'#2a2420');
}
function drawWrecks(c){
  for(const L of W.LOTS){if(!L.wrecks||!L.wrecks.length||propKept(L))continue;const cx=L.x+L.w/2,cy=L.y+L.h/2;if(Math.hypot(cx-c.x,cy-c.y)>1800||!inFrustum(cx,cy,Math.max(L.w,L.h)))continue;
    for(const w of L.wrecks){drawWreck(w);if(w.stack)drawWreck({...w,a:w.a+.25,flat:true,col:PAINT_ALT[(L.seed+Math.round(w.x))%PAINT_ALT.length]},w.flat?5.5:14);}}
}
const PAINT_ALT=['#7a2f2a','#2f4a6a','#6a6a2f','#3f5f4a','#8a8a8a','#5a3f6a'];
// ---- parcels: the small buildings and lot furniture of parcels.js ---------------------------
// A side of an axis-aligned building (facade order: 0 -y, 1 +y, 2 -x, 3 +x): its ends, outward
// normal, length, and a point along it (a), at height z, pushed out by o.
function bSide(b,s){
  const{x,y,w,h}=b,S=[[x,y,x+w,y,0,-1],[x+w,y+h,x,y+h,0,1],[x,y+h,x,y,-1,0],[x+w,y,x+w,y+h,1,0]][s],len=Math.hypot(S[2]-S[0],S[3]-S[1]),ux=(S[2]-S[0])/len,uy=(S[3]-S[1])/len;
  return{x0:S[0],y0:S[1],nx:S[4],ny:S[5],len,ux,uy,P:(a,z,o=.5)=>({x:S[0]+ux*a+S[4]*o,y:S[1]+uy*a+S[5]*o,z}),facing:c=>(c.x-S[0])*S[4]+(c.y-S[1])*S[5]>0,mul:shadeN(S[4],S[5],0)};
}
// a flat panel on a side, from a0 to a1 along it, z0..z1
function sidePanel(sd,a0,a1,z0,z1,col,o=.5,bias=1){fp([sd.P(a0,z0,o),sd.P(a1,z0,o),sd.P(a1,z1,o),sd.P(a0,z1,o)],col,sd.mul,bias);}
const cxy=b=>({x:b.x+b.w/2,y:b.y+b.h/2});
// ---- heavy industry (v17.3) -----------------------------------------------------------
const INDUSTRY_MODELS=new Set(['factory','stack','column','sphere','flare','gsilo','headhouse']);
const STACKS_DRAWN=[],FAR_STACKS=[];
const STACK_SRC=(b,x,y)=>STACKS_DRAWN.push({x,y,z:b.top+2,mid:b.base+(b.top-b.base)*.55,r:Math.min(b.w,b.h)/2*(b.model==='flare'?.45:.6),id:b.id,k:b.model==='flare'?'flame':b.smoke===false?'none':'smoke'});   // this frame's smokestacks and flares near you (their smoke and flames are drawn after)
function drawIndustry(b,c,night,near,C){
  const{x,y,w,h,base,top}=b,m=b.model,d=Math.hypot(C.x-c.x,C.y-c.y);
  if(m==='factory'){   // walls, then a sawtooth roof: ridges along the street, glazed faces (lit after dark) all one way
    worldBox(C,0,w,h,base,top,b.color,null,T.metal,64/40);
    worldBox(C,0,w+1.2,h+1.2,base,base+16,shade(b.color,.8),null,T.concrete,64/30);
    const ax=b.alongU?(b.front<2):(b.front>=2),L=ax?w:h,Dp=ax?h:w,n=Math.max(2,Math.round(Dp/70)),th=Math.min(26,Dp/n*.45),roof=b.roofCol||'#6a6e70';
    const P=(u,v,z)=>ax?{x:x+u,y:y+v,z}:{x:x+v,y:y+u,z};
    for(let i=0;i<n;i++){
      const v0=Dp*i/n,v1=Dp*(i+1)/n,vm=v1-1.5;
      const sl=Math.hypot(vm-v0,th),nz=(vm-v0)/sl,nv=-th/sl;
      worldPolyT([P(0,v0,top),P(L,v0,top),P(L,vm,top+th),P(0,vm,top+th)],roof,ax?shadeN(0,nv,nz):shadeN(nv,0,nz),null,0);
      emitLevel=night?150:0;worldPolyT([P(0,vm,top+th),P(L,vm,top+th),P(L,v1,top),P(0,v1,top)],night?'#ffe3a8':'#3c4a52',ax?shadeN(0,1,.2):shadeN(1,0,.2),null,0);emitLevel=0;
      for(const u of[0,L])worldPolyT([P(u,v0,top),P(u,vm,top+th),P(u,v1,top)],shade(b.color,.95),ax?shadeN(u?1:-1,0,0):shadeN(0,u?1:-1,0),null,0);
    }
    if(near&&d<600){const doors=Math.max(1,Math.floor(L/90));for(let i=0;i<doors;i++){const u=L*(i+.5)/doors,f=b.front,fz=base;
      const o=f===0?{x:x+(ax?u:0),y:y-.6}:f===1?{x:x+(ax?u:0),y:y+h+.6}:f===2?{x:x-.6,y:y+(ax?0:u)}:{x:x+w+.6,y:y+(ax?0:u)};
      if(ax&&f<2)worldBox(o,0,36,1,fz,fz+42,'#5a5e60');else if(!ax&&f>=2)worldBox(o,Math.PI/2,36,1,fz,fz+42,'#5a5e60');}}
    return;
  }
  if(m==='stack'){   // a tapered chimney; red and white bands at the top (it's an obstacle to aircraft); a red light by night
    const r0=Math.min(w,h)/2*.95,r1=r0*.62,sides=near?14:9,H=top-base,bandZ=top-Math.min(80,H*.18);
    matLevel=0;prismW({x:C.x,y:C.y,z:base},{x:C.x,y:C.y,z:bandZ},r0,r0+(r1-r0)*((bandZ-base)/H),sides,[1,0,0],b.color,T.concrete,64/30);
    const nb=4,bh=(top-bandZ)/nb;for(let i=0;i<nb;i++){const z0=bandZ+i*bh,ra=r0+(r1-r0)*((z0-base)/H),rb=r0+(r1-r0)*((z0+bh-base)/H);prismW({x:C.x,y:C.y,z:z0},{x:C.x,y:C.y,z:z0+bh},ra,rb,sides,[1,0,0],i%2?'#e8e6e0':'#b8362a');}
    prismW({x:C.x,y:C.y,z:top},{x:C.x,y:C.y,z:top+3},r1+1.2,r1+1.2,sides,[1,0,0],'#3a3a38',null,0,true);
    if(near)prismW({x:C.x,y:C.y,z:base+H*.55},{x:C.x,y:C.y,z:base+H*.55+2},r0*.85+2,r0*.85+2,sides,[1,0,0],'#6a6a66');
    return;
  }
  if(m==='column'){   // a distillation column: a tall cylinder, domed, with platforms ringing it and a ladder cage
    const r=Math.min(w,h)/2*.82,sides=near?12:8,zt=top-r*.5;
    matLevel=4;prismW({x:C.x,y:C.y,z:base},{x:C.x,y:C.y,z:zt},r,r,sides,[1,0,0],b.color,T.metal,64/24);matLevel=0;
    ellipsoidW({x:C.x,y:C.y,z:zt},[1,0],[0,1],r,r,r*.5,sides,3,shade(b.color,.92),0,Math.PI/2);
    worldBox({x:C.x,y:C.y},0,w*1.15,h*1.15,base,base+8,'#8a8c88');
    if(near&&d<900){for(let z=base+60;z<zt-20;z+=70)prismW({x:C.x,y:C.y,z},{x:C.x,y:C.y,z:z+1.6},r+6,r+6,sides,[1,0,0],'#c8a838');
      const a=Math.atan2(c.y-C.y,c.x-C.x)+.8;worldBox({x:C.x+Math.cos(a)*(r+3),y:C.y+Math.sin(a)*(r+3)},a+Math.PI/2,5,3,base,zt,'#c8a838');}
    if(night&&d<2500)farLight(C.x,C.y,top+2,3,'#ff2a1c',c,1.1,255);
    return;
  }
  if(m==='sphere'){   // a pressure sphere on legs
    const r=Math.min(w,h)/2*.92,cz=base+r+18;
    for(let i=0;i<8;i++){const a=i/8*Math.PI*2;worldBox({x:C.x+Math.cos(a)*r*.86,y:C.y+Math.sin(a)*r*.86},a,4,4,base,cz,'#9a9c98');}
    matLevel=4;ellipsoidW({x:C.x,y:C.y,z:cz},[1,0],[0,1],r,r,r,near?16:10,near?10:6,b.color);matLevel=0;
    if(near)prismW({x:C.x,y:C.y,z:cz-1},{x:C.x,y:C.y,z:cz+1},r+1.4,r+1.4,16,[1,0,0],'#c8a838');
    return;
  }
  if(m==='flare'){   // a flare stack: a slim pipe on a braced base, the gas flame burning at the top
    const r=Math.min(w,h)/2*.45,H=top-base;
    prismW({x:C.x,y:C.y,z:base},{x:C.x,y:C.y,z:top},r*1.4,r,8,[1,0,0],b.color,null,0,true);
    if(near)for(let i=0;i<3;i++){const a=i/3*Math.PI*2+.4;fp([{x:C.x+Math.cos(a)*60,y:C.y+Math.sin(a)*60,z:base},{x:C.x,y:C.y,z:base+H*.4},{x:C.x,y:C.y,z:base+H*.4+1.5},{x:C.x+Math.cos(a)*60,y:C.y+Math.sin(a)*60,z:base+1.5}],'#7a7e7c',1);}
    return;
  }
  if(m==='gsilo'){   // a concrete grain silo with a low cone on top
    const r=Math.min(w,h)/2*.98,sides=near?14:9,zc=top-r*.35;
    prismW({x:C.x,y:C.y,z:base},{x:C.x,y:C.y,z:zc},r,r,sides,[1,0,0],b.color,T.concrete,64/30);
    prismW({x:C.x,y:C.y,z:zc},{x:C.x,y:C.y,z:top},r,3,sides,[1,0,0],shade(b.color,.88),null,0,true);
    return;
  }
  if(m==='headhouse'){   // the mill's elevator: a tall concrete tower, a cab on top, slit windows up its face
    const z1=top-46;worldBox(C,0,w,h,base,z1,b.color,null,T.concrete,64/30);worldBox(C,0,w*.7,h*.7,z1,top,shade(b.color,.94),'#8a8a84',T.concrete,64/30);
    if(near&&d<1500){emitLevel=night?140:0;for(let z=base+40;z<z1-20;z+=60)worldBox(C,0,w+.8,h*.16,z,z+18,night?'#ffe6b0':'#3a4248');emitLevel=0;}
    if(night)farLight(C.x,C.y,top+3,3,'#ff2a1c',c,1.2,255);
    return;
  }
}
// Smoke from the stacks (drifting with the wind, puffs rising and spreading as they go) and the
// flares' flames: worked out from the clock rather than as particles, so a plume shows from kilometres off.
function drawPlumes(c,night,list){
  const t=sigTime(),wa=wind.a||0,ws=.6+wx.wind*2.2,ux=Math.cos(wa),uy=Math.sin(wa),rx=-c.sin,ry=c.cos,lit=night?.35:1;
  for(const s of list){
    const d=Math.hypot(s.x-c.x,s.y-c.y);
    if(s.k==='none')continue;
    if(s.k==='flame'){const f=.75+.25*Math.sin(t*13+s.id)*Math.sin(t*7.3+s.id*.3),hh=26*f,ww=9;emitLevel=255;
      worldPolyT([{x:s.x+rx*ww,y:s.y+ry*ww,z:s.z},{x:s.x-rx*ww,y:s.y-ry*ww,z:s.z},{x:s.x+ux*6*ws,y:s.y+uy*6*ws,z:s.z+hh}],'#ffb040',1,null,0);
      worldPolyT([{x:s.x+rx*ww*.5,y:s.y+ry*ww*.5,z:s.z},{x:s.x-rx*ww*.5,y:s.y-ry*ww*.5,z:s.z},{x:s.x+ux*4*ws,y:s.y+uy*4*ws,z:s.z+hh*.6}],'#fff0b0',1,null,1);emitLevel=0;continue;}
    const n=d<2500?24:d<8000?14:8,life=80,grey=hash3(s.id,5,31)<.35,base=night?110:grey?192:226;
    for(let i=0;i<n;i++){
      const a=((t/life+i/n+(s.id%97)/97)%1),age=a*life,rise=55*(1-Math.exp(-age/5))+age*1.1,drift=age*(ws*15+6);
      const px=s.x+ux*drift+Math.sin(age*.4+i)*10*a,py=s.y+uy*drift+Math.cos(age*.37+i)*10*a,pz=s.z+rise,sz=s.r*1.1+6+a*210;
      const al=(.58*(1-a)*Math.min(1,a*40))*(night?.6:1);if(al<.02)continue;
      const g=Math.round(base*(.94+.06*Math.sin(i*1.7+s.id))),pts=[];
      for(let k=0;k<8;k++){const an=k/8*Math.PI*2,hx=Math.cos(an)*sz,vz=Math.sin(an)*sz*.78;pts.push({x:px+rx*hx,y:py+ry*hx,z:pz+vz});}
      worldPolyT(pts,[g,g,Math.min(255,g+5),al],1,null,0);
    }
  }
  if(night)for(const s of list){   // after the smoke: a stack's red obstruction lights (the top one blinking), a flare's glow
    if(s.k==='flame'){farLight(s.x,s.y,s.z+14,18,'#ffa040',c,2.4,255);continue;}
    if(Math.sin(t*2+s.id%7)>-.3)farLight(s.x,s.y,s.z+2,9,'#ff2a1c',c,3,255);
    if(Math.hypot(s.x-c.x,s.y-c.y)<4000)farLight(s.x,s.y,s.mid,6,'#ff2a1c',c,2,255);
  }
}
// Wind turbine: a tapered white tower, the nacelle into the wind, three blades turning (about
// 15 rpm, each turbine at its own phase) and at night a red light on top, blinking with the farm.
// Near (inside DRAW_FAR) in full; past that drawFarTurbines draws the same turbine lighter.
function drawTurbine(x,y,g,yaw,ph,c,night,near,d){
  const T=W.TURBINE,hub=g+T.hub,t=performance.now()/1000,px=d*1.1/frameFocal;   // one pixel, in world units, at this distance
  const sx=-Math.sin(yaw),sy=Math.cos(yaw),fx=Math.cos(yaw),fy=Math.sin(yaw);
  if(near){
    prismW({x,y,z:g-2},{x,y,z:hub-14},T.base/2,T.base*.29,12,[1,0,0],'#e6e8e5');
    worldBox({x:x-fx*12,y:y-fy*12},yaw,100,36,hub-16,hub+18,'#e1e3e0');   // the nacelle
  }else{   // a tapered strip facing the camera
    const rx=-c.sin,ry=c.cos,w0=Math.max(T.base/2,px),w1=Math.max(T.base*.29,px*.8);
    worldPolyT([{x:x-rx*w0,y:y-ry*w0,z:g},{x:x+rx*w0,y:y+ry*w0,z:g},{x:x+rx*w1,y:y+ry*w1,z:hub},{x:x-rx*w1,y:y-ry*w1,z:hub}],'#dfe2df',shadeN(rx,ry,0)*.95+.05,null,0);
  }
  const H={x:x+fx*44,y:y+fy*44,z:hub},th=t*1.6+ph,bw=Math.max(1,px/5);   // blade chord scale: true size near, at least a pixel or so far off
  for(let k=0;k<3;k++){
    const a=th+k*2.0944,dx=Math.cos(a),dz=Math.sin(a),ux=-Math.sin(a),uz=Math.cos(a),L=T.blade;   // along the blade, and across it, in the rotor plane
    const P=(along,across)=>({x:H.x+sx*(dx*along+ux*across),y:H.y+sy*(dx*along+ux*across),z:H.z+dz*along+uz*across});
    worldPolyT([P(14,-9*bw),P(L*.22,-15*bw),P(L,-3.5*bw),P(L,1.5*bw),P(L*.22,8*bw),P(14,7*bw)],'#eef0ed',shadeN(fx,fy,.3),null,0);
  }
  if(near)prismW({x:H.x-fx*6,y:H.y-fy*6,z:hub},{x:H.x+fx*14,y:H.y+fy*14,z:hub},13,4,10,[0,0,1],'#e9ebe8');   // the spinner
  if(night&&Math.sin(t*2.6+Math.floor(x/9000)*1.7)>.2)farLight(x-fx*12,y-fy*12,hub+20,near?6:8,'#ff2a18',c,1.8);
}
function drawModel(b,c,night,near){
  const{x,y,w,h,base,top}=b,C=cxy(b),m=b.model;
  if(m==='turbine'){drawTurbine(C.x,C.y,base,b.yaw,b.ph,c,night,true,Math.hypot(C.x-c.x,C.y-c.y));return;}
  if(m==='pier'){   // a viaduct pier: a column along the line and a cap under the deck
    const a=b.heading||0;worldBox(C,a,16,26,base-2,top-9,'#b4b6b1',null,T.concrete,64/40);worldBox(C,a,22,130,top-9,top,'#aaaca7','#a2a49f',T.concrete,64/40);return;}
  if(m==='stationHall'){   // the hall under the deck: glass walls with doors in the long sides, lit ceiling panels, fare gates inside
    const st=W.stationByKey(b.station);if(!st)return;
    const G=W.stationGeom(st),S=W.STN,hh=S.hallHalf,w=G.w,X=u=>st.x+u,Y=v=>st.y+v,zt=top,d=Math.hypot(C.x-c.x,C.y-c.y);
    const glass=(u0,v0,u1,v1)=>{const g0=groundZ(X(u0),Y(v0)),g1=groundZ(X(u1),Y(v1));worldPolyT([{x:X(u0),y:Y(v0),z:g0},{x:X(u1),y:Y(v1),z:g1},{x:X(u1),y:Y(v1),z:zt},{x:X(u0),y:Y(v0),z:zt}],night?[255,226,170,.55]:[120,150,165,.5],1,null,1);};
    for(const sv of[-w/2,w/2]){let u=-hh;for(const du of S.doors){glass(u,sv,du-S.doorHalf,sv);u=du+S.doorHalf;}glass(u,sv,hh,sv);
      for(const du of S.doors){for(const e of[-1,1])worldBox({x:X(du+e*S.doorHalf),y:Y(sv)},0,3,3,groundZ(X(du),Y(sv)),zt,'#3b3e40');worldBox({x:X(du),y:Y(sv)},0,2*S.doorHalf,3,zt-14,zt,'#3b3e40');
        emitLevel=night?210:0;worldBox({x:X(du),y:Y(sv+Math.sign(sv)*1.5)},0,2*S.doorHalf-10,1,zt-12,zt-3,'#c8102e');emitLevel=0;}}
    for(const su of[-hh,hh])glass(su,-w/2,su,w/2);
    if(d<1400){   // mullions every 6 m, a transom
      for(let u=-hh;u<=hh;u+=60)for(const sv of[-w/2,w/2])if(!S.doors.some(du=>Math.abs(u-du)<S.doorHalf+2))worldBox({x:X(u),y:Y(sv)},0,2,2,groundZ(X(u),Y(sv)),zt,'#c8ccce');
      for(const sv of[-w/2,w/2])worldBox({x:X(0),y:Y(sv)},0,2*hh,2,zt-16,zt-14,'#c8ccce');
    }
    if(d<1400){   // the floor: pale terrazzo following the ground, a darker band round the walls
      for(let u=-hh;u<hh;u+=60)for(let v=-w/2;v<w/2;v+=65){const u1=Math.min(hh,u+60),v1=Math.min(w/2,v+65),q=(a,bq)=>({x:X(a),y:Y(bq),z:groundZ(X(a),Y(bq))+.8});
        worldPolyT([q(u,v),q(u1,v),q(u1,v1),q(u,v1)],(Math.floor(u/60)+Math.floor(v/65))&1?'#d4cfc4':'#cbc5b9',shadeN(0,0,1),T.concrete,1,64/40,64/40);}
    }
    if(d<900){
      emitLevel=night?230:110;for(let u=-hh+40;u<hh;u+=70)for(let v=-w/2+40;v<w/2-20;v+=80){if(G.wells.some(q=>u>S.well.u0-10&&u<S.well.u0+S.well.run+10&&Math.abs(v-q.c)<S.well.w/2+10))continue;worldPolyT([{x:X(u-12),y:Y(v-6),z:zt-.4},{x:X(u-12),y:Y(v+6),z:zt-.4},{x:X(u+12),y:Y(v+6),z:zt-.4},{x:X(u+12),y:Y(v-6),z:zt-.4}],'#fffaf0',1,null,3);}emitLevel=0;
      for(let v=-w/2+30;v<w/2-20;v+=24)worldBox({x:X(-88),y:Y(v)},0,14,3,groundZ(X(-88),Y(v)),groundZ(X(-88),Y(v))+10,'#9aa3a8','#5a6266');   // fare gates, between the machines and the escalators
    }
    return;}
  if(m==='shed'||m==='garage'||m==='kennelHouse'){
    worldBox(C,0,w,h,base,top,b.color,null,m==='shed'?T.bark:null,64/30);
    pitchedRoof(b,{ridgeH:Math.min(w,h)*.36,roofCol:m==='shed'?'#4a4f55':ROOF_COLS[Math.floor(hash3(b.id,2,71)*ROOF_COLS.length)]},c);
    const sd=bSide(b,b.front);if(!near||!sd.facing(c))return;
    if(m==='garage'){sidePanel(sd,sd.len*.12,sd.len*.88,base+.5,base+22,'#d4d2ca');for(let z=base+4;z<base+22;z+=4.5)sidePanel(sd,sd.len*.12,sd.len*.88,z,z+.5,'#a8a69e',.7,1.4);}
    else sidePanel(sd,sd.len*.35,sd.len*.65,base+.5,base+17,'#3a2e24');
    return;
  }
  if(m==='container'){
    const n=b.cols?b.cols.length:1,hz=(top-base)/n;
    for(let i=0;i<n;i++){const col=b.cols?b.cols[i]:b.color;matLevel=4;worldBox(C,0,w,h,base+i*hz,base+(i+1)*hz-.5,col,shade(col,.8),T.metal,64/10);matLevel=0;
      if(near){const end=w>=h?(c.x<x?2:3):(c.y<y?0:1),sd=bSide(b,end);if(sd.facing(c))for(const f of[.33,.66])sidePanel(sd,sd.len*f-.4,sd.len*f+.4,base+i*hz+1,base+(i+1)*hz-1.5,shade(col,.55),.6,1.4);}}
    return;
  }
  if(m==='storage'){
    matLevel=4;worldBox(C,0,w,h,base,top,b.color,'#9aa0a2',T.metal,64/20);matLevel=0;
    if(!near)return;
    for(const s of w>=h?[0,1]:[2,3]){const sd=bSide(b,s);if(!sd.facing(c))continue;for(let a=10;a+20<sd.len-6;a+=30)sidePanel(sd,a,a+20,base+.5,base+21,b.door||'#d2692a');}
    return;
  }
  if(m==='island'){
    worldBox(C,0,w,h,base,base+2,'#c8c8c0');
    const along=h>w;for(const f of[.3,.7]){const p=along?{x:C.x,y:y+h*f}:{x:x+w*f,y:C.y};worldBox(p,along?Math.PI/2:0,7,5,base+2,base+16,'#e8e8e2',b.brand||'#c0392b');
      if(near){emitLevel=night?160:0;worldBox(p,along?Math.PI/2:0,7.4,5.4,base+11,base+14,b.brand||'#c0392b');emitLevel=0;}}
    return;
  }
  if(m==='cabin'||m==='mobile'){
    worldBox(C,0,w,h,base+(m==='mobile'?3:1),top,b.color,shade(b.color,.86),null);
    worldBox(C,0,w-1,h-1,base,base+(m==='mobile'?3.2:1.2),'#3a3c3e');
    if(!near)return;
    for(let s=0;s<4;s++){const sd=bSide(b,s);if(!sd.facing(c))continue;
      if(m==='mobile'&&b.stripe)sidePanel(sd,1,sd.len-1,top-9,top-7,b.stripe,.6,1.2);
      emitLevel=night?120:0;for(let a=8;a+12<sd.len-4;a+=sd.len>80?30:22)sidePanel(sd,a,a+11,base+13,base+22,night?'#e8d8a0':'#2c3438',.6,1.4);emitLevel=0;}
    return;
  }
  if(m==='frame'){
    const lv=b.levels,FH=(top-base)/lv,cols=[];
    for(let i=0,nu=Math.max(2,Math.round(w/60));i<=nu;i++)for(let j=0,nv=Math.max(2,Math.round(h/60));j<=nv;j++)cols.push({x:x+2+(w-4)*i/nu,y:y+2+(h-4)*j/nv});
    for(let k=1;k<=lv;k++){const z=base+k*FH;worldBox(C,0,w,h,z-2.2,z,'#b8bab4','#a8aaa4',T.concrete,64/40);}
    for(const q of cols)worldBox(q,0,3.4,3.4,base,top-(near?0:2),'#a4a6a0');
    if(b.done)worldBox(C,0,w-2,h-2,base,base+b.done*FH,'#8f8c84',null,T.facadeIndustrial,64/30);
    if(near)for(const q of cols.slice(0,6))worldBox(q,0,.8,.8,top,top+10,'#7a4a32');   // rebar sticking out of the top
    return;
  }
  if(INDUSTRY_MODELS.has(m)){drawIndustry(b,c,night,near,C);return;}
  if(m==='tank'||m==='silo'){
    const r=Math.min(w,h)/2*(m==='silo'?.94:.97),A={x:C.x,y:C.y,z:base},Bt={x:C.x,y:C.y,z:m==='silo'?top-r*.5:top};
    matLevel=4;prismW(A,Bt,r,r,near?16:10,[1,0,0],b.color,T.metal,64/24,m==='tank');matLevel=0;
    if(m==='silo')ellipsoidW({x:C.x,y:C.y,z:Bt.z},[1,0],[0,1],r,r,r*.55,near?12:8,3,shade(b.color,.9),0,Math.PI/2);
    else{for(let i=0;i<12;i++){const a0=i/12*Math.PI*2,a1=(i+1)/12*Math.PI*2;worldPolyT([{x:C.x+Math.cos(a0)*r,y:C.y+Math.sin(a0)*r,z:top},{x:C.x+Math.cos(a1)*r,y:C.y+Math.sin(a1)*r,z:top},{x:C.x,y:C.y,z:top+r*.12}],shade(b.color,.92),shadeN(Math.cos((a0+a1)/2)*.3,Math.sin((a0+a1)/2)*.3,.95),null,0);}}
    if(near){const a=Math.atan2(c.y-C.y,c.x-C.x)+.6;worldBox({x:C.x+Math.cos(a)*(r+1),y:C.y+Math.sin(a)*(r+1)},a+Math.PI/2,3,1.2,base,Bt.z,'#6a6e70');
      for(let z=base+24;z<Bt.z-4;z+=26)prismW({x:C.x,y:C.y,z},{x:C.x,y:C.y,z:z+1.2},r+.4,r+.4,near?16:10,[1,0,0],shade(b.color,.78));}
    return;
  }
  if(m==='greenhouse'){
    emitLevel=night?60:0;worldBox(C,0,w,h,base,top,'#cfe0dc','#dbe8e4');emitLevel=0;
    pitchedRoof(b,{ridgeH:Math.min(w,h)*.35,roofCol:'#c8dcd8'},c);
    if(near)for(let s=0;s<4;s++){const sd=bSide(b,s);if(!sd.facing(c))continue;for(let a=0;a<=sd.len;a+=13)sidePanel(sd,a-.5,a+.5,base,top,'#f4f6f4',.6,1.3);sidePanel(sd,0,sd.len,top-1,top,'#f4f6f4',.6,1.3);}
    return;
  }
  if(m==='church'){
    worldBox(C,0,w,h,base,top,b.color,null,T.concrete,64/30);
    pitchedRoof(b,{ridgeH:Math.min(w,h)*.62,roofCol:'#4a4f55'},c);
    if(!near)return;
    for(let s=0;s<4;s++){const sd=bSide(b,s);if(!sd.facing(c))continue;
      const long=sd.len>Math.min(w,h)+1;emitLevel=night?90:0;
      if(long)for(let a=24;a+10<sd.len-14;a+=34){sidePanel(sd,a,a+10,base+16,base+44,night?'#d8b860':'#2c3036',.6,1.4);fp([sd.P(a,base+44,.6),sd.P(a+10,base+44,.6),sd.P(a+5,base+50,.6)],night?'#d8b860':'#2c3036',sd.mul,1.4);}
      emitLevel=0;
      if(s===b.front)sidePanel(sd,sd.len/2-8,sd.len/2+8,base+.5,base+26,'#4a3426');
    }
    return;
  }
  if(m==='steeple'){
    const tb=base+(top-base)*.6,sp=top+(top-base)*.25;
    worldBox(C,0,w,h,base,tb,b.color,shade(b.color,.85),T.concrete,64/30);
    if(near)for(let s=0;s<4;s++){const sd=bSide(b,s);if(!sd.facing(c))continue;sidePanel(sd,sd.len*.3,sd.len*.7,tb-26,tb-8,'#1f2226');fp([sd.P(sd.len*.3,tb-8),sd.P(sd.len*.7,tb-8),sd.P(sd.len*.5,tb-3)],'#1f2226',sd.mul,1);
      emitLevel=night?140:0;const cc=sd.P(sd.len/2,tb-40,.7);prismW({x:cc.x,y:cc.y,z:cc.z},{x:cc.x+sd.nx*.3,y:cc.y+sd.ny*.3,z:cc.z},7,7,12,[0,0,1],night?'#f0e0b0':'#e8e4d8');emitLevel=0;}
    const P=[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
    for(let i=0;i<4;i++){const a=P[i],e=P[(i+1)%4],mx=(a.x+e.x)/2-C.x,my=(a.y+e.y)/2-C.y,l=Math.hypot(mx,my);worldPolyT([{...a,z:tb},{...e,z:tb},{x:C.x,y:C.y,z:sp}],'#4a4f55',shadeN(mx/l*.8,my/l*.8,.5),null,0);}
    worldBox(C,0,1.4,1.4,sp,sp+14,'#c8b070');worldBox({x:C.x,y:C.y},b.front<2?0:Math.PI/2,8,1.4,sp+8,sp+10,'#c8b070');
    return;
  }
  if(m==='diner'){
    matLevel=4;worldBox(C,0,w,h,base,top,b.color,'#9aa0a2',T.metal,64/16);matLevel=0;
    for(let s=0;s<4;s++){const sd=bSide(b,s);if(!sd.facing(c))continue;sidePanel(sd,0,sd.len,base+5,base+8,b.stripe,.6,1.2);
      if(near){emitLevel=night?200:0;sidePanel(sd,4,sd.len-4,base+11,base+24,night?'#f0dca0':'#3a4a52',.6,1.3);emitLevel=0;}}
    emitLevel=night?230:0;const sd=bSide(b,b.front),p=sd.P(sd.len/2,top,-8);worldBox({x:p.x,y:p.y},b.front<2?0:Math.PI/2,46,3,top,top+14,b.stripe);emitLevel=0;
    return;
  }
  if(m==='motel'){
    worldBox(C,0,w,h,base,top,b.color,shade(b.color,.8),T.concrete,64/40);
    worldBox(C,0,w+3,h+3,top-2.5,top+1,shade(b.color,.72));
    const sd=bSide(b,b.front);if(!sd.facing(c))return;
    const fz=base+(top-base)/2,walk=[sd.P(0,fz,0),sd.P(sd.len,fz,0),sd.P(sd.len,fz,10),sd.P(0,fz,10)];
    fp(walk,'#b8b4aa',shadeN(0,0,1),1);fp(walk.map(q=>({...q,z:fz-1.2})),'#8a867e',.5,1);
    for(const q of[0,sd.len])fp([sd.P(q,fz,10),sd.P(q,fz,10.5),sd.P(q,fz+10,10.5),sd.P(q,fz+10,10)],'#e8e6e0',sd.mul,1.3);
    fp([sd.P(0,fz+9,10),sd.P(sd.len,fz+9,10),sd.P(sd.len,fz+10,10),sd.P(0,fz+10,10)],'#e8e6e0',sd.mul,1.3);
    for(let i=0;i<sd.len/6;i++){const a=i*6;fp([sd.P(a,fz,10),sd.P(a+.6,fz,10),sd.P(a+.6,fz+9,10),sd.P(a,fz+9,10)],'#d8d6d0',sd.mul,1.3);}
    if(!near)return;
    for(const z0 of[base,fz])for(let a=12;a+12<sd.len-6;a+=34){sidePanel(sd,a,a+10,z0+.5,z0+19,b.doorCol||'#8a3a2a');emitLevel=night?150:0;sidePanel(sd,a+14,a+26,z0+9,z0+18,night?'#f0d8a0':'#3a4a52');emitLevel=0;}
    return;
  }
  if(m==='showroom'){
    emitLevel=night?150:0;worldBox(C,0,w,h,base,top,night?'#cfe0e8':'#40525c','#d8dad6');emitLevel=0;
    worldBox(C,0,w+2,h+2,top-6,top+.5,'#e8eae6');
    if(near)for(let s=0;s<4;s++){const sd=bSide(b,s);if(!sd.facing(c))continue;for(let a=0;a<=sd.len;a+=24)sidePanel(sd,a-.6,a+.6,base,top-6,'#e8eae6',.6,1.3);}
    return;
  }
  worldBox(C,0,w,h,base,top,b.color);
}

// ---- lot furniture ----------------------------------------------------------------------
const CROP_COLS=[['#6a8a3a','#4f6e2c'],['#8a7a3a','#a8984a'],['#5a7a4a','#7a9a5a'],['#7a5a3a','#5a8a3a'],['#6f8f4a','#c8b060']];
const PLAY_COLS=['#d84a3a','#2a7ab8','#e0b030','#3a9a5a','#8a4ab0'];
const at=(p,a,d,s=0)=>({x:p.x+Math.cos(a)*d-Math.sin(a)*s,y:p.y+Math.sin(a)*d+Math.cos(a)*s});
function drawItem(it,L,c,night,d){
  const g=it.x!==undefined?groundZ(it.x,it.y):0;
  switch(it.t){
    case'pool':surfaceRect(it.x-4,it.y-4,it.w+8,it.h+8,.7,'#d8d4c8',3.6,'slabs',64/20);surfaceRect(it.x,it.y,it.w,it.h,.9,'#4ea8cc',4,'water',64/30);break;


    case'beds':surfaceRect(it.x,it.y,it.w,it.h,.6,'#5a4630',2.6,'gravel',64/20);if(d<700){const n=Math.max(2,Math.floor((it.rows?it.h:it.w)/9));for(let i=0;i<n;i++){const f=(i+.5)/n;if(it.rows)surfaceRect(it.x+3,it.y+it.h*f-1.6,it.w-6,3.2,.95,'#5a8a3a',3);else surfaceRect(it.x+it.w*f-1.6,it.y+3,3.2,it.h-6,.95,'#5a8a3a',3);}}break;
    case'line':{for(const[px,py]of[[it.x0,it.y0],[it.x1,it.y1]])worldBox({x:px,y:py},0,.8,.8,groundZ(px,py),groundZ(px,py)+17,'#8a8e90');
      if(d<500){const z=groundZ(it.x0,it.y0)+16.5;fp([{x:it.x0,y:it.y0,z},{x:it.x1,y:it.y1,z},{x:it.x1,y:it.y1,z:z+.3},{x:it.x0,y:it.y0,z:z+.3}],'#d0d0d0',1);
        for(let i=1;i<6;i++){const t=i/6,px=it.x0+(it.x1-it.x0)*t,py=it.y0+(it.y1-it.y0)*t,cl=PLAY_COLS[(it.seed+i)%5],L2=Math.hypot(it.x1-it.x0,it.y1-it.y0),ux=(it.x1-it.x0)/L2*2.5,uy=(it.y1-it.y0)/L2*2.5,hh=5+hash3(it.seed,i,3)*5;
          fp([{x:px-ux,y:py-uy,z},{x:px+ux,y:py+uy,z},{x:px+ux,y:py+uy,z:z-hh},{x:px-ux,y:py-uy,z:z-hh}],i%2?cl:'#e8e8e4',.9,1);}}break;}
    case'patio':surfaceRect(it.x,it.y,it.w,it.h,.7,'#b8b0a0',3.4,'slabs',64/20);break;
    case'stone':{const hh=it.s===2?16:it.s===1?11:8;worldBox(it,it.a+Math.PI/2,it.s===2?5:6,it.s===2?5:1.6,g,g+hh,it.s===2?'#d8d6d0':'#9a9a96');if(it.s===2)worldBox(it,it.a+Math.PI/2,9,1.6,g+hh-5,g+hh-3,'#d8d6d0');break;}
    case'canopy':{const z=groundZ(it.x+it.w/2,it.y+it.h/2)+50,m={x:it.x+it.w/2,y:it.y+it.h/2};
      for(const[fx,fy]of[[.15,.25],[.85,.25],[.15,.75],[.85,.75]])worldBox({x:it.x+it.w*fx,y:it.y+it.h*fy},0,3,3,z-50,z,'#e8e8e4');
      worldBox(m,0,it.w,it.h,z,z+6,it.col,'#e8e8e4');worldBox(m,0,it.w+.6,it.h+.6,z+1,z+5,'#f4f4f0');
      if(c.z<z){emitLevel=night?220:0;worldPolyT([{x:it.x,y:it.y,z},{x:it.x+it.w,y:it.y,z},{x:it.x+it.w,y:it.y+it.h,z},{x:it.x,y:it.y+it.h,z}],night?'#fff4d8':'#d8d8d4',.7,null,0);emitLevel=0;}
      if(night)lightPool(m.x,m.y,Math.max(it.w,it.h)*.6,90);break;}
    case'pricesign':worldBox(it,it.a,3,3,g,g+48,'#8a8e90');worldBox(it,it.a+Math.PI/2,18,3,g+48,g+72,it.col);emitLevel=night?200:0;for(let i=0;i<3;i++)worldBox(it,it.a+Math.PI/2,13,3.3,g+51+i*5.5,g+54+i*5.5,'#f4f4ee');emitLevel=0;break;
    case'polesign':{const H=it.h||70;worldBox(it,it.a,3,3,g,g+H,'#7a7e80');emitLevel=night?220:0;worldBox(it,it.a+Math.PI/2,26,4,g+H,g+H+16,it.col,'#e8e4d8');if(it.motel){worldBox(it,it.a+Math.PI/2,16,3.6,g+H-10,g+H-3,night?'#ff4030':'#a83020');}emitLevel=0;break;}
    case'bunting':{const z0=groundZ(it.x0,it.y0)+18,L2=Math.hypot(it.x1-it.x0,it.y1-it.y0),n=Math.floor(L2/8);if(d>900)break;
      for(const[px,py]of[[it.x0,it.y0],[it.x1,it.y1]])worldBox({x:px,y:py},0,1,1,z0-18,z0+2,'#8a8e90');
      for(let i=0;i<n;i++){const t0=i/n,t1=(i+.8)/n,sag=Math.sin(Math.PI*(t0+t1)/2)*5,ax=it.x0+(it.x1-it.x0)*t0,ay=it.y0+(it.y1-it.y0)*t0,bx=it.x0+(it.x1-it.x0)*t1,by=it.y0+(it.y1-it.y0)*t1;
        fp([{x:ax,y:ay,z:z0-sag},{x:bx,y:by,z:z0-sag},{x:(ax+bx)/2,y:(ay+by)/2,z:z0-sag-5}],PLAY_COLS[(i+it.seed)%5],1,1);}break;}
    case'flag':worldBox(it,0,1,1,g,g+42,'#c8ccc8');{const q=it;fp([{x:q.x,y:q.y,z:g+42},{x:q.x+14,y:q.y,z:g+41},{x:q.x+14,y:q.y,z:g+33},{x:q.x,y:q.y,z:g+34}],it.col,1,1);}break;
    case'crane':{const top=g+it.h,a=it.a;worldBox(it,0,7,7,g,top,it.col,null,null);if(d<900)for(let z=g+12;z<top;z+=12)worldBox(it,0,7.6,7.6,z,z+1,shade(it.col,.7));
      const j=at(it,a,it.jib/2-6);worldBox(j,a,it.jib,5,top,top+5,it.col);const cj=at(it,a,-26);worldBox(cj,a,40,5,top,top+5,it.col);worldBox(at(it,a,-40),a,12,8,top-6,top+4,'#6a6e70');
      worldBox(it,a,8,8,top-10,top,'#e8e6e0');worldBox(it,0,1.4,1.4,top+5,top+24,it.col);const hk=at(it,a,it.jib*.6);worldBox(hk,0,.4,.4,top-70,top,'#2a2a2a');worldBox(hk,0,3,3,top-74,top-70,'#e0b020');break;}
    case'pile':{if(it.k==='sand'||it.k==='gravel'){prismW({x:it.x,y:it.y,z:g},{x:it.x,y:it.y,z:g+11},12,2,10,[1,0,0],it.k==='sand'?'#c8b080':'#8a8478',null,0,true);}
      else if(it.k==='pipes'){for(let i=0;i<3;i++){const q=at(it,it.a+Math.PI/2,0,(i-1)*5),e=at(q,it.a,24),s0=at(q,it.a,-24);prismW({...s0,z:g+2.5},{...e,z:g+2.5},2.5,2.5,8,[0,0,1],'#7a7e80');}}
      else if(it.k==='rebar')worldBox(it,it.a,44,6,g,g+3,'#7a4a32');
      else{worldBox(it,it.a,14,12,g,g+2,'#9a7a58');worldBox(it,it.a,12,11,g+2,g+10,'#a0523a');}break;}
    case'lumber':{const col=it.pipe?'#8a8e90':'#b89a6a';worldBox(it,it.a,it.l,14,g,g+2,'#6a5a48');worldBox(it,it.a,it.l-2,12,g+2,g+2+it.h,col,shade(col,1.08),it.pipe?null:T.bark,64/20);break;}
    case'piperack':{   // portal frames every 6 m carrying a bundle of pipes (insulated silver, yellow gas, red fire main, grey)
      const dx=it.x1-it.x0,dy=it.y1-it.y0,L2=Math.hypot(dx,dy)||1,ux=dx/L2,uy=dy/L2,nx=-uy,ny=ux,g0=groundZ(it.x0,it.y0),hh=it.h||44,half=12;
      for(let t=0;t<=L2;t+=60){const px=it.x0+ux*t,py=it.y0+uy*t,gz=groundZ(px,py);for(const sd of[-1,1])worldBox({x:px+nx*half*sd,y:py+ny*half*sd},Math.atan2(uy,ux),2.4,2.4,gz,g0+hh,'#7d8a8c');
        if(d<700)worldBox({x:px,y:py},Math.atan2(uy,ux),2.4,2*half+4,g0+hh-2,g0+hh,'#7d8a8c');}
      const cols=['#c8ccc8','#d8b840','#b8382c','#8a8e90','#a8b0a8'],n=it.n||3;
      for(let i=0;i<n;i++){const o=(i-(n-1)/2)*(2*half-4)/Math.max(1,n-1),r=i===0?3.2:2.2,z=g0+hh+r;prismW({x:it.x0+nx*o,y:it.y0+ny*o,z},{x:it.x1+nx*o,y:it.y1+ny*o,z},r,r,d<500?8:5,[0,0,1],cols[i%cols.length]);}
      break;}
    case'conveyor':{   // a covered conveyor gallery from the elevator down to the mill, on trestles
      const g0=groundZ(it.x0,it.y0),g1=groundZ(it.x1,it.y1),A={x:it.x0,y:it.y0,z:g0+it.z0},B={x:it.x1,y:it.y1,z:g1+it.z1};
      prismW(A,B,10,10,4,[0,0,1],'#b4b0a4',null,0,true,.7);
      const L2=Math.hypot(B.x-A.x,B.y-A.y);for(let t=60;t<L2-30;t+=90){const f=t/L2,px=A.x+(B.x-A.x)*f,py=A.y+(B.y-A.y)*f,z=A.z+(B.z-A.z)*f;worldBox({x:px,y:py},Math.atan2(B.y-A.y,B.x-A.x),3,14,groundZ(px,py),z-8,'#8a8c88');}
      break;}
    case'bund':{   // the low concrete wall round a tank farm
      const z=groundZ(it.x+it.w/2,it.y+it.h/2),H=11;
      worldBox({x:it.x+it.w/2,y:it.y+1.5},0,it.w,3,z,z+H,'#a8a69e',null,T.concrete,64/20);worldBox({x:it.x+it.w/2,y:it.y+it.h-1.5},0,it.w,3,z,z+H,'#a8a69e',null,T.concrete,64/20);
      worldBox({x:it.x+1.5,y:it.y+it.h/2},Math.PI/2,it.h,3,z,z+H,'#a8a69e',null,T.concrete,64/20);worldBox({x:it.x+it.w-1.5,y:it.y+it.h/2},Math.PI/2,it.h,3,z,z+H,'#a8a69e',null,T.concrete,64/20);
      break;}
    case'pipes':{const z=groundZ(it.x0,it.y0)+8;prismW({x:it.x0,y:it.y0,z},{x:it.x1,y:it.y1,z},2.6,2.6,8,[0,0,1],'#8a8e90');const L2=Math.hypot(it.x1-it.x0,it.y1-it.y0);for(let t=20;t<L2;t+=40){const px=it.x0+(it.x1-it.x0)*t/L2,py=it.y0+(it.y1-it.y0)*t/L2;worldBox({x:px,y:py},0,2,2,z-8,z,'#6a6e70');}break;}

    case'net':{const z=groundZ(it.x0,it.y0);for(const[px,py]of[[it.x0,it.y0],[it.x1,it.y1]])worldBox({x:px,y:py},0,1.2,1.2,z,z+11,'#5a5e60');fp([{x:it.x0,y:it.y0,z:z+2},{x:it.x1,y:it.y1,z:z+2},{x:it.x1,y:it.y1,z:z+10},{x:it.x0,y:it.y0,z:z+10}],'#2a2e30',.8,1);fp([{x:it.x0,y:it.y0,z:z+9.4},{x:it.x1,y:it.y1,z:z+9.4},{x:it.x1,y:it.y1,z:z+10.4},{x:it.x0,y:it.y0,z:z+10.4}],'#f0f0ea',1,1.3);break;}



    case'sandbox':worldBox({x:it.x+it.w/2,y:it.y+it.h/2},0,it.w,it.h,g,g+2.4,'#8a6a48');surfaceRect(it.x+1.5,it.y+1.5,it.w-3,it.h-3,2.2,'#d8c890',3.5,'gravel',64/20);break;


    case'plot':{const cc=CROP_COLS[it.crop%CROP_COLS.length];surfaceRect(it.x,it.y,it.w,it.h,.5,'#6a5238',2.5,'gravel',64/24);if(d<900){const n=Math.floor((it.rows?it.h:it.w)/8);for(let i=0;i<n;i++){const f=(i+.5)/n;if(it.rows)surfaceRect(it.x+3,it.y+it.h*f-1.8,it.w-6,3.6,.9,cc[i%2],3);else surfaceRect(it.x+it.w*f-1.8,it.y+3,3.6,it.h-6,.9,cc[i%2],3);}}break;}
    case'bale':if(it.round)prismW({...at(it,it.a,-5.5),z:g+6},{...at(it,it.a,5.5),z:g+6},6,6,10,[0,0,1],'#c8b066',null,0,true);else worldBox(it,it.a,12,6,g,g+5,'#d0b870');break;
    case'trough':worldBox(it,it.a,20,6,g,g+5,'#8a8e90','#5a7a8a');break;
    case'pole':{   // a wooden utility pole, its crossarm across the road and three wires sagging to the next pole
      const H=it.tall?118:96,pd=Math.hypot(it.x-c.x,it.y-c.y),px=pd*1.1/frameFocal;
      if(pd>2400)break;
      worldBox(it,it.a,Math.max(2.6,px),Math.max(2.6,px),g-1,g+H,'#6b5a46');
      if(pd<1600)worldBox(it,it.a+Math.PI/2,24,Math.max(1.6,px),g+H-8,g+H-5.6,'#5e4f3e');
      if(it.x1===undefined||pd>1100)break;
      const g1=groundZ(it.x1,it.y1),ux=-Math.sin(it.a),uy=Math.cos(it.a),wl=Math.hypot(it.x1-it.x,it.y1-it.y),sag=wl*.018,th=Math.max(.35,px*.8);
      for(const o of[-10,0,10]){
        const A={x:it.x+ux*o,y:it.y+uy*o,z:g+H-5},B={x:it.x1+ux*o,y:it.y1+uy*o,z:g1+H-5},n=pd<400?8:4;
        // a ribbon turned to face the camera: across the wire and the line of sight
        const vx=(A.x+B.x)/2-c.x,vy=(A.y+B.y)/2-c.y,vz=(A.z+B.z)/2-c.z,wx=B.x-A.x,wy=B.y-A.y,wz=B.z-A.z;
        let nx=wy*vz-wz*vy,ny=wz*vx-wx*vz,nz=wx*vy-wy*vx;const nl=Math.hypot(nx,ny,nz)||1;nx*=th/nl;ny*=th/nl;nz*=th/nl;
        const Q=t=>({x:A.x+wx*t,y:A.y+wy*t,z:A.z+wz*t-4*sag*t*(1-t)});
        for(let k=0;k<n;k++){const a=Q(k/n),b2=Q((k+1)/n);fp([{x:a.x-nx,y:a.y-ny,z:a.z-nz},{x:b2.x-nx,y:b2.y-ny,z:b2.z-nz},{x:b2.x+nx,y:b2.y+ny,z:b2.z+nz},{x:a.x+nx,y:a.y+ny,z:a.z+nz}],'#2b2d2e',.8);}
      }
      break;}
    case'billboard':{for(const s of[-18,18])worldBox(at(it,it.a+Math.PI/2,s),0,2,2,g,g+30,'#6a6e70');const m=it;worldBox(m,it.a+Math.PI/2,64,2,g+30,g+54,'#e8e6e0');
      const fr=at(m,it.a,1.2);emitLevel=night?120:0;worldBox(fr,it.a+Math.PI/2,60,.4,g+32,g+52,it.col);worldBox(at(fr,it.a,.3,(hash3(it.seed,1,1)-.5)*30),it.a+Math.PI/2,18,.4,g+36,g+48,'#f4f4ee');emitLevel=0;break;}
  }
}
const LIVE_ITEM=new Set(['pole','canopy']);   // (v21.29) lot items drawn each frame: wires that face the camera, a canopy's underside and light
function drawLotItems(c,night){
  for(const L of W.LOTS){
    if(!L.items||!L.items.length)continue;
    const cx=L.x+L.w/2,cy=L.y+L.h/2,rad=Math.hypot(L.w,L.h)/2,d=Math.hypot(cx-c.x,cy-c.y)-rad,big=L.k==='site'||L.k==='forecourt'||L.k==='verge'||L.k==='plant'||L.k==='works'||L.k==='tankfarm';
    if(d>(big?2400:L.k==='cemetery'?700:1100)||!inFrustum(cx,cy,rad+80))continue;
    const kept=propKept(L);   // (v21.29) in its props mesh but for what turns to the camera or lights the ground
    for(const it of L.items){if(kept&&!LIVE_ITEM.has(it.t))continue;if(d>500&&(it.t==='beds'||it.t==='plot'||it.t==='stone'||it.t==='bbq'||it.t==='kennel'||it.t==='springer'))continue;drawItem(it,L,c,night,d);}
  }
}
// Drive-in multi-storey car park (see the deck notes in world.js): floors with undersides you
// see from below, the helix ramps, the core wall, low walls that follow the ramps, columns,
// the gate, painted bays and (at night) lights under every floor. Parked cars are real vehicles.
function drawDeck(b,c,night,near){
  const D=b.deck,{base,top}=b,FH=W.DECK_FH,T=W.DECK_T,WL=W.DECK_WALL,CW=W.DECK_CORE/2,SL=W.DECK_SLAB,L=D.L,Wd=D.W,n=D.n;
  const P=(u,v,z)=>{const p=W.deckXY(b,u,v);return{x:p.x,y:p.y,z};};
  const cam=W.deckUV(b,c.x,c.y),tex=gtex(T.concrete),dens=64/40;
  const nU=shadeN(D.ux,D.uy,0),nUm=shadeN(-D.ux,-D.uy,0),nV=shadeN(D.vx,D.vy,0),nVm=shadeN(-D.vx,-D.vy,0),up=shadeN(0,0,1),down=shadeN(0,0,-1)*.85;
  const quad=(pts,col,mul,t=null)=>worldPolyT(pts,col,mul,t,0,dens,dens);
  // a flat floor rect [u0,u1]×[v0,v1] at h: its top from above, its underside from below
  const slab=(u0,u1,v0,v1,h,col)=>{
    if(c.z>h)quad([P(u0,v0,h),P(u1,v0,h),P(u1,v1,h),P(u0,v1,h)],col,up,tex);
    else if(c.z<h-SL)quad([P(u0,v0,h-SL),P(u1,v0,h-SL),P(u1,v1,h-SL),P(u0,v1,h-SL)],'#8c908a',down);
  };
  // an upright wall face along u (at v) or along v (at u), from z0 to z1 (both may slope along its length)
  const wallU=(u0,u1,v,z0a,z0b,z1a,z1b,col)=>quad([P(u0,v,z0a),P(u1,v,z0b),P(u1,v,z1b),P(u0,v,z1a)],col,cam.v<v?nVm:nV);
  const wallV=(v0,v1,u,z0,z1,col)=>quad([P(u,v0,z0),P(u,v1,z0),P(u,v1,z1),P(u,v0,z1)],col,cam.u<u?nUm:nU);
  const PARA='#b4b7af',FLOOR='#9a9d96',ROOF='#a4a7a0',vB0=Wd/2+CW;
  // ground floor
  quad([P(0,0,base+.15),P(L,0,base+.15),P(L,Wd,base+.15),P(0,Wd,base+.15)],'#7d817b',up,tex);
  for(let k=0;k<=n;k++){
    const h=base+k*FH,col=k===n?ROOF:FLOOR;
    if(k>0){slab(0,L,0,Wd/2-CW,h,col);slab(0,T,Wd/2-CW,Wd,h,col);slab(L-T,L,Wd/2-CW,Wd,h,col);}
    // the edges of the turn zones where the ramp comes up through
    if(k>0){wallV(vB0,Wd,T,h-SL,h,'#8c908a');wallV(vB0,Wd,L-T,h-SL,h,'#8c908a');}
    // low walls round the level: street side (with the gate on the ground floor), the ends, and the back at the turns
    const pz=h+(k===n?1.3:0),ph=pz+10;
    if(k===0){wallU(0,D.g0,WL/2,pz,pz,ph,ph,PARA);wallU(D.g1,L,WL/2,pz,pz,ph,ph,PARA);}
    else wallU(0,L,WL/2,pz,pz,ph,ph,PARA);
    wallV(0,Wd,WL/2,pz,ph,PARA);wallV(0,Wd,L-WL/2,pz,ph,PARA);
    wallU(0,T,Wd-WL/2,pz,pz,ph,ph,PARA);wallU(L-T,L,Wd-WL/2,pz,pz,ph,ph,PARA);
    // the ramp from this level to the next, and its wall along the back
    if(k<n){
      const h0=h,h1=h+FH,f=clamp((L-T-cam.u)/(L-2*T),0,1),hp=h0+(h1-h0)*f;
      if(c.z>hp+.2)quad([P(L-T,vB0,h0+.4),P(T,vB0,h1+.4),P(T,Wd,h1+.4),P(L-T,Wd,h0+.4)],FLOOR,up,tex);
      else quad([P(L-T,vB0,h0-SL),P(T,vB0,h1-SL),P(T,Wd,h1-SL),P(L-T,Wd,h0-SL)],'#8c908a',down);
      wallU(L-T,T,Wd-WL/2,h0+.4,h1+.4,h0+10.4,h1+10.4,PARA);
      if(near)for(const t of[.25,.5,.75]){const u=L-T-(L-2*T)*t,hz=h0+FH*t+.6;quad([P(u+8,Wd*.75-3,hz),P(u-8,Wd*.75,hz),P(u+8,Wd*.75+3,hz)],'#e8e4d2',up);}   // arrows up the ramp
    }
    // lights under the floor above, along both lanes
    if(night&&k<n&&c.z<h+FH){emitLevel=200;const hz=h+FH-SL-.3;
      for(let u=T/2;u<L-T/2+1;u+=70)quad([P(u-6,Wd/4-2,hz),P(u+6,Wd/4-2,hz),P(u+6,Wd/4+2,hz),P(u-6,Wd/4+2,hz)],'#fff1cc',1);
      emitLevel=0;}
    // painted bays along the street wall of lane A
    if(near&&k<=n)for(let u=T+20;u+27<=L-T+.1;u+=27){const hz=pz+.5;quad([P(u,WL,hz),P(u+1,WL,hz),P(u+1,WL+52,hz),P(u,WL+52,hz)],'#e8e4d2',up);}
  }
  // the core wall between the lanes, bottom to roof
  const mid=P(L/2,Wd/2,0);worldBox({x:mid.x,y:mid.y},Math.atan2(D.uy,D.ux),L-2*T,CW*2,base,top+11,'#8d918c',null,tex,dens);
  // columns round the outside, floor to roof
  const cols=Math.max(2,Math.round(L/90));
  for(let i=0;i<=cols;i++){const u=clamp(i/cols*L,4,L-4);for(const v of[3,Wd-3]){const q=P(u,v,0);worldBox({x:q.x,y:q.y},0,4,4,base,top+1,'#a4a7a0');}}
  for(const u of[3,L-3])for(const v of[Wd/3,Wd*2/3]){const q=P(u,v,0);worldBox({x:q.x,y:q.y},0,4,4,base,top+1,'#a4a7a0');}
  // the gate: a yellow height bar over the entrance
  const g=P((D.g0+D.g1)/2,WL/2,0);worldBox({x:g.x,y:g.y},Math.atan2(D.uy,D.ux),D.g1-D.g0,3,base+30,base+34,'#e0b640');
}
// (v21.24) A tower's way in: a glazed porch standing out from the curtain wall (it covers the mullion fins
// behind it), a pair of glass doors lit from inside at night, a flat canopy with a light under it, and steps
// down to the ground in front. At the spot the game lets you in (entranceOf in world.js).
const TE={...W.TOWER_PORCH,dh:24,cw:62,co:26,frame:'#2b3035',glass:'#6d8798',lit:'#e8d7b0'};
function towerEntrance(b,c,night,P,si,nx,ny,ex,ey,mul){
  const{pw,po,ph,dw,dh,cw,co}=TE,zd=b.base+1.4,rot=si<2?0:Math.PI/2,hw=pw/2;
  const EP=W.entranceParts(b),n=EP.n,sh=EP.sh;   // (v21.25: the steps are solid, from world.js)
  for(let i=0;i<n;i++){const top=zd-i*sh,o=po+(i+1)*3;worldBox({x:ex+nx*o/2,y:ey+ny*o/2},rot,pw+6+i*1.2,o,top-sh,top,'#a8aaa2','#b9bbb2',T.concrete,64/30);}
  worldBox(P(0,po/2,0),rot,pw,po,zd-.6,zd,'#8e918c','#9a9d97',T.concrete,64/30);   // the porch floor
  // glass: the front and both sides, lit from inside at night
  const gcol=night?TE.lit:TE.glass;emitLevel=night?110:0;matLevel=1;
  fp([P(-hw,po,zd),P(hw,po,zd),P(hw,po,zd+ph),P(-hw,po,zd+ph)],gcol,mul,1.2);
  for(const s0 of[-1,1]){const m2=shadeN(s0*(si<2?1:0),s0*(si<2?0:1),0);fp([P(s0*hw,0,zd),P(s0*hw,po,zd),P(s0*hw,po,zd+ph),P(s0*hw,0,zd+ph)],gcol,m2,1.2);}
  matLevel=0;emitLevel=0;
  // the doors: a frame round the pair, a stile between them, push bars
  const F=(a0,a1,z0,z1,o=po+.25)=>fp([P(a0,o,z0),P(a1,o,z0),P(a1,o,z1),P(a0,o,z1)],TE.frame,mul,1.4);
  F(-dw/2-1.2,-dw/2,zd,zd+dh);F(dw/2,dw/2+1.2,zd,zd+dh);F(-dw/2-1.2,dw/2+1.2,zd+dh,zd+dh+1.2);F(-.5,.5,zd,zd+dh);
  for(const s0 of[-1,1])fp([P(s0*2,po+.4,zd+10),P(s0*(dw/2-2),po+.4,zd+10),P(s0*(dw/2-2),po+.4,zd+10.8),P(s0*2,po+.4,zd+10.8)],'#b9bcbe',mul,1.5);
  // the porch's frame: corner posts and a transom over the glass
  for(const a of[-hw,hw])worldBox(P(a,po-.6,0),rot,1.6,1.6,zd,zd+ph,TE.frame);
  for(const a of[-hw,hw])worldBox(P(a,.8,0),rot,1.6,1.6,zd,zd+ph,TE.frame);
  F(-hw,hw,zd+ph-4,zd+ph);for(const a of[-hw/2,hw/2])F(a-.6,a+.6,zd,zd+ph-4);
  // the porch's roof and the canopy over it, a light under the canopy at night
  worldBox(P(0,po/2,0),rot,pw+1.6,po,zd+ph,zd+ph+2,'#3b4247','#4a5257',T.metal,64/30);
  worldBox(P(0,co/2,0),rot,cw,co,zd+ph+2,zd+ph+4,'#5a6166','#6d757a',T.metal,64/30);
  emitLevel=night?200:0;
  if(c.z<zd+ph+2)for(const a of[-cw/4,cw/4])fp([P(a-4,co-6,zd+ph+1.95),P(a+4,co-6,zd+ph+1.95),P(a+4,co-2,zd+ph+1.95),P(a-4,co-2,zd+ph+1.95)],night?'#ffe7b0':'#cfd2c8',.9,1.4);
  emitLevel=0;
}
// Doors with entrance steps on the street side; columns for banks; mall canopy and signs.
function drawEntrance(b,c,night){
  const si=b.front;if(si===undefined)return;
  const[nx,ny]=SIDE_N[si],{x,y,w,h,base}=b,along=si<2?w:h,st=b.style||buildingStyle(b);
  if((c.x-(x+w/2))*nx+(c.y-(y+h/2))*ny<=0)return;
  const shopFront=!!(st.shops&&st.shops[si]);
  if(shopFront&&!b.mall&&!b.bank&&!b.store)return;   // the shopfront has its own doors
  // (v17.8) the door goes between two bays of windows, not over one: the bays are fitted to the wall
  const nb=baysOf(along),shift=b.mall||b.bank||nb%2===0?0:(along/nb)*.5*(hash3(b.id,9,71)<.5?-1:1);
  const ux=si<2?1:0,uy=si<2?0:1,ex=(si<2?x+w/2:(si===2?x:x+w))+ux*shift,ey=(si<2?(si===0?y:y+h):y+h/2)+uy*shift,mul=shadeN(nx,ny,0);
  const P=(a,o,z)=>({x:ex+ux*a+nx*o,y:ey+uy*a+ny*o,z});
  if(b.kind==='tower'){towerEntrance(b,c,night,P,si,nx,ny,ex,ey,mul);return;}
  const EP=W.entranceParts(b);if(!EP)return;   // (v21.25) the steps you walk up, and the posts and columns you can't walk through, from world.js
  const n=EP.n,sh=EP.sh,house=!!b.house,sw=EP.sw;
  const dw=b.bank?20:b.mall?40:house?9.5:14,dh=b.bank?30:b.mall?24:house?21:23,zd=base+1.4;
  // steps: each tread a little further out and lower than the last
  for(let i=0;i<n;i++){const top=zd-i*sh,o=(i+1)*3;worldBox({x:ex+nx*o/2,y:ey+ny*o/2},si<2?0:Math.PI/2,sw+i*1.2,o,top-sh,top,'#a8aaa2','#b9bbb2',T.concrete,64/30);}
  if(!b.mall&&!b.store){
    // the door in a painted frame: a panelled house door, a glazed pair for a block, oak for a bank
    const doorCol=b.bank?'#3a2c1e':house?['#7a2a24','#24415e','#2f4a35','#e6e0d2','#5a3b26','#1f2326','#8a6a2a'][Math.floor(hash3(b.id,8,71)*7)]:'#2b3035';
    const fr=house?'#ecebe6':'#c9c4b8',ft=1.4;
    fp([P(-dw/2-ft,.55,zd),P(dw/2+ft,.55,zd),P(dw/2+ft,.55,zd+dh+ft),P(-dw/2-ft,.55,zd+dh+ft)],fr,mul,1.2);
    fp([P(-dw/2,.75,zd),P(dw/2,.75,zd),P(dw/2,.75,zd+dh),P(-dw/2,.75,zd+dh)],doorCol,mul,1.3);
    if(house){   // two raised panels below, a small light above, a brass knob
      for(const[z0,z1]of[[zd+2.5,zd+9],[zd+11,zd+15.5]])fp([P(-dw/2+1.6,.9,z0),P(dw/2-1.6,.9,z0),P(dw/2-1.6,.9,z1),P(-dw/2+1.6,.9,z1)],shade(doorCol,1.12),mul,1.4);
      emitLevel=night?120:0;fp([P(-dw/2+1.8,.9,zd+17),P(dw/2-1.8,.9,zd+17),P(dw/2-1.8,.9,zd+19.5),P(-dw/2+1.8,.9,zd+19.5)],night?'#f0d49a':'#6d7a84',mul,1.4);emitLevel=0;
      fp([P(dw/2-2.2,1,zd+10),P(dw/2-1.2,1,zd+10),P(dw/2-1.2,1,zd+11),P(dw/2-2.2,1,zd+11)],'#c9a23f',mul,1.5);
    }else if(!b.bank){   // a pair of glazed leaves and a transom light
      emitLevel=night?140:0;
      for(const s0 of[-1,1])fp([P(s0<0?-dw/2+1.2:.6,.9,zd+2),P(s0<0?-.6:dw/2-1.2,.9,zd+2),P(s0<0?-.6:dw/2-1.2,.9,zd+dh-5),P(s0<0?-dw/2+1.2:.6,.9,zd+dh-5)],night?'#e8d7b0':'#5b6870',mul,1.4);
      fp([P(-dw/2+1,.9,zd+dh-3.6),P(dw/2-1,.9,zd+dh-3.6),P(dw/2-1,.9,zd+dh-1),P(-dw/2+1,.9,zd+dh-1)],night?'#e8d7b0':'#6d7a84',mul,1.4);
      emitLevel=0;
    }
    if(house){
      // a porch: a small roof on two posts over the step, a light beside the door
      const pw=dw+10,po=15,zr=zd+dh+4,rc=st.roofCol||'#5f4c44';
      fp([P(-pw/2,0,zr+3),P(pw/2,0,zr+3),P(pw/2,po,zr),P(-pw/2,po,zr)],rc,shadeN(nx*.4,ny*.4,.9),1.2);
      fp([P(-pw/2,po,zr-1.4),P(pw/2,po,zr-1.4),P(pw/2,po,zr),P(-pw/2,po,zr)],'#e8e6e0',mul,1.3);   // fascia board
      if(c.z<zr)fp([P(-pw/2,po,zr-1.4),P(pw/2,po,zr-1.4),P(pw/2,0,zr+1.6),P(-pw/2,0,zr+1.6)],'#d9d6ce',.6,1.2);
      for(const a of[-pw/2+1.2,pw/2-1.2]){const q=P(a,po-1.2,0),i=Math.floor((po-1.2)/3),foot=i<n?zd-i*sh:terrainHeight(q.x,q.y);   // on the tread under it, or the ground past the steps
        worldBox(q,si<2?0:Math.PI/2,1.4,1.4,foot,zr-1.4,'#ecebe6');}
    }else if(!b.bank){
      // a flat canopy over the door on two slim brackets
      const cw=dw+10,co=13,zc=zd+dh+3;
      worldBox(P(0,co/2,0),si<2?0:Math.PI/2,cw,co,zc,zc+1.6,'#5a6166','#6d757a',T.metal,64/30);
      emitLevel=night?200:0;fp([P(-3,co-.6,zc-.05),P(3,co-.6,zc-.05),P(3,co-3,zc-.05),P(-3,co-3,zc-.05)],night?'#ffe7b0':'#cfd2c8',.9,1.4);emitLevel=0;
    }
    // a wall light beside the door
    emitLevel=night?220:0;const la=dw/2+(house?4:5);fp([P(la-.9,1,zd+15),P(la+.9,1,zd+15),P(la+.9,1,zd+18),P(la-.9,1,zd+18)],night?'#ffe2a0':'#d8d4c6',mul,1.6);emitLevel=0;
  }
  if(b.bank){
    const top=b.top;
    for(const a of EP.cols){prismW(P(a,5,base+1.4),P(a,5,top-8),1.9,1.7,10,[nx,ny,0],'#e2dccb');worldBox(P(a,5,0),0,4.6,4.6,top-9,top-8,'#d6cfbc');}
    worldBox(P(0,4,0),si<2?0:Math.PI/2,sw+8,9,top-8,top-2,'#d8d2c0','#cfc8b6');
    const A=P(-sw/2-4,8.5,top-2),Bp=P(sw/2+4,8.5,top-2),C=P(0,8.5,top+10);worldPolyT([A,Bp,C],'#ddd7c5',mul,null,1);
    emitLevel=night?200:0;fp([P(-sw*.3,9.2,top-6.8),P(sw*.3,9.2,top-6.8),P(sw*.3,9.2,top-3.2),P(-sw*.3,9.2,top-3.2)],'#c9a23f',mul,1.6);emitLevel=0;
  }
  if(b.mall){
    worldBox(P(0,9,0),si<2?0:Math.PI/2,sw+14,18,base+19,base+21.5,'#d8dad5','#c4c7c2');
    for(const a of[-sw/2-5,sw/2+5])prismW(P(a,16,base),P(a,16,base+19),1,1,8,[1,0,0],'#9aa1a4');
    matLevel=1;fp([P(-sw/2,.8,base+1.4),P(sw/2,.8,base+1.4),P(sw/2,.8,base+18),P(-sw/2,.8,base+18)],[110,150,170,.55],mul,1.3);matLevel=0;
    const cols=['#c43c32','#2f6fb0','#e0a83a','#3f8a52','#7b4f9a'];
    for(let k=0;k<4;k++){const a=-along*.42+k*along*.28;if(Math.abs(a)<sw/2+10)continue;emitLevel=night?210:0;fp([P(a-22,.9,base+24),P(a+22,.9,base+24),P(a+22,.9,base+32),P(a-22,.9,base+32)],cols[(b.id+k)%cols.length],mul,1.5);emitLevel=0;}
    emitLevel=night?230:0;fp([P(-sw*.45,9.6,base+21.6),P(sw*.45,9.6,base+21.6),P(sw*.45,9.6,base+26),P(-sw*.45,9.6,base+26)],'#f2f0e8',mul,1.6);emitLevel=0;
  }
  if(b.store){
    emitLevel=night?255:0;fp([P(-along*.38,.9,base+17.2),P(-along*.38+9,.9,base+17.2),P(-along*.38+9,.9,base+21),P(-along*.38,.9,base+21)],(b.id%2)?'#ff4a6a':'#4ad0ff',mul,1.7);emitLevel=0;
  }
}

// People: jointed low-poly figures. Thighs/shins and upper/lower arms are tapered
// prisms driven by the walk cycle (knees and elbows bend), with an ellipsoid head,
// hair, eyes, hands and shoes. Three levels of detail by distance.
const SHOES=['#1f2326','#e8e4da','#5a3b28','#2c3e57'];
const UMBRELLAS=['#1d2a3a','#2b2b2e','#8a1f2a','#1f5a8a','#c9a227','#2f6b3f','#6a3d8a','#d8d4cc'];
// a pedestrian's size and details, the first time they are drawn
function pedInit(p){
  const h=k=>hash3(p.ri*131+k,Math.round(p.phase*1000),Math.round(p.speed*100));
  p.scale=.92+h(1)*.16;p.build=.9+h(2)*.24;p.longHair=h(3)<.38;p.sleeve=h(4)<.55;p.shoe=SHOES[Math.floor(h(5)*4)];
}
function drawPed(p,lod){
  if(lod===2&&p.hero&&!(p.down>0)){drawHero(p);return;}
  if(p.scale===undefined)pedInit(p);
  const base=p.z!==undefined?p.z:groundZ(p.x,p.y),ca=Math.cos(p.a),sa=Math.sin(p.a);
  if(lod===0&&p.down>0){worldBox({x:p.x+ca*0,y:p.y+sa*0},p.a,16,4,base+.5,base+2.6,p.shirt);return;}
  if(lod===0){worldBox(p,p.a,3,4.2,base,base+7.6,p.pants);worldBox(p,p.a,2.8,4.6,base+7.6,base+13.2,p.shirt);worldBox(p,p.a,2.3,2.2,base+13.4,base+16.8,p.skin,p.hair);return;}
  const sc=p.scale,bw=p.build,fw=[ca,sa,0],rt=[-sa,ca,0],hi=lod===2,n=hi?8:6;
  // modelled in the old 2 m units, then drawn at VS height and WS width (1.75 m tall on average); the pose
  // (v21.28) comes from people.js, which the model files' skeleton shares
  const PZ=pedPose(p,base),{L,down,bob}=PZ;
  for(const{a,hip,knee,foot}of PZ.legs){
    prismW(L(...hip),L(...knee),(1.3*bw)*WS,(1.05)*WS,n,rt,p.pants);
    prismW(L(...knee),L(...foot),(1.02)*WS,(.78)*WS,n,rt,p.pants);
    if(hi)prismW(L(foot[0]-.7,foot[1],foot[2]+.1),L(foot[0]+2.3,foot[1],foot[2]+.1),(.75)*WS,(.68)*WS,7,[0,0,1],p.shoe,null,0,true,1.1);
  }
  prismW(L(0,0,8.6+bob),L(0,0,10.4+bob),(2.35*bw)*WS,(2.45*bw)*WS,n+2,rt,p.pants,null,0,false,.62);
  prismW(L(0,0,10.2+bob),L(.1,0,15.4+bob),(2.4*bw)*WS,(3.2*bw)*WS,n+2,rt,p.shirt,null,0,true,.58);
  prismW(L(.1,0,15.3+bob),L(.15,0,16.6+bob),(.72)*WS,(.68)*WS,n,rt,p.skin);
  for(const{a,e,sh,el,ha}of PZ.arms){
    prismW(L(...sh),L(...el),(.95)*WS,(.78)*WS,n,rt,p.shirt);
    prismW(L(...el),L(...ha),(.72)*WS,(.58)*WS,n,rt,p.sleeve?p.shirt:p.skin);
    if(hi)ellipsoidW(L(ha[0]+Math.sin(a+e)*.5,ha[1],ha[2]-Math.cos(a+e)*.5),fw,rt,.5*sc,.38*sc,.64*sc,7,3,p.skin);
  }
  if(wx.rain>.2&&typeof p.ri==='number'&&!down&&!(p.panic>0)&&hash3(p.ri,7,3)<.42){   // umbrellas up in the rain
    const uc=UMBRELLAS[Math.floor(hash3(p.ri,8,3)*UMBRELLAS.length)],ax=.7,ay=1.1,rz=23.6+bob,R=7.2;
    prismW(L(1.6,2.6,12.6+bob),L(ax,ay,27+bob),(.22)*WS,(.22)*WS,4,rt,'#26282b');
    const ap=L(ax,ay,27.4+bob),rim=[];for(let i=0;i<8;i++){const a=i/8*Math.PI*2;rim.push(L(ax+Math.cos(a)*R,ay+Math.sin(a)*R,rz));}
    for(let i=0;i<8;i++)fp([ap,rim[i],rim[(i+1)%8]],i%2?uc:shade(uc,.82),1,.4);
  }
  const H=L(.2,0,18.15+bob),hu=hi?14:9,hv=hi?9:4;
  ellipsoidW(H,fw,rt,1.2*sc,1.08*sc,1.42*sc,hu,hv,p.skin);
  const Hb={x:H.x-fw[0]*.13*sc,y:H.y-fw[1]*.13*sc,z:H.z+.09*sc};
  ellipsoidW(Hb,fw,rt,1.3*sc,1.18*sc,1.5*sc,hu,2,p.hair,.42,Math.PI/2);
  ellipsoidW(Hb,fw,rt,1.3*sc,1.18*sc,1.5*sc,hi?9:6,hi?4:3,p.hair,p.longHair?-1.25:-.55,.5,Math.PI*.55,Math.PI*1.45);
  if(hi){
    const c=activeCamera;
    if((c.x-H.x)*fw[0]+(c.y-H.y)*fw[1]>0)for(const s of[-1,1]){
      const e=L(.2+1.3,s*.52,18.4+bob),w=.13*sc,hh=.1*sc;
      fp([{x:e.x-rt[0]*w,y:e.y-rt[1]*w,z:e.z-hh},{x:e.x+rt[0]*w,y:e.y+rt[1]*w,z:e.z-hh},{x:e.x+rt[0]*w,y:e.y+rt[1]*w,z:e.z+hh},{x:e.x-rt[0]*w,y:e.y-rt[1]*w,z:e.z+hh}],'#2a2420',1,.6);
    }
    prismW(L(.2+1.2,0,18.05+bob),L(.2+1.7,0,17.75+bob),.24,.1,6,[0,0,1],shade(p.skin,.88));
  }
}

// ---- the players' figure (v17.5): more of a person than a pedestrian ------------------------
// An open zip jacket in the player's colour over a white tee, a belt, jeans and work boots; short
// hair, ears, brows, eyes, nose, mouth and a shadow of stubble; hands with thumbs. The gait runs
// from a jog (walking now is a brisk 6 m/s) to a full sprint: longer stride, the body leaning
// in, arms pumping with the elbows bent, the shoulders counter-turning against the hips.
const HERO={tee:'#ebe8e1',jeans:'#2e4062',jeansDark:'#253552',boot:'#7d5634',sole:'#2a2522',belt:'#3a2a1e',buckle:'#b9b3a4',hair:'#3a2a1f'};
function drawHero(p){
  const base=p.z!==undefined?p.z:groundZ(p.x,p.y),ca=Math.cos(p.a),sa=Math.sin(p.a);
  const fw=[ca,sa,0],rt=[-sa,ca,0],n=10;
  // (v18) p.sit blends the figure into a seated pose: thighs forward, shins to the floor (p.shin), leaning back, hands out to the wheel;
  // (v21.12) a reclined seat tilts the upper body back about the hip (Lu). The pose comes from people.js (v21.28).
  const PZ=heroPose(p,base),{sc,bw,jog,spr,bob}=PZ;let L=PZ.L;
  const jacket=p.shirt||'#3a3d42',jk=shade(jacket,.82);
  // legs: jeans, a knee that bends more the faster you go, boots with a dark sole
  for(const{lift,hip,knee,ank,toe}of PZ.legs){
    prismW(L(...hip),L(...knee),1.45*bw*WS,1.12*WS,n,rt,HERO.jeans);
    prismW(L(...knee),L(...ank),1.1*WS,.84*WS,n,rt,HERO.jeans);
    prismW(L(ank[0],ank[1],ank[2]+.25),L(ank[0],ank[1],ank[2]+.95),.95*WS,.9*WS,8,rt,HERO.jeansDark);   // the hem over the boot
    // a boot: heel to toe, flat on the ground or tipping up as it swings (toe)
    prismW(L(ank[0]-.85,ank[1],ank[2]+.35),L(ank[0]+2.35,ank[1],ank[2]+.35+toe),.86*WS,.78*WS,6,[0,0,1],HERO.boot,null,0,true,.8);
    prismW(L(ank[0]-.9,ank[1],ank[2]-.05),L(ank[0]+2.45,ank[1],ank[2]-.05+toe),.9*WS,.9*WS,6,[0,0,1],HERO.sole,null,0,true,.35);
  }
  L=PZ.Lu;
  // hips, belt, then the jacket: body, ribbed hem, collar turned up a little, the tee showing in the opening
  prismW(L(0,0,8.7+bob),L(0,0,10.3+bob),2.4*bw*WS,2.5*bw*WS,n+2,rt,HERO.jeans,null,0,false,.62);
  prismW(L(0,0,10.15+bob),L(0,0,10.65+bob),2.52*bw*WS,2.52*bw*WS,n+2,rt,HERO.belt,null,0,false,.62);
  worldBox(L(1.3*bw,0,10.4+bob),p.a,.25,.8*WS,base+10.1*VS*sc,base+10.7*VS*sc,HERO.buckle);
  prismW(L(0,0,10.3+bob),L(0,0,11.2+bob),2.62*bw*WS,2.62*bw*WS,n+2,rt,jk,null,0,false,.6);
  prismW(L(0,0,11.1+bob),L(.12,0,15.3+bob),2.62*bw*WS,3.35*bw*WS,n+2,rt,jacket,null,0,true,.6);
  for(const s of[-1,1])ellipsoidW(L(.05,s*3.15*bw,14.85+bob),fw,rt,1.05*WS*sc,1.25*WS*sc,1.05*VS*sc,8,4,jacket);   // shoulders
  prismW(L(.12,0,15.1+bob),L(.05,0,16.25+bob),1.55*WS,1.35*WS,n,rt,jk,null,0,false,.8);   // the collar, turned up
  { const front=(z)=>(2.62+.73*clamp((z-11.1)/4.2,0,1))*bw*WS*.6/(VS*sc)+.05;   // (the jacket's front surface, in the figure's units)   // the tee, and the jacket's open edges
    const T=(y,z)=>L(front(z)+.12*(z-11)/4,y,z+bob),cam=activeCamera,facing=(cam.x-p.x)*ca+(cam.y-p.y)*sa>.25*Math.hypot(cam.x-p.x,cam.y-p.y);
    if(facing){worldPolyT([T(-.85,11.4),T(.85,11.4),T(1.05,15.0),T(-1.05,15.0)],HERO.tee,shadeN(ca,sa,.15),null,.3);
      for(const s of[-1,1])worldPolyT([T(s*.85,11.4),T(s*1.0,11.4),T(s*1.2,15.05),T(s*1.05,15.0)],jk,shadeN(ca,sa,.15),null,.4);} }
  prismW(L(.12,0,15.7+bob),L(.2,0,16.95+bob),1.0*WS,.92*WS,n,rt,p.skin);   // neck
  // arms: sleeves to the wrist with a ribbed cuff; the elbow bends more as you run; mitten hands with a thumb
  for(const{s,a,e,sh,el,wr}of PZ.arms){
    prismW(L(...sh),L(...el),1.02*WS,.86*WS,n,rt,jacket);
    prismW(L(...el),L(...wr),.84*WS,.7*WS,n,rt,jacket);
    const cf=[wr[0]-Math.sin(a+e)*.5,wr[1],wr[2]+Math.cos(a+e)*.5];prismW(L(...cf),L(...wr),.74*WS,.72*WS,8,rt,jk);
    const hd=L(wr[0]+Math.sin(a+e)*.75,wr[1],wr[2]-Math.cos(a+e)*.75);
    ellipsoidW(hd,fw,rt,.46*sc,.3*sc,.72*sc,8,4,p.skin);
    prismW(L(wr[0]+Math.sin(a+e)*.3+.35,wr[1]-s*.25,wr[2]-Math.cos(a+e)*.3),L(wr[0]+Math.sin(a+e)*.65+.6,wr[1]-s*.35,wr[2]-Math.cos(a+e)*.65),.14*sc,.12*sc,5,rt,shade(p.skin,.93));
  }
  // the head: skull and jaw, ears, short hair with a bit of a fringe; the face when it's toward you
  const hb=PZ.hb,H=L(.25,0,18.2+hb);
  ellipsoidW(H,fw,rt,1.18*sc,1.0*sc,1.36*sc,14,9,p.skin);
  ellipsoidW(L(.62,0,17.45+hb),fw,rt,.88*sc,.82*sc,.62*sc,10,5,shade(p.skin,.9));   // jaw and chin (a shadow of stubble)
  for(const s of[-1,1])ellipsoidW(L(.15,s*1.42,18.2+hb),fw,rt,.22*sc,.12*sc,.36*sc,6,3,shade(p.skin,.9));   // ears
  const Hb={x:H.x-fw[0]*.1*sc,y:H.y-fw[1]*.1*sc,z:H.z+.16*sc};
  ellipsoidW(Hb,fw,rt,1.28*sc,1.1*sc,1.44*sc,14,4,p.hair||HERO.hair,.36,Math.PI/2);   // the crop, the hairline well up the forehead
  ellipsoidW(Hb,fw,rt,1.27*sc,1.09*sc,1.43*sc,10,3,p.hair||HERO.hair,-.5,.4,Math.PI*.58,Math.PI*1.42);   // round the back and over the ears
  const c=activeCamera;
  if((c.x-H.x)*fw[0]+(c.y-H.y)*fw[1]>.45*Math.hypot(c.x-H.x,c.y-H.y)){   // (only from the front: these are flat)
    const F=(y,z,col,w,h,dx=1.38)=>{const e=L(.25+dx,y,z+hb),a=w*sc,b=h*sc;fp([{x:e.x-rt[0]*a,y:e.y-rt[1]*a,z:e.z-b},{x:e.x+rt[0]*a,y:e.y+rt[1]*a,z:e.z-b},{x:e.x+rt[0]*a,y:e.y+rt[1]*a,z:e.z+b},{x:e.x-rt[0]*a,y:e.y-rt[1]*a,z:e.z+b}],col,1,.12);};
    for(const s of[-1,1]){F(s*.5,18.42,'#f1eee8',.2,.1,1.3);F(s*.5,18.42,'#3b2c22',.09,.09,1.34);F(s*.52,18.78,p.hair||HERO.hair,.26,.05,1.28);}   // eyes, brows
    F(0,17.42,'#7a4a3e',.28,.045,1.42);   // mouth
    prismW(L(.25+1.25,0,18.2+hb),L(.25+1.75,0,17.85+hb),.26,.12,6,[0,0,1],shade(p.skin,.9));   // nose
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
// (v21.26) Local lights: lit lamps, the headlights of driven vehicles and flashing light bars within
// about 80 m light walls, cars and people (see local-lights.js and the shader). __pm.localLights false: off.
let localLightsOn=true,lightGridDbg=0;   // lightGrid: 1 each cell's count of lights, 2 the light alone
const PROP_R=1200,POOL_R=3000,LL_FADE=[1000,1200],LL_R=1250,LL_OUT={ll:new Float32Array(LL_MAX*12),grid:new Uint8Array(LG_N*LG_N*4)},LL_LIST=[];   // (v21.27: out to 120 m, from 80)
const LAMP_LIGHT=[[1,.6,.24],[.55,.94,1],[1,.45,.78]],HEAD_LIGHT=[1,.95,.84],BAR_LIGHT=[1,.62,.14],ROOM_LIGHT=[1,.92,.8];
const LL={lamp:{k:8,reach:200,fall:40,cos:Math.cos(1.15)},head:{k:11,reach:380,fall:120,cos:Math.cos(.44)},bar:{k:.9,reach:140,fall:40},room:{k:1.5,base:.62,cos:Math.cos(1.35)}};
function gatherLights(c,night){
  const out=LL_LIST;out.length=0;const d2=(x,y)=>(x-c.x)**2+(y-c.y)**2,R2=(LL_R+LL.head.reach)**2;
  if(gridK>.05){const vl=visible('lamps',lamps,LL_R+LL.lamp.reach,posXY),S=LL.lamp,k=S.k*night*gridK;
    for(const l of vl){if(l.pid!==undefined&&knockOf(l.pid))continue;const x=l.x+l.dx*12.75,y=l.y+l.dy*12.75;if(d2(x,y)>(LL_R+S.reach)**2)continue;
      const C=LAMP_LIGHT[lampTypeOf(l)];out.push({x,y,z:terrainHeight(l.x,l.y)+4+57,reach:S.reach,fall:S.fall,r:C[0]*k,g:C[1]*k,b:C[2]*k,cone:{dx:l.dx*.26,dy:l.dy*.26,dz:-.966,cos:S.cos}});}}   // a lamp's head faces down, leaning out over the street
  const flash=Math.sin(elapsed*11)>0;
  for(const v of vehicles){
    if(v.hidden||isAir(v.type)||d2(v.x,v.y)>R2)continue;
    const sp=TYPES[v.type],ca=Math.cos(v.a),sa=Math.sin(v.a),z=vehicleFloorZ(v);
    if(lampsOn(v)){const S=LL.head,k=S.k*night,f=sp.length/2+1;
      out.push({x:v.x+ca*f,y:v.y+sa*f,z:z+7,reach:S.reach,fall:S.fall,r:HEAD_LIGHT[0]*k,g:HEAD_LIGHT[1]*k,b:HEAD_LIGHT[2]*k,cone:{dx:ca*.985,dy:sa*.985,dz:-.17,cos:S.cos}});}
    if(v.service&&flash){const S=LL.bar,k=S.k*night,f=sp.length*.16;
      out.push({x:v.x+ca*f,y:v.y+sa*f,z:z+30,reach:S.reach,fall:S.fall,r:BAR_LIGHT[0]*k,g:BAR_LIGHT[1]*k,b:BAR_LIGHT[2]*k});}
  }
  const L=buildLights(out,c,LL_OUT);if(L)L.dbg=lightGridDbg;return L;
}
// someone standing up on a roof: their ground shadows would land on the street below
const onHigh=p=>p.z!==undefined&&p.z-groundZ(p.x,p.y)>3;
function blobShadow(x,y,a,L,W,color){
  const ca=Math.cos(a),sa=Math.sin(a),pts=[],hl=L/2+1.5,hw=W/2+1.5,cr=Math.min(hl,hw)*.45;
  const corners=[[hl-cr,hw],[-hl+cr,hw],[-hl,hw-cr],[-hl,-hw+cr],[-hl+cr,-hw],[hl-cr,-hw],[hl,-hw+cr],[hl,hw-cr]];
  for(const[lx,ly]of corners)pts.push({x:x+ca*lx-sa*ly,y:y+sa*lx+ca*ly});
  groundPoly(pts,.35,color,1.5);
}

// ---- sun-projected building shadows -------------------------------------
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
const SHADOW_REC=new WeakMap();
function drawBuildingShadows(c){
  const s=env.sunDir;if(s[2]<.05)return;
  const strength=smooth01((s[2]-.05)/.14)*.36*(env.shadowK??1);if(strength<.02)return;
  const color=`rgba(14,22,34,${strength.toFixed(3)})`;
  // a building's shadow, laid over the ground, is recorded and kept until the sun has moved it
  // (by 1/400 of the building's height); then re-laid, a few buildings a frame
  const kx=Math.round(shadowDir.x*400),ky=Math.round(shadowDir.y*400);let budget=40;
  matLevel=255;
  for(const b of visible('buildings',buildings,3900,posBox)){
    const cx=b.x+b.w/2,cy=b.y+b.h/2;if(Math.abs(cx-c.x)>2700||Math.abs(cy-c.y)>2700)continue;
    const st=buildingStyle(b),gmin=Math.min(b.g00,b.g10,b.g11,b.g01),Hh=b.top+(st.pitched?st.ridgeH*.55:0)-gmin;
    const ox=shadowDir.x*Hh,oy=shadowDir.y*Hh,len=Math.hypot(ox,oy);
    if(!inFrustum(cx+ox/2,cy+oy/2,Math.max(b.w,b.h)*.75+len/2))continue;
    let sh=SHADOW_REC.get(b);
    if(!sh||((sh.kx!==kx||sh.ky!==ky)&&budget-->0)){
      const q=[{x:b.x,y:b.y},{x:b.x+b.w,y:b.y},{x:b.x+b.w,y:b.y+b.h},{x:b.x,y:b.y+b.h}];
      sh={kx,ky,L:recDraw(()=>groundFill(hull2(q.concat(q.map(p=>({x:p.x+ox,y:p.y+oy})))),.35,color,9.6))};SHADOW_REC.set(b,sh);
    }
    recReplay(sh.L,color);
  }
  matLevel=0;
}

// ---- sun shadows for moving things (vehicles, people, poles, the helicopter) ----
// The footprint is swept along the sun direction from z0 to z1 above the ground and the
// convex hull is laid on the terrain as a stencilled shadow decal (so it never darkens
// twice where it overlaps a building's shadow). Clouds fade them out with the sun.
const VEH_H={compact:15,sport:13,pickup:18,van:24,truck:34,bus:32,tow:24,plane:14};
let sunShadowCol=null;
function prepSunShadows(){
  const s=env.sunDir,k=s[2]<.05?0:smooth01((s[2]-.05)/.14)*.36*(env.shadowK??1);
  sunShadowCol=k>.03?`rgba(14,22,34,${k.toFixed(3)})`:null;
}
function sunShadow(foot,z0,z1){
  if(!sunShadowCol)return;
  const ax=shadowDir.x,ay=shadowDir.y,pts=[];
  for(const p of foot){pts.push({x:p.x+ax*z0,y:p.y+ay*z0},{x:p.x+ax*z1,y:p.y+ay*z1});}
  matLevel=255;groundPoly(hull2(pts),.4,sunShadowCol,1.4);matLevel=0;
}
const rectFoot=(x,y,a,L,W)=>{const ca=Math.cos(a),sa=Math.sin(a),l=L/2,w=W/2;return[{x:x+ca*l-sa*w,y:y+sa*l+ca*w},{x:x-ca*l-sa*w,y:y-sa*l+ca*w},{x:x-ca*l+sa*w,y:y-sa*l-ca*w},{x:x+ca*l+sa*w,y:y+sa*l-ca*w}];};
const discFoot=(x,y,r,n=6)=>{const o=[];for(let i=0;i<n;i++){const a=i/n*Math.PI*2;o.push({x:x+Math.cos(a)*r,y:y+Math.sin(a)*r});}return o;};
function drawSunShadows(c){
  prepSunShadows(); if(!sunShadowCol)return;
  const d2=(x,y)=>(x-c.x)**2+(y-c.y)**2,reach=Math.hypot(shadowDir.x,shadowDir.y)*40+40;
  for(const v of vehicles){
    if(v.hidden||d2(v.x,v.y)>1300*1300||!inFrustum(v.x,v.y,120+reach))continue;
    const sp=TYPES[v.type],lift=isAir(v.type)?(v.alt||0):(v.air?Math.max(0,(v.z??0)-groundZ(v.x,v.y)):0);
    if(lift>400)continue;
    if(isAir(v.type))sunShadow(rectFoot(v.x,v.y,v.a,sp.length*.9,sp.width*.85),lift+6,lift+12);
    else sunShadow(rectFoot(v.x,v.y,v.a,sp.length*.94,sp.width*.9),lift+2,lift+VEH_H[v.type]);
  }
  const ped=(p,h)=>{if(onHigh(p))return;if(d2(p.x,p.y)<700*700&&inFrustum(p.x,p.y,20+reach))sunShadow(discFoot(p.x,p.y,2.6),0,h);};
  for(const p of peds)if(!p.hidden&&!(p.down>0))ped(p,18.5);
  if(cameraMode==='third'&&!currentVehicle&&!riding)ped(localAvatar,18.5);
  for(const p of remotePlayers.values())if((p.vehicleId===null||p.vehicleId===undefined)&&!p.riding&&!p.inside)ped(p,18.5);
  const vl=visible('lamps',lamps,900+reach,posXY);
  for(let i=0;i<vl.length;i++){
    const l=vl[i];if(d2(l.x,l.y)>900*900||!inFrustum(l.x,l.y,60+reach)||(l.pid!==undefined&&knockOf(l.pid)))continue;
    sunShadow(discFoot(l.x,l.y,.9,4),0,58);
  }
}

// ---- street detail — zebra crossings, traffic signals, kerbside furniture --
const STREET={crossings:[],signals:[],props:[],manholes:[]};
// ===========================================================================
// STREAMED WORLD: units load around you within a frame budget; each brings
// its street detail, litter and surfaces, and redraws the radar under it. Online,
// parked cars are shown from the seed until the server says someone moved one.
// ===========================================================================
const wokenPks=new Set();let localVehId=1000000;
function addLocalParked(c,u){
  const v={id:localVehId++,type:c.type,x:c.x,y:c.y,a:c.a,speed:0,vx:0,vy:0,steer:0,throttle:0,alt:0,occupied:false,color:c.color,wheel:0,damage:0,ai:null,bumpCooldown:0,dormant:true,local:true,pk:c.pk,unitKey:u.key,hx:c.x,hy:c.y};
  initVehicleZ(v);if(c.z!==undefined){v.z=c.z;v.surf=0;}if(c.sale)v.sale=Math.round((TYPE_PRICE[c.type]||1500)*1.1/10)*10;vehicles.push(v);vehicleById.set(v.id,v);
}
// ---- neighbourhood life ------------------------------------------------------------------
// People in their gardens, kids at the playground and on the trampoline, a game of basketball,
// customers outside the diner. Atmosphere drawn by each tab from the lot's seed (no server
// traffic): they potter about their spot in the daytime and scatter when a car comes at them.
const ambient=[];
function ambientPerson(id,x,y,o,u,lot){
  const h=k=>hash3(id,k,5151);
  ambient.push({x,y,hx:x,hy:y,tx:x,ty:y,a:h(1)*6.28,phase:h(2)*6,speed:0,panic:0,wait:h(3)*4,ri:id,_u:u,lot,...pedLook(id),
    scale:o.kid?.58+h(4)*.08:.92+h(4)*.16,build:.9+h(5)*.24,longHair:h(6)<.38,sleeve:h(7)<.55,shoe:SHOES[Math.floor(h(8)*4)],...o});
}
function addAmbientFor(u){
  for(const L of u.lots){
    const hs=k=>hash3(L.seed||7,k,8181),id=k=>((L.seed||7)*13+k)%1000003+70000;
    if(L.k==='garden'){
      const pat=L.props.find(p=>p.k==='patioset'),tr=L.props.find(p=>p.k==='tramp');
      if(pat&&hs(1)<.45)for(let i=0,n=hs(2)<.5?2:1;i<n;i++)ambientPerson(id(i),pat.x+(i?7:-7),pat.y+5,{idle:true},u,L);
      if(tr&&hs(3)<.5)ambientPerson(id(5),tr.x,tr.y,{kid:true,idle:true,bounce:tr},u,L);
      else if(!pat&&hs(4)<.12)ambientPerson(id(6),L.x+L.w/2,L.y+L.h/2,{},u,L);
    }else if(L.k==='playground'){
      for(let i=0,n=2+Math.floor(hs(1)*3);i<n;i++)ambientPerson(id(i),L.x+L.w*(.2+.6*hs(10+i)),L.y+L.h*(.2+.6*hs(20+i)),{kid:true,run:true},u,L);
      if(hs(5)<.7)ambientPerson(id(9),L.x+12,L.y+12,{idle:true},u,L);
    }else if(L.k==='court'&&L.court==='basket'&&hs(1)<.6){for(let i=0,n=2+(hs(2)<.5?1:0);i<n;i++)ambientPerson(id(i),L.x+L.w*(.3+.4*hs(10+i)),L.y+L.h*(.3+.4*hs(20+i)),{kid:hs(30+i)<.5,run:true},u,L);}
    else if(L.k==='green'&&hs(1)<.6)ambientPerson(id(0),L.x+L.w*.3,L.y+18,{idle:true},u,L);
    else if(L.k==='allotment'&&hs(1)<.6)ambientPerson(id(0),L.x+L.w*hs(2),L.y+L.h*hs(3),{},u,L);
    else if(L.k==='cemetery'&&hs(1)<.35)ambientPerson(id(0),L.x+L.w/2,L.y+L.h/2,{idle:true},u,L);
  }
  for(const b of u.buildings)if(b.model==='diner'&&hash3(b.id%100003,1,77)<.75){const d=W.shopDoor(b,b.x+b.w/2,b.y+b.h/2);for(let i=0,n=hash3(b.id%100003,2,77)<.5?2:1;i<n;i++)ambientPerson((b.id%100003)*3+i+20000,d.x+(i?9:-9),d.y,{idle:true},u,null);}
}
function removeAmbientFor(u){for(let i=ambient.length-1;i>=0;i--)if(ambient[i]._u===u)ambient.splice(i,1);}
function updateAmbient(dt){
  const m=clockMinutes(),day=m>7*60&&m<20.5*60&&wx.rain<.5,c=camera,t=performance.now()/1000;
  const moving=day?vehicles.filter(v=>!v.dormant&&Math.abs(v.speed)>=14&&Math.abs(v.x-c.x)<1100&&Math.abs(v.y-c.y)<1100):[];
  for(const p of ambient){
    p.hidden=!day;if(!day||Math.abs(p.x-c.x)>900||Math.abs(p.y-c.y)>900)continue;
    // a car coming at them: off its line, now
    let threat=null,td=150;
    for(const v of moving){if(Math.abs(v.x-p.x)>td||Math.abs(v.y-p.y)>td)continue;const d=Math.hypot(v.x-p.x,v.y-p.y);if(d<td){td=d;threat=v;}}
    if(threat){
      const ax=p.x-threat.x,ay=p.y-threat.y,hx=Math.cos(threat.a),hy=Math.sin(threat.a),side=(-hy*ax+hx*ay)>=0?1:-1,l=Math.hypot(ax,ay)||1;
      let fx=ax/l*.4-hy*side*.9,fy=ay/l*.4+hx*side*.9;const fl=Math.hypot(fx,fy);
      p.tx=p.x+fx/fl*70;p.ty=p.y+fy/fl*70;p.panic=4;p.bounce=null;
    }
    if(p.panic>0)p.panic-=dt;
    if(p.bounce&&knockOf(p.bounce.id))p.bounce=null;
    const dx=p.tx-p.x,dy=p.ty-p.y,d=Math.hypot(dx,dy),sp=p.panic>0?(p.kid?48:58):p.run?(p.kid?26:20):11;
    if(d>2){p.a=Math.atan2(dy,dx);const st=Math.min(d,sp*dt);p.x+=dx/d*st;p.y+=dy/d*st;p.speed=sp;p.phase+=dt*(4+sp*.18);}
    else{p.speed=0;p.wait-=dt;
      if(p.wait<=0&&p.panic<=0){p.wait=2+Math.random()*5;const L=p.lot;
        if(L&&!p.idle){p.tx=clamp(p.hx+(Math.random()-.5)*Math.min(L.w,140),L.x+6,L.x+L.w-6);p.ty=clamp(p.hy+(Math.random()-.5)*Math.min(L.h,140),L.y+6,L.y+L.h-6);}
        else{p.tx=p.hx;p.ty=p.hy;if(d<=2)p.a+=(Math.random()-.5)*1.4;}}}
    p.z=p.bounce?groundZ(p.x,p.y)+9+Math.abs(Math.sin(t*3.2+p.ri))*11:undefined;
  }
}
function onClientUnit(kind,u){
  if(u.pieces&&u.pieces.length)GROUND[kind==='load'?'add':'remove'](u.pieces);
  visUnit(kind,u);   // the spatial index (visible) takes the unit's items in or out
  treeUnit(kind,u);bldUnit(kind,u);propUnit(kind,u);
  if(kind==='load'){
    if(u.S&&!FAR_REC.has(u.key))keepFarRecord(farRecord(farTownData(W,u),performance.now()));
    addStreetDetail(u);addLitterFor(u);addAmbientFor(u);
    if(mode==='online')for(const c of u.parked)if(!wokenPks.has(c.pk))addLocalParked(c,u);
  }else{
    removeStreetDetail(u);removeLitterFor(u);removeAmbientFor(u);
    for(let i=vehicles.length-1;i>=0;i--){const v=vehicles[i];if(v.local&&v.unitKey===u.key){vehicleById.delete(v.id);vehicles.splice(i,1);}}
  }
  buildSurfaces();clutterCache.clear();mapTilesDirty(u.box);
}
W.onUnits(onClientUnit);
const streamInfo={pending:0,steps:0};
// World generation gets what's left of a 60 fps frame after the last frame's drawing and simulation
// (5-10 ms), and 12 ms when a unit right where you are is still missing.
function streamBudget(){
  const r=perfRing[(perfI+PERF_N-1)%PERF_N],other=(r.all||0)-(r.stream||0);
  let b=clamp(14-other,5,10);if((streamInfo.nearest??Infinity)<1500)b=Math.max(b,12);
  return b;
}
function streamClient(budget){
  const q=viewVeh()||me,foci=[{x:q.x,y:q.y}];
  if(activeCamera&&Math.hypot(activeCamera.x-q.x,activeCamera.y-q.y)>2000)foci.push({x:activeCamera.x,y:activeCamera.y});
  // ahead: lakes and rivers worked out in spare time as far as the far terrain reaches (it samples the carved land)
  Object.assign(streamInfo,W.streamWorld(foci,{load:10500,keep:13500,budget,ahead:farReach>20000?62000:20000}));
}
// ---- signs (v18.1) -------------------------------------------------------------------------
// Street names, traffic signs, city limits, billboards and graffiti, all placed in each tab from
// the unit's own roads (nothing on the wire). Each city has its own way with them: the colour of
// its street-name blades, whether its signals stand on posts, hang from mast arms or span wires,
// US or European traffic signs, and how many billboards and tags.
const SIGNS=[],SIGN_FONT_W=12/14;
// one line of capitals, centred on (x,y,z), on a face whose right and up are r and up (unit
// vectors): h is the cap height. Letters come from the font atlas (cutout), in `col`.
function drawText(str,x,y,z,r,up,h,col,glow=0,bias=1.8){
  const n=str.length,cw=h*SIGN_FONT_W,x0=-n*cw/2;if(!n)return;
  emitLevel=glow;
  for(let i=0;i<n;i++){
    const c=str.charCodeAt(i)-32;if(c<=0||c>95)continue;
    const cu=(c&15)*4,cv=(c>>4)*4,a=x0+i*cw,b=a+cw,P=(t,w)=>({x:x+r[0]*t+up[0]*w,y:y+r[1]*t+up[1]*w,z:z+r[2]*t+up[2]*w});
    worldPolyT([{...P(a,-h/2),u:cu+.5,v:cv+.25},{...P(b,-h/2),u:cu+3.5,v:cv+.25},{...P(b,h/2),u:cu+3.5,v:cv+3.75},{...P(a,h/2),u:cu+.5,v:cv+3.75}],col,1,T.font,bias,1,1,0,0,1);
  }
  emitLevel=0;
}
const textW=(str,h)=>str.length*h*SIGN_FONT_W;
// a flat panel facing yaw `a` (its outward normal), centred at (x,y), from z0 to z1, w wide:
// the face in `col`, the back and edges in `back`. Returns the face's frame for text.
function signPanel(x,y,a,w,z0,z1,col,back='#8f979a',t=.5){
  const nx=Math.cos(a),ny=Math.sin(a),rx=ny,ry=-nx;   // (the face's right as you look at it)
  matLevel=4;worldBox({x:x-nx*t/2,y:y-ny*t/2},Math.atan2(ry,rx),w,t,z0,z1,back);matLevel=0;
  const P=(u,z)=>({x:x+rx*u+nx*.06,y:y+ry*u+ny*.06,z});
  fp([P(-w/2,z0),P(w/2,z0),P(w/2,z1),P(-w/2,z1)],col,shadeN(nx,ny,0),1.2);
  return{x:x+nx*.1,y:y+ny*.1,r:[rx,ry,0],up:[0,0,1],n:[nx,ny]};
}
const signPost=(x,y,g,h,col='#7d8589',r=.55)=>{matLevel=4;prismW({x,y,z:g},{x,y,z:g+h},r,r*.9,6,[1,0,0],col,null,0,true);matLevel=0;};
// ---- each city's way with signs
const BLADES=[{bg:'#1d6a3c',fg:'#f3f3ec'},{bg:'#1f4f9e',fg:'#f3f3ec'},{bg:'#6a432a',fg:'#efe5cf'},{bg:'#1b1d1f',fg:'#f3f3ec'},{bg:'#efeee6',fg:'#1b1d1f'},{bg:'#1d6a3c',fg:'#f3f3ec'}];
const CITY_STYLE=new Map();
function cityStyle(S){
  // (a metro's cells are one city: one style, kept under each town's name as well)
  const key=S?S.metro?S.metro.key:S.name:'country';if(CITY_STYLE.has(key)){const st=CITY_STYLE.get(key);if(S)CITY_STYLE.set(S.name,st);return st;}
  let h=2166136261;for(const ch of key)h=Math.imul(h^ch.charCodeAt(0),16777619);const H=k=>hash3(h|0,k,7717);
  const big=!!S&&(S.kind==='city'||!!S.metro),[pm,ps]=!S?[0,0]:big?[.45,.3]:S.kind==='town'?[.25,.25]:[.05,.2];
  const st={blade:BLADES[Math.floor(H(1)*BLADES.length)],mount:!S?'post':S.metro&&S.metro.key==='M:0:0'?'mast':H(2)<pm?'mast':H(2)<pm+ps?'span':'post',
    eu:H(3)<.3,yieldT:H(4)<.35,allway:H(5)<.6,pole:['#7d8589','#2c3336','#9a9384','#3d4a3e'][Math.floor(H(6)*4)],
    bill:!S?.5:big?.6+H(7)*.4:.25+H(7)*.5,tags:!S?.2:.15+H(8)*.85,limits:H(9)<.5?[25,35,40,45]:[30,35,45,50],limitsK:[40,50,60,70],
    pop:S?Math.round((big?60000:S.kind==='town'?9000:1200)*(.6+H(10)*.9)/10)*10:0,founded:1790+Math.floor(H(11)*130)};
  CITY_STYLE.set(key,st);if(S)CITY_STYLE.set(S.name,st);return st;
}
// ---- street names: generated from the road itself, the same in every tab (since v21.33 in shared lessons.js, imported above)
// ---- placing them: per unit, from its roads and junctions
// ---- interstate signs: a reassurance shield after each end of a stretch, and at each exit a green
// guide sign ahead of the off-ramp, an EXIT sign in the gore, a stop sign where the off-ramp meets
// the highway and a shield (with the direction) at the foot of each on-ramp
function addIstSigns(u){
  const H=u.H,I=W.IST,add=o=>SIGNS.push({...o,_u:u}),dirs=H.dir?['SOUTH','NORTH']:['EAST','WEST'],num=H.name.slice(2);
  const shoulder=(s,side,out)=>{const p=W.istAt(H,s),nx=-p.ty*side,ny=p.tx*side,o=I.off+I.cw/2+out;return{x:p.x+nx*o,y:p.y+ny*o,a:Math.atan2(-p.ty*side,-p.tx*side)};};
  for(const side of[1,-1]){
    const q=shoulder(side>0?900:H.len-900,side,26);add({k:'shield',...q,num,dir:dirs[side>0?0:1]});
    if(!H.exit)continue;
    const sd=H.exit.s-1500*side,R=H.ramps.find(r=>r.side===side&&!r.on),O=H.ramps.find(r=>r.side===side&&r.on);
    const g=shoulder(sd-1000*side,side,40);add({k:'guide',...g,no:H.exit.no+(side>0?'':'B'),l1:R.road,l2:R.dest,l3:'NEXT RIGHT'});
    const e=shoulder(sd+220*side,side,52);add({k:'gore',...e,no:H.exit.no+(side>0?'':'B')});
    const P=R.pts,n=P.length,a=P[n-6],b=P[n-3],L=Math.hypot(b.x-a.x,b.y-a.y)||1,tx=(b.x-a.x)/L,ty=(b.y-a.y)/L;
    add({k:'stop',x:b.x-ty*(I.rampW/2+9),y:b.y+tx*(I.rampW/2+9),a:Math.atan2(-ty,-tx)});
    const Q=O.pts,c=Q[2],d=Q[6],M=Math.hypot(d.x-c.x,d.y-c.y)||1,ux=(d.x-c.x)/M,uy=(d.y-c.y)/M;
    add({k:'shield',x:c.x-uy*(I.rampW/2+12),y:c.y+ux*(I.rampW/2+12),a:Math.atan2(-uy,-ux),num,dir:dirs[side>0?0:1],ramp:true});
  }
}
function addSigns(u){
  if(u.H&&u.H.ist){addIstSigns(u);return;}
  const st=cityStyle(u.S),seen=new Set(),rr=unitRng(u,0x5167),R=i=>W.roadPaths[i],add=o=>SIGNS.push({...o,_u:u});
  const right=(dx,dy)=>[-dy,dx];   // a driver's right
  const spot=(x,y,pad=4)=>W.rectClearOfRoads(x-pad,y-pad,pad*2,pad*2,2)&&!W.solidAt(x,y,4,4,groundZ(x,y)+3);
  // the first clear spot at one of the distances along r, one of the offsets out from its kerb on the right
  const findSpot=(r,ss,offs,put,dir=1)=>{for(const s0 of ss){if(s0<0||s0>r.len)continue;const P=sampleRoad(r,s0),[rx,ry]=right(P.tx*dir,P.ty*dir),hr=W.halfAt(r,s0);
    for(const o of offs){const x=P.x+rx*(hr+o),y=P.y+ry*(hr+o);if(spot(x,y,3)){put(P,x,y);return true;}}}return false;};
  for(const r of u.roads){
    if(!r||r.foreign||r.kind==='highway'||r.kind==='country'||r.ist||r.ramp)continue;
    const sig=r.signals||[];
    for(const j of r.junctions||[]){
      const o=R(j.to);if(!o||o.kind==='highway'||o===r)continue;
      const P=sampleRoad(r,j.s),key=Math.round(P.x/60)+','+Math.round(P.y/60);if(seen.has(key))continue;seen.add(key);
      const sg=sig.find(q=>Math.abs(q.s-j.s)<60),tee=j.end&&(j.s<1||j.s>r.len-1),ring=r.ring||o.ring;
      if(ring)continue;   // (a cul-de-sac's turning circle: the street's own name serves)
      const back=tee?(j.s<1?1:-1):(rr()<.5?1:-1),side=rr()<.5?1:-1,ho=W.halfAt(o,j.ts),hr=W.halfAt(r,j.s);
      // the street-name post on a corner (signal junctions in mast and span cities carry the names overhead)
      if(!(sg&&st.mount!=='post')&&streetName(r)!==streetName(o)){
        const x=P.x+P.tx*back*(ho+11)-P.ty*side*(hr+10),y=P.y+P.ty*back*(ho+11)+P.tx*side*(hr+10);
        if(spot(x,y))add({k:'blade',x,y,a1:Math.atan2(P.ty,P.tx),a2:Math.atan2(-P.tx,P.ty),n1:streetName(r),n2:streetName(o),st});
      }
      if(sg)continue;
      // stop or give way: the end of a T, or every approach of a crossing between equals (else the lesser road's)
      // (an all-way stop only where two local streets cross, and only in a US-style city; where two
      // equal main roads cross unsignalled, one of them stops)
      const minor=r.kind==='local'&&o.kind!=='local'||r.width<o.width-6,equal=r.kind===o.kind,allway=equal&&r.kind==='local'&&st.allway&&!st.eu;
      const approaches=tee?[back]:allway||minor||equal&&r.index<o.index?[1,-1]:[];
      for(const b of approaches){
        const dx=-P.tx*b,dy=-P.ty*b,[rx,ry]=right(dx,dy),x=P.x+P.tx*b*(ho+15)+rx*(hr+6),y=P.y+P.ty*b*(ho+15)+ry*(hr+6);
        if(spot(x,y))add({k:tee&&st.yieldT&&r.kind==='local'&&!r.wantCul?'yield':'stop',x,y,a:Math.atan2(-dy,-dx),allway:!tee&&allway,st});
      }
    }
    // a dead end: the sign at the mouth of a street that ends in a cul-de-sac
    if(r.wantCul&&r.len>200)findSpot(r,[70,100,130],[6,9,13],(P,x,y)=>add({k:'deadend',x,y,a:Math.atan2(-P.ty,-P.tx),st}));
    // speed limits a little way in from each end, facing the traffic that's just turned in
    if(r.len>520&&!r.ring&&!r.wantCul)for(const e of[0,1]){
      const s0=e?r.len-170:170,P=sampleRoad(r,s0),dx=e?-P.tx:P.tx,dy=e?-P.ty:P.ty,[rx,ry]=right(dx,dy),hr=W.halfAt(r,s0),x=P.x+rx*(hr+6),y=P.y+ry*(hr+6);
      const lim=r.kind==='bypass'?3:r.kind==='boulevard'?2:r.kind==='avenue'?1:0;
      if(rr()<.75&&spot(x,y))add({k:'limit',x,y,a:Math.atan2(-dy,-dx),n:st.eu?st.limitsK[lim]:st.limits[lim],st});
    }
  }
  // zebra crossings: the crossing sign each side, both ways
  for(const r of u.roads)for(const k of r.crossings||[]){const P=sampleRoad(r,k.s),hr=W.halfAt(r,k.s);for(const sd of[-1,1]){const x=P.x-P.ty*sd*(hr+6),y=P.y+P.tx*sd*(hr+6);if(spot(x,y))add({k:'xing',x,y,a:Math.atan2(P.ty,P.tx),st});}}
  // the city limits: where each road crosses into the town, facing the way in
  if(u.S&&u.S.box)for(const r of u.roads){
    if(!r||r.ring||r.len<300)continue;
    let prev=null;for(let s0=0;s0<=r.len;s0+=60){const P=sampleRoad(r,s0),inside=W.townInset(u.S,P.x,P.y)>=0;
      if(prev!==null&&inside!==prev){const d=inside?1:-1;
        findSpot(r,[s0,s0+d*60,s0-d*60],[10,15,22],(Q,x,y)=>add({k:'limits',x,y,a:Math.atan2(-Q.ty*d,-Q.tx*d),name:u.S.name,big:r.foreign||r.kind!=='local',st}),d);break;}
      prev=inside;}
  }
  // billboards along the main roads (and highways), set back and angled to the oncoming traffic
  let last=null;
  for(const r of u.roads){
    if(!r||!(r.kind==='avenue'||r.kind==='boulevard'||r.kind==='bypass'||r.kind==='highway'))continue;
    for(let s0=250+rr()*300;s0<r.len-150;s0+=420+rr()*500){
      if(rr()>st.bill*.55)continue;
      const P=sampleRoad(r,s0),sd=rr()<.5?1:-1,off=W.halfAt(r,s0)+38+rr()*25,x=P.x-P.ty*sd*off,y=P.y+P.tx*sd*off;
      if(last&&Math.hypot(last.x-x,last.y-y)<700)continue;
      if(!W.rectClearOfRoads(x-40,y-40,80,80,6)||W.solidAt(x,y,40,12,groundZ(x,y)+8))continue;
      // facing back toward the road, turned a little to meet the traffic coming one way
      const toward=rr()<.5?1:-1,nrm=[P.ty*sd,-P.tx*sd],tw=[P.tx*toward,P.ty*toward],fx=nrm[0]*.82-tw[0]*.57,fy=nrm[1]*.82-tw[1]*.57;
      add({k:'bill',x,y,a:Math.atan2(fy,fx),ad:Math.floor(hash3(Math.round(x),Math.round(y),4141)*ADS.length),legs:rr()<.5?1:2,st});last={x,y};
    }
  }
}
function removeSigns(u){dropUnitItems(SIGNS,u);}
// Billboards: invented brands, each with its colours, a logo and a line.
const ADS=[
  {brand:'MERIDIAN COLA',line:'TASTE THE HARBOR',bg:'#c42b2b',fg:'#ffffff',acc:'#ffd23a',logo:'disc'},
  {brand:'KESTREL AIR',line:'FLY THE COAST',bg:'#1e4f9c',fg:'#ffffff',acc:'#ff8a2a',logo:'wing'},
  {brand:'HOLLOW PINE',line:'SODA SINCE 1922',bg:'#2f6b3f',fg:'#f6f0dc',acc:'#e9c46a',logo:'tree'},
  {brand:'BRASSWORKS',line:'BEER WITH BACKBONE',bg:'#2a2421',fg:'#f2c14e',acc:'#c97b2a',logo:'stripes'},
  {brand:'ORCHID MOBILE',line:'4 BARS EVERYWHERE',bg:'#6b2f86',fg:'#ffffff',acc:'#ff6fb5',logo:'bars'},
  {brand:'QUARRY BURGERS',line:'OPEN LATE',bg:'#f2b632',fg:'#2a1a12',acc:'#c0392b',logo:'disc'},
  {brand:'LANTERN INSURANCE',line:'WE COVER IT',bg:'#f1efe8',fg:'#1d2b45',acc:'#e1a72b',logo:'flame'},
  {brand:'ZEPHYR MOTORS',line:'DRIVE THE WIND',bg:'#1b1d22',fg:'#e9edf2',acc:'#3fa9f5',logo:'chevron'},
  {brand:'WHARF 9 RADIO',line:'88.4 FM',bg:'#e85d26',fg:'#ffffff',acc:'#1b1b1b',logo:'waves'},
  {brand:'MERIDIAN SAVINGS',line:'BUILT TO LAST',bg:'#0f3d3e',fg:'#e8f1ec',acc:'#c9a227',logo:'peak'},
  {brand:'EMBER COFFEE',line:'ROASTED HERE',bg:'#5a3523',fg:'#f6e7d3',acc:'#e07a3f',logo:'cup'},
  {brand:'RAVEN TIRES',line:'GRIP THE ROAD',bg:'#f3d23a',fg:'#161616',acc:'#161616',logo:'ring'},
  {brand:'GOLDEN DOCK CASINO',line:'FEELING LUCKY?',bg:'#141414',fg:'#f2c14e',acc:'#d63a3a',logo:'disc'},
  {brand:'FERRYLINE',line:'ISLANDS DAILY',bg:'#e9f3f6',fg:'#0d4a6b',acc:'#2a9fd6',logo:'waves'},
  {brand:'SPARROW SHOES',line:'WALK ON AIR',bg:'#f6b7c6',fg:'#3a1d2b',acc:'#ffffff',logo:'wing'},
  {brand:'COMET PIZZA',line:'30 MIN OR FREE',bg:'#1c2a6b',fg:'#ffd23a',acc:'#e8452c',logo:'chevron'}
];
// a logo in a w×h box at (u0,v0) on a face (P maps face u,v to the world): a handful of flat shapes.
// All lie in one plane, so a shape over another colour needs its own depth bias, LOGO_STEP above what it
// covers (v21.22): at the same bias the two fight. Much less than .4 fails close up at an angle (the bias is per vertex) and far off.
const LOGO_STEP=.4;
function drawLogo(kind,P,u0,v0,w,h,col,col2,m){
  const cu=u0+w/2,cv=v0+h/2,R=Math.min(w,h)*.42,circ=(cx,cy,r,c,n=16,over=0)=>{const q=[];for(let i=0;i<n;i++){const t=i/n*Math.PI*2;q.push(P(cx+Math.cos(t)*r,cy+Math.sin(t)*r));}fp(q,c,m,2.2+over*LOGO_STEP);};
  const quad=(a,b,c,d,col,over=0)=>fp([P(...a),P(...b),P(...c),P(...d)],col,m,2.2+over*LOGO_STEP);
  switch(kind){
    case'disc':circ(cu,cv,R,col);circ(cu,cv,R*.55,col2,16,1);break;
    case'ring':circ(cu,cv,R,col);circ(cu,cv,R*.62,col2,16,1);break;
    case'wing':fp([P(cu-R,cv-R*.4),P(cu+R,cv+R*.7),P(cu,cv-R*.1)],col,m,2.2);fp([P(cu-R*.6,cv-R*.75),P(cu+R*.7,cv+R*.15),P(cu-.1*R,cv-R*.45)],col,m,2.25);break;
    case'tree':fp([P(cu-R*.8,cv-R*.4),P(cu+R*.8,cv-R*.4),P(cu,cv+R)],col,m,2.2);quad([cu-R*.12,cv-R],[cu+R*.12,cv-R],[cu+R*.12,cv-R*.4],[cu-R*.12,cv-R*.4],col);break;
    case'stripes':for(let k=0;k<3;k++){const o=(k-1)*R*.62;quad([cu-R+o,cv-R],[cu-R*.62+o,cv-R],[cu+R*.62+o*.1,cv+R],[cu+R*.24+o*.1,cv+R],k===1?col2:col,k);}break;
    case'bars':for(let k=0;k<4;k++){const x=cu-R+k*R*.55;quad([x,cv-R],[x+R*.38,cv-R],[x+R*.38,cv-R+R*(.6+k*.45)],[x,cv-R+R*(.6+k*.45)],col);}break;
    case'flame':{const q=[];for(let i=0;i<=12;i++){const t=i/12*Math.PI*2,r=R*(.55+.45*Math.max(0,Math.sin(t)));q.push(P(cu+Math.cos(t)*r*.7,cv+Math.sin(t)*r*(Math.sin(t)>0?1.3:.7)));}fp(q,col,m,2.2);circ(cu,cv-R*.15,R*.25,col2,10,1);break;}
    case'chevron':for(let k=0;k<2;k++){const x=cu-R*.7+k*R*.7;fp([P(x,cv-R),P(x+R*.35,cv-R),P(x+R*.9,cv),P(x+R*.35,cv+R),P(x,cv+R),P(x+R*.55,cv)],col,m,2.2);}break;
    case'waves':for(let k=0;k<3;k++){const y=cv-R*.7+k*R*.7,q=[],q2=[];for(let i=0;i<=8;i++){const x=cu-R+i*R/4,yy=y+Math.sin(i/8*Math.PI*2)*R*.18;q.push(P(x,yy));q2.unshift(P(x,yy+R*.22));}fp([...q,...q2],k===1?col2:col,m,2.2);}break;
    case'peak':fp([P(cu-R,cv-R*.7),P(cu+R,cv-R*.7),P(cu+R*.25,cv+R*.8),P(cu,cv+R*.35),P(cu-R*.3,cv+R*.6)],col,m,2.2);break;
    case'cup':quad([cu-R*.6,cv-R*.8],[cu+R*.35,cv-R*.8],[cu+R*.5,cv+R*.45],[cu-R*.75,cv+R*.45],col);circ(cu+R*.62,cv-R*.1,R*.3,col,10);circ(cu+R*.62,cv-R*.1,R*.15,col2,10,1);
      for(const x of[-.35,0,.3])quad([cu+R*x,cv+R*.6],[cu+R*(x+.08),cv+R*.6],[cu+R*(x+.16),cv+R*1.0],[cu+R*(x+.08),cv+R*1.0],col);break;
  }
}
// ---- drawing each kind
const signFace=(x,y,a,z)=>{const nx=Math.cos(a),ny=Math.sin(a),rx=ny,ry=-nx;return(u,v,o=.12)=>({x:x+rx*u+nx*o,y:y+ry*u+ny*o,z:z+v});};
function regularPoly(P,n,r,rot,col,m,bias,o){const q=[];for(let i=0;i<n;i++){const t=rot+i/n*Math.PI*2;q.push(P(Math.cos(t)*r,Math.sin(t)*r,o));}fp(q,col,m,bias);}
function pedPicto(P,s,col,m){   // a walking figure, s high, centred
  const c=(u,v,r)=>{const q=[];for(let i=0;i<10;i++){const t=i/10*Math.PI*2;q.push(P(u+Math.cos(t)*r,v+Math.sin(t)*r,.2));}fp(q,col,m,2.4);};
  c(s*.05,s*.38,s*.1);fp([P(-s*.08,s*.26,.2),P(s*.12,s*.26,.2),P(s*.1,-s*.05,.2),P(-s*.1,-s*.05,.2)],col,m,2.4);
  fp([P(-s*.1,-s*.05,.2),P(0,-s*.05,.2),P(-s*.2,-s*.45,.2),P(-s*.3,-s*.42,.2)],col,m,2.4);fp([P(0,-s*.05,.2),P(s*.1,-s*.05,.2),P(s*.28,-s*.42,.2),P(s*.18,-s*.45,.2)],col,m,2.4);
  fp([P(-s*.05,s*.22,.2),P(s*.02,s*.2,.2),P(s*.26,s*.02,.2),P(s*.2,-s*.02,.2)],col,m,2.4);
}
function drawSign(sg,c,night){
  const g=groundZ(sg.x,sg.y),st=sg.st,d2=(sg.x-c.x)**2+(sg.y-c.y)**2,words=d2<270*270;
  const front=a=>(c.x-sg.x)*Math.cos(a)+(c.y-sg.y)*Math.sin(a)>0;
  switch(sg.k){
    case'blade':{
      signPost(sg.x,sg.y,g,30,st.pole,.55);
      for(const[a,name,z]of[[sg.a1,sg.n1,g+29],[sg.a2,sg.n2,g+31.4]]){
        const w=Math.max(8,textW(name,1.15)+2.2),ca=Math.cos(a),sa=Math.sin(a);
        matLevel=4;worldBox({x:sg.x+ca*(w/2-1),y:sg.y+sa*(w/2-1)},a,w,.35,z,z+2.1,st.blade.bg);matLevel=0;
        if(words)for(const sd of[1,-1]){const nx=-sa*sd,ny=ca*sd,r=[ny,-nx,0],cx=sg.x+ca*(w/2-1)+nx*.2,cy=sg.y+sa*(w/2-1)+ny*.2;if((c.x-cx)*nx+(c.y-cy)*ny>0)drawText(name,cx,cy,z+1.05,r,[0,0,1],1.15,st.blade.fg);}
      }
      break;}
    case'shield':{   // an interstate shield (blue, a red crown) over a plate with the direction
      signPost(sg.x,sg.y,g,26,'#7d8589',.5);const P=signFace(sg.x,sg.y,sg.a,g+19),m=shadeN(Math.cos(sg.a),Math.sin(sg.a),0),R=[Math.sin(sg.a),-Math.cos(sg.a),0],U=[0,0,1];
      signPanel(sg.x,sg.y,sg.a,9,g+19,g+28.5,'#1f4e9a');signPanel(sg.x,sg.y,sg.a,9.6,g+15.6,g+18.6,'#f4f4ee');
      if(front(sg.a)){
        fp([P(-4.5,7,.14),P(4.5,7,.14),P(4.5,9.5,.14),P(-4.5,9.5,.14)],'#c3241d',m,1.5);
        fp([P(-4.5,9.5,.15),P(4.5,9.5,.15),P(3.4,10.4,.15),P(-3.4,10.4,.15)],'#c3241d',m,1.5);
        if(words){let T=P(0,3.4,.2);drawText(sg.num,T.x,T.y,T.z,R,U,sg.num.length>2?3.2:4.2,'#f8f8f2');T=P(0,8.25,.2);drawText('INTERSTATE',T.x,T.y,T.z,R,U,.85,'#f8f8f2');
          T=P(0,-1.9,.2);drawText(sg.dir,T.x,T.y,T.z,R,U,1.6,'#16181a');}
      }
      break;}
    case'guide':{   // a big green guide sign on two posts, the exit number on a tab on top
      const w=Math.max(64,textW(sg.l2,5.2)+16),h=26,z0=g+15,ca=Math.cos(sg.a),sa=Math.sin(sg.a),rx=sa,ry=-ca,R=[sa,-ca,0],U=[0,0,1],m=shadeN(ca,sa,0);
      for(const sd of[-1,1])signPost(sg.x+rx*sd*(w/2-6),sg.y+ry*sd*(w/2-6),g,z0+h-g,'#8a9296',.9);
      signPanel(sg.x,sg.y,sg.a,w,z0,z0+h,'#1b6b3a');
      const tw=textW('EXIT '+sg.no,2.6)+6,tx=w/2-tw/2-2,tc={x:sg.x+rx*tx,y:sg.y+ry*tx};
      signPanel(tc.x,tc.y,sg.a,tw,z0+h,z0+h+5,'#1b6b3a');
      if(front(sg.a)){const Q=signFace(sg.x,sg.y,sg.a,z0);
        for(const[a,b]of[[[-w/2+1,1],[w/2-1,1.5]],[[-w/2+1,h-1.5],[w/2-1,h-1]],[[-w/2+1,1],[-w/2+1.5,h-1]],[[w/2-1.5,1],[w/2-1,h-1]]])fp([Q(a[0],a[1],.14),Q(b[0],a[1],.14),Q(b[0],b[1],.14),Q(a[0],b[1],.14)],'#f4f4ee',m,1.5);
        if(d2<900*900){let T=Q(tx,h+2.5,.2);drawText('EXIT '+sg.no,T.x,T.y,T.z,R,U,2.6,'#f4f4ee');
          T=Q(0,h*.74,.2);drawText(sg.l1,T.x,T.y,T.z,R,U,3.6,'#f4f4ee');T=Q(0,h*.46,.2);drawText(sg.l2,T.x,T.y,T.z,R,U,5.2,'#f4f4ee');T=Q(0,h*.17,.2);drawText(sg.l3,T.x,T.y,T.z,R,U,2.6,'#f4f4ee');}}
      break;}
    case'gore':{   // EXIT n in the gore, where the ramp leaves
      signPost(sg.x,sg.y,g,20,'#8a9296',.5);signPanel(sg.x,sg.y,sg.a,16,g+15,g+22,'#1b6b3a');
      if(front(sg.a)&&words){const Q=signFace(sg.x,sg.y,sg.a,g+15),R=[Math.sin(sg.a),-Math.cos(sg.a),0],U=[0,0,1];let T=Q(0,4.9,.2);drawText('EXIT',T.x,T.y,T.z,R,U,1.7,'#f4f4ee');T=Q(0,2.1,.2);drawText(sg.no,T.x,T.y,T.z,R,U,2.4,'#f4f4ee');}
      break;}
    case'stop':{
      signPost(sg.x,sg.y,g,21,'#8a9296',.4);const P=signFace(sg.x,sg.y,sg.a,g+23),m=shadeN(Math.cos(sg.a),Math.sin(sg.a),0);
      regularPoly((u,v,o)=>P(u,v,-.15),8,3.7,Math.PI/8,'#9aa1a4',m,1);
      if(front(sg.a)){regularPoly((u,v,o)=>P(u,v,o),8,3.7,Math.PI/8,'#f4f4ee',m,1.4,.1);regularPoly((u,v,o)=>P(u,v,o),8,3.35,Math.PI/8,'#c3241d',m,1.6,.16);
        if(words){const T0=P(0,0,.22);drawText('STOP',T0.x,T0.y,T0.z,[Math.sin(sg.a),-Math.cos(sg.a),0],[0,0,1],1.6,'#f8f8f2');}
        if(sg.allway){const Q=signFace(sg.x,sg.y,sg.a,g+17.6);fp([Q(-2.4,-.9),Q(2.4,-.9),Q(2.4,.9),Q(-2.4,.9)],'#c3241d',m,1.4);if(words){const T0=Q(0,0,.2);drawText('ALL WAY',T0.x,T0.y,T0.z,[Math.sin(sg.a),-Math.cos(sg.a),0],[0,0,1],.75,'#f8f8f2');}}}
      break;}
    case'yield':{
      signPost(sg.x,sg.y,g,20,'#8a9296',.4);const P=signFace(sg.x,sg.y,sg.a,g+22),m=shadeN(Math.cos(sg.a),Math.sin(sg.a),0);
      regularPoly((u,v,o)=>P(u,v,-.15),3,4.2,-Math.PI/2,'#9aa1a4',m,1);
      if(front(sg.a)){regularPoly((u,v,o)=>P(u,v,o),3,4.2,-Math.PI/2,'#c3241d',m,1.4,.1);regularPoly((u,v,o)=>P(u,v,o),3,2.7,-Math.PI/2,'#f6f6f0',m,1.6,.16);
        if(words&&!st.eu){const T0=P(0,.7,.22);drawText('YIELD',T0.x,T0.y,T0.z,[Math.sin(sg.a),-Math.cos(sg.a),0],[0,0,1],.62,'#c3241d');}}
      break;}
    case'limit':{
      signPost(sg.x,sg.y,g,19,'#8a9296',.4);const m=shadeN(Math.cos(sg.a),Math.sin(sg.a),0),R=[Math.sin(sg.a),-Math.cos(sg.a),0],U=[0,0,1];
      if(st.eu){const P=signFace(sg.x,sg.y,sg.a,g+22);regularPoly((u,v,o)=>P(u,v,-.15),16,3.1,0,'#9aa1a4',m,1);
        if(front(sg.a)){regularPoly((u,v,o)=>P(u,v,o),16,3.1,0,'#d0261d',m,1.4,.1);regularPoly((u,v,o)=>P(u,v,o),16,2.35,0,'#f6f6f0',m,1.6,.16);if(words){const T0=P(0,0,.22);drawText(String(sg.n),T0.x,T0.y,T0.z,R,U,1.9,'#141414');}}}
      else{const p=signPanel(sg.x,sg.y,sg.a,4.8,g+18.5,g+24.5,'#f6f6f0');
        if(front(sg.a)){const Q=signFace(sg.x,sg.y,sg.a,g+18.5);fp([Q(-2.2,.25,.14),Q(2.2,.25,.14),Q(2.2,.45,.14),Q(-2.2,.45,.14)],'#141414',m,1.5);
          if(words){for(const[t,v,h]of[['SPEED',5.15,.72],['LIMIT',4.25,.72],[String(sg.n),2.1,2.1]]){const T0=Q(0,v,.2);drawText(t,T0.x,T0.y,T0.z,R,U,h,'#141414');}}}}
      break;}
    case'deadend':case'xing':{
      signPost(sg.x,sg.y,g,19,'#8a9296',.4);const m=shadeN(Math.cos(sg.a),Math.sin(sg.a),0),R=[Math.sin(sg.a),-Math.cos(sg.a),0],U=[0,0,1],P=signFace(sg.x,sg.y,sg.a,g+22.5);
      const draw=a=>{const Pa=signFace(sg.x,sg.y,a,g+22.5),ma=shadeN(Math.cos(a),Math.sin(a),0),Ra=[Math.sin(a),-Math.cos(a),0];
        if(st.eu){regularPoly((u,v,o)=>Pa(u,v,o),4,3.6,Math.PI/4,'#1f4f9e',ma,1.4,.1);
          if(sg.k==='xing'){regularPoly((u,v,o)=>Pa(u,v,o),3,2.3,Math.PI/2,'#f6f6f0',ma,1.6,.16);pedPicto((u,v,o)=>Pa(u,v-.3,o+.1),2.1,'#141414',ma);}
          else{fp([Pa(-.5,-2,.16),Pa(.5,-2,.16),Pa(.5,1.2,.16),Pa(-.5,1.2,.16)],'#f6f6f0',ma,1.6);fp([Pa(-1.8,1.2,.16),Pa(1.8,1.2,.16),Pa(1.8,2,.16),Pa(-1.8,2,.16)],'#d0261d',ma,1.6);}}
        else{regularPoly((u,v,o)=>Pa(u,v,o),4,4,0,'#141414',ma,1.4,.08);regularPoly((u,v,o)=>Pa(u,v,o),4,3.65,0,'#f3c623',ma,1.5,.12);
          if(sg.k==='xing')pedPicto((u,v,o)=>Pa(u,v,o+.1),3.6,'#141414',ma);
          else if(words){for(const[t,v]of[['DEAD',.6],['END',-.7]]){const T0=Pa(0,v,.2);drawText(t,T0.x,T0.y,T0.z,Ra,U,.95,'#141414');}}}};
      regularPoly((u,v,o)=>P(u,v,-.15),4,st.eu?3.6:4,st.eu?Math.PI/4:0,'#9aa1a4',m,1);
      if(sg.k==='xing'){if(front(sg.a))draw(sg.a);if(front(sg.a+Math.PI))draw(sg.a+Math.PI);}else if(front(sg.a))draw(sg.a);
      break;}
    case'limits':{
      const w=sg.big?Math.max(34,textW(sg.name,3.2)+8):Math.max(20,textW(sg.name,2.1)+5),h=sg.big?16:10,z0=g+(sg.big?16:12),R=[Math.sin(sg.a),-Math.cos(sg.a),0],U=[0,0,1];
      const ca=Math.cos(sg.a),sa=Math.sin(sg.a),rx=sa,ry=-ca;for(const sd of[-1,1])signPost(sg.x+rx*sd*(w/2-2),sg.y+ry*sd*(w/2-2),g,h+(z0-g),st.pole,.6);
      const col=st.eu?'#f4f1e6':sg.big?'#1d6a3c':'#f4f4ee',ink=st.eu?'#141414':sg.big?'#f4f4ee':'#1d6a3c';
      signPanel(sg.x,sg.y,sg.a,w,z0,z0+h,col);
      if(front(sg.a)){const Q=signFace(sg.x,sg.y,sg.a,z0),m=shadeN(ca,sa,0);
        if(st.eu){for(const[a,b]of[[[-w/2+.6,.6],[w/2-.6,1.1]],[[-w/2+.6,h-1.1],[w/2-.6,h-.6]]])fp([Q(a[0],a[1],.14),Q(b[0],a[1],.14),Q(b[0],b[1],.14),Q(a[0],b[1],.14)],'#c3241d',m,1.5);}
        else fp([Q(-w/2+.5,.5,.13),Q(w/2-.5,.5,.13),Q(w/2-.5,.9,.13),Q(-w/2+.5,.9,.13)],ink,m,1.5);
        if(d2<600*600){const big=sg.big?3.2:2.1,T0=Q(0,h*.58,.2);drawText(sg.name,T0.x,T0.y,T0.z,R,U,big,ink);
          const T1=Q(0,h*.24,.2);drawText(st.eu?'EST. '+st.founded:'POP. '+st.pop.toLocaleString('en-US'),T1.x,T1.y,T1.z,R,U,big*.42,ink);}}
      break;}
    case'bill':{
      const ad=ADS[sg.ad],w=120,h=40,z0=g+52,ca=Math.cos(sg.a),sa=Math.sin(sg.a),rx=sa,ry=-ca,R=[rx,ry,0],U=[0,0,1];
      matLevel=4;
      for(const sd of sg.legs===1?[0]:[-1,1]){const lx=sg.x+rx*sd*w*.28-ca*2,ly=sg.y+ry*sd*w*.28-sa*2;prismW({x:lx,y:ly,z:g},{x:lx,y:ly,z:z0+4},sg.legs===1?2.6:1.6,sg.legs===1?2.2:1.4,8,[1,0,0],'#6d7478',null,0,true);}
      worldBox({x:sg.x-ca*3,y:sg.y-sa*3},Math.atan2(ry,rx),w,5,z0-1.2,z0,'#5d6468');   // the catwalk
      worldBox({x:sg.x-ca*1.4,y:sg.y-sa*1.4},Math.atan2(ry,rx),w+2,2.4,z0,z0+h+1,'#4d5458');matLevel=0;
      if(front(sg.a)){
        const Q=signFace(sg.x,sg.y,sg.a,z0),m=shadeN(ca,sa,0),lit=night?120:0,far=d2>950*950;
        emitLevel=lit;fp([Q(-w/2,.5,.15),Q(w/2,.5,.15),Q(w/2,h,.15),Q(-w/2,h,.15)],ad.bg,m,1.4);
        drawLogo(ad.logo,(u,v)=>Q(u,v,.3),-w/2+5,5,32,32,ad.acc,ad.bg,m);emitLevel=0;
        if(!far){const room=w-46,bh=Math.min(9,room/(ad.brand.length*SIGN_FONT_W)),T0=Q(18,h*.62,.35),T1=Q(18,h*.24,.35);
          drawText(ad.brand,T0.x,T0.y,T0.z,R,U,bh,ad.fg,lit);drawText(ad.line,T1.x,T1.y,T1.z,R,U,Math.min(4.2,room/(ad.line.length*SIGN_FONT_W)),ad.acc===ad.bg?ad.fg:ad.acc,lit);}
        if(night)for(const sd of[-1,-.33,.33,1]){const L=Q(sd*w*.4,h+5,7);farLight(L.x,L.y,L.z,1.6,'#fff1cc',c,1.2,255);}
      }
      break;}
  }
}
function drawSigns(c,night){
  for(const sg of SIGNS){
    const r=sg.k==='bill'?1800:sg.k==='limits'||sg.k==='guide'?1100:520;
    if((sg.x-c.x)**2+(sg.y-c.y)**2>r*r||!inFrustum(sg.x,sg.y,sg.k==='bill'?80:20))continue;
    drawSign(sg,c,night);
  }
}
let signalProps=[];
const unitRng=(u,salt)=>rngFactory(((u.num%4294967296)^salt)>>>0);
function addStreetDetail(u){
  const rr=unitRng(u,0x51ab7);
  for(const r of u.roads){
    for(const k of r.crossings||[]){const q=sampleRoad(r,k.s);STREET.crossings.push({x:q.x,y:q.y,tx:q.tx,ty:q.ty,half:W.halfAt(r,k.s),_u:u});}
    if(r.kind==='highway'||r.kind==='country'||r.ist||r.ramp)continue;
    for(let s0=90+rr()*200;s0<r.len-40;s0+=300+rr()*320){const p=sampleRoad(r,s0),l=(rr()<.5?-1:1)*r.width*.2;STREET.manholes.push({x:p.x-p.ty*l,y:p.y+p.tx*l,_u:u});}
  }
  addSigns(u);
  for(const p of u.props){if(p.k==='signal'){p._st=cityStyle(u.S);signalProps.push(p);}
    if(p.nx!==undefined)p.side=(p.nx*-Math.sin(p.a)+p.ny*Math.cos(p.a))>=0?1:-1;else p.side=1;}
}
function dropUnitItems(arr,u){let j=0;for(const it of arr)if(it._u!==u)arr[j++]=it;arr.length=j;}
function removeStreetDetail(u){for(const k in STREET)dropUnitItems(STREET[k],u);dropUnitItems(signalProps,u);removeSigns(u);}
function clearStreetDetail(){LITTER_Q.length=0;for(const k in STREET)STREET[k].length=0;signalProps.length=0;SIGNS.length=0;litterGrid.clear();grimeGrid.clear();litterCount=0;clutterCache.clear();}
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
  drawLitter(c);
}
const sigTime=()=>mode==='online'&&serverTimeOffset!==null?serverNow():(sim?sim.elapsed:elapsed);
const SIG_ON=['#ff3b2f','#ffb000','#3cff7a'],SIG_OFF=['#3a1d1b','#3a2c12','#163021'];
function drawSignalHead(x,y,z,face,state,night){
  const f=[Math.cos(face),Math.sin(face)];
  matLevel=4;worldBox({x:x+f[0]*1.2,y:y+f[1]*1.2},face,2.6,3.8,z,z+10.5,'#23292c');matLevel=0;
  for(let k=0;k<3;k++){const on=gridK>.5&&state===2-k,zz=z+8.2-k*3;emitLevel=on?255:0;worldBox({x:x+f[0]*2.7,y:y+f[1]*2.7},face,.5,2.2,zz-1,zz+1,on?SIG_ON[2-k]:SIG_OFF[2-k]);emitLevel=0;}
}
function drawStreetProps(c,night){
  const d2=(x,y)=>(x-c.x)**2+(y-c.y)**2,tt=sigTime();
  for(const p of signalProps){
    if(d2(p.x,p.y)>1500*1500||!inFrustum(p.x,p.y,50))continue;
    const k=knockOf(p.id);if(k){drawProp(p,propPose(p,k,tt),night);continue;}
    drawSignal(p,c,tt,night,propKept(p)?'live':'all',d2(p.x,p.y));   // (v21.29) a kept one: its pole and arms are in the props mesh
  }
  W.propsNear(c.x,c.y,PROP_R+20,p=>{   // (v21.27: out to 120 m, from 76; they appeared close ahead when driving)
    if(p.k==='lamp'||p.k==='signal')return;
    const k=knockOf(p.id);if(!k&&propKept(p))return;   // (v21.29) standing in a kept chunk: in its props mesh
    const pose=k?propPose(p,k,tt):null,x=pose?pose.x:p.x,y=pose?pose.y:p.y;
    if(d2(x,y)>PROP_R*PROP_R||!inFrustum(x,y,24))return;
    drawProp(p,pose,night);
  });
}
// (v21.29) A signal: part 'static' (the pole, mast arms and span wires: what a props mesh holds), 'live' (the heads, which
// change, the street names, which face the camera, and a span's middle, drawn once per junction a frame) or 'all'.
function drawSignal(p,c,tt,night,part,dd2){
  const g=groundZ(p.x,p.y),S=W.signalOf(p.sig),st=p._st||cityStyle(null),pole=st.mount==='post'?'#2c3336':st.pole;
  if(part!=='live'){matLevel=4;prismW({x:p.x,y:p.y,z:g},{x:p.x,y:p.y,z:g+(st.mount==='post'?40:52)},st.mount==='post'?1:1.5,st.mount==='post'?.8:1.2,8,[1,0,0],pole);matLevel=0;}
  if(part!=='static'){drawSignalHead(p.x,p.y,g+29,p.f1,W.signalState(S,tt,0),night);drawSignalHead(p.x,p.y,g+17,p.f2,W.signalState(S,tt,1),night);}
  if(S&&st.mount!=='post'&&dd2<900*900)signalOverhead(p,S,g,st,tt,night,c,part);
}
// Signals over the road (v18.1). Mast arms: each corner pole reaches out over one road (the poles
// alternate, so every approach gets one) with two heads over the lanes and the cross street's
// name. Span wires: wires from every pole to the middle, the heads and name signs hanging there.
const SPAN_DONE=new Set();let spanFrame=-1;
// (v21.30) a mast-arm pole's arm: which road it reaches over, its direction (ux, uy), the road's middle (dist) and its length.
// Shared by the standing signal and the knocked one (drawProp), so the two stay the same.
function signalMast(p,S){
  const r=W.roadPaths[S.roads[0]],o=W.roadPaths[S.roads[1]];if(!r||!o)return null;
  const P=sampleRoad(r,S.s[0]),Q=sampleRoad(o,S.s[1]);
  const sx=Math.sign((p.x-P.x)*P.tx+(p.y-P.y)*P.ty),sy=Math.sign(-(p.x-P.x)*P.ty+(p.y-P.y)*P.tx),overR=sx*sy<0;
  const R=overR?r:o,B=overR?P:Q,k=(p.x-B.x)*B.tx+(p.y-B.y)*B.ty,dx=B.x+B.tx*k-p.x,dy=B.y+B.ty*k-p.y,dist=Math.hypot(dx,dy)||1;
  return{r,o,P,Q,overR,R,face:overR?p.f1:p.f2,axis:overR?0:1,dist,ux:dx/dist,uy:dy/dist,len:dist+R.half*.55};
}
function signalOverhead(p,S,g,st,tt,night,c,part='all'){
  const r=W.roadPaths[S.roads[0]],o=W.roadPaths[S.roads[1]];if(!r||!o)return;
  const P=sampleRoad(r,S.s[0]),Q=sampleRoad(o,S.s[1]),words=part!=='static'&&(p.x-c.x)**2+(p.y-c.y)**2<300*300,fix=part!=='live',live=part!=='static';
  if(st.mount==='mast'){
    const{overR,R,face,axis,dist,ux,uy,len}=signalMast(p,S),cross=streetName(overR?o:r),z=g+49;
    if(fix){matLevel=4;prismW({x:p.x,y:p.y,z},{x:p.x+ux*len,y:p.y+uy*len,z:z+1.5},.8,.55,6,[0,0,1],st.pole);
      prismW({x:p.x,y:p.y,z:z-7},{x:p.x+ux*len*.4,y:p.y+uy*len*.4,z},.35,.35,4,[0,0,1],st.pole);matLevel=0;}   // the brace
    for(const t of[dist-R.half*.35,dist+R.half*.3]){const hx=p.x+ux*t,hy=p.y+uy*t;if(fix)worldBox({x:hx,y:hy},0,.6,.6,z-1.4,z,'#23292c');if(live)drawSignalHead(hx,hy,z-12,face,W.signalState(S,tt,axis),night);}
    const nw=Math.max(10,textW(cross,1.6)+3),t0=dist*.45,cx=p.x+ux*t0,cy=p.y+uy*t0,fn=[Math.cos(face),Math.sin(face)];
    if(fix){matLevel=4;worldBox({x:cx,y:cy},Math.atan2(uy,ux),nw,.4,z-4.2,z-.8,st.blade.bg);matLevel=0;}
    if(words&&(c.x-cx)*fn[0]+(c.y-cy)*fn[1]>0)drawText(cross,cx+fn[0]*.3,cy+fn[1]*.3,z-2.5,[fn[1],-fn[0],0],[0,0,1],1.6,st.blade.fg);
  }else{   // span wire
    const zt=g+47;if(fix){matLevel=4;prismW({x:p.x,y:p.y,z:zt},{x:S.x,y:S.y,z:zt-3},.18,.18,4,[0,0,1],'#1c1f21');matLevel=0;}
    if(!live)return;
    if(spanFrame!==frameNo){SPAN_DONE.clear();spanFrame=frameNo;}
    if(SPAN_DONE.has(S.id))return;SPAN_DONE.add(S.id);
    worldBox({x:S.x,y:S.y},0,2.2,2.2,zt-6,zt-3,'#23292c');
    for(const[t,axis,cross]of[[P,0,streetName(o)],[Q,1,streetName(r)]])for(const sd of[-1,1]){
      const face=Math.atan2(t.ty*sd,t.tx*sd),fx=Math.cos(face),fy=Math.sin(face),hx=S.x+fx*1.6,hy=S.y+fy*1.6;
      drawSignalHead(hx,hy,zt-16,face,W.signalState(S,tt,axis),night);
      if(sd>0){const nw=Math.max(10,textW(cross,1.5)+3),nx=S.x+fx*1.2+fy*6,ny=S.y+fy*1.2-fx*6;matLevel=4;worldBox({x:nx,y:ny},Math.atan2(-fx,fy),nw,.4,zt-8,zt-4.6,st.blade.bg);matLevel=0;
        for(const fs of[1,-1]){const ffx=fx*fs,ffy=fy*fs;if(words&&(c.x-nx)*ffx+(c.y-ny)*ffy>0)drawText(cross,nx+ffx*.3,ny+ffy*.3,zt-6.3,[ffy,-ffx,0],[0,0,1],1.5,st.blade.fg);}}
    }
  }
}
// One renderer for every prop, upright or mid-tumble: parts are built in a local
// frame (x = prop facing, y = right, z = up) that the knock pose tilts and lifts.
const NEWS_COL=['#2f5fa8','#b8322a','#d8a722'],BARREL_COL=['#2f5f8f','#a03a2a','#6a5a3a','#3d6e4a'];
function drawProp(p,pose,night){
  const S=PROP_SPEC[p.k],P0=pose||{x:p.x,y:p.y,z:0,yaw:p.a,tilt:0,tdir:p.a},g0=groundZ(p.x,p.y);
  const fr={x:P0.x,y:P0.y,a:P0.yaw,pitch:0,roll:0};let lift=0;
  if(P0.tilt){
    if(S.fall){fr.a=P0.tdir;fr.pitch=-P0.tilt;lift=Math.sin(P0.tilt)*1.2;}
    else if(S.hl){fr.roll=P0.tilt;lift=Math.sin(P0.tilt)*S.r*.8;}
    else{fr.pitch=-P0.tilt;lift=Math.sin(P0.tilt)*S.r*.9;}
  }
  const g=pose&&!S.fall&&!S.smash?groundZ(P0.x,P0.y):g0,F=vehicleFrame(fr,g+P0.z+lift),sd=p.side||1;
  const cyl=(lx,ly,z0,z1,r0,r1,n,col,cap=false)=>prismW(F.at(lx,ly,z0),F.at(lx,ly,z1),r0,r1,n,F.f,col,null,0,cap);
  const box=(lx,ly,len,wid,z0,z1,col,top=null,tex=null,dens=0)=>localBox(F,lx,ly,len,wid,z0,z1,col,top,tex,dens);
  const stub=(r,h,col)=>prismW({x:p.x,y:p.y,z:g0},{x:p.x,y:p.y,z:g0+h},r,r*.92,8,[1,0,0],col,null,0,true);
  switch(p.k){
    case'lamp':{
      const d=p.a-fr.a,ax=Math.cos(d),ay=Math.sin(d),A=(u,z)=>F.at(ax*u,ay*u,z);
      stub(2.1,3,'#4a5357');
      prismW(A(0,3),A(0,57),1.05,.72,8,F.f,'#3b4448');
      prismW(A(0,56.5),A(4.5,60.2),.62,.55,7,F.f,'#3b4448');prismW(A(4.5,60.2),A(11,60.6),.55,.5,7,F.f,'#3b4448');
      prismW(A(9.5,59.6),A(16,59.6),2.4,2,10,F.f,'#8f9690',null,0,true,.45);break;}
    case'signal':{   // (v21.30) as it stands (drawSignal): the city's pole, and a mast arm with its heads; a span pole loses its wire
      const st=p._st||cityStyle(null),post=st.mount==='post',col=post?'#2c3336':st.pole,top=post?40:52,S=W.signalOf(p.sig);
      const M=st.mount==='mast'&&S?signalMast(p,S):null,aa=M?Math.atan2(M.uy,M.ux):0;
      // falling, a mast pole turns on its own axis so the arm comes down flat beside it (the nearer side), not sticking up
      let tw=0;if(M&&P0.tilt){const d0=Math.atan2(Math.sin(aa-fr.a),Math.cos(aa-fr.a)),dt=d0>=0?Math.PI/2:-Math.PI/2;tw=(dt-d0)*smooth01(P0.tilt/(Math.PI/2));}
      const T=subFrame(F,0,0,tw),head=(H,z)=>{localBox(H,1.2,0,2.6,3.8,z,z+10.5,'#23292c');for(let k=0;k<3;k++)localBox(H,2.7,0,.5,2.2,z+7.2-k*3,z+9.2-k*3,SIG_OFF[2-k]);};
      stub(post?1.3:1.9,2,col);matLevel=4;cyl(0,0,2,top,post?1:1.5,post?.8:1.2,7,col);
      head(subFrame(T,0,0,p.f1-fr.a),29);head(subFrame(T,0,0,p.f2-fr.a),17);
      if(M){const A=subFrame(T,0,0,aa-fr.a);
        prismW(A.at(0,0,49),A.at(M.len,0,50.5),.8,.55,6,F.u,st.pole);prismW(A.at(0,0,42),A.at(M.len*.4,0,49),.35,.35,4,F.u,st.pole);   // the arm, the brace
        const nw=Math.max(10,textW(streetName(M.overR?M.o:M.r),1.6)+3);localBox(A,M.dist*.45,0,nw,.4,44.8,48.2,st.blade.bg);
        for(const t of[M.dist-M.R.half*.35,M.dist+M.R.half*.3]){localBox(A,t,0,.6,.6,47.6,49,'#23292c');head(subFrame(A,t,0,M.face-aa),37);}}
      matLevel=0;break;}
    case'meter':
      if(pose)stub(.45,.8,'#4a5357');cyl(0,0,0,8.5,.4,.35,6,'#4a5357');box(0,0,1.5,1.2,8.5,11.2,'#59646a','#3b4448');
      box(.62,0,.25,.8,9.4,10.6,'#bcd0d6');break;
    case'hydrant':
      if(pose){stub(1.6,1.4,'#8d2a23');cyl(0,0,0,3.8,1.5,1.35,8,'#b8322a');cyl(0,0,3.8,5.4,1.5,.5,8,'#c23a30',true);}
      else{cyl(0,0,0,5.2,1.5,1.35,8,'#b8322a');cyl(0,0,5.2,6.8,1.5,.5,8,'#c23a30',true);prismW(F.at(0,-sd*1.2,3.6),F.at(0,-sd*2.6,3.6),.6,.6,6,[0,0,1],'#9a2a22',null,0,true);}
      break;
    case'bin':cyl(0,0,0,6.6,1.9,2.1,9,'#2f4a3a');cyl(0,0,6.6,7.4,2.2,2.0,9,'#1f2b24',true);break;
    case'bench':
      for(const e of[-.9,.1,1.1])box(0,e,13,.85,3.4,4.2,'#7a5a3a','#86653f');for(const z of[5,6.6,8.1])box(0,sd*1.7,13,.7,z-.6,z+.4,'#7a5a3a','#86653f');box(0,sd*1.95,.7,.5,3.4,8.6,'#2d3437');
      for(const e of[-5,5])box(e,0,.8,3,0,3.4,'#2d3437');break;
    case'newsbox':{const col=NEWS_COL[p.id%3];box(0,0,2.6,2.6,0,6.4,col);box(0,0,2.9,2.9,6.4,7,'#2a2f33');box(0,sd*1.35,1.8,.2,3.6,5.8,'#c8d4da');break;}
    case'bags':{const fl=pose?.55:1;
      ellipsoidW(F.at(-.9,.7,1.5*fl),F.f,F.r,2.1,1.8,1.7*fl,6,3,'#1d2224');ellipsoidW(F.at(1.2,-.8,1.4*fl),F.f,F.r,1.9,1.7,1.6*fl,6,3,'#26322b');
      if(!pose)ellipsoidW(F.at(.1,.1,3.3),F.f,F.r,1.6,1.5,1.4,6,3,'#2b2f33');break;}
    case'cone':box(0,0,3,3,0,.5,'#d9581c');cyl(0,0,.5,5.6,1.3,.2,8,'#ef6a1f');cyl(0,0,2.4,3.4,.98,.78,8,'#f2f2ee');break;
    case'barrel':{const col=BARREL_COL[p.id%4];cyl(0,0,0,8,2.1,2.1,10,col,true);cyl(0,0,2.5,3.1,2.18,2.18,10,'#2b2f31');cyl(0,0,5.2,5.8,2.18,2.18,10,'#2b2f31');break;}
    case'crate':box(0,0,5,5,0,4.6,'#9a7a4e','#a8875a');for(const z of[1.2,3.2])box(0,0,5.12,5.12,z,z+.7,'#7d6038','#9a7a4e');break;
    case'tires':for(let i=0;i<3;i++){cyl(0,0,i*1.75,i*1.75+1.6,2.5,2.5,10,'#1d1f21',true);cyl(0,0,i*1.75+1.6,i*1.75+1.62,1.3,1.3,8,'#0c0d0e',true);}break;
    case'appliance':{const col=['#e8e6de','#d9d6c9','#b8bcbf','#cfc6a8'][p.id%4];box(0,0,4.6,4.6,0,7.2,col,shade(col,.92));box(2.32,0,.15,3.8,4.2,6.8,shade(col,.78));if(p.id%2)cyl(2.35,0,1.5,3.9,1.3,1.3,10,'#3a4448');break;}
    case'pallet':box(0,0,7,5,0,.5,'#8a6c48');for(const e of[-2,0,2])box(0,e,7,.9,.5,1.4,'#9a7a52','#a8875a');for(const e of[-3,0,3])box(e,0,.9,5,1.4,1.9,'#9a7a52','#b0905e');break;
    case'cart':matLevel=4;box(.4,0,5,3.6,2.4,2.6,'#9aa1a4');for(const e of[-1.7,1.7])box(.4,e,5,.2,2.6,5.6,[150,160,165,.9]);box(2.8,0,.2,3.4,2.6,5.6,[150,160,165,.9]);box(-2,0,.2,3.4,2.6,5.6,[150,160,165,.9]);
      cyl(-2.6,-1.6,5.2,7.2,.18,.18,4,'#9aa1a4');cyl(-2.6,1.6,5.2,7.2,.18,.18,4,'#9aa1a4');box(-2.6,0,.4,3.6,7,7.4,'#c43c32');for(const[a,e]of[[2.2,1.5],[2.2,-1.5],[-1.6,1.5],[-1.6,-1.5]])box(a,e,.9,.4,0,1,'#202326');matLevel=0;break;
    case'tramp':if(!pose||!P0.airborne)for(const[a,e]of[[10,10],[-10,10],[10,-10],[-10,-10]])box(a,e,.8,.8,0,7,'#5a5e60');cyl(0,0,7,8.6,17.6,17.6,14,'#2a6fb8',true);cyl(0,0,8.6,8.8,15,15,14,'#1d2226',true);break;
    case'patioset':{box(0,0,10,10,6,7,'#e8e6e0');cyl(0,0,0,6,.5,.5,5,'#5a5e60');for(const[a,e]of[[9,0],[-9,0],[0,9],[0,-9]]){box(a,e,4,4,3,4,'#e8e6e0');box(a*1.2,e*1.2,a?1:4,e?1:4,4,8,'#e8e6e0');}
      if(p.umb){cyl(0,0,7,20,.3,.3,5,'#e8e6e0');cyl(0,0,17,21,12,.4,8,PLAY_COLS[p.id%5],true);}break;}
    case'kennel':box(0,0,10,9,0,7,'#8a6a48');box(0,0,11,10,7,8.5,'#5a4030');box(5.1,0,.2,4,0,5,'#1a1a1a');break;
    case'playhouse':box(0,0,16,14,0,12,'#e8d8c0');box(0,0,17,15,12,14,PLAY_COLS[p.id%5]);box(8.1,0,.2,5,0,8,'#7a4a32');box(0,7.1,5,.2,5,9,'#6a8aa8');break;
    case'bbq':for(const e of[-1.6,1.6])cyl(e,0,0,6,.3,.3,4,'#3a3a3a');box(0,0,6,4,6,9,'#1d2022');break;
    case'springer':cyl(0,0,0,4,.5,.5,5,'#5a5e60');ellipsoidW(F.at(0,0,7),F.f,F.r,5,2.4,3,8,4,PLAY_COLS[p.id%5]);break;
    case'swingset':{const col=PLAY_COLS[p.id%5];for(const a of[-16,16])for(const e of[-4,4])box(a,e,1.4,1.4,0,21,col);box(0,0,34,1.6,20,21.6,col);for(const a of[-6,6]){box(a,0,.4,.4,5,20,'#3a3a3a');box(a,0,2.4,5,4.4,5.2,'#2a2a2a');}break;}
    case'slide':{const col=PLAY_COLS[p.id%5];box(-8,0,8,8,0,14,col);box(-8,0,9,9,14,15,'#e8e8e4');worldPolyT([F.at(-4,-2.5,14),F.at(-4,2.5,14),F.at(16,2.5,1),F.at(16,-2.5,1)],'#d8d8d4',1,null,0);break;}
    case'climber':{const col=PLAY_COLS[p.id%5];for(const[a,e]of[[-14,-14],[14,-14],[14,14],[-14,14]])box(a,e,1.4,1.4,0,18,col);box(0,0,28,28,9,10.5,'#c89a5a');box(0,0,30,1.4,17,18.4,col);box(0,0,1.4,30,17,18.4,col);break;}
    case'roundabout':cyl(0,0,1,2.6,12,12,12,PLAY_COLS[p.id%5],true);cyl(0,0,2.6,10,.5,.5,5,'#c8c8c4');box(0,0,20,.6,8,8.6,'#c8c8c4');box(0,0,.6,20,8,8.6,'#c8c8c4');break;
    case'hoop':box(-3,0,2,2,0,30,'#5a5e60');box(0,0,1.2,18,28,40,'#e8e8e4');box(4,0,5,5,30,30.6,'#d8602a');break;
    case'goal':for(const a of[-37,37])box(a,0,1.4,1.4,0,24,'#f4f4f0');box(0,0,75,1.4,23,24.4,'#f4f4f0');break;
    case'barrier':for(const e of[-4.2,4.2])box(e,0,.6,3,0,4.6,'#d8d8d0');for(let i=0;i<5;i++)box(-4+i*2,0,2,.6,4.2,6,i%2?'#f0f0ea':'#d8392a');break;
    case'shelter':{
      for(const e of[-10,10]){matLevel=4;box(e,sd*3,.9,.9,0,17,'#3b4448');matLevel=0;}
      box(0,sd*1.5,25,9,17,18.4,'#323a3e');
      if(!pose){matLevel=1;box(0,sd*3.4,20,.5,2,16,[120,150,160,.42]);matLevel=0;}
      box(0,sd*2,14,2.6,3.6,4.4,'#6f7a7e');
      emitLevel=night&&!pose?180:0;box(0,sd*3.2,6,.7,6,13,night&&!pose?'#e8f0ff':'#9aa4aa');emitLevel=0;
      if(pose)for(let i=0;i<14;i++){const h=hash3(p.id,i,7),h2=hash3(i,p.id,9),u=(h-.5)*22,v=sd*(2+h2*6),q=F.at(u,v,.25),a=h*6.3,r=.8+h2;
        fp([{x:q.x+Math.cos(a)*r,y:q.y+Math.sin(a)*r,z:q.z},{x:q.x-Math.sin(a)*r*.6,y:q.y+Math.cos(a)*r*.6,z:q.z},{x:q.x-Math.cos(a)*r,y:q.y-Math.sin(a)*r,z:q.z}],'#cfe3ea',1,9);}
      break;}
  }
}
// Sounds, dust, glass and spilled rubbish when something gets knocked.
function propFx(p,k){
  const S=PROP_SPEC[p.k],q=viewVeh()||me,d=Math.hypot(p.x-q.x,p.y-q.y);if(d>1500)return;
  const vol=clamp(1.15-d/1100,.08,1),g=groundZ(p.x,p.y);
  if(S.fall)sfx.clang(vol*(p.k==='meter'?.55:1));else if(S.smash)sfx.smash(vol);
  else sfx.knock(vol,p.k==='cone'||p.k==='bags'?1.7:p.k==='barrel'?.55:p.k==='bench'||p.k==='crate'?.8:1.2);
  if(p.k==='hydrant')sfx.spray(vol);
  dustBurst(p.x,p.y,g,S.fall?7:4,S.fall?.9:.5);
  if(S.smash)for(let i=0;i<30;i++){const a=rnd()*6.3,sp=20+rnd()*70;puff(p.x+(p.nx||0)*3+(rnd()-.5)*18,p.y+(p.ny||0)*3+(rnd()-.5)*18,g+4+rnd()*10,Math.cos(a)*sp,Math.sin(a)*sp,20+rnd()*40,1.2+rnd(),.8,0,[205,232,240],.85,-170);}
  if(p.k==='crate')for(let i=0;i<10;i++){const a=rnd()*6.3,sp=30+rnd()*60;puff(p.x,p.y,g+3,Math.cos(a)*sp+(k.vx||0)*.3,Math.sin(a)*sp+(k.vy||0)*.3,30+rnd()*40,1.5+rnd(),1,0,[140,106,62],.95,-180);}
  if(S.spill)spillDebris(p,k,S.spill);
}
// Hydrant geysers: spray particles (update) and a translucent jet (draw).
function updatePropEffects(dt){
  const tt=sigTime(),cx=camera.x,cy=camera.y;
  for(const [id,pk]of predKnocks)if(performance.now()-pk.at>2500)predKnocks.delete(id);
  for(const [key,pk]of predFences)if(performance.now()-pk.at>2500)predFences.delete(key);
  forEachKnock(k=>{
    const p=W.PROPS[k.id];if(!p||p.k!=='hydrant')return;
    const age=tt-k.t0;if(age<0||age>45||Math.abs(p.x-cx)>900||Math.abs(p.y-cy)>900)return;
    const f=clamp(1-age/45,0,1),g=groundZ(p.x,p.y);
    if(rnd()<dt*40*f){const a=rnd()*6.3;puff(p.x+Math.cos(a)*1.5,p.y+Math.sin(a)*1.5,g+18+rnd()*14*f,Math.cos(a)*14,Math.sin(a)*14,30*f,1.2,2,5,[205,225,238],.5,-120);}
  });
}
function drawPropEffects(){
  const tt=sigTime(),c=activeCamera;
  forEachKnock(k=>{
    const p=W.PROPS[k.id];if(!p||p.k!=='hydrant')return;
    const age=tt-k.t0;if(age<0||age>60||(p.x-c.x)**2+(p.y-c.y)**2>800*800||!inFrustum(p.x,p.y,40))return;
    const g=groundZ(p.x,p.y),f=clamp(1-age/45,0,1),wr=Math.min(30,4+age*2.2);
    const pts=[];for(let i=0;i<14;i++){const a=i/14*Math.PI*2,r=wr*(.85+.15*Math.sin(i*2.7+p.id));pts.push({x:p.x+Math.cos(a)*r,y:p.y+Math.sin(a)*r,z:groundZ(p.x+Math.cos(a)*r,p.y+Math.sin(a)*r)+.35});}
    worldPolyT(pts,[38,58,72,.32],1,null,9);
    if(f>0){const h=10+f*26+Math.sin(elapsed*13+p.id)*2;
      prismW({x:p.x,y:p.y,z:g+1.4},{x:p.x+Math.sin(elapsed*7)*.8,y:p.y+Math.cos(elapsed*9)*.8,z:g+1.4+h},1.1,2.6+f,8,[1,0,0],[200,226,242,.5]);}
  });
}
// ---- objective beams ---------------------------------------------------------
function beam(x, y, rgba, top, label) {
  const base = groundZ(x, y);
  emitLevel = 200;
  worldBox({ x, y }, elapsed * .6, 26, 26, base + 4, base + top, rgba[0], rgba[1]);
  const ring = []; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; ring.push({ x: x + Math.cos(a) * 62, y: y + Math.sin(a) * 62 }); }
  groundPoly(ring, .6, rgba[2], 1.5);
  emitLevel = 0;
}
const BEAM_GREEN = ['rgba(107,227,143,.26)', 'rgba(150,255,180,.35)', 'rgba(107,227,143,.30)'];
// The single place the HUD, radar and 3D beam agree on "where should I go next".
function objectiveTarget() {
  const s = status;
  // the campaign's current objective, until you are inside the building that holds it
  const T = s.campaign && s.campaign.target;
  if (T && !(me.inside && me.inside.id === T.buildingId)) return { x: T.x, y: T.y, beam: BEAM_GREEN, color: '#63dfe6', label: s.campaign.title };
  if (s.tow && s.tow.mx !== undefined) return { x: s.tow.mx, y: s.tow.my, beam: BEAM_GREEN, color: '#6be38f', label: s.tow.mech, noBeam: true };
  if (gps) return { x: gps.x, y: gps.y, beam: BEAM_GREEN, color: '#46d2ff', label: gps.name.toUpperCase() };
  return null;
}
let curHub = [168, 176, 178, 1];
const HUBS = [[168, 176, 178, 1], [232, 238, 240, 1], [36, 40, 44, 1], [217, 178, 74, 1]];
// ---- near buildings as GPU meshes (v21.6) ---------------------------------------------------------------
// A unit's buildings are kept in chunks (CHUNK square, by their centre). A chunk has two meshes: its buildings'
// far detail, built within the drawing distance, and their near detail, built only within BLD_NEAR (they show
// it within 1500). Each holds a building by day and lit (only what differs between the two is kept twice),
// recorded camera-free (camFree), and the shader shows the right one (gl-renderer MESH_OBJ). Recording takes
// up to BLD_MS a frame, nearest first; until a chunk has what it needs it is drawn the old way. Meshes are
// freed some way beyond where they are needed.
// Models, decks, turbines and piers are drawn as before, and so are, for meshed buildings, what depends on
// where the camera is or changes by itself (drawBuildingExtras) and the far block they fade into.
const BLD_MS=3,BLD_NEAR=1800,BLD_NEAR_KEEP=2600,BLD_KEEP=2800,BLD_UNITS=new Map(),CAMFREE={x:NaN,y:NaN,z:NaN,cos:1,sin:0};
let bldMeshes=true,bldTodo=0,deepOn=true;   // deepOn: __pm.deep=false keeps the painted windows on near walls too (v21.14; the chunks record again)
const meshable=b=>!b.turbine&&b.kind!=='pier'&&!b.model&&!b.deck;
function bldUnit(kind,u){
  if(kind!=='load'){const L=BLD_UNITS.get(u);if(L)for(const C of L)bldDrop(C);BLD_UNITS.delete(u);return;}
  if(!u.buildings||!u.buildings.length)return;
  const m=new Map(),town=!!u.S;
  for(const b of u.buildings){
    const ix=Math.floor((b.x+b.w/2)/CHUNK),iy=Math.floor((b.y+b.h/2)/CHUNK),k=W.hkey(ix,iy);let C=m.get(k);
    if(!C)m.set(k,C={u,x:ix*CHUNK,y:iy*CHUNK,mb:[],fx:[],cpu:[],rad:0,top:0,far:null,near:null,dmin:0,view:false});
    if(!meshable(b)){C.cpu.push(b);continue;}
    C.mb.push(b);C.rad=Math.max(C.rad,b.w,b.h);C.top=Math.max(C.top,b.top+80);
    // drawn each frame even past 1500: a tower's beacons, a house's or a country building's far block
    if(b.kind==='tower'||b.house||!town&&(b.top-b.base>55||b.w*b.h>9000))C.fx.push(b);
  }
  BLD_UNITS.set(u,[...m.values()]);
}
// C.far, C.near: { mesh (null when empty), done } or a job under way, or null
function bldDrop(C,which){for(const k of which?[which]:['far','near']){const B=C[k];if(B&&B.mesh&&GLR)GLR.meshFree(B.mesh);C[k]=null;}}
function bldReset(){for(const L of BLD_UNITS.values())for(const C of L)bldDrop(C);BLD_UNITS.clear();}
function bldGPULost(){for(const L of BLD_UNITS.values())for(const C of L){C.far=C.near=null;}}
// one version of a building (near or far detail, lit or not), recorded camera-free into L
function recOneBuilding(M,L,b,lit,near,tag){
  const q=M.rec,e=emitLevel,t=toneLevel,m=matLevel;M.rec=L;camFree=true;recTag=tag;
  try{intoMesh(M,()=>drawBuilding(b,CAMFREE,lit,near));}finally{M.rec=q;camFree=false;recTag=0;recFace=0;emitLevel=e;toneLevel=t;matLevel=m;}
}
// the same polygon in two recordings (shades compared by their normal and factor, not their marker)
function recSame(M,A,i,B){
  if(A[i].length!==B[i].length)return false;
  for(let s=1;s<REC_SLOTS-1;s++){
    const a=A[i+s],b=B[i+s];if(a===b)continue;
    if(s===2&&a<0&&b<0){const qa=(-a-1)*3,qb=(-b-1)*3,N=M.normals;if(N[qa]===N[qb]&&N[qa+1]===N[qb+1]&&N[qa+2]===N[qb+2]&&(M.factors[qa/3]??1)===(M.factors[qb/3]??1))continue;return false;}
    if(s===1&&typeof a!=='string'&&typeof b!=='string'&&a.length===b.length&&a.every((v,k)=>v===b[k]))continue;
    return false;
  }
  const P=A[i],Q=B[i];for(let k=0;k<P.length;k++){const p=P[k],q=Q[k];if(p.x!==q.x||p.y!==q.y||p.z!==q.z||p.u!==q.u||p.v!==q.v)return false;}
  return true;
}
function recordBuildingMesh(M,b,objs,near){
  const i=objs.length;
  objs.push({cx:b.x+b.w/2,cy:b.y+b.h/2,flags:b.part?OBJ_PART|(b.w*b.h<1600?OBJ_SMALL:0):b.house?OBJ_HOUSE:0});
  {
    const tag=i<<8|(near?OBJ_NEAR:OBJ_FAR),D=[],Nt=[];
    recOneBuilding(M,D,b,false,near,tag);recOneBuilding(M,Nt,b,true,near,tag);
    const same=[],aligned=D.length===Nt.length;
    for(let j=0;j<D.length;j+=REC_SLOTS){const sm=aligned&&recSame(M,D,j,Nt);same.push(sm);for(let k=0;k<REC_SLOTS;k++)M.rec.push(k===11&&!sm?D[j+k]|OBJ_DAY:D[j+k]);}
    for(let j=0;j<Nt.length;j+=REC_SLOTS){if(same[j/REC_SLOTS])continue;for(let k=0;k<REC_SLOTS;k++)M.rec.push(k===11?Nt[j+k]|OBJ_NIGHT:Nt[j+k]);}
  }
}
// some more of a chunk's near or far mesh; true when it is done
function bldWork(C,which,until){
  const J=C[which]||(C[which]={done:false,mesh:null,i:0,M:{rec:[],normals:[0,0,1],factors:[]},objs:[]});
  while(J.i<C.mb.length){recordBuildingMesh(J.M,C.mb[J.i++],J.objs,which==='near');if(performance.now()>=until&&J.i<C.mb.length)return false;}
  if(J.M.rec.length){const P=packMesh(J.M.rec,J.M.normals,C.x,C.y,rgbaColor,J.M.factors,J.objs);J.mesh=GLR.meshCreate(P,true);J.mesh.sum=[bytesSum(P.verts),bytesSum(P.idx)];}   // (v21.18) what was uploaded, for meshCheck
  else J.mesh=null;
  J.done=true;J.M=J.objs=null;return true;
}
// (v21.16, debugging) __pm.meshCheck(): records every finished building mesh again and compares it, byte for
// byte, with what the GPU holds for it (read back), and checks its VAO's wiring and that every position is a
// number. A difference means the GPU's copy or wiring went wrong after it was made.
// (v21.18) a quick checksum of a typed array's bytes
function bytesSum(a){
  const u8=a instanceof Uint8Array?a:new Uint8Array(a.buffer,a.byteOffset,a.byteLength),n4=u8.byteLength>>2,w=(u8.byteOffset&3)===0?new Uint32Array(u8.buffer,u8.byteOffset,n4):null;
  let h=0x811c9dc5;
  if(w)for(let i=0;i<n4;i++)h=Math.imul(h^w[i],16777619);else for(let i=0;i<n4*4;i++)h=Math.imul(h^u8[i],16777619);
  for(let i=n4*4;i<u8.byteLength;i++)h=Math.imul(h^u8[i],16777619);
  return h>>>0;
}
// (v21.18) one vertex of a building mesh, decoded (MESH_OBJ_STRIDE layout, gl-renderer meshAttribs)
function meshVertex(u8,v,ox,oy){
  const o=v*MESH_OBJ_STRIDE,dv=new DataView(u8.buffer,u8.byteOffset+o,MESH_OBJ_STRIDE),f=k=>+dv.getFloat32(k,true).toFixed(3),b=(k,n)=>Array.from(u8.subarray(o+k,o+k+n));
  return {pos:[+(f(0)+ox).toFixed(2),+(f(4)+oy).toFixed(2),f(8)],uv:[f(12),f(16)],col:b(20,4),ex:b(24,4),mat:b(28,4),nrm:b(32,4),bias:f(36),obj:[+(f(40)+ox).toFixed(2),+(f(44)+oy).toFixed(2)],tag:b(48,4),side:f(52)};
}
// (v21.20, debugging) every building mesh on the GPU: a new VAO each (rewire), or its buffers uploaded again from a fresh pack (reload)
function bldMeshRedo(how){
  const out={meshes:0,skipped:0};
  for(const L of BLD_UNITS.values())for(const C of L)for(const which of ['far','near']){
    const B=C[which];if(!B||!B.done||!B.mesh)continue;
    if(how==='rewire'){GLR.meshRewire(B.mesh);out.meshes++;continue;}
    const M={rec:[],normals:[0,0,1],factors:[]},objs=[];
    for(const b of C.mb)recordBuildingMesh(M,b,objs,which==='near');
    const P=packMesh(M.rec,M.normals,C.x,C.y,rgbaColor,M.factors,objs);
    if(P.verts.byteLength+P.idx.byteLength!==B.mesh.bytes||P.opaque!==B.mesh.opaque||P.trans!==B.mesh.trans){out.skipped++;continue;}
    GLR.meshReload(B.mesh,P);B.mesh.sum=[bytesSum(P.verts),bytesSum(P.idx)];out.meshes++;
  }
  return out;
}
// (v21.21, debugging) the building meshes drawn last frame, read back from the GPU, with the MESH_OBJ shader's hiding replayed
// per corner at that frame's camera: triangles whose corners disagree (mixed), that join two polygons (joined: corners
// with different buildings, tags or sides), or that have a corner far from its building (stray). objDebug bits are not
// replayed (as if 0).
function bldMeshAudit(){
  const L=GLR.objLast;if(!L)return{error:'no building meshes drawn yet'};
  const [cx,cy,cz]=L.cam,H=L.H,S=MESH_OBJ_STRIDE,out={camera:{x:+cx.toFixed(2),y:+cy.toFixed(2),z:+cz.toFixed(2)},meshes:0,tris:0,mixed:0,joined:0,stray:0,list:[]};
  const ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
  for(let i=0;i<L.q.length;i+=5){
    const M=L.q[i],lit=L.q[i+2],drawFar=L.q[i+3],uf=L.q[i+4];if(!M||!M.vao)continue;
    const G=GLR.meshRead(M),dv=new DataView(G.verts.buffer,G.verts.byteOffset,G.verts.byteLength),nv=G.verts.byteLength/S;
    const ix=M.wide?new Uint32Array(G.idx.buffer,G.idx.byteOffset,G.idx.byteLength>>2):new Uint16Array(G.idx.buffer,G.idx.byteOffset,G.idx.byteLength>>1);
    const ux=M.ox-cx,uy=M.oy-cy,uz=-cz;out.meshes++;
    const corner=v=>{
      const o=v*S,px=dv.getFloat32(o,true),py=dv.getFloat32(o+4,true),pz=dv.getFloat32(o+8,true),ax=dv.getFloat32(o+40,true),ay=dv.getFloat32(o+44,true);
      const t=dv.getUint8(o+48),fc=dv.getUint8(o+49),e0=dv.getUint8(o+50),e1=dv.getUint8(o+51),side=dv.getFloat32(o+52,true);
      const ccx=ax+ux,ccy=ay+uy,dc=Math.hypot(ccx,ccy),why=[];
      if(t&128?(t&1?dc>=DEEP_R:(dc<DEEP_R||dc>=1500)):((t&1)&&dc>=1500)||((t&2)&&dc<1500))why.push('distance');
      if((t&4)&&lit||(t&8)&&!lit)why.push('lit');
      if(Math.hypot(ccx-H[0],ccy-H[1])<.5||Math.hypot(ccx-H[2],ccy-H[3])<.5)why.push('camera by');
      if(fc>=5){let fx=e0*(2/255)-1,fy=e1*(2/255)-1;const fz=1-Math.abs(fx)-Math.abs(fy);if(fz<0){const a=(1-Math.abs(fy))*(fx>=0?1:-1),b=(1-Math.abs(fx))*(fy>=0?1:-1);fx=a;fy=b;}if(-(ux*fx+uy*fy+uz*fz)-side<=0)why.push('one-sided');}
      else if(fc>0){const fn=[[1,0],[-1,0],[0,1],[0,-1]][fc-1];if(-(ux*fn[0]+uy*fn[1])-side<=0)why.push('one-sided');}
      let k;if(t&32){const lim=t&64?1500:2400;k=uf*(1-ss(lim-300,lim,dc));}else{k=uf*(1-ss(drawFar-900,drawFar-100,dc));if(t&16)k*=1-ss(2688,3200,dc);}
      if(Math.floor(Math.min(1,Math.max(0,k))*255+.5)<=0)why.push('faded');
      return{v,hidden:why.length>0,why,at:[+(px+M.ox).toFixed(1),+(py+M.oy).toFixed(1),+pz.toFixed(1)],building:[+(ax+M.ox).toFixed(1),+(ay+M.oy).toFixed(1)],key:[ax,ay,t,fc,e0,e1,side].join(),t,fc,dc:+dc.toFixed(2),far:Math.hypot(px-ax,py-ay)>1500||!(pz>-100&&pz<6000)};
    };
    for(let j=0;j+2<ix.length;j+=3){
      out.tris++;
      if(ix[j]>=nv||ix[j+1]>=nv||ix[j+2]>=nv){out.joined++;if(out.list.length<8)out.list.push({kind:'index out of range',mesh:[M.ox,M.oy],idx:[ix[j],ix[j+1],ix[j+2]],nv});continue;}
      const c=[corner(ix[j]),corner(ix[j+1]),corner(ix[j+2])];
      const mixed=c.some(q=>q.hidden)&&!c.every(q=>q.hidden),joined=c[0].key!==c[1].key||c[0].key!==c[2].key,stray=c.some(q=>q.far)&&!c.every(q=>q.hidden);
      if(mixed)out.mixed++;if(joined)out.joined++;if(stray)out.stray++;
      if((mixed||joined||stray)&&out.list.length<8)out.list.push({kind:[mixed&&'mixed',joined&&'joined',stray&&'stray'].filter(Boolean).join(' '),mesh:[M.ox,M.oy],tri:j/3,corners:c.map(({key,far,...r})=>r)});
    }
  }
  return out;
}
function bldMeshCheck(){
  const out={meshes:0,bad:0,badVerts:0,badIdx:0,badVao:0,nonFinite:0,list:[]};
  for(const L of BLD_UNITS.values())for(const C of L)for(const which of ['far','near']){
    const B=C[which];if(!B||!B.done||!B.mesh)continue;
    const M={rec:[],normals:[0,0,1],factors:[]},objs=[];
    for(const b of C.mb)recordBuildingMesh(M,b,objs,which==='near');
    const P=packMesh(M.rec,M.normals,C.x,C.y,rgbaColor,M.factors,objs),G=GLR.meshRead(B.mesh);
    const pv=new Uint8Array(P.verts.buffer,P.verts.byteOffset,P.verts.byteLength),pi=new Uint8Array(P.idx.buffer,P.idx.byteOffset,P.idx.byteLength);
    let dv=0,di=0,nf=0;const S=MESH_OBJ_STRIDE,pf=new Float32Array(pv.buffer,pv.byteOffset,pv.byteLength>>2);
    for(let i=0;i<pf.length;i+=S>>2)if(!Number.isFinite(pf[i]+pf[i+1]+pf[i+2]))nf++;
    if(pv.length!==G.verts.length||pi.length!==G.idx.length)dv=di=-1;
    else{for(let i=0;i<pv.length;i+=S){for(let k=0;k<S;k++)if(pv[i+k]!==G.verts[i+k]){dv++;break;}}for(let i=0;i<pi.length;i++)if(pi[i]!==G.idx[i])di++;}
    out.meshes++;out.nonFinite+=nf;if(G.vao.length)out.badVao++;
    if(dv||di||nf||G.vao.length){
      out.bad++;out.badVerts+=Math.max(0,dv);out.badIdx+=Math.max(0,di);
      if(out.list.length<10){
        // (v21.18) which went wrong: the GPU's copy after upload (gpu ≠ uploaded), or the building recorded differently then (uploaded ≠ now)
        const U=B.mesh.sum,sums={uploaded:U?U.map(h=>h.toString(16)):null,gpu:[bytesSum(G.verts),bytesSum(G.idx)].map(h=>h.toString(16)),now:[bytesSum(pv),bytesSum(pi)].map(h=>h.toString(16))};
        const verdict=!U?'no checksum':sums.gpu.join()!==sums.uploaded.join()?(sums.uploaded.join()===sums.now.join()?'the GPU copy changed after upload':'the GPU copy changed, and the recording differs too'):'recorded differently when it was built (the GPU holds what was uploaded)';
        const vs=[];
        if(dv>0){
          // each differing vertex, with the polygon and building it belongs to (vertices are packed in record order)
          const owner=[];{let v=0;for(let i=0;i<M.rec.length;i+=REC_SLOTS){const n=M.rec[i].length;if(n<3)continue;for(let k=0;k<n;k++)owner[v++]=[i,k];}}
          for(let v=0;v<pv.length/S&&vs.length<6;v++){let d=false;for(let k=0;k<S&&!d;k++)d=pv[v*S+k]!==G.verts[v*S+k];if(!d)continue;
            const a=meshVertex(G.verts,v,C.x,C.y),b=meshVertex(pv,v,C.x,C.y),diff={};for(const k in a)if(JSON.stringify(a[k])!==JSON.stringify(b[k]))diff[k]={gpu:a[k],now:b[k]};
            const [ri,corner]=owner[v]||[],tag=ri!==undefined?M.rec[ri+11]|0:0,bl=C.mb[tag>>8],tex=ri!==undefined?M.rec[ri+3]:null;
            vs.push({vertex:v,diff,corner,polygon:ri!==undefined?{corners:M.rec[ri].length,tag,face:tag>>4&7,texture:tex?Object.keys(T).find(k=>T[k]===tex)||'?':'none',pts:M.rec[ri].map(p=>[+p.x.toFixed(1),+p.y.toFixed(1),+p.z.toFixed(1)])}:null,
              building:bl?{id:bl.id,kind:bl.kind,box:[bl.x,bl.y,bl.w,bl.h,bl.base,bl.top].map(q=>+q.toFixed(1)),house:!!bl.house,part:!!bl.part}:null});}
        }
        out.list.push({at:[C.x,C.y],which,buildings:C.mb.length,badVerts:dv,badIdx:di,nonFinite:nf,vao:G.vao.join(', '),verdict,sums,vertices:vs});
      }
    }
  }
  return out;
}
function drawBuildingChunks(c,lit,tNow){
  const R=Math.max(DRAW_FAR,farReach),todo=[],hide=[],ok=B=>B&&B.done,SHW=glFrame.shadow;let shH=7;
  for(const L of BLD_UNITS.values())for(const C of L){
    const dmin=Math.hypot(Math.max(C.x-c.x,0,c.x-C.x-CHUNK),Math.max(C.y-c.y,0,c.y-C.y-CHUNK));
    if(C.near&&dmin>BLD_NEAR_KEEP)bldDrop(C,'near');
    if(C.far&&dmin>DRAW_FAR+C.rad+BLD_KEEP)bldDrop(C,'far');
    if(dmin>R+C.rad)continue;
    C.dmin=dmin;C.view=inFrustumFar(C.x+CHUNK/2,C.y+CHUNK/2,CHUNK*.71+C.rad,R+C.rad);
    const wantFar=dmin<DRAW_FAR+C.rad,wantNear=dmin<BLD_NEAR;
    if(wantFar&&!ok(C.far))todo.push([C,'far']);
    if(wantNear&&!ok(C.near))todo.push([C,'near']);
    // (v21.27) the meshes that may shadow the sun's map, in view or not: a change in them redraws its kept part at once
    const shR=SHW&&wantFar&&ok(C.far)&&(dmin>=1500||ok(C.near))&&shadowReaches(C);
    if(shR){shH=shH*31+meshSerial(C.far.mesh)|0;if(dmin<1500)shH=shH*31+meshSerial(C.near.mesh)|0;}
    if(!C.view){
      // out of view, but its shadow may fall in it
      if(shR){const uf=unitFade(C.u,tNow);if(C.far.mesh)GLR.objShadow(C.far.mesh,lit,DRAW_FAR,uf);if(dmin<1500&&C.near.mesh)GLR.objShadow(C.near.mesh,lit,DRAW_FAR,uf);}
      continue;
    }
    for(const b of C.cpu)drawBuildingAt(b,c,lit,tNow,false);
    // drawn from meshes only when it has all the detail it shows (near detail within 1500)
    const ready=!wantFar||ok(C.far)&&(dmin>=1500||ok(C.near));
    if(!ready){for(const b of C.mb)drawBuildingAt(b,c,lit,tNow,false);continue;}
    if(wantFar){
      const near=Math.hypot(dmin,Math.max(0,c.z-C.top))<400,uf=unitFade(C.u,tNow);
      if(C.far.mesh)GLR.objMesh(C.far.mesh,near,lit,DRAW_FAR,uf);
      if(dmin<1500&&C.near.mesh)GLR.objMesh(C.near.mesh,near,lit,DRAW_FAR,uf);
    }
    for(const b of dmin<1500?C.mb:C.fx){
      // the camera over, in or by its footprint, under the awnings and cornices (its chunk is by centre, so it may be the next one): the mesh
      // would show its walls from inside, so the old way
      if(dmin<=C.rad&&hide.length<4&&c.x>b.x-24&&c.x<b.x+b.w+24&&c.y>b.y-24&&c.y<b.y+b.h+24){hide.push(b.x+b.w/2,b.y+b.h/2);drawBuildingAt(b,c,lit,tNow,false);}
      else drawBuildingAt(b,c,lit,tNow,true);
    }
  }
  GLR.objHide(hide);
  if(SHW&&shH!==SHK.meshes){SHK.meshes=shH;SHW.redraw=true;}
  bldTodo=todo.length;
  if(todo.length){
    const pri=([C,w])=>C.dmin+(C.view?0:20000)+(w==='near'?0:300);
    todo.sort((a,b)=>pri(a)-pri(b));
    const until=performance.now()+BLD_MS;
    for(const[C,w]of todo){const done=bldWork(C,w,until);if(done)bldTodo--;if(!done||performance.now()>=until)break;}
  }
}
// ---- props, lots and their furniture as GPU meshes (v21.29) ----------------------------------------------------
// A unit's street props, lamps, signals' poles and arms, lots' ground, fences, lot furniture and wrecks are kept in
// chunks (CHUNK square, by their centre), each with two meshes: the lots' ground (drawn with the ground) and the rest.
// The drawers decide what to draw by distance in steps (a lamp's detail within 90 m, a fence's boards within 45 m):
// an object is recorded at a distance inside each step, by day and lit, and a polygon the same in neighbouring steps is
// kept once with the range it shows over (gl-renderer MESH_PROP). Until a chunk is ready its things are drawn the old
// way. What moves (a knocked prop, a lot whose fence is down) is hidden in the mesh by its centre (propHide, up to 32
// nearest) and drawn the old way; what turns to the camera or changes by itself stays per frame in the drawers.
// A chunk's meshes come in two parts: near, what shows within PROP_SPLIT of an object (built only within that of the chunk),
// and far, what shows beyond it (fields, big lots, lamps' heads at night), so the chunks out to the drawing distance hold
// little. Recording takes up to PROP_MS a frame (less while nothing near is waiting), nearest first.
const PROP_MS=2,PROP_MS_FAR=.6,PROP_KEEP=2800,PROP_SPLIT=3000,PROP_UNITS=new Map();
let propMeshes=true,propTodo=0,propKeyN=0;const PROP_FB=new Set(),PROP_UID=new Map(),SHP={h:0};
const LAMP_EDGES=[900,2400],ITEM_EDGES=[500,700,900,1100],FENCE_EDGES=[260,300,450,700];
// the distances where drawLotGround changes a lot's ground, by kind (drawLots, drawParcelLot)
const LOT_EDGES={field:[750,1500],garden:[1500],forecourt:[900],court:[900],depot:[900],site:[900],pen:[900],cemetery:[1000],pitch:[1200],parking:[1100],plaza:[1200],scrap:[1200]};
const PF_FADE=1,PF_UNIT=2;   // MESH_PROP's tag bits: fade over the last 60 m of the reach; with the unit's fade-on
// is this thing's chunk drawn from its meshes this frame?
const propKept=it=>!!it._pc&&it._pc.on===frameNo;
function propUnit(kind,u){
  if(kind!=='load'){const L=PROP_UNITS.get(u);if(L)for(const C of L)propDrop(C);PROP_UNITS.delete(u);for(const L2 of u.lots||[])if(L2.uid)PROP_UID.delete(L2.uid);return;}
  const m=new Map(),at=(x,y)=>{const ix=Math.floor(x/CHUNK),iy=Math.floor(y/CHUNK),k=W.hkey(ix,iy);let C=m.get(k);
    if(!C)m.set(k,C={u,x:ix*CHUNK,y:iy*CHUNK,props:[],signals:[],lamps:[],lots:[],reach:0,rad:200,top:400,near:null,far:null,on:-1,dmin:0,view:false});return C;};
  const add=(C,it,list,r)=>{C[list].push(it);it._pc=C;C.reach=Math.max(C.reach,r);};
  for(const p of u.props||[]){if(p.k==='lamp')continue;add(at(p.x,p.y),p,p.k==='signal'?'signals':'props',p.k==='signal'?1500:PROP_R);}
  for(const l of u.lamps||[]){add(at(l.x,l.y),l,'lamps',4200);if(l.pid!==undefined){const lp=W.propOf(l.pid);if(lp)lp._lamp=l;}}
  for(const L of u.lots||[]){const cx=L.x+L.w/2,cy=L.y+L.h/2,rad=Math.hypot(L.w,L.h)/2;add(at(cx,cy),L,'lots',(L.k==='field'?DRAW_FAR:2600)+rad);if(L.uid)PROP_UID.set(L.uid,L);}
  PROP_UNITS.set(u,[...m.values()]);
}
// C.near, C.far: { ground, solid (meshes or null), done } or a job under way ({ job }), or null
function propDrop(C,which){for(const w of which?[which]:['near','far']){const B=C[w];if(B&&GLR)for(const M of[B.ground,B.solid])if(M)GLR.meshFree(M);C[w]=null;}}
function propReset(){for(const L of PROP_UNITS.values())for(const C of L)propDrop(C);}
function propGPULost(){for(const L of PROP_UNITS.values())for(const C of L)C.near=C.far=null;}
// A polygon's identity for merging steps: its corners, colour, shade (by its normal), texture and the rest of its slots.
const TEX_ID=new WeakMap();let texIdN=0;
const texId=t=>{if(!t)return 0;let i=TEX_ID.get(t);if(!i)TEX_ID.set(t,i=++texIdN);return i;};
function recKey(M,L,i){
  const P=L[i],mul=L[i+2];let k='';
  for(const p of P)k+=p.x+','+p.y+','+p.z+','+p.u+','+p.v+';';
  const col=L[i+1];k+='|'+(typeof col==='string'?col:col.join(','));
  if(mul<0){const q=(-mul-1)*3;k+='|n'+M.normals[q]+','+M.normals[q+1]+','+M.normals[q+2]+','+(M.factors[q/3]??1);}else k+='|m'+mul;
  k+='|'+texId(L[i+3]);for(let s2=4;s2<REC_SLOTS;s2++)k+='|'+L[i+s2];
  return k;
}
// One object into a props mesh M (its ranges in R): draw(d, lit) at a distance inside each step of edges (in the drawer's
// own d, out to cut, where the drawer stops); dc = d + off is the distance from the object's centre (oi in M.objs).
// night: it draws differently lit, so each step is recorded twice. flags: PF_* for its last step's reach.
// far: only what shows beyond PROP_SPLIT (from it), else only what shows within it (out to it).
function recProp(M,R,oi,edges,cut,off,night,flags,draw,far){
  const S=PROP_SPLIT-off,steps=propSteps(edges,cut).filter(([lo,hi])=>far?hi>S:lo<S),out=new Map(),e0=emitLevel,t0=toneLevel,m0=matLevel;
  if(!steps.length)return;
  const last=steps[steps.length-1][1]===cut;
  for(const lit of night?[false,true]:[null]){
    const lists=steps.map(([,,d])=>{
      const L=[],q=M.rec;M.rec=L;camFree=true;recTag=0;recFace=0;
      try{intoMesh(M,()=>draw(d,!!lit));}finally{M.rec=q;camFree=false;recTag=0;recFace=0;emitLevel=e0;toneLevel=t0;matLevel=m0;}
      return L;
    });
    const keys=lists.map(L=>{const K=[];for(let i=0;i<L.length;i+=REC_SLOTS)K.push(recKey(M,L,i));return K;});
    const bit=lit===null?3:lit?2:1;
    for(const r of stepRuns(keys)){
      // the same polygon by day and lit is kept once; one drawn twice in a step stays twice
      let inner=steps[r.b0][0]===-Infinity?0:steps[r.b0][0]+off,reach=steps[r.b1][1]+off;
      if(far)inner=Math.max(inner,PROP_SPLIT);else reach=Math.min(reach,PROP_SPLIT);
      const key=keys[r.b0][r.j]+'@'+inner+'@'+reach;
      let A=out.get(key);if(!A)out.set(key,A=[]);
      let e=A.find(q=>!(q.v&bit));
      if(!e)A.push(e={L:lists[r.b0],i:r.j*REC_SLOTS,inner,reach,last:last&&r.b1===steps.length-1&&reach===steps[r.b1][1]+off,v:0,o:r.b0*1e6+r.j});
      e.v|=bit;
    }
  }
  // in the order drawn (step by step), so coplanar pieces at the same bias lie as they did
  const all=[];for(const A of out.values())for(const e of A)all.push(e);all.sort((a,b)=>a.o-b.o);
  for(const e of all){
    const ver=e.v===3?0:e.v===1?OBJ_DAY:OBJ_NIGHT,fl=(e.last?flags&PF_FADE:0)|(flags&PF_UNIT);
    for(let k=0;k<REC_SLOTS;k++)M.rec.push(k===11?oi<<8|ver|fl:e.L[e.i+k]);
    R.push(e.inner,e.reach);
  }
}
// what a chunk's things are, one object at a time: [mesh ('ground'|'solid'), record()]; far: only those seen past PROP_SPLIT
function propWorks(C,far){
  const W2=[],add=(mesh,cx,cy,reach,fn)=>{if(!far||reach>PROP_SPLIT)W2.push([mesh,(M,R)=>fn(M,R,M.objs.push({cx,cy,flags:0})-1)]);};
  for(const p of C.props)add('solid',p.x,p.y,PROP_R,(M,R,oi)=>recProp(M,R,oi,[],PROP_R,0,true,0,(d,lt)=>drawProp(p,null,lt),far));
  for(const p of C.signals)add('solid',p.x,p.y,1500,(M,R,oi)=>recProp(M,R,oi,[900],1500,0,false,0,d=>drawSignal(p,CAMFREE,0,false,'static',d*d),far));
  for(const l of C.lamps)add('solid',l.x,l.y,4200,(M,R,oi)=>recProp(M,R,oi,LAMP_EDGES,4200,0,true,PF_FADE|PF_UNIT,(d,lt)=>drawLamp(l,{x:l.x+d,y:l.y,z:NaN},lt),far));
  for(const L of C.lots){
    const cx=L.x+L.w/2,cy=L.y+L.h/2,rad=Math.hypot(L.w,L.h)/2,cut=L.k==='field'?DRAW_FAR:2600;
    if(L.k==='yard')add('ground',cx,cy,1600,(M,R,oi)=>recProp(M,R,oi,[],1600,0,false,0,()=>drawYard(L),far));
    else add('ground',cx,cy,cut+rad,(M,R,oi)=>recProp(M,R,oi,LOT_EDGES[L.k]||[],cut,rad,false,0,d=>drawLotGround(L,d,CAMFREE,cx,cy),far));
    const f=L.fence;
    if(f&&f!=='none'){const half=Math.max(L.w,L.h)/2,fc=f==='hoarding'||f==='hedge'?1600:1100;
      add('solid',cx+.125,cy,fc+half,(M,R,oi)=>recProp(M,R,oi,FENCE_EDGES,fc,half,false,0,d=>fenceRunsWhole(L,r=>drawFenceRun(L,f,r,d<450,d)),far));}
    if(L.items&&L.items.length&&L.items.some(it=>!LIVE_ITEM.has(it.t))){
      const big=L.k==='site'||L.k==='forecourt'||L.k==='verge'||L.k==='plant'||L.k==='works'||L.k==='tankfarm',ic=big?2400:L.k==='cemetery'?700:1100;
      add('solid',cx,cy,ic+rad,(M,R,oi)=>recProp(M,R,oi,ITEM_EDGES,ic,rad,true,0,(d,lt)=>{
        for(const it of L.items){if(LIVE_ITEM.has(it.t))continue;if(d>500&&(it.t==='beds'||it.t==='plot'||it.t==='stone'||it.t==='bbq'||it.t==='kennel'||it.t==='springer'))continue;drawItem(it,L,CAMFREE,lt,d);}},far));}
    if(L.wrecks&&L.wrecks.length)add('solid',cx+.0625,cy,1800,(M,R,oi)=>recProp(M,R,oi,[],1800,0,false,0,()=>{
      for(const w of L.wrecks){drawWreck(w);if(w.stack)drawWreck({...w,a:w.a+.25,flat:true,col:PAINT_ALT[(L.seed+Math.round(w.x))%PAINT_ALT.length]},w.flat?5.5:14);}},far));
  }
  return W2;
}
// a lot's fence as runs, as if nothing were broken (a lot with a segment down is drawn the old way)
function fenceRunsWhole(L,fn){
  let run=null;
  for(const g of W.fenceSegs(L)){
    if(run&&run.side===g.side&&Math.abs(run.x1-g.x0)<.01&&Math.abs(run.y1-g.y0)<.01){run.x1=g.x1;run.y1=g.y1;}
    else{if(run)fn(run);run={side:g.side,x0:g.x0,y0:g.y0,x1:g.x1,y1:g.y1,nx:g.nx,ny:g.ny};}
  }
  if(run)fn(run);
}
// some more of a chunk's near or far recording; true when its meshes are made (packed in a slice of their own)
function propWork(C,w,until){
  const B=C[w]||(C[w]={job:{i:0,works:propWorks(C,w==='far'),g:{rec:[],normals:[0,0,1],factors:[],objs:[]},s:{rec:[],normals:[0,0,1],factors:[],objs:[]},gR:[],sR:[]},done:false});
  const J=B.job;
  while(J.i<J.works.length){const[m,fn]=J.works[J.i++];if(m==='ground')fn(J.g,J.gR);else fn(J.s,J.sR);if(performance.now()>=until)return false;}
  const mk=(M,R)=>M.rec.length?GLR.meshCreate(packMesh(M.rec,M.normals,C.x,C.y,rgbaColor,M.factors,M.objs,R),true):null;
  B.ground=mk(J.g,J.gR);B.solid=mk(J.s,J.sR);B.job=null;B.done=true;return true;
}
// Each frame, before the ground: which chunks are drawn from their meshes (C.on), what they hide, and some recording.
function propFrame(c){
  propTodo=0;PROP_FB.clear();
  if(!(propMeshes&&GLR&&groundMeshes)){GLR&&GLR.propHide([]);return;}
  const tNow=performance.now(),lit=env.night>.3&&gridK>.5,todo=[],drawn=[],SHW=glFrame.shadow;let shH=7;
  let nearWait=false;
  for(const L of PROP_UNITS.values())for(const C of L){
    const dmin=Math.hypot(Math.max(C.x-c.x,0,c.x-C.x-CHUNK),Math.max(C.y-c.y,0,c.y-C.y-CHUNK));C.dmin=dmin;
    if(C.near&&dmin>PROP_SPLIT+PROP_KEEP)propDrop(C,'near');
    if(C.far&&dmin>C.reach+PROP_KEEP)propDrop(C,'far');
    if(dmin>=C.reach)continue;
    const wantNear=dmin<PROP_SPLIT,wantFar=C.reach>PROP_SPLIT;
    let ready=true;
    if(wantNear&&!(C.near&&C.near.done)){todo.push([C,'near']);ready=false;nearWait=true;}
    if(wantFar&&!(C.far&&C.far.done)){todo.push([C,'far']);ready=false;if(wantNear)nearWait=true;}
    if(!ready)continue;
    C.view=inFrustumFar(C.x+CHUNK/2,C.y+CHUNK/2,CHUNK*.71+C.rad,C.reach);
    drawn.push(C);C.on=frameNo;
  }
  // what is drawn the old way: knocked props, lots with a segment of fence down (nearest 32; past that, their chunk)
  const H=[],d2=(x,y)=>(x-c.x)**2+(y-c.y)**2;
  forEachKnock(k=>{const p=W.propOf(k.id);if(!p)return;const it=p.k==='lamp'?p._lamp:p;if(!it||!propKept(it))return;H.push([d2(it.x,it.y),it.x,it.y,it._pc]);});
  for(const key of fenceBreakKeys()){const L=PROP_UID.get(key.slice(0,key.indexOf(':')));if(!L||PROP_FB.has(L))continue;PROP_FB.add(L);if(!propKept(L))continue;const cx=L.x+L.w/2+.125,cy=L.y+L.h/2;H.push([d2(cx,cy),cx,cy,L._pc]);}
  H.sort((a,b)=>a[0]-b[0]);
  const list=[];for(const h of H){if(h[3].on!==frameNo)continue;if(list.length<64)list.push(h[1],h[2]);else h[3].on=-1;}
  GLR.propHide(list);
  for(const C of drawn){
    if(C.on!==frameNo)continue;
    const near=C.dmin<400,uf=unitFade(C.u,tNow),sh=SHW&&shadowReaches(C);
    for(const B of[C.dmin<PROP_SPLIT?C.near:null,C.reach>PROP_SPLIT?C.far:null]){
      if(!B)continue;
      if(sh&&B.solid)shH=shH*31+meshSerial(B.solid)|0;
      if(!C.view){if(sh&&B.solid)GLR.propShadow(B.solid,lit,uf);continue;}
      if(B.ground)GLR.propMesh(B.ground,true,near,lit,uf);
      if(B.solid)GLR.propMesh(B.solid,false,near,lit,uf);
    }
  }
  if(SHW&&shH!==SHP.h){SHP.h=shH;SHW.redraw=true;}
  propTodo=todo.length;
  if(todo.length){
    // nearest first, a chunk's near part then its far; while nothing within PROP_SPLIT waits, a smaller slice
    todo.sort((a,b)=>a[0].dmin+(a[1]==='far'?1:0)-(b[0].dmin+(b[1]==='far'?1:0)));
    const until=performance.now()+(nearWait?PROP_MS:PROP_MS_FAR);
    for(const[C,w]of todo){const done=propWork(C,w,until);if(done)propTodo--;if(!done||performance.now()>=until)break;}
  }
}
// One building as drawObjects draws it (meshed: its mesh is drawn, so only what the mesh can't hold).
function drawBuildingAt(b, c, lit, tNow, meshed) {
  const x = b.x + b.w / 2, y = b.y + b.h / 2, rad = Math.max(b.w, b.h), d2 = (x - c.x) ** 2 + (y - c.y) ** 2, u = b._u, town = !!(u && u.S), uf = unitFade(u, tNow);
  const bigFar = b.top - b.base > 55 || b.w * b.h > 9000, draw = meshed ? drawBuildingExtras : drawBuilding;
  if (b.turbine) { if (d2 <= DRAW_FAR * DRAW_FAR && inFrustum(x, y, W.TURBINE.blade)) drawModel(b, c, env.night > .3, true); return; }   // past DRAW_FAR: drawFarTurbines
  if (b.kind === 'pier') { if (d2 <= RAIL_PIER_NEAR * RAIL_PIER_NEAR && inFrustum(x, y, 140)) drawModel(b, c, env.night > .3, true); return; }   // past that: drawRail's far piers
  if (d2 > (DRAW_FAR + rad) ** 2) {
    // a town's blocks out here are drawn by drawFarTowns from its far record; country buildings here
    if (!town && farReach > DRAW_FAR && bigFar && d2 < farReach * farReach && inFrustumFar(x, y, rad, farReach) && doorOpen(0, uf)) { drawFarBlock(b); doorClose(); }
    return;
  }
  if (!inFrustum(x, y, rad)) return;
  // Distance detail, faded rather than switched: the screen door gives the detail [0,kd), its far
  // block [kd,top) and the town's far record (drawFarTowns) the rest, so they never double up.
  const d = Math.sqrt(d2), near = uf * farBand(d);
  if (b.part) {   // small parcel buildings drop out
    const lim = b.w * b.h < 1600 ? 1500 : 2400, k = uf * (1 - smooth01((d - lim + 300) / 300));
    if (doorOpen(0, k)) { draw(b, c, lit, d2 < 1500 * 1500); doorClose(); }
    return;
  }
  // models and then houses become blocks over the last sixth of their range
  if (b.model === 'stack' || b.model === 'flare') STACK_SRC(b, x, y);   // its smoke or flame, whichever way it's drawn
  const swap = INDUSTRY_MODELS.has(b.model) ? 4000 : b.model && b.model !== 'church' && b.model !== 'steeple' ? 1000 : b.house ? 3200 : 0;
  const kd = swap ? near * (1 - smooth01((d - swap * .84) / (swap * .16))) : near, top = town || !bigFar ? near : uf;
  if (doorOpen(0, kd)) draw(b, c, lit, d2 < 1500 * 1500);
  if ((swap || !town) && doorOpen(kd, top)) drawFarBlock(b);
  doorClose();
}
function drawObjects(c) {
  const night = env.night > .3, lit = night && gridK > .5, dist2 = (x, y) => (x - c.x) ** 2 + (y - c.y) ** 2;   // lit: night AND the grid is up (lamps, signs, shopfronts)
  const tNow = performance.now();
  if (groundMeshes && bldMeshes) drawBuildingChunks(c, lit, tNow);
  else for (const b of visible('buildings', buildings, Math.max(DRAW_FAR, farReach), posBox)) drawBuildingAt(b, c, lit, tNow, false);
  drawTrees(c, tNow);
  // lamps hand over to the far layer's points of light from 3600 out
  { const tt = sigTime(), vl = visible('lamps', lamps, 4200, posXY); for (let i = 0; i < vl.length; i++) { const l = vl[i], d2 = dist2(l.x, l.y); if (propKept(l) && !(l.pid !== undefined && knockOf(l.pid))) continue; if (!inFrustum(l.x, l.y, 70) || d2 > 4200 * 4200 || !doorOpen(0, unitFade(l._u, tNow) * (1 - smooth01((Math.sqrt(d2) - 3600) / 600)))) continue; const lp = l.pid !== undefined ? W.propOf(l.pid) : null, k = lp && knockOf(lp.id); if (k) drawProp(lp, propPose(lp, k, tt), lit); else drawLamp(l, c, lit); } }
  doorClose();
  drawDebris(c);
  drawClutter(c);
  for (const r of RAMPS) if (inFrustum(r.x, r.y, r.rad) && dist2(r.x, r.y) < 5600 * 5600 && doorOpen(0, 1 - smooth01((Math.sqrt(dist2(r.x, r.y)) - 5000) / 600))) drawRamp(r, c);
  doorClose();
  drawFences(c); drawWrecks(c); drawLotItems(c, lit);
  drawStreetProps(c, lit);
  drawSigns(c, lit);
  const tt = riding ? towTruck() : null;
  for (const v of vehicles) {
    if (v.hidden) continue;
    // Third-person: your vehicle is world geometry. First-person: the cockpit overlay replaces it.
    if ((cameraMode === 'first' && v === currentVehicle) || (cameraMode === 'first' && v === tt)) continue;
    const d2 = dist2(v.x, v.y); if (!inFrustum(v.x, v.y, 150) || d2 > 7000 * 7000) continue;
    // distance detail, faded: parked cars drop out first (parked aircraft stay, so an airfield shows
    // its planes from the air), everything else becomes a body-coloured block
    const d = Math.sqrt(d2), out = (v.dormant && !isAir(v.type) ? 1 - smooth01((d - 2300) / 300) : 1) * (1 - smooth01((d - 6300) / 700)), kb = isAir(v.type) ? out : out * (1 - smooth01((d - 1750) / 150));
    if (kb < out && doorOpen(kb, out)) { const s = TYPES[v.type], z = (v.z ?? groundZ(v.x, v.y)) + (v.alt || 0); const hh = v.type === 'bus' || v.type === 'truck' ? 30 : v.type === 'van' ? 20 : 13; worldBox(v, v.a, s.length, s.width, z + 2, z + hh, v.color || '#888', shade(v.color || '#888', .7)); }
    if (doorOpen(0, kb)) drawVehicle(v, night, c, d2 < 1050 * 1050);
    doorClose();
  }
  for (const p of peds) { if (p.hidden) continue; const d2 = dist2(p.x, p.y); if (inFrustum(p.x, p.y, 20) && d2 < 3000 * 3000) drawPerson(p, d2 < 360 * 360 ? 2 : d2 < 850 * 850 ? 1 : 0); }
  for (const q of scenePed ? [scenePed, ...crowdPeds.values()] : []) { const d2 = dist2(q.x, q.y); if (inFrustum(q.x, q.y, 20) && d2 < 3000 * 3000) drawPerson(q, d2 < 360 * 360 ? 2 : d2 < 850 * 850 ? 1 : 0); }
  drawLessonSites(c, night);
  drawWorldEdge(c, night);
  if (cb.on) drawCombat(c, night);
  for (const p of ambient) { if (p.hidden) continue; const d2 = dist2(p.x, p.y); if (d2 < 1200 * 1200 && inFrustum(p.x, p.y, 20)) drawPerson(p, d2 < 360 * 360 ? 2 : d2 < 850 * 850 ? 1 : 0); }
  for (const p of stagePeople) { const d2 = dist2(p.x, p.y); drawPerson(p, d2 < 360 * 360 ? 2 : d2 < 850 * 850 ? 1 : 0); }
  // (v18) you getting in or out: watch for the change, and draw that figure in place of the walking one
  if (currentVehicle !== boardPrev.v) { if (currentVehicle && !boardPrev.v) boardAnim(localAvatar, 'in', currentVehicle, boardPrev.foot); else if (!currentVehicle && boardPrev.v) boardAnim(localAvatar, 'out', boardPrev.v); boardPrev.v = currentVehicle; }
  if (!currentVehicle) boardPrev.foot = { x: localAvatar.x, y: localAvatar.y };
  for (const f of SEATED) drawPerson(f, 2); SEATED.length = 0;
  for (const [who, B] of BOARD) { if (who === localAvatar && cameraMode !== 'third') { BOARD.delete(who); continue; } if (inFrustum(B.v.x, B.v.y, 60) && dist2(B.v.x, B.v.y) < 900 * 900) drawBoarding(who, B); else if (nowS() - B.t0 > 2) BOARD.delete(who); }
  if (cameraMode === 'third' && !currentVehicle && !riding && !boardingOf(localAvatar, 'out') && inFrustum(localAvatar.x, localAvatar.y, 28)) drawPerson(localAvatar, 2);
  if (!currentVehicle && me.chute) drawChute(localAvatar.x, localAvatar.y, localAvatar.z ?? me.z ?? groundZ(me.x, me.y), me.a);
  for (const p of remotePlayers.values()) {
    if (p.vehicleId !== null && p.vehicleId !== undefined || p.riding || p.inside || boardingOf(p, 'out')) continue;
    const d2 = dist2(p.x, p.y); if (!inFrustum(p.x, p.y, 100) || d2 > 4400 * 4400) continue;
    drawPerson(p, d2 < 360 * 360 ? 2 : d2 < 850 * 850 ? 1 : 0);
    if (p.chute) drawChute(p.x, p.y, p.z ?? groundZ(p.x, p.y), p.a);
  }
}
function drawTranslucent(c) {
  drawFenceMesh(c);
  drawSunShadows(c);
  const n = env.night, dist2 = (x, y) => (x - c.x) ** 2 + (y - c.y) ** 2;
  for (const v of vehicles) {
    if (v.hidden || dist2(v.x, v.y) > 1500 * 1500 || !inFrustum(v.x, v.y, 120)) continue;
    const sp = TYPES[v.type];
    if (isAir(v.type)) { if (v.alt < 120) blobShadow(v.x, v.y, v.a, 54, v.alt < 20 ? 80 : 50, v.alt < 20 ? 'rgba(8,12,14,.26)' : 'rgba(8,12,14,.14)'); }
    else blobShadow(v.x, v.y, v.a, sp.length, sp.width, v.air ? 'rgba(8,12,14,.18)' : 'rgba(8,12,14,.34)');
  }
  for (const p of peds) if (!p.hidden && dist2(p.x, p.y) < 800 * 800 && inFrustum(p.x, p.y, 20)) blobShadow(p.x, p.y, p.a, 4, 5, 'rgba(8,12,14,.26)');
  if (cameraMode === 'third' && !currentVehicle && !riding && !onHigh(localAvatar) && dist2(localAvatar.x, localAvatar.y) < 800 * 800 && inFrustum(localAvatar.x, localAvatar.y, 22)) blobShadow(localAvatar.x, localAvatar.y, localAvatar.a, 4, 5, 'rgba(8,12,14,.30)');
  for (const p of remotePlayers.values()) if ((p.vehicleId === null || p.vehicleId === undefined) && !p.riding && !onHigh(p) && dist2(p.x, p.y) < 700 * 700 && inFrustum(p.x, p.y, 30)) blobShadow(p.x, p.y, p.a, 4, 5, 'rgba(8,12,14,.30)');
  if (n > .2) {
    // (v21.26) the lamps' pools follow the grid as the lamps do, and within LL_NEAR the real light takes over from them
    const LG = localLightsOn ? gatherLights(c, n) : null, near = d2 => localLightsOn ? smooth01((Math.sqrt(d2) - LL_FADE[0]) / (LL_FADE[1] - LL_FADE[0])) : 1;
    // (v21.27) pools out to 300 m, fading over the last 60 (they stopped dead at 110 m)
    const vl = gridK > .05 ? visible('lamps', lamps, POOL_R, posXY) : [];
    for (let i = 0; i < vl.length; i++) {
      const l = vl[i];
      if (!inFrustum(l.x, l.y, 60) || dist2(l.x, l.y) > POOL_R * POOL_R || (l.pid !== undefined && knockOf(l.pid))) continue;
      const hx = l.x + l.dx * 12, hy = l.y + l.dy * 12, dd = dist2(hx, hy), k = n * gridK * near(dd) * (1 - smooth01((Math.sqrt(dd) - POOL_R * .8) / (POOL_R * .2))); if (k < .01) continue;
      toneLevel = LAMP_TYPES[lampTypeOf(l)][0] << 3; lightPool(hx, hy, 48, Math.round(55 * k)); lightPool(hx, hy, 26, Math.round(70 * k)); toneLevel = 0;
    }
    for (const v of vehicles) {
      if (v.hidden || isAir(v.type) || !lampsOn(v)) continue;
      if (dist2(v.x, v.y) > 1500 * 1500 || !inFrustum(v.x, v.y, 200)) continue;
      const k = n * near(dist2(v.x, v.y)); if (k > .01) headlightPool(v, k);
    }
    if (LG) GLR.setLights(LG);
  }
  drawPropEffects();
  drawPlumes(c, env.night > .3, STACKS_DRAWN); drawPlumes(c, env.night > .3, FAR_STACKS);
  drawParticles(c);
  for (const f of deferredTrans) f();
  const T = objectiveTarget();
  if (T && !T.noBeam && dist2(T.x, T.y) < DRAW_FAR * DRAW_FAR) beam(T.x, T.y, T.beam, 420);
  for (const p of pings) if (!p.noBeam && dist2(p.x, p.y) < DRAW_FAR * DRAW_FAR) { const c2 = rgbaColor(p.color); const a = Math.min(1, p.t / 2); beam(p.x, p.y, [`rgba(${c2[0]},${c2[1]},${c2[2]},${(.22 * a).toFixed(3)})`, `rgba(${c2[0]},${c2[1]},${c2[2]},${(.3 * a).toFixed(3)})`, `rgba(${c2[0]},${c2[1]},${c2[2]},${(.26 * a).toFixed(3)})`], 900); }
}

// ---- sky, sun, mountains, overlays -------------------------------------------
let glFrame=null;
function setupFrameLighting(){
  const s=env.sunDir;
  if(s[2]>-.02){SL=s;AMB=.6;DIF=.5*smooth01(s[2]/.18);}
  else{SL=[-s[0],-s[1],-s[2]];AMB=.72;DIF=.2;}
  const shK=env.shadowK??1;DIF*=.3+.7*shK;AMB+=(1-shK)*.14;
  {const k=`${Math.round(AMB*200)},${Math.round(DIF*200)},${Math.round(SL[0]*100)},${Math.round(SL[1]*100)},${Math.round(SL[2]*100)},${highQuality},${gridK>.5}`;if(k!==lightKey){lightKey=k;lightVer++;}recBudget=REC_BUDGET;}
  texNightEmit=smooth01((env.night-.3)/.4)*gridK;   // (v21) the lit windows follow the grid
  deferredTrans=[];
  {const sd=env.sunDir,k=1/Math.max(sd[2],.2);shadowDir={x:-sd[0]*k,y:-sd[1]*k,k:smooth01((sd[2]-.05)/.14)*shK};}
  const c=activeCamera,up=env.sunDir[2]>-.02,du=env.dusk;
  glFrame={nightE:texNightEmit,cos:c.cos,sin:c.sin,focal:frameFocal,horizon:frameHorizon,center:frameCenter,pcos:fPC,psin:fPS,x:c.x,y:c.y,z:c.z,sun:SL,amb:AMB,dif:DIF,time:elapsed,
    pixelLight,   // (v21.31) off: smooth surfaces lit by their face
    sunCol:mix3(up?[1.06+.1*du,1.0-.05*du,.9-.14*du]:[.86,.93,1.1],[.92,.96,1.02],1-shK),
    // finishing pass: the far softening in CSS pixels; heat shimmer only with the sun well up in clear air
    post:{aa:postPref!=='off',ao:postPref==='on'?.8*(1-.4*smooth01((env.night-.2)/.5)):0,aoR:55,edge:postPref==='on'?.5:0,shapeFar:2500,debug:postDebug,blur:postPref==='on'?1.1*(1-.5*smooth01((env.night-.2)/.5)):0,near:4000,far:30000,
      shim:postPref==='on'?.35*smooth01((env.sunDir[2]-.12)/.35)*(1-wx.fog)*(1-wx.rain)*(1-wx.storm):0}};
}
// ---- (v21.27) the sun's shadow map (gl-renderer.js shadowPass): 150 m square on the ground, centred 45 m ahead of
// the camera. A point is slid along shadowDir onto the ground plane, the way the flat shadows are laid, so the map is
// that square however low the sun; its centre is snapped to whole texels so edges don't crawl. The kept part (buildings
// and trees) is drawn again when the camera has moved 5 m, the centre 10 m or the sun a texel at 50 m (at most four
// times a second unless the centre is 30 m off). Off at night, inside and when cloud has taken the shadows.
const SH_HALF=750,SH_N=2048,SH_TX=SH_HALF*2/SH_N,SH_AHEAD=450,SH_LO=800,SH_HI=3600;
let sunShadowsOn=true;
const SHK={at:-1e9,x:1e12,y:1e12,ax:0,ay:0,az:0,gx:0,gy:0,dx:0,dy:0,dl:0,n:0,meshes:0};
let meshSerialN=0;const meshSerial=M=>M?M._ser||(M._ser=++meshSerialN):0;
function shadowNeedsRedraw(c,ax,ay,now){
  const moved=Math.hypot(c.x-SHK.x,c.y-SHK.y),off=Math.hypot(ax-SHK.ax,ay-SHK.ay),turned=Math.hypot(shadowDir.x-SHK.dx,shadowDir.y-SHK.dy);
  if(off>300)return true;
  if(now-SHK.at<.25)return false;
  return moved>50||off>100||turned*500>SH_TX;
}
function shadowSetup(c){
  glFrame.shadow=null;
  if(!sunShadowsOn||!GLR||!GLR.shadowsOK||shadowDir.k<.03)return;
  const now=performance.now()/1000,ax=c.x+c.cos*SH_AHEAD,ay=c.y+c.sin*SH_AHEAD,redraw=shadowNeedsRedraw(c,ax,ay,now);
  if(redraw){
    const az=terrainHeight(ax,ay);
    Object.assign(SHK,{at:now,x:c.x,y:c.y,ax,ay,az,dx:shadowDir.x,dy:shadowDir.y,dl:Math.hypot(shadowDir.x,shadowDir.y),
      gx:Math.round((ax+shadowDir.x*az)/SH_TX)*SH_TX,gy:Math.round((ay+shadowDir.y*az)/SH_TX)*SH_TX,n:SHK.n+1});
  }
  // what the shaders get is relative to the camera (worked out here in double precision)
  glFrame.shadow={redraw,d:[SHK.dx,SHK.dy],half:SH_HALF,g:[SHK.gx-(c.x+SHK.dx*c.z),SHK.gy-(c.y+SHK.dy*c.z)],lo:SHK.az-SH_LO-c.z,inv:1/(SH_LO+SH_HI),
    k:.36*shadowDir.k,nOff:SH_TX*1.5,lift:.4};   // k: drawBuildingShadows' strength
}
// could a chunk's buildings shadow the map? (its reach toward the sun: its top above the map's ground, along shadowDir)
function shadowReaches(C){
  return Math.hypot(C.x+CHUNK/2-SHK.ax,C.y+CHUNK/2-SHK.ay)<SH_HALF*1.42+CHUNK*.71+C.rad+Math.max(0,C.top-SHK.az)*SHK.dl;
}
// a world point, or a direction (sky), on screen through the pitched camera ({x,y,d}; d ≤ 0 behind)
function proj3(x,y,z){const c=activeCamera,dx=x-c.x,dy=y-c.y,dh=dx*c.cos+dy*c.sin,u=z-c.z,d=dh*fPC+u*fPS;return{x:cw/2+(-dx*c.sin+dy*c.cos)*frameFocal/d,y:frameCenter-(u*fPC-dh*fPS)*frameFocal/d,d};}
function projDir(ex,ey,ez,c){const dh=ex*c.cos+ey*c.sin,d=dh*fPC+ez*fPS;if(d<=.05)return null;return{x:cw/2+(-ex*c.sin+ey*c.cos)*frameFocal/d,y:frameCenter-(ez*fPC-dh*fPS)*frameFocal/d};}
function skyPoint(dir,c){
  return projDir(dir[0],dir[1],dir[2],c);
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
  if(farK>.98)return;   // high up the real horizon takes over from the painted one
  ctx.globalAlpha=1-farK;
  for(const Ly of layers){
    ctx.fillStyle=rgbStr(Ly.col);ctx.beginPath();ctx.moveTo(0,skyLine+2);
    for(let x=0;x<=cw+8;x+=8){
      const az=c.yaw+Math.atan((x-cw/2)/frameFocal);
      let h=230+130*Math.sin(3*az+1+Ly.seed)+80*Math.sin(7*az+.4+Ly.seed)+40*Math.sin(17*az+2)+18*Math.sin(41*az+Ly.seed);
      h*=Ly.k*smooth01((Math.abs(angleWrap(az))-.35)/.9);
      ctx.lineTo(x,skyLine-Math.max(0,h)*frameFocal/Ly.D);
    }
    ctx.lineTo(cw,skyLine+2);ctx.closePath();ctx.fill();
  }
  ctx.globalAlpha=1;
}
// The horizon. Eye level is the horizon of an endless plane, dipped a little for height as on the
// real (round) Earth; the drawn land, though, stops at its far edge (DRAW_FAR, or the far terrain's
// reach), which from any height sits lower on screen. The strip between is painted as distant land
// fading into haze, a shade darker than the sky, so the sun sets behind land at the true horizon and
// not behind a line in the haze. landLine: the land's edge (lowest across the view, smoothed).
let skyLine=0,landLine=0,skyEdgeZ=null,landEdgeK=0;
function updateSkyLine(c){
  const De=farReach>=DRAW_FAR+300?Math.min(FAR_MAX,farReach):DRAW_FAR,G=1000;
  let z=Infinity;
  for(let k=-3;k<=3;k++){const a=c.yaw+k*.25,x=Math.round((c.x+Math.cos(a)*De*.97)/G)*G,y=Math.round((c.y+Math.sin(a)*De*.97)/G)*G;z=Math.min(z,farHeight(x,y));}
  skyEdgeZ=skyEdgeZ===null||Math.abs(z-skyEdgeZ)>2000?z:skyEdgeZ+(z-skyEdgeZ)*.08;
  const h=Math.max(0,c.z-skyEdgeZ);
  landLine=frameHorizon+Math.min(h*frameFocal/De,ch*.45);
  skyLine=Math.min(landLine,frameHorizon+frameFocal*Math.sqrt(2*h*WORLD_TO_METERS/6.371e6));
  landEdgeK=clamp((De-env.fogStart)/Math.max(1,env.fogEnd-env.fogStart),0,1);   // how far into the fog the land's edge is
}
function drawSky(c){
  updateSkyLine(c);
  const sky=ctx.createLinearGradient(0,skyLine-ch*.75,0,skyLine);
  sky.addColorStop(0,rgbStr(env.top));sky.addColorStop(1,rgbStr(env.hor));
  ctx.fillStyle=sky;ctx.fillRect(0,0,cw,Math.max(0,skyLine+2));
  if(env.starK>.35){
    const a=(env.starK-.35)/.65;
    for(const s of stars){
      const ce=Math.cos(s.el),q=projDir(Math.cos(s.az)*ce,Math.sin(s.az)*ce,Math.sin(s.el),c);if(!q)continue;const x=q.x,y=q.y;
      if(x<0||x>cw||y<0||y>skyLine-6)continue;
      ctx.fillStyle=`rgba(235,240,255,${(a*(.55+.45*Math.sin(elapsed*2+s.tw))).toFixed(3)})`;ctx.fillRect(x,y,s.s,s.s);
    }
  }
  if(env.sunVis>.03){ctx.save();ctx.globalAlpha=env.sunVis;drawSunMoon(c);ctx.restore();}
  drawWisps(c); drawOvercast(c); drawBolt(c);
  drawMountains(c);
  // distant land between the horizon and the drawn land's edge: its colour at the edge, hazier toward the horizon
  // (strongest at dusk and night, faint in daytime haze, none where the land's edge is lost in fog)
  const vis=1-landEdgeK**4,dark=1-env.day;
  const edgeCol=mix3(env.fog,env.ground,vis*(.25+.35*dark)),farCol=mix3(env.fog,env.ground,vis*(.07+.2*dark));
  if(landLine>skyLine+.5){
    const top=skyLine-2,band=ctx.createLinearGradient(0,top,0,landLine);
    band.addColorStop(0,rgbStr(env.fog));band.addColorStop(Math.min(.5,4/(landLine-top)),rgbStr(farCol));band.addColorStop(1,rgbStr(edgeCol));
    ctx.fillStyle=band;ctx.fillRect(0,top,cw,landLine-top+1);
  }
  const ground=ctx.createLinearGradient(0,landLine,0,Math.max(ch,landLine+1));
  ground.addColorStop(0,rgbStr(landLine>skyLine+.5?edgeCol:farCol));ground.addColorStop(1,rgbStr(env.ground));
  ctx.fillStyle=ground;ctx.fillRect(0,landLine,cw,ch-landLine);
}
// ---- light pollution ---------------------------------------------------------------------------
// At night each town lights the haze over it: a teal dome sitting on the town itself, over its
// skyline and the lit land round it, seen from far past where towns are drawn (GLOW_R, 14 km), so a
// pilot sees where a city lies long before it builds. It is laid over the finished world (v19.7), so
// the land's edge never cuts it off: far away it rises off the horizon, close by it wraps the town.
// Bigger towns glow brighter and wider; overcast skies throw back more light, fog and rain
// smother it at range. Inside a town the haze is all round you.
const GLOW_R=140000,GLOW_RGB=[176,64,210],GLOW_KIND={city:1,town:.55,village:.22,airfield:.38};
let glowList=[],glowAt=null,glowMs=0,glowAskAt=0,glowT=0;
// (v21.26) each town's glow is the colour of its large buildings' lights (glowColour in far-data.js), worked out by
// the far worker, kept by the town's key (GLOW_COL, by farReset); a town's glow starts as the old purple and moves to its own over seconds
function glowTint(G,dt){
  const want=GLOW_COL.get(G.key)||GLOW_RGB;if(!G.col)G.col=want.slice();
  const k=1-Math.exp(-dt*.8);for(let i=0;i<3;i++)G.col[i]+=(want[i]-G.col[i])*k;
  return G.col;
}
function glowAsk(){   // the glowing towns with no colour yet, nearest first, to the far worker (it builds the far layer's towns first)
  const t=performance.now();if(t-glowAskAt<1500)return;glowAskAt=t;
  const keys=glowList.filter(G=>!GLOW_COL.has(G.key)).sort((a,b)=>a.d0-b.d0).map(G=>G.key),k=keys.join();
  if(!keys.length||k===GLOW_ASKED.k)return;const fw=farWorkerUp();if(!fw)return;
  fw.postMessage({t:'glow',gen:farGen,keys});GLOW_ASKED.k=k;
}
function cityGlows(c){
  const dark=smooth01(((1-env.day)-.45)/.4);
  if(dark<=0)return null;
  if(!glowAt||Math.hypot(c.x-glowAt.x,c.y-glowAt.y)>4000){
    glowAt={x:c.x,y:c.y};const R=GLOW_R+4000;
    {const old=new Map(glowList.map(G=>[G.key,G]));glowList=W.settlementsNear({x:c.x-R,y:c.y-R,w:2*R,h:2*R},0).filter(S=>GLOW_KIND[S.kind]).map(S=>{const cx=S.box.x+S.box.w/2,cy=S.box.y+S.box.h/2;return{key:S.key,col:old.get(S.key)?.col,d0:Math.hypot(cx-c.x,cy-c.y),cx,cy,rad:Math.max(S.box.w,S.box.h)/2,z:S.base||0,k:GLOW_KIND[S.kind]*(S.metro?1.25:1)};});}
  }
  glowAsk();
  const vis=Math.max(9000,env.fogEnd*2.2),cloud=wx.cloud||0,out=[];
  for(const G of glowList){
    const dx=G.cx-c.x,dy=G.cy-c.y,d=Math.hypot(dx,dy);if(d>GLOW_R)continue;
    const a=dark*G.k*(.85+.5*cloud)*(1-smooth01((d-GLOW_R*.7)/(GLOW_R*.3)))*Math.exp(-Math.max(0,d-G.rad)/vis);
    if(a>.01)out.push({G,dx,dy,d,a});
  }
  return out;
}
// (drawn at quarter size and laid over the frame smoothed: it is all blur, and a quarter the pixels to fill)
let glowCv=null,glowCx=null;
function glowLayer(paint){
  if(!glowCv){glowCv=document.createElement('canvas');glowCx=glowCv.getContext('2d');}
  const w=Math.max(1,Math.ceil(cw/4)),h=Math.max(1,Math.ceil(ch/4));
  if(glowCv.width!==w||glowCv.height!==h){glowCv.width=w;glowCv.height=h;}
  glowCx.setTransform(1,0,0,1,0,0);glowCx.clearRect(0,0,w,h);glowCx.setTransform(w/cw,0,0,h/ch,0,0);glowCx.globalCompositeOperation='lighter';
  if(!paint(glowCx))return;
  ctx.save();ctx.globalCompositeOperation='screen';ctx.imageSmoothingEnabled=true;ctx.drawImage(glowCv,0,0,cw,ch);ctx.restore();
}
function glowEllipse(g2,x,y,w,h,a,stops,col=GLOW_RGB){
  if(w<1||h<1||x+w<0||x-w>cw||y-h>ch||y+h<0)return;
  g2.save();g2.translate(x,y);g2.scale(1,h/w);
  const g=g2.createRadialGradient(0,0,0,0,0,w),[r,gg,b]=col.map(Math.round);
  for(const[t,k]of stops)g.addColorStop(t,`rgba(${r},${gg},${b},${Math.min(1,a*k).toFixed(3)})`);
  g2.fillStyle=g;g2.fillRect(-w,-w,2*w,2*w);g2.restore();
}
function glowPlace(c,o){   // a town on screen: the dome of lit haze over it, from its streets up past its towers
  const G=o.G,f=o.dx*c.cos+o.dy*c.sin;
  if(f<1200)return null;
  const g0=proj3(G.cx,G.cy,G.z),H=G.rad*.45+1500,gt=proj3(G.cx,G.cy,G.z+H);if(g0.d<1200||gt.d<1200)return null;
  const w=Math.min(cw*1.2,(G.rad*1.25+2500)*frameFocal/f),rise=Math.max(0,g0.y-gt.y);
  const flat=clamp((c.z-G.z)/Math.max(1,o.d),0,1);   // from above, the lit ground round it spreads down the screen too
  return {x:g0.x,y:g0.y-rise*.3,w,h:Math.min(ch*.9,Math.max(6,rise*1.5,w*flat*.9)),near:smooth01((f-1200)/(G.rad*.4))};
}
function drawCityGlow(c){   // over the finished world: each town's glow round the town itself, and all round you inside one
  if(gridK<.05)return;   // (v21) a dark city has no glow
  const L=cityGlows(c);if(!L||!L.length)return;
  glowLayer(g2=>{
    let all=0,n=0,allCol=GLOW_RGB;const tn=performance.now(),dt=Math.min(.25,Math.max(0,(tn-(glowT||tn))/1000));glowT=tn;
    for(const o of L){
      const G=o.G,col=glowTint(G,dt),a=o.a*.065*(1-smooth01((o.d-G.rad*.35)/(G.rad*.6)));if(a>all){all=a;allCol=col;}
      const P=glowPlace(c,o);if(!P)continue;
      const k=o.a*.24*P.near;if(k<.004)continue;
      glowEllipse(g2,P.x,P.y,P.w,P.h,k,[[0,1],[.22,.72],[.5,.3],[.78,.08],[1,0]],col);n++;
    }
    if(all>.004){   // in among the lights: the haze glows everywhere, most toward the horizon, no line anywhere (the colour of the town you're in)
      const top=skyLine-ch*.75,bot=skyLine+ch*.75,g=g2.createLinearGradient(0,top,0,bot),[r,gg,b]=allCol.map(Math.round),cs=a=>`rgba(${r},${gg},${b},${a.toFixed(3)})`;
      g.addColorStop(0,cs(all*.12));g.addColorStop(.3,cs(all*.5));g.addColorStop(.5,cs(all));g.addColorStop(.68,cs(all*.45));g.addColorStop(1,cs(all*.12));
      g2.fillStyle=g;g2.fillRect(0,0,cw,ch);n++;
    }
    return n;
  });
}
function drawMechanicLabels(c){
  ctx.save();ctx.font='800 10px ui-sans-serif,system-ui';ctx.textAlign='center';
  for(const m of MECHANICS){
    const b=m.building,dx=m.cx-c.x,dy=m.cy-c.y,d=dx*c.cos+dy*c.sin,dd=Math.hypot(dx,dy);if(d<PROJECTION_NEAR||dd>700)continue;
    const z=b.base+48,pq=proj3(m.cx,m.cy,z);if(pq.d<PROJECTION_NEAR)continue;const sx=pq.x,sy=pq.y;if(sx<-80||sx>cw+80||sy<0||sy>ch)continue;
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
  const currentVehicle=viewVeh(),isPlane=currentVehicle&&isAir(currentVehicle.type);
  if(currentVehicle){
    const g=ctx.createLinearGradient(0,ch*.78,0,ch);g.addColorStop(0,'rgba(10,17,21,0)');g.addColorStop(.28,'rgba(9,15,19,.86)');g.addColorStop(1,'#080d11');
    ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(0,ch);ctx.lineTo(0,ch*.91);ctx.quadraticCurveTo(cw*.5,ch*.74,cw,ch*.91);ctx.lineTo(cw,ch);ctx.fill();
    const glow=env.night>.3?'rgba(255,190,110,.85)':'rgba(139,180,175,.75)';
    if(isPlane){
      ctx.strokeStyle='rgba(32,45,50,.96)';ctx.lineWidth=Math.max(12,cw*.018);ctx.beginPath();ctx.moveTo(cw*.08,ch);ctx.lineTo(cw*.16,ch*.13);ctx.moveTo(cw*.92,ch);ctx.lineTo(cw*.84,ch*.13);ctx.stroke();
      ctx.strokeStyle='rgba(160,184,185,.35)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(cw*.16,ch*.13);ctx.lineTo(cw*.84,ch*.13);ctx.stroke();
      ctx.fillStyle='#18272c';ctx.fillRect(cw*.28,ch*.91,cw*.44,ch*.09);
      ctx.fillStyle=env.night>.3?glow:'#7ec5b8';ctx.font='700 11px ui-monospace,monospace';ctx.textAlign='center';
      ctx.fillText(`${W.WINGS.has(currentVehicle.type)?`THR ${String(Math.round((currentVehicle.thr||0)*100)).padStart(3,'0')}%   `:''}ALT ${String(Math.round(currentVehicle.alt*WORLD_TO_METERS)).padStart(2,'0')}M   SPD ${String(Math.round(Math.abs(currentVehicle.speed)*KMH_PER_WORLD_SPEED)).padStart(3,'0')}   HDG ${String(Math.round(((currentVehicle.a*180/Math.PI)+450)%360)).padStart(3,'0')}`,cw*.5,ch*.965);ctx.textAlign='left';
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
// ---- camera & frame ---------------------------------------------------------
function eyeHeight(v){const t=v.type;return t==='interceptor'?26:t==='jet'?40:t==='heli'?20:t==='plane'?26:t==='bus'?23.5:t==='truck'?24.5:t==='van'?19.5:t==='pickup'?18.5:15.5;}
function seatPoint(v,passenger=false){
  const s=TYPES[v.type],fwd=v.type==='interceptor'?40:v.type==='jet'?52:v.type==='heli'?22:isAir(v.type)?8:(v.type==='bus'?s.length*.38:v.type==='tow'?s.length*.2:s.length*.06),seat=isAir(v.type)?(v.type==='heli'?-5:0):s.width*(v.type==='bus'?.22:.18)*(passenger?1:-1);
  const{f,r,u}=vehAxes(v),eye=eyeHeight(v),base=vehBaseRaw(v);
  return{x:v.x+f[0]*fwd+r[0]*seat+u[0]*eye,y:v.y+f[1]*fwd+r[1]*seat+u[1]*eye,z:base+f[2]*fwd+r[2]*seat+u[2]*eye};
}
function cameraTarget(){
  const v=viewVeh();
  if(v)return seatPoint(v,riding);
  return{x:me.x,y:me.y,z:(me.z??groundZ(me.x,me.y))+16.5};
}
function cameraBuildingAt(x,y,z){
  const bucket=bgrid.get(hkey(Math.floor(x/BGRID),Math.floor(y/BGRID)));
  if(!bucket)return false;
  for(const b of bucket)if(x>b.x-5&&x<b.x+b.w+5&&y>b.y-5&&y<b.y+b.h+5&&z<b.top+7){
    if(b.hollow)continue;   // a station hall: you're meant to be inside it
    if(!b.deck)return true;
    // a car park is open between its floors: only the walls, core and slabs stop the camera
    if(W.deckBlocked(b,x,y,z,3,true))return true;
    const S=W.deckSurface(b,x,y,z-W.DECK_STEP);if(z<S.g+3||z>S.ceil-2)return true;
  }
  return false;
}
// On a train: where the third car is now (from the timetable and the shared clock, so the view is
// smooth whatever the snapshot rate), for the chase camera.
function railNow(){
  const R=status.rail;if(!R)return null;
  const a=W.stationByKey(R.from),b=W.stationByKey(R.to);if(!a||!b)return null;
  const L=W.railLine(a,b),t=sigTime(),run=R.phase==='ride'?W.railRun(L,R.j,R.fromA,t):R.phase==='aboard'?{s:R.fromA?L.sA:L.sB,dir:R.fromA?1:-1,off:R.fromA?W.RAIL.track:-W.RAIL.track,v:0}:null;
  if(!run)return{R,L,run:null,t};
  const p=W.railPoint(L,run.s+run.dir*W.RAIL.carLen*.5,run.off);
  return{R,L,run,t,focus:{x:p.x,y:p.y,z:p.z+30},a:Math.atan2(p.ty*run.dir,p.tx*run.dir)};
}
let rideCam=null,sceneCam=null;
// (v21.32) the scene camera: pulled out past you on the side away from Harold and turned 35 degrees to whichever side is
// clear of buildings, looking just past you toward him, so he is seen running up; closer once you are talking
function sceneCamPose(){
  const H=scenePed,gz=me.z??groundZ(me.x,me.y),dx=H.x-me.x,dy=H.y-me.y,d=Math.hypot(dx,dy)||1,hx=dx/d,hy=dy/d,talk=sceneMode==='talk';
  const dist=talk?100:170,ht=talk?32:58,lead=Math.min(d*.4,talk?20:60),focus={x:me.x+hx*lead,y:me.y+hy*lead,z:gz+(talk?12:10)};
  let best=null;
  for(const side of[1,-1,2,-2]){const t=Math.atan2(-hy,-hx)+side*.61,x=me.x+Math.cos(t)*dist,y=me.y+Math.sin(t)*dist,z=Math.max(gz+ht,groundZ(x,y)+12);
    if(!cameraBuildingAt(x,y,z)){best={x,y,z};break;}if(!best)best={x,y,z};}
  return{...best,focus,yaw:Math.atan2(focus.y-best.y,focus.x-best.x),pitch:Math.atan2(focus.z-best.z,Math.hypot(focus.x-best.x,focus.y-best.y)),roll:0};
}
function desiredCameraPose(){
  const v=viewVeh();rideCam=railNow();if(rideCam&&!rideCam.run)rideCam=null;
  if(rideCam){   // riding: a chase view of the train, the mouse swings it round
    const h=angleWrap(rideCam.a+lookYaw),f=rideCam.focus,dist=560,ht=170;
    const x=f.x-Math.cos(h)*dist,y=f.y-Math.sin(h)*dist;   // (above the land too: in a tunnel the view stays over the hill)
    return{x,y,z:Math.max(f.z+ht,groundZ(x,y)+90,groundZ(f.x,f.y)+120),yaw:h,pitch:viewPitch-.18,roll:0};
  }
  if(cb.on&&cb.view){sceneCam=combatCamPose();return sceneCam;}   // (v22.0) a fight: raised and tilted over the grid
  sceneCam=sceneOn()?sceneCamPose():null;
  if(sceneCam)return sceneCam;
  if(cameraMode==='first'){
    const t=cameraTarget();
    return{x:t.x,y:t.y,z:t.z,yaw:v?v.a+lookYaw:footLookYaw,pitch:viewPitch,roll:v?(v.roll||0):0};
  }

  let focus,heading,distance,height,shoulder;
  if(v){
    const base=vehBaseRaw(v);
    focus={x:v.x,y:v.y,z:base+(isAir(v.type)?9:(v.type==='bus'?16:12))};
    heading=angleWrap(v.a+lookYaw);
    if(v.type==='jet'||v.type==='interceptor'){distance=420;height=120;shoulder=12;}else if(v.type==='heli'){distance=230;height=80;shoulder=8;}else if(isAir(v.type)){distance=285;height=88;shoulder=10;}
    else if(v.type==='bus'){distance=205;height=67;shoulder=12;}
    else if(v.type==='truck'||v.type==='tow'){distance=180;height=61;shoulder=12;}
    else{distance=148;height=52;shoulder=13;}
  }else{
    focus={x:me.x,y:me.y,z:(me.z??groundZ(me.x,me.y))+9.5};
    heading=footLookYaw;
    distance=116;height=41;shoulder=15;
    if(me.chute){focus.z+=34;distance=230;height=-6;shoulder=0;}   // under a parachute: back and level, canopy in view
  }
  // inside a car park: keep the camera low and close, under the floor above
  const db=W.roofAt(focus.x,focus.y);
  if(db&&db.deck){const S=W.deckSurface(db,focus.x,focus.y,focus.z-10);
    if(S.ceil<Infinity){height=clamp(S.ceil-focus.z-6,4,height);distance=Math.min(distance,v?100:80);shoulder*=.5;}}
  else{const S=W.stationSurface(focus.x,focus.y,focus.z-10);   // in a station hall or under a platform canopy: below the ceiling
    if(S&&S.ceil&&(S.level==='ground'?inRect(focus.x,focus.y,S.G.hall,40):true)){height=clamp(S.ceil-focus.z-6,4,height);distance=Math.min(distance,v?110:90);}}

  // looking up or down swings the boom round the target: down lifts the camera over it, up lowers it
  // toward the ground; past what the boom can do, the view itself tilts (orbitRest)
  {const R=Math.hypot(distance,height),e0=Math.atan2(height,distance),want=e0-(viewPitch-.06)*.95,e=clamp(want,-.08,1.35);orbitRest=want>e?(want-e)*.3:want-e;orbitE=e;distance=R*Math.cos(e);height=R*Math.sin(e);}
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
  const pitch=(desiredTargetY-ch*.405)/focal*Math.cos(orbitE)**2+Math.atan2(focus.z-z,d)-orbitRest;   // (from overhead the target sits mid-screen)
  return{x,y,z,yaw,pitch:clamp(pitch,-1.5,1.5),roll:0};
}
const camCarry={v:null,x:0,y:0,z:0};
function updateCamera(dt){
  // (v20.2) carried along by a fast vehicle's own motion (the Interceptor does 2 km/s): the smoothing
  // below then only has the turns to follow, so the camera doesn't fall kilometres behind
  {const v=viewVeh(),vz=v?vehBaseRaw(v):0;   // (its true height: an aircraft's alt is over the land below it, and changes as that does)
    if(v&&camCarry.v===v){const w=smooth01((Math.abs(v.speed)-600)/1500);camera.x+=(v.x-camCarry.x)*w;camera.y+=(v.y-camCarry.y)*w;camera.z+=(vz-camCarry.z)*w;}
    camCarry.v=v;if(v){camCarry.x=v.x;camCarry.y=v.y;camCarry.z=vz;}}
  const pose=desiredCameraPose();
  const follow=cb.on?6:sceneCam?2.2:rideCam?14:cameraMode==='first'?(currentVehicle?40:18):(currentVehicle?9.5:7.5);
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
  if(sceneCam){const f=sceneCam.focus,yaw=Math.atan2(f.y-camera.y,f.x-camera.x),pitch=clamp(Math.atan2(f.z-camera.z,Math.max(1,Math.hypot(f.x-camera.x,f.y-camera.y))),-1.5,1.5);return{x:camera.x,y:camera.y,z:camera.z,yaw,pitch,roll:0,cos:Math.cos(yaw),sin:Math.sin(yaw)};}
  if(cameraMode==='first'){
    const pose=desiredCameraPose();
    const fs=Math.hypot(me.vx,me.vy),bob=fs>2?Math.sin(footBobTime)*Math.min(1,fs/48)*1.1:0;
    const z=v?pose.z:(me.z??groundZ(me.x,me.y))+15.6+bob;
    const yaw=v?v.a+lookYaw:footLookYaw;
    const pitch=pose.pitch+(v?(v.pitch||0)*Math.cos(lookYaw)+(v.roll||0)*Math.sin(lookYaw):0);
    const roll=v?(v.roll||0)*Math.cos(lookYaw)-(v.pitch||0)*Math.sin(lookYaw):0;
    return{x:camera.x,y:camera.y,z,yaw,pitch,roll,cos:Math.cos(yaw),sin:Math.sin(yaw)};
  }
  if(rideCam){const f=rideCam.focus,yaw=Math.atan2(f.y-camera.y,f.x-camera.x),d=Math.max(1,Math.hypot(f.x-camera.x,f.y-camera.y)),pitch=clamp(Math.atan2(f.z-camera.z,d)+viewPitch,-1.5,1.5);return{x:camera.x,y:camera.y,z:camera.z,yaw,pitch,roll:0,cos:Math.cos(yaw),sin:Math.sin(yaw)};}
  const dx=(v?v.x:me.x)-camera.x,dy=(v?v.y:me.y)-camera.y;
  const yaw=Math.atan2(dy,dx);
  const targetZ=v?vehBaseRaw(v)+(isAir(v.type)?9:(v.type==='bus'?16:12)):(me.z??groundZ(me.x,me.y))+9.5;
  const d=Math.max(1,Math.hypot(dx,dy));
  const focal=Math.min(cw,ch)*1.08*fovScale;
  const pitch=clamp((ch*.60-ch*.405)/focal*Math.cos(orbitE)**2+Math.atan2(targetZ-camera.z,d)-orbitRest,-1.5,1.5);
  return{x:camera.x,y:camera.y,z:camera.z,yaw,pitch,roll:0,cos:Math.cos(yaw),sin:Math.sin(yaw)};
}
function updateLook(dt){
  if(viewVeh()||rideCam){lookIdle+=dt;if(lookIdle>1.1&&!riding)lookYaw*=Math.exp(-dt*3.2);}else lookYaw=0;
  const v=viewVeh(),target=(v?1-.17*clamp(Math.abs(v.speed)/TYPES[v.type].max,0,1):1)-fovKick*.12;
  fovScale+=(target-fovScale)*(1-Math.exp(-dt*3));
  shake=Math.max(0,shake-dt*2.2);
}
// ---- screen-space markers -------------------------------------------------------
function project(x, y, z, c) {
  const q = proj3(x, y, z); return q.d < PROJECTION_NEAR ? null : q;
}
function drawTargetMarker(c) {
  const T = objectiveTarget(); if (!T) return;
  const z = terrainHeight(T.x, T.y) + 70, dx = T.x - c.x, dy = T.y - c.y, r = -dx * c.sin + dy * c.cos, d = dx * c.cos + dy * c.sin;
  const meters = Math.round(Math.hypot(dx, dy) * WORLD_TO_METERS);
  let sx = 0, sy = 0, on = false;
  const pq = proj3(T.x, T.y, z);
  if (pq.d > PROJECTION_NEAR) { sx = pq.x; sy = pq.y; on = sx > 30 && sx < cw - 30 && sy > 70 && sy < ch - 140; }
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
    else if (!p.riding && !p.inside) tag(p.id, p.name, roster.get(p.id)?.color || '#55d7d6', p.x, p.y, groundZ(p.x, p.y) + 27);
  }
  const selfId = mode === 'online' ? myPid : 'local';
  if (bubbles.has(selfId) && cameraMode === 'third') { const q = viewVeh() || localAvatar; tag(selfId, '', '#fff', q.x, q.y, (viewVeh() ? vehBaseRaw(viewVeh()) + 30 : groundZ(q.x, q.y) + 24)); }
  ctx.restore();
}
let speedLineSeed = 0;
function drawSpeedFx() {
  const v = viewVeh();
  if (v && !isAir(v.type)) {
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
// Radar: the world is drawn in 2 km tiles on demand (and redrawn when towns stream in or out).
const MAP_SCALE = .25, MTILE = 2048, mapTiles = new Map();
let mapRedrawAt = 0;
function mapTilesDirty(box) { for (const [k, t] of mapTiles) if (t.x < box.x + box.w + 200 && t.x + MTILE > box.x - 200 && t.y < box.y + box.h + 200 && t.y + MTILE > box.y - 200) t.stale = true; }
const LOT_MAP = { parking: '#4a5255', plaza: '#a3a99b', scrap: '#8c8670', vacant: '#94866a', yard: '#8f8e6c', garden: '#7a9a58', drive: '#9a9890', forecourt: '#3f4649', court: '#4a6a8a', playground: '#8a6a4a', allotment: '#6a7a48', pitch: '#6f9a4a', cemetery: '#6a8a5a', containers: '#8a8676', storage: '#4f5558', depot: '#8a8c86', site: '#8a7556', lumber: '#8f8a7c', tankfarm: '#8f8a7c', trailers: '#958c78', green: '#74a050', orchard: '#6f8f48', pen: '#6f5a40', farmyard: '#9a8f78' };
const FIELD_MAP = { wheat: '#b9a865', corn: '#7f8f47', furrow: '#7b6650', hay: '#a8a466', green: '#6f9152' };
function renderMapTile(tx, ty) {
  const x0 = tx * MTILE, y0 = ty * MTILE, cv = document.createElement('canvas'); cv.width = cv.height = MTILE * MAP_SCALE;
  const g = cv.getContext('2d'), hit = (x, y, w, h) => x < x0 + MTILE && x + w > x0 && y < y0 + MTILE && y + h > y0;
  g.setTransform(MAP_SCALE, 0, 0, MAP_SCALE, -x0 * MAP_SCALE, -y0 * MAP_SCALE);
  const tileRivers = W.riversNear({ x: x0, y: y0, w: MTILE, h: MTILE }, 200), wet = tileRivers.length > 0 || W.lakesNear({ x: x0, y: y0, w: MTILE, h: MTILE }, 0).length > 0;
  for (let x = x0; x < x0 + MTILE; x += 64) for (let y = y0; y < y0 + MTILE; y += 64) { const k = clamp(terrainHeight(x + 32, y + 32) / 300, 0, 1), wa = wet ? W.waterAt(x + 32, y + 32) : null; g.fillStyle = wa ? (wa.kind === 'playa' ? '#d6cbb0' : '#5d8ea3') : `rgb(${100 + k * 55 | 0},${128 + k * 32 | 0},${96 + k * 18 | 0})`; g.fillRect(x, y, 65, 65); }
  g.strokeStyle = '#5d8ea3'; g.lineJoin = g.lineCap = 'round';
  for (const Rv of tileRivers) { for (let i = 0; i < Rv.pts.length - 1; i++) { g.lineWidth = Math.max(40, Rv.w[i]); g.beginPath(); g.moveTo(Rv.pts[i].x, Rv.pts[i].y); g.lineTo(Rv.pts[i + 1].x, Rv.pts[i + 1].y); g.stroke(); } }
  for (const L of W.LOTS) if (L.k === 'field' && hit(L.x, L.y, L.w, L.h)) { g.fillStyle = FIELD_MAP[L.crop] || '#6f9152'; g.fillRect(L.x, L.y, L.w, L.h); }
  for (const L of W.layouts().values()) {
    g.fillStyle = 'rgba(128,175,117,.95)'; for (const p of L.parks) if (hit(p.x, p.y, p.w, p.h)) g.fillRect(p.x, p.y, p.w, p.h);
    if (L.civic.w > 0) { g.fillStyle = '#a7ad9f'; g.fillRect(L.civic.x, L.civic.y, L.civic.w, L.civic.h); }
    if (L.airport.w > 0) { g.fillStyle = '#8b9692'; g.fillRect(L.airport.x, L.airport.y, L.airport.w, L.airport.h); g.fillStyle = '#303a3e'; for (const r of L.RUNWAYS) g.fillRect(r.x, r.y, r.w, r.h); }
    if (L.yard.w > 0) { g.fillStyle = 'rgba(150,140,110,.55)'; g.fillRect(L.yard.x, L.yard.y, L.yard.w, L.yard.h); }
  }
  g.lineCap = 'round'; g.lineJoin = 'round';
  const roads = roadPaths.filter(r => { if (!r) return false; if (!r.bb) { const xs = r.pts.map(p => p.x), ys = r.pts.map(p => p.y); r.bb = { x: Math.min(...xs) - 70, y: Math.min(...ys) - 70 }; r.bb.w = Math.max(...xs) + 70 - r.bb.x; r.bb.h = Math.max(...ys) + 70 - r.bb.y; } return hit(r.bb.x, r.bb.y, r.bb.w, r.bb.h); });
  for (const r of roads) { g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.strokeStyle = r.kind === 'highway' || r.ist ? '#4a4f52' : '#3f474a'; g.lineWidth = r.width; g.stroke(); }
  for (const r of roads) { g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.strokeStyle = r.ist || r.ramp ? 'rgba(90,150,230,.75)' : r.kind === 'highway' ? 'rgba(240,200,110,.55)' : 'rgba(225,221,196,.35)'; g.lineWidth = r.ist ? 16 : r.kind === 'highway' ? 9 : 5; g.stroke(); }
  g.strokeStyle = 'rgba(176,148,100,.9)'; for (const L of W.LANES) { if (!L.pts.some(p => hit(p.x - 300, p.y - 300, 600, 600))) continue; g.beginPath(); L.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.lineWidth = L.wid * 1.4; g.stroke(); }
  for (const L of W.LOTS) if (LOT_MAP[L.k] && hit(L.x, L.y, L.w, L.h)) { g.fillStyle = LOT_MAP[L.k]; g.fillRect(L.x, L.y, L.w, L.h); }
  for (const b of buildings) if (hit(b.x, b.y, b.w, b.h)) { g.fillStyle = b.deck ? '#5b6266' : b.mall ? 'rgba(60,52,44,.85)' : b.barn ? 'rgba(110,52,40,.85)' : 'rgba(30,43,47,.72)'; g.fillRect(b.x, b.y, b.w, b.h); }
  for (const m of MECHANICS) if (hit(m.cx - 60, m.cy - 60, 120, 120)) { g.fillStyle = '#2f9e62'; g.fillRect(m.cx - 55, m.cy - 55, 110, 110); g.fillStyle = '#fff'; g.fillRect(m.cx - 36, m.cy - 10, 72, 20); g.fillRect(m.cx - 10, m.cy - 36, 20, 72); }
  return { x: x0, y: y0, cv, used: frameNo };
}
function drawMapTiles(t, R) {
  let made = 0;
  for (let tx = Math.floor((t.x - R) / MTILE); tx <= Math.floor((t.x + R) / MTILE); tx++) for (let ty = Math.floor((t.y - R) / MTILE); ty <= Math.floor((t.y + R) / MTILE); ty++) {
    const k = W.hkey(tx, ty); let T0 = mapTiles.get(k);
    if (!T0) { if (made++ > 0) continue; T0 = renderMapTile(tx, ty); mapTiles.set(k, T0); }
    // a tile the world changed under keeps showing until it's redrawn, one every 10 frames at most
    else if (T0.stale && !made && frameNo - mapRedrawAt > 10) { made++; mapRedrawAt = frameNo; T0 = renderMapTile(tx, ty); mapTiles.set(k, T0); }
    T0.used = frameNo; mctx.drawImage(T0.cv, T0.x, T0.y, MTILE, MTILE);
  }
  if (mapTiles.size > 30) for (const [k, T0] of mapTiles) if (frameNo - T0.used > 120) mapTiles.delete(k);
}
// the express lines on the map: a dark casing and the line's colour, the stations as white bars
// along their platforms, the trains as bright dashes
function drawMapRail(t, R) {
  const box = { x: t.x - R, y: t.y - R, w: 2 * R, h: 2 * R }, lines = W.railLinesNear(box, 0, true);
  if (!lines.length) return;
  mctx.lineCap = 'round'; mctx.lineJoin = 'round';
  for (const pass of [0, 1]) for (const L of lines) {
    mctx.strokeStyle = pass ? L.col : 'rgba(10,14,18,.85)'; mctx.lineWidth = pass ? 22 : 40;
    mctx.beginPath(); const P = L.pts;
    for (let k = 0; k < P.length; k += 5) k ? mctx.lineTo(P[k].x, P[k].y) : mctx.moveTo(P[k].x, P[k].y);
    mctx.lineTo(P[P.length - 1].x, P[P.length - 1].y); mctx.stroke();
  }
  const now = sigTime();
  mctx.fillStyle = '#ffffff';
  for (const L of lines) for (const tr of W.railTrains(L, now)) {
    const a = W.railPoint(L, tr.s + tr.dir * 760, tr.off), b = W.railPoint(L, tr.s - tr.dir * 760, tr.off);
    mctx.strokeStyle = '#ffffff'; mctx.lineWidth = 34; mctx.beginPath(); mctx.moveTo(a.x, a.y); mctx.lineTo(b.x, b.y); mctx.stroke();
  }
  for (const st of W.stationsNear(box, 0)) {
    const sw = W.stationWidth(st);
    mctx.fillStyle = 'rgba(10,14,18,.9)'; mctx.fillRect(st.x - W.RAIL.plat - 30, st.y - sw / 2 - 30, 2 * W.RAIL.plat + 60, sw + 60);
    mctx.fillStyle = '#f4f4ee'; mctx.fillRect(st.x - W.RAIL.plat, st.y - sw / 2, 2 * W.RAIL.plat, sw);
  }
}
// ============================================================================================
// THE MAP (N or Tab, or click the radar): zoom from the city and its neighbours down to a block.
// Far out it draws the world's plan straight from the generator (towns' street grids, highways,
// interstates, lanes, rail, water, airports), so it covers places not yet built; closer in, the
// radar's detailed tiles (lots, fields, parks) and then every building. Places of interest can be
// picked and a GPS route set: it is drawn on the map, on the radar and on the road ahead of you.
// ============================================================================================
const bigMapEl = $('bigMap'), bmc = $('bigMapCanvas'), bctx = bmc.getContext('2d');
const POI_KIND = {
  garage: { label: 'GARAGES', icon: 'G', col: '#3fbf7a' }, gas: { label: 'GAS', icon: 'F', col: '#e8a83a' },
  dealer: { label: 'CAR DEALERS', icon: '$', col: '#5a9be6' }, diner: { label: 'DINERS', icon: 'D', col: '#e06a52' },
  station: { label: 'STATIONS', icon: 'R', col: '#a77ee0' }, airport: { label: 'AIRPORTS', icon: 'A', col: '#9aa8ae' },
  relay: { label: 'OBJECTIVE', icon: '⚡', col: '#63dfe6' }, pin: { label: 'PIN', icon: '•', col: '#46d2ff' }, interceptor: { label: 'INTERCEPTOR', icon: '✦', col: '#38e8ff' }
};
const BM_MIN = .009, BM_MAX = .55;   // (out: the city and its neighbours, ~15 km across; in: a block or two)
let mapOpen = false, gps = null;
const bm = { x: 0, y: 0, s: .03, drag: null, sel: null, pois: [], poiAt: -9, cats: { garage: 1, gas: 1, dealer: 1, diner: 1, station: 1, airport: 1, relay: 1, interceptor: 1 }, listAt: -9, lakes: new Map() };
const placeName = (x, y) => W.townAt(x, y) || W.regionName(x, y) || '';
function gatherPois() {
  const o = viewVeh() || me, out = [], seen = new Set(), R = 60000, box = { x: o.x - R, y: o.y - R, w: 2 * R, h: 2 * R };
  const add = (kind, name, x, y) => { const k = kind + Math.round(x / 200) + ',' + Math.round(y / 200); if (seen.has(k)) return; seen.add(k); out.push({ kind, name, x, y, d: Math.hypot(x - o.x, y - o.y) }); };
  for (const m of MECHANICS) add('garage', m.name || 'Garage', m.cx, m.cy);
  for (const b of buildings) { if (b.gasShop) add('gas', 'Gas · ' + placeName(b.x, b.y), b.x + b.w / 2, b.y + b.h / 2); else if (b.model === 'diner') add('diner', 'Diner · ' + placeName(b.x, b.y), b.x + b.w / 2, b.y + b.h / 2); }
  for (const L of W.LOTS) if (L.dealer) add('dealer', 'Car dealer · ' + placeName(L.x, L.y), L.x + L.w / 2, L.y + L.h / 2);
  for (const st of W.stationsNear(box, 0)) add('station', `${st.name} station`, st.x, st.y);
  for (const S of W.settlementsNear(box, 0)) if (S.pads && S.pads.length) { const P = S.pads[0]; add('airport', `${S.name} airport`, P.x + P.w / 2, P.y + P.h / 2); }
  { const T = status.campaign && status.campaign.target; if (T) add('relay', status.campaign.title, T.x, T.y); }   // the current mission's objective
  for (const v of vehicles) if (v.type === 'interceptor' && !v.hidden) add('interceptor', 'Meridian Interceptor', v.x, v.y);   // (v20.2) the warp-drive test aircraft
  out.sort((a, b) => a.d - b.d);
  return out;
}
// a lake as a little picture of where waterAt says there is water (made once)
function lakeCanvas(L) {
  let cv = bm.lakes.get(L.key); if (cv) return cv;
  const n = 48, R = L.R * 1.15; cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d');
  g.fillStyle = '#5d8ea3';
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = L.x - R + (i + .5) * 2 * R / n, y = L.y - R + (j + .5) * 2 * R / n, w = W.waterAt(x, y); if (w && w.kind !== 'river') g.fillRect(i, j, 1, 1); }
  if (bm.lakes.size > 200) bm.lakes.clear(); bm.lakes.set(L.key, cv); return cv;
}
function openBigMap() {
  if (mapOpen || !gameStarted) return;
  mapOpen = true; keys = Object.create(null); dragging = false;
  const o = viewVeh() || me; bm.x = o.x; bm.y = o.y; if (!bm.opened) { bm.s = .016; bm.opened = true; }
  bm.pois = gatherPois(); bm.poiAt = elapsed; bigMapEl.classList.remove('hidden');
  if (document.pointerLockElement) document.exitPointerLock?.();
  renderBmSide(true);
}
function closeBigMap() { if (!mapOpen) return; mapOpen = false; bm.drag = null; bigMapEl.classList.add('hidden'); }
function bmView() { const Wd = bmc.clientWidth || 1, Hd = bmc.clientHeight || 1; return { Wd, Hd, box: { x: bm.x - Wd / 2 / bm.s, y: bm.y - Hd / 2 / bm.s, w: Wd / bm.s, h: Hd / bm.s } }; }
const bmToWorld = (sx, sy) => { const { Wd, Hd } = bmView(); return { x: bm.x + (sx - Wd / 2) / bm.s, y: bm.y + (sy - Hd / 2) / bm.s }; };
const bmToScreen = (x, y) => { const { Wd, Hd } = bmView(); return { x: (x - bm.x) * bm.s + Wd / 2, y: (y - bm.y) * bm.s + Hd / 2 }; };
function bmZoom(f, sx, sy) {
  const { Wd, Hd } = bmView(); if (sx === undefined) { sx = Wd / 2; sy = Hd / 2; }
  const p = bmToWorld(sx, sy); bm.s = clamp(bm.s * f, BM_MIN, BM_MAX);
  bm.x = p.x - (sx - Wd / 2) / bm.s; bm.y = p.y - (sy - Hd / 2) / bm.s;
}
function bmStroke(g, pts, step = 1) { g.beginPath(); for (let k = 0; k < pts.length; k += step) k ? g.lineTo(pts[k].x, pts[k].y) : g.moveTo(pts[k].x, pts[k].y); const e = pts[pts.length - 1]; g.lineTo(e.x, e.y); g.stroke(); }
function drawBigMap() {
  const dpr = Math.min(2, devicePixelRatio || 1), { Wd, Hd, box } = bmView();
  if (bmc.width !== Math.round(Wd * dpr) || bmc.height !== Math.round(Hd * dpr)) { bmc.width = Math.round(Wd * dpr); bmc.height = Math.round(Hd * dpr); }
  const g = bctx, s = bm.s, px = 1 / s, wide = (w, minPx) => Math.max(w, minPx * px);
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#56704d'; g.fillRect(0, 0, Wd, Hd);
  g.save(); g.translate(Wd / 2, Hd / 2); g.scale(s, s); g.translate(-bm.x, -bm.y);
  g.lineCap = g.lineJoin = 'round';
  const sets = W.settlementsNear(box, 0);
  for (const S of sets) { g.fillStyle = 'rgba(196,188,160,.28)'; g.fillRect(S.core.x, S.core.y, S.core.w, S.core.h); }
  for (const L of W.lakesNear(box, 0)) if (!L.dry) g.drawImage(lakeCanvas(L), L.x - L.R * 1.15, L.y - L.R * 1.15, L.R * 2.3, L.R * 2.3);
  g.strokeStyle = '#5d8ea3';
  for (const Rv of W.riversNear(box, 0)) for (let i = 0; i < Rv.pts.length - 1; i += 2) { g.lineWidth = wide(Rv.w[i] || 60, 1.5); g.beginPath(); g.moveTo(Rv.pts[i].x, Rv.pts[i].y); const q = Rv.pts[Math.min(Rv.pts.length - 1, i + 2)]; g.lineTo(q.x, q.y); g.stroke(); }
  for (const S of sets) for (const P of S.pads || []) { g.fillStyle = '#8b9692'; g.fillRect(P.x, P.y, P.w, P.h); }
  // the plan: towns' streets, lanes, highways, interstates and their ramps
  g.strokeStyle = '#3f474a';
  for (const S of sets) for (const st of S.streets) { g.lineWidth = wide(st.width, st.kind === 'local' ? .8 : 1.4); bmStroke(g, st.pts); }
  const hws = W.highwaysNear(box, 0, true);
  for (const H of hws) if (H.lane) { g.strokeStyle = 'rgba(176,148,100,.95)'; g.lineWidth = wide(H.width, 1); bmStroke(g, H.pts, 3); }
  for (const H of hws) if (!H.lane && !H.ist && !H.ramp) { g.strokeStyle = '#1d2326'; g.lineWidth = wide(H.width + 30, 3.4); bmStroke(g, H.pts, 3); g.strokeStyle = H.kind === 'highway' ? '#e3b45c' : '#d8c79a'; g.lineWidth = wide(H.width, 2); bmStroke(g, H.pts, 3); }
  for (const H of hws) if (H.ramp) { g.strokeStyle = '#6fa3e6'; g.lineWidth = wide(H.width, 1.2); bmStroke(g, H.pts, 2); }
  for (const H of hws) if (H.ist) {
    g.strokeStyle = '#13202c'; g.lineWidth = wide(2 * W.IST.half + 40, 5); bmStroke(g, H.pts, 4);
    if (s < .1) { g.strokeStyle = '#4f8fd9'; g.lineWidth = wide(2 * W.IST.half, 3); bmStroke(g, H.pts, 4); }
    else for (const side of [1, -1]) { g.strokeStyle = '#4f8fd9'; g.lineWidth = wide(W.IST.cw, 2); bmStroke(g, W.istCarriage(H, side), 4); }
  }
  // closer in, where the world is built: the radar's tiles over the plan (they're opaque, and show the real roads, lots and fields)
  if (s >= .12) {
    let made = 0;
    for (let tx = Math.floor(box.x / MTILE); tx <= Math.floor((box.x + box.w) / MTILE); tx++) for (let ty = Math.floor(box.y / MTILE); ty <= Math.floor((box.y + box.h) / MTILE); ty++) {
      const x0 = tx * MTILE, y0 = ty * MTILE; if (!buildings.some(b => b.x < x0 + MTILE && b.x + b.w > x0 && b.y < y0 + MTILE && b.y + b.h > y0)) continue;
      const k = W.hkey(tx, ty); let T0 = mapTiles.get(k);
      if (!T0 || T0.stale) { if (made++ > 1) continue; T0 = renderMapTile(tx, ty); mapTiles.set(k, T0); }
      T0.used = frameNo; g.drawImage(T0.cv, T0.x, T0.y, MTILE, MTILE);
    }
  }
  for (const L of W.railLinesNear(box, 0, true)) { g.strokeStyle = 'rgba(10,14,18,.85)'; g.lineWidth = wide(60, 3.5); bmStroke(g, L.pts, 5); g.strokeStyle = L.col; g.lineWidth = wide(30, 2); bmStroke(g, L.pts, 5); }
  // close in: every building, crisp
  if (s >= .3) for (const b of buildings) { if (b.x > box.x + box.w || b.x + b.w < box.x || b.y > box.y + box.h || b.y + b.h < box.y || b.turbine) continue; g.fillStyle = b.deck ? '#5b6266' : b.barn ? '#6e3428' : '#26353a'; g.fillRect(b.x, b.y, b.w, b.h); }
  // the route
  if (gps && gps.pts) { g.strokeStyle = 'rgba(8,20,30,.9)'; g.lineWidth = wide(60, 7); bmStroke(g, gps.pts); g.strokeStyle = '#46d2ff'; g.lineWidth = wide(34, 4); bmStroke(g, gps.pts); }
  else if (gps) { const o = viewVeh() || me; g.setLineDash([12 * px, 9 * px]); g.strokeStyle = '#46d2ff'; g.lineWidth = 3 * px; g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(gps.x, gps.y); g.stroke(); g.setLineDash([]); }
  g.restore();
  // labels and markers, in screen space
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (s < .25) for (const S of sets) { const p = bmToScreen(S.cx, S.cy); if (p.x < -100 || p.x > Wd + 100 || p.y < -20 || p.y > Hd + 20) continue; const big = S.kind === 'city' || S.metro; g.font = `900 ${big ? 13 : 11}px system-ui,sans-serif`; g.lineWidth = 4; g.strokeStyle = 'rgba(12,18,22,.85)'; g.strokeText(S.name, p.x, p.y); g.fillStyle = big ? '#ffffff' : '#e8eee8'; g.fillText(S.name, p.x, p.y); }
  if (s < .14) for (const H of hws) if (H.ist) { const m = H.pts[Math.floor(H.pts.length / 2)], p = bmToScreen(m.x, m.y); if (p.x < 0 || p.x > Wd || p.y < 0 || p.y > Hd) continue; g.fillStyle = '#1f4e9a'; g.strokeStyle = '#f4f4ee'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(p.x - 17, p.y - 9, 34, 18, 5); g.fill(); g.stroke(); g.fillStyle = '#c3241d'; g.fillRect(p.x - 16, p.y - 8, 32, 4); g.fillStyle = '#fff'; g.font = '900 10px system-ui,sans-serif'; g.fillText(H.name.slice(2), p.x, p.y + 2); }
  for (const P of bm.pois) {
    if (!bm.cats[P.kind] && P !== bm.sel) continue;
    const p = bmToScreen(P.x, P.y); if (p.x < -12 || p.x > Wd + 12 || p.y < -12 || p.y > Hd + 12) continue;
    const K = POI_KIND[P.kind], r = P === bm.sel ? 12 : 9;
    g.fillStyle = 'rgba(8,14,18,.85)'; g.beginPath(); g.arc(p.x, p.y, r + 2.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = K.col; g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0b141c'; g.font = `900 ${r + 1}px system-ui,sans-serif`; g.fillText(K.icon, p.x, p.y + 1);
    if (P === bm.sel || s >= .45) { g.font = '800 11px system-ui,sans-serif'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(8,14,18,.9)'; g.strokeText(P.name, p.x, p.y - r - 10); g.fillStyle = '#fff'; g.fillText(P.name, p.x, p.y - r - 10); }
  }
  if (gps) { const p = bmToScreen(gps.x, gps.y); g.fillStyle = '#46d2ff'; g.strokeStyle = '#08141e'; g.lineWidth = 3; g.beginPath(); g.moveTo(p.x, p.y); g.arc(p.x, p.y - 17, 8, Math.PI * .75, Math.PI * 2.25); g.closePath(); g.fill(); g.stroke(); }
  for (const p of remotePlayers.values()) { if (p.here) continue; const q = bmToScreen(p.x, p.y); g.fillStyle = roster.get(p.id)?.color || '#55d7d6'; g.beginPath(); g.arc(q.x, q.y, 5, 0, Math.PI * 2); g.fill(); }
  { const o = viewVeh() || me, q = bmToScreen(o.x, o.y), a = currentVehicle ? currentVehicle.a : footLookYaw; g.save(); g.translate(q.x, q.y); g.rotate(a); g.fillStyle = '#fff'; g.strokeStyle = '#0b141c'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(11, 0); g.lineTo(-7, 7); g.lineTo(-3, 0); g.lineTo(-7, -7); g.closePath(); g.fill(); g.stroke(); g.restore(); }
  // scale bar
  { const want = 120 / s, mag = 10 ** Math.floor(Math.log10(want)), u = [1, 2, 5, 10].map(k => k * mag).filter(v => v <= want).pop() || mag, w = u * s, x0 = 70, y0 = Hd - 26; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0 - 5); g.lineTo(x0, y0); g.lineTo(x0 + w, y0); g.lineTo(x0 + w, y0 - 5); g.stroke(); g.fillStyle = '#fff'; g.font = '800 10px system-ui,sans-serif'; g.textAlign = 'left'; g.fillText(u >= 10000 ? `${u / 10000} km` : `${u / 10} m`, x0 + w + 8, y0 - 3); }
  if (padPrompts()) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(Wd / 2 - 12, Hd / 2); g.lineTo(Wd / 2 - 4, Hd / 2); g.moveTo(Wd / 2 + 4, Hd / 2); g.lineTo(Wd / 2 + 12, Hd / 2); g.moveTo(Wd / 2, Hd / 2 - 12); g.lineTo(Wd / 2, Hd / 2 - 4); g.moveTo(Wd / 2, Hd / 2 + 4); g.lineTo(Wd / 2, Hd / 2 + 12); g.stroke(); }   // (v21.34) the pad's crosshair: A routes here
  $('bmPlace').textContent = placeName(bm.x, bm.y).toUpperCase();
}
function poiAtScreen(sx, sy) { let best = null, bd = 15; for (const P of bm.pois) { if (!bm.cats[P.kind] && P !== bm.sel) continue; const p = bmToScreen(P.x, P.y), d = Math.hypot(p.x - sx, p.y - sy); if (d < bd) { bd = d; best = P; } } return best; }
const fmtDist = d => d >= 10000 ? `${(d / 10000).toFixed(d >= 100000 ? 0 : 1)} km` : `${Math.round(d / 10 / 10) * 10} m`;
function renderBmSide(full) {
  const o = viewVeh() || me;
  if (full) $('bmCats').innerHTML = Object.entries(POI_KIND).filter(([k]) => k !== 'pin').map(([k, K]) => `<button data-cat="${k}" class="${bm.cats[k] ? 'on' : ''}" style="--c:${K.col}">${K.label}</button>`).join('');
  const P = bm.sel;
  $('bmSel').innerHTML = P ? `<b>${esc(P.name)}</b><small>${POI_KIND[P.kind].label} · ${fmtDist(Math.hypot(P.x - o.x, P.y - o.y))} away</small><div class="row"><button data-act="route">${gps && gps.x === P.x && gps.y === P.y ? 'ROUTE SET' : 'SET GPS ROUTE'}</button><button class="alt" data-act="centre">CENTRE</button>${gps ? '<button class="alt" data-act="clear">CLEAR GPS</button>' : ''}</div>`
    : gps ? `<b>${esc(gps.name)}</b><small>GPS · ${fmtDist(gps.left ?? 0)} to go</small><div class="row"><button class="alt" data-act="clear">CLEAR GPS</button></div>` : '';
  const list = bm.pois.filter(q => bm.cats[q.kind]).slice(0, 80);
  $('bmList').innerHTML = list.map((q, i) => `<div data-i="${bm.pois.indexOf(q)}" class="${q === bm.sel ? 'sel' : ''}"><i style="background:${POI_KIND[q.kind].col}">${POI_KIND[q.kind].icon}</i><span>${esc(q.name)}</span><em>${fmtDist(Math.hypot(q.x - o.x, q.y - o.y))}</em></div>`).join('') || '<div><span>Nothing of these kinds nearby yet: places fill in as the city is built round you.</span></div>';
}
$('bmCats').addEventListener('click', e => { const k = e.target.dataset?.cat; if (!k) return; bm.cats[k] = bm.cats[k] ? 0 : 1; renderBmSide(true); });
$('bmList').addEventListener('click', e => { const el = e.target.closest('[data-i]'); if (!el) return; const P = bm.pois[+el.dataset.i]; if (!P) return; bm.sel = P; bm.x = P.x; bm.y = P.y; if (bm.s < .08) bm.s = .08; renderBmSide(); });
$('bmSel').addEventListener('click', e => { const a = e.target.dataset?.act; if (!a) return; if (a === 'route' && bm.sel) setGps(bm.sel); else if (a === 'centre' && bm.sel) { bm.x = bm.sel.x; bm.y = bm.sel.y; } else if (a === 'clear') clearGps(); renderBmSide(); });
$('bmIn').onclick = () => bmZoom(1.6); $('bmOut').onclick = () => bmZoom(1 / 1.6); $('bmMe').onclick = () => { const o = viewVeh() || me; bm.x = o.x; bm.y = o.y; };
$('bmClose').onclick = closeBigMap;
mini.addEventListener('click', () => { if (gameStarted && !paused && !menuOpen) openBigMap(); });
bmc.addEventListener('wheel', e => { e.preventDefault(); bmZoom(Math.exp(-e.deltaY * .0016), e.offsetX, e.offsetY); }, { passive: false });
canvas.addEventListener('wheel', e => { if (!me || !me.inside) return; e.preventDefault(); ISO.zoom = clamp(ISO.zoom * Math.exp(-e.deltaY * .0012), .6, 1.8); }, { passive: false });   // (v20.0) zoom the view inside
bmc.addEventListener('mousedown', e => { if (e.button !== 0) return; bm.drag = { sx: e.clientX, sy: e.clientY, x: bm.x, y: bm.y, moved: false }; bmc.classList.add('drag'); });
addEventListener('mousemove', e => { const D = bm.drag; if (!D) return; const dx = e.clientX - D.sx, dy = e.clientY - D.sy; if (Math.abs(dx) + Math.abs(dy) > 4) D.moved = true; bm.x = D.x - dx / bm.s; bm.y = D.y - dy / bm.s; });
addEventListener('mouseup', e => { const D = bm.drag; if (!D) return; bm.drag = null; bmc.classList.remove('drag'); if (!D.moved && mapOpen) { const r = bmc.getBoundingClientRect(); bm.sel = poiAtScreen(e.clientX - r.left, e.clientY - r.top); renderBmSide(); } });
bmc.addEventListener('dblclick', e => { const P = poiAtScreen(e.offsetX, e.offsetY); if (P) { bm.sel = P; setGps(P); renderBmSide(); } });
bmc.addEventListener('contextmenu', e => { e.preventDefault(); const p = bmToWorld(e.offsetX, e.offsetY), P = { kind: 'pin', name: 'Pin · ' + placeName(p.x, p.y), x: p.x, y: p.y }; bm.sel = P; setGps(P); renderBmSide(); });
// ---- GPS: a route over the road network from wherever you are, kept fresh as you drive
function setGps(P) { gps = { name: P.name, kind: P.kind, x: P.x, y: P.y, pts: null, at: -9, left: 0 }; gpsRoute(); $('gpsBar').classList.remove('hidden'); toast(`GPS set: ${P.name}.`); }
function clearGps() { gps = null; $('gpsBar').classList.add('hidden'); }
function gpsRoute() {
  const o = viewVeh() || me; gps.at = elapsed;
  const a = W.nearestRoadSample(o.x, o.y, 900), b = W.nearestRoadSample(gps.x, gps.y, 1800);
  const r = a && b ? W.findRoute(a.ri, a.s, b.ri, b.s) : null;
  if (!r) { gps.pts = null; return; }   // not built out there yet: a straight line until it is
  const pts = [{ x: o.x, y: o.y }];
  for (const sg of r.segs) { const R = roadPaths[sg.ri]; if (!R) continue; const n = Math.max(1, Math.ceil(Math.abs(sg.s1 - sg.s0) / 40)); for (let k = 0; k <= n; k++) { const p = W.sampleRoad(R, sg.s0 + (sg.s1 - sg.s0) * k / n); pts.push({ x: p.x, y: p.y, ri: sg.ri }); } }
  pts.push({ x: gps.x, y: gps.y }); gps.pts = pts;
}
function gpsTick() {
  if (!gps) return;
  const o = viewVeh() || me, dT = Math.hypot(gps.x - o.x, gps.y - o.y);
  if (dT < 140) { toast(`You've arrived: ${gps.name}.`); clearGps(); return; }
  let off = Infinity, k0 = 0;
  if (gps.pts) for (let k = 0; k < gps.pts.length; k += 2) { const d = Math.hypot(gps.pts[k].x - o.x, gps.pts[k].y - o.y); if (d < off) { off = d; k0 = k; } }
  if (elapsed - gps.at > (gps.pts ? 2.5 : 1.2) || off > 260) gpsRoute();
  let left = 0; if (gps.pts) { for (let k = k0; k < gps.pts.length - 1; k++) left += Math.hypot(gps.pts[k + 1].x - gps.pts[k].x, gps.pts[k + 1].y - gps.pts[k].y); } else left = dT;
  gps.left = left; gps.k0 = k0;
  $('gpsName').textContent = gps.name.toUpperCase(); $('gpsDist').textContent = fmtDist(left);
}
// the route on the road ahead of you: a dashed cyan line laid on the surface, the next 1.5 km
const GPS_COL = rgbaColor('rgba(70,210,255,.62)');
function drawGpsRibbon(c) {
  if (!gps || !gps.pts) return;
  const P = gps.pts, mul = shadeN(0, 0, 1); let run = 0, dash = 0;
  for (let k = gps.k0 || 0; k < P.length - 1 && run < 15000; k++) {
    const a = P[k], b = P[k + 1], L = Math.hypot(b.x - a.x, b.y - a.y); if (L < 1) continue; run += L;
    if (Math.hypot(a.x - c.x, a.y - c.y) > 2600) continue;
    const nx = -(b.y - a.y) / L * 4.5, ny = (b.x - a.x) / L * 4.5, R = roadPaths[a.ri], z = (x, y) => { const t = terrainHeight(x, y); if (R && R.ist) { const d = W.istDeckZ(x, y, R.dir); if (d !== null && d > t) return d + 3.8; } return t + 3.8; };
    for (let u = 0; u < L; u += 20) { if ((dash++ % 3) === 2) continue; const t0 = u / L, t1 = Math.min(1, (u + 20) / L), x0 = a.x + (b.x - a.x) * t0, y0 = a.y + (b.y - a.y) * t0, x1 = a.x + (b.x - a.x) * t1, y1 = a.y + (b.y - a.y) * t1;
      worldPolyT([{ x: x0 + nx, y: y0 + ny, z: z(x0, y0) }, { x: x1 + nx, y: y1 + ny, z: z(x1, y1) }, { x: x1 - nx, y: y1 - ny, z: z(x1, y1) }, { x: x0 - nx, y: y0 - ny, z: z(x0, y0) }], GPS_COL, mul, null, 6); }
  }
}
function drawMinimap() {
  const w = mini.width, h = mini.height, t = viewVeh() || me, yaw = currentVehicle ? currentVehicle.a : footLookYaw, S = .28, cx = w / 2, cy = h * .6, th = -Math.PI / 2 - yaw;
  mctx.save(); mctx.fillStyle = '#22302e'; mctx.fillRect(0, 0, w, h);
  mctx.translate(cx, cy); mctx.rotate(th); mctx.scale(S, S); mctx.translate(-t.x, -t.y);
  drawMapTiles(t, Math.hypot(w, h) / S * .6);
  drawMapRail(t, Math.hypot(w, h) / S * .6);
  if (gps && gps.pts) { mctx.strokeStyle = 'rgba(8,20,30,.85)'; mctx.lineWidth = 64; bmStroke(mctx, gps.pts); mctx.strokeStyle = '#46d2ff'; mctx.lineWidth = 36; bmStroke(mctx, gps.pts); }
  const flash = Math.sin(elapsed * 12) > 0;
  for (const v of vehicles) {
    if (v.hidden || v === currentVehicle || Math.abs(v.x - t.x) > 1100 || Math.abs(v.y - t.y) > 1100) continue;
    mctx.fillStyle = v.service ? '#ff9a1f' : 'rgba(235,240,235,.8)';
    const s = v.service ? 13 : 8; mctx.fillRect(v.x - s, v.y - s, s * 2, s * 2);
  }
  for (const p of remotePlayers.values()) {
    if (p.here) continue;
    const v = p.vehicleId !== null && p.vehicleId !== undefined ? vehicleById.get(p.vehicleId) : null, x = v && !v.hidden ? v.x : p.x, y = v && !v.hidden ? v.y : p.y;
    mctx.fillStyle = roster.get(p.id)?.color || '#55d7d6'; mctx.strokeStyle = '#0b141c'; mctx.lineWidth = 8;
    mctx.beginPath(); mctx.arc(x, y, 34, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
  }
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
// the GPU renderer's finishing pass: 'on' smooth edges + atmospheric softening and heat shimmer,
// 'aa' smooth edges only, 'off' neither
const POST_ORDER = ['on', 'aa', 'off'], POST_NAME = { on: 'FULL', aa: 'SMOOTH EDGES', off: 'SHARP' };
let postPref = store.get('pm.post.v16', 'on'), postDebug = 0;   // postDebug: __pm.postDebug, 2 shape factor, 3 depth (harness only) if (!POST_ORDER.includes(postPref)) postPref = 'on';
let gfxLost = false;
let GLR = null, glScale = 1, scaleLock = false;   // scaleLock: __pm.scaleLock, holds the render scale for comparisons
function setupRenderer() {
  GLR = null;
  try { GLR = createGLBackend(Object.values(T)); } catch (e) { console.warn('WebGL2 renderer unavailable', e); GLR = null; }
  if (!GLR) {   // (v21.3) there is no software fallback any more
    document.body.innerHTML = '<div style="position:fixed;inset:0;display:grid;place-items:center;background:#05060f;color:#19f3ff;font:14px/1.6 ui-monospace,monospace;text-align:center;padding:24px"><div><b style="letter-spacing:.2em">GRID OFFLINE // WEBGL2 REQUIRED</b><br><br>Port Meridian needs a browser with WebGL2 and hardware acceleration enabled.<br>Try a current Chrome, Edge, Firefox or Safari.</div></div>';
    throw new Error('WebGL2 is required');
  }
  GLR.setFacadeLayers(T.facadeBrick.glIndex, T.facadeTower.glIndex, T.facadeIndustrial.glIndex, T.facadeHouse.glIndex, [T.facadeBrickPlain.glIndex, T.facadeIndustrialPlain.glIndex, T.facadeHousePlain.glIndex]);
  GLR.setWallLayers(T.dStone.glIndex, T.dWood.glIndex, T.dMetal.glIndex);   // (v21.23) grain on near walls
  GLR.setGroundLayers(T.grass.glIndex, T.gravel.glIndex, [T.grass, T.gravel, T.rock, T.asphalt, T.concrete, T.slabs, T.tiles].reduce((m, t) => m | (1 << t.glIndex), 0),
    [[T.asphalt, T.dAsphalt], [T.concrete, T.dStone], [T.slabs, T.dStone], [T.tiles, T.dStone], [T.rock, T.dStone], [T.grass, T.dGrass], [T.gravel, T.dStone]].map(([l, d]) => [l.glIndex, d.glIndex]));   // (v21.13) near detail
  console.info('Port Meridian renderer:', GLR.renderer);
  modelsGPU(); peopleGPU();   // (loaded models go back up after a graphics reset)
  // The graphics driver can reset (a crash, a laptop changing GPU, a long sleep): everything on the GPU is
  // gone. Nothing is drawn until the browser gives graphics back, then a fresh renderer takes over.
  const cv = GLR.canvas;
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); gfxLost = true; console.warn('[gl] graphics context lost'); });
  cv.addEventListener('webglcontextrestored', () => { GROUND.lost(); farGPULost(); treeGPULost(); bldGPULost(); propGPULost(); farGroundReset(true); setupRenderer(); gfxLost = false; console.info('[gl] graphics context restored'); });
}
// ===========================================================================
// INTERIORS (v20.0; in 3D since v20.1): inside a building, an isometric cutaway. The rooms are
// drawn through the same renderer as the street, by a camera far off with a long lens (so it
// looks isometric: a fixed three-quarter view from above), and the people in them are the
// street's own figures. The walls between you and the camera are cut down to their footings so
// you always see yourself and the room you're in (the near outside walls always are), and tall
// furniture in front of you turns see-through. W walks up the screen.
// ===========================================================================
const ISO = { k: 3, zoom: 1, tx: 0, ty: 0, fade: 0, lastIn: null, fadeId: undefined, pieces: null, of: null };
const IN_H = 30, ISO_PITCH = -.56, ISO_DIST = 3000;
// The walls in short pieces (each cut down on its own, so the cut follows you round the room).
function isoPieces(I) {
  if (ISO.of === I) return ISO.pieces;
  const out = [];
  for (const w of I.walls) {
    const along = w.w >= w.h, len = along ? w.w : w.h, n = Math.max(1, Math.ceil(len / 10)), step = len / n;
    for (let i = 0; i < n; i++) out.push(along ? { x: w.x + i * step, y: w.y, w: step, h: w.h, side: w.side } : { x: w.x, y: w.y + i * step, w: w.w, h: step, side: w.side });
  }
  ISO.of = I; ISO.pieces = out; I._peds = null; return out;
}
// Is (x,y) in front of the player, close enough to hide them? (what gets cut down)
const isoCut = (x, y, px, py) => { const dk = (x + y) - (px + py), dd = (x - y) - (px - py); return dk > 3 && dk < 170 && Math.abs(dd) < 74; };
const hexA = (c, a) => { const n = parseInt(c.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const inBox = (x, y, w, h, z0, z1, col, top = null) => worldBox({ x: x + w / 2, y: y + h / 2 }, 0, w, h, z0, z1, col, top);
const FLOOR_TEX = () => ({ plank: [T.planks, 64 / 26], carpet: [T.carpet, 64 / 40], tile: [T.floorTile, 64 / 32], check: [T.checker, 64 / 16], concrete: [T.concrete, 64 / 60], stone: [T.slabs, 64 / 40], dirt: [T.gravel, 64 / 40] });   // (texture density: 64 per tile, the tile this many units across)
function isoFlatPoly(pts, col, z, bias = 1) { worldPolyT(pts.map(p => ({ x: p[0], y: p[1], z })), col, shadeN(0, 0, 1), null, bias); }
function isoShadow(x, y, r = 5) { const pts = []; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r * .8]); } isoFlatPoly(pts, 'rgba(8,10,14,.26)', .25, 2); }
// the people of an interior as the street's figures: standing ones as pedestrians, seated ones as
// the seated hero figure (the one that sits in cars)
function isoPeople(I) {
  if (I._peds) return I._peds;
  return I._peds = I.people.map((p, i) => {
    const ri = (Math.round(p.x * 31 + p.y * 17) + i * 977) | 0, base = { role: p.role, x: p.x, y: p.y, a: p.a, a0: p.a, phase: 0, speed: 0, panic: 0, down: 0, ri, shirt: p.shirt, pants: p.pants, skin: p.skin, hair: p.hair };
    return p.sit ? { ...base, hero: true, sit: 1, shin: .25, reach: p.role === 'worker' ? .8 : .4, z: -3.9, scale: 1, build: 1 } : { ...base, z: 0 };   // seated: hips on the seat, hands at the desk (or in the lap)
  });
}
const isoAvatar = { hero: true };
function renderInterior(dt) {
  const I = me.inside.I, e0 = applyWeather(environment()), night = 1 - e0.day;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // the camera: far off on the diagonal behind you, looking down; its long lens keeps the scale
  const px = me.ix, py = me.iy;
  ISO.k = Math.max(2.8, Math.min(8, ch / 160)) * ISO.zoom;
  if (ISO.lastIn !== I) { ISO.tx = px; ISO.ty = py; }
  const kk = 1 - Math.exp(-dt * 8); ISO.tx += (px - ISO.tx) * kk; ISO.ty += (py - ISO.ty) * kk;
  const yaw = ISO_H, P = ISO_PITCH, cp = Math.cos(P), sp = Math.sin(P), cyw = Math.cos(yaw), syw = Math.sin(yaw);
  const c = { x: ISO.tx - cyw * cp * ISO_DIST, y: ISO.ty - syw * cp * ISO_DIST, z: 10 - sp * ISO_DIST, yaw, pitch: P, roll: 0, cos: cyw, sin: syw };
  activeCamera = c; frameFocal = ISO.k * ISO_DIST; frameCenter = ch * .54; fPC = cp; fPS = sp; frameHorizon = frameCenter + Math.tan(P) * frameFocal; frameBack = ISO_DIST * 2; frustumK = 10;
  // indoor light: from overhead, no fog, no sun shadows; a little warmer and dimmer at night
  const sl = [.3, .44, .85], sn = Math.hypot(...sl);
  const inK = localLightsOn ? LL.room.base : 1;   // (v21.26) the room is lit by its lamps, from a dimmer base
  env = { ...e0, sunDir: sl.map(v => v / sn), shadowK: 1, night: 0, dusk: 0, wet: 0, rain: 0, fogLin: 0, fog: [11, 13, 16], fogStart: 1e6, fogEnd: 2e6, light: [(1 - .05 * night) * inK, (1 - .09 * night) * inK, (1 - .15 * night) * inK] };
  ctx.fillStyle = '#0b0d10'; ctx.fillRect(0, 0, cw, ch);
  ensureDepthFrame(); setupFrameLighting();
  glFrame.post = { ...glFrame.post, shim: 0, blur: 0, shapeFar: 1e7, near: 1e7, far: 2e7 };
  GLR.setLayer(0);
  // floors, then the pools of light from the ceiling lamps
  const FT = FLOOR_TEX();
  for (const R of I.rooms) { const [tx, d] = FT[R.pattern] || [null, 1]; worldPolyT([{ x: R.x, y: R.y, z: 0 }, { x: R.x + R.w, y: R.y, z: 0 }, { x: R.x + R.w, y: R.y + R.h, z: 0 }, { x: R.x, y: R.y + R.h, z: 0 }], R.floor, shadeN(0, 0, 1), tx, 0, d, d); }
  // the step outside the door, and the way out marked on the floor
  // (v21.25: at every doorway; a, along the wall, o, out through it)
  for (const e of I.exits) {
    const Q = (a, o) => [e.x + e.ny * a + e.nx * o, e.y - e.nx * a + e.ny * o];
    isoFlatPoly([Q(-14, 2), Q(14, 2), Q(14, 16), Q(-14, 16)], '#8d908b', 0);
    emitLevel = 220; { const b = Math.sin(elapsed * 3) * .8 - 8; isoFlatPoly([Q(-5, b - 2), Q(0, b + 3), Q(5, b - 2), Q(5, b + 1), Q(0, b + 6), Q(-5, b + 1)], '#40be78', .35, 3); } emitLevel = 0;
  }
  for (const it of I.items) if (it.flat) isoFlatPoly([[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.h], [it.x, it.y + it.h]], it.c, .3, 2);
  // (v21.26) the ceiling lamps light the room (local lights); with them off, the pools are painted as before
  if (localLightsOn) { const out = LL_LIST, S = LL.room; out.length = 0;
    for (const L of I.lights) out.push({ x: L.x, y: L.y, z: IN_H - 2, reach: L.r * 1.7, fall: L.r * .5, r: ROOM_LIGHT[0] * S.k, g: ROOM_LIGHT[1] * S.k, b: ROOM_LIGHT[2] * S.k, cone: { dx: 0, dy: 0, dz: -1, cos: S.cos } });
    const G = buildLights(out, c, LL_OUT, { x: px, y: py }); if (G) { G.dbg = lightGridDbg; GLR.setLights(G); } }
  else { emitLevel = 200;
  for (const L of I.lights) { const pts = []; for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; pts.push([L.x + Math.cos(a) * L.r * .55, L.y + Math.sin(a) * L.r * .55]); } isoFlatPoly(pts, `rgba(255,228,176,${(.05 + night * .05).toFixed(3)})`, .45, 3); }
  emitLevel = 0; }
  // shadows under everyone
  const peds = isoPeople(I);
  for (const p of peds) if (!p.sit) isoShadow(p.x, p.y);
  for (const p of remotePlayers.values()) if (p.here) isoShadow(p.x, p.y);
  isoShadow(px, py);
  GLR.setLayer(1);
  // the walls (cut down where they'd hide you), their skirting, the windows and the doorways
  const wc = I.wallCol, skirt = shade(wc, .7);
  for (const b of isoPieces(I)) {
    const cut = b.side === 'front' || b.side === 'right' || isoCut(b.x + b.w / 2, b.y + b.h / 2, px, py), z1 = cut ? 4.5 : IN_H;
    inBox(b.x, b.y, b.w, b.h, 0, z1, wc, cut ? '#55585c' : '#2b2e32');
    inBox(b.x - .45, b.y - .45, b.w + .9, b.h + .9, 0, 2.2, skirt);
  }
  const sky = mix3([22, 30, 52], [150, 196, 222], e0.day), skyCol = rgbStr(sky), fr = '#e8e6e0';
  for (const w of I.windows) {
    const back = w.side === 'back', m = (w.a0 + w.a1) / 2; if (isoCut(back ? m : 2, back ? 2 : m, px, py)) continue;
    const f = IN.T / 2 + .05, len = w.a1 - w.a0;
    emitLevel = Math.round(80 + 140 * e0.day);
    if (back) fp([{ x: w.a0, y: f, z: 9 }, { x: w.a1, y: f, z: 9 }, { x: w.a1, y: f, z: 23 }, { x: w.a0, y: f, z: 23 }], skyCol, 1, 1);
    else fp([{ x: f, y: w.a0, z: 9 }, { x: f, y: w.a1, z: 9 }, { x: f, y: w.a1, z: 23 }, { x: f, y: w.a0, z: 23 }], skyCol, 1, 1);
    emitLevel = 0;
    const bar = (a0, a1, d, z0, z1) => back ? inBox(a0, f - .2, a1 - a0, d, z0, z1, fr) : inBox(f - .2, a0, d, a1 - a0, z0, z1, fr);
    bar(w.a0 - 1, w.a1 + 1, 2.2, 7.8, 9); bar(w.a0 - 1, w.a1 + 1, 1, 23, 24.2); bar(w.a0 - 1, w.a0, 1, 9, 23); bar(w.a1, w.a1 + 1, 1, 9, 23); bar(w.a0 + len / 2 - .4, w.a0 + len / 2 + .4, .9, 9, 23); bar(w.a0, w.a1, .9, 15.6, 16.3);
  }
  for (const d of I.doors || []) {
    const cut = isoCut(d.x, d.y, px, py), h = d.w / 2, top = cut ? 4.5 : 23.5, jc = '#d8d4c8';
    if (d.vert) { for (const s of [-1, 1]) inBox(d.x - 2.6, d.y + s * h - (s > 0 ? 1.2 : 0), 5.2, 1.2, 0, top, jc); if (!cut) inBox(d.x - 2.6, d.y - h, 5.2, d.w, 22.3, IN_H, wc); }
    else { for (const s of [-1, 1]) inBox(d.x + s * h - (s > 0 ? 1.2 : 0), d.y - 2.6, 1.2, 5.2, 0, top, jc); if (!cut) inBox(d.x - h, d.y - 2.6, d.w, 5.2, 22.3, IN_H, wc); }
    // the door itself, open against the wall
    const L = d.w - 3, hx = d.vert ? d.x + d.swing * 2.4 : d.x + d.hinge * (h - 1.2), hy = d.vert ? d.y + d.hinge * (h - 1.2) : d.y + d.swing * 2.4;
    if (isoCut(hx, hy, px, py)) continue;
    if (d.vert) inBox(d.swing > 0 ? hx : hx - L, hy - .5, L, 1, .3, 21, '#a07a50'); else inBox(hx - .5, d.swing > 0 ? hy : hy - L, 1, L, .3, 21, '#a07a50');
  }
  // furniture: see-through when it stands tall in front of you; things on a cut-down wall are gone with it
  for (const it of I.items) {
    if (it.flat) continue;
    const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
    if (it.onWall && isoCut(cx, cy, px, py)) continue;
    const front = it.z1 > 17 && !it.onWall && (cx + cy) - (px + py) > 2 && (cx + cy) - (px + py) < 70 && Math.abs((cx - cy) - (px - py)) < 34;
    const col = it.glow || it.c, c2 = front ? hexA(col, .3) : col;
    if (it.glow) emitLevel = 210;
    if (it.shape === 'pot') prismW({ x: cx, y: cy, z: it.z0 }, { x: cx, y: cy, z: it.z1 }, Math.min(it.w, it.h) / 2, Math.min(it.w, it.h) / 2 * .9, 10, [1, 0, 0], c2, null, 0, true);
    else if (it.shape === 'leaf') ellipsoidW({ x: cx, y: cy, z: (it.z0 + it.z1) / 2 }, [1, 0, 0], [0, 1, 0], it.w / 2, it.h / 2, (it.z1 - it.z0) / 2, 8, 5, c2);
    else inBox(it.x, it.y, it.w, it.h, it.z0, it.z1, c2);
    emitLevel = 0;
  }
  // the people: the street's figures
  for (const p of peds) { p.a = p.a0 + (p.sit ? 0 : Math.sin(elapsed * .5 + p.ri) * .3); drawPerson(p, 2); }
  for (const p of remotePlayers.values()) if (p.here) drawPerson({ ...p, z: 0, hero: true }, 2);
  { const sp2 = Math.hypot(me.ivx || 0, me.ivy || 0); isoAvatar.phase = (isoAvatar.phase || 0) + dt * strideRate(sp2);
    Object.assign(isoAvatar, localAvatar, { x: px, y: py, z: 0, a: me.ia ?? -Math.PI / 2, speed: sp2, phase: isoAvatar.phase, sit: 0 }); drawPerson(isoAvatar, 2); }
  finishDepthFrame(env);
  // over the picture: the till marker, names, and the edges darkened
  if (I.till) { const q = proj3(I.till.x, I.till.y - 16, 30 + Math.sin(elapsed * 4) * 1.2), s = ISO.k; ctx.globalAlpha = W.atTill(I, px, py) ? 1 : .55; ctx.fillStyle = '#ffd24a';
    ctx.beginPath(); ctx.moveTo(q.x, q.y - 3 * s); ctx.lineTo(q.x + 2 * s, q.y); ctx.lineTo(q.x, q.y + 3 * s); ctx.lineTo(q.x - 2 * s, q.y); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1; }
  ctx.font = `800 ${Math.round(Math.max(10, ISO.k * 3.2))}px ui-sans-serif,system-ui`; ctx.textAlign = 'center';
  for (const p of remotePlayers.values()) if (p.here) { const q = proj3(p.x, p.y, 23); ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillText(p.name, q.x + 1, q.y + 1); ctx.fillStyle = roster.get(p.id)?.color || '#55d7d6'; ctx.fillText(p.name, q.x, q.y); }
  { const g = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * .35, cw / 2, ch / 2, Math.max(cw, ch) * .75); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(4,6,10,${(.42 + night * .2).toFixed(2)})`); ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch); }
  env = e0; ISO.lastIn = I;
  gpsTick(); drawMinimap();
  if (mapOpen) drawBigMap();
}
// a quick fade through black going in or out
function drawFade(dt) {
  const id = me && me.inside ? me.inside.id : null;
  if (id !== ISO.fadeId) { if (ISO.fadeId !== undefined) ISO.fade = 1; ISO.fadeId = id; if (!id) ISO.lastIn = null; }
  if (ISO.fade > 0) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = `rgba(0,0,0,${Math.min(1, ISO.fade * 1.4).toFixed(3)})`; ctx.fillRect(0, 0, cw, ch); ISO.fade = Math.max(0, ISO.fade - dt / .45); }
}
function render(dt) {
  if (gfxLost) return;
  if (me && me.inside && me.inside.I) { renderInterior(dt); drawFade(dt); return; }
  env = applyWeather(environment());
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const c = cameraState(); activeCamera = c; setFarReach(c);
  frameFocal = Math.min(cw, ch) * 1.08 * fovScale; frameCenter = ch * .405;
  { const P = clamp(c.pitch, -1.53, 1.53); fPC = Math.cos(P); fPS = Math.sin(P); frameHorizon = frameCenter + Math.tan(P) * frameFocal;
    // pitched steeply the view takes in ground beside and behind the camera too: widen the culling
    frameBack = Math.abs(fPS) > .35 ? (Math.abs(fPS) - .35) * 2.2 * (Math.max(0, c.z - terrainHeight(c.x, c.y)) + 300) : 0;
    frustumK = (cw * .5 / frameFocal) * 1.12 / Math.max(.3, fPC) + .08; }
  ensureDepthFrame(); setupFrameLighting(); shadowSetup(c);
  if (cb.on && cb.view) { const V = cb.view; glFrame.combat = { cut: V.z + 30 - c.z, top: V.z + 60 - c.z, gx: V.ox - c.x, gy: V.oy - c.y, cell: CB_CELL, n: V.n }; } else glFrame.combat = null;
  const rolled = Math.abs(c.roll) > .002;
  if (rolled) { ctx.save(); ctx.translate(cw / 2, ch / 2); ctx.rotate(c.roll * .8); const sc = 1 + Math.abs(c.roll) * .9; ctx.scale(sc, sc); ctx.translate(-cw / 2, -ch / 2); }
  if (cb.on) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cw, ch); } else drawSky(c);
  GLR.setLayer(0);
  let rt = performance.now();
  farGroundFrame(); drawFarTerrain(c); drawTerrain(c); drawFarRoads(c); drawWater(c); propFrame(c); drawSurfaces(c); drawAirportGround(c); drawRoads(c); drawStreetGround(c); drawSkids(c); drawBuildingShadows(c);
  GLR.setLayer(1);
  let rt1 = performance.now(); perfParts.ground = rt1 - rt; rt = rt1;
  STACKS_DRAWN.length = 0; FAR_STACKS.length = 0;
  { const t0 = performance.now(); drawFarTowns(c); drawFarTurbines(c); drawRail(c); drawIstBridges(c); drawGpsRibbon(c); farMs += (performance.now() - t0 - farMs) * .1; } drawAirportLights(c);
  rt1 = performance.now(); perfParts.far = rt1 - rt; rt = rt1;
  drawObjects(c);
  drawTranslucent(c);
  rt1 = performance.now(); perfParts.objects = rt1 - rt; rt = rt1;
  finishDepthFrame(env);
  { const t0 = performance.now(); drawCityGlow(c); glowMs += (performance.now() - t0 - glowMs) * .1; }
  rt1 = performance.now(); perfParts.finish = rt1 - rt;
  drawRain(c);
  if (rolled) ctx.restore();
  if (cb.on) drawCombatLabels(); else { drawMechanicLabels(c); drawTargetMarker(c); } drawFirstPersonOverlay(c); drawNameTags(c); drawSpeedFx(); drawCountdown(dt); gpsTick(); drawMinimap();
  if (mapOpen) { if (elapsed - bm.poiAt > 2) { const S0 = bm.sel; bm.pois = gatherPois(); bm.poiAt = elapsed; if (S0 && S0.kind !== 'pin') bm.sel = bm.pois.find(q => q.kind === S0.kind && Math.abs(q.x - S0.x) < 1 && Math.abs(q.y - S0.y) < 1) || S0; renderBmSide(); } drawBigMap(); }
  drawFade(dt);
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
function objectiveHTML() {
  const s = status, q = viewVeh() || me, m = (x, y) => Math.round(Math.hypot(x - q.x, y - q.y) * WORLD_TO_METERS);
  if (s.rail) { const R = s.rail, t = sigTime(), rc = railNow();
    if (R.phase === 'ticket') return R.board ? `<b>PLATFORM ${R.plat}</b>&nbsp;&nbsp; Your train to ${esc(R.toName)} is here · <b>E: board</b> · leaves in ${mmss(R.dep - t)}`
      : `<b>TICKET · ${esc(R.toName)}</b>&nbsp;&nbsp; Platform ${R.plat} · ${R.standing ? `train in, leaves in ${mmss(R.dep - t)}` : `train in ${mmss(Math.max(0, R.arrives - t))}, leaves in ${mmss(R.dep - t)}`} · J: ticket menu`;
    if (R.phase === 'aboard') return `<b>${esc(R.name)}</b>&nbsp;&nbsp; To ${esc(R.toName)} · doors close in ${mmss(R.dep - t)} · J: skip`;
    return `<b>${esc(R.name)}</b>&nbsp;&nbsp; To ${esc(R.toName)} · ${rc && rc.run ? Math.round(rc.run.v * KMH_PER_WORLD_SPEED) : 0} km/h · arrives in ${mmss(R.arr - t)} · J: skip`; }
  const noTransit = s.campaign && s.campaign.grid.services.transit !== 'online';
  if (s.station && !currentVehicle) return noTransit ? `<b>TICKET MACHINE · NO POWER</b>&nbsp;&nbsp; The transit feeder is dead. Trains won’t run until it’s restored.` : `<b>TICKET MACHINE · ${esc(s.station.name)}</b>&nbsp;&nbsp; E: buy a ticket to ${s.station.to.map(o => esc(o.name)).join(', ') || '—'}`;
  if (s.platform && !currentVehicle && noTransit) return `<b>PLATFORM ${s.platform.plat} · NO POWER</b>&nbsp;&nbsp; The transit feeder is dead.`;
  if (s.platform && !currentVehicle) { const t = sigTime(); return `<b>PLATFORM ${s.platform.plat}</b>&nbsp;&nbsp; ${s.platform.next.map(o => `<i class="sw" style="background:${esc(o.col)}"></i> ${esc(o.to)} ${o.in ? 'in now, leaves ' + mmss(o.dep - t) : mmss(o.dep - t)}`).join(' · ') || 'No trains from this platform'}${s.rail ? '' : ' · tickets from the machine'}`; }
  if (s.vote) return `<b>CLOCK VOTE</b>&nbsp;&nbsp; ${esc(s.vote.by)} wants to skip an hour · ${s.vote.yes}/${s.vote.need} · T to agree · ${s.vote.t}s`;
  if (s.tow) {
    const truck = towTruck(), car = vehicleById.get(s.tow.car);
    if (s.tow.phase === 'enroute') return `<b>TOW</b>&nbsp;&nbsp; Meridian Recovery en route${truck && car ? ` · ${Math.round(dist(truck, car) * WORLD_TO_METERS)} m` : ''} · C to cancel`;
    if (s.tow.phase === 'hook') return `<b>TOW</b>&nbsp;&nbsp; Hooking up your car… ${riding ? '' : '· E by the cab to ride along'}`;
    if (s.tow.phase === 'towing') return `<b>TOW</b>&nbsp;&nbsp; Towing to ${esc(s.tow.mech)}${s.tow.mx !== undefined ? ` · ${m(s.tow.mx, s.tow.my)} m` : ''}${riding ? ' · riding along' : ' · E by the cab to ride along'}`;
    return `<b>TOW</b>&nbsp;&nbsp; Unloading at ${esc(s.tow.mech)}…`;
  }
  if (s.mech && s.mech.power === 'offline') return `<b>🔧 ${esc(s.mech.name)}</b>&nbsp;&nbsp; <span class="warn">NO POWER</span> · the civic feeder is dead`;
  if (s.mech) return s.mech.cost ? `<b>🔧 ${esc(s.mech.name)}</b>&nbsp;&nbsp; Hold still to repair · $${s.mech.cost} · J → GARAGE to buy, paint or swap wheels` : `<b>🔧 ${esc(s.mech.name)}</b>&nbsp;&nbsp; In good shape · J → GARAGE: buy $${s.mech.price}, paint, wheels`;
  if (s.combat) { const V = s.combat, P = V.fighters.find(f => f.side === 'player'), foes = V.fighters.filter(f => f.side === 'foe' && !f.down).length;
    return `<b>FIGHT · ROUND ${V.round}</b>&nbsp;&nbsp; ${V.mine ? `Your move · ${P ? P.ap : 0} action point${P && P.ap === 1 ? '' : 's'}` : 'Their move'} · ${foes} in sight`; }
  if (s.breach && !currentVehicle) return `<b>${esc(s.campaign.title)}</b>&nbsp;&nbsp; <b>E: breach the gate</b> · you move first`;
  const C = s.campaign;
  if (C) {
    const T = C.target;
    if (T && me.inside && me.inside.id === T.buildingId) {
      const c = me.inside.I && me.inside.I.utilityCloset;
      return c ? `<b>${esc(C.title)}</b>&nbsp;&nbsp; ${c.carrier ? 'The carrier rack is in the back room' : 'The relay cabinet is in a back room'} · ${Math.round(Math.hypot(me.ix - c.interaction.x, me.iy - c.interaction.y) * WORLD_TO_METERS)} m` : `<b>${esc(C.title)}</b>&nbsp;&nbsp; ${esc(C.hint)}`;
    }
    const cab = lessonCabinetNear();
    if (cab) return `<b>${esc(C.title)}</b>&nbsp;&nbsp; <b>E: open ${C.mission === 'short-fence' ? 'the fence\'s cabinet' : C.fightAt === 'plant' ? 'the tap changer' : C.fightAt === 'raid' ? 'the switchgear' : 'the street cabinet'}</b>`;
    if (C.cable !== undefined) {   // (v21.33) past the substation fence: the commlink's meter over the buried cable
      const k = cableStrength(C.cable), n = Math.round(k * 10);
      return `<b>${esc(C.title)}</b>&nbsp;&nbsp; CABLE <span class="cablebar">${'▮'.repeat(n)}${'▯'.repeat(10 - n)}</span> · ${k > .85 ? 'right over it' : k > .4 ? 'close' : k > 0 ? 'faint' : 'no signal: back to the last marker'} · follow the orange markers`;
    }
    return `<b>${esc(C.title)}</b>&nbsp;&nbsp; ${esc(C.hint)}${T ? ` · ${m(T.x, T.y)} m` : ''}`;
  }
  return '<b>FREE ROAM</b>&nbsp;&nbsp; Grab a car (E) · J opens the journal · Q pings · Enter chats';
}
// (v22.5) a new chapter's title card, once, when the story moves into it
let seenChapter = 0;
function updateHUD(dt) {
  { const C = status.campaign; if (C && C.chapter) { if (seenChapter && C.chapter > seenChapter) bigText(`CHAPTER ${C.chapter} · ${C.chapterName}`, '', 4); seenChapter = C.chapter; } }
  const t = viewVeh() || me, district = districtAt(t.x, t.y);
  setText('districtName', district); setText('mapDistrict', district); { const q = viewVeh() || me, e = W.edgeDistance(q.x, q.y); setText('townName', e < W.EDGE_WARN ? `EDGE OF THE REGION · ${Math.max(0, Math.round(e * WORLD_TO_METERS / 1000))} KM` : W.townAt(q.x, q.y)); }   // (v22.4) setText('clock', clockString()); setText('weatherTag', weatherTag()); setText('cash', `$${(status.cash || 0).toLocaleString()}`); setText('mClock', clockString()); setText('mCash', `$${(status.cash || 0).toLocaleString()}`);
  const v = viewVeh(), rn = !v && status.rail && status.rail.phase !== 'ticket' ? railNow() : null, speed = v ? Math.round(Math.abs(v.speed) * KMH_PER_WORLD_SPEED) : rn ? Math.round((rn.run ? Math.abs(rn.run.v) : 0) * KMH_PER_WORLD_SPEED) : Math.round(Math.hypot(me.vx, me.vy) * KMH_PER_WORLD_SPEED);
  setHTML('speedReadout', `${speed}<small>KM/H</small>`);
  const max = v ? TYPES[v.type].max * KMH_PER_WORLD_SPEED : rn ? W.RAIL.vmax * KMH_PER_WORLD_SPEED : 20;
  $('speedMeter').style.width = `${clamp(speed / max * 100, 0, 100).toFixed(1)}%`;
  if (!v && status.rail && status.rail.phase !== 'ticket') { const R = status.rail; setText('vehName', R.phase === 'aboard' ? 'ON THE TRAIN' : 'HIGH-SPEED TRAIN'); setText('vehSub', `${R.name} · TO ${R.toName}`); }
  else if (riding && v) { setText('vehName', 'RIDING ALONG'); setText('vehSub', 'MERIDIAN RECOVERY · E TO HOP OUT'); }
  else if (!v && me.chute) { setText('vehName', 'PARACHUTE'); setText('vehSub', `${Math.max(0, Math.round(((me.z ?? 0) - groundZ(me.x, me.y)) * WORLD_TO_METERS))}M · WASD TO STEER`); }
  else if (v) {
    setText('vehName', (v.owner === me.id || v.owned && status.owned === v.id ? '★ ' : '') + W.specOf(v).label.toUpperCase());
    const bar = eHold ? '▮'.repeat(Math.ceil(eHold.t / BAIL_HOLD * 6)).padEnd(6, '▯') : '';
    setText('vehSub', eHold ? `HOLD E · BAILING OUT ${bar}` : v.air ? `AIRBORNE · ${(v.airT || 0).toFixed(1)}s` : (v.type === 'interceptor' ? (planeHeight(v) < W.AIR_SPEC.interceptor.low.h ? 'WARP FIELD FURLED · BELOW 200M' : 'WARP FIELD OPEN') : W.specOf(v).class) + (isAir(v.type) ? ` · ALT ${Math.round(v.alt * WORLD_TO_METERS)}M` + (W.WINGS.has(v.type) ? ` · THR ${Math.round((v.thr || 0) * 100)}%` : '') : ` · ENGINE ${Math.round(clamp(1 - v.damage, 0, 1) * 100)}% · BODY ${Math.round(clamp(1 - (v.body || 0), 0, 1) * 100)}%`));
  } else if (me.inside && me.inside.I) {   // (v20.0) inside: what's here, and what E does
    const I = me.inside.I, out = W.atExit(I, me.ix, me.iy), cab = I.utilityCloset && Math.hypot(me.ix - I.utilityCloset.interaction.x, me.iy - I.utilityCloset.interaction.y) <= CONSOLE_REACH;
    setText('vehName', I.utilityCloset && I.utilityCloset.carrier ? 'EXCHANGE' : I.label); setText('vehSub', cab ? (I.utilityCloset.carrier ? (status.campaign && status.campaign.mission === 'splice' ? 'E · OPEN THE SPLICE TRAY' : status.campaign && status.campaign.mission === 'budget' ? 'E · OPEN THE OPTICS' : status.campaign && status.campaign.mission === 'address' ? 'E · OPEN THE TERMINAL' : status.campaign && status.campaign.mission === 'far-splice' && status.campaign.target && me.inside.id === status.campaign.target.buildingId ? 'E · OPEN THE FAR END' : 'THE CARRIER RACK') : status.campaign && status.campaign.done.includes('dark-city') ? 'THE RELAY IS STABLE' : 'E · ACCESS THE MUNICIPAL RELAY') : out ? 'E OR WALK OUT · LEAVE' : 'WASD TO WALK · OUT BY THE DOOR');
  } else {
    const n = nearbyVehicle();
    const hit = !n || Math.hypot(n.x - me.x, n.y - me.y) > 30 ? W.doorAtPoint(me.x, me.y, 16, me.z) : null, door = hit && hit.b, dk = hit && W.doorKind(hit.b, hit.door);
    if (status.breach) { setText('vehName', status.campaign.fightAt === 'plant' ? 'THE PLANT' : status.campaign.fightAt === 'civic' ? 'CITY HALL PLAZA' : status.campaign.fightAt === 'farx' ? 'THE CLOSED STREET' : 'REGIONAL SUBSTATION'); setText('vehSub', 'E · BREACH THE GATE'); }
    else if (door) { setText('vehName', (W.INTERIOR_KINDS[dk]?.label || 'BUILDING')); setText('vehSub', 'E · GO INSIDE'); }
    else if (n) { setText('vehName', n.sale && !n.owned ? 'FOR SALE' : 'VEHICLE NEARBY'); setText('vehSub', n.sale && !n.owned ? `E · TEST DRIVE ${TYPES[n.type].label.toUpperCase()} · $${n.sale}` : `E · ${n.ai || n.occupied ? 'JACK' : 'ENTER'} ${n.police ? 'POLICE ' : ''}${TYPES[n.type].label.toUpperCase()}`); }
    else { setText('vehName', 'ON FOOT'); setText('vehSub', 'PEDESTRIAN · EXPLORE'); }
  }
  setHTML('objective', objectiveHTML());
  updateTouchHUD();
  updateScene(dt); updateCableHum(dt); updateCombat(dt);
  { const G = status.campaign && status.campaign.grid, tgt = G ? clamp(G.light * 3, 0, 1) : 1; gridK += (tgt - gridK) * Math.min(1, dt * 1.5);   // the city's lights come up over a second or two
   // the grid chip: how dark the city is
    $('gridChip').classList.toggle('show', !!G); if (G) { setText('gridLabel', G.label); setText('gridLease', leaseText(status.campaign.lease)); $('gridLease').classList.toggle('low', !!status.campaign.lease && status.campaign.lease.left < status.campaign.lease.total / 12); $('gridChip').dataset.level = G.light < .05 ? 'dark' : G.light < 1 ? 'part' : 'full'; $('mPower').dataset.level = $('gridChip').dataset.level; setText('mPower', '⚡ ' + (status.campaign.lease ? leaseText(status.campaign.lease) : G.label)); } }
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
    if (v.hidden || (isAir(v.type) && planeHeight(v) > 10) || Math.abs(vehicleFloorZ(v) - (me.z ?? groundZ(me.x, me.y))) > 25 || v.towed || v.service || (v.occupied && !v.ai && mode === 'online' && remoteDriverOf(v))) continue;
    if (Math.abs(v.x - me.x) > 160 || Math.abs(v.y - me.y) > 160) continue;
    const d = Math.hypot(v.x - me.x, v.y - me.y) - TYPES[v.type].length * .5; if (d < bd) { bd = d; best = v; }
  }
  return best;
}
const remoteDriverOf = v => [...remotePlayers.values()].some(p => p.vehicleId === v.id);




// ===========================================================================
// GROUND CLUTTER: grass tufts, wildflowers, stones, weeds and
// shrubs on open ground near the camera, generated per cell from a hash so they
// stay put, with a mix that depends on the area.
// ===========================================================================
const GCELL=128,clutterCache=new Map();
const CLUTTER_MIX={park:[['tuft',.45],['flower',.3],['stone',.05],['bush',.1],['clover',.1]],residential:[['tuft',.5],['flower',.18],['stone',.08],['bush',.12],['clover',.12]],
  suburb:[['tuft',.5],['flower',.22],['stone',.06],['bush',.12],['clover',.1]],uptown:[['tuft',.55],['flower',.15],['stone',.1],['bush',.1],['clover',.1]],
  downtown:[['tuft',.6],['stone',.15],['weed',.15],['flower',.1]],industrial:[['weed',.45],['tuft',.25],['stone',.25],['bush',.05]],
  airport:[['tuft',.7],['stone',.3]],
  country:[['tuft',.5],['flower',.2],['stone',.1],['bush',.12],['weed',.08]]};
const CLUTTER_DENS={park:1.3,residential:1,suburb:1.15,uptown:.8,downtown:.55,industrial:.9,airport:.5,country:1.1};
const FLOWER_COLS=['#f2d43a','#f4f1ea','#b48ad8','#e8574a','#f29a3a','#e98ab8'];
function clutterOK(x,y){
  if(W.hitBuilding(x,y,2,2)||W.onOtherRoad(x,y,-1,24))return false;
  let bad=false;W.areasAt(x,y,a=>{if(a.k!=='park'&&a.k!=='yard')bad=true;});if(bad)return false;
  if(W.rampHeight(x,y)>0||W.onLane(x,y,2))return false;
  for(const L of cellLots)if(inRect(x,y,L,2)&&L.k!=='yard'&&L.k!=='vacant')return false;
  return true;
}
let cellLots=[];
function clutterCell(gx,gy){
  const key=W.hkey(gx,gy);let l=clutterCache.get(key);if(l)return l;
  l=[];const cx=(gx+.5)*GCELL,cy=(gy+.5)*GCELL,ak=W.areaKind(cx,cy),mix=CLUTTER_MIX[ak]||CLUTTER_MIX.residential;
  let n=Math.round(14*(CLUTTER_DENS[ak]??1));
  cellLots=W.LOTS.filter(L=>L.x<cx+GCELL&&L.x+L.w>cx-GCELL&&L.y<cy+GCELL&&L.y+L.h>cy-GCELL);
  if(cellLots.some(L=>L.k==='field'&&inRect(cx,cy,L)))n=4;
  const vac=cellLots.some(L=>L.k==='vacant'||L.k==='yard');if(vac)n+=10;
  for(let i=0;i<n;i++){
    const h1=hash3(gx,gy,i*3+1),h2=hash3(gx,gy,i*3+2),h3=hash3(gy,gx,i*7+5),x=gx*GCELL+h1*GCELL,y=gy*GCELL+h2*GCELL;
    if(!clutterOK(x,y))continue;
    let r=h3,k='tuft';for(const[t,w]of mix){if(r<w){k=t;break;}r-=w;}
    if(vac&&k==='flower')k='weed';
    const z=groundZ(x,y);
    l.push({k,x,y,z,a:h1*31%6.28,s:.7+h2*.7,c:k==='flower'?FLOWER_COLS[Math.floor(h3*97)%FLOWER_COLS.length]:null,t:h3});
  }
  if(clutterCache.size>900)clutterCache.clear();
  clutterCache.set(key,l);return l;
}
const TUFT_COLS=['#5f7f4a','#6d8a52','#557344','#7a8d55','#839458'],WEED_COLS=['#7f8a4c','#8c8f52','#6f7a44','#93915a'];
function drawClutter(c){
  const R=380,g0=Math.floor((c.x-R)/GCELL),g1=Math.floor((c.x+R)/GCELL),h0=Math.floor((c.y-R)/GCELL),h1=Math.floor((c.y+R)/GCELL);
  for(let gx=g0;gx<=g1;gx++)for(let gy=h0;gy<=h1;gy++){
    if(!inFrustum((gx+.5)*GCELL,(gy+.5)*GCELL,GCELL*.8))continue;
    for(const it of clutterCell(gx,gy)){
      const d2=(it.x-c.x)**2+(it.y-c.y)**2;if(d2>R*R)continue;
      const{x,y,z,a,s}=it;
      if(it.k==='tuft'||it.k==='weed'){
        const tall=it.k==='weed'?3.6+it.t*2.6:2.4+it.t*2,cols=it.k==='weed'?WEED_COLS:TUFT_COLS,blades=d2<160*160?5:3;
        for(let b=0;b<blades;b++){const ang=a+b*2.1,lean=(b-2)*.5,w=.55*s,bx=x+Math.cos(ang)*.8,by=y+Math.sin(ang)*.8,px=-Math.sin(ang)*w,py=Math.cos(ang)*w;
          fp([{x:bx-px,y:by-py,z},{x:bx+px,y:by+py,z},{x:bx+Math.cos(ang)*lean*s,y:by+Math.sin(ang)*lean*s,z:z+tall*s*(.75+.25*((b*7)%3)/2)}],cols[(b+Math.floor(it.t*9))%cols.length],1,0);}
      }else if(it.k==='flower'){
        const n=d2<140*140?6:3;for(let f=0;f<n;f++){const fa=a+f*1.9,fr=1.2+f*.55,fx=x+Math.cos(fa)*fr,fy=y+Math.sin(fa)*fr,h=1.6+((f*13)%5)*.25;
          fp([{x:fx-.12,y:fy,z},{x:fx+.12,y:fy,z},{x:fx,y:fy,z:z+h}],'#5c7a44',1,0);
          fp([{x:fx-.55,y:fy-.55,z:z+h},{x:fx+.55,y:fy-.55,z:z+h},{x:fx+.55,y:fy+.55,z:z+h+.15},{x:fx-.55,y:fy+.55,z:z+h+.15}],it.c,1,.2);}
      }else if(it.k==='clover'){
        const pts=[];for(let i=0;i<7;i++){const q=i/7*6.28,r=(2.4+((i*5)%3))*s;pts.push({x:x+Math.cos(q)*r,y:y+Math.sin(q)*r,z:z+.3});}fp(pts,'#4f6e3e',1,6);
      }else if(it.k==='stone'){
        worldBox({x,y},a,2.2*s+1,1.6*s+.8,z-.3,z+.7+s*.7,'#8a8a82','#9a9a92');
      }else if(it.k==='bush'&&d2<300*300){
        const col=it.t<.5?'#3f5f34':'#4c6b3a';ellipsoidW({x,y,z:z+2.6*s},[1,0,0],[0,1,0],4*s,3.6*s,3*s,7,4,col);ellipsoidW({x:x+3*s,y:y+1.5*s,z:z+2*s},[1,0,0],[0,1,0],3*s,2.8*s,2.4*s,6,3,shade(col,1.1));
      }
    }
  }
}

// ===========================================================================
// LITTER & WIND-BLOWN DEBRIS
// Static rubbish sits in gutters and on pavements with a density that depends on
// the kind of area; a pool of loose pieces blows about in gusts, gets whipped up
// by passing cars and is topped up from bins that get knocked over.
// ===========================================================================
const LITTER_COL={paper:['#d9d7cc','#e6e2d6','#c6c4b8','#d2cdbd'],news:['#c9c7bd','#bdbab0'],card:['#a8865a','#b8946a','#9c7b50'],can:['#c0392b','#d8d8d8','#2f6fb0','#e0b030'],
  bottle:['#2f6b3a','#6b4a2a','#bcd0c8'],wrapper:['#e84a3a','#f2c230','#3aa0e8','#ffffff'],leaf:['#b8622a','#d8952f','#8a5a2a','#c9a03a','#6f7f3a'],bag:['#f2f2ee','#dfe8ee','#3a6fb0'],splinter:['#9a7a4e','#7d6038']};
const LITTER_SIZE={paper:[1.5,2.1],news:[3,4],card:[3,2.5],can:[.7,1.5],bottle:[.6,1.9],wrapper:[1,1.4],leaf:[1.1,1.1],bag:[2.4,2.4],splinter:[.5,2.6]};
const AREA_LITTER={   // items per 100 units of kerb (each side), then the mix
  downtown:[15,{paper:.28,news:.12,wrapper:.2,can:.15,bottle:.08,card:.17}],
  industrial:[13,{card:.3,paper:.15,can:.15,bottle:.15,wrapper:.1,news:.15}],
  uptown:[5,{paper:.3,leaf:.3,wrapper:.2,can:.2}],
  residential:[5.5,{leaf:.55,paper:.2,wrapper:.1,can:.15}],
  suburb:[3.4,{leaf:.65,paper:.15,wrapper:.1,can:.1}],
  park:[7,{leaf:.75,paper:.1,wrapper:.1,can:.05}],
  airport:[.4,{paper:.5,card:.5}],
  country:[1.1,{paper:.25,can:.3,bottle:.25,wrapper:.2}]
};
const LCELL=256,litterGrid=new Map(),grimeGrid=new Map();let litterCount=0;
const GRIME={downtown:.3,industrial:.34,uptown:.14,residential:.12,suburb:.07,park:.05,airport:.04,country:0};
const pickMix=(mix,r)=>{for(const k in mix){if(r<mix[k])return k;r-=mix[k];}return 'paper';};
let LIT_U=null;
function addLitter(x,y,kind,a,rr){
  const sz=LITTER_SIZE[kind],cs=LITTER_COL[kind],k=W.hkey(Math.floor(x/LCELL),Math.floor(y/LCELL));
  let l=litterGrid.get(k);if(!l)litterGrid.set(k,l=[]);if(LIT_U)LIT_U.litterKeys.add(k);
  const sc=.7+rr()*.5;l.push({x,y,z:undefined,a,w:sz[0]*sc,h:sz[1]*sc,c:rgbaColor(cs[Math.floor(rr()*cs.length)]),kind,leaf:kind==='leaf',_u:LIT_U});litterCount++;
}
function removeLitterFor(u){{const i=LITTER_Q.findIndex(J=>J.u===u);if(i>=0)LITTER_Q.splice(i,1);}for(const k of u.litterKeys||[])for(const G of[litterGrid,grimeGrid]){const l=G.get(k);if(!l)continue;const n=l.length;dropUnitItems(l,u);if(G===litterGrid)litterCount-=n-l.length;if(!l.length)G.delete(k);}}
// Litter for one unit: the kerbs of its roads, its parks, leaves under its (town) trees.
// Litter is laid out in the background, a road at a time, a couple of milliseconds a frame (a metro
// cell's kerbs took a fifth of a second in one go as it loaded); same random sequence, same litter.
const LITTER_Q=[];
function addLitterFor(u){u.litterKeys=new Set();LITTER_Q.push({u,g:litterGen(u)});}
function pumpLitter(ms){
  const t0=performance.now();
  while(LITTER_Q.length&&performance.now()-t0<ms){const J=LITTER_Q[0];LIT_U=J.u;let r;try{r=J.g.next();}finally{LIT_U=null;}if(r.done)LITTER_Q.shift();}
}
function* litterGen(u){
  const rr=unitRng(u,0x7a11e7),roads=u.roads,layout=u.layout;
  // grime: a dirty band along each kerb, darker in busy and industrial areas
  for(const r of roads){yield;if(r.kind==='highway'||r.kind==='country')continue;for(const side of[-1,1])for(let s0=0;s0<r.len-20;s0+=36){
    if(r.junctions.some(j=>Math.abs(j.s-s0-18)<(roadPaths[j.to]?.half||30)+20))continue;
    const a=sampleRoad(r,s0),b=sampleRoad(r,Math.min(r.len,s0+37)),gh=W.halfAt(r,s0+18),al=(GRIME[W.areaKind(a.x-a.ty*side*gh,a.y+a.tx*side*gh)]??.1)*(.75+rr()*.5);
    if(al<.01)continue;
    const k=W.hkey(Math.floor(a.x/LCELL),Math.floor(a.y/LCELL));let l=grimeGrid.get(k);if(!l)grimeGrid.set(k,l=[]);u.litterKeys.add(k);
    l.push({a:{x:a.x,y:a.y},b:{x:b.x,y:b.y},lat:side*(gh+4.6),w:3.4+rr()*1.8,col:`rgba(34,30,24,${al.toFixed(3)})`,col2:`rgba(30,27,22,${(al*.45).toFixed(3)})`,_u:u});
  }}
  for(const r of roads){
    yield;
    const rural=r.kind==='highway'||r.kind==='country';
    for(const side of[-1,1]){
      for(let s0=10+rr()*20;s0<r.len-10;){
        const q=sampleRoad(r,s0),qh=W.halfAt(r,s0),ax=q.x-q.ty*side*(qh+10),ay=q.y+q.tx*side*(qh+10);
        const A=AREA_LITTER[W.areaKind(ax,ay)]||AREA_LITTER.residential;s0+=100/A[0]*(.4+rr()*1.2);
        if(r.junctions.some(j=>Math.abs(j.s-s0)<(roadPaths[j.to]?.half||30)+6))continue;
        const gutter=!rural&&rr()<.62,lat=gutter?qh-2.5+rr()*3.5:qh+5+rr()*20,x=q.x-q.ty*side*lat,y=q.y+q.tx*side*lat;
        if(!gutter&&W.hitBuilding(x,y,1.5,1.5))continue;
        if(W.onOtherRoad(x,y,r.index,-4))continue;
        const kind=pickMix(A[1],rr());addLitter(x,y,kind,rr()*6.28,rr);
        if(gutter&&rr()<.3)addLitter(x+(rr()-.5)*5,y+(rr()-.5)*5,pickMix(A[1],rr()),rr()*6.28,rr);   // gutters collect clumps
      }
    }
  }
  for(const pk of layout.parks){const n=Math.floor(pk.w*pk.h/2600);for(let i=0;i<n;i++){const x=pk.x+rr()*pk.w,y=pk.y+rr()*pk.h;if(W.hitBuilding(x,y,2,2))continue;addLitter(x,y,pickMix(AREA_LITTER.park[1],rr()),rr()*6.28,rr);}}
  for(const t of u.trees){if(t.wild||t.hedge||rr()<.25)continue;const n=4+Math.floor(rr()*10);for(let i=0;i<n;i++){const a=rr()*6.28,d=3+rr()*16;addLitter(t.x+Math.cos(a)*d,t.y+Math.sin(a)*d,'leaf',rr()*6.28,rr);}}
}
function litterQuad(it,x,y,z,a,tilt=0){
  const ca=Math.cos(a),sa=Math.sin(a),w=it.w/2,h=it.h/2,tz=Math.sin(tilt)*h;
  if(it.leaf)return[{x:x+ca*w,y:y+sa*w,z:z},{x:x-sa*h,y:y+ca*h,z:z+tz},{x:x-ca*w,y:y-sa*w,z:z},{x:x+sa*h,y:y-ca*h,z:z-tz}];
  return[{x:x+ca*w-sa*h,y:y+sa*w+ca*h,z:z+tz},{x:x-ca*w-sa*h,y:y-sa*w+ca*h,z:z+tz},{x:x-ca*w+sa*h,y:y-sa*w-ca*h,z:z-tz},{x:x+ca*w+sa*h,y:y+sa*w-ca*h,z:z-tz}];
}
function drawLitter(c){
  const R=440,g0=Math.floor((c.x-R)/LCELL),g1=Math.floor((c.x+R)/LCELL),h0=Math.floor((c.y-R)/LCELL),h1=Math.floor((c.y+R)/LCELL);
  for(let gx=g0;gx<=g1;gx++)for(let gy=h0;gy<=h1;gy++){
    const l=litterGrid.get(W.hkey(gx,gy));if(!l)continue;
    if(!inFrustum((gx+.5)*LCELL,(gy+.5)*LCELL,LCELL*.75))continue;
    const gl=grimeGrid.get(W.hkey(gx,gy));if(gl)for(const g of gl){if((g.a.x-c.x)**2+(g.a.y-c.y)**2>620*620)continue;roadStrip(g.a,g.b,g.w,4.06,g.col,8.6,g.lat);roadStrip(g.a,g.b,g.w*2.2,4.05,g.col2,8.5,g.lat+Math.sign(g.lat)*g.w*.9);}
    for(const it of l){const d2=(it.x-c.x)**2+(it.y-c.y)**2;if(d2>R*R||(it.w<1.3&&d2>220*220))continue;
      if(it.z===undefined)it.z=groundZ(it.x,it.y)+.18;   // worked out on first sight, not when the unit loads
      if((it.kind==='can'||it.kind==='bottle')&&d2<140*140){const ca=Math.cos(it.a)*it.h*.5,sa=Math.sin(it.a)*it.h*.5,r=it.w*.5;prismW({x:it.x-ca,y:it.y-sa,z:it.z+r},{x:it.x+ca,y:it.y+sa,z:it.z+r},r,it.kind==='bottle'?r*.5:r,6,[0,0,1],it.c,null,0,true);continue;}
      const q=litterQuad(it,it.x,it.y,it.z,it.a);if(!it.leaf&&it.kind!=='card'&&d2<260*260){q[0].z+=it.w*.22;q[2].z+=it.w*.18;}   // crumpled
      fp(q,it.c,1,9.2);}
  }
}
// ---- loose, wind-blown pieces -------------------------------------------------
const debris=[],DEBRIS_PHYS={paper:{drag:1.3,g:34,lift:.9,skit:8},news:{drag:1.1,g:30,lift:.8,skit:9},wrapper:{drag:1.5,g:36,lift:.8,skit:7},
  leaf:{drag:1.6,g:42,lift:.7,skit:6},bag:{drag:2.4,g:9,lift:2.2,skit:4},card:{drag:.7,g:80,lift:.2,skit:16},splinter:{drag:.4,g:170,lift:0,skit:99},can:{drag:.5,g:170,lift:0,skit:22}};
const wind={a:rnd()*6.28,gust:0,vx:0,vy:0};let debrisClock=0;
function addDebris(x,y,z,kind,vx,vy,vz,life=50){
  if(debris.length>=110)debris.shift();
  const sz=LITTER_SIZE[kind],cs=LITTER_COL[kind],sc=.8+rnd()*.5;
  debris.push({x,y,z,vx,vy,vz,kind,w:sz[0]*sc,h:sz[1]*sc,c:rgbaColor(cs[Math.floor(rnd()*cs.length)]),a:rnd()*6.28,av:(rnd()-.5)*6,fl:rnd()*6,life,leaf:kind==='leaf',bag:kind==='bag'});
}
function spillDebris(p,k,what){
  const mix=what==='bags'?['bag','bag','paper','wrapper','can','card']:what==='paper'?['news','news','news','paper']:what==='splinters'?['splinter','splinter','card']:['paper','wrapper','can','paper','card','bottle'];
  const n=what==='paper'?12:10,bx=(k.vx||0)*.35,by=(k.vy||0)*.35;
  for(let i=0;i<n;i++){const a=rnd()*6.28,sp=15+rnd()*55,kind=mix[i%mix.length]==='bottle'?'can':mix[i%mix.length];addDebris(p.x,p.y,2+rnd()*4,kind,bx+Math.cos(a)*sp,by+Math.sin(a)*sp,20+rnd()*60,90);}
}
function updateDebris(dt){
  if(!gameStarted)return;
  const t=elapsed;
  wind.a+=dt*.025*Math.sin(t*.07);
  wind.gust=clamp(.25+.75*Math.max(0,(Math.sin(t*.31)+Math.sin(t*.73+1)*.6+Math.sin(t*1.9+2)*.3)/1.9),0,1);
  const ws=(8+26*wind.gust)*(.55+wx.wind*1.3);wind.vx=Math.cos(wind.a)*ws;wind.vy=Math.sin(wind.a)*ws;
  const cx=camera.x,cy=camera.y;
  // keep a local population that matches how dirty this part of town is
  debrisClock-=dt;
  if(debrisClock<=0){debrisClock=.12;
    const A=AREA_LITTER[W.areaKind(cx,cy)]||AREA_LITTER.residential,want=10+A[0]*9;
    for(let n=0;n<(debris.length<want*.5?4:1)&&debris.length<want;n++){
      const a=rnd()*6.28,d=90+rnd()*360,x=cx+Math.cos(a)*d,y=cy+Math.sin(a)*d,l=litterGrid.get(W.hkey(Math.floor(x/LCELL),Math.floor(y/LCELL)));
      if(l&&l.length){const it=l[Math.floor(rnd()*l.length)];const kind=it.kind==='can'||it.kind==='bottle'||it.kind==='card'?(rnd()<.5?'paper':'wrapper'):it.kind==='news'?'news':it.kind==='leaf'?'leaf':rnd()<.12?'bag':'paper';addDebris(it.x+(rnd()-.5)*4,it.y+(rnd()-.5)*4,0,kind,0,0,0);}
    }
  }
  const movers=[];for(const v of vehicles){if(v.hidden||isAir(v.type)&&v.alt>10)continue;const sp=Math.hypot(v.vx||0,v.vy||0);if(sp>35&&Math.abs(v.x-cx)<650&&Math.abs(v.y-cy)<650)movers.push([v,sp]);}
  for(let i=debris.length-1;i>=0;i--){
    const d=debris[i],ph=DEBRIS_PHYS[d.kind]||DEBRIS_PHYS.paper;d.life-=dt;
    if(d.life<=0||Math.abs(d.x-cx)>620||Math.abs(d.y-cy)>620){debris.splice(i,1);continue;}
    // slipstream: fast cars suck litter up and fling it along behind them
    for(const[v,sp]of movers){const dx=d.x-v.x,dy=d.y-v.y,R=TYPES[v.type].length*.7+14,dd=dx*dx+dy*dy;
      if(dd<R*R){const f=(1-Math.sqrt(dd)/R)*clamp(sp/160,.2,1.6);d.vx+=(v.vx*.55-d.vx)*f*.6;d.vy+=(v.vy*.55-d.vy)*f*.6;d.vz+=(20+sp*.18)*f*ph.lift*dt*8;d.av+=(rnd()-.5)*f*20;}}
    if(d.z>.25||d.vz>0){
      const k=1-Math.exp(-dt*ph.drag);d.vx+=(wind.vx-d.vx)*k;d.vy+=(wind.vy-d.vy)*k;
      d.vz-=ph.g*dt;d.vz*=Math.exp(-dt*(ph.lift>.5?1.6:.3));if(d.bag)d.vz+=wind.gust*wind.gust*30*dt;
      d.fl+=dt*(4+Math.hypot(d.vx,d.vy)*.12);
    }else{
      d.z=0;d.vz=0;
      const push=ws*wind.gust;
      if(push>ph.skit){const k=1-Math.exp(-dt*ph.drag*.8);d.vx+=(wind.vx*.55+(rnd()-.5)*10-d.vx)*k;d.vy+=(wind.vy*.55+(rnd()-.5)*10-d.vy)*k;if(rnd()<dt*wind.gust*ph.lift*.9)d.vz=10+rnd()*28*ph.lift;}
      else{const f=Math.exp(-dt*5);d.vx*=f;d.vy*=f;}
      d.fl*=Math.exp(-dt*6);
    }
    const nx=d.x+d.vx*dt,ny=d.y+d.vy*dt;
    if(W.hitBuilding(nx,ny,1.2,1.2)){d.vx*=-.3;d.vy*=-.3;}else{d.x=nx;d.y=ny;}
    d.z=Math.max(0,d.z+d.vz*dt);if(d.z===0&&d.vz<0)d.vz=0;
    d.av*=Math.exp(-dt*(d.z>0?.6:3));d.a+=(d.av+Math.hypot(d.vx,d.vy)*.04*(d.z>0?1:.3))*dt;
  }
}
function drawDebris(c){
  for(const d of debris){
    if((d.x-c.x)**2+(d.y-c.y)**2>480*480||!inFrustum(d.x,d.y,8))continue;
    const z=groundZ(d.x,d.y)+.25+d.z,tilt=d.z>.3?Math.sin(d.fl)*(d.bag?.9:.7):0;
    if(d.bag){const q=litterQuad(d,d.x,d.y,z+d.h*.4,d.a,1.2);fp(q,d.c,1,.5);fp(litterQuad(d,d.x,d.y,z+d.h*.4,d.a+1.57,1.2),d.c,.85,.5);}
    else fp(litterQuad(d,d.x,d.y,z,d.a,tilt),d.c,1,d.z>.3?.5:9.2);
  }
}

// ===========================================================================
// GAMEPAD (v21.34, gamepad.js and docs/GAMEPAD-DESIGN.md): GTA V's layout where the game has the function; every
// panel moves with the D-pad or the left stick, A picks, B goes back. Nothing needs the keyboard but typed text.
// ===========================================================================
const pad = { on: false, f: 0, s: 0, run: false, hb: false, dn: false, back: false, st: {}, announced: false };
let menuSel = 0, lastInput = 'keys', dlgSel = 0, padFocus = 0;
const padPrompts = () => pad.on && lastInput === 'pad';
function padIdle() { pad.f = pad.s = 0; pad.run = pad.hb = pad.dn = pad.back = false; }
// pause and start: the D-pad walks a highlight over the page's buttons, A presses it
function padButtons(root) { return [...root.querySelectorAll('button')].filter(b => b.offsetParent !== null && !b.disabled); }
function padFocusMove(root, steps, edges) {
  const list = padButtons(root); if (!list.length) return;
  for (const d of steps) padFocus = (padFocus + (d === 'DOWN' || d === 'RIGHT' ? 1 : list.length - 1)) % list.length;
  padFocus = Math.min(padFocus, list.length - 1);
  list.forEach((b, i) => b.classList.toggle('padfocus', i === padFocus));
  if (edges.has('A')) list[padFocus].click();
}
function padFocusClear() { for (const b of document.querySelectorAll('.padfocus')) b.classList.remove('padfocus'); }
function pollGamepad(dt) {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  let g = null; for (const x of list) if (x && x.connected) { g = x; break; }
  if (!g) { if (pad.on) { padFocusClear(); pad.on = false; promptsChanged(); } padIdle(); return; }
  if (!pad.announced) { pad.announced = true; toast(`🎮 ${g.id.split('(')[0].trim() || 'Gamepad'} connected`); }
  pad.on = true;
  const val = i => g.buttons[i] ? g.buttons[i].value : 0, down = i => !!(g.buttons[i] && g.buttons[i].pressed), ax = i => deadZone(g.axes[i] || 0);
  const edges = padEdges(pad.st, down);
  if (edges.size || ax(0) || ax(1) || ax(2) || ax(3) || val(BTN.LT) > .1 || val(BTN.RT) > .1) { if (lastInput !== 'pad') { lastInput = 'pad'; promptsChanged(); } }
  const panel = !gameStarted || paused || !!menuOpen || mapOpen || !!dlg || !!consoleUI || chatOpen;
  const steps = panel ? padNav(pad.st, edges, ax, dt) : (pad.st.nav = null, []);
  if (panel) padIdle();
  if (!gameStarted) {   // the start screen: Menu starts, X a random city, Y today's; the D-pad walks the buttons
    if (edges.has('MENU')) { startGame(); return; }
    if (edges.has('X')) $('seedRandom').click(); if (edges.has('Y')) $('seedDaily').click();
    if (!document.querySelector('#startOverlay .padfocus')) padFocus = Math.max(0, padButtons($('startOverlay')).indexOf($('startButton')));
    padFocusMove($('startOverlay'), steps, edges); return;
  }
  if (paused) { if (edges.has('B') || edges.has('MENU')) { padFocusClear(); setPaused(false); return; } padFocusMove($('pauseOverlay'), steps, edges); return; }
  if (chatOpen) { if (edges.has('B')) closeChat(); return; }
  if (dlg) {
    const n = dlg.node, k = n.choices ? n.choices.length : 0;
    for (const d of steps) if (k && (d === 'UP' || d === 'DOWN')) { dlgSel = (dlgSel + (d === 'DOWN' ? 1 : k - 1)) % k; dialogHighlight(); }
    if (edges.has('A') || edges.has('Y')) { if (k && dlg.chars >= n.text.length) dialogPick(dlgSel); else dialogKey('KeyE'); }
    return;
  }
  if (consoleUI) {
    for (const d of steps) consoleKey('Arrow' + d[0] + d.slice(1).toLowerCase());
    if (edges.has('A')) consoleKey('Space'); else if (edges.has('B')) consoleKey('Escape');
    return;
  }
  if (menuOpen) {
    const items = menuItems().filter(it => it.run), n = Math.max(1, items.length);
    for (const d of steps) {
      if (d === 'UP') menuSel = (menuSel + n - 1) % n; else if (d === 'DOWN') menuSel = (menuSel + 1) % n;
      else if (menuOpen === 'garage') menuKey('Arrow' + d[0] + d.slice(1).toLowerCase());   // the paint colour
    }
    if ((edges.has('LB') || edges.has('RB')) && (menuOpen === 'main' || menuOpen === 'quick')) { menuOpen = menuOpen === 'main' ? 'quick' : 'main'; menuSel = 0; }
    if (edges.has('A') && items[menuSel]) runMenuItem(items[menuSel]);
    else if (edges.has('B') || edges.has('MENU')) menuKey('Escape');
    if (menuOpen) { menuSel = Math.min(menuSel, Math.max(0, menuItems().filter(it => it.run).length - 1)); textCache.delete('h:actMenuBody'); renderMenu(); }
    return;
  }
  if (mapOpen) {   // the stick pans under the crosshair, the triggers zoom, A routes there, Y clears, D-pad up/down step the list
    const lx = ax(0), ly = ax(1); if (lx || ly) { bm.x += lx * dt * 520 / bm.s; bm.y += ly * dt * 520 / bm.s; }
    const z = val(BTN.RT) - val(BTN.LT); if (Math.abs(z) > .05) bmZoom(Math.exp(z * dt * 2.2));
    if (edges.has('A')) { const { Wd, Hd } = bmView(); const P = poiAtScreen(Wd / 2, Hd / 2) || { kind: 'pin', name: 'Pin · ' + placeName(bm.x, bm.y), x: bm.x, y: bm.y }; bm.sel = P; setGps(P); renderBmSide(); }
    else if (edges.has('Y')) { clearGps(); renderBmSide(); }
    else if (edges.has('B') || edges.has('MENU')) closeBigMap();
    else if (edges.has('UP') || edges.has('DOWN')) {
      const L = bm.pois.filter(q => bm.cats[q.kind]).slice(0, 80); if (L.length) { const i = L.indexOf(bm.sel), j = i < 0 ? 0 : (i + (edges.has('DOWN') ? 1 : L.length - 1)) % L.length; bm.sel = L[j]; bm.x = L[j].x; bm.y = L[j].y; if (bm.s < .08) bm.s = .08; renderBmSide(); }
    }
    return;
  }
  if (cb.on) { pad.f = pad.s = 0; pad.run = pad.hb = pad.dn = pad.back = false; combatPad(dt, edges, ax); return; }   // (v22.0) a fight
  // play
  const v = currentVehicle, ctx = v ? (isAir(v.type) ? 'air' : 'car') : 'foot';
  const D = padDrive(ctx, val, ax, !!v && v.type === 'heli');
  pad.f = D.f; pad.s = D.s; pad.run = D.run; pad.hb = D.hb; pad.dn = D.dn; pad.back = D.back;
  const rx = ax(2), ry = ax(3);
  if (me && me.inside) { if (ry) ISO.zoom = clamp(ISO.zoom * Math.exp(-ry * dt * 1.4), .6, 1.8); }   // the view inside: the right stick zooms
  else if (rx || ry) applyLook(rx * dt * 1100, ry * dt * 700);
  if (pad.back && (viewVeh() || rideCam)) { lookYaw = Math.PI; lookIdle = 0; }   // R3 held: look behind
  else if (pad.backWas) lookIdle = 2;   // let go: the view swings back
  pad.backWas = pad.back;
  if (pad.yHeld && !down(BTN.Y)) keys.KeyE = false; pad.yHeld = down(BTN.Y);   // holding Y bails out of an aircraft
  const map = PLAY[ctx];
  for (const name of edges) { const a = map[name]; if (!a) continue; if (a === 'radioPrev') setStation(stationIndex - 1); else pressKey(a); }
}

// ===========================================================================
// JOURNAL MENU (J) · GARAGE · CHAT · PINGS
// ===========================================================================
function sendAction(msg) {
  if (mode === 'online') { net.send(msg); return; }
  const id = 'local';
  switch (msg.t) {
    case 'e': sim.interact(id); break; case 'bail': sim.bail(id); break; case 'horn': sim.horn(id); break; case 'tow': sim.callTow(id); break;
    case 'console': sim.consoleSolve(id, msg.id, msg.rot); break; case 'scene': sim.sceneChoose(id, msg.i | 0); break; case 'garage': sim.garage(id, msg); break; case 'rail': sim.rail(id, msg); break;
    case 'chat': sim.chat(id, msg.text); break; case 'emote': sim.emote(id, msg.e); break;
    case 'ping': sim.ping(id, msg.x, msg.y); break; case 'vote': sim.voteHour(id); break;
    case 'combat': sim.combatAct(id, msg.a); break;   // (v22.0) fights are solo only
  }
}
// ===========================================================================
// LESSON SITES (v21.33) — the substation, the two street cabinets and the buried cable's markers, where
// lessons.js says they are (worked out from the spawn town, the same in the sim). Drawn each frame near the
// camera: a few dozen boxes.
// ===========================================================================
let lessonS = null;
function lessonSitesReady() { if (!lessonS && W.relaySite()) lessonS = lessonSites(); return lessonS; }
const cableStrength = d => clamp(1 - (d - 25) / 375, 0, 1);   // full within 2.5 m of the cable, nothing past 40 m
function lessonCabinetNear() {
  const C = status.campaign, S = lessonSitesReady(); if (!C || !S || me.inside || currentVehicle) return null;
  const site = C.fightAt && C.fightAt !== 'farx' && S[C.fightAt];
  const c = C.mission === 'continuity-trace' ? S.cabinets.residential : C.mission === 'resistance-load' ? S.cabinets.commerce : C.mission === 'short-fence' && S.civic ? S.civic.panel : site && C.raid === 'won' ? site.panel : null;
  return c && Math.hypot(me.x - c.x, me.y - c.y) <= 30 ? c : null;
}
function drawCabinet(q, live, night) {
  const g = groundZ(q.x, q.y);
  worldBox(q, q.a, 6, 14, g, g + 15, '#3d6a4b', '#335a40');
  worldBox(at(q, q.a, 3.1), q.a, .4, 12.4, g + 1.5, g + 13.5, '#46795a');   // the doors
  worldBox(at(q, q.a, 3.4, -4), q.a, .5, 1, g + 7, g + 9, '#c8ccd0');       // the handle
  worldBox(at(q, q.a, 3.2, 3), q.a, .3, 4, g + 10.5, g + 12.5, '#e6d24a');  // the warning label
  if (live) { emitLevel = 200; worldBox(at(q, q.a, 3.4, 5), q.a, .4, 1.2, g + 13, g + 14, (nowS() % 1.2) < .6 ? '#ffb23e' : '#5a3a10'); emitLevel = 0; }
}
function drawSubstation(S, night) {
  const B = S.substation, g = groundZ(B.cx, B.cy), x0 = B.x + 4, y0 = B.y + 4, x1 = B.x + B.w - 4, y1 = B.y + B.h - 4;
  fp([{ x: x0, y: y0, z: g + 1.5 }, { x: x1, y: y0, z: g + 1.5 }, { x: x1, y: y1, z: g + 1.5 }, { x: x0, y: y1, z: g + 1.5 }], '#77736b');   // gravel
  // the chain-link fence: posts, a top rail and see-through mesh, with a gap for the gate on the street side
  const G = B.gate, gx = clamp(G ? G.x : B.cx, x0, x1), gy = clamp(G ? G.y : B.cy, y0, y1);
  const sides = [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]];
  for (const [ax, ay, bx, by] of sides) {
    const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / 30)), ux = (bx - ax) / L, uy = (by - ay) / L, ang = Math.atan2(uy, ux);
    for (let i = 0; i < n; i++) {
      const sx = ax + ux * L * i / n, sy = ay + uy * L * i / n, ex = ax + ux * L * (i + 1) / n, ey = ay + uy * L * (i + 1) / n, mx = (sx + ex) / 2, my = (sy + ey) / 2;
      worldBox({ x: sx, y: sy }, ang, 1.2, 1.2, g, g + 24, '#8c9196');
      if (Math.hypot(mx - gx, my - gy) < 22) continue;   // the gate
      worldBox({ x: mx, y: my }, ang, L / n, .6, g + 23, g + 24, '#8c9196');
      fp([{ x: sx, y: sy, z: g + 1 }, { x: ex, y: ey, z: g + 1 }, { x: ex, y: ey, z: g + 23 }, { x: sx, y: sy, z: g + 23 }], 'rgba(150,156,162,.28)');
    }
    // a warning sign on each side
    worldBox({ x: (ax + bx) / 2 - uy * .8, y: (ay + by) / 2 + ux * .8 }, ang, 7, .4, g + 12, g + 18, '#e6d24a');
  }
  // two transformers with radiator fins and bushings, a steel gantry, and the control hut
  const T = [[B.cx - B.w * .18, B.cy - B.h * .08], [B.cx + B.w * .12, B.cy - B.h * .08]];
  for (const [tx, ty] of T) {
    const p = { x: tx, y: ty };
    worldBox(p, 0, 20, 15, g, g + 2, '#9a9892');
    worldBox(p, 0, 17, 12, g + 2, g + 21, '#7b8879', '#6a7668');
    for (const o of [-6, -2, 2, 6]) { worldBox({ x: tx + o, y: ty - 7.6 }, 0, 1, 3, g + 4, g + 18, '#6f7b6d'); worldBox({ x: tx + o, y: ty + 7.6 }, 0, 1, 3, g + 4, g + 18, '#6f7b6d'); }
    for (const o of [-5, 0, 5]) { worldBox({ x: tx + o, y: ty }, 0, 1.6, 1.6, g + 21, g + 29, '#8a4f32'); worldBox({ x: tx + o, y: ty }, 0, 2.4, 2.4, g + 29, g + 30, '#c9c9c4'); }
  }
  const gxA = B.cx + B.w * .32;
  for (const o of [-1, 1]) worldBox({ x: gxA, y: B.cy + o * B.h * .3 }, 0, 2, 2, g, g + 46, '#8b9096');
  worldBox({ x: gxA, y: B.cy }, Math.PI / 2, B.h * .6 + 2, 2, g + 42, g + 45, '#8b9096');
  for (const o of [-.15, 0, .15]) worldBox({ x: gxA, y: B.cy + o * B.h }, 0, 1.4, 1.4, g + 34, g + 42, '#8a4f32');
  const hut = { x: B.cx - B.w * .2, y: B.cy + B.h * .3 };
  worldBox(hut, 0, 34, 20, g, g + 26, '#b5ae9f', '#55585b');
  worldBox({ x: hut.x, y: hut.y - 10.2 }, 0, 8, .4, g, g + 20, '#59626b');   // the door
  if (night) { emitLevel = 220; worldBox({ x: hut.x, y: hut.y - 10.6 }, 0, 3, 1, g + 21, g + 22.5, '#ffe2a0'); emitLevel = 0; }
}
function drawLessonSites(c, night) {
  const S = lessonSitesReady(); if (!S) return;
  const near = (x, y, r) => Math.abs(x - c.x) < r && Math.abs(y - c.y) < r && inFrustum(x, y, 60);
  if (S.substation && near(S.substation.cx, S.substation.cy, 2600)) drawSubstation(S, night);
  for (const key of ['raid', 'plant', 'civic']) if (S[key] && near(S[key].cx, S[key].cy, 2600)) drawFightSite(S[key], key, night);   // (v22.2: lesson 4's plant too)
  const M = status.campaign && status.campaign.mission;
  if (M === 'far-road' || M === 'far-fight') { const F = farSites(); if (F && near(F.farx.cx, F.farx.cy, 2600)) drawFightSite(F.farx, 'farx', night); }   // (v22.7) the closed street, once the next city is built
  for (const [k, q] of Object.entries(S.cabinets)) if (q && near(q.x, q.y, 1800)) drawCabinet(q, (k === 'residential' && M === 'continuity-trace') || (k === 'commerce' && M === 'resistance-load'), night);
  for (const q of S.markers || []) if (near(q.x, q.y, 1500)) {
    const g = groundZ(q.x, q.y);
    worldBox(q, q.a, 1.6, 1.6, g, g + 9, '#e8e4da');
    if (night) emitLevel = 90; worldBox(q, q.a, 1.9, 1.9, g + 9, g + 11.5, '#ff7a1a'); emitLevel = 0;
  }
}
// ===========================================================================
// THE REGIONAL SUBSTATION AND FIGHTS (v22.0, docs/COMBAT-DESIGN.md) — the yard is drawn from lessons.js's parts (the
// sim's grid comes from the same ones); its guards stand at their posts until the fight; the fight itself is the sim's
// (status.combat) and this draws it: the raised camera, the grid, the fighters, the bolts, the HUD and the controls.
// ===========================================================================
const GUARD_LOOK = [
  { ri: 9411, shirt: '#1e2a3a', pants: '#171c24', skin: '#c9946c', hair: '#1c1612' },
  { ri: 9433, shirt: '#1e2a3a', pants: '#171c24', skin: '#6b4430', hair: '#2a2018' }
];
function drawDrone(x, y, z, a, down, own) {
  const t = nowS(), q = { x, y }, tilt = down ? .5 : 0;
  worldBox(q, a, 7, 7, z, z + 2.4, '#2a2f36', '#3a414a');
  for (const k of [0, 1, 2, 3]) {
    const ang = a + Math.PI / 4 + k * Math.PI / 2, ax = x + Math.cos(ang) * 6, ay = y + Math.sin(ang) * 6;
    worldBox({ x: (x + ax) / 2, y: (y + ay) / 2 }, ang, 6, 1, z + 1, z + 1.8, '#3a414a');
    const r = 3.6, n = 10, pts = []; for (let i = 0; i < n; i++) { const b = i / n * Math.PI * 2; pts.push({ x: ax + Math.cos(b) * r, y: ay + Math.sin(b) * r, z: z + 2.6 + (down ? tilt * Math.cos(b) : 0) }); }
    fp(pts, down ? '#30353c' : 'rgba(170,180,190,.35)');
  }
  if (!down) { emitLevel = 255; worldBox(at(q, a, 3.6), a, .6, 2.4, z + .6, z + 1.8, (t % .8) < .4 ? '#ff3b3b' : '#9a1010'); emitLevel = 0; }
}
// (v22.2) the jammer: a drone with a mast, its tip pulsing magenta while it jams
function drawJammer(x, y, z, a, down) {
  drawDrone(x, y, z, a, down);
  worldBox({ x, y }, a, 1, 1, z + 2.4, z + (down ? 4 : 9), '#3a414a');
  if (!down) { emitLevel = 255; worldBox({ x, y }, a, 2.2, 2.2, z + 9, z + 10.6, (nowS() % .6) < .3 ? '#ff2bd6' : '#7a1466'); emitLevel = 0; }
}
const drawFlyer = (kind, x, y, z, a, down) => kind === 'jammer' ? drawJammer(x, y, z, a, down) : drawDrone(x, y, z, a, down);
const FLYERS = new Set(['drone', 'jammer']);
// (v22.3) the operator's fence round City Hall's plaza: mesh panels on posts; live, it hums and sparks at the joints
// (v22.4) the edge of the world: a tall, faint wall of drifting diagonal stripes along the line, 2 m outside where
// everything stops (WORLD_LIMIT - 1000), drawn within 3 km of the camera and fading in as you come
const EDGE_SEE = 30000, EDGE_SPAN = 40000, EDGE_PANEL = 400, EDGE_H = 4000;
function drawWorldEdge(c, night) {
  const E = W.WORLD_LIMIT - 980, t = nowS();
  for (const [axis, sg] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
    const d = E - sg * (axis ? c.y : c.x); if (d > EDGE_SEE || d < -200) continue;
    const a = .6 * (1 - Math.max(0, d) / EDGE_SEE), along = axis ? c.x : c.y, s0 = Math.floor((along - EDGE_SPAN / 2) / EDGE_PANEL) * EDGE_PANEL;
    const P = (s, z) => axis ? { x: s, y: sg * E, z } : { x: sg * E, y: s, z };
    const T = 70, gap = 280, ph = (t * 90) % gap;   // the stripes drift upward
    emitLevel = night ? 160 : 0;
    for (let s = s0; s < s0 + EDGE_SPAN; s += EDGE_PANEL) {
      const sm = Math.min(Math.max(s, -E), E), se = Math.min(s + EDGE_PANEL, E); if (se <= sm) continue;
      const g0 = groundZ(axis ? sm : sg * E, axis ? sg * E : sm) - 20, g1 = groundZ(axis ? se : sg * E, axis ? sg * E : se) - 20, w = se - sm;
      fp([P(sm, g0), P(se, g1), P(se, g1 + EDGE_H), P(sm, g0 + EDGE_H)], `rgba(70,170,235,${(a * .3).toFixed(3)})`);
      // 45-degree stripes, cut at the panel's foot and top
      for (let z = ((sm + ph) % gap + gap) % gap - Math.ceil((w + T) / gap) * gap; z < EDGE_H; z += gap) {   // (a stripe rises with s: continuous across panels)
        const lo = k => Math.min(Math.max(z + k, 0), EDGE_H), A = lo(0), B = lo(w), C = lo(w + T), D = lo(T);
        if (C <= 0 || A >= EDGE_H || (C - B < .5 && D - A < .5)) continue;
        fp([P(sm, g0 + A), P(se, g1 + B), P(se, g1 + C), P(sm, g0 + D)], `rgba(60,160,230,${a.toFixed(3)})`);
      }
    }
    emitLevel = 0;
  }
}
function drawCivicSite(R, C, night) {
  if (!CIVIC_FENCE.has(C.mission)) return;
  const live = CIVIC_LIVE.has(C.mission), t = nowS();
  for (const f of R.fence) {
    const L = Math.hypot(f.bx - f.ax, f.by - f.ay); if (L < 1) continue;
    const n = Math.max(1, Math.round(L / 30)), ux = (f.bx - f.ax) / L, uy = (f.by - f.ay) / L, ang = Math.atan2(uy, ux), g = groundZ((f.ax + f.bx) / 2, (f.ay + f.by) / 2);
    for (let i = 0; i <= n; i++) { const q = { x: f.ax + ux * L * i / n, y: f.ay + uy * L * i / n }; worldBox(q, ang, 1.4, 1.4, g, g + 24, '#6f747a'); worldBox(q, ang, 3, 1.2, g + 23, g + 25, '#2a2e33'); }
    fp([{ x: f.ax, y: f.ay, z: g + 1 }, { x: f.bx, y: f.by, z: g + 1 }, { x: f.bx, y: f.by, z: g + 22 }, { x: f.ax, y: f.ay, z: g + 22 }], live ? 'rgba(120,200,255,.26)' : 'rgba(130,136,142,.22)');
    for (const z of [8, 15, 22]) { if (live) emitLevel = 140; worldBox({ x: (f.ax + f.bx) / 2, y: (f.ay + f.by) / 2 }, ang, L, .4, g + z - .3, g + z + .3, live ? '#7fd4ff' : '#4c5258'); emitLevel = 0; }
    if (live && L > 60) { const k = Math.floor(t * 3 + f.ax) % (n + 1), q = { x: f.ax + ux * L * k / n, y: f.ay + uy * L * k / n }; emitLevel = 255; worldBox(q, ang, 2.6, 2.6, g + 21, g + 23.6, (t * 7 % 1) < .5 ? '#e8f8ff' : '#62c8ff'); emitLevel = 0; }
    // the warning plates on the long runs
    if (L > 120) { const m = { x: (f.ax + f.bx) / 2 - uy * .8, y: (f.ay + f.by) / 2 + ux * .8 }; worldBox(m, ang, 8, .4, g + 11, g + 17, live ? '#ffd84a' : '#8a7a3a'); }
  }
}
function drawGuard(id, x, y, a, down, look, aim) {
  const p = guardPeds.get(id) || { who: id, phase: 0, speed: 0, panic: 0, down: 0, ...look };
  guardPeds.set(id, p); p.x = x; p.y = y; p.a = a; p.down = down ? 1 : 0; p.speed = 0;
  if (inFrustum(x, y, 20)) drawPerson(p, 2);
  if (!down) { const g = groundZ(x, y), h = at({ x, y }, a, 2.5, 2.2); worldBox(h, a, 6, .9, g + 11, g + 12, '#2c3138'); emitLevel = aim ? 255 : 120; worldBox(at(h, a, 3), a, .5, .5, g + 11.2, g + 11.8, '#ff7a1a'); emitLevel = 0; }
}
const guardPeds = new Map();
// a fight's site (lesson 3's yard, lesson 4's plant): what lessons.js adds to it (parts the world already draws are
// `keep`), its panel, and its guards at their posts until the fight
const SITE_MISSION = { raid: 'load-raid', plant: 'induction-raid', civic: 'short-raid', farx: 'far-fight' };
// (v22.3) City Hall's plaza: the operator's things are there from Harold's call; the fence until the fight is won
const CIVIC_LIVE = new Set(['short', 'short-fence']), CIVIC_FENCE = new Set(['short', 'short-fence', 'short-raid']);
function drawFightSite(R, key, night) {
  const g = groundZ(R.cx, R.cy), C = status.campaign, mission = SITE_MISSION[key];
  if (key === 'civic') { if (!C || !(C.done.includes('induction-done') || CIVIC_FENCE.has(C.mission))) return; drawCivicSite(R, C, night); }
  if (key === 'raid') fp([{ x: R.x + 4, y: R.y + 4, z: g + 1.4 }, { x: R.x + R.w - 4, y: R.y + 4, z: g + 1.4 }, { x: R.x + R.w - 4, y: R.y + R.h - 4, z: g + 1.4 }, { x: R.x + 4, y: R.y + R.h - 4, z: g + 1.4 }], '#6f6b63');
  if (!R.own && key !== 'civic') for (const f of R.fence) {   // (a lot with a fence of its own keeps it: the game draws that one)
    const L = Math.hypot(f.bx - f.ax, f.by - f.ay), n = Math.max(1, Math.round(L / 30)), ux = (f.bx - f.ax) / L, uy = (f.by - f.ay) / L, ang = Math.atan2(uy, ux);
    for (let i = 0; i <= n; i++) worldBox({ x: f.ax + ux * L * i / n, y: f.ay + uy * L * i / n }, ang, 1.2, 1.2, g, g + 26, '#8c9196');
    const mx = (f.ax + f.bx) / 2, my = (f.ay + f.by) / 2;
    worldBox({ x: mx, y: my }, ang, L, .6, g + 25, g + 26, '#8c9196');
    fp([{ x: f.ax, y: f.ay, z: g + 1 }, { x: f.bx, y: f.by, z: g + 1 }, { x: f.bx, y: f.by, z: g + 25 }, { x: f.ax, y: f.ay, z: g + 25 }], 'rgba(150,156,162,.28)');
    worldBox({ x: mx - uy * .8, y: my + ux * .8 }, ang, 7, .4, g + 12, g + 18, '#e6d24a');
  }
  for (const p of R.parts) {
    if (p.keep) continue;
    const q = { x: p.x + p.w / 2, y: p.y + p.h / 2 };
    if (p.kind === 'transformer') {
      worldBox(q, 0, p.w + 3, p.h + 3, g, g + 2, '#9a9892'); worldBox(q, 0, p.w, p.h, g + 2, g + p.z, '#7b8879', '#6a7668');
      const along = p.w > p.h; for (const o of [-6, -2, 2, 6]) for (const s of [-1, 1]) worldBox(along ? { x: q.x + o, y: q.y + s * (p.h / 2 + .6) } : { x: q.x + s * (p.w / 2 + .6), y: q.y + o }, 0, along ? 1 : 3, along ? 3 : 1, g + 4, g + p.z - 3, '#6f7b6d');
      for (const o of [-5, 0, 5]) { const b = along ? { x: q.x + o, y: q.y } : { x: q.x, y: q.y + o }; worldBox(b, 0, 1.6, 1.6, g + p.z, g + p.z + 8, '#8a4f32'); worldBox(b, 0, 2.4, 2.4, g + p.z + 8, g + p.z + 9, '#c9c9c4'); }
    } else if (p.kind === 'hut') {
      worldBox(q, 0, p.w, p.h, g, g + p.z, '#b5ae9f', '#55585b');
      const d = { x: R.panel.x, y: R.panel.y }, dx = d.x - q.x, dy = d.y - q.y, a = Math.atan2(dy, dx), e = at(q, a, Math.abs(dx) > Math.abs(dy) ? p.w / 2 + .3 : p.h / 2 + .3);
      worldBox(e, a + Math.PI / 2, 8, .4, g, g + 20, '#59626b');
      const won = C && C.raid === 'won'; emitLevel = 220; worldBox(at(e, a, .5), a + Math.PI / 2, 3, 1, g + 21, g + 22.5, won && C.mission === mission ? ((nowS() % 1) < .5 ? '#39ff9c' : '#1a6a40') : night ? '#ffe2a0' : '#9a9a8a'); emitLevel = 0;
    } else if (p.kind === 'gantry') worldBox(q, 0, p.w, p.h, g, g + p.z, '#8b9096');
    else if (p.kind === 'barrier') { worldBox(q, 0, p.w, p.h, g, g + p.z - 2, '#a9a59b', '#b8b4aa'); worldBox(q, 0, p.w * .8, p.h * .6, g + p.z - 2, g + p.z, '#b8b4aa'); }
    else if (p.kind === 'planter') { worldBox(q, 0, p.w, p.h, g, g + p.z, '#a9a59b', '#b8b4aa'); ellipsoidW({ x: q.x, y: q.y, z: g + p.z + 2 }, [1, 0], [0, 1], p.w * .42, p.h * .42, 6, 8, 3, '#3f6b3a', 0, Math.PI / 2); }
    else if (p.kind === 'bench') { worldBox(q, 0, p.w, p.h, g + 3, g + 4.2, '#6b4a2e'); for (const s of [-1, 1]) worldBox(p.w > p.h ? { x: q.x + s * p.w * .38, y: q.y } : { x: q.x, y: q.y + s * p.h * .38 }, 0, 1.2, 1.2, g, g + 3, '#3a3d40'); }
    else if (p.kind === 'cabinet') { const won = C && C.mission === 'short-fence'; worldBox(q, 0, p.w, p.h, g, g + p.z, '#5d6b62', '#4b574f'); emitLevel = 220; worldBox({ x: q.x, y: q.y + p.h / 2 + .3 }, 0, 3, .6, g + p.z - 3, g + p.z - 1.6, won ? ((nowS() % 1) < .5 ? '#ffb23e' : '#6a4a10') : '#3a3a3a'); emitLevel = 0; }
    else if (p.kind === 'flood') {
      const lit = C && (CIVIC_LIVE.has(C.mission) || (key === 'farx' && C.mission === 'far-fight')), hz = g + p.z, a = Math.atan2(R.cy - q.y, R.cx - q.x);
      worldBox(q, 0, p.w, p.h, g, hz, '#5a5f66'); worldBox(at(q, a, 3), a, 6, 8, hz - 3, hz + 2, '#2c3036');
      if (lit) { emitLevel = 255; worldBox(at(q, a, 6.4), a, .6, 7, hz - 2.4, hz + 1.4, '#fff6d8'); emitLevel = 0; const c0 = at(q, a, 90), pts = []; for (let i = 0; i < 16; i++) { const b = i / 16 * Math.PI * 2; pts.push({ x: c0.x + Math.cos(b) * 80, y: c0.y + Math.sin(b) * 80, z: groundZ(c0.x, c0.y) + 1.2 }); } fp(pts, 'rgba(255,246,210,.14)'); }
    }
    else if (p.kind === 'van') {   // (v22.7) the operator's vans across the lanes: a box body, a lower cab at one end
      const along = p.w > p.h, L = along ? p.w : p.h, Wd = along ? p.h : p.w, ang = along ? 0 : Math.PI / 2, ca = Math.cos(ang), sa = Math.sin(ang);
      worldBox({ x: q.x - ca * L * .12, y: q.y - sa * L * .12 }, ang, L * .76, Wd, g + 3, g + p.z, '#2b2f36', '#33383f');
      worldBox({ x: q.x + ca * L * .38, y: q.y + sa * L * .38 }, ang, L * .24, Wd, g + 3, g + p.z * .7, '#2b2f36', '#3a3f47');
      worldBox({ x: q.x + ca * L * .5, y: q.y + sa * L * .5 }, ang, .4, Wd * .8, g + p.z * .4, g + p.z * .66, '#111418');
      for (const f of [-.32, .32]) for (const s2 of [-1, 1]) worldBox({ x: q.x + ca * L * f - sa * s2 * Wd * .5, y: q.y + sa * L * f + ca * s2 * Wd * .5 }, ang, 6, 1.2, g, g + 6, '#141414');
      worldBox({ x: q.x - ca * L * .12 - sa * Wd * .505, y: q.y - sa * L * .12 + ca * Wd * .505 }, ang, L * .5, .2, g + p.z * .45, g + p.z * .62, '#e6d24a');
    }
    else if (p.kind === 'crate') worldBox(q, 0, p.w, p.h, g, g + p.z, '#7a6a4f', '#8a7a5c');
    else if (p.kind === 'drum') { prismW({ x: q.x, y: q.y, z: g }, { x: q.x, y: q.y, z: g + p.z }, p.w / 2, p.w / 2, 10, shadeN(0, 0, 1), '#7a5a3a', null, 0, true); }
  }
  // the gantry's beam between its posts (lesson 3's yard)
  const gp = R.parts.filter(p => p.kind === 'gantry'); if (gp.length === 2) { const a = { x: gp[0].x + 1.5, y: gp[0].y + 1.5 }, b = { x: gp[1].x + 1.5, y: gp[1].y + 1.5 }; worldBox({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, Math.atan2(b.y - a.y, b.x - a.x), Math.hypot(b.x - a.x, b.y - a.y) + 2, 2, g + 42, g + 45, '#8b9096'); }
  // the plant's panel: a cabinet in front of the transformer bay, its light blinking green once the plant is quiet
  if (R.bay) {
    const a = Math.atan2(R.panel.y - R.bay.y, R.panel.x - R.bay.x), pg = groundZ(R.panel.x, R.panel.y), won = C && C.fightAt === key && C.raid === 'won';
    worldBox(R.panel, a + Math.PI / 2, 9, 4, pg, pg + 15, '#5d6b62', '#4b574f');
    emitLevel = 220; worldBox(at(R.panel, a, 2.2), a + Math.PI / 2, 2.4, .6, pg + 12, pg + 13.4, won && C.mission === mission ? ((nowS() % 1) < .5 ? '#39ff9c' : '#1a6a40') : night ? '#ff7a3a' : '#9a6a4a'); emitLevel = 0;
  }
  // the guards: at their posts before a fight (facing the gate), lying where they fell after it
  if (cb.on || !C || C.mission !== mission) return;
  if (C.raid === 'won') { for (const d of status.raidDown || []) FLYERS.has(d.kind) ? drawFlyer(d.kind, d.x, d.y, groundZ(d.x, d.y) + 1, 0, true) : drawGuard(d.id, d.x, d.y, 0, true, GUARD_LOOK[d.id === 'g1' ? 0 : 1]); return; }
  for (const q of R.posts) {
    const a = Math.atan2(R.door.y - q.y, R.door.x - q.x) + Math.sin(nowS() * .4 + q.x) * .6;
    if (FLYERS.has(q.kind)) drawFlyer(q.kind, q.x + Math.cos(nowS() * .5 + q.y) * 6, q.y + Math.sin(nowS() * .5 + q.x) * 6, g + 18 + Math.sin(nowS() * 2) * 1.2, nowS() * .3, false);
    else drawGuard(q.id, q.x, q.y, a, false, GUARD_LOOK[q.id === 'g1' ? 0 : 1], false);
  }
}

// ---- the fight on screen
const cb = { on: false, gridStr: '', grid: null, vis: '', seen: '', cursor: { cx: 0, cy: 0 }, tool: 'arc', side: 0, yaw: camYaw(0), seq: 0, anim: new Map(), fx: [], tapAt: null, result: null, hover: null, lastMine: false, view: null };
const CB_CELL = 15;
function cbFighter(id) { return cb.view && cb.view.fighters.find(f => f.id === id); }
function cbMe() { return cb.view && cb.view.fighters.find(f => f.side === 'player'); }
// the fight as combat.js wants it, from what the client is told (only the opponents in sight; the sim checks the rest)
function cbPseudo() { const V = cb.view; return { grid: cb.grid, fighters: V.fighters.map(f => ({ ...f, tools: f.tools || [] })), ox: V.ox, oy: V.oy }; }
function cbCentre(cx, cy) { const V = cb.view; return { x: V.ox + (cx + .5) * CB_CELL, y: V.oy + (cy + .5) * CB_CELL }; }
function cbPos(f) { const A = cb.anim.get(f.id); return A ? A : { ...cbCentre(f.cx, f.cy), a: f.face, moving: false }; }
function cbStart(C) {
  cb.on = true; cb.seq = 0; cb.anim.clear(); cb.fx.length = 0; cb.result = null; cb.gridStr = ''; cb.vis = cb.seen = '';
  for (const e of C.log) cb.seq = Math.max(cb.seq, e.s);
  const P = C.fighters.find(f => f.side === 'player'); cb.cursor = { cx: P.cx, cy: P.cy };
  cb.side = bestSide(P.cx, P.cy, C.n / 2, C.n / 2); cb.yaw = camYaw(cb.side);
  cb.tool = (P.tools || []).includes('arc') ? 'arc' : 'baton';
  document.body.classList.add('combat'); $('combatHUD').classList.remove('hidden');
  if (document.pointerLockElement) document.exitPointerLock?.();
  keys = Object.create(null); dragging = false; touchSet = ''; sfx.walkie();
}
function cbStop() {
  cb.on = false; cb.view = null; GLR.setCombat(null); document.body.classList.remove('combat'); $('combatHUD').classList.add('hidden'); touchSet = ''; sceneCam = null;
}
function updateCombat(dt) {
  const C = status.combat;
  if (!C) { if (cb.on) cbStop(); return; }
  if (!cb.on) cbStart(C);
  cb.view = C;
  if (C.grid !== cb.gridStr) { cb.gridStr = C.grid; cb.grid = Array.from(C.grid, ch => +ch); }
  if (C.vis !== cb.vis || C.seen !== cb.seen) { cb.vis = C.vis; cb.seen = C.seen; GLR.setCombat(fogBytes(C.vis, C.seen, C.n), C.n); }
  // what happened since last frame: walks to play, bolts, falls
  for (const e of C.log) {
    if (e.s <= cb.seq) continue; cb.seq = e.s;
    const f = e.id && cbFighter(e.id);
    if (e.k === 'move' && f) { const A = cb.anim.get(e.id) || { ...cbCentre(e.path[0][0], e.path[0][1]), a: f.face }; const prev = cb.anim.get(e.id); A.path = (prev && prev.path ? prev.path : []).concat(e.path.map(([x, y]) => cbCentre(x, y))); A.moving = true; cb.anim.set(e.id, A); }
    else if (e.k === 'shot') {
      const from = f ? cbPos(f) : null, t = cbFighter(e.at), to = t ? cbPos(t) : null;
      if (from && to) cb.fx.push({ k: 'bolt', from, to, hit: e.hit, t: 0, side: f.side, kind: f.kind, tool: e.tool, seed: e.s });
      if (t && t.side === 'player') cb.fx.push({ k: 'flash', t: 0 });
      cbFloat(to, e.hit ? (e.dmg ? `-${e.dmg}` : 'HIT') : 'MISS', e.hit ? (t && t.side === 'player' ? '#ff6a6a' : '#ffd36b') : '#9fb2c8');
      sfx.walkie(); if (e.hit) sfx.thud(140);
    }
    else if (e.k === 'pulse' && f) { cb.fx.push({ k: 'ring', at: cbPos(f), t: 0 }); sfx.surge(); }
    else if (e.k === 'down' && f) { cbFloat(cbPos(f), FLYERS.has(f.kind) ? 'SHORTED' : f.side === 'player' ? 'DOWN' : 'STUNNED', '#ff9b5c'); sfx.thud(300); }
    else if (e.k === 'over' && f) cbFloat(cbPos(f), 'OVERWATCH', '#8ab4ff');
    else if (e.k === 'trap') { cbFloat(cbCentre(e.cx, e.cy), 'COIL SET', '#19f3ff'); sfx.blip(); }   // (v22.2)
    else if (e.k === 'sprung') { cbFloat(cbCentre(e.cx, e.cy), 'CAUGHT', '#19f3ff'); cb.fx.push({ k: 'ring', at: cbCentre(e.cx, e.cy), t: 0, small: true }); sfx.surge(); }
    else if (e.k === 'stunned' && f) cbFloat(cbPos(f), 'LOSES A TURN', '#19f3ff');
    else if (e.k === 'round') bigText(`ROUND ${e.round}`, 'cb', 1);
    else if (e.k === 'end') { cb.result = e.result; bigText(e.result === 'won' ? 'YARD CLEARED' : e.result === 'lost' ? 'KNOCKED OUT' : 'SLIPPED AWAY', 'cb', 2); }
  }
  // walks: a square every 0.11 s, as the sim paces them
  for (const [id, A] of cb.anim) {
    const f = cbFighter(id); if (!f) { cb.anim.delete(id); continue; }
    if (A.path && A.path.length) {
      const T = A.path[0], dx = T.x - A.x, dy = T.y - A.y, d = Math.hypot(dx, dy), s = dt * CB_CELL / .11;
      if (d > .01) A.a = Math.atan2(dy, dx);
      if (d <= s) { A.x = T.x; A.y = T.y; A.path.shift(); } else { A.x += dx / d * s; A.y += dy / d * s; }
      A.moving = true;
    } else { const c = cbCentre(f.cx, f.cy); A.x = c.x; A.y = c.y; A.moving = false; A.a = f.face; cb.anim.delete(id); }
  }
  for (let i = cb.fx.length - 1; i >= 0; i--) { const F = cb.fx[i]; F.t += dt; if (F.t > (F.k === 'float' ? 1.2 : F.k === 'ring' ? .8 : .45)) cb.fx.splice(i, 1); }
  if (C.mine && !cb.lastMine) { const P = cbMe(); if (P) cb.cursor = cbFirstTarget() || { cx: P.cx, cy: P.cy }; }
  cb.lastMine = C.mine;
  { const want = camYaw(cb.side); let d = want - cb.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); cb.yaw += d * Math.min(1, dt * 6); }
  // the player's figure walks the path; the sim has already put you at its end
  const P = cbMe(); if (P) { const q = cbPos(P); localAvatar.x = q.x; localAvatar.y = q.y; localAvatar.a = q.a; localAvatar.speed = q.moving ? 60 : 0; }
  updateCombatHUD();
}
function cbFloat(at, text, col) { if (at) cb.fx.push({ k: 'float', at: { x: at.x, y: at.y }, text, col, t: 0 }); }
function cbFirstTarget() { const P = cbMe(), S = cbPseudo(); let best = null; for (const f of cb.view.fighters) if (f.side === 'foe' && !f.down) { const ch = hitChance(S, P, f, cb.tool) || 0; if (!best || ch > best.ch) best = { cx: f.cx, cy: f.cy, ch }; } return best && { cx: best.cx, cy: best.cy }; }
// the camera: raised behind the side you look from, 45 degrees down, on the fighter whose turn it is (or the cursor)
function combatCamPose() {
  const V = cb.view, cur = V.turn && V.turn !== '?' ? cbFighter(V.turn) : null, P = cbMe();
  let fx, fy;
  // on your turn the view stays on you; a cursor moved by keys or the pad pulls it halfway (never the mouse's: the
  // square under the pointer would slide as the view moved)
  if (V.mine || !cur) { const q = P ? cbPos(P) : cbCentre(cb.cursor.cx, cb.cursor.cy), c = cb.keyCursor ? cbCentre(cb.cursor.cx, cb.cursor.cy) : q; fx = (c.x + q.x) / 2; fy = (c.y + q.y) / 2; }
  else { const q = cbPos(cur); fx = q.x; fy = q.y; }
  const fz = V.z + 6, dist = 300, pitch = -.82, yaw = cb.yaw, hd = Math.cos(pitch) * dist;
  const focus = { x: fx, y: fy, z: fz };
  return { x: fx - Math.cos(yaw) * hd, y: fy - Math.sin(yaw) * hd, z: fz - Math.sin(pitch) * dist, focus, yaw, pitch, roll: 0 };
}
// the grid, the reach, the path, the cursor and cover, the fighters, the bolts
function drawCombat(c, night) {
  const V = cb.view; if (!V) return;
  const P = cbMe(), S = cbPseudo(), n = V.n, z0 = V.z;
  const gz = (cx, cy) => { const q = cbCentre(cx, cy); return groundZ(q.x, q.y) + .5; };
  const quad = (cx, cy, inset, col, lift = 0) => { const q = cbCentre(cx, cy), h = CB_CELL / 2 - inset, z = gz(cx, cy) + lift; fp([{ x: q.x - h, y: q.y - h, z }, { x: q.x + h, y: q.y - h, z }, { x: q.x + h, y: q.y + h, z }, { x: q.x - h, y: q.y + h, z }], col); };
  emitLevel = 160;
  // where you can walk this turn: blue for one action point, amber for two
  let R = null;
  // (v22.2) a jammer's field (where the arc caster won't fire), your coil, and where the coil could go
  for (const j of V.fighters) if (j.kind === 'jammer' && !j.down) for (let cy = Math.max(0, j.cy - 3); cy <= Math.min(n - 1, j.cy + 3); cy++) for (let cx = Math.max(0, j.cx - 3); cx <= Math.min(n - 1, j.cx + 3); cx++) if (Math.hypot(cx - j.cx, cy - j.cy) <= 3) quad(cx, cy, 1.6, 'rgba(255,43,214,.30)', .45);
  for (const t of V.traps || []) { quad(t.cx, t.cy, 3.2, 'rgba(25,243,255,.5)', .35); const q = cbCentre(t.cx, t.cy), z = gz(t.cx, t.cy); emitLevel = 255; worldBox(q, nowS() * 2, 3, 3, z + .4, z + 1.6, '#19f3ff'); emitLevel = 160; }
  if (P && V.mine && cb.tool === 'coil') for (let cy = Math.max(0, P.cy - 4); cy <= Math.min(n - 1, P.cy + 4); cy++) for (let cx = Math.max(0, P.cx - 4); cx <= Math.min(n - 1, P.cx + 4); cx++) if (cbCoilOk(P, cx, cy)) quad(cx, cy, 1.2, 'rgba(25,243,255,.30)');
  if (P && V.mine && V.opts && cb.tool !== 'coil') {
    R = reach(S, P, P.ap * CB_MOVE);
    for (const [k, cost] of R.cost) { const cx = k % n, cy = Math.floor(k / n); if (cx === P.cx && cy === P.cy) continue; quad(cx, cy, 1.2, cost <= CB_MOVE ? 'rgba(40,170,255,.46)' : 'rgba(255,178,62,.40)'); }
  }
  // the faint grid over the squares you have seen, and full cover marked dark
  for (let cy = 0; cy < n; cy++) for (let cx = 0; cx < n; cx++) {
    const i = cy * n + cx; if (V.seen[i] !== '1') continue;
    const v = cb.grid[i]; if (v === 1) quad(cx, cy, 5.5, 'rgba(255,214,107,.35)', .2);
    else if (!R || !R.cost.has(i)) quad(cx, cy, 6.8, 'rgba(160,200,230,.16)');
  }
  // the path to the cursor, and the cursor (red on an opponent, with your chance)
  const cur = cb.cursor, foe = V.fighters.find(f => f.side === 'foe' && !f.down && f.cx === cur.cx && f.cy === cur.cy);
  if (R && !foe) { const path = pathTo(R, P, cur.cx, cur.cy); if (path) for (const [x, y] of path) quad(x, y, 5.6, 'rgba(230,253,255,.85)', .3); }
  if (V.mine) {
    const col = foe ? '#ff4a5a' : '#e6fdff', q = cbCentre(cur.cx, cur.cy), h = CB_CELL / 2 - .6, z = gz(cur.cx, cur.cy) + .4, w = 1;
    for (const [ax, ay, bx, by] of [[-h, -h, h, -h + w], [-h, h - w, h, h], [-h, -h, -h + w, h], [h - w, -h, h, h]]) fp([{ x: q.x + ax, y: q.y + ay, z }, { x: q.x + bx, y: q.y + ay, z }, { x: q.x + bx, y: q.y + by, z }, { x: q.x + ax, y: q.y + by, z }], col);
    // cover beside the cursor: a short post for half, a tall one for full, on each side that has some
    if (!foe) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = cur.cx + dx, y = cur.cy + dy; if (x < 0 || y < 0 || x >= n || y >= n) continue; const v = cb.grid[y * n + x]; if (!v) continue; worldBox({ x: q.x + dx * (h - 1), y: q.y + dy * (h - 1) }, Math.atan2(dy, dx), 1.2, 7, z, z + (v === 2 ? 14 : 7), v === 2 ? '#39c6ff' : '#ffd36b'); }
  }
  emitLevel = 0;
  // the fighters (you are drawn as always, from localAvatar); opponents only as the sim sends them (in sight)
  for (const f of V.fighters) {
    if (f.side === 'player') continue;
    const q = cbPos(f), g = groundZ(q.x, q.y), aim = V.turn === f.id;
    if (FLYERS.has(f.kind)) drawFlyer(f.kind, q.x, q.y, f.down ? g + 1 : g + 18 + Math.sin(nowS() * 2 + f.cx) * 1.2, q.a, f.down);
    else drawGuard(f.id, q.x, q.y, q.a, f.down, GUARD_LOOK[f.id === 'g1' ? 0 : 1], aim);
    if (!f.down) { emitLevel = 220; for (let i = 0; i < f.max; i++) worldBox({ x: q.x + (i - (f.max - 1) / 2) * 2.2 * Math.cos(cb.yaw + Math.PI / 2), y: q.y + (i - (f.max - 1) / 2) * 2.2 * Math.sin(cb.yaw + Math.PI / 2) }, cb.yaw, 1.6, 1.6, g + 24, g + 25.4, i < f.hp ? '#ff4a5a' : '#3a1418'); emitLevel = 0; }
    if (f.over && !f.down) { emitLevel = 200; worldBox({ x: q.x, y: q.y }, nowS(), 2, 2, g + 27, g + 29, '#8ab4ff'); emitLevel = 0; }
  }
  if (P && P.over) { const q = cbPos(P), g = groundZ(q.x, q.y); emitLevel = 200; worldBox(q, nowS(), 2, 2, g + 22, g + 24, '#8ab4ff'); emitLevel = 0; }
  // the bolts: a jagged line of light, cyan for you and orange for them, ending wide of the mark on a miss
  for (const F of cb.fx) {
    if (F.k === 'ring') { const r = F.small ? 4 + F.t / .8 * 14 : 8 + F.t / .8 * TOOL_PULSE_R * CB_CELL, g = groundZ(F.at.x, F.at.y) + 8, pts = []; for (let i = 0; i < 24; i++) { const b = i / 24 * Math.PI * 2; pts.push({ x: F.at.x + Math.cos(b) * r, y: F.at.y + Math.sin(b) * r, z: g }); } emitLevel = 255; fp(pts, `rgba(120,240,255,${(.45 * (1 - F.t / .8)).toFixed(3)})`); emitLevel = 0; continue; }
    if (F.k !== 'bolt') continue;
    const melee = F.tool === 'baton' || F.tool === 'stick', a = F.from, b = F.to, ga = groundZ(a.x, a.y) + (FLYERS.has(F.kind) ? 19 : 12), gb = groundZ(b.x, b.y) + 11;
    const mx = F.hit ? 0 : (hash2(F.seed, 1) - .5) * 30, my = F.hit ? 0 : (hash2(F.seed, 2) - .5) * 30;
    const col = F.side === 'player' ? '#7ff6ff' : '#ffb35a', N2 = melee ? 2 : 9, pts = [];
    for (let i = 0; i <= N2; i++) { const t = i / N2, j = i && i < N2 ? (hash2(F.seed + Math.floor(F.t * 30), i) - .5) * 3.5 : 0; pts.push({ x: a.x + (b.x + mx - a.x) * t + j, y: a.y + (b.y + my - a.y) * t - j, z: ga + (gb - ga) * t + j * .6 }); }
    emitLevel = 255;
    for (let i = 1; i < pts.length; i++) { const p0 = pts[i - 1], p1 = pts[i], w = .5; fp([{ ...p0, z: p0.z - w }, { ...p1, z: p1.z - w }, { ...p1, z: p1.z + w }, { ...p0, z: p0.z + w }], col); fp([{ x: p0.x - w, y: p0.y, z: p0.z }, { x: p1.x - w, y: p1.y, z: p1.z }, { x: p1.x + w, y: p1.y, z: p1.z }, { x: p0.x + w, y: p0.y, z: p0.z }], col); }
    emitLevel = 0;
  }
  // a dark lid on every building the cut goes through, so it reads as a block from above
  { const cz = z0 + 30, cx = V.ox + n * CB_CELL / 2, cy = V.oy + n * CB_CELL / 2;
    W.buildingsNear(cx, cy, n * CB_CELL, b => { if (b.top <= cz + 1 || b.hollow) return; if (b.x > V.ox + n * CB_CELL || b.x + b.w < V.ox || b.y > V.oy + n * CB_CELL || b.y + b.h < V.oy) return; fp([{ x: b.x, y: b.y, z: cz }, { x: b.x + b.w, y: b.y, z: cz }, { x: b.x + b.w, y: b.y + b.h, z: cz }, { x: b.x, y: b.y + b.h, z: cz }], '#0b0d10'); }); }
}
const CB_MOVE = 6, TOOL_PULSE_R = 3.2;
const hash2 = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// floating words and your chance, on the 2D layer over the picture
function drawCombatLabels() {
  const V = cb.view; if (!V) return;
  ctx.save(); ctx.textAlign = 'center'; ctx.font = '800 13px ui-sans-serif,system-ui';
  for (const F of cb.fx) if (F.k === 'float') { const g = groundZ(F.at.x, F.at.y), q = project(F.at.x, F.at.y, g + 30 + F.t * 14, activeCamera); if (!q) continue; ctx.globalAlpha = 1 - F.t / 1.2; ctx.fillStyle = '#05070b'; ctx.fillText(F.text, q.x + 1, q.y + 1); ctx.fillStyle = F.col; ctx.fillText(F.text, q.x, q.y); }
  ctx.globalAlpha = 1;
  const P = cbMe(), foe = V.mine && V.fighters.find(f => f.side === 'foe' && !f.down && f.cx === cb.cursor.cx && f.cy === cb.cursor.cy);
  if (P && foe) {
    const S = cbPseudo(), ch = hitChance(S, P, foe, cb.tool), cov = coverAgainst(S, foe, P.cx, P.cy), q0 = cbCentre(foe.cx, foe.cy), q = project(q0.x, q0.y, groundZ(q0.x, q0.y) + 34, activeCamera);
    const jam = cb.tool === 'arc' && V.opts && V.opts.jammed;
    if (q) { const txt = ch ? `${ch}% · ${CB_TOOL_NAME[cb.tool]}${cov ? cov === 2 ? ' · FULL COVER' : ' · HALF COVER' : ''}` : jam ? 'JAMMED · ARC CASTER (get out of its field, or use the baton)' : `NO SHOT · ${CB_TOOL_NAME[cb.tool]}${cb.tool === 'baton' ? ' (get next to it)' : cb.tool === 'coil' ? ' (the coil goes on the ground)' : ''}`;
      const w = ctx.measureText(txt).width + 16; ctx.fillStyle = 'rgba(8,10,16,.82)'; ctx.fillRect(q.x - w / 2, q.y - 14, w, 22); ctx.fillStyle = ch ? '#ffd36b' : '#9fb2c8'; ctx.fillText(txt, q.x, q.y + 2); }
  }
  // (v22.2) the coil's tip on the square it would go on
  if (P && V.mine && cb.tool === 'coil' && !foe) {
    const okSq = cbCoilOk(P, cb.cursor.cx, cb.cursor.cy), q0 = cbCentre(cb.cursor.cx, cb.cursor.cy), q = project(q0.x, q0.y, groundZ(q0.x, q0.y) + 20, activeCamera);
    if (q) { const txt = okSq ? `SET THE COIL · ${TOOL_COST.coil} CHARGE` : 'TOO FAR, OR NOT OPEN GROUND'; const w = ctx.measureText(txt).width + 16; ctx.fillStyle = 'rgba(8,10,16,.82)'; ctx.fillRect(q.x - w / 2, q.y - 14, w, 22); ctx.fillStyle = okSq ? '#19f3ff' : '#9fb2c8'; ctx.fillText(txt, q.x, q.y + 2); }
  }
  // a fighter caught in a coil
  for (const f of V.fighters) if (f.stun && !f.down) { const q0 = cbPos(f), q = project(q0.x, q0.y, groundZ(q0.x, q0.y) + 30, activeCamera); if (q) { ctx.fillStyle = '#19f3ff'; ctx.fillText('⚡ CAUGHT', q.x, q.y); } }
  ctx.restore();
}
// (v22.2) a square the coil may go on: open, unoccupied, in sight, within 4 (the sim checks again)
function cbCoilOk(P, cx, cy) {
  const V = cb.view, i = cy * V.n + cx;
  if (cx < 0 || cy < 0 || cx >= V.n || cy >= V.n || cb.grid[i] !== 0 || V.vis[i] !== '1' || (cx === P.cx && cy === P.cy)) return false;
  if (V.fighters.some(f => !f.down && f.cx === cx && f.cy === cy)) return false;
  return Math.hypot(cx - P.cx, cy - P.cy) <= COIL_REACH;
}
const CB_TOOL_NAME = { arc: 'ARC CASTER', baton: 'BATON', pulse: 'PULSE', coil: 'COIL' };
// the HUD: the round's order along the top, your health, charge and action points, the tools, what to do
const CB_KIND_GLYPH = { player: '◆', guard: 'G', drone: 'D', jammer: 'J' };
let cbHudKey = '';
function updateCombatHUD() {
  const V = cb.view, P = cbMe(); if (!V || !P) return;
  const key = JSON.stringify([V.order, V.turn, V.round, P.hp, P.charge, P.ap, V.mine, cb.tool, V.opts, V.fighters.map(f => [f.id, f.hp, f.down]), padPrompts(), document.body.classList.contains('mobile')]);
  if (key === cbHudKey) return; cbHudKey = key;
  $('cbRound').textContent = `ROUND ${V.round}`;
  $('cbOrder').innerHTML = V.order.map(id => { const f = cbFighter(id); if (!f) return ''; return `<span class="cbchip ${f.side}${V.turn === id ? ' now' : ''}" title="${esc(id)}">${CB_KIND_GLYPH[f.kind] || '?'}<small>${f.side === 'player' ? 'YOU' : esc(id.toUpperCase())}</small></span>`; }).join('') + (V.turn === '?' ? '<span class="cbchip foe now">?<small>UNSEEN</small></span>' : '');
  $('cbHp').style.width = `${Math.round(P.hp / P.max * 100)}%`; $('cbHpT').textContent = `${P.hp}/${P.max}`;
  $('cbCharge').style.width = `${Math.round(P.charge)}%`; $('cbChargeT').textContent = `${Math.round(P.charge)}`;
  $('cbAp').innerHTML = [0, 1].map(i => `<i class="${i < (V.mine ? P.ap : 0) ? 'on' : ''}"></i>`).join('');
  const tools = (P.tools || []).filter(t => CB_TOOL_NAME[t]);
  $('cbTools').innerHTML = tools.map((t, i) => `<button class="cbtool${cb.tool === t ? ' sel' : ''}" data-cbact="tool:${t}"><b><span class="kbonly">${i + 1}</span><span class="padonly">X</span></b>${CB_TOOL_NAME[t]}<small>${TOOL_COST[t] ? `${TOOL_COST[t]} charge` : 'no charge'}</small></button>`).join('');
  const pad = padPrompts();
  $('cbHint').innerHTML = !V.mine ? (V.turn === '?' ? 'Something moves out of sight…' : V.turn ? 'Their move…' : '…')
    : pad ? 'Stick: square · <b>A</b> go / strike · <b>X</b> tool · ◀▶ targets · ▲ overwatch · <b>Y</b> end turn · LB/RB turn view' + (V.opts && V.opts.flee ? ' · ▼ slip away' : '')
    : cb.tool === 'coil' ? 'Click an open square within 4 to set the coil (one action) · <b>1</b> back to the arc caster · <b>Space</b> end turn'
    : (V.opts && V.opts.jammed ? '<b style="color:#ff2bd6">JAMMED</b> · the arc caster won\'t fire this close to the jammer · ' : '') + 'Click a square to walk, an opponent to strike · <b>1-4</b> tool · <b>Tab</b> next target · <b>O</b> overwatch · <b>Space</b> end turn · <b>Q/E</b> turn view' + (V.opts && V.opts.flee ? ' · <b>X</b> slip away' : '');
}
const TOOL_COST = { arc: 10, pulse: 35, baton: 0, coil: 20 };
const COIL_REACH = 4;
// one action, from whichever device
function combatDo(act) {
  const V = cb.view, P = cbMe(); if (!V || !P) return false;
  if (act === 'turn-left' || act === 'turn-right') { cb.side = (cb.side + (act === 'turn-left' ? 3 : 1)) % 4; return true; }
  if (act === 'recentre') { cb.cursor = { cx: P.cx, cy: P.cy }; cb.keyCursor = false; return true; }
  if (act.startsWith('tool:')) { const t = act.slice(5); if ((P.tools || []).includes(t)) { if (t === 'pulse' && V.mine) { sendAction({ t: 'combat', a: { k: 'pulse' } }); return true; } cb.tool = t; sfx.blip(); } return true; }
  if (act === 'tool-next') { const T = (P.tools || []).filter(t => t !== 'pulse'); cb.tool = T[(T.indexOf(cb.tool) + 1) % T.length] || cb.tool; sfx.blip(); return true; }
  if (act === 'target-next' || act === 'target-prev') {
    const F = V.fighters.filter(f => f.side === 'foe' && !f.down); if (!F.length) return true;
    const i = F.findIndex(f => f.cx === cb.cursor.cx && f.cy === cb.cursor.cy), j = (i + (act === 'target-next' ? 1 : F.length - 1) + (i < 0 ? 1 : 0)) % F.length;
    cb.cursor = { cx: F[j].cx, cy: F[j].cy }; cb.keyCursor = true; return true;
  }
  if (!V.mine) return false;
  if (act === 'over') { sendAction({ t: 'combat', a: { k: 'over' } }); return true; }
  if (act === 'end') { sendAction({ t: 'combat', a: { k: 'end' } }); return true; }
  if (act === 'flee') { sendAction({ t: 'combat', a: { k: 'flee' } }); return true; }
  if (act === 'confirm') {
    const foe = V.fighters.find(f => f.side === 'foe' && !f.down && f.cx === cb.cursor.cx && f.cy === cb.cursor.cy);
    if (cb.tool === 'coil') {   // (v22.2) the coil goes on an open square; then back to a strike tool
      if (foe || (cb.cursor.cx === P.cx && cb.cursor.cy === P.cy)) { toast('The coil goes on open ground.'); return true; }
      sendAction({ t: 'combat', a: { k: 'trap', cx: cb.cursor.cx, cy: cb.cursor.cy } }); cb.tool = (P.tools || []).includes('arc') ? 'arc' : 'baton'; return true;
    }
    if (foe) sendAction({ t: 'combat', a: { k: 'attack', target: foe.id, tool: cb.tool } });
    else if (cb.cursor.cx !== P.cx || cb.cursor.cy !== P.cy) sendAction({ t: 'combat', a: { k: 'move', cx: cb.cursor.cx, cy: cb.cursor.cy } });
    return true;
  }
  return false;
}
function cbMoveCursor(dx, dy) { cb.keyCursor = true; const [gx, gy] = cursorStep(cb.side, dx, dy), n = cb.view.n; cb.cursor = { cx: clamp(cb.cursor.cx + gx, 0, n - 1), cy: clamp(cb.cursor.cy + gy, 0, n - 1) }; }
function combatKey(code) {
  if (!cb.on) return false;
  if (code === 'Escape') return false;   // still pauses
  const a = CB_KEYS[code]; if (a) { combatDo(a); return true; }
  const m = CB_CURSOR_KEYS[code]; if (m) { cbMoveCursor(m[0], m[1]); return true; }
  return true;   // nothing else does anything in a fight
}
// the square under a screen point
function cbCellAt(sx, sy) {
  const V = cb.view, c = activeCamera; if (!V || !c) return null;
  const g = screenToGround(c, fPC, fPS, frameFocal, cw / 2, frameCenter, sx, sy, V.z); if (!g) return null;
  const cx = Math.floor((g.x - V.ox) / CB_CELL), cy = Math.floor((g.y - V.oy) / CB_CELL);
  return cx >= 0 && cy >= 0 && cx < V.n && cy < V.n ? { cx, cy } : null;
}
canvas.addEventListener('mousemove', e => { if (!cb.on || paused) return; const q = cbCellAt(e.clientX, e.clientY); if (q) { cb.cursor = q; cb.keyCursor = false; } });
canvas.addEventListener('click', e => { if (!cb.on || paused || lastInput === 'touch') return; const q = cbCellAt(e.clientX, e.clientY); if (q) { cb.cursor = q; combatDo('confirm'); } });
// touch: tap a square for the cursor, tap it again to go; a two-finger twist turns the view
canvas.addEventListener('touchstart', e => {
  if (!cb.on || paused) return;
  if (e.touches.length === 2) { const [a, b] = e.touches; cb.twist = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX); return; }
  const t = e.changedTouches[0], q = cbCellAt(t.clientX, t.clientY); if (!q) return;
  if (cb.tapAt && cb.tapAt.cx === q.cx && cb.tapAt.cy === q.cy && cb.cursor.cx === q.cx && cb.cursor.cy === q.cy) { combatDo('confirm'); cb.tapAt = null; }
  else { cb.cursor = q; cb.tapAt = q; }
}, { passive: true });
canvas.addEventListener('touchmove', e => { if (!cb.on || e.touches.length !== 2 || cb.twist === undefined) return; const [a, b] = e.touches, t = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX), d = Math.atan2(Math.sin(t - cb.twist), Math.cos(t - cb.twist)); if (Math.abs(d) > .5) { combatDo(d > 0 ? 'turn-right' : 'turn-left'); cb.twist = t; } }, { passive: true });
canvas.addEventListener('touchend', e => { if (e.touches.length < 2) cb.twist = undefined; }, { passive: true });
$('cbTools').addEventListener('click', e => { const b = e.target.closest('[data-cbact]'); if (b) combatDo(b.dataset.cbact); });
// the pad in a fight: the stick moves the cursor (repeating), the buttons as CB_PAD
const cbPadNav = { t: 0, dir: '' };
function combatPad(dt, edges, ax) {
  const x = ax(0), y = ax(1), dir = Math.abs(x) > .5 || Math.abs(y) > .5 ? `${Math.round(x)},${Math.round(-y)}` : '';
  if (dir && dir !== cbPadNav.dir) { cbPadNav.t = .35; const [dx, dy] = dir.split(',').map(Number); cbMoveCursor(dx, dy); }
  else if (dir) { cbPadNav.t -= dt; if (cbPadNav.t <= 0) { cbPadNav.t = .12; const [dx, dy] = dir.split(',').map(Number); cbMoveCursor(dx, dy); } }
  cbPadNav.dir = dir;
  for (const name of edges) { if (name === 'MENU') { pressKey('Escape'); continue; } const a = CB_PAD[name]; if (a) combatDo(a); }
}
// the commlink's hum over the cable: a tick that comes faster as the signal rises
let cableTickT = 0;
function updateCableHum(dt) {
  const C = status.campaign; if (!C || C.cable === undefined) return;
  const k = cableStrength(C.cable); if (k <= 0) return;
  if ((cableTickT -= dt) <= 0) { cableTickT = 1.4 - k * 1.15; sfx.beep(false); }
}
// ===========================================================================
// CONVERSATIONS (v21.2) — the sim owns the script; this draws whichever node it is on (status.scene),
// types it out, and sends back the choice. Also Harold on the street, and the light wave.
// ===========================================================================
let dlg = null;   // { node, chars }
let scenePed = null, sceneMode = null, waveU = null, waveKOut = 0, waveSeen = false;
// (v21.32) Harold running up or talking: you stand still and the scene camera frames the two of you
// (v21.33) how each scene's person looks (`ri` seeds the outfit)
const ACTOR_LOOK = {
  harold: { ri: 9171, shirt: '#ff7a1a', pants: '#232a36', skin: '#c9946c', hair: '#b8bcc6' },
  farad: { ri: 9244, shirt: '#3f9e5a', pants: '#2a2f38', skin: '#8d5a3b', hair: '#1c1612', longHair: true },
  ohm: { ri: 9310, shirt: '#3d5fa8', pants: '#3a3226', skin: '#d6a47e', hair: '#5a4632', longHair: false },
  henry: { ri: 9377, shirt: '#b5502e', pants: '#2b2b2b', skin: '#a8714f', hair: '#2a2018', longHair: false },   // (v22.3: Henry had Harold's look)
  joule: { ri: 9452, shirt: '#d8a21c', pants: '#2e3340', skin: '#e0b48e', hair: '#7a2e1c', longHair: true },
  baud: { ri: 9533, shirt: '#6b4a9e', pants: '#3b3630', skin: '#b7835e', hair: '#d9d6cf', longHair: false },   // (v22.5) the exchange's old hand
  shannon: { ri: 9611, shirt: '#2f8f7e', pants: '#1f2430', skin: '#6e4a33', hair: '#141110', longHair: true }   // (v22.8) the city's laid-off network engineer
};
// (v22.3) the others in a scene (the Society on City Hall's steps), from status.actors after the first
const crowdPeds = new Map();
function updateCrowd(dt) {
  const list = (status.actors || []).slice(1), seen = new Set();
  for (const A of list) {
    seen.add(A.id); let p = crowdPeds.get(A.id);
    if (!p) { p = { who: A.id, x: A.x, y: A.y, a: A.a, phase: 0, speed: 0, panic: 0, down: 0, ...(ACTOR_LOOK[A.id] || ACTOR_LOOK.harold) }; crowdPeds.set(A.id, p); }
    p.x = A.x; p.y = A.y; let da = A.a - p.a; da = Math.atan2(Math.sin(da), Math.cos(da)); p.a += da * Math.min(1, dt * 6);
  }
  for (const k of [...crowdPeds.keys()]) if (!seen.has(k)) crowdPeds.delete(k);
}
function sceneOn() { return !!scenePed && (sceneMode === 'run' || sceneMode === 'talk') && !currentVehicle; }
function dialogShow(node) {
  const sp = SPEAKERS[node.who] || SPEAKERS.sys, el = $('dialog');
  dlg = { node, chars: 0, tick: 0 }; dlgSel = 0; keys = Object.create(null); dragging = false;
  if (document.pointerLockElement) document.exitPointerLock?.();
  el.dataset.who = node.who; $('dlgGlyph').textContent = sp.glyph || '·'; $('dlgName').textContent = sp.name; $('dlgTag').textContent = sp.tag;
  el.classList.remove('hidden');
  $('dlgText').classList.toggle('action', node.who === 'sys');
  $('dlgText').textContent = '';
  const box = $('dlgChoices'); box.innerHTML = '';
  (node.choices || []).forEach((t, i) => {
    const b = document.createElement('button'); b.className = 'dlgchoice'; b.type = 'button'; b.innerHTML = `<kbd>${i + 1}</kbd><span></span>`; b.lastChild.textContent = t;
    b.addEventListener('click', () => dialogPick(i)); box.appendChild(b);
  });
  dialogHighlight();
  box.style.display = 'none';
  $('dlgFoot').classList.toggle('hide', !!node.wait || !!node.choices);
  el.classList.toggle('hidden', !!node.wait);   // a beat that plays out (the lights going on): the box gets out of the way
  $('dlgFoot').innerHTML = `<kbd>${padPrompts() ? 'A' : 'E'}</kbd> ${node.end ? 'CLOSE' : 'CONTINUE'}`;
}
// (v21.34) with a pad, the choice the D-pad is on is lit and A picks it
function dialogHighlight() { [...$('dlgChoices').children].forEach((b, i) => b.classList.toggle('sel', padPrompts() && i === dlgSel)); }
// the last device used changes the prompts: the dialogue's footer and choices, and the help card's rows
function promptsChanged() {
  document.body.classList.toggle('padprompts', padPrompts());
  if (dlg) { const f = $('dlgFoot'); if (f.firstChild) f.firstChild.textContent = padPrompts() ? 'A' : 'E'; dialogHighlight(); }
}
function dialogClose() { dlg = null; $('dialog').classList.add('hidden'); keys = Object.create(null); }
function dialogPick(i) { if (!dlg) return; const n = dlg.node; if (n.wait || (n.choices && !n.choices[i])) return; if (dlg.chars < n.text.length) return; sendAction({ t: 'scene', i }); sfx.blip(); }
function dialogKey(code) {
  if (!dlg) return; const n = dlg.node;
  if (code === 'KeyE' || code === 'Space' || code === 'Enter') {
    if (dlg.chars < n.text.length) { dlg.chars = n.text.length; return; }
    if (!n.choices && !n.wait) dialogPick(0);
  } else if (/^Digit[1-9]$/.test(code) && n.choices) dialogPick(+code.slice(5) - 1);
}
// the lease is counted in sim seconds; the clock runs CLOCK_RATE game minutes per second
function leaseText(L) {
  if (!L) return '';
  const gm = L.left * CLOCK_RATE, d = Math.floor(gm / 1440), h = Math.floor(gm % 1440 / 60), m = Math.floor(gm % 60);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}
function updateScene(dt) {
  const S = status.scene;
  if (S && (!dlg || dlg.node.id !== S.id)) dialogShow(S); else if (!S && dlg) dialogClose();
  if (dlg) {
    const n = dlg.node, len = n.text.length, was = dlg.chars;
    if (was < len) { dlg.chars = Math.min(len, was + dt * 62); const k = Math.floor(dlg.chars); if (k !== Math.floor(was)) { $('dlgText').textContent = n.text.slice(0, k); if (k % 3 === 0 && n.who !== 'sys') sfx.blip(); } }
    else if (n.choices && $('dlgChoices').style.display === 'none') $('dlgChoices').style.display = 'flex';
  }
  // the person in the scene (Harold, or since v21.33 an Electron at their door), from the sim's actor list
  const A = (status.actors || [])[0];
  if (A) {
    if (scenePed && scenePed.who !== A.id) scenePed = null;
    if (!scenePed) scenePed = { who: A.id, x: A.x, y: A.y, a: A.a, phase: 0, speed: 0, panic: 0, down: 0, ...(ACTOR_LOOK[A.id] || ACTOR_LOOK.harold) };
    const dx = A.x - scenePed.x, dy = A.y - scenePed.y, d = Math.hypot(dx, dy);
    if (d > 400) { scenePed.x = A.x; scenePed.y = A.y; } else { const k = Math.min(1, dt * 12); scenePed.x += dx * k; scenePed.y += dy * k; }
    let da = A.a - scenePed.a; da = Math.atan2(Math.sin(da), Math.cos(da)); scenePed.a += da * Math.min(1, dt * 10);
    scenePed.speed = A.sp || 0; scenePed.phase += dt * strideRate(scenePed.speed); sceneMode = A.m || null;
  } else { scenePed = null; sceneMode = null; }
  updateCrowd(dt);
  // the light wave: the lights snap to "on" at the source and the shader keeps the rest of the city dark until the front passes
  const Wv = status.campaign && status.campaign.wave;
  if (Wv) { if (!waveSeen) { waveSeen = true; waveKOut = gridK; gridK = 1; } waveU = [Wv.x, Wv.y, Wv.age * Wv.speed * (1 + Wv.age / 6), waveKOut]; }
  else { waveSeen = false; waveU = null; }
}
// ===========================================================================
// CONSOLES — a terminal inside a building opens a challenge here. The answer goes to the sim, which
// alone decides whether it is right (offline it is the same code in this tab).
// ===========================================================================
let consoleUI = null;   // { id, puzzle, rot[], sel, awaiting }
const CON_TILE = 64, CON_DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const CONSOLE_TEXT = {
  relay: ['MUNICIPAL RELAY · CABINET 4', 'Turn the couplers (click or Space) until the feed on the left reaches the output on the right.'],
  continuity: ['RESIDENTIAL FEEDER · STREET CABINET', 'Click two terminals to test between them: a beep means every link between them is whole. Then click the open link to replace it.'],
  resistance: ['COMMERCIAL FEEDER · STREET CABINET', 'Click a breaker on each shop\'s row (or arrows and 1 to 3) until no breaker is over its rating. Amps = 240 V ÷ the load\'s resistance.'],
  load: ['REGIONAL SUBSTATION · SWITCHGEAR', 'Move every feeder off the EXPORT line onto the town\'s two transformers (click, or arrows and 1 to 3) without taking either over its rating.'],
  short: ['CITY HALL · FENCE CABINET', 'Pick a point on the fence\'s run (↑ ↓ or click) to read the resistance to it, then SHORT HERE (Enter). Amps = 240 V ÷ the resistance. Trip the fence\'s breaker, not the civic one.'],
  splice: ['TELEPHONE EXCHANGE · SPLICE TRAY', 'Pick a near strand (↑ ↓), give it the far strand of its own colour (◀ ▶), then Enter: line the cores up on the splicer (arrows) and FUSE (Enter). Every splice under 0.07 dB.'],
  'far-splice': ['FAR EXCHANGE · THE FAR END', 'Splice the cable from Port Meridian to the far pigtails: every strand to its own colour (find it in the far tube by place), lined up under 0.07 dB. Then put the far receiver (RX) on the strand your transmitter in Port Meridian lights, and bring the link up.'],
  budget: ['TELEPHONE EXCHANGE · OPTICS', 'Pick the optic (◀ ▶) whose launch power minus the loss lands inside the far receiver\'s window, with Baud\'s 3 dB over its sensitivity. Put TX on the strand the far tag names (look its place up in the far tube). Then SEND LIGHT.'],
  address: ['TELEPHONE EXCHANGE · TERMINAL', 'Give each site a subnet that holds its hosts (two addresses in every subnet aren\'t usable), starting on a multiple of its own size, clear of the city\'s range and of each other; the link is a /30. Each gateway is its subnet\'s first usable address. Type, or pick (↑ ↓, then → or Tab); Enter runs. commit when done.'],
  induction: ['PLANT TRANSFORMER · TAP CHANGER', 'Set each winding\'s tap (◀ ▶) to the turns its load needs: a winding\'s volts = the primary\'s volts per turn × its turns. Change taps only with the core open, then close it. Never touch the primary.']
};
function openConsole(m) {
  if (consoleUI) return;
  if (m.id === 'continuity' || m.id === 'resistance' || m.id === 'load' || m.id === 'induction' || m.id === 'short' || m.id === 'splice' || m.id === 'budget' || m.id === 'far-splice' || m.id === 'address') return openLessonPanel(m);
  if (m.id !== 'relay') return;
  consoleHead('relay');
  const puzzle = createRelayPuzzle(m.seed, m.key);
  consoleUI = { id: m.id, puzzle, rot: puzzle.tiles.map(t => t.rotation), sel: puzzle.start[1] * puzzle.size + 1, awaiting: false };
  keys = Object.create(null); dragging = false;
  $('consoleOverlay').classList.remove('hidden'); if (document.pointerLockElement) document.exitPointerLock?.();
  drawConsole();
}
function consoleHead(id) { const T = CONSOLE_TEXT[id]; $('consoleOverlay').querySelector('.consolehead b').textContent = T[0]; $('consoleSub').textContent = T[1]; $('consoleOverlay').setAttribute('aria-label', T[0]); }
// (v21.33) the lesson panels. Continuity: 8 terminals and the 7 links between them, one open; you pick two terminals
// to test (`pick`), and a link to replace. Resistance: each shop's load on one of three breakers.
function openLessonPanel(m) {
  consoleHead(m.id);
  const C = consoleUI = { id: m.id, awaiting: false, sel: 0 };
  if (m.id === 'continuity') { C.puzzle = continuityPuzzle(m.seed); C.pick = -1; C.log = []; }
  else if (m.id === 'far-splice') { C.puzzle = farSplicePuzzle(m.seed); C.pair = Array(SPLICE_N).fill(-1); C.adj = Array.from({ length: SPLICE_N }, () => [0, 0]); C.loss = Array(SPLICE_N).fill(null); C.mode = 'rows'; C.stage = 'tray'; C.rx = 0; }   // (v22.7)
  else if (m.id === 'splice') { C.puzzle = splicePuzzle(m.seed, m.id); C.pair = Array(SPLICE_N).fill(-1); C.adj = Array.from({ length: SPLICE_N }, () => [0, 0]); C.loss = Array(SPLICE_N).fill(null); C.mode = 'rows'; }   // (v22.5)
  else if (m.id === 'address') { C.puzzle = addressPuzzle(m.seed); const N = nextCity(); C.term = createTerminal(C.puzzle, N && N.name ? { farcell: `${titleCase(N.name).toUpperCase()} CELL` } : {}); }   // (v22.8) the terminal
  else if (m.id === 'budget') { C.puzzle = budgetPuzzle(m.seed, m.id); C.optic = 0; C.tx = 0; C.sel = 0; }   // (v22.6) sel 0 the optic, 1 TX, 2 SEND
  else if (m.id === 'short') { C.puzzle = shortPuzzle(m.seed, m.id); C.sel = 0; C.read = new Set([0]); C.glow = -1; }   // (v22.3)
  else if (m.id === 'induction') { C.puzzle = inductionPuzzle(m.seed, m.id); C.taps = C.puzzle.start.slice(); C.core = 0; C.sel = 1; }   // (v22.2) sel 0 the core, 1..3 the windings
  else { C.puzzle = loadPuzzle(m.seed, m.id); C.assign = C.puzzle.start.slice(); }
  keys = Object.create(null); dragging = false;
  $('consoleOverlay').classList.remove('hidden'); if (document.pointerLockElement) document.exitPointerLock?.();
  drawConsole();
}
const CT_X = i => 28 + i * 56, CT_Y = 150;   // continuity: terminal i's place on the canvas
function lessonAct(i) {   // continuity: items alternate terminal (even) and link (odd); resistance: i = load * 3 + breaker
  const C = consoleUI; if (!C || C.awaiting || C.done) return;
  C.fault = null;
  if (C.id === 'induction') { inductionAct(i); return; }
  if (C.id === 'splice' || (C.id === 'far-splice' && C.stage === 'tray')) { spliceAct(i); return; }
  if (C.id === 'far-splice') {   // (v22.7) the patch: i: 'rx' (the other strand), 'link', 'tray' (back)
    if (i === 'tray') { C.stage = 'tray'; C.mode = 'rows'; sfx.blip(); }
    else if (i === 'rx') { C.rx = 1 - C.rx; C.fault = null; sfx.beep(false); }
    else if (i === 'link') { C.awaiting = true; sfx.blip(); sendAction({ t: 'console', id: C.id, rot: [...C.pair.flatMap((f, j) => [f, C.adj[j][0], C.adj[j][1]]), C.rx] }); }
    drawConsole(); return;
  }
  if (C.id === 'budget') {   // (v22.6) i: ['optic' | 'tx', ±1], 'send'
    if (i === 'send') { C.sel = 2; C.awaiting = true; sfx.blip(); sendAction({ t: 'console', id: C.id, rot: [C.optic, C.tx] }); }
    else if (i[0] === 'optic') { C.sel = 0; C.optic = (C.optic + i[1] + 3) % 3; sfx.beep(false); }
    else { C.sel = 1; C.tx = 1 - C.tx; sfx.beep(false); }
    drawConsole(); return;
  }
  if (C.id === 'short') {   // i: a point to read, or 'short'
    if (i === 'short') { C.awaiting = true; C.tried = C.sel; sfx.blip(); sendAction({ t: 'console', id: C.id, rot: [C.sel] }); }
    else { C.sel = i; C.read.add(i); C.glow = -1; sfx.beep(false); }
    drawConsole(); return;
  }
  if (C.id === 'continuity') {
    if (i % 2 === 0) {
      const t = i / 2;
      if (C.pick < 0 || C.pick === t) { C.pick = C.pick === t ? -1 : t; sfx.blip(); }
      else { const a = Math.min(C.pick, t), b = Math.max(C.pick, t), ok = probeContinuity(C.puzzle, a, b); C.log.unshift({ a, b, ok }); C.log.length = Math.min(C.log.length, 6); C.pick = -1; sfx.beep(ok); }
    } else { C.awaiting = true; C.tried = (i - 1) / 2; sendAction({ t: 'console', id: C.id, rot: [(i - 1) / 2] }); }
  } else {
    const L = Math.floor(i / 3), b = i % 3; C.assign[L] = b; C.sel = i; sfx.beep(false);
    if (loadCheck(C.puzzle, C.assign)) { C.awaiting = true; sendAction({ t: 'console', id: C.id, rot: C.assign.slice() }); }
  }
  drawConsole();
}
// (v22.2) the tap changer. i: 'core' (open or close it), 'primary' (touching the live side), or [winding, ±1]
function inductionAct(i) {
  const C = consoleUI, P = C.puzzle;
  const flash = why => { C.flash = performance.now(); C.fault = why; C.core = 0; C.taps = P.start.slice(); sfx.smash(.7); drawConsole(); setTimeout(drawConsole, 260); };
  if (i === 'primary') return flash('ARC FLASH · The primary is live. You never touch it. The panel is reset.');
  if (i === 'core') { C.core = C.core ? 0 : 1; sfx.knock(.8, C.core ? 1.2 : .8); }
  else { const [w, d] = i; if (C.core) return flash('ARC FLASH · A tap changed under load. Open the core first. The panel is reset.'); C.taps[w] = clamp(C.taps[w] + d, 0, TAPS.length - 1); sfx.blip(); }
  if (C.core && C.taps.every((t, k) => windingVolts(P, t, 1) === P.loads[k].volts)) { C.awaiting = true; sendAction({ t: 'console', id: C.id, rot: [...C.taps, 1] }); }
  drawConsole();
}
// (v22.5) the splice tray. i: ['row', k], ['strand', ±1], 'splicer', ['x' | 'y', ±1], 'fuse'
function spliceAct(i) {
  const C = consoleUI, P = C.puzzle, k = C.sel, [kind, d] = Array.isArray(i) ? i : [i, 0];
  if (kind === 'row') { C.sel = d; C.mode = 'rows'; sfx.blip(); }
  else if (kind === 'strand') { C.pair[k] = ((C.pair[k] < 0 ? (d > 0 ? -1 : 0) : C.pair[k]) + d + P.far.length) % P.far.length; C.loss[k] = null; C.mode = 'rows'; sfx.beep(false); }
  else if (kind === 'splicer') { if (C.pair[k] < 0) { C.fault = 'Pick the far strand first (◀ ▶).'; } else { C.mode = 'align'; sfx.blip(); } }
  else if (kind === 'x' || kind === 'y') { if (C.pair[k] >= 0) { const a = C.adj[k], j = kind === 'x' ? 0 : 1; a[j] = clamp(a[j] + d, -SPLICE_REACH, SPLICE_REACH); C.loss[k] = null; C.mode = 'align'; sfx.blip(); } }
  else if (kind === 'fuse') {
    if (C.pair[k] < 0) { C.fault = 'Pick the far strand first (◀ ▶).'; drawConsole(); return; }
    const near = FIBER_COLOURS[k][0], far = FIBER_COLOURS[P.far[C.pair[k]]][0];
    if (P.far[C.pair[k]] !== k) { C.fault = `BAUD: "That's ${far} on ${near}. Read the colours."`; C.mode = 'rows'; sfx.smash(.4); drawConsole(); return; }   // (back to the strands: the arrows pick again)
    const L = spliceLoss(P, k, C.adj[k][0], C.adj[k][1]); C.loss[k] = L; sfx.knock(.8, 1.4);
    if (L > P.limit) { C.fault = `${(L / 100).toFixed(2)} dB · over Baud's 0.07. Line the cores up and fuse again.`; drawConsole(); return; }
    C.mode = 'rows'; const next = C.loss.findIndex((x, j) => x === null || x > P.limit || C.pair[j] < 0 || P.far[C.pair[j]] !== j); if (next >= 0) C.sel = next;
    if (C.loss.every((x, j) => x !== null && x <= P.limit && C.pair[j] >= 0 && P.far[C.pair[j]] === j)) {
      if (C.id === 'far-splice') { C.stage = 'patch'; sfx.blip(); }   // (v22.7) spliced: on to the patch
      else { C.awaiting = true; sendAction({ t: 'console', id: C.id, rot: C.pair.flatMap((f, j) => [f, C.adj[j][0], C.adj[j][1]]) }); }
    }
  }
  drawConsole();
}
// (v22.8) the terminal: 'sel' ±1, 'take' (the picked suggestion, or i), 'back' (a token), 'enter' (take, or run a
// whole command), 'run'; typing comes from termKeyDown
function termAct(kind, i) {
  const C = consoleUI; if (!C || !C.term || C.awaiting || C.done) return;
  const T = C.term, L = termSuggest(T);
  if (kind === 'sel') { if (L.length) T.sel = (T.sel + i + L.length) % L.length; }
  else if (kind === 'take') { if (termAccept(T, i ?? T.sel)) sfx.blip(); }
  else if (kind === 'back') termBack(T);
  else if (kind === 'enter' || kind === 'run') {
    const { part } = termTokens(T.line), exact = L.some(s => s.tok.toLowerCase() === part.toLowerCase());
    if (kind === 'enter' && L.length && (!termComplete(T) || (part && !exact))) { termAccept(T); sfx.blip(); }
    else {
      const r = termRun(T);
      if (r && r.exit) { closeConsole(); return; }
      if (r && r.send) { C.awaiting = true; C.fault = null; sfx.blip(); sendAction({ t: 'console', id: C.id, rot: r.send }); }
      else sfx.beep(false);
    }
  }
  drawConsole();
}
function termKeyDown(e) {
  const k = e.key;
  if (k === 'Escape') { closeConsole(); return; }
  if (k === 'ArrowUp' || k === 'ArrowDown') termAct('sel', k === 'ArrowUp' ? -1 : 1);
  else if (k === 'Tab' || k === 'ArrowRight') termAct('take');
  else if (k === 'Enter') termAct('enter');
  else if (k === 'Backspace') { const C = consoleUI; if (C.awaiting || C.done) return; termErase(C.term); drawConsole(); }
  else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { const C = consoleUI; if (C.awaiting || C.done) return; termType(C.term, k); drawConsole(); }
}
function lessonKey(code) {
  const C = consoleUI;
  if (C.id === 'address') {   // (v22.8) the pad's route (D-pad, A): ↑ ↓ pick, → take, ← a token back, A: take or run
    if (code === 'ArrowUp' || code === 'ArrowDown') termAct('sel', code === 'ArrowUp' ? -1 : 1);
    else if (code === 'ArrowRight') termAct('take'); else if (code === 'ArrowLeft') termAct('back');
    else if (code === 'Space' || code === 'Enter') termAct('enter');
    return;
  }
  if (C.id === 'budget') {   // (v22.6) ↑ ↓ the row, ◀ ▶ change it, Enter: the next row, or SEND LIGHT
    const L = code === 'ArrowLeft' || code === 'KeyA', R = code === 'ArrowRight' || code === 'KeyD';
    if (code === 'ArrowUp' || code === 'KeyW') C.sel = Math.max(0, C.sel - 1); else if (code === 'ArrowDown' || code === 'KeyS') C.sel = Math.min(2, C.sel + 1);
    else if ((L || R) && C.sel < 2) { lessonAct([C.sel ? 'tx' : 'optic', R ? 1 : -1]); return; }
    else if (code === 'Space' || code === 'Enter') { if (C.sel === 2) lessonAct('send'); else C.sel++; }
    else return;
    drawConsole(); return;
  }
  if (C.id === 'far-splice' && C.stage === 'patch') {   // (v22.7) ◀ ▶ the RX strand, Enter: LINK UP, Backspace: back to the tray
    if (code === 'ArrowLeft' || code === 'KeyA' || code === 'ArrowRight' || code === 'KeyD' || code === 'ArrowUp' || code === 'KeyW' || code === 'ArrowDown' || code === 'KeyS') lessonAct('rx');
    else if (code === 'Space' || code === 'Enter') lessonAct('link'); else if (code === 'Backspace') lessonAct('tray');
    return;
  }
  if (C.id === 'splice' || C.id === 'far-splice') {   // (v22.5) rows: ↑ ↓ a strand, ◀ ▶ its partner, Enter the splicer; the splicer: arrows move the core, Enter fuses
    const L = code === 'ArrowLeft' || code === 'KeyA', R = code === 'ArrowRight' || code === 'KeyD', U = code === 'ArrowUp' || code === 'KeyW', D = code === 'ArrowDown' || code === 'KeyS', go = code === 'Space' || code === 'Enter';
    if (C.mode === 'align') { if (L || R) lessonAct(['x', R ? 1 : -1]); else if (U || D) lessonAct(['y', D ? 1 : -1]); else if (go) lessonAct('fuse'); return; }
    if (U || D) lessonAct(['row', clamp(C.sel + (D ? 1 : -1), 0, SPLICE_N - 1)]); else if (L || R) lessonAct(['strand', R ? 1 : -1]); else if (go) lessonAct('splicer');
    return;
  }
  if (C.id === 'short') {
    const n = C.puzzle.points.length;
    if (code === 'ArrowUp' || code === 'KeyW') lessonAct(Math.max(0, C.sel - 1)); else if (code === 'ArrowDown' || code === 'KeyS') lessonAct(Math.min(n - 1, C.sel + 1));
    else if (code === 'Space' || code === 'Enter') lessonAct('short');
    return;
  }
  if (C.id === 'induction') {
    if (code === 'ArrowUp' || code === 'KeyW') C.sel = Math.max(0, C.sel - 1); else if (code === 'ArrowDown' || code === 'KeyS') C.sel = Math.min(3, C.sel + 1);
    else if ((code === 'ArrowLeft' || code === 'KeyA' || code === 'ArrowRight' || code === 'KeyD') && C.sel > 0) { lessonAct([C.sel - 1, code === 'ArrowLeft' || code === 'KeyA' ? -1 : 1]); return; }
    else if ((code === 'Space' || code === 'Enter') && C.sel === 0) { lessonAct('core'); return; } else return;
    drawConsole(); return;
  }
  if (C.id === 'continuity') {
    if (code === 'ArrowLeft' || code === 'KeyA') C.sel = Math.max(0, C.sel - 1); else if (code === 'ArrowRight' || code === 'KeyD') C.sel = Math.min(TERMINALS * 2 - 2, C.sel + 1);
    else if (code === 'Space' || code === 'Enter') { lessonAct(C.sel); return; } else return;
  } else {
    const n = C.puzzle.loads.length; let L = Math.floor(C.sel / 3), b = C.sel % 3;
    if (code === 'ArrowUp' || code === 'KeyW') L = Math.max(0, L - 1); else if (code === 'ArrowDown' || code === 'KeyS') L = Math.min(n - 1, L + 1);
    else if (code === 'ArrowLeft' || code === 'KeyA') b = Math.max(0, b - 1); else if (code === 'ArrowRight' || code === 'KeyD') b = Math.min(2, b + 1);
    else if (/^Digit[1-3]$/.test(code)) { lessonAct(L * 3 + (+code.slice(5) - 1)); return; }
    else if (code === 'Space' || code === 'Enter') { lessonAct(L * 3 + b); return; } else return;
    C.sel = L * 3 + b;
  }
  drawConsole();
}
// (v22.2) the tap changer's layout, shared by the drawing and the pointer
const IND = { prim: { x: 24, y: 14, w: 400, h: 62 }, core: { x: 144, y: 92, w: 160, h: 34 }, rowY: i => 168 + i * 86, left: 196, right: 300 };
function drawInductionPanel(g, cv) {
  const C = consoleUI, P = C.puzzle, I = IND;
  // the primary: live, hazard-striped, touch it and it flashes
  g.save(); g.beginPath(); g.rect(I.prim.x, I.prim.y, I.prim.w, I.prim.h); g.clip();
  for (let x = -60; x < 460; x += 22) { g.fillStyle = (x / 22) % 2 ? '#2a0c22' : '#3d1030'; g.beginPath(); g.moveTo(x, I.prim.y + I.prim.h); g.lineTo(x + 22, I.prim.y + I.prim.h); g.lineTo(x + 44, I.prim.y); g.lineTo(x + 22, I.prim.y); g.fill(); }
  g.restore(); g.strokeStyle = '#ff2bd6'; g.lineWidth = 2; g.strokeRect(I.prim.x, I.prim.y, I.prim.w, I.prim.h);
  g.fillStyle = '#ff9be8'; g.fillText(`PRIMARY · LIVE · ${P.v1} V · ${P.n1} TURNS`, 224, I.prim.y + 22); g.fillStyle = '#c47ab4'; g.font = '600 12px ui-monospace, monospace'; g.fillText('DO NOT TOUCH', 224, I.prim.y + 44); g.font = '600 15px ui-monospace, monospace';
  // the core
  const cs = C.sel === 0; g.fillStyle = C.core ? '#19f3ff' : '#0d1020'; g.strokeStyle = cs ? '#ff2bd6' : '#19f3ff'; g.lineWidth = cs ? 3 : 1.5;
  g.beginPath(); g.roundRect(I.core.x, I.core.y, I.core.w, I.core.h, 6); g.fill(); g.stroke();
  g.fillStyle = C.core ? '#04050c' : '#e6fdff'; g.fillText(C.core ? 'CORE · CLOSED' : 'CORE · OPEN', I.core.x + I.core.w / 2, I.core.y + I.core.h / 2 + 1);
  // the windings
  P.loads.forEach((L, i) => {
    const y = I.rowY(i), sel = C.sel === i + 1, v = windingVolts(P, C.taps[i], C.core), good = C.core && v === L.volts;
    g.textAlign = 'left'; g.font = '600 13px ui-monospace, monospace'; g.fillStyle = '#e6fdff'; g.fillText(L.name, 12, y - 10); g.fillStyle = '#7f8db8'; g.fillText(`NEEDS ${L.volts} V`, 12, y + 10);
    g.textAlign = 'center'; g.font = '600 15px ui-monospace, monospace';
    g.strokeStyle = sel ? '#ff2bd6' : 'rgba(25,243,255,.3)'; g.lineWidth = sel ? 3 : 1.5; g.fillStyle = '#0d1020';
    g.beginPath(); g.roundRect(I.left - 24, y - 20, I.right - I.left + 48, 40, 6); g.fill(); g.stroke();
    g.fillStyle = C.core ? '#4a5a80' : '#19f3ff'; g.fillText('◀', I.left - 8, y + 1); g.fillText('▶', I.right + 8, y + 1);
    g.fillStyle = '#e6fdff'; g.fillText(`${TAPS[C.taps[i]]} TURNS`, (I.left + I.right) / 2, y + 1);
    g.fillStyle = good ? '#39ff9c' : C.core ? '#ffb23e' : '#4a5a80'; g.fillText(C.core ? `${Math.round(v)} V` : '— V', 392, y + 1);
  });
  if (C.flash && performance.now() - C.flash < 240) { g.fillStyle = 'rgba(255,240,255,.85)'; g.fillRect(0, 0, cv.width, cv.height); }
}
// (v22.7) the far end's patch: the near TX strand (2.2's answer), the far transceiver's RX and TX, the light meter
const FPATCH = { rxY: 214, link: { x: 124, y: 380, w: 200, h: 46 } };
function drawFarPatch(g, cv) {
  const C = consoleUI, P = C.puzzle, I = FPATCH, col = k => FIBER_COLOURS[k];
  g.font = '600 12px ui-monospace, monospace'; g.fillStyle = '#39ff9c'; g.fillText('SIX STRANDS SPLICED UNDER 0.07 dB · BACKSPACE: THE TRAY', 224, 18);
  // Port Meridian on the left, the far transceiver on the right, the working pair between
  const box = (x, y, w, h, t, c) => { g.fillStyle = '#0d1020'; g.strokeStyle = c; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x, y, w, h, 6); g.fill(); g.stroke(); g.fillStyle = c; g.fillText(t, x + w / 2, y + 14); };
  box(14, 44, 120, 110, 'PORT MERIDIAN', '#7f8db8'); box(314, 44, 120, 110, 'FAR TRANSCEIVER', '#19f3ff');
  g.font = '600 12px ui-monospace, monospace';
  const near = [P.nearTx, 1 - P.nearTx], rxOn = C.rx, line = (y, k) => { g.strokeStyle = col(k)[1]; g.lineWidth = 5; g.beginPath(); g.moveTo(134, y); g.lineTo(314, y); g.stroke(); };
  line(84, 0); line(124, 1); g.fillStyle = '#9fb2c8'; g.fillText('BLUE', 224, 74); g.fillText('ORANGE', 224, 114);
  g.textAlign = 'left'; g.fillStyle = '#e6fdff';
  g.fillText(near[0] === 0 ? 'TX →' : 'RX ←', 26, 84 + 1); g.fillText(near[0] === 1 ? 'TX →' : 'RX ←', 26, 124 + 1);
  g.textAlign = 'right'; g.fillStyle = '#19f3ff'; g.fillText(rxOn === 0 ? '→ RX' : 'TX ←', 422, 84 + 1); g.fillText(rxOn === 1 ? '→ RX' : 'TX ←', 422, 124 + 1); g.textAlign = 'center';
  g.fillStyle = '#7f8db8'; g.font = '600 11px ui-monospace, monospace'; g.fillText(`IN PORT MERIDIAN, TX IS ON ${col(P.nearTx)[0]} (LESSON 2.2)`, 224, 172);
  // the choice
  const y = I.rxY, sel = !C.done; g.strokeStyle = sel ? '#ff2bd6' : 'rgba(25,243,255,.3)'; g.lineWidth = sel ? 3 : 1.5; g.fillStyle = '#0d1020'; g.beginPath(); g.roundRect(26, y - 20, 396, 40, 6); g.fill(); g.stroke();
  g.font = '600 13px ui-monospace, monospace'; g.fillStyle = '#19f3ff'; g.fillText('◀', 44, y + 1); g.fillText('▶', 404, y + 1); g.fillStyle = '#e6fdff'; g.fillText(`FAR RX ON ${col(C.rx)[0]} · FAR TX ON ${col(1 - C.rx)[0]}`, 224, y + 1);
  // the meter: nothing until the link is up; then what arrives, and a second carrier on the lit pair
  box(26, 252, 396, 104, 'LIGHT METER · FAR RX', '#8ab4ff');
  const dbm = v => `${v < 0 ? '−' : '+'}${(Math.abs(v) / 100).toFixed(1)} dBm`;
  g.font = '700 22px ui-monospace, monospace';
  if (C.done) {
    g.fillStyle = '#39ff9c'; g.fillText(`${dbm(P.arrive)}  LINK UP`, 224, 292);
    g.font = '600 12px ui-monospace, monospace'; g.fillStyle = (nowS() % 1) < .6 ? '#ff6a8a' : '#7a3346'; g.fillText(`2ND CARRIER ${dbm(P.second)} · THE LIT PAIR · NOT OURS`, 224, 326);
  } else { g.fillStyle = '#4a5a80'; g.fillText('— NO LIGHT —', 224, 300); }
  const B = I.link; g.fillStyle = C.awaiting || C.done ? '#2a3350' : '#19f3ff'; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 8); g.fill();
  g.fillStyle = '#04050c'; g.font = '700 15px ui-monospace, monospace'; g.fillText('LINK UP', B.x + B.w / 2, B.y + B.h / 2 + 1);
}
// (v22.6) the optics page: the loss as a sum, the far receiver, the optic, the far tube and its tag, TX and RX
const BUD = { opticY: 232, tubeY: 290, txY: 344, send: { x: 124, y: 386, w: 200, h: 44 }, l: 60, r: 388 };
const dbm = v => `${v < 0 ? '−' : '+'}${(Math.abs(v) / 100).toFixed(1)} dBm`, dB = v => `${(v / 100).toFixed(2)} dB`;
function drawBudgetPanel(g, cv) {
  const C = consoleUI, P = C.puzzle, L = P.loss, I = BUD, row = (y, a, b, c, col = '#e6fdff') => { g.textAlign = 'left'; g.fillStyle = '#7f8db8'; g.fillText(a, 14, y); g.fillStyle = col; g.fillText(b, 130, y); g.textAlign = 'right'; g.fillText(c, 434, y); g.textAlign = 'center'; };
  g.font = '600 12px ui-monospace, monospace'; g.fillStyle = '#19f3ff'; g.fillText(`PORT MERIDIAN → ${String(P.next || 'THE NEXT CITY').toUpperCase()} · ${L.km.toFixed(1)} KM OF FIBER`, 224, 18);
  row(46, 'FIBER', `${L.km.toFixed(1)} km × 0.35 dB/km`, dB(L.fiber)); row(66, 'SPLICES', `${L.splices} × 0.10 dB (ends, reel joints)`, dB(L.splice)); row(86, 'CONNECTORS', `2 × 0.50 dB`, dB(L.connector));
  g.strokeStyle = 'rgba(25,243,255,.3)'; g.beginPath(); g.moveTo(14, 98); g.lineTo(434, 98); g.stroke(); row(112, 'TOTAL LOSS', '', dB(L.total), '#ffb23e');
  g.fillStyle = '#0d1020'; g.strokeStyle = '#8ab4ff'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(14, 132, 420, 62, 6); g.fill(); g.stroke();
  g.fillStyle = '#8ab4ff'; g.fillText(`FAR RECEIVER · SENSITIVITY ${dbm(P.sens)} · OVERLOAD ${dbm(P.over)}`, 224, 152);
  g.fillStyle = '#9fb2c8'; g.fillText(`BAUD: AT LEAST ${dbm(P.sens + P.margin)} MUST ARRIVE (3 dB TO SPARE)`, 224, 176);
  const arrows = (y, sel, text, col = '#e6fdff') => { g.strokeStyle = sel ? '#ff2bd6' : 'rgba(25,243,255,.3)'; g.lineWidth = sel ? 3 : 1.5; g.fillStyle = '#0d1020'; g.beginPath(); g.roundRect(I.l - 34, y - 20, I.r - I.l + 68, 40, 6); g.fill(); g.stroke(); g.fillStyle = sel ? '#19f3ff' : '#4a5a80'; g.fillText('◀', I.l - 18, y + 1); g.fillText('▶', I.r + 18, y + 1); g.fillStyle = col; g.fillText(text, 224, y + 1); };
  g.font = '600 13px ui-monospace, monospace';
  arrows(I.opticY, C.sel === 0, `${P.optics[C.optic]} · LAUNCH ${dbm(P.launch[C.optic])}`);
  g.font = '600 10px ui-monospace, monospace'; g.fillStyle = '#7f8db8'; g.textAlign = 'left'; g.fillText(`FAR TUBE, BY PLACE · THE FAR TAG SAYS: RX ON #${P.rxPlace}`, 14, I.tubeY - 20); g.textAlign = 'center';
  P.far.forEach((c, k) => { const x = 14 + k * 36; g.fillStyle = FIBER_COLOURS[c][1]; g.fillRect(x, I.tubeY - 8, 30, 14); g.strokeStyle = k + 1 === P.rxPlace ? '#ff2bd6' : '#5a6788'; g.lineWidth = k + 1 === P.rxPlace ? 2 : 1; g.strokeRect(x + .5, I.tubeY - 7.5, 29, 13); g.fillStyle = '#9fb2c8'; g.fillText(String(k + 1), x + 15, I.tubeY + 16); });
  g.font = '600 13px ui-monospace, monospace';
  arrows(I.txY, C.sel === 1, `TX → ${FIBER_COLOURS[C.tx][0]} · RX → ${FIBER_COLOURS[1 - C.tx][0]}`);
  const S = I.send, on = C.sel === 2; g.fillStyle = on ? '#19f3ff' : '#123a48'; g.strokeStyle = '#19f3ff'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(S.x, S.y, S.w, S.h, 8); g.fill(); g.stroke();
  g.fillStyle = on ? '#04050c' : '#e6fdff'; g.font = '700 15px ui-monospace, monospace'; g.fillText('SEND LIGHT', S.x + S.w / 2, S.y + S.h / 2 + 1);
}
// (v22.5) the splice tray's layout, shared by the drawing and the pointer
const SPL = { rowY: i => 56 + i * 36, chip: 22, nearX: 14, lArrow: 150, farX: 166, rArrow: 268, lossX: 360, tubeY: 284, pane: [{ x: 14, y: 322, w: 136, h: 112 }, { x: 160, y: 322, w: 136, h: 112 }], fuse: { x: 312, y: 352, w: 122, h: 52 } };
function drawSplicePanel(g, cv) {
  const C = consoleUI, P = C.puzzle, I = SPL, chip = (x, y, c) => { g.fillStyle = FIBER_COLOURS[c][1]; g.strokeStyle = '#5a6788'; g.lineWidth = 1; g.beginPath(); g.roundRect(x, y - 11, 22, 22, 4); g.fill(); g.stroke(); g.fillStyle = '#e6fdff'; g.textAlign = 'left'; g.fillText(FIBER_COLOURS[c][0], x + 30, y + 1); g.textAlign = 'center'; };
  g.font = '600 12px ui-monospace, monospace'; g.fillStyle = '#7f8db8'; g.textAlign = 'left';
  const far = C.id === 'far-splice'; g.fillText(far ? 'CABLE IN' : 'NEAR END', I.nearX, 22); g.fillText(far ? 'FAR PIGTAILS' : 'FAR SIDE (RE-TERMINATED)', I.farX, 22); g.textAlign = 'center'; g.fillText('LOSS', I.lossX, 22);
  g.font = '600 13px ui-monospace, monospace';
  for (let i = 0; i < SPLICE_N; i++) {
    const y = I.rowY(i), sel = C.sel === i, f = C.pair[i], L = C.loss[i], good = L !== null && L <= P.limit && f >= 0 && P.far[f] === i;
    if (sel) { g.strokeStyle = C.mode === 'align' ? '#19f3ff' : '#ff2bd6'; g.lineWidth = 2; g.beginPath(); g.roundRect(6, y - 16, 436, 32, 6); g.stroke(); }
    chip(I.nearX, y, i);
    g.fillStyle = sel ? '#19f3ff' : '#4a5a80'; g.fillText('◀', I.lArrow, y + 1); g.fillText('▶', I.rArrow + 40, y + 1);
    if (f >= 0) { chip(I.farX, y, P.far[f]); g.fillStyle = '#7f8db8'; g.textAlign = 'left'; g.fillText(`#${f + 1}`, I.rArrow, y + 1); g.textAlign = 'center'; }
    else { g.fillStyle = '#4a5a80'; g.fillText('— pick —', I.farX + 50, y + 1); }
    g.fillStyle = good ? '#39ff9c' : L !== null ? '#ffb23e' : '#4a5a80'; g.fillText(L !== null ? `${(L / 100).toFixed(2)} dB` : '—', I.lossX, y + 1);
  }
  // the far tube as it lies: twelve strands, numbered by place
  g.font = '600 10px ui-monospace, monospace'; g.fillStyle = '#7f8db8'; g.textAlign = 'left'; g.fillText('FAR TUBE, BY PLACE', 14, I.tubeY - 18); g.textAlign = 'center';
  P.far.forEach((c, k) => { const x = 14 + k * 36; g.fillStyle = FIBER_COLOURS[c][1]; g.fillRect(x, I.tubeY - 8, 30, 14); g.strokeStyle = '#5a6788'; g.lineWidth = 1; g.strokeRect(x + .5, I.tubeY - 7.5, 29, 13); g.fillStyle = '#9fb2c8'; g.fillText(String(k + 1), x + 15, I.tubeY + 16); });
  // the splicer's two views of the selected splice: each core's offset, in steps
  const k = C.sel, a = C.adj[k], e = [P.off[k][0] + a[0], P.off[k][1] + a[1]];
  I.pane.forEach((Q, j) => {
    g.fillStyle = '#080a16'; g.strokeStyle = C.mode === 'align' ? '#19f3ff' : 'rgba(25,243,255,.3)'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(Q.x, Q.y, Q.w, Q.h, 6); g.fill(); g.stroke();
    const cy = Q.y + Q.h / 2 + 6, mx = Q.x + Q.w / 2, off = C.pair[k] >= 0 ? e[j] * 6 : 0;
    g.fillStyle = '#c9d6e8'; g.fillRect(Q.x + 8, cy - 5, mx - Q.x - 10, 10); g.fillRect(mx + 2, cy - 5 + off, Q.x + Q.w - mx - 10, 10);
    g.fillStyle = '#ffb23e'; g.fillRect(Q.x + 8, cy - 1, mx - Q.x - 10, 2); g.fillRect(mx + 2, cy - 1 + off, Q.x + Q.w - mx - 10, 2);
    g.font = '600 11px ui-monospace, monospace'; g.fillStyle = '#7f8db8'; g.fillText(j ? 'Y VIEW · ▲ ▼' : 'X VIEW · ◀ ▶', mx, Q.y + 13);
  });
  const F = I.fuse; g.fillStyle = C.pair[k] >= 0 ? '#19f3ff' : '#2a3350'; g.beginPath(); g.roundRect(F.x, F.y, F.w, F.h, 8); g.fill();
  g.fillStyle = '#04050c'; g.font = '700 15px ui-monospace, monospace'; g.fillText(C.mode === 'align' ? 'FUSE' : 'SPLICER', F.x + F.w / 2, F.y + F.h / 2 + 1);
  g.font = '600 11px ui-monospace, monospace'; g.fillStyle = '#7f8db8'; g.fillText(`LIMIT ${(P.limit / 100).toFixed(2)} dB`, F.x + F.w / 2, F.y + F.h + 16);
}
// (v22.3) the fence's run: the supply and both breakers along the top, the cable's points down the left
const SHORT_UI = { y: k => 128 + k * 44, x: 52, btn: { x: 288, y: 396, w: 146, h: 40 } };
function drawShortPanel(g, cv) {
  const C = consoleUI, P = C.puzzle, I = SHORT_UI;
  const boxAt = (x, w, title, line, col) => { g.fillStyle = '#0d1020'; g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x, 12, w, 62, 6); g.fill(); g.stroke(); g.fillStyle = col; g.fillText(title, x + w / 2, 32); g.fillStyle = '#9fb2c8'; g.font = '600 12px ui-monospace, monospace'; g.fillText(line, x + w / 2, 54); g.font = '600 15px ui-monospace, monospace'; };
  boxAt(8, 132, `SUPPLY ${P.volts} V`, `SOURCE ${P.src.toFixed(2)} Ω`, '#ffb23e');
  boxAt(150, 140, 'CIVIC BREAKER', `TRIPS OVER ${P.civic} A`, '#ff6a8a');
  boxAt(300, 140, 'FENCE BREAKER', `TRIPS OVER ${P.fence} A`, '#19f3ff');
  g.strokeStyle = '#4a3d78'; g.lineWidth = 3; g.beginPath(); g.moveTo(140, 43); g.lineTo(150, 43); g.moveTo(290, 43); g.lineTo(300, 43); g.moveTo(370, 74); g.lineTo(370, 92); g.lineTo(I.x, 92); g.lineTo(I.x, I.y(P.points.length - 1) + 16); g.stroke();
  g.textAlign = 'left'; g.fillStyle = '#7f8db8'; g.font = '600 11px ui-monospace, monospace'; g.fillText('THE FENCE\'S RUN ↓', I.x + 200, 104); g.font = '600 15px ui-monospace, monospace';
  P.points.forEach((R, k) => {
    const y = I.y(k), sel = C.sel === k, glow = C.glow === k;
    g.fillStyle = '#7f8db8'; g.font = '600 12px ui-monospace, monospace'; g.fillText(`+${P.segs[k].toFixed(2)} Ω`, I.x + 14, y - 20); g.font = '600 15px ui-monospace, monospace';
    if (sel) { g.fillStyle = 'rgba(255,43,214,.10)'; g.fillRect(I.x - 30, y - 15, 410, 30); }
    g.fillStyle = glow ? '#ff3b3b' : sel ? '#ff2bd6' : '#0d1020'; g.strokeStyle = sel ? '#ff2bd6' : '#19f3ff'; g.lineWidth = 2;
    g.beginPath(); g.arc(I.x, y, 9, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#e6fdff'; g.fillText(`P${k + 1}`, I.x - 34, y + 1);
    g.fillStyle = C.read.has(k) ? '#ffd36b' : '#4a5a80'; g.fillText(C.read.has(k) ? `${R.toFixed(2)} Ω TO HERE` : 'tap to read', I.x + 24, y + 1);
    if (glow) { g.fillStyle = '#ff6a6a'; g.fillText('BAR GLOWS', I.x + 230, y + 1); }
  });
  const B = I.btn; g.fillStyle = C.awaiting ? '#4a3d78' : '#ff2bd6'; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 6); g.fill();
  g.textAlign = 'center'; g.fillStyle = '#04050c'; g.fillText(`SHORT P${C.sel + 1}`, B.x + B.w / 2, B.y + B.h / 2 + 1);
}
// (v22.8) the terminal: the block's 256 addresses as four rows of 64, the plan, the output, the line, the suggestions
const TERM_UI = { barX: 40, barY: 30, cell: 6, rowH: 13, tabY: 100, outY: 196, outN: 7, lineY: 330, sugY: 362, sugH: 17, sugN: 5,
  back: { x: 336, y: 318, w: 44, h: 24 }, run: { x: 386, y: 318, w: 54, h: 24 } };
const TERM_COL = { harold: '#ffb23e', exchange: '#19f3ff', farcell: '#c58cff', link: '#ff2bd6' };
function termWrap(s, n = 60) {   // by words; a word longer than the line is cut
  const o = []; let l = '';
  for (const w of s.split(' ')) {
    if (l && (l + ' ' + w).length > n) { o.push(l); l = ''; }
    l = l ? l + ' ' + w : w;
    while (l.length > n) { o.push(l.slice(0, n)); l = l.slice(n); }
  }
  o.push(l); return o;
}
function drawTerminal(g, cv) {
  const C = consoleUI, T = C.term, P = T.P, U = TERM_UI, G = '#39ff9c', D = '#1f7a52';
  g.font = '12px ui-monospace, monospace'; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillStyle = G; g.fillText(`BLOCK ${dotted(P, 0)}/24`, 10, 12);
  g.fillStyle = '#7f8db8'; g.textAlign = 'right'; g.fillText(`CITY ${dotted(P, P.reserved.start)}/${P.reserved.prefix} · IN USE`, 438, 12); g.textAlign = 'left';
  const owner = new Array(256).fill(null), clash = new Array(256).fill(false), rs = P.reserved.start, rn = subnetSize(P.reserved.prefix);
  for (let o = rs; o < rs + rn; o++) owner[o] = 'city';
  for (const k of ADDR_SITES) { const q = T.plan[k]; if (q.p < 0) continue; for (let o = q.start; o < q.start + subnetSize(q.p); o++) { if (owner[o]) clash[o] = true; owner[o] = k; } }
  for (let r = 0; r < 4; r++) {
    const y = U.barY + r * U.rowH; g.fillStyle = D; g.fillText(`.${r * 64}`, 6, y + 5);
    for (let c = 0; c < 64; c++) {
      const o = r * 64 + c, w = owner[o];
      g.fillStyle = clash[o] ? '#ff3b5c' : w === 'city' ? '#4a5068' : w ? TERM_COL[w] : '#0f1a14';
      g.fillRect(U.barX + c * U.cell, y, U.cell - 1, U.rowH - 3);
    }
  }
  ADDR_SITES.forEach((k, i) => {
    const y = U.tabY + i * 22, q = T.plan[k], small = q.p > 0 && subnetSize(q.p) - 2 < P.hosts[k];
    g.fillStyle = TERM_COL[k]; g.fillRect(10, y - 6, 10, 12);
    g.fillStyle = G; g.fillText(T.names[k].slice(0, 18), 28, y);
    g.fillStyle = small ? '#ff3b5c' : '#e6fdff'; g.fillText(`${P.hosts[k]} hosts`, 168, y);
    g.fillStyle = q.p > 0 ? '#e6fdff' : D; g.fillText(q.p > 0 ? `.${q.start}/${q.p}` : 'no subnet', 248, y);
    g.fillText(q.gw >= 0 ? `gw .${q.gw}` : q.p > 0 ? 'no gw' : '', 342, y);
  });
  g.strokeStyle = D; g.lineWidth = 1; g.beginPath(); g.moveTo(8, U.outY - 12); g.lineTo(440, U.outY - 12); g.stroke();
  const lines = T.out.flatMap(l => termWrap(l)), show = lines.slice(-U.outN);
  show.forEach((l, i) => { g.fillStyle = l.startsWith('%') ? '#ff6a8a' : l.startsWith(TERM_PROMPT) ? '#e6fdff' : G; g.fillText(l, 10, U.outY + i * 17); });
  const blink = !C.awaiting && !C.done, ln = `${TERM_PROMPT} ${T.line}`;
  g.fillStyle = '#e6fdff'; g.fillText(ln.length > 44 ? '…' + ln.slice(-43) : ln + (blink ? '█' : ''), 10, U.lineY);
  for (const [B, t] of [[U.back, '⌫'], [U.run, 'RUN']]) { g.fillStyle = B === U.run && termComplete(T) ? G : '#13241b'; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 5); g.fill(); g.fillStyle = B === U.run && termComplete(T) ? '#04050c' : G; g.textAlign = 'center'; g.fillText(t, B.x + B.w / 2, B.y + B.h / 2 + 1); g.textAlign = 'left'; }
  const L = termSuggest(T), top = T._top = Math.max(0, Math.min(T.sel - 2, L.length - U.sugN));
  L.slice(top, top + U.sugN).forEach((s, i) => {
    const y = U.sugY + i * U.sugH, on = top + i === T.sel;
    if (on) { g.fillStyle = '#13301f'; g.fillRect(6, y - U.sugH / 2, 436, U.sugH); }
    g.fillStyle = on ? '#e6fdff' : G; g.fillText(`${on ? '›' : ' '} ${s.tok}`, 10, y);
    g.fillStyle = on ? G : D; g.fillText(s.note.slice(0, 34), 196, y);
  });
  if (L.length > U.sugN) { g.fillStyle = D; g.textAlign = 'right'; g.fillText(`${T.sel + 1}/${L.length}`, 438, U.sugY + (U.sugN - 1) * U.sugH); g.textAlign = 'left'; }
  if (!L.length && T.line.trim()) { g.fillStyle = D; g.fillText(termComplete(T) ? '  Enter runs it' : '  nothing matches', 10, U.sugY); }
}
function drawLessonPanel(g, cv) {
  const C = consoleUI, P = C.puzzle, W2 = cv.width;
  g.font = '600 15px ui-monospace, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (C.id === 'short') return drawShortPanel(g, cv);
  if (C.id === 'splice' || (C.id === 'far-splice' && C.stage === 'tray')) return drawSplicePanel(g, cv);
  if (C.id === 'far-splice') return drawFarPatch(g, cv);
  if (C.id === 'budget') return drawBudgetPanel(g, cv);
  if (C.id === 'address') return drawTerminal(g, cv);
  if (C.id === 'induction') return drawInductionPanel(g, cv);
  if (C.id === 'continuity') {
    for (let k = 0; k < TERMINALS - 1; k++) {   // the links all look the same: only the tester tells
      const x0 = CT_X(k), x1 = CT_X(k + 1), sel = C.sel === k * 2 + 1, fixed = C.done && k === P.broken;
      g.strokeStyle = fixed ? '#39ff9c' : sel ? '#ff2bd6' : '#4a3d78'; g.lineWidth = sel ? 8 : 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x0 + 12, CT_Y); g.lineTo(x1 - 12, CT_Y); g.stroke();
      g.fillStyle = '#7f8db8'; g.fillText(`L${k + 1}`, (x0 + x1) / 2, CT_Y + 26);
    }
    for (let t = 0; t < TERMINALS; t++) {
      const x = CT_X(t), sel = C.sel === t * 2, pk = C.pick === t;
      g.fillStyle = pk ? '#ffb23e' : '#0d1020'; g.strokeStyle = sel ? '#ff2bd6' : '#19f3ff'; g.lineWidth = sel ? 3 : 2;
      g.beginPath(); g.arc(x, CT_Y, 12, 0, 7); g.fill(); g.stroke();
      g.fillStyle = pk ? '#04050c' : '#e6fdff'; g.fillText(P.terminals[t], x, CT_Y - 30);
    }
    g.textAlign = 'left'; g.fillStyle = '#7f8db8'; g.fillText(C.pick >= 0 ? `PROBE ON ${P.terminals[C.pick]} · pick the second terminal` : 'TESTER · pick two terminals', 20, 230);
    C.log.forEach((L, i) => { g.fillStyle = L.ok ? '#39ff9c' : '#ff6a8a'; g.fillText(`${P.terminals[L.a]} – ${P.terminals[L.b]}   ${L.ok ? 'BEEP · whole' : 'silent · open between them'}`, 20, 262 + i * 26); });
    return;
  }
  const amps = breakerAmps(P, C.assign);
  for (let b = 0; b < 3; b++) {   // the breakers: load against rating
    const x = 190 + b * 90, over = amps[b] > P.ratings[b] + 1e-9, k = P.ratings[b] ? Math.min(1.4, amps[b] / P.ratings[b]) : (amps[b] > 0 ? 1.4 : 0);
    g.fillStyle = '#0d1020'; g.fillRect(x - 36, 20, 72, 92);
    g.fillStyle = over ? '#ff2bd6' : k > .85 ? '#ffb23e' : '#19f3ff'; g.fillRect(x - 30, 106 - 80 * Math.min(1, k), 60, 80 * Math.min(1, k));
    g.fillStyle = '#e6fdff'; g.fillText(P.divert ? (b === 2 ? 'EXPORT' : `T${b + 1}`) : `B${b + 1}`, x, 10); g.fillText(P.divert && b === 2 ? `${Math.round(amps[b] * 10) / 10} A OUT` : `${Math.round(amps[b] * 10) / 10} / ${P.ratings[b]} A`, x, 124);
  }
  P.loads.forEach((L, i) => {
    const y = 160 + i * 46;
    g.textAlign = 'left'; g.font = '600 13px ui-monospace, monospace'; g.fillStyle = '#e6fdff'; g.fillText(L.name, 8, y - 4); g.fillStyle = '#7f8db8'; g.fillText(`${L.ohm} Ω · ${L.amps} A`, 8, y + 12);
    g.textAlign = 'center'; g.font = '600 15px ui-monospace, monospace';
    for (let b = 0; b < 3; b++) {
      const x = 190 + b * 90, on = C.assign[i] === b, sel = C.sel === i * 3 + b;
      g.fillStyle = on ? '#19f3ff' : '#0d1020'; g.strokeStyle = sel ? '#ff2bd6' : 'rgba(25,243,255,.25)'; g.lineWidth = sel ? 3 : 1.5;
      g.beginPath(); g.roundRect(x - 34, y - 14, 68, 30, 6); g.fill(); g.stroke();
      g.fillStyle = on ? '#04050c' : '#4a5a80'; g.fillText(on ? 'ON' : P.divert ? (b === 2 ? 'EXP' : `T${b + 1}`) : `B${b + 1}`, x, y + 1);
    }
  });
}
function closeConsole() { consoleUI = null; $('consoleOverlay').classList.add('hidden'); }
function consoleResult(m) {
  if (!consoleUI) return;
  consoleUI.awaiting = false;
  if (m.ok) { consoleUI.done = true; consoleUI.trip = m.trip || null; if (consoleUI.term) consoleUI.term.out.push('COMMITTED · every site answers its gateway'); drawConsole(); if (consoleUI.id === 'far-splice') { const t0 = nowS(), C0 = consoleUI, blink = () => { if (consoleUI !== C0) return; drawConsole(); if (nowS() - t0 < 3.4) setTimeout(blink, 250); }; blink(); } setTimeout(closeConsole, consoleUI.id === 'far-splice' ? 3600 : consoleUI.id === 'address' ? 2200 : 1100); }
  else { consoleUI.fault = m.text || 'SIGNAL OPEN'; if (consoleUI.id === 'short') consoleUI.glow = consoleUI.tried; if (consoleUI.term) consoleUI.term.out.push(`% ${consoleUI.fault}`); drawConsole(); }
}
function turnTile(i) {
  const C = consoleUI; if (!C || C.awaiting || C.done) return;
  const next = rotateRelayTile(C.puzzle, C.rot, i); if (next === C.rot) return;
  C.rot = next; C.sel = i; C.fault = null; sfx.beep(false);
  if (relayCircuitComplete(C.puzzle, C.rot)) { C.awaiting = true; sendAction({ t: 'console', id: C.id, rot: C.rot }); }
  drawConsole();
}
function consoleKey(code) {
  const C = consoleUI, n = C.puzzle.size;
  if (code === 'Escape' || code === 'KeyE') { closeConsole(); return; }
  if (C.id !== 'relay') { lessonKey(code); return; }
  let x = C.sel % n, y = Math.floor(C.sel / n);
  if (code === 'ArrowLeft' || code === 'KeyA') x = Math.max(0, x - 1); else if (code === 'ArrowRight' || code === 'KeyD') x = Math.min(n - 1, x + 1);
  else if (code === 'ArrowUp' || code === 'KeyW') y = Math.max(0, y - 1); else if (code === 'ArrowDown' || code === 'KeyS') y = Math.min(n - 1, y + 1);
  else if (code === 'Space' || code === 'Enter') { turnTile(C.sel); return; }
  else return;
  C.sel = y * n + x; drawConsole();
}
function drawConsole() {
  const C = consoleUI; if (!C) return;
  if (C.id !== 'relay') {
    const cv = $('consoleCanvas'), g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height); g.fillStyle = '#04050c'; g.fillRect(0, 0, cv.width, cv.height);
    drawLessonPanel(g, cv);
    const feed = $('consoleFeed'), ok = C.done; feed.classList.toggle('live', !!ok);
    feed.textContent = ok ? (C.id === 'short' ? (C.trip === 'civic' ? 'CIVIC BREAKER TRIPPED · CITY HALL IS DARK' : 'FENCE BREAKER TRIPPED · THE FENCE IS DEAD') : C.id === 'induction' ? 'TAPS SET · EVERY WINDING ON ITS VOLTAGE' : C.id === 'splice' ? 'NEAR END SPLICED · SIX STRANDS UNDER 0.07 dB' : C.id === 'budget' ? 'LIGHT SENT · NOTHING COMES BACK YET' : C.id === 'far-splice' ? 'LINK UP · AND A SECOND CARRIER' : C.id === 'address' ? 'NETWORK UP · FOUR SUBNETS, FOUR GATEWAYS' : C.id === 'continuity' ? 'LINK REPLACED · FEEDER CONTINUOUS' : 'LOAD SHARED · ALL BREAKERS IN RATING') : C.awaiting ? 'VERIFYING…' : C.fault || (C.id === 'short' ? 'FENCE LIVE · PICK A POINT, THEN SHORT IT' : C.id === 'induction' ? (C.core ? 'CORE CLOSED · CHECK THE METERS' : 'CORE OPEN · SET THE TAPS') : C.id === 'continuity' ? 'FEEDER OPEN' : C.id === 'budget' ? 'PICK THE OPTIC AND THE TX STRAND · THEN SEND LIGHT' : C.id === 'address' ? (lastInput === 'pad' ? 'D-PAD PICKS · A TAKES OR RUNS · ◀ BACK' : 'TYPE OR PICK · ↑ ↓ · TAB TAKES · ENTER RUNS') : C.id === 'far-splice' && C.stage === 'patch' ? 'FAR RX ON THE STRAND YOUR TRANSMITTER LIGHTS · THEN LINK UP' : C.id === 'splice' || C.id === 'far-splice' ? `${C.loss.filter((x, j) => x !== null && x <= C.puzzle.limit && C.pair[j] >= 0 && C.puzzle.far[C.pair[j]] === j).length} OF 6 SPLICED · ${C.mode === 'align' ? 'LINE THE CORES UP, THEN FUSE' : 'PICK EACH STRAND\'S PARTNER'}` : 'OVERLOAD');
    return;
  }
  const cv = $('consoleCanvas'), g = cv.getContext('2d'), P = C.puzzle, n = P.size, T = CON_TILE;
  const live = relayPoweredCells(P, C.rot), ok = C.done || (relayCircuitComplete(P, C.rot));
  g.clearRect(0, 0, cv.width, cv.height); g.fillStyle = '#04050c'; g.fillRect(0, 0, cv.width, cv.height);
  const port = (i, p) => { const cx = (i % n) * T + T / 2, cy = Math.floor(i / n) * T + T / 2, d = CON_DIRS[p]; return [cx + d[0] * T / 2, cy + d[1] * T / 2]; };
  for (let i = 0; i < n * n; i++) {
    const x = (i % n) * T, y = Math.floor(i / n) * T, t = P.tiles[i], cx = x + T / 2, cy = y + T / 2;
    g.fillStyle = i === C.sel ? '#1b1038' : '#080a16'; g.strokeStyle = i === C.sel ? 'rgba(255,43,214,.85)' : 'rgba(25,243,255,.10)'; g.lineWidth = 1.5;
    g.beginPath(); g.roundRect(x + 3, y + 3, T - 6, T - 6, 7); g.fill(); g.stroke();
    if (t.kind === 'blank') { g.fillStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.arc(cx, cy, 2, 0, 7); g.fill(); continue; }
    const base = t.kind === 'line' ? [0, 2] : [0, 1], r = C.rot[i] | 0, lit = live.has(i);
    g.strokeStyle = lit ? '#19f3ff' : '#4a3d78'; g.lineWidth = 9; g.lineCap = 'round'; g.shadowColor = lit ? '#19f3ff' : '#8a5cff'; g.shadowBlur = lit ? 16 : 5;
    g.beginPath();
    for (const b of base) { const [px, py] = port(i, (b + r) & 3); g.moveTo(cx, cy); g.lineTo(cx + (px - cx) * .86, cy + (py - cy) * .86); }
    g.stroke(); g.shadowBlur = 0; g.fillStyle = lit ? '#e6fdff' : '#8a5cff'; g.beginPath(); g.arc(cx, cy, 6, 0, 7); g.fill();
  }
  // the feed (left) and the output (right)
  const fy = P.start[1] * T + T / 2, oy = P.end[1] * T + T / 2;
  g.shadowBlur = 10; g.shadowColor = '#ffb23e'; g.fillStyle = '#ffb23e'; g.fillRect(0, fy - 5, 6, 10); g.shadowColor = ok ? '#39ff9c' : '#ff2bd6'; g.fillStyle = ok ? '#39ff9c' : '#ff2bd6'; g.fillRect(cv.width - 6, oy - 5, 6, 10); g.shadowBlur = 0;
  const feed = $('consoleFeed'); feed.classList.toggle('live', ok);
  feed.textContent = C.done ? 'CIRCUIT CLOSED · RELAY ONLINE' : C.awaiting ? 'VERIFYING…' : C.fault || (ok ? 'CIRCUIT CLOSED' : 'SIGNAL OPEN');
}
$('consoleCanvas').addEventListener('pointerdown', e => {
  const C = consoleUI; if (!C) return;
  if (C.id !== 'relay') {   // (v21.33) the lesson panels, in canvas pixels
    const r = e.currentTarget.getBoundingClientRect(), cv = e.currentTarget, x = (e.clientX - r.left) / r.width * cv.width, y = (e.clientY - r.top) / r.height * cv.height;
    if (C.id === 'short') {   // (v22.3)
      const B = SHORT_UI.btn; if (x >= B.x && x <= B.x + B.w && y >= B.y && y <= B.y + B.h) { if (!C.awaiting && !C.done) lessonAct('short'); return; }
      for (let k = 0; k < C.puzzle.points.length; k++) if (Math.abs(y - SHORT_UI.y(k)) < 18 && x < 420) { if (!C.awaiting && !C.done) lessonAct(k); return; }
      return;
    }
    if (C.id === 'address') {   // (v22.8) the terminal: a suggestion row takes it; ⌫ and RUN
      const inR = b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
      if (inR(TERM_UI.run)) { termAct('enter'); return; }
      if (inR(TERM_UI.back)) { termAct('back'); return; }
      const k = Math.floor((y - TERM_UI.sugY + TERM_UI.sugH / 2) / TERM_UI.sugH);
      if (y > TERM_UI.sugY - TERM_UI.sugH / 2 && k >= 0 && k < TERM_UI.sugN) { const top = C.term._top || 0; termAct('take', top + k); }
      return;
    }
    if (C.id === 'budget') {   // (v22.6)
      if (C.awaiting || C.done) return;
      const B = BUD, S = B.send;
      if (x >= S.x && x <= S.x + S.w && y >= S.y && y <= S.y + S.h) { lessonAct('send'); return; }
      for (const [ry, kind] of [[B.opticY, 'optic'], [B.txY, 'tx']]) if (Math.abs(y - ry) < 20 && x > B.l - 36 && x < B.r + 36) { lessonAct([kind, x < 224 ? -1 : 1]); return; }
      return;
    }
    if (C.id === 'far-splice' && C.stage === 'patch') {   // (v22.7)
      if (C.awaiting || C.done) return;
      const B = FPATCH.link; if (x >= B.x && x <= B.x + B.w && y >= B.y && y <= B.y + B.h) { lessonAct('link'); return; }
      if (Math.abs(y - FPATCH.rxY) < 22 && x > 20 && x < 428) { lessonAct('rx'); return; }
      if (y < 30) lessonAct('tray');
      return;
    }
    if (C.id === 'splice' || C.id === 'far-splice') {   // (v22.5)
      if (C.awaiting || C.done) return;
      const S = SPL, inR = b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
      if (inR(S.fuse)) { lessonAct(C.mode === 'align' ? 'fuse' : 'splicer'); return; }
      for (let j = 0; j < 2; j++) if (inR(S.pane[j])) { const Q = S.pane[j]; C.mode = 'align'; lessonAct([j ? 'y' : 'x', y < Q.y + Q.h / 2 + 6 ? -1 : 1]); return; }
      for (let i = 0; i < SPLICE_N; i++) { const ry = S.rowY(i); if (Math.abs(y - ry) > 16) continue; if (C.sel !== i) lessonAct(['row', i]); if (x > S.lArrow - 14 && x < S.lArrow + 14) lessonAct(['strand', -1]); else if (x > S.farX && x < S.rArrow + 56) lessonAct(['strand', 1]); return; }
      return;
    }
    if (C.id === 'induction') {   // (v22.2)
      const I = IND, inR = (b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
      if (inR(I.prim)) { lessonAct('primary'); return; }
      if (inR(I.core)) { C.sel = 0; lessonAct('core'); return; }
      for (let i = 0; i < 3; i++) { const ry = I.rowY(i); if (Math.abs(y - ry) > 20) continue; C.sel = i + 1; if (x < (I.left + I.right) / 2 && x > I.left - 26) lessonAct([i, -1]); else if (x >= (I.left + I.right) / 2 && x < I.right + 26) lessonAct([i, 1]); else drawConsole(); return; }
      return;
    }
    if (C.id === 'continuity') {
      if (Math.abs(y - CT_Y) > 26) return;
      for (let t = 0; t < TERMINALS; t++) if (Math.abs(x - CT_X(t)) < 16) { C.sel = t * 2; lessonAct(t * 2); return; }
      for (let k = 0; k < TERMINALS - 1; k++) if (x > CT_X(k) + 16 && x < CT_X(k + 1) - 16) { C.sel = k * 2 + 1; lessonAct(k * 2 + 1); return; }
    } else {
      const i = Math.round((y - 160) / 46), b = Math.round((x - 190) / 90);
      if (i >= 0 && i < C.puzzle.loads.length && b >= 0 && b < 3 && Math.abs(x - 190 - b * 90) < 36 && Math.abs(y - 160 - i * 46) < 18) lessonAct(i * 3 + b);
    }
    return;
  }
  const r = e.currentTarget.getBoundingClientRect(), n = C.puzzle.size, x = Math.floor((e.clientX - r.left) / r.width * n), y = Math.floor((e.clientY - r.top) / r.height * n);
  if (x >= 0 && y >= 0 && x < n && y < n) turnTile(y * n + x);
});
$('consoleClose').addEventListener('click', closeConsole);
const mmss = t => { t = Math.max(0, Math.round(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
function menuItems() {
  const s = status, v = currentVehicle, items = [];
  if (menuOpen === 'rail') {   // the departures board at a station's door
    const st = s.station, now = sigTime();
    if (!st) { items.push({ key: '–', label: 'NO MACHINE HERE', sub: 'Ticket machines are in the station hall and on the platforms', run: null }); }
    else st.to.forEach((o, i) => items.push({ key: String(i + 1), label: `TO ${o.name} · PLATFORM ${o.plat}`, sub: `<i class="sw" style="background:${esc(o.col)}"></i> ${esc(o.line)} · leaves in ${mmss(o.dep - now)} · ${o.km} km, ${mmss(o.ride)} · $${st.fare}`, run: () => { sendAction({ t: 'rail', op: 'go', to: o.key }); closeMenu(); } }));
    items.push({ key: 'Esc', label: 'CLOSE', run: () => closeMenu() });
    return items;
  }
  if (s.rail) {
    const R = s.rail;
    if (R.phase === 'ticket') items.push({ key: '0', label: 'CANCEL TICKET', sub: `Refund $${R.fare}`, run: () => sendAction({ t: 'rail', op: 'cancel' }) });
    items.push({ key: 'S', label: R.phase === 'ticket' ? 'SKIP THE TRIP' : 'SKIP THE RIDE', sub: `Arrive on the platform at ${esc(R.toName)} now`, run: () => sendAction({ t: 'rail', op: 'skip' }) });
  }
  if (menuOpen === 'garage') {
    const g = s.garage || [];
    g.forEach((c, i) => items.push({ key: String(i + 1), label: `DELIVER · ${TYPES[c.type]?.label || c.type}`, sub: `<i class="sw" style="background:${esc(c.color)}"></i> ${WHEEL_STYLES[c.wheel | 0]} wheels`, run: () => sendAction({ t: 'garage', op: 'deliver', i }) }));
    if (!g.length) items.push({ key: '–', label: 'GARAGE EMPTY', sub: 'Buy a car at a dealer or any mechanic’s pad (green wrench)', run: null });
    if (s.sale) items.push({ key: 'B', label: `BUY THIS ${s.sale.label.toUpperCase()} · $${s.sale.price}`, sub: `From the dealer · ${g.length}/${GARAGE_LIMIT} slots used`, run: () => sendAction({ t: 'garage', op: 'buy' }) });
    if (s.mech && s.mech.canGarage) {
      items.push({ key: 'B', label: s.mech.owned ? 'ALREADY YOURS' : `BUY THIS CAR · $${s.mech.price}`, sub: `${g.length}/${GARAGE_LIMIT} slots used`, run: s.mech.owned ? null : () => sendAction({ t: 'garage', op: 'buy' }) });
      items.push({ key: 'P', label: 'RESPRAY · $120', sub: PAINT_SHOP.map((c, i) => `<i class="sw${i === paintPick ? ' on' : ''}" style="background:${c}"></i>`).join('') + ' ← → to choose', run: () => sendAction({ t: 'garage', op: 'paint', c: paintPick }) });
      items.push({ key: 'W', label: 'SWAP WHEELS · $80', sub: `Next: ${WHEEL_STYLES[((v?.wheel | 0) + 1) % WHEEL_STYLES.length]}`, run: () => sendAction({ t: 'garage', op: 'wheels' }) });
    }
    items.push({ key: 'Esc', label: 'BACK', run: () => { menuOpen = 'main'; } });
    return items;
  }
  if (menuOpen === 'quick') {   // (v21.34) the phone's second page: every one-key action, so the pad reaches them all
    for (const q of QUICK) items.push({ key: q.key, label: q.label, run: () => { closeMenu(); pressKey(q.code); } });
    EMOTES.forEach((e, i) => items.push({ key: 'E' + (i + 1), label: `EMOTE ${e}`, run: () => { closeMenu(); sendAction({ t: 'emote', e: i }); } }));
    items.push({ key: 'Esc', label: 'BACK', run: () => { menuOpen = 'main'; } });
    return items;
  }
  // the journal: where the story stands (read-only rows), then the garage
  const C = s.campaign;
  if (C) {
    const sv = C.grid.services, st = x => x === 'online' ? 'ON' : x === 'limited' ? 'LIMITED' : 'OFF';
    if (C.chapterName) items.push({ key: '§', label: `CHAPTER ${C.chapter} · ${esc(C.chapterName)}`, sub: '', run: null });   // (v22.5)
    items.push({ key: '◆', label: C.title, sub: esc(C.brief), run: null });
    items.push({ key: '⚡', label: `POWER · ${C.grid.label}`, sub: `RADIO ${st(sv.radio)} · WORKSHOPS ${st(sv.workshop)} · FUEL ${st(sv.fuel)} · TRANSIT ${st(sv.transit)}`, run: null });
    if (C.rank) items.push({ key: 'e⁻', label: `ELECTRON · ${C.callsign ? esc(C.callsign.toUpperCase()) + ' · ' : ''}RANK ${C.rank}`, sub: `FEEDERS LOCKED IN · ${C.locked.length ? esc(C.locked.join(' · ').toUpperCase()) : 'NONE YET'}`, run: null });   // (v22.3)
    if (C.lease) items.push({ key: '⏳', label: `BORROWED POWER · ${leaseText(C.lease)} LEFT`, sub: 'THE SOCIETY OF WATT DIVERTED THIS. IT RUNS OUT. LEARN FAST.', run: null });
    if (C.access.length || C.equipment.length) items.push({ key: '▣', label: 'ACCESS & GEAR', sub: esc([...C.access, ...C.equipment].map(x => x.replace(/-/g, ' ')).join(' · ')), run: null });
  }
  items.push({ key: '1', label: 'GARAGE', sub: `${(s.garage || []).length} car${(s.garage || []).length === 1 ? '' : 's'} owned${s.mech ? ' · on a mechanic pad' : s.sale ? ` · buy this car $${s.sale.price}` : ''}`, run: () => { menuOpen = 'garage'; } });
  items.push({ key: '2', label: 'QUICK', sub: 'Tow · skip the hour · ping · emotes · radio presets · mute · settings', run: () => { menuOpen = 'quick'; } });
  return items;
}
let paintPick = 0;
function renderMenu() {
  const items = menuItems();
  let k = 0; const sel = pad.on ? menuSel : -1;
  setHTML('actMenuBody', items.map(it => `<button class="menuitem${it.run ? '' : ' off'}${it.run && k++ === sel ? ' sel' : ''}" data-k="${esc(it.key)}"><kbd>${esc(it.key)}</kbd><span><b>${esc(it.label)}</b>${it.sub ? `<small>${it.sub}</small>` : ''}</span></button>`).join(''));
  setText('actMenuTitle', menuOpen === 'garage' ? 'GARAGE' : menuOpen === 'quick' ? 'QUICK' : menuOpen === 'rail' ? `TICKETS · ${status.station ? status.station.name : ''}` : 'JOURNAL');
}
function openMenu(which) { menuOpen = which; menuSel = 0; $('actMenu').classList.remove('hidden'); textCache.delete('h:actMenuBody'); renderMenu(); if (document.pointerLockElement) document.exitPointerLock?.(); }
function closeMenu() { menuOpen = null; $('actMenu').classList.add('hidden'); }
function menuKey(code) {
  if (code === 'Escape' || code === 'KeyJ') { if ((menuOpen === 'garage' || menuOpen === 'quick') && code === 'Escape') { menuOpen = 'main'; renderMenu(); } else closeMenu(); return true; }
  if (menuOpen === 'garage' && (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'KeyA' || code === 'KeyD')) { paintPick = (paintPick + (code === 'ArrowLeft' || code === 'KeyA' ? -1 : 1) + PAINT_SHOP.length) % PAINT_SHOP.length; textCache.delete('h:actMenuBody'); renderMenu(); return true; }
  const key = code.startsWith('Digit') ? code.slice(5) : code.startsWith('Key') ? code.slice(3) : code;
  const it = menuItems().find(i => i.key === key);
  if (it && it.run) runMenuItem(it);
  return true;
}
// after an item: a page of its own (main, garage) is drawn again; a page change shows the new page; the QUICK page closes
function runMenuItem(it) {
  const before = menuOpen; it.run(); if (!menuOpen) return;
  if (menuOpen !== before) menuSel = 0;
  if (menuOpen === before && before !== 'main' && before !== 'garage') closeMenu(); else { textCache.delete('h:actMenuBody'); renderMenu(); }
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
const xpAudio = { v: null, sup: false };
function updateAudio(dt) {
  radioPlayer.update();
  if (!sfx.ctx) return;
  const v = viewVeh(), live = gameStarted && !(paused && mode === 'offline');
  { // (v20.2) the Interceptor: the drive spools up as you get in; a whoom as you go through Mach 1 (343 m/s), and back
    const xp = v && live && v.type === 'interceptor' && !riding ? v : null, kmh = xp ? Math.abs(xp.speed) * KMH_PER_WORLD_SPEED : 0;
    if (xp && xpAudio.v !== xp) sfx.warpUp(); xpAudio.v = xp;
    if (kmh > 1235 && !xpAudio.sup) { xpAudio.sup = true; sfx.warpBoom(); } else if (kmh < 1100) xpAudio.sup = false;
    let near = null; if (live) { const q = v || me; for (const o of vehicles) { if (o === v || o.type !== 'interceptor' || o.hidden || !(o.occupied || Math.abs(o.speed) > 5)) continue; const d = Math.hypot(o.x - q.x, o.y - q.y); if (d < 2500 && (!near || d < near.d)) near = { o, d }; } }
    sfx.warpNear(near ? .05 * Math.max(0, 1 - near.d / 2500) ** 2 : 0, near ? Math.abs(near.o.speed) / TYPES.interceptor.max : 0, near ? panFor(near.o.x, near.o.y) : 0); }
  if (v && live) { const s = TYPES[v.type]; sfx.engine(v.type, Math.abs(v.speed) / s.max, riding ? .2 : v.type === 'interceptor' ? v.thr || 0 : v.throttle || 0, true); }
  else sfx.engine(v ? v.type : 'compact', 0, 0, false);
  sfx.squeal(live && currentVehicle && !currentVehicle.air ? squealLevel : 0);
  const list = [];
  if (live) {
    const q = v || me;
    for (const o of vehicles) { if (o === v || o.hidden || isAir(o.type) || Math.abs(o.speed) < 8) continue; const d = Math.hypot(o.x - q.x, o.y - q.y); if (d < 900) list.push({ type: o.type, ratio: Math.abs(o.speed) / TYPES[o.type].max, dist: d, pan: panFor(o.x, o.y), o }); }
    list.sort((a, b) => a.dist - b.dist);
  }
  sfx.traffic(list.slice(0, 4));
  sfx.weather(live ? wx.rain : 0, live ? wx.wind * (1 - wx.fog * .5) : 0, !!(v && !riding));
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
let pointerLocked = false, dragging = false, lastUnlock = -1e9, lastBlur = -1e9;
function requestLock() { try { const r = canvas.requestPointerLock?.(); r?.catch?.(() => {}); } catch { /* ignore */ } }
function applyLook(mx, my) {
  if (viewVeh() || rideCam) { lookYaw = rideCam ? angleWrap(lookYaw + mx * .0024) : clamp(lookYaw + mx * .0024, -2.4, 2.4); lookIdle = 0; }
  else { footLookYaw = angleWrap(footLookYaw + mx * .0024); footLookTouched = true; }
  viewPitch = clamp(viewPitch - my * .0017, -1.5, 1.5);   // right up to the sky, right down at your feet
}
canvas.addEventListener('mousedown', () => { if (lastInput !== 'keys') { lastInput = 'keys'; promptsChanged(); } if (!gameStarted || paused || menuOpen || chatOpen || mapOpen || consoleUI || dlg || cb.on) return; dragging = true; if (!pointerLocked) requestLock(); });
addEventListener('mouseup', () => { dragging = false; });
document.addEventListener('mousemove', e => { if (!gameStarted || paused || menuOpen || mapOpen || (!pointerLocked && !dragging)) return; applyLook(e.movementX || 0, e.movementY || 0); });
document.addEventListener('pointerlockchange', () => {
  const was = pointerLocked; pointerLocked = document.pointerLockElement === canvas;
  if (pointerLocked) toast('Mouse look on · ESC to pause.');
  // (v21.17) losing the lock pauses only when it was Escape: with the window still focused a moment later. Losing focus
  // (the developer console, another window) lets go of the mouse but the game keeps running.
  else if (was && gameStarted && !paused && !menuOpen && !chatOpen && !mapOpen && !consoleUI && !dlg && !cb.on) {   // (v22.0: a fight lets go of the mouse itself)
    lastUnlock = performance.now();
    setTimeout(() => { if (document.hasFocus() && performance.now() - lastBlur > 400 && !pointerLocked && gameStarted && !paused && !menuOpen && !chatOpen && !mapOpen && !consoleUI && !dlg && !cb.on) setPaused(true); }, 150);
  }
});
function setPaused(p) {
  if (!gameStarted) return;
  paused = p; $('pauseOverlay').classList.toggle('hidden', !p); keys = Object.create(null); dragging = false; padFocus = 0; padFocusClear();
  $('pauseNote').textContent = mode === 'online' ? 'The shared city keeps moving — your car brakes while you’re here.' : 'The city can wait. Your radio can’t.';
  if (p) {
    refreshSettingsUI();
    const st = status.stats || {};
    $('statCash').textContent = `$${(status.cash || 0).toLocaleString()}`;
    $('pauseStats').innerHTML = [['TOWS', st.tows], ['CRASHES', st.crashes], ['SMASHED', st.smashed], ['FENCES', st.fences]].map(([k, v]) => `<div>${k}<b>${v || 0}</b></div>`).join('');
    if (document.pointerLockElement) document.exitPointerLock?.();
  }
}
function startGame() {
  if (gameStarted) return;
  // (v21.15) let go of the menu's fields: Enter in the seed box starts the game with the box still focused, and every
  // key after that was typed into it (it keeps keys from the game) instead of moving you; leaving it then rebuilt the city
  if (document.activeElement && $('startOverlay').contains(document.activeElement)) document.activeElement.blur();
  const s = $('seedInput').value.trim();
  if (mode === 'offline' && s && normalizeCitySeed(s) !== W.worldSeed()) newOfflineSession(s);
  if (sim) sim.players.get('local') && (sim.players.get('local').name = $('playerName').value.trim() || 'Driver');
  gameStarted = true; paused = false; $('startOverlay').classList.add('hidden');
  store.set('pm.name.v9', $('playerName').value.trim() || 'Driver');
  // the title screen slowly turns you round; start facing your car, which is where the story starts
  const home = !me.vehicle && Math.hypot(me.x - W.SPAWN.x, me.y - W.SPAWN.y) < 40;
  if (home) { me.a = W.SPAWN.a; footLookYaw = me.a; footLookTouched = false; }
  startRadio(); toast(home ? 'Back in Port Meridian. Your car is right here: E to get in · drag to look · J for activities.' : 'Welcome to Port Meridian. Click or drag to look · J for activities.'); if (!isMobile()) requestLock();   // (v22.1) no mouse to lock on a phone
}
// (v22.1) with Safari's prefixed names too (an iPad before 16.4)
const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
function enterFullscreen(quiet) {
  const el = document.documentElement, go = el.requestFullscreen ? () => el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen ? () => el.webkitRequestFullscreen() : null;
  if (!go) return;
  try { const r = go(); if (r && r.catch) r.catch(() => { if (!quiet) toast('The browser refused fullscreen from here: press F, or its own fullscreen key.'); }); } catch { /* refused */ }
}
function toggleFullscreen() { if (!fsElement()) enterFullscreen(false); else (document.exitFullscreen || document.webkitExitFullscreen)?.call(document); }
function defaultGameServerUrl() {
  const saved = store.get('pm.server.v9', '');
  if (saved) return saved;
  const configured = import.meta.env?.VITE_GAME_SERVER_URL;
  if (configured) return configured;
  const host = location.hostname || 'localhost';
  const port = import.meta.env?.VITE_GAME_SERVER_PORT || 8000;
  return `${location.protocol === 'https:' ? 'https' : 'http'}://${host}:${port}`;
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
    if (sim) { sim.dispose(); sim = null; }
    mode = 'online'; wokenPks.clear(); for (const pk of w.woken || []) wokenPks.add(pk);
    const fp = buildClientWorld(w.seed, w.density || 'full');
    if (fp.hash !== w.fingerprint.hash) { console.warn('World fingerprint mismatch', fp, w.fingerprint); toast(`⚠ This browser built a slightly different city than the server (${fp.hash} vs ${w.fingerprint.hash}) — expect corrections.`); }
    mode = 'online'; sim = null; myPid = w.pid;
    netKnocks.clear(); predKnocks.clear(); for (const k of w.props || []) netKnocks.set(k.id, k);
    netFences.clear(); predFences.clear(); for (const k of w.fences || []) netFences.set(k.key, k);
    netWeatherFix = w.weather || null;
    roster.clear(); remotePlayers.clear(); for (const p of w.roster) roster.set(p.id, { name: p.name, color: p.color });
    applyCatalog(w.catalog);
    me = createPlayerState({ id: w.pid, name }); me.x = w.x; me.y = w.y; me.a = w.a; footLookYaw = w.a; footLookTouched = false;
    pendingCmds.length = 0; lastTp = -1; serverTimeOffset = null; serverClock = w.clock; status = { cash: 0, stats: {}, garage: [] };
    predOffset.x = predOffset.y = 0; syncRefs(); snapCamera();
    button.textContent = 'LEAVE ONLINE CITY';
    $('roomCode').textContent = `Seed ${w.seed} · ${w.roster.length} in city · share this seed so friends land in the same city.`;
    $('networkBadge').textContent = 'ONLINE'; $('networkBadge').classList.add('online');
    updateRosterUI();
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
  netKnocks.clear(); predKnocks.clear(); netFences.clear(); predFences.clear(); netWeatherFix = null;
  mode = 'offline'; myPid = null; roster.clear(); remotePlayers.clear(); pendingCmds.length = 0;
  newOfflineSession(W.worldSeed());
  $('connectButton').textContent = 'PLAY ONLINE'; $('networkBadge').textContent = 'OFFLINE'; $('networkBadge').classList.remove('online');
  $('netStatus').textContent = 'Offline · this tab hosts the city';
  $('roomCode').textContent = 'Same seed + same server = same city for everyone.';
  if (msg) toast(msg);
}
$('connectButton').addEventListener('click', goOnline);
$('startButton').addEventListener('click', startGame);
$('resumeButton').addEventListener('click', () => { setPaused(false); requestLock(); });
$('mapButton').addEventListener('click', () => { setPaused(false); openBigMap(); });   // (v21.34) the big map from pause, as GTA's
// weather + city density (offline settings; an online city uses the server's)
const DENSITY_ORDER = ['full', 'medium', 'light', 'off'];
function refreshSettingsUI() {
  $('weatherName').textContent = mode === 'online' ? (netWeatherFix ? netWeatherFix.toUpperCase() + ' · SERVER' : 'LIVE · SERVER') : wxPref.toUpperCase();
  $('postName').textContent = POST_NAME[postPref];
  $('densityName').textContent = (mode === 'online' ? W.worldFingerprint().density : densityPref).toUpperCase() + (mode === 'online' ? ' · SERVER' : '');
}
$('weatherToggle').addEventListener('click', () => {
  if (mode === 'online') return toast('Online, the weather belongs to the server (PM_WEATHER).');
  wxPref = WX_ORDER[(WX_ORDER.indexOf(wxPref) + 1) % WX_ORDER.length]; store.set('pm.weather.v11', wxPref);
  if (sim) sim.setWeather(wxPref === 'live' ? null : wxPref);
  refreshSettingsUI(); toast(wxPref === 'live' ? 'Weather: live — it changes every few minutes.' : `Weather: ${WEATHER_KINDS[wxPref].label}`);
});
$('densityToggle').addEventListener('click', () => {
  if (mode === 'online') return toast('Online, city density belongs to the server (PM_FILL_DENSITY).');
  densityPref = DENSITY_ORDER[(DENSITY_ORDER.indexOf(densityPref) + 1) % DENSITY_ORDER.length]; store.set('pm.density.v11', densityPref);
  const keep = { x: me.x, y: me.y, a: me.a };
  newOfflineSession(W.worldSeed());
  if (me.vehicle === null && densityPref !== 'full') { me.x = keep.x; me.y = keep.y; me.a = keep.a; snapCamera(); }
  refreshSettingsUI(); toast(`City density: ${densityPref.toUpperCase()} — rebuilt ${W.worldSeed()}.`);
});
$('postToggle').addEventListener('click', () => {
  postPref = POST_ORDER[(POST_ORDER.indexOf(postPref) + 1) % POST_ORDER.length]; store.set('pm.post.v16', postPref); refreshSettingsUI();
  toast({ on: 'Look: shaded creases and edges, smooth edges, distant haze.', aa: 'Look: smooth edges, no distance softening.', off: 'Look: sharp, unfiltered.' }[postPref]);
});
const KEYMAP = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD', ShiftRight: 'ShiftLeft', ControlRight: 'ControlLeft' };
const PREVENT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'F3']);
const ONE_SHOT = new Set(['KeyN', 'Tab', 'KeyC', 'KeyG', 'KeyE', 'KeyR', 'KeyM', 'Escape', 'KeyF', 'KeyH', 'KeyT', 'KeyV', 'KeyJ', 'KeyQ', 'Enter', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit0']);
// E in the air: a tap says how to get out, holding it for BAIL_HOLD seconds bails out.
const BAIL_HOLD = .7; let eHold = null;
function airborneCraft() { const v = currentVehicle; return v && isAir(v.type) && !riding && planeHeight(v) > 12 ? v : null; }
function updateEHold() {
  if (!eHold) return;
  if (!airborneCraft() || paused || menuOpen) { eHold = null; return; }
  if (!keys.KeyE) { eHold = null; sendAction({ t: 'e' }); return; }
  eHold.t = (performance.now() - eHold.t0) / 1000; if (eHold.t >= BAIL_HOLD) { eHold = null; keys.KeyE = false; sendAction({ t: 'bail' }); }
}
function pressKey(code, repeat = false, raw = code) {
  if (repeat && ONE_SHOT.has(code)) return;
  if (dlg) { dialogKey(code); return; }
  if (consoleUI) { consoleKey(code); return; }
  if (menuOpen) { menuKey(raw.startsWith('Arrow') ? raw : code); return; }
  if (mapOpen) { if (code === 'Escape' || code === 'KeyN' || code === 'Tab') closeBigMap(); else if (code === 'Equal' || code === 'NumpadAdd') bmZoom(1.6); else if (code === 'Minus' || code === 'NumpadSubtract') bmZoom(1 / 1.6); return; }
  keys[code] = true;
  if (!gameStarted) { if (code === 'Enter') startGame(); return; }
  if (code === 'Escape') { if (performance.now() - lastUnlock < 450) return; setPaused(!paused); return; }
  if (paused) return;
  switch (code) {
    case 'KeyE': if (airborneCraft()) eHold = { t: 0, t0: performance.now() }; else if (status.station && !currentVehicle && !riding) openMenu('rail'); else sendAction({ t: 'e' }); break;   // in the air: hold to bail out; at a station door: the departures
    case 'KeyR': setStation(stationIndex + 1); break;
    case 'KeyM': toggleMute(); break;
    case 'KeyF': toggleFullscreen(); break;
    case 'KeyV': setCameraMode(); break;
    case 'KeyH': if (currentVehicle && !isAir(currentVehicle.type)) { sfx.honk(); sendAction({ t: 'horn' }); } break;
    case 'F3': if (!repeat) perfShow = !perfShow; break;
    case 'KeyG': highQuality = !highQuality; GROUND.restyle(); toast(highQuality ? 'Ground textures on.' : 'Ground textures off — faster on slow machines.'); break;
    case 'KeyC': sendAction({ t: 'tow' }); break;
    case 'KeyT': sendAction({ t: 'vote' }); break;
    case 'KeyJ': keys = Object.create(null); openMenu('main'); break;
    case 'KeyQ': dropPing(); break;
    case 'KeyN': case 'Tab': openBigMap(); break;
    case 'Enter': openChat(); break;
    case 'Digit1': setStation(0); break; case 'Digit2': setStation(1); break; case 'Digit3': setStation(2); break;
  }
}
addEventListener('keydown', e => { if (lastInput !== 'keys') { lastInput = 'keys'; promptsChanged(); } if (e.target && e.target.tagName === 'INPUT') return; if (consoleUI && consoleUI.term && !paused) { e.preventDefault(); termKeyDown(e); return; }   /* (v22.8) the terminal takes typing */ if (PREVENT.has(e.code) || (cb.on && e.code === 'Tab')) e.preventDefault(); if (cb.on && !paused && !menuOpen && !chatOpen && !consoleUI && combatKey(e.code)) return; pressKey(KEYMAP[e.code] || e.code, e.repeat, e.code); });
addEventListener('keyup', e => { keys[KEYMAP[e.code] || e.code] = false; });
// (v21.17) out of focus the game keeps running (a flight left on screen); only the held keys and a drag are let go. ESC pauses.
addEventListener('blur', () => { keys = Object.create(null); dragging = false; lastBlur = performance.now(); });
addEventListener('beforeunload', saveOfflineProfile);

// ===========================================================================
// TOUCH (v21.35, touch.js and docs/MOBILE-DESIGN.md): on a phone the picture comes first. A slim status line, the
// radar, the buttons that apply now, and a drawer from the left edge holding the status card, the radio, the actions
// and the chat. The stick runs at its rim. With a controller in use the stick and buttons hide.
// ===========================================================================
let touchRun = false, touchSet = '', drawerOpen = false;
const isMobile = () => document.body.classList.contains('mobile');
function setDrawer(open) {
  drawerOpen = open; $('drawer').classList.toggle('open', open); $('drawer').style.transform = ''; $('drawerVeil').classList.toggle('on', open);
  if (open) { touchAxis.x = touchAxis.y = 0; }
}
// the buttons for what you are doing, rebuilt only when that changes; USE carries what it would do
function updateTouchHUD() {
  if (!isMobile()) return;
  if (cb.on) {   // (v22.0) a fight's buttons: the tools you carry, the actions, the view
    const P = cbMe(), V = cb.view, B = touchButtons(V && V.opts, P && P.tools), key = 'cb|' + B.map(b => b.act).join() + '|' + cb.tool + '|' + (V && V.mine);
    if (key !== touchSet) { touchSet = key; $('tbtns').innerHTML = B.map(b => `<button class="tbtn cb${b.tool === cb.tool ? ' live' : ''}" data-cbact="${b.act}">${b.label}</button>`).join(''); }
    setText('mSpeed', ''); return;
  }
  const v = currentVehicle, ctx = touchContext({ vehicleType: v && v.type, air: !!v && isAir(v.type), heli: !!v && v.type === 'heli', riding, inside: !!(me && me.inside) });
  const cap = useCaption(textCache.get('vehSub'));
  const key = ctx + '|' + cap;
  if (key !== touchSet) {
    touchSet = key;
    $('tbtns').innerHTML = TOUCH_SETS[ctx].map(b => `<button class="tbtn${b.use ? ' tuse' : ''}${b.use && cap ? ' live' : ''}" data-k="${b.code}">${b.label}${b.use && cap ? `<small>${esc(cap)}</small>` : ''}</button>`).join('');
  }
  const kmh = v ? Math.round(Math.abs(v.speed || 0) * KMH_PER_WORLD_SPEED) : null;
  setText('mSpeed', kmh === null ? '' : `${kmh} KM/H`);
}
(function setupTouch() {
  const touchDevice = ('ontouchstart' in window) || (window.matchMedia && matchMedia('(pointer:coarse)').matches);
  if (!touchDevice) return;
  document.body.classList.add('mobile');
  $('touch').classList.add('on');
  // the panels move into the drawer: their buttons and fields keep working where they are
  $('dNow').appendChild(document.querySelector('.brand')); $('dRadio').appendChild(document.querySelector('.bottomright')); $('dChat').appendChild($('chatPanel'));
  // (v22.1) the browser's bars: gone on the PLAY tap where the browser allows it, a drawer button to come back after
  // leaving the app; on an iPhone in the browser, the start screen's tip to play from the home screen
  const fsp = fullscreenPlan(deviceFacts(window));
  const acts = fsp.button ? [FULLSCREEN_ACTION, ...DRAWER_ACTIONS] : DRAWER_ACTIONS;   // first: needed after every app switch, and above the fold in landscape
  $('dActs').innerHTML = acts.map(a => `<button class="dbtn" data-k="${a.code}">${a.label}</button>`).join('');
  if (fsp.onStart) for (const id of ['startButton', 'connectButton']) $(id).addEventListener('click', () => { if (!fsElement()) enterFullscreen(true); });
  if (fsp.tip && !store.get('pm.hometip.v1', '')) { $('homeTip').classList.remove('hidden'); $('homeTipOk').addEventListener('click', () => { $('homeTip').classList.add('hidden'); store.set('pm.hometip.v1', '1'); }); }
  $('dEmotes').innerHTML = EMOTES.map((e, i) => `<button class="dbtn emo" data-k="e${i}">${e}</button>`).join('');
  const act = code => {
    if (code === 'map') { setDrawer(false); openBigMap(); return; }
    if (code === 'chat') { setDrawer(true); openChat(); return; }
    if (code === 'fullscreen') { setDrawer(false); toggleFullscreen(); return; }
    if (/^e\d$/.test(code)) { sendAction({ t: 'emote', e: +code.slice(1) }); setDrawer(false); return; }
    setDrawer(false); pressKey(code); keys[code] = false;
  };
  for (const id of ['dActs', 'dEmotes']) $(id).addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) act(b.dataset.k); });
  // the handle: drag it out (or tap it); a swipe back or a tap on the veil shuts it
  const dr = $('drawer'), hd = $('drawerHandle'); let drag = null;
  const width = () => dr.querySelector('.drawerbody').getBoundingClientRect().width || 300;
  hd.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0]; drag = { id: t.identifier, x0: t.clientX, moved: false, from: drawerOpen, handle: true }; dr.classList.add('drag'); }, { passive: false });
  dr.addEventListener('touchstart', e => { if (!drawerOpen || drag || e.target.closest('button,input')) return; const t = e.changedTouches[0]; drag = { id: t.identifier, x0: t.clientX, moved: false, from: true }; dr.classList.add('drag'); }, { passive: true });
  addEventListener('touchmove', e => { if (!drag) return; for (const t of e.changedTouches) if (t.identifier === drag.id) {
    const dx = t.clientX - drag.x0, w = width(); if (Math.abs(dx) > 6) drag.moved = true;
    const x = clamp((drag.from ? 0 : -w) + dx, -w, 0); dr.style.transform = `translateX(${x}px)`; drag.x = x; } }, { passive: true });
  const dragEnd = e => { if (!drag) return; for (const t of e.changedTouches) if (t.identifier === drag.id) {
    dr.classList.remove('drag'); const w = width();
    if (!drag.moved) { if (drag.handle) setDrawer(!drag.from); } else setDrawer((drag.x ?? -w) > -w * .6);   // a tap on the handle toggles; a drag opens past 40%
    drag = null; } };
  addEventListener('touchend', dragEnd); addEventListener('touchcancel', dragEnd);
  hd.addEventListener('click', () => { if (!('ontouchstart' in window)) setDrawer(!drawerOpen); });   // a mouse on a touch-screen laptop
  $('drawerVeil').addEventListener('touchstart', e => { e.preventDefault(); setDrawer(false); }, { passive: false });
  $('drawerVeil').addEventListener('click', () => setDrawer(false));
  // the objective: one line; a tap shows it whole for a few seconds
  let objT = 0; $('objective').addEventListener('click', () => { $('objective').classList.add('full'); clearTimeout(objT); objT = setTimeout(() => $('objective').classList.remove('full'), 5000); });
  // a touch anywhere: the touch controls come back if a controller had hidden them
  addEventListener('touchstart', () => { if (lastInput !== 'touch') { lastInput = 'touch'; promptsChanged(); } }, { passive: true, capture: true });
  // the stick: at its rim you run
  const stick = $('stick'), knob = $('knob'); let stickId = null, lookId = null, lx = 0, ly = 0, pinch = null;
  const setStick = t => { const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, rad = r.width / 2 - 12; let dx = (t.clientX - cx) / rad, dy = (t.clientY - cy) / rad; const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    touchRun = m >= RUN_AT; stick.classList.toggle('run', touchRun);
    touchAxis.x = Math.abs(dx) < .12 ? 0 : dx; touchAxis.y = Math.abs(dy) < .12 ? 0 : dy; knob.style.transform = `translate(${dx * rad * .78}px,${dy * rad * .78}px)`; };
  stick.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0]; stickId = t.identifier; setStick(t); }, { passive: false });
  addEventListener('touchmove', e => {
    if (pinch && me && me.inside) { const [a, b] = [...e.touches].filter(t => t.identifier === pinch.a || t.identifier === pinch.b); if (a && b) { const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); ISO.zoom = clamp(pinch.z * d / pinch.d, .6, 1.8); } return; }
    for (const t of e.changedTouches) { if (t.identifier === stickId) setStick(t); else if (t.identifier === lookId && gameStarted && !paused) { applyLook((t.clientX - lx) * 1.5, (t.clientY - ly) * 1.5); lx = t.clientX; ly = t.clientY; } } }, { passive: true });
  const end = e => { for (const t of e.changedTouches) { if (t.identifier === stickId) { stickId = null; touchAxis.x = touchAxis.y = 0; touchRun = false; stick.classList.remove('run'); knob.style.transform = ''; } if (t.identifier === lookId) lookId = null; if (pinch && (t.identifier === pinch.a || t.identifier === pinch.b)) pinch = null; } };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  canvas.addEventListener('touchstart', e => {
    const t = e.changedTouches[0];
    if (me && me.inside) { const cv = [...e.touches].filter(x => x.target === canvas); if (cv.length >= 2) { const [a, b] = cv; pinch = { a: a.identifier, b: b.identifier, d: Math.max(20, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), z: ISO.zoom }; lookId = null; return; } }   // indoors: pinch to zoom
    if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; } }, { passive: true });
  // the buttons: held while touched, whichever set is up (they are rebuilt as you get in and out)
  const held = new Map();
  $('tbtns').addEventListener('touchstart', e => { const b = e.target.closest('.tbtn'); if (!b) return; e.preventDefault(); if (b.dataset.cbact) { combatDo(b.dataset.cbact); touchSet = ''; return; } const code = b.dataset.k; b.classList.add('down'); for (const t of e.changedTouches) held.set(t.identifier, { code, b }); pressKey(code); }, { passive: false });
  const up = e => { for (const t of e.changedTouches) { const h = held.get(t.identifier); if (!h) continue; held.delete(t.identifier); h.b.classList.remove('down'); keys[h.code] = false; } };
  addEventListener('touchend', up); addEventListener('touchcancel', up);
  $('tpause').addEventListener('touchstart', e => { e.preventDefault(); pressKey('Escape'); }, { passive: false });
  // the big map: drag to pan, pinch to zoom, tap a place, hold for a pin
  let mt = null;
  bmc.addEventListener('touchstart', e => {
    e.preventDefault(); const r = bmc.getBoundingClientRect(), T = [...e.touches];
    if (T.length >= 2) { const [a, b] = T; mt = { pinch: true, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), s: bm.s, mx: (a.clientX + b.clientX) / 2 - r.left, my: (a.clientY + b.clientY) / 2 - r.top }; return; }
    const t = T[0]; mt = { x0: t.clientX, y0: t.clientY, bx: bm.x, by: bm.y, moved: false, t0: performance.now() };
    mt.hold = setTimeout(() => { if (mt && !mt.moved && !mt.pinch) { const p = bmToWorld(t.clientX - r.left, t.clientY - r.top), P = { kind: 'pin', name: 'Pin · ' + placeName(p.x, p.y), x: p.x, y: p.y }; bm.sel = P; setGps(P); renderBmSide(); mt.done = true; } }, 550);
  }, { passive: false });
  bmc.addEventListener('touchmove', e => {
    if (!mt) return; e.preventDefault(); const T = [...e.touches];
    if (mt.pinch && T.length >= 2) { const [a, b] = T, d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); bmZoom(mt.s * d / Math.max(10, mt.d) / bm.s, mt.mx, mt.my); return; }
    if (mt.pinch) return;
    const t = T[0], dx = t.clientX - mt.x0, dy = t.clientY - mt.y0; if (Math.abs(dx) + Math.abs(dy) > 8) mt.moved = true;
    bm.x = mt.bx - dx / bm.s; bm.y = mt.by - dy / bm.s;
  }, { passive: false });
  bmc.addEventListener('touchend', e => {
    if (!mt) return; clearTimeout(mt.hold);
    if (!mt.pinch && !mt.moved && !mt.done) { const r = bmc.getBoundingClientRect(), t = e.changedTouches[0]; bm.sel = poiAtScreen(t.clientX - r.left, t.clientY - r.top); renderBmSide(); }
    if (!e.touches.length) mt = null;
  });
})();

// Adaptive resolution keeps either renderer near 60 fps on slower machines.
let perfEMA = 16, perfTimer = 0, treeLod = 1;
function adaptQuality(ms, dt) {
  perfEMA = perfEMA * .92 + ms * .08; perfTimer += dt; if (perfTimer < 1.2) return; perfTimer = 0;
  // Tree detail is the first thing to give back on slow machines.
  if (stepMode) treeLod = 1;
  else if (perfEMA > 24) treeLod = Math.max(.45, treeLod - .1); else if (perfEMA < 14) treeLod = Math.min(1, treeLod + .05);
  if (scaleLock) return; if (perfEMA > 22 && glScale > .55) glScale = Math.max(.55, glScale - .1); else if (perfEMA < 11 && glScale < dpr) glScale = Math.min(dpr, glScale + .1);
}
function updateSlowmo(dt) {
  const v = currentVehicle;
  slowmoCool -= dt; fovKick = Math.max(0, fovKick - dt * 1.4);
  if (v && v.air && !isAir(v.type) && slowmoCool <= 0 && (v.airT || 0) > .3 && Math.abs(v.vz || 0) < 40 && (v.airMax || 0) > 55) {
    slowmoCool = 3.5; sfx.whoosh();
    if (mode === 'offline') slowmoT = .85; else fovKick = 1;
  }
  if (slowmoT > 0) { slowmoT -= dt; timeScale += (.33 - timeScale) * (1 - Math.exp(-dt * 12)); }
  else timeScale += (1 - timeScale) * (1 - Math.exp(-dt * 6));
}
let predAlt = 0;
function applyPredOffset(sign) {
  const v = me.vehicle, ox = predOffset.x * sign, oy = predOffset.y * sign;
  if (!ox && !oy) return;
  if (v) {
    // (v20.3) an aircraft's alt is over the land below it: shifted to where it's drawn, it keeps its
    // true height (so a correction from the server doesn't bob it with the ground underneath)
    if (isAir(v.type) && v.alt) { if (sign > 0) { predAlt = groundZ(v.x, v.y) - groundZ(v.x + ox, v.y + oy); v.alt += predAlt; } else { v.alt -= predAlt; predAlt = 0; } }
    v.x += ox; v.y += oy;
  } else { me.x += ox; me.y += oy; }
}
let stepMode = false;   // debug: __pm.step(dt) renders exactly one frame
function frame(ts) {
  if (stepMode && ts !== 'step') return;
  if (ts !== 'step') requestAnimationFrame(frame);
  if (ts === 'step') { ts = (last || 0) + stepDt * 1000; }
  if (!last) last = ts;
  const raw = Math.max(0, (ts - last) / 1000); last = ts;
  const dt = Math.min(mode === 'online' ? .25 : .1, raw);
  if (paused && mode === 'offline') { pollGamepad(dt); updateAudio(dt); return; }   // (v21.34) the pad works the pause screen too
  frameNo++; boardClock += dt;
  const pt0 = performance.now();
  streamClient(gameStarted ? streamBudget() : 12);
  pumpLitter(2);
  const pt1 = performance.now();
  pollGamepad(dt); updateEHold();
  if (gameStarted) {
    elapsed += dt;
    updateSlowmo(dt);
    if (mode === 'offline') { for (let rem = dt; rem > 1e-4;) { const s = Math.min(rem, .05); rem -= s; stepOffline(s); } }
    else stepOnline(dt);
    updateLook(dt);
  } else {
    if (mode === 'offline' && sim) { sim.tick(Math.min(dt, .05)); status = sim.statusFor('local'); }
    me.a = angleWrap(me.a + dt * .06); if (!footLookTouched) footLookYaw = me.a;
  }
  const pt2 = performance.now();
  syncRefs();
  if (mode === 'online') updateRemoteVehicles(dt);
  const decay = Math.exp(-dt * 10); predOffset.x *= decay; predOffset.y *= decay;
  if (me.vehicle === null && !riding && Math.hypot(me.vx, me.vy) > 2) footBobTime += dt * strideRate(Math.hypot(me.vx, me.vy)) * 2;
  updateWeather(dt); updateHeliViews(dt);
  updateLocalAvatar(dt); updateParticles(dt); updatePropEffects(dt); updateDebris(dt); updateAmbient(dt);
  if (gameStarted) updateHUD(dt);
  applyPredOffset(1);
  updateCamera(dt);
  const t0 = performance.now(); render(dt); const t1 = performance.now(); adaptQuality(t1 - t0, dt);
  applyPredOffset(-1);
  updateAudio(dt);
  perfFrame(raw, pt1 - pt0, pt2 - pt1, t1 - t0, performance.now() - pt0);
}
// Frame timing: the last 240 frames (stream / sim / render / whole frame, and render's parts), for
// the F3 readout and __pm.perf. Costs a few performance.now() calls a frame.
const PERF_N = 240, perfRing = Array.from({ length: PERF_N }, () => ({})), perfParts = { ground: 0, far: 0, objects: 0, finish: 0 };
let perfI = 0, perfShow = /[?&]perf\b/.test(location.search), perfEl = null, perfTxtT = 0;
function perfFrame(raw, stream, simMs, rend, all) {
  const r = perfRing[perfI++ % PERF_N];
  r.raw = raw * 1000; r.stream = stream; r.sim = simMs; r.render = rend; r.all = all; r.units = streamInfo.steps || 0;
  r.ground = perfParts.ground; r.far = perfParts.far; r.objects = perfParts.objects; r.finish = perfParts.finish; r.tris = GLR.triangles;
  if (!perfShow) { if (perfEl) perfEl.style.display = 'none'; return; }
  if (!perfEl) { perfEl = document.createElement('div'); perfEl.style.cssText = 'position:fixed;left:18px;top:148px;z-index:50;font:11px/1.35 ui-monospace,monospace;color:#dfe;background:rgba(0,0,0,.55);padding:5px 7px;border-radius:4px;pointer-events:none;white-space:pre'; document.body.appendChild(perfEl); }
  perfEl.style.display = '';
  if ((perfTxtT -= raw) > 0) return; perfTxtT = .25;
  const n = Math.min(perfI, PERF_N), avg = k => { let t = 0; for (let i = 0; i < n; i++) t += perfRing[i][k] || 0; return t / n; }, mx = k => { let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, perfRing[i][k] || 0); return m; };
  const f = v => v.toFixed(1).padStart(5);
  perfEl.textContent = `${(1000 / Math.max(1, avg('raw'))).toFixed(0)} fps   frame ${f(avg('raw'))} ms (worst ${mx('raw').toFixed(0)})\n` +
    `cpu   ${f(avg('all'))}  worst ${f(mx('all'))}\nsim   ${f(avg('sim'))}  stream ${f(avg('stream'))} (worst ${mx('stream').toFixed(0)})\n` +
    `draw  ${f(avg('render'))}  ground ${f(avg('ground'))}  far ${f(avg('far'))}  objects ${f(avg('objects'))}  gpu-sync ${f(avg('finish'))}\n` +
    `${(r.tris / 1000).toFixed(1)}k tris  scale ${glScale.toFixed(2)}\nmeshes ${GLR.meshes.drawn} of ${GLR.meshes.n}  ${(GLR.meshes.bytes / 1048576).toFixed(1)} MB  to build ${GROUND.info.pending}\nfar blocks ${GLR.instances.blocks} in ${GLR.instances.drawn} calls  ${(GLR.instances.bytes / 1048576).toFixed(1)} MB\ntree cards ${GLR.treeInfo.trees} in ${GLR.treeInfo.drawn} tiles  ${(GLR.treeInfo.bytes / 1048576).toFixed(1)} MB  to pack ${treeTodo}\nbuilding chunks to build ${bldTodo}\nmodels ${GLR.modelInfo.n} loaded  ${GLR.modelInfo.drawn} draws  ${(GLR.modelInfo.bytes / 1024).toFixed(0)} KB  people ${GLR.personInfo.drawn}\n${performance.memory ? `js memory ${(performance.memory.usedJSHeapSize / 1048576).toFixed(0)} MB` : 'js memory: not reported by this browser'}   F3 hides this`;
}

// ===========================================================================
// SEEDED WORLD (RE)GENERATION
// ===========================================================================
function buildClientWorld(seed, density = densityPref) {
  const t0 = performance.now();
  clearStreetDetail(); mapTiles.clear(); netPeds.clear(); farReset(density);
  const fp = W.buildWorld(seed || randomSeedName(), { fill: density });
  particles.length = 0; skids.length = 0; pings.length = 0; debris.length = 0;
  buildSurfaces(); textCache.clear();
  const s = W.worldSeed();
  $('seedInput').value = s; $('pauseSeed').textContent = s; $('mapSeed').textContent = s.toUpperCase(); $('shareLink').value = shareLink();
  $('dailyBadge').classList.toggle('on', s === dailySeed());
  try { history.replaceState(null, '', location.pathname + location.search + '#seed=' + encodeURIComponent(s)); } catch { /* ignore */ }
  console.info(`Port Meridian v${GAME_VERSION}: built "${s}" (${fp.town}) in ${Math.round(performance.now() - t0)} ms — ${roadPaths.filter(Boolean).length} roads, ${buildings.length} buildings, ${MECHANICS.length} garages, ${RAMPS.length} ramps · fp ${fp.hash}`);
  return fp;
}
function newOfflineSession(seed) {
  saveOfflineProfile();
  if (sim) { sim.dispose(); sim = null; }
  buildClientWorld(seed);
  startOfflineSim();
  lookYaw = 0; footLookTouched = false; viewPitch = .06; predOffset.x = predOffset.y = 0;
  syncRefs(); snapCamera();
}
function shareLink() { let base = ''; try { base = location.href.split('#')[0]; } catch { /* ignore */ } return base + '#seed=' + encodeURIComponent(W.worldSeed()); }
function seedFromURL() { try { const m = /[#&]seed=([^&]+)/.exec(location.hash || ''); return m ? decodeURIComponent(m[1]) : null; } catch { return null; } }
$('seedRandom').addEventListener('click', () => { if (mode === 'online') return toast('Leave the online city to roll a new seed.'); newOfflineSession(randomSeedName()); toast(`New city: ${W.worldSeed()}`); });
$('seedDaily').addEventListener('click', () => { if (mode === 'online') return toast('Leave the online city first.'); newOfflineSession(dailySeed()); toast(`Today's city: ${W.worldSeed()} — same for everyone, all day.`); });
$('seedInput').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); startGame(); } });
$('seedInput').addEventListener('change', () => { const s = $('seedInput').value.trim(); if (!gameStarted && mode === 'offline' && s && normalizeCitySeed(s) !== W.worldSeed()) newOfflineSession(s); });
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
loadModels();
loadPeople();
newOfflineSession(seedFromURL() || randomSeedName());
setStation(0);
requestAnimationFrame(frame);
// Exposed for automated play-tests and debugging in the console.
let stepDt = 1 / 30;
window.__pmRP = () => remotePlayers.values();   // (the test harness: who else is about)
window.__pm = { meshCheck: bldMeshCheck, meshAudit: bldMeshAudit, meshRewire: () => bldMeshRedo('rewire'), meshReload: () => bldMeshRedo('reload'),
  // (v21.19, debugging) bits switching parts of the building-mesh shader: 1 window depth always shown, 2 no hiding of
  // the building the camera is by, 4 no one-sided faces, 8 no fading, 16 hidden corners bright green (a triangle split
  // between hidden and shown corners shows green), 64 the far program, 128 the near program; 256 the programs before
  // v21.22, which draw a triangle with hidden corners as a sheet (since v21.22 such a triangle is dropped)
  get sunShadows() { return sunShadowsOn; }, set sunShadows(v) { sunShadowsOn = !!v; }, get shadowMap() { return GLR ? GLR.shadowDebug : 0; }, set shadowMap(v) { if (GLR) GLR.shadowDebug = v; }, get shadowInfo() { return GLR ? { ...GLR.shadowInfo, centres: SHK.n } : null; },
  get localLights() { return localLightsOn; }, set localLights(v) { localLightsOn = !!v; }, get lightGrid() { return lightGridDbg; }, set lightGrid(v) { lightGridDbg = +v || 0; }, get lights() { return LL_LIST.length; }, get glowColours() { return [...GLOW_COL]; }, get lightData() { return { list: LL_LIST.slice(), out: { n: LL_OUT.n, ox: LL_OUT.ox, oy: LL_OUT.oy, ll: Array.from(LL_OUT.ll), grid: Array.from(LL_OUT.grid) } }; },
  get objDebug() { return GLR ? GLR.objDebug : 0; }, set objDebug(v) { if (GLR) GLR.objDebug = v; }, get paused() { return paused; }, get lessons() { return lessonSitesReady(); }, get bldTodo() { return bldTodo; }, get deep() { return deepOn; }, set deep(v) { deepOn = !!v; for (const L of BLD_UNITS.values()) for (const C of L) bldDrop(C); }, get groundDetail() { return GLR.groundDetail; }, set groundDetail(v) { GLR.groundDetail = v; }, get wallDetail() { return GLR.wallDetail; }, set wallDetail(v) { GLR.wallDetail = v; }, get wallJoints() { return GLR.wallJoints; }, set wallJoints(v) { GLR.wallJoints = v; }, get consoleUI() { return consoleUI; }, get bm() { return { x: bm.x, y: bm.y, s: bm.s, sel: bm.sel && bm.sel.name }; }, get waveU() { return waveU; }, get scenePed() { return scenePed; }, get cb() { return cb.on ? { cursor: { ...cb.cursor }, side: cb.side, tool: cb.tool, mine: !!(cb.view && cb.view.mine), act: a => combatDo(a), screen: (cx, cy) => { const q0 = cbCentre(cx, cy), q = project(q0.x, q0.y, groundZ(q0.x, q0.y), activeCamera); return q && { x: q.x, y: q.y }; } } : null; }, turnTile, get gridK() { return gridK; }, set isoZoom(v) { ISO.zoom = v; }, set viewPitch(v) { viewPitch = v; }, get glowMs() { return +glowMs.toFixed(3); }, get signs() { return SIGNS; }, cityStyle, get signalProps() { return signalProps; }, tagsOf,  set skipPresent(v) { skipPresent = !!v; }, set simTime(v) { if (sim) sim.elapsed = v; }, get stacks() { return [STACKS_DRAWN.length, FAR_STACKS.length, STACKS_DRAWN.slice(0, 3)]; }, set lookYaw(v) { footLookYaw = v; }, set pose(v) { avatarPose = v; }, set post(v) { postPref = v; }, set postDebug(v) { postDebug = v | 0; }, set scaleLock(v) { scaleLock = !!v; }, get postInfo() { return GLR.postInfo; }, get perf() { const n = Math.min(perfI, PERF_N), o = []; for (let i = perfI - n; i < perfI; i++) o.push({ ...perfRing[i % PERF_N] }); return o; }, setScale(s) { glScale = s; }, get glScale() { return glScale; }, get camera() { return activeCamera; }, set meshes(v) { groundMeshes = !!v; }, set farInst(v) { farInst = !!v; }, set treeInst(v) { treeInst = !!v; }, set bldMeshes(v) { bldMeshes = !!v; }, get propMeshes() { return propMeshes; }, set propMeshes(v) { propMeshes = !!v; }, get pixelLight() { return pixelLight; }, set pixelLight(v) { pixelLight = !!v; lightKey = ''; }, get propGPU() { let chunks = 0, done = 0, bytes = 0, tris = 0; for (const L of PROP_UNITS.values()) for (const C of L) { chunks++; for (const B of [C.near, C.far]) if (B && B.done) { done++; for (const M of [B.ground, B.solid]) if (M) { bytes += M.bytes; tris += (M.opaque + M.trans) / 3; } } } return { chunks, done, pending: propTodo, mb: +(bytes / 1048576).toFixed(1), tris, drawn: GLR ? GLR.propInfo.drawn : 0, hidden: GLR ? GLR.propInfo.hidden : 0 }; }, get models() { return modelsOn; }, set models(v) { modelsOn = !!v; }, get peopleModels() { return peopleOn; }, set peopleModels(v) { peopleOn = !!v; }, get stagePeople() { return stagePeople; }, set stagePeople(v) { stagePeople = Array.isArray(v) ? v : []; }, get people() { return { files: Object.keys(PEOPLE), notes: PEOPLE_NOTES.slice(), drawn: GLR ? GLR.personInfo.drawn : 0 }; }, set door(v) { doorHold = +v || 0; }, get farModels() { return farModels; }, set farModels(v) { farModels = !!v; }, get modelInfo() { return { loaded: Object.keys(MODELS).filter(t => MODELS[t].gpu), far: Object.keys(MODELS).filter(t => MODELS[t].far && MODELS[t].far.gpu), notes: MODEL_NOTES, ...GLR.modelInfo }; }, get bldGPU() { let chunks = 0, far = 0, near = 0, bytes = 0; for (const L of BLD_UNITS.values()) for (const C of L) { chunks++; for (const k of ['far', 'near']) { const B = C[k]; if (B && B.done) { if (k === 'far') far++; else near++; if (B.mesh) bytes += B.mesh.bytes; } } } return { chunks, far, near, pending: bldTodo, mb: +(bytes / 1048576).toFixed(1) }; }, get treeGPU() { const I = GLR.treeInfo; let tiles = 0, packed = 0; for (const L of TREE_UNITS.values()) for (const T of L) { tiles++; if (T.pk) packed++; } return { buffers: I.n, mb: +(I.bytes / 1048576).toFixed(2), calls: I.drawn, trees: I.trees, tiles, packed, pending: treeTodo }; }, get ground() { return { ...GROUND.info, buffers: GLR.meshes.n, drawn: GLR.meshes.drawn, mb: +(GLR.meshes.bytes / 1048576).toFixed(1) }; }, clearGroundWorst() { GROUND.clearWorst(); }, get farGPU() { const I = GLR.instances; return { buffers: I.n, mb: +(I.bytes / 1048576).toFixed(2), calls: I.drawn, blocks: I.blocks, records: FAR_GPU.size }; }, loseContext() { GLR.loseContext(); }, get gfxLost() { return gfxLost; }, step(dt = 1 / 30) { stepMode = true; stepDt = dt; frame('step'); }, resume() { stepMode = false; requestAnimationFrame(frame); }, setLook(a) { footLookYaw = a; footLookTouched = true; }, get debris() { return debris; }, get litterCount() { return litterCount; }, get wind() { return wind; }, get tris() { return GLR.triangles; }, set far(v) { farOff = !v; }, get farInfo() { return { records: FAR_REC.size, pending: farMissing, worker: farWorker === null ? 'idle' : farWorker ? 'on' : 'off', ms: +farMs.toFixed(2) }; }, farRec(k) { return FAR_REC.get(k); }, get apVis() { return AP_VIS.length; }, cam(x, y, z, yaw, pitch) { debugCam = x === undefined ? null : { x, y, z: z ?? groundZ(x, y) + 40, yaw: yaw ?? 0, pitch: pitch ?? -.2 }; }, get mode() { return mode; }, get me() { return me; }, get status() { return status; }, get sim() { return sim; }, net, netStats, W, get renderer() { return 'gpu'; }, sendAction, goOnline, leaveOnline, get vehicles() { return vehicles; }, get pending() { return pendingCmds.length; }, get predOffset() { return predOffset; }, weather(k) { wxForce = WEATHER_KINDS[k] ? k : null; }, get wx() { return wx; }, get flash() { return wxFlash; }, get shadowDbg() { return { sunShadowCol, shadowDir, sunDir: env.sunDir, shadowK: env.shadowK }; } };
})();
