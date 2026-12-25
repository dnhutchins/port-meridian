// The insides of the road vehicles (v24.7, dev-tools/cabin.mjs): each its own file, fitted to where its driver sits.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readModel, MODEL_STRIDE } from '../src/gltf.js';
import { PROFILES, BODIES, cabinSpots } from '../src/vehicle-shapes.js';
import { specOf } from '../../../packages/engine/src/world.js';

const dir = new URL('../public/models/', import.meta.url), index = JSON.parse(fs.readFileSync(new URL('index.json', dir), 'utf8')).vehicles;
// (v24.8) every body, by its files' name: [name, type, its files, open: it has no roof] (the aircraft have no such files)
const ALL = Object.entries(index).filter(([, e]) => e.inside).flatMap(([type, e]) => [[type, type, e, false], ...e.bodies.map(b => [`${type}-${b.body}`, type, b, !!b.open])]), OWN = ALL.filter(([name, , e]) => e.inside.file === name + '-cabin.glb');
const load = f => { const b = fs.readFileSync(new URL(f, dir)); return readModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const triangles = m => { const v = new Float32Array(m.verts), S = MODEL_STRIDE / 4, T = []; for (const p of m.parts) for (const q of p.prims) for (let t = q.first; t < q.first + q.count; t += 3) T.push({ part: p.name, mat: q.material, v: [0, 1, 2].map(k => [0, 1, 2].map(j => v[m.idx[t + k] * S + j] + p.origin[j])) }); return T; };
const spots = type => { const s = specOf({ type }); return cabinSpots(type, PROFILES[type], s.length, s.width); };

test('each has a furnished cabin and a plain one, within their triangles; the plain one is two or three draws', () => {
  for (const [name, type, e] of OWN) {
    const near = load(e.inside.file), far = load(e.inside.far);
    assert.deepEqual([...near.notes, ...far.notes], []);
    assert.ok(near.triangles < 14000 && far.triangles < 3300, `${name}: ${near.triangles}, ${far.triangles}`);
    assert.equal(far.parts.length, 1); assert.ok(far.parts[0].draws.length <= 3, `${type}: ${far.parts[0].draws.length} draws`);
    const kinds = new Set(near.parts.flatMap(p => p.prims.map(q => q.kind))); for (const k of ['cloth', 'gauge', 'plain']) assert.ok(kinds.has(k), `${type} has no ${k}`);
    assert.ok(!kinds.has('glass') && !kinds.has('paint'), `${type}: glass and paint belong to the body`);
  }
});

test('what moves turns about the right place: the wheel where the driver\'s hands are, the panel on the door\'s hinge', () => {
  for (const [name, type, e] of ALL) {
    const c = spots(type), m = load(e.inside.file), body = load(e.file), at = (M, n) => M.parts.find(p => p.name === n)?.origin.map(v => +v.toFixed(2));
    assert.deepEqual(at(m, 'wheel_steering'), [c.wheelX, c.drvY, c.wheelZ].map(v => +v.toFixed(2)), type);
    if (c.door) assert.deepEqual(at(m, 'door_card'), at(body, 'door_driver'), type);
    for (const n of ['wheel_speed', 'wheel_revs']) { const o = at(m, n); assert.ok(o, `${type} has no ${n}`); assert.ok(o[0] > c.wheelX && Math.abs(o[1] - c.drvY) < 2.5 && o[2] > c.wheelZ - .5, `${type}: ${n} is before the driver, over the wheel's hub (${o})`); }
  }
});

test('the driver fits: the cushion is under the hip, nothing stands where the body and the head are', () => {
  for (const [name, type, e] of OWN) {
    const c = spots(type), T = triangles(load(e.inside.file)), over = (x, y, mat) => { let z = -1; for (const t of T) { if (t.mat !== mat) continue; const [a, b, d] = t.v, k = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]); if (Math.abs(k) < 1e-6) continue; const u = ((x - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (y - a[1])) / k, w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / k; if (u >= 0 && w >= 0 && u + w <= 1) z = Math.max(z, a[2] + u * (b[2] - a[2]) + w * (d[2] - a[2])); } return z; };
    const z = over(c.hipX + .8, c.drvY, 'cloth'); assert.ok(z > c.seatZ - .3 && z < c.hipZ, `${type}: the cushion is at ${z.toFixed(2)}, the hip at ${c.hipZ}`);
    // from the chest to the eyes, and forward to the wheel's hub, the way is clear
    const X = c.hipX - c.recline * 5; for (const t of T) for (const p of t.v) assert.ok(!(p[0] > X - .8 && p[0] < X + 2.2 && Math.abs(p[1] - c.drvY) < 1 && p[2] > c.hipZ + 1.2 && p[2] < c.hipZ + 8), `${type}: ${t.part}/${t.mat} at ${p.map(v => v.toFixed(1))} is where the driver is`);
  }
});

// A point inside is shut in by the body, whichever way you look from it; one that has come out through a panel sees open
// sky over half of what is round it.
const DIRS = Array.from({ length: 40 }, (_, i) => { const z = 1 - 2 * (i + .5) / 40, a = i * 2.399963, r = Math.sqrt(1 - z * z); return [Math.cos(a) * r, Math.sin(a) * r, z]; });
function shut(body) {
  const C = 1.5, grid = new Map(), K = (i, j, k) => (i + 200) * 160000 + (j + 200) * 400 + k + 200;
  for (const t of body) { if (t.part.startsWith('wheel')) continue; const [a, b, c] = t.v; t.e = b.map((x, i) => x - a[i]); t.f = c.map((x, i) => x - a[i]); const lo = [0, 1, 2].map(j => Math.floor(Math.min(a[j], b[j], c[j]) / C)), hi = [0, 1, 2].map(j => Math.floor(Math.max(a[j], b[j], c[j]) / C)); for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) { const h = K(i, j, k); let g = grid.get(h); if (!g) grid.set(h, g = []); g.push(t); } }
  return (p, d) => { let last = null; for (let s = 0; s < 70; s += .6) { const h = K(...[0, 1, 2].map(i => Math.floor((p[i] + d[i] * s) / C))); if (h === last) continue; last = h; for (const { e, f, v } of grid.get(h) || []) {
    const px = d[1] * f[2] - d[2] * f[1], py = d[2] * f[0] - d[0] * f[2], pz = d[0] * f[1] - d[1] * f[0], det = e[0] * px + e[1] * py + e[2] * pz; if (Math.abs(det) < 1e-9) continue;
    const x = p[0] - v[0][0], y = p[1] - v[0][1], z = p[2] - v[0][2], u = (x * px + y * py + z * pz) / det; if (u < -.001 || u > 1.001) continue;
    const qx = y * e[2] - z * e[1], qy = z * e[0] - x * e[2], qz = x * e[1] - y * e[0], w = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (w < -.001 || u + w > 1.001) continue; if ((f[0] * qx + f[1] * qy + f[2] * qz) / det > -.03) return true; } } return false; };
}
test('nothing inside comes out through the body', () => {
  for (const [, , e, open] of ALL) {   // (every body, with the interior it has; a roadster is open above, so there only the ways down count)
    const hit = shut(triangles(load(e.file))), ways = open ? DIRS.filter(d => d[2] < 0) : DIRS;
    for (const file of [e.inside.file, e.inside.far]) { const seen = new Set(), out = [];
      for (const t of triangles(load(file))) for (const p of t.v) { const key = p.map(v => v.toFixed(1)).join(); if (seen.has(key)) continue; seen.add(key); let n = 0; for (const d of ways) if (!hit(p, d)) n++; if (n > ways.length * .53) out.push(`${t.part}/${t.mat} ${key}`); }
      assert.deepEqual(out.slice(0, 8), [], `${file} in ${e.file}: ${out.length} places`); }
  }
  assert.ok(Object.values(BODIES).flat().filter(b => b.open).length === 1);
});

test('the game draws it: from the seat in first person, with the camera fixed, no tinted glass and no painted cockpit', () => {
  const src = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8'), gl = fs.readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
  assert.match(src, /const inCab=v=>cameraMode==='first'/);
  assert.match(src, /if\(inCab\(currentVehicle\)\)return;/); assert.match(src, /if\(pr\.kind==='glass'&&clear\)continue;/); assert.match(src, /if\(!sceneCam&&inCab\(viewVeh\(\)\)\)\{camera\.x=pose\.x/);
  assert.match(src, /else if\(close\)\{ {3}\/\/ \(before its file is in/);   // the built-in cabin stays as the fallback
  assert.match(gl, /gl\.depthRange\(0, near \? \.001 : 1\)/); assert.match(gl, /if \(near\) \{ gl\.uniform1f\(P\.U\.uNear, 0\); gl\.depthRange\(0, 1\); \}/);   // and the range is put back
});
