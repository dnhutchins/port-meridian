// The four aircraft's cockpits (v25.3, docs/AIRCRAFT-DESIGN.md), called by aircraft.mjs with the hull they stand in. Where the
// pilot sits and where each dial, screen and figure is comes from AIR (apps/client/src/aircraft-shapes.js), which the game
// uses to turn them. Parts: 'cabin', all that stands still; 'ctl_*', the controls, each about its own origin; and 'glyph_*', drawn
// by the game as often as it needs, wherever it needs: a needle (up z, facing x), a compass card, the horizon's ball, the bank
// indicator's aircraft and ten figures one unit high.
import { AIR } from '../apps/client/src/aircraft-shapes.js';
import { ss } from './shell.mjs';
import { soft, shadeCabin } from './cabin.mjs';
const PI = Math.PI, X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], seq = (n, f) => Array.from({ length: n }, (_, i) => f(i)), lerp = (a, b, t) => a + (b - a) * t;
const FONT = { 0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001111',
  A: '010101111101101', C: '111100100100111', D: '110101101101110', E: '111100110100111', G: '111100101101111', H: '101101111101101', I: '111010010010111', K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '111101101101111', P: '111101111100100', R: '110101110101101', S: '111100111001111', T: '111010010010010', V: '101101101101010', W: '101101111111101' };

export function cockpit(type, Q, { body, K, hull }) {
  const A = AIR[type], { Part, norm, C } = Q, { sheet, pad, box } = soft(norm, true), L = A.face.lean, n = [-Math.cos(L), 0, Math.sin(L)], U = [Math.sin(L), 0, Math.cos(L)], out = [C];
  const part = (name, o) => { const p = new Part(name, o); out.push(p); return p; };
  // a place on the panel, d in front of it
  const at = (y, z, d = 0) => [A.face.x + Math.tan(L) * (z - A.face.z) + n[0] * d, y, z + n[2] * d], tag = (p, mat, q, k) => p.poly(mat, q, n, k);
  const quad = (mat, y0, y1, z0, z1, d, k = 1) => tag(C, mat, [at(y0, z0, d), at(y1, z0, d), at(y1, z1, d), at(y0, z1, d)], k);
  const round = (mat, y, z, r0, r1, d0, d1, k = 1, N = 24) => { for (let i = 0; i < N; i++) { const p = (j, r, d) => { const a = j / N * 2 * PI; return at(y + Math.sin(a) * r, z + Math.cos(a) * r, d); }; if (r0 < 1e-6) C.poly(mat, [at(y, z, d0), p(i, r1, d1), p(i + 1, r1, d1)], n, k); else C.poly(mat, [p(i, r0, d0), p(i + 1, r0, d0), p(i + 1, r1, d1), p(i, r1, d1)], n, k); } };
  // letters on the panel (or, frame given, anywhere): h high, centred
  const text = (str, y, z, h, mat = 'gauge', d = .03, P = C) => { const w = h / 5; let x = y - (str.length * 4 - 1) * w / 2; for (const c of str) { const F = FONT[c]; if (F) for (let r = 0; r < 5; r++) for (let j = 0; j < 3; j++) { if (F[r * 3 + j] !== '1') continue; let e = j; while (e < 2 && F[r * 3 + e + 1] === '1') e++; const z1 = z + h / 2 - r * w; tag(P, mat, [at(x + j * w, z1 - w, d), at(x + (e + 1) * w, z1 - w, d), at(x + (e + 1) * w, z1, d), at(x + j * w, z1, d)]); j = e; } x += 4 * w; } };
  // a round dial: its face sunk in a dark ring, marks round it, and what it is called
  const NAME = { speed: 'KMH', alt: 'ALT', climb: 'VS', thr: type === 'heli' ? 'TRQ' : type === 'plane' ? 'RPM' : 'N1' }, screens = type === 'jet' || type === 'interceptor', SKIN = screens ? .125 : .03;   // (written on the screens, or on the dials)
  const dial = ({ k, y, z, r }) => {
    if (k === 'ball') { round('trim', y, z, r * .8, r * 1.06, .02, .1); if (!screens) round('dash_face', y, z, r * 1.06, r * 1.14, .1, 0, .8);
      const d = r * .56, m = screens ? 'glow_amber' : 'gauge_red'; for (const s of [-1, 1]) tag(C, m, [at(y + s * r * .2, z - r * .035, d), at(y + s * r * .62, z - r * .035, d), at(y + s * r * .62, z + r * .035, d), at(y + s * r * .2, z + r * .035, d)]); tag(C, m, [at(y - r * .05, z - r * .05, d), at(y + r * .05, z - r * .05, d), at(y + r * .05, z + r * .05, d), at(y - r * .05, z + r * .05, d)]); return; }
    if (!screens) { round('lens_dark', y, z, 0, r * .96, .015, .015, .8); round('trim', y, z, r * .94, r * 1.05, .02, .12); round('trim', y, z, r * 1.05, r * 1.12, .12, 0, .8); }
    const ink = screens ? 'glow_cyan' : 'gauge', tick = (a, r0, r1, w) => { const s = Math.sin(a), c = Math.cos(a), p = (q, e) => at(y + s * q + c * e, z + c * q - s * e, SKIN); tag(C, ink, [p(r0, -w), p(r1, -w), p(r1, w), p(r0, w)]); };
    if (k === 'card') { tag(C, screens ? 'glow_amber' : 'gauge_red', [at(y, z + r * .8, SKIN + .05), at(y - r * .09, z + r * 1.02, SKIN + .05), at(y + r * .09, z + r * 1.02, SKIN + .05)]); return; }
    if (k === 'bank') { for (const a of [-1.05, -.52, 0, .52, 1.05]) tick(a, r * .74, r * .9, r * .025); for (const a of [-PI / 2, PI / 2]) tick(a, r * .74, r * .9, r * .03); return; }
    const [a0, a1, m] = k === 'alt' ? [0, 2 * PI * .9, 9] : k === 'climb' ? [-PI / 2 - 2.6, -PI / 2 + 2.6, 8] : [-2.4, 2.4, 8];
    for (let i = 0; i <= m; i++) { tick(lerp(a0, a1, i / m), r * .72, r * .9, r * .026); if (i < m) tick(lerp(a0, a1, (i + .5) / m), r * .81, r * .9, r * .014); }
    if (screens) { for (let i = 0; i < 20; i++) { const p = (j, q) => { const a = lerp(a0, a1, j / 20); return at(y + Math.sin(a) * q, z + Math.cos(a) * q, SKIN); }; tag(C, i > 17 ? 'gauge_red' : ink, [p(i, r * .9), p(i + 1, r * .9), p(i + 1, r * .95), p(i, r * .95)]); } } else text(NAME[k], y, z - r * .42, r * .24);
  };
  const screen = (y0, y1, z0, z1) => { quad('trim', y0 - .16, y1 + .16, z0 - .16, z1 + .16, .1, .9); quad('screen', y0, y1, z0, z1, .115); for (let i = 0; i < 5; i++) { const y = lerp(y0, y1, (i + .5) / 5); quad('dash_face', y - .12, y + .12, z0 - .13, z0 - .04, .13, .8); } };
  const knob = (y, z, r = .17, d = .3) => { K.tube(C, 'trim', [at(y, z, 0), at(y, z, d)], r, 8); };
  const switches = (y0, y1, z, m) => { for (let i = 0; i < m; i++) { const y = lerp(y0, y1, m < 2 ? .5 : i / (m - 1)); C.beam('rail', at(y, z, 0), [at(y, z, .26)[0], y, at(y, z, .26)[2] + .1], .08, .08); } };
  const radio = (y0, y1, z0, z1, rows) => { quad('trim', y0, y1, z0, z1, .05, .8); for (let i = 0; i < rows; i++) { const a = lerp(z1, z0, (i + .08) / rows), b = lerp(z1, z0, (i + .92) / rows), w = y1 - y0; quad('dash_face', y0 + .06, y1 - .06, b, a, .09, .75); quad('screen', y0 + w * .3, y1 - w * .3, b + (a - b) * .3, a - (a - b) * .2, .1); text(['118', '121', '340', '7'][i % 4], (y0 + y1) / 2, (a + b) / 2 + .02, (a - b) * .34, 'glow_amber', .11); knob(y0 + w * .15, (a + b) / 2, Math.min(.16, (a - b) * .3)); knob(y1 - w * .15, (a + b) / 2, Math.min(.16, (a - b) * .3)); } };
  // a seat with its headrest and belts, sized to the pilot
  const seat = (x, y, hip, { w = 4.6, fl, bare = false, arms = false } = {}) => { const ub = norm([-.2, 0, 1]), nb = norm([1, 0, .2]), z = hip - 1.55; pad(C, 'cloth', [x + 1.1, y, z], Y, X, Z, w, 5.2, 1.5, { r: 1, e: .5, puff: .1, k: 1.05 });
    const o = [x - 1.75, y, z + 4.3], b = q => [0, 1, 2].map(i => o[i] + Y[i] * q[0] + ub[i] * q[1] + nb[i] * q[2]); pad(C, 'cloth', o, Y, ub, nb, w, 7.6, 1.2, { r: 1.1, e: .5, puff: .12, k: 1.05 });
    pad(C, 'cloth', b([0, 5.0, -.1]), Y, ub, nb, 2.6, 1.7, .95, { r: .5, e: .35, puff: .1, k: 1.05 }); for (const s of [-1, 1]) K.tube(C, 'rail', [b([s * .6, 3.6, -.2]), b([s * .6, 4.5, -.2])], .1, 5);
    box(C, 'trim', x - 1.6, x + 3.2, y - w * .36, y + w * .36, fl, z - .7, .7); if (!bare) for (const s of [-1, 1]) C.poly('belt', [b([s * .7, 3.6, .74]), b([s * .7 + .42, 3.6, .74]), b([s * 1.25 + .42, -2.6, .82]), b([s * 1.25, -2.6, .82])], nb);
    if (arms) for (const s of [-1, 1]) pad(C, 'cabin_trim', [x + .6, y + s * (w / 2 + .3), hip + 2.1], X, Y, Z, 4, .7, .55, { r: .25, e: .18, puff: .05 }); };
  // pedals, each its own part: a plate on an arm
  const pedals = (x, y, z, gap = 1.7) => { for (const s of [-1, 1]) { const P = part(`ctl_pedal_${s < 0 ? 'l' : 'r'}`, [x, y + s * gap / 2, z]); pad(P, 'cabin_trim', [x, y + s * gap / 2, z], Y, norm([.5, 0, .87]), norm([-.87, 0, .5]), 1.25, 1.9, .22, { r: .2, e: .08, puff: 0 }); P.beam('rail', [x + .2, y + s * gap / 2, z], [x + 2.4, y + s * gap / 2, z + .3], .22, .22); } };
  // a yoke on its shaft: two horns; o: the hub
  const yoke = (name, o, shaft) => { const P = part(name, o), [x, y, z] = o; K.tube(P, 'rail', [[x, y, z], shaft], .2, 8); pad(P, 'trim', [x, y, z], Y, Z, [-1, 0, 0], 1.5, 1.1, .7, { r: .3, e: .15, puff: .05 });
    for (const s of [-1, 1]) K.tube(P, 'trim', [[x, y + s * .5, z - .1], [x - .1, y + s * 1.5, z - .15], [x - .25, y + s * 1.85, z + .45], [x - .3, y + s * 1.75, z + 1.5]], .24, 8); };
  const lever = (name, o, h, w, m = 'dash_face') => { const P = part(name, o); P.beam('rail', o, [o[0], o[1], o[2] + h], .16, .3); pad(P, m, [o[0], o[1], o[2] + h], Y, X, Z, w, .7, .6, { r: .25, e: .2, puff: .05 }); return P; };
  // the side walls up to the windows, but not over the door on the left (its own inside is there)
  const walls = (x0, x1, z0, z1, door, mat = 'cabin_trim', S = body, d = .45) => { for (const [s, a, b] of [[1, x0, x1], [-1, x0, door[0]], [-1, door[1], x1]]) sheet(C, mat, seq(9, i => { const x = lerp(a, b, i / 8); return seq(5, j => { const z = lerp(z0, z1, j / 4); return [x, s * (S.sideY(x, z) - d), z]; }); }), [0, -s, .01]); };
  const floor = (x0, x1, z, mat = 'carpet', S = body, d = .3) => sheet(C, mat, seq(9, i => { const x = lerp(x0, x1, i / 8), w = S.sideY(x, z + .1) - d; return [-1, -.5, 0, .5, 1].map(j => [x, j * w, z]); }), Z);

  FIT[type]({ A, Q, K, C, body, hull, norm, part, at, quad, round, text, screen, knob, switches, radio, seat, pedals, yoke, lever, walls, floor, sheet, pad, box, n, U });
  A.dials.forEach(dial);

  // ---- the glyphs, about the origin: x to the pilot, y right, z up
  const G = name => part(name, [0, 0, 0]), flat = (P, mat, q, x = 0, k = 1) => P.poly(mat, q.map(([y, z]) => [x, y, z]), X, k);
  { const P = G('glyph_needle'); flat(P, 'gauge', [[-.045, -.2], [.045, -.2], [.03, .7], [0, .84], [-.03, .7]]); flat(P, 'trim', seq(10, i => [Math.sin(i / 5 * PI) * .12, Math.cos(i / 5 * PI) * .12]), .01); }
  { const P = G('glyph_short'); flat(P, 'gauge', [[-.07, -.12], [.07, -.12], [.09, .34], [0, .52], [-.09, .34]]); }
  { const P = G('glyph_plane'); flat(P, 'gauge', [[-.62, -.04], [.62, -.04], [.62, .04], [-.62, .04]]); flat(P, 'gauge', seq(10, i => [Math.sin(i / 5 * PI) * .13, Math.cos(i / 5 * PI) * .13]), .002); flat(P, 'gauge', [[-.03, .1], [.03, .1], [.03, .34], [-.03, .34]]); }
  { const P = G('glyph_card'), ink = screens ? 'glow_cyan' : 'gauge', T = (a, r0, r1, w) => { const s = Math.sin(a), c = Math.cos(a), p = (q, e) => [s * q + c * e, c * q - s * e]; flat(P, ink, [p(r0, -w), p(r1, -w), p(r1, w), p(r0, w)]); };
    if (!screens) flat(P, 'lens_dark', seq(24, i => [Math.sin(i / 12 * PI) * .9, Math.cos(i / 12 * PI) * .9]), -.01, .9);
    for (let i = 0; i < 36; i++) T(i / 18 * PI, i % 3 ? .8 : .73, .88, i % 3 ? .009 : .016);
    [...'NESW'].forEach((c, i) => { const a = i / 2 * PI, s = Math.sin(a), k = Math.cos(a), h = .042; for (let r = 0; r < 5; r++) for (let j = 0; j < 3; j++) if (FONT[c][r * 3 + j] === '1') { const p = (e, f) => { const y = (e - 1.5) * h * 1.15, z = .66 - f * h * 1.15; return [y * k + z * s, z * k - y * s]; }; flat(P, ink, [p(j, r + 1), p(j + 1, r + 1), p(j + 1, r), p(j, r)]); } }); }
  { const P = G('glyph_ball'), N = 20, M = 12, p = (i, j, r = 1) => { const a = j / N * 2 * PI, b = -PI / 2 + i / M * PI; return [Math.cos(b) * Math.cos(a) * r, Math.cos(b) * Math.sin(a) * r, Math.sin(b) * r]; };
    for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) { const q = [p(i, j), p(i, j + 1), p(i + 1, j + 1), p(i + 1, j)].filter((v, e, l) => l.findIndex(w => Math.hypot(...w.map((u, c) => u - v[c])) < 1e-6) === e); P.poly(i < M / 2 ? 'ball_ground' : 'ball_sky', q, q); }
    const arc = (b, w, a0, a1, m) => { for (let i = 0; i < m; i++) { const e = (a, c) => [Math.cos(c) * Math.cos(a) * 1.006, Math.cos(c) * Math.sin(a) * 1.006, Math.sin(c) * 1.006], s = lerp(a0, a1, i / m), t = lerp(a0, a1, (i + 1) / m); P.poly('gauge', [e(s, b - w), e(t, b - w), e(t, b + w), e(s, b + w)], X); } };
    arc(0, .022, -1.3, 1.3, 14); for (const b of [-.7, -.35, .35, .7]) arc(b, .012, -.3, .3, 4); for (const b of [-.525, -.175, .175, .525]) arc(b, .009, -.14, .14, 2); }
  for (let d = 0; d < 10; d++) { const P = G('glyph_' + d), h = .2; for (let r = 0; r < 5; r++) for (let j = 0; j < 3; j++) { if (FONT[d][r * 3 + j] !== '1') continue; let e = j; while (e < 2 && FONT[d][r * 3 + e + 1] === '1') e++; flat(P, 'glow_green', [[(j - 1.5) * h, .5 - (r + 1) * h], [(e - .5) * h, .5 - (r + 1) * h], [(e - .5) * h, .5 - r * h], [(j - 1.5) * h, .5 - r * h]]); j = e; } }
  if (type === 'interceptor') { const P = G('glyph_ladder'); for (const [z, w, g] of [[0, 1.25, .3], [.5, .7, .3], [-.5, .7, .3], [1, .55, .3], [-1, .55, .3]]) for (const s of [-1, 1]) { flat(P, 'glow_green', [[s * g, z - .018], [s * w, z - .018], [s * w, z + .018], [s * g, z + .018]]); if (z) flat(P, 'glow_green', [[s * w - .018, z], [s * w + .018, z], [s * w + .018, z - Math.sign(z) * .12], [s * w - .018, z - Math.sign(z) * .12]]); } }
  shadeCabin(out.filter(p => !p.name.startsWith('glyph')), .48);
  return out;
}

const FIT = {
  // four seats, a panel right across, everything within reach
  plane({ A, C, K, body, at, quad, text, knob, switches, radio, seat, pedals, yoke, part, walls, floor, sheet, pad, box, norm }) {
    const fl = 5.4; floor(-10.5, 20, fl); walls(-10.5, 20.5, fl, 15.2, [.5, 13.9]); for (const y of [A.seat.y, -A.seat.y]) { seat(A.seat.x, y, A.seat.hipZ, { fl, w: 4.7 }); seat(-6.4, y, 9.9, { fl, w: 4.7, bare: true }); }
    box(C, 'cabin_trim', -1, 8, -.35, .35, fl, 8.4, .9);
    // the panel, its hood
    const w = x => body.sideY(x, 15.6) - .5; sheet(C, 'dash_face', [10.6, 11.6, 13.7, 15.85].map(z => [-1, -.6, -.2, .2, .6, 1].map(j => at(j * Math.min(w(15.6), 5.7), z))), [-1, 0, .1]);
    sheet(C, 'dash', [[14.6, 15.72], [14.5, 15.95], [15.2, 16.12], [17.6, 16.12], [20.4, 15.7]].map(([x, z]) => [-1, -.6, -.2, .2, .6, 1].map(j => [x, j * (body.sideY(x, Math.min(z, 15.7)) - .42), z - .1 * j * j])), [-.2, 0, 1]);
    pad(C, 'dash', at(0, 10.55, .1), [0, 1, 0], [0, 0, 1], [-1, 0, 0], 10.4, .5, .5, { r: .2, e: .2, puff: 0 });
    radio(.45, 3.05, 11.55, 15.45, 4); quad('dash', 3.5, 5.3, 11.6, 13.4, .05, .9); knob(4.4, 12.5, .14, .2); switches(-5.1, -3.9, 11.35, 4); text('SKYHOPPER', 4.4, 13.7, .2, 'gauge', .04);
    for (const s of [-1, 1]) yoke(`ctl_yoke_${s < 0 ? 'l' : 'r'}`, [11.9, s * 2.9, 11.75], [15.6, s * 2.9, 11.65]);
    { const o = [13.9, 0, 11.05], P = part('ctl_throttle', o); K.tube(P, 'rail', [o, [16.6, 0, 11.05]], .13, 6); K.tube(P, 'trim', [[13.6, 0, 11.05], [14.15, 0, 11.05]], .36, 10); }
    K.tube(C, 'gauge_red', [[14.7, .75, 11.05], [15, .75, 11.05]], .26, 10); K.tube(C, 'rail', [[15, .75, 11.05], [15.6, .75, 11.05]], .1, 6);
    pedals(17.6, A.seat.y, 7.0);
    // the compass on the hood, the lining's end behind the back seats
    pad(C, 'trim', [14.4, 0, 17.3], [0, 1, 0], [0, 0, 1], [-1, 0, 0], 1.1, .8, .8, { r: .3, e: .2, puff: .05 }); K.tube(C, 'trim', [[14.6, 0, 17], [15.1, 0, 16.1]], .14, 6);
    sheet(C, 'lining', seq(6, i => { const z = lerp(fl, 18.4, i / 5); return [-1, -.5, 0, .5, 1].map(j => [-10.4, j * (body.sideY(-10.4, z) - .35), z]); }), [1, 0, 0]);
  },
  // the flight deck: two seats, four screens, a console with two levers, and a bulkhead with the cabin's door in it
  jet({ A, C, K, body, at, quad, text, knob, switches, radio, screen, seat, pedals, yoke, lever, walls, floor, sheet, pad, box }) {
    const fl = 10.5, w = (x, z) => body.sideY(x, z) - .45; floor(29.5, 57, fl); walls(29.5, 57, fl, 20.4, [34.5, 41.7]); for (const y of [A.seat.y, -A.seat.y]) seat(A.seat.x, y, A.seat.hipZ, { fl, w: 4.6, arms: true });
    sheet(C, 'dash_face', [13.4, 16.2, 18.4, 20.25].map(z => [-1, -.6, -.2, .2, .6, 1].map(j => at(j * (w(50, z) - .1), z))), [-1, 0, .1]);
    sheet(C, 'dash', [[49.2, 20.2], [49, 20.45], [49.8, 20.72], [52, 20.72], [55.2, 20.2]].map(([x, z]) => [-1, -.6, -.2, .2, .6, 1].map(j => [x, j * (w(x, Math.min(z, 20)) - .1), z - .2 * j * j])), [-.2, 0, 1]);
    screen(-6.05, -3.35, 16.8, 20.0); screen(-3.0, -.35, 16.8, 20.0); screen(.35, 3.0, 16.8, 20.0); screen(3.35, 6.05, 16.8, 20.0);
    text('KMH', -5.5, 17.72, .2, 'glow_cyan', .14); text('ALT', -4.05, 17.72, .2, 'glow_cyan', .14); text('HDG', -2.55, 17.25, .2, 'glow_cyan', .14); text('N1', 1.7, 19.72, .2, 'glow_cyan', .14); text('THR', 1.7, 18.05, .2, 'glow_cyan', .14);
    switches(-5.6, 5.6, 15.7, 18); switches(-5.2, 5.2, 14.9, 14); quad('trim', -5.9, 5.9, 14.5, 16.05, .03, .8);
    // the console
    box(C, 'dash', 39.5, 49.6, -1.35, 1.35, fl, 15.2, .9); sheet(C, 'dash_face', [[39.6, 15.25], [47.4, 15.25], [49.4, 16.2]].map(([x, z]) => [[x, -1.25, z], [x, 1.25, z]]), [-.1, 0, 1]);
    for (const x of [40.6, 41.7]) for (const y of [-.75, 0, .75]) K.tube(C, 'trim', [[x, y, 15.2], [x, y, 15.55]], .2, 8); box(C, 'screen', 42.6, 43.6, -1, 1, 15.2, 15.32); C.poly('glow_amber', [[42.8, -.8, 15.34], [43.3, -.8, 15.34], [43.3, .5, 15.34], [42.8, .5, 15.34]], [0, 0, 1], .8);
    { const P = lever('ctl_lever', [45.6, 0, 15.0], 2.3, .8, 'rail'); P.beam('rail', [45.6, -.5, 15.0], [45.6, -.5, 17.3], .16, .3); P.beam('rail', [45.6, .5, 15.0], [45.6, .5, 17.3], .16, .3); pad(P, 'trim', [45.6, -.5, 17.3], [0, 1, 0], [1, 0, 0], [0, 0, 1], .85, .7, .6, { r: .25, e: .2, puff: .05 }); pad(P, 'trim', [45.6, .5, 17.3], [0, 1, 0], [1, 0, 0], [0, 0, 1], .85, .7, .6, { r: .25, e: .2, puff: .05 }); }
    for (const s of [-1, 1]) yoke(`ctl_yoke_${s < 0 ? 'l' : 'r'}`, [47.4, s * 3.4, 16.0], [50.2, s * 3.4, 15.7]);
    pedals(52.6, A.seat.y, 12.2);
    // overhead: a panel of switches between the seats
    box(C, 'dash_face', 40.4, 44.6, -1.6, 1.6, 25.1, 25.4, .9); for (const x of [41.2, 42.2, 43.2, 44.1]) for (const y of [-1.1, -.4, .4, 1.1]) C.beam('rail', [x, y, 25.1], [x + .1, y, 24.8], .09, .09);
    // the bulkhead behind, with an opening on the middle, and what can be seen of the cabin
    { const zs = seq(8, i => lerp(fl, 25.2, i / 7)), wall = z => w(33.2, z); for (const s of [-1, 1]) sheet(C, 'lining', zs.map(z => [2.1, 4, 6, 99].map(y => [33.2, s * Math.min(y, Math.max(2.1, wall(z))), z])), [1, 0, 0]); sheet(C, 'carpet', [[29.6, fl], [29.6, 18], [29.6, 25.2]].map(([x, z]) => [-1, 1].map(j => [x, j * w(x, z), z])), [1, 0, 0], { k: .35 }); }
  },
  // a pod in the middle, sticks at each front seat's knees, a bench behind
  heli({ A, C, K, body, at, quad, text, knob, switches, seat, pedals, part, walls, floor, sheet, pad, box, norm }) {
    const fl = 6.8, s0 = A.seat; floor(-8, 24.6, fl, 'carpet', body, .5); walls(-8, 20.4, fl, 12.4, [4.3, 17.8]); for (const y of [s0.y, -s0.y]) seat(s0.x, y, s0.hipZ, { fl, w: 5 });
    pad(C, 'cloth', [-1.6, 0, 9.3], [0, 1, 0], [1, 0, 0], [0, 0, 1], 17.4, 5, 1.6, { r: 1, e: .5, puff: .1, k: 1.05 }); pad(C, 'cloth', [-4.7, 0, 13.6], [0, 1, 0], norm([-.2, 0, 1]), norm([1, 0, .2]), 17, 7.6, 1.3, { r: 1.2, e: .5, puff: .1, k: 1.05 }); box(C, 'trim', -4, .6, -8, 8, fl, 8.6, .7);
    // the pod: a face in a hood, on a leg
    const f = (y, z, d) => at(y, z, d), W = 3.75; sheet(C, 'dash_face', [10.9, 13.2, 15.9].map(z => [-W, -W / 3, W / 3, W].map(y => f(y, z, 0))), [-1, 0, .2]);
    { const rim = [[-W, 10.9], [-W, 15.2], [-W + .7, 15.95], [0, 16.15], [W - .7, 15.95], [W, 15.2], [W, 10.9]]; sheet(C, 'dash', rim.map(([y, z]) => [f(y, z, .55), f(y * 1.05, z + .1, .2), [22.6, y * .8, Math.min(z, 15.2) - .4]]), (i) => { const q = rim[i]; return [0, q[0], q[1] - 12.5]; }); }
    box(C, 'dash', 18.6, 22.4, -1.5, 1.5, fl, 11, .85); switches(-3.2, 3.2, 11.15, 9); text('KESTREL', 0, 15.72, .2, 'gauge', .04);
    // the sticks
    { const o = [13.6, s0.y, fl], P = part('ctl_stick', o); K.tube(P, 'rail', [o, [13.9, s0.y, fl + 3], [12.6, s0.y, fl + 5.2]], .22, 8); K.tube(P, 'trim', [[12.6, s0.y, fl + 5.1], [12.4, s0.y, fl + 6.8]], .36, 8); pad(P, 'trim', [12.45, s0.y, fl + 7], [0, 1, 0], [1, 0, 0], [0, 0, 1], .9, .8, .5, { r: .3, e: .15, puff: .05 }); K.tube(C, 'trim', [[13.6, s0.y, fl], [13.6, s0.y, fl + .5]], .8, 12); }
    { const y = s0.y - 3.1, o = [6, y, fl + 1.6], P = part('ctl_collective', o); K.tube(P, 'rail', [o, [11.4, y, fl + 1.7]], .22, 8); K.tube(P, 'trim', [[11.3, y, fl + 1.7], [13.2, y, fl + 1.75]], .4, 8); }
    pedals(19.8, s0.y, 8.8);
    sheet(C, 'lining', seq(6, i => { const z = lerp(fl, 23.6, i / 5); return [-1, -.5, 0, .5, 1].map(j => [-8.2, j * (body.sideY(-8.2, z) - .4), z]); }), [1, 0, 0]);
  },
  // one seat in a narrow tub under the canopy
  interceptor({ A, C, K, body, hull, at, quad, text, screen, switches, seat, pedals, lever, part, sheet, pad, box, norm }) {
    const can = hull, fl = 9.7, W = x => can.P.w(Math.min(52, Math.max(17.5, x))) * .8, rim = x => body.roofZ(x, W(x)), xs = seq(13, i => lerp(18, 50.6, i / 12)),
      low = x => fl + Math.max(0, x - 37) * .2, side = (x, z) => Math.min(W(x), Math.max(.4, body.sideY(x, z) - .4));   // the hull rises and narrows behind the seat, and so does the tub
    sheet(C, 'carpet', xs.map(x => [-1, 0, 1].map(j => [x, j * side(x, low(x)), low(x)])), [0, 0, 1]);
    for (const s of [-1, 1]) sheet(C, 'cabin_trim', xs.map(x => [0, .15, .35, .7, 1].map(t => { const z = lerp(low(x), rim(x) + .05, t); return [x, s * (t < .7 ? side(x, z) : W(x)), z]; })), [0, -s, .01]);
    for (const [x, d] of [[18, 1], [50.6, -1]]) sheet(C, 'lining', [low(x), rim(x) + .1].map((z, i) => [-1, 0, 1].map(j => [x, j * (i ? W(x) : side(x, z)), z])), [d, 0, 0]);
    seat(A.seat.x, 0, A.seat.hipZ, { fl, w: 4.4 }); box(C, 'trim', 27.4, 29.6, -1.6, 1.6, fl, 24.2, .8); pad(C, 'trim', [28.6, 0, 24.3], [0, 1, 0], [1, 0, 0], [0, 0, 1], 2.8, 2.2, 1, { r: .5, e: .4, puff: .1 });
    // the side consoles
    for (const s of [-1, 1]) { sheet(C, 'dash_face', [28, 32, 36, 40, 42.6].map(x => [s * 2.35, s * W(x)].map(y => [x, y, 17.1])), [0, 0, 1]); sheet(C, 'dash', [28, 35, 42.6].map(x => [[x, s * 2.35, 17.1], [x, s * 2.35, fl]]), [0, -s, 0]); for (let i = 0; i < 6; i++) C.beam('rail', [29.2 + i * .8, s * 3, 17.1], [29.3 + i * .8, s * 3, 17.4], .1, .1); }
    // the panel and its hood
    sheet(C, 'dash_face', [15.4, 17.6, 20.4].map(z => [-1, -.33, .33, 1].map(j => at(j * (W(43) - .05), z))), [-1, 0, .2]);
    sheet(C, 'dash', [[42.9, 20.35], [42.6, 20.75], [43.6, 21.1], [46.4, 21.0], [50.4, 20.1]].map(([x, z]) => [-1, -.5, 0, .5, 1].map(j => [x, j * (W(x) - .02), z - .15 * j * j])), [-.2, 0, 1]);
    screen(-3.4, -.35, 16.55, 20.0); screen(.35, 3.4, 16.55, 20.0); text('WARP', -1.9, 17.85, .3, 'glow_amber', .14); text('NAV', 1.9, 17.05, .3, 'glow_amber', .14); switches(-3.1, 3.1, 16.0, 11);
    // the glass the figures stand on
    { const x = A.hud.x, y = 2.35, g = [[x + .75, -y, 21.15], [x + .75, y, 21.15], [x - .55, y - .25, 24.7], [x - .55, -y + .25, 24.7]]; C.poly('hud_glass', g, norm([-1, 0, -.35])); for (const s of [-1, 1]) C.beam('trim', [x + .75, s * y, 20.9], [x - .55, s * (y - .25), 24.7], .12, .2); C.beam('trim', [x - .55, -y + .25, 24.7], [x - .55, y - .25, 24.7], .1, .14); }
    { const y = 3.0, o = [37.4, y, 17.1], P = part('ctl_side', o); K.tube(C, 'trim', [[37.4, y, 17.1], [37.4, y, 17.4]], .55, 10); K.tube(P, 'trim', [[37.4, y, 17.2], [37.3, y, 18.6], [37, y - .05, 19.5]], [.3, .36], 8); pad(P, 'trim', [36.95, y - .05, 19.6], [0, 1, 0], [1, 0, 0], [0, 0, 1], .8, .75, .45, { r: .25, e: .15, puff: .05 }); }
    { const P = lever('ctl_lever', [37, -3.0, 16.6], 2.4, .95, 'trim'); P.beam('glow_cyan', [36.98, -3.5, 19.02], [36.98, -2.5, 19.02], .1, .12); }
    pedals(47.2, 0, 11.4, 2);
  }
};
