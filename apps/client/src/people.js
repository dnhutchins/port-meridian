// People's poses (v21.28): the formulas the built-in drawing has used since v17.5 (drawPed, drawHero in
// game.js), moved here so the drawing and the skinned model files (dev-tools/make-people.mjs) share them.
// A pose is worked out in the figure's own units (x forward, y to the side, z up; about 2 m tall before
// VS and WS shrink it to 1.75 m) and mapped into the world by L. The skeleton is read off the same joints:
// each bone runs from one joint to the next, and its sideways direction is the figure's own.
export const VS = .86, WS = .7;
const ARM_OUT = .5;   // (v25.8) how far the arms are held out from the sides in the rest pose
// (v25.8, v25.9) the model files' own shoulders, by rig (in the figure's units): sy how far out, sz how much higher than the
// built-in figure's when standing, el how far the elbow stands off. The poses take one as `fig`; without it they are the built-in figure's.
export const FIGS = { hero: { sy: 2.78, sz: .45, el: .5 }, man: { sy: 2.62, sz: .45, el: .5 }, woman: { sy: 2.27, sz: .3, el: .42 } };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// drawPed's pedestrian (levels 1 and 2): p.x, p.y, base (ground height), p.a, p.scale, p.build, p.speed,
// p.phase, p.panic, p.down. Legs: hip, knee, foot; arms: shoulder, elbow, hand (ha), with their angles.
export function pedPose(p, base, fig = null) {
  const ca = Math.cos(p.a), sa = Math.sin(p.a), sc = p.scale, bw = p.build;
  const down = p.down > 0;
  const spd = p.panic > 0 ? 58 : (p.speed || 0), ra = down ? 0 : clamp((spd - 24) / 32, 0, 1), lean = ra * 1.6;
  const L = down ? (lx, ly, lz) => ({ x: p.x + (ca * (lz - 9.5) * VS - sa * ly * WS) * sc, y: p.y + (sa * (lz - 9.5) * VS + ca * ly * WS) * sc, z: base + 1.2 + (lx + 1.2) * sc * .5 })
    : (lx, ly, lz) => { const fx = lx + lean * Math.max(0, lz - 9) / 9; return { x: p.x + (ca * fx * VS - sa * ly * WS) * sc, y: p.y + (sa * fx * VS + ca * ly * WS) * sc, z: base + lz * VS * sc }; };
  const run = down ? 0 : 1 + ra * .8, ph = down ? 0 : p.phase, sw = Math.sin(ph) * .42 * run, bob = Math.abs(Math.cos(ph)) * (.35 + ra * .9);
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const a = s * sw, b = a - (.12 + .55 * Math.max(0, -s * Math.cos(ph)) * run);
    const hip = [0, s * 1.35 * bw, 9.4 + bob], knee = [Math.sin(a) * 4.4, hip[1], hip[2] - Math.cos(a) * 4.4], foot = [knee[0] + Math.sin(b) * 4.4, hip[1], knee[2] - Math.cos(b) * 4.4];
    legs.push({ s, a, b, hip, knee, foot });
  }
  for (const s of [-1, 1]) {
    const a = -s * sw * .85, e = .3 + .25 * run, sh = [0, s * (fig ? fig.sy : 3.45) * bw, 14.9 + bob + (fig ? fig.sz : 0)];
    const el = [Math.sin(a) * 3.6, sh[1] + s * (fig ? fig.el : .3), sh[2] - Math.cos(a) * 3.6], ha = [el[0] + Math.sin(a + e) * 3.3, el[1] + s * .1, el[2] - Math.cos(a + e) * 3.3];
    arms.push({ s, a, e, sh, el, ha });
  }
  return { L, Lu: L, down, ra, run, ph, sw, bob, legs, arms, fw: [ca, sa, 0], rt: [-sa, ca, 0] };
}

// drawHero's figure (the player; anyone seated): adds p.sit (blends into the seated pose), p.shin, p.reach,
// p.recline. L carries the legs; Lu, the body above them, tilted back with a reclined seat.
export function heroPose(p, base, fig = null) {
  const ca = Math.cos(p.a), sa = Math.sin(p.a), sc = (p.scale || 1.02), bw = (p.build || 1.02);
  const spd = p.panic > 0 ? 58 : (p.speed || 0), jog = clamp((spd - 14) / 40, 0, 1), spr = clamp((spd - 66) / 45, 0, 1);
  const sit = clamp(p.sit || 0, 0, 1), ns = 1 - sit, ph = p.phase || 0, sw = Math.sin(ph) * (.3 + .34 * jog + .26 * spr) * ns, bob = Math.abs(Math.cos(ph)) * (.25 + .7 * jog + .5 * spr) * ns, lean = (jog * 1.1 + spr * 2.4) * ns - 1.3 * sit, twist = sw * .35;
  const bank = (p.bank || 0) * ns;   // (v22.14) leaning into a turn, from the feet up
  const rc = (p.recline || 0) * sit, rC = Math.cos(rc), rS = Math.sin(rc);
  const mk = tilt => (lx, ly, lz) => { let fx = lx + lean * Math.max(0, lz - 9) / 9; if (tilt && lz > 9) { const d = lz - 9; lz = 9 + fx * rS + d * rC; fx = fx * rC - d * rS; } ly += bank * lz / 9; return { x: p.x + (ca * fx * VS - sa * ly * WS) * sc, y: p.y + (sa * fx * VS + ca * ly * WS) * sc, z: base + lz * VS * sc }; };
  const L = mk(false), Lu = rc > 0 ? mk(true) : L;
  const legs = [], arms = [];
  for (const s of [-1, 1]) {
    const a0 = s * sw, lift = Math.max(0, -s * Math.cos(ph)) * ns, b0 = a0 - (.15 + (.5 + .55 * jog + .6 * spr) * lift), a = a0 * ns + 1.48 * sit, b = b0 * ns + (p.shin ?? .4) * sit;
    const hip = [-s * twist * .6, s * 1.4 * bw, 9.4 + bob], knee = [hip[0] + Math.sin(a) * 4.4, hip[1], hip[2] - Math.cos(a) * 4.4], ank = [knee[0] + Math.sin(b) * 4.3, hip[1], knee[2] - Math.cos(b) * 4.3];
    const toe = lift > .3 && jog > .2 ? .35 * lift : 0;
    legs.push({ s, a, b, lift, toe, hip, knee, ank });
  }
  for (const s of [-1, 1]) {
    const a = -s * sw * (1.05 + .35 * spr) * ns + (p.reach ?? 1.05) * sit, e = (.35 + .75 * jog + .35 * spr) * ns + .45 * sit, sh = [.05 + s * twist * .8, s * (fig ? fig.sy : 3.4) * bw, 14.85 + bob + (fig ? fig.sz * ns : 0)];
    const el = [sh[0] + Math.sin(a) * 3.55, sh[1] + s * (fig ? fig.el : .35), sh[2] - Math.cos(a) * 3.55], wr = [el[0] + Math.sin(a + e) * 3.1, el[1] + s * .05, el[2] - Math.cos(a + e) * 3.1];
    arms.push({ s, a, e, sh, el, wr });
  }
  return { L, Lu, sc, bw, jog, spr, run: jog + spr * .75, sit, ns, ph, sw, bob, hb: bob * .85 - .15, lean, twist, rc, legs, arms, fw: [ca, sa, 0], rt: [-sa, ca, 0] };
}

// ---- the skeleton ----------------------------------------------------------------------------------
// 21 bones. A model file names its joints with these names (make-people.mjs writes them); the game maps
// the file's joint numbers to these by name.
export const BONES = ['pelvis', 'chest', 'neck', 'head', 'upperarm_l', 'upperarm_r', 'forearm_l', 'forearm_r', 'hand_l', 'hand_r', 'thigh_l', 'thigh_r', 'shin_l', 'shin_r', 'foot_l', 'foot_r',
  'waist', 'clavicle_l', 'clavicle_r', 'toe_l', 'toe_r'];   // (v25.9; moved by gait.js, v25.11)
export const BONE = Object.fromEntries(BONES.map((n, i) => [n, i]));
const sub = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z];
const P3 = (L, q) => L(q[0], q[1], q[2]);
// Each bone as [start, end, side] in the world: the start is where it turns, end - start its length and
// direction, side a point that sets which way is the figure's side (y). hero: the pose is heroPose's.
export function boneJoints(P, hero) {
  const { L, Lu, bob } = P, out = new Array(BONES.length);
  const put = (n, A, B, S) => { out[BONE[n]] = [A, B, S]; };
  if (hero) {
    const hipL = P3(L, P.legs[0].hip), hipR = P3(L, P.legs[1].hip), shL = P3(Lu, P.arms[0].sh), shR = P3(Lu, P.arms[1].sh);
    put('pelvis', Lu(0, 0, 8.7 + bob), Lu(0, 0, 10.3 + bob), side2(Lu(0, 0, 8.7 + bob), hipL, hipR));
    put('chest', Lu(0, 0, 11.1 + bob), Lu(.12, 0, 15.3 + bob), side2(Lu(0, 0, 11.1 + bob), shL, shR));
    put('neck', Lu(.12, 0, 15.7 + bob), Lu(.2, 0, 16.95 + bob), side2(Lu(.12, 0, 15.7 + bob), shL, shR));
    const hb = P.hb; put('head', Lu(.25, 0, 18.2 + hb), Lu(1.25, 0, 18.2 + hb), Lu(.25, 1, 18.2 + hb));
    for (const g of P.legs) {
      const k = g.s < 0 ? 'l' : 'r', at = (q, dx = 0, dz = 0) => L(q[0] + dx, q[1], q[2] + dz), ys = (q) => L(q[0], q[1] + 1, q[2]);
      put('thigh_' + k, P3(L, g.hip), P3(L, g.knee), ys(g.hip));
      put('shin_' + k, P3(L, g.knee), P3(L, g.ank), ys(g.knee));
      put('foot_' + k, P3(L, g.ank), at(g.ank, 3.2, g.toe), ys(g.ank));
    }
    for (const g of P.arms) {
      const k = g.s < 0 ? 'l' : 'r', ys = (q) => Lu(q[0], q[1] + 1, q[2]), d = g.a + g.e;
      put('upperarm_' + k, P3(Lu, g.sh), P3(Lu, g.el), ys(g.sh));
      put('forearm_' + k, P3(Lu, g.el), P3(Lu, g.wr), ys(g.el));
      put('hand_' + k, P3(Lu, g.wr), g.tip ? P3(Lu, g.tip) : Lu(g.wr[0] + Math.sin(d), g.wr[1], g.wr[2] - Math.cos(d)), ys(g.wr));
    }
  } else {
    const hipL = P3(L, P.legs[0].hip), hipR = P3(L, P.legs[1].hip), shL = P3(L, P.arms[0].sh), shR = P3(L, P.arms[1].sh);
    put('pelvis', L(0, 0, 8.6 + bob), L(0, 0, 10.4 + bob), side2(L(0, 0, 8.6 + bob), hipL, hipR));
    put('chest', L(0, 0, 10.2 + bob), L(.1, 0, 15.4 + bob), side2(L(0, 0, 10.2 + bob), shL, shR));
    put('neck', L(.1, 0, 15.3 + bob), L(.15, 0, 16.6 + bob), side2(L(.1, 0, 15.3 + bob), shL, shR));
    put('head', L(.2, 0, 18.15 + bob), L(1.2, 0, 18.15 + bob), L(.2, 1, 18.15 + bob));
    for (const g of P.legs) {
      const k = g.s < 0 ? 'l' : 'r', ys = (q) => L(q[0], q[1] + 1, q[2]);
      put('thigh_' + k, P3(L, g.hip), P3(L, g.knee), ys(g.hip));
      put('shin_' + k, P3(L, g.knee), P3(L, g.foot), ys(g.knee));
      put('foot_' + k, P3(L, g.foot), L(g.foot[0] + 3.2, g.foot[1], g.foot[2]), ys(g.foot));
    }
    for (const g of P.arms) {
      const k = g.s < 0 ? 'l' : 'r', ys = (q) => L(q[0], q[1] + 1, q[2]), d = g.a + g.e;
      put('upperarm_' + k, P3(L, g.sh), P3(L, g.el), ys(g.sh));
      put('forearm_' + k, P3(L, g.el), P3(L, g.ha), ys(g.el));
      put('hand_' + k, P3(L, g.ha), g.tip ? P3(L, g.tip) : L(g.ha[0] + Math.sin(d), g.ha[1], g.ha[2] - Math.cos(d)), ys(g.ha));
    }
  }
  // (v25.9) the waist between the pelvis and the chest; a collarbone from beside the neck to each shoulder; the toes
  const U = hero ? Lu : L, sum = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
  const wa = U(0, 0, 10.6 + bob), hl = P3(L, P.legs[0].hip), hr = P3(L, P.legs[1].hip), sl = P3(U, P.arms[0].sh), sr = P3(U, P.arms[1].sh);
  put('waist', wa, U(.05, 0, 11.9 + bob), side2(wa, sum(hl, sl), sum(hr, sr)));
  for (const g of P.arms) { const c = [.05, g.s * .5, g.sh[2] + .1]; put('clavicle_' + (g.s < 0 ? 'l' : 'r'), P3(U, c), P3(U, g.sh), U(c[0] + 1, c[1], c[2])); }
  for (const g of P.legs) { const f = hero ? g.ank : g.foot, t = hero ? g.toe : 0; put('toe_' + (g.s < 0 ? 'l' : 'r'), L(f[0] + 1.3, f[1], f[2] + t * 1.3 / 3.2), L(f[0] + 3.2, f[1], f[2] + t), L(f[0] + 1.3, f[1] + 1, f[2] + t * 1.3 / 3.2)); }
  return out;
}
// a side point for a bone starting at A, from the line between a pair of joints (hips, shoulders): turns with them
function side2(A, l, r) { return { x: A.x + (r.x - l.x), y: A.y + (r.y - l.y), z: A.z + (r.z - l.z) }; }

// The rest skeleton a rig's files are built in: standing still, facing +x, at the origin, scale and build 1,
// legs straight, the elbows a little bent ('man' and 'woman': pedestrians and everyone else; 'hero': the player).
export function restPose(rig) {
  const p = { x: 0, y: 0, a: 0, scale: 1, build: 1, speed: 0, phase: 0, panic: 0, down: 0, sit: 0 }, hero = rig === 'hero', fig = FIGS[rig];
  if (!fig) throw new Error('no rig ' + rig);
  const P = hero ? heroPose(p, 0, fig) : pedPose(p, 0, fig), e = .15, so = Math.sin(ARM_OUT), co = Math.cos(ARM_OUT);
  for (const g of P.legs) {
    const hip = g.hip, kn = 4.4, sh = hero ? 4.3 : 4.4;
    g.a = g.b = 0; g.lift = 0; g.toe = 0; g.knee = [hip[0], hip[1], hip[2] - kn];
    if (hero) g.ank = [hip[0], hip[1], hip[2] - kn - sh]; else g.foot = [hip[0], hip[1], hip[2] - kn - sh];
  }
  for (const g of P.arms) {   // held out from the sides, so that a sleeve and the body's side are apart
    const s = g.s, sh = g.sh, u = Math.hypot((hero ? 3.55 : 3.6) * VS, fig.el * WS), f = Math.hypot((hero ? 3.1 : 3.3) * VS, (hero ? .05 : .1) * WS);
    const el = [sh[0], sh[1] + s * u * so / WS, sh[2] - u * co / VS], w = [el[0] + Math.sin(e) * f / VS, el[1] + s * Math.cos(e) * f * so / WS, el[2] - Math.cos(e) * f * co / VS];
    g.a = 0; g.e = e; g.el = el; if (hero) g.wr = w; else g.ha = w;
    g.tip = [w[0] + Math.sin(e), w[1] + s * Math.cos(e) * VS * so / WS, w[2] - Math.cos(e) * co];
  }
  return P;
}
export function restJoints(rig) { return boneJoints(restPose(rig), rig === 'hero'); }
// The colour slots a model's vertices name (materials "slot_<name>"); a person sends a colour for each but 'own'.
export const SLOTS = ['skin', 'hair', 'top', 'sleeve', 'bottom', 'legs', 'shoe', 'coat', 'accent', 'own'];

const frameOf = (A, B, S) => {
  const d = sub(B, A), l = Math.hypot(d[0], d[1], d[2]) || 1; d[0] /= l; d[1] /= l; d[2] /= l;
  const s = sub(S, A), k = s[0] * d[0] + s[1] * d[1] + s[2] * d[2]; s[0] -= k * d[0]; s[1] -= k * d[1]; s[2] -= k * d[2];
  const m = Math.hypot(s[0], s[1], s[2]) || 1; s[0] /= m; s[1] /= m; s[2] /= m;
  return { d, s, u: [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]], l };
};
// Wide bones: their sideways size follows the person's build (the rest is the person's scale).
const WIDE = new Set([BONE.pelvis, BONE.waist, BONE.chest, BONE.thigh_l, BONE.thigh_r]);
// The bone matrices for one person: for each bone, three rows (x, y, z) of [m0, m1, m2, t], taking a point of
// the rest model to the world, less (ox, oy, oz). headK: a child's larger head. rest: restJoints(rig); joints: boneJoints of the pose.
const REST_FRAMES = new WeakMap();   // rest → its bones' frames (v25.16: worked out once, not for each person each frame)
export function boneMatrices(rest, joints, sc, bw, ox, oy, oz, out = new Float32Array(BONES.length * 12), headK = 1) {
  let F0 = REST_FRAMES.get(rest); if (!F0) REST_FRAMES.set(rest, F0 = rest.map(r => frameOf(r[0], r[1], r[2])));
  for (let i = 0; i < BONES.length; i++) {
    const r = rest[i], j = joints[i], E0 = F0[i], E = frameOf(j[0], j[1], j[2]);
    const kd = E.l / E0.l, hk = i === BONE.head ? headK : 1, ks = (WIDE.has(i) ? sc * bw : sc) * hk, ku = sc * hk;
    // M = E · diag(kd, ks, ku) · E0ᵀ
    const o = i * 12, A0 = r[0], A = j[0];
    for (let row = 0; row < 3; row++) {
      const a0 = E.d[row] * kd * hk, a1 = E.s[row] * ks, a2 = E.u[row] * ku;
      const m0 = a0 * E0.d[0] + a1 * E0.s[0] + a2 * E0.u[0];
      const m1 = a0 * E0.d[1] + a1 * E0.s[1] + a2 * E0.u[1];
      const m2 = a0 * E0.d[2] + a1 * E0.s[2] + a2 * E0.u[2];
      const At = row === 0 ? A.x - ox : row === 1 ? A.y - oy : A.z - oz;
      out[o + row * 4] = m0; out[o + row * 4 + 1] = m1; out[o + row * 4 + 2] = m2;
      out[o + row * 4 + 3] = At - (m0 * A0.x + m1 * A0.y + m2 * A0.z);
    }
  }
  return out;
}
