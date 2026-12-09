import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';

// v17.6: the streets tie together. Near dead ends are joined, a street that points at another runs
// on into it, and what's left ends in a cul-de-sac with houses round it. The metro's superblocks
// get through streets (grids, ladders, spines and crescents) instead of stubs off the avenues.
W.buildWorld('harbor-falcon-42', { render: false });
W.ensureAround([{ x: 0, y: 0 }], 14000);
const roads = W.roadPaths.filter(r => r && !r.foreign && r.pts && r.pts.length > 1);
const S = W.settlement(0, 0), inTown = p => W.inRect(p.x, p.y, S.box, 0);

test('streets: few dead ends, and none that nearly meet another', () => {
  const touches = (p, self) => roads.some(r => r !== self && r.pts.some(q => Math.hypot(q.x - p.x, q.y - p.y) < r.width * .6 + 30));
  const local = roads.filter(r => r.kind === 'local' && inTown(r.pts[0]));
  const ends = [];
  for (const r of local) for (const p of [r.pts[0], r.pts[r.pts.length - 1]]) if (!touches(p, r)) ends.push(p);
  assert.ok(local.length > 300, `Port Meridian has its streets (${local.length})`);
  assert.ok(ends.length < local.length * .08, `dead ends are rare (${ends.length} of ${local.length} streets)`);
  let close = 0;
  for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) if (Math.hypot(ends[i].x - ends[j].x, ends[i].y - ends[j].y) < 400) close++;
  assert.ok(close <= 3, `dead ends within 40 m of each other (${close})`);
});

test('streets: cul-de-sacs are rings on the network, with houses round them', () => {
  const cul = roads.filter(r => r.cul && inTown(r.cul));
  assert.ok(cul.length >= 20, `cul-de-sacs in Port Meridian (${cul.length})`);
  let lined = 0;
  for (const r of cul) {
    const P = r.pts, c = r.cul;
    assert.ok(Math.hypot(P[0].x - P[P.length - 1].x, P[0].y - P[P.length - 1].y) < 1, 'a closed ring');
    for (const p of P) assert.ok(Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - c.r) < 2, 'round its island');
    assert.ok(r.junctions.some(j => roads.includes(W.roadPaths[j.to])), 'joined to its street');
    const near = W.buildings.filter(b => Math.hypot(b.x + b.w / 2 - c.x, b.y + b.h / 2 - c.y) < c.r + 400).length;
    if (near >= 2) lined++;
    for (const b of W.buildings) {   // nothing built on the island or the turning circle
      const qx = Math.max(b.x, Math.min(c.x, b.x + b.w)), qy = Math.max(b.y, Math.min(c.y, b.y + b.h));
      assert.ok(Math.hypot(qx - c.x, qy - c.y) > c.r + r.width * .5, `building clear of the cul-de-sac at ${Math.round(c.x)},${Math.round(c.y)}`);
    }
  }
  assert.ok(lined / cul.length > .7, `houses round the cul-de-sacs (${lined} of ${cul.length})`);
});

test('streets: metro superblocks have through streets, and locals bend gently', () => {
  // a through street: a local whose two ends both meet other roads
  const meets = (p, self) => roads.some(r => r !== self && r.pts.some(q => Math.hypot(q.x - p.x, q.y - p.y) < r.width * .6 + 30));
  const local = roads.filter(r => r.kind === 'local' && !r.ring && inTown(r.pts[0]));
  const through = local.filter(r => meets(r.pts[0], r) && meets(r.pts[r.pts.length - 1], r));
  assert.ok(through.length > local.length * .6, `most streets go somewhere (${through.length} of ${local.length})`);
  // sinuosity: path length over end-to-end distance, for the plain (non-crescent) locals
  let wiggly = 0, n = 0;
  for (const r of local) {
    let L = 0; for (let k = 1; k < r.pts.length; k++) L += Math.hypot(r.pts[k].x - r.pts[k - 1].x, r.pts[k].y - r.pts[k - 1].y);
    const d = Math.hypot(r.pts[0].x - r.pts[r.pts.length - 1].x, r.pts[0].y - r.pts[r.pts.length - 1].y);
    if (d < 300) continue; n++; if (L / d > 1.25) wiggly++;
  }
  assert.ok(wiggly < n * .12, `few swoopy streets (${wiggly} of ${n})`);
  // houses along them, closer together than before
  const homes = W.buildings.filter(b => b.house && inTown({ x: b.x, y: b.y })).length;
  assert.ok(homes > 1500, `homes in Port Meridian (${homes})`);
});

// v17.7: a metro cell's levelling fades out past its box. It used to stop dead in the next cell,
// leaving a 1-10 m step in the land along every seam (cars hit it as a wall).
test('land: no steps along the metro seams', () => {
  let worst = 0, at = null;
  for (const line of [12400, 17600]) for (let t = -14000; t <= 42000; t += 50) for (const [x, y, dx, dy] of [[line - 6, t, 12, 0], [t, line - 6, 0, 12]]) {
    const d = Math.abs(W.physGround(x + dx, y + dy) - W.physGround(x, y)) / 12;
    if (d > worst) { worst = d; at = [x, y]; }
  }
  assert.ok(worst < .6, `steepest grade across a seam ${worst.toFixed(2)} at ${at}`);
});
