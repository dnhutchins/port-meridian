// (v25.14) Neighbours from a grid, and the second ring of traffic and walkers.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { nearGrid } from '#engine/near-grid';
import { createSim } from '#engine/sim';

test('near grid: whoever is within the circle is found, also after moving, and nobody twice', () => {
  const rnd = W.rngFactory(9), G = nearGrid(400), all = Array.from({ length: 600 }, (_, i) => ({ i, x: (rnd() - .5) * 9000, y: (rnd() - .5) * 9000 })); G.fill(all);
  for (let k = 0; k < 400; k++) {
    const m = all[Math.floor(rnd() * all.length)]; m.x += (rnd() - .5) * 1500; m.y += (rnd() - .5) * 1500; G.move(m);
    const x = (rnd() - .5) * 9000, y = (rnd() - .5) * 9000, r = 30 + rnd() * 700, got = []; G.around(x, y, r, o => got.push(o.i));
    assert.equal(new Set(got).size, got.length, 'nobody twice');
    for (const o of all) if (Math.hypot(o.x - x, o.y - y) <= r) assert.ok(got.includes(o.i), 'found');
  }
  G.move({ x: 0, y: 0 }); const none = []; G.around(0, 0, 1, o => none.push(o)); assert.ok(none.every(o => o.i !== undefined), 'one never put in stays out');
});

const box = (o, P) => Math.max(Math.abs(o.x - P.x), Math.abs(o.y - P.y));
function street(wide) {
  W.vehicles.length = 0; W.peds.length = 0;
  const sim = createSim({ emit() {}, random: W.rngFactory(5), wideStreets: wide }), P = sim.addPlayer({ id: 'local', name: 'T' }); P.x = 0; P.y = 0; P.a = 0;
  return { sim, P, count: () => { const ai = W.vehicles.filter(v => v.ai); return { near: ai.filter(v => box(v, P) < 3800).length, far: ai.filter(v => box(v, P) >= 3800).length, nearWalkers: W.peds.filter(p => box(p, P) < 2600).length, farWalkers: W.peds.filter(p => box(p, P) >= 2600).length }; } };
}
test('wide streets: the street round you as full as ever, a thinner ring beyond, and nobody added in plain view', () => {
  W.buildWorld('harbor-falcon-42', { render: false }); W.ensureAround([{ x: 0, y: 0 }], 9000);
  const A = street(false); for (let i = 0; i < 60; i++) A.sim.tick(1 / 30); const a = A.count(); A.sim.dispose();
  const B = street(true); for (let i = 0; i < 60; i++) B.sim.tick(1 / 30); const b = B.count();
  assert.ok(a.far <= 6, `without it few cars past the first ring (${a.far})`);
  assert.ok(Math.abs(a.near - b.near) <= 5 && Math.abs(a.nearWalkers - b.nearWalkers) <= 6, `near ${JSON.stringify([a, b])}`);
  assert.ok(b.far >= 25 && b.far <= 50 && b.farWalkers >= 40 && b.farWalkers <= 80, `far ${JSON.stringify(b)}`);
  const P = B.P, seen = new Set([...W.vehicles, ...W.peds]); let added = 0;
  const clear = o => { const d = Math.hypot(o.x - P.x, o.y - P.y); for (let s = 60; s < d - 60; s += 25) if (W.hitBuilding(P.x + (o.x - P.x) * s / d, P.y + (o.y - P.y) * s / d, 3, 3)) return false; return true; };
  let unseen = true;
  for (let i = 0; i < 600; i++) {
    B.sim.tick(1 / 30);
    for (const o of [...W.vehicles.filter(v => v.ai && !v.transient), ...W.peds]) if (!seen.has(o)) { seen.add(o); added++; if (o.x > P.x + 30 && Math.hypot(o.x - P.x, o.y - P.y) < 6950 && clear(o)) unseen = false; }
  }
  assert.ok(added > 0, 'some were added meanwhile'); assert.ok(unseen, 'each behind, out of reach or behind a building');
  B.sim.dispose();
});
