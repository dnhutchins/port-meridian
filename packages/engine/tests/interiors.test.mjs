import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { createSim } from '../src/sim.js';
import { interiorBlocked, ISO_H, genInterior, INTERIOR_KINDS } from '#engine/interiors';

// v20.0: every building with a way in has an inside, built from the seed and the building's place.
W.buildWorld('harbor-falcon-42', { render: false });
W.ensureAround([{ x: 600, y: 600 }], 6000);
const byKind = new Map();
W.buildingsNear(600, 600, 6000, b => { const k = W.interiorKindOf(b); if (k && !byKind.has(k) && W.interiorFor(b).label === INTERIOR_KINDS[k].label) byKind.set(k, b); });   // (in a row of shops the first door may be another kind of shop's)

// Can you walk from the door to (x,y)? A flood on a 1-unit grid from where you come in.
function reachable(I) {
  const nx = I.L + 1, ny = I.D + 1, seen = new Uint8Array(nx * ny), q = [[Math.round(I.spawn.x), Math.round(I.spawn.y)]];
  seen[q[0][1] * nx + q[0][0]] = 1;
  while (q.length) { const [i, j] = q.pop(); for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a < 0 || b < 0 || a >= nx || b >= ny || seen[b * nx + a] || interiorBlocked(I, a, b)) continue; seen[b * nx + a] = 1; q.push([a, b]); } }
  return (x, y, r = 8) => { for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) { const i = Math.round(x + dx), j = Math.round(y + dy); if (i >= 0 && j >= 0 && i < nx && j < ny && seen[j * nx + i]) return true; } return false; };
}

test('interiors: the kinds of building you find in a city all have a way in', () => {
  for (const k of ['house', 'apartment', 'office', 'store', 'boutique', 'warehouse', 'bank']) assert.ok(byKind.has(k), `a ${k} near the spawn`);
  // and the things with no inside have none
  let tanks = 0; W.buildingsNear(600, 600, 6000, b => { if (b.model === 'tank' || b.model === 'stationHall') { tanks++; assert.equal(W.interiorKindOf(b), null); } });
});

test('interiors: the same door opens on the same rooms, every time, on every machine', () => {
  const b = byKind.get('house'), I1 = W.interiorFor(b);
  const again = genInterior({ kind: 'house', L: I1.L, D: I1.D, seed: W.hash3(Math.round(b.x), Math.round(b.y), W.seedNumber()) * 4294967296, exit: .5 + W.entranceOf(b).shift / W.entranceOf(b).along });
  assert.deepEqual(again.rooms, I1.rooms); assert.deepEqual(again.items, I1.items); assert.deepEqual(again.people, I1.people);
  // a rebuilt world (as a server and a client each build it) gives the very same interior
  const json = JSON.stringify({ r: I1.rooms, i: I1.items, w: I1.walls });
  W.buildWorld('harbor-falcon-42', { render: false }); W.ensureAround([{ x: 600, y: 600 }], 6000);
  const b2 = W.buildingById(b.id, b.x, b.y); assert.ok(b2);
  assert.equal(JSON.stringify({ r: W.interiorFor(b2).rooms, i: W.interiorFor(b2).items, w: W.interiorFor(b2).walls }), json);
  // and a different door, a different one
  let other = null; W.buildingsNear(b.x, b.y, 3000, q => { if (!other && q !== b2 && W.interiorKindOf(q) === 'house') other = q; });
  assert.notEqual(JSON.stringify(W.interiorFor(other).items), JSON.stringify(W.interiorFor(b2).items));
  for (const [k, q] of byKind) byKind.set(k, W.buildingById(q.id, q.x, q.y));   // (the rebuilt world's buildings, for the tests below)
});

test('interiors: what is inside follows what the building is, and you can get everywhere', () => {
  for (const [k, b] of byKind) {
    const I = W.interiorFor(b), can = reachable(I);
    assert.ok(I.label === INTERIOR_KINDS[k].label, k);
    assert.ok(!interiorBlocked(I, I.spawn.x, I.spawn.y), `${k}: you come in clear`);
    for (const R of I.rooms) { let ok = false; for (let x = R.x + 6; x < R.x + R.w - 4 && !ok; x += 2) for (let y = R.y + 6; y < R.y + R.h - 4 && !ok; y += 2) ok = can(x, y, 0); assert.ok(ok, `${k}: the ${R.kind} can be reached`); }
    if (INTERIOR_KINDS[k].shop) assert.ok(I.till && can(I.till.x, I.till.y), `${k}: the till can be reached`);
  }
  const house = W.interiorFor(byKind.get('house')), kinds = new Set(house.rooms.map(R => R.kind));
  assert.ok(kinds.has('living') || kinds.has('hall') || kinds.has('studio'), 'a house has a living room');
  const stock = []; W.buildingsNear(600, 600, 6000, b => { if (W.interiorKindOf(b) === 'store' && W.interiorFor(b).label === INTERIOR_KINDS.store.label) stock.push(W.interiorFor(b).items.length); });
  stock.sort((a, b) => a - b); assert.ok(stock[0] > 0 && stock[stock.length >> 1] > 20, `stores are stocked, the smallest a little: ${stock}`);
  assert.ok(W.interiorFor(byKind.get('office')).people.length >= 1, 'someone is at work');
});

test('interiors: walk in at the door, about the rooms, out again; the till is just furniture', () => {
  const toasts = [], sim = createSim({ emit: (to, m) => { if (m.t === 'toast') toasts.push(m.text); }, random: W.rngFactory(5) });
  const P = sim.addPlayer({ id: 'local', name: 'T' }); if (P.vehicle) { P.vehicle.driver = null; P.vehicle.occupied = false; P.vehicle = null; }
  let q = 0; const run = (n, c = {}) => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30, h: ISO_H, ...c }]); sim.tick(1 / 30); } };
  const b = byKind.get('house'), post = W.doorPost(b);
  P.x = post.x; P.y = post.y; P.z = undefined; P.tp++; run(1);
  assert.equal(W.doorAt(P.x, P.y, 16, P.z), b, 'at the door');
  sim.interact('local'); assert.ok(P.inside && P.inside.id === b.id, 'E: inside');
  const I = P.inside.I, x0 = P.ix, y0 = P.iy;
  run(12, { f: 1 }); assert.ok((P.ix + P.iy) - (x0 + y0) < -20 && Math.abs((P.ix - P.iy) - (x0 - y0)) < 2, 'W walks in, straight up the screen');
  for (let i = 0; i < 90 && P.inside; i++) run(1, { f: -1 }); assert.ok(!P.inside, 'S walks back down the screen and out of the door');
  assert.ok(Math.hypot(P.x - post.x, P.y - post.y) < 2, 'back out on the step');
  // a shop: the till is inside now
  const s = byKind.get('store'), sp = W.doorPost(s, W.doorsOf(s)[0]);   // (v21.25: a strip mall's doors are its units')
  P.x = sp.x; P.y = sp.y; P.tp++; run(1); sim.interact('local'); assert.ok(P.inside && P.inside.I.till);
  const T = P.inside.I.till; P.ix = T.x; P.iy = T.y; run(1);
  const cash = P.cash; sim.interact('local');
  assert.equal(P.cash, cash, 'no hold-ups in v21: E at the till does nothing'); assert.ok(P.inside, 'and does not throw you out');
  P.ix = P.inside.I.exit.x; P.iy = P.inside.I.D - 4; sim.interact('local'); assert.ok(!P.inside, 'E by the door: out');
});
