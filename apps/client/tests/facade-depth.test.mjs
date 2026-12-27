import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packMesh, MESH_OBJ_STRIDE, OBJ_NEAR, OBJ_FAR, OBJ_DEEP, DEEP_R } from '../src/mesh.js';

// v21.14: near walls have real windows on their lowest floors (deepWall in game.js), cut where the facade
// textures paint them. Within DEEP_R of a building's centre its mesh shows the depth; from there out to 1500 the
// flat painted wall it replaces. The openings must sit exactly on the painted windows, or the change shows.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const tex = readFileSync(new URL('../src/textures.js', import.meta.url), 'utf8');
const DEEP = new Function(`return ${game.slice(game.indexOf('const DEEP={') + 11, game.indexOf('};', game.indexOf('const DEEP={')) + 1)};`)();
const num = re => { const m = tex.match(re); assert.ok(m, String(re)); return m.slice(1).map(Number); };

test('facade depth: the openings and sills are the painted windows, texel for texel', () => {
  // brick: two openings a bay, painted [a, b] inclusive from y0 to y1, a sill three texels under them, two wider
  const W = JSON.parse(tex.match(/const WIN = (\[\[\d+, \d+\], \[\d+, \d+\]\]), Y0 = \d+, Y1 = \d+;/)[1]), [Y0, Y1] = num(/const WIN = \[\[\d+, \d+\], \[\d+, \d+\]\], Y0 = (\d+), Y1 = (\d+);/);
  assert.deepEqual(DEEP.brick.open, W.map(([a, b]) => [a, b + 1]));
  assert.deepEqual(DEEP.brick.y, [Y0, Y1 + 1]);
  assert.deepEqual(DEEP.brick.sill.slice(0, 4), [-2, 2, Y0 - 3, Y0]);
  // house: one opening, a sill two texels deep under its trim
  const [X0, X1, HY0, HY1] = num(/const WX0 = (\d+), WX1 = (\d+), WY0 = (\d+), WY1 = (\d+);/);
  assert.deepEqual(DEEP.house.open, [[X0, X1 + 1]]); assert.deepEqual(DEEP.house.y, [HY0, HY1 + 1]);
  assert.deepEqual(DEEP.house.sill.slice(0, 4), [-2, 2, HY0 - 3, HY0 - 1]);
  // shed: the band of high windows
  const [sy0, sy1, sx0, sx1] = num(/if \((?:!plain && )?cy >= (\d+) && cy <= (\d+) && cx >= (\d+) && cx <= (\d+)\) \{/);
  assert.deepEqual(DEEP.shed.open, [[sx0, sx1 + 1]]); assert.deepEqual(DEEP.shed.y, [sy0, sy1 + 1]);
  // tower: mullions two texels wide at each 32-texel column, the spandrel to its capping line at 16
  assert.match(tex, /if \(cx < 2\) return/); assert.match(tex, /if \(cy === 16\) return/);
  assert.deepEqual(DEEP.tower.fins.slice(0, 2), [0, 2]); assert.deepEqual(DEEP.tower.span.slice(0, 2), [0, 17]);
  // the lowest three floors, a tower's two; recesses between 15 and 25 cm
  assert.deepEqual([DEEP.brick.floors, DEEP.house.floors, DEEP.shed.floors, DEEP.tower.floors], [3, 3, 3, 2]);
  for (const k of ['brick', 'house', 'shed']) assert.ok(DEEP[k].depth >= 1.5 && DEEP[k].depth <= 2.5, `${k}: a recess of 15 to 25 cm`);
});

test('facade depth: the deep tag survives packing, and the shader shows depth or flat wall by distance', () => {
  const rgba = s => Array.isArray(s) ? s : [200, 100, 50, 1];
  const quad = [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 10, y: 0, z: 10 }, { x: 0, y: 0, z: 10 }];
  for (const v of [OBJ_NEAR, OBJ_FAR]) {
    const m = packMesh([quad, 'solid', 1, null, 0, 1, 1, 0, 0, 1, 0, 0 << 8 | v | OBJ_DEEP], [], 0, 0, rgba, null, [{ cx: 5, cy: 5, flags: 0 }]);
    assert.equal(m.verts.byteLength, 4 * MESH_OBJ_STRIDE);
    assert.equal(m.verts[48], v | OBJ_DEEP, 'the deep bit reaches the vertex tag');
    assert.equal(m.verts[49], 0, 'and is not read as a facing');
  }
  assert.equal(OBJ_DEEP, 128); assert.ok(DEEP_R > 0 && DEEP_R < 1500);
  assert.match(gl, /const float DEEP_R=\$\{DEEP_R\.toFixed\(1\)\}, VIEW=/, 'the shader takes DEEP_R from mesh.js');
  // (v21.19: __pm.objDebug bit 1 can show the depth at every distance, for debugging; off, as before)
  assert.match(gl, /\(t&128\)!=0\?\(\(dbg&1\)!=0\?\(t&1\)==0:\(t&1\)!=0\?dc>=DEEP_R:\(dc<DEEP_R\|\|dc>=nearR\)\)/, 'depth within DEEP_R, the flat wall from DEEP_R to 1500');
  // recording: the flat wall tagged far, the depth near; drawn the old way, the same distance picks one
  assert.match(game, /if\(rec\)\{recTag=\(tag0&~3\)\|OBJ_FAR\|OBJ_DEEP;quad\(at\(u0,zf\),at\(u1,zf\),at\(u1,zTop\),at\(u0,zTop\),mul\);recTag=\(tag0&~3\)\|OBJ_NEAR\|OBJ_DEEP;\}/);
  assert.match(game, /if\(!rec&&Math\.hypot\(b\.x\+b\.w\/2-c\.x,b\.y\+b\.h\/2-c\.y\)>=DEEP_R\)return zf;/);
  // only near, only the lowest section, and the switch
  assert.match(game, /const DS=near&&lowest&&deepOn\?deepStyleOf\(b\):null/);
  assert.match(game, /get deep\(\) \{ return deepOn; \}, set deep\(v\) \{ deepOn = !!v; for \(const L of BLD_UNITS\.values\(\)\) for \(const C of L\) bldDrop\(C\); \}/);
});
