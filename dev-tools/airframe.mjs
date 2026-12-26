// What the aircraft are built from (v24.9, docs/AIRCRAFT-DESIGN.md), beside shell.mjs and fittings.mjs: a hull, lifting
// surfaces with an aerofoil section, and parts turned about an axis. Used by aircraft.mjs. Vehicle frame: x forward,
// y right, z up, 1 unit = 0.1 m.
import { Shell, clamp } from './shell.mjs';
const PI = Math.PI;

// A fuselage: a section at every place along the length. It answers what fittings.mjs asks of a vehicle's shell, so the skin
// is cut the same way: u runs from the nose to the tail, q from the keel (0) over the widest line (1) to the spine (2).
// P: { x0, x1: nose and tail · top, bot, w, mid (x): the section's top, bottom, half width and the height it is widest at ·
//   eu, el (x): squareness above and below (2: round, 1: a diamond) · nose, tail: over how far the ends round off ·
//   cols, rows, round, deck, snap: the grid }
export class Hull extends Shell {
  constructor(P) { super({ zref: 0, ...P }); }
  plan(t) { const x = this.P.x0 + (this.P.x1 - this.P.x0) * t; return [x, this.size(x)]; }
  ends(x) { const P = this.P, f = (d, r) => r > 0 && d < r ? Math.sqrt(Math.max(0, 1 - (1 - d / r) ** 2)) : 1; return f(P.x0 - x, P.nose || 0) * f(x - P.x1, P.tail || 0); }
  size(x) { const P = this.P; return Math.max(P.w(x), (P.top(x) - P.bot(x)) / 2) * this.ends(x); }
  section(x, q) {
    const P = this.P, k = this.ends(x), a = (q - 1) * PI / 2, c = Math.cos(a), s = Math.sin(a), e = s > 0 ? P.eu(x) : P.el(x), r = (Math.abs(c) ** e + Math.abs(s) ** e) ** (-1 / e), m = P.mid(x);
    return [x, Math.max(0, c * r) * P.w(x) * k, m + s * r * (s > 0 ? P.top(x) - m : m - P.bot(x)) * k];
  }
  at(u, q) { const p = this.section(this.P.x0 + (this.P.x1 - this.P.x0) * this.tOf(clamp(u, 0, 1)), clamp(q, 0, 2)); return [...p, p[2]]; }
  normal(u, q) {
    const e = 1.5e-3, f = 4e-3, u0 = Math.max(0, u - e), u1 = Math.min(1, u + e), q0 = Math.max(0, q - f), q1 = Math.min(2, q + f), uu = clamp(u, 2e-4, 1 - 2e-4);
    const a = this.at(u0, q), b = this.at(u1, q), c = this.at(uu, q0), d = this.at(uu, q1), U = [0, 1, 2].map(i => b[i] - a[i]), V = [0, 1, 2].map(i => d[i] - c[i]);
    let n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]]; const l = Math.hypot(...n);
    if (l < 1e-10) return u < .5 ? [1, 0, 0] : [-1, 0, 0]; n = n.map(v => v / l);
    if (q < 1e-4 || q > 2 - 1e-4) { n[1] = 0; const m = Math.hypot(...n) || 1; n = n.map(v => v / m); }   // the centre line has no kink
    return n;
  }
  // the half width at a side-view place
  sideY(x, z) { let lo = 0, hi = 2; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (this.section(x, m)[2] < z) lo = m; else hi = m; } return this.section(x, lo)[1]; }
}

// half the thickness of a symmetrical aerofoil at a share f of its chord, as a share of its full thickness; and its slope
const foil = f => 5 * (.2969 * Math.sqrt(f) - .126 * f - .3516 * f * f + .2843 * f ** 3 - .1036 * f ** 4);
const slope = f => 5 * (.14845 / Math.sqrt(Math.max(f, 1e-4)) - .126 - .7032 * f + .8529 * f * f - .4144 * f ** 3);
const mix = (a, b, t) => a + (b - a) * t;

// close: how many places along the chord and between two stations each level has
export const FOIL = { close: { chord: 13, span: 5 }, mid: { chord: 7, span: 2 }, far: { chord: 3, span: 1 } };
// a wing, fin or tailplane through stations { p: its leading edge, c: chord, t: thickness (a share of the chord), n: which way
// is up on it }, from the root out.
// mat(s, f, up): what it is made of at a share s of the span and f of the chord → [material, shade] or a material
// hinges: [{ s0, s1, f }]: a control surface behind f, from s0 to s1, with its gaps · cuts: shares of the span, chord: of the
// chord, that must have an edge · round: how far the tip closes in
// (v25.3) a hinge with a name is cut out in the close model and turns: a node for each side, "<name>_l" and "<name>_r" (none for a
// fin), with its hinge line (axis: turned about it, a positive angle puts the trailing edge down, a rudder's to the left).
// whole: all of it turns, about f of its chord. Returns the nodes.
export function surface(part, norm, level, { st, mat = () => 'paint', hinges = [], cuts = [], chord = [], round = .6, sides = [-1, 1], gap = .07 }) {
  const Q = FOIL[level], far = level === 'far', dist = [0]; for (let i = 1; i < st.length; i++) dist.push(dist[i - 1] + Math.hypot(...[0, 1, 2].map(k => st[i].p[k] - st[i - 1].p[k])));
  const len = dist.at(-1), H = far ? [] : hinges.filter(h => !h.whole), ss = new Set();
  st.forEach((_, i) => { ss.add(dist[i] / len); if (i) for (let k = 1; k < Q.span; k++) ss.add(mix(dist[i - 1], dist[i], k / Q.span) / len); });
  for (const c of cuts) ss.add(c); for (const h of H) for (const e of [h.s0, h.s1]) { ss.add(e - gap / len); ss.add(e + gap / len); }
  const S = [...ss].filter(s => s >= 0 && s <= 1).sort((a, b) => a - b).filter((s, i, a) => !i || s - a[i - 1] > 1e-5);
  const at = s => { let i = 1; while (i < st.length - 1 && dist[i] / len < s) i++; const A = st[i - 1], B = st[i], t = clamp((s * len - dist[i - 1]) / (dist[i] - dist[i - 1]), 0, 1); return { s, p: [0, 1, 2].map(k => mix(A.p[k], B.p[k], t)), c: mix(A.c, B.c, t), t: mix(A.t, B.t, t), n: norm([0, 1, 2].map(k => mix(A.n[k], B.n[k], t))) }; };
  const R = S.map(at);
  if (round) { const a = R.at(-1), b = at(1 - 1e-3), d = norm([0, 1, 2].map(k => a.p[k] - b.p[k])), end = (o, k, w) => R.push({ s: 1.001, p: [a.p[0] - a.c * (1 - k) * .45, a.p[1] + d[1] * o, a.p[2] + d[2] * o], c: a.c * k, t: a.t * w / k, n: a.n }); if (!far) end(round * .7, .95, .72); end(round, .87, .1); }
  const fs = new Set([0, 1]); for (let i = 1; i < Q.chord; i++) fs.add(.5 - .5 * Math.cos(PI * (i / Q.chord) ** 1.15)); for (const f of chord) fs.add(f);
  const cm = R.reduce((a, r) => a + r.c, 0) / R.length; for (const h of H) { fs.add(h.f - gap / cm); fs.add(h.f + gap / cm); }
  const Fs = [...fs].sort((a, b) => a - b).filter((f, i, a) => !i || f - a[i - 1] > 1e-4);
  const cut = level === 'close' ? hinges.filter(h => h.name) : [], moved = [];
  const pt = (r, f, o) => [0, 1, 2].map(k => r.p[k] - (k === 0 ? f * r.c : 0) + r.n[k] * o * (foil(f) + (f > .98 ? .015 : 0)) * r.t * r.c);
  const nm = (r, f, o) => { const g = slope(f) * r.t; return norm([0, 1, 2].map(k => r.n[k] * o + (k === 0 ? g : 0))); };
  for (const side of sides) { const m = p => [p[0], p[1] * side, p[2]];
    const own = new Map(); for (const h of cut) { const on = s => { const r = at(s); return m([r.p[0] - h.f * r.c, r.p[1], r.p[2]]); }, a = on(h.s0), b = on(h.s1), n = m(at((h.s0 + h.s1) / 2).n); let x = norm([0, 1, 2].map(k => b[k] - a[k]));
      if (/rudder/.test(h.name) ? x[2] < 0 : x[1] * n[2] - x[2] * n[1] > 0) x = x.map(v => -v);
      const q = new part.constructor(h.name + (sides.length > 1 ? side < 0 ? '_l' : '_r' : ''), [0, 1, 2].map(k => (a[k] + b[k]) / 2)); q.axis = x.map(v => +v.toFixed(4)); own.set(h, q); moved.push(q); }
    const whole = cut.find(h => h.whole), target = (s, f) => whole ? own.get(whole) : own.get(cut.find(h => f > h.f && s > h.s0 && s < h.s1)) || part;
    // the walls either side of the cut: along the hinge, and across at its ends
    if (!whole) for (const h of cut) { const q = own.get(h), g = gap / cm, sl = S.filter(s => s > h.s0 && s < h.s1 + 1e-9), R1 = sl.map(at), wall = (P, f, d) => { for (let i = 0; i < R1.length - 1; i++) P.poly('shade', [pt(R1[i], f, 1), pt(R1[i + 1], f, 1), pt(R1[i + 1], f, -1), pt(R1[i], f, -1)].map(m), [d, 0, 0], d < 0 ? .25 : .5); };
      wall(part, h.f - g, -1); wall(q, h.f + g, 1);
      for (const [s, d] of [[h.s0, 1], [h.s1, -1]]) for (const [P, e] of [[part, -d], [q, d]]) { const r = at(s + e * gap / len), F = Fs.filter(f => f >= h.f - (P === part ? g : -g) - 1e-6), k = m(norm([1, 2].reduce((v, i) => { v[i] = (at(1).p[i] - at(0).p[i]) * (P === part ? d : -d); return v; }, [0, 0, 0]))); for (let j = 0; j < F.length - 1; j++) P.poly('shade', [pt(r, F[j], 1), pt(r, F[j + 1], 1), pt(r, F[j + 1], -1), pt(r, F[j], -1)].map(m), k, P === part ? .3 : .6); } }
    for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < Fs.length - 1; j++) for (const o of [1, -1]) {
      const a = R[i], b = R[i + 1], f0 = Fs[j], f1 = Fs[j + 1], s = (a.s + b.s) / 2, f = (f0 + f1) / 2;
      const seam = H.some(h => (Math.abs(f - h.f) < gap / cm && s > h.s0 && s < h.s1) || (f > h.f && (Math.abs(s - h.s0) < gap / len || Math.abs(s - h.s1) < gap / len)));
      if (seam && cut.some(h => (Math.abs(f - h.f) < gap / cm && s > h.s0 && s < h.s1) || (f > h.f && (Math.abs(s - h.s0) < gap / len || Math.abs(s - h.s1) < gap / len)))) continue;
      const w = seam ? ['shade', .2] : [mat(Math.min(s, 1), f, o)].flat();
      target(s, f).poly(w[0], [pt(a, f0, o), pt(b, f0, o), pt(b, f1, o), pt(a, f1, o)].map(m), [nm(a, f0, o), nm(b, f0, o), nm(b, f1, o), nm(a, f1, o)].map(m), w[1] ?? 1);
    }
    const e = R.at(-1); target(1, 0).poly([mat(1, .5, 1)].flat()[0], [...Fs.map(f => pt(e, f, 1)), ...Fs.slice(1, -1).reverse().map(f => pt(e, f, -1))].map(m), m(norm([0, e.n[2], -e.n[1]].map((v, k) => k === 1 ? Math.abs(v) + 1e-3 : v))));
    // the blunt trailing edge
    if (!far) for (let i = 0; i < R.length - 1; i++) { const w = [mat(Math.min(R[i].s, 1), .99, 1)].flat(), s = (R[i].s + R[i + 1].s) / 2; if (!whole && cut.some(h => Math.abs(s - h.s0) < gap / len || Math.abs(s - h.s1) < gap / len)) continue; target(s, .99).poly(w[0], [pt(R[i], 1, 1), pt(R[i + 1], 1, 1), pt(R[i + 1], 1, -1), pt(R[i], 1, -1)].map(m), [-1, 0, 0], w[1] ?? 1); }
  }
  return moved;
}

// a part turned about a line along x (or y): prof [place along it, radius, material, shade], c: the line's point,
// squash: [across, up] shares of the radius (round x)
export function turned(part, norm, c, prof, N, { axis = 'x', squash = [1, 1], twist = 0 } = {}) {
  const X = axis === 'x', P = (d, r, j) => { const a = (j + twist) / N * 2 * PI, p = Math.cos(a) * r * squash[0], q = Math.sin(a) * r * squash[1]; return X ? [c[0] + d, c[1] + p, c[2] + q] : [c[0] + p, c[1] + d, c[2] + q]; };
  const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };   // [along, out], for a profile given from + to -
  for (let i = 0; i < prof.length - 1; i++) {
    const [d0, r0, m, k = 1] = prof[i], [d1, r1] = prof[i + 1]; if (!m) continue; const own = dir(prof[i], prof[i + 1]);
    const near = (a, b, has) => { if (!has) return own; const q = dir(a, b); return q[0] * own[0] + q[1] * own[1] > .55 ? [q[0] + own[0], q[1] + own[1]] : own; };
    const na = near(prof[i - 1], prof[i], i > 0 && prof[i - 1][2]), nb = near(prof[i + 1], prof[i + 2], i + 2 < prof.length && prof[i + 1][2]);
    const nv = (n, j) => { const a = (j + twist) / N * 2 * PI, p = Math.cos(a) * n[1] / squash[0], q = Math.sin(a) * n[1] / squash[1]; return X ? norm([n[0], p, q]) : norm([p, n[0], q]); };
    for (let j = 0; j < N; j++) { const q = [P(d0, r0, j), P(d0, r0, j + 1), P(d1, r1, j + 1), P(d1, r1, j)], n = [nv(na, j), nv(na, j + 1), nv(nb, j + 1), nv(nb, j)];
      if (r0 < 1e-6) part.poly(m, [q[0], q[2], q[3]], [n[0], n[2], n[3]], k); else if (r1 < 1e-6) part.poly(m, [q[0], q[1], q[2]], [n[0], n[1], n[2]], k); else part.poly(m, q, n, k); }
  }
}

// blades about a line: count, from radius r0 to r1; sect(t): [chord, twist (radians), thickness] at a share t of the way out;
// ax: 'x', 'y' or 'z', what they turn about · mats: [t from which it is, material]
export function blades(part, norm, c, { count, r0, r1, sect, steps = 4, ax = 'x', phase = 0, mats = [[0, 'trim']], droop = 0, back = true }) {
  const B = { x: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], y: [[1, 0, 0], [0, 0, 1], [0, 1, 0]], z: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }[ax];
  for (let i = 0; i < count; i++) { const a = phase + i / count * 2 * PI, o = [0, 1, 2].map(k => B[0][k] * Math.cos(a) + B[1][k] * Math.sin(a)), t = [0, 1, 2].map(k => -B[0][k] * Math.sin(a) + B[1][k] * Math.cos(a)), f = B[2];
    const at = s => { const [w, tw, th] = sect(s), r = r0 + (r1 - r0) * s, d = [0, 1, 2].map(k => t[k] * Math.cos(tw) + f[k] * Math.sin(tw)), n = [0, 1, 2].map(k => f[k] * Math.cos(tw) - t[k] * Math.sin(tw)), m = [0, 1, 2].map(k => c[k] + o[k] * r - f[k] * droop * s * s); return { n, e: v => [0, 1, 2].map(k => m[k] + d[k] * v[0] * w + n[k] * v[1] * th) }; };
    for (let j = 0; j < steps; j++) { const s0 = j / steps, s1 = (j + 1) / steps, A = at(s0), C = at(s1), mat = mats.filter(q => q[0] <= (s0 + s1) / 2 + 1e-6).at(-1)[1], neg = v => v.map(q => -q);
      const E = [[.5, 0], [.18, .5], [-.5, 0], [.18, -.5]];
      for (const [p, q, g] of back ? [[0, 1, 1], [1, 2, 1], [2, 3, -1], [3, 0, -1]] : [[0, 2, 1]]) part.poly(mat, [A.e(E[p]), C.e(E[p]), C.e(E[q]), A.e(E[q])], g > 0 ? A.n : neg(A.n)); }
    if (back) { const T = at(1); part.poly(mats.at(-1)[1], [[.5, 0], [.18, .5], [-.5, 0], [.18, -.5]].map(T.e), o); }
  }
}
