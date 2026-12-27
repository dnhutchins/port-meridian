// People's models (v21.28): the files in public/models match their generator; the reader reads their skins;
// the skeleton puts every bone where the built-in drawing puts its joints; and a seated body is no taller than
// the figure the vehicles' roofs were checked against (cars.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readPerson, PERSON_STRIDE } from '../src/gltf.js';
import { BONES, BONE, SLOTS, FIGS, pedPose, heroPose, boneJoints, boneMatrices, restJoints, VS } from '../src/people.js';
import os from 'node:os';
import path from 'node:path';
import { PERSON_FILES, CAST_FILES, ALL_FILES, makeAll, RIG, MID_FROM, FAR_FROM, levelsOf, madeFrom } from '../../../dev-tools/make-people.mjs';
import { surface, simplify, egg, limb, join } from '../../../dev-tools/figure.mjs';

const dir = new URL('../public/models/', import.meta.url);
const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const read = f => readPerson(ab(fs.readFileSync(new URL(f, dir))), { bones: BONES, slots: SLOTS });
const HEADS = ['head_1', 'head_2'], HAIR = ['hair_crop', 'hair_short', 'hair_long', 'hair_tied'];
const NPC_PARTS = ['base', ...HEADS, ...HAIR, 'hood_up', 'top', 'sleeve_short', 'sleeve_long', 'hoodie', 'coat', 'skirt', 'dress', 'legs', 'legs_bare', 'shoes', 'umbrella'];
const index = JSON.parse(fs.readFileSync(new URL('people.json', dir), 'utf8'));

test('people.json lists every body with its levels, made from the generator as it is now', () => {
  assert.deepEqual(Object.keys(index.people).sort(), [...PERSON_FILES].sort()); assert.deepEqual(Object.keys(index.cast).sort(), [...CAST_FILES].sort());
  for (const f of ALL_FILES) assert.deepEqual((index.people[f] || index.cast[f]), { file: f + '.glb', rig: RIG[f], ...(f === 'player' ? {} : { mid: { file: f + '-mid.glb', from: MID_FROM } }), far: { file: f + '-far.glb', from: FAR_FROM } });
  assert.equal(index.made, madeFrom(), 'the files are out of date: run node dev-tools/make-people.mjs');
});

test('the people files are what the generator writes', { skip: process.env.PM_QUICK && 'long' }, async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'people-'));
  try {
    await makeAll(out);
    for (const f of ALL_FILES) for (const l of levelsOf(f)) assert.ok(fs.readFileSync(new URL(f + l + '.glb', dir)).equals(fs.readFileSync(path.join(out, f + l + '.glb'))), `${f}${l}.glb is out of date: run node dev-tools/make-people.mjs`);
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});

test('the reader reads a person: every part the game draws, real bones, weights adding up to one', () => {
  for (const f of PERSON_FILES) for (const far of levelsOf(f)) {
    const m = read(f + far + '.glb'), u8 = new Uint8Array(m.verts), i8 = new Int8Array(m.verts), n = m.verts.byteLength / PERSON_STRIDE;
    assert.deepEqual(Object.keys(m.parts).sort(), [...(f === 'player' ? ['base', 'legs', 'top', 'hair_crop'] : NPC_PARTS)].sort(), f + far);
    for (const p of Object.values(m.parts)) assert.ok(p.count > 0 && p.count % 3 === 0);
    for (let k = 0; k < n; k++) {
      const o = k * PERSON_STRIDE;
      assert.equal(u8[o + 24] + u8[o + 25] + u8[o + 26] + u8[o + 27], 255, `${f}${far}: vertex ${k}'s weights`);
      for (let q = 0; q < 4; q++) assert.ok(u8[o + 20 + q] < BONES.length);
      assert.ok(i8[o + 15] >= 0 && i8[o + 15] < SLOTS.length); assert.ok(u8[o + 19] >= 247 && u8[o + 19] < 255 || (f !== 'player' && u8[o + 19] === 255), 'a finish');
    }
    assert.equal(m.notes.length, 0, m.notes.join('; '));
  }
});

const apply = (M, i, q) => [0, 1, 2].map(r => M[i * 12 + r * 4] * q.x + M[i * 12 + r * 4 + 1] * q.y + M[i * 12 + r * 4 + 2] * q.z + M[i * 12 + r * 4 + 3]);
test('the bones take the rest skeleton to the pose\'s joints: hips, knees, feet, shoulders, elbows, hands, head', () => {
  const close = (a, b, msg) => assert.ok(Math.hypot(a[0] - b.x, a[1] - b.y, a[2] - b.z) < 1e-3, msg);
  // at rest, every bone is the identity
  for (const rig of Object.keys(FIGS)) { const R = restJoints(rig), M = boneMatrices(R, R, 1, 1, 0, 0, 0); for (let i = 0; i < BONES.length; i++) for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) assert.ok(Math.abs(M[i * 12 + r * 4 + c] - (r === c ? 1 : 0)) < 1e-6); }
  const poses = [];
  for (let i = 0; i < 24; i++) {
    const p = { x: 120 + i * 7, y: -40 + i, a: i * .7, scale: .58 + (i % 6) * .1, build: .9 + (i % 4) * .08, speed: [0, 11, 26, 40, 58, 110][i % 6], phase: i * .9, panic: i % 7 === 0 ? 2 : 0, down: i % 9 === 4 ? 1 : 0, sit: i % 5 === 1 ? 1 : i % 5 === 2 ? .4 : 0, shin: .25, reach: .8, recline: i % 3 ? .2 : 0 };
    poses.push([p, false], [p, true]);
  }
  for (const [p, hero] of poses) for (const rig of Object.keys(FIGS)) {
    const base = 3.5, P = hero ? heroPose(p, base, FIGS[rig]) : pedPose(p, base, FIGS[rig]), J = boneJoints(P, hero), R = restJoints(rig);
    const M = boneMatrices(R, J, hero ? P.sc : p.scale, hero ? P.bw : p.build, p.x, p.y, base);
    const rel = q => ({ x: q.x - p.x, y: q.y - p.y, z: q.z - base });
    for (let i = 0; i < BONES.length; i++) {
      close(apply(M, i, R[i][0]), rel(J[i][0]), `${BONES[i]}: its start (${hero ? 'hero' : 'ped'} pose, ${rig} rig)`);
      close(apply(M, i, R[i][1]), rel(J[i][1]), `${BONES[i]}: its end (${hero ? 'hero' : 'ped'} pose, ${rig} rig)`);
    }
    // the joints are the built-in drawing's: a knee where drawPed/drawHero bends it, a hand where it draws it
    const L = P.L, g = P.legs[1], a = P.arms[0];
    close(apply(M, BONE.shin_r, R[BONE.shin_r][0]), rel(L(...g.knee)), 'the right knee');
    close(apply(M, BONE.hand_l, R[BONE.hand_l][0]), rel(P.Lu(...(hero ? a.wr : a.ha))), 'the left hand');
  }
});

test('a seated body is no taller than the figure the roofs are checked against', () => {
  // (cars.test.mjs checks every vehicle model's roof against drawHero's head, the largest build, reclined or not;
  // the model files must not stand above it)
  for (const f of PERSON_FILES) {
    const m = read(f + '.glb'), fv = new Float32Array(m.verts), u8 = new Uint8Array(m.verts), rig = RIG[f];
    for (const recline of [0, .3]) {
      const p = { x: 0, y: 0, a: 0, scale: 1.05, build: 1.12, speed: 0, phase: 0, sit: 1, shin: .4, reach: 1.05, recline };
      const P = heroPose(p, 0, FIGS[rig]), M = boneMatrices(restJoints(rig), boneJoints(P, true), P.sc, P.bw, 0, 0, 0);
      const H = P.Lu(.25, 0, 18.2 + P.hb), old = H.z + (.16 + 1.44) * P.sc;   // drawHero's hair over the skull
      let top = -Infinity;
      for (const part of f === 'player' ? ['base', 'hair_crop'] : [...HEADS, ...HAIR]) {
        const q = m.parts[part];
        for (let t = q.first; t < q.first + q.count; t++) {
          const v = m.idx[t], o = v * PERSON_STRIDE / 4, pt = { x: fv[o], y: fv[o + 1], z: fv[o + 2] };
          let z = 0; for (let k = 0; k < 4; k++) z += u8[v * PERSON_STRIDE + 24 + k] / 255 * apply(M, u8[v * PERSON_STRIDE + 20 + k], pt)[2];
          top = Math.max(top, z);
        }
      }
      assert.ok(top <= old + .05, `${f}, recline ${recline}: the top of the head ${top.toFixed(2)} against ${old.toFixed(2)}`);
      assert.ok(top > old - .6 * VS * 2.4, `${f}: the head is about as tall as before (${top.toFixed(2)} against ${old.toFixed(2)})`);
    }
  }
});

test('the skinned program: the bones are placed before the projection, and the shadow pass has its own', () => {
  const src = fs.readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
  assert.match(src, /MDS = sceneProgram\(MODEL_VS, FS, \['MODEL', 'SKIN'\]\)/);
  assert.match(src, /skin: sceneProgram\(MODEL_VS, SHADOW_FS, \['SKIN', 'SHADOW'\]\)/);
  assert.match(src, /uniform vec4 uBones\[63\]; uniform vec3 uPal\[9\];/);
  assert.equal(63, BONES.length * 3);
  assert.equal(9, SLOTS.indexOf('own'));   // the shader's 'own' slot
  const game = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(game, /drawPeople|GLR\.person\(/);
  assert.match(fs.readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8'), /drawPeople\(f, SP\.skin\)/);
});

test('(v25.8) the hips go with the legs: nothing under the hip joints hangs on the pelvis alone', () => {
  for (const f of ALL_FILES) for (const far of levelsOf(f)) for (const part of ['legs', 'legs_bare']) {
    const m = read(f + far + '.glb'); if (!m.parts[part]) continue; const fv = new Float32Array(m.verts), u8 = new Uint8Array(m.verts), hip = restJoints(RIG[f])[BONE.thigh_l][0].z, q = m.parts[part];
    let low = 0;
    for (let t = q.first; t < q.first + q.count; t++) {
      const v = m.idx[t], o = v * PERSON_STRIDE, z = fv[o / 4 + 2]; if (z > hip - 1) continue;
      let pel = 0; for (let k = 0; k < 4; k++) if (u8[o + 20 + k] === BONE.pelvis) pel += u8[o + 24 + k] / 255;
      low = Math.max(low, pel);
    }
    assert.ok(low < .62, `${f}${far}: a corner 10 cm under the hip joint follows the pelvis by ${low.toFixed(2)}`);
  }
});

test('(v25.8) the player: within the triangle limits, every surface has a finish', () => {
  const tri = m => Object.values(m.parts).reduce((a, p) => a + p.count / 3, 0), n = tri(read('player.glb')), far = tri(read('player-far.glb'));
  assert.ok(n > 10000 && n <= 15500, 'close: ' + n); assert.ok(far <= 950, 'far: ' + far);
  const u8 = new Uint8Array(read('player.glb').verts), seen = new Set(); for (let o = 19; o < u8.length; o += PERSON_STRIDE) seen.add(255 - u8[o]);
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('(v25.10) the cast: whole, within its triangles, nothing hanging on the pelvis alone, and named by the cartridges', () => {
  for (const f of CAST_FILES) for (const [l, most] of [['', 14500], ['-mid', 4700], ['-far', 1100]]) {
    const m = read(f + l + '.glb'), t = n => m.parts[n].count / 3, names = Object.keys(m.parts), heads = names.filter(n => HEADS.includes(n));
    assert.equal(m.notes.length, 0, m.notes.join('; '));
    assert.equal(heads.length, f.startsWith('officer') ? 2 : 1, f); for (const n of ['base', 'hair', 'shoes']) assert.ok(names.includes(n), `${f}${l}: ${n}`); assert.ok(names.includes('legs') || names.includes('legs_bare'));
    const worn = names.filter(n => !heads.includes(n)).reduce((s, n) => s + t(n), 0) + Math.max(...heads.map(t)); assert.ok(worn <= most, `${f}${l}: ${worn}`);
    const u8 = new Uint8Array(m.verts), n = m.verts.byteLength / PERSON_STRIDE; for (let k = 0; k < n; k++) { const o = k * PERSON_STRIDE; assert.equal(u8[o + 24] + u8[o + 25] + u8[o + 26] + u8[o + 27], 255, `${f}${l}: vertex ${k}'s weights`); }
  }
  const src = ['blackout/client.js', 'blackout/fight-sites.js', 'cops-n-robbers/index.js'].map(q => fs.readFileSync(new URL('../../../cartridges/' + q, import.meta.url), 'utf8')).join('\n'), named = new Set([...src.matchAll(/figure: '([\w-]+)'/g)].map(q => q[1]));
  assert.ok(named.delete('officer')); assert.deepEqual([...named].sort(), CAST_FILES.filter(f => f.startsWith('cast-')).sort());
});

test('(v25.9) passers-by: any outfit stays within its level\'s triangles', () => {
  for (const f of PERSON_FILES.filter(q => q !== 'player')) for (const [l, most] of [['', 12200], ['-mid', 3800], ['-far', 950]]) {
    const m = read(f + l + '.glb'), t = n => m.parts[n].count / 3, max = a => Math.max(...a.map(q => q.reduce((s, n) => s + t(n), 0)));
    const worn = t('base') + t('shoes') + max(HEADS.map(n => [n])) + max([...HAIR.map(n => [n]), ['hood_up', 'hair_crop']]) + max([['top', 'sleeve_long', 'legs'], ['top', 'sleeve_short', 'legs'], ['top', 'sleeve_long', 'skirt', 'legs_bare'], ['dress', 'sleeve_long', 'legs_bare'], ['hoodie', 'legs'], ['coat', 'legs']]);
    assert.ok(worn <= most, `${f}${l}: ${worn}`);
  }
});

test('(v25.9) in any stride a skirt or a dress covers the thighs in it', () => {
  // looking along the figure (x) through each corner of the leg: it lies between the cloth's front and its back (2 cm is
  // allowed: the cloth is thinned)
  for (const f of ['person-a', 'person-d']) {
    const m = read(f + '.glb'), fv = new Float32Array(m.verts), u8 = new Uint8Array(m.verts), R = restJoints('woman');
    for (const cloth of ['skirt', 'dress']) for (const phase of [0, .5, 1, 1.57, 2.2, 3.1, 4, 4.7]) {
      const p = { x: 0, y: 0, a: 0, scale: 1, build: 1, speed: 26, phase, panic: 0, down: 0 }, M = boneMatrices(R, boneJoints(pedPose(p, 0, FIGS.woman), false), 1, 1, 0, 0, 0);
      const at = v => { const o = v * PERSON_STRIDE, pt = { x: fv[o / 4], y: fv[o / 4 + 1], z: fv[o / 4 + 2] }, r = [0, 0, 0]; for (let k = 0; k < 4; k++) { const w = u8[o + 24 + k] / 255; if (w) apply(M, u8[o + 20 + k], pt).forEach((c, i) => { r[i] += w * c; }); } return r; };
      const q = m.parts[cloth], T = []; for (let t = q.first; t < q.first + q.count; t += 3) T.push([at(m.idx[t]), at(m.idx[t + 1]), at(m.idx[t + 2])]);
      const b = m.parts.legs_bare; let seen = 0;
      for (const v of new Set(m.idx.subarray(b.first, b.first + b.count))) {
        if (fv[v * PERSON_STRIDE / 4 + 2] < R[BONE.shin_l][0].z + 1.1) continue;   // (standing, it would be at the hem or under it)
        const L = at(v); let lo = Infinity, hi = -Infinity;
        for (const [A, B, C] of T) {
          const d = (B[1] - A[1]) * (C[2] - A[2]) - (C[1] - A[1]) * (B[2] - A[2]); if (Math.abs(d) < 1e-9) continue;
          const g = ((L[1] - A[1]) * (C[2] - A[2]) - (C[1] - A[1]) * (L[2] - A[2])) / d, h = ((B[1] - A[1]) * (L[2] - A[2]) - (L[1] - A[1]) * (B[2] - A[2])) / d; if (g < 0 || h < 0 || g + h > 1) continue;
          const x = A[0] + g * (B[0] - A[0]) + h * (C[0] - A[0]); lo = Math.min(lo, x); hi = Math.max(hi, x);
        }
        if (hi - lo < .3) continue;   // under the hem
        seen++; assert.ok(L[0] > lo - .2 && L[0] < hi + .2, `${f}'s ${cloth} at ${phase}: a leg at ${L.map(c => c.toFixed(2))} against ${lo.toFixed(2)}..${hi.toFixed(2)}`);
      }
      assert.ok(seen > 20, `${f}'s ${cloth} at ${phase}: ${seen} corners looked at`);
    }
  }
});

test('(v25.8) the figure builder: a joined form gives one closed surface that faces out, thinned or not', () => {
  const f = (a => (x, y, z) => join(a[0](x, y, z), a[1](x, y, z), .3))([egg([0, 0, 0], [1, .8, 1.2]), limb([0, 0, 0], [0, 2, .4], .4, .3)]);
  const M = surface(f, [-1.6, -1.4, -1.6], [1.6, 2.8, 1.6], .1);
  for (const { P, T } of [M, simplify(M, 400)]) {
    const E = new Map(); let vol = 0;   // (y is to the right, so the game's frame is mirrored: a surface facing out counts negative)
    for (let t = 0; t < T.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map(k => P.slice(T[t + k] * 3, T[t + k] * 3 + 3)); vol -= (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      for (let k = 0; k < 3; k++) { const e = T[t + k] + '>' + T[t + (k + 1) % 3]; E.set(e, (E.get(e) || 0) + 1); }
    }
    for (const [e, n] of E) { assert.equal(n, 1, 'an edge used twice the same way'); assert.ok(E.has(e.split('>').reverse().join('>')), 'an open edge'); }
    assert.ok(vol > 3.8 && vol < 5.6, 'volume ' + vol);   // (the egg alone: 4.0)
  }
  assert.ok(simplify(M, 400).T.length / 3 <= 400);
});
