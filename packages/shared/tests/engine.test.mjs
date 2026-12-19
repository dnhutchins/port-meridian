// The generator, seeds, input replay, snapshots and the server's rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { stepPlayer, captureVehicleState, restoreVehicleState, initVehicleZ, CMD_MAX_DT } from '../src/physics.js';
import { createSim, createPlayerState } from '../src/sim.js';
import { writeVehicle, writePed, writeSelf, writeHeader, writePlayer, selfBytes, decodeSnapshot, snapshotOrigin, HEADER, VEH_REC, PED_REC, PLY_REC } from '../src/protocol.js';
import { dailySeed, normalizeCitySeed, hashSeed } from '../src/index.js';
import { spawnCar } from './helpers.mjs';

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
  // (v21.32) the blackout's night holds until the power-on: no skipping, and the clock stands
  const h0 = sim.clock; sim.voteHour(1); sim.voteHour(2); for (let i = 0; i < 30; i++) sim.tick(1 / 30);
  assert.equal(sim.clock, h0, 'the night holds until the power comes back');
  sim.campaign.flags.push('powered');
  const c0 = sim.clock; sim.voteHour(1); assert.equal(sim.clock, c0, 'one vote of three is not enough');
  sim.voteHour(2); assert.ok(Math.abs(sim.clock - c0 - 60) < 1, 'a majority skips the hour');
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
