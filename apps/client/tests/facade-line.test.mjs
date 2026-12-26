import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildMaterials, WALL, ROWS, FLOOR, LINE_GAP, windowLine } from '../src/textures.js';

// v21.24: a wall whose top falls inside a row of windows is plain above the bottom of that row (near: a plain
// version of the same texture; far: the far shader drops the windows above the same line). And towers get a
// drawn entrance where the game lets you in.
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const T = buildMaterials();
const at = (m, x, y) => { const i = (y * m.gl.size + x) * 4; return [m.gl.color[i], m.gl.color[i + 1], m.gl.color[i + 2], m.gl.color[i + 3], m.gl.mat[i + 2]]; };

test('the rows come from WALL, and each row holds every texel of its windows', () => {
  assert.deepEqual(ROWS, { brick: [12, 59], house: [15, 52], shed: [40, 55], stucco: [13, 55] });
  for (const k of ['brick', 'house', 'shed']) for (const r of WALL[k].cut) assert.ok(r[2] >= ROWS[k][0] && r[3] <= ROWS[k][1], `${k} ${r}`);
  assert.equal(FLOOR, 29); assert.equal(LINE_GAP, 4);
  for (const k of ['brick', 'house', 'shed']) assert.ok(ROWS[k][0] - LINE_GAP > (k === 'brick' ? WALL.brick.band : k === 'house' ? WALL.house.trim : 0) + 2, `${k}: the split stays in plain wall`);
});

test('windowLine: plain only above a row the top cuts, and at the bottom of that row', () => {
  assert.equal(windowLine(42, 'house'), 29 + 11 / 64 * 29);   // a one-storey house: the second row is cut
  assert.equal(windowLine(42, 'brick'), 29 + 8 / 64 * 29);
  for (const H of [29, 58, 87, 116, 290]) for (const k of ['brick', 'house', 'shed']) assert.equal(windowLine(H, k), null, `${k} ${H}: whole floors`);
  assert.equal(windowLine(42, 'tower'), null);
  for (let H = 30; H < 400; H += .7) for (const k of ['brick', 'house', 'shed']) {
    const l = windowLine(H, k), fl = Math.floor(H / 29 + 1e-6), t = (H - fl * 29) / 29 * 64;
    if (t > ROWS[k][0] + .02 && t < ROWS[k][1] - .02) { assert.ok(l !== null && l < H && l > fl * 29, `${k} ${H.toFixed(1)}`); assert.ok(Math.abs((l - fl * 29) / 29 * 64 - (ROWS[k][0] - LINE_GAP)) < 1e-9); }
    else if (t < ROWS[k][0] - .02 || t > ROWS[k][1] + .02) assert.equal(l, null, `${k} ${H.toFixed(1)}`);
  }
});

test('the plain layers are the same wall with no windows', () => {
  for (const [a, b, k] of [['facadeBrick', 'facadeBrickPlain', 'brick'], ['facadeHouse', 'facadeHousePlain', 'house'], ['facadeIndustrial', 'facadeIndustrialPlain', 'shed']]) {
    const A = T[a], B = T[b]; assert.ok(B && B.emit, `${b} exists and is drawn as a facade (mode 3)`);
    let lit = 0, glassy = 0, same = 0, wall = 0;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const p = at(B, x, y); if (p[3] > 0) lit++; if (p[4] > 200) glassy++;   // no light, no glass gloss
      const qx = x & 63, qy = y & 63;
      if (!WALL[k].cut.some(r => qx >= r[0] - 1 && qx < r[1] + 1 && qy >= r[2] - 14 && qy < r[3] + 1) && !(k === 'house' && qy >= 18 && qy < 49 && (qx < 21 || qx >= 43))) {
        wall++; const q = at(A, x, y); if (q.slice(0, 3).every((v, i) => v === p[i])) same++;
      }
    }
    assert.equal(lit, 0, `${b}: lit texels`); assert.equal(glassy, 0, `${b}: glass`);
    assert.ok(same / wall > .99, `${b}: the wall away from the windows matches ${a} (${(100 * same / wall).toFixed(2)}%)`);
  }
});

test('near and far use the same line', () => {
  // the far shader's windowLine is built from the same ROWS and FLOOR (the source is a template)
  for (const [n, k] of [[1, 'brick'], [3, 'shed'], [5, 'house']]) assert.ok(gl.includes(`s==${n}?vec2(\${glf(ROWS.${k}[0])},\${glf(ROWS.${k}[1])})`) || gl.includes(`s==${n}?vec2(\${glf(ROWS.${k}[0])},\${glf(ROWS.${k}[1])}):`), `INST_VS has ${k}'s row`);
  assert.match(gl, /float fl=floor\(H\/\$\{glf\(FLOOR\)\}\+1e-6\), t=\(H-fl\*\$\{glf\(FLOOR\)\}\)\/\$\{glf\(FLOOR\)\}\*64\.0;/);
  assert.ok(gl.includes('return t>R.x+0.01&&t<R.y-0.01 ? fl*${glf(FLOOR)}+(R.x-${glf(LINE_GAP)})/64.0*${glf(FLOOR)} : -1.0;'));
  assert.ok(gl.includes('s==${STYLE_NO.stucco}?vec2(${glf(ROWS.stucco[0])},${glf(ROWS.stucco[1])})'));
  assert.match(gl, /float hl=windowLine\(iZ\.y-iZ\.z, sty\); if\(hl>0\.0\) wl=\(hl\*fsv\+iFx\.w\)\/16\.0;/);
  assert.match(gl, /if\(mat==5 \|\| \(vEx\.x>0\.0 && g\.y>=vEx\.x\)\)\{ glass=0\.0; frame=0\.0; \}/);
  assert.ok(gl.includes('return fk==0?(q.y<${glf(WALL.brick.band)}?2:1):fk==2?4:q.y<${glf(WALL.house.trim)}?0:3;'), 'a plain layer is all wall to the grain and joints');
  assert.match(game, /wq\(zw,zc,ftex\);if\(zc<z1\)wq\(zc,z1,plainOf\(ftex\)\);/);
  assert.match(game, /matLevel=5;worldPolyT/);
  assert.match(game, /const FAR_STYLE=\[null,'brick',null,'shed',null,'house'\];FAR_STYLE\[STYLE_NO\.stucco\]='stucco';/);
  assert.match(game, /T\.facadeBrickPlain\.glIndex, T\.facadeIndustrialPlain\.glIndex, T\.facadeHousePlain\.glIndex\], T\.facadeStone\.glIndex\)/);
  // the far styles agree with the near textures: both go by what dress says (facades.test.mjs)
  assert.match(game, /const sty=STYLE_NO\[b\.fac\|\|dress\(b,W\)\]/); assert.match(game, /const facadeOf=b=>FACADE\[b\.fac\|\|dress\(b,W\)\];/);
});

test('towers get an entrance', () => {
  assert.doesNotMatch(game, /b\.kind!=='tower'&&b\.kind!=='garage'/, 'towers are no longer skipped');
  assert.match(game, /if\(b\.kind==='tower'\)\{towerEntrance\(b,c,night,P,si,nx,ny,ex,ey,mul\);return;\}/);
  assert.match(game, /function towerEntrance\(/);
});
