// The ground thousands of km out. One slow test, alone so nothing waits behind it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';

test('endless world: the ground is finite and walkable everywhere; no world edge', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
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
