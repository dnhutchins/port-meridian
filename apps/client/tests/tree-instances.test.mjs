import test from 'node:test';
import assert from 'node:assert/strict';
import { TREE_SHAPES, TREE_SHAPE, TREE_SHADOW_PTS, TREE_SHADOW_N, TREE_VFLOATS, TREE_STRIDE, treeShapeData, packTrees, treeTier } from '../src/tree-instances.js';

// a card point at radius r: [side, up]
const at = (p, r) => [p[0] + p[1] * r, p[2] + p[3] * r];

test('the cards are the ones drawTree drew before v21.6', () => {
  const r = 20, close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
  // far conifer: one triangle from ±1.6r at 6 up to the tip at zc + 44 = 74
  const fc = TREE_SHAPES[TREE_SHAPE.FAR_CONIFER][0].pts.map(p => at(p, r));
  assert.deepEqual(fc, [[-1.6 * r, 6], [1.6 * r, 6], [0, 74]]);
  // far broadleaf: trunk to zc = 34 + 1.25r, an octagon round (0, zc)
  const fb = TREE_SHAPES[TREE_SHAPE.FAR_BROAD];
  assert.deepEqual(at(fb[0].pts[2], r), [1.4, 34 + 1.25 * r]);
  fb[1].pts.forEach((p, i) => { const a = i * Math.PI / 4, q = at(p, r); close(q[0], Math.cos(a) * r * 1.5); close(q[1], 34 + 1.25 * r + Math.sin(a) * r * 1.2); });
  // mid conifer: five layers, the fourth a lighter green, each lit a little more
  const mc = TREE_SHAPES[TREE_SHAPE.MID_CONIFER];
  assert.equal(mc.length, 6);
  mc.slice(1).forEach((P, k) => { const w = r * (1.65 - k * .29), z0 = 11 + k * 14; assert.deepEqual(P.pts.map(p => at(p, r)).map(v => v.map(x => +x.toFixed(9))), [[-w, z0], [w, z0], [0, z0 + 31]].map(v => v.map(x => +x.toFixed(9)))); close(P.k, .88 + k * .05); });
  assert.deepEqual(mc[4].col.slice(0, 3), [0x3a, 0x6b, 0x4a]);
  // mid broadleaf: three crowns of 24, 18 and 16 points, the two smaller ones pushed back
  const mb = TREE_SHAPES[TREE_SHAPE.MID_BROAD];
  assert.deepEqual(mb.slice(1).map(P => P.pts.length), [24, 18, 16]);
  assert.deepEqual(mb.map(P => P.bias), [0, 0, -.5, -.3]);
  const q = at(mb[2].pts[0], r); close(q[0], -.3 * r + .95 * r); close(q[1], 34 + 1.25 * r + .45 * r);
  for (const S of TREE_SHAPES) for (const P of S) assert.equal(P.col.length, 4);   // rgba, as worldPolyT takes it
});

test('the GPU shapes are fans of the same polygons, and the shadow comes last', () => {
  const D = treeShapeData(), tris = S => S.reduce((n, P) => n + P.pts.length - 2, 0);
  assert.equal(D.length, TREE_SHAPES.length + 1);
  TREE_SHAPES.forEach((S, i) => { assert.equal(D[i].idx.length, tris(S) * 3); assert.equal(D[i].verts.length, S.reduce((n, P) => n + P.pts.length, 0) * TREE_VFLOATS); });
  const sh = D[TREE_SHAPE.SHADOW];
  assert.equal(sh.verts.length, TREE_SHADOW_N * TREE_VFLOATS);
  assert.equal(sh.idx.length, (TREE_SHADOW_N - 2) * 3);
  for (let i = 0; i < TREE_SHADOW_N; i++) { assert.equal(sh.verts[i * TREE_VFLOATS + 9], i); assert.ok(sh.verts[i * TREE_VFLOATS + 7] < 0); }   // a point index, unlit
  assert.deepEqual([...sh.verts.slice(0, 2)].map(v => +v.toFixed(6)), TREE_SHADOW_PTS[0].map(v => +v.toFixed(6)));
  for (let i = 0; i < D[0].verts.length / TREE_VFLOATS; i++) assert.equal(D[0].verts[i * TREE_VFLOATS + 9], -1);
});

test('packing puts conifers first and keeps places and shadow heights relative', () => {
  const tree = (x, kind, wild = false) => ({ x, y: 500, z: 30, r: 26.6, kind, wild, sz: Array.from({ length: TREE_SHADOW_N }, (_, i) => 30.3 + i) });
  const P = packTrees([tree(1010, 0), tree(1020, 1, true), tree(1030, 0), tree(1040, 1)], 1000, 400), F = new Float32Array(P.data.buffer);
  assert.equal(P.data.byteLength, P.n * TREE_STRIDE);
  assert.deepEqual(P.groups, [{ first: 0, count: 2 }, { first: 2, count: 2 }]);
  const row = i => [...F.slice(i * 16, i * 16 + 16)];
  assert.deepEqual(row(0).slice(0, 5).map(v => +v.toFixed(3)), [20, 100, 30, 26.6, 3]);   // the wild conifer first
  assert.equal(row(1)[4], 1); assert.equal(row(2)[4], 0); assert.equal(row(2)[0], 10);
  assert.deepEqual(row(3).slice(5, 15).map(v => +v.toFixed(3)), Array.from({ length: 10 }, (_, i) => +(.3 + i).toFixed(3)));
});

test('which version shows where, as drawTree chooses it', () => {
  const lod = { near: 1100, mid: 2600, nearW: 750, midW: 1700 };
  assert.equal(treeTier(1000, false, false, lod), 0);
  assert.equal(treeTier(2000, false, false, lod), 0);   // a broadleaf keeps its model to mid
  assert.equal(treeTier(2000, true, false, lod), 1);    // a conifer is a card from near
  assert.equal(treeTier(1100, true, false, lod), 0);
  assert.equal(treeTier(3000, false, false, lod), 1);
  assert.equal(treeTier(3500, false, false, lod), 2);
  assert.equal(treeTier(2000, false, true, lod), 1);    // woods: mid 1700, far 2400
  assert.equal(treeTier(2500, false, true, lod), 2);
  assert.equal(treeTier(6800, false, false, lod), -1);
  const low = { near: 495, mid: 1170, nearW: 337.5, midW: 765 };   // treeLod .45
  assert.equal(treeTier(1200, false, false, low), 1);
});
