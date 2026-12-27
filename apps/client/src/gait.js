// How a person moves (v25.11, docs/PEOPLE-DESIGN.md "The Walk"): standing, walking, running, turning on the spot, falling.
// For the model files only; the built-in figures keep people.js's formulas, and so do the seat and the ground, which this
// blends into. The figure is worked out as its rest skeleton over VS (so 1 is .086 m, x forward, y to the side, z up): a foot
// goes back exactly as fast as the body goes forward while it is down, so it stays where it landed; the pelvis rides over
// the feet, the legs are solved from hip to ankle, and the chest, arms and head answer the pelvis.
import { strideRate } from '#engine/physics';
import { BONES, BONE, FIGS, VS, WS, pedPose, heroPose, boneJoints, restJoints } from './people.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const along = (x, K) => { for (let i = 1; i < K.length; i++) if (x <= K[i][0]) return mix(K[i - 1][1], K[i][1], clamp((x - K[i - 1][0]) / (K[i][0] - K[i - 1][0]), 0, 1)); return K[K.length - 1][1]; };
const TAU = Math.PI * 2, add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = v => Math.hypot(v[0], v[1], v[2]);
// a turn: yaw (the front towards +y), then pitch (the top forward), then roll (the top towards +y)
function rot(yaw, pitch, roll) {
  const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  return v => { const y = v[1] * cr + v[2] * sr, z = -v[1] * sr + v[2] * cr, x = v[0] * cp + z * sp; return [x * c - y * s, x * s + y * c, -v[0] * sp + z * cp]; };
}
// the share of a stride each foot is down, by speed (units a second): over half is a walk, under it a run
const DOWN = [[0, .62], [11, .6], [20, .57], [34, .4], [62, .21], [115, .145]];
const TOE = 1.3, HEEL = .35;   // the ball of the foot ahead of the ankle, the heel behind it

// the measures of a rig, read off its rest skeleton
const RIGS = {};
function rigOf(rig) {
  if (RIGS[rig]) return RIGS[rig];
  const R = restJoints(rig).map(j => j.map(q => [q.x / VS, q.y / VS, q.z / VS])), at = n => R[BONE[n]], l = n => len(sub(at(n)[1], at(n)[0]));
  return RIGS[rig] = { at, l, hip: at('thigh_r')[0], ankle: at('foot_r')[0][2], thigh: l('thigh_r'), shin: l('shin_r'), upper: l('upperarm_r'), fore: l('forearm_r'), hand: l('hand_r') };
}

// What is remembered of a person between frames: how far into walking they are (0 standing, 1 walking), the pace, the
// heading they are drawn at, and how far they have fallen. now: game time in seconds.
const MEM = new WeakMap();
export const paceOf = p => p.panic > 0 ? 58 : p.fare || (p.cross && !p.cross.go) ? 0 : p.speed || 0;   // (the simulation keeps the walking speed of somebody waiting at a kerb or for a cab)
export function gaitOf(p, now, turns = false) {
  const pace = paceOf(p), go = pace > 1.5 ? 1 : 0, down = p.down > 0 ? 1 : 0; let S = MEM.get(p);
  if (!S || now < S.t || now - S.t > 1.5) { MEM.set(p, S = { t: now, g: go, pace: go ? pace : 14, a: p.a, step: 0, spot: p.onSpot ? 1 : 0, ph: 0, fall: down }); return S; }
  const dt = now - S.t, ease = k => 1 - Math.exp(-dt * k); S.t = now; if (!(dt > 0)) return S;
  S.g += (go - S.g) * ease(go ? 9 : 6); if (Math.abs(go - S.g) < .004) S.g = go;
  if (go) S.pace += (pace - S.pace) * ease(8);
  S.spot += ((p.onSpot ? 1 : 0) - S.spot) * ease(9);
  S.fall = clamp(S.fall + (down ? dt / .4 : -dt / .7), 0, 1);
  // a heading that jumps (the simulation turns people at once) is turned through, stepping round if they stand
  let d = Math.atan2(Math.sin(p.a - S.a), Math.cos(p.a - S.a)); const turn = turns ? d * ease(go ? 7 : 4.5) : d; S.a = turns ? S.a + turn : p.a; d = Math.abs(turn) / dt;
  S.step += ((turns && !go && d > .35 ? 1 : 0) - S.step) * ease(8); S.ph += dt * 7;
  return S;
}

// The bones of a person as they move: [start, end, side] in the world, as people.js boneJoints.
// p as pedPose/heroPose; rig 'man', 'woman' or 'hero'; S from gaitOf; now in seconds; o.umbrella: the right hand holds one.
export function movingJoints(p, base, rig, hero, S, now, o = {}) {
  const sit = hero ? clamp(p.sit || 0, 0, 1) : 0, old = () => boneJoints(hero ? heroPose(p, base, FIGS[rig]) : loose(pedPose(p, base, FIGS[rig]), p), hero);
  if (sit >= 1) return seated(old(), p, now);
  if (!hero && S.fall >= 1 && p.down > 0) return old();
  const J = afoot(p, base, rig, S, now, o);
  if (sit > 0) return blend(J, old(), ss(0, .5, sit));
  if (S.fall > 0) return blend(J, boneJoints(loose(pedPose({ ...p, down: 1 }, base, FIGS[rig]), p), false), S.fall * S.fall * (3 - 2 * S.fall));
  return J;
}
const lerp3 = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t) });
const blend = (A, B, t) => A.map((j, i) => { const s = lerp3(j[0], B[i][0], t), d = (q, r) => lerp3({ x: q[1].x - q[0].x, y: q[1].y - q[0].y, z: q[1].z - q[0].z }, { x: r[1].x - r[0].x, y: r[1].y - r[0].y, z: r[1].z - r[0].z }, t), e = d(j, B[i]), w = d([j[0], j[2]], [B[i][0], B[i][2]]); return [s, { x: s.x + e.x, y: s.y + e.y, z: s.z + e.z }, { x: s.x + w.x, y: s.y + w.y, z: s.z + w.z }]; });
const seed = (p, k) => { const v = Math.sin(((p.ri | 0) % 9973) * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
// slow and uneven, -1 to 1, a person's own
const drift = (p, k, t) => Math.sin(t + seed(p, k) * 40) * .6 + Math.sin(t * .43 + seed(p, k + 1) * 40) * .4;
// lying where they fell: limbs apart, a knee drawn up
function loose(P, p) {
  if (!P.down) return P;
  for (const g of P.legs) { const k = seed(p, 3 + g.s), out = .5 + k * 1.1; g.knee = [g.knee[0] + (k > .5 ? 1.1 : 0), g.knee[1] + g.s * out, g.knee[2] + (k > .5 ? .5 : .1)]; g.foot = [g.foot[0], g.foot[1] + g.s * out * (k > .5 ? .6 : 1.7), g.foot[2] + (k > .5 ? 1.1 : .15)]; }
  for (const g of P.arms) { const k = seed(p, 7 + g.s); g.el = [g.sh[0] - .4, g.sh[1] + g.s * (2 + k * 1.6), g.sh[2] - 2.6 + k * 1.8]; g.ha = [g.el[0], g.el[1] + g.s * (1.8 - k * 1.2), g.el[2] - 1.9 + k * 3.6]; }
  return P;
}
// at the wheel or on a seat: a breath, and the head looks about
function seated(J, p, now) {
  const h = J[BONE.head], a = .16 * drift(p, 11, now * .5), c = Math.cos(a), s = Math.sin(a), o = h[0], r = q => { const x = q.x - o.x, y = q.y - o.y; return { x: o.x + x * c - y * s, y: o.y + x * s + y * c, z: q.z }; };
  J[BONE.head] = [o, r(h[1]), r(h[2])]; return J;
}

// two bones from A to B, bending towards the pole: where the joint between them is, and where the end can be
function reach(A, B, l0, l1, pole) {
  let d = sub(B, A), L = len(d) || 1e-6; const most = (l0 + l1) * .9985; if (L > most) { B = add(A, d, most / L); d = sub(B, A); L = most; }
  const n = d.map(v => v / L), a = clamp((l0 * l0 - l1 * l1 + L * L) / (2 * L), -l0, l0), h = Math.sqrt(Math.max(0, l0 * l0 - a * a)); let q = add(pole, n, -dot(pole, n)); const m = len(q) || 1; q = q.map(v => v / m);
  return [add(add(A, n, a), q, h), B];
}

function afoot(p, base, rig, S, now, o) {
  const R = rigOf(rig), sc = p.scale || 1.02, bw = p.build || 1.02, ca = Math.cos(S.a), sa = Math.sin(S.a), bank = (p.bank || 0) * WS / VS / 9;
  const W = q => { const x = q[0] * VS * sc, y = (q[1] + bank * q[2]) * VS * sc; return { x: p.x + ca * x - sa * y, y: p.y + sa * x + ca * y, z: base + q[2] * VS * sc }; };
  const pace = S.pace, spot = Math.max(S.spot, S.step * (1 - S.g)), g = Math.max(S.g, S.step), run = ss(24, 50, pace) * (1 - spot), spr = ss(70, 112, pace), brisk = ss(8, 24, pace);
  const D = mix(along(pace, DOWN), .62, spot), wave = TAU * pace / strideRate(pace) * (p.stride || 1);   // how far a whole stride takes them
  const half = wave * D / 2 / (VS * sc) * mix(1, .06, spot), ph = S.g > .02 && !(S.step > S.g) ? p.phase : S.ph, u0 = (ph - Math.PI / 2) / TAU, cyc = k => Math.cos((u0 - k) * TAU);   // u0: the right foot lands at 0
  const t = now + seed(p, 1) * 50, idle = 1 - g, side = Math.tanh(2.6 * Math.sin(t * .33)), breath = Math.sin(t * 1.55);
  // ---- the feet: where the ankles are, and how each foot is pitched (over 0 the heel is up) ----
  const feet = [-1, 1].map(s => {
    let u = u0 + (s < 0 ? .5 : 0); u -= Math.floor(u);
    const off = mix(.94, 1.15, run), on = mix(.32, .1, run) * mix(1, .3, spot), peak = mix(.95, 1.15, run) * mix(1, .35, spot), front = half * mix(.82, .7, run), back = 2 * half - front; let x, tilt, lift = 0, held = 0;
    if (u < D) { const v = u / D; x = front - 2 * half * v; tilt = v < .16 ? -on * (1 - v / .16) : peak * ss(mix(.5, .3, run), 1.04, v) * off; held = 1; }
    else {
      const v = (u - D) / (1 - D), m = -2 * half * (1 - D) / D * mix(1, .16, run), v2 = v * v, v3 = v2 * v;
      x = (2 * v3 - 3 * v2 + 1) * -back + (v3 - 2 * v2 + v) * m + (3 * v2 - 2 * v3) * front + (v3 - v2) * m;
      tilt = mix(peak * ss(mix(.5, .3, run), 1.04, 1) * off, -on, ss(0, mix(.75, .95, run), v)); lift = Math.sin(Math.PI * Math.pow(v, mix(.8, .58, run))) ** mix(1.3, 1, run) * (mix(.32, 2.6, run) + 1.3 * spr + .45 * spot);
    }
    // the foot turns about the ball when the heel is up, about the heel when the toe is
    const q = Math.abs(tilt), cq = Math.cos(q), sq = Math.sin(q), [dx, dz] = tilt > 0 ? [TOE - TOE * cq, TOE * sq] : [HEEL * cq - R.ankle * sq - HEEL, HEEL * sq + R.ankle * cq - R.ankle];
    // standing: one foot a little ahead and turned out, as each person has it
    const ahead = seed(p, 5) < .5 ? -1 : 1, sx = (s === ahead ? .55 : -.3) * (.6 + .8 * seed(p, 6)), wx = x + dx, y = R.hip[1] * bw;
    return { s, held, u, tilt: tilt * g, turn: s * mix(.2 + .12 * seed(p, 8 + s), .07, g), at: [mix(sx, wx, g), s * y * mix(1.04, mix(.72, .4, run), g), R.ankle + (dz + lift) * g + .09 * Math.abs(wx - sx) * 4 * g * (1 - g)] };
  });
  // ---- the pelvis over them ----
  const mid = D / 2, hang = cyc(mid) * g;   // 1 over the right foot, -1 over the left
  const bob = mix(.17 * (.6 + .4 * brisk) * Math.cos((u0 - mid) * 2 * TAU), -(.42 + .1 * spr) * Math.cos((u0 - mid) * 2 * TAU), run) * mix(1, .3, spot);
  const pel = { yaw: -(mix(.11, .17, run) * mix(1, .2, spot)) * cyc(0) * g + idle * .05 * side, roll: -mix(.055, .05, run) * hang - idle * .075 * side, pitch: g * mix(.03, .1 + .06 * spr, run) };
  const Rp = rot(pel.yaw, pel.pitch, pel.roll), C = [idle * -.05, .2 * hang * (1 - run * .6) + idle * .42 * side, R.hip[2] - mix(.12, mix(.5, .72, run) * mix(1, .35, spot), g) + bob * g], hipOf = s => add(C, Rp([0, s * R.hip[1] * bw, 0]));
  let give = 0; for (const f of feet) { if (g > .5 && !f.held) continue; const h = hipOf(f.s), flat = Math.hypot(f.at[0] - h[0], f.at[1] - h[1]), l = (R.thigh + R.shin) * .9985; give = Math.max(give, h[2] - f.at[2] - Math.sqrt(Math.max(1, l * l - flat * flat))); }
  C[2] -= Math.min(give, 1.2);   // (never higher than the legs on the ground reach)
  const out = new Array(BONES.length), put = (n, A, B, Sd) => { out[BONE[n]] = [W(A), W(B), W(Sd)]; };
  // a bone that turns with a part of the body, from A
  const rigid = (n, A, f, wide = 1) => { const [r0, r1, r2] = R.at(n), sd = sub(r2, r0); put(n, A, add(A, f(sub(r1, r0))), add(A, f([sd[0], sd[1] * wide, sd[2]]))); };
  const Hc = [0, 0, R.hip[2]], on = (A, r0, f, q) => add(A, f(sub([q[0], q[1] * bw, q[2]], r0)));
  rigid('pelvis', on(C, Hc, Rp, R.at('pelvis')[0]), Rp);
  // ---- the legs ----
  for (const f of feet) {
    const k = f.s < 0 ? 'l' : 'r', H = hipOf(f.s), yaw = f.turn + pel.yaw * .3, fw = [Math.cos(yaw), Math.sin(yaw), 0], rt = [-fw[1], fw[0], 0], [kn, an] = reach(H, f.at, R.thigh, R.shin, fw), F = rot(yaw, f.tilt, 0);
    put('thigh_' + k, H, kn, add(H, rt)); put('shin_' + k, kn, an, add(kn, rt));
    const [r0, r1] = R.at('foot_' + k), [t0, t1] = R.at('toe_' + k); put('foot_' + k, an, add(an, F(sub(r1, r0))), add(an, rt));
    const T = add(an, F(sub(t0, r0))), Ft = rot(yaw, f.tilt > 0 ? f.tilt * (f.held ? 0 : .45) : f.tilt, 0); put('toe_' + k, T, add(T, Ft(sub(t1, t0))), add(T, rt));   // the toes stay down while the heel comes up
  }
  // ---- the back: the chest turns against the pelvis, the head stays level ----
  const lean = g * (mix(.035 + .03 * brisk, .14 + .15 * spr, run)) + idle * (.012 + .008 * breath), yawC = mix(.09, .2 + .08 * spr, run) * mix(1, .2, spot) * cyc(0) * g - idle * .06 * side, rollC = mix(.03, .03, run) * hang + idle * .055 * side;
  const Rw = rot((pel.yaw + yawC) / 2, (pel.pitch + lean) / 2, (pel.roll + rollC) / 2), Rc = rot(yawC, lean, rollC);
  const w0 = R.at('waist')[0], c0 = R.at('chest')[0], n0 = R.at('neck')[0], h0 = R.at('head')[0], Wa = on(C, Hc, Rp, w0), Ch = on(Wa, w0, Rw, c0), Ne = on(Ch, c0, Rc, n0);
  rigid('waist', Wa, Rw); rigid('chest', Ch, Rc);
  const alert = p.who !== undefined ? .3 : 1, look = (idle * .5 + g * .16) * (1 - run) * alert * ss(.25, .8, Math.abs(drift(p, 13, t * .4))) * Math.sign(drift(p, 13, t * .4)), nod = .03 * drift(p, 17, t * .7) * (1 - run);
  const Rn = rot(look * .4 + yawC * .3, lean * .7, rollC * .3), Rh = rot(look, lean * .3 + nod, 0), He = on(Ne, n0, Rn, h0); rigid('neck', Ne, Rn); rigid('head', He, Rh);
  // ---- the arms, against the legs, from the shoulder ----
  const Ry = rot(yawC * .8, 0, 0);
  for (const s of [-1, 1]) {
    const k = s < 0 ? 'l' : 'r', c1 = R.at('clavicle_' + k), Cl = on(Ch, c0, Rc, c1[0]), sh0 = c1[1], swing = -s * cyc(.03), up = .05 * run + idle * .02 * breath, Sh = add(on(Ch, c0, Rc, sh0), [.1 * swing * g, 0, up]);
    put('clavicle_' + k, Cl, Sh, add(Cl, Rc([1, 0, 0])));   // (its side is the figure's front: people.js)
    const own = seed(p, 21 + s), amp = mix(.2 + .2 * brisk, .6 + .3 * spr, run) * mix(1, .25, spot) * (.85 + .3 * own), a = g * (amp * swing + mix(.03, -.12, run)) + idle * (.04 + .06 * own + .03 * drift(p, 23 + s, t * .5)) + lean * .4;
    const e = g * mix(.24 + .16 * Math.max(0, swing), 1.55 + .3 * swing, run) + idle * (.2 + .16 * own), b = mix(.13, .2, run * g) + (bw - 1) * .15, x = g * mix(.1, .42 + .2 * Math.max(0, swing), run) + idle * .16;
    let El = add(Sh, Ry([Math.sin(a) * Math.cos(b), s * Math.sin(b), -Math.cos(a) * Math.cos(b)]), R.upper), d = Ry([Math.sin(a + e) * Math.cos(x), s * (Math.sin(b) * .5 - Math.sin(x) * .8), -Math.cos(a + e) * Math.cos(x)]); d = d.map(v => v / len(d));
    if (o.umbrella && s > 0) { const [q, w] = reach(Sh, on(Ch, c0, Rc, [1.55, 2.116, 12.95]), R.upper, R.fore, [-.2, .5, -1]); El = q; d = sub(w, q); const l = len(d); d = d.map(v => v / l); }
    const Wr = add(El, d, R.fore), sd = Ry([0, 1, 0]), hd = [d[0], d[1] - s * .06, d[2]], hl = len(hd);
    put('upperarm_' + k, Sh, El, add(Sh, sd)); put('forearm_' + k, El, Wr, add(El, sd)); put('hand_' + k, Wr, add(Wr, hd, R.hand / hl), add(Wr, sd));
  }
  return out;
}
