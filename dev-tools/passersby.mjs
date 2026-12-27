// Everyone but the player (v25.9, docs/PEOPLE-DESIGN.md): four bodies as solid forms (figure.mjs), each with two faces and
// every garment and hair a person may wear, on the rigs 'man' and 'woman' of apps/client/src/people.js in the rest pose.
//   person-a a younger woman · person-b a younger man · person-c an older, heavier man · person-d an older, heavier woman
// A garment is the body moved out, cut and folded. A shirt is one form taken in two pieces, the trunk ('top') and its
// sleeves ('sleeve_long', or 'sleeve_short' with the bare arm), because a person's sleeves may be skin or cloth.
// The cast's own figures (cast.mjs) are made here too, from the same forms and `wardrobe`.
// passerParts(file, level): level 0 close, 1 middle, 2 far; the lesser levels are the close one thinned further.
import { BONE, restJoints } from '../apps/client/src/people.js';
import { clamp, ss, mix, join, cut, both, limb, egg, oval, noise, surface, trim, simplify, gradient, open } from './figure.mjs';
import { curve } from './shell.mjs';
import { FINISH } from './player.mjs';
import { CAST } from './cast.mjs';

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1);
const len = v => Math.hypot(...v), norm = v => { const l = len(v) || 1; return v.map(q => q / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const along = (p, A, D) => (p[0] - A[0]) * D[0] + (p[1] - A[1]) * D[1] + (p[2] - A[2]) * D[2];
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), mul = (c, k) => c.map(v => clamp(v * k, 0, 1)), tint = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const ridge = (u, v, s, seed) => 1 - Math.min(1, Math.abs(noise(u * s + seed, v * s * .45 + seed * 1.7, seed * 3.1)) * 2.6);
const bell = (x, c, w) => Math.exp(-(((x - c) / w) ** 2)), ONE = [1, 1, 1], DARK = [.62, .42, .38];
const W1 = b => [[BONE[b], 1]], blend = (A, B, t) => t <= 0 ? A : t >= 1 ? B : [...A.map(([b, w]) => [b, w * (1 - t)]), ...B.map(([b, w]) => [b, w * t])];
const K = y => y < 0 ? 'l' : 'r';

// ---- the four, as measures ----
const Z = [7.3, 7.9, 8.5, 9.3, 10.3, 11.2, 12.2, 13.0, 13.5, 14.0, 14.6], keys = v => curve(Z.map((z, i) => [z, v[i]]));
const MAN = { rig: 'man', w: [1.2, 1.58, 1.68, 1.56, 1.38, 1.48, 1.66, 1.64, 1.24, .74, .54], f: [.6, .86, .94, .96, .9, .98, 1.1, .98, .68, .5, .48], b: [.7, 1.0, 1.08, .93, .8, .9, 1.06, 1.02, .82, .62, .54], seat: [.7, .8, .84], bust: 0, arm: [.52, .41, .44, .29], leg: [.92, .59, .53, .41], hand: 1, neck: .55 };
const WOMAN = { rig: 'woman', w: [1.2, 1.62, 1.72, 1.46, 1.16, 1.24, 1.42, 1.4, 1.04, .6, .45], f: [.55, .8, .88, .86, .78, .84, .88, .82, .56, .42, .4], b: [.7, 1.02, 1.12, .9, .72, .78, .9, .88, .7, .52, .45], seat: [.76, .82, .86], bust: .5, arm: [.42, .335, .36, .235], leg: [.92, .55, .5, .37], hand: .88, neck: .45 };
const plus = (A, d) => ({ ...A, w: A.w.map((v, i) => v + d.w[i]), f: A.f.map((v, i) => v + d.f[i]), b: A.b.map((v, i) => v + (d.b ? d.b[i] : 0)), ...d.more });
const BODIES = {
  'person-a': WOMAN, 'person-b': MAN,
  'person-c': plus(MAN, { w: [.05, .12, .16, .24, .3, .24, .12, .06, .05, .03, .03], f: [.05, .12, .24, .44, .54, .4, .16, .06, .04, .04, .04], b: [0, .02, .06, .1, .1, .08, .06, .04, .02, .02, .02], more: { arm: [.57, .46, .48, .32], leg: [.98, .63, .56, .43], neck: .61 } }),
  'person-d': plus(WOMAN, { w: [.05, .12, .16, .22, .26, .22, .14, .08, .04, .03, .03], f: [.05, .1, .18, .3, .36, .28, .16, .08, .03, .03, .03], b: [.02, .06, .08, .12, .12, .1, .08, .05, .03, .02, .02], more: { bust: .58, arm: [.49, .39, .41, .26], leg: [.99, .6, .54, .4], neck: .49 } }),
};
// faces: jw the jaw's width, ch the chin's, cz how low the chin, nw and nl the nose's width and length, lp the lips, ey the
// eyes' opening, br the brow's weight, ck the cheekbones, old 0..1, beard
const FACES = {
  'person-a': [{ jw: .4, ch: .14, cz: -.93, nw: .86, nl: .9, lp: 1.12, ey: 1.18, br: .5, ck: 1.05, old: 0 }, { jw: .43, ch: .17, cz: -.9, nw: 1.1, nl: .82, lp: 1.4, ey: 1.08, br: .55, ck: 1.2, old: 0 }],
  'person-b': [{ jw: .47, ch: .2, cz: -.98, nw: 1, nl: 1, lp: .95, ey: 1, br: 1, ck: 1, old: .1 }, { jw: .44, ch: .17, cz: -1, nw: 1.25, nl: .96, lp: 1.3, ey: .98, br: .9, ck: 1.15, old: 0, beard: 1 }],
  'person-c': [{ jw: .54, ch: .22, cz: -.98, nw: 1.25, nl: 1.12, lp: .85, ey: .86, br: 1.1, ck: .9, old: .9 }, { jw: .5, ch: .2, cz: -1, nw: 1.1, nl: 1.2, lp: .8, ey: .85, br: 1.15, ck: .95, old: .7, beard: 2 }],
  'person-d': [{ jw: .46, ch: .17, cz: -.93, nw: 1.05, nl: 1, lp: .95, ey: 1, br: .6, ck: 1, old: .8 }, { jw: .48, ch: .16, cz: -.91, nw: 1.2, nl: .92, lp: 1.15, ey: .98, br: .6, ck: 1.1, old: .6, specs: true }],
};
export const PASSERS = Object.keys(BODIES);
// a cast figure's body: between the lighter and the heavier one
const between = (A, C, t) => { const o = { ...A }; for (const k of ['w', 'f', 'b', 'arm', 'leg', 'seat']) o[k] = A[k].map((v, i) => mix(v, C[k][i], t)); o.neck = mix(A.neck, C.neck, t); o.bust = mix(A.bust, C.bust, t); return o; };
const COL = { white: hex('#e9e5df'), iris: hex('#54402e'), pupil: hex('#0c0a09'), lace: hex('#e8e4da'), sole: hex('#3a3531'), rubber: hex('#a9a398'), button: hex('#2a2a2c'), frame: hex('#1d1b1c') };

function make(file) {
  const who = CAST[file], pair = who && (who.base === 'woman' ? ['person-a', 'person-d'] : ['person-b', 'person-c']);
  const B = who ? between(BODIES[pair[0]], BODIES[pair[1]], who.stout) : BODIES[file], fem = B.rig === 'woman', sd0 = who ? who.seed : { 'person-a': 200, 'person-b': 300, 'person-c': 400, 'person-d': 500 }[file], back = who ? who.line || 0 : file === 'person-c' ? 1 : 0;
  const J = restJoints(B.rig), at = (n, e = 0) => { const q = J[BONE[n]][e]; return [q.x, q.y, q.z]; };
  const SH = at('upperarm_r'), EL = at('forearm_r'), WR = at('hand_r'), HIP = at('thigh_r'), KN = at('shin_r'), AN = at('foot_r'), HD = at('head');
  const UA = norm(sub(EL, SH)), FA = norm(sub(WR, EL)), LU = len(sub(EL, SH)), LF = len(sub(WR, EL)), HD0 = norm(sub(at('hand_r', 1), WR));
  // ---- the body ----
  const Tw = keys(B.w), Tf = keys(B.f), Tb = keys(B.b), [a0, a1, a2, a3] = B.arm, [l0, l1, l2, l3] = B.leg;
  const trunk = (x, y, z, g = 0) => { const q = clamp(z, 7.3, 14.6), d = oval(x - .03, y, Tw(q) + g, Tf(q) + g, Tb(q) + g) * .93, o = Math.abs(z - q); return o > 0 ? Math.hypot(Math.max(d, 0), o) + Math.min(d, 0) : d; };
  const seat = egg([-.5, .72, 8.15], B.seat), bust = B.bust ? egg([.56, .52, 12.05], [B.bust, .5, .52]) : null, trap = limb([-.1, .4, SH[2] + .42], [-.02, SH[1] - .3, SH[2] - .02], B.neck * .55, .27);
  const torso = (x, y, z, g) => { const Y = Math.abs(y); let d = trunk(x, y, z, g); if (z < 9.8) d = join(d, seat(x, Y, z) - g, .3); if (bust && z > 10.6 && z < 13.6) d = join(d, bust(x, Y, z) - g * .8, .5); return join(d, trap(x, Y, z) - g, .4); };
  const upperA = limb(add(SH, [0, -.12, -.12]), EL, a0, a1), foreA = limb(EL, add(EL, FA, LF * .3), a1, a2), foreB = limb(add(EL, FA, LF * .3), WR, a2, a3);
  const arm = (x, y, z, g = 0) => join(join(upperA(x, y, z), foreA(x, y, z), .2), foreB(x, y, z), .2) - g;
  const thigh = limb(add(HIP, [0, -.03, -.1]), add(KN, [.05, 0, .1]), l0, l1), shin = limb(add(KN, [.03, 0, 0]), AN, l1 * .95, l3 * .85), calf = egg(add(KN, [-.15, .02, -1.05]), [l2 * .92, l2, 1.15]);
  const bareLeg = (x, y, z) => join(join(thigh(x, y, z), shin(x, y, z), .3), calf(x, y, z), .3);
  const neckF = limb([-.05, 0, 13.2], [.08, 0, 15.0], B.neck + .1, B.neck);
  const uaOf = (x, y, z) => along([x, Math.abs(y), z], SH, UA), faOf = (x, y, z) => along([x, Math.abs(y), z], EL, FA), turn = (x, y, z) => Math.atan2(x - SH[0], (Math.abs(y) - SH[1]) * -UA[2] + (z - SH[2]) * UA[1]);
  const sleeveFold = (x, y, z, k, sd) => { const u = uaOf(x, y, z), f = faOf(x, y, z), a = turn(x, y, z); return k * ((.07 * bell(u, LU, .75) + .03 * ss(.7, 1.6, u)) * ridge(u + Math.sin(a) * .35, a * .8, 1.7, sd + 21) + .06 * bell(f, LF * .74, .5) * ridge(f + Math.sin(a + 1) * .25, a * .7, 2.3, sd + 31)); };
  const drape = (x, y, z, k, sd) => k * ss(.4, 1.3, Math.abs(y)) * ss(13, 11.8, z) * ss(8.8, 9.6, z) * ridge(z * 1.1 - Math.abs(y) * .9 + (x > 0 ? .3 : -.3), x, .95, sd + 11);
  const side = y => sd0 + (y < 0 ? 40 : 0);

  // ---- garments ----
  const seam = LU * .16, NK = SH[2] + .2;   // the height of a round neck's edge
  const collarRing = (x, y, z, r, zc, dip, t) => { const c = zc - dip * ss(-.2, .8, x); return Math.hypot(Math.hypot((x - .03) / 1.02, y) - r, (z - c) * .8) - t; };
  const neckCut = (d, x, y, z, g) => z > 12.6 ? cut(d, Math.max(Math.hypot((x - .03) / 1.04, y) - (B.neck + g), NK - .42 * ss(-.3, .8, x) - .5 - z), .05) : d;
  function shirt(x, y, z, short) {
    const Y = Math.abs(y), sd = side(y);
    let t = torso(x, y, z, .13 + .05 * bell(z, 9.2, .7)) - drape(x, y, z, .05, sd) - .03 * bell(z, 9.5, .6) * ridge(Math.atan2(y, x) * 3, z, 1.2, sd0);
    let s = arm(x, Y, z, short ? .12 + .05 * ss(.3, 1.2, uaOf(x, y, z)) : .09) - (short ? 0 : sleeveFold(x, y, z, .8, sd));
    s = both(s, short ? uaOf(x, y, z) - LU * .56 : faOf(x, y, z) - (LF - .06), .05);
    let d = join(t, s, .62); if (Y < 2.2) d = both(d, 8.78 + .1 * ss(1.0, 1.7, Y) - z, .06);
    return z > 12.6 ? neckCut(join(d, collarRing(x, y, z, B.neck + .16, NK - .02, .42, .065), .04), x, y, z, .13) : d;
  }
  const bareArm = (x, y, z) => arm(x, Math.abs(y), z, 0);
  function hoodie(x, y, z) {
    const Y = Math.abs(y), sd = side(y);
    let t = torso(x, y, z, mix(.24, .15, bell(z, 8.85, .35))) - drape(x, y, z, .06, sd) - .06 * bell(z, 9.5, .4) * ridge(Math.atan2(y, x) * 3.4, z * .5, 1.1, sd0 + 5);
    let s = arm(x, Y, z, .19 - .08 * ss(LF - .5, LF - .3, faOf(x, y, z))) - sleeveFold(x, y, z, 1, sd); s = both(s, faOf(x, y, z) - (LF - .02), .05);
    let d = join(t, s, .7); if (Y < 2.3) d = both(d, 8.62 - z, .06);
    if (x > .5 && z < 11) d -= .045 * ss(.03, -.03, Math.max(Y - .95 + .35 * ss(9.9, 10.7, z), Math.abs(z - 10.05) - .68));   // the pocket
    return z > 12.6 ? neckCut(join(d, hoodDown(x, y, z), .12), x, y, z, .18) : d;
  }
  const hoodDown = (x, y, z) => { const a = Math.atan2(y, x + .1), bk = ss(.5, 2.6, Math.abs(a)), r = Math.hypot(x + .1, y) - (B.neck + .3 + .12 * bk), h = z - (NK - .3 + .28 * bk); return (Math.hypot(r / (.16 + .16 * bk), h / (.2 + .16 * bk)) - 1) * (.16 + .16 * bk) - .03 * ridge(a * 2.4, h, 1.4, sd0 + 7); };
  const strings = (() => { const f = limb([1.0, .26, NK - .55], [Math.max(1.32, Tf(12.1) + .3 + B.bust * .45), .3, 12.0], .032, .03); return (x, y, z) => f(x, Math.abs(y), z); })();
  // a coat to the knee, buttoned, with a turned-down collar and lapels
  const HEM = KN[2] - .25, CW = z => mix(Tw(8.6) + .38, Tw(8.6) + .78, ss(8.8, HEM, z)), CF = z => mix(Math.max(Tf(9.3), Tf(8.6)) + .3, Tf(8.6) + .62, ss(8.8, HEM, z)), CB = z => mix(Tb(8.6) + .42, Tb(8.6) + .72, ss(8.8, HEM, z));
  function coat(x, y, z) {
    const Y = Math.abs(y), sd = side(y), a = Math.atan2(y, x);
    let t = torso(x, y, Math.max(z, 8.9), .27) - drape(x, y, z, .05, sd);
    if (z < 11) { const q = clamp(z, HEM, 8.9), h = oval(x - .02, y, CW(q), CF(q), CB(q)) * .95 - .06 * ss(8.4, 5.5, z) * Math.sin(a * 7 + sd0) * (x < .5 ? 1 : .3); t = join(t + Math.max(0, 8.9 - z), h + Math.max(0, z - 8.9) * .7, .5); }
    let s = arm(x, Y, z, .22) - sleeveFold(x, y, z, .9, sd); s = both(s, faOf(x, y, z) - (LF + .04), .05);
    let d = join(t, s, .7); if (Y < 2.6) d = both(d, HEM - z, .06); d = neckCut(d, x, y, z, .14);
    if (x > .4) d += .035 * bell(y, .12, .03) * ss(12.5, 12.2, z);                               // the edge that buttons over
    return d;
  }
  function lapels(x, y, z) {   // lying on the coat
    const Y = Math.abs(y), c = coat(x, y, z); if (z < 11 || c > .4) return Math.max(c, .1);
    const v = x > 0 ? both(Math.abs(Y - .12 - (z - 12.0) * .42) - (.12 + .16 * ss(12.0, 13.2, z)), 12.02 - z, .04) : 9, r = Math.hypot(x + .02, y), n = both(Math.abs(r - (B.neck + .42)) - .36, Math.abs(z - NK + .04 + .3 * ss(-.3, .9, x)) - .28, .08);
    return Math.min(both(c - .075, v, .04), cut(both(c - .16, n, .05), x > .3 ? Y - .16 : 9, .04));
  }
  const buttons = (() => { const L = [0, 1, 2, 3].map(i => 11.7 - i * .95); return (x, y, z) => { let d = 9; for (const h of L) d = Math.min(d, Math.max(Math.hypot(y + .06, z - h) - .085, Math.abs(coat(x, y, z)) - .04)); return x > 0 ? d : 9; }; })();
  // skirts: from the waist, over the hips, hanging in soft folds
  const SKH = KN[2] + .62, DRH = KN[2] - .9, skirtAt = (x, y, z, hem, fl) => { const q = clamp(z, hem, 9.9), k = ss(8.4, hem, q), g = q > 8.4 ? .14 : .16; const d = oval(x - .02, y, mix(Math.max(Tw(Math.max(q, 8.4)), .3) + g, Tw(8.4) + fl, k), mix(Tf(Math.max(q, 8.4)) + g, Tf(8.4) + fl * .8, k), mix(Tb(Math.max(q, 8.4)) + g + .1 * bell(q, 8.4, .5), Tb(8.4) + fl * .7, k)) * .95; return d - fl * .075 * k * Math.sin(Math.atan2(y, x) * 9 + sd0); };
  const skirt = (x, y, z) => both(both(skirtAt(x, y, z, SKH, .34), SKH - z, .05), z - 9.7, .05);
  function dress(x, y, z) { let d = torso(x, y, Math.max(z, 8.9), .13) - drape(x, y, z, .03, side(y)); if (z < 11) d = join(d + Math.max(0, 8.9 - z), skirtAt(x, y, Math.min(z, 8.9), DRH, .72) + Math.max(0, z - 8.9) * .7, .4); const s = both(arm(x, Math.abs(y), z, .12 + .05 * ss(.3, 1.2, uaOf(x, y, z))), uaOf(x, y, z) - seam - .2, .04); d = join(d, s, .62); d = both(d, DRH - z, .05); return z > 12.6 ? neckCut(join(d, collarRing(x, y, z, B.neck + .18, NK - .02, .44, .055), .04), x, y, z, .15) : d; }
  // trousers
  const cuffL = limb(add(KN, [.04, 0, 0]), add(AN, [-.03, 0, .1]), l1 + .05, l3 + (fem ? .1 : .15)), calfT = egg(add(KN, [-.13, .02, -1.0]), [l2 * .98, l2 + .04, 1.1]);
  function trousers(x, y, z) {
    const Y = Math.abs(y), sd = side(y), a = Math.atan2(x, Y - HIP[1]);
    let l = join(thigh(x, Y, z) - .06, join(cuffL(x, Y, z), calfT(x, Y, z), .35), .3);
    l -= (.045 * bell(z, KN[2], .7) + .02) * ridge(z + Math.sin(a) * .4, a, 1.5, sd + 61) + .08 * bell(z, 1.2, .45) * ridge(z * 1.1 + Math.sin(a + sd) * .22, a * .6, 2.3, sd + 71);
    let d = join(join(trunk(x, y, z, .05), seat(x, Y, z) - .05, .3), l, .26);
    d -= .045 * bell(z, 7.6, .5) * ss(.25, .6, x) * ridge(Y * 1.3 + z * .9, z, 1.6, sd + 81); d += .03 * bell(y, 0, .05) * ss(7.5, 7.9, z);
    return both(both(d, z - 9.5, .06), .72 + .1 * ss(.3, -.4, x) - z, .06);
  }
  const legsBare = (x, y, z) => both(bareLeg(x, Math.abs(y), z), z - 8.0, .05);
  // shoes: from the ankle, the ground at z 0
  const k0 = fem ? .9 : 1, heel = egg([-.27, 0, .5], [.44 * k0, .38 * k0, .46]), inst = limb([.02, 0, .72], [1.0 * k0, .02, .42], .37 * k0, .33 * k0), toe = egg([1.2 * k0, .03, .38], [.6 * k0, .43 * k0, .28]), ball = egg([.8 * k0, .03, .35], [.7 * k0, .46 * k0, .26]);
  const shoeUp = (x, y, z) => { let d = join(join(heel(x, y, z), inst(x, y, z), .35), join(toe(x, y, z), ball(x, y, z), .3), .35); d += .025 * bell(x, 1.12 * k0 - .1 * z, .035) * ss(.4, .55, z); d = both(d, z - (.86 - .16 * ss(-.1, .4, x)), .05); return Math.max(d, .14 - z); };
  const shoe = (x, y, z) => shoeUp(x - AN[0], Math.abs(y) - AN[1], z);
  const sole = (x, y, z) => { const X = x - AN[0], Q = Math.abs(y) - AN[1], c = (cx, cy, r) => Math.hypot(X - cx, Q - cy) - r; let d = join(join(c(-.3, 0, .39 * k0), c(.92 * k0, .04, .46 * k0), .9), c(1.32 * k0, .05, .39 * k0), .35); d = Math.min(d, Math.max(Math.abs(Q - .02) - .3 * k0, Math.abs(X - .3) - .65)); return both(d - .02, Math.abs(z - .11) - .11, .05); };
  // ---- the hand ----
  const HT = norm(sub([1, 0, 0], HD0.map(v => v * HD0[0]))), oc = cross(HT, HD0), HO = oc.map(v => v * (oc[1] > 0 ? 1 : -1)), hs = B.hand, hp = (d, t, o) => add(add(add(WR, HD0, d * hs), HT, t * hs), HO, o * hs);
  const FING = [[.86, .27, .1, .27, .2, .17, .078], [.9, .09, .11, .31, .21, .18, .081], [.86, -.09, .1, .28, .2, .17, .076], [.78, -.25, .07, .21, .15, .14, .066]].map(([d, t, o, a, b, c, r], i) => { let p = hp(d, t, o), an = .22 + i * .07; const seg = []; let r0 = r * hs; for (const L of [a, b, c]) { const v = add(add(HD0.map(q => q * Math.cos(an)), HO, -Math.sin(an)), HT, t * .12), q = add(p, v, L * hs), r1 = r0 * .92; seg.push(limb(p, q, r0, r1)); p = q; r0 = r1; an += .38; } return seg; });
  const PALM = [limb(hp(-.6, 0, 0), hp(.12, 0, .01), a3 * 1.02, .225 * hs), limb(hp(.3, .17, .02), hp(.84, .22, .08), .15 * hs, .11 * hs), limb(hp(.3, .02, .03), hp(.86, .07, .09), .155 * hs, .115 * hs), limb(hp(.3, -.13, .02), hp(.8, -.18, .06), .135 * hs, .096 * hs)], TH = [limb(hp(.22, .2, -.02), hp(.52, .4, -.12), .14 * hs, .108 * hs), limb(hp(.52, .4, -.12), hp(.78, .47, -.2), .098 * hs, .086 * hs), limb(hp(.78, .47, -.2), hp(.98, .46, -.25), .085 * hs, .066 * hs)];
  const hand = (x, yy, z) => { const y = Math.abs(yy); let d = PALM[0](x, y, z); for (let i = 1; i < 4; i++) d = join(d, PALM[i](x, y, z), .13); for (const f of FING) d = join(d, Math.min(join(f[0](x, y, z), f[1](x, y, z), .03), f[2](x, y, z)), .045); return join(d, Math.min(join(TH[0](x, y, z), TH[1](x, y, z), .05), TH[2](x, y, z)), .08); };

  // ---- the head, in its own frame (as player.mjs) ----
  const HS = fem ? .93 : .96, H0 = [HD[0] + .03, 0, HD[2] - (fem ? .47 : .36)], HX = x => (x - H0[0]) / HS, HZ = z => (z - H0[2]) / HS, inHead = f => (x, y, z) => f(HX(x), y / HS, HZ(z)) * HS;
  const skull = egg([-.1, 0, .3], [.99, .775, .88]), nk = limb([-.34, 0, -.5], [-.16, 0, -2.4], B.neck * .84 / HS, (B.neck + .06) / HS), gul = limb([.1, 0, -.9], [.08, 0, -2.4], B.neck * .74 / HS, B.neck * .86 / HS);
  const plain = (x, y, z) => { let d = join(skull(x, y, z), egg([.26, 0, -.34], [.62, fem ? .555 : .585, .8])(x, y, z), .35); return join(d, nk(x, y, z), .3); };
  const EYE = [.7, .312, .02], ER = .135, earAx = [norm([.94, -.3, .12]), norm([.3, .95, 0]), norm([-.12, .03, .99])];
  function face(F) {
    const nb = F.nl, blk = egg([.26, 0, -.34], [.62, fem ? .555 : .585, -F.cz - .16]), chin = egg([.71, 0, F.cz], [.16, F.ch + .02, .15]), jaw = limb([.02, F.jw, -.56], [.58, F.ch * .9, F.cz - .02], .14, .14), cheek = egg([.5, .395, -.2], [.22 * F.ck, .18 * F.ck, .19]), brow = limb([.8, .12, .2], [.62, .48, .2], .06 + .04 * F.br, .06 + .03 * F.br), socket = egg([.96, .31, .03], [.2, .18, .13]);
    const bridge = limb([.86, 0, .08], [.9 + .1 * nb, 0, -.3], .062 + .01 * F.nw, .07 + .012 * F.nw), tip = egg([.935 + .1 * nb, 0, -.34], [.1, .09 * F.nw, .085]), wing = egg([.92, .1 * F.nw, -.38], [.105, .065, .066]), nos = egg([.975, .053 * F.nw, -.45], [.05, .031, .046]);
    const muz = egg([.7, 0, -.63], [.22, .3, .25]), up = egg([.885, .068, -.595], [.05, .18, .046 * F.lp + .006]), low = egg([.88, 0, -.7], [.06, .19, .056 * F.lp + .006]), gapL = limb([.955, 0, -.65], [.83, .245, -.66], .012, .008), ear = egg([-.06, .755, -.08], [.155, .055, fem ? .24 : .265], earAx), con = egg([-.015, .815, -.07], [.09, .05, .16], earAx);
    const jowl = F.old ? egg([.42, .36, -.78], [.24, .16, .2]) : null, bag = F.old ? egg([.82, .3, -.13], [.06, .13, .05]) : null, spX = .955;
    const slit = (y, z) => { const t = (y - EYE[1]) / .152, k = 1 - t * t, m = .012 + (y - EYE[1]) * (fem ? .18 : .12); return z > m ? z - m - .05 * F.ey * k : m - z - .034 * F.ey * k; };
    const f = (x, y, z) => {
      const Y = Math.abs(y); let d = join(skull(x, y, z), blk(x, y, z), .35); d = join(d, jaw(x, Y, z), .22); d = join(d, chin(x, y, z), .16); d = join(d, cheek(x, Y, z), .34); d = join(d, brow(x, Y, z), .14); if (jowl) d = join(d, jowl(x, Y, z) + .06 * (1 - F.old), .22);
      d = join(d, muz(x, y, z), .2); d = cut(d, socket(x, Y, z), .12); if (bag) d = join(d, bag(x, Y, z) + .03 * (1 - F.old), .06);
      d = join(d, join(join(bridge(x, y, z), tip(x, y, z), .06), wing(x, Y, z), .045), .1); d = cut(d, nos(x, Y, z), .03);
      d = join(d, up(x, Y, z), .03); d = join(d, low(x, y, z), .035); d = cut(d, gapL(x, Y, z) + .004, .03);
      if (F.old && x > .5) d += .018 * F.old * Math.exp(-(((Y - .26 - (z + .45) * -.35) / .028) ** 2)) * ss(-.72, -.6, z) * ss(-.36, -.44, z);   // the fold from nose to mouth
      if (x > .3 && Math.abs(z) < .4) { d = join(d, Math.hypot(x - EYE[0], Y - EYE[1], z - EYE[2]) - ER - .024, .05); d = cut(d, Math.max(slit(Y, z), EYE[0] - x), .012); }
      d = join(d, cut(ear(x, Y, z), con(x, Y, z), .05), .06); return join(d, join(nk(x, y, z), gul(x, y, z), .3), .2);
    };
    const lip = (x, Y, z) => { const u = z + .648; return ss(.25, .18, Y) * (u > 0 ? ss(.055 + .045 * F.lp, .015 + .04 * F.lp, u + Y * .2) : ss(-.07 - .065 * F.lp, -.03 - .055 * F.lp, u - Y * .24)) * ss(.78, .84, x); };
    const col = p => {
      const x = HX(p[0]), y = p[1] / HS, z = HZ(p[2]), Y = Math.abs(y); let c = ONE;
      c = tint(c, [1, .84, .8], (fem ? .45 : .4) * bell(Y, .42, .2) * bell(z, -.24, .2) * ss(.3, .6, x) + .45 * bell(Y, 0, .13) * bell(z, -.36, .1) * ss(.88, 1, x) + .4 * ss(.7, .8, Y) * ss(.35, .1, x));
      if (!fem && !F.beard) c = tint(c, [.74, .72, .74], .4 * ss(-.42, -.62, z) * ss(-1.35, -1.05, z) * ss(-.1, .15, x));
      c = tint(c, fem ? [.88, .6, .57] : [.88, .68, .64], .7 * lip(x, Y, z));
      if (x > .5) { const s = slit(Y, z), q = Math.abs(Y - EYE[1]) < .175 ? Math.exp(-((Math.max(s, 0) / (fem ? .026 : .02)) ** 2)) : 0; c = tint(c, z > .02 ? [.14, .1, .09] : [.58, .42, .38], (z > .02 ? .92 : .5) * q); c = tint(c, [.78, .66, .64], (.35 + .3 * F.old) * bell(Y, .32, .17) * bell(z, -.1, .06)); }
      if (F.old) c = tint(c, [.8, .68, .64], .5 * F.old * (bell(Y, .26 - (z + .45) * .35, .03) * ss(-.74, -.6, z) * ss(-.36, -.44, z) + (bell(z, .5, .012) + bell(z, .6, .012)) * ss(.5, .3, Y)) * ss(.5, .7, x));
      c = tint(c, DARK, .8 * ss(.022, .002, gapL(x, Y, z)) * ss(.78, .84, x)); return tint(c, DARK, .8 * ss(.02, -.01, nos(x, Y, z)));
    };
    const browH = (x, y, z) => { const Y = Math.abs(y), t = (Y - .12) / .36, zc = (fem ? .225 : .2) + .07 * Math.sin(clamp(t, 0, 1) * 2.4), w = (.018 + .02 * F.br) * ss(-.1, .15, t) * (1 - .65 * ss(.4, 1.05, t)) + .001; return both(f(x, y, z) - .012, Math.max(Math.abs(z - zc) - w, Y - .49, .1 - Y, .3 - x), .01); };
    const beard = F.beard ? (x, y, z) => { const Y = Math.abs(y), full = F.beard > 1, side0 = z + (full ? .1 : .42) + .5 * ss(.35, .75, x) - .12 * ss(.2, .5, x), m = Math.hypot(Y * .62, z + .65) - .15 - .01 * noise(Y * 20, z * 20, 1), low1 = (full ? -1.3 : -1.16) - .25 * ss(.5, .0, x) * -1 - z, tash = z + .475 + Y * .1; const in0 = Math.max(Math.min(side0, 9), low1, -m, x > .6 ? tash : -9, -.02 - x + (full ? 0 : .3)); return f(x, y, z) - (full ? .06 : .03) * ss(.0, -.16, in0) + ss(-.05, .08, in0) * .06 - .02 * ridge(Y * 3 + x, z * .7, 5, 9) * ss(0, -.1, in0); } : null;
    const specs = F.specs ? (x, y, z) => { const Y = Math.abs(y), q = Math.hypot(Y - .31, (z - .01) * 1.15) - .2, rim = Math.hypot(q, x - spX + Y * Y * .12) - .016, br = limb([spX, 0, .06], [spX, .12, .05], .015, .015)(x, Y, z), tm = limb([spX - .03, .5, .06], [-.02, .8, .08], .016, .016)(x, Y, z); return Math.min(rim, br, tm); } : null;
    const tash = F.tash ? (() => { const l = limb([.95, .02, -.53], [.8, .3, -.63], .085, .04); return (x, y, z) => l(x, Math.abs(y), z) - .015 * ridge(Math.abs(y) * 4 + z, x, 4, 9); })() : null;
    return { f, col, browH, beard, specs, tash };
  }
  // hair: how thick it stands over the skull; under 0 outside the hairline
  const mLine = curve([[0, mix(.7, .86, back)], [.35, mix(.68, .84, back)], [.6, mix(.6, .7, back)], [.85, .55], [1.02, .3], [1.12, .02], [1.28, -.16], [1.42, -.1], [1.5, .12], [1.75, .2], [1.98, .06], [2.15, -.3], [2.5, -.62], [3.2, -.7]]), fLine = curve([[0, .72], [.35, .7], [.6, .6], [.85, .5], [1.02, .28], [1.2, .08], [1.45, .1], [1.6, .18], [1.85, .12], [2.1, -.3], [2.5, -.6], [3.2, -.66]]);
  const lineAt = (x, y, z) => { const a = Math.atan2(Math.abs(y), x + .1), l = (fem ? fLine : mLine)(a); return z - l - .04 * noise(a * 9 + 3 + (y < 0 ? 7 : 0), z * 3, sd0) - .02 * noise(a * 24, z * 7, sd0 + 5); };
  const capOf = (l0, l1, wav, st) => (x, y, z) => { if (z < -1.1) return .5; const h = lineAt(x, y, z), top = ss(.3, .85, z), t = h < 0 ? Math.max(h * .6, -.05) : mix(l0, l1, top) * ss(0, .2, h) + .004, s = y + .2, lk = ridge(s * 1.6 + x * .1, x * .8, 2.6, sd0 + st) * .6 + ridge(s * 1.4 + 4, x * .7 + z * .6, 5.2, sd0 + st + 9) * .4; return plain(x, y, z) - t - (t > .01 ? wav * lk * ss(.01, .06, t) : 0); };
  const hCrop = capOf(.028, .05, .012, 1), hShort = capOf(.09, .19, .06, 2), hBase = capOf(.09, .13, .035, 3);
  const hLong = (x, y, z) => { let d = hBase(x, y, z); if (z < .75) { const Y = Math.abs(y), q = clamp(z, -1.72, .7), k = ss(.4, -.4, q), w = mix(.86, 1.0, k) - .1 * ss(-1.1, -1.75, q), a = Math.atan2(y, x + .25); let r = oval(x + .2, y, w, .5, mix(.93, .84, k) - .12 * ss(-.9, -1.7, q)) * .9 - .05 * ridge(a * 3.6, z * .28, 2.1, sd0 + 14) - .02 * ridge(a * 6, z * .4, 3.3, sd0 + 15); r = both(r, -1.66 - .08 * noise(a * 6, 0, 3) - z, .08); r = both(r, x - .05 + .34 * ss(.0, .5, z) * 0 - .12 * ss(-.2, -1.2, z), .1); r = both(r, z - .7, .1); if (z < -.35) r = cut(r, plain(x, y, z) - .02, .05); d = join(d, r, .12); } return d; };
  const tail = [limb([-1.0, 0, .42], [-1.36, 0, .2], .16, .23), limb([-1.36, 0, .2], [-1.4, 0, -.75], .23, .1)], hTied = (x, y, z) => { const d = hBase(x, y, z), s = join(tail[0](x, y, z), tail[1](x, y, z), .15) - .03 * ridge(y * 3, z * .4, 3, sd0 + 17); return join(d, s, .06); };
  const inLine = (x, y, z) => lineAt(HX(x), y / HS, HZ(z)) > -.03;
  // the hood up: round the head and down to the shoulders, open at the face
  const hoodUp = (x, y, z) => { const e = egg([-.12, 0, .22], [1.2, .99, 1.12])(x, y, z), n = limb([-.2, 0, -.6], [-.1, 0, -2.0], .86, 1.22)(x, y, z), o = join(e, n, .4) - .03 * ridge(z * 1.2 + x, y, 1.3, sd0 + 19); let d = Math.max(o, -(o + .1)); d = cut(d, Math.max(egg([1.0, 0, -.12], [.95, .69, .98])(x, y, z), -x + .2), .06); return both(d, -2.2 - z, .06); };

  // ---- the cast's hair and headgear ----
  const ringLine = (x, y, z) => Math.min(lineAt(x, y, z), .5 - .3 * ss(.1, .8, x) + .1 * Math.abs(y) - z);   // round the back and sides, the top bare
  const hRing = (x, y, z) => { if (z < -1.1) return .5; const h = ringLine(x, y, z), t = h < 0 ? Math.max(h * .6, -.05) : .085 * ss(0, .42, h) + .004; return plain(x, y, z) - t - (t > .01 ? .03 * ridge(y * 1.6 + x * .1, x * .8, 2.6, sd0 + 3) * ss(.01, .06, t) : 0); };
  const bunE = egg([-1.13, 0, .52], [.36, .38, .34]), hBun = (x, y, z) => join(hBase(x, y, z), bunE(x, y, z) - .04 * ridge(Math.atan2(y, z - .52) * 2 + x * 3, x, 2, sd0 + 4), .07);
  const plait = Array.from({ length: 8 }, (_, i) => egg([-1.12 - .1 * Math.sin(i * .45) - (i ? .06 : 0), (i % 2 ? .05 : -.05), -.02 - i * .24], [.19 - i * .012, .21 - i * .013, .19])), hBraid = (x, y, z) => { let d = 9; for (const e of plait) d = join(d, e(x, y, z), .03); return join(hBase(x, y, z), d - .015 * ridge(y * 4, z * 2, 3, sd0), .06); };
  const cords = Array.from({ length: 11 }, (_, i) => { const u = i / 10 * 2 - 1, j = i % 2; return limb([-.72 - .22 * (1 - u * u), u * .62, .35 - .3 * Math.abs(u)], [-.72 - .42 * (1 - u * u) - .06 * j, u * .8, -1.55 - .2 * j], .12, .085); }), hLocs = (x, y, z) => { let d = 9; for (const c of cords) d = Math.min(d, c(x, y, z)); return join(hBase(x, y, z), d - .015 * Math.sin(z * 14), .05); };
  const roundHead = (x, y, rx, ry) => (Math.hypot((x + .1) / rx, y / ry) - 1) * Math.min(rx, ry);
  const visor = (x, y, z, w, l, zc) => both(both((Math.hypot((x - .5) / l, y / w) - 1) * w, Math.abs(z - zc + .32 * (x - .9) + .16 * y * y) - .028, .02), .72 - x, .02);
  const peaked = (x, y, z) => { const c = z + .07 * x; return join(both(roundHead(x, y, 1.15, .95), Math.abs(c - .66) - .2, .03), both(egg([-.02, 0, .93], [1.36, 1.17, .3])(x, y, c), .82 - c, .05), .05); };
  const flatCap = (x, y, z) => both(join(egg([-.02, 0, .62], [1.24, 1.02, .6])(x, y, z + .12 * x), egg([.45, 0, .62], [.8, .78, .34])(x, y, z + .12 * x), .15), .44 - z - .06 * x, .04);
  const goggle = (x, y, z) => { const Y = Math.abs(y), h = Math.hypot(Y - .29, z - .64), l = cut(both(h - .235, Math.abs(x - .86) - .16, .04), Math.max(h - .17, .95 - x), .015); return join(Math.min(l, both(both(plain(x, y, z) - .21, Math.abs(z - .62) - .075, .02), x - .75, .02)), limb([.95, 0, .64], [.95, .12, .64], .05, .05)(x, Y, z), .03); };
  const cans = (x, y, z) => { const Y = Math.abs(y), c = egg([-.04, .87, -.08], [.23, .13, .27])(x, Y, z), b = both(plain(x, y, z) - .23, Math.max(Math.abs(x + .04) - .075, .05 - z), .02); return Math.min(join(c, b, .05), y > 0 ? limb([.05, .92, -.2], [.86, .52, -.66], .022, .022)(x, y, z) : 9, egg([.88, .5, -.67], [.07, .06, .055])(x, y, z)); };

  // ---- the cast's clothes: one form with options ----
  // g how far off the body, short sleeves, sleeves false for none, open the foot of a V at the neck (or `front`: open to the hem),
  // stand a collar's height, and pockets, zip, rib
  const upper = o => (x, y, z) => {
    const Y = Math.abs(y), sd = side(y) + 3, g = o.g; let d = torso(x, y, z, g - (o.rib ? .07 * bell(z, 8.8, .25) : 0)) - drape(x, y, z, .055, sd) - (o.rib ? .06 * bell(z, 9.4, .4) * ridge(Math.atan2(y, x) * 3.4, z * .5, 1.1, sd0 + 5) : 0);
    if (o.sleeves === false) d = both(d, Y - mix(9, SH[1] - .22, ss(11.0, 11.6, z)), .06);
    else { let s = arm(x, Y, z, (o.short ? g + .05 * ss(.3, 1.2, uaOf(x, y, z)) : g - .04) - (o.rib ? .06 * ss(LF - .5, LF - .3, faOf(x, y, z)) : 0)) - (o.short ? 0 : sleeveFold(x, y, z, .9, sd)); s = both(s, o.short ? uaOf(x, y, z) - LU * .62 : faOf(x, y, z) - (LF - .02), .05); d = join(d, s, .66); }
    if (Y < 2.3) d = both(d, o.hem - z, .06);
    if (z > 12.5) { const r = B.neck + g + .06, top = collarRing(x, y, z, r + .03, NK + .04, .34, .1), fold = both(Math.abs(Math.hypot((x - .03) / 1.02, y) - r - .1) - .07, Math.abs(z - NK + .1 + .42 * ss(-.2, .8, x)) - .16, .05); d = o.collar === false ? d : join(d, cut(Math.min(top, fold), x > .2 ? Y - .1 : 9, .04), .04); d = neckCut(d, x, y, z, g + .02); }
    if (x > 0) {
      if (o.front) d = cut(d, Y - .16 - .34 * ss(9.6, 13, z) - .1 * ss(9.4, 8.6, z), .05); else if (o.open) d = cut(d, Y - (z - o.open) * .36, .05);
      if (o.zip || o.buttons) d += .035 * bell(y, .1, .03);
      if (o.pockets) { const q = Math.max(Math.abs(Y - .8) - .36, Math.abs(z - 11.75) - .36); d -= .05 * ss(.03, -.03, q); d += .035 * bell(z, 11.93, .03) * ss(.02, -.02, q); }
    }
    return d;
  };
  const outside = f => (x, y, z) => f(x, y, z) > -.05, offBody = (x, y, z) => torso(x, y, z, .06) > 0 || Math.abs(y) > SH[1] - .3 || z > 12.9;
  const strip = (f, by, mask) => (x, y, z) => both(f(x, y, z) - by, mask(x, y, z), .02);

  // ---- which bones move a place ----
  const wLeg = p => { const k = K(p[1]); return blend(blend(W1('foot_' + k), W1('shin_' + k), ss(.72, 1.15, p[2])), W1('thigh_' + k), ss(KN[2] - .62, KN[2] + .62, p[2] + .25 * (p[0] < 0 ? -p[0] : 0))); };
  const wHips = p => { const [x, y, z] = p, g = z - (8.2 + .3 * (Math.abs(y) - .98)) + (x < 0 ? .35 : -.05), dn = 1 - ss(-.95, .55, g); return dn > 0 ? blend(W1('pelvis'), blend(wLeg([x, -1, z]), wLeg([x, 1, z]), z > 6.9 ? ss(-.5, .5, y) : y > 0 ? 1 : 0), dn) : blend(W1('pelvis'), W1('waist'), ss(8.7, 9.9, z)); };
  const wTrunk = p => blend(blend(blend(W1('pelvis'), W1('waist'), ss(8.7, 9.9, p[2])), W1('chest'), ss(10.0, 11.6, p[2])), W1('neck'), ss(NK + .1, NK + .9, p[2]) * .7);
  const wUpper = p => { const [x, y, z] = p, Y = Math.abs(y), k = K(y), ua = uaOf(...p), fa = faOf(...p), a = ss(-.45, .4, trunk(x, y, z, .12) - (arm(x, Y, z) - .12)) * ss(-.6, .75, ua), T = blend(wTrunk(p), W1('clavicle_' + k), .75 * ss(.5, 1.4, Y) * ss(11.6, 13.3, z)); return blend(T, blend(blend(W1('upperarm_' + k), W1('forearm_' + k), ss(-.55, .55, fa)), W1('hand_' + k), ss(LF - .3, LF + .3, fa) * .5), a); };
  // what hangs from the hips goes some way with each thigh, by side, and further down with the shins
  const wHang = (hem, share) => p => { const [, y, z] = p, t = ss(8.9, 7.1, z) * share, r = ss(-1.05, 1.05, y), sn = hem < KN[2] ? ss(KN[2] + .5, hem - .5, z) * .5 : 0, L = k => blend(W1('thigh_' + k), W1('shin_' + k), sn); return t > 0 ? blend(z > 8.6 ? wTrunk(p) : W1('pelvis'), blend(L('l'), L('r'), r), t) : wUpper(p); };
  const wHand = p => { const k = K(p[1]); return blend(W1('forearm_' + k), W1('hand_' + k), ss(-.3, .25, along([p[0], Math.abs(p[1]), p[2]], WR, HD0))); };
  const wHead = p => { const z = p[2] - H0[2] - .35 * clamp(p[0] - H0[0], -.6, .6); return blend(blend(W1('chest'), W1('neck'), ss(-2.3, -1.6, z)), W1('head'), ss(-1.45, -.85, z)); };
  const wHair = p => blend(blend(W1('chest'), W1('neck'), ss(-1.9, -1.2, p[2] - H0[2])), W1('head'), ss(-1.3, -.3, p[2] - H0[2]));
  const wShoe = p => { const k = K(p[1]); return blend(blend(W1('foot_' + k), W1('toe_' + k), ss(.7, 1.3, p[0] - AN[0])), W1('shin_' + k), ss(.8, 1.2, p[2]) * .6); };

  // ---- the pieces: part, slot, finish, form, box, step, colour, weights, triangles [close, middle, far], and more ----
  const bx = (x0, y, z0, x1, z1) => [[x0, -y, z0], [x1, y, z1]], shade = (x, y, z) => { const Y = Math.abs(y); let d = Math.min(torso(x, y, z, .12), arm(x, Y, z, .1), z < 9 ? bareLeg(x, Y, z) - .1 : 9); if (z > 13) d = Math.min(d, plain(HX(x), y / HS, HZ(z)) * HS); return d; };
  const capped = (lo, k = .3) => (p, n) => n[2] < -.6 && p[2] < lo ? k : 1, isCuff = p => faOf(...p) > LF - .42 && Math.abs(p[1]) > 2.4, X = fem ? 1.9 : 2, wide = Math.max(X, Tw(9.3) + .5);
  const P = [], put = (part, slot, fin, f, box, h, col, wt, want, o = {}) => P.push({ part, slot, fin, f, box, h, col, wt, want, ...o });
  const c0 = hp(.6, 0, 0); put('base', 'skin', 'skin', hand, [[c0[0] - 1, -(c0[1] + 1.1), c0[2] - 1.3], [c0[0] + 1, c0[1] + 1.1, c0[2] + 1.3]], .036, p => tint(ONE, [.98, .8, .75], .4 * ss(1.0 * hs, 1.45 * hs, along([p[0], Math.abs(p[1]), p[2]], WR, HD0))), wHand, [900, 260, 40], { keep: (x, y, z) => along([x, Math.abs(y), z], WR, HD0) > -.42 });
  (who ? who.faces : FACES[file]).forEach((F, i) => {
    const q = face(F), n = 'head_' + (i + 1); put(n, 'own', 'eye', null, null, 0, null, null, null, { eyes: true });
    put(n, 'skin', 'skin', inHead(q.f), bx(-1.15, 1.0, 12.5, 1.5, 16.9), .029, q.col, wHead, [2500, 760, 130], { care: (x, y, z) => { const a = HX(x), c = HZ(z), Y = Math.abs(y); return a > .4 && c > -.9 && c < .35 && Y < .55 ? 9 : c > -1.2 && a > 0 ? 3 : 1; }, keep: (x, y, z) => HZ(z) > -2.1 });
    put(n, 'hair', 'hair', inHead(q.browH), bx(.4, .6, 15.2, 1.3, 16.2), .018, () => mul(ONE, .85), wHead, [130, 40, 0], { keep: (x, y, z) => q.f(HX(x), y / HS, HZ(z)) > .004 });
    if (q.beard) put(n, 'hair', 'hair', inHead(q.beard), bx(-.3, .95, 13.7, 1.5, 15.8), .034, () => mul(ONE, .9), wHead, [700, 200, 40], { keep: (x, y, z) => inHead(q.beard)(x, y, z) < 9 && q.f(HX(x), y / HS, HZ(z)) > -.006 && HZ(z) < .1 && HZ(z) > -1.45 });
    if (q.tash) put(n, 'hair', 'hair', inHead(q.tash), bx(.4, .5, 14.6, 1.4, 15.6), .024, () => mul(ONE, .92), wHead, [300, 90, 0], { keep: (x, y, z) => q.f(HX(x), y / HS, HZ(z)) > -.004 });
    if (q.specs) put(n, 'own', 'metal', inHead(q.specs), bx(-.2, .95, 15.0, 1.4, 16.0), .02, () => COL.frame, wHead, [420, 120, 0]);
  });
  const hairBox = bx(-1.6, 1.2, 13.3, 1.3, 17.1), hk = { keep: inLine };
  put('hair_crop', 'hair', 'hair', inHead(hCrop), hairBox, .04, () => mul(ONE, .95), wHead, [700, 260, 45], hk);
  put('hair_short', 'hair', 'hair', inHead(hShort), hairBox, .038, () => ONE, wHead, [1400, 420, 60], hk);
  put('hair_long', 'hair', 'hair', inHead(hLong), hairBox, .042, p => mul(ONE, mix(.72, 1.03, ss(-1.7, .4, HZ(p[2])))), wHair, [1700, 520, 90], { keep: (x, y, z) => HZ(z) < .55 && HX(x) < .3 ? true : inLine(x, y, z) });
  put('hair_tied', 'hair', 'hair', inHead(hTied), hairBox, .04, () => ONE, wHead, [1400, 440, 75], { keep: (x, y, z) => HX(x) < -.9 || inLine(x, y, z) });
  put('hood_up', 'top', 'cloth', inHead(hoodUp), bx(-1.7, 1.5, 12.9, 1.5, 17.2), .055, p => mul(ONE, HX(p[0]) > .1 ? .9 : 1), wHair, [900, 300, 60]);
  const shirtBox = bx(-1.9, 5.1, 7.7, 1.9, 14.7), body = { keep: (x, y, z) => uaOf(x, y, z) < seam + .12 || Math.abs(y) < SH[1] - .1, dark: capped(8.95) }, armKeep = (x, y, z) => uaOf(x, y, z) > seam - .12 && Math.abs(y) > SH[1] - .3;
  put('top', 'top', 'cloth', (x, y, z) => shirt(x, y, z, true), bx(-1.8, wide + .6, 8.5, 1.8, 14.6), .064, () => ONE, wUpper, [1500, 460, 90], body);
  put('sleeve_short', 'top', 'cloth', (x, y, z) => shirt(x, y, z, true), shirtBox, .06, () => ONE, wUpper, [420, 130, 24], { keep: armKeep });
  put('sleeve_short', 'skin', 'skin', bareArm, shirtBox, .06, () => ONE, wUpper, [420, 150, 30], { keep: (x, y, z) => uaOf(x, y, z) > LU * .5 && faOf(x, y, z) < LF });
  put('sleeve_long', 'top', 'cloth', (x, y, z) => shirt(x, y, z, false), shirtBox, .06, () => ONE, wUpper, [900, 280, 50], { keep: armKeep });
  put('hoodie', 'top', p => isCuff(p) || (Math.abs(p[1]) < 2.2 && p[2] < 9.02) ? 'rib' : 'cloth', hoodie, bx(-1.9, 5.1, 7.2, 1.9, 14.8), .066, p => mul(ONE, isCuff(p) || (Math.abs(p[1]) < 2.2 && p[2] < 9.02) ? .85 : 1), wUpper, [2500, 780, 150], { dark: capped(8.8) });
  put('hoodie', 'own', 'cloth', strings, bx(.8, .5, 11.8, 2.2, 13.8), .024, () => COL.lace, wTrunk, [90, 0, 0]);
  put('coat', 'coat', 'cloth', coat, bx(-2.2, 5.1, HEM - .3, 2.2, 14.6), .072, () => ONE, p => p[2] < 8.9 && Math.abs(p[1]) < 2.6 ? wHang(HEM, .85)(p) : wUpper(p), [2600, 800, 160], { dark: capped(HEM + .12, .25) });
  put('coat', 'coat', 'cloth', lapels, bx(-1.4, 1.5, 11.8, 2.2, 14.6), .046, () => mul(ONE, .9), wTrunk, [700, 180, 0], { keep: (x, y, z) => coat(x, y, z) > .02 });
  put('coat', 'own', 'metal', buttons, bx(.6, .25, 8.5, 2.2, 12), .03, () => COL.button, wTrunk, [160, 0, 0]);
  put('skirt', 'bottom', 'cloth', skirt, bx(-2, 2.4, SKH - .3, 2, 9.9), .066, () => ONE, wHang(SKH, .96), [800, 260, 50], { dark: capped(SKH + .12, .25) });
  put('dress', 'bottom', 'cloth', dress, bx(-2.4, 2.8, DRH - .3, 2.4, 14.6), .068, () => ONE, p => p[2] < 8.9 ? wHang(DRH, .94)(p) : wUpper(p), [1900, 600, 120], { dark: capped(DRH + .12, .25), keep: (x, y, z) => uaOf(x, y, z) < seam + .12 || Math.abs(y) < SH[1] - .1 || z < 10 });
  put('legs', 'legs', 'denim', trousers, bx(-1.9, 2.3, .5, 1.7, 9.7), .066, p => mul(ONE, 1 - .2 * bell(p[0], .02, .045) * ss(1.2, 1.5, Math.abs(p[1])) * ss(9.3, 9, p[2])), wHips, [1500, 480, 110], { keep: (x, y, z) => z < 9.45 && z > .78 });
  put('legs_bare', 'legs', 'skin', legsBare, bx(-1.6, 2.2, .4, 1.4, 6.7), .066, () => ONE, wHips, [900, 300, 80], { keep: (x, y, z) => z < 6.4 && z > .5 });
  put('shoes', 'shoe', 'leather', shoe, bx(-.9, 1.7, 0, 2, 1.1), .046, p => mul(ONE, mix(.75, 1, ss(.2, .6, p[2]))), wShoe, [640, 200, 40], { keep: (x, y, z) => z > .16 });
  put('shoes', 'own', 'leather', sole, bx(-.9, 1.7, -.1, 2, .4), .05, p => mul(file === 'person-a' || file === 'person-b' ? COL.rubber : COL.sole, p[2] < .03 ? .5 : 1), wShoe, [260, 80, 24]);
  // what one of the cast wears (cast.mjs `wear`): pieces above by name, and theirs
  function wardrobe() {
    const w = who.wear, take = (part, as = part) => { for (const q of P) if (q.part === part && !q.mine) { q.mine = true; q.part = as; } };
    const mine = (part, slot, fin, f, box, h, col, wt, want, o = {}) => put(part, slot, fin, f, box, h, col, wt, want, { ...o, mine: true });
    const flat = c => () => hex(c), trunkBox = (z0, z1 = 14.9) => bx(-2.1, 5.1, z0, 2.1, z1), H = () => W1('head'), torsoBox = (z0, z1) => bx(-2.1, wide + .7, z0, 2.1, z1);
    take('base'); take('head_1'); take('head_2'); if (w.legs) take('legs'); if (w.shoes) take('shoes'); if (w.skirt) { take('skirt'); take('legs_bare'); } if (w.hoodie) take('hoodie'); if (w.coat) take('coat');
    // hair, cut off under a cap
    const hats = w.cap ? (x, y, z) => HZ(z) < .6 : () => true, hairs = { short: hShort, crop: hCrop, long: hLong, ring: hRing, bun: hBun, braid: hBraid, locs: hLocs, tail: hTied }, hf = hairs[w.hair], low = { long: 1, braid: 1, locs: 1 }[w.hair];
    const keepHair = w.hair === 'ring' ? (x, y, z) => ringLine(HX(x), y / HS, HZ(z)) > -.03 : low ? (x, y, z) => HX(x) < (w.hair === 'long' ? .3 : -.45) && HZ(z) < .55 || inLine(x, y, z) : (x, y, z) => HX(x) < -.9 || inLine(x, y, z);
    mine('hair', 'hair', 'hair', inHead(hf), bx(-1.75, 1.3, 12.6, 1.3, 17.1), low ? .044 : .039, low ? p => mul(ONE, mix(.75, 1.02, ss(-1.7, .4, HZ(p[2])))) : () => ONE, low ? wHair : wHead, low ? [2000, 600, 110] : [1300, 420, 70], { keep: (x, y, z) => hats(x, y, z) && keepHair(x, y, z) });
    // the shirt, and what goes over it
    const over = [], O = (f) => { over.push(f); return f; }, clear = (x, y, z) => over.every(f => f(x, y, z) > -.05);
    const jk = w.jacket && O(upper({ g: .24, hem: 8.55, ...w.jacket })), vs = w.vest && O(upper({ g: .23, hem: 8.75, sleeves: false, collar: !!w.vest.zip, ...w.vest })), cg = w.cardigan && O(upper({ g: .23, hem: 8.3, front: true, collar: false }));
    const tuck = w.skirt ? { g: .1, hem: 9.35 } : w.bib || w.uniform || w.belt ? { hem: 9.12 } : {}, s = (w.uniform || w.shirt) && { g: .13, hem: 8.8, ...tuck, ...(w.uniform ? { open: 13.3, pockets: true } : w.shirt) };
    if (s) {
      const f = upper(s);
      mine('shirt', s.color ? 'own' : 'top', 'cloth', f, trunkBox(8.5), .062, s.color ? flat(s.color) : () => ONE, wUpper, over.length ? [1900, 620, 110] : [2500, 800, 150], { dark: capped(8.95), keep: (x, y, z) => clear(x, y, z) && offBody(x, y, z) });
      if (s.short) mine('shirt', 'skin', 'skin', bareArm, trunkBox(7.7), .06, () => ONE, wUpper, [420, 150, 30], { keep: (x, y, z) => uaOf(x, y, z) > LU * .56 && faOf(x, y, z) < LF });
      if (w.uniform) {
        const plate = (x, y, z) => both(both(f(x, y, z) - .05, Math.hypot(y - .8, z - 12.42) - .15, .02), -x, .02);
        mine('trim', 'own', 'metal', plate, bx(.4, 1.1, 12.1, 2, 12.7), .028, flat('#c9b26a'), wUpper, [90, 30, 0], { keep: (x, y, z) => f(x, y, z) > .004 });
        mine('trim', 'own', 'cloth', strip(f, .035, (x, y, z) => Math.max(Math.abs(x + .02) - .17, SH[1] - .72 - Math.abs(y), Math.abs(y) - SH[1] - .08, 12.9 - z)), bx(-.4, 2.6, 12.6, .4, 14.2), .03, flat('#14171d'), wUpper, [160, 50, 0], { keep: (x, y, z) => f(x, y, z) > .004 });
      }
    }
    if (w.tee || s) {   // what an open neck shows: a tee, or the chest
      const o = jk || upper(s), f = w.tee ? (x, y, z) => shirt(x, y, z, true) + (jk ? 0 : .07) : (x, y, z) => torso(x, y, z, .02), see = s && s.open || w.jacket && w.jacket.open || 13;
      mine('tee', w.tee ? 'own' : 'skin', w.tee ? 'cloth' : 'skin', f, bx(-.3, 1.4, see - .5, 1.9, 14.6), .056, w.tee ? flat(w.tee) : () => ONE, wUpper, [320, 110, 24], { keep: (x, y, z) => x > -.2 && Math.abs(y) < 1.1 && o(x, y, z) > -.06 });
    }
    if (w.tie || w.uniform) { const f = (x, y, z) => both(both(torso(x, y, z, .21) - .02 * bell(y, 0, .1), Math.abs(y) - (z > 13.05 ? .1 : .075 + .1 * ss(13.05, 10.7, z)), .03), Math.max(z - NK + .28, 10.2 + Math.abs(y) - z, -x), .03); mine('trim', 'own', 'cloth', f, bx(.3, .4, 9.9, 2.1, 14), .034, flat(w.tie || '#15181e'), wTrunk, [220, 70, 20], { keep: (x, y, z) => torso(x, y, z, .15) > 0 }); }
    if (jk) {
      const cuff = p => w.jacket.rib && (isCuff(p) || (Math.abs(p[1]) < 2.2 && p[2] < 8.98)); mine('jacket', 'top', p => cuff(p) ? 'rib' : 'cloth', jk, trunkBox(7.2), .064, p => mul(ONE, cuff(p) ? .7 : 1), wUpper, [3000, 900, 170], { dark: capped(8.75), keep: offBody });
      if (w.bands) mine('jacket', 'own', 'cloth', strip(jk, .03, (x, y, z) => Math.max(Math.abs(y) < 2.2 ? Math.abs(z - 10.35) - .11 : Math.abs(uaOf(x, y, z) - LU * .72) - .11)), trunkBox(9), .052, flat(w.bands), wUpper, [700, 220, 40], { keep: (x, y, z) => jk(x, y, z) > .006 });
    }
    if (vs) { mine('vest', 'top', 'cloth', vs, torsoBox(8.4, 14.9), .06, () => ONE, wUpper, [1900, 600, 110], { dark: capped(8.95), keep: offBody }); if (w.vest.buttons) mine('vest', 'own', 'metal', (x, y, z) => { let d = 9; for (let i = 0; i < 4; i++) d = Math.min(d, Math.max(Math.hypot(y + .06, z - 11.7 + i * .75) - .07, Math.abs(vs(x, y, z)) - .035)); return x > 0 ? d : 9; }, bx(.5, .25, 9, 2.1, 12), .028, () => COL.button, wTrunk, [130, 0, 0]); }
    if (cg) mine('cardigan', 'top', 'rib', cg, trunkBox(7.4), .064, () => ONE, p => p[2] < 8.9 && Math.abs(p[1]) < 2.3 ? wHang(8.3, .7)(p) : wUpper(p), [2700, 820, 150], { dark: capped(8.6), keep: offBody });
    if (w.bib) { const f = (x, y, z) => { const Y = Math.abs(y); return both(both(torso(x, y, z, .21), Math.min(Math.max(Y - .95, z - 12.1, -x), Math.max(Math.abs(Y - .74) - .13, 9.5 - z), z - 9.95), .03), 8.9 - z, .03) - .035 * ss(.03, -.03, Math.max(Y - .42, Math.abs(z - 11.35) - .4, -x)); }; mine('bib', 'legs', 'denim', f, torsoBox(8.7, 14.5), .056, () => ONE, wUpper, [1500, 480, 90], { keep: (x, y, z) => torso(x, y, z, .12) > 0 }); mine('bib', 'own', 'metal', (x, y, z) => x > 0 ? both(torso(x, y, z, .27), Math.max(Math.abs(Math.abs(y) - .74) - .12, Math.abs(z - 11.9) - .1), .02) : 9, bx(.4, 1, 11.6, 2, 12.2), .03, flat('#b9a25c'), wTrunk, [90, 0, 0], { keep: (x, y, z) => torso(x, y, z, .23) > 0 }); }
    if (w.apron) {
      const HM = KN[2] + .5, hull = (x, y, z) => { const u = torso(x, y, Math.max(z, 8.9), .25) + Math.max(0, 8.9 - z); return z < 11 ? join(u, skirtAt(x, y, Math.min(z, 8.9), HM, .3) - .05 + Math.max(0, z - 8.9) * .7, .35) : u; }, f = (x, y, z) => { const Y = Math.abs(y), d = hull(x, y, z), m = Math.min(Math.max(Y - mix(1.9, .82, ss(9.7, 11.3, z)), z - 12.35, .1 - x), Math.max(Math.abs(Y - .62) - .08, 12.2 - z), Math.max(Math.abs(z - 9.75) - .09, x - .3)); return both(both(Math.max(d, -(d + .09)), m, .03), HM - z, .03); };
      mine('apron', 'own', 'leather', f, torsoBox(HM - .2, 14.5), .056, flat(w.apron), p => p[2] < 8.9 ? wHang(HM, .92)(p) : wUpper(p), [1700, 520, 90], { keep: (x, y, z) => torso(x, y, z, .15) > 0 });
    }
    // a belt; pouches at an angle from the front, to the right
    const bc = w.belt || (w.uniform && '#17181b'), pc = w.pouches || (w.uniform && [[.75, '#1b1c20'], [-.75, '#1b1c20'], [1.55, '#22242a'], [-1.6, '#101114'], [2.4, '#1b1c20'], [-2.4, '#1b1c20']]);
    if (bc) {
      const gz = jk ? 8.72 : 9.2, g = jk ? .3 : .21, f = (x, y, z) => { let d = both(torso(x, y, z, g), Math.abs(z - gz) - .13, .03); return Math.min(d, both(torso(x, y, z, g + .05), Math.max(Math.abs(y) - .19, Math.abs(z - gz) - .16, -x), .02)); };
      mine('belt', 'own', 'leather', f, torsoBox(8.3, 9.6), .05, p => p[0] > 0 && Math.abs(p[1]) < .19 && torso(...p, g) > .02 ? hex('#a59a80') : hex(bc), wUpper, [620, 200, 40], { keep: (x, y, z) => torso(x, y, z, .1) > 0 });
      for (const [a, c] of pc || []) { const X0 = Math.cos(a) * (Math.cos(a) > 0 ? Tf(gz) : Tb(gz)), Y0 = Math.sin(a) * Tw(gz), n = norm([Math.cos(a) / 1, Math.sin(a), 0]), ce = [X0 + n[0] * (g + .1), Y0 + n[1] * (g + .1), gz - .2], q = (x, y, z) => { const e = [x - ce[0], y - ce[1], z - ce[2]], u = Math.abs(e[0] * n[0] + e[1] * n[1]) - .1, v = Math.abs(-e[0] * n[1] + e[1] * n[0]) - .17, t = Math.abs(e[2]) - .27; return Math.hypot(Math.max(u, 0), Math.max(v, 0), Math.max(t, 0)) + Math.min(Math.max(u, v, t), 0) - .05 + .02 * bell(e[2], .08, .03); }; mine('belt', 'own', 'leather', q, [[ce[0] - .5, ce[1] - .5, ce[2] - .5], [ce[0] + .5, ce[1] + .5, ce[2] + .5]], .045, flat(c), wUpper, [120, 40, 0]); }
    }
    if (w.cap === 'peaked') {
      mine('cap', 'top', 'cloth', inHead(peaked), bx(-1.5, 1.3, 15, 1.5, 17.3), .046, p => mul(ONE, HZ(p[2]) + .07 * HX(p[0]) < .84 ? .55 : 1), H, [900, 300, 70], { keep: (x, y, z) => plain(HX(x), y / HS, HZ(z)) > .02 });
      mine('cap', 'own', 'leather', inHead((x, y, z) => Math.min(visor(x, y, z, .84, .86, .5), both(both(roundHead(x, y, 1.2, 1.0), Math.hypot(y, z - .7) - .13, .02), -x, .02))), bx(.3, 1.1, 14.9, 1.7, 16.6), .034, p => HZ(p[2]) > .55 && Math.abs(p[1]) < .16 ? hex('#c9b26a') : hex('#0e0f12'), H, [320, 110, 24], { keep: (x, y, z) => plain(HX(x), y / HS, HZ(z)) > .01 });
    }
    if (w.cap === 'flat') mine('cap', 'own', 'cloth', inHead((x, y, z) => Math.min(flatCap(x, y, z), visor(x, y, z, .74, .84, .52))), bx(-1.5, 1.3, 15, 1.6, 17.3), .046, flat(w.capColor), H, [900, 300, 70], { keep: (x, y, z) => plain(HX(x), y / HS, HZ(z)) > .02 });
    if (w.goggles) mine('goggles', 'own', 'metal', inHead(goggle), bx(-1.5, 1.1, 15.4, 1.3, 16.5), .034, p => HX(p[0]) > .9 && Math.hypot(Math.abs(p[1] / HS) - .29, HZ(p[2]) - .64) < .165 ? hex('#5d8b94') : hex(w.goggles), H, [650, 200, 40], { keep: (x, y, z) => plain(HX(x), y / HS, HZ(z)) > .05 });
    if (w.headset) mine('headset', 'own', 'metal', inHead(cans), bx(-.6, 1.2, 14.3, 1.2, 17.3), .032, flat(w.headset), H, [900, 280, 60], { keep: (x, y, z) => plain(HX(x), y / HS, HZ(z)) > .03 });
  }
  if (who) wardrobe();
  return { P: P.filter(q => !who || q.mine), shade, eyes: { H0, HS, EYE, ER } };
}
// an eyeball, as the player's, with fewer sides
function eyes({ H0, HS, EYE, ER }, level) {
  if (level > 1) return null; const A = level ? [0, .3, .44, 1.1] : [0, .14, .145, .3, .43, .445, 1.1], C = level ? [COL.pupil, COL.iris, COL.white, COL.white] : [COL.pupil, COL.pupil, COL.iris, mul(COL.iris, 1.5), mul(COL.iris, .5), COL.white, mul(COL.white, .8)], n = level ? 7 : 12, V = [], T = [];
  for (const s of [-1, 1]) { const b = V.length;
    for (let j = 0; j < A.length; j++) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, d = norm([Math.cos(A[j]), Math.sin(A[j]) * Math.cos(a) + s * .03, Math.sin(A[j]) * Math.sin(a)]); V.push({ p: [H0[0] + (EYE[0] + d[0] * ER) * HS, (s * EYE[1] + d[1] * ER) * HS, H0[2] + (EYE[2] + d[2] * ER) * HS], n: d, c: mul(C[j], mix(1, .62, clamp((d[2] + .1) * 2.2, 0, 1))), f: FINISH.eye, w: W1('head') }); }
    for (let j = 0; j < A.length - 1; j++) for (let i = 0; i < n; i++) { const a = b + j * n + i, c = b + j * n + (i + 1) % n; T.push(a, a + n, c + n, a, c + n, c); } }
  return { V, T };
}
const MADE = new Map();
// every piece of a body at a level: [part, slot, { V: corners, T: triangles }]
export function passerParts(file, level = 0) {
  if (!MADE.has(file)) {
    const B = make(file), out = [[], [], []];
    for (const q of B.P) {
      if (q.eyes) { for (let l = 0; l < 3; l++) { const e = eyes(B.eyes, l); if (e) out[l].push([q.part, 'own', e]); } continue; }
      let M = surface(q.f, q.box[0], q.box[1], q.h); if (q.keep) M = trim(M, q.keep);
      for (let l = 0; l < 3; l++) {
        if (!q.want[l]) continue; M = simplify(M, q.want[l], q.care);
        const V = [];
        for (let i = 0; i < M.P.length; i += 3) { const p = [M.P[i], M.P[i + 1], M.P[i + 2]], g = gradient(q.f, ...p, [.012, .03, .06][l]), n = [g[0], g[1], g[2]], o = mix(.45, 1, open(B.shade, add(p, n, .02), n, 1.1, .9)) * (q.dark ? q.dark(p, n) : 1); V.push({ p, n, c: mul(q.col(p), o), f: FINISH[typeof q.fin === 'function' ? q.fin(p) : q.fin], w: q.wt(p) }); }
        out[l].push([q.part, q.slot, { V, T: M.T }]);
      }
    }
    MADE.set(file, out);
  }
  return MADE.get(file)[level];
}
