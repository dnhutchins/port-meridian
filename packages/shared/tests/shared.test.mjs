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
  assert.equal(a.buildings, 410); assert.equal(a.roads, 45); assert.equal(a.vehicles, 126); assert.equal(a.peds, 150);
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
  for (const b of sim.bots.slice()) b.mode === 'police' && (b.vehicle.x += 0);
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
