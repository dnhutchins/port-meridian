import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../../../packages/engine/src/world.js';
import { WALLS, WALL_NAMES, STYLE_NO, NEW, POOLS, dress } from '../src/facades.js';
import { buildMaterials } from '../src/textures.js';
import { farTownData } from '../src/far-data.js';
import { LOOK } from '../src/look.js';

// v25.7: twelve facades. facades.js says where each new one's windows are; the texture, the openings close by, the grain
// and the far shader read it from there. These tests hold the textures to the table, and the choice to the place.
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8'), game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const T = buildMaterials(), layer = k => 'facade' + k[0].toUpperCase() + k.slice(1), SEED = process.env.PM_SEED || 'harbor-falcon-42';
const inside = (r, off, x, y) => y >= r[2] && y < r[3] && (x >= r[0] && x < r[1] || off > 0 && x >= r[0] + off && x < r[1] + off);
const hash = (a, b, c) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

test('each new facade is painted as the table says: windows, lit windows and mean colours', () => {
  assert.equal(WALL_NAMES.length, 8);
  for (const k of WALL_NAMES) {
    const w = WALLS[k], m = T[layer(k)].gl, S = m.size, g = [0, 0, 0, 0], t = [0, 0, 0, 0], wall = [0, 0];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4, cx = x & 63, cy = y & 63, win = inside(w.win, w.off, cx, cy), frame = inside(w.frame, w.off, cx, cy), q = [0, 1, 2].map(j => m.color[i + j] / 127.5);
      if (win) assert.ok(frame, `${k}: the frame holds the window`); else assert.equal(m.color[i + 3], 0, `${k} (${x}, ${y}): light outside a window`);
      if (win) assert.equal(m.color[i + 3] > 0 && !(hash(x >> 6, y >> 6, 11) < w.lit), false, `${k} (${x}, ${y}): lit where the far shader's is dark`);
      if (win) { q.forEach((v, j) => { g[j] += v; }); g[3]++; } else if (frame) { q.forEach((v, j) => { t[j] += v; }); t[3]++; } else { wall[0] += (q[0] + q[1] + q[2]) / 3; wall[1]++; }
    }
    for (let j = 0; j < 3; j++) { assert.ok(Math.abs(g[j] / g[3] - w.glass[j]) < .03, `${k}: glass ${(g[j] / g[3]).toFixed(2)}`); assert.ok(Math.abs(t[j] / t[3] - w.trim[j]) < .04, `${k}: trim ${(t[j] / t[3]).toFixed(2)}`); }
    assert.ok(Math.abs(wall[0] / wall[1] - w.wall) < .03, `${k}: wall ${(wall[0] / wall[1]).toFixed(2)}`);
  }
});

test('the layers stand in the table\'s order, and the shaders count on it', () => {
  const o = Object.keys(T), first = o.indexOf('facadeStone');
  WALL_NAMES.forEach((k, i) => { assert.equal(o[first + i], layer(k)); assert.equal(STYLE_NO[k], NEW + i); }); assert.equal(o[first + 8], 'facadeStuccoPlain');
  assert.equal(new Set(Object.values(STYLE_NO)).size, Object.keys(STYLE_NO).length); assert.ok(NEW + WALL_NAMES.length <= 16, 'four bits');
  // the fourth bit travels above the texture mode: packed twice, read once
  assert.match(gl, /t\.proc \? 4 \| t\.sty >> 3 << 4/); assert.match(readFileSync(new URL('../src/mesh.js', import.meta.url), 'utf8'), /tex\.proc \? 4 \| tex\.sty >> 3 << 4/);
  assert.match(gl, /mode==4\?4\+\(\(sty>>3\)<<4\):mode/); assert.match(gl, /mode=mb&15/); assert.match(gl, /sty=\(tb&7\)\|\(\(mb>>4\)<<3\)/);
  for (const k of WALL_NAMES) assert.ok(game.includes(`${k}:T.${layer(k)}`), k);
});

test('a building\'s walls come from its place: the same again, the same from the far worker, and each district its own', () => {
  W.buildWorld(SEED, { render: false });
  const u = W.unitOf('S:0:0'), before = u.buildings.map(b => [b.color, b.fac]), first = u.buildings.map(b => dress(b, W)), col = u.buildings.map(b => b.color);
  assert.ok(before.every(b => b[1] === undefined), 'nothing in the engine has walls');
  const far = new Map(farTownData(W, u, LOOK).buildings.map(b => [b.id, b]));
  u.buildings.forEach((b, i) => {
    const f = far.get(b.id); if (f) { assert.equal(f.fac, first[i]); assert.equal(f.color, col[i]); }
    assert.ok(STYLE_NO[first[i]], `a style for ${first[i]}`);
    if (b.model || b.bank || b.mall || b.store || b.school || b.deck) assert.ok(!WALLS[first[i]], 'what has walls of its own keeps them');
    if (!WALLS[first[i]]) assert.equal(b.color, before[i][0], 'the old facades keep their colour');
    else if (first[i] !== 'stucco') { const h = b.kind === 'tower' ? 38 : 29, r = (b.top - b.base) / h; assert.ok(Math.abs(r - Math.round(r)) < .03, `${first[i]} on whole storeys only`); }
    b.fac = undefined; b.color = before[i][0]; assert.equal(dress(b, W), first[i]); assert.equal(b.color, col[i]);
  });
  const n = {}; for (const f of first) n[f] = (n[f] || 0) + 1;
  for (const k of [...WALL_NAMES, 'brick', 'house', 'shed', 'tower']) assert.ok(n[k] >= 3, `${k}: ${n[k] || 0} in town`);
  for (const p of Object.values(POOLS)) for (const l of Object.values(p)) for (const k of l) assert.ok(STYLE_NO[k], k);
  // a district leans to a few: its commonest block facade is far more common than an even share
  const by = new Map(); u.buildings.forEach((b, i) => { if (b.kind !== 'block' || b.house || b.model || W.isPitched(b)) return; const d = W.districtFor(b.x + b.w / 2, b.y + b.h / 2), q = by.get(d) || {}; q[first[i]] = (q[first[i]] || 0) + 1; by.set(d, q); });
  const tops = [...by.values()].map(q => { const v = Object.values(q), s = v.reduce((a, c) => a + c, 0); return s >= 30 ? Math.max(...v) / s : null; }).filter(v => v !== null);
  assert.ok(tops.length >= 3 && tops.filter(v => v > .35).length >= tops.length * .7, `districts lean (${tops.map(v => v.toFixed(2))})`);
});
