import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import './story.mjs';
import { createSim } from '../src/blackout.js';

// v19.0: interstates. Divided freeways along every fourth line of cell edges, routed round the towns,
// over every highway they cross on a bridge, with a diamond interchange per stretch.
W.buildWorld('harbor-falcon-42', { render: false });
const BOX = { x: -75000, y: -75000, w: 150000, h: 150000 };
const ISTS = W.interstatesNear(BOX, 0);

test('interstates: both ways, clear of every town and airport, gently graded', () => {
  assert.ok(ISTS.some(H => H.dir === 0) && ISTS.some(H => H.dir === 1), 'east–west and north–south');
  assert.ok(ISTS.length >= 8, `${ISTS.length} stretches`);
  for (const H of ISTS) {
    assert.match(H.name, H.dir ? /^I-\d*5$/ : /^I-\d*0$/, 'east–west even, north–south odd');
    for (const S of W.settlementsNear(H.box, 0)) for (const p of H.pts) {
      assert.ok(!W.inRect(p.x, p.y, S.box, 0), `${H.key} stays out of ${S.name}`);
      for (const P of S.pads) assert.ok(!W.inRect(p.x, p.y, P, 0), `${H.key} stays off ${S.name}'s airport`);
    }
    for (let k = 1; k < H.pts.length; k++) {
      const g = Math.abs(H.prof[k] - H.prof[k - 1]) / Math.hypot(H.pts[k].x - H.pts[k - 1].x, H.pts[k].y - H.pts[k - 1].y);
      assert.ok(g < .07, `${H.key}: grade ${(g * 100).toFixed(1)}% at ${k}`);
    }
  }
  // stretches meet end to end at their nodes, level
  for (const H of ISTS) {
    const N = H.dir ? W.istSeg(H.a, H.b + 1, 1) : W.istSeg(H.a + 1, H.b, 0); if (!N) continue;
    const e = H.pts[H.pts.length - 1], s = N.pts[0];
    assert.ok(Math.hypot(e.x - s.x, e.y - s.y) < 1, `${H.key} meets the next stretch`);
    assert.ok(Math.abs(H.prof[H.prof.length - 1] - N.prof[0]) < 2, `${H.key} meets it level`);
  }
});

test('interstates: over every highway on a bridge, with room beneath', () => {
  let n = 0;
  for (const H of ISTS) for (const c of H.crossings) {
    n++;
    const p = W.istAt(H, c.s), deck = W.istDeckZ(p.x, p.y);
    assert.ok(deck !== null, `${H.key}: a deck over ${c.T.name}`);
    assert.ok(deck - c.rz > 60, `${H.key}: ${((deck - c.rz) / 10).toFixed(1)} m over ${c.T.name}`);
    assert.ok(Math.abs(W.terrainHeight(c.x, c.y) - c.rz) < 4, `${c.T.name} keeps its level under the bridge`);
  }
  assert.ok(n >= ISTS.length, `${n} crossings`);
  // where two interstates cross, only the north–south one is on the bridge: the east–west one stays down
  const fly = ISTS.find(H => H.dir === 1 && H.spans.some(sp => sp.node)), sp = fly.spans.find(q => q.node);
  assert.ok(W.istDeckZ(sp.x, sp.y, 1) !== null, 'the north–south carriageway is on its deck');
  assert.equal(W.istDeckZ(sp.x, sp.y, 0), null, 'the east–west one passes under it');
  assert.ok(W.istDeckZ(sp.x, sp.y, 1) - W.terrainHeight(sp.x, sp.y) > 60, 'with room to spare');
  // and off the bridges you drive on the graded land
  const H = ISTS[0], q = W.istAt(H, H.len / 2 + 9000 > H.len ? H.len / 3 : H.len / 2);
  if (!H.spans.some(sp => q.k >= sp.k0 && q.k <= sp.k1)) assert.equal(W.istDeckZ(q.x, q.y), null);
});

test('interstates: a diamond per stretch, its ramps from the carriageways to the highway', () => {
  const withExit = ISTS.filter(H => H.exit);
  assert.ok(withExit.length >= ISTS.length * .7, `${withExit.length} of ${ISTS.length} stretches have an exit`);
  for (const H of withExit) {
    assert.equal(H.ramps.length, 4);
    for (const R of H.ramps) {
      const cw = W.istCarriage(H, R.side), atCw = R.on ? R.pts[R.pts.length - 1] : R.pts[0], atRoad = R.on ? R.pts[0] : R.pts[R.pts.length - 1];
      assert.ok(cw.some(p => Math.hypot(p.x - atCw.x, p.y - atCw.y) < 30), `${R.key} leaves or joins its carriageway`);
      assert.ok(H.exit.T.pts.some(p => Math.hypot(p.x - atRoad.x, p.y - atRoad.y) < 40), `${R.key} meets ${H.exit.T.name}`);
      assert.ok(R.dest && R.exitNo > 0, 'it says where it goes');
    }
  }
});

test('interstates: one-way carriageways and ramps; driving over a bridge stays on the deck', () => {
  const H = ISTS.find(I => I.exit && I.spans.some(sp => !sp.node)), sp = H.spans.find(q => !q.node);
  const sim = createSim({ emit: () => {}, random: W.rngFactory(7) });
  const P = sim.addPlayer({ id: 'local', name: 'T' }); let q = 0;
  const run = (c, n) => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30, ...c }]); sim.tick(1 / 30); } };
  const s0 = sp.s0 - 900, p0 = W.istAt(H, s0), lane = W.IST.off + 18;
  W.ensureAround([{ x: p0.x, y: p0.y }], 3500);
  const roads = W.roadPaths.filter(r => r && (r.ist || r.ramp) && !r.foreign);
  assert.ok(roads.length >= 2 && roads.every(r => r.oneway), 'carriageways and ramps are one way');
  for (const r of roads.filter(r => r.ist)) for (const j of r.junctions) { const o = W.roadPaths[j.to]; assert.ok(o.ist || o.ramp, `${r.name} meets only its ramps (met ${o.name})`); }
  W.ensureAround([{ x: W.SPAWN.x, y: W.SPAWN.y }], 1500); P.x = W.SPAWN.x; P.y = W.SPAWN.y; run({}, 3);
  // routes (GPS, tow trucks) only go the way a one-way road runs
  const cw = roads.find(r => r.ist && r.len > 3000);
  const back = W.findRoute(cw.index, cw.len - 200, cw.index, 200);
  if (back) for (const sg of back.segs) if (W.roadPaths[sg.ri].oneway) assert.ok(sg.s1 >= sg.s0 - .5, `no wrong-way leg on ${W.roadPaths[sg.ri].name}`);
  const fwd = W.findRoute(cw.index, 200, cw.index, cw.len - 200); assert.ok(fwd && fwd.segs.every(sg => sg.s1 >= sg.s0 - .5), 'and straight along it the right way');
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 15; P.y = car.y; sim.interact('local');
  const v = P.vehicle; assert.ok(v, 'in a car');
  Object.assign(v, { x: p0.x - p0.ty * lane, y: p0.y + p0.tx * lane, a: Math.atan2(p0.ty, p0.tx), speed: 0, vx: 0, vy: 0, z: undefined, air: false, damage: 0 });
  P.x = v.x; P.y = v.y; run({}, 2);
  let onSpan = 0, worst = 0;
  for (let t = 0; t < 30 * 40; t++) {
    const pr = W.istAt(H, Math.min(H.len, ((v.x - p0.x) * p0.tx + (v.y - p0.y) * p0.ty) + s0 + 120)), tx = pr.x - pr.ty * lane, ty = pr.y + pr.tx * lane;
    const err = W.angleWrap(Math.atan2(ty - v.y, tx - v.x) - v.a);
    run({ f: Math.abs(v.speed) > 260 ? 0 : .8, s: Math.max(-1, Math.min(1, err * 2.5)) }, 1);
    const d = W.istDeckZ(v.x, v.y);
    if (d !== null) { onSpan++; worst = Math.max(worst, Math.abs((v.z ?? 0) - d)); }
    if ((v.x - p0.x) * p0.tx + (v.y - p0.y) * p0.ty > sp.s1 - s0 + 300) break;
  }
  assert.ok(onSpan > 10, `drove over the bridge (${onSpan} ticks on it)`);
  assert.ok(worst < 8, `on the deck all the way (off by ${worst.toFixed(1)})`);
});

test('interstates: nothing faces them or grows on them: trees off the verges, buildings well back', () => {
  const H = ISTS.find(I => I.dir === 0) || ISTS[0], mid = W.istAt(H, H.len / 2);
  W.ensureAround([{ x: mid.x, y: mid.y }], 3000);
  const near = (x, y) => { let best = Infinity; for (const I of ISTS) for (let k = 0; k < I.pts.length; k += 2) { const d = Math.hypot(I.pts[k].x - x, I.pts[k].y - y); if (d < best) best = d; } return best; };
  let trees = 0, blds = 0;
  for (const t of W.trees) if (Math.hypot(t.x - mid.x, t.y - mid.y) < 2500) { trees++; assert.ok(near(t.x, t.y) > W.IST.half + 90, `a tree ${Math.round(near(t.x, t.y))} from the line`); }
  for (const b of W.buildings) if (Math.hypot(b.x - mid.x, b.y - mid.y) < 2500 && !b.turbine) { blds++; assert.ok(near(b.x + b.w / 2, b.y + b.h / 2) > W.IST.half + 230, `a building ${Math.round(near(b.x + b.w / 2, b.y + b.h / 2))} from the line`); }
  assert.ok(trees > 20, `countryside around it (${trees} trees, ${blds} buildings)`);
});
