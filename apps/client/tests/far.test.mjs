import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../../../packages/shared/src/world.js';
import { farTownData } from '../src/far-data.js';

const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../src/far-worker.js', import.meta.url), 'utf8');
function fn(name) {
  const m = new RegExp(`function ${name}\\(`).exec(game); assert.ok(m, `Expected ${name}() to exist`);
  const next = game.slice(m.index + 10).search(/\nfunction |\n(const|let) [A-Za-z_]+ ?=/);
  return game.slice(m.index, next < 0 ? undefined : m.index + 10 + next);
}

test('a far record carries a town\'s real buildings, lamps and streets, and survives structured clone', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const u = W.unitOf('S:0:0'), d = farTownData(W, u);
  assert.equal(d.key, 'S:0:0');
  assert.equal(d.buildings.length, u.buildings.length);
  assert.equal(d.lamps.length, u.lamps.length * 4);
  const b = d.buildings.find(q => q.kind === 'tower');
  for (const k of ['x', 'y', 'w', 'h', 'base', 'top', 'litRatio', 'fou', 'fov', 'levels', 'H']) assert.ok(Number.isFinite(b[k]), `tower ${k}`);
  assert.ok(d.roads.length > 10 && d.roads.every(r => r.pts.length >= 6 && r.pts.length % 3 === 0 && r.w > 0), 'town streets as thinned polylines');
  assert.equal(d.roads.length, u.roads.filter(r => r.kind !== 'highway' && r.kind !== 'country').length, 'highways are left to the skeleton strips');
  for (let i = 0; i < d.lamps.length; i += 4) assert.ok(d.lamps[i + 2] > W.terrainHeight(d.lamps[i], d.lamps[i + 1]), 'lamp heads above the ground');
  const c = structuredClone(d);
  assert.equal(c.buildings.length, d.buildings.length); assert.ok(c.lamps instanceof Float32Array);
});

test('distant towns keep their stand-in until the town is actually ready, then hand over', () => {
  const f = fn('drawFarTowns');
  assert.match(f, /ready=!!u&&u\.state==='ready'/, 'a unit that is only pending must not hide the far town');
  assert.doesNotMatch(f, /if\(W\.unitOf\(S\.key\)\)continue/, 'the v15.6 test (any unit entry) is gone');
  assert.match(f, /drawFarRecord\(standinOf\(S\),c,R,rf,1/, 'the stand-in fades out over the real record');
  assert.match(fn('onClientUnit'), /keepFarRecord\(farRecord\(farTownData\(W,u\)/, 'a loaded town keeps a far record');
  assert.match(fn('buildClientWorld'), /farReset\(density\);\s*\n\s*const fp = W\.buildWorld/, 'records are reset before the new world builds');
});

test('detail cross-fades through a screen door instead of switching', () => {
  const o = fn('drawObjects');
  assert.match(o, /near = uf \* farBand\(d\)/);
  assert.match(o, /if \(doorOpen\(0, kd\)\) drawBuilding/);
  assert.match(o, /doorOpen\(kd, top\)\) drawFarBlock/);
  assert.match(o, /if \(!town && farReach > DRAW_FAR/, 'a town\'s far blocks come from its record only');
  // the shader discards outside [z,w) of the Bayer threshold, and both ends travel per vertex
  assert.match(gl, /float th=bayer8\(gl_FragCoord\.xy\); if\(th<vMat\.z\*\(1\.0\/255\.0\) \|\| th>=vMat\.w\*\(1\.0\/255\.0\)\) discard;/);
  assert.match(gl, /u\[ob \+ 34\] = d0; u\[ob \+ 35\] = d1;/);
  assert.match(game, /matLevel,dith0,dith1\);return;\}/);
});

test('the screen door splits the screen without gaps or overlap', () => {
  // the same rounding as doorOpen, applied to a full 8x8 Bayer cell
  const q = v => Math.round(Math.min(1, Math.max(0, v)) * 255) / 255;
  const bayer2 = (x, y) => { x = Math.floor(x); y = Math.floor(y); const v = x * .5 + y * y * .75; return v - Math.floor(v); };
  const bayer8 = (x, y) => (bayer2(x * .25, y * .25) * .25 + bayer2(x * .5, y * .5)) * .25 + bayer2(x, y);
  const th = []; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) th.push(bayer8(x + .5, y + .5));
  assert.equal(new Set(th.map(v => v.toFixed(5))).size, 64, '64 distinct thresholds');
  for (const [a, b] of [[0, .37], [.37, .81], [.81, 1]]) assert.ok(th.filter(t => t >= q(a) && t < q(b)).length > 0);
  for (const t of th) assert.equal([[0, .37], [.37, .81], [.81, 1]].filter(([a, b]) => t >= q(a) && t < q(b)).length, 1, 'each pixel belongs to exactly one level of detail');
});

test('the far facade matches the facade textures window for window', () => {
  const tex = readFileSync(new URL('../src/textures.js', import.meta.url), 'utf8');
  // same hash, same tile-local cells, same chances as textures.js
  assert.match(tex, /lit = hash\(bay, fl, 11\) < \.42/); assert.match(gl, /lit=step\(hi3\(ci\.x&3,ci\.y&3,11\),0\.42\)/);
  assert.match(tex, /lit = hash\(col >> 1, fl, 21\) < \.5/); assert.match(gl, /lit=step\(hi3\(\(\(ci\.x&7\)>>1\),ci\.y&3,21\),0\.5\)/);
  assert.match(tex, /hash\(x >> 6, y >> 6, 31\) < \.25/); assert.match(gl, /lit=step\(hi3\(ci\.x&3,ci\.y&3,31\),0\.25\)/);
  // the GLSL hash is textures.js hash bit for bit
  const hash = (a, b, c) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const hi3 = (a, b, c) => { let h = (Math.imul(a >>> 0, 374761393) + Math.imul(b >>> 0, 668265263) + Math.imul(c >>> 0, 1442695041)) >>> 0; h = Math.imul((h ^ (h >>> 13)) >>> 0, 1274126177) >>> 0; h = (h ^ (h >>> 16)) >>> 0; return h / 4294967296; };
  for (let i = -20; i < 20; i++) for (let j = 0; j < 6; j++) assert.equal(hi3(i, j, 11), hash(i, j, 11));
  assert.match(gl, /h=\(h\^\(h>>13u\)\)\*1274126177u;h\^=h>>16u;/);
  // 32-bit integer maths in the fragment shader: without highp, Apple/mobile GPUs may use 16-bit ints
  // and every hash collapses (15.7 as first shipped: no window ever lit)
  assert.match(gl, /precision highp float; precision highp int;/);
  assert.match(gl, /float winOn\(ivec2 ci\)\{return step\(hi3\(ci\.x,ci\.y,191\),0\.7\);\}/, 'a degenerate hash fails lit, not dark');
  // near and far switch off the same windows to break up the 4x4 repeat
  assert.match(gl, /ev\*=winOn\(ivec2\(floor\(vUV\*vec2\(li==uFacL\.y\?8\.0:4\.0,4\.0\)\)\)\)/);
  assert.match(game, /GLR\.setFacadeLayers\(T\.facadeBrick\.glIndex, T\.facadeTower\.glIndex, T\.facadeIndustrial\.glIndex\)/);
});

test('the far worker builds one town at a time with the shared generator and lets it go', () => {
  assert.match(worker, /import \* as W from '@port-meridian\/shared\/world'/);
  assert.match(worker, /W\.streamWorld\(\[\{ x: S\.cx, y: S\.cy \}\], \{ load: 10, keep: 20, budget: Infinity \}\)/);
  assert.match(worker, /W\.buildWorld\(m\.seed, \{ render: false, fill: m\.density \}\)/);
  assert.match(game, /new Worker\(new URL\('\.\/far-worker\.js',import\.meta\.url\),\{type:'module'\}\)/, 'the form Vite bundles');
});
