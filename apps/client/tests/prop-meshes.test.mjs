import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packMesh, propSteps, stepRuns, MESH_OBJ_STRIDE, REC_SLOTS, OBJ_DAY, OBJ_NIGHT } from '../src/mesh.js';

// v21.29: street props, lamps, signals' poles and arms, lots' ground, fences, lot furniture and wrecks are kept on the
// GPU in props meshes (game.js propFrame, recProp; gl-renderer MESH_PROP). An object is recorded at a distance inside
// each step its drawer distinguishes, and a polygon the same in neighbouring steps is kept once with its range.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const parse = () => [200, 100, 50, 1];

test('prop steps: each step is recorded at a distance inside it, up to where the drawer stops', () => {
  const S = propSteps([900, 2400], 4200);
  assert.equal(S.length, 3);
  for (const [lo, hi, d] of S) { assert.ok(d < hi, `${d} < ${hi}`); assert.ok(lo === -Infinity ? d >= 0 : d > lo, `${d} > ${lo}`); }
  assert.deepEqual(S.map(s => s[1]), [900, 2400, 4200]);
  // edges at or past the cut are dropped
  assert.deepEqual(propSteps([500, 700, 900, 1100], 700).map(s => s.slice(0, 2)), [[-Infinity, 500], [500, 700]]);
  assert.deepEqual(propSteps([], 1200).map(s => s.slice(0, 2)), [[-Infinity, 1200]]);
});

test('prop steps: a polygon in neighbouring steps is one run; a repeated one stays two', () => {
  // step 0 (near): a, b, b, c; step 1: a, b, d; step 2: a
  const R = stepRuns([['a', 'b', 'b', 'c'], ['a', 'b', 'd'], ['a']]);
  const by = k => R.filter(r => r.k === k);
  for (const r of R) r.k = [['a', 'b', 'b', 'c'], ['a', 'b', 'd'], ['a']][r.b0][r.j];
  assert.deepEqual(by('a').map(r => [r.b0, r.b1]), [[0, 2]]);
  assert.deepEqual(by('b').map(r => [r.b0, r.b1]).sort(), [[0, 0], [0, 1]]);   // the second b of step 0 has no partner in step 1
  assert.deepEqual(by('c').map(r => [r.b0, r.b1]), [[0, 0]]);
  assert.deepEqual(by('d').map(r => [r.b0, r.b1]), [[1, 1]]);
  assert.equal(R.length, 5);
});

test('props mesh: each vertex carries its reach and where it shows from, and its tag bits', () => {
  const sq = (x, y) => [{ x, y, z: 0 }, { x: x + 5, y, z: 0 }, { x: x + 5, y: y + 5, z: 0 }, { x, y: y + 5, z: 0 }];
  const rec = [], ranges = [];
  const poly = (pts, tag) => rec.push(pts, '#fff', 1, null, 0, 1, 1, 0, 0, 1, 0, tag);
  poly(sq(10, 10), 0 << 8 | 1 | 2 | OBJ_NIGHT); ranges.push(900, 4200);
  poly(sq(30, 10), 1 << 8 | OBJ_DAY); ranges.push(0, 1234.4);
  const P = packMesh(rec, [0, 0, 1], 0, 0, parse, [], [{ cx: 12, cy: 12, flags: 0 }, { cx: 32.125, cy: 12, flags: 0 }], ranges);
  const dv = new DataView(P.verts.buffer, P.verts.byteOffset, P.verts.byteLength), S = MESH_OBJ_STRIDE;
  const vert = v => ({ obj: [dv.getFloat32(v * S + 40, true), dv.getFloat32(v * S + 44, true)], tag: Array.from(P.verts.subarray(v * S + 48, v * S + 52)), inner: dv.getFloat32(v * S + 52, true) });
  for (let v = 0; v < 4; v++) assert.deepEqual(vert(v), { obj: [12, 12], tag: [1 | 2 | OBJ_NIGHT, 0, 4200 & 255, 4200 >> 8], inner: 900 });
  for (let v = 4; v < 8; v++) assert.deepEqual(vert(v), { obj: [32.125, 12], tag: [OBJ_DAY, 0, 1234 & 255, 1234 >> 8], inner: 0 });
  assert.equal(REC_SLOTS, 12);
});

test('props mesh: the shader shows a polygon from its inner distance to its reach and hides what is drawn the old way', () => {
  const vs = gl.slice(gl.indexOf('#ifdef MESH_PROP'), gl.indexOf('#else', gl.indexOf('#ifdef MESH_PROP')));
  assert.match(vs, /reach=aTag\.z\+aTag\.w\*256\.0/);
  assert.match(vs, /hide=dc>=reach\|\|dc<aSide/);
  assert.match(vs, /uHideP\[i\]/);
  assert.match(vs, /vHid=/);   // OBJ_CUT: a triangle with a hidden corner is dropped, as in a building mesh
  // the programs, the shadow program and the lots' ground in the true-depth pass
  assert.match(gl, /prop: \[\['MESH_OBJ', 'MESH_PROP', 'OBJ_CUT', 'MESH_NEAR'\], \['MESH_OBJ', 'MESH_PROP', 'OBJ_CUT'\]\]/);
  assert.match(gl, /prop: sceneProgram\(MESH_VS, SHADOW_FS, \['MESH_OBJ', 'MESH_PROP', 'OBJ_CUT', 'SHADOW'\]\)/);
  assert.match(gl, /drawMeshes\('depth', f\); drawPropMeshes\(pgq, 'depth', f\);/);
  // the hide list is 32 centres, and game.js keeps no more than that
  assert.match(gl, /uniform vec4 uHideP\[16\]/);
  assert.match(game, /if\(list\.length<64\)list\.push\(h\[1\],h\[2\]\);else h\[3\]\.on=-1;/);
});

test('props mesh: what a kept chunk holds is not drawn again the old way, and what moves is', () => {
  // each drawer skips what its chunk keeps, but a knocked prop or a lot with a segment down is drawn as before
  assert.match(game, /const k=knockOf\(p\.id\);if\(!k&&propKept\(p\)\)return;/);
  assert.match(game, /drawSignal\(p,c,tt,night,propKept\(p\)\?'live':'all',d2\(p\.x,p\.y\)\)/);
  assert.match(game, /if \(propKept\(l\) && !\(l\.pid !== undefined && knockOf\(l\.pid\)\)\) continue;/);
  assert.match(game, /if\(propKept\(L\)&&!PROP_FB\.has\(L\)\)continue;/);
  assert.match(game, /if\(!L\.wrecks\|\|!L\.wrecks\.length\|\|propKept\(L\)\)continue;/);
  assert.match(game, /if\(kept&&!LIVE_ITEM\.has\(it\.t\)\)continue;/);
  assert.match(game, /if\(L\.k==='yard'\|\|propKept\(L\)\)continue;/);
  // the recorder draws the same routines with the same distances, every face (camFree), and leaves the live parts out
  assert.match(game, /recProp\(M,R,oi,\[\],PROP_R,0,true,0,\(d,lt\)=>drawProp\(p,null,lt\),far\)/);
  assert.match(game, /drawSignal\(p,CAMFREE,0,false,'static',d\*d\)/);
  assert.match(game, /recProp\(M,R,oi,LAMP_EDGES,4200,0,true,PF_FADE\|PF_UNIT,/);
  assert.match(game, /if\(LIVE_ITEM\.has\(it\.t\)\)continue;/);
  assert.match(game, /if\(fr\|\|clx>x1\)worldPolyT/);
  // near and far parts meet at PROP_SPLIT: the near part stops there and the far part starts there, so nothing doubles or gaps
  assert.match(game, /if\(far\)inner=Math\.max\(inner,PROP_SPLIT\);else reach=Math\.min\(reach,PROP_SPLIT\);/);
  assert.match(game, /steps=propSteps\(edges,cut\)\.filter\(\(\[lo,hi\]\)=>far\?hi>S:lo<S\)/);
  // the fades and steps match the drawers: lamps at 900 and 2400, fading out from 3600 to 4200
  assert.match(game, /const LAMP_EDGES=\[900\*VIEW,Math\.min\(2400\*VIEW,4100\)\]/);
  assert.match(game, /if\(d>LAMP_EDGES\[0\]\)\{\n {4}if\(d<LAMP_EDGES\[1\]\)prismW/);
  assert.match(game, /smooth01\(\(Math\.sqrt\(d2\) - 3600\) \/ 600\)/);
  assert.match(gl, /1\.0-smoothstep\(reach-600\.0,reach,dc\)/);
});
