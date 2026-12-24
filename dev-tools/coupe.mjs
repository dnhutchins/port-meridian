// The sports coupe (v23.10), built from two shells (shell.mjs): the lower body and the glasshouse. Used by make-models.mjs.
// Vehicle frame: x forward, y right, z up, 1 unit = 0.1 m. An original design in the manner of a big-engined 1990s
// sports car: no real car's outline, face or badge. See docs/VEHICLES-DESIGN.md.
// One description gives all three levels: every level samples the same surfaces, so they share their outline, their
// seams' places and their light, and one can stand in for another without a jump.
import { Shell, curve, poly, oval, ss, bump, clamp, occluder } from './shell.mjs';
const PI = Math.PI;
// how finely each level samples: body and cab = [spacing round the outline, wall rows, shoulder rows, deck rows];
// snap = how near a line may pass a corner before the corner is moved onto it (a share of the edge); n = sides of the tyres, rings = sides of round lamps, tube = sides of tubes
const LEVELS = {
  close: { body: [.8, 14, 4, 8], cab: [.62, 11, 5, 7], n: 32, rings: 16, tube: 8, snap: .3 },
  mid: { body: [1.9, 5, 3, 3], cab: [1.6, 4, 2, 2], n: 16, rings: 7, tube: 4, snap: .25 },
  far: { body: [2.7, 3, 2, 2], cab: [2.4, 2, 2, 2], n: 10, rings: 5, tube: 3, snap: .35 }
};

let shadeBy = null;   // the close level's shade, once worked out
export function coupe({ Part, norm, profile: P0, L, W, level = 'close' }) {
  const LV = LEVELS[level], close = level === 'close', far = level === 'far';
  const R = P0.wheel, AX = P0.axles.map(a => a * L), AR = R + .42, [door0, door1] = P0.door, HW = W / 2;
  const add = (part, mat, t, k = 1) => { const n = t.map(v => v.n), p = t.map(v => [v.x, v.y, v.z]); part.poly(mat, p, n, k); };
  // ---------------------------------------------------------------- the lower body
  // A big-engined 1990s sports car: a long falling bonnet, the cabin set well back, wide rounded wings, a short tail.
  const deckH = curve([[-23, 8.7], [-21.4, 9.35], [-18, 9.75], [-13, 9.85], [-4, 9.55], [5, 9.45], [8.5, 9.3], [13, 8.8], [17, 7.85], [20, 6.75], [23, 5.2]]);
  const sideW = curve([[1.3, .875], [2.2, .925], [3.4, .945], [5, .97], [6.4, .995], [7.5, 1], [8.6, .975], [9.8, .915]]);
  const waist = curve([[-23, .95], [-14.7, 1.005], [-7.5, .955], [0, .915], [6, .925], [14.7, 1.045], [23, 1]]);
  const low = curve([[-23, 2.7], [-19, 1.9], [-10, 1.4], [10, 1.4], [18, 1.55], [23, 1.8]]);
  const archD = (x, z) => Math.min(...AX.map(a => Math.hypot(x - a, z - R))) - AR;
  const body = new Shell({
    zref: 6, xm: 0, nf: 3.2, nr: 3.7, cols: LV.body[0], rows: LV.body[1], round: LV.body[2], deck: LV.body[3], snap: LV.snap, spine: [-17, 12],
    xf: curve([[1.3, 21.3], [2.2, 22.3], [3.4, 22.85], [4.4, 22.8], [5.3, 22.2], [6.2, 21.1], [9.7, 15.5]]),
    xr: curve([[1.3, 19.8], [2.8, 21.3], [4.5, 22.35], [6.3, 22.7], [7.8, 22.6], [8.8, 22.35], [10, 21.6]]),
    w: (x, z) => HW * .985 * sideW(z) * waist(x), zb: x => low(x),
    g: (x, y) => { const a = Math.abs(y); return deckH(x) - .7 * (a / HW) ** 2.4
      + 1.0 * bump(x, 13.6, 5.6) * bump(a, 7.0, 1.75) + .95 * bump(x, -13.9, 5.6) * bump(a, 7.7, 1.75)          // the wings stand proud of the bonnet and the tail
      + .5 * ss(20.5, 15, x) * ss(4.5, 8, x) * ss(3.5, 2.3, a)                                                    // the raised middle of the bonnet
      + .22 * bump(x, -21.3, 1.2) * ss(8, 6, a); },                                                               // a lip on the tail
    r: x => 1.15 + .3 * ss(10, 22, x) + .2 * ss(-8, -14, x),
    push: (p, u, q) => {
      if (q > 1.2) return null; const d = Math.max(0, archD(p[0], p[2])), side = ss(.55, .8, p[1] / HW);
      let y = .28 * Math.exp(-d / .8) * side;                                                                   // the arches' edges
      y -= .38 * bump(p[2], 4.9 + .03 * p[0], 1.25) * ss(-11, -5, p[0]) * ss(11.5, 5, p[0]) * side;              // the hollow along the doors
      return [0, y, 0];
    }
  });
  // what each place on it is: signed distances (negative inside), only where they apply
  const FAR = 9, sideOf = v => v.q <= 1.36 && v.y > HW * .6;
  const doorB = poly([[door0 + .5, 2.75], [door1 - .55, 2.75], [door1 - .06, 6], [door1 - .15, 11], [door0 + .06, 11], [door0 + .06, 6.4]], .6);
  const lampF = oval(7.35, 6.25, 2.05, .92, .16), lampR = oval(6.7, 7.35, 2.35, .88, .04), fog = oval(8.1, 3.55, .78, .78);
  const mouth = poly([[-5.7, 2.65], [5.7, 2.65], [5.3, 4.55], [-5.3, 4.55]], .85), valance = poly([[-9, -2], [9, -2], [7.4, 3.3], [-7.4, 3.3]], .5), plateF = poly([[-3.2, 4.7], [3.2, 4.7], [3.0, 6.2], [-3.0, 6.2]], .2);
  const f = {
    arch: v => v.y > 4 && v.q < 1.1 ? archD(v.x, v.z) : FAR,
    door: v => v.y > 5.6 && v.x < door1 + 3 && v.x > door0 - 3 ? doorB(v.x, v.q > 1.2 ? 9 : v.z) : FAR,
    skirt: v => v.q > .8 ? FAR : v.z - (2.0 + .35 * ss(18, 21, v.x) + .9 * ss(-19.5, -22, v.x)),
    grille: v => v.A < 9 && v.q < 1.1 ? mouth(v.A, v.z) : FAR,
    fog: v => v.A > 5 && v.A < 12 && v.q < 1 ? fog(v.A, v.z) : FAR,
    head: v => v.A > 4 && v.A < 12 && v.q < 1.8 ? lampF(v.A, v.h) : FAR,
    tail: v => v.R > 2 && v.R < 12 && v.q < 1.3 ? lampR(v.R, v.h) : FAR,
    plate: v => v.R < 5 && v.q < 1 ? plateF(v.R, v.z) : FAR,
    diffuser: v => v.R < 12 && v.q < .9 ? valance(v.R, v.z) : FAR,
    bonnet: v => v.q > .9 && v.x > 3 ? Math.max(v.y - (5.55 - .5 * ss(13, 19, v.x)), v.x - (19.3 - .02 * v.y * v.y), 7.2 - v.x) : FAR,
    boot: v => v.q > .75 && v.x < -8 && v.R < 40 ? Math.max(v.y - 6.1, v.x + 16.4, -(v.h - 8.55)) : FAR,
    bumperF: v => v.x > 12 && v.y > 5 && v.q < 1 && v.z < 5.4 ? (v.x - (18.7 + .1 * (v.z - 5))) : FAR,
    bumperR: v => v.x < -12 && v.y > 5 && v.q < 1 && v.z < 6.6 ? (-v.x - (18.9 + .1 * (v.z - 6))) : FAR,
    fuel: v => sideOf(v) && v.x < -7 && v.x > -11 ? Math.hypot(v.x + 8.9, v.z - 7.0) - .72 : FAR,
    handle: v => sideOf(v) ? poly([[door0 + .9, 7.35], [door0 + 2.9, 7.35], [door0 + 2.9, 7.85], [door0 + .9, 7.85]], .24)(v.x, v.z) : FAR,
    hole: v => v.q < 1.3 || v.x > 7.5 || v.x < -16 ? FAR : holeD(v)          // the cabin's opening under the glasshouse
  };
  // the far level has no seams or recesses: its lamps and mouth are laid on as patches
  if (far) for (const k in f) if (!['arch', 'skirt', 'hole'].includes(k)) f[k] = () => FAR;
  if (level === 'mid') for (const k of ['fog', 'fuel', 'handle', 'plate']) f[k] = () => FAR;
  const gap = .055, seams = ['door', 'bonnet', 'boot', 'bumperF', 'bumperR'], cuts = far ? [[f.arch, 0], [f.skirt, 0]] : [[f.arch, 0], [f.arch, .16], [f.skirt, 0], [f.grille, 0], [f.grille, .16], [f.fog, 0], [f.fog, .1], [f.head, 0], [f.head, .1], [f.tail, -.12], [f.tail, .07], [f.plate, 0], [f.diffuser, 0], [f.handle, 0], [f.handle, .05], [f.hole, 0], [f.fuel, -gap * .8], [f.fuel, gap * .8]];
  if (!far) for (const k of seams) cuts.push([f[k], -gap], [f[k], gap]);
  // ---------------------------------------------------------------- the glasshouse
  // The glass lies on the wall of this shell only, which is straight from the waist to the roof's edge; the roof starts
  // above it with its own small radius. The pillars are bands of columns (constant distance round the outline), so their
  // edges run up with the surface instead of cutting across the corner.
  const roofH = curve([[-16, 11.3], [-13, 12.42], [-11.2, 12.98], [-8.6, 13.55], [-6, 13.64], [-3.4, 13.56], [-1, 13.26], [.8, 12.8], [2.6, 12.2], [6.4, 10.6]]);
  const cab = new Shell({
    zref: 11, xm: -4.4, nf: z => 2.9 + 1.7 * ss(9.5, 12.8, z), nr: z => 3.0 + 1.2 * ss(9.5, 12.8, z), cols: LV.cab[0], rows: LV.cab[1], round: LV.cab[2], deck: LV.cab[3], snap: LV.snap * .6, spine: [-8.6, -3.4],
    xf: curve([[8.7, 8.5], [9.6, 6.95], [10.6, 5.05], [11.6, 2.95], [12.6, .65], [13.6, -1.8]]),
    xr: curve([[8.7, 17], [9.6, 15.8], [10.6, 14.4], [11.6, 12.9], [12.6, 11.25], [13.6, 9.5]]),
    w: (x, z) => (8.0 - .47 * (z - 9.4) - .02 * (z - 9.4) ** 2) * (1 - .05 * ss(-6, -14, x) - .02 * ss(-2, 6, x)), zb: () => 8.8,
    g: x => roofH(x), top: curve([[-14, 12.35], [-11, 12.59], [-7.5, 12.69], [-4, 12.6], [.8, 12.5], [3, 12.4]]), crown: 2.3, edge: .35
  });
  // the distance round the outline, from the front or the rear centre, at which it reaches a share k of the half width
  const reach = (k, rear) => { for (let i = 0; i <= 2000; i++) { const u = i / 4000, [x, y] = cab.plan(cab.tOf(rear ? 1 - u : u), 11); if (y >= k * cab.P.w(x, 11)) return u * cab.len; } return 0; };
  const A0 = reach(.8), A1 = reach(.945), R0 = reach(.8, true);
  // the grid's columns run along the pillars' edges; far off that alone draws the windows (no cuts: S1 is the side glass's end)
  const S1 = (() => { let u = .5; while (cab.plan(cab.tOf(u), 11)[0] > -10.5) u += .001; return u * cab.len; })();
  cab.P.at = far ? [A0, A1, S1, cab.len - R0] : [A0, A1, cab.len - R0]; if (far) cab.P.wall = [0, .33, .94, 1];
  const inter = (r, ...d) => { const o = Math.hypot(...d.map(v => Math.max(v + r, 0))); return (o > 0 ? o : Math.max(...d) + r) - r; };   // inside all of them, corners rounded by r
  const upTo = (v, q) => (v.q - q) * 3.7;
  const g = {
    side: v => v.y > 4 && v.q < 1.3 ? inter(.3, A1 - v.A, 9.92 + .012 * Math.max(0, -v.x - 4) - v.z, upTo(v, .925), (-10.9 + .95 * (v.z - 10) - v.x) * .74) : FAR,
    screen: v => v.A < A1 + 2 && v.q < 1.3 ? inter(.35, v.A - A0, 9.75 - v.z, upTo(v, .955)) : FAR,
    back: v => v.R < R0 + 2 && v.q < 1.3 ? inter(.45, v.R - R0, 10.1 - v.z, upTo(v, .94)) : FAR,
    doorB: v => v.y > 4 && v.x < 7 ? door0 - v.x + .12 * (v.z - 9.9) : FAR
  };
  function holeD(v) { const x = clamp(v.x, -15.4, 6.9); return Math.max(v.y - (cab.sideY(x, 9.35) - .3), v.x - 6.5, -15 - v.x); }
  const B = new Part('body'), D = new Part('door_driver', [door1, -body.sideY(door1, 6), 0]);
  const T = body.mesh(cuts), fin = v => { if (!v.n) v.n = body.normal(v.u, v.q); return v; };
  const at = (t, fn) => fn({ x: (t[0].x + t[1].x + t[2].x) / 3, y: (t[0].y + t[1].y + t[2].y) / 3, z: (t[0].z + t[1].z + t[2].z) / 3, A: (t[0].A + t[1].A + t[2].A) / 3, R: (t[0].R + t[1].R + t[2].R) / 3, q: (t[0].q + t[1].q + t[2].q) / 3, h: (t[0].h + t[1].h + t[2].h) / 3, u: (t[0].u + t[1].u + t[2].u) / 3 });
  // a triangle moved in along its normals (a recess)
  const inset = (t, d) => t.map(v => ({ ...v, x: v.x - v.n[0] * d, y: v.y - v.n[1] * d, z: v.z - v.n[2] * d }));
  const flip = t => t.map(v => ({ ...v, y: -v.y, n: [v.n[0], -v.n[1], v.n[2]] }));
  const both = (mat, t, k = 1, left = B) => { add(B, mat, t, k); add(left, mat, flip(t), k); };
  for (const t of T) {
    t.forEach(fin); if (at(t, f.arch) < 0) continue;
    const inDoor = at(t, f.door) < 0, left = inDoor ? D : B, lines = seams.some(k => Math.abs(at(t, f[k])) < gap);
    if (at(t, f.arch) < .16) { both('paint', t, .82); continue; }
    if (at(t, f.grille) < 0) { both('lens_dark', inset(t, .7), .7); continue; } if (at(t, f.grille) < .16) { both('carbon', t); continue; }
    if (at(t, f.hole) < 0) continue;
    if (at(t, f.fog) < 0) { both('lens_dark', inset(t, .5)); continue; } if (at(t, f.fog) < .1) { both('carbon', t); continue; }
    if (at(t, f.head) < 0) { both('lens_dark', inset(t, .55)); continue; } if (at(t, f.head) < .1) { both('trim', t, .7); continue; }
    if (at(t, f.tail) < -.12) { both('lamp_tail', t); continue; } if (at(t, f.tail) < .07) { both('lens_dark', t); continue; }
    if (at(t, f.plate) < 0) { both('carbon', inset(t, .25)); continue; }
    if (at(t, f.diffuser) < 0 || at(t, f.skirt) < 0) { both('carbon', t); continue; }
    if (at(t, f.handle) > 0 && at(t, f.handle) < .05) { both('shade', t, .3, left); continue; }
    if (lines || Math.abs(at(t, f.fuel)) < gap * .8) { both('shade', t, .16, left); continue; }
    both('paint', t, 1, left);
  }
  // the recesses' side walls: from the edge in to the inset face
  const wallsOf = (fn, mat, d, k) => {
    for (const t of T) for (let i = 0; i < 3; i++) { const a = t[i], b = t[(i + 1) % 3]; if (Math.abs(fn(a)) < .004 && Math.abs(fn(b)) < .004 && at(t, fn) < 0) { const q = inset([a, b], d), n = norm([(q[0].x - (t[0].x + t[1].x + t[2].x) / 3), 0, 0].every(v => !v) ? [0, 0, 1] : [t[(i + 2) % 3].x - a.x, t[(i + 2) % 3].y - a.y, t[(i + 2) % 3].z - a.z]);
      both(mat, [a, b, q[1]].map(v => ({ ...v, n })), k); both(mat, [a, q[1], q[0]].map(v => ({ ...v, n })), k); } }
  };
  wallsOf(f.grille, 'carbon', .7, .6); wallsOf(f.fog, 'carbon', .5, .7); wallsOf(f.head, 'reflector', .55, .7); wallsOf(f.plate, 'carbon', .25, .7);

  const T2 = cab.mesh(far ? [] : [[g.side, 0], [g.side, .24], [g.screen, 0], [g.screen, .22], [g.back, 0], [g.back, .22], [g.doorB, -.22], [g.doorB, -.05], [g.doorB, .22]]);
  for (const t of T2) {
    t.forEach(v => { if (!v.n) v.n = cab.normal(v.u, v.q); });
    const s = at(t, g.side), w = at(t, g.screen), b = at(t, g.back), d = at(t, g.doorB), doorPart = s < .24 && d < -.05 && at(t, v => v.x) < door1 ? D : B;
    if (far) { const A = at(t, v => v.A), q = at(t, v => v.q); both(q > .33 && q < .94 && (A < A0 || (A > A1 && A < S1) || A > cab.len - R0) ? 'glass' : 'paint', t); continue; }
    if (w < 0 || b < 0) both('glass', inset(t, .1)); else if (w < .22 || b < .22) both('trim', t, .8);
    else if (s < 0) { if (Math.abs(d) < .22) both('lens_dark', t, 1, d < -.05 ? doorPart : B); else both('glass', inset(t, .09), 1, doorPart); }
    else if (s < .24) both('trim', t, .8, doorPart === D ? D : B);
    else both('paint', t);
  }
  // the door's own thickness, seen when it opens: an inner skin set in from the outer, and its edges
  for (const t of T) if (at(t, f.door) < -gap && at(t, v => v.q) < 1.1) { const i = flip(inset(t, .75)).map(v => ({ ...v, n: v.n.map(c => -c) })); add(D, 'trim', i, .8); }

  // ---------------------------------------------------------------- fittings
  // a tube along a path, n sides, radius r(t)
  const tube = (part, mat, path, r, n = LV.tube, caps = true, k = 1) => {
    const rings = path.map((p, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), up = Math.abs(d[2]) > .9 ? [1, 0, 0] : [0, 0, 1], s = norm([d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]), v = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]], rr = typeof r === 'function' ? r(i / (path.length - 1)) : r, [ra, rb] = Array.isArray(rr) ? rr : [rr, rr];
      return { d, p: Array.from({ length: n }, (_, j) => { const a = j / n * 2 * PI, c = Math.cos(a), q = Math.sin(a); return { p: [0, 1, 2].map(m => p[m] + s[m] * c * ra + v[m] * q * rb), n: norm([0, 1, 2].map(m => s[m] * c / ra + v[m] * q / rb)) }; }) }; });
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) { const a = rings[i].p[j], b = rings[i].p[(j + 1) % n], c = rings[i + 1].p[(j + 1) % n], d = rings[i + 1].p[j]; part.poly(mat, [a.p, b.p, c.p, d.p], [a.n, b.n, c.n, d.n], k); }
    if (caps) { part.poly(mat, rings[0].p.map(q => q.p), rings[0].d.map(v => -v), k); part.poly(mat, rings.at(-1).p.map(q => q.p), rings.at(-1).d, k); }
  };
  const disc = (part, mat, c, ax, r, n = LV.rings, k = 1) => { const u = Math.abs(ax[2]) > .9 ? [1, 0, 0] : [0, 0, 1], a = norm([ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]]), b = [ax[1] * a[2] - ax[2] * a[1], ax[2] * a[0] - ax[0] * a[2], ax[0] * a[1] - ax[1] * a[0]]; part.poly(mat, Array.from({ length: n }, (_, i) => { const t = i / n * 2 * PI; return [0, 1, 2].map(m => c[m] + (a[m] * Math.cos(t) + b[m] * Math.sin(t)) * r); }), ax, k); };
  for (const s of [-1, 1]) {
    const m = q => [q[0], s * q[1], q[2]];
    // each headlamp: two round lamps in chrome bowls, set in the oval; a fog lamp below; ribs in the tail lamp
    const N = LV.rings, bowl = (A, h, d, rad, depth, mat = 'lamp_head') => { const { p, n } = body.on(A, h, d), nn = m(norm([n[0] + .5, n[1] * .75, n[2] * .6])), c = m(p); const dirs = (k, rr) => { const a = norm([nn[1], -nn[0], 0]), b = [nn[1] * a[2] - nn[2] * a[1], nn[2] * a[0] - nn[0] * a[2], nn[0] * a[1] - nn[1] * a[0]], t = k / N * 2 * PI; return [a, b, t, rr]; };
      const ring = (rr, o) => Array.from({ length: N + 1 }, (_, k) => { const [a, b, t] = dirs(k); return [0, 1, 2].map(i => c[i] + nn[i] * o + (a[i] * Math.cos(t) + b[i] * Math.sin(t)) * rr); });
      const rg = [[rad * 1.12, depth], [rad, depth], [rad * .8, depth * .35], [rad * .4, 0]].map(([rr, o]) => ring(rr, o)); for (let q = 0; q < 3; q++) for (let k = 0; k < N; k++) { const out = norm([0, 1, 2].map(i => c[i] - rg[q][k][i])), nv = q ? norm([0, 1, 2].map(i => out[i] * .8 + nn[i])) : nn; B.poly('reflector', [rg[q][k], rg[q][k + 1], rg[q + 1][k + 1], rg[q + 1][k]], nv, q ? .85 : 1); }
      disc(B, mat, c.map((v, i) => v + nn[i] * depth * .5), nn, rad * .62); };
    // a patch laid on the body: a convex outline in the shell's own measures (far level)
    // (fanned from its middle, so it bends with the body; the coarser the body under it, the further out it lies)
    const patch = (mat, pts, rear = false, out = far ? .3 : .06) => { const on = ([a, h]) => body.on(rear ? body.len - a : a, h, out), q = pts.map(on), c = on([0, 1].map(i => pts.reduce((a, p) => a + p[i], 0) / pts.length));
      q.forEach((v, i) => { const w = q[(i + 1) % q.length]; B.poly(mat, [c, v, w].map(e => m(e.p)), [c, v, w].map(e => m(e.n))); }); };
    const ell = (x, y, rx, ry) => Array.from({ length: 8 }, (_, i) => { const t = i / 8 * 2 * PI; return [x + Math.cos(t) * rx, y + Math.sin(t) * ry]; });
    if (far) { patch('lens_dark', ell(7.35, 6.25, 2.05, .92)); for (const [a, h] of [[6.4, 6.1], [7.95, 6.34]]) patch('lamp_head', ell(a, h, .5, .45), false, .38);
      patch('lamp_tail', ell(6.7, 7.35, 2.35, .88), true); patch('lens_dark', [[0, 2.65], [2.8, 2.65], [2.8, 4.55], [0, 4.55]]); patch('lens_dark', [[2.8, 2.65], [5.5, 2.8], [5.2, 4.4], [2.8, 4.55]]); }
    else { bowl(6.4, 6.1, -.55, .5, .38); bowl(7.95, 6.34, -.6, .58, .42); if (close) bowl(8.1, 3.55, -.5, .52, .32); else { patch('lens_dark', ell(8.1, 3.55, .78, .78)); patch('lamp_head', ell(8.1, 3.55, .34, .34), false, .1); } }
    if (!close) patch('carbon', [[0, 4.7], [3.2, 4.7], [3, 6.2], [0, 6.2]], true);
    if (!far) for (const dr of [-1.05, 1.05]) { const { p, n } = body.on(body.len - 6.7 - dr, 7.35 + dr * .04, .03), nn = m(n), c = m(p); for (const [r0, mt] of [[.62, 'lens_dark'], [.54, 'lamp_tail'], [.24, 'chrome']]) disc(B, mt, c.map((v, i) => v + nn[i] * (.65 - r0) * .12), nn, r0); }
    // mirrors: a stalk from the door's shoulder and a shaped shell, the glass set in its back
    { const c = [4.5, 9.45, 10.3], prof = close ? [[-.62, .5], [-.5, .66], [-.1, .74], [.35, .66], [.7, .42], [.86, .12]] : [[-.62, .6], [-.1, .74], [.86, .2]], M = s < 0 && !far ? D : B, K = close ? 14 : far ? 6 : 8, last = prof.length - 1;
      const ring = prof.map(([dx, k]) => Array.from({ length: K }, (_, j) => { const a = j / K * 2 * PI, ca = Math.cos(a), sa = Math.sin(a), e = .72; return [c[0] + dx, c[1] + Math.sign(ca) * Math.abs(ca) ** e * 1.18 * k / .74 - .1 * dx, c[2] + Math.sign(sa) * Math.abs(sa) ** e * .68 * k / .74]; }));
      const nn = (i, j) => { const a = ring[i][(j + 1) % K], b = ring[i][(j + K - 1) % K], c1 = ring[Math.min(last, i + 1)][j], d1 = ring[Math.max(0, i - 1)][j], U = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], V = [c1[0] - d1[0], c1[1] - d1[1], c1[2] - d1[2]], n = norm([U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]]); return m(n); };
      for (let i = 0; i < last; i++) for (let j = 0; j < K; j++) { const k = (j + 1) % K; M.poly(ring[i][j][2] < c[2] - .28 ? 'carbon' : 'paint', [ring[i][j], ring[i][k], ring[i + 1][k], ring[i + 1][j]].map(m), [nn(i, j), nn(i, k), nn(i + 1, k), nn(i + 1, j)]); }
      M.poly('paint', ring[last].map(m), [1, 0, 0]); M.poly('carbon', ring[0].map(m), [-1, 0, 0]); M.poly('mirror', ring[0].map(q => m([q[0] - .02, c[1] + (q[1] - c[1]) * .86, c[2] + (q[2] - c[2]) * .84])), [-1, 0, 0]);
      tube(M, 'carbon', [m([4.8, 7.5, 9.45]), m([4.75, 8.2, 9.8]), m([4.6, 8.8, 10.05])], () => [.16, .34]); }
    // twin tail pipes in the diffuser
    for (const y of [4.2, 5.25]) { const x1 = -21.0, n = LV.rings, run = [m([x1 + 1.6, y, 2.75]), m([x1 - .1, y, 2.75])];
      tube(B, 'chrome', run, .5, n, false); if (!far) tube(B, 'lens_dark', run, .42, n, false, .5); disc(B, 'lens_dark', m([x1 + (far ? -.08 : .9), y, 2.75]), [-1, 0, 0], .42, n, .3); }
  }
  // the number plate and the grille's bars
  { const P4 = [[-2.6, 4.95], [2.6, 4.95], [2.6, 6.0], [-2.6, 6.0]].map(([y, z]) => [body.plan(1, z)[0] + (close ? .16 : far ? -.35 : -.1), y, z]); B.poly('plate', P4, [-1, 0, 0]); }
  if (!far) for (const z of close ? [3.0, 3.4, 3.8, 4.2] : [3.2, 4.0]) for (const s of [-1, 1]) { const pts = []; const n = close ? 8 : 4; for (let i = 0; i <= n; i++) pts.push(body.on(5.4 * i / n, z, -.34).p); tube(B, 'carbon', pts.map(q => [q[0], s * q[1], q[2]]), .07, 4, false, 1.5); }

  // ---------------------------------------------------------------- the wheel openings and the floor
  for (const s of [-1, 1]) for (const ax of AX) {
    const n = close ? 24 : far ? 8 : 14, pts = []; for (let i = 0; i <= n; i++) { const t = -.32 + (PI + .64) * i / n, x = ax + Math.cos(t) * AR, z = R + Math.sin(t) * AR; if (z > body.P.zb(x) - .02) pts.push([x, z]); }
    const yo = p => { const y = body.sideY(p[0], p[1]); return y + (body.P.push([p[0], y, p[1]], 0, .5)?.[1] || 0); }, yi = HW - 5.2;
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], na = norm([ax - a[0], 0, R - a[1]]), nb = norm([ax - b[0], 0, R - b[1]]), ya = yo(a), yb = yo(b);
      B.poly('shade', [[a[0], s * ya, a[1]], [b[0], s * yb, b[1]], [b[0], s * (yb - .45), b[1]], [a[0], s * (ya - .45), a[1]]], [na, nb, nb, na], .5);   // the rolled lip
      B.poly('well', [[a[0], s * (ya - .45), a[1]], [b[0], s * (yb - .45), b[1]], [b[0], s * yi, b[1]], [a[0], s * yi, a[1]]], [na, nb, nb, na], .8); }
    B.poly('well', [...pts.map(q => [q[0], s * yi, q[1]])], [0, s, 0], .6);
  }
  { const n = close ? 40 : far ? 9 : 24; for (let i = 0; i < n; i++) { const a = body.at(.03 + .94 * i / n, 0), b = body.at(.03 + .94 * (i + 1) / n, 0), inA = AX.some(x => Math.abs((a[0] + b[0]) / 2 - x) < AR - .1), k = inA ? (HW - 5.2) / Math.max(a[1], 5) : 1, kb = inA ? (HW - 5.2) / Math.max(b[1], 5) : 1; B.poly('trim', [[a[0], -a[1] * k, a[2] + .02], [b[0], -b[1] * kb, b[2] + .02], [b[0], b[1] * kb, b[2] + .02], [a[0], a[1] * k, a[2] + .02]], [0, 0, -1], .5); } }

  // ---------------------------------------------------------------- wheels
  const lathe = (part, cx, s, prof, N, twist = 0) => {   // prof: [y (outward), radius, material, shade]
    const p = (y, r, j) => { const a = (j + twist) / N * 2 * PI; return [cx + Math.cos(a) * r, s * y, R + Math.sin(a) * r]; };
    for (let i = 0; i < prof.length - 1; i++) { const [y0, r0, m, k = 1] = prof[i], [y1, r1] = prof[i + 1]; if (!m) continue;
      const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l * -1, (b[0] - a[0]) / l]; }, own = dir(prof[i], prof[i + 1]), sm = j => { const q = prof[j - 1] && prof[j - 1][2] ? dir(prof[j - 1], prof[j]) : own, w = prof[j + 1] && prof[j][2] ? dir(prof[j], prof[j + 1]) : own; const c = q[0] * w[0] + q[1] * w[1]; return c > .6 ? [q[0] + w[0], q[1] + w[1]] : own; }, na = sm(i), nb = sm(i + 1);
      const nv = (n, j) => { const a = (j + twist) / N * 2 * PI; return norm([Math.cos(a) * n[1], s * n[0], Math.sin(a) * n[1]]); };
      for (let j = 0; j < N; j++) part.poly(m, [p(y0, r0, j), p(y0, r0, j + 1), p(y1, r1, j + 1), p(y1, r1, j)], [nv(na, j), nv(na, j + 1), nv(nb, j + 1), nv(nb, j)], k); }
  };
  const wheels = [];
  AX.forEach((ax, i) => { for (const s of [-1, 1]) {
    const wid = i ? 2.45 : 2.85, yo = body.sideY(ax, R + AR * .8) - .05, yi = yo - wid, w = new Part(`wheel_${i}_${s < 0 ? 'l' : 'r'}`, [ax, s * (yo + yi) / 2, R]), rr = R * .735, N = LV.n;
    // the tyre: tread with three grooves, rounded shoulders, a bulged side wall with a raised band
    const tr = R, tread = [], g0 = yi + .35, g1 = yo - .35, ng = 3; if (!close) tread.push([g0, tr, 'tyre', 1]); else for (let k = 0; k < ng; k++) { const a = g0 + (g1 - g0) * k / ng, b = g0 + (g1 - g0) * (k + 1) / ng - .12; tread.push([a, tr, 'tyre', 1], [b, tr, 'tyre', .7], [b + .02, tr - .1, 'tyre', .6], [b + .1, tr - .1, 'tyre', .7]); }
    if (far) lathe(w, ax, s, [[yi, tr * .8, 'tyre', .9], ...tread, [g1, tr, 'tyre', 1], [yo + .03, tr * .88, 'tyre', 1.05], [yo - .05, rr, 'hub', .9], [yo - .3, rr * .92, 'rim_dark', .8], [yo - .45, 0, null]], N);
    else lathe(w, ax, s, [[yi + .1, rr, 'tyre', .7], [yi - .02, tr * .87, 'tyre', .8], [yi + .12, tr * .965, 'tyre', .9], ...tread, [g1, tr, 'tyre', 1], [yo - .1, tr * .967, 'tyre', 1], ...(close ? [[yo + .03, tr * .905, 'tyre', 1.15], [yo + .05, tr * .845, 'tyre', 1]] : [[yo + .04, tr * .875, 'tyre', 1.1]]), [yo + .0, tr * .785, 'tyre', .85], [yo - .12, rr * 1.005, null]], N);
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

  // ---------------------------------------------------------------- occlusion into the vertex colours
  // every level is shaded by the close level's triangles: the places are the same, and a coarse body would shade itself
  const parts = far ? [B, ...wheels] : [B, D, ...wheels];
  if (close) {
    const tris = [], G = 40;
    for (const p of parts) for (const [m, q] of p.prims) for (let i = 0; i < q.pos.length; i += 3) if (m !== 'trim' || q.pos[i + 2] + p.origin[2] < 9.6 || p !== B) tris.push(q.pos[i] + p.origin[0], q.pos[i + 1] + p.origin[1], q.pos[i + 2] + p.origin[2]);
    tris.push(-G, -G, 0, G, -G, 0, G, G, 0, -G, -G, 0, G, G, 0, -G, G, 0);   // the road
    shadeBy = occluder(Float32Array.from(tris), 14, 40);
  } else if (!shadeBy) coupe({ Part, norm, profile: P0, L, W });
  const memo = new Map();
  for (const p of parts) { const wheel = p.name.startsWith('wheel'); for (const [m, q] of p.prims) { if (m.startsWith('lamp') || m === 'glass' || m === 'plate' || m === 'mirror') continue;
    for (let i = 0; i < q.pos.length; i += 3) { const pt = [q.pos[i] + p.origin[0], q.pos[i + 1] + p.origin[1], q.pos[i + 2] + p.origin[2]], n = [q.nrm[i], q.nrm[i + 1], q.nrm[i + 2]];
      let o; if (wheel) o = .8; else { const key = pt.map(v => v.toFixed(2)).join() + n.map(v => v.toFixed(1)).join(); o = memo.get(key); if (o === undefined) memo.set(key, o = shadeBy(pt, n)); }
      if (!close && m === 'paint') o = Math.max(o, .62);   // (a dark crease is one corner here, and would spread over a hand's breadth)
      const k = clamp(.18 + .95 * o, 0, 1.06); for (let c = 0; c < 3; c++) q.col[i + c] = clamp(q.col[i + c] * k, 0, 1); } } }
  // wipers, parked at the foot of the screen: after the shade, which they would smear over the bonnet
  if (!far) for (const y0 of [-5.4, .4]) { const y1 = y0 + 4.6; B.beam('trim', [7.1 - .03 * y0 * y0, y0, 9.6], [6.4 - .03 * y1 * y1, y1, 10.0], .12, .1); }
  return parts;
}
