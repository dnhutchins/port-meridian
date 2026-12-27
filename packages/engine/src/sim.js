// Port Meridian — the engine's simulation: traffic, pedestrians, tow trucks, mechanics, trains, building insides, the
// clock and the weather. It runs in the tab (v22.9: solo only). Actions go in; messages (`emit`) and `statusFor` come out.
//
// (v23.0) It knows no story. A cartridge (docs/CARTRIDGE-DESIGN.md) is handed to it as `opts.cartridge`, and is asked
// at the places marked `cart.` below; without one the world just runs, with its power on. Nothing here may import a
// story module: engine-alone.test.mjs fails if it does. The story's own half is the Blackout's index.js.
import * as W from './world.js';
import {
  stepPlayer, stepVehicle, stepLoose, collidePair, moveAgainstWalls, pushFootOutOfVehicles, applyCrash, crashDamage, initVehicleZ, updateAttitude,
  WORLD_TO_METERS, CMD_MAX_DT, NEUTRAL_CMD, KMH_PER_WORLD_SPEED, FOOT_RUN
, strideRate, setWetness, planeHeight, planeFloor, footZ, vehicleFloorZ } from './physics.js';
import { nearGrid } from './near-grid.js';
import { endBody } from './car-body.js';
import { createFires, FARE_HOME } from './fire.js';
import { weatherAt, fixedWeather, WEATHER_KINDS } from './weather.js';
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

export const CLOCK_START = 21 * 60 + 30;   // half past nine in the evening; a cartridge may hold it there (clockHeld)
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
  let cart = {};   // (v23.0) the cartridge's hooks, every one optional; made at the end, when the engine's functions exist
  // a service's power: { state: 'online' | 'limited' | 'offline', why }: `why` is what a player is told
  const POWERED = { state: 'online', why: '' }, service = id => cart.service?.(id) || POWERED;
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
  // (v25.14) With opts.wideStreets there is a second ring of traffic and walkers past the first: real ones, by the same rules, at half
  // the first ring's density (it has three times the ground, and half as many again). Whoever is added then is added out of sight: past
  // WIDE.unseen, where the client no longer draws a car, behind the player, or with a building in between.
  const WIDE = opts.wideStreets ? { cars: 7800, carsGo: 9400, peds: 5200, pedsGo: 6400, share: 1.5, along: .4, along0: .15, unseen: 7000 } : null;
  function inSight(q, x, y) {   // roughly: is there no building on the straight line from the player?
    if ((q.alt || 0) > 40 || (q.z !== undefined && q.z - W.terrainHeight(q.x, q.y) > 60)) return true;   // from up there one sees over them
    const d = Math.hypot(x - q.x, y - q.y), ux = (x - q.x) / d, uy = (y - q.y) / d;
    for (let s = 60; s < d - 60; s += 40) if (hitBuilding(q.x + ux * s, q.y + uy * s, 4, 4)) return false;
    return true;
  }
  function addCar({ r, s, p }, kind) {
    const rk = r.kind === 'highway' || r.kind === 'country' || r.ist || r.ramp ? 'country' : (kind === 'city' ? 'city' : 'town');
    const type = TRAFFIC_MIX[rk][Math.floor(rnd() * TRAFFIC_MIX[rk].length)], dir = r.oneway ? 1 : rnd() < .5 ? 1 : -1, lat = r.width * .2 * dir, spec = TYPES[type];
    spawnVehicle(type, p.x - p.ty * lat, p.y + p.tx * lat, Math.atan2(p.ty * dir, p.tx * dir), type === 'bus' || type === 'truck' ? null : W.PAINT[Math.floor(rnd() * W.PAINT.length)],
      { ai: { ri: r.index, s, dir, lat, speed: spec.cruise * .6, cruise: spec.cruise * (.85 + rnd() * .3), wait: 0, stun: 0, cool: 0, honk: 0 }, ...(r.raised ? { z: W.raisedZ(r, s) } : {}) });
  }
  function addWalker(spot) {
    const side = rnd() < .5 ? 1 : -1, sh = W.halfAt(spot.r, spot.s) + 14, x = spot.p.x - spot.p.ty * side * sh, y = spot.p.y + spot.p.tx * side * sh;
    if (W.onOtherRoad(x, y, spot.r.index, 4) || hitBuilding(x, y, 4, 4)) return false;
    addPed(spot.r, spot.s, side); return true;
  }
  function populate() {
    const foci = [...players.values()].map(posOf);
    const near = (x, y, d) => foci.some(q => Math.abs(q.x - x) < d && Math.abs(q.y - y) < d);
    for (let i = vehicles.length - 1; i >= 0; i--) {
      const v = vehicles[i];
      if (v.driver || v.dormant || v.towed || v.service || v.owner) continue;
      if (!near(v.x, v.y, WIDE ? WIDE.carsGo : 5600)) dropVehicle(v);
    }
    for (let i = peds.length - 1; i >= 0; i--) if (!peds[i].fare && !near(peds[i].x, peds[i].y, WIDE ? WIDE.pedsGo : 3600)) dropPed(i);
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
      const hiddenFar = (r, p) => { const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy); return (dx * hx + dy * hy < 0 || (WIDE ? d > WIDE.unseen || !inSight(q, p.x, p.y) : d > 3300)) && !vehicles.some(o => Math.abs(o.x - p.x) < 90 && Math.abs(o.y - p.y) < 90); };
      for (let k = 0; k < (warm ? want : 3) && cars < want; k++) {
        const spot = (kind === 'city' && rnd() < .3 && W.raisedSpotNear(q.x, q.y, warm ? 250 : 2300, 3800, rnd, 12, hidden)) || W.roadSpotNear(q.x, q.y, warm ? 250 : 2300, 3800, rnd, 30, (r, p) => hidden(r, p) && !(r.lane && rnd() < .7)); if (!spot) break;   // country lanes stay quiet
        addCar(spot, kind); cars++;
      }
      for (let k = 0; k < (warm ? wantPeds * 2 : 4) && people < wantPeds; k++) {
        const spot = W.roadSpotNear(q.x, q.y, warm ? 150 : 1300, 2600, rnd, 20, (r, p) => r.kind !== 'highway' && r.kind !== 'country' && !r.ist && !r.ramp && hidden(r, p)); if (!spot) break;
        if (addWalker(spot)) people++;
      }
      if (WIDE) outerRing(q, kind, warm, want, wantPeds, hidden);
    }
  }
  // From a street one sees along that street and little else: a share of the outer ring goes on the road the player is on.
  function alongRoad(q, r0, r1, tries, filter) {
    const at = W.roadHere(q.x, q.y, q.z), r = at && roadPaths[at.ri]; if (!r) return null;
    for (let i = 0; i < tries; i++) {
      const s = at.s + (rnd() < .5 ? -1 : 1) * (r0 + rnd() * (r1 - r0)); if (s < 40 || s > r.len - 40) continue;
      const p = sampleRoad(r, s), d = Math.hypot(p.x - q.x, p.y - q.y); if (d > r0 && d < r1 && filter(r, p, s)) return { r, s, p };
    }
    return null;
  }
  function outerRing(q, kind, warm, want, wantPeds, hidden) {
    const out = (o, r0, r1) => { const d = Math.max(Math.abs(o.x - q.x), Math.abs(o.y - q.y)); return d >= r0 && d < r1; };
    let cars = 0, people = 0; const along = warm ? WIDE.along0 : WIDE.along;   // (they turn off as they go: filled at .4 the road would start full and thin out)
    for (const v of vehicles) if (v.ai && out(v, 3800, WIDE.cars)) cars++;
    for (const p of peds) if (out(p, 2600, WIDE.peds)) people++;
    const wantCars = Math.round(want * WIDE.share), wantOut = Math.round(wantPeds * WIDE.share);
    for (let k = 0; k < (warm ? wantCars : 4) && cars < wantCars; k++) {
      const spot = (rnd() < along && alongRoad(q, 3800, WIDE.cars, 12, hidden)) || (kind === 'city' && rnd() < .3 && W.raisedSpotNear(q.x, q.y, 3800, WIDE.cars, rnd, 12, hidden)) || W.roadSpotNear(q.x, q.y, 3800, WIDE.cars, rnd, 30, (r, p) => !(r.lane && rnd() < .7) && hidden(r, p)); if (!spot) break;
      addCar(spot, kind); cars++;
    }
    for (let k = 0; k < (warm ? wantOut * 2 : 4) && people < wantOut; k++) {
      const ok = (r, p) => r.kind !== 'highway' && r.kind !== 'country' && !r.ist && !r.ramp && !r.raised && hidden(r, p);
      const spot = (rnd() < along && alongRoad(q, 2600, WIDE.peds, 12, ok)) || W.roadSpotNear(q.x, q.y, 2600, WIDE.peds, rnd, 20, ok); if (!spot) break;
      if (addWalker(spot)) people++;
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
    initVehicleZ(v); if (extra.z !== undefined) v.z = extra.z;   // (v25.4) up on the expressway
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
      scrape: (v, power) => emit(P.id, { t: 'fx', k: 'scrape', p: power, id: v.id }),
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
  // ---------------------------------------------------------------- cars that burn (v25.15, fire.js)
  // a driver of the traffic's gets out of a burning car: down beside it for a moment, then up and away
  function driverOut(v) {
    if (!v.aboard || peds.length > 400) return; v.aboard = false;
    const ns = nearestRoadSample(v.x, v.y, 400), r = ns && roadPaths[ns.ri]; if (!r || r.raised) return;
    const q = sampleRoad(r, ns.s), side = (v.x - q.x) * -q.ty + (v.y - q.y) * q.tx < 0 ? -1 : 1, p = addPed(r, ns.s, side), out = TYPES[v.type].width * .5 + 12, k = -Math.sin(v.a) * -q.ty * side + Math.cos(v.a) * q.tx * side < 0 ? -1 : 1;
    p.x = v.x - Math.sin(v.a) * out * k; p.y = v.y + Math.cos(v.a) * out * k; p.a = Math.atan2(p.y - v.y, p.x - v.x); p.down = .9; p.dvx = p.dvy = 0;
  }
  // caught in a blast. out: it was too near: the dark, and then a pavement a few streets off
  function hurt(P, out, v) {
    if (P.dead || cart.spares?.(P)) return;
    if (!out) { emit(P.id, { t: 'fx', k: 'thrown' }); return; }
    P.dead = 3.4; if (P.vehicle) { const c = P.vehicle; c.driver = null; c.occupied = false; P.x = c.x; P.y = c.y; P.vehicle = null; P.hidden = true; }
    P.lastVehicle = null; P.chute = false; if (P.tow) cancelTow(P, null); P.stats.wasted = (P.stats.wasted || 0) + 1;
    emit(P.id, { t: 'fx', k: 'wasted', id: v.id }); cart.wasted?.(P);
  }
  function wake(P) {
    P.dead = 0; P.hidden = false; const x = P.x, y = P.y, sp = roadSpotNear(x, y, 1300, 2600, 200) || roadSpotNear(x, y, 500, 6000, 300);
    if (sp) { const h = W.halfAt(sp.r, sp.s) + 14, side = rnd() < .5 ? -1 : 1; P.x = sp.p.x - sp.p.ty * h * side; P.y = sp.p.y + sp.p.tx * h * side; P.a = Math.atan2(sp.p.ty, sp.p.tx); }
    P.vx = P.vy = 0; hop(P); const cost = Math.min(P.cash, FARE_HOME); P.cash -= cost; P.dirty = true;
    emit(P.id, { t: 'fx', k: 'woke' }); toast(P, cost ? `You come round a few streets away. The ambulance was $${cost}.` : 'You come round a few streets away.');
  }
  const fires = createFires({ vehicles, peds, players, random: rnd, emit, toast, scarePeds, knockProp, isDown, driverOut, hurt, price: TYPE_PRICE });

  function outOfDoor(P) { const I = P.inside?.I; if (!I) return; const k = W.exitOut(I, P.ix, P.iy, 4); if (k >= 0) leaveBuilding(P, k); }
  function processPlayer(P) {
    if (P.dead) { P.cmds.length = 0; return; }   // (v25.15)
    if (cart.commands?.(P)) { P.cmds.length = 0; return; }   // it moved them itself, or holds them
    const hooks = hooksFor(P);
    for (const c of P.cmds) { stepPlayer(P, c, c.dt, hooks); P.ack = c.q; }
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
    { const S = service('transit'); if (S.state !== 'online') return toast(P, S.why); }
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
    const P = players.get(id); if (!P || P.dead) return;
    if (cart.interact?.(P)) return;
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
      if (Math.abs(v.speed) > 38 || (v.rb && Math.hypot(v.vx, v.vy) > 45)) { toast(P, 'Slow down before getting out.'); return; }
      // step out beside it, at its level: on a roof, onto the roof if there's room
      const s = TYPES[v.type], out = (v.type === 'jet' || v.type === 'interceptor' ? 40 : W.AIR.has(v.type) ? 22 : s.width * .5) + 16, vz = vehicleFloorZ(v);
      const level = (x, y) => { const G = W.playerGround(x, y, vz); return G.g + G.surf; };
      const fits = (x, y, strict) => !W.solidAt(x, y, 10, 9, vz, 6) && (!strict || Math.abs(level(x, y) - vz) < 7);
      const spots = [-1, 1].map(side => ({ x: v.x + Math.cos(v.a + Math.PI / 2) * out * side, y: v.y + Math.sin(v.a + Math.PI / 2) * out * side }));
      spots.push({ x: v.x - Math.cos(v.a) * (s.length * .5 + 16), y: v.y - Math.sin(v.a) * (s.length * .5 + 16) });
      const spot = spots.find(q => fits(q.x, q.y, true)) || spots.find(q => fits(q.x, q.y, false)) || { x: v.x, y: v.y };
      P.x = clamp(spot.x, -LIM, LIM); P.y = clamp(spot.y, -LIM, LIM); P.vx = P.vy = 0; hop(P); P.z = vz; P.vz = 0;
      v.occupied = false; v.driver = null; v.speed = 0; v.throttle = 0; v.idleT = 0; P.vehicle = null; P.lastVehicle = v;
      toast(P, v.fire !== undefined ? 'Back on foot. Now run!' : 'Back on foot.');
      return;
    }
    if (P.inside) { insideInteract(P); return; }
    if (cart.use?.(P)) return;   // something of the cartridge's at your feet
    const door = W.doorAtPoint(P.x, P.y, 16, P.z), v = nearestVehicle(P);
    if (door && (!v || Math.hypot(v.x - P.x, v.y - P.y) > 30)) { enterBuilding(P, door.b, door.door); return; }
    if (!v) { toast(P, 'No vehicle nearby.'); return; }
    if (v.fire !== undefined) { toast(P, 'It’s on fire!'); return; }
    if (v.burnt) { toast(P, 'There’s nothing left of it.'); return; }
    if (v.over) { toast(P, 'It’s lying on its ' + (v.rb && v.rb.u[2] < -.5 ? 'roof.' : 'side.')); return; }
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
    cart.took?.(P, v, jacked);
  }
  function horn(id) {
    const P = players.get(id); if (!P || !P.vehicle || W.AIR.has(P.vehicle.type)) return;
    if (cart.horn?.(P, P.vehicle)) return;   // (v24.2) this car's horn is something else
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
  // (v25.14) every car asks only the squares round it who is there. The answers are the same as asking everybody.
  const carsBy = nearGrid(), pedsBy = nearGrid();
  function updateTraffic(dt) {
    pullOuts(dt);
    carsBy.fill(vehicles); pedsBy.fill(peds);
    let last = null;
    for (const v of vehicles) {
      if (last) carsBy.move(last); last = null;
      const ai = v.ai; if (!ai || v.rb) continue;   // (v25.15: tumbling, it is updateLooseVehicles' business)
      last = v;
      if (ai.exit) { driveOut(v, ai, dt); continue; }
      if (ai.stun > 0) {
        ai.stun -= dt; moveAgainstWalls(v, dt); const f = Math.exp(-dt * 3); v.vx *= f; v.vy *= f;
        if (ai.stun <= 0) { v.spin = 0; const up = roadPaths[ai.ri]?.raised && W.roadHere(v.x, v.y, W.raisedZ(roadPaths[ai.ri], ai.s)), ns = up || nearestRoadSample(v.x, v.y, 220, ai.ri) || nearestRoadSample(v.x, v.y, 320); if (ns) { ai.ri = ns.ri; ai.s = ns.s; ai.speed = 0; } else v.ai = null; }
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
      carsBy.around(v.x, v.y, look + 90, o => {
        if (o === v || o.alt > 20 || Math.abs((o.z ?? v.z ?? 0) - (v.z ?? o.z ?? 0)) > 30) return; const dx = o.x - v.x, dy = o.y - v.y; if (dx * dx + dy * dy > (look + 90) ** 2) return;
        const os = TYPES[o.type]; probe(o.x, o.y, (sp.width + os.width) * .45, (sp.length + os.length) * .5, !!o.driver);
      });
      for (const P of players.values()) if (!P.vehicle && !P.riding && !P.inside && Math.abs(P.x - v.x) < look + 40 && Math.abs(P.y - v.y) < look + 40) probe(P.x, P.y, 15, sp.length * .5 + 6, true);
      pedsBy.around(v.x, v.y, look + 40, p => { if (p.hidden) return; const dx = p.x - v.x, dy = p.y - v.y; if (dx * dx + dy * dy > (look + 40) ** 2) return; probe(p.x, p.y, sp.width * .5 + 5, sp.length * .5 + 5, false); });
      const cruise = ai.cruise * (road.ist || road.loop ? 2.1 : road.link ? 1.7 : road.ramp ? 1.25 : road.kind === 'highway' ? 1.6 : road.kind === 'country' ? 1.3 : 1);
      let target = cruise; if (gap < look) target = cruise * clamp((gap - 10) / look, 0, 1);
      const halted = !!cart.trafficStops?.(v); if (halted) target = 0;
      const aside = !!cart.yields?.(v); if (aside) target = Math.min(target, ai.cruise * .3);   // (v24.1) over to the kerb, slowly
      ai.speed += target > ai.speed ? Math.min(target - ai.speed, 110 * dt) : Math.max(target - ai.speed, -420 * dt);
      if (target < 4 && ai.speed < 6) {
        ai.wait += atSignal ? 0 : dt;
        if (halted) ai.wait = 0;   // (no horn, no turning round: it waits)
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
      if (r.loop && ai.s >= r.len) ai.s -= r.len;   // (v25.4) round and round
      if (!switched && (ai.s < 0 || ai.s > r.len)) { ai.s = clamp(ai.s, 0, r.len); if (!r.oneway) ai.dir *= -1; else ai.speed = 0; }
      const p = sampleRoad(r, ai.s), latT = r.width * (aside ? .37 : .2) * ai.dir;
      ai.lat = switched ? latT : ai.lat + (latT - ai.lat) * (1 - Math.exp(-dt * 2.2));
      const tx = p.x - p.ty * ai.lat, ty = p.y + p.tx * ai.lat, k = 1 - Math.exp(-dt * 7), ox = v.x, oy = v.y;
      v.x += (tx - v.x) * k; v.y += (ty - v.y) * k;
      const idt = 1 / Math.max(dt, 1e-4); v.vx = (v.x - ox) * idt; v.vy = (v.y - oy) * idt;
      const mv = Math.hypot(v.vx, v.vy), desired = mv > 4 ? Math.atan2(v.vy, v.vx) : Math.atan2(p.ty * ai.dir, p.tx * ai.dir);
      v.a = angleWrap(v.a + angleWrap(desired - v.a) * (1 - Math.exp(-dt * (mv > 4 ? 10 : 3))));
      v.speed = ai.speed;
      if (r.ist) { const dz = W.istDeckZ(v.x, v.y, r.dir); v.z = dz === null ? undefined : dz; } else v.z = r.raised ? W.raisedZ(r, ai.s) : undefined;   // up on a bridge, or on the expressway
      if (r.overs) { const O = W.overAt(v.x, v.y); if (O && O.rise > 0 && r.overs.includes(O.F)) v.z = O.z; }
      if (r.tunnels) { const T = W.tunnelAt(v.x, v.y); if (T && r.tunnels.includes(T.F)) v.z = T.z; }   // (v25.1, v25.2) up on an overpass, down in a tunnel
    }
    if (last) carsBy.move(last);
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
        if (nr && nr.kind !== 'highway' && nr.kind !== 'country' && !nr.ramp) { p.ri = j.to; p.s = j.ts; p.dir = j.ts < 20 ? 1 : (j.ts > nr.len - 20 ? -1 : (rnd() < .5 ? 1 : -1)); }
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
        carsBy.around(q.x, q.y, 200, v => {   // (nothing on wheels has moved since updateTraffic)
          if (!safe || !(v.ai || v.driver) || Math.abs(v.x - q.x) > 200 || Math.abs(v.y - q.y) > 200 || Math.abs(v.speed) < 8) return;
          if ((q.x - v.x) * Math.cos(v.a) + (q.y - v.y) * Math.sin(v.a) > -20 * Math.sign(v.speed)) safe = false;
        });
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
    const nx = v.x + v.vx * dt, ny = v.y + v.vy * dt, hit = !!W.wallAt(nx, ny, Math.max(W.AIR_SPEC[v.type].r, 25) * .78, W.groundZ(nx, ny) + v.alt);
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
      if (v.rb && !v.driver && !v.towed) {   // (v25.15) tumbling, or lying where it ended
        stepLoose(v, dt); v.idleT = (v.idleT || 0) + dt;
        if (v.ai) { if (v.over) { v.ai = null; v.aboard = true; } else if (v.ai.exit) { v.ai.exit = null; v.ai.stun = .4; } else v.ai.stun = Math.max(v.ai.stun, .4); }
        continue;
      }
      if (v.driver || v.ai || v.towed || v.service) continue;
      v.idleT = (v.idleT || 0) + dt;
      if (Math.abs(v.vx) + Math.abs(v.vy) < .5 && !v.spin) { v.vx = v.vy = 0; v.speed = 0; continue; }
      if (W.AIR.has(v.type)) {
        const s = TYPES[v.type], nx = v.x + v.vx * dt, ny = v.y + v.vy * dt;
        if (W.solidAt(nx, ny, s.length * .42, s.width * .45, v.z ?? 0, 2)) { v.vx *= -.2; v.vy *= -.2; }
        else { v.y = clamp(ny, -LIM, LIM); v.x = clamp(nx, -LIM, LIM); }
      } else moveAgainstWalls(v, dt);
      const f = Math.exp(-dt * 2.6); v.vx *= f; v.vy *= f;
    }
  }
  // Abandoned cars and expired service trucks quietly go once nobody is around to see it happen.
  function replenishTraffic() {
    for (const v of vehicles) if (v.transient && !v.driver && !v.towed && (v.idleT || 0) > 20 && farFromPlayers(v.x, v.y, 2000)) { dropVehicle(v); return; }
  }
  function resolveCollisions() {
    const driven = [];
    for (const v of vehicles) if ((v.driver || (v.rb && Math.hypot(v.vx, v.vy) > 15)) && !v.towed && !(W.AIR.has(v.type) && v.alt > 20)) driven.push(v);   // (v25.15: or tumbling)
    driven.forEach((v, i) => { v._di = i; });
    for (const a of driven) {
      for (const o of vehicles) {
        if (o === a || o.alt > 20 || o.towed) continue;
        if (o._di !== undefined && o._di < a._di) continue;
        if (Math.abs(o.x - a.x) > 140 || Math.abs(o.y - a.y) > 140) continue;
        if (Math.abs(vehicleFloorZ(a) - vehicleFloorZ(o)) > 14) continue;   // different levels (a deck roof, the street)
        // (v24.1) for a cartridge that asks: which of the two was driving into the other
        let by = null;
        if (cart.crashed) { const dx = o.x - a.x, dy = o.y - a.y; by = a.vx * dx + a.vy * dy >= -(o.vx * dx + o.vy * dy) ? a : o; }
        const rel = collidePair(a, o);
        if (o.ai && rel > 0) o.ai.stun = 2.2;
        if (rel > 45) {
          const PA = players.get(a.driver), PB = o.driver ? players.get(o.driver) : null;
          const k = cart.crashed?.(a, o, rel, by) ?? 1;   // how much of the blow the cars feel
          if (PA) o.blame = PA.id; if (PB) a.blame = PB.id;   // (v25.15: whose doing it is, if it burns)
          applyCrash(a, rel * k, PA ? hooksFor(PA) : NO_HOOKS);
          if (PB) applyCrash(o, rel * .8 * k, hooksFor(PB)); else crashDamage(o, rel * .8 * k);
        }
      }
    }
    for (const v of driven) delete v._di;
    for (const P of players.values()) if (!P.vehicle && !P.riding && !P.inside && !P.dead) pushFootOutOfVehicles(P, vehicles);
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
    const power = service('workshop').state;   // dead: no repairs; on emergency power: half speed
    if (!m || power === 'offline' || (v.damage < .02 && (v.body || 0) < .05) || Math.abs(v.speed) > 25) { P.repairT = 0; return; }
    P.repairT += dt;
    if (P.repairT > (power === 'limited' ? 3.6 : 1.8)) { toast(P, repairAt(P, m, v)); chime(P); P.repairT = 0; }
  }
  function garageAction(P, a) {
    const v = P.vehicle;
    { const S = service('workshop'); if (S.state === 'offline') return toast(P, S.why); }
    if (a.op === 'deliver') {
      const g = P.garage[a.i | 0]; if (!g) return toast(P, 'No car in that garage slot.');
      if (P.vehicle) return toast(P, 'Step out of this vehicle first.');
      if (P.inside) return toast(P, 'Step outside first.');
      if (elapsed < P.deliverT) return toast(P, `Delivery driver is busy — ${Math.ceil(P.deliverT - elapsed)} s.`);
      const near = nearestRoadSample(P.x, P.y, 900); if (!near) return toast(P, 'No road nearby for the delivery.');
      const r = roadPaths[near.ri], p = sampleRoad(r, near.s), side = ((P.x - p.x) * -p.ty + (P.y - p.y) * p.tx) >= 0 ? 1 : -1, off = (W.halfAt(r, near.s) - 12) * side;
      const old = P.ownedCarId != null ? W.vehicleById.get(P.ownedCarId) : null;
      if (old && !old.driver && !old.towed) dropVehicle(old);
      const car = spawnVehicle(g.type, p.x - p.ty * off, p.y + p.tx * off, Math.atan2(p.ty, p.tx), g.color, { owner: P.id, wheel: g.wheel | 0, shape: g.shape | 0 });   // (a car saved before v24.8 has the first body)
      P.ownedCarId = car.id; P.deliverT = elapsed + 20; P.lastVehicle = car;
      toast(P, `Your ${TYPES[g.type].label} is at the kerb.`); chime(P); return;
    }
    if (a.op === 'buy' && v && v.sale && v.owner !== P.id) {
      if (P.garage.length >= GARAGE_LIMIT) return toast(P, `Garage full (${GARAGE_LIMIT} cars).`);
      if (P.cash < v.sale) return toast(P, `You need $${v.sale} for this ${TYPES[v.type].label}.`);
      P.cash -= v.sale; P.garage.push({ type: v.type, color: v.color, wheel: v.wheel | 0, shape: W.bodyNumber(v) }); v.owner = P.id; v.home = false; P.ownedCarId = v.id; P.dirty = true;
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
      P.cash -= price; P.garage.push({ type: v.type, color: v.color, wheel: v.wheel | 0, shape: W.bodyNumber(v) }); v.owner = P.id; v.home = false; P.ownedCarId = v.id; P.dirty = true;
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
    const P = players.get(id); if (!P || P.dead || cart.away?.(P)) return;   // (away: not in the world just now)
    if (P.tow) { cancelTow(P, 'Tow cancelled.'); return; }
    const v = P.vehicle || (P.lastVehicle && dist(P, P.lastVehicle) < 150 && !P.lastVehicle.driver ? P.lastVehicle : null);
    if (!v || W.AIR.has(v.type)) { toast(P, 'Stand by — or sit in — the car you want towed, then press C.'); return; }
    if (v.air) { toast(P, 'Land first!'); return; }
    if (v.fire !== undefined || v.burnt) { toast(P, v.burnt ? 'There’s nothing left to tow.' : 'It’s on fire! Get away from it.'); return; }
    if (v.damage < .05 && !v.over) { toast(P, "Your car's fine — no tow needed."); return; }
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
        tow.phase = 'hook'; tow.t = 0; tow.from = { x: car.x, y: car.y, a: car.a, roll: car.roll || 0 };
        if (P.vehicle === car) {
          P.vehicle = null; car.occupied = false; car.driver = null;
          P.x = car.x + Math.cos(car.a + Math.PI / 2) * (TYPES[car.type].width * .5 + 16); P.y = car.y + Math.sin(car.a + Math.PI / 2) * (TYPES[car.type].width * .5 + 16); P.a = car.a; hop(P);
        }
        toast(P, 'The driver is hooking up your car. Press E by the cab to ride along.');
      }
    } else if (tow.phase === 'hook') {
      const T = clamp(tow.t / 2.6, 0, 1), e = T * T * (3 - 2 * T), h = hookPose(truck, car);
      endBody(car); car.towed = true; car.vx = car.vy = 0; car.speed = 0;
      poseCar(car, tow.from.x + (h.x - tow.from.x) * e, tow.from.y + (h.y - tow.from.y) * e, tow.from.a + angleWrap(h.a - tow.from.a) * e, e);
      if (tow.from.roll) { const r = car.roll = tow.from.roll * Math.max(0, 1 - e * 1.6), s = TYPES[car.type]; car.z += (1 - Math.cos(r)) * s.width * .35 + Math.abs(Math.sin(r)) * s.width * .3; }   // (v25.15) set back on its wheels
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
    const no = cart.mayEnter?.(P, b); if (no) return toast(P, no);
    const I = W.interiorFor(b, d); if (!I) return;
    const post = W.doorPost(b, d), k = Math.max(0, I.outDoors.findIndex(q => q.id === d.id)), e = I.exits[I.doorExit[k] ?? 0];
    P.inside = { id: b.id, key: I.key, b, I }; P.x = post.inX; P.y = post.inY; P.vx = P.vy = 0;
    P.ix = e.spawn.x; P.iy = e.spawn.y; P.ia = e.spawn.a; P.ivx = P.ivy = 0; hop(P);
    toast(P, cart.doorText?.(P, b, I) || `${I.label} · Walk out the door to leave.`);
  }
  function leaveBuilding(P, k = 0) {
    const b = P.inside.b, I = P.inside.I, post = W.doorPost(b, W.exitDoor(I, k));
    P.inside = null; P.x = post.x; P.y = post.y; P.a = post.a; P.vx = P.vy = 0; hop(P);
  }
  function insideInteract(P) {
    const I = P.inside.I;
    { const k = W.exitAt(I, P.ix, P.iy); if (k >= 0) { leaveBuilding(P, k); return; } }
    if (cart.use?.(P)) return;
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
        const fuel = service('fuel');
        if (fuel.state !== 'online') toast(P, fuel.why);
        else if (v.damage < .05) toast(P, 'Topped up. Have a nice day!');
        else { const fix = Math.min(v.damage, .35), cost = Math.max(20, Math.round(fix * 140 / 5) * 5), paid = Math.min(P.cash, cost); P.cash -= paid; v.damage -= fix; P.dirty = true; toast(P, `Quick patch-up at the pumps: $${paid}. ${v.damage > .05 ? 'A mechanic can do the rest.' : 'Good as new.'}`); }
        chime(P);
      }
    } else if (P.serviceT < 0 || P.serviceT > 0) P.serviceT = 0;
  }
  // Vehicles knock pedestrians down.
  function hitPeds() {
    for (const v of vehicles) {
      if (!(v.driver || v.rb) || (v.rb ? Math.hypot(v.vx, v.vy) : Math.abs(v.speed)) < 24 || v.alt > 10 || v.air) continue;
      const s = TYPES[v.type], ca = Math.cos(v.a), sa = Math.sin(v.a), R = s.length * .6 + 8;
      for (const p of peds) {
        if (p.hidden || p.down > 0) continue;
        const dx = p.x - v.x, dy = p.y - v.y; if (dx * dx + dy * dy > R * R) continue;
        const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
        if (Math.abs(lx) > s.length / 2 + 3 || Math.abs(ly) > s.width / 2 + 3) continue;
        p.down = 4 + rnd() * 2; p.panic = 0; p.dvx = v.vx * .6 + -sa * Math.sign(ly) * 40; p.dvy = v.vy * .6 + ca * Math.sign(ly) * 40;
        v.speed *= .9; scarePeds(p, 220);
        emit({ near: { x: p.x, y: p.y, r: 900 } }, { t: 'fx', k: 'pedhit', x: p.x, y: p.y });
        if (cart.hitPed) { const P = players.get(v.driver); if (P) cart.hitPed(P, p); }
      }
    }
  }

  // ---------------------------------------------------------------- the clock
  // (v22.9) T skips an hour (it was a vote online), unless the cartridge says why not
  function skipHour(id) {
    const P = players.get(id); if (!P) return;
    const no = cart.noSkip?.(P); if (no) return toast(P, no);
    clock += 60; toast(P, 'Time skipped one hour.');
  }

  // ---------------------------------------------------------------- tick
  let weather = weatherAt(W.seedNumber(), 0), weatherFix = null;
  const currentWeather = () => weatherFix ? fixedWeather(weatherFix) : weatherAt(W.seedNumber(), elapsed);
  let tiltTick = 0;
  function tick(dt) {
    elapsed += dt;
    if (cart.holdsWorld?.(dt)) return;   // the world stands still this tick (the cartridge ran its own part)
    if (!cart.clockHeld?.()) clock += dt * CLOCK_RATE;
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
    cart.tick?.(dt);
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
    fires.tick(dt, (v, P) => cart.exploded?.(v, P));
    for (const P of players.values()) if (P.dead && (P.dead -= dt) <= 0) wake(P);
    for (const P of players.values()) { updateTow(P, dt); updateMechanics(P, dt); updatePlaces(P, dt); }
    respawnT -= dt; if (respawnT <= 0) { respawnT = 2; replenishTraffic(); respawnProps(); }
    popT -= dt; if (popT <= 0) { popT = .5; populate(); }
    if (opts.stream) streamStats = W.streamWorld(players.size ? [...players.values()].map(posOf) : [W.SPAWN], { load: STREAM_LOAD, keep: STREAM_KEEP, budget: opts.streamBudget || 4 });
  }

  // ---------------------------------------------------------------- views
  function statusFor(id) {
    const P = players.get(id); if (!P) return null;
    const v = P.vehicle, m = v && !W.AIR.has(v.type) ? mechanicFor(v) : null, tow = P.tow;
    const st = { dead: P.dead || 0, cash: P.cash, stats: P.stats, riding: P.riding, garage: P.garage, owned: P.ownedCarId, vid: v ? v.id : null };
    cart.status?.(P, st);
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
    if (m) st.mech = { name: m.name, cost: v.damage >= .02 || (v.body || 0) >= .05 ? repairCost(v) : 0, price: TYPE_PRICE[v.type] || 0, owned: v.owner === P.id, wheel: v.wheel | 0, canGarage: ROAD_TYPES.has(v.type), power: service('workshop').state };
    return st;
  }

  // (v23.0) what a cartridge may use of the engine
  if (opts.cartridge) cart = opts.cartridge.createSim({
    players, emit, toast, chime, broadcast, notice, hop, posOf, hooksFor, processPlayer, leaveBuilding, random: rnd,
    spawnVehicle, dropVehicle, scarePeds, roadSpotNear, farFromPlayers, cancelTow,
    drive: (v, cmd, dt) => stepVehicle(v, cmd, dt, NO_HOOKS),   // (v24.1) a step of a vehicle with a driver of the cartridge's own (v.driver: any name)
    get elapsed() { return elapsed; }
  }, opts.saved ?? null, opts.onSave) || {};

  const sim = {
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
    garage: (id, a) => { const P = players.get(id); if (P) garageAction(P, a || {}); },
    rail: (id, a) => railAction(id, a || {}),
    skipHour, statusFor, vehicleInfo, repairCost, mechanicFor,
    act: (id, msg) => { const P = players.get(id); return !!P && !!cart.action?.(P, msg); },   // (v23.2) what the client sends that isn't the engine's
    save: () => cart.save?.(),
    get cartridge() { return cart; }
  };
  return Object.defineProperties(sim, Object.getOwnPropertyDescriptors(cart.calls || {}));   // the cartridge's own calls, for its tests and tools
}
