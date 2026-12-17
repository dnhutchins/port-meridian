import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildMaterials, WALL } from '../src/textures.js';

// v21.23: near walls between the windows. The shader draws true-size brick courses and siding laps from the
// facade textures' coordinates and fine grain within 25 m, only where WALL says a texture is plain wall. These
// tests hold WALL to the textures (so nothing is drawn on a window, frame, sill, lintel, trim or shutter), the new
// detail layers to a mean of 1, and the shader's sums to the textures' means (so walls look the same from afar).
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const T = buildMaterials();
const hash = (a, b, c) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const inR = (x, y, r) => x >= r[0] && x < r[1] && y >= r[2] && y < r[3];
// the shader's wallPart, on whole texels (0 not wall, 1 brick, 2 band or spandrel, 3 siding, 4 metal)
function part(kind, x, y) {
  if (kind === 'tower') { const qx = x & 31, qy = y & 63; return qx >= WALL.tower.mull && qy < WALL.tower.span ? 2 : 0; }
  const qx = x & 63, qy = y & 63;
  if (kind === 'brick') return qy < WALL.brick.band ? 2 : WALL.brick.cut.some(r => inR(qx, qy, r)) ? 0 : 1;
  if (kind === 'shed') return WALL.shed.cut.some(r => inR(qx, qy, r)) ? 0 : 4;
  const H = WALL.house;
  if (qy < H.trim || H.cut.some(r => inR(qx, qy, r))) return 0;
  if (qy >= H.shutY[0] && qy < H.shutY[1] && H.shut.some(([a, b]) => qx >= a && qx < b) && hash((x >> 6) >> 1, y >> 6, H.shutSeed) < H.shutP) return 0;
  return 3;
}
const gloss = (m, x, y) => m.gl.mat[(y * m.gl.size + x) * 4 + 2];

test('WALL marks only plain wall in each facade texture, and all of it', () => {
  // each texture's wall has its own gloss: brick .05 (12), the stone band .06 (15), siding .12 (30), a spandrel .4 (102)
  for (const [kind, tex, sig] of [['brick', 'facadeBrick', { 1: [12], 2: [15] }], ['house', 'facadeHouse', { 3: [30] }], ['tower', 'facadeTower', { 2: [102] }]]) {
    const m = T[tex], S = m.gl.size; let wall = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const p = part(kind, x, y), g = gloss(m, x, y), isWall = Object.values(sig).flat().includes(g);
      if (p) { wall++; assert.ok(sig[p].includes(g), `${kind} (${x}, ${y}): drawn as wall (${p}) but the texture has gloss ${g} there`); }
      else if (kind !== 'brick') assert.ok(!isWall, `${kind} (${x}, ${y}): plain wall in the texture, left out by WALL`);
    }
    assert.ok(wall > S * S * .2, `${kind}: ${wall} wall texels`);
  }
  // brick: the lintels share the wall's gloss, so check the other way round by the cut rectangles' own rows
  const m = T.facadeBrick; let missed = 0;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (!part('brick', x, y) && WALL.brick.cut.some(r => inR(x, y, r))) {
    const onEdge = WALL.brick.cut.some(r => inR(x, y, r) && (x === r[0] || x === r[1] - 1 || y === r[2] || y === r[3] - 1));
    if (onEdge && gloss(m, x, y) === 12 && !(y >= 54 && y < 59)) missed++;   // (lintel rows excepted)
  }
  assert.equal(missed, 0, 'every cut rectangle is tight: its edge texels are window, frame or sill, not wall');
  // the shed's glass (gloss .85) lies inside its cut
  const sh = T.facadeIndustrial, S = sh.gl.size;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (gloss(sh, x, y) === 216) assert.equal(part('shed', x, y), 0, `shed glass at (${x}, ${y})`);
});

test('the shader uses WALL as it is, and picks the shutters as the texture does', () => {
  assert.match(gl, /import \{ WALL[ ,\w]*\} from '\.\/textures\.js';/);
  assert.match(gl, /if\(hi3\(cl\.x>>1,cl\.y,\$\{WALL\.house\.shutSeed\}\)<\$\{WALL\.house\.shutP\}\) return 0;/);
  assert.match(gl, /\$\{cuts\(WALL\.brick\.cut\)\}/); assert.match(gl, /\$\{cuts\(WALL\.house\.cut\)\}/); assert.match(gl, /\$\{cuts\(WALL\.shed\.cut\)\}/);
  const tx = readFileSync(new URL('../src/textures.js', import.meta.url), 'utf8');
  assert.match(tx, /sh = hash\(bay >> 1, fl, 173\) < \.45/, 'the texture\'s shutters: seed 173, 45% of bay pairs');
  assert.equal(WALL.house.shutSeed, 173); assert.equal(WALL.house.shutP, .45);
});

test('the brick and siding textures keep only the wall\'s tone; the shader\'s courses and laps average 1', () => {
  // no courses left in the brick's colour: the wall's rows alike by their place in the old 3-texel course
  const m = T.facadeBrick, S = m.gl.size, cs = [0, 0, 0], cn = [0, 0, 0];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (part('brick', x, y) === 1) { const k = (y - 2) % 3; cs[k] += m.gl.color[(y * S + x) * 4 + 1]; cn[k]++; }
  const cm = cs.map((v, i) => v / cn[i]);
  assert.ok(Math.max(...cm) / Math.min(...cm) < 1.01, `no painted courses (${cm.map(v => v.toFixed(1))})`);
  // the siding's boards keep their relief (height) but not their lip line in the colour
  const h = T.facadeHouse, ph = [0, 0, 0, 0], pn = [0, 0, 0, 0];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (part('house', x, y) === 3) { const k = (y - 3) & 3; ph[k] += h.gl.color[(y * S + x) * 4 + 1]; pn[k]++; }
  const pm = ph.map((v, i) => v / pn[i]);
  assert.ok(Math.max(...pm) / Math.min(...pm) < 1.02, `siding rows by board phase alike in colour (${pm.map(v => v.toFixed(1))})`);
  // the shader's sums: bricks and joints, each brick's shade, the siding's profile
  const BJH = .133, BJV = .044, BJF = BJH + (1 - BJH) * BJV;
  assert.match(gl, /const float BJH=0\.133, BJV=0\.044, BJF=BJH\+\(1\.0-BJH\)\*BJV;/);
  assert.match(gl, /t\.rgb\*=mix\(\(vec3\(1\.0\)-BJF\*MORT\)\/\(1\.0-BJF\)\*sh,MORT,j\);/, 'bricks and joints average 1 for any mortar colour');
  assert.match(gl, /float sh=1\.0\+aa\*\(0\.13\*\(id-0\.5\)-\(id>0\.94\?0\.12:0\.0\)\+0\.0072\);/);
  assert.ok(Math.abs(.06 * .12 - .0072) < 1e-9, 'the burnt bricks (6%, 12% darker) are made up');
  assert.match(gl, /t\.rgb\*=mix\(mix\(1\.01,1\.06-0\.1\*clamp\(\(f-0\.11\)\/0\.89,0\.0,1\.0\),ab\),0\.70,s\)\*\(1\.0\/0\.976\);/);
  assert.ok(Math.abs((.11 * .70 + .89 * 1.01) / .976 - 1) < .001, 'the siding\'s lip and face average 1');
  assert.ok(BJF > .16 && BJF < .18);
});

test('wall detail layers: mean 1, fine grain; the shader draws them within 25 m, the switch turns them off', () => {
  for (const name of ['dWood', 'dMetal']) {
    const m = T[name]; assert.ok(m, `${name} exists`);
    const { size: S, color } = m.gl;
    for (let ch = 0; ch < 3; ch++) { let s = 0; for (let i = ch; i < color.length; i += 4) s += color[i]; const mean = s / (S * S) / 127.5; assert.ok(Math.abs(mean - 1) < .01, `${name} channel ${ch}: ${mean.toFixed(3)}`); }
    const B = 32, means = [];
    for (let by = 0; by < S; by += B) for (let bx = 0; bx < S; bx += B) { let s = 0; for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) s += color[(y * S + x) * 4 + 1]; means.push(s / (B * B)); }
    const avg = means.reduce((a, b) => a + b, 0) / means.length, sd = Math.sqrt(means.reduce((a, b) => a + (b - avg) ** 2, 0) / means.length);
    assert.ok(sd / avg < .035, `${name}: block means vary by ${(100 * sd / avg).toFixed(1)}%`);
  }
  // the ground's layers are read through uDetL[32] and a 32-bit mask, behind li<31: every ground layer must sit below 31
  const order = Object.keys(T);
  for (const k of ['grass', 'gravel', 'rock', 'asphalt', 'concrete', 'slabs', 'tiles']) assert.ok(order.indexOf(k) < 31, `${k} is layer ${order.indexOf(k)}`);
  assert.match(gl, /if\(li<31 && \(\(uAnti>>li\)&1\)==1\)\{/, 'uDetL and the mask are read only below 31');
  assert.match(gl, /float wk=uWDet\*\(1\.0-smoothstep\(70\.0,250\.0,vD\)\);/, 'full at the camera, gone by 25 m');
  assert.match(gl, /if\(wp>0 && dl>=0 && wk>0\.002\)\{/, 'only on the wall, only once the layers are set, and far walls skip the reads');
  assert.match(gl, /if \(U\.uWDetL\) gl\.uniform4i\(U\.uWDetL, -1, -1, -1, -1\);/);
  assert.match(gl, /gl\.uniform1f\(U\.uWDet, wallDetail && detail > 0 \? 1 : 0\);/);
  assert.match(game, /GLR\.setWallLayers\(T\.dStone\.glIndex, T\.dWood\.glIndex, T\.dMetal\.glIndex\);/);
  assert.match(game, /get wallDetail\(\) \{ return GLR\.wallDetail; \}, set wallDetail\(v\) \{ GLR\.wallDetail = v; \}/);
});
