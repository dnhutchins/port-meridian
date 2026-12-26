// (v24.9) The aircraft's models (dev-tools/aircraft.mjs): the files match their generator, keep to their triangles, stand on
// their wheels, and have the parts and lamps the game turns and switches.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readModel, MODEL_STRIDE } from '../src/gltf.js';
import { buildModel, AIR_TYPES, AIR_FROM } from '../../../dev-tools/make-models.mjs';
import { AIR, controlPose, flightState, needle, readout, surfaceAngle } from '../src/aircraft-shapes.js';
import { specOf } from '../../../packages/engine/src/world.js';

const dir = new URL('../public/models/', import.meta.url), LEVELS = ['close', 'mid', 'far'];
const name = (t, l) => l === 'close' ? `${t}.glb` : `${t}-${l}.glb`, bytes = f => fs.readFileSync(new URL(f, dir)), load = (t, l) => { const b = bytes(name(t, l)); return readModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const M = Object.fromEntries(AIR_TYPES.map(t => [t, Object.fromEntries(LEVELS.map(l => [l, load(t, l)]))]));
// (v25.3) what only the close model has: what moves, and a plain cabin
const CLOSE = { plane: ['cabin', 'door_pilot', ...['aileron', 'flap', 'elevator'].flatMap(n => [`surf_${n}_l`, `surf_${n}_r`]), 'surf_rudder'], jet: ['door_stair', ...['aileron', 'flap', 'elevator'].flatMap(n => [`surf_${n}_l`, `surf_${n}_r`]), 'surf_rudder'], heli: ['cabin', 'door_pilot'], interceptor: ['door_canopy', 'ladder', ...['elevon_in', 'elevon_out', 'canard', 'rudder'].flatMap(n => [`surf_${n}_l`, `surf_${n}_r`])] };
const PARTS = { plane: ['body', 'prop', 'wheel_0_l', 'wheel_0_r', 'wheel_1_c'], jet: ['body', 'gear', 'wheel_0_l', 'wheel_0_r', 'wheel_1_l', 'wheel_1_r'], heli: ['body', 'rotor_main', 'rotor_tail'], interceptor: ['body', 'gear', 'wheel_0_l', 'wheel_0_r', 'wheel_1_c'] };
const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');

for (const t of AIR_TYPES) test(`aircraft: ${t}'s files are what the generator writes, and the index lists them`, () => {
  const e = JSON.parse(fs.readFileSync(new URL('index.json', dir), 'utf8')).vehicles[t];
  assert.deepEqual(e, { file: `${t}.glb`, length: specOf({ type: t }).length / 10, mid: { file: `${t}-mid.glb`, from: AIR_FROM.mid }, far: { file: `${t}-far.glb`, from: AIR_FROM.far }, inside: { file: `${t}-cockpit.glb`, from: 0, reach: AIR_FROM.inside } });
  for (const l of [...LEVELS, 'cockpit']) assert.ok(bytes(name(t, l)).equals(buildModel(t, l)), `${name(t, l)} is out of date: run node dev-tools/make-models.mjs`);
});

test('aircraft: each level keeps to its triangles, with the same size and the same parts about the same places', () => {
  for (const t of AIR_TYPES) { const { close, mid, far } = M[t], sp = specOf({ type: t });
    assert.ok(close.triangles <= 30000 && mid.triangles <= 10000 && mid.triangles < close.triangles / 2 && far.triangles < 2000, `${t}: ${close.triangles}, ${mid.triangles}, ${far.triangles}`);
    const places = m => m.parts.filter(p => !CLOSE[t].includes(p.name)).map(p => [p.name, p.origin.map(v => +v.toFixed(2))]).sort();
    assert.deepEqual(close.parts.map(p => p.name).sort(), [...PARTS[t], ...CLOSE[t]].sort()); for (const m of [mid, far]) assert.deepEqual(m.parts.map(p => p.name).sort(), PARTS[t]);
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

// every triangle of some parts, in the aircraft's frame
const triangles = (m, want = () => true) => { const f = new Float32Array(m.verts), K = MODEL_STRIDE / 4, T = []; for (const p of m.parts) if (want(p.name)) for (const q of p.prims) for (let i = q.first; i < q.first + q.count; i += 3) T.push({ part: p.name, mat: q.material, v: [0, 1, 2].map(j => [0, 1, 2].map(k => f[m.idx[i + j] * K + k] + p.origin[k])) }); return T; };
// how far along a ray the first of them is (flat numbers: this is asked tens of thousands of times)
const flats = new WeakMap(), flat = T => { let F = flats.get(T); if (!F) { F = new Float64Array(T.length * 9); T.forEach((t, i) => { const [A, B, C] = t.v; for (let k = 0; k < 3; k++) { F[i * 9 + k] = A[k]; F[i * 9 + 3 + k] = B[k] - A[k]; F[i * 9 + 6 + k] = C[k] - A[k]; } }); flats.set(T, F); } return F; };
const cast = (T, o, d, any = false) => { const F = flat(T), [ox, oy, oz] = o, [dx, dy, dz] = d; let best = Infinity, hit = -1;
  for (let i = 0; i < F.length; i += 9) { const ax = F[i + 3], ay = F[i + 4], az = F[i + 5], bx = F[i + 6], by = F[i + 7], bz = F[i + 8], px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz; if (det < 1e-9 && det > -1e-9) continue;
    const sx = ox - F[i], sy = oy - F[i + 1], sz = oz - F[i + 2], u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue; const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, w = (dx * qx + dy * qy + dz * qz) / det; if (w < 0 || u + w > 1) continue;
    const l = (bx * qx + by * qy + bz * qz) / det; if (l > .02 && l < best) { best = l; hit = i / 9; if (any) break; } }
  return { l: best, t: T[hit] }; };
const COCK = Object.fromEntries(AIR_TYPES.map(t => [t, load(t, 'cockpit')])), eye = t => { const { seat: s, eye: e } = AIR[t]; return [s.x + e[0], s.y + e[1], s.hipZ + e[2]]; };

test('(v25.3) cockpits: each has its controls and what the game draws its instruments with', () => {
  for (const t of AIR_TYPES) { const m = COCK[t], A = AIR[t], names = new Set(m.parts.map(p => p.name)); assert.deepEqual(m.notes, []); assert.ok(m.triangles < 14000, `${t}: ${m.triangles}`);
    assert.deepEqual([...names].filter(n => n.startsWith('ctl_')).sort(), Object.keys(A.controls).sort(), t);
    for (const g of ['needle', 'short', 'plane', 'card', 'ball', ...'0123456789']) assert.ok(names.has('glyph_' + g), `${t}: ${g}`); assert.equal(names.has('glyph_ladder'), !!A.hud);
    for (const n of names) assert.ok(n === 'cabin' || n.startsWith('ctl_') || n.startsWith('glyph_'), n); }
});

test('(v25.3) cockpits: nothing comes out through the hull', () => {
  const D = Array.from({ length: 40 }, (_, i) => { const z = 1 - 2 * (i + .5) / 40, a = i * 2.399963, r = Math.sqrt(1 - z * z); return [Math.cos(a) * r, Math.sin(a) * r, z]; });
  for (const t of AIR_TYPES) { const hull = triangles(M[t].close, n => n === 'body' || n.startsWith('door')), seen = new Set(), out = [];
    for (const q of triangles(COCK[t], n => !n.startsWith('glyph'))) for (const p of q.v) { const key = p.map(v => v.toFixed(0)).join(); if (seen.has(key)) continue; seen.add(key); let open = 0; for (const d of D) if (cast(hull, p, d, true).l === Infinity) open++; if (open > 21) out.push(`${q.part}/${q.mat} ${p.map(v => v.toFixed(1))}`); }
    assert.deepEqual(out.slice(0, 6), [], `${t}: ${out.length} places`); }
});

test('(v25.3) cockpits: from the seat you see ahead over the panel, and every dial', () => {
  for (const t of AIR_TYPES) { const o = eye(t), A = AIR[t], glass = q => ['glass', 'canopy', 'canopy_r', 'hud_glass'].includes(q.mat), all = [...triangles(COCK[t], n => !n.startsWith('glyph')), ...triangles(M[t].close, n => n !== 'cabin' && n !== 'prop' && !n.startsWith('rotor'))].filter(q => !glass(q));
    for (const [y, z] of [[0, 0], [0, .17], [-.12, 0], [-.03, -.03]]) { const h = cast(all, o, [1, y, z]); assert.ok(h.l === Infinity, `${t}: ahead (${y}, ${z}) is ${h.t?.part}/${h.t?.mat} at ${h.l}`); }
    const near = A.dials.filter(d => (d.y - A.seat.y) ** 2 < 25);
    for (const d of near) { const q = [A.face.x + Math.tan(A.face.lean) * (d.z - A.face.z), d.y, d.z], v = q.map((c, k) => c - o[k]), h = cast(all, o, v); assert.ok(h.l > .93, `${t}: ${d.k} at ${d.y}, ${d.z} is behind ${h.t?.part}/${h.t?.mat}`); } }
});

test('(v25.3) control surfaces turn about their hinge lines, the way the aircraft is asked to go', () => {
  // the game's turnedAxes: a vector p of a part turned by a about the line l
  const turn = (p, l, a) => { const c = Math.cos(a), s = Math.sin(a), k = (p[0] * l[0] + p[1] * l[1] + p[2] * l[2]) * (1 - c); return [p[0] * c + (l[1] * p[2] - l[2] * p[1]) * s + l[0] * k, p[1] * c + (l[2] * p[0] - l[0] * p[2]) * s + l[1] * k, p[2] * c + (l[0] * p[1] - l[1] * p[0]) * s + l[2] * k]; };
  assert.match(src, /q0=x\*c\+\(b\*z-e\*y\)\*s\+a\*d,q1=y\*c\+\(e\*x-a\*z\)\*s\+b\*d,q2=z\*c\+\(a\*y-b\*x\)\*s\+e\*d/);
  const S = o => ({ ail: 0, ele: 0, flap: 0, thr: 0, lift: 0, climb: 0, ...o }), edge = (p, ang) => turn([-5, 0, 0], p.axis, ang);
  let n = 0; for (const t of AIR_TYPES) for (const p of M[t].close.parts.filter(q => q.name.startsWith('surf_'))) { n++; assert.ok(p.axis && Math.abs(Math.hypot(...p.axis) - 1) < .01, p.name);
    const go = o => edge(p, surfaceAngle(p.name, S(o))), right = p.name.endsWith('_r'), up = 2, side = 1;
    if (/aileron|elevon/.test(p.name)) assert.ok(go({ ail: 1 })[up] * (right ? 1 : -1) > .3, `${t} ${p.name}: to go right, the right one goes up and the left one down`);
    if (/elevator|elevon/.test(p.name)) assert.ok(go({ ele: 1 })[up] > .3, `${t} ${p.name}: up to climb`);
    if (/flap/.test(p.name)) assert.ok(go({ flap: 1 })[up] < -1, `${t} ${p.name}: down to land`);
    if (/canard/.test(p.name)) assert.ok(go({ ele: 1 })[up] < -.3, `${t} ${p.name}: ahead of the wing, the other way`);
    if (/rudder/.test(p.name)) assert.ok(go({ ail: 1 })[side] > .3, `${t} ${p.name}: to the right to go right`); }
  assert.equal(n, 7 + 7 + 8);
});

test('(v25.3) instruments: what they show follows the flight', () => {
  const v = { type: 'plane', speed: 0, alt: 0, pitch: 0, roll: 0, steer: 0, thr: 0, a: 0 }, S = {}, run = (o, s = 1, low = 50) => { Object.assign(v, o); for (let i = 0; i < s * 30; i++) flightState(S, v, { dt: 1 / 30, low }); };
  run({}); assert.equal(readout('heading', S, v, 0), 90); assert.ok(needle('speed', S, v, 'plane', 0)[0] < needle('speed', S, v, 'plane', 200)[0]);
  Object.assign(v, { thr: 1, steer: 1 }); for (let i = 0; i < 60; i++) { v.alt += 72 / 30; flightState(S, v, { dt: 1 / 30, low: 50 }); } assert.ok(S.climb > 6.5 && S.climb < 7.5, `climbing at 7.2 m/s: ${S.climb}`); assert.ok(S.ail > .95 && readout('thr', S, v, 0) === 100);
  assert.ok(needle('climb', S, v, 'plane', 0)[0] > -Math.PI / 2 + 1); const c = S.climb; v.alt += 3000; flightState(S, v, { dt: 1 / 30, low: 50 }); assert.ok(S.climb <= c + .01, 'a jump in height (put somewhere else) is no climb');
  assert.deepEqual(needle('alt', S, { alt: 25000 }, 'plane', 0).map(x => +(x / 2 / Math.PI).toFixed(3)), [2.5, .25], 'the altimeter at 2,500 m');
  assert.ok(controlPose('lever', 'ctl_lever', { ...S, thr: 1 }).turn[0][1] < controlPose('lever', 'ctl_lever', { ...S, thr: 0 }).turn[0][1]); assert.ok(controlPose('yoke', 'ctl_yoke_l', { ...S, ele: 1 }).move[0] < 0, 'pulled back to climb');
});

test('(v25.3) doors: the stair and the ladder reach the ground, and the way in goes through the door', () => {
  const low = (m, n, f) => Math.min(...triangles(m, q => q === n).flatMap(t => t.v.map(p => f(p))));
  const J = M.jet.close, d = J.parts.find(p => p.name === 'door_stair'), a = AIR.jet.door.open, foot = low(J, 'door_stair', p => d.origin[2] + (p[2] - d.origin[2]) * Math.cos(a) + (p[1] - d.origin[1]) * Math.sin(a)); assert.ok(foot > .2 && foot < 4, `the stair's foot at ${foot}`);
  const l = low(M.interceptor.close, 'ladder', p => p[2]); assert.ok(l > .5 && l < 2.5);
  for (const t of AIR_TYPES) { const D = AIR[t].door, p = M[t].close.parts.find(q => q.name === D.node); assert.ok(p && p.axis, t); assert.ok(AIR[t].way[0][2] === 0 && AIR[t].way.every(w => w[1] < 0), `${t}: from the ground on the left`); }
});

test('(v25.3) the outline a shadow is cast from is the aircraft\'s', () => {
  for (const t of AIR_TYPES) { const sp = specOf({ type: t }), pts = AIR[t].plan.flat(), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), b = M[t].close.box; for (const P of AIR[t].plan) for (let i = 0, s = 0; i < P.length; i++) { const [a, c, e] = [P[i], P[(i + 1) % P.length], P[(i + 2) % P.length]], k = Math.sign((c[0] - a[0]) * (e[1] - c[1]) - (c[1] - a[1]) * (e[0] - c[0])); if (k && s) assert.equal(k, s, `${t}: every piece is convex`); s = k || s; }
    assert.ok(Math.max(...xs) <= b[3] + 1 && Math.min(...xs) >= b[0] - 1 && Math.max(...ys) <= b[4] + 1.5, t); if (t !== 'heli') assert.ok(Math.max(...ys) > sp.width * .45, `${t}: to the wing tips`); }
});

test('aircraft: the pilot\'s head is under the roof, and the built-in drawing stays as the fallback', () => {
  for (const t of AIR_TYPES) { const s = AIR[t].seat, m = M[t].close, f = new Float32Array(m.verts), K = MODEL_STRIDE / 4, head = s.hipZ + (19.56 - 9.4) * .86 * 1.05;
    let over = Infinity; const x = s.x - .9, y = s.y;
    for (const p of m.parts.filter(p => p.name === 'body' || p.name.startsWith('door'))) for (const q of p.prims) for (let i = q.first; i < q.first + q.count; i += 3) { const [A, B, C] = [0, 1, 2].map(j => [0, 1, 2].map(k => f[m.idx[i + j] * K + k] + p.origin[k])), d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]); if (Math.abs(d) < 1e-9) continue;
      const a = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / d, b = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / d; if (a < 0 || b < 0 || a + b > 1) continue; const z = a * A[2] + b * B[2] + (1 - a - b) * C[2]; if (z > s.hipZ + 7) over = Math.min(over, z); }
    assert.ok(over - head >= .05, `${t}: ${(over - head).toFixed(2)} over the tallest pilot's head`); }
  assert.match(src, /if\(isAir\(v\.type\)&&drawAircraft\(v,night\)\)return;\n {2}if\(v\.type==='plane'\)\{drawPlane/);
});
