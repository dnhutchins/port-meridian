// The player's own figure (v25.8, docs/PEOPLE-DESIGN.md): an open zip jacket over a tee, a belt, jeans, laced boots and
// short dark hair, as solid forms (figure.mjs) round the skeleton of apps/client/src/people.js in its rest pose.
// playerParts(level) gives the parts make-people.mjs writes: corners with a place, normal, colour, finish and weights.
import { BONE, restJoints } from '../apps/client/src/people.js';
import { clamp, ss, mix, join, cut, both, limb, egg, oval, noise, surface, trim, simplify, gradient, open } from './figure.mjs';
import { curve } from './shell.mjs';

const J = restJoints('hero'), at = (n, e = 0) => { const q = J[BONE[n]][e]; return [q.x, q.y, q.z]; };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = v => Math.hypot(...v);
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
// Everything is written for the right side (y over 0) and mirrored; the noise of the folds is not, so no two sides match.
const SH = at('upperarm_r'), EL = at('forearm_r'), WR = at('hand_r'), HIP = at('thigh_r'), KN = at('shin_r'), AN = at('foot_r'), HD = at('head');
const UA = norm(sub(EL, SH)), FA = norm(sub(WR, EL)), LU = len(sub(EL, SH)), LF = len(sub(WR, EL));
export const FINISH = { cloth: 1, skin: 2, hair: 3, denim: 4, leather: 5, eye: 6, metal: 7, rib: 8 };

// ---- the body ----
const TW = curve([[7.3, 1.2], [7.9, 1.6], [8.5, 1.72], [9.3, 1.62], [10.3, 1.42], [11.2, 1.52], [12.2, 1.72], [13.0, 1.72], [13.6, 1.3], [14.1, .74], [14.6, .55]]);
const TF = curve([[7.3, .6], [7.9, .86], [8.5, .95], [9.3, .98], [10.3, .92], [11.2, 1.0], [12.2, 1.14], [13.0, 1.02], [13.6, .68], [14.1, .5], [14.6, .5]]);
const TB = curve([[7.3, .7], [7.9, 1.0], [8.5, 1.1], [9.3, .95], [10.3, .82], [11.2, .92], [12.2, 1.08], [13.0, 1.06], [13.6, .86], [14.1, .66], [14.6, .55]]);
const trunk = (x, y, z, g = 0) => { const q = clamp(z, 7.3, 14.6), d = oval(x - .04, y, TW(q) + g, TF(q) + g, TB(q) + g) * .93, o = Math.abs(z - q); return o > 0 ? Math.hypot(Math.max(d, 0), o) + Math.min(d, 0) : d; };
const trap = limb([-.12, .45, 14.0], [-.02, 1.7, 13.5], .34, .3), neckF = limb([-.05, 0, 13.3], [.1, 0, 15.0], .66, .56);
const upperArm = limb(add(SH, [0, -.08, -.08]), EL, .54, .42), foreA = limb(EL, add(EL, FA, LF * .3), .43, .46), foreB = limb(add(EL, FA, LF * .3), WR, .46, .3);
const arm = (x, y, z, g = 0) => join(join(upperArm(x, y, z) - g, foreA(x, y, z) - g, .2), foreB(x, y, z) - g, .2);
const thigh = limb(add(HIP, [0, -.04, -.1]), add(KN, [.05, 0, .1]), .93, .6), shin = limb(add(KN, [.03, 0, 0]), AN, .58, .42), calf = egg(add(KN, [-.16, .02, -1.05]), [.52, .55, 1.15]), seat = egg([-.52, .74, 8.15], [.72, .82, .86]);
const leg = (x, y, z) => join(join(thigh(x, y, z), shin(x, y, z), .3), calf(x, y, z), .3);

// ---- folds: ridges that run round or across a limb where the cloth gathers. (u: along, v: round, in units)
const ridge = (u, v, s, seed) => { const n = noise(u * s + seed, v * s * .45 + seed * 1.7, seed * 3.1); return 1 - Math.min(1, Math.abs(n) * 2.6); };
const along = (p, A, D) => (p[0] - A[0]) * D[0] + (p[1] - A[1]) * D[1] + (p[2] - A[2]) * D[2];

// ---- the jacket ----
const HEM = 8.95, NECK = [.02, 0, 13.75];
const JW = curve([[8.4, 1.84], [8.95, 1.84], [9.35, 1.86], [9.6, 1.92], [10.6, 1.86], [11.6, 1.88], [12.5, 1.96], [13.1, 1.84], [13.6, 1.36], [14.1, .86], [14.6, .7]]);
const JF = curve([[8.4, 1.28], [8.95, 1.28], [9.35, 1.29], [9.6, 1.38], [10.6, 1.24], [11.6, 1.28], [12.5, 1.36], [13.1, 1.18], [13.6, .84], [14.1, .66], [14.6, .64]]);
const JB = curve([[8.4, 1.32], [8.95, 1.3], [9.35, 1.3], [9.6, 1.38], [10.6, 1.2], [11.6, 1.22], [12.5, 1.32], [13.1, 1.26], [13.6, 1.0], [14.1, .78], [14.6, .7]]);
const gap = z => mix(.42, .74, ss(9.2, 13.2, z));   // half the opening's width
function jacketOut(x, y, z) {
  const Y = Math.abs(y), p = [x, Y, z], sd = y < 0 ? 40 : 0, q = clamp(z, 8.4, 14.6);
  let t = oval(x - .03, y, JW(q), JF(q), JB(q)) * .93; if (z < 8.4) t = Math.max(t, 8.4 - z);
  const ua = along(p, SH, UA), fa = along(p, EL, FA), a = Math.atan2(x - SH[0], (Y - SH[1]) * UA[2] * -1 + (z - SH[2]) * UA[1]);
  // the body's folds: soft drapes from the armpits, and the blouse gathered over the hem
  const gather = Math.exp(-(((z - 9.75) / .42) ** 2)), side = ss(.5, 1.5, Y);
  t -= .055 * gather * ridge(Math.atan2(y, x) * 3.4, z * .5, 1.1, 5) + .045 * side * ss(13, 11.8, z) * ss(9.6, 10.4, z) * ridge(z * 1.1 - Y * .9 + (x > 0 ? .3 : -.3), x, .95, 11 + sd);
  // a sleeve: roomy, bunched at the elbow and over the cuff
  const el = Math.exp(-(((ua - LU) / .75) ** 2)), wr = Math.exp(-(((fa - LF * .72) / .5) ** 2)), sl = ss(.7, 1.6, ua);
  const f = (.075 * el + .035 * sl) * ridge(ua + Math.sin(a) * .35, a * .8, 1.7, 21 + sd) + (.085 * wr) * ridge(fa + Math.sin(a + 1) * .25, a * .7, 2.3, 31 + sd);
  const s1 = upperArm(x, Y, z) - .15, s2 = foreA(x, Y, z) - .14, s3 = foreB(x, Y, z) - .15 - .06 * wr;
  const s = join(join(s1, s2, .25), s3, .25) - f;
  let d = join(t, s, .6); d = join(d, trap(x, Y, z) - .13, .5);
  // the ribbed cuff and hem draw in
  return d;
}
const slit = (x, y, z) => x < -.1 ? 9 : Math.abs(y + .02) - gap(z);   // the opening down the front
const cuffAt = (x, y, z) => along([x, Math.abs(y), z], EL, FA) - (LF - .12);
function jacket(x, y, z) {
  const Y = Math.abs(y), o = jacketOut(x, y, z);
  let d = Math.max(o, -(o + .13)); if (Y < 2.4) d = both(d, HEM - z, .06); if (z > 13) d = cut(d, Math.max(Math.hypot(x + .02, y / 1.02) - .8, 13.35 - z), .06);
  if (Math.abs(y) < 1.4) d = cut(d, slit(x, y, z), .07);
  // sleeves end at the wrist
  const c = cuffAt(x, y, z); if (Y > 2) d = both(d, c, .06);
  // seams pressed in: the hem and cuff bands
  const band = Y < 2.1 ? Math.exp(-(((z - 9.38) / .04) ** 2)) : 0, cb = Y > 2 ? Math.exp(-(((c + .42) / .04) ** 2)) : 0;
  return d + .035 * Math.max(band, cb);
}
// the collar: a band that stands up round the neck and folds outward, open at the front with the points apart
function collar(x, y, z) {
  const cx = x + .02, a = Math.atan2(y, cx), fr = ss(2.2, .5, Math.abs(a)), base = 13.72 - fr * .38 + ss(1.2, 2.6, Math.abs(a)) * .28, h = z - base;
  const flare = .8 + .16 * h + fr * .1, r = Math.hypot(cx / (1 + .1 * fr), y / 1.02) - flare, d = Math.abs(r) - .055;
  let q = both(d, Math.abs(h - .3) - .4, .06);
  return cut(q, x > 0 ? Math.abs(y) - .3 - .32 * h : 9, .06);
}
// ---- the tee ----
const tee = (x, y, z) => { let d = trunk(x, y, z, .07) - .03 * ridge(z * .7 + y * .3, y, .9, 51) * ss(12.5, 11, z); d = both(d, z - (13.86 - .42 * ss(.8, 0, Math.abs(y)) * (x > 0 ? 1 : 0)), .05); return cut(d, neckF(x, y, z) - .06, .05); };
const teeRib = (x, y, z) => { const zc = 13.78 - .36 * ss(-.2, .8, x), r = Math.hypot((x - .04) / 1.02, y) - .74; return Math.hypot(r, (z - zc) * .8) - .062; };

// ---- jeans, belt ----
function jeans(x, y, z) {
  const Y = Math.abs(y), sd = y < 0 ? 40 : 0, a = Math.atan2(x, Y - HIP[1]);
  const kn = Math.exp(-(((z - KN[2]) / .7) ** 2)), an = Math.exp(-(((z - 1.45) / .45) ** 2)), up = Math.exp(-(((z - 7.6) / .5) ** 2));
  let l = join(thigh(x, Y, z) - .06, limb1(x, Y, z), .3);
  l -= (.05 * kn + .02) * ridge(z + Math.sin(a) * .4, a, 1.5, 61 + sd) + .11 * an * ridge(z * 1.1 + Math.sin(a + sd) * .22, a * .6, 2.3, 71 + sd);
  let t = trunk(x, y, z, .06); t = join(t, seat(x, Y, z) - .05, .3);
  let d = join(t, l, .28);
  d -= .05 * up * ss(.25, .6, x) * ridge(Y * 1.3 + z * .9, z, 1.6, 81 + sd);            // creases fanning from the crotch
  d += .035 * Math.exp(-((y / .05) ** 2)) * ss(7.5, 7.9, z);                             // the middle seam
  d += .028 * Math.exp(-(((Math.hypot(x - 1.0, (Y - 1.35) * .9) + (z - 9.35) * .35 - .62) / .05) ** 2)) * ss(8.35, 8.6, z) * ss(0, .2, x);   // front pockets
  d = both(d, z - 9.72, .08);
  const hem = 1.02 + .12 * ss(.3, -.4, x); return both(d, hem - z, .08);
}
const limb1 = (() => { const f = limb(add(KN, [.04, 0, 0]), add(AN, [-.02, 0, .35]), .63, .6), c = egg(add(KN, [-.14, .02, -1.0]), [.56, .58, 1.1]); return (x, y, z) => join(f(x, y, z), c(x, y, z), .35); })();
const belt = (x, y, z) => { const o = trunk(x, y, z, .06), d = Math.max(o - .11, -(o + .05)); return both(d, Math.abs(z - 9.5) - .17, .04); };
function buckle(x, y, z) { const X = x - 1.2, a = Math.max(Math.abs(y) - .26, Math.abs(z - 9.5) - .21), b = Math.max(Math.abs(y) - .18, Math.abs(z - 9.5) - .13); return Math.min(both(both(a, -b, .03), Math.abs(X) - .05, .04), Math.max(Math.abs(y - .05) - .16, Math.abs(z - 9.5) - .03, Math.abs(X - .03) - .04)); }

// ---- a boot (the right one; x, y from the ankle, z from the ground) ----
const bootShaft = limb([-.05, 0, 1.75], [-.04, 0, .8], .47, .48), bootHeel = egg([-.28, 0, .52], [.5, .44, .56]), bootIn = limb([.12, 0, .82], [1.05, .02, .52], .47, .4), bootToe = egg([1.3, .03, .47], [.62, .52, .38]), bootBall = egg([.85, .04, .4], [.75, .54, .34]);
const plan = (x, y) => { const c = (cx, cy, r) => Math.hypot(x - cx, y - cy) - r; let d = join(c(-.32, 0, .45), c(1.0, .05, .54), .9); d = join(d, c(1.42, .05, .47), .35); const w = Math.max(Math.abs(y - .02) - .38, Math.abs(x - .3) - .7); return Math.min(d, w); };
function bootUp(x, y, z) {
  let d = join(bootShaft(x, y, z), bootHeel(x, y, z), .35); d = join(d, bootIn(x, y, z), .4); d = join(d, bootToe(x, y, z), .35); d = join(d, bootBall(x, y, z), .35);
  d += .03 * Math.exp(-(((x - .98 - .1 * z) / .035) ** 2)) * ss(.5, .7, z);                    // the toe cap's seam
  d -= .03 * Math.exp(-(((x - .62) / .12) ** 2)) * ss(.55, .75, z) * ridge(x * 2 + z, y, 3, 91);   // it creases where it bends
  d = both(d, z - 1.7, .06); return Math.max(d, .2 - z);
}
const bootSole = (x, y, z) => { const h = ss(-.02, .06, x) * ss(.5, .3, x) * .12, tip = ss(1.1, 1.95, x) * .07; return both(plan(x, y) - .035, Math.abs(z - .16 - h * .5 - tip * .5) - (.16 - h * .5 - tip * .4), .05); };
const LACES = [0, 1, 2, 3, 4].map(i => { const t = i / 4, x = mix(.8, .42, t), z = mix(.94, 1.42, t); return [limb([x - .03, -.2, z - .05], [x, .2, z], .032, .032), limb([x, -.2, z], [x - .03, .2, z - .05], .032, .032)]; }).flat();
const laces = (x, y, z) => { let d = 9; for (const f of LACES) d = Math.min(d, f(x, y, z)); return d; };

// ---- the head (its own frame: from the middle of the head, level with the eyes) ----
const H0 = [HD[0], 0, HD[2] - .02], EYE = [.7, .315, .02], ER = .135;
const skull = egg([-.1, 0, .3], [.99, .775, .88]), face = egg([.26, 0, -.34], [.62, .585, .82]), chin = egg([.72, 0, -.98], [.17, .21, .16]);
const jawL = limb([.02, .47, -.58], [.6, .18, -1.0], .14, .15), cheek = egg([.52, .43, -.2], [.23, .2, .17]), brow = limb([.8, .12, .2], [.62, .5, .2], .1, .09), socket = egg([.96, .31, .03], [.2, .18, .13]);
const bridge = limb([.86, 0, .1], [1.0, 0, -.3], .075, .085), tip = egg([1.035, 0, -.345], [.105, .1, .09]), wing = egg([.93, .105, -.385], [.11, .07, .07]), nostril = egg([.985, .055, -.46], [.055, .033, .05]);
const muzzle = egg([.7, 0, -.64], [.225, .32, .26]), lipU = egg([.888, .07, -.6], [.055, .2, .055]), lipL = egg([.884, 0, -.72], [.068, .22, .066]), lipGap = limb([.96, 0, -.657], [.83, .27, -.668], .012, .008);
const earAx = [norm([.94, -.3, .12]), norm([.3, .95, 0]), norm([-.12, .03, .99])], ear = egg([-.06, .755, -.08], [.16, .055, .265], earAx), concha = egg([-.015, .815, -.07], [.09, .05, .165], earAx);
const scm = limb([-.2, .52, -.55], [.3, .16, -2.0], .13, .1), nape = limb([-.36, 0, -.5], [-.16, 0, -2.2], .47, .58), gullet = limb([.12, 0, -.9], [.1, 0, -2.2], .4, .46), apple = egg([.5, 0, -1.42], [.1, .09, .13]);
const lidZ = y => { const t = (y - EYE[1]) / .152; return 1 - t * t; };
const eyeSlit = (y, z) => { const k = lidZ(y), m = .012 + (y - EYE[1]) * .12; return z > m ? z - m - .05 * k : m - z - .034 * k; };   // under 0 between the lids
export function headF(x, y, z) {
  const Y = Math.abs(y);
  let d = join(skull(x, y, z), face(x, y, z), .35); d = join(d, jawL(x, Y, z), .22); d = join(d, chin(x, y, z), .16); d = join(d, cheek(x, Y, z), .22); d = join(d, brow(x, Y, z), .14);
  d = join(d, muzzle(x, y, z), .2); d = cut(d, socket(x, Y, z), .12);
  const n = join(join(bridge(x, y, z), tip(x, y, z), .06), wing(x, Y, z), .045); d = join(d, n, .1); d = cut(d, nostril(x, Y, z), .03);
  d = join(d, lipU(x, Y, z), .03); d = join(d, lipL(x, y, z), .035); d = cut(d, lipGap(x, Y, z) + .004, .03);
  if (x > .3 && Math.abs(z) < .4) { const b = Math.hypot(x - EYE[0], Y - EYE[1], z - EYE[2]); d = join(d, b - ER - .024, .05); d = cut(d, Math.max(eyeSlit(Y, z), .1 - x + EYE[0] - .1), .012); }
  const e = cut(ear(x, Y, z), concha(x, Y, z), .05); d = join(d, e, .06);
  let nk = join(nape(x, y, z), gullet(x, y, z), .3); nk = join(nk, scm(x, Y, z), .16); nk = join(nk, apple(x, y, z), .12);
  return join(d, nk, .2);
}
const HS = .95, HX = x => (x - H0[0]) / HS, HZ = z => (z - H0[2]) / HS;   // (the head's own frame is written a little large)
const inHead = f => (x, y, z) => f(HX(x), y / HS, HZ(z)) * HS;
// how thick the hair stands over the skin at a place: under 0 outside the hairline
function hairT(x, y, z) {
  const Y = Math.abs(y), a = Math.atan2(Y, x + .1);   // 0 at the front, π at the back
  let line = curveLine(a); const jag = .05 * noise(a * 9 + 3 + (y < 0 ? 7 : 0), z * 3, 2) + .025 * noise(a * 24, z * 7, 5), h = z - line - jag;
  const len = mix(.045, .17, ss(.35, 1.05, z)) + .015 * ss(.6, .9, x) * ss(.6, .95, z) - .05 * ss(.55, .85, x);
  return clamp(h * .6, -.05, 1) < 0 ? h * .6 : len * ss(0, .22, h) + .004;
}
const curveLine = curve([[0, .7], [.35, .68], [.6, .6], [.85, .55], [1.02, .3], [1.12, .02], [1.28, -.16], [1.42, -.1], [1.5, .12], [1.75, .2], [1.98, .06], [2.15, -.3], [2.5, -.62], [3.2, -.7]]);
export function hairF(x, y, z) {
  if (z < -1 || Math.hypot(x, y, z) > 1.7) return .5;
  // locks: ridges running back from a parting on the left
  const top = ss(.35, .8, z), side = y + .28, u = (x * .9 + side * .35) * mix(.25, 1, 0), v = side * mix(1, 1.2, top) - x * .25;
  const lock = ridge(v * 1.5, u * 1.6, 2.6, 101) * .6 + ridge(v * 1.3 + 4, u * 1.5 + z * .6, 5.2, 111) * .4, low = ridge(Math.atan2(y, x) * 2.2, z * .8, 3.6, 121);
  const t = hairT(x, y, z); return headF2(x, y, z) - t - (t > .01 ? (.055 * top * lock + .018 * (1 - top) * low) * ss(.01, .07, t) : 0);
}
const headF2 = (x, y, z) => { let d = join(skull(x, y, z), face(x, y, z), .35); return join(d, nape(x, y, z), .3); };   // the head without its features
const browH = (x, y, z) => { const Y = Math.abs(y), t = (Y - .13) / .36, zc = .2 + .065 * Math.sin(clamp(t, 0, 1) * 2.4), w = .036 * ss(-.1, .15, t) * (1 - .65 * ss(.4, 1.05, t)) + .001; return both(headF(x, y, z) - .012 - .006 * noise(Y * 40, z * 14, 1), Math.max(Math.abs(z - zc) - w, Y - .5, .11 - Y, .3 - x), .01); };

// ---- a hand: palm, four fingers and a thumb, a little curled. d: along the fingers, o: away from the palm, t: to the thumb
const HD0 = norm(sub(at('hand_r', 1), WR)), HT = norm(sub([1, 0, 0], HD0.map(v => v * HD0[0]))), HO = cross(HT, HD0).map(v => v * (cross(HT, HD0)[1] > 0 ? 1 : -1));
const hp = (d, t, o) => add(add(add(WR, HD0, d), HT, t), HO, o);
const FING = [[.86, .27, .1, .27, .2, .17, .082], [.9, .09, .11, .31, .21, .18, .085], [.86, -.09, .1, .28, .2, .17, .08], [.78, -.25, .07, .21, .15, .14, .07]].map(([d, t, o, a, b, c, r], i) => {
  let p = hp(d, t, o), ang = .22 + i * .07; const seg = []; let r0 = r; const dir = t * .12;
  for (const L of [a, b, c]) { const v = add(add(HD0.map(q => q * Math.cos(ang)), HO, -Math.sin(ang)), HT, dir), q = add(p, v, L), r1 = r0 * .92; seg.push(limb(p, q, r0, r1)); p = q; r0 = r1; ang += .38; }
  return seg;
});
const THUMB = [limb(hp(.22, .2, -.02), hp(.52, .4, -.12), .15, .115), limb(hp(.52, .4, -.12), hp(.78, .47, -.2), .105, .092), limb(hp(.78, .47, -.2), hp(.98, .46, -.25), .09, .07)];
const PALM = [limb(hp(-.6, 0, 0), hp(.12, 0, .01), .25, .24), limb(hp(.3, .17, .02), hp(.84, .22, .08), .15, .115), limb(hp(.3, .02, .03), hp(.86, .07, .09), .16, .12), limb(hp(.3, -.13, .02), hp(.8, -.18, .06), .14, .1)], WRF = (p) => { const u = along(p, WR, HD0); return u; };
function hand(x, y, z) {
  let d = PALM[0](x, y, z); for (let i = 1; i < 4; i++) d = join(d, PALM[i](x, y, z), .14);
  for (const f of FING) d = join(d, Math.min(join(f[0](x, y, z), f[1](x, y, z), .03), f[2](x, y, z)), .045);
  let t = join(THUMB[0](x, y, z), THUMB[1](x, y, z), .05); t = Math.min(t, THUMB[2](x, y, z)); return join(d, t, .09);
}

// ---- which bones move a place ----
const W1 = b => [[BONE[b], 1]], blend = (A, B, t) => t <= 0 ? A : t >= 1 ? B : [...A.map(([b, w]) => [b, w * (1 - t)]), ...B.map(([b, w]) => [b, w * t])];
const K = y => y < 0 ? 'l' : 'r';
const wLeg = p => { const k = K(p[1]); return blend(blend(W1('foot_' + k), W1('shin_' + k), ss(.72, 1.15, p[2])), W1('thigh_' + k), ss(KN[2] - .62, KN[2] + .62, p[2] + .25 * (p[0] < 0 ? -p[0] : 0))); };
function wHips(p) {   // the pelvis, giving way to the thighs along the groin; the seat's crease and the crotch are shared by both
  const [x, y, z] = p, out = Math.abs(y), g = z - (8.2 + .3 * (out - .98)) + (x < 0 ? .35 : -.05), dn = 1 - ss(-.95, .55, g), rt = ss(-.5, .5, y), thighs = dn <= 0 ? null : blend(wLeg([x, -1, z]), wLeg([x, 1, z]), z > 6.9 ? rt : y > 0 ? 1 : 0);
  return thighs ? blend(W1('pelvis'), thighs, dn) : W1('pelvis');
}
const wTrunk = p => { const c = blend(blend(W1('pelvis'), W1('waist'), ss(8.7, 9.9, p[2])), W1('chest'), ss(10.0, 11.6, p[2])); return blend(c, W1('neck'), ss(13.9, 14.7, p[2]) * .7); };
function wJacket(p) {
  const Y = Math.abs(p[1]), q = [p[0], Y, p[2]], k = K(p[1]), ua = along(q, SH, UA), fa = along(q, EL, FA);
  const body = oval(p[0] - .03, p[1], JW(clamp(p[2], 8.4, 14.6)), JF(clamp(p[2], 8.4, 14.6)), JB(clamp(p[2], 8.4, 14.6))) * .93, slv = Math.min(upperArm(...q), foreA(...q), foreB(...q)) - .15;
  const a = ss(-.45, .4, body - slv) * ss(-.6, .75, ua), T = blend(wTrunk(p), W1('clavicle_' + k), .75 * ss(.5, 1.5, Y) * ss(11.6, 13.4, p[2])), A = blend(blend(W1('upperarm_' + k), W1('forearm_' + k), ss(-.55, .55, fa)), W1('hand_' + k), ss(LF - .3, LF + .3, fa) * .5);
  return blend(T, A, a);
}
const wHand = p => { const k = K(p[1]), u = along([p[0], Math.abs(p[1]), p[2]], WR, HD0); return blend(W1('forearm_' + k), W1('hand_' + k), ss(-.3, .25, u)); };
const wNeck = p => { const z = p[2] - H0[2] - .35 * clamp(p[0] - H0[0], -.6, .6); return blend(blend(W1('chest'), W1('neck'), ss(-2.3, -1.6, z)), W1('head'), ss(-1.45, -.85, z)); };
const wBoot = p => { const k = K(p[1]); return blend(blend(W1('foot_' + k), W1('toe_' + k), ss(.75, 1.35, p[0] - AN[0])), W1('shin_' + k), ss(.85, 1.35, p[2])); };

// ---- the pieces ----
const COL = { tee: hex('#e6e3db'), jeans: hex('#34496b'), belt: hex('#3a2a1e'), metal: hex('#b9b3a4'), boot: hex('#8a5f3a'), sole: hex('#2b2521'), lace: hex('#cdb98d'), white: hex('#e9e5df'), iris: hex('#5b4632'), pupil: hex('#0c0a09') };
const mul = (c, k) => c.map(v => clamp(v * k, 0, 1)), tint = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const mirror = f => (x, y, z) => f(x, Math.abs(y), z), DARK = [.62, .42, .38];
// the whole dressed figure, for the shade in its corners
const whole = (x, y, z) => { const Y = Math.abs(y); let d = Math.min(jacketOut(x, y, z), jeansFast(x, Y, z)); if (z > 13) d = Math.min(d, headF2(HX(x), y / HS, HZ(z))); if (z < 2) d = Math.min(d, bootUp(x, Y - AN[1], z)); return d; };
const jeansFast = (x, Y, z) => z > 9.8 ? 9 : join(trunk(x, Y, z, .06), join(thigh(x, Y, z) - .06, limb1(x, Y, z), .3), .28);
const lipAt = (x, y, z) => { const Y = Math.abs(y), u = z + .655; return ss(.275, .2, Y) * (u > 0 ? ss(.105, .06, u + Y * .2) : ss(-.14, -.09, u - Y * .24)) * ss(.8, .86, x); };
function skinCol(p) {
  const x = HX(p[0]), y = p[1] / HS, z = HZ(p[2]), Y = Math.abs(y); let c = [1, 1, 1];
  c = tint(c, [1, .84, .8], .55 * Math.exp(-(((Y - .42) / .2) ** 2) - ((z + .26) / .2) ** 2) * ss(.3, .6, x) + .5 * Math.exp(-((Y / .13) ** 2) - ((z + .36) / .1) ** 2) * ss(.9, 1.0, x) + .45 * ss(.7, .8, Y) * ss(.35, .1, x));
  const beard = ss(-.42, -.62, z) * ss(-1.35, -1.05, z) * ss(.05, .3, x + .15) * (1 - ss(.16, .02, Math.hypot(Y * .6, z + .66))) ;
  c = tint(c, [.72, .7, .72], .55 * Math.max(beard, .8 * ss(.24, .1, Y) * ss(-.46, -.5, z) * ss(-.62, -.57, z)));
  c = tint(c, [.86, .62, .58], .75 * lipAt(x, y, z));
  if (x > .5) { const s = eyeSlit(Y, z), q = Math.abs(Y - EYE[1]) < .17 ? Math.exp(-((Math.max(s, 0) / .02) ** 2)) : 0; c = tint(c, z > .02 ? [.16, .11, .1] : [.6, .42, .38], (z > .02 ? .9 : .5) * q); c = tint(c, [.8, .68, .66], .4 * Math.exp(-(((Y - .32) / .17) ** 2) - ((z + .1) / .06) ** 2)); }
  c = tint(c, DARK, .8 * ss(.022, .002, lipGap(x, Y, z)) * ss(.8, .86, x)); return tint(c, DARK, .8 * ss(.02, -.01, nostril(x, Y, z)));
}
const rib = (v, n) => .86 + .14 * Math.cos(v * n);
// what: the slot (people.js SLOTS), finish, form, box, step, colour (k: a multiplier on the person's colour), weights,
// triangles close and middle/far, care, keep (which triangles stay), field for the shade
const near = (x, y, z) => { const o = jacketOut(x, y, z), Y = Math.abs(y); return o > -.075 || (x > 0 && Math.abs(y) < gap(z) + .4) || z < HEM + .3 || z > 13.4 || (Y > 2 && cuffAt(x, y, z) > -.5); };
const PIECES = [
  ['base', 'skin', 'skin', inHead(headF), [-1.2, -1.05, 12.75], [1.45, 1.05, 17.1], .027, skinCol, wNeck, [3900, 200], (x, y, z) => { const a = HX(x), c = HZ(z), Y = Math.abs(y); return a > .4 && c > -.9 && c < .35 && Y < .55 ? 9 : c > -1.2 && a > 0 ? 3 : 1; }, (x, y, z) => { const X = HX(x), Q = HZ(z); return hairT(X, y / HS, Q) < .03 || headF2(X, y / HS, Q) > .06; }],
  ['base', 'skin', 'skin', mirror(hand), null, null, .034, p => { const u = along([p[0], Math.abs(p[1]), p[2]], WR, HD0); return tint([1, 1, 1], [.98, .8, .75], .45 * ss(1.1, 1.5, u)); }, wHand, [1500, 60], null, (x, y, z) => along([x, Math.abs(y), z], WR, HD0) > -.42],
  ['base', 'hair', 'hair', inHead(browH), [.4, -.6, 15.6], [1.25, .6, 16.2], .018, () => [.85, .85, .85], wNeck, [160, 0], null, (x, y, z) => headF(HX(x), y / HS, HZ(z)) > .004],
  ['hair_crop', 'hair', 'hair', inHead(hairF), [-1.4, -1.1, 14.8], [1.2, 1.1, 17.4], .036, p => mul([1, 1, 1], mix(.75, 1.1, ss(.0, .25, hairT(HX(p[0]), p[1] / HS, HZ(p[2]))))), wNeck, [1900, 90], null, (x, y, z) => hairT(HX(x), y / HS, HZ(z)) > -.012],
  ['top', 'top', p => (Math.abs(p[1]) < 2.1 && p[2] < 9.38) || (Math.abs(p[1]) > 2 && cuffAt(...p) > -.42) ? 'rib' : 'cloth', jacket, [-1.7, -4.9, 7.4], [1.7, 4.9, 14.6], .062, p => { const Y = Math.abs(p[1]), c = cuffAt(...p), band = (Y < 2.1 && p[2] < 9.38) || (Y > 2 && c > -.42); const v = Y > 2 ? Math.atan2(p[0] - WR[0], (Y - WR[1]) * -UA[2] + (p[2] - WR[2]) * UA[1]) * .4 : Math.atan2(p[1], p[0]) * 1.6; return mul([1, 1, 1], band ? .84 : 1 - .25 * Math.exp(-(((Math.abs(p[1] + .02) - gap(p[2]) - .1) / .05) ** 2)) * (p[0] > .3 ? 1 : 0)); }, wJacket, [2700, 160], (x, y, z) => Math.abs(y) < 1 && x > .3 ? 2 : 1, near],
  ['top', 'top', 'rib', collar, [-1.3, -1.3, 13.0], [1.4, 1.3, 14.9], .045, () => [.9, .9, .9], p => blend(W1('chest'), W1('neck'), ss(13.7, 14.6, p[2]) * .45), [450, 30]],
  ['top', 'own', 'cloth', tee, [.0, -1.25, 9.3], [1.6, 1.25, 14.1], .06, () => COL.tee, wTrunk, [300, 30], null, (x, y, z) => trunk(x, y, z, .07) > -.12 && Math.abs(y) < gap(z) + .35 && x > .15 && z > 9.4],
  ['top', 'own', 'cloth', teeRib, [-1.0, -1.0, 13.2], [1.0, 1.0, 14.1], .04, () => mul(COL.tee, .9), wTrunk, [160, 0]],
  ['legs', 'own', 'denim', jeans, [-1.7, -2.1, .9], [1.5, 2.1, 9.9], .062, p => { const Y = Math.abs(p[1]), worn = .3 * Math.exp(-(((p[2] - 6.4) / 1.3) ** 2)) * ss(.2, .8, p[0]) + .22 * Math.exp(-(((p[2] - 4.5) / .5) ** 2)) * ss(.1, .5, p[0]) + .15 * ss(-.7, -1.2, p[0]) * ss(7.2, 8, p[2]), seam = Math.exp(-(((p[0] - .02) / .045) ** 2)) * ss(1.2, 1.5, Y) * ss(9.3, 9, p[2]); return mul(tint(COL.jeans, [.5, .6, .72], worn), (1 - .25 * seam) * (p[2] < 1.2 ? .82 : 1)); }, wHips, [1800, 130], null, (x, y, z) => z < 9.66],
  ['legs', 'own', 'leather', belt, [-1.5, -2.0, 9.2], [1.4, 2.0, 9.8], .06, () => COL.belt, () => W1('pelvis'), [120, 0], null, (x, y, z) => trunk(x, y, z, .06) > .02 && x > .2 && Math.abs(y) < .66],
  ['legs', 'own', 'metal', buckle, [1.05, -.45, 9.2], [1.4, .45, 9.8], .028, () => COL.metal, () => W1('pelvis'), [140, 0]],
  ['legs', 'own', 'leather', (x, y, z) => bootUp(x - AN[0], Math.abs(y) - AN[1], z), [-.95, -1.75, .1], [2.2, 1.75, 1.8], .05, p => mul(COL.boot, mix(.72, 1, ss(.25, .7, p[2])) * (p[0] > .98 ? .93 : 1)), wBoot, [1000, 60], null, (x, y, z) => z > .22 && z < 1.62],
  ['legs', 'own', 'leather', (x, y, z) => bootSole(x - AN[0], Math.abs(y) - AN[1], z), [-.95, -1.75, -.1], [2.2, 1.75, .5], .045, p => mul(COL.sole, p[2] > .26 ? 1.5 : 1), wBoot, [400, 40]],
  ['legs', 'own', 'cloth', (x, y, z) => laces(x - AN[0], Math.abs(y) - AN[1], z), [.2, -1.35, .7], [1.0, 1.35, 1.6], .024, () => COL.lace, wBoot, [320, 0], null, (x, y, z) => bootUp(x - AN[0], Math.abs(y) - AN[1], z) > -.005],
];
{ const c = hp(.6, 0, 0), h = PIECES[1]; h[4] = [c[0] - 1.1, -(c[1] + 1.2), c[2] - 1.4]; h[5] = [c[0] + 1.1, c[1] + 1.2, c[2] + 1.5]; }

// an eyeball: a cap of rings that fall on the pupil's and the iris's edges
function eyes(far) {
  const out = [], A = [0, .14, .145, .3, .43, .445, .7, 1.1], C = [COL.pupil, COL.pupil, COL.iris, mul(COL.iris, 1.5), mul(COL.iris, .5), COL.white, COL.white, mul(COL.white, .75)], n = 14, V = [], T = [];
  for (const s of [-1, 1]) { const b = V.length;
    for (let j = 0; j < A.length; j++) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, d = norm([Math.cos(A[j]), Math.sin(A[j]) * Math.cos(a) + s * .03, Math.sin(A[j]) * Math.sin(a)]), g = clamp((d[2] + .1) * 2.2, 0, 1); V.push({ p: [H0[0] + (EYE[0] + d[0] * ER) * HS, (s * EYE[1] + d[1] * ER) * HS, H0[2] + (EYE[2] + d[2] * ER) * HS], n: d, c: mul(C[j], mix(1, .62, g)), f: FINISH.eye, w: W1('head') }); }
    for (let j = 0; j < A.length - 1; j++) for (let i = 0; i < n; i++) { const a = b + j * n + i, c = b + j * n + (i + 1) % n; T.push(a, a + n, c + n, a, c + n, c); } }
  return far ? [] : [['base', 'own', { V, T }]];
}
// level 0: close, 1: far
const MADE = new Map();
export function playerParts(level = 0) {
  if (MADE.has(level)) return MADE.get(level);
  const out = eyes(level);
  for (const [part, slot, fin, f, lo, hi, h, col, wt, want, care, keep] of PIECES) {
    if (!want[level]) continue;
    let M = surface(f, lo, hi, level ? Math.max(h, .06) : h); if (keep) M = trim(M, keep); M = simplify(M, want[level], care || undefined);
    const V = [];
    for (let i = 0; i < M.P.length; i += 3) { const p = [M.P[i], M.P[i + 1], M.P[i + 2]], g = gradient(f, ...p, level ? .05 : .012), n = [g[0], g[1], g[2]], o = mix(.45, 1, open(whole, add(p, n, .02), n, 1.1, .9)); V.push({ p, n, c: mul(col(p), o), f: FINISH[typeof fin === 'function' ? fin(p) : fin], w: wt(p) }); }
    out.push([part, slot, { V, T: M.T }]);
  }
  MADE.set(level, out); return out;
}
