// Generates the people's model files (binary glTF 2.0 with a skin) (v21.28):
//   node dev-tools/make-people.mjs            writes apps/client/public/models/person-*.glb, player*.glb and people.json
// Two bodies (a: narrower shoulders, fuller hips; b: broader shoulders, straighter) and the player's own figure
// (the open jacket over a tee, jeans and boots of v17.5), each with a far file (FAR_FROM metres on: no face,
// no fingers, fewer sides). See docs/RENDERER-DESIGN.md, step 8.
//
// Conventions the game reads (apps/client/src/gltf.js readPerson, game.js drawPersonModel):
//   skin       one skin; its joints are named as people.js BONES. Vertices are in the rig's rest pose
//              (people.js restJoints: standing, facing +x, arms down), which the game poses bone by bone.
//   nodes      a person is drawn from several nodes: "base" (neck, head, face, hands), "legs" (hips, legs,
//              shoes), one upper garment ("top", "hoodie", "coat"), at most one lower one ("skirt", "dress"),
//              one of "hair_crop", "hair_short", "hair_long", "hair_tied" or "hood_up", and "umbrella" in the
//              rain. The player's file has "base", "legs", "top" and "hair_crop".
//   materials  "slot_<name>" (people.js SLOTS): the vertex colour is multiplied by the person's colour for that
//              slot (skin, hair, top, sleeve, bottom, legs, shoe, coat, accent); "slot_own" keeps the vertex
//              colour (eyes, buttons, soles; the player's tee, jeans and boots).
// Built in the game's frame (x forward, y to the side, z up, 1 unit = 0.1 m), written in glTF's (metres, Y up,
// front +Z).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BONES, BONE, SLOTS, restJoints } from '../apps/client/src/people.js';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/client/public/models');
export const FAR_FROM = 36;   // metres: where the far file takes over (where the built-in drawing drops to its simpler figure; a person is then about 60 px tall at 1600×900)
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const v3 = q => [q.x, q.y, q.z];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sstep = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const W1 = b => [[BONE[b], 1]];
const W2 = (a, b, t) => t <= 0 ? W1(a) : t >= 1 ? W1(b) : [[BONE[a], 1 - t], [BONE[b], t]];

// A node: triangles per slot, each corner with its normal, colour (a multiplier) and up to four bone weights.
class Part {
  constructor(name) { this.name = name; this.prims = new Map(); }
  prim(slot) { if (!SLOTS.includes(slot)) throw new Error('no slot ' + slot); let p = this.prims.get(slot); if (!p) this.prims.set(slot, p = { pos: [], nrm: [], col: [], jw: [] }); return p; }
  tri(slot, P, N, C, Wt) {
    const p = this.prim(slot);
    for (let j = 0; j < 3; j++) {
      p.pos.push(...P[j]); p.nrm.push(...norm(N[j])); p.col.push(...C[j]);
      const w = [...Wt[j]].sort((a, b) => b[1] - a[1]).slice(0, 4), s = w.reduce((a, q) => a + q[1], 0) || 1;
      for (let k = 0; k < 4; k++) p.jw.push(w[k] ? w[k][0] : 0, w[k] ? w[k][1] / s : 0);
    }
  }
  quad(slot, a, b, c, d) { this.tri(slot, [a.p, b.p, c.p], [a.n, b.n, c.n], [a.c, b.c, c.c], [a.w, b.w, c.w]); this.tri(slot, [a.p, c.p, d.p], [a.n, c.n, d.n], [a.c, c.c, d.c], [a.w, c.w, d.w]); }
  triV(slot, a, b, c) { this.tri(slot, [a.p, b.p, c.p], [a.n, b.n, c.n], [a.c, b.c, c.c], [a.w, b.w, c.w]); }
  get triangles() { let n = 0; for (const p of this.prims.values()) n += p.pos.length / 9; return n; }
}
const grey = k => [k, k, k];

// A tube through rings. A ring: c (centre), d (the tube's direction there), s (sideways), w and h (half sizes
// along s and along u = d × s), and w (weights) — a list, or a function of the corner's place and angle. look(j, t)
// gives a segment's slot and colour: { slot, k } (k a number or an [r, g, b] multiplier); j is the segment, t the
// angle (0 at +s, π/2 at +u). cap0, cap1: close the ends with a pole this far out along the axis.
function tube(part, rings, n, look, { cap0 = 0, cap1 = 0, t0 = 0, t1 = Math.PI * 2, open = false } = {}) {
  const corner = (R, t) => {
    const u = cross(R.d, R.s), cs = Math.cos(t), sn = Math.sin(t);
    const p = [R.c[0] + R.s[0] * cs * R.w + u[0] * sn * R.h, R.c[1] + R.s[1] * cs * R.w + u[1] * sn * R.h, R.c[2] + R.s[2] * cs * R.w + u[2] * sn * R.h];
    const nn = [R.s[0] * cs / R.w + u[0] * sn / R.h, R.s[1] * cs / R.w + u[1] * sn / R.h, R.s[2] * cs / R.w + u[2] * sn / R.h];
    return { p, n: nn, w: typeof R.wt === 'function' ? R.wt(p, t) : R.wt };
  };
  const K = k => Array.isArray(k) ? k : grey(k ?? 1);
  const steps = open ? n : n;
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < steps; i++) {
      const ta = t0 + (t1 - t0) * i / n, tb = t0 + (t1 - t0) * (i + 1) / n, L = look(j, (ta + tb) / 2), c = K(L.k);
      const A = corner(rings[j], ta), B = corner(rings[j], tb), C = corner(rings[j + 1], tb), D = corner(rings[j + 1], ta);
      for (const q of [A, B, C, D]) q.c = c;
      part.quad(L.slot, A, B, C, D);
    }
  }
  for (const [R, cap, j, sgn] of [[rings[0], cap0, 0, -1], [rings[rings.length - 1], cap1, rings.length - 2, 1]]) {
    if (!cap) continue;
    const pole = { p: [R.c[0] + R.d[0] * cap * sgn, R.c[1] + R.d[1] * cap * sgn, R.c[2] + R.d[2] * cap * sgn], n: R.d.map(v => v * sgn), w: typeof R.wt === 'function' ? R.wt(R.c, 0) : R.wt };
    for (let i = 0; i < n; i++) {
      const ta = t0 + (t1 - t0) * i / n, tb = t0 + (t1 - t0) * (i + 1) / n, L = look(j, (ta + tb) / 2), c = K(L.k);
      const A = corner(R, ta), B = corner(R, tb); A.c = B.c = pole.c = c;
      // the rim's normals lean toward the pole, so a cap reads as rounded
      const bend = q => ({ ...q, n: norm(lerp3(norm(q.n), pole.n, .45)) });
      part.triV(L.slot, bend(A), bend(B), pole);
    }
  }
}
// An ellipsoid (or a band of one): C centre, f, r, u its axes, rx, ry, rz half sizes; latitudes la0..la1, longitudes
// lo0..lo1 (0 is +f, π/2 is +r). wt: weights (a list or a function of the place); slot, k as tube's.
function ellip(part, slot, C, F, rx, ry, rz, nu, nv, wt, k = 1, la0 = -Math.PI / 2, la1 = Math.PI / 2, lo0 = 0, lo1 = Math.PI * 2) {
  const { f, r, u } = F, c = Array.isArray(k) ? k : grey(k);
  const P = (la, lo) => {
    const cl = Math.cos(la), x = cl * Math.cos(lo), y = cl * Math.sin(lo), z = Math.sin(la);
    const p = [0, 1, 2].map(q => C[q] + f[q] * x * rx + r[q] * y * ry + u[q] * z * rz);
    return { p, n: [0, 1, 2].map(q => f[q] * x / rx + r[q] * y / ry + u[q] * z / rz), c, w: typeof wt === 'function' ? wt(p) : wt };
  };
  for (let j = 0; j < nv; j++) {
    const a0 = la0 + (la1 - la0) * j / nv, a1 = la0 + (la1 - la0) * (j + 1) / nv;
    for (let i = 0; i < nu; i++) {
      const b0 = lo0 + (lo1 - lo0) * i / nu, b1 = lo0 + (lo1 - lo0) * (i + 1) / nu;
      const A = P(a0, b0), B = P(a0, b1), Cc = P(a1, b1), D = P(a1, b0);
      if (j === nv - 1 && la1 >= Math.PI / 2 - 1e-6) part.triV(slot, A, B, Cc);
      else if (j === 0 && la0 <= -Math.PI / 2 + 1e-6) part.triV(slot, A, Cc, D);
      else part.quad(slot, A, B, Cc, D);
    }
  }
}
const FR = { f: [1, 0, 0], r: [0, 1, 0], u: [0, 0, 1] };

// ---- the rig's measures ---------------------------------------------------------------------------
function measures(rig) {
  const J = restJoints(rig), at = n => J[BONE[n]];
  const hipL = v3(at('thigh_l')[0]), hipR = v3(at('thigh_r')[0]), shL = v3(at('upperarm_l')[0]), shR = v3(at('upperarm_r')[0]);
  const head = v3(at('head')[0]), neck0 = v3(at('neck')[0]), neck1 = v3(at('neck')[1]);
  return { J, at, zHip: hipL[2], zSh: shL[2], yHip: Math.abs(hipL[1]), ySh: Math.abs(shL[1]), hipL, hipR, shL, shR, head, neck0, neck1, zKnee: at('thigh_l')[1].z, zAnk: at('shin_l')[1].z };
}

// the torso: rings by height (f: 0 at the hips' joint, 1 at the shoulders'), half width, half depth, forward offset
const TORSO = {
  a: [[-.3, 1.55, 1.02, 0], [-.12, 1.72, 1.08, 0], [.12, 1.6, 1.0, 0], [.3, 1.36, .92, .02], [.48, 1.4, .98, .06], [.62, 1.56, 1.18, .16], [.76, 1.68, 1.14, .14], [.9, 1.8, 1.0, .06], [1.0, 1.72, .9, .02], [1.07, 1.36, .78, 0], [1.13, .86, .62, 0], [1.18, .56, .5, 0]],
  b: [[-.3, 1.5, .98, 0], [-.12, 1.66, 1.04, 0], [.12, 1.6, 1.0, 0], [.3, 1.58, .98, .02], [.48, 1.66, 1.02, .05], [.62, 1.84, 1.12, .1], [.76, 1.98, 1.14, .1], [.9, 2.1, 1.04, .05], [1.0, 1.98, .94, .02], [1.07, 1.56, .8, 0], [1.13, .92, .63, 0], [1.18, .58, .52, 0]],
};
const torsoWt = (m) => (p) => { const f = (p[2] - m.zHip) / (m.zSh - m.zHip); return f > 1.02 ? W2('chest', 'neck', (f - 1.02) / .2) : W2('pelvis', 'chest', (f - .05) / .3); };
// a garment's torso: grow (extra half size), from (lowest f), rings of TORSO
const FAR_ROWS = new Set([-.3, -.12, .12, .48, .76, 1.0, 1.13, 1.18]);
function torsoRings(m, body, grow = 0, from = -.12, scaleTop = 1, far = false) {
  const out = [];
  for (const [f, w, h, x] of TORSO[body]) {
    if (f < from - 1e-6 || (far && !FAR_ROWS.has(f))) continue;
    const z = m.zHip + f * (m.zSh - m.zHip), top = f > 1;
    out.push({ c: [x, 0, z], d: [0, 0, 1], s: [0, 1, 0], w: (w + grow) * (top ? scaleTop : 1), h: h + grow, wt: torsoWt(m) });
  }
  return out;
}
// a limb along a chain of bones: pts = [[place, w, h, weights], ...] in order; side vector sd
function limb(part, pts, sd, n, look, opts, keep = null) {
  if (keep) { const lk = look; pts = keep.filter(i => i < pts.length).map(i => pts[i]); const K = keep; look = (j, t) => lk(K[j], t); }
  const rings = pts.map((q, i) => {
    const a = pts[Math.max(0, i - 1)][0], b = pts[Math.min(pts.length - 1, i + 1)][0];
    return { c: q[0], d: norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), s: sd, w: q[1], h: q[2], wt: q[3] };
  });
  // keep each ring's side square to its direction
  for (const R of rings) { const k = R.s[0] * R.d[0] + R.s[1] * R.d[1] + R.s[2] * R.d[2]; R.s = norm([R.s[0] - k * R.d[0], R.s[1] - k * R.d[1], R.s[2] - k * R.d[2]]); }
  tube(part, rings, n, look, opts);
}

// ---- the parts ------------------------------------------------------------------------------------
const OWN = { eye: hex('#efece6'), iris: hex('#3b2c22'), sole: hex('#2a2522'), button: hex('#2a2a2c'), lace: hex('#e8e4da'), shaft: hex('#26282b'), tee: hex('#ebe8e1'), jeans: hex('#2e4062'), jeansDark: hex('#253552'), boot: hex('#7d5634'), belt: hex('#3a2a1e'), buckle: hex('#b9b3a4') };
const LIPS = [.88, .68, .66];

// arms: one sleeve style. sleeve: 'short' (the top's colour to mid upper arm, then the 'sleeve' slot), 'long'
// (all 'top' with a cuff), or a slot name (the whole arm in it: a coat's)
function arms(part, m, D, { grow = 0, slot = 'top', cuff = false } = {}) {
  for (const k of ['l', 'r']) {
    const U = m.at('upperarm_' + k), F = m.at('forearm_' + k), sh = v3(U[0]), el = v3(U[1]), wr = v3(F[1]), sgn = k === 'l' ? -1 : 1;
    const sd = norm([0, 1, 0]), top = [sh[0], sh[1] - sgn * .2, sh[2] + .05];
    const mid = lerp3(sh, el, .45);
    // the shoulder: a rounded cap over the joint, half on the chest
    ellip(part, slot === 'short' ? 'top' : slot, [sh[0], sh[1] - sgn * .08, sh[2] + .02], FR, .6 + grow, .62 + grow, .56 + grow, D.near ? 10 : 6, D.near ? 6 : 3, [[BONE.chest, .4], [BONE['upperarm_' + k], .6]], cuff ? 1 : 1);
    const pts = [
      [lerp3(sh, top, .1), .56 + grow, .54 + grow, [[BONE.chest, .3], [BONE['upperarm_' + k], .7]]],
      [lerp3(sh, top, .05), .58 + grow, .56 + grow, [[BONE.chest, .2], [BONE['upperarm_' + k], .8]]],
      [sh, .6 + grow, .57 + grow, W1('upperarm_' + k)],
      [mid, .54 + grow, .52 + grow, W1('upperarm_' + k)],
      [lerp3(sh, el, .85), .46 + grow, .46 + grow, W1('upperarm_' + k)],
      [el, .44 + grow, .43 + grow, W2('upperarm_' + k, 'forearm_' + k, .5)],
      [lerp3(el, wr, .18), .45 + grow, .42 + grow, W1('forearm_' + k)],
      [lerp3(el, wr, .55), .39 + grow, .36 + grow, W1('forearm_' + k)],
      [cuff ? lerp3(el, wr, .93) : wr, (cuff ? .4 : .31) + grow, (cuff ? .38 : .28) + grow, cuff ? W1('forearm_' + k) : W2('forearm_' + k, 'hand_' + k, .2)],
    ];
    if (cuff) pts.push([lerp3(el, wr, 1.02), .35 + grow, .33 + grow, W2('forearm_' + k, 'hand_' + k, .3)]);
    const look = j => slot === 'short' ? (j < 3 ? { slot: 'top' } : { slot: 'sleeve' }) : { slot, k: cuff && j >= pts.length - 2 ? .82 : 1 };
    limb(part, pts, sd, D.n, look, { cap0: .02 }, D.near ? null : [0, 2, 3, 5, 7, 8, 9]);
  }
}
// hands: a mitten and a thumb (near); a plain lump (far)
function hands(part, m, D) {
  for (const k of ['l', 'r']) {
    const H = m.at('hand_' + k), wr = v3(H[0]), tip = v3(H[1]), d = norm([tip[0] - wr[0], tip[1] - wr[1], tip[2] - wr[2]]), sgn = k === 'l' ? -1 : 1;
    const s = [0, 1, 0], u = norm(cross(d, s)), C = lerp3(wr, tip, .62);
    ellip(part, 'skin', C, { f: d, r: s, u }, .66, .26, .44, D.near ? 10 : 6, D.near ? 5 : 3, [[BONE['hand_' + k], .85], [BONE['forearm_' + k], .15]]);
    if (D.near) ellip(part, 'skin', lerp3(wr, tip, .42).map((v, q) => v + u[q] * .32 - s[q] * sgn * .12), { f: norm(lerp3(d, u, .45)), r: s, u: norm(cross(norm(lerp3(d, u, .45)), s)) }, .34, .13, .13, 6, 3, W1('hand_' + k), .96);
  }
}
// the neck, head and face
function head(part, m, D, rig) {
  const H = m.head, wtH = W1('head');
  limb(part, [[lerp3(m.neck0, m.neck1, -.25), .56, .52, W2('chest', 'neck', .5)], [m.neck0, .52, .5, W1('neck')], [m.neck1, .5, .48, W2('neck', 'head', .5)], [[H[0] - .1, 0, H[2] - .55], .46, .44, wtH]], [0, 1, 0], D.n, () => ({ slot: 'skin' }));
  const rx = rig === 'hero' ? 1.16 : 1.14, ry = rig === 'hero' ? 1.0 : .98, rz = 1.36;
  ellip(part, 'skin', H, FR, rx, ry, rz, D.near ? 16 : 7, D.near ? 10 : 4, wtH);
  if (!D.near) return;
  ellip(part, 'skin', [H[0] + .3, 0, H[2] - .72], FR, .72, .74, .5, 12, 6, wtH, rig === 'hero' ? .9 : 1);   // jaw and chin (the player's: a shadow of stubble)
  for (const s of [-1, 1]) ellip(part, 'skin', [H[0] - .02, s * (ry - .02), H[2] - .02], FR, .24, .12, .36, 8, 4, wtH, .9);   // ears
  // the face, on the skull's front: eyes (whites and irises), brows, nose, lips
  const front = (lo, la, out = 0) => { const cl = Math.cos(la); return [H[0] + (rx + out) * cl * Math.cos(lo), H[1] + (ry + out) * cl * Math.sin(lo), H[2] + (rz + out) * Math.sin(la)]; };
  for (const s of [-1, 1]) {
    ellip(part, 'own', front(s * .38, .1, -.05), FR, .08, .15, .085, 8, 4, wtH, OWN.eye);
    ellip(part, 'own', front(s * .38, .1, -.015), FR, .05, .065, .065, 6, 3, wtH, OWN.iris);
    ellip(part, 'hair', front(s * .42, .32, -.02), { f: [1, 0, 0], r: [0, 1, 0], u: [0, 0, 1] }, .07, .26, .05, 6, 2, wtH, .82);
  }
  ellip(part, 'skin', front(0, -.06, -.08), FR, .3, .16, .38, 8, 4, wtH, .97);   // nose
  ellip(part, 'skin', [H[0] + rx - .02, 0, H[2] - .62], FR, .12, .34, .09, 8, 3, wtH, LIPS);   // lips
}
// hips, legs and shoes. look: the hips and thighs in 'bottom', below mid-thigh 'legs' (trousers: the same colour)
function legs(part, m, D, body, rig) {
  const hero = rig === 'hero', pel = hero ? 'own' : 'bottom';
  const kP = hero ? OWN.jeans : 1;
  // the hips: a short tube under the torso's lowest rings, closed underneath
  const T = TORSO[body], zf = f => m.zHip + f * (m.zSh - m.zHip);
  const hipRings = [[.18, T[2][1] * .98, T[2][2] * .98], [-.12, T[1][1], T[1][2]], [-.3, T[0][1], T[0][2]], [-.42, T[0][1] * .7, T[0][2] * .8]].map(([f, w, h]) => ({ c: [0, 0, zf(f)], d: [0, 0, -1], s: [0, 1, 0], w, h, wt: f > .1 ? W2('pelvis', 'chest', .2) : W1('pelvis') }));
  tube(part, hipRings, D.n + 2, () => ({ slot: pel, k: kP }), { cap1: .3 });
  for (const k of ['l', 'r']) {
    const Th = m.at('thigh_' + k), Sh = m.at('shin_' + k), hip = v3(Th[0]), knee = v3(Th[1]), ank = v3(Sh[1]), sgn = k === 'l' ? -1 : 1;
    const th = 'thigh_' + k, sn = 'shin_' + k, ft = 'foot_' + k;
    const pts = [
      [[hip[0], hip[1] * .7, hip[2] + .35], .95, .98, [[BONE.pelvis, .6], [BONE[th], .4]]],
      [lerp3(hip, knee, .12), .98, 1.0, W2('pelvis', th, .8)],
      [lerp3(hip, knee, .45), .84, .86, W1(th)],
      [lerp3(hip, knee, .8), .68, .7, W1(th)],
      [knee, .62, .64, W2(th, sn, .5)],
      [lerp3(knee, ank, .25), .62, .68, W1(sn)],
      [lerp3(knee, ank, .6), .5, .52, W1(sn)],
      [lerp3(knee, ank, .92), .4, .4, W1(sn)],
      [[ank[0], ank[1], ank[2] + .1], .42, .42, W2(sn, ft, .4)],
    ];
    // trousers: the hips' colour down to mid-thigh, then 'legs'; the player's jeans throughout with a darker hem
    const look = j => hero ? { slot: 'own', k: j >= 7 ? OWN.jeansDark : OWN.jeans } : { slot: j < 2 ? 'bottom' : 'legs' };
    limb(part, pts, [0, 1, 0], D.n, look, {}, D.near ? null : [0, 1, 2, 4, 6, 8]);
    // a shoe (the player's: a boot): heel to toe, sole beneath
    const F = m.at('foot_' + k), a = v3(F[0]), fwd = norm([F[1].x - a[0], 0, F[1].z - a[2]]), hl = hero ? .86 : .8;
    const sp = [[-.75, .42, .38, .2], [-.4, .5, .5, .45], [.3, .5, .48, .55], [1.2, .48, .34, .45], [1.9, .4, .24, .3], [2.2, .22, .14, .24]];
    const sole = hero ? OWN.sole : null;
    const shoe = (D.near ? sp : [sp[0], sp[2], sp[5]]).map(([x, w, h, z]) => ({ c: [a[0] + fwd[0] * x * hl, a[1], a[2] - .62 + z + (hero ? .05 : 0)], d: fwd, s: [0, 1, 0], w, h: h + (hero ? .06 : 0), wt: x < -.2 ? W2(ft, sn, .25) : W1(ft) }));
    tube(part, shoe, D.near ? 10 : 6, (j, t) => (Math.sin(t) < -.55 && sole ? { slot: 'own', k: sole } : hero ? { slot: 'own', k: OWN.boot } : Math.sin(t) < -.55 ? { slot: 'own', k: OWN.sole } : { slot: 'shoe' }), { cap0: .25, cap1: .1 });
    if (hero) {   // the boot's shaft above the ankle
      limb(part, [[[a[0] - .05, a[1], a[2] - .3], .5, .5, W1(ft)], [[a[0] - .05, a[1], a[2] + .55], .5, .5, W2(ft, sn, .6)], [[a[0] - .04, a[1], a[2] + .95], .48, .48, W1(sn)]], [0, 1, 0], D.n, () => ({ slot: 'own', k: OWN.boot }));
    }
  }
  if (hero) {   // the belt and buckle
    const z = m.zHip + .12 * (m.zSh - m.zHip) + .45, T2 = TORSO[body][2];
    tube(part, [{ c: [0, 0, z - .22], d: [0, 0, 1], s: [0, 1, 0], w: T2[1] * 1.02, h: T2[2] * 1.05, wt: W1('pelvis') }, { c: [0, 0, z + .22], d: [0, 0, 1], s: [0, 1, 0], w: T2[1] * 1.02, h: T2[2] * 1.05, wt: W1('pelvis') }], D.n + 4, () => ({ slot: 'own', k: OWN.belt }));
    if (D.near) ellip(part, 'own', [T2[2] * 1.05 + .02, 0, z], FR, .06, .3, .22, 6, 2, W1('pelvis'), OWN.buckle);
  }
}
// the coat's and skirts' hang: weights from the hips to the thighs by height and side
const hangWt = (m, zTop, zHem, share = .65) => (p) => {
  const t = sstep((zTop - p[2]) / (zTop - zHem)) * share, side = clamp(.5 + p[1] / (2 * m.yHip * 1.8), 0, 1);
  return [[BONE.pelvis, 1 - t], [BONE.thigh_l, t * (1 - side)], [BONE.thigh_r, t * side]];
};
function skirtRings(m, zs) { return zs.map(([z, w, h, x = 0]) => ({ c: [x, 0, z], d: [0, 0, -1], s: [0, 1, 0], w, h, wt: hangWt(m, m.zHip + .25 * (m.zSh - m.zHip), zs[zs.length - 1][0]) })); }

function upper(name, m, D, body) {
  const P = new Part(name);
  if (name === 'top') {
    // a fitted top: tucked over the hips, a round neck; short or long sleeves through the 'sleeve' slot
    tube(P, torsoRings(m, body, .04, -.12, 1, !D.near), D.n + 4, () => ({ slot: 'top' }));
    arms(P, m, D, { grow: .04, slot: 'short' });
  } else if (name === 'hoodie') {
    const R = torsoRings(m, body, .16, -.2, 1, !D.near);
    tube(P, R, D.n + 4, (j) => ({ slot: 'top', k: j === 0 ? .84 : 1 }));
    arms(P, m, D, { grow: .14, slot: 'top', cuff: true });
    // the hood, down: a roll round the back of the neck
    const zN = m.zSh + .3, ring = [];
    for (let i = 0; i <= 8; i++) { const a = -Math.PI * .1 + Math.PI * 1.2 * i / 8, c = [-Math.sin(a) * .95 - .1, -Math.cos(a) * .95, zN + Math.sin(a) * .1 + .1]; ring.push(c); }
    limb(P, ring.map((c, i) => [c, .42, .32, W2('chest', 'neck', .25)]), [0, 0, 1], D.near ? 8 : 5, () => ({ slot: 'top', k: .9 }), { cap0: .2, cap1: .2 });
    if (D.near) {   // the front pocket and the drawstrings
      const zP = m.zHip + .32 * (m.zSh - m.zHip), T = TORSO[body][4];
      P.quad('top', ...[[T[2] + .2, -.95, zP - .7], [T[2] + .2, .95, zP - .7], [T[2] + .14, .8, zP + .45], [T[2] + .14, -.8, zP + .45]].map(p => ({ p, n: [1, 0, .15], c: grey(.82), w: torsoWt(m)(p) })));
      for (const s of [-1, 1]) limb(P, [[[.85, s * .32, zN - .15], .05, .05, W1('chest')], [[1.08, s * .34, zN - 1.6], .05, .05, W1('chest')]], [0, 1, 0], 4, () => ({ slot: 'own', k: OWN.lace }));
    }
  } else if (name === 'coat') {
    // a long coat to the knee: the body, then a hang that follows the thighs; a collar; buttons down the front
    const zHem = m.zKnee - .3, R = torsoRings(m, body, .2, -.12, 1, !D.near);
    const zTop = R[0].c[2], wt0 = R[0].w, h0 = R[0].h;
    const hang = skirtRings(m, [[zTop, wt0, h0], [m.zHip - .6, wt0 + .2, h0 + .12], [(m.zHip + zHem) / 2, wt0 + .42, h0 + .3], [zHem, wt0 + .6, h0 + .44]]);
    tube(P, hang, D.n + 4, (j) => ({ slot: 'coat', k: j === 2 ? .94 : 1 }));
    tube(P, R, D.n + 4, (j, t) => ({ slot: 'coat', k: j >= R.length - 3 && Math.abs(Math.atan2(Math.sin(t + Math.PI / 2), Math.cos(t + Math.PI / 2))) < .5 ? .84 : 1 }));
    arms(P, m, D, { grow: .2, slot: 'coat', cuff: true });
    // the collar, standing a little off the neck
    const zc = m.neck0[2] - .1;
    tube(P, [{ c: [-.05, 0, zc - .25], d: [0, 0, 1], s: [0, 1, 0], w: .92, h: .8, wt: W1('chest') }, { c: [-.1, 0, zc + .45], d: [0, 0, 1], s: [0, 1, 0], w: .78, h: .7, wt: W2('chest', 'neck', .4) }], D.n + 2, () => ({ slot: 'coat', k: .88 }));
    if (D.near) for (let i = 0; i < 4; i++) {
      const z = m.zHip + (.1 + i * .22) * (m.zSh - m.zHip), T = TORSO[body], row = T.find(q => q[0] >= (z - m.zHip) / (m.zSh - m.zHip)) || T[4];
      ellip(P, 'own', [row[2] + .2 + row[3] + .04, 0, z], FR, .06, .13, .13, 6, 2, torsoWt(m)([0, 0, z]), OWN.button);
    }
  } else if (name === 'skirt' || name === 'dress') {
    const zW = m.zHip + .22 * (m.zSh - m.zHip), T = TORSO[body][2], zHem = name === 'skirt' ? m.zKnee + .9 : m.zKnee - 1.4, flare = name === 'skirt' ? .55 : .95;
    tube(P, skirtRings(m, [[zW, T[1] + .06, T[2] + .06], [m.zHip, T[1] + .22, T[2] + .2], [(m.zHip + zHem) / 2, T[1] + .22 + flare * .55, T[2] + .2 + flare * .4], [zHem, T[1] + .22 + flare, T[2] + .2 + flare * .7]]), D.n + 6, (j) => ({ slot: 'bottom', k: j === 2 ? .93 : 1 }));
  }
  return P;
}
// hair over the skull: crop, short, long, tied; or the hoodie's hood, up
function hair(name, m, D) {
  const P = new Part(name), H = m.head, wtH = W1('head'), nu = D.near ? 16 : 7, rx = 1.14, ry = .98, rz = 1.36;
  const cap = (g, la0, lo0 = 0, lo1 = Math.PI * 2, nv = 4) => ellip(P, 'hair', [H[0] - .1, 0, H[2] + .12], FR, rx + g, ry + g, rz + g, nu, D.near ? nv : 2, wtH, 1, la0, Math.PI / 2, lo0, lo1);
  if (name === 'hood_up') {
    // a hood: round the head and down to the shoulders, open at the face
    ellip(P, 'top', [H[0] - .2, 0, H[2] + .05], FR, rx + .42, ry + .36, rz + .36, nu, D.near ? 8 : 4, (p) => p[2] < H[2] - 1 ? W2('neck', 'head', .5) : wtH, 1, -1.0, Math.PI / 2, Math.PI * .27, Math.PI * 1.73);
    ellip(P, 'top', [H[0] - .2, 0, H[2] + .05], FR, rx + .42, ry + .36, rz + .36, D.near ? 6 : 3, D.near ? 3 : 2, wtH, .9, .62, Math.PI / 2, -Math.PI * .27, Math.PI * .27);
    return P;
  }
  if (name === 'hair_crop') { cap(.07, .3); cap(.06, -.55, Math.PI * .58, Math.PI * 1.42, 3); }
  if (name === 'hair_short') { cap(.1, .1); cap(.09, -.8, Math.PI * .42, Math.PI * 1.58, 4); }
  if (name === 'hair_long' || name === 'hair_tied') {
    cap(.1, .05); cap(.09, -.9, Math.PI * .4, Math.PI * 1.6, 4);
    if (name === 'hair_long') {   // falling behind the neck to the shoulders
      const top = [H[0] - .75, 0, H[2] - .3], bot = [H[0] - .95, 0, m.zSh - .6];
      tube(P, [{ c: top, d: [0, 0, -1], s: [0, 1, 0], w: 1.05, h: .55, wt: wtH }, { c: lerp3(top, bot, .5), d: [0, 0, -1], s: [0, 1, 0], w: 1.18, h: .5, wt: W2('head', 'neck', .5) }, { c: bot, d: [-.2, 0, -1], s: [0, 1, 0], w: 1.25, h: .32, wt: W2('neck', 'chest', .6) }], nu, () => ({ slot: 'hair', k: .95 }), { cap1: .15 });
    } else {   // a bun at the back
      ellip(P, 'hair', [H[0] - rx - .15, 0, H[2] + .35], FR, .45, .5, .45, D.near ? 10 : 5, D.near ? 5 : 3, wtH, .94);
    }
  }
  return P;
}
// the umbrella, held up over the right shoulder (as the built-in drawing holds it; it moves with the chest)
function umbrella(m, D) {
  const P = new Part('umbrella'), L = (x, y, z) => [x * .86, y * .7, z * .86], b = .35, wt = W1('chest');
  limb(P, [[L(1.6, 2.6, 12.6 + b), .1, .1, wt], [L(.7, 1.1, 27 + b), .1, .1, wt]], [0, 1, 0], 4, () => ({ slot: 'own', k: OWN.shaft }));
  const ap = L(.7, 1.1, 27.4 + b), R = 7.2, n = D.near ? 8 : 6;
  for (let i = 0; i < n; i++) {
    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, r0 = L(.7 + Math.cos(a0) * R, 1.1 + Math.sin(a0) * R, 23.6 + b), r1 = L(.7 + Math.cos(a1) * R, 1.1 + Math.sin(a1) * R, 23.6 + b);
    const nn = norm(cross([r0[0] - ap[0], r0[1] - ap[1], r0[2] - ap[2]], [r1[0] - ap[0], r1[1] - ap[1], r1[2] - ap[2]])), up = nn[2] < 0 ? nn.map(v => -v) : nn, k = grey(i % 2 ? 1 : .82);
    P.triV('accent', { p: ap, n: up, c: k, w: wt }, { p: r0, n: up, c: k, w: wt }, { p: r1, n: up, c: k, w: wt });
    const dn = up.map(v => -v);
    P.triV('accent', { p: ap, n: dn, c: grey(.6), w: wt }, { p: r1, n: dn, c: grey(.6), w: wt }, { p: r0, n: dn, c: grey(.6), w: wt });
  }
  return P;
}
// the player's jacket: open over the tee, a ribbed hem, the collar turned up, shoulders, cuffs (v17.5's look)
function jacket(m, D, body) {
  const P = new Part('top'), R = torsoRings(m, body, .16, -.05, 1, !D.near);
  const front = t => { const a = Math.atan2(Math.sin(t + Math.PI / 2), Math.cos(t + Math.PI / 2)); return Math.abs(a); };   // 0 at the front (-u is forward)
  tube(P, R, D.n + 6, (j, t) => {
    const fa = front(t);
    if (j >= 1 && j < R.length - 3 && fa < .5) return { slot: 'own', k: OWN.tee };   // the tee in the opening
    if (j >= 1 && j < R.length - 3 && fa < .62) return { slot: 'top', k: .82 };      // the jacket's open edges
    return { slot: 'top', k: j === 0 ? .82 : 1 };
  });
  arms(P, m, D, { grow: .16, slot: 'top', cuff: true });
  const zc = m.neck0[2] - .15;   // the collar, turned up
  tube(P, [{ c: [0, 0, zc - .2], d: [0, 0, 1], s: [0, 1, 0], w: .95, h: .82, wt: W1('chest') }, { c: [-.08, 0, zc + .6], d: [0, 0, 1], s: [0, 1, 0], w: .82, h: .72, wt: W2('chest', 'neck', .5) }], D.n + 2, () => ({ slot: 'top', k: .82 }));
  return P;
}

// ---- a file ---------------------------------------------------------------------------------------
const DETAIL = { near: { near: true, n: 12 }, far: { near: false, n: 5 } };
export const PERSON_FILES = ['person-a', 'person-b', 'player'];
export function personParts(file, far = false) {
  const D = DETAIL[far ? 'far' : 'near'], rig = file === 'player' ? 'hero' : 'ped', body = file === 'person-a' ? 'a' : 'b', m = measures(rig);
  const base = new Part('base'); head(base, m, D, rig); hands(base, m, D);
  const lg = new Part('legs'); legs(lg, m, D, body, rig);
  if (rig === 'hero') return [base, lg, jacket(m, D, body), hair('hair_crop', m, D)];
  return [base, lg, ...['top', 'hoodie', 'coat', 'skirt', 'dress'].map(n => upper(n, m, D, body)), ...['hair_crop', 'hair_short', 'hair_long', 'hair_tied', 'hood_up'].map(n => hair(n, m, D)), umbrella(m, D)];
}

// ---- binary glTF with a skin ----
const lin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
function glb(parts, name, rig) {
  const bufs = [], views = [], accessors = [], meshes = [], mats = [], matIndex = new Map();
  let off = 0;
  const view = (data, target) => { const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength), pad = (4 - b.length % 4) % 4; views.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(target ? { target } : {}) }); bufs.push(b, Buffer.alloc(pad)); off += b.length + pad; return views.length - 1; };
  const ctype = d => d instanceof Float32Array ? 5126 : d instanceof Uint32Array ? 5125 : d instanceof Uint8Array ? 5121 : 5123;
  const acc = (data, type, extra = {}, target = 34962) => { accessors.push({ bufferView: view(data, target), componentType: ctype(data), count: data.length / { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type], type, ...extra }); return accessors.length - 1; };
  const matOf = s => { const m = 'slot_' + s; if (matIndex.has(m)) return matIndex.get(m); mats.push({ name: m, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: .8 } }); matIndex.set(m, mats.length - 1); return mats.length - 1; };
  // the skeleton: one node per bone at its rest place (a flat list under "skeleton"); inverse bind = minus that place
  const J = restJoints(rig), nodes = [{ name, children: [] }, { name: 'skeleton', children: [] }];
  const jointNodes = BONES.map((b, i) => { const A = J[i][0]; nodes.push({ name: b, translation: [-A.y * .1, A.z * .1, A.x * .1].map(Math.fround) }); nodes[1].children.push(nodes.length - 1); return nodes.length - 1; });
  nodes[0].children.push(1);
  const ibm = new Float32Array(BONES.length * 16);
  BONES.forEach((b, i) => { const t = nodes[jointNodes[i]].translation; ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -t[0], -t[1], -t[2], 1], i * 16); });
  const skin = { name: rig, joints: jointNodes, skeleton: 1, inverseBindMatrices: acc(ibm, 'MAT4', {}, 0) };
  for (const part of parts) {
    const prims = [];
    for (const [slot, p] of part.prims) {
      const nt = p.pos.length / 3, seen = new Map(), P3 = [], N3 = [], C4 = [], J4 = [], W4 = [], raw = new Uint32Array(nt), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (let i = 0; i < nt; i++) {
        const q = [-p.pos[i * 3 + 1] * .1, p.pos[i * 3 + 2] * .1, p.pos[i * 3] * .1].map(Math.fround), nn = [-p.nrm[i * 3 + 1], p.nrm[i * 3 + 2], p.nrm[i * 3]].map(Math.fround);
        const c = [0, 1, 2].map(k => Math.round(lin(clamp(p.col[i * 3 + k], 0, 1)) * 255));
        const jw = p.jw.slice(i * 8, i * 8 + 8), j4 = [jw[0], jw[2], jw[4], jw[6]], w = [jw[1], jw[3], jw[5], jw[7]].map(v => Math.round(v * 255));
        const fix = 255 - w.reduce((a, v) => a + v, 0); w[0] += fix;   // the weights add up to exactly one
        const key = q.join() + '|' + nn.join() + '|' + c.join() + '|' + j4.join() + '|' + w.join();
        let v = seen.get(key);
        if (v === undefined) { v = P3.length / 3; seen.set(key, v); P3.push(...q); N3.push(...nn); C4.push(...c, 255); J4.push(...j4); W4.push(...w); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], q[k]); mx[k] = Math.max(mx[k], q[k]); } }
        raw[i] = v;
      }
      const nv = P3.length / 3, pos = new Float32Array(P3), nrm = new Float32Array(N3.map((v, i) => v)), idx = nv > 65535 ? new Uint32Array(nt) : new Uint16Array(nt);
      for (let i = 0; i < nv; i++) { const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1; nrm[i * 3] /= l; nrm[i * 3 + 1] /= l; nrm[i * 3 + 2] /= l; }
      for (let t = 0; t < nt; t += 3) {   // wind each triangle counter-clockwise about its normal, as glTF asks
        const A = raw[t] * 3, Bq = raw[t + 1] * 3, C = raw[t + 2] * 3;
        const e1 = [pos[Bq] - pos[A], pos[Bq + 1] - pos[A + 1], pos[Bq + 2] - pos[A + 2]], e2 = [pos[C] - pos[A], pos[C + 1] - pos[A + 1], pos[C + 2] - pos[A + 2]], g = cross(e1, e2);
        const nsum = [0, 1, 2].map(k => nrm[A + k] + nrm[Bq + k] + nrm[C + k]), flip = g[0] * nsum[0] + g[1] * nsum[1] + g[2] * nsum[2] < 0;
        idx[t] = raw[t]; idx[t + 1] = raw[flip ? t + 2 : t + 1]; idx[t + 2] = raw[flip ? t + 1 : t + 2];
      }
      prims.push({ attributes: { POSITION: acc(pos, 'VEC3', { min: mn, max: mx }), NORMAL: acc(nrm, 'VEC3'), COLOR_0: acc(new Uint8Array(C4), 'VEC4', { normalized: true }), JOINTS_0: acc(new Uint8Array(J4), 'VEC4'), WEIGHTS_0: acc(new Uint8Array(W4), 'VEC4', { normalized: true }) }, indices: acc(idx, 'SCALAR', {}, 34963), material: matOf(slot), mode: 4 });
    }
    meshes.push({ name: part.name, primitives: prims });
    nodes.push({ name: part.name, mesh: meshes.length - 1, skin: 0 }); nodes[0].children.push(nodes.length - 1);
  }
  const bin = Buffer.concat(bufs);
  const json = { asset: { version: '2.0', generator: 'Port Meridian make-people.mjs' }, scene: 0, scenes: [{ nodes: [0] }], nodes, meshes, skins: [skin], materials: mats, accessors, bufferViews: views, buffers: [{ byteLength: bin.length }] };
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const h1 = Buffer.alloc(8); h1.writeUInt32LE(js.length, 0); h1.writeUInt32LE(0x4e4f534a, 4); const h2 = Buffer.alloc(8); h2.writeUInt32LE(bin.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, h1, js, h2, bin]);
}
export function buildPerson(file, far = false) { return glb(personParts(file, far), file, file === 'player' ? 'hero' : 'ped'); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(OUT, { recursive: true });
  const index = { version: 1, about: 'People\'s models. Generated by dev-tools/make-people.mjs; see CREDITS.md and docs/RENDERER-DESIGN.md, step 8.', people: {} };
  for (const file of PERSON_FILES) {
    const rig = file === 'player' ? 'hero' : 'ped', row = [];
    for (const far of [false, true]) {
      const parts = personParts(file, far), data = glb(parts, file, rig), fn = `${file}${far ? '-far' : ''}.glb`;
      fs.writeFileSync(path.join(OUT, fn), data);
      console.log(`${fn.padEnd(18)} ${(data.length / 1024).toFixed(0).padStart(4)} KB  ` + parts.map(p => `${p.name} ${p.triangles}`).join(', '));
      row.push(fn);
    }
    index.people[file] = { file: row[0], rig, far: { file: row[1], from: FAR_FROM } };
  }
  fs.writeFileSync(path.join(OUT, 'people.json'), JSON.stringify(index, null, 2) + '\n');
}
