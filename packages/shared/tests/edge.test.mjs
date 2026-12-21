import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { edgeTurn, EDGE_TURN, stepVehicle, WORLD_TO_METERS } from '../src/physics.js';

// v22.4: a 30,000 km world with an edge. Ids stay exact integers (under 2^53) and unique; keys stay unique out to the
// edge; a world built far out is the same each time; aircraft at the edge are turned back, and nothing passes it.
const LIM = W.WORLD_LIMIT - 1000;

test('the world runs 30,000 km each way, and the edge is measured from the nearer side', () => {
  assert.equal(W.WORLD_LIMIT * WORLD_TO_METERS, 3e7);
  assert.equal(W.edgeDistance(0, 0), W.WORLD_LIMIT);
  assert.equal(W.edgeDistance(W.WORLD_LIMIT - 5, -10), 5);
  assert.equal(W.edgeDistance(10, -(W.WORLD_LIMIT - 7)), 7);
  assert.ok(W.EDGE_WARN * WORLD_TO_METERS === 50000);
});

test('spatial keys are unique out to the edge, for the smallest cell', () => {
  const c = Math.ceil(W.WORLD_LIMIT / 64) + 2, seen = new Set();
  for (const a of [-c, -c + 1, -1, 0, 1, c - 1, c]) for (const b of [-c, -c + 1, -1, 0, 1, c - 1, c]) {
    const k = W.hkey(a, b); assert.ok(Number.isSafeInteger(k)); assert.ok(!seen.has(k), `${a},${b}`); seen.add(k);
  }
});

test('every building and prop near home has its own exact id', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  W.ensureAround([{ x: 0, y: 0 }, { x: 40000, y: 20000 }], 12000);
  for (const [name, list, key] of [['buildings', W.buildings, 'id'], ['props', W.PROPS, 'id']]) {
    if (!list) continue;
    const seen = new Set();
    for (const o of list) { assert.ok(Number.isSafeInteger(o[key]), `${name} ${o[key]}`); assert.ok(!seen.has(o[key]), `${name}: ${o[key]} twice`); seen.add(o[key]); }
    assert.ok(seen.size > 100, `${name}: ${seen.size}`);
  }
});

test('ids keep their place: a unit near the edge gets a base in range, and towns keep theirs', () => {
  const T36 = 68719476736, num = (t, a, b) => t * T36 + (a + 131072) * 262144 + (b + 131072);
  const c = Math.ceil(W.WORLD_LIMIT / 4000), bases = new Set();
  for (const t of [1, 2, 3, 5, 6, 7, 8, 9]) for (const a of t === 3 ? [-c, 0, c] : [-10000, 0, 10000]) for (const b of t === 3 ? [-c, c] : [-10000, 10000]) {
    const id = W.idBase(num(t, a, b)) * 65536 + 65535; assert.ok(Number.isSafeInteger(id), `${t}:${a}:${b}`);
    assert.ok(!bases.has(W.idBase(num(t, a, b)))); bases.add(W.idBase(num(t, a, b)));
  }
  assert.equal(W.idBase(num(0, 5, -7)), num(0, 5, -7));
});

test('a world 25,000 km out builds the same twice, with places, trees and buildings', () => {
  const at = { x: 2.5e8, y: -2.1e8 }, grab = () => {
    W.buildWorld('harbor-falcon-42', { render: false }); W.ensureAround([at], 9000);
    const near = W.buildings.filter(b => Math.hypot(b.x - at.x, b.y - at.y) < 9000);
    return { n: near.length, ids: near.map(b => b.id).join(','), z: W.terrainHeight(at.x + 123, at.y - 77), town: W.townAt(at.x, at.y) };
  };
  const A = grab(), B = grab();
  assert.deepEqual(A, B); assert.ok(Number.isFinite(A.z)); assert.ok(A.town);
});

test('an aircraft flying at the edge is turned back; a car stops at it', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const v = { type: 'interceptor', x: LIM - EDGE_TURN / 2, y: 1000, a: 0.2, alt: 6000, speed: 1800, vx: 1800 * Math.cos(.2), vy: 1800 * Math.sin(.2), pitch: 0, roll: 0 };
  let n = 0; while (Math.cos(v.a) > 0 && n++ < 200) edgeTurn(v, 1 / 30);
  assert.ok(Math.cos(v.a) <= 0 && n < 200, `turned in ${n} steps`);
  assert.ok(Math.abs(Math.hypot(v.vx, v.vy) - 1800) < 1e-6, 'the turn keeps the speed');
  assert.equal(edgeTurn({ x: 0, y: 0, a: 0, vx: 1, vy: 0 }, 1), false);
  const car = { type: 'compact', color: W.TYPES.compact.color, x: LIM - 50, y: -LIM + 3000, a: 0, speed: 300, vx: 300, vy: 0, z: undefined, damage: 0, throttle: 0, steer: 0 };
  for (let i = 0; i < 90; i++) stepVehicle(car, { f: 1 }, 1 / 30);
  assert.ok(car.x <= LIM && car.x > LIM - 60, `${car.x}`);
});
