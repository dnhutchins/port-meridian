// Port Meridian — shared game simulation.
// One implementation of traffic, pedestrians, tow trucks, mechanics, courier jobs
// and every activity (races, stunt jumps, getaways, derby, taxi, garage). The Node
// room workers run it authoritatively; offline play runs the same code in the tab.
import * as W from './world.js';
import {
  stepPlayer, collidePair, pushFootOutOfVehicles, applyCrash, crashDamage, initVehicleZ, updateAttitude,
  WORLD_TO_METERS, CMD_MAX_DT, NEUTRAL_CMD, KMH_PER_WORLD_SPEED
, strideRate, setWetness, planeHeight, planeFloor, footZ, vehicleFloorZ } from './physics.js';
import { weatherAt, fixedWeather, WEATHER_KINDS } from './weather.js';
import { sanitizePlayerName } from './index.js';
import { createRegionalPowerState, restoreCivicRelay, powerSummary } from './power.js';
import { createCampaignProgress, advanceCampaignProgress, campaignSummary } from './campaign.js';
import { relayCircuitComplete, createRelayPuzzle } from './relayPuzzle.js';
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

export const CLOCK_START = 14 * 60 + 32;
export const CLOCK_RATE = 0.75;               // in-game minutes per real second (~32 min day)
export const TYPE_PRICE = { compact: 900, sport: 2600, pickup: 1300, van: 1200, truck: 1800, bus: 2200, tow: 1600 };
export const PAINT_SHOP = ['#e0e4e0', '#2f3a40', '#d16b58', '#c0392b', '#e3a63a', '#3d6e5a', '#2f6f8f', '#7b4f9a', '#e36a50', '#f2d14b'];
export const WHEEL_STYLES = ['STEEL', 'CHROME', 'BLACK', 'GOLD'];
export const EMOTES = ['👋', '🔥', '😂', '🏁', '👍', '😱'];
export const GARAGE_LIMIT = 6;
const ROAD_TYPES = new Set(['compact', 'sport', 'pickup', 'van', 'truck', 'bus', 'tow']);
const TAXI_TYPES = new Set(['compact', 'sport', 'pickup', 'van']);
const RACE_REWARD = [600, 350, 200];

export function createPlayerState({ id, name = 'Driver', color = '#55d7d6', profile = null } = {}) {
  return {
    id, name: sanitizePlayerName(name), color, x: W.SPAWN.x, y: W.SPAWN.y, a: W.SPAWN.a, vx: 0, vy: 0,
    vehicle: null, riding: false, frozen: false, tp: 0,
    cash: Math.max(0, Math.floor(profile?.cash || 0)),
    stats: { jobs: 0, crashes: 0, stunts: 0, tows: 0, races: 0, fares: 0, escapes: 0, derbies: 0, ...(profile?.stats || {}) },
    garage: Array.isArray(profile?.garage) ? profile.garage.slice(0, GARAGE_LIMIT) : [],
    job: { state: 'idle', timer: 4, target: null, time: 0, reward: 0, district: '' },
    tow: null, repairT: 0, lastVehicle: null, taxi: null, act: null, ownedCarId: null,
    wanted: { heat: 0, level: 0, unseen: 0, seen: false, lastSeen: null, bustT: 0, spawnT: 0, crimeT: 0, redT: 0 }, lastFinish: null,
    cmds: [], ack: 0, budget: .25, idle: 0, deadT: 0, pingT: 0, chatT: 0, deliverT: 0, dirty: true
  };
}

export function createSim(opts = {}) {
  const emit = opts.emit || (() => {});
  const offline = !!opts.offline;
  const campaignMode = !!opts.campaignMode;
  const rnd = opts.random || Math.random;
  const records = opts.records || new Map();        // board → {name, value}
  const players = new Map();
  const bots = [];
  const acts = new Map();
  let nextActId = 1, botSeq = 1;
  let clock = CLOCK_START, elapsed = 0, vote = null, voteCooldown = 0, respawnT = 0;

  const toast = (P, text) => emit(P.id, { t: 'toast', text });
  const chime = (P, good = true) => emit(P.id, { t: 'fx', k: 'chime', good });
  const broadcast = msg => emit('*', msg);
  const notice = text => broadcast({ t: 'toast', text });
  let campaignProgress = campaignMode ? createCampaignProgress(W.worldSeed(), opts.campaignState?.campaign) : null;
  let powerState = campaignMode ? createRegionalPowerState(W.worldSeed(), W.SPAWN, opts.campaignState?.power) : null;
  const campaignStatus = () => campaignMode ? campaignSummary(campaignProgress, powerSummary(powerState)) : null;
  const persistCampaign = () => { if (campaignMode && typeof opts.onCampaignChange === 'function') opts.onCampaignChange({ campaign: campaignProgress, power: powerState }); };
  function tryCampaignRelayInside(P) {
    const site = powerState?.relay, closet = P?.inside?.I?.utilityCloset;
    if (!campaignMode || !P || !P.inside || !site || P.inside.id !== site.buildingId || !closet) return false;
    if (Math.hypot(P.ix - site.insideX, P.iy - site.insideY) > site.radius) return false;
    if (site.restored) { toast(P, 'The municipal relay is stable. The emergency circuit is carrying its limited load.'); return true; }
    emit(P.id, { t: 'relay-puzzle', seed: W.worldSeed(), buildingId: site.buildingId });
    return true;
  }
  function solveRelay(id, rotations) {
    const P = players.get(id), site = powerState?.relay, closet = P?.inside?.I?.utilityCloset;
    if (!campaignMode || !P || !P.inside || !site || P.inside.id !== site.buildingId || !closet ||
        Math.hypot(P.ix - site.insideX, P.iy - site.insideY) > site.radius) {
      if (P) emit(P.id, { t: 'relay-puzzle-error', text: 'CONNECTION LOST · Return to the network cabinet.' });
      return false;
    }
    if (site.restored) { emit(P.id, { t: 'relay-puzzle-solved' }); return true; }
    const puzzle = createRelayPuzzle(W.worldSeed(), site.buildingId);
    if (!relayCircuitComplete(puzzle, rotations)) {
      emit(P.id, { t: 'relay-puzzle-error', text: 'SIGNAL OPEN · Every live connector must mate cleanly from feed to output.' });
      return false;
    }
    if (restoreCivicRelay(powerState)) {
      advanceCampaignProgress(campaignProgress, 'civic-relay-restored');
      persistCampaign();
      broadcast({ t: 'toast', text: 'MUNICIPAL RELAY ONLINE · Emergency radio and the civic workshop are back. Old Town has limited power; transit and commercial feeders remain offline.' });
      emit(P.id, { t: 'fx', k: 'power', x: site.x, y: site.y });
      emit(P.id, { t: 'relay-puzzle-solved' });
      chime(P, true);
      return true;
    }
    return false;
  }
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
      if ((v.dormant && v.unitKey === u.key) || (v.ai && slots.has(v.ai.ri) && !v.driver)) dropVehicle(v, !v.dormant);
    }
    for (const P of players.values()) if (P.tow && (slots.has(P.tow.ri) || P.tow.route.some(sg => slots.has(sg.ri)))) cancelTow(P, 'The tow truck lost its way.');
    for (let i = peds.length - 1; i >= 0; i--) if (slots.has(peds[i].ri) && !peds[i].fare) dropPed(i);
    for (const p of u.props) if (knocked.delete(p.id)) broadcast({ t: 'fx', k: 'propfix', id: p.id });
  }
  const unsubscribe = W.onUnits(onUnit);
  for (const u of W.loadedUnits()) onUnit('load', u);
  function dropVehicle(v, tell = true) {
    const i = vehicles.indexOf(v); if (i < 0) return;
    if (v.driver) { const P = players.get(v.driver); if (P && P.vehicle === v) { P.vehicle = null; hop(P); } }
    vehicles.splice(i, 1); W.vehicleById.delete(v.id); vehIds.give(v.id); if (v.pk !== undefined && pkMap.get(v.pk) === v) pkMap.delete(v.pk);
    if (tell) broadcast({ t: 'despawn', id: v.id });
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
      if (v.driver || v.dormant || v.towed || v.service || v.bot || v.pursuit || v.owner || v.police || v.derby) continue;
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
  function vehicleInfo(v) { const o = { id: v.id, type: v.type, color: v.color, wheel: v.wheel | 0, flags: (v.service ? 1 : 0) | (v.pursuit ? 2 : 0) | (v.owner ? 4 : 0) | (v.dormant ? 8 : 0) | (v.police ? 16 : 0) }; if (v.pk !== undefined) o.pk = v.pk; if (v.sale) o.sale = v.sale; return o; }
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
  const copAtWheel = v => v.police && v.bot && bots.some(B => B.vehicle === v && B.mode === 'police');
  function nearestVehicle(P) {
    let best = null, bd = 60;
    for (const v of vehicles) {
      if ((W.AIR.has(v.type) && planeHeight(v) > 10) || v.towed || v.service || ((v.bot || v.driver) && !copAtWheel(v))) continue;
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
    if (offline && car && !car.driver) P.lastVehicle = car;
    players.set(P.id, P);
    if (!offline) ensureCarNear(P);
    return P;
  }
  // Late joiners shouldn't arrive on an empty kerb because someone drove the spawn car away.
  function ensureCarNear(P) {
    for (const v of vehicles) if (!v.driver && !v.ai && !v.towed && !v.service && !v.bot && !W.AIR.has(v.type) && v.damage < .6 && Math.hypot(v.x - P.x, v.y - P.y) < 220) return;
    const near = nearestRoadSample(P.x, P.y, 600); if (!near) return;
    const r = roadPaths[near.ri];
    for (const ds of [50, -50, 110, -110, 170]) {
      const sd = clamp(near.s + ds, 20, r.len - 20), p = sampleRoad(r, sd), side = ((P.x - p.x) * -p.ty + (P.y - p.y) * p.tx) >= 0 ? 1 : -1, off = (W.halfAt(r, sd) - 12) * side;
      const x = p.x - p.ty * off, y = p.y + p.tx * off;
      if (hitBuilding(x, y, 26, 14) || vehicles.some(o => Math.hypot(o.x - x, o.y - y) < 70)) continue;
      spawnVehicle(['compact', 'sport', 'pickup'][Math.floor(rnd() * 3)], x, y, Math.atan2(p.ty, p.tx) + (side > 0 ? 0 : Math.PI), W.PAINT[Math.floor(rnd() * W.PAINT.length)], { transient: true });
      return;
    }
  }
  function removePlayer(id) {
    const P = players.get(id); if (!P) return;
    if (P.tow) cancelTow(P, null);
    if (P.taxi) endTaxi(P, null);
    leaveAct(P, true);
    if (P.vehicle) { P.vehicle.driver = null; P.vehicle.occupied = false; P.vehicle = null; }
    players.delete(id);
    if (vote) { vote.yes.delete(id); checkVote(); }
  }
  function hooksFor(P) {
    return {
      crash: (v, power) => {
        P.stats.crashes++;
        if (power > 90) scarePeds(v, 160);
        if (offline) emit(P.id, { t: 'fx', k: 'crash', p: power, id: v.id });
      },
      blocked: v => { if (offline) emit(P.id, { t: 'fx', k: 'blocked', plane: W.AIR.has(v.type) }); },
      dead: () => { if (offline && elapsed - P.deadT > 4) { P.deadT = elapsed; emit(P.id, { t: 'fx', k: 'dead' }); } },
      land: (v, info) => { if (offline) emit(P.id, { t: 'fx', k: 'land', ...info, id: v.id }); onLanding(P, v, info); },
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
    if (P && S.heat) crime(P, S.heat, true, 'Property damage');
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
    if (P && F.heat) crime(P, F.heat, true, 'Property damage');
    if (P) P.stats.fences = (P.stats.fences || 0) + 1;
  }
  const propHooks = P => ({
    fences: v => vehicleFenceContacts(v, isBroken, (g, L, c) => vehicleHitFence(v, g, L, c, (q, M, vx, vy, sp) => breakFence(q, M, vx, vy, sp, P))),
    props: v => vehiclePropContacts(v, isDown, (p, S, c) => vehicleHitProp(v, p, S, c, (q, vx, vy, sp) => knockProp(q, vx, vy, sp, P))),
    footProps: Q => footPropContacts(Q, isDown, (q, vx, vy, sp, kicked) => knockProp(q, vx, vy, sp, P, kicked))
  });
  function respawnProps() {
    for (const k of knocked.values()) {
      if (elapsed - k.t0 < PROP_RESPAWN) continue;
      const p = W.propOf(k.id); if (p && !farFromPlayers(p.x, p.y, 1400)) continue;
      knocked.delete(k.id); broadcast({ t: 'fx', k: 'propfix', id: k.id });
    }
    for (const k of broken.values()) {
      if (elapsed - k.t0 < FENCE_RESPAWN) continue;
      const f = W.fenceSegOf(k.key); if (f && !farFromPlayers(f.seg.x0, f.seg.y0, 1400)) continue;
      broken.delete(k.key); broadcast({ t: 'fx', k: 'fencefix', key: k.key });
    }
    if (broken.size > 2000) { const oldest = [...broken.values()].sort((a, b) => a.t0 - b.t0).slice(0, broken.size - 2000); for (const k of oldest) { broken.delete(k.key); broadcast({ t: 'fx', k: 'fencefix', key: k.key }); } }
    if (knocked.size > 900) { const oldest = [...knocked.values()].sort((a, b) => a.t0 - b.t0).slice(0, knocked.size - 900); for (const k of oldest) { knocked.delete(k.id); broadcast({ t: 'fx', k: 'propfix', id: k.id }); } }
  }
  const botHooks = { crash: () => {}, blocked: () => {}, dead: () => {}, land: () => {}, ...propHooks(null) };

  // Commands arrive from the network (or the local tab) with their own dt.
  function queueCmds(id, cmds) {
    const P = players.get(id); if (!P || !Array.isArray(cmds)) return;
    for (const raw of cmds.slice(0, 40)) {
      if (!raw || typeof raw !== 'object') continue;
      const q = raw.q | 0; if (q <= P.ack || (P.cmds.length && q <= P.cmds[P.cmds.length - 1].q)) continue;
      const num = (v, lo, hi, d = 0) => { const n = +v; return Number.isFinite(n) ? clamp(n, lo, hi) : d; };
      P.cmds.push({ q, dt: num(raw.dt, .001, CMD_MAX_DT, 1 / 30), f: num(raw.f, -1, 1), s: num(raw.s, -1, 1), h: num(raw.h, -10, 10, P.a), run: !!raw.run, hb: !!raw.hb, dn: !!raw.dn });
    }
    let total = 0; for (const c of P.cmds) total += c.dt;
    while (total > 1 && P.cmds.length) { const c = P.cmds.shift(); total -= c.dt; P.ack = c.q; }
  }
  function outOfDoor(P) { const I = P.inside?.I; if (I && P.iy > I.D + 2 && Math.abs(P.ix - I.exit.x) < I.exit.w / 2 + 4) leaveBuilding(P); }
  function processPlayer(P, dt) {
    const hooks = hooksFor(P);
    if (offline) { for (const c of P.cmds) { stepPlayer(P, c, c.dt, hooks); P.ack = c.q; } P.cmds.length = 0; outOfDoor(P); return; }
    P.budget = Math.min(P.budget + dt, .35);
    let ran = false;
    while (P.cmds.length && P.budget >= P.cmds[0].dt * .5) {
      const c = P.cmds.shift(); P.budget -= c.dt; stepPlayer(P, c, c.dt, hooks); P.ack = c.q; P.lastCmd = c; ran = true;
    }
    outOfDoor(P);
    if (ran) { P.idle = 0; return; }
    P.idle += dt;
    // No input for a while (tab hidden, connection hiccup): coast, then roll to a stop.
    if (P.idle > .3) stepPlayer(P, P.idle > 1.5 ? { ...NEUTRAL_CMD, h: P.a, hb: true } : { ...NEUTRAL_CMD, h: P.a }, dt, hooks);
  }

  // ---------------------------------------------------------------- trains
  // A ticket is bought at a station's door (on foot, not wanted); you wait on the platform for the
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
    if (campaignMode && powerState.services.publicTransit !== 'online') return toast(P, 'TRANSIT NETWORK OFFLINE · The regional feeder has not been restored.');
    if (a.op === 'go') {
      if (P.rail) return toast(P, 'You already have a ticket.');
      if (P.vehicle || P.riding || P.act || P.taxi) return toast(P, 'Tickets are sold from the machines inside the station.');
      const M = W.ticketMachineNear(P.x, P.y, P.z, 30); if (!M) return toast(P, 'Tickets are sold from the machines in the station hall and on the platforms.');
      if (P.wanted.level) return toast(P, 'The machine won’t take your money with the police on your tail.');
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
      if (P.frozen) { toast(P, 'Hold tight — the race is about to start.'); return; }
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
      if (v.police) v.pursuit = false;
      toast(P, v.damage >= 1 ? 'Back on foot. Press C to call a tow.' : 'Back on foot.');
      return;
    }
    if (P.inside) { insideInteract(P); return; }
    const door = W.doorAt(P.x, P.y, 16, P.z), v = nearestVehicle(P);
    if (door && (!v || Math.hypot(v.x - P.x, v.y - P.y) > 30)) { enterBuilding(P, door); return; }
    // Preserve ordinary world interactions: a nearby door or vehicle takes priority
    // over the campaign terminal, whose larger radius is only an interaction fallback.
    if (!v && tryCampaignInteraction(P)) return;
    if (!v) { toast(P, 'No vehicle nearby.'); return; }
    if (!v.ai && Math.abs(v.speed) > 25) { toast(P, 'Wait for the vehicle to stop.'); return; }
    const jacked = !!v.ai, fromCop = copAtWheel(v), fromCops = fromCop || !!v.roadblock;
    if (jacked) { v.ai = null; scarePeds(v, 160); crime(P, 22, false, 'Carjacking'); }
    // a cruiser taken from the police (from its officer, who saw it all, or from a roadblock) is now just yours
    if (fromCops) { crime(P, 90, false, 'Stole a police car'); v.roadblock = false; v.pursuit = false; }
    if (fromCop) { const i = bots.findIndex(B => B.vehicle === v); if (i >= 0) bots.splice(i, 1); v.bot = false; v.driver = null; scarePeds(v, 160); }
    // new wheels while nobody is watching: the search loses your description
    else if (P.wanted.level && !P.wanted.seen && P.wanted.unseen > 3) { P.wanted.level--; P.wanted.heat = P.wanted.level ? STAR_HEAT[P.wanted.level] + 4 : 0; P.wanted.unseen = 0; emit(P.id, { t: 'fx', k: 'wanted', level: P.wanted.level }); toast(P, 'New wheels — the description on the radio no longer matches.'); }
    if (v.z === undefined) initVehicleZ(v);
    P.vehicle = v; P.lastVehicle = v; v.occupied = true; v.driver = P.id; v.steer = 0; v.throttle = 0; v.speed = 0; v.vx = v.vy = 0; v.idleT = 0;
    P.x = v.x; P.y = v.y; hop(P);
    if (v.type === 'interceptor') { v.thr = 0; toast(P, `Meridian Interceptor · warp drive online. W/S set the drive (up to ${Math.round(W.TYPES.interceptor.max * KMH_PER_WORLD_SPEED).toLocaleString('en-US')} km/h), hold SPACE to climb once you're rolling, Shift to brake. Hold E up there to bail out.`); }
    else if (v.type === 'heli') toast(P, 'Helicopter ready. Hold SPACE to lift off, W/S to fly, A/D to turn, X to come down. Hold E up there to bail out.');
    else if (W.AIR.has(v.type)) { v.thr = 0; toast(P, `${W.specOf(v).label} ready. W/S set the throttle: push it up, roll down the runway, hold SPACE to climb past ${Math.round(W.AIR_SPEC[v.type].lift * KMH_PER_WORLD_SPEED)} km/h. Hold E up there to bail out.`); }
    else if (fromCop) toast(P, 'You drag the officer out and take the cruiser. H for the siren.');
    else if (v.sale && v.owner !== P.id) { v.saleHome = v.saleHome || { x: v.hx ?? v.x, y: v.hy ?? v.y }; toast(P, `Test drive: ${TYPES[v.type].label}, $${v.sale}. Buy it from the garage menu (J, 5), or bring it back.`); }
    else if (v.police) toast(P, `You got into a police ${TYPES[v.type].label}. H for the siren.`);
    else if (v.owner === P.id) toast(P, `Your ${TYPES[v.type].label}.`);
    else toast(P, jacked ? `You jacked a ${TYPES[v.type].label}. The driver runs off.` : `You got into a ${TYPES[v.type].label}.`);
  }
  function horn(id) {
    const P = players.get(id); if (!P || !P.vehicle || W.AIR.has(P.vehicle.type)) return;
    if (P.vehicle.police) { const v = P.vehicle; v.pursuit = !v.pursuit; if (v.pursuit) scarePeds(v, 300); toast(P, v.pursuit ? 'Siren on.' : 'Siren off.'); return; }
    scarePeds(P.vehicle, 220);
    emit({ near: { x: P.vehicle.x, y: P.vehicle.y, r: 900 }, except: offline ? null : id }, { t: 'fx', k: 'horn', x: P.vehicle.x, y: P.vehicle.y });
  }

  // ---------------------------------------------------------------- traffic & peds
  let sirens = [];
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
    sirens = vehicles.filter(v => v.pursuit && Math.abs(v.speed) > 60);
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
        const os = TYPES[o.type]; probe(o.x, o.y, (sp.width + os.width) * .45, (sp.length + os.length) * .5, !!o.driver && !o.bot);
      }
      for (const P of players.values()) if (!P.vehicle && !P.riding && !P.inside && Math.abs(P.x - v.x) < look + 40 && Math.abs(P.y - v.y) < look + 40) probe(P.x, P.y, 15, sp.length * .5 + 6, true);
      for (const p of peds) { if (p.hidden) continue; const dx = p.x - v.x, dy = p.y - v.y; if (dx * dx + dy * dy > (look + 40) ** 2) continue; probe(p.x, p.y, sp.width * .5 + 5, sp.length * .5 + 5, false); }
      const cruise = ai.cruise * (road.ist ? 2.1 : road.ramp ? 1.25 : road.kind === 'highway' ? 1.6 : road.kind === 'country' ? 1.3 : 1);
      let target = cruise; if (gap < look) target = cruise * clamp((gap - 10) / look, 0, 1);
      // pull over and slow for sirens
      let yieldLat = 0;
      for (const sv of sirens) { const dx = sv.x - v.x, dy = sv.y - v.y; if (dx * dx + dy * dy < 240 * 240) { target = Math.min(target, ai.cruise * .3); yieldLat = 1; break; } }
      ai.speed += target > ai.speed ? Math.min(target - ai.speed, 110 * dt) : Math.max(target - ai.speed, -420 * dt);
      if (target < 4 && ai.speed < 6) {
        ai.wait += atSignal ? 0 : dt;
        if (byPlayer && ai.wait > 1.2 && ai.honk <= 0) { emit({ near: { x: v.x, y: v.y, r: 700 } }, { t: 'fx', k: 'horn', x: v.x, y: v.y, soft: true }); ai.honk = 3 + rnd() * 2; }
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
      const p = sampleRoad(r, ai.s), latT = r.width * (yieldLat ? .37 : .2) * ai.dir;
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
    if (!v || !W.AIR.has(v.type) || planeHeight(v) <= 12 || P.frozen) { if (P) interact(id); return; }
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
          // Interceptors bump and box in rather than wreck you outright.
          const soft = a.pursuit || o.pursuit ? .3 : 1;
          applyCrash(a, rel * soft, PA ? hooksFor(PA) : botHooks);
          if (PB || o.bot) applyCrash(o, rel * .8 * soft, PB ? hooksFor(PB) : botHooks); else crashDamage(o, rel * .8 * soft);
          if (!offline) emit({ near: { x: a.x, y: a.y, r: 1200 } }, { t: 'fx', k: 'impact', x: (a.x + o.x) / 2, y: (a.y + o.y) / 2, p: rel });
          if (a.derby || o.derby) { a.lastHitBy = o.driver; o.lastHitBy = a.driver; }
          // assaulting police, or ramming traffic in front of them
          for (const [me, other] of [[a, o], [o, a]]) {
            const PM = me.driver ? players.get(me.driver) : null; if (!PM || Math.abs(me.speed) < 60) continue;
            if (other.police) crime(PM, 40, false, 'Rammed a police car'); else if (other.ai || other.driver) crime(PM, 6 + rel / 25, true, 'Reckless driving');
          }
        }
      }
    }
    for (const v of driven) delete v._di;
    for (const P of players.values()) if (!P.vehicle && !P.riding && !P.inside) pushFootOutOfVehicles(P, vehicles);
  }

  // ---------------------------------------------------------------- stunts & records
  function onLanding(P, v, info) {
    if (campaignMode || info.airT <= .85 || v.damage >= 1) return;
    const d = Math.round(info.dist * WORLD_TO_METERS), h = Math.round(info.height * WORLD_TO_METERS);
    const bonus = Math.round((info.airT * 60 + d * 3 + h * 8) / 10) * 10;
    P.cash += bonus; P.stats.stunts++; P.dirty = true;
    const ramp = info.ramp >= 0 ? W.rampOf(info.ramp) : null;
    emit(P.id, { t: 'stunt', airT: +info.airT.toFixed(2), d, h, bonus, ramp: ramp ? ramp.name : null });
    if (ramp && d >= 8) submitScore(P, `jump:${ramp.id}`, d, 'max', `${ramp.name}`, `${d} m`);
  }
  function submitScore(P, board, value, better, label, pretty) {
    const best = records.get(board), improved = !best || (better === 'max' ? value > best.value : value < best.value);
    opts.onScore?.({ board, value, better, name: P.name, playerId: P.id });
    if (improved) {
      records.set(board, { name: P.name, value });
      if (best) broadcast({ t: 'record', text: `NEW RECORD · ${label} · ${P.name} ${pretty}`, board });
      else emit(P.id, { t: 'record', text: `FIRST RECORD · ${label} · ${pretty}`, board });
    }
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
    const m = v && !W.AIR.has(v.type) && !v.towed && !(P.act && P.act.kind === 'derby') ? mechanicFor(v) : null;
    if (campaignMode && powerState.services.workshop === 'offline') { P.repairT = 0; return; }
    if (!m || (v.damage < .02 && (v.body || 0) < .05) || Math.abs(v.speed) > 25) { P.repairT = 0; return; }
    P.repairT += dt;
    const repairInterval = campaignMode && powerState.services.workshop === 'limited' ? 3.6 : 1.8;
    if (P.repairT > repairInterval) { toast(P, repairAt(P, m, v)); chime(P); P.repairT = 0; }
  }
  function garageAction(P, a) {
    const v = P.vehicle;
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
    const P = players.get(id); if (!P) return;
    if (P.tow) { cancelTow(P, 'Tow cancelled.'); return; }
    if (P.act && P.act.kind === 'derby' && P.act.phase === 'running') { toast(P, 'No tows inside the derby.'); return; }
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
  // Gas stations patch you up under the canopy; shops can be held up; dealers lend you a car
  // until you leave the lot; a diner's drive-thru hands you an order to deliver while it's hot.
  const held = new Map();                            // building id → when it was last held up
  // ---------------------------------------------------------------- going inside (v20.0)
  // Any building with a way in: E at its door takes you inside its own generated rooms (the same
  // ones every time, for everyone). Your place in the world stays just inside the door; you walk
  // the floor in P.ix/P.iy. Walk back out of the door (or press E by it) to leave. In a shop the
  // till is inside now: E at the counter holds it up.
  function enterBuilding(P, b) {
    if (P.wanted.level) { toast(P, 'Not with the cops on your tail.'); return; }
    if (P.act && P.act.phase !== 'done') { toast(P, 'Finish what you’re doing first.'); return; }
    const isRelayOffice = campaignMode && b.id === powerState?.relay?.buildingId;
    const I = W.interiorFor(b, { utilityCloset: isRelayOffice }); if (!I) return;
    const post = W.doorPost(b);
    P.inside = { id: b.id, b, I }; P.x = post.inX; P.y = post.inY; P.vx = P.vy = 0;
    P.ix = I.spawn.x; P.iy = I.spawn.y; P.ia = I.spawn.a; P.ivx = P.ivy = 0; hop(P);
    toast(P, isRelayOffice
      ? `${I.label} · The municipal relay is concealed in a back service closet. Search the private rooms.`
      : I.shop ? (campaignMode ? `${I.label} · The counter is closed. Walk out the door to leave.` : `${I.label} · E at the counter holds up the till. Walk out the door to leave.`)
      : `${I.label} · Walk out the door to leave.`);
  }
  function leaveBuilding(P) {
    const b = P.inside.b, post = W.doorPost(b);
    P.inside = null; P.x = post.x; P.y = post.y; P.a = post.a; P.vx = P.vy = 0; hop(P);
  }
  function insideInteract(P) {
    const I = P.inside.I;
    if (W.atExit(I, P.ix, P.iy)) { leaveBuilding(P); return; }
    if (tryCampaignRelayInside(P)) return;
    if (W.atTill(I, P.ix, P.iy)) {
      if (campaignMode) return toast(P, 'The till is closed. The city needs people and supplies more than another robbery.');
      holdUp(P, P.inside.b); return;
    }
    toast(P, I.shop ? 'The till’s at the counter. The way out is the door you came in by.' : 'The way out is the door you came in by.');
  }
  function holdUp(P, b) {
    const t = held.get(b.id);
    if (t !== undefined && elapsed - t < 300) return toast(P, 'They emptied the till to the bank after the last time. Come back later.');
    held.set(b.id, elapsed);
    const take = Math.round((120 + rnd() * (b.gasShop || b.model === 'diner' ? 260 : 200)) / 10) * 10;
    P.cash += take; P.dirty = true; P.stats.holdups = (P.stats.holdups || 0) + 1;
    crime(P, 62, false, 'Armed robbery', true);
    scarePeds(P, 300);
    emit(P.id, { t: 'fx', k: 'holdup', x: b.x + b.w / 2, y: b.y + b.h / 2 });
    toast(P, `${b.gasShop ? 'Gas station' : b.model === 'diner' ? 'Diner' : 'Shop'} held up: +$${take}. The alarm's ringing — go!`); chime(P);
  }
  function placesNear(P, r, fn) { const q = posOf(P); for (const L of W.LOTS) if (Math.abs(L.x + L.w / 2 - q.x) < r && Math.abs(L.y + L.h / 2 - q.y) < r) fn(L); }
  function updatePlaces(P, dt) {
    const v = P.vehicle;
    // Dealer-theft and diner-delivery loops are not part of the campaign path.
    if (!campaignMode && v && v.sale && v.owner !== P.id && v.saleHome && Math.hypot(v.x - v.saleHome.x, v.y - v.saleHome.y) > 700) {
      v.sale = 0; crime(P, 40, false, 'Drove off without paying', true); toast(P, "You didn't bring it back. The dealer's called the police.");
    }
    P.placeT = (P.placeT || 0) - dt; if (P.placeT > 0) return; P.placeT = .25;
    if (!v || W.AIR.has(v.type) || v.towed || Math.abs(v.speed) > 18) { P.serviceT = 0; P.orderT = 0; return; }
    let canopy = null, diner = null;
    placesNear(P, 400, L => { if (L.k === 'forecourt' && L.canopy && inRect(v.x, v.y, L.canopy, 0)) canopy = L; });
    if (!canopy) W.buildingsNear(v.x, v.y, 120, b => { if (b.model === 'diner') { const d = W.shopDoor(b, v.x, v.y); if (Math.hypot(d.x - v.x, d.y - v.y) < 46) diner = b; } });
    // under the canopy: a quick patch-up and a wipe of the screen
    if (canopy) {
      P.serviceT = (P.serviceT || 0) + .25;
      if (P.serviceT >= 1.5) {
        P.serviceT = -999;   // once per stop
        if (v.damage < .05) toast(P, 'Topped up. Have a nice day!');
        else { const fix = Math.min(v.damage, .35), cost = Math.max(20, Math.round(fix * 140 / 5) * 5), paid = Math.min(P.cash, cost); P.cash -= paid; v.damage -= fix; P.dirty = true; toast(P, `Quick patch-up at the pumps: $${paid}. ${v.damage > .05 ? 'A mechanic can do the rest.' : 'Good as new.'}`); }
        chime(P);
      }
    } else if (P.serviceT < 0 || P.serviceT > 0) P.serviceT = 0;
    // at a diner's window: an order to deliver
    if (!campaignMode && diner && !(P.job.state === 'active' && P.job.kind === 'food') && !P.act && !P.taxi) {
      P.orderT = (P.orderT || 0) + .25;
      if (P.orderT >= 1.5) { P.orderT = 0; startFoodRun(P, diner); }
    } else P.orderT = 0;
  }
  function startFoodRun(P, diner) {
    const q = posOf(P), homes = [];
    W.buildingsNear(q.x, q.y, 2800, b => { if (b.driveLot) { const d = Math.hypot(b.x - q.x, b.y - q.y); if (d > 700 && d < 2800) homes.push({ b, d }); } });
    if (!homes.length) return toast(P, 'No orders for delivery right now.');
    const { b, d } = homes[Math.floor(rnd() * homes.length)], L = b.driveLot, x = L.x + L.w / 2, y = L.y + L.h / 2;
    Object.assign(P.job, { state: 'active', kind: 'food', target: { x, y }, district: W.districtAt(x, y), time: Math.round(d / 95 + 22), reward: Math.round((80 + d * .09) / 10) * 10 });
    toast(P, `Order up! Get it to ${P.job.district} while it's hot — $${P.job.reward}`); chime(P);
  }

  // ---------------------------------------------------------------- courier jobs
  function updateJob(P, dt) {
    if (campaignMode) { Object.assign(P.job, { state: 'idle', target: null, kind: null }); return; }
    const job = P.job, roadVeh = P.vehicle && !W.AIR.has(P.vehicle.type);
    if (job.state === 'idle') {
      if (roadVeh && !P.act && !P.taxi) { job.timer -= dt; if (job.timer <= 0) startJob(P); } else job.timer = Math.max(job.timer, 2.5);
      return;
    }
    if (P.act || P.taxi) { Object.assign(job, { state: 'idle', timer: 8, target: null, kind: null }); return; }
    job.time -= dt;
    const t = posOf(P), d = dist(t, job.target);
    if (d < 75 && (!P.vehicle || Math.abs(P.vehicle.speed) < 110)) {
      const bonus = Math.max(0, Math.round(job.time * 4)); P.cash += job.reward + bonus; P.stats.jobs++; P.dirty = true;
      toast(P, `${job.kind === 'food' ? 'Food delivered' : 'Delivered'}! +$${job.reward}${bonus ? ` · $${bonus} ${job.kind === 'food' ? 'tip' : 'time bonus'}` : ''}`); chime(P);
      Object.assign(job, { state: 'idle', timer: 5, target: null, kind: null });
    } else if (job.time <= 0) {
      toast(P, job.kind === 'food' ? 'The food went cold. No tip, no pay.' : 'Out of time — the client found another courier.'); chime(P, false);
      Object.assign(job, { state: 'idle', timer: 6, target: null, kind: null });
    }
  }
  function startJob(P) {
    const t = posOf(P);
    for (let i = 0; i < 8; i++) {
      const sp = roadSpotNear(t.x, t.y, 1100, 3300, 30); if (!sp) continue;
      const { r, p } = sp, off = W.halfAt(r, sp.s) - 8, x = p.x - p.ty * off, y = p.y + p.tx * off, d = Math.hypot(x - t.x, y - t.y);
      if (d < 1100 || d > 3300) continue;
      Object.assign(P.job, { state: 'active', target: { x, y }, district: W.districtAt(x, y), time: Math.round(d / 105 + 24), reward: Math.round((120 + d * .12) / 10) * 10 });
      toast(P, `Courier job: get the package to ${P.job.district} — $${P.job.reward}`); chime(P); return;
    }
    P.job.timer = 2;
  }

  // ---------------------------------------------------------------- taxi
  function startTaxi(P) {
    const v = P.vehicle;
    if (!v || !TAXI_TYPES.has(v.type)) return toast(P, 'You need a car (not a bus, truck or aircraft) to run fares.');
    if (P.act) return toast(P, 'Finish your current activity first.');
    P.taxi = { phase: 'find', t: 1, pedId: -1 };
    toast(P, 'TAXI · You’re on duty. A fare will flag you down.'); chime(P);
  }
  function endTaxi(P, msg) {
    const tx = P.taxi; if (!tx) return;
    const p = pedById.get(tx.pedId);
    if (p && p.fare === P.id) { p.fare = null; if (p.hidden) { const q = posOf(P), ns = nearestRoadSample(q.x, q.y, 400); if (ns) { p.ri = ns.ri; p.s = ns.s; } p.hidden = false; } }
    P.taxi = null; if (msg) toast(P, msg);
  }
  function updateTaxi(P, dt) {
    if (campaignMode) return;
    const tx = P.taxi; if (!tx) return;
    const v = P.vehicle;
    if (!v) { tx.away = (tx.away || 0) + dt; if (tx.away > 6) endTaxi(P, 'You left the cab — off duty.'); return; }
    tx.away = 0; tx.t -= dt;
    if (tx.phase === 'find') {
      if (tx.t > 0) return;
      let best = null, bd = 1300;
      for (const p of peds) { if (p.hidden || p.fare || p.panic > 0) continue; const d = Math.hypot(p.x - v.x, p.y - v.y); if (d > 260 && d < bd) { bd = d; best = p.id; } }
      if (best === null) { tx.t = 2; return; }
      const p = pedById.get(best); p.fare = P.id; Object.assign(tx, { phase: 'pickup', pedId: best, t: 60 });
      toast(P, `TAXI · A fare is waving at you ${Math.round(bd * WORLD_TO_METERS)} m away.`); chime(P);
      return;
    }
    const p = pedById.get(tx.pedId); if (!p) { endTaxi(P, null); return; }
    if (tx.phase === 'pickup') {
      if (tx.t <= 0) { p.fare = null; Object.assign(tx, { phase: 'find', t: 3 }); toast(P, 'TAXI · The fare got bored and walked off.'); return; }
      if (Math.hypot(p.x - v.x, p.y - v.y) < 75 && Math.abs(v.speed) < 35) {
        p.hidden = true;
        const spot = roadSpotNear(v.x, v.y, 3000, 11000); if (!spot) { endTaxi(P, 'TAXI · Nowhere to go — off duty.'); return; }
        const off = W.halfAt(spot.r, spot.s) - 10, dx = spot.p.x - spot.p.ty * off, dy = spot.p.y + spot.p.tx * off, d = Math.hypot(dx - v.x, dy - v.y);
        Object.assign(tx, { phase: 'ride', dest: { x: dx, y: dy }, ri: spot.r.index, s: spot.s, time: Math.round(d / 95 + 25), t: Math.round(d / 95 + 25), fare: Math.round((80 + d * .09) / 5) * 5, district: W.districtAt(dx, dy) });
        toast(P, `TAXI · “${W.districtAt(dx, dy)}, please.” $${tx.fare}`); chime(P);
      }
    } else if (tx.phase === 'ride') {
      if (Math.hypot(tx.dest.x - v.x, tx.dest.y - v.y) < 110 && Math.abs(v.speed) < 45) {
        const tip = Math.max(0, Math.round(tx.t * 3)); P.cash += tx.fare + tip; P.stats.fares++; P.dirty = true;
        p.ri = tx.ri; p.s = tx.s; p.hidden = false; p.fare = null;
        toast(P, `TAXI · Fare paid $${tx.fare}${tip ? ` + $${tip} tip` : ''}.`); chime(P);
        Object.assign(tx, { phase: 'find', t: 4, pedId: -1 });
      } else if (tx.t <= 0) {
        const ns = nearestRoadSample(v.x, v.y, 400); if (ns) { p.ri = ns.ri; p.s = ns.s; }
        p.hidden = false; p.fare = null; p.panic = 2;
        toast(P, 'TAXI · Too slow! The passenger storms out without paying.'); chime(P, false);
        Object.assign(tx, { phase: 'find', t: 4, pedId: -1 });
      }
    }
  }

  // ---------------------------------------------------------------- AI drivers (getaway / derby)
  function spawnBot(mode, act, x, y, a, type, color) {
    const v = spawnVehicle(type, x, y, a, color, { bot: true, pursuit: mode !== 'ram', police: mode === 'police', transient: true });
    const B = { id: `bot:${botSeq++}`, isBot: true, mode, act, vehicle: v, x, y, a, vx: 0, vy: 0, path: [], pi: 0, pathT: 0, stuckT: 0, revT: 0, riding: false, frozen: false };
    v.driver = B.id; v.occupied = true;
    bots.push(B); return B;
  }
  function removeBot(B) { const i = bots.indexOf(B); if (i >= 0) bots.splice(i, 1); B.vehicle.driver = null; dropVehicle(B.vehicle); }
  function botTarget(B) {
    if (B.mode === 'police') {
      const P = players.get(B.chase); if (!P || !P.wanted.level) return null;
      if (P.wanted.seen) { B.lsRef = null; return posOf(P); }
      const ls = P.wanted.lastSeen; if (!ls) return null;
      if (B.lsRef !== ls) { B.lsRef = ls; B.reached = false; B.sweep = null; }
      const v = B.vehicle;
      if (!B.reached) { if (Math.hypot(v.x - ls.x, v.y - ls.y) > 160) return ls; B.reached = true; }
      // reached the last sighting: sweep the surrounding streets
      if (!B.sweep || Math.hypot(v.x - B.sweep.x, v.y - B.sweep.y) < 130) { const sp = roadSpotNear(ls.x, ls.y, 250, 1000, 40); B.sweep = sp ? { x: sp.p.x, y: sp.p.y } : { x: ls.x, y: ls.y }; }
      return B.sweep;
    }
    const act = acts.get(B.act); if (!act) return null;
    if (B.mode === 'pursuit') { const R = players.get(act.runner); return R ? posOf(R) : null; }
    let best = null, bd = Infinity;
    for (const v of vehicles) { if (v === B.vehicle || !v.derby || v.damage >= 1) continue; const d = Math.hypot(v.x - B.vehicle.x, v.y - B.vehicle.y); if (d < bd) { bd = d; best = v; } }
    return best;
  }
  function botCmd(B, dt) {
    const v = B.vehicle, T = botTarget(B);
    if (!T || v.damage >= 1) return { ...NEUTRAL_CMD, hb: true };
    let tx = T.x + (T.vx || 0) * .35, ty = T.y + (T.vy || 0) * .35;
    const dT = Math.hypot(T.x - v.x, T.y - v.y);
    // by road until close: police all the way to the kerb (a big downtown block would otherwise
    // stand between them and a suspect one street over), a pursuit until it can chase directly
    if ((B.mode === 'pursuit' && dT > 650) || (B.mode === 'police' && dT > 260)) {
      B.pathT -= dt;
      if (B.pathT <= 0 || !B.path.length) {
        B.pathT = 1.6;
        const a = nearestRoadSample(v.x, v.y, 600), b = nearestRoadSample(T.x, T.y, 600), route = a && b ? findRoute(a.ri, a.s, b.ri, b.s) : null;
        B.path = route ? W.routePoints(route, 60) : []; B.pi = 0;
      }
      while (B.pi < B.path.length - 1 && Math.hypot(B.path[B.pi].x - v.x, B.path[B.pi].y - v.y) < 150) B.pi++;
      if (B.path.length) { tx = B.path[B.pi].x; ty = B.path[B.pi].y; }
    }
    const err = angleWrap(Math.atan2(ty - v.y, tx - v.x) - v.a);
    let f = Math.abs(err) < 1.4 ? 1 : .35, s = clamp(err * 2.3, -1, 1), hb = Math.abs(err) > 1.05 && Math.abs(v.speed) > 160;
    if ((B.mode === 'pursuit' || B.mode === 'police') && dT < 120) f = .55;
    // police pull up beside a stopped or on-foot suspect instead of ploughing through
    if (B.mode === 'police' && dT < 240) {
      const P = players.get(B.chase), slow = P && (!P.vehicle || Math.abs(P.vehicle.speed) < 45);
      if (slow) { if (dT < 75) { f = 0; hb = true; } else { f = Math.abs(v.speed) > 90 ? -.4 : .35; } }
    }
    if (Math.abs(v.speed) < 14 && f > .3) { B.stuckT += dt; if (B.stuckT > 1.1) { B.revT = 1.1; B.stuckT = 0; } } else B.stuckT = Math.max(0, B.stuckT - dt);
    if (B.revT > 0) { B.revT -= dt; f = -1; s = -Math.sign(err) || 1; hb = false; }
    return { f, s, h: v.a, run: false, hb, dn: false };
  }
  function updateBots(dt) {
    for (const B of bots.slice()) {
      if (B.mode === 'police') {
        const P = players.get(B.chase); B.life += dt;
        if (!P || !P.wanted.level) { B.idle = (B.idle || 0) + dt; if (B.idle > 6 && farFromPlayers(B.vehicle.x, B.vehicle.y, 900) || B.idle > 40) { removeBot(B); continue; } }
        else B.idle = 0;
        if (B.vehicle.damage >= 1.4) { B.idle = 99; }
      } else if (!acts.has(B.act)) { removeBot(B); continue; }
      stepPlayer(B, botCmd(B, dt), dt, botHooks);
    }
  }


  // ---------------------------------------------------------------- wanted level & police
  // Heat → stars. Crimes need a witness: a pedestrian nearby, or a police unit that can see you.
  const STAR_HEAT = [0, 20, 60, 120, 200, 300], COPS_FOR = [0, 2, 3, 4, 5, 6], MAX_COPS = 12;
  const starsFor = h => { let l = 0; for (let i = 1; i < STAR_HEAT.length; i++) if (h >= STAR_HEAT[i]) l = i; return l; };
  const copsOf = P => bots.filter(b => b.mode === 'police' && b.chase === P.id);
  function canSee(v, q, range) {
    const dx = q.x - v.x, dy = q.y - v.y, d = Math.hypot(dx, dy); if (d > range) return false;
    for (let i = 1; i < 7; i++) { const t = i / 7; if (hitBuilding(v.x + dx * t, v.y + dy * t, 3, 3)) return false; }
    return true;
  }
  function copSees(P) {
    const q = posOf(P), range = 650 + P.wanted.level * 90;
    return bots.some(b => b.mode === 'police' && !b.vehicle.towed && canSee(b.vehicle, q, range)) ||
      roadblocks.some(B => B.cars.some(v => !v.driver && canSee(v, q, range * .8))) ||
      helis.some(h => h.owner === P.id && h.seen);
  }
  // ---------------------------------------------------------------- roadblocks (★★★★+)
  const roadblocks = [];
  function placeRoadblock(P) {
    const v = P.vehicle; if (!v || W.AIR.has(v.type)) return false;
    const sp = Math.hypot(v.vx, v.vy), h = sp > 30 ? Math.atan2(v.vy, v.vx) : v.a, d = clamp(650 + sp * 1.6, 650, 1400);
    const ns = nearestRoadSample(v.x + Math.cos(h) * d, v.y + Math.sin(h) * d, 320); if (!ns) return false;
    const r = roadPaths[ns.ri]; if (r.len < 160) return false;
    const s0 = clamp(ns.s, 60, r.len - 60);
    if (r.junctions.some(j => Math.abs(j.s - s0) < (roadPaths[j.to]?.half || 30) + 45)) return false;
    const p = sampleRoad(r, s0), a = Math.atan2(p.ty, p.tx);
    for (const Q of players.values()) { const z = posOf(Q); if (Math.hypot(z.x - p.x, z.y - p.y) < 520) return false; }
    if (roadblocks.some(B => Math.hypot(B.x - p.x, B.y - p.y) < 600)) return false;
    // cars parked nose-to-tail across the carriageway, angled, with a gap you might just squeeze through
    const L = TYPES.compact.length, n = Math.max(2, Math.ceil(r.width / (L * .95))), span = r.width - 6, cars = [];
    for (let i = 0; i < n; i++) {
      if (n >= 3 && i === Math.floor(rnd() * n) && rnd() < .5) continue;
      const lat = -span / 2 + span * (i + .5) / n, ang = a + Math.PI / 2 + (i % 2 ? .35 : -.35);
      const c = spawnVehicle(i % 3 === 2 ? 'van' : 'compact', p.x - p.ty * lat, p.y + p.tx * lat, ang, '#1d2a44', { police: true, pursuit: true, roadblock: true });
      initVehicleZ(c); cars.push(c);
    }
    roadblocks.push({ owner: P.id, x: p.x, y: p.y, cars, t: elapsed });
    emit(P.id, { t: 'fx', k: 'roadblock', x: p.x, y: p.y });
    return true;
  }
  function updateRoadblocks(dt) {
    for (const P of players.values()) {
      const w = P.wanted; if (w.level < 4 || !P.vehicle) continue;
      w.rbT = (w.rbT ?? 4) - dt;
      if (w.rbT <= 0) w.rbT = roadblocks.filter(B => B.owner === P.id).length < 2 && placeRoadblock(P) ? 24 : 3;
    }
    for (let i = roadblocks.length - 1; i >= 0; i--) {
      const B = roadblocks[i], P = players.get(B.owner);
      for (let k = B.cars.length - 1; k >= 0; k--) { const c = B.cars[k]; if (c.driver || !vehicles.includes(c)) { c.roadblock = false; B.cars.splice(k, 1); } }   // stolen!
      const stale = !P || P.wanted.level < 3 || elapsed - B.t > 90;
      if ((stale && farFromPlayers(B.x, B.y, 900)) || !B.cars.length) { for (const c of B.cars) dropVehicle(c); roadblocks.splice(i, 1); }
    }
  }
  // ---------------------------------------------------------------- police helicopter (★★★★★)
  // One per five-star suspect. It flies above the rooftops, keeps a searchlight on you
  // (or sweeps it around your last sighting) and counts as a police unit whenever the
  // beam is on you. It can't bust you; break the beam, outrun it or hide under a roof.
  const helis = []; let heliSeq = 1;
  const HELI_SPEED = 300, SPOT_SPEED = 360, SPOT_SEE = 105, SPOT_REACH = 520;
  function heliCruise(x, y) { const b = W.roofAt(x, y); return Math.max(W.groundZ(x, y) + 230, b ? b.top + 120 : 0); }
  function heliSeesPlayer(h, P) {
    const q = posOf(P); if (Math.hypot(q.x - h.sx, q.y - h.sy) > SPOT_SEE) return false;
    const b = W.roofAt(q.x, q.y), qz = q.z ?? W.groundZ(q.x, q.y);
    return !(b && b.top > qz + 14);     // under a roof (a parking deck's lower levels)
  }
  function spawnHeli(P) {
    const q = posOf(P), a = rnd() * Math.PI * 2, x = q.x + Math.cos(a) * 1900, y = q.y + Math.sin(a) * 1900;
    const h = { id: heliSeq++, owner: P.id, x, y, z: heliCruise(x, y), a: a + Math.PI, vx: 0, vy: 0, sx: x, sy: y, seen: false, orb: rnd() * 6.28, t: 0, lose: 0, leaving: false, exitA: a };
    helis.push(h);
    emit(P.id, { t: 'fx', k: 'heli' });
    return h;
  }
  function updateHelis(dt) {
    for (const P of players.values()) if (P.wanted.level >= 5 && !helis.some(h => h.owner === P.id && !h.leaving)) spawnHeli(P);
    for (let i = helis.length - 1; i >= 0; i--) {
      const h = helis[i], P = players.get(h.owner); h.t += dt;
      if (!P || P.wanted.level < 5) { h.lose += dt; if (h.lose > 8) h.leaving = true; } else h.lose = 0;
      let tx, ty, sx = h.sx, sy = h.sy;
      if (h.leaving || !P) {
        h.seen = false; tx = h.x + Math.cos(h.exitA) * 3000; ty = h.y + Math.sin(h.exitA) * 3000;
        if (farFromPlayers(h.x, h.y, 3400)) { helis.splice(i, 1); continue; }
      } else {
        const q = posOf(P), w = P.wanted;
        h.seen = heliSeesPlayer(h, P);
        const tracking = h.seen || w.seen, focus = tracking ? q : (w.lastSeen || q), lead = tracking ? .8 : 0;
        h.orb += dt * .22;
        tx = focus.x + (q.vx || 0) * lead + Math.cos(h.orb) * 170; ty = focus.y + (q.vy || 0) * lead + Math.sin(h.orb) * 170;
        if (tracking) { sx = q.x; sy = q.y; }
        else { const sw = h.t * .85, r = 150 + 110 * Math.sin(h.t * .31); sx = focus.x + Math.cos(sw) * r; sy = focus.y + Math.sin(sw) * r; }
      }
      // fly: steer toward the station point, easing in on arrival
      const dx = tx - h.x, dy = ty - h.y, d = Math.hypot(dx, dy) || 1, want = Math.min(HELI_SPEED, d * 1.1);
      const k = Math.min(1, dt * 1.1); h.vx += (dx / d * want - h.vx) * k; h.vy += (dy / d * want - h.vy) * k;
      h.x += h.vx * dt; h.y += h.vy * dt;
      const sp = Math.hypot(h.vx, h.vy), face = sp > 45 ? Math.atan2(h.vy, h.vx) : Math.atan2(h.sy - h.y, h.sx - h.x);
      h.a += angleWrap(face - h.a) * Math.min(1, dt * 1.6);
      const cz = heliCruise(h.x + h.vx * 1.5, h.y + h.vy * 1.5); h.z += clamp(cz - h.z, -60 * dt, 90 * dt);
      // the beam slews toward its aim point and only reaches so far from the aircraft
      let ex = sx - h.sx, ey = sy - h.sy; const ed = Math.hypot(ex, ey), mv = SPOT_SPEED * dt;
      if (ed > mv) { ex *= mv / ed; ey *= mv / ed; }
      h.sx += ex; h.sy += ey;
      const rx = h.sx - h.x, ry = h.sy - h.y, rd = Math.hypot(rx, ry);
      if (rd > SPOT_REACH) { h.sx = h.x + rx * SPOT_REACH / rd; h.sy = h.y + ry * SPOT_REACH / rd; }
    }
  }
  const heliList = () => helis.map(h => ({ i: h.id, x: Math.round(h.x), y: Math.round(h.y), z: Math.round(h.z), a: +h.a.toFixed(3), vx: Math.round(h.vx), vy: Math.round(h.vy), sx: Math.round(h.sx), sy: Math.round(h.sy), s: h.seen ? 1 : 0, o: h.owner }));
  function pedWitness(q) { for (const p of peds) if (!p.hidden && !(p.down > 0) && Math.abs(p.x - q.x) < 380 && Math.abs(p.y - q.y) < 380) return true; return false; }
  // reported: someone calls it in whether or not a cop or passer-by saw it (a shop alarm, a dealer)
  function crime(P, heat, needCop, what, reported = false) {
    if (campaignMode || !P || P.isBot || (P.act && P.act.kind === 'derby')) return;
    const q = posOf(P), seenByCop = copSees(P);
    if (!reported && !seenByCop && (needCop || !pedWitness(q))) return;
    const w = P.wanted, before = w.level;
    w.heat = Math.min(360, w.heat + heat); w.level = Math.max(w.level, starsFor(w.heat)); w.lastSeen = { x: q.x, y: q.y }; w.unseen = 0; w.crimeT = elapsed;
    if (w.level > before) { emit(P.id, { t: 'fx', k: 'wanted', level: w.level, what }); if (before === 0) toast(P, `${what || 'Crime'} — the police are on their way.`); }
  }
  function spawnPolice(P) {
    const q = posOf(P), w = P.wanted;
    const spot = roadSpotNear(q.x, q.y, 1100, 2300, 120); if (!spot) return;
    const { r, p } = spot, lat = r.width * .2;
    if (players.size && [...players.values()].some(Q => { const z = posOf(Q); return Math.hypot(z.x - p.x, z.y - p.y) < 500; })) return;
    const B = spawnBot('police', null, p.x - p.ty * lat, p.y + p.tx * lat, Math.atan2(p.ty, p.tx), w.level >= 3 && rnd() < .5 ? 'sport' : 'compact', '#1d2a44');
    B.chase = P.id; B.vehicle.police = true; B.life = 0;
  }
  function busted(P) {
    const w = P.wanted, fine = Math.min(P.cash, Math.max(100, Math.round(P.cash * .1)));
    P.cash -= fine; P.dirty = true;
    if (P.vehicle) { P.vehicle.driver = null; P.vehicle.occupied = false; P.lastVehicle = P.vehicle; P.vehicle = null; }
    P.inside = null;
    if (P.tow) cancelTow(P, null);
    const civic = W.nearestCivic(P.x, P.y), ns = civic ? nearestRoadSample(civic.x + civic.w / 2, civic.y + civic.h / 2, 1500) : nearestRoadSample(P.x, P.y, 800);
    if (ns) { const r = roadPaths[ns.ri], p = sampleRoad(r, ns.s); const h = W.halfAt(r, ns.s) + 14; P.x = p.x - p.ty * h; P.y = p.y + p.tx * h; }
    P.vx = P.vy = 0; hop(P);
    Object.assign(w, { heat: 0, level: 0, unseen: 0, seen: false, lastSeen: null, bustT: 0 });
    emit(P.id, { t: 'fx', k: 'busted', fine });
    toast(P, `BUSTED. The fine was $${fine}. You're released outside City Hall.`);
  }
  function updateWanted(P, dt) {
    if (campaignMode) return;
    const w = P.wanted; if (!w.level && w.heat <= 0) return;
    const q = posOf(P), cops = copsOf(P);
    w.spawnT -= dt;
    if (cops.length < COPS_FOR[w.level] && w.spawnT <= 0 && bots.filter(b => b.mode === 'police').length < MAX_COPS) { spawnPolice(P); w.spawnT = 1.6; }
    // inside a building: they can't see you, but a unit near the door is waiting you out (the clock stops)
    w.seen = !P.inside && copSees(P);
    if (w.seen) { w.lastSeen = { x: q.x, y: q.y }; w.unseen = 0; }
    else if (P.inside && cops.some(b => Math.hypot(b.vehicle.x - q.x, b.vehicle.y - q.y) < 600)) { /* staked out */ }
    else {
      // the escape clock runs at half speed until a unit has reached the search area
      const searching = w.lastSeen && cops.some(b => Math.hypot(b.vehicle.x - w.lastSeen.x, b.vehicle.y - w.lastSeen.y) < 900);
      w.unseen += dt * (searching ? 1 : .5);
    }
    const need = 8 + w.level * 3.5;
    if (w.level && w.unseen > need) {
      w.level--; w.heat = w.level ? STAR_HEAT[w.level] + 4 : 0; w.unseen = 0;
      emit(P.id, { t: 'fx', k: 'wanted', level: w.level });
      toast(P, w.level ? `Lost them for now — ${'★'.repeat(w.level)} still out looking.` : 'You lost the cops.');
    }
    // busted: boxed in and stopped, or caught on foot
    let close = false;
    const units = cops.map(b => b.vehicle); for (const B of roadblocks) for (const c of B.cars) if (Math.abs(c.x - q.x) < 120 && Math.abs(c.y - q.y) < 120) units.push(c);
    for (const cv of units) {
      const d = Math.hypot(cv.x - q.x, cv.y - q.y);
      if (P.inside) { if (d < 260 && Math.abs(cv.speed) < 30) { close = true; break; } continue; }   // pulled up at the door: they come in for you
      if (Math.abs(vehicleFloorZ(cv) - (P.vehicle ? vehicleFloorZ(P.vehicle) : footZ(P))) > 40) continue;   // a roof above (or below) them
      if (P.vehicle ? d < TYPES[cv.type].length / 2 + TYPES[P.vehicle.type].length / 2 + 16 && Math.abs(P.vehicle.speed) < 25 : d < 85 && Math.abs(cv.speed) < 40) { close = true; break; }
    }
    w.bustT = close ? w.bustT + dt * (P.vehicle ? 1 : P.inside ? .65 : 1.5) : Math.max(0, w.bustT - dt * 2);
    if (w.bustT > 2.6) busted(P);
  }
  // Running a red light where a cop can see it.
  function checkRedLights(P, dt) {
    const v = P.vehicle, w = P.wanted; if (!v || W.AIR.has(v.type) || Math.abs(v.speed) < 60) return;
    w.redT -= dt; if (w.redT > 0) return;
    for (const S of SIGNALS) {
      const dx = v.x - S.x, dy = v.y - S.y; if (dx * dx + dy * dy > 40 * 40) continue;
      const r0 = roadPaths[S.roads[0]], p0 = sampleRoad(r0, S.s[0]), along0 = Math.abs(Math.cos(v.a) * p0.tx + Math.sin(v.a) * p0.ty);
      const axis = along0 > .7 ? 0 : 1;
      if (signalState(S, elapsed, axis) === 0) { w.redT = 4; crime(P, 10, true, 'Ran a red light'); }
      return;
    }
  }
  // Vehicles knock pedestrians down (and witnesses remember who did it).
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
        const P = players.get(v.driver); if (P) crime(P, 35, false, 'Hit a pedestrian');
      }
    }
  }

  // ---------------------------------------------------------------- activities
  function actFor(kind) { for (const a of acts.values()) if (a.kind === kind && a.phase !== 'done') return a; return null; }
  function leaveAct(P, silent) {
    const a = P.act; if (!a) return;
    P.act = null; P.frozen = false;
    if (a.members) a.members.delete(P.id);
    if (a.kind === 'getaway') { a.chasers?.delete(P.id); if (a.runner === P.id && a.phase !== 'done') finishGetaway(a, false, `${P.name} abandoned the getaway.`); }
    if (a.kind === 'derby' && P.vehicle) P.vehicle.derby = false;
    if (!silent) toast(P, 'You left the activity.');
  }
  function memberVehicle(id) { const P = players.get(id); return P && P.vehicle ? P.vehicle : null; }
  function startActivity(id, a) {
    const P = players.get(id); if (!P) return;
    const kind = a.kind;
    if (kind === 'leave') { if (P.taxi) endTaxi(P, 'TAXI · Off duty.'); else leaveAct(P); return; }
    if (campaignMode) return toast(P, 'The city is in crisis. Campaign objectives and infrastructure access have replaced recreational activities.');
    if (P.inside) { toast(P, 'Step outside first.'); return; }
    if (kind === 'taxi') { if (P.taxi) endTaxi(P, 'TAXI · Off duty.'); else startTaxi(P); return; }
    if (P.act && P.act.phase !== 'done') return toast(P, 'You are already in an activity — choose LEAVE first.');
    if (P.taxi) endTaxi(P, null);
    const v = P.vehicle, roadVeh = v && ROAD_TYPES.has(v.type);
    if (kind === 'race') {
      if (!roadVeh) return toast(P, 'Races need a road vehicle.');
      let best = null, bd = 700; for (const r of RACES) { const d = Math.hypot(r.x - v.x, r.y - v.y); if (d < bd) { bd = d; best = r; } }
      const open = [...acts.values()].find(x => x.kind === 'race' && x.phase === 'lobby' && (!best || x.race === best.id) && Math.hypot(x.x - v.x, x.y - v.y) < 1100);
      if (open) { joinRace(open, P); return; }
      if (!best) return toast(P, 'Drive to a checkered flag (shown on your radar) to start a race.');
      if ([...acts.values()].some(x => x.kind === 'race' && x.race === best.id && x.phase !== 'done')) return toast(P, `${best.name} is already running.`);
      const act = { id: nextActId++, kind: 'race', race: best.id, name: best.name, x: best.x, y: best.y, host: P.id, phase: 'lobby', t: offline || players.size === 1 ? 3 : 15, members: new Map(), results: [] };
      acts.set(act.id, act); joinRace(act, P);
      if (!offline) notice(`🏁 ${P.name} opened ${best.name} — drive to the flag and press J to join (${act.t}s).`);
      return;
    }
    if (kind === 'getaway') {
      const open = actFor('getaway');
      if (open) {
        if (!roadVeh) return toast(P, 'Get a car to join the chase.');
        open.chasers.add(P.id); P.act = open; toast(P, `GETAWAY · You’re a pursuer. Catch ${players.get(open.runner)?.name || 'the runner'}!`); chime(P); return;
      }
      if (!roadVeh) return toast(P, 'A getaway needs a road vehicle.');
      const act = { id: nextActId++, kind: 'getaway', runner: P.id, phase: 'running', t: 150, heat: 0, farT: 0, chasers: new Set(), x: v.x, y: v.y };
      acts.set(act.id, act); P.act = act;
      for (let i = 0; i < 3; i++) {
        const spot = roadSpotNear(v.x, v.y, 1100 + i * 250, 2300 + i * 250); if (!spot) continue;
        const { r, p } = spot, lat = r.width * .2;
        spawnBot('pursuit', act.id, p.x - p.ty * lat, p.y + p.tx * lat, Math.atan2(p.ty, p.tx), i === 0 ? 'sport' : 'compact', '#1d2a44');
      }
      toast(P, 'GETAWAY · Interceptors are coming. Survive 2:30 or lose them!'); chime(P);
      if (!offline) notice(`🚨 ${P.name} is on the run! Press J → GETAWAY to join the pursuit.`);
      return;
    }
    if (kind === 'derby') {
      const open = actFor('derby');
      if (open && open.phase === 'lobby') { open.members.set(P.id, { out: 0, alive: true }); P.act = open; toast(P, 'DERBY · You’re in. Get your car into the yard!'); return; }
      if (open) return toast(P, 'A derby is already running in the yard.');
      const here = posOf(P), yard = W.nearestYard(here.x, here.y);
      if (!yard || Math.hypot(yard.x + yard.w / 2 - here.x, yard.y + yard.h / 2 - here.y) > 9000) return toast(P, 'No scrap yard near here — derbies run in a city’s industrial yard.');
      const act = { id: nextActId++, kind: 'derby', phase: 'lobby', t: offline || players.size === 1 ? 6 : 20, members: new Map(), x: yard.x + yard.w / 2, y: yard.y + yard.h / 2, yard: { x: yard.x, y: yard.y, w: yard.w, h: yard.h } };
      act.members.set(P.id, { out: 0, alive: true }); acts.set(act.id, act); P.act = act;
      toast(P, `DERBY · Drive into the ${W.districtFor(act.x, act.y).name} yard (marked on radar). Starts in ${act.t}s.`); chime(P);
      if (!offline) notice(`💥 ${P.name} called a demolition derby at the yard! Press J → DERBY to join.`);
      return;
    }
  }
  function joinRace(act, P) {
    if (act.phase !== 'lobby') return toast(P, 'That race has already started.');
    if (!P.vehicle || !ROAD_TYPES.has(P.vehicle.type)) return toast(P, 'Races need a road vehicle.');
    if (act.members.size >= 8) return toast(P, 'The grid is full.');
    act.members.set(P.id, { cp: 0, done: false, time: 0 }); P.act = act;
    toast(P, `🏁 ${act.name} · ${act.members.size} on the grid · starts in ${Math.ceil(act.t)}s`); chime(P);
  }
  function gridRace(act) {
    const R = W.raceOf(act.race); if (!R) { act.phase = 'done'; return; } let k = 0;
    for (const id of act.members.keys()) {
      const P = players.get(id), v = P?.vehicle; if (!v) { act.members.delete(id); continue; }
      const row = Math.floor(k / 2), col = k % 2 ? 1 : -1, back = 40 + row * 70, ca = Math.cos(R.a), sa = Math.sin(R.a), side = col * 22;
      Object.assign(v, { x: R.x - ca * back - sa * side, y: R.y - sa * back + ca * side, a: R.a, speed: 0, vx: 0, vy: 0, z: undefined, air: false, steer: 0, throttle: 0 });
      initVehicleZ(v); P.x = v.x; P.y = v.y; P.frozen = true; hop(P); k++;
    }
  }
  function updateRace(act, dt) {
    const R = W.raceOf(act.race); if (!R) { for (const id of act.members.keys()) { const P = players.get(id); if (P) { P.act = null; P.frozen = false; } } act.phase = 'done'; return; }
    act.t -= dt;
    if (act.phase === 'lobby') {
      if (!act.members.size) { act.phase = 'done'; act.t = 0; return; }
      if (act.t <= 0) { act.phase = 'countdown'; act.t = 3; gridRace(act); for (const id of act.members.keys()) emit(id, { t: 'fx', k: 'countdown' }); }
    } else if (act.phase === 'countdown') {
      if (act.t <= 0) {
        act.phase = 'running'; act.t = 300; act.start = elapsed;
        for (const id of act.members.keys()) { const P = players.get(id); if (P) { P.frozen = false; emit(id, { t: 'fx', k: 'go' }); } }
      }
    } else if (act.phase === 'running') {
      let left = 0;
      for (const [id, m] of act.members) {
        if (m.done) continue;
        const P = players.get(id), v = P?.vehicle; if (!P) { act.members.delete(id); continue; }
        left++;
        if (!v) continue;
        const cp = R.checkpoints[m.cp];
        if (Math.hypot(cp.x - v.x, cp.y - v.y) < 230) {
          m.cp++;
          if (m.cp >= R.checkpoints.length) {
            m.done = true; m.time = elapsed - act.start; left--; P.lastFinish = { race: R.id, time: m.time };
            const place = act.results.length; act.results.push({ id, name: P.name, time: m.time });
            const reward = act.members.size > 1 ? (RACE_REWARD[place] || 100) : 250;
            P.cash += reward; P.stats.races++; P.dirty = true;
            emit(id, { t: 'fx', k: 'finish', place: place + 1, time: m.time });
            toast(P, `🏁 ${ordinal(place + 1)} · ${fmtTime(m.time)} · +$${reward}`); chime(P);
            submitScore(P, `race:${R.id}`, +m.time.toFixed(2), 'min', R.name, fmtTime(m.time));
          } else { emit(id, { t: 'fx', k: 'checkpoint', n: m.cp, of: R.checkpoints.length }); }
        }
      }
      if (left <= 0 || act.t <= 0) {
        act.phase = 'done'; act.t = 8;
        const text = act.results.map((r, i) => `${i + 1}. ${r.name} ${fmtTime(r.time)}`).join('  ') || 'Nobody finished.';
        for (const id of act.members.keys()) { const P = players.get(id); if (P) toast(P, `🏁 ${act.name} · ${text}`); }
      }
    } else if (act.phase === 'done' && act.t <= 0) closeAct(act);
  }
  function finishGetaway(act, escaped, text) {
    act.phase = 'done'; act.t = 5;
    const R = players.get(act.runner);
    if (R) {
      if (escaped) { R.cash += 800; R.stats.escapes++; R.dirty = true; emit(R.id, { t: 'fx', k: 'finish', place: 1 }); chime(R); }
      else chime(R, false);
      toast(R, text);
    }
    for (const id of act.chasers) { const C = players.get(id); if (!C) continue; if (!escaped) { C.cash += 300; C.dirty = true; } toast(C, text); }
  }
  function updateGetaway(act, dt) {
    act.t -= dt;
    if (act.phase === 'done') { if (act.t <= 0) closeAct(act); return; }
    const R = players.get(act.runner); if (!R) { finishGetaway(act, false, 'The runner vanished.'); return; }
    const rv = posOf(R), rs = R.vehicle ? Math.abs(R.vehicle.speed) : 0;
    const chasers = bots.filter(b => b.act === act.id).map(b => b.vehicle);
    for (const id of act.chasers) { const v = memberVehicle(id); if (v) chasers.push(v); }
    let nearest = Infinity; for (const c of chasers) nearest = Math.min(nearest, Math.hypot(c.x - rv.x, c.y - rv.y));
    if (nearest < 120) act.heat = Math.min(1, act.heat + dt * (rs < 90 ? .42 : .14));
    else if (nearest > 320) act.heat = Math.max(0, act.heat - dt * .18);
    act.farT = nearest > 3000 ? act.farT + dt : 0;
    act.x = rv.x; act.y = rv.y;
    if (act.heat >= 1) finishGetaway(act, false, `🚨 BUSTED · ${R.name} was caught.`);
    else if (act.t <= 0) finishGetaway(act, true, `GETAWAY · ${R.name} got away clean! +$800`);
    else if (act.farT > 10) finishGetaway(act, true, `GETAWAY · ${R.name} lost the tail! +$800`);
  }
  function updateDerby(act, dt) {
    act.t -= dt;
    if (act.phase === 'lobby') {
      if (act.t > 0) return;
      for (const [id] of act.members) { const v = memberVehicle(id); if (!v || !inRect(v.x, v.y, act.yard, 40)) { const P = players.get(id); if (P) { P.act = null; toast(P, 'DERBY · You weren’t in the yard — you’re out.'); } act.members.delete(id); } }
      if (!act.members.size) { act.phase = 'done'; act.t = 0; return; }
      const need = Math.max(0, 4 - act.members.size);
      for (let i = 0; i < need; i++) {
        const x = act.yard.x + 180 + rnd() * (act.yard.w - 360), y = act.yard.y + 180 + rnd() * (act.yard.h - 360);
        const B = spawnBot('ram', act.id, x, y, rnd() * 6.28, ['pickup', 'compact', 'van'][i % 3], ['#8a4b5c', '#d3b66e', '#5c8490'][i % 3]);
        B.vehicle.derby = true;
      }
      for (const [id] of act.members) { const v = memberVehicle(id); if (v) { v.derby = true; v.damage = Math.min(v.damage, .2); } }
      act.phase = 'running'; act.t = 120;
      for (const [id] of act.members) { emit(id, { t: 'fx', k: 'go' }); const P = players.get(id); if (P) toast(P, 'DERBY · Last car running wins. Stay in the yard!'); }
      return;
    }
    if (act.phase === 'running') {
      const alive = [];
      for (const [id, m] of act.members) {
        if (!m.alive) continue;
        const P = players.get(id), v = memberVehicle(id);
        if (!P || !v || v.damage >= 1) { m.alive = false; if (P) { toast(P, 'DERBY · Wrecked! You’re out.'); P.act = null; if (v) v.derby = false; } continue; }
        m.out = inRect(v.x, v.y, act.yard, 30) ? 0 : m.out + dt;
        if (m.out > 5) { m.alive = false; P.act = null; v.derby = false; toast(P, 'DERBY · You left the yard — disqualified.'); continue; }
        alive.push({ id, v, P });
      }
      const botAlive = bots.filter(b => b.act === act.id && b.vehicle.damage < 1);
      for (const b of bots) if (b.act === act.id && b.vehicle.damage >= 1) b.vehicle.derby = false;
      const total = alive.length + botAlive.length;
      act.alive = total;
      if (total <= 1 || act.t <= 0 || !alive.length) {
        const ranked = alive.sort((a, b) => a.v.damage - b.v.damage);
        const winner = total <= 1 ? (alive[0] || null) : (botAlive.length && (!ranked[0] || botAlive.some(b => b.vehicle.damage < ranked[0].v.damage)) ? null : ranked[0]);
        act.phase = 'done'; act.t = 5;
        for (const [id] of act.members) {
          const P = players.get(id); if (!P) continue;
          if (winner && winner.id === id) { P.cash += 500; P.stats.derbies++; P.dirty = true; emit(id, { t: 'fx', k: 'finish', place: 1 }); toast(P, 'DERBY · LAST ONE STANDING! +$500'); chime(P); }
          else toast(P, winner ? `DERBY · ${winner.P.name} wins the derby.` : 'DERBY · The machines win this one.');
          P.act = null; if (P.vehicle) P.vehicle.derby = false;
        }
      }
      return;
    }
    if (act.phase === 'done' && act.t <= 0) closeAct(act);
  }
  function closeAct(act) {
    acts.delete(act.id);
    for (const P of players.values()) if (P.act === act) { P.act = null; P.frozen = false; }
    for (const B of bots.slice()) if (B.act === act.id) removeBot(B);
    for (const v of vehicles) if (v.derby) v.derby = false;
  }
  function updateActivities(dt) {
    for (const act of [...acts.values()]) {
      if (act.kind === 'race') updateRace(act, dt);
      else if (act.kind === 'getaway') updateGetaway(act, dt);
      else if (act.kind === 'derby') updateDerby(act, dt);
    }
  }
  const fmtTime = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
  const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');

  // ---------------------------------------------------------------- social
  function chat(id, text) {
    const P = players.get(id); if (!P || elapsed < P.chatT) return;
    const clean = String(text ?? '').replace(/[<>\u0000-\u001f\u007f]/g, '').trim().slice(0, 120); if (!clean) return;
    P.chatT = elapsed + .8;
    broadcast({ t: 'chat', from: P.id, name: P.name, color: P.color, text: clean });
  }
  function emote(id, e) {
    const P = players.get(id); if (!P || elapsed < P.chatT) return;
    P.chatT = elapsed + .6; broadcast({ t: 'emote', from: P.id, e: clamp(e | 0, 0, EMOTES.length - 1) });
  }
  function ping(id, x, y) {
    const P = players.get(id); if (!P || elapsed < P.pingT || !Number.isFinite(+x) || !Number.isFinite(+y)) return;
    P.pingT = elapsed + 1.5;
    broadcast({ t: 'ping', from: P.id, name: P.name, color: P.color, x: clamp(+x || 0, -LIM, LIM), y: clamp(+y || 0, -LIM, LIM), label: W.districtAt(+x || 0, +y || 0) });
  }
  function voteHour(id) {
    const P = players.get(id); if (!P) return;
    if (offline || players.size <= 1) { clock += 60; emit(P.id, { t: 'toast', text: 'Time skipped one hour.' }); return; }
    if (elapsed < voteCooldown) return toast(P, `The clock was just changed — wait ${Math.ceil(voteCooldown - elapsed)} s.`);
    if (!vote) { vote = { yes: new Set([id]), t: 20, by: P.name }; notice(`🕐 ${P.name} wants to skip an hour — press T to agree.`); }
    else vote.yes.add(id);
    checkVote();
  }
  function checkVote() {
    if (!vote) return;
    const need = Math.ceil(players.size / 2);
    if (vote.yes.size >= need) { clock += 60; vote = null; voteCooldown = elapsed + 60; notice('🕐 The city clock jumps forward an hour.'); }
  }

  // ---------------------------------------------------------------- tick
  let weather = weatherAt(W.seedNumber(), 0), weatherFix = null;
  const currentWeather = () => weatherFix ? fixedWeather(weatherFix) : weatherAt(W.seedNumber(), elapsed);
  let tiltTick = 0;
  function tick(dt) {
    elapsed += dt; clock += dt * CLOCK_RATE;
    weather = currentWeather(); setWetness(weather.wet);
    if (vote) { vote.t -= dt; if (vote.t <= 0) { vote = null; notice('🕐 Not enough votes — the clock stays put.'); } }
    for (const P of players.values()) { processPlayer(P, dt); if (P.rail) updateRail(P); }
    updateBots(dt);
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
    updateRoadblocks(dt); updateHelis(dt);
    for (const P of players.values()) { updateTow(P, dt); updateMechanics(P, dt); updatePlaces(P, dt); updateJob(P, dt); updateTaxi(P, dt); checkRedLights(P, dt); updateWanted(P, dt); }
    updateActivities(dt);
    respawnT -= dt; if (respawnT <= 0) { respawnT = 2; replenishTraffic(); respawnProps(); }
    popT -= dt; if (popT <= 0) { popT = .5; populate(); }
    if (opts.stream) streamStats = W.streamWorld(players.size ? [...players.values()].map(posOf) : [W.SPAWN], { load: STREAM_LOAD, keep: STREAM_KEEP, budget: opts.streamBudget || 4 });
  }

  // ---------------------------------------------------------------- views
  function statusFor(id) {
    const P = players.get(id); if (!P) return null;
    const v = P.vehicle, m = v && !W.AIR.has(v.type) ? mechanicFor(v) : null, tow = P.tow, act = P.act, tx = P.taxi;
    const st = { cash: P.cash, stats: P.stats, riding: P.riding, frozen: P.frozen, garage: P.garage, owned: P.ownedCarId, vid: v ? v.id : null };
    if (campaignMode) st.campaign = campaignStatus();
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
    if (!campaignMode && P.job.state === 'active') st.job = { x: P.job.target.x, y: P.job.target.y, district: P.job.district, time: Math.max(0, Math.ceil(P.job.time)), reward: P.job.reward, kind: P.job.kind || 'courier' };
    if (v && v.sale && v.owner !== P.id) st.sale = { price: v.sale, label: TYPES[v.type].label };
    if (tow) st.tow = { phase: tow.phase, truck: tow.truck.id, car: tow.car.id, mech: tow.mech ? tow.mech.name : null, mx: tow.mech?.cx, my: tow.mech?.cy };
    if (m && (!campaignMode || powerState.services.workshop !== 'offline')) st.mech = { name: m.name, cost: v.damage >= .02 || (v.body || 0) >= .05 ? repairCost(v) : 0, price: TYPE_PRICE[v.type] || 0, owned: v.owner === P.id, wheel: v.wheel | 0, canGarage: ROAD_TYPES.has(v.type) };
    if (tx) { const p = pedById.get(tx.pedId); st.taxi = { phase: tx.phase, t: Math.max(0, Math.ceil(tx.t)), fare: tx.fare || 0, x: tx.phase === 'ride' ? tx.dest.x : p?.x, y: tx.phase === 'ride' ? tx.dest.y : p?.y, district: tx.district || '' }; }
    if (act) {
      const a = { id: act.id, kind: act.kind, phase: act.phase, t: Math.max(0, Math.ceil(act.t)), name: act.name || '' };
      if (act.kind === 'race') {
        const R = W.raceOf(act.race), mm = act.members.get(P.id);
        Object.assign(a, { race: act.race, cp: mm ? mm.cp : 0, of: R.checkpoints.length, n: act.members.size, elapsed: act.start ? +(elapsed - act.start).toFixed(2) : 0, done: !!mm?.done, best: records.get(`race:${R.id}`) || null });
      } else if (act.kind === 'getaway') Object.assign(a, { role: act.runner === P.id ? 'runner' : 'chaser', heat: +act.heat.toFixed(2), rx: act.x, ry: act.y, runner: act.runner });
      else if (act.kind === 'derby') Object.assign(a, { alive: act.alive ?? act.members.size, n: act.members.size });
      st.act = a;
    }
    if (!campaignMode) { const w = P.wanted; if (w.level || w.heat > 0) st.wanted = { level: w.level, seen: w.seen, unseen: +w.unseen.toFixed(1), need: 8 + w.level * 3.5, bust: +w.bustT.toFixed(1), lx: w.lastSeen?.x, ly: w.lastSeen?.y, heli: helis.some(h => h.owner === P.id && !h.leaving) ? (helis.some(h => h.owner === P.id && h.seen) ? 2 : 1) : 0 }; }
    if (vote) st.vote = { yes: vote.yes.size, need: Math.ceil(players.size / 2), t: Math.ceil(vote.t), by: vote.by };
    return st;
  }
  function publicActs() {
    return [...acts.values()].filter(a => a.phase !== 'done').map(a => ({ id: a.id, kind: a.kind, name: a.name || '', phase: a.phase, t: Math.ceil(a.t), x: Math.round(a.x), y: Math.round(a.y), n: a.members ? a.members.size : (a.chasers ? a.chasers.size + 1 : 1), race: a.race ?? -1, yard: a.yard }));
  }
  function catalog() { return vehicles.filter(v => !v.dormant).map(vehicleInfo); }

  return {
    players, bots, acts, records, knocked, roadblocks, helis, heliList, woken, pedById, pkMap,
    dispose() { unsubscribe(); },
    get streamStats() { return streamStats; },
    populate,
    knockedList: () => [...knocked.values()], broken, brokenList: () => [...broken.values()],
    get clock() { return ((clock % 1440) + 1440) % 1440; }, set clock(v) { clock = v; },
    get elapsed() { return elapsed; }, set elapsed(v) { elapsed = +v || 0; },   // (setting it: the screenshot harness, offline)
    get weather() { return weather; },
    get weatherFix() { return weatherFix; },
    setWeather(kind) { weatherFix = WEATHER_KINDS[kind] ? kind : null; weather = currentWeather(); setWetness(weather.wet); },
    addPlayer, removePlayer, queueCmds, tick, interact, solveRelay, bail, horn, callTow,
    activity: startActivity, garage: (id, a) => { const P = players.get(id); if (P) garageAction(P, a || {}); },
    get campaignState() { return campaignMode ? { campaign: campaignProgress, power: powerState } : null; },
    rail: (id, a) => railAction(id, a || {}),
    chat, emote, ping, voteHour, statusFor, publicActs, catalog, vehicleInfo, repairCost, mechanicFor
  };
}
