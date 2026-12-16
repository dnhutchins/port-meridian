import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packMesh, octNormal, MESH_OBJ_STRIDE, OBJ_NEAR } from '../src/mesh.js';

// v21.15: a building mesh's one-sided polygons (an awning's top and underside, faces 5 and 6; a gable's rake boards,
// faces 1 to 4) are hidden from the wrong side by the vertex shader. It decided from each corner's own position, with
// the plane's normal kept in two bytes: within a few centimetres of an awning's plane (which, carried on, crosses the
// street at eye height and rises behind the building) some corners were hidden and the rest drew a sheet or a long
// streak out to the middle of the screen. Now each polygon carries its plane's offset (aSide), and every corner decides
// from the same three numbers.
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const rgba = () => [200, 100, 50, 1], F = Math.fround, FW = MESH_OBJ_STRIDE / 4;

// an awning as shopfront draws it: from 2.4 m at the wall out 1.3 m and down to 2.1 m, along a wall turned by `a`
function awning(a, cx, cy, len = 80) {
  const ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux, P = (s, o, z) => ({ x: cx + ux * s + nx * o, y: cy + uy * s + ny * o, z });
  return { pts: [P(-len / 2, 1, 124), P(len / 2, 1, 124), P(len / 2, 14, 121), P(-len / 2, 14, 121)], nx, ny, ux, uy };
}
// the shader's decision, corner by corner, in float32 as the GPU would: before (from the corner) and now (from aSide)
function decide(m, cam, ox, oy, nVerts) {
  const f = new Float32Array(m.verts.buffer), u8 = m.verts, off = [F(ox - cam.x), F(oy - cam.y), F(-cam.z)], old = [], now = [];
  for (let v = 0; v < nVerts; v++) {
    const o = v * FW, ob = v * MESH_OBJ_STRIDE, fc = u8[ob + 49];
    const fn = fc >= 5 ? octNormal(u8[ob + 50], u8[ob + 51]).map(F) : [[1, 0], [-1, 0], [0, 1], [0, -1]][fc - 1].concat(0);
    const p = [F(f[o] + off[0]), F(f[o + 1] + off[1]), F(f[o + 2] + off[2])];
    old.push(-(p[0] * fn[0] + p[1] * fn[1] + p[2] * fn[2]) <= 0);
    now.push(-(off[0] * fn[0] + off[1] * fn[1] + off[2] * fn[2]) - f[o + 13] <= 0);
  }
  return { old, now };
}
const split = a => a.some(x => x) && a.some(x => !x);

test('one-sided polygons (v21.15): every corner decides the same, and the side is right', () => {
  let oldSplits = 0, tries = 0;
  for (let k = 0; k < 24; k++) {
    const aw = awning(k * .27 + .05, 3000 + k * 37.3, -1800 + k * 11.9), ox = 2400, oy = -2400;
    const m = packMesh([aw.pts, 'solid', 1, null, 0, 1, 1, 0, 0, 1, 0, 0 << 8 | 5 << 4 | OBJ_NEAR], [], ox, oy, rgba, null, [{ cx: aw.pts[0].x, cy: aw.pts[0].y, flags: 0 }]);
    const f = new Float32Array(m.verts.buffer);
    assert.equal(new Set([0, 1, 2, 3].map(v => f[v * FW + 13])).size, 1, 'one offset for the polygon');
    // the true plane, and cameras on it (out over the street, behind the wall), along the wall
    const [A, B, C] = aw.pts, u = [B.x - A.x, B.y - A.y, B.z - A.z], w = [C.x - A.x, C.y - A.y, C.z - A.z];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (let D = -200; D <= 200; D += 9) for (let s = -150; s <= 150; s += 31) for (const h of [0, 3, -3]) {
      const x = A.x + aw.nx * D + aw.ux * s, y = A.y + aw.ny * D + aw.uy * s, z = A.z - (n[0] * (x - A.x) + n[1] * (y - A.y)) / n[2] + h;   // h: 30 cm above or below it, or on it
      const r = decide(m, { x, y, z }, ox, oy, 4); tries++;
      if (split(r.old)) oldSplits++;
      assert.ok(!split(r.now), `corners split at D ${D}, along ${s}, ${h} off the plane`);
      if (h) assert.equal(r.now[0], (n[0] * (x - A.x) + n[1] * (y - A.y) + n[2] * (z - A.z)) * Math.sign(n[2]) < 0, 'hidden only from below (face 5: the top)');
    }
  }
  assert.ok(oldSplits > tries * .05, `the old way split polygons here (${oldSplits} of ${tries}), so this test would have caught it`);
  // a gable's rake board (face 1, seen from +x only): a board's face whose corners don't share one x
  const board = [{ x: 500.5, y: 100, z: 50 }, { x: 500.5, y: 140, z: 80 }, { x: 500.2, y: 140, z: 82 }, { x: 500.2, y: 100, z: 52 }];
  const mb = packMesh([board, 'solid', 1, null, 0, 1, 1, 0, 0, 1, 0, 0 << 8 | 1 << 4 | OBJ_NEAR], [], 0, 0, rgba, null, [{ cx: 500, cy: 120, flags: 0 }]);
  for (const cx of [500.25, 500.3, 500.4, 500.45]) assert.ok(!split(decide(mb, { x: cx, y: 120, z: 60 }, 0, 0, 4).now));
  assert.ok(decide(mb, { x: 520, y: 120, z: 60 }, 0, 0, 4).now.every(x => !x), 'seen from +x');
  assert.ok(decide(mb, { x: 480, y: 120, z: 60 }, 0, 0, 4).now.every(x => x), 'hidden from -x');
  // the shader reads it: one attribute, the decision from uOff and aSide only
  assert.match(gl, /layout\(location=15\) in float aSide;/);
  assert.match(gl, /\[15, 1, gl\.FLOAT, false, 52\]/);   // aSide, location 15 at byte 52 (meshAttribs, v21.16)
  assert.match(gl, /if\(-dot\(uOff,fn\)-aSide<=0\.0\) hide=true;/);
  assert.match(gl, /if\(-dot\(uOff\.xy,fn\)-aSide<=0\.0\) hide=true;/);
  assert.doesNotMatch(gl, /dot\(-p,fn\)|dot\(-p\.xy,fn\)/, 'no corner decides from its own position');
});
