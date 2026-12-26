// The four aircraft (v24.9, docs/AIRCRAFT-DESIGN.md), in the manner of the mid 1990s: a four-seat light aircraft, a light
// business jet, a five-seat turbine helicopter, and a stealth demonstrator with the game's warp drive on it. Original designs: each has its
// era's proportions and habits of shape, and no real one's outline, face or badge. One description gives all three levels.
// Vehicle frame: x forward, y right, z up, 1 unit = 0.1 m.
// Nodes the game turns or hides (gltf.js keeps their origins): "prop" about x, "rotor_main" about z, "rotor_tail" about y,
// "gear" and "wheel_*" (hidden with it where it goes up). Materials it switches: "accent", "lamp_*".
// (v25.3) The close model also has "surf_*", the control surfaces; "door_*", what opens; "ladder"; and "cabin", a plain inside
// for when the cockpit's own file (cockpit.mjs, asked for with inside) isn't drawn.
import { curve, oval } from './shell.mjs';
import { AIR } from '../apps/client/src/aircraft-shapes.js';
import { fittings, FAR, onSide, inter, levels } from './fittings.mjs';
import { Hull, surface, turned, blades } from './airframe.mjs';
import { cockpit } from './cockpit.mjs';
const PI = Math.PI, up = [0, 0, 1], out = [0, 1, 0], one = k => () => k;
const GRID = { cols: 1.5, rows: 11, round: 5, deck: 7 };
const lod = (g = {}, close = {}, mid = {}, far = {}) => levels({ ...GRID, ...g }, { ease: true, ...close }, { eps: .09, bend: .33, reach: 14, ...mid }, { eps: .45, bend: 1, reach: 60, ...far });

// what every builder starts with
function start(o, LEVELS) {
  const { Part, norm, level, inside = false } = o, LV = LEVELS[level], close = level === 'close', far = level === 'far', B = new Part('body'), C = close ? new Part('cabin') : B, moved = [];
  const hull = P => new Hull({ cols: LV.cols, rows: LV.rows, round: LV.round, deck: LV.deck, snap: LV.snap, ...P });
  const kit = (body, to = B, D = null) => fittings({ Part, norm, LV, level, B: to, D: close ? D : null, body, AX: [], R: 0, AR: 0, HW: 0 });
  const door = (name, at, axis) => { const D = new Part(name, at); D.axis = axis; return D; };
  const N = (c, m, f) => close ? c : far ? f : m;
  const wing = (S, part = B) => { moved.push(...surface(part, norm, level, S)); }, turn = (c, prof, n, k, part = B) => turned(part, norm, c, prof, n, k);
  // a wheel: its own node, about its axle
  const wheel = (name, x, y, r, w) => { const W = new Part(name, [x, y, r]), h = w / 2;
    turned(W, norm, [x, y, r], far ? [[h, r * .82, 'tyre'], [h * .6, r, 'tyre'], [-h * .6, r, 'tyre'], [-h, r * .82, null]] : [[h * .8, r * .56, 'tyre', .7], [h, r * .8, 'tyre'], [h * .72, r * .97, 'tyre'], [h * .3, r, 'tyre'], [h * .22, r * .96, 'tyre', .7], [-h * .22, r * .96, 'tyre', .7], [-h * .3, r, 'tyre'], [-h * .72, r * .97, 'tyre'], [-h, r * .8, 'tyre'], [-h * .8, r * .56, null]], N(24, 14, 8), { axis: 'y' });
    for (const s of [-1, 1]) { const p = [[h * .8, r * .57, 'rail'], [h * .5, r * .5, 'rail', .7], [h * .55, r * .2, 'rim_dark'], [h * .9, r * .16, 'rail'], [h * .9, 0, null]]; turned(W, norm, [x, y, r], (far ? [p[0], p.at(-1)] : p).map(([d, ...q]) => [s * d, ...q]), N(18, 10, 6), { axis: 'y' }); }
    return W; };
  const seat = (x, y, z, w = 4.4) => { const B = C; B.box('seat_grey', x, y, 4.4, w, z - 1.5, z); B.poly('seat_grey', [[x - 1.9, y - w / 2, z], [x - 1.9, y + w / 2, z], [x - 3.1, y + w / 2, z + 6.4], [x - 3.1, y - w / 2, z + 6.4]], [1, 0, .2]); B.poly('seat_grey', [[x - 2.7, y - w / 2, z - 1], [x - 2.7, y + w / 2, z - 1], [x - 3.9, y + w / 2, z + 6.4], [x - 3.9, y - w / 2, z + 6.4]], [-1, 0, -.2], .8);
    B.poly('seat_grey', [[x - 3.1, y - w / 2, z + 6.4], [x - 3.1, y + w / 2, z + 6.4], [x - 3.9, y + w / 2, z + 6.4], [x - 3.9, y - w / 2, z + 6.4]], up); for (const s of [-1, 1]) B.poly('seat_grey', [[x - 1.9, y + s * w / 2, z], [x - 3.1, y + s * w / 2, z + 6.4], [x - 3.9, y + s * w / 2, z + 6.4], [x - 2.7, y + s * w / 2, z - 1]], [0, s, 0], .9); };
  return { LV, close, far, B, C, hull, kit, N, wing, turn, wheel, seat, Part, norm, level, inside, moved, door };
}
// the inside of a cabin: the same hull a little smaller, open where the glass is, from x0 to x1
const lining = (Q, body, feats, x0, x1, d = .32, open = []) => { if (Q.far) return; const P = body.P, K = Q.kit(body, Q.C), less = f => x => f(x) - d, inner = Q.hull({ ...P, refine: null, top: less(P.top), bot: x => P.bot(x) + d, w: less(P.w) });
  K.skin(inner, { base: 'lining', omit: [v => v.x - x0, v => x1 - v.x, ...feats.filter(f => f.mat === 'glass').map(f => f.d)], feats: Q.close ? open.map(d => ({ d, side: 'l', mat: 'none' })) : [] }); if (Q.close) Q.C.prims.delete('none'); };
const LINED = { back: .3, high: 2, lined: 'cabin_trim' };                                 // a door's inside, right up its frame
// (shut, it is in the dark: the shade is worked out like that, and it is looked at from the seat)
const relight = D => { const q = D.prims.get('cabin_trim'); if (q) for (let i = 0; i < q.col.length; i++) q.col[i] = .5 + .5 * q.col[i]; };
const ringSeam = x => v => v.x - x;                                                     // a joint right round the hull
// a stripe along the hull, off from a line and h either side of that; and its edges, for the skin's lines (a stripe narrower
// than the grid has none of its own there)
const shift = (line, off, h) => v => (v.z - line(v.x) - off) / (typeof h === 'function' ? h(v.x) : h);
const band = (line, off, h, x0 = -1e9, x1 = 1e9) => { const f = shift(line, off, h); return v => v.q > .2 && v.q < 1.8 && v.x > x0 && v.x < x1 ? Math.abs(f(v)) - 1 : FAR; };
const edges = (line, off, h, fine) => [shift(line, off, h), [-1, 1], fine];
const pane = (x, z, a, b) => { const f = onSide([[x - a, z - b], [x + a, z - b], [x + a, z + b], [x - a, z + b]], a * .97, 3, 1.9); return f; };   // an oval cabin window

// ------------------------------------------------------------------ the light aircraft
const PLANE = lod();
export function plane(o) {
  const Q = start(o, PLANE), { close, far, B, N, wing, turn, norm, Part } = Q;
  const body = Q.hull({ x0: 41.2, x1: -41.2, nose: 3.4, tail: 1.6, mid: curve([[-41, 12.2], [-14, 10.8], [41, 10.4]]),
    top: curve([[-41.2, 13.7], [-28, 15], [-17, 17.6], [-8, 20.6], [1, 21.7], [7.5, 21.2], [12, 19.6], [21, 16], [30, 15.3], [41.2, 14.2]]),
    bot: curve([[-41.2, 10.8], [-20, 6.2], [-5, 3.8], [10, 3.5], [28, 4.2], [41.2, 5.8]]),
    w: curve([[-41.2, .9], [-28, 2.9], [-12, 5.6], [0, 6.5], [14, 6.5], [28, 5.8], [41.2, 4.9]]), eu: curve([[-41, 2], [-10, 2.3], [16, 2.35], [30, 2.6], [41, 2.5]]), el: curve([[-41, 2], [0, 2.7], [41, 2.6]]) });
  const D = Q.door('door_pilot', [14.1, -6.2, 11.5], up), K = Q.kit(body, B, D), pillar = z => 14.6 - (z - 16) * 1.22, line = curve([[-41, 13.2], [-20, 12.4], [10, 11.2], [41, 10.6]]), h = x => .75 + .35 * Math.sin(x * .05);
  const door = onSide([[.6, 6.4], [13.6, 6.4], [14.2, 15.4], [9.2, 20], [.6, 20.4]], .8, 1.5, 1.97);
  const nose = (y, z, a, b) => { const f = oval(y, z, a, b); return v => v.x > 37 ? f(v.y, v.z) : FAR; };
  const feats = [
    { d: v => v.q > 1.05 && v.x > 6 ? inter(.5, 16.2 - v.z, pillar(v.z) + .5 - v.x) : FAR, mat: 'glass', sink: .1, rim: [.3, 'trim', .8] },
    { d: onSide([[1.4, 15.7], [13.4, 15.7], [9, 19.5], [1.4, 19.8]], .6, 1.5, 1.97), mat: 'glass', sink: .1, rim: [.26, 'trim', .8] },
    { d: onSide([[-.4, 15.7], [-.4, 19.8], [-6, 19.1], [-11.6, 16.4], [-11.4, 15.7]], .6, 1.2, 1.97), mat: 'glass', sink: .1, rim: [.26, 'trim', .8] },
    { d: nose(2.9, 11.5, 1.35, 1.0), mat: 'lens_dark', k: .5, sink: .9, wall: ['trim', .7], rim: [.16, 'trim'] },
    { d: nose(0, 7.4, 1.15, .8), mat: 'lamp_landing', sink: .12, wall: ['lamp_house', .6], rim: [.18, 'chrome'] },
    { d: band(line, 0, h), mat: 'accent' }, { d: band(line, -1.75, .22), mat: 'accent', fine: 'close' }
  ];
  if (!Q.inside) K.skin(body, { door: close ? door : null, ...LINED,
    seams: [door, ringSeam(24.6), v => v.x > 24.6 ? v.z - 10.4 : FAR, ringSeam(-24), v => v.x > 15 && v.x < 24.6 && v.q > 1.9 ? v.x - 21 : FAR],
    feats, lines: [edges(line, 0, h, 'far'), edges(line, -1.75, .22, 'close')]
  });
  lining(Q, body, feats, -11.5, 21, Q.close ? .16 : .32, [door]);
  if (Q.inside) return cockpit('plane', Q, { body, K, hull: body });
  // the cabin: floor, four seats, panel and yokes
  const S = Q.C; S.poly('trim', [[-9, -4.6, 5.6], [20, -4.6, 5.6], [20, 4.6, 5.6], [-9, 4.6, 5.6]], up, 1.2);
  if (!far) { for (const y of [-2.9, 2.9]) { Q.seat(3.9, y, 9); Q.seat(-5.4, y, 9.4); if (close) { K.tube(S, 'trim', [[15.4, y, 12.7], [11.8, y, 13]], .16, 5); S.beam('trim', [11.7, y - 1.4, 13.3], [11.7, y + 1.4, 13.3], .3, .4); } }
    S.poly('dash_air', [[15.6, -5.4, 11], [15.6, 5.4, 11], [15.2, 5, 16], [15.2, -5, 16]], [-1, 0, .1]); S.poly('trim', [[15.2, -5, 16], [15.2, 5, 16], [19.5, 4, 16.1], [19.5, -4, 16.1]], up, .8);
    if (close) for (const y of [-3.9, -2.6, -1.3, 1.2, 2.6]) for (const z of [12.6, 14.4]) turn([15.22, y, z], [[0, .55, 'lens_dark'], [0, 0, null]], 10, {}, S); }
  // wings, tail
  const tipBand = (s, f) => s > .9 ? 'accent' : f < .03 && s > .97 ? 'accent' : 'paint';
  wing({ st: [{ p: [14.5, 4.5, 5.2], c: 22, t: .125, n: up }, { p: [11.6, 8, 5.7], c: 17.4, t: .15, n: up }, { p: [8.2, 54.2, 10.4], c: 10.6, t: .12, n: [0, -.1, 1] }], cuts: [.05, .1, .9], hinges: [{ s0: .14, s1: .54, f: .74, name: 'surf_flap' }, { s0: .57, s1: .89, f: .76, name: 'surf_aileron' }],
    mat: (s, f, o) => o > 0 && s > .05 && s < .1 && f > .12 && f < .74 ? ['trim', 1.3] : tipBand(s, f) });
  wing({ st: [{ p: [-30.2, .6, 12.6], c: 10.4, t: .1, n: up }, { p: [-32.6, 18, 12.9], c: 7, t: .09, n: up }], hinges: [{ s0: .08, s1: .97, f: .6, name: 'surf_elevator' }], cuts: [.88], mat: s => s > .88 ? 'accent' : 'paint', round: .4 });
  wing({ st: [{ p: [-14, 0, 13], c: 27, t: .035, n: out }, { p: [-26.4, 0, 16.6], c: 15.2, t: .08, n: out }, { p: [-35.4, 0, 29], c: 6.7, t: .1, n: out }], sides: [1], hinges: [{ s0: .32, s1: .97, f: .62, name: 'surf_rudder' }], cuts: [.62, .8], mat: s => s > .62 && s < .8 ? 'accent' : 'paint', round: .4 });
  // lamps, aerials, steps, the exhaust
  for (const s of [-1, 1]) turn([4.6, s * 54.6, 10.5], [[2.6, 0, s < 0 ? 'lamp_red' : 'lamp_green'], [1.8, .5, s < 0 ? 'lamp_red' : 'lamp_green'], [0, .62, 'trim'], [-1.6, .3, 'lamp_strobe'], [-2.2, 0, null]], N(10, 6, 4));
  turn([-38.6, 0, 29.6], [[.9, 0, 'lamp_beacon'], [.6, .42, 'lamp_beacon'], [-.6, .42, 'lamp_beacon'], [-.9, 0, null]], N(10, 6, 4));
  if (!far) { for (const y of [-2.2, 2.2]) K.tube(B, 'rim_dark', [[33, y, 5.2], [32.4, y, 3.7], [30.8, y, 3.2]], .42, N(8, 5, 3)); K.tube(B, 'trim', [[-3, 0, 21.2], [-3.8, 0, 23.6]], .12, 4); wing({ st: [{ p: [-8, 0, 20.3], c: 2.2, t: .12, n: out }, { p: [-8.8, 0, 22.2], c: 1.2, t: .12, n: out }], sides: [1], mat: () => 'white', round: 0 });
    for (const s of [-1, 1]) if (close) { K.tube(B, 'trim', [[-6, s * 5.6, 5.4], [-6.6, s * 7.4, 4.4], [-7.6, s * 7.4, 4.4]], .2, 4); B.beam('trim', [2.4, s * (body.sideY(2, 14.2) + .1), 14.2], [4.4, s * (body.sideY(4.4, 14.2) + .1), 14.2], .2, .35); } }
  // fixed gear in spats
  const spat = (x, y, k) => turn([x, y, 2.75], [[5 * k, 0, 'paint'], [4.4 * k, .75, 'paint'], [2.6 * k, 1.55, 'paint'], [.2, 1.95, 'paint'], [-2.8 * k, 1.5, 'paint'], [-5.4 * k, .6, 'paint'], [-6.6 * k, 0, null]], N(18, 10, 6), { squash: [.68, 1] });
  for (const s of [-1, 1]) { spat(-2.4, s * 13.4, 1); K.tube(B, 'paint', [[-2, s * 11.4, 5.6], [-2.2, s * 13, 3.4]], [.42, 1.1], N(8, 6, 4), false); }
  spat(27.4, 0, .95); K.tube(B, 'rail', [[27, 0, 6], [27.6, 0, 3.6]], .6, N(8, 6, 4), false);
  // the propeller and its spinner
  const P = new Part('prop', [42.6, 0, 11.2]), c = [42.6, 0, 11.2];
  turn(c, [[2.4, 0, 'accent'], [2.1, .75, 'accent'], [1.2, 1.5, 'accent'], [-.4, 2.05, 'accent'], [-1.4, 2.1, 'trim'], [-1.4, 0, null]], N(20, 12, 7), {}, P);
  blades(P, norm, c, { count: 3, r0: 1.4, r1: 9.4, phase: .52, steps: N(8, 4, 2), sect: t => [1.1 + 1.0 * Math.sin(PI * Math.min(1, t * .85 + .12)) - .5 * Math.max(0, t - .85) / .15, .95 - .62 * t, .42 - .3 * t], mats: [[0, 'carbon'], [.87, 'white']] });
  K.shade('plane', close ? [B, S, D, ...Q.moved] : [B], 15.6, () => plane({ ...o, level: 'close' }), .2);
  relight(D); return [B, ...close ? [S, D, ...Q.moved] : [], P, Q.wheel('wheel_0_l', -2.4, -13.4, 2.2, 1.5), Q.wheel('wheel_0_r', -2.4, 13.4, 2.2, 1.5), Q.wheel('wheel_1_c', 27.4, 0, 2.1, 1.4)];
}

// ------------------------------------------------------------------ the business jet
const JET = lod({ cols: 2 }, {}, { eps: .11 }, { eps: .6 });
export function jet(o) {
  const Q = start(o, JET), { close, far, B, N, wing, turn, norm, Part } = Q;
  const body = Q.hull({ x0: 75, x1: -66, nose: 2.4, tail: 1.5, mid: curve([[-66, 20.8], [-30, 18], [45, 17.4], [75, 14.2]]),
    top: curve([[-66, 22.4], [-46, 25.2], [-22, 26.4], [36, 26.4], [43, 26], [48.5, 24.4], [56, 21], [66, 18.7], [75, 15.6]]), bot: curve([[-66, 19.2], [-48, 13.8], [-28, 9.4], [-14, 8.9], [42, 8.9], [58, 9.7], [68, 11.2], [75, 12.8]]),
    w: curve([[-66, 1.3], [-46, 5.8], [-24, 8.6], [40, 8.6], [50, 7.9], [60, 6.1], [69, 3.7], [75, 1.7]]), eu: one(2.08), el: one(2.1) });
  const hx = 38.1, hz = 10.75, D = Q.door('door_stair', [hx, -body.sideY(hx, hz), hz], [1, 0, 0]), K = Q.kit(body, B, D), line = curve([[-66, 21], [-40, 17.6], [-10, 14.6], [30, 14], [75, 14.4]]), h = x => .55 + .5 * Math.min(1, Math.max(0, (20 - x) / 80)), onTop = v => v.q > 1.05 && v.x > 41 && v.x < 60;
  const door = onSide([[34.6, 10.6], [41.6, 10.6], [41.6, 23.6], [34.6, 23.6]], 1.2, 2, 1.9);
  const feats = [
      { d: v => onTop(v) ? inter(.5, 21.15 - v.z, .28 - v.y, v.y - (6.1 - (v.z - 21) * .42), 46.4 - v.x) : FAR, mat: 'glass', sink: .1 },
      { d: v => onTop(v) ? inter(.5, 20.9 - v.z, (6.6 - (v.z - 21) * .42) - v.y, v.z - 24.6, 43.3 - v.x) : FAR, mat: 'glass', sink: .1 },
      { d: v => onTop(v) ? inter(.8, 20.5 - v.z, 45.9 - v.x) : FAR, mat: 'lens_dark', k: 1.4 }, { d: v => onTop(v) ? inter(.8, 20.5 - v.z, v.z - 25, 42.8 - v.x, 3 - v.y) : FAR, mat: 'lens_dark', k: 1.4 },
      ...[27, 15.5, 4, -7.5, -19].map(x => ({ d: pane(x, 20.4, 2, 2.6), mat: 'lens_dark', k: 1.6, sink: .12, wall: ['trim', .8], rim: [.3, 'chrome', .95] })),
      { d: band(line, 0, h), mat: 'accent' }, { d: band(line, -1.7, .2), mat: 'accent', fine: 'close' }
  ];
  if (Q.inside) { lining(Q, body, feats, 29.5, 58.5, .2, [door]); return cockpit('jet', Q, { body, K, hull: body }); }
  K.skin(body, { door: close ? door : null, ...LINED,
    seams: [door, ringSeam(62.5), ringSeam(-44), v => v.q < .5 && v.x > 46 && v.x < 58 ? Math.max(Math.abs(v.y) - 1.8, 46.5 - v.x, v.x - 57.5) : FAR],
    feats, lines: [edges(line, 0, h, 'far'), edges(line, -1.7, .2, 'close')]
  });
  // the airstair: the door hangs from its foot, with steps on its inside, level once it is down
  if (close) { const t = AIR.jet.door.open, sy = Math.sin(t), cy = Math.cos(t), flat = [0, -cy, sy], tread = [0, -sy, -cy]; for (let i = 0; i < 6; i++) { const z = 12.1 + i * 2.05, y = -body.sideY(hx, z) + .55, e = q => [0, 1, 2].map(k => [0, y, z][k] + flat[k] * q); D.poly('deck_air', [[36, ...e(0).slice(1)], [40.2, ...e(0).slice(1)], [40.2, ...e(1.7).slice(1)], [36, ...e(1.7).slice(1)]], tread); D.poly('rail', [[36, ...e(1.7).slice(1)], [40.2, ...e(1.7).slice(1)], [40.2, ...e(1.7).slice(1).map((v, k) => v - tread[k + 1] * .3)], [36, ...e(1.7).slice(1).map((v, k) => v - tread[k + 1] * .3)]], flat); }
    for (const x of [35.8, 40.4]) K.tube(D, 'rail', [[x, -body.sideY(x, 12.4) + .8, 12.4], [x, -body.sideY(x, 14) + 3.0, 14], [x, -body.sideY(x, 21) + 2.6, 20], [x, -body.sideY(x, 22) + .9, 22]], .14, 5); }
  // the swept wing, its winglets, the belly fairing
  turn([-1, 0, 10.3], [[26, 0, 'paint'], [20, 3.6, 'paint'], [8, 5.6, 'paint'], [-8, 5.6, 'paint'], [-22, 3.4, 'paint'], [-30, 0, null]], N(20, 12, 8), { squash: [1.5, .62] });
  wing({ st: [{ p: [18, 6, 10], c: 38, t: .1, n: up }, { p: [11, 11, 10.3], c: 31, t: .125, n: up }, { p: [-1, 26, 11.3], c: 21.5, t: .115, n: [0, -.07, 1] }, { p: [-28, 62.5, 13.7], c: 11.5, t: .1, n: [0, -.07, 1] }, { p: [-30.6, 65.6, 15.2], c: 9.6, t: .1, n: [0, -.7, .7] }, { p: [-36.4, 67.5, 24], c: 5.2, t: .09, n: [0, -1, .2] }],
    hinges: [{ s0: .1, s1: .5, f: .76, name: 'surf_flap' }, { s0: .53, s1: .78, f: .78, name: 'surf_aileron' }], cuts: [.86], chord: [.045], mat: (s, f) => s > .86 ? 'accent' : f < .045 ? 'rail' : 'paint', round: .4 });
  // the engines: a bright lip, the fan behind it, the cowling, the exhaust
  for (const s of [-1, 1]) { const c = [-28, s * 15.4, 22.6];
    turn(c, [[-1.6, 0, 'rim_dark'], [-3.4, 1.3, 'rim_dark'], [-3.4, 4.1, 'lens_dark', .8], [0, 4.0, 'chrome', .9], [.7, 4.35, 'chrome'], [.2, 4.8, 'chrome'], [-1.6, 5.2, 'paint'], [-10, 5.75, 'paint'], [-19, 5.4, 'paint'], [-19.15, 5.3, 'shade', .3], [-19.3, 5.35, 'paint'], [-27, 4.2, 'rail'], [-30, 3.5, 'rim_dark', .8], [-28.5, 3.2, 'lens_dark', .6], [-25, 2.4, 'lens_dark', .5], [-27, 1.7, 'rail', .7], [-31.5, 0, null]].filter((_, i) => !far || [2, 3, 5, 7, 11, 12, 16].includes(i)), N(28, 16, 8));
    if (!far) blades(B, norm, [-31, s * 15.4, 22.6], { count: N(18, 9, 0), r0: 1.2, r1: 4.02, steps: 1, sect: t => [1.5 + .5 * t, .7 + .3 * t, .05], mats: [[0, 'rail']], back: false });
    wing({ st: [{ p: [-34, 6.4, 21.4], c: 18, t: .1, n: up }, { p: [-34, 11, 22.4], c: 17, t: .1, n: up }], sides: [s], round: 0 }); }
  // fin and T-tail
  wing({ st: [{ p: [-30, 0, 25], c: 38, t: .03, n: out }, { p: [-43, 0, 26.4], c: 25.5, t: .09, n: out }, { p: [-61, 0, 49], c: 13.4, t: .1, n: out }], sides: [1], hinges: [{ s0: .38, s1: .97, f: .7, name: 'surf_rudder' }], mat: s => s > .34 ? 'accent' : 'paint', cuts: [.34], round: .2 });
  wing({ st: [{ p: [-61, 0, 49.6], c: 12.4, t: .09, n: up }, { p: [-69.6, 25, 50.4], c: 6.6, t: .09, n: up }], hinges: [{ s0: .08, s1: .96, f: .7, name: 'surf_elevator' }], chord: [.05], mat: (s, f) => f < .05 ? 'rail' : 'paint', round: .4 });
  turn([-66, 0, 49.6], [[7.4, 0, 'paint'], [5.6, .8, 'paint'], [0, 1.2, 'paint'], [-7, .9, 'paint'], [-9.4, 0, null]], N(14, 8, 5));
  // lamps, pitot tubes, aerials, wipers
  for (const s of [-1, 1]) { const m = s < 0 ? 'lamp_red' : 'lamp_green'; turn([-33.4, s * 66.7, 18.2], [[2.3, 0, m], [1.6, .5, m], [-1.6, .5, m], [-2.4, 0, null]], N(10, 6, 4));
    if (!far) { turn([14.9, s * 11, 10.3], [[-3, .9, 'lamp_house'], [-3.4, 0, null]], 8); if (close) { K.tube(B, 'rail', [[64, s * 4.6, 13], [64.4, s * 5.5, 12.6], [67, s * 5.4, 12.6]], .14, 5); } } }
  turn([-75.6, 0, 49.6], [[.6, .5, 'lamp_strobe'], [-.6, .4, 'lamp_strobe'], [-1, 0, null]], N(8, 6, 4)); turn([-4, 0, 26.7], [[1, 0, 'lamp_beacon'], [.6, .6, 'lamp_beacon'], [-.6, .6, 'lamp_beacon'], [-1, 0, null]], N(10, 6, 4));
  if (!far) { for (const x of [20, 8]) wing({ st: [{ p: [x, 0, 26.1], c: 3, t: .1, n: out }, { p: [x - 1.2, 0, 28.6], c: 1.5, t: .1, n: out }], sides: [1], mat: () => 'white', round: 0 });
    wing({ st: [{ p: [-46, 1.6, 15], c: 13, t: .05, n: [0, .8, .5] }, { p: [-51, 4.6, 11.6], c: 7, t: .06, n: [0, .8, .5] }], round: 0 });
    for (const s of [-1, 1]) B.beam('trim', [55.2, s * 1.4, 21.55], [51, s * 3.6, 23.1], .14, .14); }
  // gear, which goes up: legs, doors, wheels
  const G = new Part('gear', [0, 0, 0]);
  K.tube(G, 'rail', [[51, 0, 11], [52, 0, 2.6]], .62, N(8, 6, 4)); K.tube(G, 'rail', [[56, 0, 10.5], [51.8, 0, 6]], .3, N(6, 4, 3)); K.tube(G, 'rail', [[52, -1.1, 2.1], [52, 1.1, 2.1]], .3, N(6, 4, 3)); turn([52.7, 0, 7.4], [[.6, .9, 'lamp_landing'], [.4, 0, null]], N(12, 8, 6), {}, G); turn([52.7, 0, 7.4], [[.6, 1.05, 'chrome'], [-.6, .5, 'chrome'], [-.6, 0, null]], N(12, 8, 6), {}, G);
  for (const s of [-1, 1]) { K.tube(G, 'rail', [[-14, s * 13, 10], [-14.4, s * 13, 3]], .75, N(8, 6, 4)); K.tube(G, 'rail', [[-14, s * 8, 9.6], [-14.2, s * 12.8, 5.6]], .34, N(6, 4, 3)); K.tube(G, 'rail', [[-14.4, s * 13, 2.9], [-14.4, s * 14.4, 2.9]], .4, N(6, 4, 3)); G.box('paint', -14.2, s * 11.9, 3, .22, 6.2, 10); G.box('paint', 49.4, s * 1.75, 4.4, .16, 7.2, 9.6); }
  K.shade('jet', close ? [B, G, D, ...Q.moved] : [B, G], 20.6, () => jet({ ...o, level: 'close' }), .25);
  relight(D); return [B, G, ...close ? [D, ...Q.moved] : [], ...[-1, 1].map(s => Q.wheel(`wheel_1_${s < 0 ? 'l' : 'r'}`, 52, s * .95, 2.1, 1.1)), ...[-1, 1].map(s => Q.wheel(`wheel_0_${s < 0 ? 'l' : 'r'}`, -14.4, s * 15.1, 2.9, 1.8))];
}

// ------------------------------------------------------------------ the helicopter
const HELI = lod({ cols: 1.4, rows: 13, deck: 9 });
export function heli(o) {
  const Q = start(o, HELI), { close, far, B, N, wing, turn, norm, Part } = Q;
  const body = Q.hull({ x0: 30, x1: -57, nose: 5, tail: 0, mid: curve([[-57, 21.4], [-26, 20], [-14, 16.6], [0, 14.6], [20, 13.6], [30, 12.6]]),
    top: curve([[-57, 23.4], [-26, 22.6], [-15, 24.6], [-6, 26.2], [6, 26.2], [15, 24.2], [23, 19.6], [30, 15.4]]), bot: curve([[-57, 19.4], [-28, 17.4], [-20, 14.4], [-11, 8.4], [-2, 5.4], [14, 5.2], [23, 6.4], [30, 9]]),
    w: curve([[-57, 1.7], [-28, 2.5], [-20, 4.2], [-10, 9], [0, 11.4], [10, 11.4], [20, 9.6], [30, 6.4]]), eu: curve([[-30, 2], [0, 2.7], [20, 2.3]]), el: curve([[-30, 2], [0, 2.8], [20, 2.4]]) });
  const D = Q.door('door_pilot', [17.2, -10, 13], up), K = Q.kit(body, B, D), white = curve([[-57, 20.4], [-26, 18.6], [-10, 12.2], [8, 10.4], [30, 10.6]]), pil = z => 19.4 - (z - 12) * .62;
  const front = onSide([[4.4, 6.6], [16.6, 6.6], [18.6, 12], [13, 23], [4.4, 23.6]], 1.4, 3, 1.93), rear = onSide([[-7, 8.4], [3.4, 6.6], [3.4, 23.6], [-5, 23.2]], 1.4, 3, 1.93);
  const feats = [
    { d: v => v.q > .6 && v.x > 8 ? inter(1.1, 12.4 - v.z, pil(v.z) + .5 - v.x, .34 - v.y, v.z - 24.4) : FAR, mat: 'glass', sink: .1, rim: [.26, 'trim', .8] },
    { d: v => v.x > 16 && v.q < 1.1 ? inter(.9, 8 - v.z, v.z - 10.4, .8 - v.y, 21 - v.x) : FAR, mat: 'glass', sink: .1, rim: [.24, 'trim', .8] },
    { d: onSide([[5.4, 13], [17, 13], [12.4, 22.2], [5.4, 22.7]], 1.1, 3, 1.93), mat: 'glass', sink: .1, rim: [.24, 'trim', .8] },
    { d: onSide([[-5.8, 13.4], [2.4, 13], [2.4, 22.7], [-4.4, 22.3]], 1.1, 3, 1.93), mat: 'glass', sink: .1, rim: [.24, 'trim', .8] },
    { d: v => v.q < 1.6 ? v.z - white(v.x) : FAR, mat: 'white' }, { d: band(white, .5, .2), mat: 'trim', k: 1.6, fine: 'close' }
  ];
  if (!Q.inside) K.skin(body, { door: close ? front : null, ...LINED,
    seams: [front, rear, ringSeam(-23), ringSeam(-54)],
    feats, lines: [edges(white, .5, .2, 'close')]
  });
  lining(Q, body, feats, -9, Q.close ? 29.6 : 27, Q.close ? .16 : .32, [front]);
  if (Q.inside) return cockpit('heli', Q, { body, K, hull: body });
  // the cabin
  const S = Q.C; S.poly('trim', [[-8, -8.4, 7], [21, -7, 7], [21, 7, 7], [-8, 8.4, 7]], up, 1.2);
  if (!far) { for (const y of [-4.6, 4.6]) Q.seat(8.4, y, 9.6, 5); for (const y of [-6, 0, 6]) Q.seat(-1.6, y, 9.8, 5); S.box('dash_air', 20, 0, 3.2, 5, 7, 13.6); S.poly('dash_air', [[18.2, -4.4, 11.8], [18.2, 4.4, 11.8], [18.8, 4, 15.4], [18.8, -4, 15.4]], [-1, 0, .15]); S.poly('trim', [[18.8, -4, 15.4], [18.8, 4, 15.4], [21.8, 3, 14.6], [21.8, -3, 14.6]], up);
    if (close) { for (const y of [-3, -1, 1, 3]) for (const z of [12.9, 14.4]) turn([18.32 + (z - 12) * .16 - .1, y, z], [[0, .62, 'lens_dark'], [0, 0, null]], 10, {}, S); for (const y of [-4.6, 4.6]) K.tube(S, 'trim', [[14.6, y, 7], [14.2, y, 11.6], [13.4, y, 12.8]], .2, 5); } }
  // the engine deck: a cowl with its intakes, the mast's fairing, the exhaust
  const cowl = Q.hull({ x0: 13, x1: -19, nose: 5, tail: 3, cols: 1.8, rows: 5, mid: one(24.6), top: curve([[-19, 26.4], [-10, 28.6], [2, 29.6], [8, 28.8], [13, 27]]), bot: one(23), w: curve([[-19, 2.8], [-8, 4.6], [4, 4.9], [13, 3.6]]), eu: one(2.6), el: one(2.6) });
  K.skin(cowl, { seams: [ringSeam(-8.4), v => v.x > -8.4 && v.x < 2 && v.q > 1 && v.q < 1.9 ? v.z - 27.6 : FAR], feats: [{ d: onSide([[3.6, 25.4], [8.6, 25.4], [7.6, 27.6], [3.6, 28]], .5, 1, 1.9), mat: 'lens_dark', k: .6, sink: .4, wall: ['trim', .7] }, { d: onSide([[-7, 25.4], [-1, 25.4], [-1, 27], [-7, 26.9]], .3, 1, 1.9), mat: 'lens_dark', k: .7, sink: .2, wall: ['trim', .7], fine: 'mid' }] });
  if (close) for (const s of [-1, 1]) for (const x of [-6, -5, -4, -3, -2]) B.beam('trim', [x, s * (cowl.sideY(x, 25.5)), 25.5], [x, s * (cowl.sideY(x, 26.9)), 26.9], .3, .14);
  turn([-19, 0, 26], [[3, 1.7, 'rim_dark'], [-2.4, 1.75, 'rim_dark'], [-2.2, 1.45, 'lens_dark', .5], [1, 1.3, null]], N(16, 10, 6));
  // the tail: a fin round a shrouded fan, a tailplane with end plates
  const T = [-61, 0, 24.6], RT = 6.1;
  turn(T, (far ? [[1.7, RT, 'paint'], [1.5, RT + 2.3, 'paint'], [-1.5, RT + 2.3, 'paint'], [-1.7, RT, null]] : [[.7, RT - .1, 'shade', .5], [1.7, RT + .1, 'paint', .9], [2.0, RT + .6, 'paint'], [1.6, RT + 2.0, 'paint'], [.6, RT + 2.6, 'paint'], [-.6, RT + 2.6, 'paint'], [-1.6, RT + 2.0, 'paint'], [-2.0, RT + .6, 'paint'], [-1.7, RT + .1, 'paint', .9], [-.7, RT - .1, 'shade', .5], [.7, RT - .1, null]]), N(36, 20, 9), { axis: 'y' });
  turn(T, [[1.1, 0, 'trim'], [1, 1.2, 'trim'], [-1, 1.2, 'trim'], [-1.1, 0, null]], N(16, 8, 5), { axis: 'y' }); if (!far) for (let i = 0; i < 3; i++) { const a = i / 3 * 2 * PI + .4; K.tube(B, 'trim', [[T[0], 1, T[2]], [T[0] + Math.cos(a) * RT, 1.1, T[2] + Math.sin(a) * RT]], [.22, .4], 4); }
  wing({ st: [{ p: [-56, 0, 30.6], c: 11, t: .16, n: out }, { p: [-61.8, 0, 41.5], c: 6.4, t: .13, n: out }], sides: [1], cuts: [.72], mat: s => s > .72 ? 'white' : 'paint', round: .5 });
  wing({ st: [{ p: [-60, 0, 18.4], c: 6, t: .2, n: out }, { p: [-63.4, 0, 13.6], c: 3, t: .2, n: out }], sides: [1], round: .3 });
  wing({ st: [{ p: [-43, 1.6, 20.6], c: 6, t: .13, n: up }, { p: [-43.6, 13, 20.6], c: 5.4, t: .12, n: up }], mat: () => 'white', round: 0 });
  for (const s of [-1, 1]) wing({ st: [{ p: [-42.6, s * 13.1, 17.6], c: 5, t: .1, n: out }, { p: [-42.4, s * 13.1, 20.4], c: 6.8, t: .1, n: out }, { p: [-45, s * 13.1, 26], c: 4.4, t: .1, n: out }], sides: [1], round: .2 });
  // skids on bent tubes, steps
  const n = N(10, 6, 3); for (const s of [-1, 1]) { K.tube(B, 'trim', [[-19, s * 11.6, .84], [22, s * 11.6, .84], [26, s * 11.6, 1.5], [28.6, s * 11.6, 3], [29.8, s * 11.6, 4.8]].filter((_, i) => !far || i !== 2), .82, n, true, 1.6);
    if (close) K.tube(B, 'rail', [[-14, s * 11.6, .16], [20, s * 11.6, .16]], [.5, .15], 4); for (const x of [-9, 14]) K.tube(B, 'trim', far ? [[x, 0, 5.6], [x, s * 11.6, 1]] : [[x, 0, 5.4], [x, s * 6, 5.2], [x, s * 9.2, 4], [x, s * 11, 2.2], [x, s * 11.6, .9]], .66, n, false, 1.6); if (close) B.box('trim', 9, s * 11.3, 6, 1.8, 4.1, 4.35); if (close) K.tube(B, 'trim', [[12, s * 11.3, 4.2], [14, s * 9.6, 3.8]], .2, 4); }
  // lamps
  for (const s of [-1, 1]) { const m = s < 0 ? 'lamp_red' : 'lamp_green'; turn([-45, s * 13.7, 20.6], [[1.2, 0, m], [.8, .5, m], [-.8, .5, m], [-1.2, 0, null]], N(10, 6, 4)); }
  turn([-66.6, 0, 42.4], [[.8, 0, 'lamp_strobe'], [.5, .45, 'lamp_strobe'], [-.6, .45, 'lamp_strobe'], [-.9, 0, null]], N(8, 6, 4)); turn([20, 0, 5.5], [[.8, 0, 'lamp_beacon'], [.4, .7, 'lamp_beacon'], [-.4, .7, 'lamp_beacon'], [-.8, 0, null]], N(10, 6, 4));
  turn([25.4, 0, 6.6], [[1.3, 1.25, 'lamp_landing'], [1.05, 0, null]], N(14, 8, 6)); turn([25.4, 0, 6.6], [[1.3, 1.5, 'chrome'], [-1.2, 1.2, 'trim'], [-1.6, 0, null]], N(14, 8, 6));
  if (!far) K.tube(B, 'trim', [[29.4, -1.6, 9.6], [32.4, -1.6, 9.8]], .14, 5);
  // the rotors
  const c = [3, 0, 31.6], M = new Part('rotor_main', c);
  turn([3, 0, 29], [[0, 1.1, null]], 3);
  K.tube(B, 'rail', [[3, 0, 28.6], [3, 0, 31.4]], .8, N(12, 8, 5), false);
  const disc = (z0, z1, r, m, q) => K.tube(M, m, [[3, 0, z0], [3, 0, z1]], r, q); disc(31, 32.2, 1.7, 'rail', N(16, 8, 5)); if (!far) disc(32.2, 33.1, .9, 'trim', N(12, 8, 5)); if (close) disc(29.4, 29.8, 1.9, 'rail', 16);
  blades(M, norm, c, { count: 3, r0: 6, r1: 47, steps: N(10, 5, 2), ax: 'z', droop: 1.5, sect: t => [t < .08 ? 1.6 : 2.7, .12 - .1 * t, .34], mats: [[0, 'trim'], [.9, 'boom']] });
  blades(M, norm, c, { count: 3, r0: 1, r1: 6.4, steps: N(3, 2, 1), ax: 'z', sect: t => [1.5 - .3 * t, .1, .8 - .4 * t], mats: [[0, 'rail']] });
  if (close) for (let i = 0; i < 3; i++) { const a = i / 3 * 2 * PI + .3; K.tube(M, 'rail', [[3 + Math.cos(a) * 1.7, Math.sin(a) * 1.7, 29.6], [3 + Math.cos(a) * 2.4, Math.sin(a) * 2.4, 31.5]], .14, 4); }
  const F = new Part('rotor_tail', T); blades(F, norm, T, { count: N(10, 10, 5), r0: 1, r1: RT - .25, steps: N(2, 1, 1), ax: 'y', sect: t => [1.35, .7 - .35 * t, .22], mats: [[0, 'rail']], back: close });
  K.shade('heli', close ? [B, S, D] : [B], 12.6, () => heli({ ...o, level: 'close' }), .2);
  relight(D); return [B, ...close ? [S, D] : [], M, F];
}

// ------------------------------------------------------------------ the Interceptor
const XP = lod({ cols: 2.2, rows: 9 }, {}, { eps: .12 }, { eps: .6 });
export function interceptor(o) {
  const Q = start(o, XP), { close, far, B, N, wing, turn, norm, Part } = Q;
  const body = Q.hull({ x0: 86, x1: -76, nose: 0, tail: 0, mid: curve([[-76, 14.6], [0, 14.4], [86, 14.6]]),
    top: curve([[-76, 18.6], [-40, 21.6], [0, 22.8], [22, 22.8], [46, 20.8], [66, 17.8], [86, 14.75]]), bot: curve([[-76, 11.4], [-50, 9], [0, 8.2], [40, 9.2], [66, 11.8], [86, 14.45]]),
    w: curve([[-76, 12.6], [-48, 15.6], [-10, 14], [24, 10.4], [48, 7.6], [70, 3.9], [86, .2]]), eu: curve([[-76, 2.4], [-20, 1.9], [30, 1.5], [86, 1.3]]), el: curve([[-76, 2.6], [0, 2.4], [40, 1.7], [86, 1.4]]) });
  const K = Q.kit(body), chine = one(14.4), saw = (x0, p, a) => v => v.x - x0 - a * (Math.abs(((v.y + v.z * .8) / p) % 1 - .5) * 2 - .5);
  const can = Q.hull({ x0: 54, x1: 15, nose: 8, tail: 7, cols: 1.6, rows: 4, mid: curve([[15, 21.6], [36, 20.6], [54, 18.4]]), top: curve([[15, 23.4], [26, 26], [37, 27.2], [47, 24.2], [54, 20.4]]), bot: curve([[15, 20], [54, 17]]), w: curve([[15, 3.2], [28, 4.6], [40, 4.5], [54, 2.6]]), eu: one(2), el: one(2) });
  if (Q.inside) return cockpit('interceptor', Q, { body, K, hull: can });
  K.skin(body, { omit: close ? [v => v.q > 1 && v.x > 17 && v.x < 51.5 ? Math.max(v.y - can.P.w(v.x) * .8, 18 - v.x, v.x - 50.6) : FAR] : [],   // (v25.3) open under the canopy
    seams: [saw(62, 3.2, 2.4), saw(13, 5, 3), saw(-30, 5, 3), v => v.q > 1.02 && v.y > 5 && v.x > -26 && v.x < 8 ? v.y - 7.4 : FAR,
      v => v.q < .6 && v.x > 44 && v.x < 60 ? Math.max(v.y - 2, 45 - v.x, v.x - 58.5) : FAR],
    feats: [
      { d: v => v.x < -73.4 && v.q > .1 ? inter(.8, 12.2 - v.z, v.z - 17.6, v.y - 10.6) : FAR, mat: 'lamp_drive', k: .9 },
      { d: v => v.x < -66 ? v.x + 69.5 : FAR, mat: 'rim_dark', k: 1 },
      { d: v => v.q > 1.06 && v.q < 1.6 ? inter(.4, v.x - 6, -9 - v.x, Math.abs(v.z - 17.4) - .9) : FAR, mat: 'lens_dark', k: .7, sink: .3, wall: ['trim', .7], fine: 'mid' },
      { d: v => v.q > 1 && v.q < 1.5 ? band(chine, 1.15, .24, 24, 60)(v) : FAR, mat: 'lamp_glow' },
      { d: v => v.x > 78 ? 78 - v.x : FAR, mat: 'rim_dark', k: .9 }
    ], lines: [edges(chine, 1.15, .24, 'far'), [v => v.x, [24, 60, 78], 'far']]
  });
  // the canopy: a gold-tinted bubble in one piece, its frame saw-toothed
  const D = close ? Q.door('door_canopy', [15.4, 0, 21.4], [0, -1, 0]) : B; Q.kit(can, D).skin(can, { omit: close ? [v => v.q - .8] : [], base: 'canopy', feats: [{ d: v => v.q < 1.25 ? v.z - can.P.mid(v.x) - .9 : FAR, mat: 'paint', k: .8 }, { d: v => Math.abs(v.x - 28.4) - .45, mat: 'paint', k: .8 }], lines: [[v => v.x - 28.4, [-.45, .45], 'far']] });
  // its two sides apart: the game draws the nearer one first, and so only that (both in any order come out in stripes)
  if (close) { const q = D.prims.get('canopy'), r = D.prim('canopy_r'); D.prims.set('canopy', { pos: [], nrm: [], col: [], uv: [] }); const l = D.prims.get('canopy'); for (let i = 0; i < q.pos.length / 9; i++) { const t = q.pos[i * 9 + 1] + q.pos[i * 9 + 4] + q.pos[i * 9 + 7] < 0 ? l : r; for (const k of ['pos', 'nrm', 'col']) t[k].push(...q[k].slice(i * 9, i * 9 + 9)); t.uv.push(...q.uv.slice(i * 6, i * 6 + 6)); } }
  // a ladder over the side, out while the canopy is open
  const LD = new Part('ladder', [0, 0, 0]); if (close) { const y = -can.P.w(39) * .8, z = body.roofZ(39, -y), p = [[y, z + .2], [y - .3, z + .5], [-8.4, 18.4], [-10.6, 14.6], [-11.4, 1.2]]; for (const x of [37.6, 40.4]) K.tube(LD, 'rail', p.map(([a, b]) => [x, a, b]), .17, 6); for (let i = 0; i < 8; i++) { const h = 1.9 + i * 1.75, a = -11.4 + .8 * (h - 1.2) / 13.4; K.tube(LD, 'rail', [[37.6, a, h], [40.4, a, h]], .15, 5); } for (const q of [.35, .75]) K.tube(LD, 'rail', [37.6, 40.4].map(x => [x, -10.6 + 2.2 * q, 14.6 + 3.8 * q]), .15, 5); }
  // the delta with its lit edges, the tip fences, canards and canted fins
  const lit = (a, b, m = 'paint') => (s, f) => f < a ? 'lamp_glow' : f < b ? ['shade', .5] : m;
  wing({ st: [{ p: [32, 9, 14.2], c: 98, t: .035, n: up }, { p: [19, 14, 13.8], c: 82, t: .045, n: up }, { p: [-50, 45.5, 11.7], c: 18, t: .06, n: [0, .05, 1] }], hinges: [{ s0: .22, s1: .56, f: .86, name: 'surf_elevon_in' }, { s0: .59, s1: .93, f: .84, name: 'surf_elevon_out' }], chord: [.012, .03], mat: lit(.012, .03), round: 0 });
  wing({ st: [{ p: [-49, 45.6, 11], c: 20, t: .07, n: out }, { p: [-59, 47.4, 20.4], c: 10.6, t: .06, n: out }], mat: () => 'rim_dark', round: .2 });
  wing({ st: [{ p: [62, 5.4, 15.6], c: 15.5, t: .06, n: up }, { p: [49, 20.5, 17.2], c: 6.2, t: .07, n: [0, -.1, 1] }], hinges: [{ s0: 0, s1: 1, f: .45, name: 'surf_canard', whole: true }], chord: [.05], mat: lit(.05, 0), round: .3 });
  wing({ st: [{ p: [-40, 8.6, 19.4], c: 33, t: .06, n: [0, .9, -.45] }, { p: [-66, 18.6, 41.4], c: 13, t: .06, n: [0, .9, -.45] }], hinges: [{ s0: .2, s1: .88, f: .74, name: 'surf_rudder' }], cuts: [.94], mat: s => s > .94 ? 'lamp_glow' : 'paint', round: .3 });
  // two nacelles: a raked dark intake, the body, a lit nozzle
  for (const s of [-1, 1]) { const c = [-2, s * 15, 9.6], p = far ? [[2, 5.4, 'rim_dark'], [-60, 6.2, 'rim_dark'], [-78, 5, 'lamp_drive'], [-78, 0, null]] : [[-6, 0, 'lens_dark', .5], [-5, 4.6, 'lens_dark', .7], [2.6, 5, 'rail', .8], [3, 5.3, 'paint'], [0, 5.7, 'rim_dark'], [-14, 6.1, 'rim_dark'], [-14.15, 5.95, 'shade', .4], [-14.4, 6.1, 'rim_dark'], [-46, 6.3, 'rim_dark'], [-46.15, 6.15, 'shade', .4], [-46.4, 6.3, 'rim_dark'], [-68, 6, 'rail', .7], [-78, 5, 'lamp_drive'], [-78.6, 4.6, 'lamp_drive'], [-76, 4.2, 'rim_dark', .6], [-73, 3, 'lamp_drive'], [-72.4, 0, null]];
    turn(c, p, N(28, 16, 8), { squash: [1.12, .92], twist: far ? 0 : .5 });
    if (close) for (const [x, w] of [[-20, 9], [-34, 9], [-54, 8]]) for (const q of [0, 1, 2]) B.beam('trim', [x - q * 1.6, s * (15 + 6.95), 8], [x - q * 1.6 - 1, s * (15 + 6.95), 11.2], .16, w * .05); }
  // the drive: a ring behind the tail, held on four struts, with its coils
  const RX = -85.6, ring = (a, r = 1) => [RX, Math.cos(a) * 20 * r, 19 + Math.sin(a) * 16 * r], m = N(48, 26, 14);
  { const n = N(10, 6, 4), T = Array.from({ length: m }, (_, i) => { const a = i / m * 2 * PI, c = ring(a), r = norm([0, Math.cos(a) / 20, Math.sin(a) / 16]); return Array.from({ length: n }, (_, j) => { const b = j / n * 2 * PI, k = [0, 1, 2].map(q => (q === 0 ? Math.cos(b) : r[q] * Math.sin(b))); return { p: c.map((v, q) => v + k[q] * (q === 0 ? 2.1 : 1.35)), n: k, b }; }); });
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const a = T[i][j], b = T[i][(j + 1) % n], c = T[(i + 1) % m][(j + 1) % n], d = T[(i + 1) % m][j], coil = !far && i % (m / 2 >= 20 ? 6 : 13) === 0; B.poly(coil ? 'rim_dark' : far || (j + .5) / n > .08 && (j + .5) / n < .92 ? 'lamp_drive' : 'rim_dark', [a.p, b.p, c.p, d.p], [a.n, b.n, c.n, d.n]); }
    if (!far) for (let i = 0; i < 12; i++) { const a = (i + .5) / 12 * 2 * PI, c = ring(a), t = norm([0, -Math.sin(a) * 20, Math.cos(a) * 16]); K.tube(B, 'rim_dark', [c.map((v, q) => v - t[q] * .7), c.map((v, q) => v + t[q] * .7)], [1.75, 2.5], N(10, 6, 4)); }
    for (const s of [-1, 1]) { for (const [a, z] of [[-.62, 9], [.42, 17]]) { const e = ring(s > 0 ? a : PI - a); K.tube(B, 'rim_dark', [[-66, s * 12.4, z + 1], [-76, s * (12.4 + (Math.abs(e[1]) - 12.4) * .55), z + (e[2] - z) * .55], [RX, e[1], e[2]]], [.6, 1.3], N(8, 5, 4)); } } }
  // lamps
  for (const s of [-1, 1]) { const m2 = s < 0 ? 'lamp_red' : 'lamp_green'; turn([-61, s * 47, 13.4], [[2, 0, m2], [1.2, .5, m2], [-1.2, .5, m2], [-2, 0, null]], N(10, 6, 4)); }
  turn([-52, 0, 21.6], [[1.2, 0, 'lamp_strobe'], [.6, .6, 'lamp_strobe'], [-.6, .6, 'lamp_strobe'], [-1.2, 0, null]], N(10, 6, 4)); if (!far) K.tube(B, 'rail', [[85, 0, 14.6], [89, 0, 14.6]], [.16, .16], 5);
  const G = new Part('gear', [0, 0, 0]);
  K.tube(G, 'rail', [[51, 0, 10.6], [52, 0, 2.6]], .62, N(8, 6, 4)); K.tube(G, 'rail', [[46.4, 0, 10], [51.6, 0, 5.6]], .32, N(6, 4, 3)); turn([52.8, 0, 7], [[.6, .9, 'lamp_landing'], [.4, 0, null]], N(12, 8, 6), {}, G); turn([52.8, 0, 7], [[.6, 1.05, 'chrome'], [-.6, .5, 'chrome'], [-.6, 0, null]], N(12, 8, 6), {}, G);
  for (const s of [-1, 1]) { K.tube(G, 'rail', [[-26, s * 22, 11.4], [-26.4, s * 22, 2.8]], .75, N(8, 6, 4)); K.tube(G, 'rail', [[-20, s * 21, 11], [-26, s * 22, 6]], .34, N(6, 4, 3)); G.box('paint', -26, s * 23.6, 3.6, .22, 7, 11.6); G.box('paint', 49, s * 1.9, 5, .16, 7.6, 9.8); }
  K.shade('interceptor', close ? [B, G, D, ...Q.moved] : [B, G], 21, () => interceptor({ ...o, level: 'close' }), .25);
  return [B, G, ...close ? [D, LD, ...Q.moved] : [], Q.wheel('wheel_1_c', 52, 0, 2.2, 1.4), ...[-1, 1].map(s => Q.wheel(`wheel_0_${s < 0 ? 'l' : 'r'}`, -26.4, s * 21.2, 2.8, 1.8))];
}
