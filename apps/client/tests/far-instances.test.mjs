import test from 'node:test';
import assert from 'node:assert/strict';
import { packFarItems, countAtLeast, shapeOf, SHAPE_DATA, SHAPE_FLOATS, INST_STRIDE, FLAG_PART, FLAG_HIDE_TINY, FLAG_HOUSE } from '../src/far-instances.js';

// a far item as farItemOf makes it (only what the packer reads)
const item = (o = {}) => ({ x: 1000, y: 2000, w: 80, h: 60, base: 10, top: 200, cx: 1040, cy: 2030, rad: 50, m: 190, col: [10, 20, 30, 1], roof: [40, 50, 60, 1],
  sty: 1, tone: 3 << 3, em: .5, fou: 16, fov: 32, pitch: 0, ridgeX: true, prism: false, sb: null, part: false, ...o });

test('each far item gets the shape drawFarBox would draw', () => {
  assert.equal(shapeOf(item()), 0);
  assert.equal(shapeOf(item({ pitch: 20, ridgeX: true })), 1);
  assert.equal(shapeOf(item({ pitch: 20, ridgeX: false })), 2);
  assert.equal(shapeOf(item({ prism: true, pitch: 20 })), 3);
  assert.equal(shapeOf(item({ sb: { zs: 120, ins: 8 }, pitch: 20 })), 0);   // a setback is boxes whatever else
});

test('packing groups by shape, keeps largest first and stores places relative to the tile', () => {
  const items = [item({ m: 900, sb: { zs: 600, ins: 10 } }), item({ m: 500, pitch: 20 }), item({ m: 300 }), item({ m: 200, prism: true }), item({ m: 100, part: true })];
  const P = packFarItems(items, 900, 1900), F = new Float32Array(P.data.buffer), U = P.data;
  assert.equal(P.data.byteLength, P.n * INST_STRIDE);
  assert.deepEqual(P.groups.map(g => [g.shape, g.first, g.count]), [[0, 0, 4], [1, 4, 1], [3, 5, 1]]);
  assert.deepEqual([...P.groups[0].ms], [900, 900, 300, 100]);
  const at = k => ({ box: [...F.subarray(k * 16, k * 16 + 4)], z: [...F.subarray(k * 16 + 4, k * 16 + 8)], flags: U[k * INST_STRIDE + 57], styTone: U[k * INST_STRIDE + 51] | U[k * INST_STRIDE + 55] });
  // the setback tower: the lower box stands in for the whole when tiny; the upper one then goes
  assert.deepEqual(at(0).box, [100, 100, 80, 60]); assert.deepEqual(at(0).z, [6, 600, 10, 200]); assert.equal(at(0).flags, 0);
  assert.deepEqual(at(1).box, [110, 110, 60, 40]); assert.deepEqual(at(1).z, [600, 200, 10, 200]); assert.equal(at(1).flags, FLAG_HIDE_TINY);
  assert.equal(at(3).flags, FLAG_PART);
  assert.deepEqual(at(4).z, [6, 200, 10, 20]); assert.equal(at(4).flags, FLAG_HOUSE);   // the house carries its pitch
  assert.deepEqual(at(5).z, [10, 200, 10, 0]);   // round: from the base, as prismW
  assert.equal(at(2).styTone, 1 | 3 << 3);
  assert.equal(U[56], 128);   // lit windows .5 → 128
});

test('countAtLeast is how many lead the list (largest first) at that size or more', () => {
  const ms = new Float32Array([90, 50, 50, 20, 5]);
  for (const m of [100, 90, 60, 50, 21, 20, 1, 0]) assert.equal(countAtLeast(ms, m), [...ms].filter(v => v >= m).length);
  assert.equal(countAtLeast(new Float32Array(0), 3), 0);
});

test('the shapes are closed and their walls face out', () => {
  for (const [s, S] of SHAPE_DATA.entries()) {
    const nv = S.verts.length / SHAPE_FLOATS;
    assert.ok(S.idx.every(i => i < nv), `shape ${s}: index in range`);
    assert.equal(S.idx.length % 3, 0);
    for (let t = 0; t < S.idx.length; t += 3) {
      const v = [0, 1, 2].map(k => S.verts.subarray(S.idx[t + k] * SHAPE_FLOATS, S.idx[t + k] * SHAPE_FLOATS + SHAPE_FLOATS));
      assert.ok(v.every(q => q[3] === v[0][3]), 'a triangle stays on one face');
      const face = v[0][3];
      if (face <= 3) {   // a wall's normal points away from the box centre (.5, .5)
        const mx = (v[0][0] + v[1][0] + v[2][0]) / 3 - .5, my = (v[0][1] + v[1][1] + v[2][1]) / 3 - .5;
        assert.ok(mx * v[0][4] + my * v[0][5] > 0, `shape ${s} face ${face} faces out`);
      }
      if (face === 7) for (const q of v) assert.ok(Math.abs(Math.hypot(q[0], q[1]) - 1) < 1e-6);
    }
  }
  // a house has its ridge in the middle of the right axis
  const ridge = S => { const out = []; for (let i = 0; i < S.verts.length; i += SHAPE_FLOATS) if (S.verts[i + 2] === 2) out.push([S.verts[i], S.verts[i + 1]]); return out; };
  assert.ok(ridge(SHAPE_DATA[1]).every(([, y]) => y === .5));
  assert.ok(ridge(SHAPE_DATA[2]).every(([x]) => x === .5));
});

test('a mesh takes a colour as [r, g, b, a] as well as a string', async () => {
  const { packMesh, MESH_STRIDE } = await import('../src/mesh.js');
  const quad = [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 10, y: 10, z: 0 }, { x: 0, y: 10, z: 0 }];
  const parse = () => [255, 255, 255, 1];   // as rgbaColor does with anything it can't read
  const m = packMesh([quad, [79, 83, 86, 1], 1, null, 4, 1, 1, 0, 0, 1], [0, 0, 1], 0, 0, parse);
  assert.deepEqual([...m.verts.subarray(20, 24)], [79, 83, 86, 255]);
  assert.equal(m.verts.byteLength, 4 * MESH_STRIDE);
});
