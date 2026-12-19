import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packMesh, MESH_STRIDE } from '../src/mesh.js';

// v21.31: round things (prismW from 6 sides, ellipsoidW) and hills (terrainCell) carry their own direction at each corner
// (p.N) and are lit per pixel; flat shapes keep their face's light. Kept meshes mark such a corner with w = -1 in the
// normal they already had; the per-frame vertex gains the same normal (40 bytes). __pm.pixelLight off: lit by the face.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const parse = () => [200, 100, 50, 1];

test('pixel light: a smooth corner packs its own direction with w -1; a flat polygon its face, w 0; an unshaded one w 1', () => {
  const quad = N => [[0, 0], [10, 0], [10, 10], [0, 10]].map(([x, y], i) => ({ x, y, z: 0, ...(N ? { N: N[i] } : {}) }));
  const rad = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -0.6, 0.8]];
  const rec = [], poly = (pts, mul) => rec.push(pts, '#ffffff', mul, null, 0, 1, 1, 0, 0, 1, 0, 0);
  poly(quad(rad), -2);          // smooth: shaded (a marker), corners with N
  poly(quad(null), -2);         // flat: the face's direction (normals[3..5]) at every corner
  poly(quad(rad), .8);          // not shaded (a number): N is ignored, w 1 as before
  const P = packMesh(rec, [0, 0, 1, 0, 0, 1], 0, 0, parse);
  const nrm = v => Array.from(new Int8Array(P.verts.buffer, P.verts.byteOffset + v * MESH_STRIDE + 32, 4));
  for (let v = 0; v < 4; v++) assert.deepEqual(nrm(v), [...rad[v].map(c => Math.round(c * 127)), -127], `smooth corner ${v}`);
  for (let v = 4; v < 8; v++) assert.deepEqual(nrm(v), [0, 0, 127, 0], `flat corner ${v}`);
  for (let v = 8; v < 12; v++) assert.equal(nrm(v)[3], 127, `unshaded corner ${v}`);
});

test('pixel light: the shapes that carry directions, and only those', () => {
  // prismW: round from 6 sides (fewer are boxes and stay crisp), its cap flat; the taper tilts the direction
  assert.match(game, /smooth=pixelLight&&sides>=6,tp=\(rA-rB\)\/al/);
  assert.match(game, /worldPolyT\(smooth\?rb\.map\(p=>\(\{x:p\.x,y:p\.y,z:p\.z\}\)\):rb,rgba,shadeN\(dx,dy,dz\),null,0\);/);
  // ellipsoidW: the true direction of the squashed surface, not the sphere's
  assert.match(game, /if\(sm\)p\.N=unitN\(fw\[0\]\*x\/rx\+rt\[0\]\*y\/ry,fw\[1\]\*x\/rx\+rt\[1\]\*y\/ry,z\/rz\);/);
  assert.match(game, /sm=pixelLight;const q=\[P\(la0,lo0\),P\(la0,lo1\),P\(la1,lo1\),P\(la1,lo0\)\];sm=false;/, 'only the corners of a drawn face');
  // terrain: from the heights round the corner itself, so cells sharing a corner agree
  assert.match(game, /const terrainN=\(x,y\)=>pixelLight\?unitN\(terrainHeight\(x-140,y\)-terrainHeight\(x\+140,y\),terrainHeight\(x,y-140\)-terrainHeight\(x,y\+140\),280\):undefined;/);
  for (const k of ['N:terrainN(x,y)', 'N:terrainN(x+s,y)', 'N:terrainN(x,y+s)', 'N:terrainN(x+s,y+s)']) assert.ok(game.includes(k), k);
  // per frame: a smooth polygon's colour goes up unlit, and the clipper carries the direction across a cut
  assert.match(game, /lm=q\[0\]\.sm\?1:mul,R=rgba\[0\]\*lm/);
  assert.match(game, /sm:a\.sm,nx:L\('nx'\),ny:L\('ny'\),nz:L\('nz'\)/);
  assert.match(game, /set pixelLight\(v\) \{ pixelLight = !!v; lightKey = ''; \}/, 'the switch re-records what was recorded');
});

test('pixel light: the shaders light a smooth corner per pixel and keep the true face for the shadow map', () => {
  // per-frame vertex: 40 bytes, the normal at 36 (location 1, as the meshes have it)
  assert.match(gl, /const STRIDE = 40, FLOATS = 10,/);
  assert.match(gl, /gl\.vertexAttribPointer\(1, 4, gl\.BYTE, true, STRIDE, 36\)/);
  assert.match(gl, /vNs=aNrm\.w<-0\.5\?vec4\(aNrm\.xyz,1\.0\):vec4\(0\.0\);/);
  // MESH_VS: no light baked into a smooth corner's colour
  assert.match(gl, /bool sm=aNrm\.w<-0\.5; vNs=sm\?vec4\(aNrm\.xyz,1\.0\):vec4\(0\.0\);\n {2}float k=\(aNrm\.w>0\.5\|\|sm\)\?1\.0:/);
  // only the world's two vertex shaders feed vNs to the main pixel shader
  assert.match(gl, /if \(\(vs === VS \|\| vs === MESH_VS\) && fs === FS\) defs = \[\.\.\.defs, 'SMOOTHN'\];/);
  assert.match(gl, /#ifdef SMOOTHN\n {2}if\(vNs\.w>0\.5\)\{ sm=true; if\(uPixL>0\)/);
  // the detail is built on Ns; the shadow map's tests keep the true face
  assert.match(gl, /vec3 N=Ns; float gloss=0\.04/);
  assert.ok(!/N=normalize\(Nf\+/.test(gl), 'no surface detail built on the flat face any more');
  assert.match(gl, /sunVis\(vP,Nf\)/);
  assert.match(gl, /c\*=\(sm\?amb\+dif\*lp:clamp\(\(amb\+dif\*lp\)\/max\(amb\+dif\*lf,0\.05\),0\.55,1\.6\)\)/);
});
