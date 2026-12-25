// Vehicle bodies as smooth shells with projected cuts.
// A shell is one continuous surface S(u, q): u runs round the plan outline from the front centre, down the right
// side, to the rear centre; q runs up the wall, over a rounded shoulder and across the deck to the centre line. The
// panels, glass, lamps and wheel openings are signed-distance functions of a point's place (side view x,z; distance
// round the outline from the front or rear centre). Triangles are split exactly where a function crosses a level, so
// edges are clean and every normal still comes from the smooth surface: a cut never dents a highlight.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
// a monotone cubic through [t, v] keys (no overshoot, so a line drawn with it has no waves of its own)
export function curve(keys) {
  const n = keys.length, x = keys.map(k => k[0]), y = keys.map(k => k[1]), d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return t => {
    if (t <= x[0]) return y[0]; if (t >= x[n - 1]) return y[n - 1];
    let i = 0; while (t > x[i + 1]) i++;
    const h = x[i + 1] - x[i], s = (t - x[i]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * y[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * y[i + 1] + (s3 - s2) * h * m[i + 1];
  };
}
// signed distance to a convex or concave polygon with its corners rounded by r (negative inside)
export function poly(pts, r = 0) {
  const n = pts.length;
  const raw = (x, y) => {
    let d = Infinity, inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, ay] = pts[j], [bx, by] = pts[i], ex = bx - ax, ey = by - ay, t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1);
      d = Math.min(d, Math.hypot(x - ax - ex * t, y - ay - ey * t));
      if ((ay > y) !== (by > y) && x < ex * (y - ay) / ey + ax) inside = !inside;
    }
    return inside ? -d : d;
  };
  if (!r) return raw;
  // rounded: the polygon shrunk by r, then grown again
  const cx = pts.reduce((a, p) => a + p[0], 0) / n, cy = pts.reduce((a, p) => a + p[1], 0) / n, area = pts.reduce((a, p, i) => { const q = pts[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? 1 : -1;
  const lines = pts.map((p, i) => { const q = pts[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = (q[1] - p[1]) / l * area, ny = -(q[0] - p[0]) / l * area; return [nx, ny, nx * p[0] + ny * p[1] - r]; });
  const inner = lines.map((b, i) => { const a = lines[(i + n - 1) % n], D = a[0] * b[1] - a[1] * b[0]; return Math.abs(D) < 1e-6 ? pts[i] : [(a[2] * b[1] - a[1] * b[2]) / D, (a[0] * b[2] - a[2] * b[0]) / D]; });
  void cx; void cy; const f = poly(inner); return (x, y) => f(x, y) - r;
}

// P: { xf(z), xr(z): front and rear reach at a height · w(x, z): half width · nf, nr: squareness of the plan's corners
//      zb(x): the bottom edge · g(x, y): the deck's height · r(x): shoulder radius · spine: [x0, x1] the deck closes on
//      cols: spacing round the outline · rows: wall rows · deck: deck rows · at: places along the outline that must have a column · wall: the wall's rows, given · polar: the outline by direction · push(p): a small outward offset }
export class Shell {
  constructor(P) {
    this.P = P; const zr = P.zref, N = 4000, a = [];
    // the outline at a reference height, for even spacing and the distance round it
    let px = null, len = 0; for (let i = 0; i <= N; i++) { const [x, y] = this.plan(i / N, zr); if (px) len += Math.hypot(x - px[0], y - px[1]); px = [x, y]; a.push(len); }
    this.len = len; this.arc = a; this.N = N;
  }
  plan(t, z) {   // t 0 front centre .. 1 rear centre
    const P = this.P, th = t * Math.PI, c = Math.cos(th), s = Math.sin(th), n0 = c > 0 ? P.nf : P.nr, n = typeof n0 === 'function' ? n0(z) : n0, reach = c > 0 ? P.xf(z) : -P.xr(z);
    if (P.polar) {   // by direction from the middle: even steps on a very square end too, where the other way leaps from the centre line
      const r = (Math.abs(c) ** n + Math.abs(s) ** n) ** (-1 / n), x = P.xm + Math.abs(c) * r * (reach - P.xm); return [x, Math.abs(s) * r * P.w(x, z)];
    }
    const x = P.xm + Math.sign(c) * Math.abs(c) ** (2 / n) * (reach - P.xm) * Math.sign(c), k = Math.abs(s) ** (2 / n);
    return [x, k * P.w(x, z)];
  }
  tOf(u) { const want = u * this.len; let lo = 0, hi = this.N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.arc[m] < want) lo = m; else hi = m; } return (lo + (want - this.arc[lo]) / ((this.arc[hi] - this.arc[lo]) || 1)) / this.N; }
  // q in [0, 1]: the wall; [1, 2]: over the shoulder and across the deck
  at(u, q) {
    const P = this.P, t = this.tOf(clamp(u, 0, 1));
    // the wall's top at this column (its height depends on where it is, which depends on its height: three steps settle it)
    let ze = P.zref, xo, yo; for (let i = 0; i < 4; i++) { [xo, yo] = this.plan(t, ze); ze = P.top ? P.top(xo) : P.g(xo, yo) - P.r(xo); }
    let p;
    if (q <= 1) { const zb = P.zb(xo, yo), z = zb + (ze - zb) * q, [x, y] = this.plan(t, z); p = [x, y, z, z]; }
    else if (P.top) {
      // a roof grown from a rail that is given, not found by crossing two surfaces: it leaves the rail nearly in line with
      // a raked screen, and turns over with a rounded edge along the sides, up to the crown's height on the spine
      const k = (q - 1) ** 1.5, sx = clamp(xo, P.spine[0], P.spine[1]), x = xo + (sx - xo) * k, y = yo * (1 - k), m = 1 + P.edge * ss(.55, .98, yo / P.w(xo, ze));
      p = [x, y, ze + (P.g(sx, 0) - ze) * (1 - (1 - k) ** P.crown) ** (1 / m), ze + k * Math.hypot(xo - sx, yo)];
    }
    else {
      const k = q - 1, sx = clamp(xo, P.spine[0], P.spine[1]), D = Math.hypot(xo - sx, yo) || 1e-6, r = Math.min(P.r(xo), D), kr = .35;
      // the first part of the deck is the shoulder's quarter circle, the rest runs in to the spine
      const ang = Math.min(1, k / kr) * Math.PI / 2, d = k < kr ? r * (1 - Math.cos(ang)) : r + (D - r) * (k - kr) / (1 - kr), x = xo + (sx - xo) * d / D, y = yo * (1 - d / D);
      p = [x, y, P.g(x, y) - (k < kr ? r * (1 - Math.sin(ang)) : 0), ze + (k < kr ? r * ang : r * Math.PI / 2 + d - r)];
    }
    if (P.push) { const o = P.push(p, u, q); if (o) { p[0] += o[0]; p[1] += o[1]; p[2] += o[2]; } }
    return p;
  }
  normal(u, q) {
    q = Math.min(q, 1.98);   // (at the centre line itself the deck's columns meet: read just short of it)
    const e = 1.2e-3, f = 3e-3, u0 = Math.max(0, u - e), u1 = Math.min(1, u + e), q0 = Math.max(0, q - f), q1 = Math.min(1.985, q + f);
    const a = this.at(u0, Math.min(q, 1.985)), b = this.at(u1, Math.min(q, 1.985)), c = this.at(u, q0), d = this.at(u, q1), U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
    let n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]]; const l = Math.hypot(...n);
    if (l < 1e-9) return [0, 0, 1]; n = n.map(v => v / l);
    if (u < 1e-4 || u > 1 - 1e-4) { n[1] = 0; const m = Math.hypot(...n) || 1; n = n.map(v => v / m); }   // the centre line has no kink
    if (q >= 1.98) { n[1] = 0; const m = Math.hypot(...n) || 1; n = n.map(v => v / m); }
    return n;
  }
  vert(u, q) { const p = this.at(u, q); return { u, q, x: p[0], y: p[1], z: p[2], h: p[3], A: u * this.len, R: (1 - u) * this.len }; }
  // the place at a distance A round the outline and h up the section, d out from the surface
  on(A, h, d = 0) { const u = A / this.len; let lo = 0, hi = 1.9; for (let i = 0; i < 36; i++) { const m = (lo + hi) / 2; if (this.at(u, m)[3] < h) lo = m; else hi = m; } const p = this.at(u, lo), n = this.normal(u, lo); return { p: [0, 1, 2].map(i => p[i] + n[i] * d), n }; }
  // the triangles of the right half, split by cuts = [[fn(v), level], ...]
  mesh(cuts) {
    const P = this.P, nc = Math.round(this.len / P.cols), us = []; for (let i = 0; i <= nc; i++) us.push(i / nc);
    for (const A of P.at || []) { let k = 1; for (let i = 1; i < nc; i++) if (Math.abs(us[i] - A / this.len) < Math.abs(us[k] - A / this.len)) k = i; us[k] = A / this.len; }   // columns wanted at given places
    const qs = []; if (P.wall) qs.push(...P.wall); else for (let i = 0; i <= P.rows; i++) qs.push(i / P.rows); const kr = .35, nr = P.round ?? 4; for (let i = 1; i <= nr; i++) qs.push(1 + kr * i / nr); for (let i = 1; i <= P.deck; i++) qs.push(1 + kr + (1 - kr) * i / P.deck);
    const V = us.map(u => qs.map(q => this.vert(u, q))); let T = [];
    for (let i = 0; i < nc; i++) for (let j = 0; j < qs.length - 1; j++) { const a = V[i][j], b = V[i + 1][j], c = V[i + 1][j + 1], d = V[i][j + 1]; T.push([a, b, c], [a, c, d]); }
    const cache = new Map(), id = v => v.id ?? (v.id = Shell.ids++);
    // finer where it is asked for (P.refine(v): the longest edge wanted there): edges are halved, each one the same way
    // for both of its triangles
    if (P.refine) for (let pass = 0; pass < 3; pass++) {
      const half = new Map(), at = (a, b) => { if (id(a) > id(b)) [a, b] = [b, a]; const key = a.id + ':' + b.id; let m = half.get(key); if (m === undefined) { m = this.vert((a.u + b.u) / 2, (a.q + b.q) / 2); if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= Math.min(P.refine(a), P.refine(b), P.refine(m))) m = null; half.set(key, m); } return m; };
      const out = []; let any = false;
      for (const [a, b, c] of T) {
        const p = at(a, b), q = at(b, c), r = at(c, a), n = !!p + !!q + !!r; if (n) any = true;
        if (!n) out.push([a, b, c]); else if (n === 3) out.push([a, p, r], [p, b, q], [r, q, c], [p, q, r]);
        else if (n === 1) { const [x, y, z, m] = p ? [a, b, c, p] : q ? [b, c, a, q] : [c, a, b, r]; out.push([x, m, z], [m, y, z]); }
        else { const [x, y, z, m, k] = !r ? [a, b, c, p, q] : !p ? [b, c, a, q, r] : [c, a, b, r, p]; out.push([m, y, k], [x, m, k], [x, k, z]); }   // m on x-y, k on y-z
      }
      T = out; if (!any) break;
    }
    cuts.forEach(([fn, lv], ci) => {
      const val = v => { const k = 'f' + ci; let f = v[k]; if (f === undefined) { f = fn(v) - lv; if (Math.abs(f) < 1e-3) { f = 0; v.on = true; } v[k] = f; } return f; };
      const mid = (a, b) => { if (id(a) > id(b)) [a, b] = [b, a]; const key = ci + ':' + a.id + ':' + b.id; let m = cache.get(key); if (m) return m;
        let lo = 0, hi = 1, fa = val(a); for (let i = 0; i < 18; i++) { const t = (lo + hi) / 2, w = this.vert(a.u + (b.u - a.u) * t, a.q + (b.q - a.q) * t), f = fn(w) - lv; if ((f > 0) === (fa > 0)) lo = t; else hi = t; }
        const t = (lo + hi) / 2; m = this.vert(a.u + (b.u - a.u) * t, a.q + (b.q - a.q) * t); m['f' + ci] = 0; m.on = true; cache.set(key, m); return m; };
      // a corner that a line passes close by is moved onto it along its edge, rather than leaving a sliver beside it.
      // Corners already on a line, and those on the shell's own borders, stay.
      if (P.snap) {
        const want = new Map(), free = v => !v.on && v.u > 1e-6 && v.u < 1 - 1e-6 && v.q > 1e-6 && v.q < 2 - 1e-6;
        for (const t of T) for (let i = 0; i < 3; i++) { const a = t[i], b = t[(i + 1) % 3], fa = val(a), fb = val(b); if (fa * fb >= 0) continue;
          const s = fa / (fa - fb), [v, w, k] = s < .5 ? [a, b, s] : [b, a, 1 - s]; if (k < P.snap && free(v) && !(want.get(v)?.k <= k)) want.set(v, { k, w }); }
        for (const [v, { w }] of want) { if (want.has(w) && want.get(w).w === v && id(w) < id(v)) continue; const m = mid(v, w), d = Math.hypot(m.x - v.x, m.y - v.y, m.z - v.z), e = Math.hypot(w.x - v.x, w.y - v.y, w.z - v.z); if (d > e * P.snap * 1.3) continue;
          for (const c of ['u', 'q', 'x', 'y', 'z', 'h', 'A', 'R']) v[c] = m[c]; v['f' + ci] = 0; v.on = true; }
        cache.clear();
      }
      const out = [];
      for (const t of T) {
        const f = t.map(val), pos = f.some(v => v > 0), neg = f.some(v => v < 0); if (!pos || !neg) { out.push(t); continue; }
        const A = [], B = []; for (let i = 0; i < 3; i++) { const a = t[i], b = t[(i + 1) % 3], fa = f[i], fb = f[(i + 1) % 3]; if (fa >= 0) A.push(a); if (fa <= 0) B.push(a); if (fa * fb < 0) { const m = mid(a, b); A.push(m); B.push(m); } }
        for (const g of [A, B]) for (let i = 1; i < g.length - 1; i++) out.push([g[0], g[i], g[i + 1]]);
      }
      T = out;
    });
    return T;
  }
  // the half width of the wall at a side-view place (for parts fitted to it)
  // the deck's height at a place on it (between the ends of its spine)
  roofZ(x, y) { let lo = .001, hi = .999; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (this.at(m, 1)[0] > x) lo = m; else hi = m; } const u = lo; lo = 1; hi = 2; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (this.at(u, m)[1] > Math.abs(y)) lo = m; else hi = m; } return this.at(u, lo)[2]; }
  sideY(x, z) { let lo = .001, hi = .999; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (this.plan(m, z)[0] > x) lo = m; else hi = m; } return this.plan(lo, z)[1]; }
}
Shell.ids = 1;

// ---- fewer triangles where the surface is flat: a corner is merged into a neighbour when nothing would show it.
// key(i): what triangle i is made of (corners between different ones, and on the shell's borders, only slide along a
// straight edge) · eps: how far the surface may move · bend: how far its normal may turn (radians) · reach: the longest edge
// needle: how thin a triangle may come out · ease: one that is thinner already may be merged, if it gets no worse
export function thin(T, key, { eps, bend, reach, needle = 60, ease = false }) {
  // corners that landed on one spot become one, and a triangle left with no area goes
  const spot = new Map(), weld = v => { const k = [v.x, v.y, v.z].map(c => Math.round(c * 400)).join(); let w = spot.get(k); if (!w) spot.set(k, w = v); return w; };
  T = T.map((t, i) => ({ v: t.map(weld), k: key(i), dead: false, i })).filter(t => t.v[0] !== t.v[1] && t.v[1] !== t.v[2] && t.v[2] !== t.v[0]);
  const around = new Map(); for (const t of T) for (const v of t.v) { let a = around.get(v); if (!a) around.set(v, a = new Set()); a.add(t); }
  const sub = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const face = (a, b, c) => { const n = cross(sub(b, a), sub(c, a)), l = Math.hypot(...n); return l < 1e-7 ? null : [n[0] / l, n[1] / l, n[2] / l, l]; }, turn = Math.cos(bend);
  for (let pass = 0; pass < 8; pass++) {
    let done = 0;
    for (const [v, tv] of around) {
      if (!tv.size) continue;
      const ring = new Map(); for (const t of tv) for (const w of t.v) if (w !== v) { let e = ring.get(w); if (!e) ring.set(w, e = []); e.push(t); }
      const edge = [...ring].filter(([, e]) => e.length !== 2 || e[0].k !== e[1].k).map(([w]) => w);
      if (edge.length && edge.length !== 2) continue;
      if (edge.length) { const [a, b] = edge, d = sub(b, a), l = Math.hypot(...d) || 1, c = cross(sub(v, a), d); if (Math.hypot(...c) / l > eps * .7) continue; if (dot(sub(v, a), d) < 0 || dot(sub(v, b), d) > 0) continue; }
      let best = null, cost = Infinity;
      for (const w of edge.length ? edge : ring.keys()) {
        if (dot(v.n, w.n) < turn) continue;
        const shared = ring.get(w).length; let common = 0; for (const x of ring.keys()) if (x !== w && [...around.get(w)].some(t => t.v.includes(x))) common++;
        if (common !== shared) continue;
        let bad = 0; for (const t of tv) { if (t.v.includes(w)) continue; const q = t.v.map(x => x === v ? w : x), n = face(...q), o = face(...t.v); if (!n || (o && dot(n, o) < 1 - bend)) { bad = Infinity; break; }
          const off = Math.abs(dot(sub(v, w), n)); if (off > eps) { bad = Infinity; break; }
          let long = 0; for (let i = 0; i < 3; i++) long = Math.max(long, Math.hypot(...sub(q[i], q[(i + 1) % 3]))); if (long > reach || long * long / n[3] > needle && !(ease && o && long * long / n[3] <= Math.max(...[0, 1, 2].map(i => Math.hypot(...sub(t.v[i], t.v[(i + 1) % 3])))) ** 2 / o[3])) { bad = Infinity; break; }   // (not too long, nor a needle)
          for (const x of q) if (dot(v.n, x.n) < turn) { bad = Infinity; break; } if (bad === Infinity) break;
          bad = Math.max(bad, off / eps + long * .1); }
        if (bad < cost) { cost = bad; best = w; }
      }
      if (!best) continue;
      const aw = around.get(best); for (const t of tv) { if (t.v.includes(best)) { t.dead = true; for (const x of t.v) if (x !== v) around.get(x).delete(t); } else { t.v = t.v.map(x => x === v ? best : x); aw.add(t); } }
      tv.clear(); done++;
    }
    if (!done) break;
  }
  const at = []; const out = []; for (const t of T) if (!t.dead) { out.push(t.v); at.push(t.i); } return { T: out, at };
}

// ---- ambient occlusion, baked into vertex colours: rays from each vertex against the vehicle's own triangles and the
// ground under it. tris: Float32Array of 9 per triangle. Returns occ(p, n) → 0..1 (1: open)
export function occluder(tris, reach = 14, rays = 40, off = .1) {
  const n = tris.length / 9, C = 1.6, grid = new Map(), key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512);
  for (let t = 0; t < n; t++) { const o = t * 9, ux = tris[o + 3] - tris[o], uy = tris[o + 4] - tris[o + 1], uz = tris[o + 5] - tris[o + 2], wx = tris[o + 6] - tris[o], wy = tris[o + 7] - tris[o + 1], wz = tris[o + 8] - tris[o + 2];
    if (Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) < 1e-4) continue;   // (a triangle with no area can seem to stop every ray)
    const lo = [0, 1, 2].map(c => Math.floor(Math.min(tris[o + c], tris[o + 3 + c], tris[o + 6 + c]) / C)), hi = [0, 1, 2].map(c => Math.floor(Math.max(tris[o + c], tris[o + 3 + c], tris[o + 6 + c]) / C));
    for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) { const h = key(i, j, k); let g = grid.get(h); if (!g) grid.set(h, g = []); g.push(t); } }
  const dirs = []; for (let i = 0; i < rays; i++) { const z = Math.sqrt(1 - (i + .5) / rays), a = i * 2.399963, r = Math.sqrt(1 - z * z); dirs.push([Math.cos(a) * r, Math.sin(a) * r, z]); }   // cosine-weighted
  const hit = (ox, oy, oz, dx, dy, dz) => {
    const step = C * .7; for (let s = 0, last = null; s < reach; s += step) { const h = key(Math.floor((ox + dx * s) / C), Math.floor((oy + dy * s) / C), Math.floor((oz + dz * s) / C)); if (h === last) continue; last = h; const g = grid.get(h); if (!g) continue;
      for (const t of g) { const o = t * 9, ax = tris[o], ay = tris[o + 1], az = tris[o + 2], e1x = tris[o + 3] - ax, e1y = tris[o + 4] - ay, e1z = tris[o + 5] - az, e2x = tris[o + 6] - ax, e2y = tris[o + 7] - ay, e2z = tris[o + 8] - az;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-9) continue; const inv = 1 / det, tx = ox - ax, ty = oy - ay, tz = oz - az, a = (tx * px + ty * py + tz * pz) * inv; if (a < 0 || a > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, b = (dx * qx + dy * qy + dz * qz) * inv; if (b < 0 || a + b > 1) continue; const d = (e2x * qx + e2y * qy + e2z * qz) * inv; if (d > .02 && d < reach) return d; } }
    return Infinity;
  };
  return (p, nn) => {
    const [nx, ny, nz] = nn, up = Math.abs(nz) < .9 ? [0, 0, 1] : [1, 0, 0]; let tx = up[1] * nz - up[2] * ny, ty = up[2] * nx - up[0] * nz, tz = up[0] * ny - up[1] * nx; const l = Math.hypot(tx, ty, tz); tx /= l; ty /= l; tz /= l; const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    let open = 0; const ox = p[0] + nx * off, oy = p[1] + ny * off, oz = p[2] + nz * off;
    for (const [a, b, c] of dirs) { const dx = tx * a + bx * b + nx * c, dy = ty * a + by * b + ny * c, dz = tz * a + bz * b + nz * c, d = hit(ox, oy, oz, dx, dy, dz);
      if (d < Infinity) { open += .25 * ss(2, reach, d); continue; } open += dz < 0 ? .62 : 1; }   // (the road is darker than the sky)
    return open / rays;
  };
}

// an ellipse turned by a (approximate distance, exact at the edge)
export const oval = (cx, cy, rx, ry, a = 0) => { const c = Math.cos(a), s = Math.sin(a); return (x, y) => { const u = (x - cx) * c + (y - cy) * s, v = (y - cy) * c - (x - cx) * s, k = Math.hypot(u / rx, v / ry); return (k - 1) * Math.hypot(u, v) / (k || 1) || -Math.min(rx, ry); }; };
