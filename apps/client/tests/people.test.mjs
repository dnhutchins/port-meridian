// People's models (v21.28): the files in public/models match their generator; the reader reads their skins;
// the skeleton puts every bone where the built-in drawing puts its joints; and a seated body is no taller than
// the figure the vehicles' roofs were checked against (cars.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readPerson, PERSON_STRIDE } from '../src/gltf.js';
import { BONES, BONE, SLOTS, pedPose, heroPose, boneJoints, boneMatrices, restJoints, VS } from '../src/people.js';
import { buildPerson, PERSON_FILES, FAR_FROM } from '../../../dev-tools/make-people.mjs';

const dir = new URL('../public/models/', import.meta.url);
const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const read = f => readPerson(ab(fs.readFileSync(new URL(f, dir))), { bones: BONES, slots: SLOTS });
const NPC_PARTS = ['base', 'legs', 'top', 'hoodie', 'coat', 'skirt', 'dress', 'hair_crop', 'hair_short', 'hair_long', 'hair_tied', 'hood_up', 'umbrella'];

test('the people files are what the generator writes, and people.json lists them', () => {
  const index = JSON.parse(fs.readFileSync(new URL('people.json', dir), 'utf8'));
  assert.deepEqual(Object.keys(index.people).sort(), [...PERSON_FILES].sort());
  for (const f of PERSON_FILES) {
    const e = index.people[f];
    assert.deepEqual(e, { file: f + '.glb', rig: f === 'player' ? 'hero' : 'ped', far: { file: f + '-far.glb', from: FAR_FROM } });
    assert.ok(fs.readFileSync(new URL(e.file, dir)).equals(buildPerson(f)), `${e.file} is out of date: run node dev-tools/make-people.mjs`);
    assert.ok(fs.readFileSync(new URL(e.far.file, dir)).equals(buildPerson(f, true)), `${e.far.file} is out of date: run node dev-tools/make-people.mjs`);
  }
});

test('the reader reads a person: every part the game draws, real bones, weights adding up to one', () => {
  for (const f of PERSON_FILES) for (const far of ['', '-far']) {
    const m = read(f + far + '.glb'), u8 = new Uint8Array(m.verts), i8 = new Int8Array(m.verts), n = m.verts.byteLength / PERSON_STRIDE;
    assert.deepEqual(Object.keys(m.parts), f === 'player' ? ['base', 'legs', 'top', 'hair_crop'] : NPC_PARTS, f + far);
    for (const p of Object.values(m.parts)) assert.ok(p.count > 0 && p.count % 3 === 0);
    for (let k = 0; k < n; k++) {
      const o = k * PERSON_STRIDE;
      assert.equal(u8[o + 24] + u8[o + 25] + u8[o + 26] + u8[o + 27], 255, `${f}${far}: vertex ${k}'s weights`);
      for (let q = 0; q < 4; q++) assert.ok(u8[o + 20 + q] < BONES.length);
      assert.ok(i8[o + 15] >= 0 && i8[o + 15] < SLOTS.length);
    }
    assert.equal(m.notes.length, 0, m.notes.join('; '));
  }
});

const apply = (M, i, q) => [0, 1, 2].map(r => M[i * 12 + r * 4] * q.x + M[i * 12 + r * 4 + 1] * q.y + M[i * 12 + r * 4 + 2] * q.z + M[i * 12 + r * 4 + 3]);
test('the bones take the rest skeleton to the pose\'s joints: hips, knees, feet, shoulders, elbows, hands, head', () => {
  const close = (a, b, msg) => assert.ok(Math.hypot(a[0] - b.x, a[1] - b.y, a[2] - b.z) < 1e-3, msg);
  // at rest, every bone is the identity
  for (const rig of ['ped', 'hero']) { const R = restJoints(rig), M = boneMatrices(R, R, 1, 1, 0, 0, 0); for (let i = 0; i < BONES.length; i++) for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) assert.ok(Math.abs(M[i * 12 + r * 4 + c] - (r === c ? 1 : 0)) < 1e-6); }
  const poses = [];
  for (let i = 0; i < 24; i++) {
    const p = { x: 120 + i * 7, y: -40 + i, a: i * .7, scale: .58 + (i % 6) * .1, build: .9 + (i % 4) * .08, speed: [0, 11, 26, 40, 58, 110][i % 6], phase: i * .9, panic: i % 7 === 0 ? 2 : 0, down: i % 9 === 4 ? 1 : 0, sit: i % 5 === 1 ? 1 : i % 5 === 2 ? .4 : 0, shin: .25, reach: .8, recline: i % 3 ? .2 : 0 };
    poses.push([p, false], [p, true]);
  }
  for (const [p, hero] of poses) for (const rig of ['ped', 'hero']) {
    const base = 3.5, P = hero ? heroPose(p, base) : pedPose(p, base), J = boneJoints(P, hero), R = restJoints(rig);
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
    const m = read(f + '.glb'), fv = new Float32Array(m.verts), u8 = new Uint8Array(m.verts), rig = f === 'player' ? 'hero' : 'ped';
    for (const recline of [0, .3]) {
      const p = { x: 0, y: 0, a: 0, scale: 1.05, build: 1.12, speed: 0, phase: 0, sit: 1, shin: .4, reach: 1.05, recline };
      const P = heroPose(p, 0), M = boneMatrices(restJoints(rig), boneJoints(P, true), P.sc, P.bw, 0, 0, 0);
      const H = P.Lu(.25, 0, 18.2 + P.hb), old = H.z + (.16 + 1.44) * P.sc;   // drawHero's hair over the skull
      let top = -Infinity;
      for (const part of ['base', f === 'player' ? 'hair_crop' : 'hair_short', ...(f === 'player' ? [] : ['hair_long', 'hair_tied', 'hair_crop'])]) {
        const q = m.parts[part];
        for (let t = q.first; t < q.first + q.count; t++) {
          const v = m.idx[t], o = v * PERSON_STRIDE / 4, pt = { x: fv[o], y: fv[o + 1], z: fv[o + 2] };
          let z = 0; for (let k = 0; k < 4; k++) z += u8[v * PERSON_STRIDE + 24 + k] / 255 * apply(M, u8[v * PERSON_STRIDE + 20 + k], pt)[2];
          top = Math.max(top, z);
        }
      }
      assert.ok(top <= old + .05, `${f}, recline ${recline}: the top of the head ${top.toFixed(2)} against ${old.toFixed(2)}`);
      assert.ok(top > old - .6 * VS * 2, `${f}: the head is about as tall as before (${top.toFixed(2)} against ${old.toFixed(2)})`);
    }
  }
});

test('the skinned program: the bones are placed before the projection, and the shadow pass has its own', () => {
  const src = fs.readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8');
  assert.match(src, /MDS = sceneProgram\(MODEL_VS, FS, \['MODEL', 'SKIN'\]\)/);
  assert.match(src, /skin: sceneProgram\(MODEL_VS, SHADOW_FS, \['SKIN', 'SHADOW'\]\)/);
  assert.match(src, /uniform vec4 uBones\[48\]; uniform vec3 uPal\[9\];/);
  assert.equal(48, BONES.length * 3);
  assert.equal(9, SLOTS.indexOf('own'));   // the shader's 'own' slot
  const game = fs.readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(game, /drawPeople|GLR\.person\(/);
  assert.match(fs.readFileSync(new URL('../src/gl-renderer.js', import.meta.url), 'utf8'), /drawPeople\(f, SP\.skin\)/);
});
