import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../../../packages/shared/src/world.js';
import { farTownData, lightToneOf, hash3 as fdHash, TONES } from '../src/far-data.js';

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
  assert.equal(d.buildings.length, u.buildings.filter(b => b.kind !== 'pier').length, 'every building but the viaduct piers (drawRail draws those far)');
  assert.ok(u.buildings.some(b => b.kind === 'pier') && !d.buildings.some(b => b.kind === 'pier'), 'the station’s piers stay out of the far record');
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
  const o = fn('drawBuildingAt');   // (v21.6: drawObjects' building loop, shared with the meshed buildings)
  assert.match(fn('drawObjects'), /drawBuildingAt\(b, c, lit, tNow, false\)/);
  assert.match(o, /near = uf \* farBand\(d\)/);
  assert.match(o, /if \(doorOpen\(0, kd\)\) draw\(b/);
  assert.match(o, /draw = meshed \? drawBuildingExtras : drawBuilding/);
  assert.match(o, /doorOpen\(kd, top\)\) drawFarBlock/);
  assert.match(o, /if \(!town && farReach > DRAW_FAR/, 'a town\'s far blocks come from its record only');
  // the shader discards outside [z,w) of the Bayer threshold, and both ends travel per vertex
  assert.match(gl, /float th=bayer8\(gl_FragCoord\.xy\); if\(th<vMat\.z\*\(1\.0\/255\.0\) \|\| th>=vMat\.w\*\(1\.0\/255\.0\)\) discard;/);
  assert.match(gl, /u\[ob \+ 34\] = d0; u\[ob \+ 35\] = d1;/);
  assert.match(game, /GLR\.tri\(q\[0\],q\[i\],q\[i\+1\],R,G,B,A,tex,depthBias,emitLevel,ne,matLevel,dith0,dith1,toneLevel\)/);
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
  assert.match(gl, /ivec2 wi=ivec2\(floor\(vUV\*vec2\(li==uFacL\.y\?8\.0:4\.0,4\.0\)\)\);\s*ev\*=winOn\(wi\)/);
  assert.match(game, /GLR\.setFacadeLayers\(T\.facadeBrick\.glIndex, T\.facadeTower\.glIndex, T\.facadeIndustrial\.glIndex, T\.facadeHouse\.glIndex[,)]/);
  assert.match(gl, /li==uFacL\.x\|\|li==uFacL\.y\|\|li==uFacL\.z\|\|li==uFacL\.w/, 'house siding is a facade layer too');
  // v17.8: houses wear siding near and far (style 5); both fit whole bays to each wall from its corner
  assert.match(game, /b\.house&&!b\.terrace\?5:1/); assert.match(gl, /sty==5/);
  assert.match(game, /const su=bayFit\(nx===0\?w:h\),u0=0,u1=nx===0\?w:h;/);
  assert.match(game, /Lf=si<2\?w:h,fsu=bayFit\(Lf\)/);
});

test('the far worker builds one town at a time with the shared generator and lets it go', () => {
  assert.match(worker, /import \* as W from '@port-meridian\/shared\/world'/);
  assert.match(worker, /W\.streamWorld\(\[\{ x: S\.cx, y: S\.cy \}\], \{ load: 10, keep: 20, budget: Infinity \}\)/);
  assert.match(worker, /W\.buildWorld\(m\.seed, \{ render: false, fill: m\.density \}\)/);
  assert.match(game, /new Worker\(new URL\('\.\/far-worker\.js',import\.meta\.url\),\{type:'module'\}\)/, 'the form Vite bundles');
});

test('city lights: each building its own tone, areas lean warm or cool, lamps by area, flashing beacons', () => {
  const { hash3, clamp } = W;
  // (v21.26: lightToneOf is in far-data.js, which the far worker also uses, with its own copy of hash3 and of the shader's TONES)
  const src = ['LAMP_TYPES'].map(n => game.slice(game.indexOf('const ' + n + '='), game.indexOf('\n', game.indexOf('const ' + n + '=')))).join('\n');
  const mk = new Function('hash3', 'clamp', 'rgbaColor', `${src}\n${fn('lampType')}\n${fn('beaconOn')}\nreturn { lampType, beaconOn };`);
  const { lampType, beaconOn } = mk(hash3, clamp, () => [0, 0, 0, 1]);
  for (let i = 0; i < 2000; i++) { const a = i * 7919 - 5e6, b = i * 31 - 999, c = i % 997; assert.equal(fdHash(a, b, c), hash3(a, b, c), 'far-data.js hash3 is world.js hash3'); }
  { const m = gl.match(/const vec3 TONES\[12\]=vec3\[12\]\(([\s\S]*?)\);/); assert.ok(m, 'the shader TONES');
    const t = [...m[1].matchAll(/vec3\(([^)]*)\)/g)].map(q => q[1].split(',').map(Number)); assert.deepEqual(t, TONES, 'far-data.js TONES are the shader\'s'); }
  W.buildWorld('harbor-falcon-42', { render: false });
  const bs = W.unitOf('S:0:0').buildings, tones = bs.map(b => lightToneOf(b));
  assert.deepEqual(bs.map(b => { delete b._tone; return lightToneOf(b); }), tones, 'deterministic');
  const idx = t => (t >> 3) & 15, towers = bs.filter(b => b.kind === 'tower').map(lightToneOf);
  assert.ok(new Set(towers.map(idx)).size >= 3, 'downtown towers in several tones');
  assert.ok(tones.some(t => idx(t) <= 3) && tones.some(t => idx(t) >= 5), 'warm and cool both present');
  assert.ok(bs.filter(b => b.house).every(b => lightToneOf(b) & 128), 'houses: every window its own');
  assert.ok(bs.filter(b => b.kind === 'tower').every(b => !(lightToneOf(b) & 128)), 'offices: one tone throughout');
  // street lamps: mostly one type per 2.4 km area, several types across a town
  const cells = new Map(); let types = new Set();
  for (const l of W.unitOf('S:0:0').lamps) { if (l.lot) continue; const hx = l.x + l.dx * 12.5, hy = l.y + l.dy * 12.5, k = Math.floor(hx / 2400) + ':' + Math.floor(hy / 2400), t = lampType(hx, hy, false);
    types.add(t); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(t); }
  assert.ok(types.size >= 2, 'more than one kind of street light');
  // (a few in eleven stray from their area's kind; a single area can run a little high by chance)
  let tot = 0, off = 0;
  for (const l of cells.values()) { const top = Math.max(...[0, 1, 2].map(t => l.filter(q => q === t).length)); tot += l.length; off += l.length - top; if (l.length > 40) assert.ok(top / l.length > .7, 'an area is mostly one kind'); }
  assert.ok(off / tot < .12, `${(off / tot * 100).toFixed(1)}% of lamps off their area's kind`);
  // beacons: some steady, most flash with their own rhythm
  const ids = bs.filter(b => b.kind === 'tower').map(b => b.id), seen = ids.map(id => new Set(Array.from({ length: 60 }, (_, i) => beaconOn(id, i * 97))));
  assert.ok(seen.some(s => s.size === 2) && seen.some(s => s.size === 1 && s.has(true)), 'flashing and steady');
  assert.match(gl, /const vec3 TONES\[12\]/); assert.match(gl, /wc=winCol\(\(tb>>3\)&15,\(tb&128\)!=0,wi\)/, 'near windows coloured per tone');
  assert.match(gl, /vec3 wc=winCol\(tone,mixed,gq\)/, 'far windows the same');
});

test('airports: drawn from the far record at any distance, with a full set of lights', () => {
  W.buildWorld('harbor-falcon-42', { render: false });
  const u = W.unitOf('S:0:0'), d = farTownData(W, u), A = d.airport;
  assert.ok(A && A.w > 0 && A.tier === 'intl' && A.runways.length === 2 && A.runways.every(r => r.w > 8000 && r.w > r.h) && A.taxiways.length === 2 && A.pads.length >= 1 && A.masts.length >= 3, 'the record carries the airport: two runways at an international');
  assert.deepEqual(structuredClone(A), A);
  assert.doesNotMatch(fn('buildSurfaces'), /RUNWAYS|airport\.pads|'slabs',64\/90/, 'no longer drawn only within DRAW_FAR');
  assert.match(fn('drawAirportGround'), /for\(const sf of ap\.surf\)apSurface\(sf,c,R\)/);
  assert.match(game, /drawSurfaces\(c\); drawAirportGround\(c\);/);
  // the light layout
  const deps = { terrainHeight: W.terrainHeight, inRect: W.inRect };
  const mk = new Function('terrainHeight', 'inRect', `const AP_SPAN=2400;\n${fn('airportSurfaces')}\n${fn('airportOf')}\nreturn airportOf;`);
  const items = d.buildings.filter(b => b.kind === 'tower').map(b => ({ tower: true, cx: b.x + b.w / 2, cy: b.y + b.h / 2, x: b.x, y: b.y, top: b.top }));
  const ap = mk(deps.terrainHeight, deps.inRect)(A, items), n = t => ap.lights.filter(l => l.t === t);
  assert.equal(ap.posts.length, 48, 'approach lights: 12 bars each end of each runway');
  assert.equal(n(6).length, 28, 'seven sequenced flashers each end');
  assert.deepEqual([...new Set(n(6).map(l => l.a))].sort(), [0, 1, 2, 3, 4, 5, 6], 'flash order, outermost first');
  assert.deepEqual(n(7).map(l => +l.a.toFixed(2)), [3.5, 3.17, 2.83, 2.5, 3.5, 3.17, 2.83, 2.5, 3.5, 3.17, 2.83, 2.5, 3.5, 3.17, 2.83, 2.5], 'PAPI: four units per end, 3.5° nearest the runway');
  assert.equal(n(1).length, 44, 'threshold/end bars at both ends');
  assert.ok(n(0).length >= 120 && n(8).length >= 120 && n(9).length === 12 * A.pads.length && n(10).length === A.masts.length, 'edge, taxiway, helipad and flood lights');
  assert.equal(n(11).length, 1, 'a rotating beacon on the control tower');
  for (const l of n(4)) assert.ok(A.runways.every(R => l.x < R.x || l.x > R.x + R.w || Math.abs(l.y - (R.y + R.h / 2)) > 200), 'approach lights stand outside the runway ends');
  // a small field: edge and threshold lights, PAPI, but no approach lights or centreline
  const fa = mk(deps.terrainHeight, deps.inRect)({ ...A, tier: 'field', runways: [A.runways[0]], taxiways: [A.taxiways[0]] }, items), fn2 = t => fa.lights.filter(l => l.t === t).length;
  assert.ok(fa.posts.length === 0 && fn2(2) === 0 && fn2(3) === 0 && fn2(4) === 0 && fn2(6) === 0 && fn2(7) === 8 && fn2(0) > 0 && fn2(1) === 14, 'a field: edge lights, threshold bars and PAPI only');
  for (const l of n(4)) assert.ok(l.z >= W.terrainHeight(l.x, l.y) + 4, 'on posts above the ground');
  // per-frame states
  const g = fn('drawAirportLights');
  assert.match(g, /case 1:\{const Rw=l\.R;col=\(c\.x-\(l\.a<0\?Rw\.x:Rw\.x\+Rw\.w\)\)\*l\.a>0\?AP_COL\.green:AP_COL\.red/, 'green from the approach, red from the runway');
  assert.match(g, /case 7:\{const ang=Math\.atan2\(c\.z-l\.z,Math\.max\(1,d\)\)\*180\/Math\.PI;col=ang>l\.a\?AP_COL\.white:AP_COL\.red/, 'PAPI by your angle');
  assert.match(g, /if\(!on&&ty!==7\)continue;/, 'PAPI lit by day');
  assert.match(g, /emitLevel=255;matLevel=6;/); assert.match(gl, /if\(mat==6\) fg=fog\*fog\*0\.55;/, 'airfield lights cut through fog');
});
