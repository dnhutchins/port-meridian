// What a building's walls are (v25.7): which facade it wears, by its kind, its district and its place, and where each
// facade's windows are. Pure data and sums: the page, the far worker and the tests use it. Nothing in the simulation
// depends on it.
// world.js's hash3, copied (this file also runs in node's tests, without the package alias; far.test.mjs checks they agree)
export function hash3(a, b, c) { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// The far shader's number for each facade. 1 to 5 are the old ones; the new start at NEW, in the order of WALLS.
export const NEW = 8;
// The new facades. In texels of one bay (64 across, 4.3 m) and one floor (64 up), ranges [from, to):
//   win    the windows, one or two alike (the second `off` further on); frame: the same with frame, sill and lintel, and
//          whatever else isn't plain wall
//   deep   how the lowest floors open up close (game.js deepWall): depth, sill, tall (one recess from floor to floor),
//          band (one opening from end to end)
//   glass, wall, trim   mean colours for the far shader: the panes, the wall, the frame rectangle outside the panes
//   lit    the share of windows lit; part: the shader's fine grain on the wall (1 brick courses, 2 stone, 0 none)
//   course a ledge at each floor; cols: its colours
export const WALLS = {
  stone:  { win: [11, 27, 16, 53], off: 26, frame: [8, 30, 12, 58], deep: { depth: 2.4, sill: [-3, 3, 12, 16, 1] }, glass: [0.47, 0.51, 0.59], wall: 0.95, trim: [1.08, 1.11, 1.19], lit: .42, part: 2, course: true,
    cols: ['#c4baa4', '#b8b0a0', '#cbc3b2', '#aaa598', '#bda98a'] },
  stucco: { win: [22, 42, 17, 50], off: 0, frame: [18, 46, 13, 55], deep: { depth: 2, sill: [-4, 4, 13, 17, .9] }, glass: [0.58, 0.64, 0.76], wall: 0.99, trim: [1.05, 1.14, 1.28], lit: .42, part: 2, course: false,
    cols: ['#cdb48c', '#c79a78', '#c9c0a8', '#b98d6c', '#a9b09a', '#c4a79a', '#d0c6b4'] },
  frame:  { win: [6, 58, 22, 56], off: 0, frame: [5, 59, 7, 57], deep: { depth: 2.4, sill: null }, glass: [0.34, 0.38, 0.44], wall: 0.99, trim: [0.54, 0.54, 0.57], lit: .5, part: 2, course: false,
    cols: ['#a9a79f', '#b5b0a5', '#9b9d99', '#beb8a9'] },
  ribbon: { win: [0, 64, 24, 54], off: 0, frame: [0, 64, 22, 56], deep: { depth: 1.6, sill: null, band: true }, glass: [0.31, 0.34, 0.41], wall: 0.99, trim: [0.78, 0.78, 0.82], lit: .5, part: 2, course: false,
    cols: ['#c2c2ba', '#a8b0b2', '#c9bfa9', '#b0a595', '#9aa3a0'] },
  deco:   { win: [18, 46, 20, 56], off: 0, frame: [16, 48, 0, 64], deep: { depth: 2.4, sill: null, tall: true }, glass: [0.32, 0.36, 0.44], wall: 0.98, trim: [0.52, 0.54, 0.57], lit: .46, part: 2, course: false,
    cols: ['#c9b898', '#bda488', '#c4bcab', '#b39c84', '#a8a294'] },
  loft:   { win: [6, 58, 14, 56], off: 0, frame: [4, 60, 10, 60], deep: { depth: 2.2, sill: [-2, 2, 10, 14, .8] }, glass: [0.29, 0.38, 0.5], wall: 0.93, trim: [0.79, 0.97, 1.13], lit: .36, part: 1, course: false,
    cols: ['#94604c', '#8a5a48', '#a07458', '#7f5b50', '#9a8068'] },
  panel:  { win: [2, 62, 28, 60], off: 0, frame: [0, 64, 26, 64], deep: { depth: 1, sill: null }, glass: [0.33, 0.37, 0.46], wall: 0.96, trim: [1.43, 1.42, 1.5], lit: .45, part: 0, course: false,
    cols: ['#7f9898', '#8b9679', '#a99874', '#838fa0', '#a68c7f', '#9a9a92'] },
  row:    { win: [9, 27, 13, 55], off: 28, frame: [7, 29, 9, 61], deep: { depth: 2, sill: [-2, 2, 9, 13, .9] }, glass: [0.47, 0.56, 0.66], wall: 0.93, trim: [0.93, 1.05, 1.16], lit: .42, part: 1, course: true,
    cols: ['#8d5444', '#a8705a', '#9c8c74', '#74645c', '#b09a78', '#7c7f80'] },
};
export const WALL_NAMES = Object.keys(WALLS);
export const STYLE_NO = { brick: 1, tower: 2, shed: 3, deck: 4, house: 5, ...Object.fromEntries(WALL_NAMES.map((k, i) => [k, NEW + i])) };
export const STYLE_NAME = Object.fromEntries(Object.entries(STYLE_NO).map(([k, n]) => [n, k]));

// What an area's buildings may wear, the likeliest first (a district turns the list its own way).
export const POOLS = {
  block: {
    downtown: ['stone', 'deco', 'ribbon', 'frame', 'brick', 'loft'], uptown: ['stone', 'row', 'deco', 'stucco', 'brick'],
    residential: ['brick', 'row', 'stucco', 'panel', 'frame', 'stone'], suburb: ['brick', 'stucco', 'ribbon', 'panel'],
    industrial: ['loft', 'brick', 'frame', 'panel'], country: ['brick', 'stucco', 'row'],
  },
  pitched: { any: ['brick', 'stucco', 'house', 'row'] },
  cut: { any: ['brick', 'stucco', 'house'] },          // its top cuts a row of windows
  terrace: { any: ['brick', 'row', 'stucco'] },
  house: { any: ['house', 'house', 'brick', 'stucco'] },
  tower: { downtown: ['tower', 'deco', 'ribbon', 'stone', 'tower'], any: ['frame', 'panel', 'tower', 'ribbon'] },
  warehouse: { any: ['shed', 'shed', 'loft'] },
};
const LEAN = [.44, .7, .86];   // a district's first choice, its second, its third; the rest take any of the pool

const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const tint = (s, k) => '#' + hex(s).map(v => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0')).join('');

// what turns a facade's mean wall colour to grey of the same brightness, two thirds of the way
export function neutral(k) { const m = [0, 0, 0]; for (const c of WALLS[k].cols) hex(c).forEach((v, i) => { m[i] += v; }); const g = (m[0] + m[1] + m[2]) / 3; return m.map(v => 1 + (g / v - 1) * .67); }

const floorOf = b => b.kind === 'tower' ? 38 : 29;
const whole = b => { const f = floorOf(b), ok = z => Math.abs((z - b.base) / f - Math.round((z - b.base) / f)) < .02; return ok(b.top) && (b.wings || []).every(w => ok(w.top)); };
const plainKind = b => b.deck ? 'deck' : b.kind === 'tower' ? 'tower' : b.kind === 'warehouse' || b.kind === 'garage' ? 'shed' : b.house && !b.terrace ? 'house' : 'brick';

// The facade a building wears: decided once, with its colour. W: the world it stands in (its districts).
export function dress(b, W) {
  if (b.fac) return b.fac;
  const base = plainKind(b);
  if (b.model || b.deck || b.part || b.hall || b.mall || b.bank || b.store || b.gasShop || b.school || b.mech || b.hollow || b.barn || b.kind === 'garage' || !W) return b.fac = base;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, area = W.areaKind(cx, cy); if (area === 'airport') return b.fac = base;
  const d = W.districtFor(cx, cy), cell = area === 'downtown' || area === 'industrial' || b.terrace, X = cell ? Math.floor(cx / 1600) : Math.round(d.x), Y = cell ? Math.floor(cy / 1600) : Math.round(d.y);
  const h = k => hash3(Math.round(cx), Math.round(cy), 7100 + k), full = whole(b);
  const kind = b.kind === 'tower' ? 'tower' : b.kind === 'warehouse' ? 'warehouse' : b.terrace ? 'terrace' : b.house ? 'house' : !full ? 'cut' : W.isPitched(b, d) ? 'pitched' : 'block';
  const P = POOLS[kind], pool = P[area] || P.any || P.residential;
  // the district's own order: each choice drawn from what is left, the front of the list likelier
  const left = pool.slice(), order = [];
  for (let k = 0; k < 3 && left.length; k++) { const r = hash3(X, Y, 7200 + k * 7 + kind.length); order.push(left.splice(Math.floor(r * r * left.length), 1)[0]); }
  const r = b.terrace ? 0 : h(1), i = LEAN.findIndex(v => r < v);
  let f = i >= 0 && order[i] || pool[Math.floor(h(2) * pool.length)];
  if (!full && WALLS[f] && f !== 'stucco') f = base;
  if (WALLS[f]) {   // its own colours, a little lighter or darker; siding and brick keep the colour they were built with
    const C = WALLS[f].cols, q = b.terrace ? hash3(X, Y, 7301) * .5 + h(3) * .5 : h(3);
    b.color = tint(C[Math.min(C.length - 1, Math.floor(q * C.length))], .94 + h(4) * .12);
    b.cornice = tint(b.color, .82); b.roofCol = tint(b.color, .78);
    for (const p of b.props || []) if (p.t === 'hut') p.col = tint(b.color, .9);
  }
  return b.fac = f;
}
