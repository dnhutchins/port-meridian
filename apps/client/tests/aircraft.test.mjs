// (v24.9) The aircraft's models (dev-tools/aircraft.mjs): the files match their generator, keep to their triangles, stand on
// their wheels, and have the parts and lamps the game turns and switches.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readModel, MODEL_STRIDE } from '../src/gltf.js';
import { buildModel, AIR_TYPES, AIR_FROM } from '../../../dev-tools/make-models.mjs';
import { specOf } from '../../../packages/engine/src/world.js';

const dir = new URL('../public/models/', import.meta.url), LEVELS = ['close', 'mid', 'far'];
const name = (t, l) => l === 'close' ? `${t}.glb` : `${t}-${l}.glb`, bytes = f => fs.readFileSync(new URL(f, dir)), load = (t, l) => { const b = bytes(name(t, l)); return readModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const M = Object.fromEntries(AIR_TYPES.map(t => [t, Object.fromEntries(LEVELS.map(l => [l, load(t, l)]))]));
const PARTS = { plane: ['body', 'prop', 'wheel_0_l', 'wheel_0_r', 'wheel_1_c'], jet: ['body', 'gear', 'wheel_0_l', 'wheel_0_r', 'wheel_1_l', 'wheel_1_r'], heli: ['body', 'rotor_main', 'rotor_tail'], interceptor: ['body', 'gear', 'wheel_0_l', 'wheel_0_r', 'wheel_1_c'] };
const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');

for (const t of AIR_TYPES) test(`aircraft: ${t}'s files are what the generator writes, and the index lists them`, () => {
  const e = JSON.parse(fs.readFileSync(new URL('index.json', dir), 'utf8')).vehicles[t];
  assert.deepEqual(e, { file: `${t}.glb`, length: specOf({ type: t }).length / 10, mid: { file: `${t}-mid.glb`, from: AIR_FROM.mid }, far: { file: `${t}-far.glb`, from: AIR_FROM.far } });
  for (const l of LEVELS) assert.ok(bytes(name(t, l)).equals(buildModel(t, l)), `${name(t, l)} is out of date: run node dev-tools/make-models.mjs`);
});

test('aircraft: each level keeps to its triangles, with the same size and the same parts about the same places', () => {
  for (const t of AIR_TYPES) { const { close, mid, far } = M[t], sp = specOf({ type: t });
    assert.ok(close.triangles <= 30000 && mid.triangles <= 10000 && mid.triangles < close.triangles / 2 && far.triangles < 2000, `${t}: ${close.triangles}, ${mid.triangles}, ${far.triangles}`);
    const places = m => m.parts.map(p => [p.name, p.origin.map(v => +v.toFixed(2))]).sort();
    assert.deepEqual(close.parts.map(p => p.name).sort(), PARTS[t]);
    for (const m of [close, mid, far]) { assert.deepEqual(m.notes, []); assert.deepEqual(places(m), places(close), t); for (let k = 0; k < 6; k++) assert.ok(Math.abs(m.box[k] - close.box[k]) < 4.5, `${t}: box ${m.box} against ${close.box}`);
      assert.ok(Math.abs(m.box[1] + m.box[4]) < 3.5, `${t}: even on both sides`); assert.ok(m.box[2] > -.15 && m.box[2] < .15, `${t}: stands on the ground (${m.box[2]})`); }
    const body = close.box[3] - close.box[0]; assert.ok(body > sp.length * .97 && body < sp.length * (t === 'heli' ? 1.1 : 1.07), `${t}: ${body} long against ${sp.length}`);   // (the helicopter's with a blade forward)
  }
  for (const t of ['plane', 'jet']) assert.ok(Math.abs(M[t].close.box[4] * 2 - specOf({ type: t }).width) < 3, `${t}: its span`);
});

test('aircraft: the turning parts clear the ground, the body and the tail', () => {
  const reach = (m, n) => { const p = m.parts.find(q => q.name === n), f = new Float32Array(m.verts), r = { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], r: 0 }; for (const q of p.prims) for (let i = q.first; i < q.first + q.count; i++) { const v = [0, 1, 2].map(k => f[m.idx[i] * MODEL_STRIDE / 4 + k]); r.r = Math.max(r.r, n === 'rotor_main' ? Math.hypot(v[0], v[1]) : n === 'prop' ? Math.hypot(v[1], v[2]) : Math.hypot(v[0], v[2])); for (let k = 0; k < 3; k++) { r.lo[k] = Math.min(r.lo[k], v[k] + p.origin[k]); r.hi[k] = Math.max(r.hi[k], v[k] + p.origin[k]); } } return { ...r, o: p.origin }; };
  const prop = reach(M.plane.close, 'prop'); assert.ok(prop.o[2] - prop.r > 1, 'the propeller clears the runway');
  const rotor = reach(M.heli.close, 'rotor_main'), h = M.heli.close, f = new Float32Array(h.verts);
  let fin = -1e9, tail = -1e9; for (const q of h.parts.find(p => p.name === 'body').prims) for (let i = q.first; i < q.first + q.count; i++) { const o = h.idx[i] * MODEL_STRIDE / 4; if (f[o] < -54) fin = Math.max(fin, f[o]); if (f[o + 2] > rotor.lo[2] - .3 && f[o] < -20) tail = Math.max(tail, f[o]); }
  assert.ok(rotor.o[0] - rotor.r > tail + 5, `the blades pass before the fin (${rotor.o[0] - rotor.r} against ${tail})`);
  assert.ok(reach(h, 'rotor_tail').r < 6.1, 'the fan turns inside its shroud');
});

test('aircraft: the lamps, the second colour and the glass are there for the game to switch, at every level', () => {
  const want = { plane: ['paint', 'accent', 'nav', 'strobe', 'flash', 'landing', 'glass'], jet: ['paint', 'accent', 'nav', 'strobe', 'flash', 'landing', 'glass'], heli: ['paint', 'nav', 'strobe', 'flash', 'landing', 'glass'], interceptor: ['paint', 'nav', 'strobe', 'landing', 'glow', 'drive'] };
  for (const t of AIR_TYPES) for (const l of LEVELS) { const m = M[t][l], kinds = new Set(m.parts.flatMap(p => p.draws.map(q => q.kind))); for (const k of want[t]) assert.ok(kinds.has(k), `${t} ${l} has no ${k}`);
    // red to port, green to starboard
    const f = new Float32Array(m.verts); for (const p of m.parts) for (const q of p.prims) if (q.material === 'lamp_red' || q.material === 'lamp_green') for (let i = q.first; i < q.first + q.count; i++) assert.equal(Math.sign(f[m.idx[i] * MODEL_STRIDE / 4 + 1]), q.material === 'lamp_red' ? -1 : 1, `${t}: ${q.material}`); }
  for (const k of ['nav', 'accent', 'strobe', 'flash', 'landing', 'glow', 'drive']) assert.ok(src.includes(`k==='${k}'`), `the game knows ${k}`);
});

test('aircraft: the pilot\'s head is under the roof, and the built-in drawing stays as the fallback', () => {
  const seat = new Function('return ' + src.match(/AIR_SEAT=(\{.*?\}\});/)[1])();
  for (const [t, s] of Object.entries(seat)) { const m = M[t].close, f = new Float32Array(m.verts), K = MODEL_STRIDE / 4, head = s.hipZ + (19.56 - 9.4) * .86 * 1.05;
    let over = Infinity; const x = s.x - .9, y = s.y;
    for (const q of m.parts.find(p => p.name === 'body').prims) for (let i = q.first; i < q.first + q.count; i += 3) { const [A, B, C] = [0, 1, 2].map(j => [0, 1, 2].map(k => f[m.idx[i + j] * K + k])), d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]); if (Math.abs(d) < 1e-9) continue;
      const a = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / d, b = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / d; if (a < 0 || b < 0 || a + b > 1) continue; const z = a * A[2] + b * B[2] + (1 - a - b) * C[2]; if (z > s.hipZ + 7) over = Math.min(over, z); }
    assert.ok(over - head >= .05, `${t}: ${(over - head).toFixed(2)} over the tallest pilot's head`); }
  assert.match(src, /if\(isAir\(v\.type\)&&drawAircraft\(v,night\)\)return;\n {2}if\(v\.type==='plane'\)\{drawPlane/);
});
