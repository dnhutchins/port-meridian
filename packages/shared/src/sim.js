// Port Meridian — shared game simulation.
// One implementation of traffic, pedestrians, tow trucks, mechanics, trains, interiors
// and the Blackout campaign (regional power grid, missions). It runs in the tab (v22.9: solo only; the
// multiplayer server is gone). Actions go in; messages (`emit`) and `statusFor` come out.
import * as W from './world.js';
import {
  stepPlayer, collidePair, pushFootOutOfVehicles, applyCrash, crashDamage, initVehicleZ, updateAttitude,
  WORLD_TO_METERS, CMD_MAX_DT, NEUTRAL_CMD, KMH_PER_WORLD_SPEED, FOOT_RUN
, strideRate, setWetness, planeHeight, planeFloor, footZ, vehicleFloorZ } from './physics.js';
import { weatherAt, fixedWeather, WEATHER_KINDS } from './weather.js';
import { serviceState, setFeeder } from './grid.js';
import { createCampaign, completeMission, campaignSummary, CONSOLE_REACH, MISSIONS, LEASE_DAYS, grantLease, tickLease, expireLease, hasFlag, setFlag, setCallsign, fillText } from './campaign.js';
import { DIALOGUES, dialogueNode, nodeView } from './dialogue.js';
import { lessonSites, cableDistance, raidSolid, callsignOptions, nextCity, titleCase, siteOf, farSites, annexPlace } from './lessons.js';
import { goUnder, stepUnder, tickUnder, underAt, matSite, TRACE } from './underlay.js';   // (v22.18)
import { CONSOLES, rackLesson, lostText } from './consoles.js';   // (v22.12) every panel's place and check
import { N as FN, CELL as FCELL, HIGH as FHIGH, LOW as FLOW, buildGrid, createFight, current as fightCurrent, playerOf as fightPlayer, act as fightAct, foePlan, canSee as fightSees, cellCentre, cellAt, idx as fIdx, fightView, options as fightOptions, CHARGE_MAX, KINDS as FKINDS } from './combat.js';
import { PROP_SPEC, PROP_RESPAWN, vehiclePropContacts, vehicleHitProp, footPropContacts, makeKnock, FENCE_SPEC, FENCE_RESPAWN, vehicleFenceContacts, vehicleHitFence, makeFenceBreak } from './props.js';

const { TYPES, vehicles, peds, roadPaths, MECHANICS, RACES, SIGNALS, signalState, clamp, dist, angleWrap, inRect, sampleRoad,
  nearestRoadSample, findRoute, hitBuilding, WORLD_LIMIT } = W;
const LIM = WORLD_LIMIT - 1000;
// Pedestrian looks come from the id, so a browser that only receives ids draws the same person.
const SHIRTS = ['#c75b4a', '#3f6f8f', '#e1c16e', '#5e8b5a', '#d8d8d0', '#7b5ea7', '#2d3436', '#d98b4a'], PANTS = ['#2b3440', '#4a4f57', '#5b4a3a', '#1f2a36', '#6a6f78'];
const SKINS = ['#e7c28a', '#c99a6b', '#8d5f3f', '#f1d3b3', '#6b4430'], HAIR = ['#2a2018', '#5b3b22', '#c9a35a', '#1b1b1b', '#8a8a8a'];
export function pedLook(id) { const h = k => W.hash3(id, k, 4242); return { shirt: SHIRTS[Math.floor(h(1) * 8)], pants: PANTS[Math.floor(h(2) * 5)], skin: SKINS[Math.floor(h(3) * 5)], hair: HAIR[Math.floor(h(4) * 5)] }; }
// Small integer ids for things that travel in snapshots (16 bits), recycled.
function idPool() { const free = []; let next = 1; return { take() { return free.length ? free.pop() : (next < 65000 ? next++ : 1); }, give(id) { if (id > 0 && id < 65001) free.push(id); }, reset() { free.length = 0; next = 1; } }; }

export const CLOCK_START = 21 * 60 + 30;   // (v21.32) the blackout starts at night, and the night holds until the lights come back (clockHeld)
export const CLOCK_RATE = 0.75;               // in-game minutes per real second (~32 min day)
export const TYPE_PRICE = { compact: 900, sport: 2600, pickup: 1300, van: 1200, truck: 1800, bus: 2200, tow: 1600 };
export const PAINT_SHOP = ['#e0e4e0', '#2f3a40', '#d16b58', '#c0392b', '#e3a63a', '#3d6e5a', '#2f6f8f', '#7b4f9a', '#e36a50', '#f2d14b'];
export const WHEEL_STYLES = ['STEEL', 'CHROME', 'BLACK', 'GOLD'];
export const GARAGE_LIMIT = 6;
const ROAD_TYPES = new Set(['compact', 'sport', 'pickup', 'van', 'truck', 'bus', 'tow']);

export function createPlayerState({ id, color = '#55d7d6', profile = null } = {}) {
  return {
    id, color, x: W.SPAWN.x, y: W.SPAWN.y, a: W.SPAWN.a, vx: 0, vy: 0,
    vehicle: null, riding: false, tp: 0,
    cash: Math.max(0, Math.floor(profile?.cash || 0)),
    stats: { crashes: 0, tows: 0, ...(profile?.stats || {}) },
    garage: Array.isArray(profile?.garage) ? profile.garage.slice(0, GARAGE_LIMIT) : [],
    tow: null, repairT: 0, lastVehicle: null, ownedCarId: null,
    cmds: [], ack: 0, deadT: 0, dirty: true
  };
}

export function createSim(opts = {}) {
  const emit = opts.emit || (() => {});
  const rnd = opts.random || Math.random;
  const players = new Map();
  // (v21.0) the Blackout: the grid and the mission, one object, saved by whoever hosts this sim
  const campaign = createCampaign(W.worldSeed(), opts.campaign);
  if (hasFlag(campaign, 'edge-won')) W.annexSite();   // (v22.20) finding it can take most of a second: while the game loads, or on going under (below), not when its place is read
  const grid = campaign.grid;
  const saveCampaign = () => opts.onCampaign?.(JSON.parse(JSON.stringify(campaign)));
  let crowd = null;   // (v22.3) the others in a scene (the ceremony): [{ id, x, y, a }]
  let scene = null, actor = null, wave = null, leaseSaveT = 0, callT = 0;   // (v21.2) the conversation, the body in it (Harold; v21.33 an Electron), the light wave; (v21.33) the wait for a commlink call
  let clock = CLOCK_START, elapsed = 0, respawnT = 0;

  const toast = (P, text) => emit(P.id, { t: 'toast', text });
  const chime = (P, good = true) => emit(P.id, { t: 'fx', k: 'chime', good });
  const broadcast = msg => emit('*', msg);
  const notice = text => broadcast({ t: 'toast', text });
  const posOf = P => P.vehicle || (P.riding && P.tow ? P.tow.truck : P);
  const spawnMsg = v => ({ t: 'spawn', v: vehicleInfo(v) });

  // ---------------------------------------------------------------- the streamed world
  const vehIds = idPool(), pedIds = idPool(), pedById = new Map(), pkMap = new Map();
  const woken = new Set();          // parked cars someone has moved this session (they never reappear at home)
  const xpHome = new Map();         // (v20.2) the Meridian Interceptor (one, at Port Meridian): pk → its stand; flown back there when abandoned
  W.setVehicleIdAllocator(() => vehIds.take());
  function onUnit(kind, u) {
    if (kind === 'load') {
      for (const c of u.parked) {
        if (c.xp && xpHome.has(c.pk) && vehicles.includes(xpHome.get(c.pk).v)) continue;   // (the Interceptor, flown off elsewhere)
        if (woken.has(c.pk) || pkMap.has(c.pk)) continue;
        const v = W.addVehicle(c.type, c.x, c.y, c.a, c.color);
        Object.assign(v, { pk: c.pk, unitKey: u.key, dormant: true, hx: c.x, hy: c.y, lotParked: !!c.lot }); initVehicleZ(v); pkMap.set(c.pk, v);
        if (c.xp) { v.xp = { x: c.x, y: c.y, a: c.a }; xpHome.set(c.pk, { v, c, unitKey: u.key }); }   // (v20.2) the Interceptor: it goes home when it's left
        if (c.z !== undefined) { v.z = c.z; v.surf = 0; }   // parked up on a deck level
        if (c.drive) v.onDrive = true;                     // on a house's drive: it may pull out later
        if (c.sale) v.sale = Math.round((TYPE_PRICE[c.type] || 1500) * 1.1 / 10) * 10;   // on a dealer's forecourt
      }
      return;
    }
    const slots = new Set(u.roads.map(r => r.index));
    for (let i = vehicles.length - 1; i >= 0; i--) {
      const v = vehicles[i];
      if ((v.dormant && v.unitKey === u.key) || (v.ai && slots.has(v.ai.ri) && !v.driver)) dropVehicle(v);
    }
    for (const P of players.values()) if (P.tow && (slots.has(P.tow.ri) || P.tow.route.some(sg => slots.has(sg.ri)))) cancelTow(P, 'The tow truck lost its way.');
    for (let i = peds.length - 1; i >= 0; i--) if (slots.has(peds[i].ri) && !peds[i].fare) dropPed(i);
    for (const p of u.props) knocked.delete(p.id);
  }
  const unsubscribe = W.onUnits(onUnit);
  for (const u of W.loadedUnits()) onUnit('load', u);
  function dropVehicle(v) {
    const i = vehicles.indexOf(v); if (i < 0) return;
    if (v.driver) { const P = players.get(v.driver); if (P && P.vehicle === v) { P.vehicle = null; hop(P); } }
    vehicles.splice(i, 1); W.vehicleById.delete(v.id); vehIds.give(v.id); if (v.pk !== undefined && pkMap.get(v.pk) === v) pkMap.delete(v.pk);
  }
  function dropPed(i) { const p = peds[i]; peds.splice(i, 1); pedById.delete(p.id); pedIds.give(p.id); }
  function addPed(r, s, side) {
    const id = pedIds.take(), p0 = sampleRoad(r, s), off = W.halfAt(r, s) + 14, look = pedLook(id);
    const p = { id, ri: r.index, s, dir: rnd() < .5 ? 1 : -1, side, off, speed: 11 + rnd() * 9, panic: 0, phase: rnd() * 6, x: p0.x - p0.ty * side * off, y: p0.y + p0.tx * side * off, a: 0, ...look };
    peds.push(p); pedById.set(id, p); return p;
  }
  // Keep the streets around every player busy; quietly drop what nobody can see any more.
  function settlementNear(q) { for (const S of W.settlementsNear({ x: q.x - 800, y: q.y - 800, w: 1600, h: 1600 })) return S; return null; }
  const TRAFFIC_MIX = { city: ['compact', 'compact', 'compact', 'sport', 'pickup', 'van', 'truck', 'bus'], town: ['compact', 'compact', 'pickup', 'van', 'sport', 'truck'], country: ['compact', 'pickup', 'pickup', 'van', 'truck', 'truck', 'sport'] };
  function populate() {
    const foci = [...players.values()].map(posOf);
    const near = (x, y, d) => foci.some(q => Math.abs(q.x - x) < d && Math.abs(q.y - y) < d);
    for (let i = vehicles.length - 1; i >= 0; i--) {
      const v = vehicles[i];
      if (v.driver || v.dormant || v.towed || v.service || v.owner) continue;
      if (!near(v.x, v.y, 5600)) dropVehicle(v);
    }
    for (let i = peds.length - 1; i >= 0; i--) if (!peds[i].fare && !near(peds[i].x, peds[i].y, 3600)) dropPed(i);
    for (const P of players.values()) {
      // a player who just arrived (joined, respawned far away) gets a full street at once
      const q = posOf(P), warm = !P.popAt || Math.hypot(P.popAt.x - q.x, P.popAt.y - q.y) > 6000; P.popAt = { x: q.x, y: q.y };
      const S = settlementNear(q), kind = S ? S.kind : 'country';
      const want = { city: 26, town: 16, village: 7, airfield: 7, country: 6 }[kind], wantPeds = { city: 40, town: 22, village: 8, airfield: 6, country: 0 }[kind];
      let cars = 0, people = 0;
      for (const v of vehicles) if (v.ai && Math.abs(v.x - q.x) < 3800 && Math.abs(v.y - q.y) < 3800) cars++;
      for (const p of peds) if (Math.abs(p.x - q.x) < 2600 && Math.abs(p.y - q.y) < 2600) people++;
      const head = q.vx !== undefined && Math.hypot(q.vx, q.vy) > 30 ? Math.atan2(q.vy, q.vx) : (q.a || 0), hx = Math.cos(head), hy = Math.sin(head);
      // out of sight: well away, and behind the player unless it's far off
      const hidden = (r, p) => warm ? !vehicles.some(o => Math.abs(o.x - p.x) < 90 && Math.abs(o.y - p.y) < 90) : hiddenFar(r, p);
      const hiddenFar = (r, p) => { const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy); return (d > 3300 || dx * hx + dy * hy < 0) && !vehicles.some(o => Math.abs(o.x - p.x) < 90 && Math.abs(o.y - p.y) < 90); };
      for (let k = 0; k < (warm ? want : 3) && cars < want; k++) {
        const spot = W.roadSpotNear(q.x, q.y, warm ? 250 : 2300, 3800, rnd, 30, (r, p) => hidden(r, p) && !(r.lane && rnd() < .7)); if (!spot) break;   // country lanes stay quiet
        const { r, s, p } = spot, rk = r.kind === 'highway' || r.kind === 'country' || r.ist || r.ramp ? 'country' : (kind === 'city' ? 'city' : 'town');
        const type = TRAFFIC_MIX[rk][Math.floor(rnd() * TRAFFIC_MIX[rk].length)], dir = r.oneway ? 1 : rnd() < .5 ? 1 : -1, lat = r.width * .2 * dir, spec = TYPES[type];
        spawnVehicle(type, p.x - p.ty * lat, p.y + p.tx * lat, Math.atan2(p.ty * dir, p.tx * dir), type === 'bus' || type === 'truck' ? null : W.PAINT[Math.floor(rnd() * W.PAINT.length)],
          { ai: { ri: r.index, s, dir, lat, speed: spec.cruise * .6, cruise: spec.cruise * (.85 + rnd() * .3), wait: 0, stun: 0, cool: 0, honk: 0 } });
        cars++;
      }
      for (let k = 0; k < (warm ? wantPeds * 2 : 4) && people < wantPeds; k++) {
        const spot = W.roadSpotNear(q.x, q.y, warm ? 150 : 1300, 2600, rnd, 20, (r, p) => r.kind !== 'highway' && r.kind !== 'country' && !r.ist && !r.ramp && hidden(r, p)); if (!spot) break;
        const side = rnd() < .5 ? 1 : -1, sh = W.halfAt(spot.r, spot.s) + 14, x = spot.p.x - spot.p.ty * side * sh, y = spot.p.y + spot.p.tx * side * sh;
        if (W.onOtherRoad(x, y, spot.r.index, 4) || hitBuilding(x, y, 4, 4)) continue;
        addPed(spot.r, spot.s, side); people++;
      }
    }
  }
  let streamStats = { pending: 0 }, popT = 0;
  const STREAM_LOAD = opts.streamLoad || 12500, STREAM_KEEP = opts.streamKeep || 15500;

  // ---------------------------------------------------------------- vehicles
  function vehicleInfo(v) { const o = { id: v.id, type: v.type, color: v.color, wheel: v.wheel | 0, flags: (v.service ? 1 : 0) | (v.owner ? 4 : 0) | (v.dormant ? 8 : 0) }; if (v.pk !== undefined) o.pk = v.pk; if (v.sale) o.sale = v.sale; return o; }
  // Lot cars sit untouched at their generated spot (every client knows where) until something
  // moves them; only then do they start appearing in snapshots.
  function wakeDormant() { for (const v of vehicles) if (v.dormant && (v.driver || v.towed || Math.abs(v.speed) > .01 || Math.abs(v.vx) + Math.abs(v.vy) > .01 || v.x !== v.hx || v.y !== v.hy)) { v.dormant = false; woken.add(v.pk); broadcast(spawnMsg(v)); } }
  function spawnVehicle(type, x, y, a, color, extra = {}) {
    const v = W.addVehicle(type, x, y, a, color);
    Object.assign(v, extra);
    initVehicleZ(v);
    broadcast(spawnMsg(v));
    return v;
  }
  function hop(P) { P.tp++; P.z = undefined; P.vz = 0; }   // a teleport: back on the ground unless set after
  function nearestVehicle(P) {
    let best = null, bd = 60;
    for (const v of vehicles) {
      if ((W.AIR.has(v.type) && planeHeight(v) > 10) || v.towed || v.service || v.driver) continue;
      if (Math.abs(v.x - P.x) > 200 || Math.abs(v.y - P.y) > 200) continue;
      if (Math.abs(vehicleFloorZ(v) - footZ(P)) > 25) continue;   // not one on the street below your roof
      for (const c of W.vehCircles(v)) { const d = Math.hypot(P.x - c.x, P.y - c.y) - c.r; if (d < bd) { bd = d; best = v; } }
    }
    return best;
  }
  function scarePeds(from, rad) { for (const p of peds) if (Math.abs(p.x - from.x) < rad && Math.abs(p.y - from.y) < rad && Math.hypot(p.x - from.x, p.y - from.y) < rad) p.panic = 2.5 + rnd(); }
  const notAirfield = (r, p) => W.areaKind(p.x, p.y) !== 'airport';
  function roadSpotNear(x, y, minD, maxD, tries = 120) { return W.roadSpotNear(x, y, minD, maxD, rnd, tries, notAirfield); }
  function farFromPlayers(x, y, d) { for (const P of players.values()) { const q = posOf(P); if (Math.abs(q.x - x) < d && Math.abs(q.y - y) < d) return false; } return true; }

  // ---------------------------------------------------------------- players
  function addPlayer(o) {
    const P = createPlayerState(o);
    const k = players.size, car = pkMap.get(W.SPAWN.pk);
    P.x = W.SPAWN.x - Math.cos(W.SPAWN.a) * 34 * k; P.y = W.SPAWN.y - Math.sin(W.SPAWN.a) * 34 * k;
    if (hitBuilding(P.x, P.y, 10, 9)) { P.x = W.SPAWN.x; P.y = W.SPAWN.y; }
    if (car && !car.driver) P.lastVehicle = car;
    players.set(P.id, P);
    return P;
  }

  function removePlayer(id) {
    const P = players.get(id); if (!P) return;
    if (P.tow) cancelTow(P, null);
    if (P.vehicle) { P.vehicle.driver = null; P.vehicle.occupied = false; P.vehicle = null; }
    players.delete(id);
  }
  function hooksFor(P) {
    return {
      crash: (v, power) => {
        P.stats.crashes++;
        if (power > 90) scarePeds(v, 160);
        emit(P.id, { t: 'fx', k: 'crash', p: power, id: v.id });
      },
      blocked: v => emit(P.id, { t: 'fx', k: 'blocked', plane: W.AIR.has(v.type) }),
      dead: () => { if (elapsed - P.deadT > 4) { P.deadT = elapsed; emit(P.id, { t: 'fx', k: 'dead' }); } },
      land: (v, info) => emit(P.id, { t: 'fx', k: 'land', ...info, id: v.id }),
      ...propHooks(P)
    };
  }
  // ---------------------------------------------------------------- street furniture
  const knocked = new Map();                         // prop id → knock record (see props.js)
  const isDown = id => knocked.has(id);
  function knockProp(p, vx, vy, sp, P, kicked) {
    if (knocked.has(p.id)) return;
    const k = makeKnock(p, vx, vy, sp, elapsed, rnd(), kicked);
    knocked.set(p.id, k);
    emit({ near: { x: p.x, y: p.y, r: 2600 } }, { t: 'fx', k: 'prop', ...k });
    const S = PROP_SPEC[p.k];
    if (S.heat || S.fall) scarePeds(p, 140);
    if (P) P.stats.smashed = (P.stats.smashed || 0) + 1;
  }
  // fences: segment key → break record (see props.js)
  const broken = new Map(), isBroken = key => broken.has(key);
  function breakFence(g, L, vx, vy, sp, P) {
    if (broken.has(g.key)) return;
    const k = makeFenceBreak(g, vx, vy, sp, elapsed);
    broken.set(g.key, k);
    emit({ near: { x: g.x0, y: g.y0, r: 2600 } }, { t: 'fx', k: 'fence', ...k });
    const F = FENCE_SPEC[L.fence] || {};
    scarePeds({ x: (g.x0 + g.x1) / 2, y: (g.y0 + g.y1) / 2 }, 120);
    if (P) P.stats.fences = (P.stats.fences || 0) + 1;
  }
  const propHooks = P => ({
    fences: v => vehicleFenceContacts(v, isBroken, (g, L, c) => vehicleHitFence(v, g, L, c, (q, M, vx, vy, sp) => breakFence(q, M, vx, vy, sp, P))),
    props: v => vehiclePropContacts(v, isDown, (p, S, c) => vehicleHitProp(v, p, S, c, (q, vx, vy, sp) => knockProp(q, vx, vy, sp, P))),
    footProps: Q => footPropContacts(Q, isDown, (q, vx, vy, sp, kicked) => knockProp(q, vx, vy, sp, P, kicked))
  });
  const NO_HOOKS = { crash: () => {}, blocked: () => {}, dead: () => {}, land: () => {}, ...propHooks(null) };   // a driverless car in a collision
  function respawnProps() {
    for (const k of knocked.values()) {
      if (elapsed - k.t0 < PROP_RESPAWN) continue;
      const p = W.propOf(k.id); if (p && !farFromPlayers(p.x, p.y, 1400)) continue;
      knocked.delete(k.id);
    }
    for (const k of broken.values()) {
      if (elapsed - k.t0 < FENCE_RESPAWN) continue;
      const f = W.fenceSegOf(k.key); if (f && !farFromPlayers(f.seg.x0, f.seg.y0, 1400)) continue;
      broken.delete(k.key);
    }
    if (broken.size > 2000) { const oldest = [...broken.values()].sort((a, b) => a.t0 - b.t0).slice(0, broken.size - 2000); for (const k of oldest) broken.delete(k.key); }
    if (knocked.size > 900) { const oldest = [...knocked.values()].sort((a, b) => a.t0 - b.t0).slice(0, knocked.size - 900); for (const k of oldest) knocked.delete(k.id); }
  }

  // Commands arrive from the client with their own dt.
  function queueCmds(id, cmds) {
    const P = players.get(id); if (!P || !Array.isArray(cmds)) return;
    for (const raw of cmds.slice(0, 40)) {
      if (!raw || typeof raw !== 'object') continue;
      const q = raw.q | 0; if (q <= P.ack || (P.cmds.length && q <= P.cmds[P.cmds.length - 1].q)) continue;
      const num = (v, lo, hi, d = 0) => { const n = +v; return Number.isFinite(n) ? clamp(n, lo, hi) : d; };
      P.cmds.push({ q, dt: num(raw.dt, .001, CMD_MAX_DT, 1 / 30), f: num(raw.f, -1, 1), s: num(raw.s, -1, 1), h: num(raw.h, -10, 10, P.a), run: !!raw.run, turn: !!raw.turn, hb: !!raw.hb, dn: !!raw.dn });
    }
    let total = 0; for (const c of P.cmds) total += c.dt;
    while (total > 1 && P.cmds.length) { const c = P.cmds.shift(); total -= c.dt; P.ack = c.q; }
  }
  function outOfDoor(P) { const I = P.inside?.I; if (!I) return; const k = W.exitOut(I, P.ix, P.iy, 4); if (k >= 0) leaveBuilding(P, k); }
  function processPlayer(P) {
    const hooks = hooksFor(P);
    if (P.under) { const held = scene && scene.pid === P.id; for (const c of P.cmds) { if (!held) stepUnder(P, c, c.dt); P.ack = c.q; } P.cmds.length = 0; return; }   // (v22.18)
    const led = leads(P);   // (v22.15) in a scene the sim walks and turns you (updateScene), whatever keys arrive
    for (const c of P.cmds) { if (!led) stepPlayer(P, c, c.dt, hooks); P.ack = c.q; }
    P.cmds.length = 0; outOfDoor(P);
  }


  // ---------------------------------------------------------------- trains
  // A ticket is bought at a station's door (on foot); you wait on the platform for the
  // next departure toward that station, ride in the third car (the train's place is the timetable's,
  // a pure function of the shared clock), and step out of the other station's door. While riding
  // you're P.riding (frozen, hidden, prediction off) with the details in P.rail.
  const RAIL_FARE = 30, mmss = t => { t = Math.max(0, Math.round(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const railLineOf = R => { const a = W.stationByKey(R.from), b = W.stationByKey(R.to); return a && b ? W.railLine(a, b) : null; };
  // A line's entry in a station's layout: the island its trains stand at, and their track.
  const stLine = (stKey, otherKey) => { const st = W.stationByKey(stKey); if (!st) return null; const G = W.stationGeom(st), l = G.lines.find(q => q.key === otherKey); return l ? { G, st, l, I: G.islands[l.k] } : null; };
  // where a run's train stands at a station (its centre along the tracks), and whether it's in
  function trainAt(L, R) {
    const D = L.time.D, at = R.fromA ? L.sA : L.sB, p = W.railPoint(L, at);
    return { x: p.x, standing: elapsed >= R.dep - D && elapsed < R.dep, arrives: R.dep - D };
  }
  // can P step aboard now: their train standing at their platform, and P on that island beside it
  function canBoard(P, R, L) {
    const E = stLine(R.from, R.to); if (!E || !L) return false;
    const T = trainAt(L, R); if (!T.standing) return false;
    const S = W.stationSurface(P.x, P.y, P.z); if (!S || S.level !== 'platform' || !S.island || S.island.k !== E.l.k) return false;
    return Math.abs(P.x - T.x) < W.RAIL.cars * W.RAIL.carLen / 2 + 20;
  }
  function seatOnTrain(P, L, R, s, dir, off) {   // the third car of six
    const p = W.railPoint(L, s + dir * W.RAIL.carLen * .5, off);
    P.x = p.x; P.y = p.y; P.z = p.z + 12; P.a = Math.atan2(p.ty * dir, p.tx * dir);
  }
  function railAction(id, a) {
    const P = players.get(id); if (!P || P.isBot) return;
    if (serviceState(grid, 'transit') !== 'online') return toast(P, 'TRANSIT OFFLINE · The rail network has no power. The transit feeder is still dead.');
    if (a.op === 'go') {
      if (P.rail) return toast(P, 'You already have a ticket.');
      if (P.vehicle || P.riding) return toast(P, 'Tickets are sold from the machines inside the station.');
      const M = W.ticketMachineNear(P.x, P.y, P.z, 30); if (!M) return toast(P, 'Tickets are sold from the machines in the station hall and on the platforms.');
      const st = M.st, to = W.stationByKey(String(a.to));
      if (!to || !W.stationLinks(st).some(o => o.key === to.key)) return toast(P, 'No direct train there from here.');
      if (P.cash < RAIL_FARE) return toast(P, `A ticket is $${RAIL_FARE}.`);
      const L = W.railLine(st, to), dep = W.railNextDeparture(L, st, elapsed, 20), E = stLine(st.key, to.key);
      P.cash -= RAIL_FARE;
      P.rail = { line: L.key, name: L.name, from: st.key, to: to.key, toName: to.name, j: dep.j, fromA: dep.fromA, dep: dep.dep, arr: dep.arr, phase: 'ticket', plat: E.l.k + 1 };
      toast(P, `Ticket to ${to.name}, $${RAIL_FARE}. Platform ${E.l.k + 1}: the ${L.name} leaves in ${mmss(dep.dep - elapsed)}. Press E by the train to board.`);
    } else if (a.op === 'cancel') {
      const R = P.rail; if (!R || R.phase !== 'ticket') return;
      P.cash += RAIL_FARE; P.rail = null; toast(P, 'Ticket refunded.');
    } else if (a.op === 'skip') {
      const R = P.rail; if (!R || R.phase === 'arrive') return;
      const was = R.phase; R.phase = 'arrive'; P.riding = true;
      toast(P, was === 'ticket' ? `You ride the next train and doze off… waking as it pulls into ${R.toName}.` : `You doze off… and wake as the train pulls into ${R.toName}.`);
    }
  }
  function boardTrain(P) {
    const R = P.rail, L = railLineOf(R); if (!R || !L) return false;
    if (!canBoard(P, R, L)) return false;
    R.phase = 'aboard'; P.riding = true; P.vx = P.vy = 0;
    seatOnTrain(P, L, R, R.fromA ? L.sA : L.sB, R.fromA ? 1 : -1, R.fromA ? W.RAIL.track : -W.RAIL.track); P.tp++;
    toast(P, `All aboard for ${R.toName}. Doors close in ${mmss(R.dep - elapsed)}.`);
    return true;
  }
  function updateRail(P) {
    const R = P.rail; if (!R) return;
    const L = railLineOf(R); if (!L) { P.rail = null; P.riding = false; hop(P); return; }
    if (R.phase === 'ticket' && elapsed >= R.dep) {   // missed it: the ticket's good for the next one
      const st = W.stationByKey(R.from), n = W.railNextDeparture(L, st, elapsed, 0);
      Object.assign(R, { j: n.j, dep: n.dep, arr: n.arr });
      toast(P, `Your train left without you. The ticket's good for the next one: platform ${R.plat}, in ${mmss(n.dep - elapsed)}.`);
    }
    if (R.phase === 'aboard' && elapsed >= R.dep) { R.phase = 'ride'; toast(P, `Departing for ${R.toName}.`); }
    if (R.phase === 'ride') {
      const run = W.railRun(L, R.j, R.fromA, elapsed);
      if (!run) R.phase = 'arrive'; else seatOnTrain(P, L, R, run.s, run.dir, run.off);
    }
    if (R.phase === 'arrive') {   // out onto the destination's platform, beside the third car (the
      // station is laid out from its skeleton, so it's there even before its town is built)
      const E = stLine(R.to, R.from);
      P.rail = null; P.riding = false; hop(P);
      if (E) {
        const end = R.fromA ? L.sB : L.sA, dir = R.fromA ? 1 : -1, p = W.railPoint(L, end + dir * W.RAIL.carLen * .5), side = Math.sign(E.I.c - E.l.tv) || 1;
        P.x = p.x; P.y = E.st.y + E.l.tv + side * 33; P.z = E.G.zp;   // (just in from the edge: the well runs down the middle of the island) P.a = side * Math.PI / 2;
      }
      toast(P, `Welcome to ${R.toName}. The escalators down to the street are in the middle of the platform.`);
    }
  }

  // ---------------------------------------------------------------- interact (E)
  function interact(id) {
    const P = players.get(id); if (!P) return;
    if (fight) return;
    if (P.under) { underInteract(P); return; }
    if (breachNear(P)) { startFight(P, 'player'); return; }
    if (atAnnexDoor(P)) return toast(P, 'A steel door with no handle on this side, and no bell. Something behind it hums, and it doesn\'t stop.');   // (v22.20)
    if (P.rail) {
      const R = P.rail;
      if (R.phase === 'ticket') {
        if (boardTrain(P)) return;
        const L = railLineOf(R), T = L && trainAt(L, R);
        toast(P, T && T.standing ? `Your train is in at platform ${R.plat}: get on the platform beside it and press E.` : `Your train to ${R.toName} leaves from platform ${R.plat} in ${mmss(R.dep - elapsed)}${T && T.arrives > elapsed ? ` (it pulls in ${mmss(T.arrives - elapsed)} before)` : ''}. J: ride menu.`);
        return;
      }
      toast(P, 'You’re on the train. J: ride menu.'); return;
    }
    if (P.riding) {
      const t = P.tow?.truck;
      if (t && Math.abs(t.speed) > 20) { toast(P, 'Wait for the truck to stop.'); return; }
      P.riding = false;
      if (t) { P.x = t.x + Math.cos(t.a + Math.PI / 2) * 30; P.y = t.y + Math.sin(t.a + Math.PI / 2) * 30; P.a = t.a; }
      hop(P); toast(P, 'You hop out of the tow truck.'); return;
    }
    if (!P.vehicle && P.tow && dist(P, P.tow.truck) < 60) {
      if (P.tow.phase === 'enroute') { toast(P, 'Let the driver hook up your car first.'); return; }
      if (P.tow.phase === 'hook' || P.tow.phase === 'towing') { P.riding = true; hop(P); toast(P, 'You climb into the passenger seat.'); return; }
    }
    if (P.vehicle) {
      const v = P.vehicle;
      if (W.AIR.has(v.type) && planeHeight(v) > 12) { toast(P, 'Land first, or hold E to bail out.'); return; }
      if (v.air) { toast(P, 'Wait until you land.'); return; }
      if (Math.abs(v.speed) > 38) { toast(P, 'Slow down before getting out.'); return; }
      // step out beside it, at its level: on a roof, onto the roof if there's room
      const s = TYPES[v.type], out = (v.type === 'jet' || v.type === 'interceptor' ? 40 : W.AIR.has(v.type) ? 22 : s.width * .5) + 16, vz = vehicleFloorZ(v);
      const level = (x, y) => { const G = W.playerGround(x, y, vz); return G.g + G.surf; };
      const fits = (x, y, strict) => !W.solidAt(x, y, 10, 9, vz, 6) && (!strict || Math.abs(level(x, y) - vz) < 7);
      const spots = [-1, 1].map(side => ({ x: v.x + Math.cos(v.a + Math.PI / 2) * out * side, y: v.y + Math.sin(v.a + Math.PI / 2) * out * side }));
      spots.push({ x: v.x - Math.cos(v.a) * (s.length * .5 + 16), y: v.y - Math.sin(v.a) * (s.length * .5 + 16) });
      const spot = spots.find(q => fits(q.x, q.y, true)) || spots.find(q => fits(q.x, q.y, false)) || { x: v.x, y: v.y };
      P.x = clamp(spot.x, -LIM, LIM); P.y = clamp(spot.y, -LIM, LIM); P.vx = P.vy = 0; hop(P); P.z = vz; P.vz = 0;
      v.occupied = false; v.driver = null; v.speed = 0; v.throttle = 0; v.idleT = 0; P.vehicle = null; P.lastVehicle = v;
      toast(P, v.damage >= 1 ? 'Back on foot. Press C to call a tow.' : 'Back on foot.');
      return;
    }
    if (P.inside) { insideInteract(P); return; }
    { const c = lessonConsoleNear(P); if (c) { openConsole(P, c); return; } }
    const door = W.doorAtPoint(P.x, P.y, 16, P.z), v = nearestVehicle(P);
    if (door && (!v || Math.hypot(v.x - P.x, v.y - P.y) > 30)) { enterBuilding(P, door.b, door.door); return; }
    if (!v) { toast(P, 'No vehicle nearby.'); return; }
    if (!v.ai && Math.abs(v.speed) > 25) { toast(P, 'Wait for the vehicle to stop.'); return; }
    const jacked = !!v.ai;
    if (jacked) { v.ai = null; scarePeds(v, 160); }
    if (v.z === undefined) initVehicleZ(v);
    P.vehicle = v; P.lastVehicle = v; v.occupied = true; v.driver = P.id; v.steer = 0; v.throttle = 0; v.speed = 0; v.vx = v.vy = 0; v.idleT = 0;
    P.x = v.x; P.y = v.y; hop(P);
    if (v.type === 'interceptor') { v.thr = 0; toast(P, `Meridian Interceptor · warp drive online. W/S set the drive (up to ${Math.round(W.TYPES.interceptor.max * KMH_PER_WORLD_SPEED).toLocaleString('en-US')} km/h), hold SPACE to climb once you're rolling, Shift to brake. Hold E up there to bail out.`); }
    else if (v.type === 'heli') toast(P, 'Helicopter ready. Hold SPACE to lift off, W/S to fly, A/D to turn, X to come down. Hold E up there to bail out.');
    else if (W.AIR.has(v.type)) { v.thr = 0; toast(P, `${W.specOf(v).label} ready. W/S set the throttle: push it up, roll down the runway, hold SPACE to climb past ${Math.round(W.AIR_SPEC[v.type].lift * KMH_PER_WORLD_SPEED)} km/h. Hold E up there to bail out.`); }
    else if (v.sale && v.owner !== P.id) { v.saleHome = v.saleHome || { x: v.hx ?? v.x, y: v.hy ?? v.y }; toast(P, `Test drive: ${TYPES[v.type].label}, $${v.sale}. Buy it from the garage menu (J, 5), or bring it back.`); }
    else if (v.owner === P.id) toast(P, `Your ${TYPES[v.type].label}.`);
    else toast(P, jacked ? `You jacked a ${TYPES[v.type].label}. The driver runs off.` : `You got into a ${TYPES[v.type].label}.`);
  }
  function horn(id) {
    const P = players.get(id); if (!P || !P.vehicle || W.AIR.has(P.vehicle.type)) return;
    scarePeds(P.vehicle, 220);
    emit({ near: { x: P.vehicle.x, y: P.vehicle.y, r: 900 }, except: null }, { t: 'fx', k: 'horn', x: P.vehicle.x, y: P.vehicle.y });
  }

  // ---------------------------------------------------------------- traffic & peds
  // A car on a house's drive pulls out now and then (out of the way of players): it creeps to
  // the kerb, then joins the traffic going whichever way it picked.
  let pullT = 5;
  function pullOuts(dt) {
    pullT -= dt; if (pullT > 0) return; pullT = 4 + rnd() * 5;
    for (const P of players.values()) {
      const q = posOf(P), cands = [];
      for (const v of vehicles) if (v.dormant && v.onDrive && !v.driver) { const d = Math.hypot(v.x - q.x, v.y - q.y); if (d > 260 && d < 1100) cands.push(v); }
      if (!cands.length || rnd() < .4) continue;
      const v = cands[Math.floor(rnd() * cands.length)], ns = nearestRoadSample(v.x, v.y, 260); if (!ns) continue;
      const r = roadPaths[ns.ri], p = sampleRoad(r, ns.s), dx = v.x - p.x, dy = v.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (vehicles.some(o => o !== v && Math.abs(o.x - p.x) < 70 && Math.abs(o.y - p.y) < 70)) continue;
      const spec = TYPES[v.type];
      v.ai = { exit: { x: p.x + dx / d * (W.halfAt(r, ns.s) - 10), y: p.y + dy / d * (W.halfAt(r, ns.s) - 10) }, ri: ns.ri, s: ns.s, dir: rnd() < .5 ? 1 : -1, lat: 0, speed: 0, cruise: spec.cruise * (.85 + rnd() * .3), wait: 0, stun: 0, cool: 0, honk: 0 };
      v.onDrive = false; v.transient = true; v.lotParked = false;
    }
  }
  function driveOut(v, ai, dt) {
    const e = ai.exit, dx = e.x - v.x, dy = e.y - v.y, d = Math.hypot(dx, dy) || 1, want = Math.atan2(dy, dx);
    // nose-in cars reverse out; slow and steady either way
    const back = Math.cos(angleWrap(want - v.a)) < 0, face = back ? v.a + Math.PI : v.a, sp = Math.min(26, d * 1.5 + 4);
    v.a += clamp(angleWrap(want - face), -1.4 * dt, 1.4 * dt);
    v.x += dx / d * sp * dt; v.y += dy / d * sp * dt; v.vx = dx / d * sp; v.vy = dy / d * sp; v.speed = back ? -sp : sp;
    if (d < 10) {
      const road = roadPaths[ai.ri], p = sampleRoad(road, ai.s);
      ai.exit = null; ai.lat = road.width * .2 * ai.dir; ai.speed = 12;
      // face along the road the way it's going
      v.a = Math.atan2(p.ty * ai.dir, p.tx * ai.dir);
    }
  }
  function updateTraffic(dt) {
    pullOuts(dt);
    for (const v of vehicles) {
      const ai = v.ai; if (!ai) continue;
      if (ai.exit) { driveOut(v, ai, dt); continue; }
      if (ai.stun > 0) {
        ai.stun -= dt; v.x += v.vx * dt; v.y += v.vy * dt; const f = Math.exp(-dt * 3); v.vx *= f; v.vy *= f;
        if (hitBuilding(v.x, v.y, TYPES[v.type].length * .4, TYPES[v.type].width * .45)) { v.x -= v.vx * dt; v.y -= v.vy * dt; v.vx = v.vy = 0; }
        if (ai.stun <= 0) { const ns = nearestRoadSample(v.x, v.y, 220, ai.ri) || nearestRoadSample(v.x, v.y, 320); if (ns) { ai.ri = ns.ri; ai.s = ns.s; ai.speed = 0; } else v.ai = null; }
        continue;
      }
      const road = roadPaths[ai.ri]; if (!road) { v.ai = null; continue; }
      const sp = TYPES[v.type], hx = Math.cos(v.a), hy = Math.sin(v.a), look = 55 + ai.speed * .75;
      let gap = Infinity, byPlayer = false, atSignal = false;
      // stop lines: red, or amber when there is room to stop
      const RS = road.signals;
      if (RS && RS.length) for (const sg of RS) {
        const ahead = (sg.s - ai.s) * ai.dir - sg.stop;
        if (ahead < -2 || ahead > look + 40) continue;
        const st = signalState(W.signalOf(sg.sig), elapsed, sg.axis);
        if (st === 0 || (st === 1 && ahead > 28)) { if (ahead + 8 < gap) { gap = ahead + 8; atSignal = true; byPlayer = false; } }
      }
      const probe = (ox, oy, lat, len, isPlayer) => {
        const dx = ox - v.x, dy = oy - v.y, f = dx * hx + dy * hy; if (f <= 0 || f > look + len) return;
        if (Math.abs(-dx * hy + dy * hx) > lat) return; const g = f - len; if (g < gap) { gap = g; byPlayer = isPlayer; }
      };
      for (const o of vehicles) {
        if (o === v || o.alt > 20) continue; const dx = o.x - v.x, dy = o.y - v.y; if (dx * dx + dy * dy > (look + 90) ** 2) continue;
        const os = TYPES[o.type]; probe(o.x, o.y, (sp.width + os.width) * .45, (sp.length + os.length) * .5, !!o.driver);
      }
      for (const P of players.values()) if (!P.vehicle && !P.riding && !P.inside && Math.abs(P.x - v.x) < look + 40 && Math.abs(P.y - v.y) < look + 40) probe(P.x, P.y, 15, sp.length * .5 + 6, true);
      for (const p of peds) { if (p.hidden) continue; const dx = p.x - v.x, dy = p.y - v.y; if (dx * dx + dy * dy > (look + 40) ** 2) continue; probe(p.x, p.y, sp.width * .5 + 5, sp.length * .5 + 5, false); }
      const cruise = ai.cruise * (road.ist ? 2.1 : road.ramp ? 1.25 : road.kind === 'highway' ? 1.6 : road.kind === 'country' ? 1.3 : 1);
      let target = cruise; if (gap < look) target = cruise * clamp((gap - 10) / look, 0, 1);
      const halted = sceneHalts(v) || streetClosed(v); if (halted) target = 0;
      ai.speed += target > ai.speed ? Math.min(target - ai.speed, 110 * dt) : Math.max(target - ai.speed, -420 * dt);
      if (target < 4 && ai.speed < 6) {
        ai.wait += atSignal ? 0 : dt;
        if (halted) ai.wait = 0;   // (no horn, no turning round: it waits for the scene)
        else if (byPlayer && ai.wait > 1.2 && ai.honk <= 0) { emit({ near: { x: v.x, y: v.y, r: 700 } }, { t: 'fx', k: 'horn', x: v.x, y: v.y, soft: true }); ai.honk = 3 + rnd() * 2; }
        if (ai.wait > 20 && !roadPaths[ai.ri]?.oneway) { ai.dir *= -1; ai.wait = 0; }
      } else ai.wait = Math.max(0, ai.wait - dt);
      ai.honk -= dt; ai.cool -= dt;
      let r = roadPaths[ai.ri]; const prev = ai.s; ai.s += ai.dir * ai.speed * dt;
      let switched = false;
      if (ai.cool <= 0) for (const j of r.junctions) {
        if (!((j.s - prev) * (j.s - ai.s) <= 0 && j.s !== prev)) continue;
        const nr0 = roadPaths[j.to]; if (nr0 && nr0.oneway && j.ts > nr0.len - 25) continue;   // a one-way road is never entered at its far end
        if (j.end || rnd() < .3) { const nr = roadPaths[j.to]; if (!nr) break; ai.ri = j.to; ai.s = j.ts; ai.dir = nr.oneway ? 1 : j.ts < 25 ? 1 : (j.ts > nr.len - 25 ? -1 : (rnd() < .5 ? 1 : -1)); ai.cool = 1.2; switched = true; }
        break;
      }
      r = roadPaths[ai.ri];
      if (!switched && (ai.s < 0 || ai.s > r.len)) { ai.s = clamp(ai.s, 0, r.len); if (!r.oneway) ai.dir *= -1; else ai.speed = 0; }
      const p = sampleRoad(r, ai.s), latT = r.width * .2 * ai.dir;
      ai.lat = switched ? latT : ai.lat + (latT - ai.lat) * (1 - Math.exp(-dt * 2.2));
      const tx = p.x - p.ty * ai.lat, ty = p.y + p.tx * ai.lat, k = 1 - Math.exp(-dt * 7), ox = v.x, oy = v.y;
      v.x += (tx - v.x) * k; v.y += (ty - v.y) * k;
      const idt = 1 / Math.max(dt, 1e-4); v.vx = (v.x - ox) * idt; v.vy = (v.y - oy) * idt;
      const mv = Math.hypot(v.vx, v.vy), desired = mv > 4 ? Math.atan2(v.vy, v.vx) : Math.atan2(p.ty * ai.dir, p.tx * ai.dir);
      v.a = angleWrap(v.a + angleWrap(desired - v.a) * (1 - Math.exp(-dt * (mv > 4 ? 10 : 3))));
      v.speed = ai.speed;
      if (r.ist) { const dz = W.istDeckZ(v.x, v.y, r.dir); v.z = dz === null ? undefined : dz; } else if (r.ramp) v.z = undefined;   // up on a bridge
    }
  }
  function updatePeds(dt) {
    const fast = [];
    for (const v of vehicles) if (v.driver && !W.AIR.has(v.type) && Math.abs(v.speed) > 35) fast.push(v);
    for (const p of peds) {
      if (p.hidden) continue;
      if (p.down > 0) {
        p.down -= dt; p.x += (p.dvx || 0) * dt; p.y += (p.dvy || 0) * dt; const f = Math.exp(-dt * 4); p.dvx *= f; p.dvy *= f;
        if (hitBuilding(p.x, p.y, 4, 4)) { p.x -= p.dvx * dt; p.y -= p.dvy * dt; p.dvx = p.dvy = 0; }
        p.cross = null;
        if (p.down <= 0) { const ns = nearestRoadSample(p.x, p.y, 300); if (ns) { p.ri = ns.ri; p.s = ns.s; } p.panic = 4; p.down = 0; }
        continue;
      }
      for (const v of fast) { const dx = p.x - v.x, dy = p.y - v.y; if (dx * dx + dy * dy < 80 * 80) p.panic = 3; }
      if (p.panic > 0) p.panic -= dt;
      if (p.fare && p.panic <= 0) { p.phase += dt * 2; continue; }   // waiting for a cab
      const sp = p.panic > 0 ? 58 : p.speed;
      let r = roadPaths[p.ri]; if (!r) continue;
      if (p.cross) { if (p.panic > 0 && !p.cross.go) p.cross = null; else { crossStep(p, r, sp, dt); continue; } }
      const prev = p.s; p.s += p.dir * sp * dt;
      if (p.crossCool > 0) p.crossCool -= dt;
      else if (p.panic <= 0 && !p.fare) {
        const cs = r.crossings;
        if (cs && cs.length) { for (const c of cs) if ((prev - c.s) * (p.s - c.s) <= 0 && prev !== c.s) { if (rnd() < .45) { p.s = c.s; p.cross = { c, t: 0, go: false, wait: 0 }; } else p.crossCool = 3; break; } }
        else if (rnd() < dt * .01 && p.s > 30 && p.s < r.len - 30) p.cross = { c: { s: p.s, sig: -1, axis: 0 }, t: 0, go: false, wait: 0 };   // jaywalk on minor roads
        if (p.cross) { crossStep(p, r, sp, 0); continue; }
      }
      if (p.s < 0 || p.s > r.len) {
        const endS = p.s < 0 ? 0 : r.len, j = r.junctions.find(j => j.end && j.s === endS && j.gap < 40);
        const nr = j && roadPaths[j.to];
        if (nr && nr.kind !== 'highway' && nr.kind !== 'country') { p.ri = j.to; p.s = j.ts; p.dir = j.ts < 20 ? 1 : (j.ts > nr.len - 20 ? -1 : (rnd() < .5 ? 1 : -1)); }
        else { p.s = endS; p.dir *= -1; }
        r = roadPaths[p.ri];
      }
      const q = sampleRoad(r, p.s), offT = W.halfAt(r, p.s) + (p.panic > 0 ? 19 : 14);
      p.off += (offT - p.off) * (1 - Math.exp(-dt * 3));
      p.x = q.x - q.ty * p.side * p.off; p.y = q.y + q.tx * p.side * p.off; p.a = Math.atan2(q.ty * p.dir, q.tx * p.dir); p.phase += dt * strideRate(sp);
    }
  }
  // Pedestrians cross at zebra crossings: wait at the kerb for the road's red
  // (with time to spare) or, where there are no lights, for a gap in traffic.
  function crossStep(p, r, sp, dt) {
    const C = p.cross, c = C.c, q = sampleRoad(r, c.s), nx = -q.ty, ny = q.tx, edge = W.halfAt(r, c.s) + 7;
    if (!C.go) {
      C.wait += dt;
      let safe;
      if (c.sig >= 0) { const S = W.signalOf(c.sig); safe = signalState(S, elapsed, c.axis) === 0 && signalState(S, elapsed + 4.5, c.axis) === 0; }
      else {
        safe = true;
        for (const v of vehicles) {
          if (!(v.ai || v.driver) || Math.abs(v.x - q.x) > 200 || Math.abs(v.y - q.y) > 200 || Math.abs(v.speed) < 8) continue;
          if ((q.x - v.x) * Math.cos(v.a) + (q.y - v.y) * Math.sin(v.a) > -20 * Math.sign(v.speed)) { safe = false; break; }
        }
      }
      if (safe && C.wait > .4 + (p.ri % 3) * .3) C.go = true;
      else if (C.wait > 32) { p.cross = null; p.crossCool = 8; return; }
      p.off = edge; p.x = q.x + nx * p.side * edge; p.y = q.y + ny * p.side * edge;
      p.a = Math.atan2(-ny * p.side, -nx * p.side);
      return;
    }
    C.t += sp * dt / (2 * edge);
    const lat = p.side * edge * (1 - 2 * Math.min(1, C.t));
    p.x = q.x + nx * lat; p.y = q.y + ny * lat; p.a = Math.atan2(-ny * p.side, -nx * p.side); p.phase += dt * strideRate(sp);
    if (C.t >= 1) { p.side = -p.side; p.off = edge; p.cross = null; p.crossCool = 10; if (rnd() < .5) p.dir = -p.dir; }
  }
  // Hold E in the air: out you go, under a parachute, and the aircraft flies on without you.
  function bail(id) {
    const P = players.get(id), v = P && P.vehicle;
    if (!v || !W.AIR.has(v.type) || planeHeight(v) <= 12 ) { if (P) interact(id); return; }
    const z = vehicleFloorZ(v);
    v.occupied = false; v.driver = null; v.pilotless = { sink: v.type === 'heli' ? 12 : 6 }; v.idleT = 0;
    P.vehicle = null; P.lastVehicle = v; hop(P);
    P.x = v.x; P.y = v.y; P.z = z - 4; P.vz = -10; P.vx = v.vx * .8; P.vy = v.vy * .8; P.chute = true;
    emit(P.id, { t: 'fx', k: 'bail' });
    toast(P, 'You bail out! The canopy opens. WASD to steer it down.');
  }
  // An aircraft with nobody at the controls: wings keep going and slowly nose down, a helicopter
  // spins and autorotates down; either way it comes down hard and is a wreck.
  function flyPilotless(v, dt) {
    const g0 = W.groundZ(v.x, v.y), heli = v.type === 'heli', q = v.pilotless;
    q.sink = Math.min(heli ? 110 : 170, q.sink + (heli ? 30 : 22) * dt);
    v.speed *= Math.exp(-dt * (heli ? .6 : .06));
    v.a = angleWrap(v.a + (heli ? .9 : Math.sin(elapsed * .6 + v.id) * .18) * dt);
    v.vx = Math.cos(v.a) * v.speed; v.vy = Math.sin(v.a) * v.speed;
    v.pitch += ((heli ? -.1 : -.22) - (v.pitch || 0)) * (1 - Math.exp(-dt * 1.5));
    v.roll += ((heli ? .15 : .35 * Math.sin(elapsed * .4 + v.id)) - (v.roll || 0)) * (1 - Math.exp(-dt * 1.2));
    const nx = v.x + v.vx * dt, ny = v.y + v.vy * dt, b = W.hitBuilding(nx, ny, W.AIR_SPEC[v.type].r, 25);
    let hit = !!b && W.groundZ(nx, ny) + v.alt < b.top - 2;
    if (!hit) { v.x = clamp(nx, -LIM, LIM); v.y = clamp(ny, -LIM, LIM); }
    v.alt += g0 - W.groundZ(v.x, v.y) - q.sink * dt;
    const f = planeFloor(v.x, v.y);
    if (v.alt <= f || hit) {
      v.alt = Math.max(f, Math.min(v.alt, W.ALT_MAX)); v.pilotless = null; v.damage = 1; v.speed = 0; v.vx = v.vy = 0; v.pitch = 0; v.roll = heli ? .3 : .12; v.thr = 0; v.throttle = 0;
      emit({ near: { x: v.x, y: v.y, r: 4000 } }, { t: 'fx', k: 'aircrash', x: v.x, y: v.y, z: W.groundZ(v.x, v.y) + v.alt, id: v.id, type: v.type });
    }
  }
  function updateLooseVehicles(dt) {
    for (const v of vehicles) {
      if (v.pilotless) { if (v.driver) v.pilotless = null; else { flyPilotless(v, dt); continue; } }
      if (v.driver || v.ai || v.towed || v.service) continue;
      v.idleT = (v.idleT || 0) + dt;
      if (Math.abs(v.vx) + Math.abs(v.vy) < .5) { v.vx = v.vy = 0; v.speed = 0; continue; }
      const s = TYPES[v.type], nx = v.x + v.vx * dt, ny = v.y + v.vy * dt;
      if (W.solidAt(nx, ny, s.length * .42, s.width * .45, v.z ?? 0, 2)) { v.vx *= -.2; v.vy *= -.2; }
      else { v.y = clamp(ny, -LIM, LIM); v.x = clamp(nx, -LIM, LIM); }
      const f = Math.exp(-dt * 2.6); v.vx *= f; v.vy *= f;
    }
  }
  // Abandoned cars and expired service trucks quietly go once nobody is around to see it happen.
  function replenishTraffic() {
    for (const v of vehicles) if (v.transient && !v.driver && !v.towed && (v.idleT || 0) > 20 && farFromPlayers(v.x, v.y, 2000)) { dropVehicle(v); return; }
  }
  function resolveCollisions() {
    const driven = [];
    for (const v of vehicles) if (v.driver && !v.towed && !(W.AIR.has(v.type) && v.alt > 20)) driven.push(v);
    driven.forEach((v, i) => { v._di = i; });
    for (const a of driven) {
      for (const o of vehicles) {
        if (o === a || o.alt > 20 || o.towed) continue;
        if (o._di !== undefined && o.driver && o._di < a._di) continue;
        if (Math.abs(o.x - a.x) > 140 || Math.abs(o.y - a.y) > 140) continue;
        if (Math.abs(vehicleFloorZ(a) - vehicleFloorZ(o)) > 14) continue;   // different levels (a deck roof, the street)
        const rel = collidePair(a, o);
        if (o.ai && rel > 0) o.ai.stun = 2.2;
        if (rel > 45) {
          const PA = players.get(a.driver), PB = o.driver ? players.get(o.driver) : null;
          applyCrash(a, rel, PA ? hooksFor(PA) : NO_HOOKS);
          if (PB) applyCrash(o, rel * .8, hooksFor(PB)); else crashDamage(o, rel * .8);
        }
      }
    }
    for (const v of driven) delete v._di;
    for (const P of players.values()) if (!P.vehicle && !P.riding && !P.inside) pushFootOutOfVehicles(P, vehicles);
  }

  // ---------------------------------------------------------------- mechanics & garage
  const repairCost = v => Math.max(40, Math.round((v.damage * 260 + (v.body || 0) * 60) / 10) * 10);
  function repairAt(P, m, v) {
    const cost = repairCost(v), paid = Math.min(P.cash, cost); P.cash -= paid; v.damage = 0; v.body = 0; P.dirty = true;
    return paid < cost ? `${m.name} fixed it for the $${paid} you had.` : `${m.name} fixed your ${TYPES[v.type].label} — $${paid}.`;
  }
  const mechanicFor = v => MECHANICS.find(m => inRect(v.x, v.y, m.pad, 4));
  function updateMechanics(P, dt) {
    const v = P.vehicle;
    const m = v && !W.AIR.has(v.type) && !v.towed ? mechanicFor(v) : null;
    const power = serviceState(grid, 'workshop');   // dead: no repairs; on emergency power: half speed
    if (!m || power === 'offline' || (v.damage < .02 && (v.body || 0) < .05) || Math.abs(v.speed) > 25) { P.repairT = 0; return; }
    P.repairT += dt;
    if (P.repairT > (power === 'limited' ? 3.6 : 1.8)) { toast(P, repairAt(P, m, v)); chime(P); P.repairT = 0; }
  }
  function garageAction(P, a) {
    const v = P.vehicle;
    if (serviceState(grid, 'workshop') === 'offline') return toast(P, 'WORKSHOP OFFLINE · No power. Restore the civic feeder first.');
    if (a.op === 'deliver') {
      const g = P.garage[a.i | 0]; if (!g) return toast(P, 'No car in that garage slot.');
      if (P.vehicle) return toast(P, 'Step out of this vehicle first.');
      if (P.inside) return toast(P, 'Step outside first.');
      if (elapsed < P.deliverT) return toast(P, `Delivery driver is busy — ${Math.ceil(P.deliverT - elapsed)} s.`);
      const near = nearestRoadSample(P.x, P.y, 900); if (!near) return toast(P, 'No road nearby for the delivery.');
      const r = roadPaths[near.ri], p = sampleRoad(r, near.s), side = ((P.x - p.x) * -p.ty + (P.y - p.y) * p.tx) >= 0 ? 1 : -1, off = (W.halfAt(r, near.s) - 12) * side;
      const old = P.ownedCarId != null ? W.vehicleById.get(P.ownedCarId) : null;
      if (old && !old.driver && !old.towed) dropVehicle(old);
      const car = spawnVehicle(g.type, p.x - p.ty * off, p.y + p.tx * off, Math.atan2(p.ty, p.tx), g.color, { owner: P.id, wheel: g.wheel | 0 });
      P.ownedCarId = car.id; P.deliverT = elapsed + 20; P.lastVehicle = car;
      toast(P, `Your ${TYPES[g.type].label} is at the kerb.`); chime(P); return;
    }
    if (a.op === 'buy' && v && v.sale && v.owner !== P.id) {
      if (P.garage.length >= GARAGE_LIMIT) return toast(P, `Garage full (${GARAGE_LIMIT} cars).`);
      if (P.cash < v.sale) return toast(P, `You need $${v.sale} for this ${TYPES[v.type].label}.`);
      P.cash -= v.sale; P.garage.push({ type: v.type, color: v.color, wheel: v.wheel | 0 }); v.owner = P.id; v.home = false; P.ownedCarId = v.id; P.dirty = true;
      broadcast({ t: 'restyle', id: v.id, color: v.color, wheel: v.wheel | 0, owned: true });
      toast(P, `Sold! Your ${TYPES[v.type].label} for $${v.sale}. It's in your garage.`); v.sale = 0; chime(P); return;
    }
    const m = v ? mechanicFor(v) : null;
    if (!v || !m) return toast(P, 'Drive onto a mechanic’s pad (green wrench on the radar) to use the garage.');
    if (W.AIR.has(v.type) || !ROAD_TYPES.has(v.type)) return toast(P, 'The garage can’t work on that.');
    if (a.op === 'buy') {
      if (v.owner === P.id) return toast(P, 'You already own this one.');
      if (P.garage.length >= GARAGE_LIMIT) return toast(P, `Garage full (${GARAGE_LIMIT} cars).`);
      const price = TYPE_PRICE[v.type] || 1500; if (P.cash < price) return toast(P, `You need $${price} to buy this ${TYPES[v.type].label}.`);
      P.cash -= price; P.garage.push({ type: v.type, color: v.color, wheel: v.wheel | 0 }); v.owner = P.id; v.home = false; P.ownedCarId = v.id; P.dirty = true;
      broadcast({ t: 'restyle', id: v.id, color: v.color, wheel: v.wheel | 0, owned: true });
      toast(P, `Bought: ${TYPES[v.type].label} for $${price}. It's in your garage.`); chime(P); return;
    }
    if (a.op === 'paint' || a.op === 'wheels') {
      const cost = a.op === 'paint' ? 120 : 80; if (P.cash < cost) return toast(P, `That costs $${cost}.`);
      P.cash -= cost; P.dirty = true;
      if (a.op === 'paint') v.color = PAINT_SHOP[clamp(a.c | 0, 0, PAINT_SHOP.length - 1)];
      else v.wheel = ((v.wheel | 0) + 1) % WHEEL_STYLES.length;
      if (v.owner === P.id) { const g = P.garage.find(g => g.type === v.type && v.id === P.ownedCarId) || P.garage[P.garage.length - 1]; if (g) { g.color = v.color; g.wheel = v.wheel | 0; } }
      broadcast({ t: 'restyle', id: v.id, color: v.color, wheel: v.wheel | 0 });
      toast(P, a.op === 'paint' ? `Fresh paint — $${cost}.` : `${WHEEL_STYLES[v.wheel]} wheels fitted — $${cost}.`); chime(P);
    }
  }

  // ---------------------------------------------------------------- tow service
  function callTow(id) {
    const P = players.get(id); if (!P || P.under) return;
    if (P.tow) { cancelTow(P, 'Tow cancelled.'); return; }
    const v = P.vehicle || (P.lastVehicle && dist(P, P.lastVehicle) < 150 && !P.lastVehicle.driver ? P.lastVehicle : null);
    if (!v || W.AIR.has(v.type)) { toast(P, 'Stand by — or sit in — the car you want towed, then press C.'); return; }
    if (v.air) { toast(P, 'Land first!'); return; }
    if (v.damage < .05) { toast(P, "Your car's fine — no tow needed."); return; }
    const near = nearestRoadSample(v.x, v.y, 900);
    if (!near || !MECHANICS.length) { toast(P, 'No tow truck can reach you here.'); return; }
    let spawn = null;
    // Prefer a truck 70–140 m out; widen the search rather than giving up on sparse road networks.
    for (const [lo, hi, maxCost, tries] of [[700, 1400, 3500, 120], [400, 2600, 6000, 160]]) {
      for (let i = 0; i < tries / 10 && !spawn; i++) {
        const sp = roadSpotNear(v.x, v.y, lo, hi, 20); if (!sp) continue;
        const { r, s, p } = sp, route = findRoute(r.index, s, near.ri, near.s, maxCost); if (route && route.cost < maxCost) spawn = { r, s, p, route };
      }
      if (spawn) break;
    }
    if (!spawn) { toast(P, 'All tow trucks are busy — try again in a moment.'); return; }
    const { r, s, p, route } = spawn, dir = Math.sign(route.segs[0].s1 - route.segs[0].s0) || 1, lat = r.width * .2 * dir;
    const truck = spawnVehicle('tow', p.x - p.ty * lat, p.y + p.tx * lat, Math.atan2(p.ty * dir, p.tx * dir), null, { service: true, transient: true });
    truck.driver = null;
    P.tow = { truck, car: v, phase: 'enroute', route: route.segs, k: 0, ri: r.index, s, lat, speed: 0, t: 0, stuck: 0, reqX: v.x, reqY: v.y, mech: null };
    broadcast({ t: 'restyle', id: truck.id, color: truck.color, wheel: 0, service: true });
    toast(P, `Meridian Recovery is on the way — about ${Math.round(route.cost * WORLD_TO_METERS)} m out.`); chime(P);
  }
  function cancelTow(P, msg) {
    const tow = P.tow; if (!tow) return;
    const { truck, car } = tow;
    if (car.towed) { car.towed = false; car.z = undefined; }
    truck.service = false; giveTruckToTraffic(truck);
    broadcast({ t: 'restyle', id: truck.id, color: truck.color, wheel: 0, service: false });
    if (P.riding) { P.riding = false; P.x = truck.x - Math.sin(truck.a) * 24; P.y = truck.y + Math.cos(truck.a) * 24; hop(P); }
    P.tow = null; if (msg) toast(P, msg);
  }
  function giveTruckToTraffic(truck) {
    const ns = nearestRoadSample(truck.x, truck.y, 300); if (!ns) return;
    truck.ai = { ri: ns.ri, s: ns.s, dir: rnd() < .5 ? 1 : -1, lat: 0, speed: 0, cruise: TYPES.tow.cruise, wait: 0, stun: 0, cool: 1, honk: 0 };
  }
  const hookPose = (truck, car) => { const back = TYPES.tow.length / 2 + TYPES[car.type].length / 2 + 2; return { x: truck.x - Math.cos(truck.a) * back, y: truck.y - Math.sin(truck.a) * back, a: truck.a }; };
  function towDrive(P, dt) {
    const tow = P.tow, v = tow.truck, segs = tow.route;
    if (tow.k >= segs.length) { tow.speed = Math.max(0, tow.speed - 300 * dt); return tow.speed < 1; }
    const seg = segs[tow.k]; if (tow.ri !== seg.ri) { tow.ri = seg.ri; tow.s = seg.s0; }
    const dir = Math.sign(seg.s1 - tow.s) || 1;
    let remain = Math.abs(seg.s1 - tow.s); for (let i = tow.k + 1; i < segs.length; i++) remain += Math.abs(segs[i].s1 - segs[i].s0);
    let target = Math.min(TYPES.tow.cruise, (remain + 8) * 1.3);
    const hx = Math.cos(v.a), hy = Math.sin(v.a), look = 50 + tow.speed * .7, sp = TYPES.tow;
    let gap = Infinity;
    const probe = (ox, oy, lat, len) => { const dx = ox - v.x, dy = oy - v.y, f = dx * hx + dy * hy; if (f <= 0 || f > look + len) return; if (Math.abs(-dx * hy + dy * hx) > lat) return; gap = Math.min(gap, f - len); };
    if (tow.stuck < 6) {
      for (const o of vehicles) { if (o === v || o === tow.car || o.alt > 20) continue; if (Math.abs(o.x - v.x) > look + 90 || Math.abs(o.y - v.y) > look + 90) continue; const os = TYPES[o.type]; probe(o.x, o.y, (sp.width + os.width) * .45, (sp.length + os.length) * .5); }
      for (const Q of players.values()) if (!Q.vehicle && !Q.riding) probe(Q.x, Q.y, 15, sp.length * .5 + 6);
      for (const p of peds) if (!p.hidden && Math.abs(p.x - v.x) < look + 40 && Math.abs(p.y - v.y) < look + 40) probe(p.x, p.y, sp.width * .5 + 5, sp.length * .5 + 5);
    }
    if (gap < look) target = Math.min(target, TYPES.tow.cruise * clamp((gap - 10) / look, 0, 1));
    tow.stuck = target < 3 ? tow.stuck + dt : Math.max(0, tow.stuck - dt * 2); if (tow.stuck > 9) tow.stuck = 0;
    tow.speed += target > tow.speed ? Math.min(target - tow.speed, 110 * dt) : Math.max(target - tow.speed, -420 * dt);
    const step = Math.min(Math.abs(seg.s1 - tow.s), tow.speed * dt); tow.s += dir * step;
    if (Math.abs(seg.s1 - tow.s) < .5) { tow.k++; if (tow.k < segs.length) { tow.ri = segs[tow.k].ri; tow.s = segs[tow.k].s0; } }
    const rr = roadPaths[tow.ri], p = sampleRoad(rr, tow.s), d2 = tow.k < segs.length ? Math.sign(segs[tow.k].s1 - tow.s) || dir : dir;
    // keep to the inside of the kerb lane, where cars are parked on the wider roads
    const lane = Math.min(rr.width * .2, Math.max(rr.width * .1, rr.half - 25 - TYPES.tow.width / 2));
    tow.lat += (lane * d2 - tow.lat) * (1 - Math.exp(-dt * 2.2));
    const tx = p.x - p.ty * tow.lat, ty = p.y + p.tx * tow.lat, k = 1 - Math.exp(-dt * 6), ox = v.x, oy = v.y;
    v.x += (tx - v.x) * k; v.y += (ty - v.y) * k;
    const idt = 1 / Math.max(dt, 1e-4); v.vx = (v.x - ox) * idt; v.vy = (v.y - oy) * idt; v.speed = tow.speed;
    const mv = Math.hypot(v.vx, v.vy); if (mv > 4) v.a = angleWrap(v.a + angleWrap(Math.atan2(v.vy, v.vx) - v.a) * (1 - Math.exp(-dt * 10)));
    return false;
  }
  function poseCar(car, x, y, a, lift) {
    car.x = x; car.y = y; car.a = a; car.pitch = .14 * lift; car.roll = 0;
    car.z = W.physGround(car.x, car.y) + TYPES[car.type].length * .5 * Math.sin(car.pitch); car.surf = W.surfaceOffset(car.x, car.y);
  }
  function updateTow(P, dt) {
    const tow = P.tow; if (!tow) return;
    const { truck, car } = tow; tow.t += dt;
    if (truck.driver) { cancelTow(P, 'Someone took the tow truck — service cancelled.'); return; }
    if (car.driver && car.driver !== P.id) { cancelTow(P, 'Someone drove off in your car — tow cancelled.'); return; }
    if (tow.phase === 'enroute') {
      if (Math.hypot(car.x - tow.reqX, car.y - tow.reqY) > 220) { cancelTow(P, 'You drove off — tow cancelled.'); return; }
      if (towDrive(P, dt)) {
        tow.phase = 'hook'; tow.t = 0; tow.from = { x: car.x, y: car.y, a: car.a };
        if (P.vehicle === car) {
          P.vehicle = null; car.occupied = false; car.driver = null;
          P.x = car.x + Math.cos(car.a + Math.PI / 2) * (TYPES[car.type].width * .5 + 16); P.y = car.y + Math.sin(car.a + Math.PI / 2) * (TYPES[car.type].width * .5 + 16); P.a = car.a; hop(P);
        }
        toast(P, 'The driver is hooking up your car. Press E by the cab to ride along.');
      }
    } else if (tow.phase === 'hook') {
      const T = clamp(tow.t / 2.6, 0, 1), e = T * T * (3 - 2 * T), h = hookPose(truck, car);
      car.towed = true; car.vx = car.vy = 0; car.speed = 0;
      poseCar(car, tow.from.x + (h.x - tow.from.x) * e, tow.from.y + (h.y - tow.from.y) * e, tow.from.a + angleWrap(h.a - tow.from.a) * e, e);
      if (T >= 1) {
        let best = null;
        for (const m of MECHANICS) { const r = findRoute(tow.ri, tow.s, m.ri, m.s); if (r && (!best || r.cost < best.r.cost)) best = { m, r }; }
        if (!best) { cancelTow(P, 'The driver could not find a route — sorry!'); return; }
        tow.mech = best.m; tow.route = best.r.segs; tow.k = 0; tow.phase = 'towing'; tow.speed = 0;
        toast(P, `Towing to ${best.m.name}.`);
      }
    } else if (tow.phase === 'towing') {
      const arrived = towDrive(P, dt), h = hookPose(truck, car); poseCar(car, h.x, h.y, h.a, 1); car.vx = truck.vx; car.vy = truck.vy;
      if (arrived) { tow.phase = 'drop'; tow.t = 0; tow.from = { x: car.x, y: car.y, a: car.a }; }
    } else if (tow.phase === 'drop') {
      const m = tow.mech, T = clamp(tow.t / 2.4, 0, 1), e = T * T * (3 - 2 * T);
      poseCar(car, tow.from.x + (m.cx - tow.from.x) * e, tow.from.y + (m.cy - tow.from.y) * e, tow.from.a + angleWrap(m.heading - tow.from.a) * e, 1 - e);
      if (T >= 1) {
        car.towed = false; car.z = undefined; car.vx = car.vy = 0; P.stats.tows++;
        if (P.riding) { P.riding = false; P.x = m.cx - Math.cos(m.heading) * 48 + Math.sin(m.heading) * 30; P.y = m.cy - Math.sin(m.heading) * 48 - Math.cos(m.heading) * 30; P.a = Math.atan2(m.cy - P.y, m.cx - P.x); P.vx = P.vy = 0; hop(P); }
        toast(P, repairAt(P, m, car) + ' It is waiting on the pad.'); chime(P);
        truck.service = false; giveTruckToTraffic(truck); P.tow = null;
        broadcast({ t: 'restyle', id: truck.id, color: truck.color, wheel: 0, service: false });
      }
    }
    if (P.riding && P.tow) { P.x = truck.x; P.y = truck.y; }
  }

  // ---------------------------------------------------------------- drive-up places
  // Gas stations patch you up under the canopy; dealers lend you a car to try.
  // ---------------------------------------------------------------- going inside (v20.0)
  // Any building with a way in: E at its door takes you inside its own generated rooms (the same
  // ones every time, for everyone). Your place in the world stays just inside the door; you walk
  // the floor in P.ix/P.iy. Walk back out of the door (or press E by it) to leave.
  // (v21.25) A shop unit's inside is its door's; a building of one business has a doorway inside for
  // each of its doors: you come in at the one you used, and leave by whichever you walk out of.
  function enterBuilding(P, b, d = W.doorsOf(b)[0]) {
    const I = W.interiorFor(b, d); if (!I) return;
    const post = W.doorPost(b, d), k = Math.max(0, I.outDoors.findIndex(q => q.id === d.id)), e = I.exits[I.doorExit[k] ?? 0];
    P.inside = { id: b.id, key: I.key, b, I }; P.x = post.inX; P.y = post.inY; P.vx = P.vy = 0;
    P.ix = e.spawn.x; P.iy = e.spawn.y; P.ia = e.spawn.a; P.ivx = P.ivy = 0; hop(P);
    toast(P, b === relayBuilding() ? `${I.label} · The municipal relay is somewhere in the back rooms.` : W.isExchange(b) ? `TELEPHONE EXCHANGE · The carrier rack is in the back room.` : inSwitch(P) ? 'SWITCHING CENTRE · The server room is in the back corner.' : `${I.label} · Walk out the door to leave.`);
  }
  // ---- consoles: a terminal in a building that opens a challenge on the player's screen. The client
  // draws the challenge; the answer comes back here, and only this checks it.
  const relayBuilding = () => W.relaySite();
  const relayTarget = () => { const b = relayBuilding(); if (!b) return null; const p = W.doorPost(b); return { x: Math.round(p.x), y: Math.round(p.y), buildingId: b.id }; };
  function relayCabinet() {
    const b = relayBuilding(), I = b && W.interiorFor(b);
    return I && I.utilityCloset ? { b, x: I.utilityCloset.interaction.x, y: I.utilityCloset.interaction.y } : null;
  }
  // (v22.5) the telephone exchange's carrier rack, where chapter 2's near end is spliced
  function exchangeRack() {
    const b = W.exchangeSite(), I = b && W.interiorFor(b);
    return I && I.utilityCloset ? { b, x: I.utilityCloset.interaction.x, y: I.utilityCloset.interaction.y } : null;
  }
  function consoleNear(P) {
    if (!P.inside) return null;
    if (P.under) { const s = underAt(P.under); return s && s.host !== undefined ? 'under' : null; }   // (v22.18)
    const c = relayCabinet();
    if (c && P.inside.id === c.b.id && Math.hypot(P.ix - c.x, P.iy - c.y) <= CONSOLE_REACH) return 'relay';
    const x = exchangeRack();
    if (x && P.inside.id === x.b.id && Math.hypot(P.ix - x.x, P.iy - x.y) <= CONSOLE_REACH) return 'rack';
    const F = farRack();   // (v22.7) the next city's exchange
    return F && P.inside.id === F.b.id && Math.hypot(P.ix - F.x, P.iy - F.y) <= CONSOLE_REACH ? 'far-rack' : serverNear(P) ? 'server' : null;
  }
  // (v22.16) the switching centre's console
  const inSwitch = P => !!P.inside && P.inside.id === lessonSites().switch?.buildingId;
  function serverNear(P) { const q = inSwitch(P) && P.inside.I.utilityCloset?.interaction; return !!q && Math.hypot(P.ix - q.x, P.iy - q.y) <= CONSOLE_REACH; }
  function farRack() {
    const N = nextCity(), b = N.key && W.farExchangeSite(N.key), I = b && W.interiorFor(b);
    return I && I.utilityCloset ? { b, x: I.utilityCloset.interaction.x, y: I.utilityCloset.interaction.y } : null;
  }
  function openConsole(P, which = 'relay') {
    if (which === 'rack') {   // (v22.5) the carrier rack: the splice tray, (v22.6) the optics; only while it is the mission's
      const M = MISSIONS[campaign.mission];
      if (campaign.equipment.includes('deck')) return under(P);   // (v22.18)
      if (!M || !rackLesson(M.console)) return toast(P, M && M.console === 'far-splice' ? `CARRIER RACK · The near end is done. The far end is in ${titleCase(nextCity().name)}.` : campaign.done.includes('route') ? 'CARRIER RACK · The second carrier is traced: from a warehouse in Port Meridian to a name with no address.' : campaign.done.includes('address') ? 'CARRIER RACK · The Society\'s network is addressed. The second carrier blinks away on the pair beside it.' : campaign.done.includes('far-splice') ? 'CARRIER RACK · The link is up. Two carriers on the lit pair, and only one of them is yours.' : campaign.done.includes('budget') ? 'CARRIER RACK · The optic is in and light is going out. Nothing comes back yet.' : campaign.done.includes('splice') ? 'CARRIER RACK · The near end is spliced. Six strands lit to the cut.' : 'CARRIER RACK · Patch panels and a splice tray. Nothing for you here yet.');
      return emit(P.id, { t: 'console', id: M.console, seed: W.worldSeed(), key: M.console });
    }
    if (which === 'far-rack') {   // (v22.7) the far exchange's rack: the far end, only while it is the mission's
      const M = MISSIONS[campaign.mission];
      if (!M || M.console !== 'far-splice') return toast(P, campaign.done.includes('far-splice') ? 'CARRIER RACK · The link is up. Two carriers on the meter, and only one of them is yours.' : 'CARRIER RACK · The cut cable from Port Meridian comes in here.');
      return emit(P.id, { t: 'console', id: 'far-splice', seed: W.worldSeed(), key: 'far-splice' });
    }
    if (which === 'server') {   // (v22.16) the switching centre's server, only while it is the mission's
      const M = MISSIONS[campaign.mission];
      if (!M || M.console !== 'service') return toast(P, campaign.done.includes('service') ? 'SERVER · Your rule is in the list. The copy is still running, and nobody has noticed.' : 'SERVER · Locked. Rows of green lights, and one amber.');
      return emit(P.id, { t: 'console', id: 'service', seed: W.worldSeed(), key: 'service' });
    }
    if (which !== 'relay') return emit(P.id, { t: 'console', id: which, seed: W.worldSeed(), key: which });
    if (campaign.done.includes('dark-city')) return toast(P, 'The relay is stable. The emergency circuit is carrying its limited load.');
    emit(P.id, { t: 'console', id: 'relay', seed: W.worldSeed(), key: relayBuilding().id });
  }
  // (v22.18) the Underlay: you go under at the carrier rack, the world stands still, and you come back up beside it
  const through = () => hasFlag(campaign, 'handshaken');
  const past = () => hasFlag(campaign, 'edge-won');   // (v22.20) the gate is open, and so is the last route
  function under(P) {
    if (past()) W.annexSite();
    P.under = goUnder(W.worldSeed(), { through: through(), past: past() }); P.cmds.length = 0; P.vx = P.vy = P.ivx = P.ivy = 0;
    emit(P.id, { t: 'fx', k: 'under' });
    if (!hasFlag(campaign, 'been-under')) { setFlag(campaign, 'been-under'); saveCampaign(); scene = { id: 'hartley-under', pid: P.id, node: null, t: 0, radio: true }; enterNode(DIALOGUES['hartley-under'].start); }
    else toast(P, 'THE UNDERLAY · The way up is where you came down.');
  }
  function surface(P, thrown) {
    P.under = null; P.cmds.length = 0; emit(P.id, { t: 'fx', k: 'surface', thrown: !!thrown });
    if (thrown) chime(P, false);
    toast(P, thrown ? 'TRACED · They had all of you for a moment, and threw it out. You are back at the rack.' : 'You come up beside the rack. The clock on it hasn\'t moved.');
  }
  function underInteract(P) {
    const B = P.under, s = underAt(B);
    if (breachNear(P)) return startFight(P, 'player');   // (v22.19)
    if (s === 'up') return surface(P);
    if (!s) return toast(P, 'Nothing here but strands. The way up is where you came down.');
    if (s.host === undefined) return toast(P, s.name === 'THE GATE' && siteWon('edge') ? 'THE GATE · It stands open. The last route starts behind it, and you can hear something running at the other end.' : s.text);
    const con = MISSIONS[campaign.mission]?.console, near = CONSOLES[con]?.near === 'under' ? con : null;
    if (near === 'key' && s.host !== CONSOLES.key.at(W.worldSeed())) return toast(P, `${s.name} · No login file here. It is on the machine you connected to.`);
    if (s.name === 'ANNEX' && near !== 'root') return toast(P, hasFlag(campaign, 'rooted') ? 'ANNEX · Its records are open to you. The newest line is from this hour: STATE, NOT FINISHED.' : 'ANNEX · It hums, and it doesn\'t stop.');   // (v22.20)
    if (near === 'root' && s.name !== 'ANNEX') return toast(P, `${s.name} · The machine that runs the jobs is at the end of the last route.`);
    if (!near) return toast(P, through() ? `${s.name} · The line you opened through the old range is still up.` : `${s.name} · It hums.`);
    B.busy = true; B.vx = B.vy = 0; emit(P.id, { t: 'console', id: near, seed: W.worldSeed(), key: s.host });
  }
  // the one place an answer is judged: the consoles' own checks are the table in consoles.js (v22.12)
  function consoleSolve(id, which, rot) {
    const P = players.get(id); if (!P) return false;
    const R = Object.hasOwn(CONSOLES, which) ? CONSOLES[which] : null, reply = m => { emit(P.id, { t: 'console-result', ...m }); return m.ok; };
    const at = P.under && underAt(P.under), stands = !R || R.near !== 'under' || (at && at.host !== undefined && at.host === R.at(W.worldSeed(), rot));   // (v22.18) at the machine the answer is for
    const here = R && stands && (R.near === 'cabinet' ? lessonConsoleNear(P) === which : consoleNear(P) === R.near);
    if (!here || !(R.mission || MISSIONS[campaign.mission]?.console === which)) return reply({ ok: false, text: lostText(which) });
    if (R.mission && campaign.done.includes(R.mission)) return reply({ ok: true });
    const r = R.check(W.worldSeed(), rot, which === 'relay' ? relayBuilding().id : which);
    if (!r.ok) {
      if (P.under && (P.under.trace += TRACE.wrong) >= 100) { reply({ ok: false, text: r.why }); surface(P, true); return false; }   // (v22.18) a wrong answer is heard
      return reply({ ok: false, text: r.why });
    }
    const text = completeMission(campaign, R.mission || campaign.mission);
    if (r.trip) { AFTER_TRIP[r.trip](P, r, reply); return true; }
    if (text) { saveCampaign(); toast(P, text); chime(P); }
    if (P.under) for (const L of P.under.U.links) if (L.b !== 'annex') L.open = true;   // (v22.18) the way through
    return reply({ ok: true });
  }
  // (v22.3) the civic breaker went too: City Hall goes dark, the fence with it, and the guards know you're here
  const AFTER_TRIP = {
    civic(P, r, reply) {
      setFlag(campaign, 'civic-tripped'); setFeeder(campaign.grid, 'civic', 'dead'); saveCampaign();
      reply({ ok: true, trip: 'civic' }); chime(P, false); startFight(P, 'foe', r.why);
    }
  };
  // (v22.3) the operator's fence is live from Harold's call until the short: walk into it and it throws you back out
  let zapT = 0;
  function updateFenceZap(dt) {
    if ((zapT -= dt) > 0) return;
    const m = campaign.mission; if (m !== 'short' && m !== 'short-fence') return;
    const R = lessonSites().civic; if (!R) return;
    for (const P of players.values()) {
      if (P.vehicle || P.inside || P.riding || P.rail || P.dead) continue;
      if (P.x < R.x + 4 || P.x > R.x + R.w - 4 || P.y < R.y + 4 || P.y > R.y + R.h - 4) continue;
      // inside: back out the nearest side (City Hall's side is its wall)
      const dl = P.x - R.x, dr = R.x + R.w - P.x, db = R.y + R.h - P.y, k = Math.min(dl, dr, db);
      if (k === db) P.y = R.y + R.h + 26; else if (k === dl) P.x = R.x - 26; else P.x = R.x + R.w + 26;
      P.vx = P.vy = 0; hop(P); zapT = 1.5;
      campaign.kit.charge = Math.max(0, campaign.kit.charge - 10);
      emit(P.id, { t: 'fx', k: 'zap' }); toast(P, 'THE FENCE IS LIVE · It throws you back. Short it at its cabinet first.');
    }
  }
  // ---------------------------------------------------------------- the scene (v21.2)
  // Leaving the relay office with the circuit closed starts the current mission's scene: Harold runs
  // up and talks. The sim walks the dialogue graph; the client draws the node it is sent.
  const LEASE_SECONDS = LEASE_DAYS * 1440 / CLOCK_RATE;
  const WAVE_SPEED = 500, WAVE_TIME = 14;   // the front leaves the relay door and speeds up: R = speed·age·(1 + age/6), about 2.3 km by the end
  const clearLine = (x0, y0, x1, y1) => {   // no building or water between two points (a coarse walk)
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 40);
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; let hit = W.waterAt(x, y, 10);
      if (!hit) W.buildingsNear(x, y, 60, b => { if (x > b.x - 8 && x < b.x + b.w + 8 && y > b.y - 8 && y < b.y + b.h + 8) hit = true; });
      if (hit) return false;
    }
    return true;
  };
  // (v21.32) the blackout's night doesn't end by itself: the clock stands until the Society's power-on
  function clockHeld() { return !hasFlag(campaign, 'powered'); }
  // (v21.32) while Harold runs up and talks, traffic near the conversation pulls up and waits
  const SCENE_HALT_R = 600;
  // (v22.7) the operator's closed street: traffic stops at its barriers (and what is inside stays, as cover) until the win
  function streetClosed(v) { const R = fightSite() || (campaign.mission === 'route-done' && siteOf('switchyard')); return !!R && !!R.street && v.x > R.x - 70 && v.x < R.x + R.w + 70 && v.y > R.y - 70 && v.y < R.y + R.h + 70; }
  function sceneHalts(v) { if (!actor || (actor.mode !== 'run' && actor.mode !== 'talk')) return false; const P = scene && players.get(scene.pid), c = P || actor; return Math.abs(v.x - c.x) < SCENE_HALT_R && Math.abs(v.y - c.y) < SCENE_HALT_R; }
  // (v21.33) the lesson addresses, for {farad} and {ohm} in briefs and lines
  function lessonFill() {
    const S = lessonSites(), a = q => q ? q.address : 'the address Harold gave you', cs = callsignOptions(W.worldSeed());
    const A = campaign.plot.found ? annexPlace() : null;   // (v22.20)
    return { annexkm: A ? A.km.toFixed(1) : '?', annexdir: A ? A.dir.toLowerCase() : 'out', annexland: A ? A.land : 'the country', farad: a(S.farad), ohm: a(S.ohm), henry: a(S.henry), plant: a(S.plant), civic: a(S.civic), joule: a(S.joule), exchange: a(S.exchange), switch: a(S.switch), farexchange: a(farSites() && farSites().farex), nextcity: titleCase(nextCity().name) || 'the next city', cablekm: (nextCity().km || 0).toFixed(1), callsign: campaign.callsign || 'Electron', cs0: cs[0], cs1: cs[1], cs2: cs[2] };
  }
  // the current objective's world position: the relay office's door, an Electron's door, the substation's gate, a cabinet
  function missionTarget(P) {
    const M = MISSIONS[campaign.mission]; if (!M) return null;
    if (M.markAt) { const q = siteOf(M.markAt); return q ? { x: Math.round(q.x), y: Math.round(q.y), buildingId: q.buildingId } : null; }   // (v22.13) a place to look at
    if (M.console === 'relay') return relayTarget();
    if (M.console === 'far-splice') { const F = farSites(); return F ? { x: F.farex.x, y: F.farex.y, buildingId: F.farex.buildingId } : null; }   // (v22.7)
    if (M.console === 'service') { const q = lessonSites().switch; return q ? { x: Math.round(q.x), y: Math.round(q.y), buildingId: q.buildingId } : null; }   // (v22.16)
    if (rackLesson(M.console) || CONSOLES[M.console]?.near === 'under') { const b = W.exchangeSite(); if (!b) return null; const p = W.doorPost(b); return { x: Math.round(p.x), y: Math.round(p.y), buildingId: b.id }; }   // (v22.5)
    const S = lessonSites(), at = q => q ? { x: Math.round(q.x), y: Math.round(q.y) } : null;
    if (M.meet) return at(M.meetAt ? siteOf(M.meetAt) && siteOf(M.meetAt).meet : S[M.meet]);   // (v22.2) meetAt: somewhere else than their door
    if (M.console === 'continuity') return hasFlag(campaign, 'fence') ? null : at(S.substation && S.substation.gate);   // past the fence, the cable is the guide
    if (M.console === 'resistance') return at(S.cabinets.commerce);
    if (M.console === 'short') return at(S.civic && S.civic.panel);   // (v22.3)
    if (M.fight && FIGHT_SITES[M.fight]?.under) return at(siteOf('exchange'));   // (v22.19)
    if (M.fight) { const R = siteOf(M.fight); return R ? at(siteWon(M.fight) ? R.panel : R.gate) : M.fight === 'farx' ? at(siteOf('fargate')) : null; }   // (v22.2: any fight's site; v22.7: the town's gate until the far city is built)
    return null;
  }
  // an Electron waits a step out from their door while you are within 150 m; on foot within 9 m, the scene starts
  const MEET_SHOW = 1500, MEET_TALK = 90;
  function meetElectron(M, free) {
    const S = lessonSites(), spot = M.meetAt ? siteOf(M.meetAt) && siteOf(M.meetAt).meet : S[M.meet]; if (!spot) return;
    const st = spot.step ?? 22, sx = spot.x + Math.cos(spot.a) * st, sy = spot.y + Math.sin(spot.a) * st;
    let near = null, nd = Infinity;
    for (const P of players.values()) { if (P.inside) continue; const d = Math.hypot(P.x - sx, P.y - sy); if (d < nd) { nd = d; near = P; } }
    if (!actor && near && nd < MEET_SHOW) {
      actor = { id: M.meet, x: sx, y: sy, a: spot.a, sp: 0, mode: 'wait', home: { x: spot.x, y: spot.y }, pid: near.id };
      // (v22.3) the others stand in a row either side of them, a step back
      const px = -Math.sin(spot.a), py = Math.cos(spot.a), n = (M.crowd || []).length;
      crowd = n ? M.crowd.map((id, i) => { const k = (i < n / 2 ? i - n / 2 : i - n / 2 + 1) * 26; return { id, x: spot.x + Math.cos(spot.a) * 14 + px * k, y: spot.y + Math.sin(spot.a) * 14 + py * k, a: spot.a }; }) : null;
    }
    if (!actor || actor.id !== M.meet) return;
    if (actor.mode === 'wait') {
      if (!near || nd > MEET_SHOW * 1.3) { actor = null; return; }
      actor.pid = near.id;
      if (nd < MEET_TALK && free(near)) { actor.mode = 'talk'; scene = { id: M.scene, pid: near.id, node: null, t: 0 }; enterNode(DIALOGUES[M.scene].start); }
    }
  }
  // (v21.33) where the lesson cabinets are and whether you stand at one (on foot, outdoors)
  const CAB_REACH = 30, FENCE_REACH = 200;
  function lessonConsoleNear(P) {
    const M = MISSIONS[campaign.mission]; if (!M || P.inside || P.vehicle || P.riding) return null;
    const S = lessonSites(), c = M.console === 'continuity' ? S.cabinets.residential : M.console === 'resistance' ? S.cabinets.commerce : M.console === 'short' ? S.civic && S.civic.panel : M.fight && S[M.fight] && siteWon(M.fight) ? S[M.fight].panel : null;
    return c && Math.hypot(P.x - c.x, P.y - c.y) <= CAB_REACH ? M.console : null;
  }
  function checkFence(P) {
    const M = MISSIONS[campaign.mission]; if (!M || M.console !== 'continuity' || hasFlag(campaign, 'fence')) return;
    const g = lessonSites().substation?.gate;
    if (g && !P.inside && Math.hypot(P.x - g.x, P.y - g.y) < FENCE_REACH) { setFlag(campaign, 'fence'); saveCampaign(); toast(P, 'SUBSTATION · The residential feeder goes underground here. Follow the orange cable markers; the commlink hums louder over the cable.'); }
  }
  // (v22.20) ANNEX, once its place is known: on foot before its fence for the first time, Hartley calls
  const onFoot = P => !P.vehicle && !P.inside && !P.riding && !P.rail && !P.under;
  const atAnnexDoor = P => { const d = Math.hypot(P.x, P.y); if (!onFoot(P) || d < 30000 || d > 80000) return false; const A = W.annexSite(); return !!A && Math.hypot(P.x - A.door.x, P.y - A.door.y) < 40; };
  function checkAnnex(P) {
    if (scene || !onFoot(P) || hasFlag(campaign, 'annex-seen')) return;
    const A = annexPlace(); if (!A || Math.hypot(P.x - A.x, P.y - A.y) > 500) return;
    setFlag(campaign, 'annex-seen'); saveCampaign(); scene = { id: 'hartley-call-there', pid: P.id, node: null, t: 0, radio: true }; enterNode(DIALOGUES['hartley-call-there'].start);
  }
  // ---------------------------------------------------------------- fights (v22.0, combat.js)
  // The regional substation (lesson 3): its guards stand at their posts until one sees you (they move first) or you
  // breach the gate with E (you do). Then the world freezes: only the fight's turns run, paced so the client can show
  // each move and shot. Won: the yard stays quiet and the hut's panel opens. Lost: you wake at Henry's door. Fled
  // (from the grid's edge): the guards go back to their posts. Online play doesn't start fights (multiplayer is parked).
  // (v22.2) the places a fight can be, by the mission's `fight`: lesson 3's yard and lesson 4's plant
  const FIGHT_SITES = {
    raid: { wake: 'henry', who: 'Henry', won: 'THE YARD IS QUIET · The guards are stunned and the drones are down. Get to the control hut\'s panel.' },
    plant: { wake: 'farad', who: 'Farad', won: 'THE PLANT IS QUIET · The guards are stunned, the drones and the jammer are down. Get to the transformer bay\'s panel.' },
    civic: { wake: 'joule', who: 'Joule', won: 'THE PLAZA IS QUIET.' },   // (v22.3: the win is the mission; its toast says the rest)
    farx: { wake: 'fargate', who: 'Baud', where: 'beside Baud at the edge of town', won: 'THE STREET IS QUIET.' },   // (v22.7)
    switchyard: { wake: 'switchmeet', who: 'Shannon', where: 'beside Shannon, down the street', won: 'THE FORECOURT IS QUIET.' },   // (v22.16)
    edge: { under: 'edge', won: 'THE GATE IS QUIET.' },   // (v22.19) in the Underlay, before the corporation's gate
    warden: { under: 'annex', won: 'THE WARDEN IS DOWN.' }   // (v22.20) and at the end of the last route
  };
  const TOPPED = { Henry: 'He\'s', Farad: 'She\'s', Joule: 'Joule has', Baud: 'Baud has', Shannon: 'Shannon has' };
  let fight = null, fightWait = 0, fightTries = 0, raidCool = false, raidDown = null, chargeT = 0;   // raidDown: { key, list }
  const FIGHT_PACE = { move: .25, step: .11, shot: .85, pulse: 1.1, over: .45, wait: .25, round: .7, turn: .35, down: .5, end: 1.2 };
  const siteWon = key => hasFlag(campaign, key + '-won');
  const fightKey = () => { const M = MISSIONS[campaign.mission]; return M && M.fight && FIGHT_SITES[M.fight] ? M.fight : null; };
  const fightSite = () => { const k = fightKey(); return k && !siteWon(k) && !FIGHT_SITES[k].under ? siteOf(k) : null; };
  const underFight = P => { const k = fightKey(); return P.under && k && FIGHT_SITES[k].under && !siteWon(k) ? matSite(P.under.U, FIGHT_SITES[k].under) : null; };   // (v22.19)
  let raidGrid = null;   // the yard's static grid (posts and parts only), for spotting before a fight starts
  function fightGrid(R, withCars) {
    const ox = Math.round(R.cx - FN * FCELL / 2), oy = Math.round(R.cy - FN * FCELL / 2), z = W.terrainHeight(R.cx, R.cy);
    const cars = withCars ? vehicles.filter(v => !W.AIR.has(v.type) && Math.abs(v.x - R.cx) < 400 && Math.abs(v.y - R.cy) < 400) : [];
    const solid = (x, y) => {
      let c = raidSolid(R, x, y); if (c === FHIGH) return c;
      if (W.solidAt(x, y, 4, 4, z, 2)) return FHIGH;
      if (W.waterAt(x, y, 2)) return FHIGH;
      for (const v of cars) { const s = TYPES[v.type], dx = x - v.x, dy = y - v.y, ca = Math.cos(v.a), sa = Math.sin(v.a); if (Math.abs(dx * ca + dy * sa) < s.length / 2 && Math.abs(-dx * sa + dy * ca) < s.width / 2) { c = Math.max(c, FLOW); break; } }
      return c;
    };
    return { ox, oy, z, grid: buildGrid(ox, oy, solid) };
  }
  // the nearest square a fighter can stand on to (cx, cy), not in `taken`
  function freeSquare(G, cx, cy, taken, fly) {
    for (let r = 0; r < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= FN || y >= FN) continue;
      const v = G.grid[fIdx(x, y)]; if (v === FHIGH || (v && !fly) || taken.has(fIdx(x, y))) continue;
      return [x, y];
    }
    return [Math.max(0, Math.min(FN - 1, cx)), Math.max(0, Math.min(FN - 1, cy))];
  }
  function startFight(P, first, why = null) {
    if (P.under) return startUnder(P, first);
    const R = fightSite(); if (!R || fight) return;
    const G = fightGrid(R, true), taken = new Set(), at = (x, y) => cellAt(G, x, y);
    const pc = at(P.x, P.y), [px, py] = freeSquare(G, Math.max(0, Math.min(FN - 1, pc.cx)), Math.max(0, Math.min(FN - 1, pc.cy)), taken, false); taken.add(fIdx(px, py));
    const fighters = [{ id: 'P', side: 'player', kind: 'player', cx: px, cy: py, charge: campaign.kit.charge, tools: campaign.kit.tools.slice(), face: P.a }];
    for (const q of R.posts) { const c = at(q.x, q.y), [x, y] = freeSquare(G, c.cx, c.cy, taken, !!FKINDS[q.kind].fly); taken.add(fIdx(x, y)); fighters.push({ id: q.id, side: 'foe', kind: q.kind, cx: x, cy: y, face: Math.atan2(py - y, px - x) }); }
    fightTries++;
    const key = fightKey();
    const F = createFight({ seed: `${W.worldSeed()}|${key}|${fightTries}`, ox: G.ox, oy: G.oy, z: G.z, grid: G.grid, fighters, first });
    fight = { F, pid: P.id, kind: key }; fightWait = FIGHT_PACE.round + .6;
    if (P.vehicle) { P.vehicle = null; hop(P); }
    P.vx = P.vy = 0; P.cmds.length = 0; placeFighter(P);
    emit(P.id, { t: 'fx', k: 'fight', first });
    toast(P, why || (first === 'player' ? 'BREACH · You go in first. Everything else holds still.' : 'SPOTTED · The guards have seen you. Everything else holds still.'));
  }
  // (v22.19) a fight in the Underlay: the corporation's mat is the grid, everything off it a drop. You fight with the deck's
  // programs (the same rules as your tools, all four of them, full), and what they have traced of you is off your health.
  const UNDER_TOOLS = ['arc', 'baton', 'pulse', 'coil'];
  function startUnder(P, first) {
    const R = underFight(P); if (!R || fight) return;
    const B = P.under, G = { ox: R.ox, oy: R.oy, grid: buildGrid(R.ox, R.oy, R.solid) }, taken = new Set(), at = (x, y) => cellAt(G, x, y), max = FKINDS.player.hp;
    const pc = at(B.x, B.y), [px, py] = freeSquare(G, pc.cx, pc.cy, taken, false); taken.add(fIdx(px, py));
    const fighters = [{ id: 'P', side: 'player', kind: 'player', cx: px, cy: py, charge: CHARGE_MAX, tools: UNDER_TOOLS.slice(), face: B.a, hp: Math.max(1, Math.round(max * (1 - B.trace / 100))) }];
    for (const q of R.posts) { const c = at(q.x, q.y); taken.add(fIdx(c.cx, c.cy)); fighters.push({ id: q.id, side: 'foe', kind: q.kind, cx: c.cx, cy: c.cy, face: Math.atan2(py - c.cy, px - c.cx) }); }
    const exits = []; for (let y = 0; y < FN; y++) for (let x = 0; x < FN; x++) { const c = cellCentre(G, x, y); if (G.grid[fIdx(x, y)] === 0 && Math.hypot(c.x - R.gate.x, c.y - R.gate.y) < 26) exits.push(fIdx(x, y)); }
    fightTries++;
    fight = { F: createFight({ seed: `${W.worldSeed()}|${R.id}|${fightTries}`, ox: G.ox, oy: G.oy, z: R.z, grid: G.grid, fighters, first, exits }), pid: P.id, kind: fightKey(), mat: R.id }; fightWait = FIGHT_PACE.round + .6;
    B.vx = B.vy = 0; P.cmds.length = 0; placeFighter(P); emit(P.id, { t: 'fx', k: 'fight', first });
    toast(P, first === 'player' ? 'YOU GO IN FIRST · Everything else holds still.' : 'THEY SEE YOU · Everything else holds still.');
  }
  function endUnder(P, F, me, key) {
    const B = P.under, res = F.result; fight = null; fightWait = 0; broadcast({ t: 'fx', k: 'fight-end', result: res });
    if (res === 'lost') return surface(P, true);
    B.trace = Math.min(75, 100 * (1 - me.hp / me.max)); B.calm = 0;   // what they got of you, falling again
    if (res === 'won') { setFlag(campaign, key + '-won'); for (const L of B.U.links) if (L.b === 'annex' && past()) L.open = true; const text = completeMission(campaign, campaign.mission); saveCampaign(); chime(P); return toast(P, text || FIGHT_SITES[key].won); }
    const R = matSite(B.U, FIGHT_SITES[key].under); B.x = R.back.x; B.y = R.back.y; stepUnder(P, { f: 0, s: 0 }, 0);
    toast(P, 'You slip back onto the bundle. They stay where they are. Come back when you\'re ready.');
  }
  function placeFighter(P) {
    const f = fightPlayer(fight.F); if (!f) return;
    const c = cellCentre(fight.F, f.cx, f.cy);
    if (P.under) { Object.assign(P.under, { x: c.x, y: c.y, z: fight.F.z, a: f.face, on: fight.mat }); return; }
    P.x = c.x; P.y = c.y; P.a = f.face; P.z = undefined;
  }
  // how long the client needs to show what just happened, before the next fighter acts
  function paceOf(events) {
    let t = 0;
    for (const e of events) t += e.k === 'move' ? FIGHT_PACE.move + FIGHT_PACE.step * e.path.length : FIGHT_PACE[e.k] || 0;
    return Math.min(t, 4);
  }
  function fightStep(F, id, a) {
    const s0 = F.seq, r = fightAct(F, id, a);
    if (r.ok) fightWait = paceOf(F.log.filter(e => e.s > s0));
    return r;
  }
  function combatAct(id, a) {
    const P = players.get(id); if (!P || !fight || fight.pid !== id) return false;
    const F = fight.F, f = fightCurrent(F);
    if (fightWait > 0 || !f || f.side !== 'player') return false;
    const r = fightStep(F, 'P', a || {});
    if (!r.ok) { toast(P, P.under ? r.why.replace('a baton', 'CUT').replace('the Pulse', 'FLOOD').replace(/the coil|The coil/g, 'the DECOY').replace(/^the/, 'The') : r.why); return false; }
    placeFighter(P); return true;
  }
  function updateFight(dt) {
    const P = players.get(fight.pid); if (!P) { fight = null; return; }
    P.cmds.length = 0; P.vx = P.vy = 0;
    if ((fightWait -= dt) > 0) return;
    const F = fight.F;
    if (F.result) return endFight(P);
    const f = fightCurrent(F);
    if (f && f.side === 'foe') { const a = foePlan(F); if (!fightStep(F, f.id, a).ok) fightStep(F, f.id, { k: 'end' }); placeFighter(P); }
  }
  function endFight(P) {
    if (P.under) return endUnder(P, fight.F, fightPlayer(fight.F), fight.kind);   // (v22.19)
    const F = fight.F, me = fightPlayer(F), key = fight.kind, R = siteOf(key), X = FIGHT_SITES[key];
    campaign.kit.charge = Math.max(0, Math.min(CHARGE_MAX, me ? me.charge : campaign.kit.charge));
    const res = F.result; fight = null; fightWait = 0;
    if (!R || !X) return;
    if (res === 'won') {
      setFlag(campaign, key + '-won');
      raidDown = { key, list: F.fighters.filter(f => f.side === 'foe').map(f => { const c = cellCentre(F, f.cx, f.cy); return { id: f.id, kind: f.kind, x: Math.round(c.x), y: Math.round(c.y) }; }) };
      const M = MISSIONS[campaign.mission], text = M && M.fight === key && !M.console ? completeMission(campaign, campaign.mission) : null;   // (v22.3) a fight that is the whole job
      saveCampaign(); chime(P);
      toast(P, text || X.won);
    } else if (res === 'lost') {
      const H = siteOf(X.wake), loss = Math.min(P.cash, Math.max(0, Math.round(P.cash * .1)));
      P.cash -= loss; P.dirty = true; campaign.kit.charge = CHARGE_MAX; saveCampaign();
      if (H) { P.x = H.x + Math.cos(H.a) * 26; P.y = H.y + Math.sin(H.a) * 26; P.a = H.a; } hop(P);
      chime(P, false);
      toast(P, `KNOCKED OUT · You wake up ${X.where || `at ${X.who}'s door`} with a headache${loss ? ` and $${loss} lighter` : ''}. ${TOPPED[X.who] || 'They\'ve'} topped up your charge. Try again.`);
    } else {
      raidCool = true; saveCampaign();
      toast(P, 'You slip away. The guards go back to their posts. Come back when you\'re ready.');
    }
    if (res !== 'lost') hop(P);
    broadcast({ t: 'fx', k: 'fight-end', result: res });
  }
  // spotting: a guard or drone at its post that can see you within 7 squares (not yet alert, they watch about 10 m:
  // you can reach the gate unseen), on foot within 50 m of the yard
  const POST_SIGHT = 7;
  function updateRaid(dt) {
    const R = fightSite(); if (!R) return;
    for (const P of players.values()) {
      if (P.inside || P.rail || P.riding || P.dead || (R.street && P.vehicle)) continue;   // (v22.7) the closed street: on foot only
      const d = Math.hypot(P.x - R.cx, P.y - R.cy);
      if (raidCool) { if (d > 600) raidCool = false; continue; }
      if (d > 500) continue;
      if (!raidGrid || raidGrid.seed !== W.worldSeed() || raidGrid.key !== fightKey()) raidGrid = { seed: W.worldSeed(), key: fightKey(), ...fightGrid(R, false) };
      // unalerted, they watch the yard: walk in without breaching and they see you; outside the fence or in the gate, never
      if (P.x < R.x + 6 || P.x > R.x + R.w - 6 || P.y < R.y + 6 || P.y > R.y + R.h - 6 || Math.hypot(P.x - R.door.x, P.y - R.door.y) < 20) continue;
      const G = raidGrid, c = cellAt(G, P.x, P.y); if (c.cx < 0 || c.cy < 0 || c.cx >= FN || c.cy >= FN) continue;
      const F0 = { grid: G.grid };
      for (const q of R.posts) { const p = cellAt(G, q.x, q.y); if (fightSees(F0, { kind: q.kind, cx: p.cx, cy: p.cy }, c.cx, c.cy, POST_SIGHT)) { startFight(P, 'foe'); return; } }
    }
  }
  // at the gate on foot, E breaches it: the fight starts with you
  function breachNear(P) {
    if (P.under) { const R = underFight(P); return !!R && !fight && Math.hypot(P.under.x - R.gate.x, P.under.y - R.gate.y) < 50; }   // (v22.19) at the end of the red bundle
    const R = fightSite(); if (!R || P.vehicle || P.inside || P.riding || fight) return false;
    return Math.hypot(P.x - R.door.x, P.y - R.door.y) < 120;
  }
  // charge refills at a lit street lamp (any feeder live): 25 a second within 3 m of its post
  function updateCharge(dt) {
    if ((chargeT -= dt) > 0) return; chargeT = .5;
    if (!campaign.kit.tools.length || campaign.kit.charge >= CHARGE_MAX || !Object.values(grid.feeders).includes('live')) return;
    for (const P of players.values()) {
      if (P.vehicle || P.inside || P.riding) continue;
      for (const L of W.lamps) if (Math.abs(L.x - P.x) < 30 && Math.abs(L.y - P.y) < 30 && Math.hypot(L.x - P.x, L.y - P.y) < 30) {
        const was = campaign.kit.charge; campaign.kit.charge = Math.min(CHARGE_MAX, was + 12.5);
        if (campaign.kit.charge >= CHARGE_MAX && was < CHARGE_MAX) { toast(P, 'CHARGE FULL · 100'); saveCampaign(); }
        break;
      }
    }
  }
  // (v22.15) in a scene, on foot: first out to the spot (Harold's: clear of the building), then turned to face them
  function leads(P) { return !!scene && !scene.radio && scene.pid === P.id && !!actor && (actor.mode === 'run' || actor.mode === 'talk') && !P.vehicle && !P.inside && !P.riding && !P.dead && !P.rail; }
  function leadPlayer(P, dt) {
    let S = scene.spot; const d = S ? Math.hypot(S.x - P.x, S.y - P.y) : 0;
    if (S && (d < 4 || (scene.walkT = (scene.walkT || 0) + dt) > 4)) S = scene.spot = null;
    stepPlayer(P, S ? { ...NEUTRAL_CMD, turn: true, f: Math.max(.35, Math.min(1, d / 14)), h: Math.atan2(S.y - P.y, S.x - P.x) }
      : { ...NEUTRAL_CMD, turn: true, face: Math.hypot(P.vx, P.vy) < 10, h: Math.atan2(actor.y - P.y, actor.x - P.x) }, dt, hooksFor(P));
  }
  // out from the wall you stand by: to the kerb and a few steps along the pavement (it is 2 to 3 m wide), never into the road
  function sceneSpot(P) {
    const room = (x, y) => { const z = W.terrainHeight(x, y); for (let r = 8; r < 48; r += 5) for (let k = 0; k < 12; k++) if (W.solidAt(x + Math.cos(k * Math.PI / 6) * r, y + Math.sin(k * Math.PI / 6) * r, 4, 4, z, 2)) return r; return 48; };
    const inRoad = (x, y) => { const s = W.nearestRoadSample(x, y, 200); return !!s && Math.hypot(s.x - x, s.y - y) < W.halfAt(W.roadPaths[s.ri], s.s) + 2; };
    let best = null, bs = room(P.x, P.y); if (bs >= 38) return null;   // out in the open already
    // (v22.17) in front of a tower's porch the kerb is a step away: then along the pavement, past the glass
    for (const offs of [[0, .3, -.3, .6, -.6, .9, -.9, 1.1, -1.1, 1.25, -1.25], [1.4, -1.4, 1.5, -1.5, Math.PI / 2, -Math.PI / 2]]) { if (best) break; for (const off of offs) for (let d = 12; d <= 60; d += 4) {
      const a = (P.a || 0) + off, x = P.x + Math.cos(a) * d, y = P.y + Math.sin(a) * d;
      let ok = true; for (let t = 8; ok && t <= d; t += 8) { const qx = P.x + Math.cos(a) * t, qy = P.y + Math.sin(a) * t; if (W.solidAt(qx, qy, 4, 4, W.terrainHeight(qx, qy), 2)) ok = false; }
      if (!ok || inRoad(x, y) || !clearLine(P.x, P.y, x, y)) continue;
      const s = room(x, y) - Math.abs(d - 40) * .25; if (s > bs) { bs = s; best = { x, y }; }
    } }
    return best;
  }
  function startScene(P) {
    const M = MISSIONS[campaign.mission], D = M && DIALOGUES[M.scene]; if (!D) return;
    // where Harold comes from: the first direction with a clear run to the player, starting from the street
    const spot = sceneSpot(P), O = spot || P;
    let from = null;
    for (const dist of [800, 500, 280]) {
      for (let k = 0; k < 8 && !from; k++) {
        const ang = (P.a || 0) + Math.PI / 2 + k * Math.PI / 4 * (k % 2 ? -1 : 1), x = O.x + Math.cos(ang) * dist, y = O.y + Math.sin(ang) * dist;
        if (clearLine(O.x, O.y, x, y)) from = { x, y, ang };
      }
      if (from) break;
    }
    if (!from) from = { x: O.x + 200, y: O.y, ang: 0 };
    actor = { id: 'harold', x: from.x, y: from.y, a: Math.atan2(P.y - from.y, P.x - from.x), sp: FOOT_RUN, mode: 'run', home: { x: from.x, y: from.y } };
    scene = { id: M.scene, pid: P.id, node: null, t: 0, spot };
  }
  function enterNode(nodeId) {
    const n = dialogueNode(scene.id, nodeId); if (!n) return endScene();
    scene.node = nodeId; scene.t = 0;
    if (n.effect === 'power-on') powerOn();
    emit(scene.pid, { t: 'scene', node: nodeView(scene.id, nodeId, lessonFill()) });
  }
  function powerOn() {
    const R = relayTarget();
    if (!grantLease(campaign, LEASE_SECONDS)) return;
    wave = { x: R ? R.x : 0, y: R ? R.y : 0, age: 0 };
    saveCampaign(); emit(scene.pid, { t: 'fx', k: 'surge' });
  }
  function endScene() {
    const id = scene && scene.id; scene = null;
    if (actor) actor.mode = 'leave';
    const M = MISSIONS[campaign.mission];
    if (M && M.scene === id) {
      const text = completeMission(campaign, campaign.mission);
      saveCampaign(); if (text) notice(fillText(text, lessonFill()));
    }
    broadcast({ t: 'scene', end: true });
  }
  function sceneChoose(id, i) {
    if (!scene || scene.pid !== id || !scene.node) return false;
    const n = dialogueNode(scene.id, scene.node); if (!n || n.wait) return false;
    let next = n.next;
    if (n.choices) {
      const c = n.choices[i | 0]; if (!c) return false;
      if (c.set) setFlag(campaign, c.set);
      if (c.callsign !== undefined) setCallsign(campaign, callsignOptions(W.worldSeed())[c.callsign]);   // (v22.3)
      next = c.next; saveCampaign();
    }
    if (next) enterNode(next); else endScene();
    return true;
  }
  function updateScene(dt) {
    if (wave) { wave.age += dt; if (wave.age > WAVE_TIME) wave = null; }
    // the lease: counted in the sim's own seconds, so the T key's hour skips don't spend it
    const ev = tickLease(campaign, dt);
    if (ev === 'expired') { expireLease(campaign); saveCampaign(); notice('THE LEASE HAS RUN OUT · The Society\'s backup trickle is all that is left. The lights are going down.'); }
    else if (ev === 'warn-day') { saveCampaign(); notice('BORROWED POWER · One game day left on the lease.'); }
    else if (ev === 'warn-hours') { saveCampaign(); notice('BORROWED POWER · Six hours left. The corporation is closing in.'); }
    else if (campaign.lease && (leaseSaveT -= dt) <= 0) { leaseSaveT = 15; saveCampaign(); }
    const M = MISSIONS[campaign.mission];
    const free = P => !P.inside && !P.vehicle && !P.riding && !P.dead && !P.rail;
    if (!scene && !actor && M && M.scene && !M.meet && !M.call) {   // on the street, on foot, with the circuit closed: Harold comes
      for (const P of players.values()) if (free(P)) { startScene(P); break; }
    }
    if (!scene && M && M.call) {   // (v21.33) a commlink call, a little while after the last job: on foot, or stopped
      if ((callT += dt) >= M.call) for (const P of players.values()) if (!P.dead && !P.rail && !P.inside && (!P.vehicle || Math.abs(P.vehicle.speed) < 10)) { callT = 0; scene = { id: M.scene, pid: P.id, node: null, t: 0, radio: true }; enterNode(DIALOGUES[M.scene].start); break; }
    } else callT = 0;
    if (!scene && M && M.meet && !campaign.done.includes(campaign.mission)) meetElectron(M, free);
    if (!actor) crowd = null;
    else if (crowd) { const Q = players.get(actor.pid); if (Q) for (const c of crowd) c.a = Math.atan2(Q.y - c.y, Q.x - c.x); }
    if (M && M.console === 'continuity') for (const P of players.values()) checkFence(P);
    if (campaign.mission === 'out-there') for (const P of players.values()) checkAnnex(P);   // (v22.20)
    if (scene && scene.radio) {   // nobody walks up; a 'wait' node still plays out
      const n = dialogueNode(scene.id, scene.node);
      if (!players.get(scene.pid)) scene = null;
      else if (n && n.wait) { scene.t += dt; if (scene.t >= n.wait) { if (n.next) enterNode(n.next); else endScene(); } }
    }
    if (!actor) return;
    const P = scene ? players.get(scene.pid) : null;
    if (scene && !P) { scene = null; actor.mode = 'leave'; }
    if (P && leads(P)) leadPlayer(P, dt);
    if (actor.mode === 'run' && P) {
      const dx = P.x - actor.x, dy = P.y - actor.y, d = Math.hypot(dx, dy);
      if (d < 70) { actor.mode = 'talk'; actor.sp = 0; const D = DIALOGUES[scene.id]; enterNode(hasFlag(campaign, 'powered') ? D.resume : D.start); }
      else { const s = Math.min(d, FOOT_RUN * dt); actor.x += dx / d * s; actor.y += dy / d * s; actor.a = Math.atan2(dy, dx); actor.sp = FOOT_RUN; }
    } else if (actor.mode === 'talk' && P) {
      actor.a = Math.atan2(P.y - actor.y, P.x - actor.x);
      const n = scene && dialogueNode(scene.id, scene.node);
      if (n && n.wait) { scene.t += dt; if (scene.t >= n.wait) { if (n.next) enterNode(n.next); else endScene(); } }
    } else if (actor.mode === 'wait') {
      // (v21.33) an Electron at the door: turns to face you as you come
      const Q = players.get(actor.pid); if (Q) actor.a = Math.atan2(Q.y - actor.y, Q.x - actor.x);
    } else if (actor.mode === 'leave') {
      const dx = actor.home.x - actor.x, dy = actor.home.y - actor.y, d = Math.hypot(dx, dy);
      if (d < 30) actor = null; else { const s = FOOT_RUN * dt; actor.x += dx / d * s; actor.y += dy / d * s; actor.a = Math.atan2(dy, dx); actor.sp = FOOT_RUN; }
    }
  }

  function leaveBuilding(P, k = 0) {
    const b = P.inside.b, I = P.inside.I, post = W.doorPost(b, W.exitDoor(I, k));
    P.inside = null; P.x = post.x; P.y = post.y; P.a = post.a; P.vx = P.vy = 0; hop(P);
  }
  function insideInteract(P) {
    const I = P.inside.I;
    { const k = W.exitAt(I, P.ix, P.iy); if (k >= 0) { leaveBuilding(P, k); return; } }
    { const c = consoleNear(P); if (c) { openConsole(P, c); return; } }   // ('relay' or, v22.5, the exchange's 'rack')
    toast(P, 'The way out is the door you came in by.');
  }
  function placesNear(P, r, fn) { const q = posOf(P); for (const L of W.LOTS) if (Math.abs(L.x + L.w / 2 - q.x) < r && Math.abs(L.y + L.h / 2 - q.y) < r) fn(L); }
  function updatePlaces(P, dt) {
    const v = P.vehicle;
    P.placeT = (P.placeT || 0) - dt; if (P.placeT > 0) return; P.placeT = .25;
    if (!v || W.AIR.has(v.type) || v.towed || Math.abs(v.speed) > 18) { P.serviceT = 0; return; }
    let canopy = null;
    placesNear(P, 400, L => { if (L.k === 'forecourt' && L.canopy && inRect(v.x, v.y, L.canopy, 0)) canopy = L; });
    // under the canopy: a quick patch-up and a wipe of the screen
    if (canopy) {
      P.serviceT = (P.serviceT || 0) + .25;
      if (P.serviceT >= 1.5) {
        P.serviceT = -999;   // once per stop
        if (serviceState(grid, 'fuel') !== 'online') toast(P, 'The pumps are dead. The commercial feeder has no power.');
        else if (v.damage < .05) toast(P, 'Topped up. Have a nice day!');
        else { const fix = Math.min(v.damage, .35), cost = Math.max(20, Math.round(fix * 140 / 5) * 5), paid = Math.min(P.cash, cost); P.cash -= paid; v.damage -= fix; P.dirty = true; toast(P, `Quick patch-up at the pumps: $${paid}. ${v.damage > .05 ? 'A mechanic can do the rest.' : 'Good as new.'}`); }
        chime(P);
      }
    } else if (P.serviceT < 0 || P.serviceT > 0) P.serviceT = 0;
  }
  // Vehicles knock pedestrians down.
  function hitPeds() {
    for (const v of vehicles) {
      if (!v.driver || Math.abs(v.speed) < 24 || v.alt > 10 || v.air) continue;
      const s = TYPES[v.type], ca = Math.cos(v.a), sa = Math.sin(v.a), R = s.length * .6 + 8;
      for (const p of peds) {
        if (p.hidden || p.down > 0) continue;
        const dx = p.x - v.x, dy = p.y - v.y; if (dx * dx + dy * dy > R * R) continue;
        const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
        if (Math.abs(lx) > s.length / 2 + 3 || Math.abs(ly) > s.width / 2 + 3) continue;
        p.down = 4 + rnd() * 2; p.panic = 0; p.dvx = v.vx * .6 + -sa * Math.sign(ly) * 40; p.dvy = v.vy * .6 + ca * Math.sign(ly) * 40;
        v.speed *= .9; scarePeds(p, 220);
        emit({ near: { x: p.x, y: p.y, r: 900 } }, { t: 'fx', k: 'pedhit', x: p.x, y: p.y });
      }
    }
  }

  // ---------------------------------------------------------------- the clock
  // (v22.9) T skips an hour (it was a vote online); the night holds until the power comes back
  function skipHour(id) {
    const P = players.get(id); if (!P) return;
    if (P.under) return toast(P, 'There is no clock down here.');
    if (clockHeld()) return toast(P, 'The night holds. Nothing moves the clock until the power comes back.');
    clock += 60; toast(P, 'Time skipped one hour.');
  }

  // ---------------------------------------------------------------- tick
  let weather = weatherAt(W.seedNumber(), 0), weatherFix = null;
  const currentWeather = () => weatherFix ? fixedWeather(weatherFix) : weatherAt(W.seedNumber(), elapsed);
  let tiltTick = 0;
  function tick(dt) {
    if (fight) { elapsed += dt; updateFight(dt); return; }   // (v22.0) a fight freezes the world: only its turns run
    for (const P of players.values()) if (P.under) {   // (v22.18) nor does it while you are under
      elapsed += dt; processPlayer(P); if (!P.under || (scene && scene.pid === P.id)) return;
      if (tickUnder(P.under, dt)) surface(P, true);
      else if (P.under.on !== 'exchange') { const R = underFight(P); if (R && P.under.on === R.id && Math.hypot(P.under.x - R.gate.x, P.under.y - R.gate.y) > 34) startFight(P, 'foe'); }   // (v22.19) onto their mat
      return;
    }
    elapsed += dt; if (!clockHeld()) clock += dt * CLOCK_RATE;
    weather = currentWeather(); setWetness(weather.wet);
    for (const P of players.values()) { processPlayer(P); if (P.rail) updateRail(P); }
    wakeDormant();
    // the Interceptor, left away from its stand (or wrecked) with nobody near it for two minutes, is back on it
    for (const [pk, H] of xpHome) {
      let v = H.v;
      if (!vehicles.includes(v)) {   // cleared away somewhere far off: a new one on the stand, if its airport is loaded
        woken.delete(pk);
        if (!W.loadedUnits().some(u => u.key === H.unitKey)) continue;
        v = H.v = W.addVehicle('interceptor', H.c.x, H.c.y, H.c.a, H.c.color);
        Object.assign(v, { pk, unitKey: H.unitKey, hx: H.c.x, hy: H.c.y, xp: { x: H.c.x, y: H.c.y, a: H.c.a } }); initVehicleZ(v); pkMap.set(pk, v); woken.add(pk); broadcast(spawnMsg(v));
        continue;
      }
      const away = Math.hypot(v.x - v.xp.x, v.y - v.xp.y) > 40 || v.damage > .05 || (v.alt || 0) > 1;
      if (v.driver || v.occupied || !away || !farFromPlayers(v.x, v.y, 1500)) { v.xpT = 0; continue; }
      v.xpT = (v.xpT || 0) + dt;
      if (v.xpT > 120) { Object.assign(v, { x: v.xp.x, y: v.xp.y, a: v.xp.a, speed: 0, vx: 0, vy: 0, thr: 0, throttle: 0, alt: 0, pitch: 0, roll: 0, damage: 0, body: 0, xpT: 0 }); v.z = undefined; initVehicleZ(v); v.reset = ((v.reset || 0) + 1) & 255; }
    }
    updateScene(dt); updateRaid(dt); updateCharge(dt); updateFenceZap(dt);
    updateTraffic(dt); updatePeds(dt); updateLooseVehicles(dt);
    // traffic more than 400 m from every player tilts every fourth tick (staggered); its height still follows the ground each tick
    tiltTick = (tiltTick + 1) & 3;
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i]; if (v.driver || v.towed || W.AIR.has(v.type)) continue;
      let near = false; for (const P of players.values()) { const dx = v.x - P.x, dy = v.y - P.y; if (dx * dx + dy * dy < 16e6) { near = true; break; } }
      updateAttitude(v, dt, false, near ? dt : ((i & 3) === tiltTick ? dt * 4 : 0));
    }
    resolveCollisions();
    hitPeds();
    for (const P of players.values()) { updateTow(P, dt); updateMechanics(P, dt); updatePlaces(P, dt); }
    respawnT -= dt; if (respawnT <= 0) { respawnT = 2; replenishTraffic(); respawnProps(); }
    popT -= dt; if (popT <= 0) { popT = .5; populate(); }
    if (opts.stream) streamStats = W.streamWorld(players.size ? [...players.values()].map(posOf) : [W.SPAWN], { load: STREAM_LOAD, keep: STREAM_KEEP, budget: opts.streamBudget || 4 });
  }

  // ---------------------------------------------------------------- views
  function statusFor(id) {
    const P = players.get(id); if (!P) return null;
    const v = P.vehicle, m = v && !W.AIR.has(v.type) ? mechanicFor(v) : null, tow = P.tow;
    const st = { cash: P.cash, stats: P.stats, riding: P.riding, garage: P.garage, owned: P.ownedCarId, vid: v ? v.id : null };
    st.campaign = campaignSummary(campaign, missionTarget(P), lessonFill());
    if (campaign.plot.found) { const A = annexPlace(); if (A) st.campaign.annex = { x: A.x, y: A.y }; }   // (v22.20) for the map; the rest of the plot stays here
    if (atAnnexDoor(P)) st.steelDoor = true;
    { const M = MISSIONS[campaign.mission]; if (M && M.console === 'continuity' && hasFlag(campaign, 'fence')) st.campaign.cable = Math.round(Math.min(9999, cableDistance(P.x, P.y))); }
    if (wave) st.campaign.wave = { x: wave.x, y: wave.y, age: +wave.age.toFixed(2), speed: WAVE_SPEED, time: WAVE_TIME };
    if (actor) st.actors = [{ id: actor.id, x: Math.round(actor.x), y: Math.round(actor.y), a: +actor.a.toFixed(3), sp: Math.round(actor.sp), m: actor.mode }, ...(crowd || []).map(c => ({ id: c.id, x: Math.round(c.x), y: Math.round(c.y), a: +c.a.toFixed(3), sp: 0, m: 'crowd' }))];
    if (P.under) { const B = P.under, s = underAt(B); st.under = { trace: Math.round(B.trace), seen: B.seen, on: B.U.mats.find(m => m.id === B.on)?.name || 'A BUNDLE', at: s === 'up' ? 'up' : s ? s.name : null, open: !!s && s.host !== undefined && (con => con === 'handshake' || ((con === 'key' || con === 'root') && s.host === CONSOLES[con].at(W.worldSeed())))(MISSIONS[campaign.mission]?.console), guards: (underFight(P) || {}).id || null }; }   // (v22.18)
    if (scene && scene.node && scene.pid === id) st.scene = nodeView(scene.id, scene.node, lessonFill());
    if (fight && fight.pid === id) {   // (v22.0) the fight as the player may know it, and whether it is waiting on them
      const F = fight.F, f = fightCurrent(F), me = fightPlayer(F);
      st.combat = { ...fightView(F), under: !!P.under, grid: F.grid.join(''), busy: fightWait > 0, mine: !!f && f.side === 'player' && fightWait <= 0, opts: f && f.side === 'player' ? fightOptions(F, me) : null };
    }
    { const k = fightKey(); if (k) { st.campaign.raid = siteWon(k) ? 'won' : 'guarded'; st.campaign.fightAt = k; if (raidDown && raidDown.key === k) st.raidDown = raidDown.list; if (breachNear(P)) st.breach = true; } }   // (v22.2: `raid` is the current site's state)
    if (P.rail) { st.rail = { ...P.rail, fare: RAIL_FARE }; if (P.rail.phase === 'ticket') { const L = railLineOf(P.rail); if (L) { const T = trainAt(L, P.rail); st.rail.standing = T.standing; st.rail.arrives = T.arrives; st.rail.board = canBoard(P, P.rail, L); } } }
    if (!v && !P.riding) {
      const M = !P.rail && W.ticketMachineNear(P.x, P.y, P.z, 30);   // at a ticket machine: where you can go, from which platform, and when
      if (M) st.station = { key: M.st.key, name: M.st.name, fare: RAIL_FARE, machine: true, to: W.stationLinks(M.st).map(o => { const L = W.railLine(M.st, o), n = W.railNextDeparture(L, M.st, elapsed, 20), E = stLine(M.st.key, o.key); return { key: o.key, name: o.name, line: L.name, col: L.col, dep: n.dep, ride: n.arr - n.dep, km: Math.round(L.len / 10000), plat: E ? E.l.k + 1 : 0 }; }) };
      const S = W.stationSurface(P.x, P.y, P.z);   // on a platform: its departures board
      if (S && S.level === 'platform' && S.island) {
        const st0 = S.G.st;
        st.platform = { name: st0.name, plat: S.island.k + 1, next: S.island.lines.map(l => { const o = W.stationByKey(l.key), L = W.railLine(st0, o), n = W.railNextDeparture(L, st0, elapsed, 0), dep = n.dep; return { to: o.name, line: L.name, col: L.col, dep, in: elapsed >= dep - L.time.D }; }) };
      }
    }
    if (v && v.sale && v.owner !== P.id) st.sale = { price: v.sale, label: TYPES[v.type].label };
    if (tow) st.tow = { phase: tow.phase, truck: tow.truck.id, car: tow.car.id, mech: tow.mech ? tow.mech.name : null, mx: tow.mech?.cx, my: tow.mech?.cy };
    if (m) st.mech = { name: m.name, cost: v.damage >= .02 || (v.body || 0) >= .05 ? repairCost(v) : 0, price: TYPE_PRICE[v.type] || 0, owned: v.owner === P.id, wheel: v.wheel | 0, canGarage: ROAD_TYPES.has(v.type), power: serviceState(grid, 'workshop') };
    return st;
  }

  return {
    players, knocked, woken, pedById, pkMap,
    dispose() { unsubscribe(); },
    get streamStats() { return streamStats; },
    populate,
    broken,
    get clock() { return ((clock % 1440) + 1440) % 1440; }, set clock(v) { clock = v; },
    get elapsed() { return elapsed; }, set elapsed(v) { elapsed = +v || 0; },   // (setting it: the screenshot harness)
    get weather() { return weather; },
    setWeather(kind) { weatherFix = WEATHER_KINDS[kind] ? kind : null; weather = currentWeather(); setWetness(weather.wet); },
    addPlayer, removePlayer, queueCmds, tick, interact, bail, horn, callTow,
    consoleSolve, sceneChoose, get campaign() { return campaign; },
    openConsole: (id, which) => { const P = players.get(id); if (P) openConsole(P, which); },   // (v22.11) the browser smoke test opens each panel
    combatAct, get fight() { return fight; }, startFight: (id, first = 'player') => { const P = players.get(id); if (P) startFight(P, first); },
    garage: (id, a) => { const P = players.get(id); if (P) garageAction(P, a || {}); },
    rail: (id, a) => railAction(id, a || {}),
    skipHour, statusFor, vehicleInfo, repairCost, mechanicFor,
    saveCampaign   // (v22.10) the client saves when the page is hidden or closed, too
  };
}
