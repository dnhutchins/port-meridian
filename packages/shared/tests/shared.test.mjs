import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { stepPlayer, captureVehicleState, restoreVehicleState, initVehicleZ, CMD_MAX_DT } from '../src/physics.js';
import { createSim, createPlayerState } from '../src/sim.js';
import { writeVehicle, writePed, writeSelf, writeHeader, writePlayer, selfBytes, decodeSnapshot, HEADER, VEH_REC, PED_REC, PLY_REC } from '../src/protocol.js';
import { dailySeed, normalizeCitySeed, hashSeed } from '../src/index.js';

test('generator is deterministic and matches the v8.6 city for the same seed', () => {
  const a = W.buildWorld('harbor-falcon-42', { render: false });
  const b5 = { ...W.buildings[5] }, v3 = W.vehicles[3].x;
  const b = W.buildWorld('harbor-falcon-42');
  assert.equal(a.hash, b.hash, 'render geometry must not change the simulated world');
  assert.equal(a.hash, 'd49d2d80');
  assert.equal(a.coreBuildings, 410); assert.equal(a.roads, 45); assert.equal(a.vehicles - a.parkedFill, 126); assert.equal(a.peds, 150);
  assert.equal(a.fill, b.fill, 'the v10.2 fill layer is deterministic too');
  assert.equal(Math.round(b5.x * 1000), 3600390, 'building 5 sits where v8.6 put it');
  assert.equal(Math.round(v3 * 1000), 10341521, 'vehicle 3 sits where v8.6 put it');
  assert.ok(W.RACES.length >= 2, 'named race routes are generated');
  assert.ok(W.RAMPS.every(r => r.name), 'every ramp has a stunt-jump name');
  assert.notEqual(W.buildWorld('another-seed-7').hash, a.hash);
});

test('seed helpers', () => {
  assert.equal(normalizeCitySeed('  Harbor-FALCON-42 '), 'harbor-falcon-42');
  assert.equal(hashSeed('port-meridian-8'), hashSeed('PORT-MERIDIAN-8'));
  assert.equal(dailySeed(new Date('2026-12-03T12:00:00Z')), 'daily-2026-12-03');
});

test('physics replay is exact: restore + replay lands on the same state (client reconciliation)', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const car = W.vehicleById.get(W.SPAWN.carId); initVehicleZ(car);
  const P = createPlayerState({ id: 1 }); P.vehicle = car;
  const cmds = []; for (let i = 0; i < 90; i++) cmds.push({ q: i + 1, dt: [1 / 60, 1 / 30, CMD_MAX_DT][i % 3], f: 1, s: Math.sin(i / 9) * .7, h: 0, run: false, hb: i > 70, dn: false });
  const start = captureVehicleState(car);
  for (const c of cmds) stepPlayer(P, c, c.dt, {});
  const end1 = captureVehicleState(car);
  restoreVehicleState(car, start);
  for (const c of cmds) stepPlayer(P, c, c.dt, {});
  assert.deepEqual(captureVehicleState(car), end1);
  assert.ok(Math.hypot(end1.x - start.x, end1.y - start.y) > 100, 'the car actually moved');
});

test('binary snapshot round-trips with 2.5 cm position precision', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const P = createPlayerState({ id: 7 }); P.vehicle = W.vehicles[0]; initVehicleZ(P.vehicle); P.vehicle.driver = 7; P.tp = 3;
  const vs = W.vehicles.slice(0, 5), ps = W.peds.slice(0, 4);
  const size = HEADER + selfBytes(P) + 1 + PLY_REC + 2 + vs.length * VEH_REC + 2 + ps.length * PED_REC;
  const buf = new ArrayBuffer(size), view = new DataView(buf);
  writeHeader(view, 42, 1234, 12.5, 600.25);
  let o = writeSelf(view, HEADER, P);
  view.setUint8(o, 1); o += 1; writePlayer(view, o, P); o += PLY_REC;
  view.setUint16(o, vs.length, true); o += 2; for (const v of vs) { writeVehicle(view, o, v); o += VEH_REC; }
  view.setUint16(o, ps.length, true); o += 2; ps.forEach((p, i) => { writePed(view, o, p, i); o += PED_REC; });
  assert.equal(o, size);
  const s = decodeSnapshot(buf);
  assert.equal(s.tick, 42); assert.equal(s.ack, 1234); assert.equal(s.self.tp, 3); assert.equal(s.self.vehicleId, P.vehicle.id);
  assert.ok(Math.abs(s.self.vehicle.x - P.vehicle.x) < 1e-2);
  s.vehicles.forEach((r, i) => { assert.equal(r.id, vs[i].id); assert.ok(Math.abs(r.x - vs[i].x) <= .125); assert.ok(Math.abs(r.y - vs[i].y) <= .125); });
  assert.equal(s.peds.length, 4); assert.equal(s.players[0].id, 7);
  assert.ok(VEH_REC * 31 + PED_REC * 40 + 200 < 1100, 'a typical 400 m interest set is about 1 KB');
});

function offlineSim() {
  W.buildWorld('harbor-falcon-42', { render: false });
  const log = [];
  const sim = createSim({ offline: true, emit: (to, m) => log.push(m), random: W.rngFactory(1234) });
  const P = sim.addPlayer({ id: 'local', name: 'Tester' });
  let q = 0;
  const run = (cmd, n) => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30, ...cmd }]); sim.tick(1 / 30); } };
  const car = W.vehicleById.get(W.SPAWN.carId); P.x = car.x + 18; P.y = car.y; sim.interact('local');
  return { sim, P, run, log };
}
const put = (P, x, y, a = P.vehicle.a) => { Object.assign(P.vehicle, { x, y, a, z: undefined, speed: 0, vx: 0, vy: 0 }); P.x = x; P.y = y; };

test('race: lobby → grid → checkpoints → result, reward and record', () => {
  const { sim, P, run } = offlineSim();
  assert.ok(P.vehicle, 'player entered the spawn car');
  const R = W.RACES[0]; put(P, R.x, R.y, R.a);
  sim.activity('local', { kind: 'race' }); run({}, 200);
  assert.equal(sim.statusFor('local').act.phase, 'running');
  for (const cp of R.checkpoints) { put(P, cp.x, cp.y); run({}, 2); }
  const st = sim.statusFor('local');
  assert.equal(st.act.done, true); assert.equal(st.cash, 250); assert.equal(st.stats.races, 1);
  assert.ok(sim.records.get(`race:${R.id}`), 'best time recorded');
});

test('getaway spawns interceptors that give chase; derby fills the grid with rammers', () => {
  const { sim, P, run } = offlineSim();
  sim.activity('local', { kind: 'getaway' }); run({ f: .2 }, 60);
  assert.equal(sim.bots.length, 3); assert.ok(sim.bots.every(b => b.vehicle.pursuit));
  sim.activity('local', { kind: 'leave' }); run({}, 200);
  assert.equal(sim.bots.length, 0, 'bots are removed when the activity ends');
  put(P, W.yard.x + W.yard.w / 2, W.yard.y + W.yard.h / 2); P.vehicle.damage = 0;
  sim.activity('local', { kind: 'derby' }); run({}, 200);
  assert.equal(sim.statusFor('local').act.phase, 'running'); assert.equal(sim.bots.length, 3);
});

test('taxi fare, tow to the nearest mechanic, garage purchase and respray', () => {
  const { sim, P, run } = offlineSim();
  sim.activity('local', { kind: 'taxi' }); run({}, 40);
  let t = sim.statusFor('local').taxi; assert.equal(t.phase, 'pickup');
  put(P, t.x + 20, t.y); run({}, 3); t = sim.statusFor('local').taxi; assert.equal(t.phase, 'ride');
  put(P, t.x, t.y); run({}, 3); assert.ok(sim.statusFor('local').cash > 0, 'fare paid'); assert.equal(sim.statusFor('local').stats.fares, 1);
  sim.activity('local', { kind: 'taxi' });
  P.vehicle.damage = 1.2; sim.callTow('local'); run({}, 30 * 90);
  assert.equal(sim.statusFor('local').stats.tows, 1, 'tow delivered the car'); assert.ok(W.vehicleById.get(W.SPAWN.carId).damage < .01, 'and it was repaired');
  const m = W.MECHANICS[0]; P.x = m.cx; P.y = m.cy; P.vehicle = null; const car = W.vehicleById.get(W.SPAWN.carId);
  Object.assign(car, { x: m.cx, y: m.cy, z: undefined }); P.x = car.x + 15; sim.interact('local'); P.cash = 5000;
  sim.garage('local', { op: 'buy' }); sim.garage('local', { op: 'paint', c: 3 }); sim.garage('local', { op: 'wheels' });
  const st = sim.statusFor('local');
  assert.equal(st.garage.length, 1); assert.equal(st.garage[0].color, '#c0392b'); assert.equal(st.garage[0].wheel, 1); assert.equal(st.cash, 5000 - 2600 - 120 - 80);
});

test('stunt landing off a named ramp pays out and sets a record', () => {
  const { sim, P, run } = offlineSim();
  const r = W.RAMPS[3], back = r.len / 2 + 160;
  Object.assign(P.vehicle, { x: r.x - r.ca * back, y: r.y - r.sa * back, a: r.h, z: undefined, speed: 380, vx: r.ca * 380, vy: r.sa * 380, damage: 0 });
  run({ f: 1 }, 150);
  const st = sim.statusFor('local');
  assert.equal(st.stats.stunts, 1); assert.ok(st.cash > 100);
  assert.ok(sim.records.get(`jump:${r.index}`)?.value > 10);
});

test('server mode: commands need real-time budget, clock skip needs a majority vote', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const sim = createSim({ offline: false, emit: () => {} });
  const A = sim.addPlayer({ id: 1, name: 'A' }); sim.addPlayer({ id: 2, name: 'B' }); sim.addPlayer({ id: 3, name: 'C' });
  const cmds = []; for (let i = 1; i <= 60; i++) cmds.push({ q: i, dt: 1 / 30, f: 1, s: 0, h: 0 });
  sim.queueCmds(1, cmds.slice(0, 29)); sim.tick(1 / 30);
  assert.ok(A.ack <= 10, 'a burst of commands cannot run faster than real time');
  for (let i = 0; i < 30; i++) sim.tick(1 / 30);
  assert.equal(A.ack, 29);
  sim.queueCmds(1, cmds.slice(29)); for (let i = 0; i < 40; i++) sim.tick(1 / 30);
  assert.equal(A.ack, 60, 'all commands eventually run');
  const c0 = sim.clock; sim.voteHour(1); assert.equal(sim.clock, c0, 'one vote of three is not enough');
  sim.voteHour(2); assert.ok(Math.abs(sim.clock - c0 - 60) < 1, 'a majority skips the hour');
});

// ---------------------------------------------------------------- v10
function wantedSim(seed = 9) {
  W.buildWorld('harbor-falcon-42', { render: false });
  const log = []; const sim = createSim({ offline: true, emit: (to, m) => log.push(m), random: W.rngFactory(seed) });
  const P = sim.addPlayer({ id: 'local', name: 'T' }); let q = 0;
  const run = (c, n) => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30, ...c }]); sim.tick(1 / 30); } };
  return { sim, P, run, log };
}

test('traffic signals: opposing axes never both green, and traffic queues at red stop lines', () => {
  const { sim, run } = wantedSim();
  assert.ok(W.SIGNALS.length > 10, 'junctions get signals');
  for (const S of W.SIGNALS) for (let t = 0; t < 26; t += .25) assert.ok(!(W.signalState(S, t, 0) === 2 && W.signalState(S, t, 1) === 2), 'never green both ways');
  run({}, 30 * 40);
  let stopped = 0;
  for (const v of W.vehicles) if (v.ai && v.ai.speed < 2) {
    const r = W.roadPaths[v.ai.ri];
    for (const sg of r.signals || []) { const ahead = (sg.s - v.ai.s) * v.ai.dir - sg.stop; if (ahead > -5 && ahead < 60 && W.signalState(W.SIGNALS[sg.sig], sim.elapsed, sg.axis) !== 2) stopped++; }
  }
  assert.ok(stopped >= 2, `cars wait at red lights (${stopped})`);
});

test('wanted: a witnessed carjacking earns a star, police respond, and a boxed-in stop is a bust', () => {
  const { sim, P, run, log } = wantedSim();
  run({}, 60);
  let best = null, bd = 1e9; for (const v of W.vehicles) if (v.ai) { const d = Math.hypot(v.x - P.x, v.y - P.y); if (d < bd) { bd = d; best = v; } }
  P.x = best.x + 15; P.y = best.y; sim.interact('local');
  assert.ok(P.vehicle, 'jacked the car');
  assert.ok(P.wanted.level >= 1, 'carjacking in view of pedestrians earns a star');
  P.wanted.heat = 70; P.wanted.level = 2; P.wanted.lastSeen = { x: P.x, y: P.y };
  run({ hb: true }, 30 * 8);
  assert.ok(sim.bots.some(b => b.mode === 'police'), 'police units are dispatched');
  const cash0 = (P.cash = 5000);
  run({ hb: true }, 30 * 40);
  assert.ok(log.some(m => m.k === 'busted'), 'sitting still with cops around gets you busted');
  assert.equal(P.wanted.level, 0);
  assert.ok(P.cash < cash0, 'a bust costs a fine');
  assert.ok(!sim.bots.some(b => b.mode === 'police'), 'units stand down after the bust');
});

test('wanted: staying out of sight long enough loses the stars', () => {
  const { sim, P, run, log } = wantedSim(3);
  run({}, 30);
  P.wanted.heat = 25; P.wanted.level = 1; P.wanted.lastSeen = { x: P.x + 4000, y: P.y };   // search area far away, nobody near
  P.wanted.spawnT = 1e9;                                    // no units dispatched: this is about the escape clock
  run({}, 30 * 40);
  assert.equal(P.wanted.level, 0, 'escaped');
  assert.ok(log.some(m => m.k === 'wanted' && m.level === 0));
});

test('pedestrians are knocked down by fast cars and get back up', () => {
  const { sim, P, run, log } = wantedSim();
  run({}, 30);
  const v = W.vehicleById.get(W.SPAWN.carId); P.x = v.x + 15; P.y = v.y; sim.interact('local');
  assert.ok(P.vehicle, 'in the car');
  const ped = W.peds.find(q => !q.hidden && !(q.down > 0)), a = P.vehicle.a;
  Object.assign(P.vehicle, { x: ped.x - Math.cos(a) * 40, y: ped.y - Math.sin(a) * 40, speed: 120, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, z: undefined, air: false });
  ped.vx = ped.vy = 0;
  run({ f: 1 }, 15);
  assert.ok(log.some(m => m.k === 'pedhit'), 'impact reported');
  assert.ok(ped.down > 0, `the pedestrian is knocked over (${ped.down})`);
  run({}, 30 * 12);
  assert.ok(!(ped.down > 0), 'and gets back up');
});

// ---------------------------------------------------------------- v10.1
import { PROP_SPEC, propPose, makeKnock } from '../src/props.js';

test('street props: generated identically from the seed, with area-dependent furniture', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const a = W.PROPS.map(p => `${p.k}:${p.x.toFixed(2)}:${p.y.toFixed(2)}`).join('|');
  W.buildWorld('another-seed', { render: false }); W.buildWorld('harbor-falcon-42', { render: false });
  assert.equal(W.PROPS.map(p => `${p.k}:${p.x.toFixed(2)}:${p.y.toFixed(2)}`).join('|'), a, 'same seed, same props');
  const kinds = new Set(W.PROPS.map(p => p.k));
  for (const k of ['lamp', 'signal', 'hydrant', 'bin', 'bench', 'meter', 'cone', 'crate']) assert.ok(kinds.has(k), `has ${k}`);
  const dt = W.PROPS.filter(p => W.areaKind(p.x, p.y) === 'downtown'), ind = W.PROPS.filter(p => W.areaKind(p.x, p.y) === 'industrial');
  assert.ok(dt.some(p => p.k === 'meter') && !ind.some(p => p.k === 'meter'), 'parking meters downtown, not in the yards');
  assert.ok(ind.some(p => p.k === 'barrel' || p.k === 'crate'), 'barrels and crates in industrial areas');
  for (const p of W.PROPS) assert.ok(!W.hitBuilding(p.x, p.y, 1, 1) || p.k === 'lamp' || p.k === 'signal', `${p.k} ${p.id} not inside a building`);
});

test('street props: cars knock things over (and are slowed), slow bumps are blocked, feet punt bins', () => {
  const { sim, P, run, log } = wantedSim(4);
  run({}, 10);
  const car = W.vehicleById.get(W.SPAWN.carId); P.x = car.x + 15; P.y = car.y; sim.interact('local');
  const v = P.vehicle;
  const hit = (kind, speed) => {
    const pr = W.PROPS.find(p => p.k === kind && !sim.knocked.has(p.id) && p.nx !== undefined);
    Object.assign(v, { x: pr.x - pr.nx * 40, y: pr.y - pr.ny * 40, a: Math.atan2(pr.ny, pr.nx), speed, vx: pr.nx * speed, vy: pr.ny * speed, z: undefined, air: false, damage: 0 });
    run({ f: speed > 50 ? .3 : .15 }, 20);
    return pr;
  };
  for (const kind of ['hydrant', 'bin', 'bench', 'meter']) { const pr = hit(kind, 160); assert.ok(sim.knocked.has(pr.id), `${kind} knocked`); }
  assert.ok(log.filter(m => m.k === 'prop').length >= 4, 'knocks are broadcast');
  const lamp = W.PROPS.find(p => p.k === 'lamp' && !sim.knocked.has(p.id));
  const la = lamp.a + Math.PI;   // approach from the road side
  Object.assign(v, { x: lamp.x - Math.cos(la) * 24, y: lamp.y - Math.sin(la) * 24, a: la, speed: 14, vx: Math.cos(la) * 14, vy: Math.sin(la) * 14, z: undefined });
  run({ f: .2 }, 45);
  assert.ok(!sim.knocked.has(lamp.id), 'a lamp post stops a car at walking pace');
  assert.ok(Math.hypot(v.x - lamp.x, v.y - lamp.y) > W.TYPES[v.type].length / 2 - 2, 'and the car does not pass through it');
  const s0 = 150; Object.assign(v, { x: lamp.x - Math.cos(la) * 40, y: lamp.y - Math.sin(la) * 40, a: la, speed: s0, vx: Math.cos(la) * s0, vy: Math.sin(la) * s0, z: undefined });
  run({}, 12);
  assert.ok(sim.knocked.has(lamp.id), 'at speed it goes over');
  Object.assign(v, { speed: 0, vx: 0, vy: 0 }); sim.interact('local'); run({}, 3);
  assert.ok(!P.vehicle, 'on foot');
  const bin = W.PROPS.find(p => p.k === 'bin' && !sim.knocked.has(p.id) && p.nx !== undefined);
  P.x = bin.x + bin.nx * 30; P.y = bin.y + bin.ny * 30; P.vx = P.vy = 0; run({ f: 1, h: Math.atan2(-bin.ny, -bin.nx), run: true }, 40);
  assert.ok(sim.knocked.has(bin.id), 'running into a bin punts it');
});

test('street props: knock poses are deterministic, settle, and respawn once nobody is around', () => {
  const { sim, P, run } = wantedSim(6);
  const bin = W.PROPS.find(p => p.k === 'bin'), lamp = W.PROPS.find(p => p.k === 'lamp');
  const kb = makeKnock(bin, 200, 30, 200, 10, .7), kl = makeKnock(lamp, 0, 120, 120, 10, .2);
  assert.deepEqual(propPose(bin, kb, 11.3), propPose(bin, JSON.parse(JSON.stringify(kb)), 11.3), 'same record → same pose after a network round trip');
  const late = propPose(bin, kb, 20), later = propPose(bin, kb, 40);
  assert.ok(Math.abs(late.x - later.x) < .5 && late.z === 0 && Math.abs(late.tilt - PROP_SPEC.bin.lie) < 1e-6, 'a flung bin comes to rest lying down');
  assert.ok(propPose(lamp, kl, 13).tilt > 1.3, 'a lamp post ends up on the ground');
  // respawn
  const hydrant = W.PROPS.find(p => p.k === 'hydrant' && Math.hypot(p.x - P.x, p.y - P.y) > 3000);
  sim.knocked.set(hydrant.id, makeKnock(hydrant, 100, 0, 100, sim.elapsed, .5));
  run({}, 30 * 160);
  assert.ok(!sim.knocked.has(hydrant.id), 'fixed after a few minutes out of sight');
});

test('pedestrians wait for the red light and cross at zebra crossings', () => {
  const { sim, run } = wantedSim(5);
  let crossed = 0, badStart = 0, inRoadOnGreen = 0; const was = new Map();
  run({}, 30 * 90);
  for (let i = 0; i < 30 * 60; i++) {
    run({}, 1);
    for (const p of W.peds) {
      const c = p.cross, prev = was.get(p);
      if (prev && !c) crossed++;
      if (c && c.go && !prev?.go && c.c.sig >= 0 && W.signalState(W.SIGNALS[c.c.sig], sim.elapsed, c.c.axis) !== 0) badStart++;
      was.set(p, c ? { go: c.go } : null);
    }
  }
  assert.ok(crossed > 20, `pedestrians cross roads (${crossed})`);
  assert.equal(badStart, 0, 'nobody steps out while their road has a green or amber');
});

test('roadblocks: four stars put police cars across the road ahead, and they bust you if you stop there', () => {
  const { sim, P, run, log } = wantedSim(7);
  run({}, 10);
  const car = W.vehicleById.get(W.SPAWN.carId); P.x = car.x + 15; P.y = car.y; sim.interact('local');
  P.wanted.heat = 210; P.wanted.level = 4; P.wanted.lastSeen = { x: P.x, y: P.y }; P.wanted.spawnT = 1e9;
  let tries = 0;
  while (!sim.roadblocks.length && tries++ < 40) { P.vehicle.a = tries * .7; run({ hb: true }, 30); P.wanted.unseen = 0; }
  assert.ok(sim.roadblocks.length, 'a roadblock is set up');
  const B = sim.roadblocks[0];
  assert.ok(B.cars.length >= 2 && B.cars.every(c => c.police && c.pursuit), 'with police cars');
  assert.ok(log.some(m => m.k === 'roadblock'), 'and the player is warned');
  const c = B.cars[0], v = P.vehicle;
  Object.assign(v, { x: c.x + 40, y: c.y + 4, a: Math.PI, speed: 0, vx: 0, vy: 0, z: undefined });
  run({ hb: true }, 30 * 4);
  assert.ok(log.some(m => m.k === 'busted'), 'stopping at a roadblock gets you busted');
  run({}, 30 * 95);
  assert.equal(sim.roadblocks.length, 0, 'the roadblock is cleared afterwards');
});

// ---------------------------------------------------------------- v10.2
import { FOOT_RUN, FOOT_WALK, strideRate } from '../src/physics.js';

test('urban fill: shops, banks, malls, decks, parking, yards — clear of roads, buildings and each other', () => {
  const f = W.buildWorld('harbor-falcon-42', { render: false });
  const fill = W.buildings.filter(b => b.fill), core = W.buildings.filter(b => !b.fill);
  assert.equal(core.length, f.coreBuildings);
  const n = k => fill.filter(b => b[k]).length;
  assert.equal(n('mall'), 2, 'two shopping centres'); assert.ok(n('store') > 40, 'corner stores'); assert.ok(n('bank') >= 3 && n('bank') <= 12, 'a few banks');
  assert.ok(n('deck') >= 2, 'parking decks'); assert.ok(n('house') > 40, 'houses');
  const lots = k => W.LOTS.filter(l => l.k === k).length;
  for (const k of ['parking', 'yard', 'scrap', 'vacant', 'plaza']) assert.ok(lots(k) > 0, `has ${k} lots`);
  const ov = (a, b, p = 0) => a.x < b.x + b.w + p && a.x + a.w > b.x - p && a.y < b.y + b.h + p && a.y + a.h > b.y - p;
  for (const b of fill) {
    assert.ok(W.rectClearOfRoads(b.x, b.y, b.w, b.h, 20), `fill building ${b.id} is off the street`);
    assert.ok(!core.some(c => ov(b, c)), `fill building ${b.id} doesn't overlap the original city`);
  }
  for (let i = 0; i < W.LOTS.length; i++) for (let j = i + 1; j < W.LOTS.length; j++) assert.ok(!ov(W.LOTS[i], W.LOTS[j]), 'lots do not overlap');
  const parked = W.vehicles.filter(v => v.lotParked);
  assert.ok(parked.length > 30 && parked.length <= 150, `cars parked in lots (${parked.length})`);
  for (const v of parked) assert.ok(!W.hitBuilding(v.x, v.y, 10, 6), 'parked cars are not inside buildings');
  assert.ok(W.buildings.every(b => b.front >= 0 && b.front <= 3), 'every building knows which side faces the street');
});

test('urban fill: every parking deck can be driven up onto the roof', () => {
  const { sim, P, run } = wantedSim(4);
  run({}, 3);
  const car = W.vehicleById.get(W.SPAWN.carId); P.x = car.x + 15; P.y = car.y; sim.interact('local');
  assert.ok(W.DECK_RAMPS.length >= 2);
  for (const r of W.DECK_RAMPS) {
    const b = W.buildings[r.deck], v = P.vehicle;
    Object.assign(v, { x: r.x - r.ca * (r.len / 2 + 50), y: r.y - r.sa * (r.len / 2 + 50), a: r.h, speed: 60, vx: r.ca * 60, vy: r.sa * 60, z: undefined, air: false, damage: 0 });
    let roof = false;
    for (let i = 0; i < 150 && !roof; i++) { run({ f: .6 }, 1); roof = v.onRoof && v.x > b.x && v.x < b.x + b.w && v.y > b.y && v.y < b.y + b.h; }
    assert.ok(roof, `deck ${b.id}: drove up the ramp onto the roof`);
    assert.ok(Math.abs(v.z - (b.top + 1.3)) < 6, `and is driving on the roof deck (z ${v.z.toFixed(1)} vs ${(b.top + 1.3).toFixed(1)})`);
  }
});

test('on foot: brisker walk, proper run, and a stride that lengthens with speed', () => {
  const { sim, P, run } = wantedSim(2);
  run({}, 3);
  run({ f: 1, h: P.a, run: true }, 30);
  assert.ok(Math.hypot(P.vx, P.vy) > FOOT_RUN * .9 || Math.hypot(P.vx, P.vy) === 0, 'running reaches ~6 m/s (unless blocked)');
  assert.equal(FOOT_WALK, 30); assert.equal(FOOT_RUN, 62);
  const steps = sp => strideRate(sp) / (2 * Math.PI) * 2;               // steps per second
  const len = sp => sp / steps(sp) / 10;                                 // metres per step
  assert.ok(len(FOOT_RUN) > 1.3 && len(FOOT_RUN) < 2.2, `running step ≈ ${len(FOOT_RUN).toFixed(2)} m`);
  assert.ok(len(FOOT_WALK) > .7 && len(FOOT_WALK) < 1.15, `walking step ≈ ${len(FOOT_WALK).toFixed(2)} m`);
  assert.ok(steps(FOOT_RUN) < 4.2, `cadence ${steps(FOOT_RUN).toFixed(1)} steps/s, not a shuffle`);
});

// ---------------------------------------------------------------- v11
import { weatherAt, fixedWeather, lightningAt, flashLevel, WEATHER_KINDS, weatherTimelineSize } from '../src/weather.js';
import { setWetness, getWetness } from '../src/physics.js';

test('weather: repeated lookups do not keep extending the forecast timeline', () => {
  const sn = hashSeed('weather-growth-regression');
  weatherAt(sn, 120);
  const size = weatherTimelineSize(sn);
  for (let i = 0; i < 2000; i++) weatherAt(sn, 120);
  assert.equal(weatherTimelineSize(sn), size, 'same-time render and simulation queries do not append forecast spells');
  const later = weatherAt(sn, 500);
  assert.ok(later.next in WEATHER_KINDS, 'the next forecast remains available');
  assert.ok(weatherTimelineSize(sn) >= size, 'advancing time can extend the forecast when needed');
});

test('v11.1: AI traffic eases off and brakes more gently on wet roads', () => {
  const averageTrafficSpeed = kind => {
    W.buildWorld('harbor-falcon-42', { render: false });
    const sim = createSim({ offline: true, random: W.rngFactory(4242) });
    sim.setWeather(kind);
    for (let i = 0; i < 180; i++) sim.tick(1 / 30);
    const speeds = W.vehicles.filter(v => v.ai).map(v => v.ai.speed).filter(Number.isFinite);
    assert.ok(speeds.length > 20, 'the test city contains active AI traffic');
    return speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length;
  };
  const clear = averageTrafficSpeed('clear');
  const storm = averageTrafficSpeed('storm');
  assert.ok(storm < clear * .92, `storm traffic should average at least 8% slower (clear ${clear.toFixed(1)}, storm ${storm.toFixed(1)})`);
});

test('weather: a deterministic, seeded cycle every client agrees on, starting clear', () => {
  const sn = hashSeed('harbor-falcon-42');
  assert.equal(weatherAt(sn, 0).kind, 'clear', 'a city always opens on a clear spell');
  const kinds = new Set(); let prev = null, maxJump = 0;
  for (let t = 0; t < 36000; t += 5) {
    const w = weatherAt(sn, t); kinds.add(w.kind);
    for (const f of ['cloud', 'rain', 'fog', 'wind', 'storm', 'wet']) assert.ok(w[f] >= 0 && w[f] <= 1, `${f} in range`);
    if (prev) maxJump = Math.max(maxJump, Math.abs(w.rain - prev.rain), Math.abs(w.fog - prev.fog));
    prev = w;
  }
  for (const k of Object.keys(WEATHER_KINDS)) assert.ok(kinds.has(k), `ten hours include ${k}`);
  assert.ok(maxJump < .35, `spells blend rather than snap (${maxJump.toFixed(2)} per 5 s)`);
  assert.deepEqual(weatherAt(sn, 4321.5), weatherAt(sn, 4321.5));
  let differ = 0; for (let t = 0; t < 36000; t += 60) if (weatherAt(sn, t).kind !== weatherAt(hashSeed('another-city'), t).kind) differ++;
  assert.ok(differ > 100, 'another seed has its own weather');
  // roads stay wet for a while after the rain stops
  let dryLag = null;
  for (let t = 100; t < 36000 && dryLag === null; t += 2) { const a = weatherAt(sn, t); if (a.rain < .02 && a.wet > .3) dryLag = t; }
  assert.ok(dryLag !== null, 'wet roads outlast the rain');
  assert.equal(fixedWeather('storm').wet, 1); assert.equal(fixedWeather('nope').kind, 'clear');
});

test('weather: lightning strikes are deterministic and only in storms', () => {
  const sn = 777;
  assert.equal(lightningAt(sn, 100, 0), null);
  let n = 0;
  for (let t = 0; t < 600; t += .5) { const L = lightningAt(sn, t, 1); if (L && L.age < .5) n++; if (L) { assert.ok(L.age >= 0 && L.dist >= 0 && L.dist < 1); assert.deepEqual(L, lightningAt(sn, t, 1)); } }
  assert.ok(n > 20, `regular strikes in a full storm (${n})`);
  assert.equal(flashLevel(.03), 1); assert.ok(flashLevel(2) < .01);
});

test('weather: wet roads cost grip — longer stops; the sim sets wetness from its weather', () => {
  const stop = wet => {
    W.buildWorld('harbor-falcon-42', { render: false });
    const car = W.vehicleById.get(W.SPAWN.carId); initVehicleZ(car);
    const P = createPlayerState({ id: 1 }); P.vehicle = car; setWetness(wet);
    for (let i = 0; i < 45; i++) stepPlayer(P, { f: 1, s: 0, h: 0, run: false, hb: false, dn: false }, 1 / 30, {});
    const x0 = car.x, y0 = car.y, v0 = Math.abs(car.speed);
    for (let i = 0; i < 300 && Math.abs(car.speed) > 2; i++) stepPlayer(P, { f: 0, s: 0, h: 0, run: true, hb: false, dn: false }, 1 / 30, {});
    return { d: Math.hypot(car.x - x0, car.y - y0), v0 };
  };
  const dry = stop(0), wet = stop(1); setWetness(0);
  assert.ok(Math.abs(dry.v0 - wet.v0) < 1, 'same speed before braking');
  assert.ok(wet.d > dry.d * 1.12, `wet braking distance ${wet.d.toFixed(0)} vs dry ${dry.d.toFixed(0)}`);
  const { sim, run } = wantedSim(3);
  sim.setWeather('storm'); run({}, 2);
  assert.equal(sim.weather.kind, 'storm'); assert.equal(getWetness(), 1);
  sim.setWeather(null); run({}, 2);
  assert.equal(sim.weather.kind, weatherAt(W.seedNumber(), sim.elapsed).kind, 'back on the seeded cycle');
  assert.equal(getWetness(), sim.weather.wet);
});

test('police helicopter: five stars bring one in, its searchlight finds you, and it leaves when you lose them', () => {
  const { sim, P, run, log } = wantedSim(5);
  run({}, 5);
  P.wanted.heat = 320; P.wanted.level = 5; P.wanted.lastSeen = { x: P.x, y: P.y }; P.wanted.spawnT = 1e9;
  run({}, 2);
  assert.equal(sim.helis.length, 1, 'one helicopter per five-star suspect');
  assert.ok(log.some(m => m.k === 'heli'), 'and the player is warned');
  const H = sim.helis[0], d0 = Math.hypot(H.x - P.x, H.y - P.y);
  assert.ok(d0 > 1500, 'it flies in from a distance');
  assert.ok(H.z - W.groundZ(H.x, H.y) >= 200, 'above the rooftops');
  let seenAt = -1;
  for (let i = 0; i < 30 * 25 && seenAt < 0; i++) { run({}, 1); P.wanted.unseen = 0; if (H.seen) seenAt = i; }
  assert.ok(seenAt > 0, 'the searchlight lands on a stationary suspect');
  assert.ok(Math.hypot(H.x - P.x, H.y - P.y) < 600, 'the helicopter is overhead');
  assert.equal(sim.statusFor('local').wanted.heli, 2);
  run({}, 30); assert.equal(P.wanted.unseen, 0, 'while the beam is on you the escape clock never runs');
  // the heat drops: it peels off and is gone once it is far from everyone
  P.wanted.heat = 0; P.wanted.level = 0;
  run({}, 30 * 9);
  assert.ok(H.leaving, 'it leaves after the stars are gone');
  run({}, 30 * 40);
  assert.equal(sim.helis.length, 0, 'and despawns out of sight');
  const L = sim.heliList(); assert.deepEqual(L, []);
});

test('city density: thinner fill on request, same core city, deterministic', () => {
  const out = {};
  for (const d of ['full', 'medium', 'light', 'off']) out[d] = W.buildWorld('harbor-falcon-42', { render: false, fill: d });
  assert.equal(new Set(Object.values(out).map(f => f.hash)).size, 1, 'the core city (and its fingerprint) is the same');
  assert.ok(out.full.buildings > out.medium.buildings && out.medium.buildings > out.light.buildings && out.light.buildings > out.off.buildings);
  assert.equal(out.off.lots, 0); assert.equal(out.off.buildings, out.off.coreBuildings);
  assert.equal(out.medium.density, 'medium');
  assert.equal(W.buildWorld('harbor-falcon-42', { render: false, fill: 'medium' }).fill, out.medium.fill, 'deterministic');
  assert.equal(W.buildWorld('harbor-falcon-42', { render: false, fill: 'bogus' }).fill, out.full.fill, 'unknown → full');
  assert.equal(W.buildWorld('harbor-falcon-42', { render: false }).fill, out.full.fill);
});
