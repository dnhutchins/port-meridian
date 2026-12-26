// The generator, seeds, input replay and the clock. (v22.9: snapshots and the server's rules went with multiplayer.)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { stepPlayer, captureVehicleState, restoreVehicleState, initVehicleZ, CMD_MAX_DT } from '#engine/physics';
import { createSim } from '../src/sim.js';
import { createPlayerState } from '#engine/sim';
import { dailySeed, normalizeCitySeed, hashSeed } from '#engine';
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

test('the clock: T skips an hour, and is refused while the night holds', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  let held = true; const cartridge = { createSim: () => ({ clockHeld: () => held, noSkip: () => held ? 'The night holds.' : null }) };   // a cartridge may stop the clock
  const out = [], sim = createSim({ emit: (to, m) => out.push(m), cartridge }), toasts = () => out.filter(m => m.t === 'toast').map(m => m.text).join(' | ');
  sim.addPlayer({ id: 1 });
  const h0 = sim.clock; sim.skipHour(1); for (let i = 0; i < 30; i++) sim.tick(1 / 30);
  assert.equal(sim.clock, h0, 'the clock stands');
  assert.match(toasts(), /night holds/);
  held = false;
  const c0 = sim.clock; sim.skipHour(1); assert.ok(Math.abs(sim.clock - c0 - 60) < 1, 'one press skips the hour');
  assert.match(toasts(), /skipped one hour/);
  sim.skipHour(99); assert.ok(Math.abs(sim.clock - c0 - 60) < 1, 'nobody else can');
});

test('city density: thinner fill on request, same street plan, deterministic', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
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
  const sim = createSim({ emit: () => {}, random: W.rngFactory(77) });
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
