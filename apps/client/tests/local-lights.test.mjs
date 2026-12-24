import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLights, LL_MAX, LG_N, LG_CELL, LL_PER } from '../src/local-lights.js';
import { glowColour, lightToneOf, GLOW_PEAK } from '../src/far-data.js';
import { LOOK, tonesOf } from '../src/look.js';
const TONES = tonesOf(LOOK);

// v21.26: street lamps, headlights, light bars and rooms' ceiling lamps light what is near them (local-lights.js
// picks them and builds the grid, the shader adds them), and each town's glow is its large buildings' light.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const gl = readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const lamp = (x, y, z = 60) => ({ x, y, z, reach: 200, fall: 40, r: 1, g: 1, b: 1 });

test('local lights: the nearest 32, each cell the up to 4 that reach it (nearest first), the same whatever the order', () => {
  const R = rng(7), list = Array.from({ length: 90 }, () => lamp(R() * 3000 - 1500, R() * 3000 - 1500)), cam = { x: 10, y: -20, z: 40 };
  const A = buildLights(list, cam);
  assert.equal(A.n, LL_MAX);
  // none of the 32 is further (against its reach) than one left out
  const k = L => Math.hypot(L.x - cam.x, L.y - cam.y, (L.z - cam.z) * .5) / L.reach;
  const kept = new Set(); for (let i = 0; i < A.n; i++) kept.add(list.find(L => Math.abs(L.x - cam.x - A.ll[i * 12]) < 1e-3 && Math.abs(L.y - cam.y - A.ll[i * 12 + 1]) < 1e-3));
  const inGrid = L => { const half = LG_N * LG_CELL / 2, ox = Math.floor((cam.x - half) / LG_CELL) * LG_CELL, oy = Math.floor((cam.y - half) / LG_CELL) * LG_CELL;
    return Math.hypot(L.x - Math.max(ox, Math.min(ox + LG_N * LG_CELL, L.x)), L.y - Math.max(oy, Math.min(oy + LG_N * LG_CELL, L.y))) < L.reach; };
  const worstIn = Math.max(...[...kept].map(k)), bestOut = Math.min(...list.filter(L => !kept.has(L) && inGrid(L)).map(k));
  assert.ok(worstIn <= bestOut, 'the 32 nearest');
  // each cell: lights that reach it, at most 4, nearest its middle first
  for (let j = 0; j < LG_N; j++) for (let i = 0; i < LG_N; i++) {
    const ids = [...A.grid.subarray((j * LG_N + i) * 4, (j * LG_N + i) * 4 + 4)].filter(v => v > 0).map(v => v - 1);
    assert.ok(ids.length <= LL_PER);
    const x0 = A.ox + i * LG_CELL, y0 = A.oy + j * LG_CELL, mx = x0 + LG_CELL / 2, my = y0 + LG_CELL / 2;
    let prev = -1;
    for (const id of ids) { const lx = A.ll[id * 12], ly = A.ll[id * 12 + 1], reach = A.ll[id * 12 + 3];
      const dx = Math.max(x0 - lx, 0, lx - x0 - LG_CELL), dy = Math.max(y0 - ly, 0, ly - y0 - LG_CELL);
      assert.ok(Math.hypot(dx, dy) < reach, 'a light in a cell reaches it'); const kk = Math.hypot(lx - mx, ly - my) / reach; assert.ok(kk >= prev - 1e-9, 'nearest first'); prev = kk; }
  }
  // shuffled input, the same lights and grid
  const B = buildLights(list.slice().reverse().sort(() => R() - .5), cam);
  assert.deepEqual(Array.from(B.ll), Array.from(A.ll)); assert.deepEqual(Array.from(B.grid), Array.from(A.grid));
  // none in reach: nothing sent
  assert.equal(buildLights([lamp(9000, 9000)], cam), null); assert.equal(buildLights([], cam), null);
  // a cone carries its direction and edge; a point light -2 (the shader skips the cone test)
  const C = buildLights([{ ...lamp(0, 0), cone: { dx: 0, dy: 0, dz: -1, cos: .4 } }, lamp(50, 0)], cam);
  assert.deepEqual(Array.from(C.ll.slice(8, 12)), [0, 0, -1, Math.fround(.4)]); assert.equal(C.ll[23], -2);
});

test('local lights: the shader adds them to the night light, near programs only; off is today', () => {
  assert.match(gl, /vec3 Lt=mix\(uLight\+loc,vec3\(1\.0\),emit\);/, 'added to the night light, emissive untouched');
  assert.match(gl, /#ifndef NOLOCAL[\s\S]*if\(uLN>0\)/, 'skipped with no lights (by day, or switched off)');
  assert.match(gl, /IP = sceneProgram\(INST_VS, FS, \['NOLOCAL'\]\); LP = sceneProgram\(LAMP_VS, FS, \['NOLOCAL'\]\);/, 'not on the far blocks and far lamps');
  assert.match(gl, /for\(int k=0;k<4;k\+\+\)/, 'at most 4 a pixel');
  assert.match(game, /function ensureDepthFrame\(\)\{GLR\.begin\(cw,ch,glScale\);GLR\.setLights\(null\);\}/, 'every frame starts with none');
  assert.match(game, /const LG = localLightsOn \? gatherLights\(c, n\) : null/, '__pm.localLights false: none');
  assert.match(game, /set localLights\(v\) \{ localLightsOn = !!v; \}/);
});

test('local lights: lamps light only while the grid is up, and so do their pools (they shone in the blackout)', () => {
  const g = game.slice(game.indexOf('function gatherLights('), game.indexOf('\n}\n', game.indexOf('function gatherLights(')));
  assert.match(g, /if\(gridK>\.05\)\{const vl=visible\('lamps'/, 'lamps only with the grid up');
  assert.match(g, /k=S\.k\*night\*gridK/, 'as bright as the grid');
  assert.match(g, /if\(lampsOn\(v\)\)/, 'headlights on the vehicles whose lamps are lit');
  assert.match(g, /knockOf\(l\.pid\)/, 'a knocked-down lamp is out');
  const pools = game.slice(game.indexOf("const LG = localLightsOn"), game.indexOf('if (LG) GLR.setLights(LG);'));
  assert.match(pools, /const vl = gridK > \.05 \? visible\('lamps', lamps, POOL_R, posXY\) : \[\];/, 'no pools under dead lamps');
  assert.match(pools, /k = n \* gridK \* near\(dd\) \* \(1 - smooth01/, 'pools fade where the light takes over, and far out');
});

test('local lights: a room is lit by its ceiling lamps', () => {
  const s = game.slice(game.indexOf('// (v21.26) the ceiling lamps light the room'), game.indexOf('emitLevel = 0; }', game.indexOf('// (v21.26) the ceiling lamps light the room')));
  assert.match(s, /for \(const L of I\.lights\) out\.push\(\{ x: L\.x, y: L\.y, z: IN_H - 2/);
  assert.match(s, /buildLights\(out, c, LL_OUT, \{ x: px, y: py \}\)/, 'the grid round the room, not the far-off camera');
  assert.match(game, /const inK = localLightsOn \? LL\.room\.base : 1;/, 'from a dimmer base');
});

test('town glow: the average light of a town\'s large buildings, lifted and scaled', () => {
  const B = (id, kind, levels, h = 300) => ({ id, kind, levels, x: id * 100, y: 0, w: 80, h: 80, base: 0, top: h, litRatio: .5 });
  // towers and six floors up; a village with none uses all of its buildings
  const big = [B(1, 'tower', 20), B(2, 'block', 8)], small = [B(3, 'block', 2, 60), B(4, 'block', 3, 80)];
  const c = glowColour([...big, ...small], LOOK);
  assert.deepEqual(c, glowColour(big, LOOK), 'small buildings left out where there are large ones');
  assert.ok(glowColour(small, LOOK), 'a town of small buildings still glows');
  assert.equal(Math.max(...c), GLOW_PEAK, 'as bright as the old glow');
  assert.equal(glowColour([], LOOK), null);
  // one tower: its own tone (the lift keeps its hue)
  const t = B(9, 'tower', 30), tone = TONES[(lightToneOf(t) >> 3) & 15], g = glowColour([t], LOOK);
  const order = a => [0, 1, 2].sort((i, j) => a[j] - a[i]).join();
  assert.equal(order(g), order(tone), 'the hue of its light');
  assert.deepEqual(glowColour([...big].reverse(), LOOK), glowColour(big, LOOK), 'whatever the order');
  // the page keeps each town's colour from the far worker, and fades to it
  assert.match(game, /if\(m\.t==='town'\)\{if\(m\.data\.glow\)GLOW_COL\.set\(m\.data\.key,m\.data\.glow\);/);
  assert.match(game, /else if\(m\.t==='glow'\)\{if\(m\.rgb\)GLOW_COL\.set\(m\.key,m\.rgb\);\}/);
  assert.match(game, /GLOW_COL\.clear\(\)/, 'forgotten with a new seed');
});

test('local lights (v21.27): out to 120 m, and the far ground pools carry on past them', () => {
  assert.ok(LG_N * LG_CELL / 2 >= 1200, 'the grid reaches 120 m round the camera');
  assert.ok(LL_MAX >= 64);
  const num = n => +game.match(new RegExp(`\\b${n}=(\\d+)`))[1], fade = game.match(/LL_FADE=\[(\d+),(\d+)\]/).slice(1).map(Number);
  assert.ok(fade[1] <= LG_N * LG_CELL / 2, 'pools hand over inside the grid');
  assert.ok(num('POOL_R') >= fade[1] * 2, 'pools beyond the light, well past it');
  assert.ok(num('PROP_R') >= 1200, 'street props drawn out to 120 m');
  assert.match(gl, /import \{ LL_MAX, LG_N \} from '\.\/local-lights\.js';/, 'the renderer takes the sizes from local-lights.js');
  assert.doesNotMatch(gl, /gc\.x<20\.0|3, 32, 0, gl\.RGBA/, 'no old sizes left');
});

test('headlights (v23.4): two beams, one from each lamp of the model, and still one light in the grid', async () => {
  const { HEADLAMPS, PROFILES } = await import('../src/vehicle-shapes.js'), cam = { x: 0, y: 0, z: 40 };
  const car = { ...lamp(0, 0, 7), cone: { dx: .985, dy: 0, dz: -.17, cos: .9, pair: 5.4 } }, A = buildLights([car, lamp(50, 0)], cam);
  assert.equal(A.n, 2, 'a car takes one place, so traffic does not push street lamps out of a cell');
  const at = [0, 1].find(i => A.ll[i * 12 + 11] > 0), dir = [...A.ll.slice(at * 12 + 8, at * 12 + 11)];
  assert.ok(Math.abs(Math.hypot(...dir) - 1 - 5.4) < .01, 'the direction\'s length carries the distance'); assert.equal(A.ll[(1 - at) * 12 + 11], -2);
  assert.match(gl, /for\(int j=0;j<2;j\+\+\)\{/); assert.match(gl, /if\(j==1 && !two\) break;/, 'any other light is added once');
  assert.match(game, /cos:S\.cos,pair\}\}\)/); assert.match(game, /for\(const s of\[-1,1\]\)for\(const\[spread,lev\]of/, 'and two pools far off');
  // the table against the models' own lamps (metres there, 0.1 m here)
  for (const [type, [side, up]] of Object.entries(HEADLAMPS)) {
    assert.ok(PROFILES[type], type); const b = readFileSync(new URL(`../public/models/${type}.glb`, import.meta.url)), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n), xs = [], ys = [];
    for (const m of j.meshes) for (const p of m.primitives) { if (j.materials[p.material]?.name !== 'lamp_head') continue; const a = j.accessors[p.attributes.POSITION], v = j.bufferViews[a.bufferView], o = (v.byteOffset || 0) + (a.byteOffset || 0), st = v.byteStride || 12; for (let i = 0; i < a.count; i++) { xs.push(Math.abs(bin.readFloatLE(o + i * st)) * 10); ys.push(bin.readFloatLE(o + i * st + 4) * 10); } }
    assert.ok(xs.length, type + ' has lamps'); assert.ok(side >= Math.min(...xs) && side <= Math.max(...xs), `${type}: ${side} is on the lamp`); assert.ok(up >= Math.min(...ys) - .1 && up <= Math.max(...ys) + .1, `${type}: so is ${up}`);
  }
});
