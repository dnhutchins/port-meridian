// The heavy vehicles (v24.5), built from shells (shell.mjs) with the shared fittings (fittings.mjs): the bus, a 1990s
// city transit bus; the box truck, a 1990s medium-duty truck with a roll-up box; the tow truck, the same family of cab
// before a wrecker's body. Original designs: each has its era's proportions and habits of shape, and no real one's
// outline, face or badge. Vehicle frame: x forward, y right, z up, 1 unit = 0.1 m. One description gives all three levels.
import { Shell, curve, ss } from './shell.mjs';
import { fittings, FAR, onFront, onRear, onSide, box, inter, reach, levels, begin } from './fittings.mjs';
const rowsAt = zs => zs.map(z => (z - zs[0]) / (zs.at(-1) - zs[0]));   // the wall's rows, given as heights

// a heavy steel wheel: the front's disc bulges out to a hub, a dual's is dished deep
const frontFace = K => K.coverFace({ prof: [[-.08, .99, 'hub', .9, 'keep'], [.02, .95, 'hub', 1], [-.45, .9, 'hub', .75], [-.7, .78, 'hub', .85], [-.25, .56, 'hub', 1], [-.2, .34, 'hub', .9], [.12, .32, 'chrome', 1], [.3, .2, 'chrome', 1], [.34, 0, null]], holes: { n: 5, r0: .62, r1: .76, a: [.17, .15], cut: .35 }, nuts: [10, .45, .1, 'chrome'] });
const dualFace = K => K.coverFace({ prof: [[-.08, .99, 'hub', .9, 'keep'], [.02, .95, 'hub', 1], [-.5, .9, 'hub', .7], [-1.7, .86, 'hub', .5], [-1.9, .52, 'hub', .75], [-1.8, .4, 'hub', .8], [-.75, .37, 'hub', .95], [-.65, .3, 'rim_dark', 1], [-.6, 0, null]], holes: { n: 5, r0: .62, r1: .78, a: [.17, .15], cut: .35 }, nuts: [10, .45, .1, 'chrome'] });

// ------------------------------------------------------------------ the bus
const BUS_Z = [3.2, 4.2, 6, 8, 8.8, 10.4, 12.2, 13.8, 15.4, 17, 19, 21, 23, 25, 27, 28, 29, 30, 31.1, 32.2];
const BUS = levels({ body: [1.7, 0, 4, 5], wall: rowsAt(BUS_Z) }, { ease: true }, { eps: .1, reach: 16 }, { eps: .5, bend: 1.1, reach: 60 });
BUS.close.thin.reach = 8;   // (its long flat sides)
// a five-high dot letter each, for the destination sign
const FONT = { 1: ['010', '110', '010', '010', '111'], 4: ['101', '101', '111', '001', '001'], C: ['111', '100', '100', '100', '111'], I: ['111', '010', '010', '010', '111'], T: ['111', '010', '010', '010', '010'], Y: ['101', '101', '010', '010', '010'], E: ['111', '100', '110', '100', '111'], N: ['101', '111', '111', '101', '101'], A: ['010', '101', '111', '101', '101'], O: ['111', '101', '101', '101', '111'], P: ['110', '101', '110', '100', '100'], S: ['111', '100', '111', '001', '111'], X: ['101', '101', '010', '101', '101'], R: ['110', '101', '110', '101', '101'], ' ': ['0', '0', '0', '0', '0'] };
// short upright shut lines on a flat side, laid on it as strips (cutting the skin along so many costs more than it shows)
const joints = (B, body, xs, z0, z1, side = 0) => { for (const s of [-1, 1]) if (!side || s === side) for (const x of xs) { const y = z => s * (body.sideY(x, z) + .045), n = 4; for (let i = 0; i < n; i++) { const a = z0 + (z1 - z0) * i / n, b = z0 + (z1 - z0) * (i + 1) / n; B.poly('shade', [[x - .06, y(a), a], [x + .06, y(a), a], [x + .06, y(b), b], [x - .06, y(b), b]], [0, s, 0], .16); } } };
export function bus(o) {
  const { Part, norm, profile: P, L, W, level } = o, coach = o.body === 'coach';   // (v24.8) the coach: no middle door, longer windows set higher, lockers under the floor
  const sideW = curve([[3, .955], [4.2, .985], [7, 1], [15, 1], [29, .985], [32.2, .95]]);
  const { LV, R, AX, AR, HW, archD, body, close, far, arch } = begin(o, BUS, ({ HW }) => ({
    zref: 12, xm: 42, nf: 5.5, nr: 48, spine: [-56, 53],
    xf: curve([[3, 58.6], [3.9, 59.6], [4.4, 60], [7.8, 60], [8.2, 59.7], [8.6, 59.3], [29, 57.2], [32.2, 56.3]]),
    xr: curve([[3, 58.6], [3.9, 59.6], [4.4, 59.95], [7.8, 59.95], [8.3, 59.4], [28, 59.2], [32.2, 58.5]]),
    w: (x, z) => HW * .985 * sideW(z), zb: () => 3.2, g: curve([[-59, 33.6], [-54, 34.4], [50, 34.4], [56, 33.6]]), top: () => 32.2, crown: 2.6, edge: 1,
    push: (p, u, q) => q > 1.2 ? null : [0, .12 * Math.exp(-Math.max(0, Math.min(...P.axles.map(a => Math.hypot(p[0] - a * L, p[2] - P.wheel))) - P.wheel - .7) / .3) * ss(.55, .8, p[1] / HW), 0]
  }), .7);
  const B = new Part('body'), K = fittings({ Part, norm, LV, level, B, D: null, body, AX, R, AR, HW, inside: o.inside });
  const A0 = reach(body, .8, 20), kerb = 'r', road = 'l', G = { mat: 'glass', sink: .12 };
  // the windows: a black band down each side with the glass in it, broken by the doors on the kerb side
  const wz0 = coach ? 18 : 17.2, wz1 = coach ? 29.4 : 28.6, lockers = [-29, -14.7, -.2, 14.3, 28.8], win = (x0, x1, side) => ({ d: onSide(box(x0, x1, wz0, wz1), .5), side, ...G });
  const run = (a, b, n, side) => far ? [win(a, b, side)] : Array.from({ length: n }, (_, i) => win(a + (b - a) * i / n + .45, a + (b - a) * (i + 1) / n - .45, side));
  const door = (x0, x1) => [...far ? [win2(x0 + .5, x1 - .5)] : [win2(x0 + .5, (x0 + x1) / 2 - .4), win2((x0 + x1) / 2 + .4, x1 - .5)], { d: onSide(box(x0, x1, 4.6, 29.2), .4), side: kerb, mat: 'trim', sink: .25, wall: ['trim', .7], rim: [.16, 'shade', .3], k: 1.3 }];
  function win2(x0, x1) { return { d: onSide(box(x0, x1, 6.4, 28), .5), side: kerb, ...G, sink: .4 }; }
  const F0 = 44.4, F1 = 54.6, M0 = -7, M1 = 3;   // the front and the middle doors

  K.skin(body, {
    lines: [[v => v.q < .3 && Math.abs(v.x) > 55 ? v.z : FAR * 3, [7.9, 8.75], 'mid'], [v => v.q < .8 && v.x < 57 ? v.z : FAR * 3, [11.6, 12.9], 'mid']],
    line: { z: 15.6 }, omit: [arch],
    seams: [coach ? v => v.q < .5 && v.y > 5 && v.x > lockers[0] - 3 && v.x < lockers[4] + 3 ? inter(.3, lockers[0] - v.x, v.x - lockers[4], 4.7 - v.z, v.z - 11.3) : FAR
      : v => v.q < .4 ? v.z - 8.9 : FAR,
      v => v.R < 15 && v.q < .7 ? inter(.4, v.R - 9.6, 8.9 - v.z, v.z - 16.6) : FAR],                                                      // the engine's door
    feats: [
      ...door(F0, F1), ...coach ? [] : door(M0, M1),
      ...coach ? [...run(-53, F0 - .8, 6, kerb), ...run(-53, 43.6, 6, road)] : [...run(-53, M0 - .8, 4, kerb), ...run(M1 + .8, F0 - .8, 4, kerb), ...run(-53, 43.6, 9, road)], win(45, 54.8, road),
      ...coach ? [{ d: onSide(box(-53.6, F0 - .4, wz0 - .5, wz1 + .5), .6), side: kerb, mat: 'lens_dark', k: 1.2 }]
        : [{ d: onSide(box(-53.6, M0 - .4, wz0 - .5, wz1 + .5), .6), side: kerb, mat: 'lens_dark', k: 1.2 }, { d: onSide(box(M1 + .4, F0 - .4, wz0 - .5, wz1 + .5), .6), side: kerb, mat: 'lens_dark', k: 1.2 }],
      { d: onSide(box(-53.6, 55.4, wz0 - .5, wz1 + .5), .6), side: road, mat: 'lens_dark', k: 1.2 },
      { d: v => v.q < .15 ? v.z - 3.7 : FAR, mat: 'trim', k: .9 },
      { d: v => v.q < .3 && (v.x > 56 || v.x < -56.5) ? v.z - 8.35 : FAR, mat: 'bumper' },
      // the face: a windscreen in two, the sign over it, lamps in pairs
      { d: onFront(.3, A0, 16.2, 27, 1), ...G },
      { d: onFront(0, A0 + .5, 15.7, 31.7, 1.5), mat: 'lens_dark', k: 1.2, sink: .01 },
      ...[[7.3, 8.9], [9.2, 10.8]].map(([a, b]) => ({ d: onFront(a, b, 10.3, 11.9, .2), mat: 'lamp_head', sink: .16, wall: ['lamp_house', .6] })),
      { d: onFront(6.9, 11.2, 9.9, 12.3, .3), mat: 'lamp_house', k: .85, sink: .28, wall: ['trim', .7], rim: [.14, 'trim'] },
      { d: onFront(11.7, 13.6, 9.9, 12.3, .25), mat: 'lamp_amber', k: .85, rim: [.12, 'trim'] },
      { d: onFront(0, 5.6, 9.9, 12.3, .4), mat: 'lens_dark', k: .5, sink: .3, wall: ['trim', .7], fine: 'mid' },
      // the back: a small window high up, the engine's louvres, lamps one over another
      { d: onRear(0, 8.4, 21, 28.4, .8), ...G, rim: [.35, 'trim', .8] },
      { d: onRear(0, 8, 9.9, 15.4, .4), mat: 'lens_dark', sink: .35, wall: ['trim', .7] },
      { d: onRear(10.3, 12.1, 12.8, 15, .3), mat: 'lamp_amber', rim: [.12, 'lens_dark'] }, { d: onRear(10.3, 12.1, 9.7, 12.4, .3), mat: 'lamp_tail', rim: [.12, 'lens_dark'] },
      { d: onRear(10.3, 12.1, 15.4, 16.9, .3), mat: 'lamp_clear', rim: [.12, 'lens_dark'], fine: 'mid' },
      { d: onSide(box(-46.4, -39, 9.8, 14.6), .3), side: road, mat: 'lens_dark', sink: .25, wall: ['trim', .7], fine: 'mid' },          // the radiator's grille
      ...coach ? [] : [{ d: v => v.q < .8 && v.x < 57 ? Math.abs(v.z - 12.25) - .65 : FAR, mat: 'shade', k: .34 }]                       // the stripe
    ]
  });
  if (o.inside) return K.interior(body, { hood: 15.7, lip: .5, back: 43.3, floor: false, panels: false, pair: false, pedestal: true, mirror: false, visorZ: 31, hump: 1.4, gauges: 3.1, deep: 5, dashW: 9.6, spokes: [Math.PI / 2, -Math.PI / 2, Math.PI], centre: -1.6, glove: 1,
    extra: k => { const { C, box, pad, X, Y, Z, fl } = k; box(C, 'carpet', 43.2, 56, -11.2, -2.4, 4.3, fl, 1.1);                                      // the driver's stand, over the step
      k.sheet(C, 'cabin_trim', [[fl + .02, -.8], [fl + .02, 0], [11, 0], [15.3, 0], [15.5, .35], [16.4, .4]].map(([z, o]) => [43.3, 46, 49, 52, 54, 55.5, 56.6].map(x => [x, -(k.wallY(x, Math.min(z, 15.5)) + o), z])), Y); k.sheet(C, 'cabin_trim', [4.6, 9, 12, 15.9, 16.5].map(z => [8.4, 9.4, 10.2, 10.9, 11.4, 11.7].map((y, i) => [Math.max(k.front(y, z) - .75, 55.1 - (i > 4 ? .3 : 0)), y, z])), [-.5, -1, 0]);
      const wall = (s, xa, xb) => { const n = Math.ceil((xb - xa) / (k.fine ? 6 : 20)); k.sheet(C, i => i ? 'cabin_trim' : 'cabin_steel', [7.5, 9.6, 9.62, 16.6, 16.9].map((z, i) => Array.from({ length: n + 1 }, (_, j) => { const x = xa + (xb - xa) * j / n; return [x, s * (k.wallY(x, Math.min(z, 15)) + (i > 3 ? .7 : .25)), Math.max(z, k.arch(x) + .1 + i * .01)]; })), [0, -s, 0], { k: 1.1 }); };
      wall(-1, -56, 43.2); if (coach) wall(1, -56, 44.1); else { wall(1, -56, -7.3); wall(1, 3.3, 44.1); } k.sheet(C, 'cabin_trim', [7.5, 20.5].map(z => [-1, 0, 1].map(j => [-57.6, j * 11, z])), X);   // the sides below the windows, the back
      box(C, 'cabin_trim', 43.1, 43.4, -11.8, -2.6, fl, 19.5); C.poly('mirror', [[43.1, -11, 19.5], [43.1, -3, 19.5], [43.1, -3, 19.7], [43.1, -11, 19.7]], [-1, 0, 0]); k.tube(C, 'boom', [[43.25, -2.5, fl], [43.25, -2.5, 31.4]], .22, 6, false);   // the screen behind the driver
      box(C, 'cabin_steel', 51.2, 53, -1.4, .4, 4.3, 14.4); box(C, 'lens_dark', 51.3, 52.9, -1.3, .3, 14.4, 14.6); pad(C, 'cabin_steel', [52.1, -.5, 15.2], Y, X, Z, 1.6, 1.5, 1.4, { r: .3, e: .2, puff: 0 });                               // the farebox
      for (const s of [-1, 1]) if (k.fine) for (let x = -50; x < 41; x += 13) C.poly('gauge', [[x, s * 5.4, 33.2], [x + 10, s * 5.4, 33.2], [x + 10, s * 6.6, 33.1], [x, s * 6.6, 33.1]], [0, 0, -1], .95); } });                       // the lamps along the ceiling
  if (coach) {   // the lockers' uprights; three bands leaning forward up each side, laid on as the shut lines are
    if (!far) joints(B, body, lockers.slice(1, 4), 4.8, 11.2);
    const lean = z => .8 * (z - 4), n = far ? 2 : 6; for (const s of [-1, 1]) for (const [a, b] of [[-28.6, -23.6], [-22.4, -19.4], [-18.2, -16.8]]) for (let i = 0; i < n; i++) { const z0 = 3.9 + 13.5 * i / n, z1 = 3.9 + 13.5 * (i + 1) / n, p = (x, z) => [x + lean(z), s * (body.sideY(x + lean(z), z) + (far ? .16 : .035)), z]; B.poly('shade', [p(a, z0), p(b, z0), p(b, z1), p(a, z1)], [0, s, 0], .42); }
  }
  if (!far && !coach) joints(B, body, [-48, -21, -14, 14, 26], 9, 16.4);
  // ---- louvres, the bars across the opening windows, the sign's letters
  for (const z of close ? [10.5, 11.2, 11.9, 12.6, 13.3, 14, 14.7] : far ? [] : [11, 12.7, 14.4]) { K.bar(body, 'bumper', 0, 7.9, z, -.12, [.12, .2], { rear: true, k: 1.3, n: close ? 3 : 1 });
    if (close) K.tube(B, 'bumper', [[-46.2, -body.sideY(-46.2, z) + .1, z], [-39.2, -body.sideY(-39.2, z) + .1, z]], [.1, .2], 4, true, 1.3); }
  if (!far) for (const z of [10.5, 11.1, 11.7]) K.bar(body, 'bumper', 0, 5.5, z, -.12, [.1, .12], { k: 1.4, n: close ? 4 : 2 });
  if (close) { const bars = (a, b, n, s) => { for (let i = 0; i < n; i++) { const x0 = a + (b - a) * i / n + .5, x1 = a + (b - a) * (i + 1) / n - .5, y = s * (body.sideY(0, 24.8) - .05); B.beam('trim', [x0, y, 24.8], [x1, y, 24.8], .12, .3); } }; if (!coach) { bars(-53, M0 - .8, 4, 1); bars(M1 + .8, F0 - .8, 4, 1); bars(-53, 43.6, 9, -1); } }
  { const x = z => body.P.xf(z) + .06, z0 = 28.5, u = .5, text = coach ? 'AIRPORT EXPRESS' : '14 CITY CENTER';
    if (far) B.poly('sign', [[x(z0), -6.6, z0], [x(z0), 6.6, z0], [x(z0 + 2.5), 6.6, z0 + 2.5], [x(z0 + 2.5), -6.6, z0 + 2.5]], [1, 0, .15]);
    else { const wid = [...text].reduce((a, c) => a + FONT[c][0].length + 1, -1) * .3; let y = -wid / 2;   // (read from in front: its left is the vehicle's right, +y)
      for (const c of text) { const g = FONT[c]; g.forEach((row, r) => { for (let i = 0; i < row.length; i++) { if (row[i] !== '1') continue; let e = i; while (row[e + 1] === '1') e++; const a = -(y + i * .3), b = -(y + (e + 1) * .3), t = z0 + (5 - r) * u, d = t - u; B.poly('sign', [[x(d), a, d], [x(d), b, d], [x(t), b, t], [x(t), a, t]], [1, 0, .15]); i = e; } }); y += (g[0].length + 1) * .3; } } }
  // ---- on the roof: the air conditioning, a hatch
  const hump = (x0, x1, w, z0, z1, e) => { const a = [[x0, -w], [x1, -w], [x1, w], [x0, w]], b = [[x0 + e, -w + e], [x1 - e, -w + e], [x1 - e, w - e], [x0 + e, w - e]]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, n = norm([a[i][0] + a[j][0] - x0 - x1, (a[i][1] + a[j][1]) * (x1 - x0) / (2 * w), (x1 - x0) * .5 * e / (z1 - z0)]); B.poly('paint', [[...a[i], z0], [...a[j], z0], [...b[j], z1], [...b[i], z1]], n, .95); } B.poly('paint', b.map(p => [...p, z1]), [0, 0, 1], .95); };
  if (coach) { hump(-20, 8, 7.4, 34.2, 35.8, 1.6); if (!far) for (const x of [-38, 26]) hump(x - 3, x + 3, 3.4, 34.2, 34.9, .4); } else { hump(-50, -30, 9.4, 34, 36.2, 1.2); if (!far) hump(14, 20, 3.4, 34.2, 34.9, .4); }
  // ---- inside, seen through the windows: seats in pairs either side of the aisle, and the poles
  if (!far) {
    const seat = (x, y) => { B.box('seat', x, y, 4.2, 8.2, 11.6, 12.7); B.box('seat', x - 2.1, y, .9, 8.2, 12.7, 19.4); if (close) B.beam('rail', [x - 2.1, y - 3.8, 19.8], [x - 2.1, y + 3.8, 19.8], .3, .3); };
    B.poly('trim', [[-56, -11.6, 7.6], [43, -11.6, 7.6], [43, 11.6, 7.6], [-56, 11.6, 7.6]], [0, 0, 1], 1.2); B.poly('trim', [[43, -11.6, 4.3], [57, -11.6, 4.3], [57, 11.6, 4.3], [43, 11.6, 4.3]], [0, 0, 1], 1.1); B.poly('trim', [[43, -11.6, 4.3], [43, 11.6, 4.3], [43, 11.6, 7.6], [43, -11.6, 7.6]], [1, 0, 0], .9);
    if (coach) for (let x = -51.4; x < 41; x += 8.3) for (const y of [-7.2, 7.2]) { seat(x, y); B.box('seat', x - 2.1, y, 1, 7.4, 19.4, 22.4); if (close) for (const s of [-1, 1]) B.box('trim', x - .2, y + s * 4, 3.6, .5, 15, 15.6); }   // high backs, with arm rests
    else for (let x = -51; x < 42; x += 7.6) { seat(x, -7.2); if (x > 5 || x < -13) seat(x, 7.2); }
    if (!coach) for (const x of [-34, -9, 5, 22, 42.5]) for (const y of [-2.7, 2.7]) K.tube(B, 'boom', [[x, y, 7.6], [x, y, 31.5]], .22, 4, false);
    if (close) for (const y of [-3.2, 3.2]) K.tube(B, 'rail', [[-52, y, 30], [43, y, 30]], .2, 4, false);
  }
  K.mirror({ c: [58.4, 14.0, 24.2], w: 1.05, h: 2.0, square: .35, onDoor: false, legs: far ? [] : [[[54.5, 11.2, 29.6], [57.2, 12.8, 29.7], [58.5, 13.9, 28.6], [58.6, 14, 26]]], thick: [.18, .18], mat: 'trim' });
  K.plate(-59.98 - (far ? .3 : 0), -2.6, 2.6, 5.2, 6.5);
  K.wells(6);
  const own = (i, k) => fittings({ Part, norm, LV, level, B, D: null, body, AX: [AX[i]], R, AR, HW }).wheelsOf({ widths: [2.5], tuck: .55, rim: .62, first: i, ...k });
  const parts = [B, ...own(0, { dual: true, face: dualFace(K) }), ...own(1, { face: frontFace(K) })];
  K.shade('bus' + (o.body || ''), parts, 15.6, () => bus({ ...o, level: 'close' }), .3);
  if (!far) {   // small things, after the shade
    for (const s of [-1, 1]) { const at = (y, z) => [body.P.xf(z) - .0022 * Math.abs(y) ** 3 + .1, y, z]; B.beam('trim', at(s * 5.2, 15.8), at(s * 5.6, 24.4), .16, .12); B.beam('trim', at(s * 5.2, 14.8), at(s * 5.2, 16), .5, .3);
      for (const x of [56, -57.6]) if (close) K.tube(B, x > 0 ? 'lamp_amber' : 'lamp_tail', [[x + (x > 0 ? .2 : -.2), s * 9.4, 32.6], [x + (x > 0 ? .2 : -.2), s * 8.4, 32.6]], .28, 6);
      if (close) for (const y of [0, 1.4]) K.tube(B, 'lamp_amber', [[56.3, s * y - .35, 33], [56.3, s * y + .35, 33]], .25, 6); }
    if (coach && close) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const x = (lockers[i] + lockers[i + 1]) / 2; B.box('trim', x, s * (body.sideY(x, 10.4) + .02), 1.7, .16, 10.1, 10.6); }   // the lockers' handles
    if (close) for (const [x0, x1] of coach ? [[F0, F1]] : [[F0, F1], [M0, M1]]) for (const x of [(x0 + x1) / 2 - .9, (x0 + x1) / 2 + .9]) K.tube(B, 'rail', [[x, body.sideY(x, 15) - .05, 11], [x, body.sideY(x, 15) - .05, 19]], .16, 4);
  }
  return parts;
}

// ------------------------------------------------------------------ a truck's cab: one shell over the front axle, bonnet, screen
// and roof, with what stands behind it left to its own builder. S: its measures
const TRUCK = levels({ body: [.95, 26, 4, 6] }, { ease: true }, { eps: .1, reach: 12 }, { eps: .4, bend: .95, reach: 40 });
function cab(o, S) {
  const { Part, norm, profile: P, W, level } = o, [d0, d1] = o.door, [zb0, zb1] = S.bumper, zg = S.belt, zt = S.head;
  const sideW = curve([[zb0, .95], [zb0 + 2, .985], [zb0 + 5, 1], [zg - 1, 1], [zg + .4, .982], [S.top, .895]]);
  const Q = begin({ ...o, W: W * S.wide, profile: { ...P, axles: P.axles.slice(-1) } }, TRUCK, ({ HW, archD }) => ({
    zref: S.zref, xm: S.xm, nf: z => 5.4 - 2.3 * ss(S.hood - 3, S.hood + 1.2, z), nr: 12, spine: S.spine, xf: curve(S.xf), xr: () => -S.back,
    w: (x, z) => HW * .985 * sideW(z) * (1 - .035 * ss(S.xm, S.nose, x)), zb: x => S.sill + (zb0 - S.sill) * ss(S.ax + 5.2, S.ax + 6.4, x),
    g: curve(S.roof), top: () => S.top, crown: 2.5, edge: .8,
    push: (p, u, q) => q > 1.2 ? null : [0, .3 * Math.exp(-Math.max(0, archD(p[0], p[2])) / .45) * ss(.55, .8, p[1] / HW), 0]
  }), .8);
  const { LV, R, AX, AR, HW, archD, body, close, far, arch } = Q;
  const B = new Part('body'), D = new Part('door_driver', [d1, -body.sideY(d1, 11), 0]);
  const K = fittings({ Part, norm, LV, level, B, D, body, AX, R, AR, HW, inside: o.inside });
  const A0 = reach(body, .8, zg + 3), A1 = reach(body, .93, zg + 3); body.P.at = [A0, A1];
  const onWall = v => v.y > HW * .5 && v.q < 1.12;
  const doorD = v => !onWall(v) ? FAR : Math.max(inter(.4, d0 + .06 - v.x, v.x - (d1 - .06), S.sill + .5 - v.z, v.z - zt - .75), .55 - archD(v.x, v.z));
  const pane = (x0, x1) => v => onWall(v) ? inter(.45, zg + .15 - v.z, v.z - zt, x0 - v.x, v.x - x1, A1 + .4 - v.A) : FAR;
  const [ga, gz0, gz1] = S.grille, [la0, la1, lz0, lz1] = S.lamp, front = v => v.q < .35 && v.x > S.ax + 3;
  K.skin(body, {
    lines: [[v => front(v) ? v.z : FAR * 3, [zb1 - .4, zb1 + .3]]],
    line: { z: zg - .1 }, omit: [arch], door: doorD, span: [d0, d1],
    seams: [doorD, v => v.A < S.bonnet + 2 && v.q < 1 && v.z > gz1 - 1 ? inter(.9, v.A - S.bonnet, gz1 + .55 - v.z, v.z - (zg - .45)) : FAR],
    feats: [
      { d: v => front(v) ? v.z - zb1 : FAR, mat: S.chrome ? 'chrome' : 'bumper' },
      { d: v => v.q < .2 && !front(v) ? v.z - S.sill - .4 : FAR, mat: 'trim', k: .9 },
      { d: onFront(la0, la1, lz0, lz1, .25), mat: 'lamp_head', sink: .18, wall: ['lamp_house', .6] },
      { d: onFront(la0 - .3, la1 + .3, lz0 - .3, lz1 + .3, .35), mat: 'lamp_house', k: .9, sink: .3, wall: ['trim', .7], rim: [.16, S.chrome ? 'chrome' : 'trim'] },
      { d: onFront(la1 + .75, la1 + 2.5, lz0 - .2, lz1 + .2, .25), mat: 'lamp_amber', k: .85, rim: [.12, 'trim'] },
      { d: onFront(0, ga, gz0, gz1, .5), mat: 'lens_dark', k: .6, sink: .6, wall: ['trim', .8], rim: [.34, S.chrome ? 'chrome' : 'bumper'] },
      { d: v => v.A < A1 + 2 && v.q < 1.12 ? inter(.6, v.A - A0, zg + .45 - v.z, v.z - zt - .1) : FAR, mat: 'glass', sink: .1, rim: [.32, 'trim', .8] },
      { d: pane(d0 + .8, far ? S.nose : d1 - .75), mat: 'glass', sink: .1, rim: [.24, 'trim', .8] },
      { d: pane(d1 + .55, S.nose), mat: 'glass', sink: .1, rim: [.24, 'trim', .8], fine: 'mid' },
      ...S.rearGlass ? [{ d: onRear(0, S.rearGlass, zg + 1, zt - .4, .6), mat: 'glass', sink: .1, rim: [.26, 'trim', .8] }] : []
    ]
  });
  if (o.inside) return K.interior(body, { hood: zg - .15, lip: .55, back: S.back + .7, sill: zg - .1, gear: 'tall', console: 0, visorZ: zt + 1.1, belts: zt - .8, hump: 1.35, gauges: 3, deep: 5, toe: 1.5, mirror: !!S.rearGlass, mirrorZ: zt - 1, pedestal: true, wells: 5.8, seatW: 5.4, spokes: [Math.PI / 2, -Math.PI / 2, Math.PI], centre: .3,
    extra: k => { const { C, pad, X, Y, Z } = k; k.sheet(C, 'cabin_trim', [k.fl, zg - 3, zg + (S.rearGlass ? .7 : 0)].map(z => [-1, 0, 1].map(j => [S.back + .72, j * (k.wallY(S.back + 1.6, zg - 4) + .1), z])), X, { k: .85 });
      if (!k.fine) return; const x = k.c.hipX; pad(C, 'cabin_trim', [x + .4, .2, k.fl + 2], Y, X, Z, 2.6, 5.2, 4, { r: .5, e: .3, puff: 0, k: .9 }); C.poly('plate', [[x - 1.2, -.7, k.fl + 4.06], [x + 1.6, -.7, k.fl + 4.06], [x + 1.6, 1.1, k.fl + 4.06], [x - 1.2, 1.1, k.fl + 4.06]], Z, .9);   // a box between the seats with a delivery sheet on it
      pad(C, 'trim', k.on(-k.c.drvY * .35, zg + .35, -1.4), Y, Z, [-1, 0, 0], 2.1, .8, 1.3, { r: .15, e: .08, puff: 0, k: 1.2 }); C.poly('gauge', [[-.3, -.12], [.3, -.12], [.3, .12], [-.3, .12]].map(([a, b]) => { const q = k.on(-k.c.drvY * .35 + .4, zg + .4, -.72); return [q[0], q[1] + a, q[2] + b]; }), [-1, 0, 0], .8); } });   // a radio on the dash
  // the grille's bars, standing or lying
  if (!far) { const n = close ? S.bars : Math.ceil(S.bars / 2); for (let i = 0; i < n; i++) { const z = gz0 + (gz1 - gz0) * (i + 1) / (n + 1); K.bar(body, S.chrome ? 'chrome' : 'bumper', 0, ga - .1, z, -.22, [.13, .17], { k: 1.25, n: close ? 5 : 2 }); }
    B.beam(S.chrome ? 'chrome' : 'bumper', [body.P.xf(gz0) - .05, 0, gz0], [body.P.xf(gz1) - .05, 0, gz1], .5, .3); }
  K.wells(5.6);
  const rear = P.axles.slice(0, -1).map(a => a * o.L), prof = { rearFace: dualFace(K), frontFace: frontFace(K) };
  const wheels = [...rear.flatMap((ax, i) => fittings({ Part, norm, LV, level, B, D: null, body, AX: [ax], R, AR, HW }).wheelsOf({ widths: [S.tyre * .92], out: S.out, tuck: .3, rim: .62, first: i, dual: true, face: prof.rearFace })), ...K.wheelsOf({ widths: [S.tyre], tuck: .45, rim: .62, first: rear.length, face: prof.frontFace })];
  // small things, for after the shade
  const last = () => { if (far) return;
    K.handle(body, d0 + .9, zg - 1.9, { door: true, len: 2.1 });
    for (const y0 of [-7.2, .6]) { const y1 = y0 + 6, at = (y, z) => [body.P.xf(z) - .02 * y * y + .1, y, z]; B.beam('trim', at(y0, zg + .8), at(y1, zg + 1.6), .14, .1); }
    for (const s of [-1, 1]) K.tube(B, 'shade', Array.from({ length: close ? 9 : 4 }, (_, i, n = close ? 8 : 3) => { const x = S.back + 1.2 + (S.spine[1] - S.back - 1) * i / n; return [x, s * (body.sideY(x, S.top - .1) + .06), S.top + .1]; }), [.14, .1], 4, true, .55);
  };
  return { ...Q, B, D, K, norm, wheels, last, rear };
}
// amber lamps along a cab's brow, sitting on its roof just behind the screen
const brow = ({ body, B, K, close }, ys) => { for (const y0 of ys) for (const s of y0 ? [-1, 1] : [1]) { let u = 0; while (u < .4 && body.at(u, 1.16)[1] < y0) u += .0005; const p = body.at(u, 1.16), n = body.normal(u, 1.16), c = [0, 1, 2].map(i => p[i] + n[i] * .12); K.tube(B, 'lamp_amber', [[c[0], s * (c[1] - .45), c[2]], [c[0], s * (c[1] + .45), c[2]]], [.4, .3], close ? 8 : 4); } };
// a box with its faces cut fine enough for the shade to fall across them
const slab = (part, mat, x0, x1, y0, y1, z0, z1, { step = 6, uv = null, faces = 'nsewtb', k = 1 } = {}) => {
  const N = (a, b) => Math.max(1, Math.round(Math.abs(b - a) / step)), F = {
    n: [[x0, x1], [z0, z1], (u, v) => [u, y1, v], [0, 1, 0]], s: [[x0, x1], [z0, z1], (u, v) => [u, y0, v], [0, -1, 0]], e: [[y0, y1], [z0, z1], (u, v) => [x1, u, v], [1, 0, 0]],
    w: [[y0, y1], [z0, z1], (u, v) => [x0, u, v], [-1, 0, 0]], t: [[x0, x1], [y0, y1], (u, v) => [u, v, z1], [0, 0, 1]], b: [[x0, x1], [y0, y1], (u, v) => [u, v, z0], [0, 0, -1]] };
  for (const f of faces) { const [[a0, a1], [b0, b1], at, n] = F[f], i1 = N(a0, a1), j1 = N(b0, b1); for (let i = 0; i < i1; i++) for (let j = 0; j < j1; j++) { const a = a0 + (a1 - a0) * i / i1, b = a0 + (a1 - a0) * (i + 1) / i1, c = b0 + (b1 - b0) * j / j1, d = b0 + (b1 - b0) * (j + 1) / j1, p = [at(a, c), at(b, c), at(b, d), at(a, d)]; part.poly(mat, p, n, k, uv ? p.map(uv) : null); } }
};

// (v24.8) an insulated box: smooth white sides in aluminium rails, a pair of doors with their bars, the cooling unit on its nose
function reefer({ B, K, close, far, norm }, { x0, x1, h, z0, z1, st }) {
  const side = f => { for (const s of [-1, 1]) f(s); }, len = x1 - x0, mid = (x0 + x1) / 2;
  side(s => slab(B, 'panel', x0, x1, -h, h, z0, z1, { ...st, faces: s < 0 ? 's' : 'n' })); slab(B, 'panel', x0, x1, -h, h, z0, z1, { ...st, faces: 'et' }); slab(B, 'chassis', x0, x1, -h, h, z0, z1, { ...st, faces: 'b' });
  slab(B, 'panel', x0 + .3, x1, -h + .85, h - .85, z0 + 1.25, z1 - 1.25, { step: far ? 7 : st.step, faces: 'w' });
  B.box('rail', x0 + .5, 0, 1.1, h * 2 + .3, z1 - 1.2, z1 + .2); B.box('rail', x0 + .5, 0, 1.1, h * 2 + .3, z0, z0 + 1.2);
  side(s => { B.box('rail', x0 + .5, s * (h - .35), 1.1, .9, z0 + 1.2, z1 - 1.2); B.box('rail', x1 - .5, s * (h - .3), 1.1, .9, z0, z1 + .2); B.box('rail', mid, s * (h - .2), len, .7, z1 - .8, z1 + .2); B.box('rail', mid, s * (h - .2), len, .8, z0, z0 + 1.8);
    // two bands in the cab's colour, a wide one low down and a narrow one over it
    for (const [a, b] of [[z0 + 2.6, z0 + 8.4], [z0 + 9.3, z0 + 10]]) { const m = far ? 1 : 8; for (let i = 0; i < m; i++) { const xa = x0 + 1.2 + (len - 2.4) * i / m, xb = x0 + 1.2 + (len - 2.4) * (i + 1) / m; B.poly('paint', [[xa, s * (h + .05), a], [xb, s * (h + .05), a], [xb, s * (h + .05), b], [xa, s * (h + .05), b]], [0, s, 0]); } }
  });
  B.box('trim', x0 + .27, 0, .1, .22, z0 + 1.2, z1 - 1.2);
  const doors = () => side(s => { if (far) return;   // (after the shade: it would smear them over the panels)
    // the doors: hinges down the outside, two locking bars each with their cams and a handle
    for (const y of [2.2, 7.4]) { K.tube(B, 'chrome', [[x0 + .05, s * y, z0 + .8], [x0 + .05, s * y, z1 - .7]], .2, close ? 8 : 4, false); if (close) for (const z of [z0 + 1, z0 + 8, z1 - 9, z1 - 1]) B.box('rail', x0 + .1, s * y, .5, 1, z - .35, z + .35); B.beam('chrome', [x0 - .1, s * y, z0 + 7.2], [x0 - .1, s * (y + 2), z0 + 7], .2, .3); }
    for (const z of close ? [z0 + 4, z0 + 11, z0 + 18, z0 + 25] : [z0 + 4, z0 + 25]) B.box('rail', x0 + .2, s * (h - 1.6), .35, 1.9, z - .4, z + .4); });
  // the unit: a case that rounds over at the front, a grille with bars in its face, a vent on top
  { const pr = [[x1, 30.8], [x1 + 4.6, 31.2], [x1 + 5.6, 32.4], [x1 + 5.8, 36.6], [x1 + 4.8, 38.4], [x1 + 2.8, 39.1], [x1, 39.2]], w = 7.4; for (let i = 0; i < pr.length - 1; i++) { const [xa, za] = pr[i], [xb, zb] = pr[i + 1]; B.poly('panel', [[xa, -w, za], [xa, w, za], [xb, w, zb], [xb, -w, zb]], norm([zb - za, 0, xa - xb])); }
    side(s => B.poly('panel', pr.map(([x, z]) => [x, s * w, z]), [0, s, 0], .95)); const f = (z, o) => x1 + 5.6 + .2 * (z - 32.4) / 4.2 + o; B.poly('lens_dark', [[f(32.6, .04), -5.8, 32.6], [f(32.6, .04), 5.8, 32.6], [f(36.4, .04), 5.8, 36.4], [f(36.4, .04), -5.8, 36.4]], [1, 0, 0]);
    if (!far) for (let i = 0, n = close ? 7 : 4; i < n; i++) { const z = 32.9 + 3.2 * i / (n - 1); B.beam('bumper', [f(z, .1), -5.8, z], [f(z, .1), 5.8, z], .14, .2); }
    if (close) { side(s => B.poly('trim', [[x1 + 1, s * (w + .03), 32.6], [x1 + 4.4, s * (w + .03), 32.6], [x1 + 4.4, s * (w + .03), 36.8], [x1 + 1, s * (w + .03), 36.8]], [0, s, 0], .8)); } }
  return doors;
}
// (v24.8) a flat deck of planks with stakes and boards round it, a steel frame behind the cab, and a few crates and drums on it
function stakes({ B, K, close, far }, { x0, x1, h, z0, st }) {
  const side = f => { for (const s of [-1, 1]) f(s); }, len = x1 - x0, mid = (x0 + x1) / 2, top = 21.4, boards = far ? [[13.2, 21]] : [[13, 14.7], [15.6, 17.3], [18.2, 19.9]];
  slab(B, 'chassis', x0, x1, -h, h, z0, z0 + 1.2, { ...st, faces: 'nsewb' }); slab(B, 'wood', x0 + .3, x1 - .3, -h + .3, h - .3, z0, z0 + 1.25, { ...st, faces: 't', k: .9 });
  if (!far) for (let i = 1, n = close ? 13 : 7; i < n; i++) { const y = -h + 2 * h * i / n; B.poly('trim', [[x0 + .4, y - .06, z0 + 1.28], [x1 - .4, y - .06, z0 + 1.28], [x1 - .4, y + .06, z0 + 1.28], [x0 + .4, y + .06, z0 + 1.28]], [0, 0, 1]); }
  side(s => { B.box('paint', mid, s * h, len, .3, z0 - .1, z0 + 1.3); });
  return () => {   // (after the shade, which would fall between the posts and blacken the boards)
  const n = far ? 3 : 6, W = h - .35;
  side(s => { for (let i = 0; i <= n; i++) B.box('chassis', x0 + .8 + (len - 1.6) * i / n, s * W, .8, .5, z0 + 1.2, top); for (const [a, b] of boards) for (let i = 0, m = far ? 1 : 2; i < m; i++) { const xa = x0 + .5 + (len - 1) * i / m, xb = x0 + .5 + (len - 1) * (i + 1) / m; B.box('wood', (xa + xb) / 2, s * (W - .38), xb - xa - .12, .28, a, b); } });
  for (const y of far ? [-W, W] : [-W, -W / 3, W / 3, W]) B.box('chassis', x0 + .5, y * .97, .5, .8, z0 + 1.2, top); for (const [a, b] of boards) B.box('wood', x0 + .85, 0, .28, W * 1.94, a, b);
  // the frame behind the cab, as high as its roof, with a mesh
  const zf = 30; side(s => K.tube(B, 'chassis', [[x1 - .6, s * (h - .8), z0 + 1], [x1 - .6, s * (h - .8), zf - 1], [x1 - .6, s * (h - 1.9), zf]], .5, far ? 3 : 6, false)); K.tube(B, 'chassis', [[x1 - .6, -h + 1.9, zf], [x1 - .6, h - 1.9, zf]], .5, far ? 3 : 6, false); B.box('chassis', x1 - .6, 0, .5, h * 2 - 2, z0 + 1.2, 19);
  if (!far) for (let i = 1, m = close ? 14 : 7; i < m; i++) { const y = -h + .8 + (2 * h - 1.6) * i / m; B.beam('chassis', [x1 - .6, y, 19], [x1 - .6, y, zf], .16, .16); } if (close) for (const z of [21.8, 24.6, 27.4]) B.beam('chassis', [x1 - .6, -h + 1, z], [x1 - .6, h - 1, z], .16, .16);
  // the load
  const crate = (x, y, l, w, hh, z = z0 + 1.3) => { B.box('wood', x, y, l, w, z, z + hh); if (far) return; for (const e of [-1, 1]) { side(s => B.box('wood', x + e * (l / 2 - .4), y + s * w / 2, .8, .24, z, z + hh)); for (const v of [z + .1, z + hh - .9]) { side(s => B.box('wood', x, y + s * w / 2, l, .2, v, v + .8)); B.box('wood', x + e * l / 2, y, .2, w, v, v + .8); } } };
  crate(x1 - 7.4, -4.6, 9, 9, 9.4); crate(x1 - 6.6, 5.4, 7.4, 8, 6.2); crate(x1 - 6.9, 5.2, 6, 6.4, 4.6, z0 + 7.5); crate(x1 - 17.6, -5.4, 8.4, 7.4, 6);
  for (const [x, y] of [[x1 - 15, 3.6], [x1 - 15.2, 8.6], [x1 - 20.4, 3.8]]) { K.tube(B, 'drum', [[x, y, z0 + 1.3], [x, y, z0 + 10]], 2.3, far ? 6 : close ? 18 : 9); if (!far) for (const z of [4.2, 7.1]) K.tube(B, 'drum', [[x, y, z0 + z - .15], [x, y, z0 + z + .15]], 2.42, close ? 18 : 9, false); }
  };
}

export function truck(o) {
  const { L, W, level } = o, C = cab(o, {
    wide: .94, zref: 12, xm: 23.5, ax: 24.75, nose: 37.5, back: 12, spine: [14.5, 26], sill: 7, bumper: [4.9, 8.3], belt: 19.4, hood: 17.6, head: 27.6, top: 28.8, bonnet: 8.8,
    xf: [[4.9, 36.4], [5.6, 37.1], [6, 37.4], [7.8, 37.4], [8.3, 37], [8.7, 36.4], [14.6, 35.7], [15.8, 35.1], [16.8, 33.9], [17.7, 32.2], [18.6, 30.4], [19.5, 29.3], [21.5, 28.2], [25, 26.4], [28.8, 24.4]],
    roof: [[12, 30.4], [15, 30.9], [25, 31], [29, 30.2]], grille: [6.6, 9.6, 14.7], bars: 6, lamp: [7.5, 10.1, 10.3, 12.9], tyre: 2.5, out: W * .48
  });
  if (o.inside) return C;
  const kind = o.body || 'box', stake = kind === 'stake', cold = kind === 'reefer';   // (v24.8) what stands behind the cab
  const { LV, B, D, K, wheels, last, rear, body, close, far, R } = C, x0 = -L / 2, x1 = .16 * L - .6, h = W * .48, z0 = 11, z1 = 40, len = x1 - x0, mid = (x0 + x1) / 2, side = f => { for (const s of [-1, 1]) f(s); }, at = close ? 5 : 8;
  const st = { step: far ? 99 : at }, js = 1.2, dz0 = z0 + 1.4, dz1 = z1 - 2.4, xd = x0 + .35;
  let after = () => {};
  if (stake) after = stakes(C, { x0, x1, h, z0, st });
  else if (cold) after = reefer(C, { x0, x1, h, z0, z1, st });
  else {
  // ---- the load box: ribbed sheets between posts and rails, a roll-up door at the back; its floor clears the wheels
  side(s => slab(B, 'cargo', x0, x1, -h, h, z0, z1, { ...st, faces: s < 0 ? 's' : 'n', uv: p => [p[0] / 24, (z1 - p[2]) / 29] }));
  slab(B, 'cargo', x0, x1, -h, h, z0, z1, { ...st, faces: 'e', uv: p => [p[1] / 24, (z1 - p[2]) / 29] });
  slab(B, 'cargo_top', x0, x1, -h, h, z0, z1, { ...st, faces: 't', uv: p => [p[0] / 24, p[1] / (h * 2)] });
  slab(B, 'chassis', x0, x1, -h, h, z0, z1, { ...st, faces: 'b' });
  slab(B, 'shutter', xd, xd + 1, -h + js, h - js, dz0, dz1, { step: far ? 7 : at, faces: 'w', uv: p => [(dz1 - p[2]) / 16, p[1] / (h * 2)] });
  B.box('rail', x0 + .5, 0, 1.1, h * 2 + .3, dz1, z1 + .2); B.box('rail', x0 + .5, 0, 1.1, h * 2 + .3, z0, dz0);
  side(s => {
    B.box('rail', x0 + .5, s * (h - js / 2 + .1), 1.1, js + .2, dz0, dz1); B.box('rail', x1 - .5, s * (h - .3), 1.1, 1, z0, z1 + .2);
    B.box('rail', mid, s * (h - .2), len, .8, z1 - 1, z1 + .2); B.box('rail', mid, s * (h - .2), len, .8, z0, z0 + 1.6);
    if (close) for (const [a, b] of [[z1 - .95, z1 - .75], [z0 + 1.3, z0 + 1.5]]) B.box('rail', mid, s * (h + .24), len, .1, a, b);
    const n = close ? 13 : far ? 0 : 7; for (let k = 1; k < n; k++) B.box('rail', x0 + len * k / n, s * (h + .04), .34, .22, z0 + 1.6, z1 - 1);
    // the band in the cab's colour
    for (const [a, b] of [[15.4, 19.6], [20.4, 21.3]]) { const m = far ? 1 : 8; for (let i = 0; i < m; i++) { const xa = x0 + 1.2 + (len - 2.4) * i / m, xb = x0 + 1.2 + (len - 2.4) * (i + 1) / m; B.poly('paint', [[xa, s * (h + .07), a], [xb, s * (h + .07), a], [xb, s * (h + .07), b], [xa, s * (h + .07), b]], [0, s, 0]); } }
  });
  }
  // ---- a fairing on the cab's roof, up to the box
  if (kind === 'box') { const n = close ? 10 : far ? 3 : 6, m = close ? 10 : far ? 4 : 6, P = (i, j) => { const t = i / n, a = j / m * Math.PI, x = 24.2 - 10.8 * t, rise = 6.6 * ss(-.25, 1.1, t) - .15, hw = 8.2 + .9 * t, c = Math.cos(a), s = Math.sin(a), e = 2 / 4.5; return [x, -Math.sign(c) * Math.abs(c) ** e * hw, 30.2 + s ** e * (rise + .6)]; };
    const N = (i, j) => { const a = P(Math.max(0, i - .5), j), b = P(Math.min(n, i + .5), j), c = P(i, Math.max(0.05, j - .5)), d = P(i, Math.min(m - .05, j + .5)), U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], V = [d[0] - c[0], d[1] - c[1], d[2] - c[2]]; const q = o.norm([U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]]); return q[2] < 0 ? q.map(v => -v) : q; };
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) B.poly('paint', [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], [N(i, j), N(i + 1, j), N(i + 1, j + 1), N(i, j + 1)]); }
  // ---- the frame and what hangs from it
  side(s => { B.box('chassis', -4, s * 6.8, 64, 1.4, 5.2, 8.6); slab(B, 'chassis', x0 + .8, x1 - .5, s * 6.8 - .8, s * 6.8 + .8, 8.6, z0, { ...st, faces: s < 0 ? 's' : 'n' }); });
  B.box('chassis', x0 + .8, 0, 1.2, h * 1.92, 7.4, z0); B.box('bumper', x0 + 1.1, 0, 1.6, h * 1.86, 3.6, 5.4); side(s => B.box('chassis', x0 + 1.3, s * 6.8, .8, 1, 5.4, 7.4));
  if (!far) for (const ax of rear) { K.tube(B, 'chassis', [[ax, -7, R], [ax, 7, R]], .9, LV.tube, false); K.tube(B, 'chassis', [[ax - 1.9, 0, R], [ax - 1, 0, R], [ax + 1, 0, R], [ax + 1.9, 0, R]], t => [1, 2.1, 2.1, 1][Math.round(t * 3)], close ? 10 : 6); }
  { const n = far ? 6 : close ? 18 : 10; K.tube(B, 'hub', [[-7.6, -10, 6], [-7.4, -10, 6], [4.4, -10, 6], [4.6, -10, 6]], t => t === 0 || t === 1 ? 2 : 2.25, n, true, .85); if (!far) for (const x of [-5, 2]) K.tube(B, 'trim', [[x - .3, -10, 6], [x + .3, -10, 6]], 2.32, n, false);
    if (close) K.tube(B, 'chrome', [[3, -11.6, 7.5], [3, -12.1, 7.9]], .55, 10); }
  slab(B, 'chassis', -6, 2, 7.6, 11.4, 4, 8.6, { ...st, k: 1.3 }); if (!far) { B.box('trim', -2, 11.45, 7.4, .1, 7.7, 8.7); B.box('chrome', -2, 11.55, 1, .15, 7.2, 8); }
  if (!far) side(s => { B.box('trim', -33.6, s * 9.2, .25, 5.2, 1.4, z0); B.box('trim', 17.2, s * 10.6, .25, 3, 2.6, 7);
    for (const z of [3.8, 6]) B.box('bumper', 15.9, s * 10.6, 4.4, 2.3, z, z + .5); B.box('trim', 14, s * 10.6, .3, 1.8, 4, 7.4); });      // mud flaps, the cab's steps
  // ---- lamps: at the back low and in three across the header, along the box's edges, five on the cab's brow
  const lamp = (mat, x, y, z, w, t, n) => B.poly(mat, n[0] ? [[x, y - w, z - t], [x, y + w, z - t], [x, y + w, z + t], [x, y - w, z + t]] : [[x - w, y, z - t], [x + w, y, z - t], [x + w, y, z + t], [x - w, y, z + t]], n);
  side(s => { lamp('lamp_tail', x0 + .17, s * (h - 2.4), 9.2, 1.3, .9, [-1, 0, 0]); lamp('lamp_amber', x0 + .17, s * (h - 4.6), 9.2, .7, .9, [-1, 0, 0]); if (!far) lamp('lamp_clear', x0 + .17, s * (h - 6), 9.2, .5, .9, [-1, 0, 0]); if (!far && !stake) { lamp('lamp_tail', x0 - .08, s * (h - 1.6), z1 - 1, .55, .3, [-1, 0, 0]);
    lamp('lamp_amber', x1 - 1.4, s * (h + .27), z1 - .4, .6, .25, [0, s, 0]); lamp('lamp_amber', x1 - 1.4, s * (h + .27), z0 + .8, .6, .3, [0, s, 0]); lamp('lamp_tail', x0 + 1.4, s * (h + .27), z0 + .8, .6, .3, [0, s, 0]); } });
  if (!far && !stake) for (const y of [-1.8, 0, 1.8]) lamp('lamp_tail', x0 - .08, y, z1 - 1, .55, .3, [-1, 0, 0]);
  K.plate(x0 - .03 + .2, -2.6, 2.6, 8.4, 9.7);
  if (!far && kind === 'box') { B.box('chrome', xd - .25, 0, .4, 4, dz0 + 1.1, dz0 + 1.6); B.box('chrome', xd - .2, -5.4, .35, 1.6, dz0 + .5, dz0 + 2); B.box('trim', xd - .12, 4, .1, .5, dz0 + .2, dz0 + 3.6); }
  K.mirror({ c: [22.2, 14.05, 23.4], w: .95, h: 2.3, square: .3, prof: [[-.5, .94], [-.42, 1], [.1, .97], [.4, .8], [.55, .5]], legs: far ? [] : [[[22.4, 10.8, 20], [22.2, 13.8, 20.4], [22.2, 14, 21.4]], [[22.2, 10.4, 27.2], [22.2, 13.6, 26.8], [22.2, 14, 25.4]]], thick: [.14, .14], mat: 'trim' });
  const parts = far ? [B, ...wheels] : [B, D, ...wheels];
  K.shade('truck' + kind, parts, 19.4, () => truck({ ...o, level: 'close' }), .3);
  after(); last(); if (!far) brow(C, [0, 1.6, 7.4]);
  return parts;
}

export function tow(o) {
  const { Part, norm, L, W, level } = o, C = cab(o, {
    wide: .97, zref: 11, xm: 14.5, ax: .3 * L, nose: 32, back: 2.6, spine: [5, 17], sill: 6.2, bumper: [4.4, 7.7], belt: 16.3, hood: 14.8, head: 22.9, top: 24, bonnet: 8.6, chrome: true, rearGlass: 6.6,
    xf: [[4.4, 30.9], [5.1, 31.6], [5.5, 31.9], [7.2, 31.9], [7.7, 31.5], [8.1, 30.9], [12.6, 30.4], [13.4, 29.9], [14.2, 28.6], [14.9, 26.6], [15.6, 24.2], [16.4, 22.6], [18, 21.5], [24, 17.8]],
    roof: [[2.6, 25.3], [6, 25.9], [16, 26], [20, 25.3]], grille: [6.4, 8.8, 12.7], bars: 5, lamp: [7.3, 9.9, 9.2, 11.7], tyre: 2.4, out: W * .475
  });
  if (o.inside) return C;
  const { LV, B, D, K, wheels, last, rear, close, far, R, AR } = C, HW = W / 2, side = f => { for (const s of [-1, 1]) f(s); }, dz = 11.6, carrier = o.body === 'carrier';
  const rx = rear[0], arch = (x, z) => Math.hypot(x - rx, z - R) - AR, RL = levels({ body: [1.05, 8, 3, 2] }, { ease: true }, { eps: .12, reach: 14 }, { eps: .34, bend: .85, reach: 60 })[level], x0 = -31.2, x1 = -.4;
  // (v24.8) or a carrier's: a long flat deck that slides back and tips, on rails over the frame, with a winch at its head
  if (carrier) {
    const w = HW * .985, st = { step: far ? 99 : close ? 4 : 7 }, xe = x0 + 3.4, mid = (xe + x1) / 2;
    slab(B, 'deck', xe, x1, -w + .6, w - .6, dz - .1, dz, { ...st, faces: 't', uv: p => [p[0] / 12, p[1] / 12] });
    B.poly('deck', [[x0 - .3, -w + .6, dz - .9], [xe, -w + .6, dz], [xe, w - .6, dz], [x0 - .3, w - .6, dz - .9]], norm([-.24, 0, 1]), .95, [[0, 0], [.3, 0], [.3, 1.9], [0, 1.9]]);   // the tail falls away, for a car to climb
    slab(B, 'chassis', x0 - .2, x1, -w + .6, w - .6, dz - 1.6, dz - 1, { ...st, faces: 'bwe' });
    side(s => { slab(B, 'paint', xe, x1, s * (w - .3) - .3, s * (w - .3) + .3, dz - 1.7, dz + .75, { ...st, faces: 'nstew' });   // the deck's side beams, wedge-ended
      B.poly('paint', [[x0 - .3, s * w, dz - 1.7], [xe, s * w, dz - 1.7], [xe, s * w, dz + .75], [x0 - .3, s * w, dz - .5]], [0, s, 0]); B.poly('paint', [[x0 - .3, s * (w - .6), dz - 1], [xe, s * (w - .6), dz - 1], [xe, s * (w - .6), dz + .75], [x0 - .3, s * (w - .6), dz - .5]], [0, -s, 0]);
      B.poly('paint', [[x0 - .3, s * w, dz - .5], [xe, s * w, dz + .75], [xe, s * (w - .6), dz + .75], [x0 - .3, s * (w - .6), dz - .5]], norm([-.35, 0, 1]));
      B.box('chassis', mid, s * 4.6, x1 - xe - 1, 1.3, 7.8, dz - 1.6);                                                                               // the rails it slides on
      slab(B, 'paint', -13.6, -1.4, s * 10 - 1.5, s * 10 + 1.5, 4.7, 9.4, { ...st, faces: s < 0 ? 'stew' : 'ntew' }); slab(B, 'chassis', -13.6, -1.4, s * 10 - 1.5, s * 10 + 1.5, 4.7, 9.4, { ...st, faces: s < 0 ? 'nb' : 'sb' });   // the tool lockers under it
      B.box('trim', rx, s * 9.6, 11.6, 4.8, 9.55, 9.75); });
    B.box('chassis', x0 + .4, 0, .8, W * .9, 7.6, 10);                                                                                                       // the lamps' panel
    { const N = far ? 6 : close ? 16 : 8; K.tube(B, 'trim', [[-4.6, -2.4, dz + 1.7], [-4.6, 2.4, dz + 1.7]], 1.25, N); side(s => { B.box('boom', -4.6, s * 2.8, 3.2, .7, dz, dz + 3); }); if (!far) { B.box('boom', -4.6, 4.2, 2, 2.1, dz + .6, dz + 2.7); K.tube(B, 'chrome', [[-5.6, 0, dz + 1.1], [-16, 0, dz + .25], [-27, 0, dz + .2]], .13, 4); } }
    if (!far) side(s => { for (const x of [-10, -16, -22]) for (const y of [2.6, 5.6]) B.poly('lens_dark', [[x - .55, s * y - .28, dz + .03], [x + .55, s * y - .28, dz + .03], [x + .55, s * y + .28, dz + .03], [x - .55, s * y + .28, dz + .03]], [0, 0, 1]);   // slots for the chains
      B.box('boom', -19, s * 9.4, 1.6, 2, dz, dz + 1.1); for (const x of [-7, -17, -27]) B.poly('lamp_amber', [[x - .5, s * (w + .03), dz - 1], [x + .5, s * (w + .03), dz - 1], [x + .5, s * (w + .03), dz - .5], [x - .5, s * (w + .03), dz - .5]], [0, s, 0]); });
  } else {
  // ---- the wrecker's body: a painted shell over the rear axle, with its tool lockers
  const sideW = curve([[4.6, .955], [6, .985], [8, 1], [11.6, 1]]);
  const S = new Shell({ polar: true, cols: RL.body[0], rows: RL.body[1], round: RL.body[2], deck: RL.body[3], snap: RL.snap, zref: 9, xm: -15, nf: 22, nr: 16, spine: [-30, -2], xf: () => x1, xr: curve([[4.6, -x0 - .5], [6, -x0], [11.6, -x0]]),
    w: (x, z) => HW * .985 * sideW(z), zb: () => 4.6, g: () => dz, r: () => .7, push: (p, u, q) => q > 1.1 ? null : [0, .3 * Math.exp(-Math.max(0, arch(p[0], p[2])) / .45) * ss(.55, .8, p[1] / HW), 0] });
  const K2 = fittings({ Part, norm, LV: RL, level, B, D: null, body: S, AX: [rx], R, AR, HW }), locker = (a, b) => onSide(box(a, b, 5.7, 10.4), .4), lockers = [[-12.4, -6.9], [-6.3, -1.2], [-30, -25.8]];
  K2.skin(S, { omit: [v => v.y > HW * .5 && v.q < 1.05 ? arch(v.x, v.z) : FAR], seams: lockers.map(([a, b]) => locker(a, b)), feats: [{ d: v => v.q < .2 ? v.z - 5 : FAR, mat: 'trim', k: .9 }, { d: v => v.q > 1.3 ? -1 : FAR, mat: 'chassis' }] });
  K2.wells(6);
  slab(B, 'deck', x0 + .8, x1 - .6, -HW * .93, HW * .93, dz, dz + .08, { step: far ? 99 : close ? 4 : 7, faces: 't', uv: p => [p[0] / 12, p[1] / 12] });
  side(s => { B.box('rail', (x0 + x1) / 2, s * HW * .945, x1 - x0 - 1, .35, dz, dz + .7); if (!far) for (const [a, b] of lockers) { const x = (a + b) / 2; B.box('chrome', x, s * (S.sideY(x, 9.4) + .1), 1.5, .22, 9.1, 9.7); B.box('trim', x, s * (S.sideY(x, 9.4) + .14), .8, .2, 9.25, 9.55); } });
  }
  // ---- the headboard: posts, a bar across and a grid, with two work lamps on it
  const hx = -2.2, hz = 22.4; side(s => K.tube(B, 'bumper', far ? [[hx, s * 9.6, dz], [hx, s * 9.6, hz], [hx, 0, hz]] : [[hx, s * 9.6, dz], [hx, s * 9.6, hz - 1.2], [hx, s * 9.2, hz - .3], [hx, s * 8.3, hz], [hx, 0, hz]], .55, close ? 8 : far ? 3 : 5, false));
  K.tube(B, 'bumper', [[hx, -9.6, 16.6], [hx, 9.6, 16.6]], .4, LV.tube, false);
  if (!far) { for (let i = 1; i < (close ? 12 : 6); i++) { const y = -9.6 + 19.2 * i / (close ? 12 : 6); B.beam('bumper', [hx, y, dz], [hx, y, hz - .2], .2, .2); } if (close) for (const z of [13.2, 14.9, 18.5, 20.4]) B.beam('bumper', [hx, -9.5, z], [hx, 9.5, z], .2, .2);
    side(s => { B.box('trim', hx - .5, s * 6.6, 1, 2, hz + .3, hz + 1.9); B.poly('lamp_clear', [[hx - 1.03, s * 6.6 - .8, hz + .5], [hx - 1.03, s * 6.6 + .8, hz + .5], [hx - 1.03, s * 6.6 + .8, hz + 1.7], [hx - 1.03, s * 6.6 - .8, hz + 1.7]], [-1, 0, 0]); }); }
  else B.poly('chassis', [[hx, -9.4, dz], [hx, 9.4, dz], [hx, 9.4, hz], [hx, -9.4, hz]], [-1, 0, 0]);
  // ---- the boom: a mast on the deck, two arms that meet over the tail, their inner sections, rams, winches and cables
  if (!carrier) { const tip = [-31.4, 0, 23.2], hinge = s => [-6.4, s * 3.2, 14.2], along = (s, t) => [0, 1, 2].map(i => hinge(s)[i] + ([tip[0], s * 1.1, tip[2]][i] - hinge(s)[i]) * t);
  slab(B, 'boom', -9, -4.2, -4.4, 4.4, dz, dz + 1.1, { step: 5 });
  side(s => { for (const y of far ? [3.2] : [2.3, 4.1]) { const w = far ? 1.8 : .3; for (const f of [-1, 1]) B.poly('boom', [[-8.6, s * (y + f * w / 2), dz + 1], [-4.4, s * (y + f * w / 2), dz + 1], [-5.4, s * (y + f * w / 2), 15.4], [-7.4, s * (y + f * w / 2), 15.4]], [0, s * f, 0]); B.poly('boom', [[-8.6, s * (y - w / 2), dz + 1], [-8.6, s * (y + w / 2), dz + 1], [-7.4, s * (y + w / 2), 15.4], [-7.4, s * (y - w / 2), 15.4]], [-1, 0, .3]); B.poly('boom', [[-4.4, s * (y - w / 2), dz + 1], [-4.4, s * (y + w / 2), dz + 1], [-5.4, s * (y + w / 2), 15.4], [-5.4, s * (y - w / 2), 15.4]], [1, 0, .3]); B.poly('boom', [[-7.4, s * (y - w / 2), 15.4], [-5.4, s * (y - w / 2), 15.4], [-5.4, s * (y + w / 2), 15.4], [-7.4, s * (y + w / 2), 15.4]], [0, 0, 1]); }
    B.beam('boom', along(s, 0), along(s, .7), 1.35, 1.7); B.beam(far ? 'boom' : 'rail', along(s, .68), along(s, 1), 1, 1.25);
    if (far) return;
    for (const t of [.35, .69]) B.beam('boom', along(s, t - .015), along(s, t + .015), 1.65, 2);
    const a = [-13.4, s * 3, dz], b = along(s, .52), m = [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * .58); K.tube(B, 'trim', [a, m], .62, close ? 10 : 5); K.tube(B, 'chrome', [m, b], .34, close ? 8 : 4); B.box('boom', -13.4, s * 3, 1.8, 1.8, dz, dz + .8);
    // a winch before each arm, and its cable up over the arm to the sheave at the tip
    const N = close ? 14 : 7; K.tube(B, 'chassis', [[-3.9, s * 1.2, dz + 1.7], [-3.9, s * 4.8, dz + 1.7]], .85, N, false); K.tube(B, 'trim', [[-3.9, s * 1.7, dz + 1.7], [-3.9, s * 4.3, dz + 1.7]], 1.15, N, false); for (const y of [1.45, 4.55]) K.tube(B, 'boom', [[-3.9, s * (y - .13), dz + 1.7], [-3.9, s * (y + .13), dz + 1.7]], 1.55, N);
    K.tube(B, 'trim', [[-4.2, s * 3, dz + 2.8], along(s, .06).map((v, i) => v + (i === 2 ? 1.15 : 0)), along(s, .98).map((v, i) => v + (i === 2 ? 1 : 0))], .13, 4, false); });
  { const N = far ? 6 : close ? 16 : 8; for (const y of far ? [0] : [-1.1, 1.1]) K.tube(B, 'chassis', [[tip[0], y - .28, tip[2]], [tip[0], y + .28, tip[2]]], 1.05, N); B.box('boom', tip[0] + .3, 0, 1.6, 3.4, tip[2] - .5, tip[2] + .5);
    for (const s of far ? [0] : [-1.1, 1.1]) { const x = tip[0] - .95; B.beam('trim', [x, s, tip[2]], [x, s, 14.6], .16, .16); B.box('boom', x, s, .9, .9, 13.4, 14.8); if (!far) K.tube(B, 'chrome', Array.from({ length: 7 }, (_, i) => { const a = Math.PI * (.5 - i * .25); return [x + Math.cos(a) * .75, s, 12.65 + Math.sin(a) * .8]; }), .17, 5); } } }
  // ---- the wheel lift: an arm out from under the tail, its cross bar and the claws folded in
  B.box('boom', -30.6, 0, 4.6, 2.4, 4, 5.8); B.box('boom', -32.7, 0, 1.6, W * .72, 3.9, 5.5); side(s => { B.box('boom', -32.7, s * W * .33, 1.8, 1.7, 3.7, 7.4); if (!far) B.box('rail', -32.7, s * W * .33, 2, 1.9, 5.9, 6.4); });
  // ---- the frame, the stacks behind the cab, lamps, mud flaps, steps
  side(s => { B.box('chassis', -1, s * 6.6, 58, 1.4, 4.8, 7.8); K.tube(B, 'chrome', far ? [[1.1, s * 9.8, 7], [1.1, s * 9.8, 26], [-.1, s * 9.8, 28]] : [[1.1, s * 9.8, 7], [1.1, s * 9.8, 25.4], [.75, s * 9.8, 27], [-.1, s * 9.8, 28]], .72, close ? 14 : far ? 4 : 8, false); if (!far) K.tube(B, 'rail', [[1.1, s * 9.8, 12], [1.1, s * 9.8, 21]], 1.02, close ? 14 : 8); if (!far) K.disc(B, 'lens_dark', [.0, s * 9.8, 27.9], norm([-.8, 0, .8]), .7, close ? 12 : 8);
    if (!far) { B.box('trim', rx - R - 1.3, s * 9.4, .25, 4.6, 1.3, 6); for (const z of [3.6, 5.6]) B.box(z > 5 ? 'chrome' : 'bumper', 8.2, s * 10.7, 5, 2.4, z - .3, z + .2); B.box('trim', 6, s * 10.7, .3, 2, 3.8, 6.6); B.box('trim', 10.4, s * 10.7, .3, 2, 3.8, 6.6); } });
  if (!far) K.tube(B, 'chassis', [[rx, -7, R], [rx, 7, R]], .9, LV.tube, false);
  if (!far) K.tube(B, 'chassis', [[rx - 1.8, 0, R], [rx - 1, 0, R], [rx + 1, 0, R], [rx + 1.8, 0, R]], t => [.9, 1.9, 1.9, .9][Math.round(t * 3)], close ? 10 : 6);
  const back = (mat, a, b, za, zb) => side(s => B.poly(mat, [[x0 - .06, s * a, za], [x0 - .06, s * b, za], [x0 - .06, s * b, zb], [x0 - .06, s * a, zb]], [-1, 0, 0]));
  back('lamp_tail', 8, 10.3, 8.4, 10.3); back('lamp_amber', 6.3, 7.8, 8.4, 10.3); if (!far) back('lamp_clear', 5, 6.1, 8.4, 10.3);
  K.plate(x0 - .1, -2.6, 2.6, 8.2, 9.5);
  if (!far) side(s => { K.tube(B, 'chrome', [[x0 - .1, s * 4.2, 6.9], [x0 - .9, s * 4.2, 6.7], [x0 - .9, s * 4.2, 5.9], [x0 - .1, s * 4.2, 5.7]], .2, 5, false); B.box('trim', 31.9, s * 4.6, 1.1, 1.5, 5, 8.4); });      // tow eyes; the push pads on the bumper
  // the light bar: two lenses that flash in turn (the game drives them: beacon_l, beacon_r)
  const lx = .16 * L, rz = 26; side(s => { B.box('chassis', lx, s * 5.6, 1.6, .8, rz - .5, rz + .7); const y0 = s * .9, y1 = s * 8.4, mat = s < 0 ? 'beacon_l' : 'beacon_r', n = close ? 7 : far ? 3 : 4, pr = Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * i / n; return [lx + Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** .6 * 1.75, rz + 1 + Math.sin(a) ** .6 * 1.9, a]; });
    for (let i = 0; i < n; i++) { const [xa, za, a] = pr[i], [xb, zb, b] = pr[i + 1], N = t => norm([Math.cos(t), 0, Math.sin(t)]); B.poly(mat, [[xa, y0, za], [xa, y1, za], [xb, y1, zb], [xb, y0, zb]], [N(a), N(a), N(b), N(b)]); }
    for (const [y, f] of [[y0, -s], [y1, s]]) B.poly(mat, pr.map(p => [p[0], y, p[1]]), [0, f, 0]); });
  B.box('chassis', lx, 0, 3.7, 17, rz + .55, rz + 1.05); B.box('chassis', lx, 0, 3.2, 1.7, rz + 1, rz + 2.7);
  K.mirror({ c: [14.3, 14.2, 19.6], w: .95, h: 2.1, square: .3, prof: [[-.5, .94], [-.42, 1], [.1, .97], [.4, .8], [.55, .5]], legs: far ? [] : [[[14.5, 11, 16.8], [14.3, 13.9, 17], [14.3, 14.1, 17.9]], [[14.3, 10.6, 22.6], [14.3, 13.7, 22.5], [14.3, 14.1, 21.4]]], thick: [.14, .14], mat: C.far ? 'trim' : 'chrome' });
  const parts = far ? [B, ...wheels] : [B, D, ...wheels];
  K.shade('tow' + (o.body || ''), parts, 16.3, () => tow({ ...o, level: 'close' }), .3);
  if (carrier && !far) side(s => { for (const [a, b] of [[-13.2, -7.7], [-7.3, -1.8]]) { const y = s * 11.53; for (const [p, q, u, v] of [[a, b, 5.05, 5.2], [a, b, 8.9, 9.05], [a, a + .15, 5.05, 9.05], [b - .15, b, 5.05, 9.05]]) B.poly('shade', [[p, y, u], [q, y, u], [q, y, v], [p, y, v]], [0, s, 0], .16); B.box('chrome', (a + b) / 2, y, 1.5, .24, 7.7, 8.3); } });   // the lockers' doors
  last(); if (!far) brow(C, [0, 1.5, 7]);
  return parts;
}
