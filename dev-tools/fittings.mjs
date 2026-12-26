// What the shell-built vehicles have in common (v24.4): laying a skin of panels, glass and lamps on a shell, and the
// parts fitted to it: tubes, lamps, bars, mirrors, wheel openings, wheels, and the shade baked into the colours.
// Used by coupe.mjs, everyday.mjs and heavy.mjs. Vehicle frame: x forward, y right, z up, 1 unit = 0.1 m.
import { Shell, poly, ss, clamp, occluder, thin } from './shell.mjs';
import { furnish, shadeCabin } from './cabin.mjs';
const PI = Math.PI;
export const FAR = 9;   // a distance that means "nowhere near"

// places on a shell, as signed distances (negative inside), only near where they apply. A: the distance round the outline
// from the front's middle, R: from the rear's middle.
// Each knows its corners, so that the skin can be made finer there.
const outline = (pts, r, near, across) => { const f = poly(pts, r), d = v => near(v) ? f(across(v), v.z) : FAR; d.round = r; d.corner = v => near(v) ? Math.min(...pts.map(p => Math.hypot(p[0] - across(v), p[1] - v.z))) : FAR; return d; };
const rect = (a0, a1, z0, z1) => [[a0 || -a1, z0], [a1, z0], [a1, z1], [a0 || -a1, z1]];
export const onFront = (a0, a1, z0, z1, r = .3, q = 1.05) => outline(rect(a0, a1, z0, z1), r, v => v.A < a1 + 3 && v.q < q, v => v.A);
export const onRear = (a0, a1, z0, z1, r = .3, q = 1.05) => outline(rect(a0, a1, z0, z1), r, v => v.R < a1 + 3 && v.q < q, v => v.R);
export const onSide = (pts, r = .3, y = 5, q = 1.05) => { const x0 = Math.min(...pts.map(p => p[0])) - 3, x1 = Math.max(...pts.map(p => p[0])) + 3; return outline(pts, r, v => v.y > y && v.q < q && v.x > x0 && v.x < x1, v => v.x); };
export const box = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
export const inter = (r, ...d) => { const o = Math.hypot(...d.map(v => Math.max(v + r, 0))); return (o > 0 ? o : Math.max(...d) + r) - r; };   // inside all of them, corners rounded by r
// the distance round a shell's outline, from the front or the rear, at which it reaches a share k of the half width at height z
export const reach = (S, k, z, rear) => { for (let i = 0; i <= 2000; i++) { const u = i / 4000, [x, y] = S.plan(S.tOf(rear ? 1 - u : u), z); if (y >= k * S.P.w(x, z)) return u * S.len; } return 0; };

// every level is cut from the same fine grid, so that no lamp is lost between its corners, and then thinned: the lesser the
// level, the harder. n: sides of the tyres, rings: of round lamps, tube: of tubes
export const levels = (grid, more = {}, mid = {}, far = {}) => ({
  close: { ...grid, n: 32, rings: 14, tube: 6, snap: .3, fine: .48, thin: { eps: .015, bend: .05, reach: 3.2, ...more } },
  mid: { ...grid, n: 16, rings: 7, tube: 4, snap: .3, fine: .8, thin: { eps: .07, bend: .31, reach: 10, ...more, ...mid } },
  far: { ...grid, n: 10, rings: 5, tube: 3, snap: .3, thin: { eps: .28, bend: .85, reach: 24, needle: 300, ...more, ...far } }
});

// a lower body's shell from a profile, with what every builder asks of it. bodyOf: the shell's own measures; clear: the
// room round a wheel
export function begin({ profile: P, L, W, level, inside }, LEVELS, bodyOf, clear) {
  const LV = inside && !inside.fine ? { ...LEVELS[level], thin: LEVELS.far.thin } : LEVELS[level], R = P.wheel, AX = P.axles.map(a => a * L), AR = R + clear, HW = W / 2;
  const archD = (x, z) => Math.min(...AX.map(a => Math.hypot(x - a, z - R))) - AR;
  const body = new Shell({ polar: true, cols: LV.body[0], rows: LV.body[1], round: LV.body[2], deck: LV.body[3], snap: LV.snap, ...(LV.wall ? { wall: LV.wall } : {}), ...bodyOf({ HW, AX, R, AR, archD }) });
  return { LV, R, AX, AR, HW, archD, body, close: level === 'close', far: level === 'far', arch: v => v.y > HW * .5 && v.q < 1.05 ? archD(v.x, v.z) : FAR };
}

// norm, W; LV: how finely (n, rings, tube); level; B, D: the body's and the driver's door's parts; body: the lower shell;
// AX: axles, R: wheel radius, AR: the opening's radius
// inside (v24.7): { fine, spots }: only what is inside is wanted (cabin.mjs): the skin gives its lining, interior() the rest
export function fittings({ Part, norm, LV, level, B, D, body, AX, R, AR, HW, inside = null }) {
  const C0 = inside && new Part('cabin'), LINE = inside && { C: C0, DC: !D ? null : inside.fine ? new Part('door_card', D.origin) : C0 };   // (the plain cabin is one part: nothing of it moves)
  const close = level === 'close', far = level === 'far';
  const flip = t => t.map(v => ({ ...v, y: -v.y, n: [v.n[0], -v.n[1], v.n[2]] }));
  const inset = (t, d) => t.map(v => ({ ...v, x: v.x - v.n[0] * d, y: v.y - v.n[1] * d, z: v.z - v.n[2] * d }));   // moved in along its normals (a recess)
  const add = (part, mat, t, k = 1) => part.poly(mat, t.map(v => [v.x, v.y, v.z]), t.map(v => v.n), k);
  const mean = t => { const o = {}; for (const c of ['x', 'y', 'z', 'A', 'R', 'q', 'h', 'u']) o[c] = (t[0][c] + t[1][c] + t[2][c]) / 3; return o; };
  // a tube along a path, n sides, radius r(t)
  const tube = (part, mat, path, r, n = LV.tube, caps = true, k = 1) => {
    const rings = path.map((p, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), up = Math.abs(d[2]) > .9 ? [1, 0, 0] : [0, 0, 1], s = norm([d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]), v = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]], rr = typeof r === 'function' ? r(i / (path.length - 1)) : r, [ra, rb] = Array.isArray(rr) ? rr : [rr, rr];
      return { d, p: Array.from({ length: n }, (_, j) => { const a = j / n * 2 * PI, c = Math.cos(a), q = Math.sin(a); return { p: [0, 1, 2].map(m => p[m] + s[m] * c * ra + v[m] * q * rb), n: norm([0, 1, 2].map(m => s[m] * c / ra + v[m] * q / rb)) }; }) }; });
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) { const a = rings[i].p[j], b = rings[i].p[(j + 1) % n], c = rings[i + 1].p[(j + 1) % n], d = rings[i + 1].p[j]; part.poly(mat, [a.p, b.p, c.p, d.p], [a.n, b.n, c.n, d.n], k); }
    if (caps) { part.poly(mat, rings[0].p.map(q => q.p), rings[0].d.map(v => -v), k); part.poly(mat, rings.at(-1).p.map(q => q.p), rings.at(-1).d, k); }
  };
  const disc = (part, mat, c, ax, r, n = LV.rings, k = 1) => { const u = Math.abs(ax[2]) > .9 ? [1, 0, 0] : [0, 0, 1], a = norm([ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]]), b = [ax[1] * a[2] - ax[2] * a[1], ax[2] * a[0] - ax[0] * a[2], ax[0] * a[1] - ax[1] * a[0]]; part.poly(mat, Array.from({ length: n }, (_, i) => { const t = i / n * 2 * PI; return [0, 1, 2].map(m => c[m] + (a[m] * Math.cos(t) + b[m] * Math.sin(t)) * r); }), ax, k); };
  // ---------------------------------------------------------------- wheels
  const lathe = (part, cx, s, prof, N, twist = 0) => {   // prof: [y (outward), radius, material, shade]
    const p = (y, r, j) => { const a = (j + twist) / N * 2 * PI; return [cx + Math.cos(a) * r, s * y, R + Math.sin(a) * r]; };
    for (let i = 0; i < prof.length - 1; i++) { const [y0, r0, m, k = 1] = prof[i], [y1, r1] = prof[i + 1]; if (!m) continue;
      const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l * -1, (b[0] - a[0]) / l]; }, own = dir(prof[i], prof[i + 1]), sm = j => { const q = prof[j - 1] && prof[j - 1][2] ? dir(prof[j - 1], prof[j]) : own, w = prof[j + 1] && prof[j][2] ? dir(prof[j], prof[j + 1]) : own; const c = q[0] * w[0] + q[1] * w[1]; return c > .6 ? [q[0] + w[0], q[1] + w[1]] : own; }, na = sm(i), nb = sm(i + 1);
      const nv = (n, j) => { const a = (j + twist) / N * 2 * PI; return norm([Math.cos(a) * n[1], s * n[0], Math.sin(a) * n[1]]); };
      for (let j = 0; j < N; j++) part.poly(m, [p(y0, r0, j), p(y0, r0, j + 1), p(y1, r1, j + 1), p(y1, r1, j)], [nv(na, j), nv(na, j + 1), nv(nb, j + 1), nv(nb, j)], k); }
  };
  // ---- a skin of panels on a shell. Everything is a signed distance d(v), negative inside.
  // feats, the first that applies: { d, mat, k, sink (in; negative: proud), rim: [width, mat, k] round it, wall: [mat, k] its edge,
  //   side: 'l' or 'r' for one side only, fine: 'close' or 'mid', the coarsest level that has it }
  // lines: [d, its levels, fine]: places that must have corners, for a crease, a step, or a strip narrower than the grid
  //   (whose own distance, the same on both sides of it, can miss it) · seams: shut lines · door: what of the left side is the driver's door, span: its two edges along the length, high: how far up its inside goes, lined: what that is · omit: left open · base: what the rest is
  const RANK = { close: 0, mid: 1, far: 2 };
  const skin = (shell, { feats = [], seams = [], door = null, omit = [], lines = [], base = 'paint', gap = .055, back = .75, high = 1.1, lined = 'trim', span = [-1e9, 1e9], line = null }) => {
    const F = feats.filter(f => RANK[f.fine || 'far'] >= RANK[level]), S = far ? [] : seams, cuts = [];
    for (const d of omit) cuts.push([d, 0]);
    if (LINE && line?.z) cuts.push([v => v.z, line.z], ...(line.x !== undefined ? [[v => v.x, line.x]] : []));
    for (const [d, levels, fine = 'mid'] of lines) if (RANK[fine] >= RANK[level]) for (const l of levels) cuts.push([d, l]);
    for (const f of F) { cuts.push([f.d, 0]); if (f.rim && !far) cuts.push([f.d, f.rim[0]]); }
    for (const d of S) cuts.push([d, -gap], [d, gap]);
    // fine triangles where an outline turns a corner (d.corner(v): how far the nearest one is); its straights need none
    const near = LV.fine ? F.filter(f => f.d.corner && (f.rim || f.sink)) : []; shell.P.refine = near.length ? v => { let e = Infinity; for (const f of near) { const c = f.d.corner(v); if (c < f.d.round + LV.fine * 1.7 && Math.abs(f.d(v)) < LV.fine * 1.5) e = Math.min(e, Math.max(LV.fine, f.d.round * .7)); } return e; } : null;
    let T = shell.mesh(cuts); for (const t of T) for (const v of t) if (!v.n) v.n = shell.normal(v.u, v.q);
    // what each triangle is, on the right and on the left: { mat, k, sink, f (its feature), door }
    const what = (c, side) => {
      let f = null, rim = false; for (const g of F) { if (g.side && g.side !== side) continue; const d = g.d(c); if (d < 0) { f = g; break; } if (g.rim && !far && d < g.rim[0]) { f = g; rim = true; break; } }
      const own = side === 'l' && door && !far && door(c) < 0;
      if (S.some(d => Math.abs(d(c)) < gap)) return { mat: 'shade', k: .16, sink: 0, own };
      if (!f) return { mat: base, k: 1, sink: 0, own };
      return rim ? { mat: f.rim[1], k: f.rim[2] ?? 1, sink: 0, own } : { mat: f.mat, k: f.k ?? 1, sink: far ? 0 : f.sink || 0, f, own };
    };
    const kinds = new Map(), id = o => { const k = [o.mat, o.k, o.sink, o.own, o.f ? F.indexOf(o.f) : -1].join(); if (!kinds.has(k)) kinds.set(k, kinds.size); return kinds.get(k); };
    let L = []; T = T.filter(t => { const c = mean(t); if (omit.some(d => d(c) < 0)) return false; const r = what(c, 'r'), l = what(c, 'l'); L.push({ r, l, key: id(r) + ':' + id(l) + (LINE && line && c.z < line.z ? 'v' : ''), inner: door && !far && back && door(c) < -gap && c.q < high && l.mat !== 'glass' }); return true; });
    { const o = thin(T, i => L[i].key, LV.thin); T = o.T; L = o.at.map(i => L[i]); }
    // (a recess has its wall along its outline only: an edge with the same recess on both sides is inside it, though both its
    // ends may lie on the outline)
    const nums = new Map(), num = v => { let n = nums.get(v); if (!n) nums.set(v, n = nums.size + 1); return n; }, edge = (a, b, f, side) => { const p = num(a), q = num(b); return side + F.indexOf(f) + ':' + Math.min(p, q) + ':' + Math.max(p, q); }, inside = new Map();
    T.forEach((t, i) => { for (const side of ['r', 'l']) { const o = L[i][side]; if (o.sink && o.f.wall) for (let e = 0; e < 3; e++) { const k = edge(t[e], t[(e + 1) % 3], o.f, side); inside.set(k, (inside.get(k) || 0) + 1); } } });
    T.forEach((t, i) => { for (const side of ['r', 'l']) {
      const o = L[i][side], own = o.own && t.every(v => v.x > span[0] - .008 && v.x < span[1] + .008), put = (mat, q, k) => add(own ? D : B,   // (nothing of the door may reach past its edges)
        mat, side === 'l' ? flip(q) : q, k);
      put(o.mat, o.sink ? inset(t, o.sink) : t, o.k);
      if (o.sink && o.f.wall) for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3], c = t[(e + 2) % 3]; if (Math.abs(o.f.d(a)) > .004 || Math.abs(o.f.d(b)) > .004 || inside.get(edge(a, b, o.f, side)) > 1) continue;
        // (its edge faces square to the outline)
        const q = inset([a, b], o.sink), s = Math.sign(o.sink), u = [b.x - a.x, b.y - a.y, b.z - a.z], w = [c.x - a.x, c.y - a.y, c.z - a.z], m = (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2 || 1), n = norm(w.map((x, k) => (x - u[k] * m) * s));
        for (const h of [[a, b, q[1]], [a, q[1], q[0]]]) put(o.f.wall[0], h.map(v => ({ ...v, n })), o.f.wall[1] ?? 1); }
    } });
    // the lining: every panel over the window line again, from the inside, with a lip at each window's edge (line: { z, x: only above, only ahead })
    if (LINE && line) { const G = F.filter(f => f.mat === 'glass'), dk = line.d ?? .34; T.forEach((t, i) => { const c = mean(t); if (c.z < line.z || c.x < (line.x ?? -1e9)) return; for (const side of ['r', 'l']) { const o = L[i][side]; if (o.mat === 'glass') continue; const P = o.own && LINE.DC ? LINE.DC : LINE.C, S1 = q => side === 'l' ? flip(q) : q;
      add(P, 'headliner', S1(inset(t, dk)).map(v => ({ ...v, n: v.n.map(x => -x) })), line.k ?? 1);
      for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3], w = t[(e + 2) % 3]; const g = G.find(f => (!f.side || f.side === side) && Math.abs(f.d(a)) < .004 && Math.abs(f.d(b)) < .004); if (!g || g.sink >= dk) continue; const q0 = inset([a, b], Math.max(.05, g.sink || 0)), q1 = inset([a, b], dk), n = norm([(a.x + b.x) / 2 - w.x, (a.y + b.y) / 2 - w.y, (a.z + b.z) / 2 - w.z]); for (const h of [[q0[0], q0[1], q1[1]], [q0[0], q1[1], q1[0]]]) add(P, 'trim', S1(h.map(v => ({ ...v, n }))), 1); } } }); }
    // the door's own thickness, seen when it opens: an inner skin set in from the outer
    T.forEach((t, i) => { if (L[i].inner && t.every(v => v.x > span[0] - .008 && v.x < span[1] + .008)) add(D, lined, flip(inset(t, back)).map(v => ({ ...v, n: v.n.map(c => -c) })), .8); });
  };
  const mir = (s, q) => [q[0], s * q[1], q[2]];
  // a bar along the skin from A = a0 to a1 at height z, d out from it (on both sides; rear: measured from the rear centre)
  const bar = (shell, mat, a0, a1, z, d, r, { rear = false, n = close ? 8 : 3, sides = 4, k = 1, z1 = z } = {}) => { for (const s of [-1, 1]) tube(B, mat, Array.from({ length: n + 1 }, (_, i) => { const A = a0 + (a1 - a0) * i / n; return mir(s, shell.on(rear ? shell.len - A : A, z + (z1 - z) * i / n, d).p); }), r, sides, true, k); };
  // a round lamp in a bright bowl, sunk d into the skin
  const lampBowl = (shell, A, h, d, rad, depth, { mat = 'lamp_head', turn = [.5, .75, .6], n = LV.rings, squash = 1 } = {}) => { for (const s of [-1, 1]) {
    const { p, n: n0 } = shell.on(A, h, d), nn = mir(s, norm([n0[0] + turn[0], n0[1] * turn[1], n0[2] * turn[2]])), c = mir(s, p), a = norm([nn[1], -nn[0], 0]), b = [nn[1] * a[2] - nn[2] * a[1], nn[2] * a[0] - nn[0] * a[2], nn[0] * a[1] - nn[1] * a[0]];
    const hoop = (rr, o) => Array.from({ length: n + 1 }, (_, k) => { const t = k / n * 2 * PI; return [0, 1, 2].map(i => c[i] + nn[i] * o + (a[i] * Math.cos(t) + b[i] * Math.sin(t) * squash) * rr); });
    const rg = [[rad, depth], [rad * .8, depth * .35], [rad * .4, 0]].map(([rr, o]) => hoop(rr, o));
    for (let q = 0; q < 2; q++) for (let k = 0; k < n; k++) { const out = norm([0, 1, 2].map(i => c[i] - rg[q][k][i])); B.poly('reflector', [rg[q][k], rg[q][k + 1], rg[q + 1][k + 1], rg[q + 1][k]], norm([0, 1, 2].map(i => out[i] * .8 + nn[i])), .85); }
    B.poly(mat, hoop(rad * .62, depth * .5).slice(0, n), nn);
  } };
  // a mirror: a shaped shell on a stalk, its glass in the back. c: its middle on the right side; w, h: half sizes; square:
  // how square its outline; prof: [x, share of the size] from the glass forward; legs: the stalks' paths
  const mirror = ({ c, w, h, square = .72, prof = [[-.55, .9], [-.45, 1], [.1, .98], [.5, .8], [.72, .4]], mat = 'paint', legs = [], onDoor = true, thick = [.16, .3] }) => { for (const s of [-1, 1]) {
    const M = s < 0 && onDoor && !far ? D : B, K = close ? 16 : far ? 4 : 8, pr = close ? prof : [prof[1], prof[2], prof.at(-1)], last = pr.length - 1, tw = K === 4 ? PI / 4 : 0, up = K === 4 ? 1.35 : 1;
    const rg = pr.map(([dx, k]) => Array.from({ length: K }, (_, j) => { const a = j / K * 2 * PI + tw, ca = Math.cos(a), sa = Math.sin(a); return [c[0] + dx, c[1] + Math.sign(ca) * Math.abs(ca) ** square * w * k * up, c[2] + Math.sign(sa) * Math.abs(sa) ** square * h * k * up]; }));
    const nn = (i, j) => { const a = rg[i][(j + 1) % K], b = rg[i][(j + K - 1) % K], e = rg[Math.min(last, i + 1)][j], d = rg[Math.max(0, i - 1)][j], U = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], V = [e[0] - d[0], e[1] - d[1], e[2] - d[2]]; return mir(s, norm([U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]])); };
    for (let i = 0; i < last; i++) for (let j = 0; j < K; j++) { const k = (j + 1) % K; M.poly(mat, [rg[i][j], rg[i][k], rg[i + 1][k], rg[i + 1][j]].map(q => mir(s, q)), [nn(i, j), nn(i, k), nn(i + 1, k), nn(i + 1, j)]); }
    M.poly(mat, rg[last].map(q => mir(s, q)), [1, 0, 0]); M.poly('trim', rg[0].map(q => mir(s, q)), [-1, 0, 0]);
    M.poly('mirror', rg[0].map(q => mir(s, [q[0] - .02, c[1] + (q[1] - c[1]) * .9, c[2] + (q[2] - c[2]) * .88])), [-1, 0, 0]);
    for (const l of legs) tube(M, 'trim', l.map(q => mir(s, q)), () => thick);
  } };
  // a pull handle at (x, z) on the side: a dark dish and a bar across it
  const handle = (shell, x, z, { len = 1.9, mat = 'trim', door = false } = {}) => { if (far) return; for (const s of [-1, 1]) {
    const M = s < 0 && door ? D : B, y = shell.sideY(x, z), y1 = shell.sideY(x + len, z), P4 = (o, dz0, dz1) => [[x - .15, y + o, z + dz0], [x + len + .15, y1 + o, z + dz0], [x + len + .15, y1 + o, z + dz1], [x - .15, y + o, z + dz1]].map(q => mir(s, q));
    M.poly('lens_dark', P4(.05, -.5, .36), [0, s, 0], .8); if (!close) continue;
    tube(M, mat, [[x, y + .12, z], [x + .2, y + .3, z], [x + len - .2, y1 + .3, z], [x + len, y1 + .12, z]].map(q => mir(s, q)), () => [.12, .25], 6); } };
  const plate = (x, y0, y1, z0, z1) => B.poly('plate', [[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]], [Math.sign(x), 0, 0]);
  // a pressed wheel or a plastic cover inside the tyre. prof: [out, share of the rim's radius, material, shade] from the edge
  // in; holes: { n, r0, r1, a: half width at r0 and r1 (radians), mat }; nuts: [how many, at, size, material]
  const coverFace = ({ prof, holes, nuts }) => ({ w, ax, s, yo, rr, N }) => {
    const P1 = (far ? prof.filter((_, i) => i === 0 || i === prof.length - 1 || prof[i].at(-1) === 'keep') : prof).map(([o, r, m, k]) => [yo + o, rr * r, m, k]);
    lathe(w, ax, s, P1, N);
    const yAt = r => { for (let i = 0; i < prof.length - 1; i++) { const [o0, r0] = prof[i], [o1, r1] = prof[i + 1]; if (r <= r0 && r >= r1) return yo + o0 + (o1 - o0) * (r0 - r) / ((r0 - r1) || 1); } return yo; };
    const pt = (r, a, o = .025) => [ax + Math.cos(a) * r * rr, s * (yAt(r) + o + (far ? .06 : 0)), R + Math.sin(a) * r * rr];
    if (holes) for (let i = 0; i < holes.n; i++) { const a = (i + .5) / holes.n * 2 * PI + PI / 2, [a0, a1] = holes.a, { r0, r1 } = holes, c = (holes.cut ?? .25);
      const q = close ? [pt(r0, a - a0 * (1 - c)), pt(r0, a + a0 * (1 - c)), pt(r0 + (r1 - r0) * c, a + a0), pt(r1 - (r1 - r0) * c, a + a1), pt(r1, a + a1 * (1 - c)), pt(r1, a - a1 * (1 - c)), pt(r1 - (r1 - r0) * c, a - a1), pt(r0 + (r1 - r0) * c, a - a0)] : [pt(r0, a - a0), pt(r0, a + a0), pt(r1, a + a1), pt(r1, a - a1)];
      w.poly(holes.mat || 'lens_dark', q, [0, s, 0], holes.k ?? 1); }
    if (nuts && close) for (let i = 0; i < nuts[0]; i++) { const a = i / nuts[0] * 2 * PI + PI / 2, p = pt(nuts[1], a, 0); lathe2(w, p, s, nuts[2], nuts[3]); }
  };
  const lathe2 = (w, p, s, r, mat) => tube(w, mat, [[p[0], p[1] - s * .05, p[2]], [p[0], p[1] + s * r * 1.1, p[2]]], r, 6);
  const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * 2 * PI));
  const wells = (deep = 5.2) => {
    // ---------------------------------------------------------------- the wheel openings and the floor
    for (const s of [-1, 1]) for (const ax of AX) {
      const n = close ? 24 : far ? 8 : 14, pts = []; for (let i = 0; i <= n; i++) { const t = -.32 + (PI + .64) * i / n, x = ax + Math.cos(t) * AR, z = R + Math.sin(t) * AR; if (z > body.P.zb(x) - .02) pts.push([x, z]); }
      const yo = p => { const y = body.sideY(p[0], p[1]); return y + (body.P.push([p[0], y, p[1]], 0, .5)?.[1] || 0); }, yi = HW - deep;
      for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], na = norm([ax - a[0], 0, R - a[1]]), nb = norm([ax - b[0], 0, R - b[1]]), ya = yo(a), yb = yo(b);
        B.poly('shade', [[a[0], s * ya, a[1]], [b[0], s * yb, b[1]], [b[0], s * (yb - .45), b[1]], [a[0], s * (ya - .45), a[1]]], [na, nb, nb, na], .5);   // the rolled lip
        B.poly('well', [[a[0], s * (ya - .45), a[1]], [b[0], s * (yb - .45), b[1]], [b[0], s * yi, b[1]], [a[0], s * yi, a[1]]], [na, nb, nb, na], .8); }
      B.poly('well', [...pts.map(q => [q[0], s * yi, q[1]])], [0, s, 0], .6);
    }
    { const n = close ? 40 : far ? 9 : 24; for (let i = 0; i < n; i++) { const a = body.at(.03 + .94 * i / n, 0), b = body.at(.03 + .94 * (i + 1) / n, 0), inA = AX.some(x => Math.abs((a[0] + b[0]) / 2 - x) < AR - .1), k = inA ? (HW - deep) / Math.max(a[1], 5) : 1, kb = inA ? (HW - deep) / Math.max(b[1], 5) : 1; B.poly('trim', [[a[0], -a[1] * k, a[2] + .02], [b[0], -b[1] * kb, b[2] + .02], [b[0], b[1] * kb, b[2] + .02], [a[0], a[1] * k, a[2] + .02]], [0, 0, -1], .5); } }
  };
  // a wheel on each end of each axle. widths: per axle, the rear first; tuck: how far in from the body's side; rim: its
  // share of the wheel's radius; face: draws what is inside the tyre (without one: the coupe's five spokes)
  // first: the number of the first of these axles on the vehicle · out: how far out the wheels stand, where the body isn't
  // over them · dual: two tyres side by side at each end, turning as one
  const wheelsOf = ({ widths, tuck = .05, rim = .735, face = null, first = 0, out = null, dual = false }) => {
    const wheels = [];
    AX.forEach((ax, i) => { for (const s of [-1, 1]) {
      const wid = widths[i], yo = (out ?? body.sideY(ax, R + AR * .8)) - tuck, yi = yo - wid, w = new Part(`wheel_${i + first}_${s < 0 ? 'l' : 'r'}`, [ax, s * (yo + yi) / 2, R]), rr = R * rim, N = LV.n;
      if (dual) { const y1 = yi - .5, y0 = y1 - wid; lathe(w, ax, s, far ? [[y0, R * .8, 'tyre', .8], [y0 + .35, R, 'tyre', .9], [y1 - .3, R, 'tyre', .8], [y1, R * .8, null]] : [[y0 + .1, rr, 'tyre', .6], [y0, R * .87, 'tyre', .7], [y0 + .2, R * .97, 'tyre', .8], [y0 + .4, R, 'tyre', .9], [y1 - .4, R, 'tyre', .8], [y1 - .1, R * .96, 'tyre', .6], [y1, R * .87, 'tyre', .5], [y1 - .1, rr, null]], N); }
      // the tyre: tread with three grooves, rounded shoulders, a bulged side wall with a raised band
      const tr = R, tread = [], g0 = yi + .35, g1 = yo - .35, ng = 3; if (!close) tread.push([g0, tr, 'tyre', 1]); else for (let k = 0; k < ng; k++) { const a = g0 + (g1 - g0) * k / ng, b = g0 + (g1 - g0) * (k + 1) / ng - .12; tread.push([a, tr, 'tyre', 1], [b, tr, 'tyre', .7], [b + .02, tr - .1, 'tyre', .6], [b + .1, tr - .1, 'tyre', .7]); }
      if (far) lathe(w, ax, s, [[yi, tr * .8, 'tyre', .9], ...tread, [g1, tr, 'tyre', 1], [yo + .03, tr * .88, 'tyre', 1.05], [yo - .05, rr, 'hub', .9], [yo - .3, rr * .92, 'rim_dark', .8], [yo - .45, 0, null]], N);
      else lathe(w, ax, s, [[yi + .1, rr, 'tyre', .7], [yi - .02, tr * .87, 'tyre', .8], [yi + .12, tr * .965, 'tyre', .9], ...tread, [g1, tr, 'tyre', 1], [yo - .1, tr * .967, 'tyre', 1], ...(close ? [[yo + .03, tr * .905, 'tyre', 1.15], [yo + .05, tr * .845, 'tyre', 1]] : [[yo + .04, tr * .875, 'tyre', 1.1]]), [yo + .0, tr * .785, 'tyre', .85], [yo - .12, rr * 1.005, null]], N);
      if (face) { face({ w, ax, s, yo, yi, rr, N }); wheels.push(w); continue; }
      // the rim: an outer flange, a deep barrel, the brake disc and hub behind the spokes
      if (!far) {
        lathe(w, ax, s, [[yo - .1, rr * 1.01, 'hub', 1.1], ...(close ? [[yo - .02, rr * .985, 'hub', 1.1]] : []), [yo - .1, rr * .945, 'hub', .9], [yo - .35, rr * .92, 'rim_dark', 1], [yo - 1.7, rr * .9, 'rim_dark', .7], [yo - 1.75, 0, null]], N);
        lathe(w, ax, s, [[yo - 1.25, rr * .8, 'rotor', 1], [yo - 1.25, rr * .42, 'rim_dark', 1], [yo - 1.0, rr * .4, 'rim_dark', 1], [yo - 1.0, 0, null]], close ? 28 : 14);
        lathe(w, ax, s, [[yo - 1.75, rr * .9, 'well', 1], [yo - 1.75, .01, null]], close ? 20 : 12);
        lathe(w, ax, s, [[yo - .75, rr * .235, 'hub', .8], [yo - .3, rr * .22, 'hub', 1], [yo - .2, rr * .17, 'hub', 1.05], [yo - .2, rr * .13, 'lens_dark', 1], ...(close ? [[yo - .17, rr * .11, 'lens_dark', 1], [yo - .17, .001, null]] : [[yo - .2, 0, null]])], close ? 20 : 10);
      }
      // five spokes: each a tapered bar with a flat face and chamfered sides, dished toward the hub
      const pt = (y, r, a, off) => [ax + Math.cos(a) * r - Math.sin(a) * off, s * y, R + Math.sin(a) * r + Math.cos(a) * off];
      for (let k = 0; k < 5; k++) {
        const a0 = k / 5 * 2 * PI + PI / 2, st = [[.16, yo - .22, .3, .0], [.42, yo - .2, .31, .0], [.72, yo - .14, .34, .0], [.95, yo - .06, .5, .0]].map(([f0, y, hw]) => { return { r: rr * f0, y, hw, a: a0 }; });
        if (far) st.splice(1, 2);
        for (let i2 = 0; i2 < st.length - 1; i2++) { const A = st[i2], C = st[i2 + 1], P4 = (q, o, d) => pt(q.y - d, q.r, q.a, o * q.hw);
          const tang = [-Math.sin(A.a), 0, Math.cos(A.a)];
          w.poly('hub', [P4(A, -.62, 0), P4(A, .62, 0), P4(C, .62, 0), P4(C, -.62, 0)], [Math.cos(A.a) * -.12, s, Math.sin(A.a) * -.12]);
          if (!far) for (const o of [-1, 1]) { w.poly('hub', [P4(A, o * .62, 0), P4(A, o, .08), P4(C, o, .08), P4(C, o * .62, 0)], norm([tang[0] * o, s * .9, tang[2] * o]), .95); w.poly('hub', [P4(A, o, .08), P4(A, o * .8, .5), P4(C, o * .8, .5), P4(C, o, .08)], [tang[0] * o, 0, tang[2] * o], .55); } } }
      if (close) for (let k = 0; k < 5; k++) { const a = k / 5 * 2 * PI + PI / 2 + PI / 5, c = [ax + Math.cos(a) * rr * .17, s * (yo - .19), R + Math.sin(a) * rr * .17]; disc(w, 'rim_dark', c, [0, s, 0], .075, 6); }
      // the caliper is fixed to the axle in life; here it would spin, so it is left out
      wheels.push(w);
    } });
    return wheels;
  };
  // name: whose shade it is; glassZ: trim above this is round the windows, and casts none; again: builds the close level
  const shade = (name, parts, glassZ, again, off = .1) => {
    // ---------------------------------------------------------------- occlusion into the vertex colours
    // every level is shaded by the close level's triangles: the places are the same, and a coarse body would shade itself
    if (close) {
      const tris = [], G = 40;
      for (const p of parts) for (const [m, q] of p.prims) for (let i = 0; i < q.pos.length; i += 9) if (m !== 'trim' || p !== B || q.pos[i + 2] < glassZ) for (let k = i; k < i + 9; k++) tris.push(q.pos[k] + p.origin[(k - i) % 3]);   // (whole triangles)
      tris.push(-G, -G, 0, G, -G, 0, G, G, 0, -G, -G, 0, G, G, 0, -G, G, 0);   // the road
      shades.set(name, occluder(Float32Array.from(tris), 14, 40, off));
    } else if (!shades.has(name)) again();
    const shadeBy = shades.get(name);
    const memo = new Map();
    for (const p of parts) { const wheel = p.name.startsWith('wheel'); for (const [m, q] of p.prims) { if (m.startsWith('lamp') || m === 'glass' || m === 'plate' || m === 'mirror') continue;
      for (let i = 0; i < q.pos.length; i += 3) { const pt = [q.pos[i] + p.origin[0], q.pos[i + 1] + p.origin[1], q.pos[i + 2] + p.origin[2]], n = [q.nrm[i], q.nrm[i + 1], q.nrm[i + 2]];
        let o; if (wheel) o = .8; else { const key = pt.map(v => v.toFixed(2)).join() + n.map(v => v.toFixed(1)).join(); o = memo.get(key); if (o === undefined) memo.set(key, o = shadeBy(pt, n)); }
        if (!close && m === 'paint') o = Math.max(o, .62);   // (a dark crease is one corner here, and would spread over a hand's breadth)
        const k = clamp(.18 + .95 * o, 0, 1.06); for (let c = 0; c < 3; c++) q.col[i + c] = clamp(q.col[i + c] * k, 0, 1); } } }
  };
  const interior = (upper, S) => shadeCabin(furnish({ Part, norm, tube, disc, fine: inside.fine, spots: inside.spots, lower: body, upper, ...LINE, AX, R, AR, HW, S }));
  return { interior, LINE, flip, inset, add, mean, tube, disc, lathe, skin, ring, bar, lampBowl, mirror, handle, plate, coverFace, wells, wheelsOf, shade };
}
const shades = new Map();   // each vehicle's shade, once its close level has worked it out
