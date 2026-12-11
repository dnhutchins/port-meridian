import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { createSim } from '../src/sim.js';
import { stepVehicle, KMH_PER_WORLD_SPEED } from '../src/physics.js';
import { writeVehicle, writeSelf, selfBytes, decodeSnapshot, writeHeader, HEADER, VEH_REC } from '../src/protocol.js';

// v20.2: the Meridian Interceptor, the experimental warp-drive test aircraft: 2,000 m/s, one of
// them, always at Port Meridian's airport, and nowhere else.
W.buildWorld('harbor-falcon-42', { render: false });

test('interceptor: flat out at 2,000 m/s (7,200 km/h), and it sheds speed when the lever comes back', () => {
  const v = { type: 'interceptor', color: W.TYPES.interceptor.color, x: 0, y: -400000, a: 0, speed: 900, vx: 900, vy: 0, z: undefined, alt: 2000, damage: 0, throttle: 0, steer: 0, thr: 1 };
  for (let i = 0; i < 30 * 30; i++) stepVehicle(v, { f: 1 }, 1 / 30);
  const kmh = v.speed * KMH_PER_WORLD_SPEED;
  assert.ok(kmh > 7100 && kmh <= 7201, `top speed ${kmh.toFixed(0)} km/h`);
  assert.ok(v.speed / 10 > 1990, 'about 2,000 m/s');
  for (let i = 0; i < 30 * 8 && v.thr > 0; i++) stepVehicle(v, { f: -1 }, 1 / 30);
  for (let i = 0; i < 30 * 6; i++) stepVehicle(v, { f: 0 }, 1 / 30);
  assert.ok(v.speed * KMH_PER_WORLD_SPEED < 2000, `drive off: down to ${(v.speed * KMH_PER_WORLD_SPEED).toFixed(0)} km/h within seconds`);
  assert.equal(W.specOf(v).label, 'Meridian Interceptor');
});

test('interceptor: one, on a stand at Port Meridian’s airport; no other airport has one', () => {
  const sim = createSim({ offline: true, emit: () => {}, random: W.rngFactory(3) }); sim.addPlayer({ id: 'local', name: 'T' });
  for (let i = 0; i < 3; i++) sim.tick(1 / 30);
  const xs = W.vehicles.filter(v => v.type === 'interceptor');
  assert.equal(xs.length, 1, 'exactly one');
  assert.equal(W.townAt(xs[0].x, xs[0].y), 'PORT MERIDIAN');
  // another city's airport, loaded: jets, but no Interceptor
  let other = null; for (const S of W.settlementsNear({ x: -60000, y: -60000, w: 120000, h: 120000 }, 0)) if (!S.spawn && S.kind === 'city' && S.pads && S.pads.length) { other = S; break; }
  assert.ok(other, 'another city with an airport');
  const P = other.pads[0]; W.ensureAround([{ x: P.x, y: P.y }], 3000); for (let i = 0; i < 3; i++) sim.tick(1 / 30);
  const all = W.vehicles.filter(v => v.type === 'interceptor');
  assert.ok(all.length <= 1 && !all.some(v => Math.hypot(v.x - P.x, v.y - P.y) < 8000), `none at ${other.name}'s airport, and never more than one`);
  sim.dispose();
});

test('interceptor: left out on its own, it’s back on its stand (and mended) two minutes later', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const sim = createSim({ offline: true, emit: () => {}, random: W.rngFactory(4) }), P = sim.addPlayer({ id: 'local', name: 'T' });
  let q = 0; const run = (n, c = {}) => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30, ...c }]); sim.tick(1 / 30); } };
  run(3);
  const X = W.vehicles.find(v => v.type === 'interceptor'), home = { x: X.x, y: X.y };
  if (P.vehicle) { P.vehicle.speed = 0; sim.interact('local'); }
  P.x = X.x + 30; P.y = X.y; P.z = undefined; P.tp++; run(1); sim.interact('local');
  assert.equal(P.vehicle, X, 'aboard');
  Object.assign(X, { x: X.x + 6000, y: X.y, damage: .5 }); run(2);
  X.speed = 0; X.vx = X.vy = 0; X.thr = 0; sim.interact('local'); assert.equal(P.vehicle, null, 'out of it, a long way from home');
  P.x = home.x - 4000; P.y = home.y; P.tp++;   // and walked off (well away from both)
  run(30 * 60); assert.ok(Math.hypot(X.x - home.x, X.y - home.y) > 1000, 'not straight away');
  run(30 * 65); const Y = W.vehicles.filter(v => v.type === 'interceptor');
  assert.ok(Y.length === 1 && Math.hypot(Y[0].x - home.x, Y[0].y - home.y) < 1 && Y[0].damage === 0, 'back on its stand, mended (and still only one)');
  sim.dispose();
});

test('interceptor: other players see its full speed (snapshots carry whole units/s now)', () => {
  const P = { id: 1, x: 0, y: 0, a: 0, vx: 0, vy: 0, tp: 0 };
  const buf = new ArrayBuffer(HEADER + selfBytes(P) + 1 + 2 + VEH_REC + 2), view = new DataView(buf);
  writeHeader(view, 1, 0, 0, 0, 0, 0); let o = writeSelf(view, HEADER, P, 0, 0);
  view.setUint8(o, 0); o += 1; view.setUint16(o, 1, true); o += 2;
  writeVehicle(view, o, { id: 7, x: 10, y: 20, a: 0, type: 'interceptor', alt: 900, speed: 19950, damage: 0 }); o += VEH_REC; view.setUint16(o, 0, true);
  const s = decodeSnapshot(buf);
  assert.equal(s.vehicles[0].speed, 19950);
  assert.equal(s.vehicles[0].z, 900);
});
