// The everyday vehicles (v24.4), built from shells (shell.mjs) with the shared fittings (fittings.mjs): the compact, a
// 1990s Japanese economy saloon; the pickup, a 1990s American full-size with an extended cab; the van, a 1990s American
// panel van. Original designs: each has its era's proportions and habits of shape, and no real one's outline, face or badge.
// Vehicle frame: x forward, y right, z up, 1 unit = 0.1 m. As with the coupe, one description gives all three levels.
import { Shell, curve, poly, ss, bump, clamp } from './shell.mjs';
import { fittings, FAR } from './fittings.mjs';

// places on a shell, as signed distances (negative inside), only near where they apply. A: the distance round the outline
// from the front's middle, R: from the rear's middle.
// Each knows its corners, so that the skin can be made finer there.
const outline = (pts, r, near, across) => { const f = poly(pts, r), d = v => near(v) ? f(across(v), v.z) : FAR; d.round = r; d.corner = v => near(v) ? Math.min(...pts.map(p => Math.hypot(p[0] - across(v), p[1] - v.z))) : FAR; return d; };
const rect = (a0, a1, z0, z1) => [[a0 || -a1, z0], [a1, z0], [a1, z1], [a0 || -a1, z1]];
const onFront = (a0, a1, z0, z1, r = .3, q = 1.05) => outline(rect(a0, a1, z0, z1), r, v => v.A < a1 + 3 && v.q < q, v => v.A);
const onRear = (a0, a1, z0, z1, r = .3, q = 1.05) => outline(rect(a0, a1, z0, z1), r, v => v.R < a1 + 3 && v.q < q, v => v.R);
const onSide = (pts, r = .3, y = 5, q = 1.05) => { const x0 = Math.min(...pts.map(p => p[0])) - 3, x1 = Math.max(...pts.map(p => p[0])) + 3; return outline(pts, r, v => v.y > y && v.q < q && v.x > x0 && v.x < x1, v => v.x); };
const box = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const inter = (r, ...d) => { const o = Math.hypot(...d.map(v => Math.max(v + r, 0))); return (o > 0 ? o : Math.max(...d) + r) - r; };   // inside all of them, corners rounded by r
// the distance round a shell's outline, from the front or the rear, at which it reaches a share k of the half width at height z
const reach = (S, k, z, rear) => { for (let i = 0; i <= 2000; i++) { const u = i / 4000, [x, y] = S.plan(S.tOf(rear ? 1 - u : u), z); if (y >= k * S.P.w(x, z)) return u * S.len; } return 0; };

// every level is cut from the same fine grid, so that no lamp is lost between its corners, and then thinned: the lesser the
// level, the harder. n: sides of the tyres, rings: of round lamps, tube: of tubes
const levels = grid => ({
  close: { ...grid, n: 32, rings: 14, tube: 6, snap: .3, fine: .48, thin: { eps: .015, bend: .05, reach: 3.2 } },
  mid: { ...grid, n: 16, rings: 7, tube: 4, snap: .3, fine: .8, thin: { eps: .07, bend: .31, reach: 10 } },
  far: { ...grid, n: 10, rings: 5, tube: 3, snap: .3, thin: { eps: .28, bend: .85, reach: 24, needle: 300 } }
});

function begin({ profile: P, L, W, level }, LEVELS, bodyOf, clear) {
  const LV = LEVELS[level], R = P.wheel, AX = P.axles.map(a => a * L), AR = R + clear, HW = W / 2;
  const archD = (x, z) => Math.min(...AX.map(a => Math.hypot(x - a, z - R))) - AR;
  const body = new Shell({ polar: true, cols: LV.body[0], rows: LV.body[1], round: LV.body[2], deck: LV.body[3], snap: LV.snap, ...(LV.wall ? { wall: LV.wall } : {}), ...bodyOf({ HW, AX, R, AR, archD }) });
  return { LV, R, AX, AR, HW, archD, body, close: level === 'close', far: level === 'far', arch: v => v.y > HW * .5 && v.q < 1.05 ? archD(v.x, v.z) : FAR };
}

// ------------------------------------------------------------------ the compact
const SALOON = levels({ body: [.86, 13, 3, 6], cab: [.72, 9, 4, 6] });
export function compact(o) {
  const { Part, norm, profile: P, level } = o, [d0, d1] = o.door;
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
  const K = fittings({ Part, norm, LV, level, B, D, body, AX, R, AR, HW });
  const rear0 = d0 - 8.1;
  // ---- the glasshouse
  const roofH = curve([[-14, 11.5], [-10, 13.8], [-7, 14.85], [-4, 15.28], [-1, 15.4], [1.5, 15.2], [4, 14.6]]);
  const cab = new Shell({
    zref: 12.5, xm: -1.5, nf: z => 3.6 + .9 * ss(11, 14, z), nr: z => 3.8 + .7 * ss(11, 14, z), cols: LV.cab[0], rows: LV.cab[1], round: LV.cab[2], deck: LV.cab[3], snap: LV.snap * .6, spine: [-5.4, .3],
    xf: curve([[9.6, 12.1], [10.6, 10.3], [12, 7.95], [13.4, 5.65], [14.5, 3.9], [15.4, 2.2]]), xr: curve([[9.6, 15.2], [10.9, 13.4], [12.4, 11.45], [13.6, 9.85], [14.5, 8.5], [15.4, 7]]),
    w: (x, z) => (8.05 - .4 * (z - 10.6) - .018 * (z - 10.6) ** 2) * (1 - .05 * ss(-5, -13, x) - .03 * ss(3, 10, x)), zb: () => 9.7,
    g: x => roofH(x), top: curve([[-12, 14.0], [-9, 14.3], [-5, 14.5], [0, 14.52], [4, 14.3], [7, 14.0]]), crown: 2.3, edge: .4
  });
  const A0 = reach(cab, .84, 12.5), A1 = reach(cab, .95, 12.5), R0 = reach(cab, .8, 12.5, true), up = (v, q) => (v.q - q) * 4.6;
  cab.P.at = [A0, A1, cab.len - R0];
  const sill = v => 11.15 + .008 * Math.max(0, -v.x - 4) - v.z, bp = v => v.x - d0;
  const cPil = v => (-10.3 + .8 * (v.z - 11) - v.x) * .78;
  const g = {
    frontGlass: v => v.y > 4 && v.q < 1.2 ? inter(.2, A1 + .35 - v.A, sill(v), up(v, .92), d0 + .55 - v.x, v.x - (d1 - .6)) : FAR,
    rearGlass: v => v.y > 4 && v.q < 1.2 ? inter(.25, sill(v), up(v, .92), bp(v) + .6, cPil(v)) : FAR,
    screen: v => v.A < A1 + 2 && v.q < 1.2 ? inter(.3, v.A - A0, 10.7 - v.z, up(v, .95)) : FAR,
    back: v => v.R < R0 + 2 && v.q < 1.2 ? inter(.5, v.R - R0, 11.2 - v.z, up(v, .93)) : FAR,
    sail: v => v.y > 4 && v.q < 1.2 && v.x > 2 ? inter(.1, d1 - v.x, A1 + .1 - v.A, sill(v), up(v, .92)) : FAR,          // the black triangle at the mirror
    door: v => v.y > 4 && v.q < 1.2 && v.z > 10.2 ? Math.max(d0 + .06 - v.x, v.x - (d1 - .06), A1 - .15 - v.A, up(v, .965)) : FAR,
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
    omit: [arch, v => v.q < 1.25 || v.x > 11 || v.x < -13.2 ? FAR : Math.max(v.y - (cab.sideY(clamp(v.x, -13, 10.4), 10.3) - .3), v.x - 10, -12.6 - v.x)],
    door: fDoor, span: [d0, d1],
    seams: [fDoor, rDoor, bumper,
      v => v.q > .9 && v.x > 6 ? inter(.8, v.y - 6.3, v.x - (18.2 - .022 * v.y * v.y), 9.6 - v.x) : FAR,                      // the bonnet
      v => v.x < -10 && v.R < 40 ? Math.max(v.q < 1.05 ? v.R - 5.2 : v.y - 5.6, v.x + 14, 6.25 - v.z) : FAR],                    // the boot
    feats: [
      { d: v => v.q < .9 ? v.z - (2.5 + .1 * Math.sin(v.x)) : FAR, mat: 'trim', k: .9 },                                         // the sills' black
      { d: onFront(0, 3.6, 6.55, 7.95, .3), mat: 'lens_dark', sink: .5, wall: ['trim', .8], rim: [.17, 'chrome'] },              // grille
      { d: onFront(4.75, 7.2, 6.8, 7.75, .22), mat: 'lamp_head', sink: .16, wall: ['lamp_house', .5] },
      { d: onFront(4.15, 7.7, 6.45, 8.1, .3), mat: 'lamp_house', k: .9, sink: .3, wall: ['lamp_house', .6], rim: [.12, 'trim'] },                    // headlamps
      { d: onFront(7.95, 10.2, 6.45, 8.05, .3), mat: 'lamp_amber', k: .85, rim: [.1, 'trim'] },
      { d: onFront(0, 5.2, 2.3, 3.3, .3), mat: 'lens_dark', sink: .4, wall: ['trim', .7], fine: 'mid' },                         // the air intake
      { d: v => v.q < 1 && Math.abs(v.x) > 14 ? Math.max(Math.abs(v.z - 4.55) - .3, v.x > 0 || v.y > 6 ? .3 - archD(v.x, v.z) : -1) : FAR, mat: 'bumper', sink: -.07, wall: ['bumper', .8] },   // the bumpers' rubbing strip
      { d: strip, mat: 'bumper', sink: -.1, wall: ['bumper', .8], fine: 'mid', over: false },
      { d: onRear(5.6, 7.3, 6.8, 7.65, .15), mat: 'lamp_clear', fine: 'mid' },
      { d: onRear(5.45, 11.2, 6.7, 7.75, .22), mat: 'lamp_tail', rim: [.1, 'lens_dark'] },
      { d: onRear(7.6, 11.2, 7.95, 9.2, .22), mat: 'lamp_tail', rim: [.1, 'lens_dark'] },
      { d: onRear(5.45, 7.4, 7.95, 9.2, .22), mat: 'lamp_amber', rim: [.1, 'lens_dark'] },
      { d: onRear(0, 2.95, 6.95, 8.45, .2), mat: 'trim', sink: .22, wall: ['trim', .8], fine: 'mid' },                           // the plate's recess
      { d: onSide(box(-15.8, -14.3, 7.7, 9.1), .35), side: 'l', mat: 'paint', rim: [.09, 'shade', .2], fine: 'close' }           // the fuel flap
    ]
  });
  K.skin(cab, {
    door: g.door, back: 0, span: [d0, d1], seams: [g.door, g.rdoor],
    feats: [
      { d: g.screen, mat: 'glass', sink: .08, rim: [.24, 'trim', .8] }, { d: g.back, mat: 'glass', sink: .08, rim: [.22, 'trim', .8] },
      { d: g.frontGlass, mat: 'glass', sink: .08, rim: [.2, 'trim', .8] }, { d: g.rearGlass, mat: 'glass', sink: .08, rim: [.2, 'trim', .8] },
      { d: g.sail, mat: 'trim', fine: 'mid' }
    ]
  });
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
  K.shade('compact', parts, 10.5, () => compact({ ...o, level: 'close' }), .3);
  if (!far) {
    K.tube(B, 'chrome', [[13.2, -7.5, 9.7], [12.7, -7.55, 15.6]], .05, 4);
  }
  if (!far) {   // small things, after the shade: they would smear it over the paint
    K.handle(body, d0 + .75, 8.75, { door: true }); K.handle(body, rear0 + .95, 8.75);
  }
  if (!far) for (const y0 of [-6.2, -.4]) { const y1 = y0 + 5.4, at = (y, z) => [cab.P.xf(z) - .035 * y * y + .12, y, z]; B.beam('trim', at(y0, 10.7), at(y1, 11.15), .12, .1); }
  return parts;
}

// ------------------------------------------------------------------ the pickup
const PICK = levels({ body: [.95, 0, 3, 6], wall: [0, .05, .1, .22, .34, .44, .54, .64, .74, .84, .93, 1], cab: [.75, 10, 4, 6] });
export function pickup(o) {
  const { Part, norm, profile: P, level } = o, [d0, d1] = o.door, bx0 = -24.6, bx1 = -6.3, bw = 8.25, FL = 7.5;   // the bed: its ends, half width and floor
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
  const K = fittings({ Part, norm, LV, level, B, D, body, AX, R, AR, HW });
  // ---- the cab
  const cab = new Shell({
    zref: 14, xm: 1.5, nf: z => 4 + 1.4 * ss(12, 17, z), nr: 9, cols: LV.cab[0], rows: LV.cab[1], round: LV.cab[2], deck: LV.cab[3], snap: LV.snap * .6, spine: [-2.4, .2],
    xf: curve([[10.5, 11.2], [11.6, 9.7], [13, 7.75], [15, 5.35], [17, 3.3], [18.6, 1.9]]), xr: curve([[10.5, 5.35], [11.6, 5.3], [15, 5.0], [17.2, 4.7], [18.6, 4.4]]),
    w: (x, z) => (9.0 - .17 * (z - 11.6) - .014 * (z - 11.6) ** 2) * (1 - .035 * ss(3, 10, x)), zb: () => 10.7,
    g: curve([[-5, 18.0], [-2.4, 18.42], [0, 18.42], [3, 18]]), top: curve([[-6, 17.45], [-3, 17.55], [1, 17.55], [5, 17.35]]), crown: 2.6, edge: .5
  });
  const A0 = reach(cab, .85, 14), A1 = reach(cab, .955, 14), R0 = reach(cab, .8, 14, true), up = (v, q) => (v.q - q) * 6.8, sill = v => 12.2 - v.z;
  cab.P.at = [A0, A1, cab.len - R0];
  const g = {
    screen: v => v.A < A1 + 2 && v.q < 1.2 ? inter(.35, v.A - A0, 11.95 - v.z, up(v, .95)) : FAR,
    back: v => v.R < R0 + 2 && v.q < 1.2 ? inter(.4, v.R - R0, 12.6 - v.z, up(v, .9)) : FAR,
    side: v => v.y > 4 && v.q < 1.2 ? inter(.3, A1 + .4 - v.A, sill(v), up(v, .915), d0 + .6 - v.x, v.x - (d1 - .6)) : FAR,
    quarter: v => v.y > 4 && v.q < 1.2 ? inter(.35, sill(v), up(v, .915), v.x - (d0 - .75), -4.35 - v.x) : FAR,
    door: v => v.y > 4 && v.q < 1.2 && v.z > 11.2 ? Math.max(d0 + .06 - v.x, v.x - (d1 - .06), A1 - .15 - v.A, up(v, .965)) : FAR
  };
  // ---- the body: wings, doors, bed sides
  const fPoly = poly([[d0 + .06, 3.2], [d1 - .06, 3.2], [d1 - .06, 16], [d0 + .06, 16]], .35), fDoor = v => v.y > HW * .6 && v.q <= 1.36 && v.x > d0 - 4 && v.x < d1 + 4 ? fPoly(v.x, v.q > 1.05 ? 9 : v.z) : FAR;
  const gapX = -5.75, bed = v => v.q < 1.05 || v.x > -2 ? FAR : inter(.2, v.y - bw, v.x - bx1, bx0 - v.x);
  const front = v => v.q < 1 && v.x > 14;
  const ends = v => v.q < 1 && Math.abs(v.x) > 20 ? v.z : FAR * 3, along = v => v.y > 5 && v.q < 1 && Math.abs(v.x) < 16 ? v.z : FAR * 3;
  K.skin(body, {
    lines: [[ends, [5.75, 6.3, 6.55]], [along, [5.45, 6.05]], [along, [7.8, 8.4, 9.0], 'close'], [v => v.x < 0 && v.x > -10 && v.y > 5 ? v.x - gapX : FAR, [-.16, .16]]],
    omit: [arch, bed, v => v.q < 1.25 || v.x > 11 || v.x < -5.6 ? FAR : Math.max(v.y - (cab.sideY(clamp(v.x, -5, 9.4), 11.4) - .3), v.x - 9.2, -5 - v.x)],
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
    door: g.door, back: 0, span: [d0, d1], seams: [g.door],
    feats: [
      { d: g.screen, mat: 'glass', sink: .08, rim: [.26, 'trim', .8] }, { d: g.back, mat: 'glass', sink: .08, rim: [.24, 'trim', .8] },
      { d: g.side, mat: 'glass', sink: .08, rim: [.22, 'trim', .8] }, { d: g.quarter, mat: 'glass', sink: .08, rim: [.22, 'trim', .8] }
    ]
  });
  // ---- the bed: walls and a floor in liner, ribs along it, humps over the wheels
  {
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
  K.shade('pickup', parts, 11.7, () => pickup({ ...o, level: 'close' }), .3);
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
  const { Part, norm, profile: P, level } = o, [d0, d1] = o.door, PRESS = [onSide(box(-24.3, -12.6, 14.7, 21.7), 1), onSide(box(-10, d0 - 1.6, 14.7, 21.7), 1)];   // the panels pressed into the sides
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
  const K = fittings({ Part, norm, LV, level, B, D, body, AX, R, AR, HW });
  const A0 = reach(body, .83, 18.5), A1 = reach(body, .945, 18.5); body.P.at = [A0, A1];
  const up = (v, z) => v.z - z, FAR2 = v => v.q > 1.15;
  const doorD = v => v.y < HW * .6 || FAR2(v) ? FAR : inter(.35, d0 + .06 - v.x, v.x - (d1 - .06), 3.0 - v.z, up(v, 22.9), v.z > 14.6 ? A1 - .15 - v.A : -9);
  const slider = v => v.y < HW * .6 || FAR2(v) ? FAR : inter(.3, v.x - (d0 - .5), -11.2 - v.x, 3.0 - v.z, up(v, 22.6), v.z < 9 ? .5 - archD(v.x, v.z) : -9);
  const front = v => v.q < .3 && v.x > 14, ends = v => v.q < .4 && Math.abs(v.x) > 20 ? v.z : FAR * 3, along = v => v.y > 5 && v.q < .4 && Math.abs(v.x) < 16 ? v.z : FAR * 3;
  K.skin(body, {
    lines: [[ends, [6.05, 6.62]], [along, [6.7, 7.3]], [v => v.y > 5 && v.q < .7 ? v.z : FAR * 3, [9.1, 9.6, 10.1, 12.9, 13.4, 13.9], 'close'], ...PRESS.map(d => [d, [0, -.3, -.6], 'close'])],
    omit: [arch], door: doorD, span: [d0, d1],
    seams: [doorD,
      v => v.R < 14 && v.q < 1.1 ? (v.z > 6.7 ? v.R : FAR) : FAR,                                                                    // where the rear doors meet
      v => v.R < 16 && v.q < 1.1 ? Math.max(v.R - 9.3, 6.75 - v.z, up(v, 22.7)) : FAR,
      v => v.x > 15 && v.z > 10 && v.z < 16 ? inter(.7, v.y - 8.7, 11.05 - v.z, v.z - 14.55) : FAR],                                     // the bonnet
    feats: [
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
  K.shade('van', parts, 14.7, () => van({ ...o, level: 'close' }), .3);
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
