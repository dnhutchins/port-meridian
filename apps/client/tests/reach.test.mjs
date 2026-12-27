// How far detail reaches (v25.12, reach.js). This file runs as a page whose player chose FAR, so that the modules are the far ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './resolve.mjs';
globalThis.document = { createElement: () => { throw new Error('a saved choice needs no graphics context'); } };
globalThis.localStorage = { getItem: k => k === 'pm.view.v25' ? '"far"' : null };
const { viewChoice, airReach, VIEW, VIEW_NAME, VIEW_KEY } = await import('../src/reach.js');
const { buildLights, LL_MAX, LG_N, LG_CELL, LL_PER } = await import('../src/local-lights.js');
const { bandAt, BAND_EDGES } = await import('../src/ground-chunks.js');
const { DEEP_R, NEAR_R } = await import('../src/mesh.js');
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8'), gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');

test('reach: far by itself only on a graphics card of its own; what the player chose comes first', () => {
  for (const r of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 Ti Direct3D11 vs_5_0 ps_5_0, D3D11)', 'GeForce GTX 980, or similar', 'ANGLE (AMD, AMD Radeon RX 6800 XT)', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2)', 'ANGLE (Intel, Intel(R) Arc(TM) A770)']) {
    assert.equal(viewChoice(null, r), 'far', r); assert.equal(viewChoice('normal', r), 'normal'); assert.equal(viewChoice(null, r, true), 'normal', 'a touch screen');
  }
  for (const r of ['', 'ANGLE (Intel, Mesa Intel(R) HD Graphics 4600 (HSW GT2), OpenGL ES 3.2)', 'ANGLE (AMD, AMD Radeon(TM) Graphics)', 'Google SwiftShader', 'Adreno (TM) 740', 'Mali-G78', 'Apple GPU']) {
    assert.equal(viewChoice(null, r), 'normal', r); assert.equal(viewChoice('far', r, true), 'far');
  }
  assert.equal(viewChoice('toString', ''), 'normal', 'not a name of ours');
});

test('reach: far is twice as far, in the lights, the roads and the buildings alike', () => {
  assert.equal(VIEW_NAME, 'far'); assert.equal(VIEW, 2); assert.equal(VIEW_KEY, 'pm.view.v25');
  assert.equal(LG_N * LG_CELL / 2, 2400); assert.ok(LL_MAX > 64 && LL_MAX <= 255, 'a light is named by one byte, 0 for none');
  assert.equal(NEAR_R, 3000); assert.equal(DEEP_R, 1400);
  assert.equal(bandAt(BAND_EDGES[0] * 2 - 1), 0); assert.equal(bandAt(BAND_EDGES[0] * 2 + 1), 1);
});

test('reach: each cell of the large grid names the nearest of the lights that reach it', () => {
  let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, cam = { x: 5321, y: -887, z: 40 };
  const list = Array.from({ length: 700 }, () => ({ x: cam.x + (R() - .5) * 5600, y: cam.y + (R() - .5) * 5600, z: 60, reach: 140 + R() * 260, r: 1, g: 1, b: 1, fall: 40 }));
  const A = buildLights(list, cam); assert.equal(A.n, LL_MAX);
  const L = Array.from({ length: A.n }, (_, i) => ({ x: A.ll[i * 12], y: A.ll[i * 12 + 1], reach: A.ll[i * 12 + 3] }));
  for (let j = 0; j < LG_N; j++) for (let i = 0; i < LG_N; i++) {
    const x0 = A.ox + i * LG_CELL, y0 = A.oy + j * LG_CELL, want = L.map((q, n) => ({ n, k: Math.hypot(q.x - x0 - LG_CELL / 2, q.y - y0 - LG_CELL / 2) / q.reach, d: Math.hypot(Math.max(x0 - q.x, 0, q.x - x0 - LG_CELL), Math.max(y0 - q.y, 0, q.y - y0 - LG_CELL)) - q.reach }));
    if (want.some(w => Math.abs(w.d) < .01)) continue;   // on the very edge: single and double precision may differ
    const best = want.filter(w => w.d < 0).sort((a, b) => a.k - b.k || a.n - b.n).slice(0, LL_PER).map(w => w.n + 1);
    while (best.length < LL_PER) best.push(0);
    assert.deepEqual([...A.grid.subarray((j * LG_N + i) * LL_PER, (j * LG_N + i + 1) * LL_PER)], best, `cell ${i},${j}`);
  }
});

test('reach: a light fades in where its painted pool fades out, and a chunk waiting for its near detail shows its far one', () => {
  assert.match(game, /LL_FADE=\[1000\*VIEW,1200\*VIEW\]/);
  assert.match(game, /for\(const q of out\)\{const k=1-smooth01\(\(Math\.sqrt\(d2\(q\.x,q\.y\)\)-LL_FADE\[0\]\)\/\(LL_FADE\[1\]-LL_FADE\[0\]\)\);/);
  assert.match(game, /whole=dmin<BLD_IN&&!inner;if\(ok\(C\.far\)&&C\.far\.mesh\)C\.far\.mesh\.whole=whole;/);
  assert.equal(gl.match(/M\.whole \? 0 : NEAR_R\)/g).length, 2, 'in the picture and in the shadow map');
});

test('reach: the air is twice as clear at far, but fog is as thick as ever, and nothing changes at normal (v25.13)', () => {
  assert.equal(airReach(0), 2); assert.equal(airReach(1), 1);
  let last = 3; for (let f = 0; f <= 1; f += .05) { const k = airReach(f); assert.ok(k < last && k >= 1); last = k; assert.equal(airReach(f, 1), 1); }
  assert.match(game, /\(1 - \.83 \* w\.fog\) \* \(1 - \.22 \* w\.rain\) \* airReach\(w\.fog\);/);
  assert.match(game, /const guess=VIEW>1\?smooth01\(farK\/\.05\):1;/, 'no made-up towns from the street at far; as before at normal');
  assert.match(game, /lit=VIEW>1\?share\*gridK:share;/); assert.match(game, /Math\.floor\(T\.y0\),lit,ready,uf,R,lampPx\)/, 'far lamps go out with the grid');
  // by day the haze closes at 20,800 on the ground: that alone must not send the water look-ahead out to 62 km
  assert.match(game, /ahead:farReach>\(VIEW>1\?24000:20000\)\?62000:20000/);
});

test('reach: at far the streets are asked for wide, and far cars have lamps after dark (v25.14)', () => {
  assert.match(game, /wideStreets: VIEW > 1,/);
  assert.match(game, /if \(VIEW > 1 && night && kb < out && !isAir\(v\.type\) && lampsOn\(v\)\) farCarLamps\(v, c, out - kb\);/);
  const sim = readFileSync(new URL('../../../packages/engine/src/sim.js', import.meta.url), 'utf8');
  assert.match(sim, /unseen: 7000/); assert.match(game, /smooth01\(\(d - 6300\) \/ 700\)/, 'a car is added only where none is drawn any more');
});
