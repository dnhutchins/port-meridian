// The everyday vehicles (v24.4), built from shells (shell.mjs) with the shared fittings (fittings.mjs): the compact, a
// 1990s Japanese economy saloon; the pickup, a 1990s American full-size with an extended cab; the van, a 1990s American
// panel van. Original designs: each has its era's proportions and habits of shape, and no real one's outline, face or badge.
// Vehicle frame: x forward, y right, z up, 1 unit = 0.1 m. As with the coupe, one description gives all three levels.
import { Shell, curve, poly, ss, bump, clamp } from './shell.mjs';
import { fittings, FAR, onFront, onRear, onSide, box, inter, reach, levels, begin } from './fittings.mjs';

// ------------------------------------------------------------------ the compact, and (v24.8) its hatchback and its estate: the same
// car up to the back doors. K: what is behind them. cp: the rear side glass's back edge at z 11, and its lean; q: a third
// side window, its edges and lean; gate: the tailgate's half width as a share of the glasshouse's (the saloon has a boot)
const COMPACT = {
  saloon: { roof: [[-14, 11.5], [-10, 13.8], [-7, 14.85], [-4, 15.28], [-1, 15.4], [1.5, 15.2], [4, 14.6]], xr: [[9.6, 15.2], [10.9, 13.4], [12.4, 11.45], [13.6, 9.85], [14.5, 8.5], [15.4, 7]],
    top: [[-12, 14.0], [-9, 14.3], [-5, 14.5], [0, 14.52], [4, 14.3], [7, 14.0]], spine: -5.4, thin: x => ss(-5, -13, x), cp: [-10.3, .8], hole: -13.2, back: -13.2, deck: 11.2 },
  hatch: { roof: [[-19, 12], [-17, 13], [-15, 14.05], [-13, 14.75], [-11, 15.12], [-8, 15.38], [-4, 15.48], [-1, 15.42], [1.5, 15.2], [4, 14.6]], xr: [[9.6, 19.95], [10.9, 18.95], [12.4, 17.1], [13.6, 15.5], [14.5, 14.2], [15.4, 12.6]],
    top: [[-17, 13.5], [-14, 14.08], [-10, 14.45], [-5, 14.55], [0, 14.52], [4, 14.3], [7, 14.0]], spine: -10.4, thin: x => 1.5 * ss(-6, -20, x), cp: [-9.9, -.12], q: [-11.0, -.12, -14.8, .95], gate: .93, hole: -17.4, back: -16.9, deck: 11.35 },
  estate: { roof: [[-20.5, 14.2], [-19, 15.0], [-17, 15.42], [-12, 15.6], [-5, 15.58], [-1, 15.44], [1.5, 15.2], [4, 14.6]], xr: [[9.6, 20.35], [10.9, 20.2], [12.4, 19.75], [13.6, 19.3], [14.5, 18.9], [15.4, 18.3]],
    top: [[-20, 14.45], [-12, 14.62], [0, 14.52], [4, 14.3], [7, 14.0]], spine: -16.6, thin: x => ss(-6, -20, x), cp: [-9.9, -.1], q: [-11.0, -.1, -17.0, .3], gate: .94, hole: -18.6, back: -17.8, deck: 11.35, rails: true }
};
const SALOON = levels({ body: [.86, 13, 3, 6], cab: [.72, 9, 4, 6] });
export function compact(o) {
  const { Part, norm, profile: P, level } = o, [d0, d1] = o.door, V = COMPACT[o.body || 'saloon'], gate = !!V.gate;
  const deckH = curve([[-21, 9.7], [-19.6, 10.35], [-16, 10.85], [-12, 10.95], [6, 10.85], [10, 10.55], [14, 9.95], [18, 9.05], [19.6, 8.45], [21, 7.6]]);
  const sideW = curve([[1.4, .9], [2.3, .95], [4, .985], [6.2, .995], [8.3, 1], [8.75, .985], [9.8, .965], [11, .92]]), waist = curve([[-21, .965], [-13, 1], [0, .985], [13, 1], [21, .955]]);
  const { LV, R, AX, AR, HW, archD, body, close, far, arch } = begin(o, SALOON, ({ HW, archD }) => ({
    zref: 6, xm: 0, nf: 4.6, nr: 5, spine: [-15, 13],
    xf: curve([[1.6, 19.2], [2.3, 20.4], [3, 20.9], [4.6, 21], [5.4, 20.85], [5.75, 20.35], [6.2, 20.2], [7.8, 19.85], [8.8, 19.1], [10, 17]]),
    xr: curve([[1.8, 19.4], [2.6, 20.6], [3.2, 20.95], [5.3, 20.95], [5.8, 20.6], [6.2, 20.25], [8.8, 20.1], [9.8, 19.7], [11, 18.6]]),
    w: (x, z) => HW * .985 * sideW(z) * waist(x), zb: curve([[-21, 2.6], [-18, 2.1], [-9, 1.7], [9, 1.7], [17, 1.9], [21, 2.2]]),
    g: (x, y) => deckH(x) - .45 * (Math.abs(y) / HW) ** 3 + .16 * bump(Math.abs(y), 5.4, .8) * ss(8, 12, x), r: x => .8 + .25 * ss(12, 20, x),
    push: (p, u, q) => q > 1.2 ? null : [0, .16 * Math.exp(-Math.max(0, archD(p[0], p[2])) / .5) * ss(.55, .8, p[1] / HW), 0]
  }), .4);
  const B = new Part('body'), D = new Part('door_driver', [d1, -body.sideY(d1, 6), 0]);
  const K = fittings({ Part, norm, LV, level, B, D, body, AX, R, AR, HW, inside: o.inside });
  const rear0 = d0 - 8.1, RGb = 7.35;
  // ---- the glasshouse
  const roofH = curve(V.roof);
  const cab = new Shell({
    zref: 12.5, xm: -1.5, nf: z => 3.6 + .9 * ss(11, 14, z), nr: z => 3.8 + .7 * ss(11, 14, z), cols: LV.cab[0], rows: LV.cab[1], round: LV.cab[2], deck: LV.cab[3], snap: LV.snap * .6, spine: [V.spine, .3],
    xf: curve([[9.6, 12.1], [10.6, 10.3], [12, 7.95], [13.4, 5.65], [14.5, 3.9], [15.4, 2.2]]), xr: curve(V.xr),
    w: (x, z) => (8.05 - .4 * (z - 10.6) - .018 * (z - 10.6) ** 2) * (1 - .05 * V.thin(x) - .03 * ss(3, 10, x)), zb: () => 9.7,
    g: x => roofH(x), top: curve(V.top), crown: 2.3, edge: .4
  });
  const A0 = reach(cab, .84, 12.5), A1 = reach(cab, .95, 12.5), R0 = reach(cab, .8, 12.5, true), up = (v, q) => (v.q - q) * 4.6;
  const RG = gate ? reach(cab, V.gate, 12.5, true) : 0;
  cab.P.at = [A0, A1, cab.len - R0, ...gate ? [cab.len - RG] : []];
  const sill = v => 11.15 + .008 * Math.max(0, -v.x - 4) - v.z, bp = v => v.x - d0;
  const lean = (x, k) => v => (x + k * (v.z - 11) - v.x) * +(1 / Math.hypot(1, k)).toFixed(2), cPil = lean(...V.cp);
  const g = {
    frontGlass: v => v.y > 4 && v.q < 1.2 ? inter(.2, A1 + .35 - v.A, sill(v), up(v, .92), d0 + .55 - v.x, v.x - (d1 - .6)) : FAR,
    rearGlass: v => v.y > 4 && v.q < 1.2 ? inter(.25, sill(v), up(v, .92), bp(v) + .6, cPil(v)) : FAR,
    screen: v => v.A < A1 + 2 && v.q < 1.2 ? inter(.3, v.A - A0, 10.7 - v.z, up(v, .95)) : FAR,
    back: v => v.R < R0 + 2 && v.q < 1.2 ? inter(.5, v.R - R0, V.deck - v.z, up(v, .93)) : FAR,
    ...gate ? { quarter: v => v.y > 4 && v.q < 1.2 ? inter(.3, sill(v), up(v, .92), -lean(V.q[0], V.q[1])(v), lean(V.q[2], V.q[3])(v)) : FAR } : {},
    sail: v => v.y > 4 && v.q < 1.2 && v.x > 2 ? inter(.1, d1 - v.x, A1 + .1 - v.A, sill(v), up(v, .92)) : FAR,          // the black triangle at the mirror
    door: v => v.y > 4 && v.q < 1.2 ? Math.max(d0 + .06 - v.x, v.x - (d1 - .06), A1 - .15 - v.A, up(v, .965)) : FAR,
    rdoor: v => v.y > 4 && v.q < 1.2 && v.z > 10.2 ? Math.max(v.x - d0, cPil(v) - .75, up(v, .965)) : FAR
  };
  // ---- the lower body
  const sideDoor = pts => { const f = poly(pts, .35); return v => v.y > HW * .6 && v.q <= 1.36 && v.x > pts[0][0] - 4 && v.x < pts[1][0] + 4 ? f(v.x, v.q > 1.05 ? 9 : v.z) : FAR; };
  const fDoor = sideDoor([[d0 + .06, 2.5], [d1 - .06, 2.5], [d1 - .06, 14], [d0 + .06, 14]]), rPoly = sideDoor([[rear0 - 1.6, 2.5], [d0, 2.5], [d0, 14], [rear0 - 1.6, 14]]);
  const rDoor = v => { const d = rPoly(v); return d === FAR ? FAR : Math.max(d, .5 - archD(v.x, v.z)); };
  const strip = v => v.y > 5 && v.q < 1 && Math.abs(v.x) < 12 ? Math.max(Math.abs(v.z - 6.0) - .26, .3 - archD(v.x, v.z)) : FAR;
  const bumper = v => v.q < 1 && Math.abs(v.x) > 15.4 ? v.z - 5.72 : FAR;
  const ends = v => v.q < 1 && Math.abs(v.x) > 14 ? v.z : FAR * 3, along = v => v.y > 5 && v.q < 1 && Math.abs(v.x) < 13 ? v.z : FAR * 3;
  K.skin(body, {
    lines: [[ends, [4.25, 4.85, 5.45, 6.1]], [along, [5.74, 6.26]], [along, [8.2, 8.75], 'close'], [v => v.R < 14 && v.q < 1 ? v.z : FAR * 3, [8.9, 9.3], 'close']],
    omit: [arch, v => v.q < 1.25 || v.x > 11 || v.x < V.hole ? FAR : Math.max(v.y - (cab.sideY(clamp(v.x, V.hole + .2, 10.4), 10.3) - .3), v.x - 10, V.hole + .6 - v.x)],
    door: fDoor, span: [d0, d1],
    seams: [fDoor, rDoor, bumper,
      v => v.q > .9 && v.x > 6 ? inter(.8, v.y - 6.3, v.x - (18.2 - .022 * v.y * v.y), 9.6 - v.x) : FAR,                      // the bonnet
      gate ? v => v.x < -10 && v.R < 16 ? Math.max(v.R - RGb, 6.25 - v.z) : FAR   // the tailgate
        : v => v.x < -10 && v.R < 40 ? Math.max(v.q < 1.05 ? v.R - 5.2 : v.y - 5.6, v.x + 14, 6.25 - v.z) : FAR],                    // the boot
    feats: [
      { d: v => v.q < .9 ? v.z - (2.5 + .1 * Math.sin(v.x)) : FAR, mat: 'trim', k: .9 },                                         // the sills' black
      { d: onFront(0, 3.6, 6.55, 7.95, .3), mat: 'lens_dark', sink: .5, wall: ['trim', .8], rim: [.17, 'chrome'] },              // grille
      { d: onFront(4.75, 7.2, 6.8, 7.75, .22), mat: 'lamp_head', sink: .16, wall: ['lamp_house', .5] },
      { d: onFront(4.15, 7.7, 6.45, 8.1, .3), mat: 'lamp_house', k: .9, sink: .3, wall: ['lamp_house', .6], rim: [.12, 'trim'] },                    // headlamps
      { d: onFront(7.95, 10.2, 6.45, 8.05, .3), mat: 'lamp_amber', k: .85, rim: [.1, 'trim'] },
      { d: onFront(0, 5.2, 2.3, 3.3, .3), mat: 'lens_dark', sink: .4, wall: ['trim', .7], fine: 'mid' },                         // the air intake
      { d: v => v.q < 1 && Math.abs(v.x) > 14 ? Math.max(Math.abs(v.z - 4.55) - .3, v.x > 0 || v.y > 6 ? .3 - archD(v.x, v.z) : -1) : FAR, mat: 'bumper', sink: -.07, wall: ['bumper', .8] },   // the bumpers' rubbing strip
      { d: strip, mat: 'bumper', sink: -.1, wall: ['bumper', .8], fine: 'mid', over: false },
      ...gate ? [   // upright lamps either side of the tailgate
        { d: onRear(7.65, 9.9, 8.75, 9.55, .15), mat: 'lamp_amber', rim: [.1, 'lens_dark'] }, { d: onRear(7.65, 9.9, 6.5, 7.75, .2), mat: 'lamp_tail', rim: [.1, 'lens_dark'] },
        { d: onRear(7.65, 9.9, 7.9, 8.6, .12), mat: 'lamp_clear', rim: [.1, 'lens_dark'], fine: 'mid' }
      ] : [
        { d: onRear(5.6, 7.3, 6.8, 7.65, .15), mat: 'lamp_clear', fine: 'mid' },
        { d: onRear(5.45, 11.2, 6.7, 7.75, .22), mat: 'lamp_tail', rim: [.1, 'lens_dark'] },
        { d: onRear(7.6, 11.2, 7.95, 9.2, .22), mat: 'lamp_tail', rim: [.1, 'lens_dark'] },
        { d: onRear(5.45, 7.4, 7.95, 9.2, .22), mat: 'lamp_amber', rim: [.1, 'lens_dark'] }
      ],
      { d: onRear(0, 2.95, 6.95, 8.45, .2), mat: 'trim', sink: .22, wall: ['trim', .8], fine: 'mid' },                           // the plate's recess
      { d: onSide(gate ? box(-14.1, -12.6, 7.75, 9.15) : box(-15.8, -14.3, 7.7, 9.1), .35), side: 'l', mat: 'paint', rim: [.09, 'shade', .2], fine: 'close' }           // the fuel flap
    ]
  });
  K.skin(cab, {
    line: { z: 0 }, door: g.door, back: 0, span: [d0, d1], seams: [g.door, g.rdoor, ...gate ? [v => v.R < RG + 3 ? Math.max(v.R - RG, (v.q - 1.02) * 5) : FAR] : []],
    feats: [
      { d: g.screen, mat: 'glass', sink: .08, rim: [.24, 'trim', .8] }, { d: g.back, mat: 'glass', sink: .08, rim: [.22, 'trim', .8] },
      { d: g.frontGlass, mat: 'glass', sink: .08, rim: [.2, 'trim', .8] }, { d: g.rearGlass, mat: 'glass', sink: .08, rim: [.2, 'trim', .8] },
      ...gate ? [{ d: g.quarter, mat: 'glass', sink: .08, rim: [.2, 'trim', .8] }] : [],
      { d: g.sail, mat: 'trim', fine: 'mid' }
    ]
  });
  if (o.inside) return K.interior(cab, { hood: 10.6, gauges: 2.45, inboard: .5, sill: 10.8, back: V.back, panelBack: gate ? V.back : -11.4, rearSeat: -8.1, rearTop: 6.2, wells: 4.8, gear: 'floor', console: 1.7, consoleZ: 3.9, mirrorZ: 13.7, visorZ: 14.3, belts: 13.9,
    extra: k => { if (gate) { const xs = Array.from({ length: 5 }, (_, i) => -11.4 + (V.back - .9 + 11.4) * i / 4), w = (x, z) => k.wallY(x, z) - .1, zf = 5.6; k.sheet(k.C, 'carpet', xs.map(x => [-1, 0, 1].map(j => [x, j * Math.min(w(x, zf), 8), zf])), k.Z, { k: 1.1 });   // the load floor, its back edge, a cover over it behind the bench
        k.sheet(k.C, 'cabin_trim', [zf, 10.4].map(z => [-1, 0, 1].map(j => [V.back - .9, j * w(V.back + .4, z) * .92, z])), k.X); if (!V.rails) k.sheet(k.C, 'carpet', [-11.2, (V.back - 11.2) / 2, V.back + .3].map(x => [-1, 0, 1].map(j => [x, j * (cab.sideY(x, 10.9) - .5), 10.6])), k.Z, { k: 1.1 }); return; }
      k.sheet(k.C, 'carpet', [-10.9, -12.2, -13.4].map(x => [-1, 0, 1].map(j => [x, j * 7.3, 10.55])), k.Z, { k: 1.1 }); k.sheet(k.C, 'carpet', [[k.fl, 4.3], [7.5, 4.3], [7.55, 7.3], [10.55, 7.3]].map(([z, w]) => [-1, 0, 1].map(j => [-13.1, j * w, z])), k.X); } });   // (the shelf behind the bench, the boot's wall)
  if (!far) {
    // bars in the grille
    for (const z of close ? [6.95, 7.27, 7.59] : [7.27]) K.bar(body, 'trim', 0, 3.5, z, -.2, .07, { k: 1.4 });
    if (close) { K.bar(body, 'chrome', 0, 5.2, 8.75, .05, [.05, .12], { rear: true }); }
    // the wing's aerial, on the left
  }
  K.mirror({ c: [d1 - .95, 9.0, 11.35], w: 1.0, h: .62, square: .5, legs: far ? [] : [[[d1 - .8, 7.4, 11.0], [d1 - .75, 8.3, 11.15]]], thick: [.3, .35], mat: 'trim' });
  K.plate(body.plan(1, 7.5)[0] + (far ? -.12 : -.02), -2.6, 2.6, 7.15, 8.25);
  { const x = -20.7; K.tube(B, 'rail', [[x + 2.4, 5.6, 2.3], [x - .1, 5.6, 2.25]], .36, LV.rings, false); K.disc(B, 'lens_dark', [x + (far ? -.1 : .3), 5.6, 2.25], [-1, 0, 0], .31, LV.rings, .4); }
  K.wells(4.6);
  const face = K.coverFace({ prof: [[-.1, .99, 'hub', .95, 'keep'], [.02, .93, 'hub', 1], [-.06, .86, 'hub', .95], [-.02, .5, 'hub', 1], [.06, .3, 'hub', 1.05], [.1, .24, 'hub', 1.05], [.1, 0, null]], holes: { n: 8, r0: .52, r1: .8, a: [.09, .13], cut: .25 } });
  const wheels = K.wheelsOf({ widths: [1.75, 1.75], tuck: .22, rim: .66, face }), parts = far ? [B, ...wheels] : [B, D, ...wheels];
  K.shade('compact' + (o.body || ''), parts, 10.5, () => compact({ ...o, level: 'close' }), .3);
  if (!far) {
    K.tube(B, 'chrome', [[13.2, -7.5, 9.7], [12.7, -7.55, 15.6]], .05, 4);
  }
  if (!far) {   // small things, after the shade: they would smear it over the paint
    K.handle(body, d0 + .75, 8.75, { door: true }); K.handle(body, rear0 + .95, 8.75);
  }
  if (!far && gate) { const at = (y, z, o = .1) => [-cab.P.xr(z) + .035 * y * y - o, y, z]; B.beam('trim', at(-.2, 11.6, .16), at(4.4, 12.2), .13, .1); K.tube(B, 'trim', [at(-.2, 11.5, -.1), at(-.2, 11.5, .28)], .28, 8); }   // the back glass's wiper
  if (V.rails && !far) for (const s of [-1, 1]) { const y = x => s * (cab.sideY(x, 14.4) - 1.05), z = x => cab.roofZ(x, y(x));
    const xs = Array.from({ length: close ? 9 : 4 }, (_, i, n = close ? 8 : 3) => -16.4 + 14.4 * i / n); K.tube(B, 'trim', xs.map((x, i) => [x, y(x), z(x) + (i && i < xs.length - 1 ? .42 : .08)]), .13, close ? 6 : 4); }
  if (!far) for (const y0 of [-6.2, -.4]) { const y1 = y0 + 5.4, at = (y, z) => [cab.P.xf(z) - .035 * y * y + .12, y, z]; B.beam('trim', at(y0, 10.7), at(y1, 11.15), .12, .1); }
  return parts;
}

// ------------------------------------------------------------------ the pickup
const PICK = levels({ body: [.95, 0, 3, 6], wall: [0, .05, .1, .22, .34, .44, .54, .64, .74, .84, .93, 1], cab: [.75, 10, 4, 6] });
export function pickup(o) {
  const { Part, norm, profile: P, level } = o, [d0, d1] = o.door, bx0 = -24.6, bw = 8.25, FL = 7.5,   // the bed: its back end, half width and floor
    regular = o.body === 'regular', canopy = o.body === 'canopy', cr = regular ? -3.15 : -5.35, bx1 = regular ? -4.1 : -6.3;   // (v24.8) where the cab ends, 0.22 m further forward on the regular cab, and the bed with it
  const deckH = curve([[-26, 11.5], [-5, 11.5], [9.5, 11.75], [15, 11.7], [21, 11.4], [24, 11.0], [26, 10.4]]);
  const sideW = curve([[2, .9], [3, .955], [4.5, .985], [7, 1], [9.2, 1], [9.8, .985], [11.6, .955]]);
  const { LV, R, AX, AR, HW, archD, body, close, far, arch } = begin(o, PICK, ({ HW, archD }) => ({
    zref: 7, xm: 0, nf: 8, nr: 14, spine: [-19, 17],
    xf: curve([[2.4, 24.2], [3.3, 25.9], [3.7, 26.45], [5.7, 26.45], [6.05, 26.2], [6.25, 25.2], [6.6, 25.05], [10.4, 24.75], [11.2, 24.2], [12, 23]]),
    xr: curve([[2.6, 24.4], [3.4, 26.1], [3.8, 26.4], [5.6, 26.4], [5.9, 26.2], [6.1, 25.5], [6.5, 25.4], [11.6, 25.3]]),
    w: (x, z) => HW * .985 * sideW(z) * (1 - .03 * ss(20, 26, x)), zb: curve([[-26, 3.2], [-21, 2.7], [-10, 2.4], [10, 2.4], [21, 2.6], [26, 2.9]]),
    g: (x, y) => deckH(x) - .25 * (Math.abs(y) / HW) ** 4 * ss(4, 8, x) + .22 * ss(6.2, 5.2, Math.abs(y)) * ss(9, 12, x) * ss(24.5, 21, x), r: x => .55 + .35 * ss(6, 12, x),
    push: (p, u, q) => q > 1.2 ? null : [0, (.22 * Math.exp(-Math.max(0, archD(p[0], p[2])) / .35) - .13 * bump(p[2], 8.4, .5) * ss(23, 19, Math.abs(p[0]))) * ss(.55, .8, p[1] / HW), 0]   // the arches' lips, and a pressed line along the side
  }), .7);
  const B = new Part('body'), D = new Part('door_driver', [d1, -body.sideY(d1, 7), 0]);
  const K = fittings({ Part, norm, LV, level, B, D, body, AX, R, AR, HW, inside: o.inside });
  // ---- the cab
  const cab = new Shell({
    zref: 14, xm: 1.5, nf: z => 4 + 1.4 * ss(12, 17, z), nr: 9, cols: LV.cab[0], rows: LV.cab[1], round: LV.cab[2], deck: LV.cab[3], snap: LV.snap * .6, spine: [regular ? -.3 : -2.4, .2],
    xf: curve([[10.5, 11.2], [11.6, 9.7], [13, 7.75], [15, 5.35], [17, 3.3], [18.6, 1.9]]), xr: curve(regular ? [[10.5, 3.2], [11.6, 3.2], [15, 3.08], [17.2, 2.92], [18.6, 2.7]] : [[10.5, 5.35], [11.6, 5.3], [15, 5.0], [17.2, 4.7], [18.6, 4.4]]),
    w: (x, z) => (9.0 - .17 * (z - 11.6) - .014 * (z - 11.6) ** 2) * (1 - .035 * ss(3, 10, x)), zb: () => 10.7,
    g: curve([[-5, 18.0], [-2.4, 18.42], [0, 18.42], [3, 18]]), top: curve([[-6, 17.45], [-3, 17.55], [1, 17.55], [5, 17.35]]), crown: 2.6, edge: .5
  });
  const A0 = reach(cab, .85, 14), A1 = reach(cab, .955, 14), R0 = reach(cab, .8, 14, true), up = (v, q) => (v.q - q) * 6.8, sill = v => 12.2 - v.z;
  cab.P.at = [A0, A1, cab.len - R0];
  const g = {
    screen: v => v.A < A1 + 2 && v.q < 1.2 ? inter(.35, v.A - A0, 11.95 - v.z, up(v, .95)) : FAR,
    back: v => v.R < R0 + 2 && v.q < 1.2 ? inter(.4, v.R - R0, 12.6 - v.z, up(v, .9)) : FAR,
    side: v => v.y > 4 && v.q < 1.2 ? inter(.3, A1 + .4 - v.A, sill(v), up(v, .915), d0 + .6 - v.x, v.x - (d1 - .6)) : FAR,
    quarter: v => !regular && v.y > 4 && v.q < 1.2 ? inter(.35, sill(v), up(v, .915), v.x - (d0 - .75), -4.35 - v.x) : FAR,
    door: v => v.y > 4 && v.q < 1.2 && v.z > 11.2 ? Math.max(d0 + .06 - v.x, v.x - (d1 - .06), A1 - .15 - v.A, up(v, .965)) : FAR
  };
  // ---- the body: wings, doors, bed sides
  const fPoly = poly([[d0 + .06, 3.2], [d1 - .06, 3.2], [d1 - .06, 16], [d0 + .06, 16]], .35), fDoor = v => v.y > HW * .6 && v.q <= 1.36 && v.x > d0 - 4 && v.x < d1 + 4 ? fPoly(v.x, v.q > 1.05 ? 9 : v.z) : FAR;
  const gapX = regular ? -3.55 : -5.75, bed = v => v.q < 1.05 || v.x > -2 ? FAR : inter(.2, v.y - bw, v.x - bx1, bx0 - v.x);
  const front = v => v.q < 1 && v.x > 14;
  const ends = v => v.q < 1 && Math.abs(v.x) > 20 ? v.z : FAR * 3, along = v => v.y > 5 && v.q < 1 && Math.abs(v.x) < 16 ? v.z : FAR * 3;
  K.skin(body, {
    lines: [[ends, [5.75, 6.3, 6.55]], [along, [5.45, 6.05]], [along, [7.8, 8.4, 9.0], 'close'], [v => v.x < 0 && v.x > -10 && v.y > 5 ? v.x - gapX : FAR, [-.16, .16]]],
    omit: [arch, bed, v => v.q < 1.25 || v.x > 11 || v.x < cr - .25 ? FAR : Math.max(v.y - (cab.sideY(clamp(v.x, cr + .35, 9.4), 11.4) - .3), v.x - 9.2, cr + .35 - v.x)],
    door: fDoor, span: [d0, d1],
    seams: [fDoor, v => v.q > .9 && v.x > 6 ? inter(.8, v.y - 7.7, v.x - (23.4 - .008 * v.y * v.y), 9.2 - v.x) : FAR,
      v => v.x < -20 && v.R < 14 ? Math.max(v.R - 7.55, 6.75 - v.z, v.q > 1.05 ? 1 : -9) : FAR],                                          // the tailgate
    feats: [
      { d: v => v.x < 0 && v.x > -9 && v.y > 5 ? Math.abs(v.x - gapX) - .16 : FAR, mat: 'lens_dark', sink: .5, wall: ['trim', .6], fine: 'mid' },   // between the cab and the bed
      { d: v => v.q < .9 ? v.z - 3.15 : FAR, mat: 'trim', k: .9 },
      { d: onFront(0, 5.9, 4.0, 5.0, .2), mat: 'lens_dark', sink: .25, wall: ['trim', .9], fine: 'close' },                               // the plate's place in the bumper
      { d: v => front(v) ? Math.max(v.z - 6.12, v.x > 21.6 ? -1 : 1) : v.q < 1 && v.x < -22.6 ? v.z - 5.98 : FAR, mat: 'chrome' },             // the bumpers
      { d: onFront(6.35, 9.25, 8.0, 10.05, .22), mat: 'lamp_head', sink: .2, wall: ['lamp_house', .6] },
      { d: onFront(6.1, 9.5, 7.8, 10.25, .25), mat: 'lamp_house', k: .9, sink: .32, wall: ['chrome', .7], rim: [.16, 'chrome'] },
      { d: onFront(6.1, 9.5, 6.75, 7.5, .15), mat: 'lamp_amber', k: .85, rim: [.12, 'chrome'] },
      { d: onFront(9.95, 11.9, 6.75, 10.2, .2), mat: 'lamp_amber', k: .85, rim: [.12, 'chrome'], fine: 'mid' },
      { d: onFront(0, 5.7, 6.75, 10.25, .25), mat: 'lens_dark', sink: .7, wall: ['trim', .8], rim: [.22, 'chrome'] },
      { d: onRear(7.95, 11.6, 6.9, 10.5, .3), mat: 'lamp_tail', rim: [.12, 'lens_dark'] },
      { d: v => v.y > 5 && v.q < 1 && Math.abs(v.x) < 16 ? Math.max(Math.abs(v.z - 5.75) - .3, .35 - archD(v.x, v.z), Math.abs(v.x - gapX) < .3 ? .3 - Math.abs(v.x - gapX) : -1) : FAR, mat: 'bumper', sink: -.1, wall: ['bumper', .8], fine: 'mid' },   // the rubbing strip
      { d: onRear(0, 1.7, 8.9, 9.9, .3), mat: 'lens_dark', sink: .15, wall: ['trim', .8], fine: 'close' },
      { d: onSide(box(-22.6, -20.9, 8.75, 10.35), .3), side: 'l', mat: 'paint', rim: [.09, 'shade', .2], fine: 'close' }
    ]
  });
  K.skin(cab, {
    line: { z: 0 }, door: g.door, back: 0, span: [d0, d1], seams: [g.door],
    feats: [
      { d: g.screen, mat: 'glass', sink: .08, rim: [.26, 'trim', .8] }, { d: g.back, mat: 'glass', sink: .08, rim: [.24, 'trim', .8] },
      { d: g.side, mat: 'glass', sink: .08, rim: [.22, 'trim', .8] }, { d: g.quarter, mat: 'glass', sink: .08, rim: [.22, 'trim', .8] }
    ]
  });
  if (o.inside) return K.interior(cab, { hood: 11.75, reach: 1.35, back: regular ? -2.6 : -4.7, gear: 'column', seatW: 5.8, mirrorZ: 16.6, visorZ: 17.75, belts: 16.6, wells: 5.4,
    extra: k => { k.sheet(k.C, 'carpet', [[k.fl, 8.8], [8, 8.8], [10.8, 8.4], [12.5, 8.2]].map(([z, w]) => [-1, 0, 1].map(j => [regular ? -2.65 : -4.75, j * w, z])), k.X, { k: 1.2 });
      const c = k.c, z = c.seatZ + .1; k.pad(k.C, 'cloth', [c.hipX + .1, 0, z - .2], k.Y, k.X, k.Z, 3.2, 5, 1.5, { r: .5, e: .3, puff: .1, k: .95 }); k.pad(k.C, 'cloth', [c.hipX - 3, 0, z + 3.6], k.Y, k.Z, k.X, 3.2, 6, 1.4, { r: .6, e: .4, puff: .08, k: .95 }); } });   // (the bench's middle)
  // ---- the bed: walls and a floor in liner, ribs along it, humps over the wheels
  if (!canopy) {
    const tile = 12, top = 11.3, liner = (pts, n, uv, k = 1) => B.poly('liner', pts, n, k, pts.map(uv)), nx = far ? 2 : 6;
    for (let i = 0; i < nx; i++) { const a = bx0 + (bx1 - bx0) * i / nx, b = bx0 + (bx1 - bx0) * (i + 1) / nx;
      liner([[a, -bw, FL], [b, -bw, FL], [b, bw, FL], [a, bw, FL]], [0, 0, 1], q => [q[1] / tile, q[0] / tile]);
      for (const s of [-1, 1]) liner([[a, s * bw, top], [b, s * bw, top], [b, s * bw, FL], [a, s * bw, FL]], [0, -s, 0], q => [q[0] / tile, (top - q[2]) / tile]); }
    for (const [x, d] of [[bx0, 1], [bx1, -1]]) liner([[x, -bw, top], [x, bw, top], [x, bw, FL], [x, -bw, FL]], [d, 0, 0], q => [q[1] / tile, (top - q[2]) / tile]);
    if (!far) for (const s of [-1, 1]) { const n = close ? 12 : 6, y1 = s * (bw - 2.6), y0 = s * bw, r = AR + .5, arc = []; for (let i = 0; i <= n; i++) { const t = Math.asin((FL - R) / r), a = t + (Math.PI - 2 * t) * i / n; arc.push([AX[0] + Math.cos(a) * r, Math.min(9.3, R + Math.sin(a) * r), a]); }
      for (let i = 0; i < n; i++) { const p = arc[i], q = arc[i + 1], N = e => [Math.cos(e[2]), 0, Math.sin(e[2])]; liner([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [N(p), N(q), N(q), N(p)], c => [c[1] / tile, (c[0] - AX[0]) / tile]); }
      liner(arc.map(p => [p[0], y1, p[1]]), [0, -s, 0], c => [(c[0] - AX[0]) / tile, c[2] / tile]); }
    // the rails' caps
    if (close) for (const s of [-1, 1]) K.tube(B, 'trim', [[bx0 + .5, s * (bw + .32), 11.5], [bx1 + .1, s * (bw + .32), 11.5]], [.34, .09], 6, true);
  }
  if (canopy) {   // a cap over the bed, in the body's colour: windows along its sides, a glass hatch at the back, dark inside
    const c = new Shell({ zref: 14, xm: -15.6, nf: 11, nr: 11, cols: 1.05, rows: 9, round: 4, deck: 5, snap: LV.snap * .6, spine: [-20.5, -10.5], xf: curve([[11.45, -6.0], [17.2, -6.3]]), xr: curve([[11.45, 25.5], [13, 25.2], [17.2, 23.6]]), polar: true,
      w: (x, z) => 9.35 - .13 * (z - 11.45) - .012 * (z - 11.45) ** 2, zb: () => 11.45, g: curve([[-25, 17.9], [-20, 18.35], [-8, 18.35], [-6, 18.2]]), top: curve([[-25, 17.15], [-20, 17.4], [-6, 17.4]]), crown: 2.5, edge: .6 });
    const wall = v => v.y > 5 && v.q < 1.1, pane = (a, b) => ({ d: v => wall(v) ? inter(.5, a - v.x, v.x - b, 12.75 - v.z, v.z - 16.35) : FAR, mat: 'glass', sink: .08, ...rim }), rim = far ? {} : { rim: [.24, 'trim', .8] }, thin = far ? { ...LV.thin, bend: 1.1 } : { ...LV.thin, eps: LV.thin.eps * 2.4, bend: LV.thin.bend * 1.9, reach: 40 };
    fittings({ Part, norm, LV: close ? LV : { ...LV, thin }, level, B, D: null, body: c, AX, R, AR, HW }).skin(c, { feats: [pane(-15.3, -7.3), pane(-23.3, -16.1), { d: onRear(0, 7.5, 12.35, 16.3, .5), mat: 'glass', sink: .08, ...rim }, { d: v => v.q < 1 ? v.z - 11.75 : FAR, mat: 'trim', fine: 'mid' }] });
    for (const s of [-1, 1]) B.poly('chassis', [[-23.6, s * 8.6, 11.3], [-6.7, s * 8.6, 11.3], [-6.9, s * 7.9, 17.2], [-22.9, s * 7.9, 17.2]], [0, -s, 0]);
    B.poly('chassis', [[-6.7, -8.6, 11.3], [-6.7, 8.6, 11.3], [-6.9, 7.9, 17.2], [-6.9, -7.9, 17.2]], [-1, 0, 0]); B.poly('chassis', [[-22.9, -7.9, 17.2], [-6.9, -7.9, 17.2], [-6.9, 7.9, 17.2], [-22.9, 7.9, 17.2]], [0, 0, -1]); B.poly('chassis', [[-24.6, -8.6, 11.4], [-6.3, -8.6, 11.4], [-6.3, 8.6, 11.4], [-24.6, 8.6, 11.4]], [0, 0, 1]);   // (so the bed itself is left out)
    if (!far) B.box('trim', -25.55, 0, .3, 1.8, 11.95, 12.4);
  }
  if (!far) {
    for (const z of close ? [7.45, 8.15, 8.85, 9.55] : [7.8, 9.2]) K.bar(body, 'chrome', 0, 5.6, z, -.3, [.06, .12]);
    if (close) for (const A of [1.9, 3.8]) K.bar(body, 'trim', A, A, 6.8, -.42, .1, { z1: 10.2, n: 1 });
    K.tube(B, 'rail', [[-23.2, 6.2, 2.9], [-26.1, 6.2, 2.85]], .42, LV.rings, false); K.disc(B, 'lens_dark', [-25.8, 6.2, 2.85], [-1, 0, 0], .37, LV.rings, .4);
  }
  K.mirror({ c: [d1 - 1.3, 10.6, 13.0], w: 1.15, h: .95, square: .35, legs: far ? [] : [[[d1 - 1.1, 8.6, 12.4], [d1 - 1.1, 9.8, 12.7]], [[d1 - 1.1, 8.5, 13.2], [d1 - 1.1, 9.8, 13.2]]], thick: [.14, .16], mat: 'trim' });
  K.plate(body.plan(1, 4.7)[0] - (far ? .5 : .06), -2.6, 2.6, 4.15, 5.3);
  K.wells(5.2);
  const face = K.coverFace({ prof: [[-.08, .99, 'hub', .95, 'keep'], [.02, .94, 'hub', 1], [-.35, .88, 'hub', .8], [-.55, .66, 'hub', .85], [-.3, .42, 'hub', 1], [-.28, .3, 'chrome', 1], [.35, .27, 'chrome', 1], [.42, .2, 'chrome', 1], [.42, 0, null]], holes: { n: 6, r0: .52, r1: .82, a: [.2, .26], cut: .3 }, nuts: [5, .36, .13, 'chrome'] });
  const wheels = K.wheelsOf({ widths: [2.3, 2.3], tuck: .3, rim: .62, face }), parts = far ? [B, ...wheels] : [B, D, ...wheels];
  K.shade('pickup' + (o.body || ''), parts, 11.7, () => pickup({ ...o, level: 'close' }), .3);
  if (!far) {
    K.tube(B, 'chrome', [[10.8, 8.0, 11.9], [10.1, 8.05, 18.8]], .05, 4);
  }
  if (!far) {   // small things, after the shade: they would smear it over the paint
    K.handle(body, d0 + .8, 9.75, { door: true, len: 2.2, mat: 'chrome' });
  }
  if (!far) for (const y0 of [-7, -.6]) { const y1 = y0 + 6, at = (y, z) => [cab.P.xf(z) - .02 * y * y + .1, y, z]; B.beam('trim', at(y0, 12.0), at(y1, 12.45), .13, .1); }
  return parts;
}

// ------------------------------------------------------------------ the van
// One shell from the bumper to the roof: the outline draws back with height over the short bonnet and up the windscreen,
// so the sides run unbroken from sill to gutter.
const PANEL = levels({ body: [1.05, 0, 4, 6], wall: [0, .04, .08, .14, .2, .26, .32, .39, .425, .45, .475, .5, .525, .55, .585, .64, .71, .78, .85, .92, 1] });
export function van(o) {
  const { Part, norm, profile: P, level } = o, [d0, d1] = o.door, windows = o.body === 'window', PRESS = windows ? [] : [onSide(box(-24.3, -12.6, 14.7, 21.7), 1), onSide(box(-10, d0 - 1.6, 14.7, 21.7), 1)];   // the panels pressed into the sides; (v24.8) the window van has glass there
  const sideW = curve([[2, .92], [3, .965], [5, .99], [8, 1], [13, 1], [14, .992], [18, .965], [23.4, .915]]);
  const { LV, R, AX, AR, HW, archD, body, close, far, arch } = begin(o, PANEL, ({ HW, archD }) => ({
    zref: 9, xm: 3, nf: z => 6.5 - 1.7 * ss(12, 15, z), nr: 11, spine: [-23, 4.5],
    xf: curve([[2.4, 25.4], [3.3, 26.9], [3.7, 27.35], [6.0, 27.4], [6.35, 27.1], [6.6, 26.3], [7, 26.2], [10.8, 26.0], [11.7, 25.4], [12.4, 24.1], [13, 22.1], [13.7, 19.4], [14.3, 17.5], [15, 16.6], [17, 15.0], [20, 12.65], [23.4, 10.1]]),
    xr: curve([[2.6, 25.6], [3.5, 27.0], [3.9, 27.3], [5.8, 27.3], [6.1, 27.0], [6.4, 26.4], [14, 26.3], [23.4, 25.7]]),
    w: (x, z) => HW * .985 * sideW(z) * (1 - .03 * ss(18, 27, x) - .012 * ss(-20, -27, x)), zb: curve([[-27, 3.2], [-22, 2.6], [-10, 2.3], [10, 2.3], [22, 2.5], [27, 2.9]]),
    g: curve([[-27, 24.7], [-23, 25.3], [-8, 25.5], [4.5, 25.2], [10, 24.2]]), top: curve([[-27, 23.3], [-20, 23.55], [0, 23.55], [10, 23.35]]), crown: 2.4, edge: .7,
    push: (p, u, q) => q > 1.2 ? null : [0, (.2 * Math.exp(-Math.max(0, archD(p[0], p[2])) / .4) - .18 * ss(0, .6, -Math.min(...PRESS.map(d => d({ x: p[0], y: p[1], z: p[2], q })))) - (.13 * bump(p[2], 9.6, .5) + .13 * bump(p[2], 13.4, .5) * ss(17, 13, p[0])) * ss(22.5, 19, Math.abs(p[0]))) * ss(.55, .8, p[1] / HW), 0]
  }), .55);
  const B = new Part('body'), D = new Part('door_driver', [d1, -body.sideY(d1, 8), 0]);
  const K = fittings({ Part, norm, LV, level, B, D, body, AX, R, AR, HW, inside: o.inside });
  const A0 = reach(body, .83, 18.5), A1 = reach(body, .945, 18.5); body.P.at = [A0, A1];
  const up = (v, z) => v.z - z, FAR2 = v => v.q > 1.15;
  const doorD = v => v.y < HW * .6 || FAR2(v) ? FAR : inter(.35, d0 + .06 - v.x, v.x - (d1 - .06), 3.0 - v.z, up(v, 22.9), v.z > 14.6 ? A1 - .15 - v.A : -9);
  const slider = v => v.y < HW * .6 || FAR2(v) ? FAR : inter(.3, v.x - (d0 - .5), -11.2 - v.x, 3.0 - v.z, up(v, 22.6), v.z < 9 ? .5 - archD(v.x, v.z) : -9);
  const front = v => v.q < .3 && v.x > 14, ends = v => v.q < .4 && Math.abs(v.x) > 20 ? v.z : FAR * 3, along = v => v.y > 5 && v.q < .4 && Math.abs(v.x) < 16 ? v.z : FAR * 3;
  K.skin(body, {
    lines: [[ends, [6.05, 6.62]], [along, [6.7, 7.3]], [v => v.y > 5 && v.q < .7 ? v.z : FAR * 3, [9.1, 9.6, 10.1, 12.9, 13.4, 13.9], 'close'], ...PRESS.map(d => [d, [0, -.3, -.6], 'close'])],
    line: { z: 14.6 }, omit: [arch], door: doorD, span: [d0, d1],
    seams: [doorD,
      v => v.R < 14 && v.q < 1.1 ? (v.z > 6.7 ? v.R : FAR) : FAR,                                                                    // where the rear doors meet
      v => v.R < 16 && v.q < 1.1 ? Math.max(v.R - 9.3, 6.75 - v.z, up(v, 22.7)) : FAR,
      v => v.x > 15 && v.z > 10 && v.z < 16 ? inter(.7, v.y - 8.7, 11.05 - v.z, v.z - 14.55) : FAR],                                     // the bonnet
    feats: [
      ...windows ? [[-24.3, -18.5], [-17.7, -12.1], [-10.3, d0 - 1.4]].map(([a, b]) => ({ d: onSide(box(a, b, 14.95, 21.75), .7), mat: 'glass', sink: .1, rim: [.26, 'trim', .8] })) : [],
      { d: v => slider(v), side: 'r', mat: 'paint', rim: [.1, 'shade', .16], fine: 'mid' },                                          // the sliding door, on the kerb side
      { d: v => v.q < .3 ? v.z - 3.0 : FAR, mat: 'trim', k: .9 },
      { d: v => front(v) ? Math.max(v.z - 6.42, v.x > 22 ? -1 : 1) : v.q < .3 && v.x < -23.2 ? v.z - 6.2 : FAR, mat: 'bumper' },
      { d: onFront(6.85, 9.45, 7.75, 10.05, .22), mat: 'lamp_head', sink: .2, wall: ['lamp_house', .6] },
      { d: onFront(6.6, 9.7, 7.55, 10.25, .25), mat: 'lamp_house', k: .9, sink: .32, wall: ['trim', .7], rim: [.14, 'trim'] },
      { d: onFront(10.1, 12.2, 7.55, 10.2, .2), mat: 'lamp_amber', k: .85, rim: [.12, 'trim'] },
      { d: onFront(0, 6.2, 7.3, 10.4, .3), mat: 'lens_dark', sink: .6, wall: ['trim', .8], rim: [.2, 'bumper'] },
      { d: onRear(9.75, 12.6, 7.6, 12.6, .25), mat: 'lamp_tail', rim: [.12, 'lens_dark'] },
      { d: v => v.A < A1 + 2 && !FAR2(v) ? inter(.5, v.A - A0, 14.95 - v.z, up(v, 22.75)) : FAR, mat: 'glass', sink: .1, rim: [.3, 'trim', .8] },
      { d: v => v.y > 5 && !FAR2(v) ? inter(.35, A1 + .45 - v.A, 14.75 + .0 * v.x - v.z, up(v, 21.9), d0 + .75 - v.x, v.x - (d1 - .7)) : FAR, mat: 'glass', sink: .1, rim: [.24, 'trim', .8] },
      { d: onRear(1.15, 7.7, 15.4, 21.4, .7), mat: 'glass', sink: .1, rim: [.26, 'trim', .8] },
      { d: v => v.y > 5 && v.q < .4 && Math.abs(v.x) < 16 ? Math.max(Math.abs(v.z - 7.0) - .3, .35 - archD(v.x, v.z)) : FAR, mat: 'bumper', sink: -.1, wall: ['bumper', .8], fine: 'mid' },
      { d: onSide(box(-21.6, -19.9, 9.9, 11.5), .3), side: 'l', mat: 'paint', rim: [.09, 'shade', .2], fine: 'close' }
    ]
  });
  if (o.inside) return K.interior(body, { hood: 14.75, lip: .22, wells: 5.6, back: windows ? -25.3 : -1.3, gear: 'column', mirrorZ: 21.8, visorZ: 23.6, belts: 21.9, sill: 14.6, hump: 1.3, toe: 2.4,
    extra: k => { if (windows) {   // three rows of seats, a gangway on the kerb side
        for (const [x, y, w] of [[-6.6, -1.7, 11.6], [-14.2, -1.7, 11.6], [-21.6, 0, 15.4]]) { const n = k.fine ? w > 12 ? 3 : 2 : 1, t = w / n, z = k.fl + 4.1, ub = k.norm([-.16, 0, 1]), nb = k.norm([1, 0, .16]);
          for (let i = 0; i < n; i++) { const yy = y - w / 2 + t * (i + .5); k.pad(k.C, 'cloth', [x, yy, z], k.Y, k.X, k.Z, t - .12, 4.4, 1.4, { r: .6, e: .35, puff: .1, k: 1.1 }); k.pad(k.C, 'cloth', [x - 2.6, yy, z + 3.6], k.Y, ub, nb, t - .12, 6.8, 1.1, { r: .7, e: .35, puff: .08, k: 1.1 }); }
          if (k.fine) for (const s of [-1, 1]) k.box(k.C, 'trim', x - 1.8, x + 1.8, y + s * w * .36 - .25, y + s * w * .36 + .25, k.fl, z - .6, .8); }
        k.pad(k.C, 'cabin_trim', [k.xf - 1.2, 0, k.fl + 1.7], k.Y, k.X, k.Z, 4.2, 6.4, 3.4, { r: .9, e: .7, puff: .15, k: .9 }); return; }
      const { C, sheet, box, wallY, Z } = k, w = x => wallY(x, 9), xs = Array.from({ length: k.fine ? 9 : 4 }, (_, i, n = k.fine ? 8 : 3) => -1.4 - 24.2 * i / n);
      sheet(C, 'cabin_steel', xs.map(x => [-1, 0, 1].map(j => [x, j * (k.arch(x) ? k.yw : w(x)), 5])), Z, { k: .8 }); k.side(s => sheet(C, 'cabin_steel', xs.map(x => [5, 9, 14.7].map(z => [x, s * wallY(x, z), Math.max(z, k.arch(x) + .1)])), [0, -s, 0], { k: .9 }));   // the load floor and its sides
      sheet(C, 'cabin_trim', [k.fl - 2, 14.6].map(z => [-1, 0, 1].map(j => [-1.3, j * w(-1.3), z])), k.X, { k: .9 }); sheet(C, 'cabin_steel', [5, 14.6].map(z => [-1, 0, 1].map(j => [-1.42, j * w(-1.3), z])), [-1, 0, 0]);   // a bulkhead, a grille above it
      const top = 23.6; box(C, 'cabin_steel', -1.5, -1.2, -9.3, 9.3, 14.5, 14.9); if (k.fine) for (let y = -8.4; y <= 8.5; y += 1.4) C.beam('cabin_steel', [-1.35, y, 14.8], [-1.35, y, top], .16, .16); if (k.fine) for (const z of [16.7, 18.6, 20.5, 22.3]) C.beam('cabin_steel', [-1.35, -9, z], [-1.35, 9, z], .14, .14);
      k.pad(C, 'cabin_trim', [k.xf - 1.2, 0, k.fl + 1.7], k.Y, k.X, Z, 4.2, 6.4, 3.4, { r: .9, e: .7, puff: .15, k: .9 }); } });   // the engine's cover, between the seats
  if (!far) {
    for (const z of close ? [7.85, 8.45, 9.05, 9.65] : [8.4, 9.4]) K.bar(body, 'bumper', 0, 6.1, z, -.22, [.1, .13], { k: 1.3 });
    K.tube(B, 'rail', [[-23.6, 7, 2.7], [-26.7, 7, 2.65]], .42, LV.rings, false); K.disc(B, 'lens_dark', [-26.4, 7, 2.65], [-1, 0, 0], .37, LV.rings, .4);
  }
  K.mirror({ c: [d1 - .78, 11.4, 16.6], w: 1.1, h: 1.55, square: .35, legs: far ? [] : [[[d1 - .6, 9.4, 15.6], [d1 - .5, 10.7, 15.8]], [[d1 - .7, 9.3, 17.4], [d1 - .5, 10.7, 17.4]]], thick: [.13, .15], mat: 'trim' });
  K.plate(body.plan(1, 9)[0] - (far ? .25 : .06), -7.4, -2.2, 8.2, 9.4);
  K.wells(5.4);
  // a painted steel wheel with round holes and a small bright cap
  const face = K.coverFace({ prof: [[-.08, .99, 'hub', .5, 'keep'], [0, .94, 'hub', .55], [-.6, .86, 'hub', .4], [-.8, .7, 'hub', .5], [-.35, .46, 'hub', .55], [-.3, .4, 'chrome', 1], [.15, .36, 'chrome', 1], [.3, .24, 'chrome', 1], [.34, 0, null]], holes: { n: 8, r0: .58, r1: .76, a: [.13, .1], cut: .35 } });
  const wheels = K.wheelsOf({ widths: [2.1, 2.1], tuck: .3, rim: .62, face }), parts = far ? [B, ...wheels] : [B, D, ...wheels];
  if (o.body === 'rack') {   // a rack over the roof on feet in the gutters, and a ladder tied to it
    const zr = 27.1, y = 8.9, t = LV.tube, foot = (x, s) => [x, s * (body.sideY(x, 23.5) + .05), body.P.top(x) + .05], bars = far ? [2.5, -22.5] : [2.5, -5.8, -14.1, -22.5];
    for (const x of bars) { K.tube(B, 'bumper', far ? [foot(x, -1), [x, -y, zr], [x, y, zr], foot(x, 1)] : [foot(x, -1), [x, -y - .25, zr - .5], [x, -y + .4, zr], [x, y - .4, zr], [x, y + .25, zr - .5], foot(x, 1)], .28, t, false); }
    for (const s of [-1, 1]) K.tube(B, 'bumper', [[3.6, s * y, zr + .35], [-23.8, s * y, zr + .35]], .24, t);
    const y0 = -6.6, y1 = -2.6, z = zr + .8; for (const yy of [y0, y1]) B.beam('rail', [5.6, yy, z], [-25, yy, z], .28, .8);
    if (!far) for (let i = 0, n = close ? 20 : 12; i < n; i++) { const x = 4.6 - 28.6 * i / (n - 1); K.tube(B, 'rail', [[x, y0, z], [x, y1, z]], .16, close ? 6 : 3, false); }
    if (!far) for (const x of [2.5, -14.1]) B.beam('belt', [x + .8, y0 - .3, z + .45], [x + .8, y1 + .3, z + .45], .4, .06);
  }
  K.shade('van' + (o.body || ''), parts, 14.7, () => van({ ...o, level: 'close' }), .3);
  if (!far) {   // small things, after the shade: they would smear it over the paint
    K.handle(body, d0 + .9, 11.6, { door: true, len: 2.1 });
    // the slider's rail, the rear doors' hinges and handle, the gutters
    if (close) { K.tube(B, 'trim', [[-23.4, body.sideY(-23.4, 13.2) + .05, 13.2], [-11.4, body.sideY(-11.4, 13.2) + .08, 13.2]], [.1, .16], 4);
      for (const s of [-1, 1]) for (const z of [8.6, 14.2, 21]) { const e = body.on(body.len - 9.35, z, .1).p; K.tube(B, 'trim', [[e[0], s * e[1], z - .5], [e[0], s * e[1], z + .5]], .16, 6); }
      B.beam('trim', [-26.55, .7, 12.6], [-26.55, 2.6, 12.6], .35, .4); }
  }
  // the gutters and the wipers, after the shade, which they would smear over the paint
  if (!far) for (const s of [-1, 1]) K.tube(B, 'shade', Array.from({ length: close ? 13 : 5 }, (_, i, n = close ? 12 : 4) => { const x = 8.6 - 34 * i / n; return [x, s * (body.sideY(x, 23.5) + .06), body.P.top(x) + .05]; }), [.14, .1], 4, true, .55);
  if (!far) for (const y0 of [-7.6, -.6]) { const y1 = y0 + 6.6, at = (y, z) => [body.P.xf(z) - .016 * y * y + .05, y, z]; B.beam('trim', at(y0, 15.2), at(y1, 15.8), .14, .1); }
  return parts;
}
