import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { stepPlayer, captureVehicleState, restoreVehicleState, initVehicleZ, vehAxes, planeHeight, CMD_MAX_DT } from '../src/physics.js';
import { createSim, createPlayerState } from '../src/sim.js';
import { writeVehicle, writePed, writeSelf, writeHeader, writePlayer, selfBytes, decodeSnapshot, snapshotOrigin, HEADER, VEH_REC, PED_REC, PLY_REC } from '../src/protocol.js';
import { dailySeed, normalizeCitySeed, hashSeed } from '../src/index.js';

// A standalone copy of the spawn coupe (tests without a sim).
function spawnCar() { const c = W.unitOf('S:0:0').parked.find(q => q.pk === W.SPAWN.pk), v = W.addVehicle(c.type, c.x, c.y, c.a, c.color); initVehicleZ(v); return v; }

test('generator: the spawn city is deterministic, named, and render geometry never changes it', () => {
  const a = W.buildWorld('harbor-falcon-42', { render: false });
  const b = W.buildWorld('harbor-falcon-42');
  assert.equal(a.hash, b.hash, 'render geometry must not change the simulated world');
  assert.equal(a.town, 'PORT MERIDIAN', 'everyone starts in Port Meridian');
  assert.ok(a.buildings > 500 && a.roads > 15, `a real city (${a.buildings} buildings, ${a.roads} roads)`);
  assert.ok(W.RACES.length >= 2, 'named race routes are generated');
  assert.ok(W.RAMPS.length >= 4 && W.RAMPS.every(r => r.name), 'every ramp has a stunt-jump name');
  // v12.1: real scale: a built-up downtown with towers, real-sized houses and cars, City Hall
  const S0 = W.settlement(0, 0), dt = W.layouts().get('S:0:0').dtBox;
  const down = W.buildings.filter(b => !b.fill && W.inRect(b.x + b.w / 2, b.y + b.h / 2, dt, 0));
  assert.ok(down.some(b => b.kind === 'tower' && b.H > 500), 'downtown towers over 50 m');
  let built = 0; for (const b of down) built += b.w * b.h;
  assert.ok(built / (dt.w * dt.h) > .3, `downtown is built up (${Math.round(built / (dt.w * dt.h) * 100)}% of the ground)`);
  const houses = W.buildings.filter(b => b.house), med = a => a.sort((x, y) => x - y)[a.length >> 1];
  assert.ok(med(houses.map(b => Math.min(b.w, b.h))) > 90, 'houses are about 10 m across');
  assert.ok(W.buildings.some(b => b.hall), 'City Hall stands on its plaza');
  assert.ok(W.TYPES.compact.width <= 19 && W.TYPES.bus.width <= 26, 'cars are real widths');
  const A = W.layouts().get('S:0:0').airport, rw = W.layouts().get('S:0:0').RUNWAYS[0];
  assert.ok(rw.w >= 6000, `a ${rw.w / 10} m runway`);
  assert.ok(A.w > 0 && A.name === 'PORT MERIDIAN INTERNATIONAL AIRPORT', 'the city has its airport');
  assert.ok(W.unitOf('S:0:0').parked.some(c => c.type === 'plane' && W.inRect(c.x, c.y, A, 0)), 'with a plane on the apron');
  assert.equal(W.districtAt(A.x + A.w / 2, A.y + A.h / 2), 'PORT MERIDIAN INTERNATIONAL AIRPORT', 'the HUD names it');
  assert.ok(W.SPAWN.pk >= 0 && Number.isFinite(W.SPAWN.x), 'a spawn point with a car');
  assert.notEqual(W.buildWorld('another-seed-7').hash, a.hash);
});

test('seed helpers', () => {
  assert.equal(normalizeCitySeed('  Harbor-FALCON-42 '), 'harbor-falcon-42');
  assert.equal(hashSeed('port-meridian-8'), hashSeed('PORT-MERIDIAN-8'));
  assert.equal(dailySeed(new Date('2026-12-03T12:00:00Z')), 'daily-2026-12-03');
});

test('physics replay is exact: restore + replay lands on the same state (client reconciliation)', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const car = spawnCar(), av = W.roadPaths.find(r => r && r.kind === 'avenue'), p0 = W.sampleRoad(av, av.len * .3);
  Object.assign(car, { x: p0.x, y: p0.y, a: Math.atan2(p0.ty, p0.tx), z: undefined }); initVehicleZ(car);
  const P = createPlayerState({ id: 1 }); P.vehicle = car;
  const cmds = []; for (let i = 0; i < 90; i++) cmds.push({ q: i + 1, dt: [1 / 60, 1 / 30, CMD_MAX_DT][i % 3], f: 1, s: Math.sin(i / 9) * .3, h: 0, run: false, hb: i > 70, dn: false });
  const start = captureVehicleState(car);
  for (const c of cmds) stepPlayer(P, c, c.dt, {});
  const end1 = captureVehicleState(car);
  restoreVehicleState(car, start);
  for (const c of cmds) stepPlayer(P, c, c.dt, {});
  assert.deepEqual(captureVehicleState(car), end1);
  assert.ok(Math.hypot(end1.x - start.x, end1.y - start.y) > 100, 'the car actually moved');
});

test('binary snapshot round-trips with 2.5 cm precision, even 250 km from the start', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const far = 2.5e6, P = createPlayerState({ id: 7 }); P.vehicle = spawnCar(); P.vehicle.driver = 7; P.tp = 3;
  Object.assign(P.vehicle, { x: far + 123.456, y: -far - 77.31, airX: far + 1.5, airY: -far, airRamp: 1234567890123 });
  const vs = [], ps = [];
  for (let i = 0; i < 5; i++) vs.push({ id: 100 + i, type: 'compact', x: P.vehicle.x + (i - 2) * 1500.37, y: P.vehicle.y - i * 1100.11, a: i, speed: 40, z: 12 });
  for (let i = 0; i < 4; i++) ps.push({ id: 300 + i, x: P.vehicle.x - i * 700.3, y: P.vehicle.y + i * 900.9, a: .5 });
  const [ox, oy] = snapshotOrigin(P);
  const size = HEADER + selfBytes(P) + 1 + PLY_REC + 2 + vs.length * VEH_REC + 2 + ps.length * PED_REC;
  const buf = new ArrayBuffer(size), view = new DataView(buf);
  writeHeader(view, 42, 1234, 12.5, 600.25, ox, oy);
  let o = writeSelf(view, HEADER, P, ox, oy);
  view.setUint8(o, 1); o += 1; writePlayer(view, o, P); o += PLY_REC;
  view.setUint16(o, vs.length, true); o += 2; for (const v of vs) { writeVehicle(view, o, v, ox, oy); o += VEH_REC; }
  view.setUint16(o, ps.length, true); o += 2; for (const p of ps) { writePed(view, o, p, p.id, ox, oy); o += PED_REC; }
  assert.equal(o, size);
  const s = decodeSnapshot(buf);
  assert.equal(s.tick, 42); assert.equal(s.ack, 1234); assert.equal(s.self.tp, 3); assert.equal(s.self.vehicleId, P.vehicle.id);
  assert.ok(Math.abs(s.self.vehicle.x - P.vehicle.x) < 1e-2 && Math.abs(s.self.vehicle.y - P.vehicle.y) < 1e-2, 'own car precise far from the origin');
  assert.equal(s.self.vehicle.airRamp, 1234567890123, 'ramp ids survive');
  s.vehicles.forEach((r, i) => { assert.equal(r.id, vs[i].id); assert.ok(Math.abs(r.x - vs[i].x) <= .125); assert.ok(Math.abs(r.y - vs[i].y) <= .125); });
  s.peds.forEach((r, i) => { assert.equal(r.id, ps[i].id); assert.ok(Math.abs(r.x - ps[i].x) <= .125); });
  assert.equal(s.players[0].id, 7); assert.ok(Math.abs(s.players[0].x - P.x) <= .125);
});

function offlineSim() {
  W.buildWorld('harbor-falcon-42', { render: false });
  const log = [];
  const sim = createSim({ offline: true, emit: (to, m) => log.push(m), random: W.rngFactory(1234) });
  const P = sim.addPlayer({ id: 'local', name: 'Tester' });
  let q = 0;
  const run = (cmd, n) => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30, ...cmd }]); sim.tick(1 / 30); } };
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 18; P.y = car.y; sim.interact('local');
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
  const Y = W.nearestYard(P.x, P.y); assert.ok(Y, 'the spawn city has an industrial yard');
  put(P, Y.x + Y.w / 2, Y.y + Y.h / 2); P.vehicle.damage = 0;
  sim.activity('local', { kind: 'derby' }); run({}, 200);
  assert.equal(sim.statusFor('local').act.phase, 'running'); assert.equal(sim.bots.length, 3);
});

test('taxi fare, tow to the nearest mechanic, garage purchase and respray', () => {
  const { sim, P, run } = offlineSim(), home = { x: P.vehicle.x, y: P.vehicle.y };
  sim.activity('local', { kind: 'taxi' }); run({}, 40);
  let t = sim.statusFor('local').taxi; assert.equal(t.phase, 'pickup');
  put(P, t.x + 20, t.y); run({}, 3); t = sim.statusFor('local').taxi; assert.equal(t.phase, 'ride');
  put(P, t.x, t.y); run({}, 3); assert.ok(sim.statusFor('local').cash > 0, 'fare paid'); assert.equal(sim.statusFor('local').stats.fares, 1);
  sim.activity('local', { kind: 'taxi' });
  put(P, home.x, home.y);   // break down back in town, so the tow stays near (the drop-off can be kilometres out)
  // follow the car (as riding along would): left behind more than 560 m off, a repaired car is tidied away
  const towed = P.vehicle; towed.damage = 1.2; sim.callTow('local');
  for (let k = 0; k < 18 && !sim.statusFor('local').stats.tows; k++) { run({}, 30 * 10); if (!P.vehicle) { P.x = towed.x + 40; P.y = towed.y; } }
  assert.equal(sim.statusFor('local').stats.tows, 1, 'tow delivered the car'); assert.ok(towed.damage < .01 && sim.pkMap.get(W.SPAWN.pk) === towed, 'and it was repaired');
  const m = W.MECHANICS[0]; P.x = m.cx; P.y = m.cy; P.vehicle = null; const car = sim.pkMap.get(W.SPAWN.pk);
  Object.assign(car, { x: m.cx, y: m.cy, z: undefined }); P.x = car.x + 15; sim.interact('local'); P.cash = 5000;
  sim.garage('local', { op: 'buy' }); sim.garage('local', { op: 'paint', c: 3 }); sim.garage('local', { op: 'wheels' });
  const st = sim.statusFor('local');
  assert.equal(st.garage.length, 1); assert.equal(st.garage[0].color, '#c0392b'); assert.equal(st.garage[0].wheel, 1); assert.equal(st.cash, 5000 - 2600 - 120 - 80);
});

test('stunt landing off a named ramp pays out and sets a record', () => {
  const { sim, P, run } = offlineSim();
  const A = W.layoutAt(0, 0).airport, r = W.RAMPS.filter(q => !q.style && !(q.x > A.x && q.x < A.x + A.w && q.y > A.y && q.y < A.y + A.h))[1], back = r.len / 2 + 160;   // a roadside ramp
  Object.assign(P.vehicle, { x: r.x - r.ca * back, y: r.y - r.sa * back, a: r.h, z: undefined, speed: 380, vx: r.ca * 380, vy: r.sa * 380, damage: 0 });
  run({ f: 1 }, 150);
  const st = sim.statusFor('local');
  assert.equal(st.stats.stunts, 1); assert.ok(st.cash > 100);
  assert.ok(sim.records.get(`jump:${r.id}`)?.value > 10);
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

// a building that stands on its own (no other within 20 m): its edges drop to the ground
// (15 m clear all round: since v17.6's denser streets few big roofs stand 20 m from everything)
const alone = b => !W.buildings.some(o => o !== b && o.x < b.x + b.w + 150 && o.x + o.w > b.x - 150 && o.y < b.y + b.h + 150 && o.y + o.h > b.y - 150);
// ---------------------------------------------------------------- v10
// Downtown traffic: a few AI cars on every grid street (streamed traffic starts further out).
function gridTraffic(per) {
  for (const r of W.roadPaths) { if (!r || !r.grid) continue; for (let k = 0; k < per; k++) { const s = (k + .5) / per * r.len, p = W.sampleRoad(r, s), dir = k % 2 ? 1 : -1, lat = r.width * .2 * dir, v = W.addVehicle('compact', p.x - p.ty * lat, p.y + p.tx * lat, Math.atan2(p.ty * dir, p.tx * dir)); v.ai = { ri: r.index, s, dir, lat, speed: 60, cruise: 140, wait: 0, stun: 0, cool: 0, honk: 0 }; initVehicleZ(v); } }
}
// You start at the airport car park now; the street-crime tests want you (and your coupe) on a
// downtown pavement as before.
function toDowntown(sim, P) {
  const d = W.layoutAt(0, 0).dtBox, ns = W.nearestRoadSample(d.x + d.w / 2, d.y + d.h / 2, 900), r = W.roadPaths[ns.ri], p = W.sampleRoad(r, ns.s), h = W.halfAt(r, ns.s);
  P.x = p.x - p.ty * (h + 14); P.y = p.y + p.tx * (h + 14); P.a = Math.atan2(p.ty, p.tx); P.z = undefined;
  const car = sim.pkMap.get(W.SPAWN.pk), s2 = Math.min(r.len, ns.s + 60), q = W.sampleRoad(r, s2), k = W.halfAt(r, s2) - 12.5;
  for (const v of W.vehicles) if (v !== car && Math.hypot(v.x - (q.x - q.ty * k), v.y - (q.y + q.tx * k)) < 60) { v.x += 2000; v.y += 2000; }
  if (car) Object.assign(car, { x: q.x - q.ty * k, y: q.y + q.tx * k, a: Math.atan2(q.ty, q.tx), z: undefined });
}
function wantedSim(seed = 9) {
  W.buildWorld('harbor-falcon-42', { render: false });
  const log = []; const sim = createSim({ offline: true, emit: (to, m) => log.push(m), random: W.rngFactory(seed) });
  const P = sim.addPlayer({ id: 'local', name: 'T' }); let q = 0; toDowntown(sim, P);
  const run = (c, n) => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30, ...c }]); sim.tick(1 / 30); } };
  return { sim, P, run, log };
}

test('traffic signals: opposing axes never both green, and traffic queues at red stop lines', () => {
  const { sim, run } = wantedSim();
  assert.ok(W.SIGNALS.length > 10, 'junctions get signals');
  for (const S of W.SIGNALS) for (let t = 0; t < 26; t += .25) assert.ok(!(W.signalState(S, t, 0) === 2 && W.signalState(S, t, 1) === 2), 'never green both ways');
  gridTraffic(3);
  run({}, 30 * 40);
  let stopped = 0;
  for (const v of W.vehicles) if (v.ai && v.ai.speed < 2) {
    const r = W.roadPaths[v.ai.ri]; if (!r) continue;
    for (const sg of r.signals || []) { const ahead = (sg.s - v.ai.s) * v.ai.dir - sg.stop; if (ahead > -5 && ahead < 60 && W.signalState(W.signalOf(sg.sig), sim.elapsed, sg.axis) !== 2) stopped++; }
  }
  assert.ok(stopped >= 2, `cars wait at red lights (${stopped})`);
});

test('wanted: a witnessed carjacking earns a star, police respond, and a boxed-in stop is a bust', () => {
  const { sim, P, run, log } = wantedSim();
  gridTraffic(2); run({}, 60);
  let best = null, bd = 1e9; for (const v of W.vehicles) if (v.ai) { const d = Math.hypot(v.x - P.x, v.y - P.y); if (d < bd) { bd = d; best = v; } }
  for (const p of W.peds.slice(0, 3)) { const ns = W.nearestRoadSample(best.x, best.y, 400); p.ri = ns.ri; p.s = ns.s; p.cross = null; }   // witnesses on the pavement
  run({}, 2);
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

test('wanted: jack a police car from its officer, run its siren, and it stays yours', () => {
  const { sim, P, run } = wantedSim(5);
  // your coupe isn't part of this: park it round the corner, so an arriving unit can't shove it into reach
  const coupe = sim.pkMap.get(W.SPAWN.pk); if (coupe) { coupe.x += 3000; coupe.y += 3000; }
  run({}, 30);
  P.wanted.heat = 30; P.wanted.level = 1; P.wanted.seen = true; P.wanted.lastSeen = { x: P.x, y: P.y };
  // wait on foot for a unit to pull up, and take its car the moment it's in reach
  let cop = null;
  for (let i = 0; i < 30 * 60 && !cop; i++) {
    run({}, 1);
    const reach = W.doorAt(P.x, P.y, 16, P.z) ? 30 : 70;   // by a door, E goes in unless a car is right there (v20.0)
    const near = v => Math.hypot(v.x - P.x, v.y - P.y);   // and E takes the nearest vehicle, so no passing car in between
    const B = sim.bots.find(b => b.mode === 'police' && Math.abs(b.vehicle.speed) < 25 && near(b.vehicle) < reach && W.vehicles.every(o => o === b.vehicle || near(o) > near(b.vehicle) + 25));
    if (B) cop = B.vehicle;
  }
  assert.ok(cop, 'a police unit pulls up');
  const units = sim.bots.filter(b => b.mode === 'police').length, heat = P.wanted.heat;
  sim.interact('local');
  assert.equal(P.vehicle, cop, 'dragged the officer out and took the cruiser');
  assert.ok(!sim.bots.some(b => b.vehicle === cop) && sim.bots.filter(b => b.mode === 'police').length === units - 1, 'that unit is out of the chase');
  assert.ok(cop.police && !cop.bot && cop.driver === 'local' && !cop.pursuit, 'a police car, lights off, now driven by you');
  assert.ok(P.wanted.heat > heat && P.wanted.level >= 2, `stealing it is a serious crime (${P.wanted.level} stars)`);
  sim.horn('local'); assert.ok(cop.pursuit, 'H puts the siren and lights on');
  sim.horn('local'); assert.ok(!cop.pursuit, 'and off');
  sim.horn('local');
  Object.assign(cop, { speed: 0, vx: 0, vy: 0 }); sim.interact('local');
  assert.ok(!P.vehicle && !cop.pursuit, 'getting out switches the siren off');
  const heat2 = P.wanted.heat; P.x = cop.x + 15; P.y = cop.y; P.z = undefined; sim.interact('local');
  assert.equal(P.vehicle, cop, 'back in');
  assert.ok(P.wanted.heat <= heat2, 'getting back into a car you already stole is no new crime');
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
  const v = sim.pkMap.get(W.SPAWN.pk); P.x = v.x + 15; P.y = v.y; sim.interact('local');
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
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 15; P.y = car.y; sim.interact('local');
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
  // a bin with open pavement on the side we run in from
  const clear = (p, k) => !W.solidAt(p.x + p.nx * k, p.y + p.ny * k, 10, 9, 0, 6);
  const bin = W.PROPS.find(p => p.k === 'bin' && !sim.knocked.has(p.id) && p.nx !== undefined && (clear(p, 30) || clear(p, -30)));
  const k = clear(bin, 30) ? 30 : -30;
  P.x = bin.x + bin.nx * k; P.y = bin.y + bin.ny * k; P.z = undefined; P.vx = P.vy = 0; run({ f: 1, h: Math.atan2(-bin.ny * k, -bin.nx * k), run: true }, 40);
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
      if (c && c.go && !prev?.go && c.c.sig >= 0 && W.signalState(W.signalOf(c.c.sig), sim.elapsed, c.c.axis) !== 0) badStart++;
      was.set(p, c ? { go: c.go } : null);
    }
  }
  assert.ok(crossed > 5, `pedestrians cross roads (${crossed})`);
  assert.equal(badStart, 0, 'nobody steps out while their road has a green or amber');
});

test('roadblocks: four stars put police cars across the road ahead, and they bust you if you stop there', () => {
  const { sim, P, run, log } = wantedSim(7);
  run({}, 10);
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 15; P.y = car.y; sim.interact('local');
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

test('urban fill: shops, banks, malls, parking, yards — clear of roads, buildings and each other', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const fill = W.buildings.filter(b => b.fill && b.kind !== 'pier'), core = W.buildings.filter(b => !b.fill);   // (viaduct piers: rail.test)
  const n = k => fill.filter(b => b[k]).length;
  assert.equal(n('mall'), 2, 'two shopping centres'); assert.ok(n('store') > 25, 'corner stores'); assert.ok(n('bank') >= 3 && n('bank') <= 12, 'a few banks');
  assert.ok(W.buildings.filter(b => b.deck).length >= 2, 'drive-in car parks downtown'); assert.ok(n('house') > 40, 'houses');
  const lots = k => W.LOTS.filter(l => l.k === k).length;
  for (const k of ['parking', 'scrap', 'vacant', 'plaza', 'garden', 'drive']) assert.ok(lots(k) > 0, `has ${k} lots`);
  const ov = (a, b, p = 0) => a.x < b.x + b.w + p && a.x + a.w > b.x - p && a.y < b.y + b.h + p && a.y + a.h > b.y - p;
  for (const b of fill) {
    assert.ok(W.rectClearOfRoads(b.x, b.y, b.w, b.h, 20), `fill building ${b.id} is off the street`);
    assert.ok(!core.some(c => ov(b, c)), `fill building ${b.id} doesn't overlap the original city`);
  }
  for (let i = 0; i < W.LOTS.length; i++) for (let j = i + 1; j < W.LOTS.length; j++) assert.ok(!ov(W.LOTS[i], W.LOTS[j]), `lots do not overlap (${W.LOTS[i].k} · ${W.LOTS[j].k})`);
  const parked = W.unitOf('S:0:0').parked.filter(c => c.lot);
  assert.ok(parked.length > 30 && parked.length <= 600, `cars parked in lots (${parked.length})`);
  for (const v of parked) assert.ok(!W.hitBuilding(v.x, v.y, 10, 6), 'parked cars are not inside buildings');
  assert.ok(W.buildings.every(b => b.front >= 0 && b.front <= 3), 'every building knows which side faces the street');
});

// Put the player's car on the street outside a car park's gate and steer it round the helix to
// the roof with a simple waypoint autopilot. Returns the highest level reached.
function deckLap(sim, run, P, b) {
  const D = b.deck, v = P.vehicle, A = D.W / 4, B = D.W * 3 / 4, T = W.DECK_T;
  const out = W.deckXY(b, (D.g0 + D.g1) / 2, -60), inn = W.deckXY(b, (D.g0 + D.g1) / 2, 60);
  Object.assign(v, { x: out.x, y: out.y, a: Math.atan2(inn.y - out.y, inn.x - out.x), speed: 0, vx: 0, vy: 0, z: undefined, air: false, damage: 0 });
  const wp = [[(D.g0 + D.g1) / 2, A]];
  for (let k = 0; k < D.n; k++) wp.push([D.L - T - 40, A], [D.L - T / 2, A + 40], [D.L - T / 2, B - 40], [D.L - T - 20, B], [T + 20, B], [T / 2, B - 40], [T / 2, A + 40], [T + 40, A]);
  let wi = 0, top = 0;
  for (let t = 0; t < 30 * 240 && wi < wp.length; t++) {
    const q = W.deckXY(b, wp[wi][0], wp[wi][1]), dx = q.x - v.x, dy = q.y - v.y;
    if (Math.hypot(dx, dy) < 45) { wi++; continue; }
    const err = W.angleWrap(Math.atan2(dy, dx) - v.a);
    run({ f: Math.abs(v.speed) > 140 ? 0 : .7, s: Math.max(-1, Math.min(1, err * 2.2)) }, 1);
    top = Math.max(top, W.deckSurface(b, v.x, v.y, v.z ?? 0).level);
  }
  return top;
}

test('car parks: drive in through the gate and lap up every level to the roof', () => {
  const { sim, P, run } = wantedSim(4);
  run({}, 3);
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 15; P.y = car.y; sim.interact('local');
  const decks = W.buildings.filter(b => b.deck);
  assert.ok(decks.length >= 2, `car parks in town (${decks.length})`);
  for (const b of decks) {
    const v = P.vehicle, lvl = deckLap(sim, run, P, b);
    assert.equal(lvl, b.deck.n, `deck ${b.id}: reached the roof (level ${lvl} of ${b.deck.n})`);
    assert.ok(W.inRect(v.x, v.y, b, 0) && v.onRoof && Math.abs(v.z - (b.top + 1.3)) < 6, `deck ${b.id}: driving on the roof (z ${v.z?.toFixed(1)} vs ${(b.top + 1.3).toFixed(1)})`);
    assert.ok(v.damage < 20, `deck ${b.id}: without hitting much (${v.damage.toFixed(1)})`);
  }
  // the walls hold: nothing gets in except through the gate, and the core splits the lanes
  const b = decks[0], D = b.deck, side = W.deckXY(b, D.L / 2, -30), mid = W.deckXY(b, D.L / 2, D.W / 2);
  assert.ok(W.solidAt(side.x + D.vx * 30, side.y + D.vy * 30, 20, 9, b.base, 2), 'the street wall away from the gate is solid');
  assert.ok(!W.solidAt(W.deckXY(b, (D.g0 + D.g1) / 2, 4).x, W.deckXY(b, (D.g0 + D.g1) / 2, 4).y, 20, 9, b.base, 2), 'the gate is open');
  assert.ok(W.solidAt(mid.x, mid.y, 20, 9, b.base + W.DECK_FH, 2), 'the core wall is solid on every floor');
  const lane = W.deckXY(b, D.L / 2, D.W / 4);
  assert.ok(!W.solidAt(lane.x, lane.y, 20, 9, b.base + W.DECK_FH, 2), 'the lanes are open');
});

test('parcels: homes with drives and back gardens, and a wide mix of everything else', () => {
  W.buildWorld('harbor-falcon-42', { render: false }); W.ensureAround([{ x: 0, y: 0 }], 14000);
  const lots = k => W.LOTS.filter(l => l.k === k), models = m => W.buildings.filter(b => b.model === m);
  // a home: its drive runs from the street side, the fenced garden is behind the house
  const homes = W.buildings.filter(b => b.driveLot);
  assert.ok(homes.length > 300, `plenty of homes with their own drive (${homes.length})`);
  let behind = 0;
  for (const h of homes.slice(0, 200)) {
    const g = h.garden, f = h.front, d = h.driveLot;
    // the garden is on the far side of the house from the side facing the street; the drive comes from that side
    const back = f === 0 ? g.y >= h.y + h.h : f === 1 ? g.y + g.h <= h.y : f === 2 ? g.x >= h.x + h.w : g.x + g.w <= h.x;
    const drive = f === 0 ? d.y < h.y + h.h / 2 : f === 1 ? d.y + d.h > h.y + h.h / 2 : f === 2 ? d.x < h.x + h.w / 2 : d.x + d.w > h.x + h.w / 2;
    if (back && drive) behind++;
  }
  assert.equal(behind, 200, 'gardens sit behind their houses, drives come in from the street side');
  assert.ok(lots('garden').every(l => l.fence && l.fence !== 'none'), 'gardens are fenced (picket, wood, hedge, wall …)');
  const fences = new Set(lots('garden').map(l => l.fence)); assert.ok(fences.size >= 5, `in several styles (${[...fences]})`);
  // what's in them
  const items = new Set(lots('garden').flatMap(l => l.items.map(i => i.t).concat(l.props.map(p => p.k))));
  for (const t of ['pool', 'tramp', 'swingset', 'patio', 'patioset', 'beds', 'line', 'kennel', 'bbq']) assert.ok(items.has(t), `some gardens have a ${t}`);
  assert.ok(models('shed').length > 50 && models('garage').length > 50, 'sheds and garages');
  // the rest of the catalogue turns up around town
  for (const k of ['forecourt', 'court', 'playground', 'allotment', 'cemetery', 'containers', 'storage', 'depot', 'site', 'trailers', 'green']) assert.ok(lots(k).length > 0, `has ${k}`);
  for (const m of ['church', 'steeple', 'container', 'storage', 'frame', 'cabin', 'mobile', 'island', 'diner']) assert.ok(models(m).length > 0, `has ${m} buildings`);
  assert.ok(W.buildings.some(b => b.terrace) && W.buildings.some(b => b.apts), 'terraces and flats');
  // parcel parts stay inside their parcel's lots or clear of the street, and nothing overlaps
  for (const b of W.buildings.filter(b => b.part)) assert.ok(W.rectClearOfRoads(b.x, b.y, b.w, b.h, 10), `parcel part ${b.model} is off the street`);
  const ov = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const parts = W.buildings.filter(b => b.fill);
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (ov(parts[i], parts[j])) {
    const a = parts[i], b = parts[j], touch = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) < .01 || Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) < .01;
    assert.ok(touch, `buildings ${a.model || a.kind} and ${b.model || b.kind} don't overlap (terraces only touch)`);
  }
  // and the countryside: farms get gardens, silos, farmyards; billboards by the highways
  W.ensureAround([{ x: 0, y: 0 }], 30000);
  assert.ok(models('silo').length > 3 && lots('farmyard').length > 3, 'farms with silos and farmyards');
  assert.ok(lots('verge').some(l => l.items.some(i => i.t === 'billboard')), 'billboards along the highways');
});

test('fences: cars go through wood, picket and hedges, brick walls stop slow cars, and breaks respawn', () => {
  const { sim, P, run } = wantedSim(3);
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 18; P.y = car.y; sim.interact('local'); const v = P.vehicle;
  // a fence side with open ground outside and inside, for a clean run at it
  // (and no other fence across the run-up or just inside)
  const segs = W.LOTS.filter(l => l.fence).flatMap(l => W.fenceSegs(l));
  const lotOf = k => k.slice(0, k.lastIndexOf(':')), otherFence = (g, x, y) => segs.some(q => lotOf(q.key) !== lotOf(g.key) && (() => { const ux = q.x1 - q.x0, uy = q.y1 - q.y0, l2 = ux * ux + uy * uy || 1, t = Math.max(0, Math.min(1, ((x - q.x0) * ux + (y - q.y0) * uy) / l2)); return Math.hypot(q.x0 + ux * t - x, q.y0 + uy * t - y) < 16; })());
  const clear = (g, L) => { const mx = (g.x0 + g.x1) / 2, my = (g.y0 + g.y1) / 2; for (let d = 8; d <= 120; d += 8) if (W.solidAt(mx + g.nx * d, my + g.ny * d, 24, 12, 0, 2) || otherFence(g, mx + g.nx * d, my + g.ny * d)) return false; for (let d = 6; d <= 40; d += 6) if (W.solidAt(mx - g.nx * d, my - g.ny * d, 24, 12, 0, 2) || otherFence(g, mx - g.nx * d, my - g.ny * d)) return false; return true; };
  const drive = (g, sp, f) => { const mx = (g.x0 + g.x1) / 2, my = (g.y0 + g.y1) / 2, a = Math.atan2(-g.ny, -g.nx); sim.broken.clear(); Object.assign(v, { x: mx + g.nx * 70, y: my + g.ny * 70, a, z: undefined, speed: sp, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, damage: 0, air: false }); run({ f }, f ? 30 : 150); return (v.x - mx) * g.nx + (v.y - my) * g.ny < 0; };
  for (const kind of ['wood', 'picket', 'hedge', 'wall']) {
    let g = null; const L = W.LOTS.find(l => l.fence === kind && (g = W.fenceSegs(l).find(q => clear(q, l))));
    assert.ok(L, `a ${kind} fence to try`);
    assert.ok(drive(g, 160, 1) && sim.broken.size > 0, `${kind}: a fast car goes through and breaks it`);
    assert.ok([...sim.broken.keys()].every(k => W.fenceSegOf(k)), `${kind}: every break names a real segment`);
    if (kind === 'wall') { assert.ok(!drive(g, 60, 0) && sim.broken.size === 0, 'a car at about 20 km/h is stopped by a brick wall'); }
    else { drive(g, 15, 0); assert.ok(sim.broken.size > 0, `${kind}: even a slow car pushes into it`); }
  }
  // a broken segment stands again once nobody is around
  const [key] = sim.broken.keys(); P.vehicle.x += 20000; sim.tick(1 / 30);
  run({}, 30 * 190);
  assert.ok(!sim.broken.has(key), 'broken fences are put back after a while');
});

test('drive-up places: gas station patch-up, shop hold-ups, dealer test drives and diner food runs', () => {
  const { sim, P, run } = wantedSim(7);
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 18; P.y = car.y; sim.interact('local'); const v = P.vehicle;
  P.cash = 5000;
  // gas station: stop under the canopy
  const fc = W.LOTS.find(l => l.k === 'forecourt' && l.canopy); assert.ok(fc, 'a gas station');
  Object.assign(v, { x: fc.canopy.x + fc.canopy.w / 2, y: fc.canopy.y + fc.canopy.h / 2, z: undefined, speed: 0, vx: 0, vy: 0, damage: .6 });
  run({}, 60);
  assert.ok(Math.abs(v.damage - .25) < .01 && P.cash < 5000, `patched up at the pumps (damage ${v.damage.toFixed(2)}, cash ${P.cash})`);
  // hold up its shop on foot
  sim.interact('local'); assert.equal(P.vehicle, null, 'out of the car');
  const shop = W.buildings.find(b => b.gasShop), door = W.shopDoor(shop, shop.x + shop.w / 2, shop.y + shop.h / 2);
  Object.assign(P, { x: door.x, y: door.y, z: undefined }); const cash = P.cash; P.vehicle = null;
  // (park our car well away so the hold-up isn't mistaken for getting in)
  Object.assign(v, { x: v.x + 400, y: v.y });
  sim.interact('local'); assert.ok(P.inside && P.inside.I.till, 'E at the shop door: inside (v20.0)');
  { const T = P.inside.I.till; P.ix = T.x; P.iy = T.y; }
  sim.interact('local');
  assert.ok(P.cash > cash && P.wanted.level >= 2, `held up the till (+$${P.cash - cash}, ${P.wanted.level} stars)`);
  const c2 = P.cash; sim.interact('local'); assert.equal(P.cash, c2, 'the same shop can’t be robbed again straight away');
  P.wanted.level = 0; P.wanted.heat = 0;
  P.ix = P.inside.I.exit.x; P.iy = P.inside.I.D - 4; sim.interact('local'); assert.ok(!P.inside, 'and out');
  // dealer: a test drive, then buy it
  const lot = W.LOTS.find(l => l.dealer); assert.ok(lot, 'a car dealer');
  const sale = [...sim.pkMap.values()].find(c => c.sale && W.inRect(c.x, c.y, lot, 0)); assert.ok(sale, 'a car for sale on the forecourt');
  Object.assign(P, { x: sale.x, y: sale.y }); sim.interact('local'); assert.equal(P.vehicle, sale, 'in the dealer’s car');
  assert.ok(sim.statusFor('local').sale?.price > 0, 'the HUD knows it’s for sale');
  const g0 = P.garage.length, price = sale.sale; sim.garage('local', { op: 'buy' });
  assert.ok(P.garage.length === g0 + 1 && sale.owner === 'local' && !sale.sale, `bought it for $${price}`);
  // …and driving another one off the lot is theft
  const other = [...sim.pkMap.values()].find(c => c.sale && c !== sale && W.inRect(c.x, c.y, lot, 0));
  if (other) {
    sim.interact('local'); Object.assign(P, { x: other.x, y: other.y }); sim.interact('local'); assert.equal(P.vehicle, other, 'test-driving another');
    Object.assign(other, { x: other.x + 900, y: other.y }); run({}, 3);
    assert.ok(P.wanted.heat > 0 && !other.sale, 'not bringing it back is theft');
  }
  // diner: stop at its window, take the order, deliver it
  P.wanted.level = 0; P.wanted.heat = 0;
  const diner = W.buildings.find(b => b.model === 'diner'); assert.ok(diner, 'a diner');
  const d = W.shopDoor(diner, diner.x + diner.w / 2, diner.y + diner.h / 2), veh = P.vehicle;
  Object.assign(veh, { x: d.x, y: d.y, speed: 0, vx: 0, vy: 0, z: undefined });
  run({}, 60);
  assert.equal(P.job.kind, 'food', 'an order to deliver');
  const tg = P.job.target, before = P.cash;
  Object.assign(veh, { x: tg.x, y: tg.y, speed: 0, vx: 0, vy: 0 }); run({}, 3);
  assert.ok(P.cash > before && P.job.state === 'idle', `food delivered (+$${P.cash - before})`);
  // stunt yards have ramps of their own
  W.ensureAround([{ x: 0, y: 0 }], 14000);
  assert.ok(W.RAMPS.some(r => r.style === 'container') && W.RAMPS.some(r => r.style === 'planks'), 'container and plank ramps in the yards');
});

test('on foot: a jog for a walk, a real sprint for a run, and a stride that lengthens with speed', () => {
  const { sim, P, run } = wantedSim(2);
  run({}, 3);
  run({ f: 1, h: P.a, run: true }, 30);
  assert.ok(Math.hypot(P.vx, P.vy) > FOOT_RUN * .9 || Math.hypot(P.vx, P.vy) === 0, 'running reaches ~11 m/s (unless blocked)');
  assert.equal(FOOT_WALK, 62); assert.equal(FOOT_RUN, 115);   // (v17.5: the old run is the walk now)
  const steps = sp => strideRate(sp) / (2 * Math.PI) * 2;               // steps per second
  const len = sp => sp / steps(sp) / 10;                                 // metres per step
  assert.ok(len(FOOT_RUN) > 2.3 && len(FOOT_RUN) < 3.0, `sprinting step ≈ ${len(FOOT_RUN).toFixed(2)} m`);
  assert.ok(len(FOOT_WALK) > 1.5 && len(FOOT_WALK) < 2.2, `jogging step ≈ ${len(FOOT_WALK).toFixed(2)} m`);
  assert.ok(steps(FOOT_RUN) < 4.6 && steps(FOOT_RUN) > steps(FOOT_WALK), `sprint cadence ${steps(FOOT_RUN).toFixed(1)} steps/s, quicker than the jog's but not a shuffle`);
});

// ---------------------------------------------------------------- v11
import { weatherAt, fixedWeather, lightningAt, flashLevel, WEATHER_KINDS } from '../src/weather.js';
import { setWetness, getWetness } from '../src/physics.js';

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
    const car = spawnCar();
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

test('city density: thinner fill on request, same street plan, deterministic', () => {
  const out = {}, streets = {};
  for (const d of ['full', 'medium', 'light', 'off']) { out[d] = W.buildWorld('harbor-falcon-42', { render: false, fill: d }); streets[d] = W.roadPaths.filter(Boolean).map(r => r.name + Math.round(r.len)).join(); }
  assert.equal(new Set(Object.values(streets)).size, 1, 'every density shares one street plan');
  assert.equal(new Set(Object.values(out).map(f => f.spawn.x + ',' + f.spawn.y)).size, 1, 'and one spawn point');
  assert.ok(out.full.buildings > out.medium.buildings && out.medium.buildings > out.light.buildings && out.light.buildings > out.off.buildings);
  assert.equal(out.medium.density, 'medium');
  assert.equal(W.buildWorld('harbor-falcon-42', { render: false, fill: 'medium' }).hash, out.medium.hash, 'deterministic');
  assert.equal(W.buildWorld('harbor-falcon-42', { render: false, fill: 'bogus' }).hash, out.full.hash, 'unknown → full');
  assert.equal(W.buildWorld('harbor-falcon-42', { render: false }).hash, out.full.hash);
});

// ---------------------------------------------------------------- v12: the endless world
const unitHashes = () => new Map(W.loadedUnits().map(u => [u.key, u.hash]));

test('endless world: every unit is the same whatever order it is generated in', () => {
  const seed = 'harbor-falcon-42', a = [{ x: 0, y: 0 }], b = [{ x: 30000, y: 0 }], c = [{ x: -15000, y: 32000 }];
  W.buildWorld(seed, { render: false }); W.ensureAround([...a, ...b, ...c], 9000);
  const first = unitHashes();
  W.buildWorld(seed, { render: false, pinSpawn: true }); W.ensureAround(c, 9000); W.ensureAround([...c, ...b], 9000); W.ensureAround([...c, ...b, ...a], 9000);
  const second = unitHashes();
  let same = 0;
  for (const [k, h] of first) if (second.has(k)) { assert.equal(second.get(k), h, `unit ${k}`); same++; }
  assert.ok(same > 20, `compared ${same} units`);
  assert.ok([...first.keys()].some(k => k[0] === 'H') && [...first.keys()].some(k => k[0] === 'C'), 'highways and countryside chunks are units too');
});

test('endless world: towns spread out in every direction, joined by highways', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const kinds = new Set(), names = new Set();
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const S = W.settlement(i, j); kinds.add(S.kind); names.add(S.name); assert.ok(Number.isFinite(S.cx) && Number.isFinite(S.cy)); }
  assert.deepEqual([...kinds].sort(), ['airfield', 'city', 'town', 'village']);
  assert.ok(names.size > 120, `towns are named (${names.size} names for 169 places)`);
  const far = W.settlement(70, -55); assert.ok(Math.abs(far.cx - 70 * W.SET_CELL) < W.SET_CELL / 2, 'a town 210 km away is where the lattice says');
  // drive the graph: from downtown Port Meridian to the next place east and south
  W.ensureAround([{ x: 0, y: 0 }, { x: W.SET_CELL, y: 0 }, { x: 0, y: W.SET_CELL }], 4000);
  W.ensureAround([{ x: W.SET_CELL / 2, y: 0 }, { x: 0, y: W.SET_CELL / 2 }, { x: 0, y: 0 }, { x: W.SET_CELL, y: 0 }, { x: 0, y: W.SET_CELL }], 22000);
  const from = W.nearestRoadSample(W.SPAWN.x, W.SPAWN.y, 400);
  for (const [i, j] of [[1, 0], [0, 1]]) {
    const S = W.settlement(i, j), to = W.nearestRoadSample(S.cx, S.cy, 1200);
    assert.ok(to, `${S.name} has streets`);
    const route = W.findRoute(from.ri, from.s, to.ri, to.s);
    assert.ok(route, `a road route reaches ${S.name}`);
  }
  const H = W.highway(0, 0, 0);
  assert.ok(/^(HWY|ROUTE) \d+$/.test(H.name), H.name);
  assert.ok(W.roadPaths.some(r => r && r.name === H.name && (r.kind === 'highway' || r.kind === 'country')), 'the highway is drivable');
});

test('endless world: units unload cleanly — no dangling junctions or slots', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  W.ensureAround([{ x: 0, y: 0 }], 9000);
  const base = W.unitStats();
  W.ensureAround([{ x: 0, y: 0 }, { x: 30000, y: 0 }], 9000);
  assert.ok(W.unitStats().roads > base.roads);
  W.setKeepRadius(12000); W.ensureAround([{ x: 0, y: 0 }], 9000);
  for (let k = 0; k < 4; k++) W.streamWorld([{ x: 0, y: 0 }], { load: 9000, keep: 12000, budget: Infinity });
  const after = W.unitStats();
  assert.equal(after.roads, base.roads, 'the east is gone again'); assert.equal(after.buildings, base.buildings);
  for (const r of W.roadPaths) if (r) for (const j of r.junctions || []) assert.ok(W.roadPaths[j.to], `road ${r.index} links only to loaded roads`);
  W.setKeepRadius(15000);
});

test('endless world: the ground is finite and walkable everywhere; no world edge', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < 120; k++) { const x = (k * 7919 % 4001 - 2000) * 1300, y = (k * 104729 % 3989 - 1994) * 1300, z = W.terrainHeight(x, y); /* 120 spots across 5,000 km: each one cold (its towns, roads, lines and lakes all built from nothing, ~1 s apiece) */ assert.ok(Number.isFinite(z)); lo = Math.min(lo, z); hi = Math.max(hi, z); }
  assert.ok(lo >= -60 && hi <= 1400 && hi - lo > 500, `plains to high hills (${lo.toFixed(0)}…${hi.toFixed(0)})`);
  // every kind of land turns up, and the hill country is much steeper than the plains
  const slope = { plains: [], rolling: [], hills: [], 'high hills': [] };
  for (let k = 0; k < 3000; k++) { const x = (k * 7919 % 2003 - 1000) * 180, y = (k * 104729 % 1999 - 1000) * 180, z = W.terrainHeight(x, y); slope[W.biomeName(x, y)].push(Math.hypot(W.terrainHeight(x + 30, y) - z, W.terrainHeight(x, y + 30) - z) / 30); }
  const mean = a => a.reduce((p, q) => p + q, 0) / Math.max(1, a.length);
  for (const k in slope) assert.ok(slope[k].length > 200, `${k}: ${slope[k].length} samples`);
  assert.ok(mean(slope.plains) < .025 && mean(slope['high hills']) > .1 && mean(slope.hills) > mean(slope.rolling), `mean slopes ${Object.entries(slope).map(([k, a]) => k + ' ' + (mean(a) * 100).toFixed(1) + '%').join(', ')}`);
  const far = W.settlement(-40, 33); W.ensureAround([{ x: far.cx, y: far.cy }], 3000);
  const r = W.nearestRoadSample(far.cx, far.cy, 1500); assert.ok(r, `${far.name}, 120 km from home, is built on demand`);
  assert.ok(W.townAt(far.cx, far.cy) === far.name || W.regionName(far.cx, far.cy).includes(far.name));
});

test('you start back in town: by your coupe in the airport car park, with a drive into town', () => {
  const { sim, P } = (() => { W.buildWorld('harbor-falcon-42', { render: false }); const sim = createSim({ offline: true, emit: () => {}, random: W.rngFactory(2) }); return { sim, P: sim.addPlayer({ id: 'local', name: 'T' }) }; })();
  const A = W.layoutAt(0, 0).airport, car = sim.pkMap.get(W.SPAWN.pk);
  assert.ok(A.lot && W.areaKind(P.x, P.y) === 'airport' && P.x > A.lot.x && P.x < A.lot.x + A.lot.w, 'standing in the airport car park');
  assert.ok(car && car.type === 'sport' && Math.hypot(car.x - P.x, car.y - P.y) < 30, 'by the red coupe');
  for (const v of W.vehicles) if (v !== car) assert.ok(Math.hypot(v.x - P.x, v.y - P.y) > 50, 'nothing else parked within reach');
  sim.interact('local'); assert.equal(P.vehicle, car, 'E gets you into your own car');
  const drive = W.roadPaths.find(r => r && r.name === 'PORT MERIDIAN AIRPORT DRIVE');
  assert.ok(drive && W.findRoute(drive.index, drive.len, W.nearestRoadSample(0, 0, 900).ri, 0), 'the airport drive joins the streets');
});

test('aviation: planes, jets and helicopters at the airport; throttle lever, hover, bail out under a parachute', () => {
  const { sim, P, run } = wantedSim(3); W.ensureAround([{ x: 0, y: 0 }], 9000);
  const parked = W.unitOf('S:0:0').parked.filter(c => W.AIR.has(c.type)), kinds = new Set(parked.map(c => c.type));
  assert.ok(kinds.has('plane') && kinds.has('jet') && kinds.has('heli'), `the airport has ${[...kinds].join(', ')}`);
  assert.ok(W.layoutAt(0, 0).airport.pads.length >= 1, 'helipads');
  const board = type => { if (P.vehicle) { P.vehicle.speed = 0; P.vehicle.alt = 0; sim.interact('local'); } const c = parked.find(q => q.type === type); P.x = c.x + 5; P.y = c.y; P.z = undefined; P.chute = false; run({}, 5); sim.interact('local'); assert.ok(P.vehicle && P.vehicle.type === type, `boarded the ${type}`); return P.vehicle; };
  // the jet: W moves the lever and it stays; the speed follows the lever without holding anything
  const jet = board('jet'), R = W.layoutAt(0, 0).RUNWAYS[0]; Object.assign(jet, { x: R.x + 1500, y: R.y + R.h / 2, a: 0 });
  run({ f: 1 }, 45); const lever = jet.thr; assert.ok(lever > .4 && lever < .7, `lever at ${lever.toFixed(2)} after 1.5 s of W`);
  run({}, 150); assert.ok(Math.abs(jet.thr - lever) < 1e-9 && Math.abs(jet.speed - lever * W.TYPES.jet.max) < 20, `cruising at ${jet.speed.toFixed(0)} with the lever left at ${jet.thr.toFixed(2)}`);
  run({ f: 1 }, 60); run({ hb: true }, 90); assert.ok(jet.alt > 200, `jet climbed to ${jet.alt.toFixed(0)}`);
  const alt = jet.alt; run({}, 60); assert.ok(Math.abs(jet.alt - alt) < 60, 'level flight holds its height');
  run({ f: -1 }, 120); run({}, 30 * 16); assert.ok(jet.alt < alt - 50, `throttled back to ${jet.speed.toFixed(0)}, below stall speed, it sinks`);
  // the helicopter: lifts on SPACE, hovers where it's left, turns on the spot
  const heli = board('heli'); run({ f: 1 }, 30); assert.ok(Math.abs(heli.speed) < 5, 'no rolling about on the ground');
  run({ hb: true }, 120); assert.ok(heli.alt > 150, `helicopter up to ${heli.alt.toFixed(0)}`);
  const hov = heli.alt, a0 = heli.a; run({ s: 1 }, 30); run({}, 60); assert.ok(Math.abs(heli.alt - hov) < 40 && Math.abs(heli.speed) < 5 && Math.abs(heli.a - a0) > .5, 'it hovers and turns on the spot');
  // bail out: a parachute brings you down slowly; the helicopter comes down on its own and is a wreck
  sim.bail('local'); assert.ok(!P.vehicle && P.chute && heli.pilotless, 'bailed out under a canopy');
  let fastest = 0; for (let i = 0; i < 30 * 30 && P.chute; i++) { run({ f: 1 }, 1); fastest = Math.min(fastest, P.vz || 0); }
  assert.ok(!P.chute && fastest > -60, `landed, falling no faster than ${(-fastest).toFixed(0)} units/s`);
  run({}, 30 * 10); assert.ok(!heli.pilotless && heli.damage >= 1, 'the empty helicopter crashed');
  // on the ground E just gets you out; in the air a tap says how
  const plane = board('plane'); plane.alt = 300; plane.speed = 400; plane.thr = .8; sim.interact('local'); assert.ok(P.vehicle === plane, 'no stepping out in mid-air');
});

test('terrain: highways and country roads are graded through the hills, and runways are level', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  let maxG = 0, maxX = 0, hilly = 0;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const d of [0, 1]) {
    const H = W.highway(i, j, d);
    for (let k = 0; k + 3 < H.pts.length; k += 3) {
      const a = H.pts[k], b = H.pts[k + 3], l = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l, h = H.width / 2;
      const za = W.terrainHeight(a.x, a.y), zb = W.terrainHeight(b.x, b.y);
      maxG = Math.max(maxG, Math.abs(zb - za) / l);
      maxX = Math.max(maxX, Math.abs(W.terrainHeight(a.x + nx * h, a.y + ny * h) - W.terrainHeight(a.x - nx * h, a.y - ny * h)) / (2 * h));
      if (W.biomeName(a.x, a.y) === 'high hills') hilly++;
    }
  }
  assert.ok(hilly > 100, `${hilly} samples of road through high hills`);
  assert.ok(maxG < .2 && maxX < .03, `steepest grade ${(maxG * 100).toFixed(1)}%, most sideways tilt ${(maxX * 100).toFixed(1)}%`);
  W.ensureAround([{ x: 0, y: 0 }], 9000);
  const rw = W.layoutAt(0, 0).RUNWAYS[0], zs = [];
  for (let t = 0; t <= 1; t += .05) zs.push(W.terrainHeight(rw.x + rw.w * t, rw.y + rw.h / 2));
  assert.ok(Math.max(...zs) - Math.min(...zs) < 8, `runway rises ${(Math.max(...zs) - Math.min(...zs)).toFixed(1)} over its length`);
});

test('countryside: farms, fields and woods between the towns', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  let fields = 0, farms = 0, trees = 0, chunks = 0;
  for (let i = 0; i < 4; i++) {
    W.ensureAround([{ x: W.SET_CELL * (i + .5), y: W.SET_CELL * .5 }], 9000);
    for (const u of W.loadedUnits()) if (u.kind === 'chunk') chunks++;
  }
  fields = W.LOTS.filter(l => l.k === 'field').length; farms = W.buildings.filter(b => b.farm).length; trees = W.trees.length;
  assert.ok(chunks > 10, `${chunks} countryside chunks`);
  assert.ok(fields > 3 && farms > 2 && trees > 500, `fields ${fields}, farm buildings ${farms}, trees ${trees}`);
  const open = W.loadedUnits().find(u => u.kind === 'chunk' && !W.settlementsNear(u.box).length), ox = open.box.x + open.box.w / 2, oy = open.box.y + open.box.h / 2;
  assert.equal(W.areaKind(ox, oy), 'country', 'out between the towns it is countryside');
  assert.equal(W.townAt(ox, oy), W.regionName(ox, oy), 'named after its region');
  // highways out in the country have verges, not pavements
  const H = W.roadPaths.find(r => r && r.kind === 'highway'), rural = W.roadPieces.filter(p => p.road === H && p.verge);
  if (H) assert.ok(rural.length > 0, 'rural stretches have verges');
});

test('streaming sim: traffic and pedestrians follow a player across the map', () => {
  W.buildWorld('harbor-falcon-42', { render: false, pinSpawn: true });
  const sim = createSim({ offline: false, emit: () => {}, stream: true, streamBudget: Infinity });
  const P = sim.addPlayer({ id: 1, name: 'far' });
  const H = W.highway(0, 0, 0), mid = H.pts[Math.floor(H.pts.length / 2)];
  P.vehicle = null; P.x = mid.x + 200; P.y = mid.y + 200; P.frozen = true;
  for (let i = 0; i < 30 * 8; i++) { P.x = mid.x + 200; P.y = mid.y + 200; sim.tick(1 / 30); }
  assert.ok(W.isLoadedAt(P.x, P.y), 'the land under the player is generated');
  const near = W.vehicles.filter(v => !v.dormant && Math.hypot(v.x - P.x, v.y - P.y) < 6000);
  assert.ok(near.some(v => v.ai), `traffic out on ${H.name} (${near.length} cars nearby)`);
  for (const v of W.vehicles) if (v.ai) assert.ok(W.roadPaths[v.ai.ri], 'AI drives only on loaded roads');
  for (const p of W.peds) assert.ok(W.roadPaths[p.ri], 'pedestrians walk only on loaded roads');
  assert.ok(W.unitOf('S:0:0'), 'the server keeps the spawn city');
  sim.dispose && sim.dispose();
});

test('the plane banks into its turns: the wing on the inside of the turn drops', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  for (const s of [1, -1]) {
    const pl = W.addVehicle('plane', 15000, 15000, 0), P = createPlayerState({ id: 1 }); P.vehicle = pl; Object.assign(pl, { speed: 400, alt: 1500 });   // out over the country, well clear of towers
    const a0 = pl.a;
    for (let i = 0; i < 60; i++) stepPlayer(P, { f: 1, s, h: 0, run: false, hb: true, dn: false }, 1 / 30, {});
    const turned = Math.sign(Math.atan2(Math.sin(pl.a - a0), Math.cos(pl.a - a0)));   // + means toward the body's right-hand axis
    const rz = vehAxes(pl).r[2];                                                        // > 0: right-hand wing up
    assert.ok(turned !== 0 && Math.abs(rz) > .1, 'it turns and banks');
    assert.equal(Math.sign(rz), -turned, `steer ${s}: the inside wing is the low one`);
  }
});

test('dirt tracks: houses and lots set back from the street are joined to a road', () => {
  W.buildWorld('harbor-falcon-42', { render: false }); W.ensureAround([{ x: 0, y: 0 }], 14000);   // with the highways out of town
  const u = W.unitOf('S:0:0'), L = u.layout;
  assert.ok(u.lanes.length > 300 && u.lanes.some(l => l.kind === 'drive') && u.lanes.some(l => l.kind === 'lane'), `${u.lanes.length} tracks and drives`);
  // every track ends on a road or on another track
  let ends = 0;
  for (const l of u.lanes) {
    const e = l.pts[l.pts.length - 1], ns = W.nearestRoadSample(e.x, e.y, 200);
    const onRoad = ns && Math.hypot(ns.x - e.x, ns.y - e.y) < W.roadPaths[ns.ri].half + 6;
    const onTrack = u.lanes.some(o => o !== l && o.pts.some((p, i) => i && segD(e, o.pts[i - 1], p) < o.wid / 2 + 3));
    if (onRoad || onTrack) ends++;
  }
  assert.ok(ends / u.lanes.length > .99, `tracks lead somewhere (${ends}/${u.lanes.length})`);
  // and no track runs through a building other than its own
  let through = 0;
  for (const l of u.lanes) for (let i = 1; i < l.pts.length; i++) { const a = l.pts[i - 1], b = l.pts[i], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 20);
    for (let k = 2; k < n - 1; k++) { const x = a.x + (b.x - a.x) * k / n, y = a.y + (b.y - a.y) * k / n; if (W.hitBuilding(x, y, 2, 2) && !W.hitBuilding(l.pts[0].x, l.pts[0].y, 14, 14)) through++; } }
  assert.equal(through, 0, 'tracks go round buildings');
  // almost every house set back more than ~4 m has one at its door
  let need = 0, served = 0;
  for (const b of u.buildings) { if (!b.house || W.inRect(b.x + b.w / 2, b.y + b.h / 2, L.dtBox, 0)) continue;
    const ns = W.nearestRoadSample(b.x + b.w / 2, b.y + b.h / 2, 3000); if (!ns) continue; const dx = Math.max(b.x - ns.x, 0, ns.x - (b.x + b.w)), dy = Math.max(b.y - ns.y, 0, ns.y - (b.y + b.h));
    if (Math.hypot(dx, dy) - W.roadPaths[ns.ri].half < 40) continue; need++;
    // a track at its door, or its own drive, which reaches the road or a track
    const R = b.driveLot || b, near = (x, y) => { const q = W.nearestRoadSample(x, y, 300); return W.onLane(x, y, 4) || (q && Math.hypot(q.x - x, q.y - y) < W.roadPaths[q.ri].half + 60); };
    let ok = false; for (let t = 0; t <= 1 && !ok; t += .1) for (const [x, y] of [[R.x + R.w * t, R.y - 12], [R.x + R.w * t, R.y + R.h + 12], [R.x - 12, R.y + R.h * t], [R.x + R.w + 12, R.y + R.h * t]]) if (b.driveLot ? near(x, y) : W.onLane(x, y, 4)) ok = true;
    if (ok) served++; }
  assert.ok(need > 50 && served / need > .95, `houses away from the street have a way in (${served}/${need})`);
  assert.ok(!W.trees.some(t => W.onLane(t.x, t.y, 0)), 'no trees on the tracks');
});
function segD(p, a, b) { const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)); return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t); }

test('roofs are solid for the plane: land on one, taxi, take off again, or roll off the edge', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const b = W.buildings.filter(q => !q.fill && q.kind === 'block' && q.w > 250 && q.h > 180 && q.H < 300 && alone(q)).sort((p, q) => q.w * q.h - p.w * p.h)[0];
  assert.ok(b, 'a big flat roof to land on');
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, roofAlt = b.top + 1.3 - W.groundZ(cx, cy);
  const pl = W.addVehicle('plane', cx - b.w / 2 + 60, cy, 0), P = createPlayerState({ id: 1 }); P.vehicle = pl;
  Object.assign(pl, { alt: roofAlt + 150, speed: 0 });
  const step = (c, n) => { for (let i = 0; i < n; i++) stepPlayer(P, { f: 0, s: 0, h: 0, run: false, hb: false, dn: false, ...c }, 1 / 30, {}); };
  step({ dn: true }, 90);                                       // settle down onto the roof
  const absZ = () => W.groundZ(pl.x, pl.y) + pl.alt;
  assert.ok(Math.abs(absZ() - (b.top + 1.3)) < .5, `it rests on the roof (${(absZ() / 10).toFixed(1)} m vs roof ${(b.top / 10).toFixed(1)} m)`);
  assert.ok(pl.onRoof, 'and knows it is on a roof');
  assert.ok(Math.abs(planeHeight(pl)) < .5);
  const x0 = pl.x; step({ f: .6 }, 45);
  assert.ok(pl.x > x0 + 20, 'it can taxi across the roof (not stuck)');
  assert.ok(absZ() >= b.top + .8, 'without sinking into it');
  step({ f: 1, hb: true }, 60);                                 // and take off from it
  assert.ok(planeHeight(pl) > 20, `airborne again (${(planeHeight(pl) / 10).toFixed(1)} m above the floor)`);
  // a plane that somehow ended up inside a building is lifted out onto the roof
  Object.assign(pl, { x: cx, y: cy, alt: 10, speed: 0, vx: 0, vy: 0 }); step({}, 2);
  assert.ok(absZ() >= b.top + .8 && pl.onRoof, 'lifted out of the building');
  // below the roofline a building is still a wall
  Object.assign(pl, { x: b.x - 120, y: cy, a: 0, alt: 20, speed: 300, vx: 300, vy: 0, damage: 0 }); step({ f: 1 }, 30);
  assert.ok(pl.x < b.x, 'flying low into the side of it stops you');
});

test('people on roofs: get out of the plane up there, walk about, step off the edge and drop', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const sim = createSim({ offline: true, emit: () => {}, random: W.rngFactory(3) });
  const P = sim.addPlayer({ id: 'local', name: 'T' }); let q = 0;
  const run = (c, n) => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30, f: 0, s: 0, h: 0, ...c }]); sim.tick(1 / 30); } };
  run({}, 2);
  const b = W.buildings.filter(o => !o.fill && !o.deck && o.kind === 'block' && o.w > 250 && o.h > 180 && o.H > 80 && o.H < 300 && alone(o)).sort((m, n) => n.w * n.h - m.w * m.h)[0];
  const pl = W.vehicles.find(v => v.type === 'plane'), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  Object.assign(pl, { x: cx, y: cy, a: 0, alt: b.top + 1.3 - W.groundZ(cx, cy), speed: 0, vx: 0, vy: 0 });
  P.vehicle = null; P.x = cx; P.y = cy; P.z = b.top + 1.3; sim.interact('local');
  assert.equal(P.vehicle, pl, 'you can climb into a plane on the roof you are standing on');
  run({}, 5); sim.interact('local');
  assert.equal(P.vehicle, null, 'and get out again up there');
  assert.ok(Math.abs(P.z - (b.top + 1.3)) < 1, `standing on the roof (${(P.z / 10).toFixed(1)} m, roof ${(b.top / 10).toFixed(1)} m)`);
  run({ f: 1, h: Math.PI / 2 }, 20);                                   // stroll across the roof
  assert.ok(W.inRect(P.x, P.y, b, 0) && Math.abs(P.z - (b.top + 1.3)) < 1, 'walking about on it');
  run({ f: 1, h: 0, run: true }, 30 * 12);                             // run east until we go over the edge
  const g = W.groundZ(P.x, P.y);
  assert.ok(!W.inRect(P.x, P.y, b, 0) && P.z - g < 8, `dropped off the edge to the ground (${((P.z - g) / 10).toFixed(1)} m up)`);
  // from the street, the building is a wall again and the plane up top is out of reach
  const wx = b.x - 25; P.x = wx; P.y = cy; P.z = undefined; run({ f: 1, h: 0 }, 30);
  assert.ok(P.x < b.x, 'a wall from street level');
  P.x = pl.x - 40; P.y = pl.y; sim.interact('local');
  assert.equal(P.vehicle, null, 'no climbing into a plane on the roof above you');
});

test('snapshot carries feet height for you and for other players', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const P = createPlayerState({ id: 9 }); Object.assign(P, { x: 100, y: 200, z: 1234.5, vz: -3, chute: true });
  const Q = createPlayerState({ id: 10 }); Object.assign(Q, { x: 120, y: 210 });
  const size = HEADER + selfBytes(P) + 1 + 2 * PLY_REC + 2 + 2, buf = new ArrayBuffer(size), view = new DataView(buf);
  writeHeader(view, 1, 1, 0, 0, 0, 0); let o = writeSelf(view, HEADER, P, 0, 0);
  view.setUint8(o, 2); o += 1; writePlayer(view, o, P); o += PLY_REC; writePlayer(view, o, Q); o += PLY_REC;
  view.setUint16(o, 0, true); o += 2; view.setUint16(o, 0, true); o += 2;
  const s = decodeSnapshot(buf);
  assert.ok(Math.abs(s.self.z - 1234.5) < .01 && Math.abs(s.self.vz + 3) < .01, 'own height and fall speed');
  assert.ok(Math.abs(s.players[0].z - 1234.5) <= .5, 'another player up on a roof');
  assert.equal(s.players[1].z, undefined, 'and one on the ground');
  assert.ok(s.self.chute && s.players[0].chute && !s.players[1].chute, 'who is under a parachute');
});

test('car parks: get out on a level and on the roof, walk about, get back in', () => {
  const { sim, P, run } = wantedSim(6);
  run({}, 3);
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 15; P.y = car.y; sim.interact('local');
  const b = W.buildings.find(q => q.deck), v = P.vehicle;
  deckLap(sim, run, P, b);
  assert.ok(v.onRoof && W.inRect(v.x, v.y, b, 0), 'up on the roof');
  run({ f: 0, run: true }, 45); sim.interact('local');
  assert.equal(P.vehicle, null, 'out of the car on the roof');
  assert.ok(Math.abs(P.z - (b.top + 1.3)) < 2, `standing on the roof (z ${P.z?.toFixed(1)})`);
  run({}, 10); sim.interact('local');
  assert.ok(P.vehicle, 'and back in (ours, or one parked up there beside it)');
  assert.ok(Math.abs(P.vehicle.z - (b.top + 1.3)) < 3, 'a car on the roof, not one on the street below');
  // a middle level: park in lane A on level 1 and get out there
  const w = P.vehicle, D = b.deck, at = W.deckXY(b, D.L / 2, D.W / 4), h1 = b.base + W.DECK_FH;
  Object.assign(w, { x: at.x, y: at.y, z: h1, speed: 0, vx: 0, vy: 0, a: Math.atan2(D.uy, D.ux), air: false });
  run({ f: 0 }, 20);
  assert.ok(Math.abs(w.z - h1) < 3, `the car stays on level 1 (z ${w.z?.toFixed(1)} vs ${h1})`);
  sim.interact('local');
  assert.equal(P.vehicle, null, 'out on level 1');
  assert.ok(Math.abs(P.z - h1) < 3, `standing on level 1, not the roof or the street (z ${P.z?.toFixed(1)})`);
  run({ f: 1, h: Math.atan2(D.uy, D.ux) }, 30);
  assert.ok(Math.abs(P.z - h1) < 3 && W.inRect(P.x, P.y, b, 0), 'walks along the level under the floor above');
});

test('metros: Port Meridian and a rare few spread over two or three cells, one continuous city', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const S = (i, j) => W.settlement(i, j), pm = S(0, 0);
  assert.ok(pm.metro && pm.metro.role === 'core' && pm.name === 'PORT MERIDIAN');
  assert.deepEqual(pm.metro.cells, [[0, 0], [1, 0], [0, 1]], 'the core with East and South Meridian');
  assert.equal(S(1, 0).name, 'EAST MERIDIAN'); assert.equal(S(0, 1).name, 'SOUTH MERIDIAN');
  assert.ok(S(1, 0).kind === 'city' && S(1, 0).metro.role === 'sat' && S(1, 0).pads.length === 0, 'satellites are cities without an airport');
  assert.equal(pm.box.x + pm.box.w, S(1, 0).box.x, 'the boxes meet edge to edge'); assert.equal(pm.box.y + pm.box.h, S(0, 1).box.y);
  assert.ok(pm.cols >= 6 && S(1, 0).cols <= 5, 'a big downtown in the core, smaller ones around it');
  // rare, never touching another metro
  let cells = 0, inMetro = 0;
  for (let i = -24; i < 24; i++) for (let j = -24; j < 24; j++) {
    const M = S(i, j).metro; cells++; if (!M) continue; inMetro++;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const N = S(i + a, j + b).metro; assert.ok(!N || N.key === M.key, 'metros never touch'); }
    assert.ok(M.cells.length >= 2 && M.cells.length <= 3);
  }
  assert.ok(inMetro / cells > .015 && inMetro / cells < .08, `rare: ${inMetro} of ${cells} cells`);
  // one city: the avenues run on into the next cell and join up there, and one level of ground
  W.ensureAround([{ x: 15000, y: 0 }], 2000);
  const A = W.unitOf('S:0:0'), B = W.unitOf('S:1:0');
  assert.ok(A.state === 'ready' && B.state === 'ready');
  const edge = 15000, endsOn = u => u.roads.flatMap(r => [r.pts[0], r.pts[r.pts.length - 1]]).filter(p => Math.abs(p.x - edge) < 1);
  const ea = endsOn(A), eb = endsOn(B), met = ea.filter(p => eb.some(q => Math.hypot(p.x - q.x, p.y - q.y) < 1));
  assert.ok(met.length >= 6, `avenues meet across the edge (${met.length})`);
  const joined = A.roads.filter(r => r.junctions.some(j => B.roads.some(q => q.index === j.to)));
  assert.ok(joined.length >= 6, 'and are joined for traffic');
  assert.ok(Math.abs(S(1, 0).base - pm.base) < 1e-9, 'one basin: every cell eased toward the core level');
  for (const u of [A, B]) assert.equal(u.buildings.filter(b => b.mall).length, 2, 'two shopping centres in every cell');
  assert.ok(A.buildings.length > 4000 && B.buildings.length > 4000, 'densely built');
});

test('water: lakes sit in real hollows, rivers run downhill out of towns, chunks stay dry', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const box = { x: -60000, y: -60000, w: 120000, h: 120000 };
  const lakes = W.lakesNear(box), rivers = W.riversNear(box);
  assert.ok(lakes.length > 15 && lakes.some(L => L.dry) && lakes.some(L => !L.dry), `${lakes.length} lakes, some of them playas`);
  assert.ok(rivers.length >= 3 && rivers.some(R => R.end === 'lake'), 'rivers, some joining two lakes');
  for (const L of lakes) {
    const c = W.waterAt(L.x, L.y);
    assert.ok(c && c.z === L.L && c.kind === (L.dry ? 'playa' : 'lake'), 'the centre is under water');
    assert.ok(W.terrainHeight(L.x, L.y) < L.L - 2, 'the bed is below the surface');
    let held = 0; for (let a = 0; a < 48; a++) held += W.terrainHeight(L.x + Math.cos(a / 48 * 6.283) * L.R, L.y + Math.sin(a / 48 * 6.283) * L.R) > L.L ? 1 : 0;
    assert.ok(held >= 46, `the rim holds the water all round but its outlet (${held}/48)`);
    for (const O of lakes) if (O !== L) assert.ok(Math.hypot(O.x - L.x, O.y - L.y) > Math.max(O.R, L.R) * .6, 'no lake is found twice');
  }
  for (const R of rivers) {
    for (let i = 1; i < R.wl.length; i++) assert.ok(R.wl[i] <= R.wl[i - 1] + 1e-9, 'water never runs uphill');
    for (const p of R.pts) {
      const [i, j] = [Math.round(p.x / W.SET_CELL), Math.round(p.y / W.SET_CELL)], S = W.settlement(i, j);
      if (S && S.box) assert.ok(!(p.x > S.box.x + 200 && p.x < S.box.x + S.box.w - 200 && p.y > S.box.y + 200 && p.y < S.box.y + S.box.h - 200), 'rivers stay out of towns');
    }
  }
  assert.ok(W.moistureAt(0, 0) > .3 && W.moistureAt(0, 0) < .8, 'Port Meridian is temperate');
  const names = new Set(); for (let x = -80000; x <= 80000; x += 4000) for (let y = -80000; y <= 80000; y += 4000) names.add(W.moistureName(x, y));
  assert.ok(names.size >= 3, `several climates: ${[...names]}`);
  // chunks near water keep their trees, fields and ramps on dry land
  const wet = lakes.find(L => !L.dry);
  W.streamWorld([{ x: wet.x, y: wet.y }], { load: 10, keep: 1e9, budget: Infinity });
  const inWater = o => { const w = W.waterAt(o.x, o.y); return w && w.kind !== 'playa'; };
  const near = o => Math.hypot(o.x - wet.x, o.y - wet.y) < wet.R + 3000;
  assert.ok(W.trees.some(near), 'the shore still has trees');
  assert.equal(W.trees.filter(near).filter(inWater).length, 0, 'no trees standing in water');
  assert.equal(W.RAMPS.filter(inWater).length, 0, 'no ramps in water');
  assert.ok(wet.L - W.terrainHeight(wet.x, wet.y) > 4, 'deep enough to wade');
});

test('performance: generation is the same however it is sliced, and units unloaded together leave nothing behind', () => {
  const sig = () => {
    const u = W.unitOf('S:1:0');
    return [u.buildings.map(b => [b.x, b.y, b.w, b.h, b.top].map(v => v.toFixed(2)).join(',')).join('|'), u.props.map(p => p.id + p.k).join('|'),
      u.pieces.length, u.lots.length, u.lamps.length, u.trees.length, u.roads.map(r => r.junctions.length).join(',')].join('#');
  };
  const S = W.settlement(1, 0);
  W.buildWorld('harbor-falcon-42');
  W.streamWorld([{ x: S.cx, y: S.cy }], { load: 10, keep: 1e9, budget: Infinity });
  const whole = sig();
  W.buildWorld('harbor-falcon-42');
  let frames = 0, worst = 0;
  for (; frames < 5000; frames++) { const t = performance.now(); const r = W.streamWorld([{ x: S.cx, y: S.cy }], { load: 10, keep: 1e9, budget: 2 }); worst = Math.max(worst, performance.now() - t); if (!r.pending) break; }
  assert.equal(sig(), whole, 'a metro cell built 2 ms at a time is the one built in one go');
  assert.ok(frames > 100, `sliced over many frames (${frames})`);
  // fly off: the metro and everything around it goes in one batch
  const before = W.unitStats();
  W.streamWorld([{ x: S.cx + 90000, y: S.cy }], { load: 10, keep: 20000, budget: 0 });
  const gone = u => u && u.state === 'gone';
  for (const list of [W.buildings, W.trees, W.lamps, W.roadPieces, W.LOTS, W.PROPS, W.LANES]) assert.ok(!list.some(it => gone(it._u)), 'no items of unloaded units are left');
  const live = new Set(W.roadPaths.map((r, i) => r ? i : -1));
  for (const r of W.roadPaths) if (r) for (const j of r.junctions) assert.ok(live.has(j.to), 'no junction leads to a dropped road');
  assert.ok(W.unitStats().buildings < before.buildings);
});

test('performance: parked cars stop sampling the ground once settled; far-off traffic still tilts', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const sim = createSim({ offline: true, emit: () => {}, random: W.rngFactory(77) });
  const P = sim.addPlayer({ id: 'local', name: 'T' }); let q = 0;
  for (let i = 0; i < 150; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30 }]); sim.tick(1 / 30); }
  const parked = W.vehicles.filter(v => !v.ai && !v.driver && !W.AIR.has(v.type) && !v.speed);
  assert.ok(parked.length > 20);
  const snap = parked.map(v => [v.z, v.pitch, v.roll]);
  for (let i = 0; i < 60; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30 }]); sim.tick(1 / 30); }
  parked.forEach((v, i) => { if (!v.speed && !v.air) assert.deepEqual([v.z, v.pitch, v.roll], snap[i], 'a settled parked car stays exactly put'); });
  const far = W.vehicles.filter(v => v.ai && Math.hypot(v.x - P.x, v.y - P.y) > 5000);
  for (const v of far) assert.ok(Number.isFinite(v.pitch) && Number.isFinite(v.roll) && Number.isFinite(v.z), 'far traffic keeps a finite attitude');
});

test('town footprints: organic edges inside the box, metro seams left whole, nothing built outside', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  for (const [i, j] of [[-1, 0], [-1, -1], [2, 0], [1, 0]]) {
    const S = W.settlement(i, j), B = S.box;
    assert.ok(W.townInset(S, S.cx, S.cy) > 0, 'the middle is in town');
    let inside = 0, n = 0;
    for (let a = 0; a < 900; a++) { const x = B.x + (a % 30 + .5) / 30 * B.w, y = B.y + (Math.floor(a / 30) + .5) / 30 * B.h; n++; if (W.townInset(S, x, y) > 0) inside++; }
    assert.ok(inside / n > .7 && inside / n < .995, `${S.key}: the footprint cuts in, but not too far (${Math.round(inside / n * 100)}%)`);
    if (S.metro) for (const q of S.metro.cells) if (q[0] === i - 1 && q[1] === j) assert.ok(W.townInset(S, B.x + 5, S.cy) > 0, 'a side shared with the next metro cell stays whole');
    W.streamWorld([{ x: S.cx, y: S.cy }], { load: 10, keep: 1e9, budget: Infinity });
    const u = W.unitOf(S.key), out = r => W.townInset(S, r.x + r.w / 2, r.y + r.h / 2) < 0;
    assert.equal(u.lots.filter(out).length, 0, `${S.key}: no lots outside the footprint`);
    assert.ok(u.buildings.filter(b => !b.mech && !b.hall && b.kind !== 'pier' && out(b)).length <= 2, `${S.key}: buildings keep inside it`);   // (piers carry the express lines through)
  }
});

test('airports by region: an international at each metro core, one regional per region, small fields elsewhere; runways clear', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const S = W.settlement, regions = new Map();
  for (let i = -9; i <= 10; i++) for (let j = -9; j <= 10; j++) {
    const s = S(i, j), k = Math.floor((i + 1) / 4) + ':' + Math.floor((j + 1) / 4);
    if (!regions.has(k)) regions.set(k, { intl: 0, regional: 0, field: 0, metro: false });
    const R = regions.get(k); if (s.metro) R.metro = true; if (s.air) R[s.air.tier]++;
    if (s.metro) assert.equal(s.air ? s.air.tier : null, s.metro.role === 'core' ? 'intl' : null, 'a metro: its core has the international airport, satellites none');
    else if (s.kind === 'city' || s.kind === 'airfield') assert.ok(s.air && s.air.tier !== 'intl', 'every other city and airfield has a field or the regional');
    else assert.equal(s.air, null, 'towns and villages have none');
    if (!s.air) continue;
    const A = s.air, L = A.runways.map(r => r.w);
    if (A.tier === 'intl') assert.ok(A.runways.length === 2 && L.every(w => w >= 8400) && A.taxiways.length === 2 && A.bld.some(b => b.pier), 'two long runways, piers');
    if (A.tier === 'regional') assert.ok(A.runways.length === 1 && L[0] >= 6000 && L[0] <= 6800, 'a 600–680 m jet runway');
    if (A.tier === 'field') assert.ok(A.runways.length === 1 && L[0] >= 3400 && L[0] <= 5600 && A.runways[0].h <= 240, 'a short strip');
    for (const q of A.spots) for (const r of A.runways) assert.ok(q.dy < r.y - 120 || q.dy > r.y + r.h + 120, 'nothing parked on a runway');
  }
  for (const [k, R] of [...regions].filter(([k]) => !/^-3:|:-3$|^3:|:3$/.test(k))) {   // whole regions only
    assert.ok(R.metro ? R.intl === 1 && R.regional === 0 : R.regional <= 1, `region ${k}: ${JSON.stringify(R)}`);
  }
  assert.ok([...regions.values()].filter(R => !R.metro && R.regional === 1).length >= 4, 'regions have their regional airport');
  // no two alike: layouts differ within a tier
  const sig = A => JSON.stringify([A.W, A.H, A.bld.map(b => [b.kind, b.x, b.w])]), seen = new Map();
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const A = S(i, j).air; if (A) { const t = seen.get(A.tier) || new Set(); t.add(sig(A)); seen.set(A.tier, t); } }
  for (const [t, set] of seen) assert.ok(set.size > 1 || t !== 'field', `${t}: ${set.size} layouts`);
  // at the spawn: the old plane that sat on the runway is gone, the runways are clear
  const A = W.layoutAt(0, 0).airport, u = W.unitOf('S:0:0');
  assert.ok(u.parked.filter(c => W.AIR.has(c.type)).every(c => A.runways.every(r => !W.inRect(c.x, c.y, r, 60))), 'no aircraft on a runway');
  assert.ok(u.parked.filter(c => c.type === 'jet' && W.inRect(c.x, c.y, A, 0)).length >= 6, 'airliners at the piers');
});

test('countryside: lanes tee into highways at both ends, flush, never crossing; poles, hamlets, wind farms', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const box = { x: -60000, y: -60000, w: 120000, h: 120000 }, lanes = W.lanesNear(box, 0);
  assert.ok(lanes.length >= 8, `${lanes.length} lanes in 12 km square`);
  assert.equal(new Set(lanes.map(l => l.key)).size, lanes.length);
  for (const L of lanes) {
    assert.ok(L.lane && L.kind === 'country' && L.width === 64 && /^[A-Z ]+$/.test(L.name), L.key);
    // both ends lie on the highways they join
    for (const [e, T] of [[L.pts[0], L.ends[0]], [L.pts[L.pts.length - 1], L.ends[1]]])
      assert.ok(T.pts.some(p => Math.hypot(p.x - e.x, p.y - e.y) < 60), `${L.key} ends on ${T.name}`);
    // no two lanes come near each other (so they never cross)
    for (const O of lanes) if (O !== L) assert.ok(L.pts.every((p, k) => k % 4 || O.pts.every((q, m) => m % 4 || Math.hypot(p.x - q.x, p.y - q.y) > 300)), `${L.key} clear of ${O.key}`);
  }
  // skeleton: deterministic, and the graded road joins flush (ends at the highway's own height)
  const L0 = lanes[0];
  W.ensureAround([L0.pts[0]], 900);
  const t = W.terrainHeight, a = L0.pts[0], b = L0.pts[3];
  assert.ok(Math.abs(t(a.x, a.y) - t(b.x, b.y)) < 3, 'no step where the lane leaves the highway');
  const r = W.roadPaths.find(q => q && q.unit && q.unit.key === L0.key);
  assert.ok(r && r.junctions.some(j => j.end && j.s === 0) && W.roadPaths[r.junctions.find(j => j.s === 0).to].name === L0.ends[0].name, 'a junction with the highway');
  // utility poles beside it, about 45 m apart, wires to the next pole
  W.ensureAround([L0.pts[L0.pts.length >> 1]], 2500);
  const poles = W.LOTS.filter(l => l.k === 'verge').flatMap(l => l.items.filter(i => i.t === 'pole'));
  assert.ok(poles.length > 10, `${poles.length} poles`);
  for (const p of poles) if (p.x1 !== undefined) { const s = Math.hypot(p.x1 - p.x, p.y1 - p.y); assert.ok(s > 400 && s < 520, `span ${s}`); }
  // wind farms: a few turbines each, standing clear of every road, and built as towers where streamed
  const farms = W.windFarmsNear({ x: -150000, y: -150000, w: 300000, h: 300000 }, 0);
  assert.ok(farms.length >= 5 && farms.every(f => f.turbines.length >= 3));
  const F = farms[0], q = F.turbines[0];
  for (const T of F.turbines) assert.ok(W.highwaysNear({ x: T.x - 400, y: T.y - 400, w: 800, h: 800 }, 0).every(H => H.pts.every(p => Math.hypot(p.x - T.x, p.y - T.y) > 300)), 'turbines clear of roads');
  W.ensureAround([q], 500);
  const tw = W.buildings.find(b => b.turbine && Math.hypot(b.x + b.w / 2 - q.x, b.y + b.h / 2 - q.y) < 5);
  assert.ok(tw && tw.top - tw.base > 800 && tw.w === W.TURBINE.base, 'a solid tower, 80 m to the hub, 4.2 m across');
});
