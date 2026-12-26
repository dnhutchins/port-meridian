// The inside of a vehicle (v24.7): the lining of its pillars and roof, cut from the same shell as the body outside, and what
// is fitted between: floor, side panels, dash, seats, console, steering wheel. Every number about where people sit comes from
// cabinSpots (vehicle-shapes.js), which the game's drivers use too. Vehicle frame: x forward, y right, z up, 1 unit = 0.1 m.
// Three parts: 'cabin'; 'door_card', the driver's door's panel, hinged as the door is; 'wheel_steering', about its hub.
import { ss, occluder } from './shell.mjs';
const PI = Math.PI, add3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// sheets, cushions and boxes (v25.3: the aircraft's cockpits have them too)
export function soft(norm, fine) {
  // a sheet of points P[i][j], smooth; out: a direction its face looks (a vector, or one for each corner)
  const sheet = (part, mat, P, out, { k = 1, flat = false } = {}) => { const n = P.length, m = P[0].length, nn = (i, j) => { const a = P[Math.max(0, i - 1)][j], b = P[Math.min(n - 1, i + 1)][j], e = P[i][Math.max(0, j - 1)], f = P[i][Math.min(m - 1, j + 1)]; let v = cross(sub3(b, a), sub3(f, e)); if (Math.hypot(...v) < 1e-7) v = typeof out === 'function' ? out(i, j) : out; v = norm(v); const o = typeof out === 'function' ? out(i, j) : out; return dot(v, o) < 0 ? v.map(x => -x) : v; };
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1; j++) { const q = [P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]], M = typeof mat === 'function' ? mat(i, j) : mat; if (!M) continue; const kk = typeof k === 'function' ? k(i, j) : k;
      if (flat) { let v = cross(sub3(q[2], q[0]), sub3(q[3], q[1])); if (Math.hypot(...v) < 1e-7) continue; v = norm(v); const o = typeof out === 'function' ? out(i, j) : out; part.poly(M, q, dot(v, o) < 0 ? v.map(x => -x) : v, kk); } else part.poly(M, q, [nn(i, j), nn(i + 1, j), nn(i + 1, j + 1), nn(i, j + 1)], kk); } };
  // a cushion: a rounded oblong w across (along a) by h (along b), t thick (along n), centred at o; e: how round its edges;
  // puff: how far its face bulges
  const pad = (part, mat, o, a, b, n, w, h, t, { r = .6, e = .4, puff = .15, k = 1, back = true } = {}) => { const rr = Math.min(r, w / 2 - .01, h / 2 - .01), per = fine ? 3 : 1, ring = [];
    for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, PI / 2], [-1, -1, PI], [1, -1, PI * 1.5]]) for (let i = 0; i <= per; i++) { const t0 = a0 + PI / 2 * i / per; ring.push([sx * (w / 2 - rr) + Math.cos(t0) * rr, sy * (h / 2 - rr) + Math.sin(t0) * rr, Math.cos(t0), Math.sin(t0)]); }
    const at = (p, d, z) => [0, 1, 2].map(i => o[i] + a[i] * (p[0] - p[2] * d) + b[i] * (p[1] - p[3] * d) + n[i] * z), dir = (p, u) => norm([0, 1, 2].map(i => (a[i] * p[2] + b[i] * p[3]) * Math.cos(u) + n[i] * Math.sin(u)));
    const lay = [], q = fine ? 3 : 1; if (back) lay.push([0, -t / 2, 0]); else lay.push([0, -t / 2, 0]); for (let i = 0; i <= q; i++) { const u = PI / 2 * i / q; lay.push([e * (1 - Math.cos(u)), t / 2 - e + e * Math.sin(u), u]); }
    for (let i = 0; i < lay.length - 1; i++) for (let j = 0; j < ring.length; j++) { const p = ring[j], s = ring[(j + 1) % ring.length], [d0, z0, u0] = lay[i], [d1, z1, u1] = lay[i + 1]; part.poly(mat, [at(p, d0, z0), at(s, d0, z0), at(s, d1, z1), at(p, d1, z1)], [dir(p, u0), dir(s, u0), dir(s, u1), dir(p, u1)], k); }
    const top = add3(o, n, t / 2 + puff); for (let j = 0; j < ring.length; j++) { const p = ring[j], s = ring[(j + 1) % ring.length]; part.poly(mat, [at(p, e, t / 2), at(s, e, t / 2), top], [dir(p, PI / 2 - (puff ? .35 : 0)), dir(s, PI / 2 - (puff ? .35 : 0)), n], k); }
    if (back) part.poly(mat, ring.map(p => at(p, 0, -t / 2)), n.map(v => -v), k); };
  const box = (part, mat, x0, x1, y0, y1, z0, z1, k = 1) => { for (const [n, q] of [[[1, 0, 0], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]], [[-1, 0, 0], [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]]], [[0, 1, 0], [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]], [[0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]], [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]]]) part.poly(mat, q, n, k); };
  return { sheet, pad, box };
}

// S: the vehicle's own: { hood (the dash's top, where it meets the screen), back (where the cabin ends), rearSeat, gear ('floor', 'column' or 'tall'),
//   console: width of the tunnel, wells: how far in the wheel wells reach, extra(kit) }
export function furnish({ Part, norm, tube, disc, fine, spots: c, lower, upper, C, DC, AX, R, AR, HW, S }) {
  const W0 = fine ? new Part('wheel_steering', [c.wheelX, c.drvY, c.wheelZ]) : C, more = [], side = f => { for (const s of [-1, 1]) f(s); };
  const { sheet, pad, box } = soft(norm, fine);
  const clampY = (y, m) => Math.max(-m, Math.min(m, y)), X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
  // where the screen's (or a wall's) inside is, at a distance y from the middle and a height z
  const front = (y, z) => { let lo = 0, hi = .5; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (upper.plan(m, z)[1] < y) lo = m; else hi = m; } return upper.plan(lo, z)[0]; };
  const wallY = (x, z) => lower.sideY(x, z) - .85;
  // ---- the floor, over the wheel wells where they reach in, and up the toe board
  const fl = Math.max(c.floor, c.hipZ - 6.5), zd = S.hood, xf = c.wheelX + (S.reach ?? 1.5), arch = x => Math.max(...AX.map(a => Math.abs(x - a) < AR ? R + Math.sqrt(AR * AR - (x - a) ** 2) + .15 : 0)), fw = front(0, zd) - .6, x0 = S.back;
  const yw = HW - (S.wells ?? 4.6), iw = wallY((c.d0 + c.d1) / 2, Math.min(c.belt - 1, fl + 3));
  const keep = p => { const m = Math.max(0, Math.min(lower.sideY(p[0], Math.max(p[2], lower.P.zb(p[0], 0) + .2)) - .4, upper !== lower && p[2] > zd - .35 ? Math.max(upper.sideY(p[0], Math.max(p[2], zd)) - .35, 2) : 99)); return [p[0], Math.max(-m, Math.min(m, p[1])), p[2]]; };   // no further out than just inside the body
  if (S.floor !== false) { const xs = [], nx = fine ? 18 : 8; for (let i = 0; i <= nx; i++) xs.push(x0 + (fw - x0) * i / nx); const ys = [-iw - .5, -yw, -yw + .02, S.console ? -S.console / 2 : -.1, S.console ? S.console / 2 : .1, yw - .02, yw, iw + .5], toe = x => fl + (S.toe ?? 3) * ss(fw - 3.2, fw, x) ** 1.2;
    sheet(C, 'carpet', xs.map(x => ys.map((y, j) => [x, y, Math.max(toe(x), j < 2 || j > 5 ? arch(x) : 0)]).map(keep)), (i, j) => j === 1 ? [0, 1, .01] : j === 5 ? [0, -1, .01] : Z, { flat: true });
    C.poly('trim', [[fw, -iw, fl], [fw, iw, fl], [fw, iw, zd - .5], [fw, -iw, zd - .5]].map(keep), [-1, 0, 0], .7);
    if (fine) for (const y of [c.drvY, -c.drvY]) { const mx = Math.min(c.hipX + 6.4, fw - 2.6); pad(C, 'trim', [mx, y, fl + .1], X, Y, Z, 4, 3.6, .24, { r: .5, e: .1, puff: 0, back: false }); }
    if (fine) for (const [dy, w, h] of [[-1.05, .7, .85], [.15, .8, .85], [1.15, .45, 1.5]]) { const px = Math.min(c.hipX + 9, fw - .9), pz = fl + 1.7; pad(C, 'trim', [px, c.drvY + dy, pz], Y, norm([.45, 0, .9]), norm([-.9, 0, .45]), w, h, .16, { r: .12, e: .05, puff: 0 }); C.beam('rail', [px, c.drvY + dy, pz], [px + .9, c.drvY + dy, pz + 1.4], .12, .12); } }
  // ---- side panels, from the floor to the window line: a soft top, a cloth middle, a pocket; the driver's door has its own
  const zTop = S.sill ?? c.belt, panel = (part, s, xa, xb, door, under = 0) => { const nx = Math.max(1, Math.round((xb - xa) / (fine ? 1.6 : 5))), zT = xa >= c.d1 - .5 && upper !== lower ? Math.min(zTop, zd) - .55 : zTop, zs = [fl - .1, fl + (zTop - fl) * .34, fl + (zTop - fl) * .36, fl + (zTop - fl) * .72, fl + (zTop - fl) * .74, zT - .3, zT, zT], dy = [.04, .04, 0, 0, .14, .16, .04, .04], mats = ['carpet', 'cabin_trim', 'cloth', 'cabin_trim', 'cabin_trim', 'cabin_trim', 'cabin_trim'];
    sheet(part, i => mats[i], zs.map((z, i) => Array.from({ length: nx + 1 }, (_, j) => { const x = xa + (xb - xa) * j / nx; return [x, s * (i === zs.length - 1 && zT === zTop ? Math.max(wallY(x, z) + .3, Math.min(upper.sideY(Math.max(x, S.back + .4), z + .3) - .15, wallY(x, z) + .6)) : wallY(x, z) - dy[i] + under), Math.min(zT, Math.max(z, arch(x) + i * .01))]; })), [0, -s, 0], { k: i => [.8, .8, .82, 1, 1.1, 1.1, 1][Math.min(i, 6)] });
    if (!door) return; const m = (xa + xb) / 2, za = Math.min(c.seatZ + 4.2, zTop - 1.7), yy = s * (wallY(m, za) - .5), n = [0, -s, 0];
    pad(part, 'cabin_trim', [m - (xb - xa) * .08, yy, za], X, [0, s, 0], Z, (xb - xa) * .56, 1.15, .75, { r: .4, e: .22, puff: .04, k: 1.15 });   // the armrest
    if (!fine) return;
    const at = (x, z, o) => [x, s * (wallY(x, z) - o), z]; pad(part, 'lens_dark', at(xb - 2.4, zTop - 1.35, .12), X, Z, n, 1.5, .62, .1, { r: .2, e: .04, puff: 0 }); part.beam('chrome', at(xb - 2.9, zTop - 1.35, .24), at(xb - 1.9, zTop - 1.35, .24), .12, .22);
    { const p = at(m + .6, za - 1.15, .14); disc(part, 'trim', p, n, .5, 12); part.beam('trim', add3(p, n, .12), add3(add3(p, n, .16), [-.95, 0, .55]), .16, .22); tube(part, 'trim', [add3(add3(p, n, .1), [-.95, 0, .55]), add3(add3(p, n, .55), [-.95, 0, .55])], .17, 8); }
    disc(part, 'trim', at(xb - 1.7, fl + (zTop - fl) * .22, .06), n, .85, 16); disc(part, 'lens_dark', at(xb - 1.7, fl + (zTop - fl) * .22, .09), n, .68, 16);
    pad(part, 'cabin_trim', at(m - .6, fl + (zTop - fl) * .16, .28), X, Z, n, (xb - xa) * .5, (zTop - fl) * .22, .5, { r: .2, e: .12, puff: .03, k: .9 }); };
  const d0 = c.d0 + .12, d1 = c.d1 - .12;
  if (c.door) { panel(DC, -1, d0, d1, true); panel(C, 1, d0, d1, true); side(s => { if (fw > d1 + .3) panel(C, s, d1 - .3, fw, false, .12); if (x0 < d0 - .3) panel(C, s, S.panelBack ?? x0, d0 + .3, false, .12); }); }
  else if (S.panels !== false) side(s => panel(C, s, x0, fw, false));
  // ---- the dash: one profile swept across, its front edge along the screen's foot
  const dashW = S.dashW ?? (wallY(Math.min(xf + 1.5, c.d1 - .3), zd - 1) + .1), zb = zd - (S.deep ?? 4.3), face = y => xf + .35 * (1 - (Math.abs(y) / dashW) ** 4) - .1;
  { const m = fine ? 22 : 8, ys = Array.from({ length: m + 1 }, (_, j) => Math.sin((j / m - .5) * PI * .98) / Math.sin(PI * .49) * dashW), sec = y => { const f = face(y), x1 = Math.max(f + .7, front(Math.abs(y), zd + .15) - .4); return [...S.lip ? [[Math.max(f + .7, front(Math.abs(y), zd + S.lip) - .36), zd + S.lip]] : [], [x1, zd - .1], [Math.max(f + .5, f + (x1 - f) * .4), zd + .16], [f + .32, zd + .12], [f + .06, zd - .1], [f, zd - .42], [f + .12, zd - .9], [f + .34, zd - 1.1], [f + .3, zb + 1.1], [f + .45, zb + .35], [f + 1.1, zb], [Math.min(f + 4, x1 + .5), zb + .25]]; };
    const P = ys.map(y => sec(y).map(([x, z]) => keep([x, y, z]))), T = P[0].map((_, i) => P.map(r => r[i])), mid = [xf + 1.6, 0, zd - 1.8];
    sheet(C, i => i < (S.lip ? 7 : 6) ? 'dash' : 'dash_face', T, (i, j) => [T[i][j][0] - mid[0], 0, T[i][j][2] - mid[2]], {});
    side(s => C.poly('dash', sec(dashW).map(([x, z]) => keep([x, s * dashW, z])), [0, s, 0], .8)); }
  const on = (y, z, o = .06) => [face(y) + (z > zd - 1 ? .12 : .32) - o, y, z];   // a place on its face
  // the instruments under their hood: two dials and two small ones, with their marks (lit at night)
  { const lift = Math.max(0, c.wheelZ - zd), y0 = c.drvY + (S.inboard ?? .2), hw = S.gauges ?? 2.6, h = (S.hump ?? 1.15) + lift,   // (raised where the seat is high, to be seen through the wheel)
      n = fine ? 12 : 5, xs = [[-.75, 0], [-.75, .14], [-.3, .16], [1.2, .02], [2.7, -1.2]].slice(0, fine ? 5 : 5), e = 2 / 3, arc = (dx, up, w) => Array.from({ length: n + 1 }, (_, j) => { const a = PI * j / n, ca = Math.cos(a), sa = Math.sin(a); const y = y0 + Math.sign(ca) * Math.abs(ca) ** e * w, z = zd - .25 + sa ** e * (h + up); return [Math.min(face(y0) + dx, Math.max(front(Math.abs(y), z) - .5, face(y0) + Math.min(dx, -.35))), y, z]; });
    const rows = [arc(.55, -.22, hw - .24), ...xs.map(([dx, up], i) => arc(dx, i ? up : -.1, hw + (i ? .02 - .1 * Math.max(0, i - 2) : -.14)))];
    sheet(C, 'dash', rows.slice(1), (i, j) => [i < 1 ? -1 : .1, rows[i + 1][j][1] - y0, rows[i + 1][j][2] - zd + .3]); sheet(C, 'lens_dark', rows.slice(0, 2), (i, j) => [-.2, y0 - rows[i][j][1], zd - .3 - rows[i][j][2]], { k: .8 });
    const nv = norm([-1, 0, .22]), v = norm([.22, 0, 1]), q0 = [face(y0) - .02 + lift * .1, y0, zd - .2 + lift], P = (a, b, o = 0) => [0, 1, 2].map(i => q0[i] + Y[i] * a + v[i] * b + nv[i] * o);
    C.poly('lens_dark', [P(-hw + .2, -.95 - lift), P(hw - .2, -.95 - lift), ...rows[0].map(q => P(clampY(q[1] - y0, hw - .2), q[2] - zd + .2 - lift))], nv, .9);
    if (fine) for (const [a, r, turn] of [[-1.02, .72, -.9], [.6, .72, -1.4], [-2.05, .36, .3], [1.62, .36, -.4]]) { if (Math.abs(a) + r > hw - .15) continue; const b = .02;
      disc(C, 'trim', P(a, b, .03), nv, r, 20); const spot = (t, rr) => [a - Math.sin(t) * rr, b + Math.cos(t) * rr], ticks = r > .5 ? 11 : 5;   // (seen from the seat: +y is to the right)
      for (let i = 0; i < ticks; i++) { const t = 2.1 - 4.2 * i / (ticks - 1), w = i % 2 ? .012 : .022, A = spot(t, r * .92), Bq = spot(t, r * (i % 2 ? .82 : .74)), px = Math.cos(t) * w, py = Math.sin(t) * w; C.poly('gauge', [P(A[0] - px, A[1] - py, .05), P(A[0] + px, A[1] + py, .05), P(Bq[0] + px, Bq[1] + py, .05), P(Bq[0] - px, Bq[1] - py, .05)], nv); }
      // the two big needles are parts of their own, standing upright here: the game turns them (speed, revs)
      if (r > .5) { const o = P(a, b, .07), N1 = new Part(a < 0 ? 'wheel_speed' : 'wheel_revs', o), q = (p, s) => [0, 1, 2].map(i => o[i] + Y[i] * p + v[i] * s); N1.poly('gauge_red', [q(0, r * .8), q(-.03, -r * .16), q(.03, -r * .16)], nv); more.push(N1); }
      else { const t = turn + 2.6, A = spot(t, r * .8), px = Math.cos(t) * .03, py = Math.sin(t) * .03; C.poly('gauge_red', [P(A[0], A[1], .07), P(a - px, b - py, .07), P(a + px, b + py, .07)], nv); } disc(C, 'lens_dark', P(a, b, .09), nv, r * .14, 8); } }
  // the middle: vents, a radio, the heater's knobs; vents at the ends, a glovebox
  if (fine) { const n = [-1, 0, 0], sy = S.centre ?? 0, vent = (y, z, w, h) => { pad(C, 'trim', on(y, z, .02), Y, Z, n, w, h, .12, { r: .12, e: .05, puff: 0, back: false }); C.poly('lens_dark', [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => add3(on(y, z, .09), [0, a * (w / 2 - .1), b * (h / 2 - .08)])), n, .5); for (let i = 0; i < 4; i++) C.beam('trim', add3(on(y, z, .12), [0, -w / 2 + .1, (i - 1.5) * h * .2]), add3(on(y, z, .12), [0, w / 2 - .1, (i - 1.5) * h * .2]), .06, .06); };
    vent(sy - .85, zd - .62, 1.45, .62); vent(sy + .85, zd - .62, 1.45, .62); side(s => { if (s > 0 || dashW - 1.8 > -c.drvY + (S.gauges ?? 2.7)) vent(s * (dashW - 1.15), zd - .62, 1.1, .62); });
    pad(C, 'trim', on(sy, zd - 1.75, 0), Y, Z, n, 3.4, 1.05, .16, { r: .1, e: .05, puff: 0, back: false }); C.poly('gauge', [[-.55, -.13], [.55, -.13], [.55, .13], [-.55, .13]].map(([a, b]) => add3(on(sy, zd - 1.6, .1), [0, a, b])), n, .55);
    side(s => tube(C, 'rail', [on(sy + s * 1.35, zd - 1.75, .05), on(sy + s * 1.35, zd - 1.75, .3)], .2, 10)); for (let i = 0; i < 5; i++) C.poly('rail', [[-.09, -.05], [.09, -.05], [.09, .05], [-.09, .05]].map(([a, b]) => add3(on(sy, zd - 2.02, .1), [0, a + (i - 2) * .26, b])), n, .7);
    for (const a of [-1, 0, 1]) { tube(C, 'trim', [on(sy + a, zd - 2.85, 0), on(sy + a, zd - 2.85, .32)], .32, 12); C.poly('gauge', [[-.025, .06], [.025, .06], [.025, .26], [-.025, .26]].map(([p, q]) => add3(on(sy + a, zd - 2.85, .34), [0, p, q])), n); }
    { const y1 = -c.drvY + (S.glove ?? .2), w = Math.min(3.9, (dashW - y1) * 2 - .5); const z = zd - 2.55, ring = [[-w / 2, -.95], [w / 2, -.95], [w / 2, .95], [-w / 2, .95]]; for (let i = 0; i < 4; i++) { const a = ring[i], b = ring[(i + 1) % 4]; C.beam('lens_dark', add3(on(y1 + a[0], z, .02), [0, 0, a[1]]), add3(on(y1 + b[0], z, .02), [0, 0, b[1]]), .07, .07); } C.beam('trim', add3(on(y1, z, .08), [0, -.4, .65]), add3(on(y1, z, .08), [0, .4, .65]), .1, .16); } }
  // ---- the steering wheel, about its hub: rim, spokes, the pad; its column and stalks stay with the dash
  { const ax = norm([.92, 0, -.38]), up = norm([.38, 0, .92]), o = [c.wheelX, c.drvY, c.wheelZ], rad = 1.85, at = (t, r, d = 0) => [0, 1, 2].map(i => o[i] + Y[i] * Math.sin(t) * r + up[i] * Math.cos(t) * r - ax[i] * d), n = fine ? 28 : 12, m = fine ? 8 : 4, th = S.rim ?? .17;
    const ring = Array.from({ length: n }, (_, i) => { const t = i / n * 2 * PI, out = [0, 1, 2].map(j => Y[j] * Math.sin(t) + up[j] * Math.cos(t)); return Array.from({ length: m }, (_, j) => { const a = j / m * 2 * PI, d = [0, 1, 2].map(q => out[q] * Math.cos(a) + ax[q] * Math.sin(a)); return [add3(at(t, rad), d, th), d]; }); });
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = ring[i][j], b = ring[(i + 1) % n][j], e = ring[(i + 1) % n][(j + 1) % m], d = ring[i][(j + 1) % m]; W0.poly('trim', [a[0], b[0], e[0], d[0]], [a[1], b[1], e[1], d[1]]); }
    for (const t of S.spokes ?? [PI / 2 + .12, -PI / 2 - .12, PI - .5, PI + .5]) W0.beam('trim', at(t, .3, -.1), at(t, rad, 0), .34, .14);
    pad(W0, 'trim', at(0, 0, .02), Y, up, ax.map(v => -v), 1.75, 1.35, .42, { r: .45, e: .16, puff: .1, k: 1.25 });
    tube(C, 'trim', [add3(o, ax, .12), add3(o, ax, xf - c.wheelX + 1.6)], t => t < .5 ? .42 : .55, fine ? 10 : 5, false);
    if (fine) side(s => tube(C, 'trim', [add3(o, ax, .55), add3(add3(o, ax, .5), [-.05, s * 1.75, .12])], [.09, .11], 6)); }
  // ---- seats: a cushion and a back with their side rolls, a headrest on two posts, on a dark base
  const seat = (x, y, w, o = {}) => { const r = c.recline, z1 = c.seatZ + .6, ub = [-Math.sin(r), 0, Math.cos(r)], nb = [Math.cos(r), 0, Math.sin(r)], base = [x - 3.15, y, z1], B = (a, b, t) => [0, 1, 2].map(i => base[i] + Y[i] * a + ub[i] * b + nb[i] * t), ck = c.cushion, bh = o.back ?? 7.5;
    const nc = norm([-.1, 0, 1]), xc = norm([1, 0, .1]);
    pad(C, 'cloth', [x + .1, y, c.seatZ + .55 - ck * .45], Y, xc, nc, w - (fine ? .9 : 0), 5.1, ck * .9, { r: .7, e: .35, puff: .1, k: 1.12 });
    pad(C, 'cloth', B(0, bh / 2 + .1, .1), Y, ub, nb, w - (fine ? 1 : .3), bh, 1.25, { r: 1.1, e: .4, puff: .08, k: 1.12 });
    if (fine) { side(s => { pad(C, 'cloth', [x + .1, y + s * (w / 2 - .42), c.seatZ + .62 - ck * .45], Y, xc, nc, .85, 5.2, ck, { r: .4, e: .36, puff: 0, k: .92 }); pad(C, 'cloth', B(s * (w / 2 - .55), bh * .44, .22), Y, ub, nb, .95, bh * .78, 1.5, { r: .45, e: .42, puff: 0, k: .92 }); });
      pad(C, 'carpet', B(0, bh / 2, -.62), Y, ub, nb.map(v => -v), w - 1.3, bh - .8, .2, { r: .8, e: .08, puff: 0, k: 1.2, back: false }); }
    if (!o.bare) { pad(C, 'cloth', B(0, bh + 1.55, .1), Y, ub, nb, w * .52, 1.75, .95, { r: .5, e: .3, puff: .06 }); if (fine) side(s => tube(C, 'chrome', [B(s * .6, bh - .2, .1), B(s * .6, bh + .9, .1)], .09, 6, false)); }
    const bz = c.seatZ - ck * .85; if (bz > fl + .1) { if (S.pedestal) { pad(C, 'trim', [x, y, (fl + bz) / 2], Y, X, Z, w * .62, 3.6, bz - fl, { r: .5, e: .1, puff: 0 }); } else side(s => box(C, 'trim', x - 2.3, x + 2.4, y + s * w * .3 - .25, y + s * w * .3 + .25, fl, bz + .1, .8)); } };
  const sw = S.seatW ?? 5.2; seat(c.hipX, c.drvY, sw); if (S.pair !== false) seat(c.hipX, -c.drvY, S.pairW ?? sw);
  if (S.rearSeat !== undefined) { const x = S.rearSeat, w = Math.min(yw + 1.6, iw - .4) * 2, z = c.seatZ + .5, t = S.rearTop ?? 6.6, ub = norm([-.2, 0, 1]), nb = norm([1, 0, .2]); side(s => { pad(C, 'cloth', [x, s * w / 4, z - .8], Y, X, Z, w / 2 - .08, 4.6, 1.6, { r: .7, e: .4, puff: .12, k: 1.1 }); pad(C, 'cloth', [x - 2.6 - t * .1, s * w / 4, z + t / 2], Y, ub, nb, w / 2 - .08, t, 1.3, { r: .8, e: .4, puff: .1, k: 1.1 }); }); box(C, 'carpet', x - 2.2, x + 2.1, -w / 2, w / 2, fl, z - 1.5, .9); }
  // ---- between the seats: the tunnel, the gear lever, the brake
  if (S.console) { const w = S.console, zc = S.consoleZ ?? fl + 1.6, xa = c.hipX - 4, xb = xf + .6, n = fine ? 6 : 2, P = Array.from({ length: n + 1 }, (_, i) => { const x = xa + (xb - xa) * i / n, z = zc + .3 * ss(xb - 4, xb, x); return [[x, -w / 2, fl], [x, -w / 2 + .05, z - .25], [x, -w / 2 + .3, z], [x, w / 2 - .3, z], [x, w / 2 - .05, z - .25], [x, w / 2, fl]]; }); sheet(C, 'dash_face', P, (i, j) => [0, P[i][j][1], .8]); C.poly('dash_face', P[0], [-1, 0, 0], .8);
    if (S.gear === 'floor') { const gx = c.hipX + 3.4, z = zc; pad(C, 'trim', [gx, 0, z + .15], Y, X, Z, 1.2, 1.5, .35, { r: .5, e: .17, puff: .3 }); tube(C, 'rail', [[gx, 0, z + .3], [gx - .25, 0, z + 1.9]], .09, 6, false); pad(C, 'trim', [gx - .27, 0, z + 2.05], Y, X, Z, .55, .6, .6, { r: .26, e: .25, puff: .05, k: 1.2 });
      if (fine) { C.beam('trim', [c.hipX - 2.2, .1, z + .3], [c.hipX + .6, .1, z + .95], .32, .34); for (const x of [c.hipX - 3.1]) { disc(C, 'lens_dark', [x, 0, z + .04], Z, .55, 14); } } } }
  if (S.gear === 'column' && fine) tube(C, 'trim', [[c.wheelX + .7, c.drvY + .3, c.wheelZ - .15], [c.wheelX + .1, c.drvY + 1.6, c.wheelZ + .7], [c.wheelX - .1, c.drvY + 2.3, c.wheelZ + 1.0]], [.1, .1], 6);
  if (S.gear === 'tall') { const gx = c.hipX + 3.6, y = c.drvY + 3.6; pad(C, 'trim', [gx, y, fl + .5], Y, X, Z, 1.7, 1.9, 1, { r: .7, e: .4, puff: .5 }); tube(C, 'rail', [[gx + .4, y, fl + .9], [gx + .3, y, c.seatZ + .5], [gx - .5, y - .2, c.seatZ + 2.6]], .13, 6, false); pad(C, 'trim', [gx - .5, y - .2, c.seatZ + 2.85], Y, X, Z, .75, .75, .75, { r: .36, e: .33, puff: .05, k: 1.2 }); }
  // ---- on the roof's front edge: the mirror, two visors; belts down the pillars
  if (S.mirror !== false) { const z = S.mirrorZ, x = front(0, z) - 1.1, n = norm([-1, -.16, -.06]); pad(C, 'trim', [x, 0, z], norm([.16, -1, 0]).map(v => -v), Z, n.map(v => -v), 2.3, .62, .35, { r: .28, e: .16, puff: .06 }); if (fine) C.poly('mirror', [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x - .2 - a * .16, a * 1.0, z + b * .22]), n); if (fine) tube(C, 'trim', [[x + .1, 0, z + .1], [front(0, z + .8) - .35, 0, z + .75]], .1, 6, false); }
  if (S.visorZ) side(s => { const z = S.visorZ, y = s * Math.abs(c.drvY) * .84, x = front(Math.abs(y), z) - 1.5, b = norm([.99, 0, -.12]); pad(C, 'headliner', [x, y, z], Y, b, norm([-.12, 0, -.99]), 2.8, 1.3, .16, { r: .3, e: .1, puff: 0, k: .95 }); });
  if (S.belts && fine) side(s => { const x = c.d0 - .5, zt = S.belts, y = z => s * (z > c.belt + .3 ? upper.sideY(x, z) - .75 : wallY(x, z) - .16), zs = [zt, (zt + c.belt) / 2, c.belt + .4, c.belt - .6, fl + 1]; for (let i = 0; i < zs.length - 1; i++) C.poly('belt', [[x - .24, y(zs[i]), zs[i]], [x + .24, y(zs[i]), zs[i]], [x + .24, y(zs[i + 1]), zs[i + 1]], [x - .24, y(zs[i + 1]), zs[i + 1]]], [0, -s, 0]); C.beam('trim', [x - .3, y(zt), zt], [x + .3, y(zt), zt], .2, .4); });
  if (S.extra) S.extra({ C, DC, sheet, pad, box, tube, disc, front, wallY, fl, xf, zd, face, on, fw, iw, yw, arch, side, fine, seat, X, Y, Z, norm, c });
  return [...new Set([C, DC, W0, ...more])].filter(p => p && p.prims.size);
}
// the shade inside: rays against the cabin's own triangles, over a short reach (it is open to the windows)
export function shadeCabin(parts, k0 = .42) {
  const tris = []; for (const p of parts) if (!p.name.startsWith('wheel')) for (const q of p.prims.values()) for (let i = 0; i < q.pos.length; i++) tris.push(q.pos[i] + p.origin[i % 3]);
  const occ = occluder(Float32Array.from(tris), 7, 32, .09), memo = new Map();
  for (const p of parts) for (const [m, q] of p.prims) { if (/^gauge|^glow|^hud|mirror/.test(m)) continue; for (let i = 0; i < q.pos.length; i += 3) { const pt = [0, 1, 2].map(c => q.pos[i + c] + p.origin[c]), n = [0, 1, 2].map(c => q.nrm[i + c]), key = pt.map(v => v.toFixed(2)).join() + n.map(v => v.toFixed(1)).join(); let o = p.name.startsWith('wheel') ? .85 : memo.get(key); if (o === undefined) memo.set(key, o = occ(pt, n)); const k = Math.min(1.08, k0 + .8 * o); for (let c = 0; c < 3; c++) q.col[i + c] = Math.min(1, q.col[i + c] * k); } }
  return parts;
}
