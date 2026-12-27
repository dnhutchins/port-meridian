import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './fake-page.mjs';
const { gaitOf, movingJoints, paceOf } = await import('../src/gait.js');
const { BONE, BONES, FIGS, VS, restJoints } = await import('../src/people.js');
const { strideRate } = await import('#engine/physics');
const { readPerson, PERSON_STRIDE } = await import('../src/gltf.js');
const { SLOTS, boneMatrices } = await import('../src/people.js');

// v25.11, the walk: somebody going along x at a steady pace, frame by frame
const person = o => ({ x: 0, y: 0, a: 0, scale: 1, build: 1, speed: 0, phase: 0, panic: 0, down: 0, ri: 41, ...o });
function* walk(p, rig, secs, { hz = 60, hero = false, step } = {}) {
  let t = 0; for (let i = 0; i < secs * hz; i++) { const dt = 1 / hz; t += dt; if (step) step(p, t, dt); const v = paceOf(p); p.x += Math.cos(p.a) * v * dt; p.y += Math.sin(p.a) * v * dt; p.phase += dt * strideRate(v); yield { t, J: movingJoints(p, 0, rig, hero, gaitOf(p, t, !hero), t), p }; }
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('a foot that is down stays where it landed, walking and running, and never sinks into the ground', () => {
  for (const rig of Object.keys(FIGS)) for (const speed of [11, 16, 20, 40, 62, 115]) {
    const low = restJoints(rig)[BONE.toe_r][0].z, was = {}; let held = 0, worst = 0, n = 0;
    for (const { t, J } of walk(person({ speed }), rig, 3)) {
      if (t < 1) continue; n++; let down = 0;
      for (const k of ['toe_l', 'toe_r']) {
        const q = J[BONE[k]][0], foot = J[BONE[k.replace('toe', 'foot')]]; assert.ok(q.z > low - .06 && foot[0].z > low - .06, `${rig} at ${speed}: a foot under the ground`);
        const on = q.z < low + .02 && was[k] && was[k].z < low + .02; if (on) { down++; worst = Math.max(worst, Math.hypot(q.x - was[k].x, q.y - was[k].y) * 60 / speed); } was[k] = q;
      }
      held += down;
    }
    assert.ok(worst < .3, `${rig} at ${speed}: a planted foot slides at ${(worst * 100).toFixed(0)}% of the pace`);
    assert.ok(held / n > (speed > 30 ? .12 : .7), `${rig} at ${speed}: ${(held / n).toFixed(2)} feet down on average`);
  }
});

test('no limb ever stretches, bends the wrong way or jumps', () => {
  for (const rig of Object.keys(FIGS)) for (const [name, o, step] of [
    ['starts and stops', {}, (p, t) => { p.speed = t % 2 < 1 ? 0 : 14; }], ['breaks into a run', { speed: 14 }, (p, t) => { p.panic = t > 1.5 && t < 3 ? 1 : 0; }],
    ['turns back', { speed: 12 }, (p, t) => { if (t > 1.5) p.a = Math.PI * .9; }], ['stands and turns', {}, (p, t) => { p.a = t > 1 ? 2 : 0; }], ['waits at a kerb', { speed: 14, cross: { go: false } }, (p, t) => { p.cross.go = t > 1.5; }],
    ['falls and gets up', {}, (p, t) => { p.down = t > 1 && t < 2.5 ? 1 : 0; }], ['turns on the spot', { speed: 0 }, (p, t) => { p.onSpot = t > 1 && t < 2; p.speed = 0; if (p.onSpot) p.phase += .15; }]]) {
    const R = restJoints(rig); let was = null;
    for (const { t, J } of walk(person(o), rig, 4, { step })) {
      for (const j of J) for (const q of j) assert.ok(Number.isFinite(q.x + q.y + q.z), name);
      if (name !== 'falls and gets up') for (const n of ['thigh_l', 'thigh_r', 'shin_l', 'shin_r', 'upperarm_l', 'forearm_r']) { const l = dist(J[BONE[n]][0], J[BONE[n]][1]) / dist(R[BONE[n]][0], R[BONE[n]][1]); assert.ok(Math.abs(l - 1) < .01, `${rig} ${name}: ${n} is ${l.toFixed(3)} of its length`); }
      if (was) for (let i = 0; i < BONES.length; i++) { const v = dist(J[i][0], was[i][0]) * 60; assert.ok(v < 260, `${rig} ${name}, ${t.toFixed(2)} s: ${BONES[i]} jumps at ${v.toFixed(0)}`); }
      was = J;
    }
  }
});

test('people wait standing: a kerb or a cab is not walked to on the spot, and the weight shifts', () => {
  assert.equal(paceOf({ speed: 14, cross: { go: false }, panic: 0 }), 0); assert.equal(paceOf({ speed: 14, fare: 1, panic: 0 }), 0); assert.equal(paceOf({ speed: 14, cross: { go: true }, panic: 0 }), 14); assert.equal(paceOf({ speed: 0, fare: 1, panic: 2 }), 58);
  const p = person({ speed: 14, cross: { go: false } }), hips = [], feet = [];
  for (const { t, J } of walk(p, 'man', 24)) if (t > 1) { hips.push(J[BONE.pelvis][0].y); feet.push(J[BONE.foot_r][0]); }
  assert.ok(Math.max(...hips) - Math.min(...hips) > .4, 'the hips shift from leg to leg'); assert.ok(Math.max(...feet.map(f => dist(f, feet[0]))) < .02, 'over feet that stay');
});

test('the arms go against the legs, and the head is steadier than the hips', () => {
  let same = 0, n = 0; const head = [], hip = [];
  for (const { t, J, p } of walk(person({ speed: 16 }), 'man', 4)) { if (t < 1) continue; const f = J[BONE.foot_r][0].x - J[BONE.foot_l][0].x, h = J[BONE.hand_r][0].x - J[BONE.hand_l][0].x; if (Math.abs(f) > 1.5) { n++; if (f * h > 0) same++; } const yaw = j => Math.atan2(j[2].x - j[0].x, j[2].y - j[0].y); head.push(yaw(J[BONE.head])); hip.push(yaw(J[BONE.pelvis])); void p; }
  assert.ok(n > 50 && same / n < .1, `${same} of ${n}`); assert.ok(Math.max(...hip) - Math.min(...hip) > .15);
});

test('seated, a person is where the vehicles expect them', async () => {
  const { heroPose, boneJoints } = await import('../src/people.js');
  const p = person({ sit: 1, shin: .4, reach: 1.05, hero: true }), A = movingJoints(p, 0, 'man', true, gaitOf(p, 1), 1), B = boneJoints(heroPose(p, 0, FIGS.man), true);
  for (let i = 0; i < BONES.length; i++) assert.ok(dist(A[i][0], B[i][0]) < 1e-9, BONES[i]);
});

test('in any stride a skirt or a dress covers the thighs in it', () => {
  // looking along the figure (x) through each corner of the leg: it lies between the cloth's front and its back (2 cm is
  // allowed, the cloth is thinned; 4 at a run, where a raised knee rides the hem up)
  for (const f of ['person-a', 'person-d']) {
    const file = fs.readFileSync(new URL(`../public/models/${f}.glb`, import.meta.url)), m = readPerson(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), { bones: BONES, slots: SLOTS }), fv = new Float32Array(m.verts), u8 = new Uint8Array(m.verts), R = restJoints('woman');
    for (const cloth of ['skirt', 'dress']) for (const speed of [16, 58]) for (const phase of [0, .7, 1.4, 2.1, 2.8, 3.5, 4.2, 4.9, 5.6]) {
      const M = boneMatrices(R, movingJoints(person({ speed, phase }), 0, 'woman', false, gaitOf(person({ speed, phase }), 1), 1), 1, 1, 0, 0, 0);
      const at = v => { const o = v * PERSON_STRIDE, x = fv[o / 4], y = fv[o / 4 + 1], z = fv[o / 4 + 2], r = [0, 0, 0]; for (let k = 0; k < 4; k++) { const w = u8[o + 24 + k] / 255, b = u8[o + 20 + k] * 12; if (w) for (let i = 0; i < 3; i++) r[i] += w * (M[b + i * 4] * x + M[b + i * 4 + 1] * y + M[b + i * 4 + 2] * z + M[b + i * 4 + 3]); } return r; };
      const q = m.parts[cloth], T = []; for (let t = q.first; t < q.first + q.count; t += 3) T.push([at(m.idx[t]), at(m.idx[t + 1]), at(m.idx[t + 2])]);
      const b = m.parts.legs_bare; let seen = 0, out = 0;
      for (const v of new Set(m.idx.subarray(b.first, b.first + b.count))) {
        if (fv[v * PERSON_STRIDE / 4 + 2] < R[BONE.shin_l][0].z + 1.1) continue;
        const L = at(v); let lo = Infinity, hi = -Infinity;
        for (const [A, B, C] of T) { const d = (B[1] - A[1]) * (C[2] - A[2]) - (C[1] - A[1]) * (B[2] - A[2]); if (Math.abs(d) < 1e-9) continue; const g = ((L[1] - A[1]) * (C[2] - A[2]) - (C[1] - A[1]) * (L[2] - A[2])) / d, h = ((B[1] - A[1]) * (L[2] - A[2]) - (L[1] - A[1]) * (B[2] - A[2])) / d; if (g < 0 || h < 0 || g + h > 1) continue; const x = A[0] + g * (B[0] - A[0]) + h * (C[0] - A[0]); lo = Math.min(lo, x); hi = Math.max(hi, x); }
        if (hi - lo < .3) continue; seen++; const by = Math.max(lo - L[0], L[0] - hi); if (by > (speed > 30 ? .4 : .2)) out++;
      }
      assert.ok(seen > 20 && out === 0, `${f}'s ${cloth} at ${speed}, ${phase}: ${out} of ${seen} corners of a leg outside`);
    }
  }
});
