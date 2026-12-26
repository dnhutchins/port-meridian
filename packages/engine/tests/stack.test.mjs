// The stack (v25.5): the junction on the expressway, and the raised link from it out to an avenue by the interstate's highway
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { offlineSim, put, driver } from './helpers.mjs';

const { P, run } = offlineSim(process.env.PM_SEED), { drive, line } = driver(P, run);   // (PM_SEED: the same in another city)
const X = W.roadPaths.filter(r => r && r.raised), loops = X.filter(r => r.loop), links = X.filter(r => r.link), turns = X.filter(r => r.turn);

test('stack: a link each way from the ring to an avenue, two right turns, and room wherever one road passes over another', () => {
  assert.equal(links.length, 2); assert.equal(turns.length, 2); const [out, back] = [links.find(r => !r.on), links.find(r => r.on)]; assert.ok(out.len > 6000 && back.len > 6000);
  for (const r of links) { const j = r.junctions.find(j => !W.roadPaths[j.to].raised); assert.ok(j, 'it meets a street'); assert.ok(['avenue', 'boulevard'].includes(W.roadPaths[j.to].kind)); assert.ok(r.junctions.some(j => W.roadPaths[j.to].loop), 'and the ring'); }
  const tight = [], levels = new Set();
  for (const r of [...links, ...turns]) for (let k = 0; k < r.pts.length; k++) {
    const p = r.pts[k], H = W.raisedHits(p.x, p.y).filter(h => h.r !== r); for (const h of H) { const d = Math.abs(h.z - r.z[k]); if (d > 14 && d < 57) tight.push(`${r.name} ${k}: ${d.toFixed(0)} from ${h.r.name}`); }
    if (H.length) levels.add(1 + new Set([r.z[k], ...H.map(h => h.z)].map(z => Math.round(z / 30))).size);
  }
  assert.ok(tight.length === 0, tight.slice(0, 5).join('; ')); assert.ok(Math.max(...levels) >= 3, 'street, and two decks or more over it');
  let top = 0; for (let k = 0; k < out.pts.length; k++) { const p = out.pts[k]; for (const h of W.raisedHits(p.x, p.y)) if (h.r === back && out.z[k] - h.z > 57) top++; } assert.ok(top > 0, 'one left turn goes over the other');
  for (const r of [...links, ...turns]) for (const p of r.piers) { const s = W.nearestRoadSample(p.x, p.y, 90); assert.ok(!s || W.roadPaths[s.ri].raised || Math.hypot(s.x - p.x, s.y - p.y) > s.half + 10, 'a column in the street'); assert.ok(!W.raisedHits(p.x, p.y).some(h => h.z < p.top - 20), 'a column through a deck'); }
});
test('stack: all four ways between the ring and the link can be driven, and the link to its end, without touching a wall', () => {
  const out = links.find(r => !r.on), back = links.find(r => r.on), at = (r, to) => r.junctions.find(j => j.to === to.index), lap = (r, s0, s1) => line(r, s0 + r.len, s1 + r.len, r.width * .2);
  const L1 = loops.find(r => at(out, r)), L2 = loops.find(r => r !== L1), right = turns.find(r => at(r, out)), left = turns.find(r => at(r, back)), w = .2, J = (r, o) => at(r, o).ts;
  const ways = {
    'ring to link, left': [...lap(L1, J(out, L1) - 500, J(out, L1) - 60), ...line(out, 30, out.len - 30, out.width * w)],
    'ring to link, right': [...lap(L2, J(right, L2) - 500, J(right, L2) - 60), ...line(right, 30, right.len - 30), ...line(out, J(right, out) + 60, J(right, out) + 900, out.width * w)],
    'link to ring, left': [...line(back, 30, back.len - 30, back.width * w), ...lap(L1, J(back, L1) + 60, J(back, L1) + 700)],
    'link to ring, right': [...line(back, J(left, back) - 700, J(left, back) - 60, back.width * w), ...line(left, 30, left.len - 30), ...lap(L2, J(left, L2) + 60, J(left, L2) + 700)],
  };
  for (const [name, pts] of Object.entries(ways)) {
    const a = pts[0], b = pts[2], on = name.startsWith('ring') ? (name.endsWith('left') ? L1 : L2) : back; put(P, a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x)); const h = W.raisedHits(a.x, a.y).find(o => o.r === on); if (h && h.rise > 3) P.vehicle.z = h.z + 3;
    const g = drive(pts, () => null, 230); assert.ok(g.k >= g.n - 3, `${name}: got to ${g.k} of ${g.n}`); assert.equal(g.hits, 0, `${name}: hit something`);
  }
});
test('stack: the route finder uses it, from the ring to the avenue the link lands on and back', () => {
  const out = links.find(r => !r.on), back = links.find(r => r.on), L = loops.find(r => out.junctions.some(j => j.to === r.index)), j = out.junctions.find(j => !W.roadPaths[j.to].raised), s = out.junctions.find(q => q.to === L.index).ts;
  const go = W.findRoute(L.index, Math.max(1, s - 300), j.to, j.ts, 60000), home = W.findRoute(j.to, j.ts, L.index, back.junctions.find(q => q.to === L.index).ts + 300, 60000);
  assert.ok(go && go.segs.some(q => q.ri === out.index), 'out by the link'); assert.ok(home && home.segs.some(q => q.ri === back.index), 'and back by it');
});
