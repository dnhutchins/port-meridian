// Port Meridian — procedural material library.
// Every material is generated at 256×256 and tiles seamlessly. Each texel has:
//   colour multiplier (≈1.0 average, applied over the polygon's own colour),
//   height (→ tangent-space normal map), gloss, and an optional cutout/emission mask.
// The GPU renderer uploads colour + "material" (normal.xy, gloss, cavity AO) arrays.
import { WALLS, neutral } from './facades.js';
const SIZE = 256;

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = t => t * t * (3 - 2 * t);
const hash = (a, b, c) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// Seamless value noise: `freq` cells across the tile.
function noise(freq, seed) {
  const r = rng(seed), g = new Float32Array(freq * freq); for (let i = 0; i < g.length; i++) g[i] = r();
  const at = (i, j) => g[((j % freq + freq) % freq) * freq + ((i % freq + freq) % freq)];
  return (x, y) => {
    const fx = x / SIZE * freq, fy = y / SIZE * freq, x0 = Math.floor(fx), y0 = Math.floor(fy), sx = smooth(fx - x0), sy = smooth(fy - y0);
    return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
  };
}
function fbm(freqs, seed) { const ns = freqs.map((f, i) => noise(f, seed * 31 + i * 7)); return (x, y) => { let s = 0, w = 0, a = 1; for (const n of ns) { s += n(x, y) * a; w += a; a *= .55; } return s / w; }; }
// Seamless cellular (Worley) noise: returns [nearest distance, second distance, cell id] in cell units.
function cells(freq, seed) {
  const pts = []; const r = rng(seed); for (let j = 0; j < freq; j++) for (let i = 0; i < freq; i++) pts.push([i + .15 + r() * .7, j + .15 + r() * .7, r()]);
  return (x, y) => {
    const fx = x / SIZE * freq, fy = y / SIZE * freq, cx = Math.floor(fx), cy = Math.floor(fy); let d1 = 9, d2 = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const ii = cx + i, jj = cy + j, p = pts[((jj % freq + freq) % freq) * freq + ((ii % freq + freq) % freq)];
      const dx = ii + (p[0] - Math.floor(p[0])) - fx, dy = jj + (p[1] - Math.floor(p[1])) - fy, d = Math.hypot(dx, dy);
      if (d < d1) { d2 = d1; d1 = d; id = p[2]; } else if (d < d2) d2 = d;
    }
    return [d1, d2, id];
  };
}

// (v21.23) Where each facade texture is plain wall, in texels of one bay (64 across; a tower's column 32) and one
// floor (64 up): the near-wall shader draws brick courses, siding laps and fine grain there and nowhere else, so
// windows, frames, sills, lintels, trim and shutters stay as painted. Ranges are [from, to). wall-detail.test.mjs
// checks them against the textures.
export const WALL = {
  // stone band at the floor; each sash window's sill, opening and soldier lintel ([x0, x1, y0, y1]), the second 27 texels on
  brick: { band: 2, cut: [0, 27].flatMap(o => [[7 + o, 31 + o, 12, 15], [9 + o, 29 + o, 15, 54], [8 + o, 30 + o, 54, 59]]) },
  house: { trim: 3, cut: [[21, 43, 15, 52]], shut: [[14, 21], [43, 50]], shutY: [18, 49], shutP: .45, shutSeed: 173 },
  tower: { mull: 2, span: 16 },                                    // a column's mullion; the spandrel panel below the glass
  shed: { cut: [[6, 58, 40, 55]] },                                // the band of high windows
};
// (v21.24) Where a wall's top falls inside a row of windows (between the bottom of its sill and the top of its
// frame or lintel), the wall above the bottom of that row is plain: a cut-off half window under the eaves
// looked wrong. `windowLine` gives that height above the wall's base (null: the top cuts no row), for the near
// facade (game.js splits the wall there) and the far one (the far shader drops the windows above it, with the
// same numbers). A floor is 29 units (2.9 m), 64 texels; a row spans [ROWS[style][0], ROWS[style][1]) texels.
export const ROWS = Object.fromEntries(['brick', 'house', 'shed'].map(k => [k, [Math.min(...WALL[k].cut.map(r => r[2])), Math.max(...WALL[k].cut.map(r => r[3]))]]));
ROWS.stucco = WALLS.stucco.frame.slice(2);   // (v25.7) the one new facade that stands on walls cut like that (facades.js)
export const FLOOR = 29, LINE_GAP = 4;   // the split sits 4 texels (18 cm) under the row, in plain wall, so filtering never reaches the sill
export function windowLine(H, style) {
  const R = ROWS[style]; if (!R || !(H > 0)) return null;
  const fl = Math.floor(H / FLOOR + 1e-6), t = (H - fl * FLOOR) / FLOOR * 64;   // the top's height in its floor, in texels
  return t > R[0] + .01 && t < R[1] - .01 ? fl * FLOOR + (R[0] - LINE_GAP) / 64 * FLOOR : null;
}

export const FONT5x7 = {
      A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110', C: '01110100011000010000100001000101110',
      D: '11110100011000110001100011000111110', E: '11111100001000011110100001000011111', F: '11111100001000011110100001000010000',
      G: '01110100011000010111100011000101111', H: '10001100011000111111100011000110001', I: '01110001000010000100001000010001110',
      K: '10001100101010011000101001001010001', L: '10000100001000010000100001000011111', M: '10001110111010110101100011000110001',
      N: '10001110011010110011100011000110001', O: '01110100011000110001100011000101110', P: '11110100011000111110100001000010000',
      Q: '01110100011000110001101011001001101', R: '11110100011000111110101001001010001', S: '01111100001000001110000010000111110', T: '11111001000010000100001000010000100',
      U: '10001100011000110001100011000101110', V: '10001100011000110001100010101000100', W: '10001100011000110101101011010101010',
      Y: '10001100010101000100001000010000100', Z: '11111000010001000100010001000011111', ' ': '00000000000000000000000000000000000',
      '&': '01100100101010001000101011001001101',
  J: '00111000100001000010000101001001100', X: '10001100010101000100010101000110001',
  0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110', 2: '01110100010000100010001000100011111',
  3: '11110000010000101110000010000111110', 4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110',
  6: '00110010001000011110100011000101110', 7: '11111000010001000100010000100001000', 8: '01110100011000101110100011000101110',
  9: '01110100011000101111000010001001100', '-': '00000000000000011111000000000000000', '.': '00000000000000000000000000110001100',
  "'": '00100001000100000000000000000000000', '/': '00001000100001000100010000100010000', ':': '00000011000110000000011000110000000',
  '!': '00100001000010000100001000000000100', '+': '00000001000010011111001000010000000', '$': '00100011111010001110001011111000100',
  '?': '01110100010000100010001000000000100', ',': '00000000000000000000011000010001000', '%': '11001110010001000100010001001110011',
  '#': '01010010101111101010111110101001010', '@': '01110100011011110101101111000001110', '*': '00000101010111011111011101010100000'
};

// fn(x, y) → [r, g, b, height 0..1, gloss 0..1, mask 0..1]
function material(fn, { cutout = false, emit = false, bump = 1, unit = false } = {}) {
  const N = SIZE * SIZE, col = new Float32Array(N * 3), hgt = new Float32Array(N), gls = new Float32Array(N), msk = new Float32Array(N);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const o = fn(x, y), i = y * SIZE + x;
    col[i * 3] = o[0]; col[i * 3 + 1] = o[1]; col[i * 3 + 2] = o[2]; hgt[i] = o[3] ?? .5; gls[i] = o[4] ?? .05; msk[i] = o[5] ?? 1;
  }
  // (v21.13) unit: each channel's mean made exactly 1, so the shader can multiply by it without dividing by its mean
  if (unit) for (let ch = 0; ch < 3; ch++) { let m = 0; for (let i = ch; i < col.length; i += 3) m += col[i]; m /= N; for (let i = ch; i < col.length; i += 3) col[i] /= m; }
  // ---- GPU data: colour RGBA (rgb = multiplier/2, a = cutout or emission) + material RGBA (normal.xy, gloss, cavity)
  const color = new Uint8Array(N * 4), mat = new Uint8Array(N * 4);
  const H = (x, y) => hgt[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = y * SIZE + x, o = i * 4;
    color[o] = clamp(col[i * 3] * 127.5, 0, 255); color[o + 1] = clamp(col[i * 3 + 1] * 127.5, 0, 255); color[o + 2] = clamp(col[i * 3 + 2] * 127.5, 0, 255);
    color[o + 3] = cutout ? (msk[i] >= .5 ? 255 : 0) : emit ? clamp(msk[i] * 255, 0, 255) : 255;
    const dx = (H(x + 1, y) - H(x - 1, y)) * 2.2 * bump, dy = (H(x, y + 1) - H(x, y - 1)) * 2.2 * bump, l = Math.hypot(dx, dy, 1);
    const around = (H(x - 2, y) + H(x + 2, y) + H(x, y - 2) + H(x, y + 2)) * .25, cav = clamp(1 - (around - hgt[i]) * 2.4 * bump, .45, 1);
    mat[o] = clamp((-dx / l * .5 + .5) * 255, 0, 255); mat[o + 1] = clamp((-dy / l * .5 + .5) * 255, 0, 255);
    mat[o + 2] = clamp(gls[i] * 255, 0, 255); mat[o + 3] = cav * 255;
  }
  return { emit: !!emit, cutout, gl: { size: SIZE, color, mat } };
}

export function buildMaterials() {
  const F = (f, s) => fbm(f, s);
  const T = {};
  // ---- ground ------------------------------------------------------------------
  {
    const big = F([4, 8], 11), mid = F([16, 32], 12), blade = F([64, 128], 13), dirt = F([3, 6, 12], 14), clover = cells(18, 15);
    T.grass = material((x, y) => {
      const b = blade(x, y * .35 + x * .1), d = smooth(clamp((dirt(x, y) - .64) / .15, 0, 1)) * .7, cl = clover(x, y);
      let m = .78 + .3 * big(x, y) + .22 * (b - .5) + .1 * (mid(x, y) - .5);
      if (hash(x, y, 1) < .06) m *= 1.16; if (hash(x, y, 2) > .97) m *= .78;
      const yel = .06 * (mid(x, y) - .4) + (cl[0] < .22 ? -.05 : 0);
      const r = m * (.95 + yel) * (1 - d) + m * 1.22 * d, g = m * (1 - d) + m * .98 * d, bl = m * (.88 - yel * .5) * (1 - d) + m * .78 * d;
      return [r, g, bl, .35 + .5 * b - .25 * d, .04, 1];
    }, { bump: .9 });
  }
  {
    const agg = cells(96, 21), wear = F([4, 8], 22), stain = F([6, 12, 24], 23), crackN = F([8, 16], 24), crack2 = F([5, 10, 20], 25), patch = cells(4, 26), zone = F([2, 4], 27);
    T.asphalt = material((x, y) => {
      const a = agg(x, y), stone = a[1] - a[0], spec = hash(x, y, 3);
      let m = .88 + .16 * (wear(x, y) - .5) + .1 * (a[2] - .5) * (stone > .12 ? 1 : .3);
      if (spec < .05) m *= 1.32; else if (spec > .965) m *= .72;
      const st = clamp((stain(x, y) - .62) * 4, 0, 1); m *= 1 - .22 * st;
      const c1 = Math.abs(crackN(x, y) - .5), c2 = Math.abs(crack2(x, y) - .5), crack = zone(x, y) > .64 && Math.min(c1, c2) < .007 ? 1 : 0;
      const p = patch(x, y), patched = p[2] < .18 && p[0] < .42 ? 1 : 0; if (patched) m *= .82;
      if (crack) m *= .74;
      return [m, m, m * 1.01, .5 + .25 * clamp(stone * 3, 0, 1) - .45 * crack + .06 * patched, .08 + .25 * st, 1];
    }, { bump: 1.2 });
  }
  // (v21.13) near detail layers: only fine grain, mean 1, drawn over a ground layer at four times its
  // frequency close to the camera (a 256-texel tile is then 1.5 m: about 6 mm a texel); `unit`: mean exactly 1
  {
    const st = cells(150, 241), tone = F([48, 96], 242);
    T.dAsphalt = material((x, y) => {   // packed stones, 2 to 8 mm, in a darker binder
      const a = st(x, y), edge = a[1] - a[0], stone = edge > .09 ? 1 : 0, h = hash(x, y, 243);
      let m = stone ? .97 + .24 * (a[2] - .5) : .84 + .06 * (tone(x, y) - .5);
      if (h < .03) m *= 1.25; else if (h > .975) m *= .8;
      return [m, m, m * 1.01, stone ? .45 + .5 * clamp(edge * 4, 0, 1) : .2, stone ? .12 : .05, 1];
    }, { bump: 1.4, unit: true });
    const pore = F([96, 192], 244), mott = F([24, 48], 245);
    T.dStone = material((x, y) => {    // fine pores and speckle in stone, concrete and tile
      const p = pore(x, y), h = hash(x, y, 246);
      let m = .98 + .1 * (mott(x, y) - .5) + .12 * (p - .5);
      if (h < .04) m *= .8; else if (h > .97) m *= 1.15;
      return [m, m, m, .5 + .6 * (p - .5) - (h < .04 ? .3 : 0), .06, 1];
    }, { bump: 1, unit: true });
    const bl = F([128, 256], 247), clump = F([16, 32], 248);
    T.dGrass = material((x, y) => {    // fine streaks of blades
      const b = bl(x, y * .25 + x * .08), c = clump(x, y);
      const m = .96 + .26 * (b - .5) + .08 * (c - .5);
      return [m * .98, m, m * .94, .3 + .6 * b, .04, 1];
    }, { bump: 1.1, unit: true });
    // (v21.23) near walls: the same kind of layer, drawn over the wall between the windows (gl-renderer.js, wallNear)
    const fibre = F([64, 128], 249), run = F([4, 8], 250), knot = F([96, 192], 251);
    T.dWood = material((x, y) => {     // painted boards: fine grain along the board, showing through the paint
      const f = fibre(7, y), k = knot(x, y);
      const m = .98 + .1 * (f - .5) * (.6 + .8 * run(x, y)) + .05 * (k - .5);
      return [m, m, m, .5 + .5 * (f - .5), .12, 1];
    }, { bump: .8, unit: true });
    const streak = F([64, 128], 252), dull = F([24, 48], 253);
    T.dMetal = material((x, y) => {    // sheet metal: fine runs down the sheet, dull patches and pitting
      const st = streak(x, 7), h = hash(x, y, 254);
      let m = .98 + .07 * (st - .5) + .06 * (dull(x, y) - .5);
      if (h < .025) m *= .82;
      return [m * 1.01, m, m * .98, .5 + .3 * (st - .5) - (h < .025 ? .25 : 0), .3, 1];
    }, { bump: .9, unit: true });
  }
  {
    const stain = F([4, 8, 16], 31), pore = F([64, 128], 32), chip = cells(10, 33);
    T.slabs = material((x, y) => {
      const sx = Math.floor(x / 128), sy = Math.floor(y / 128), gx = x & 127, gy = y & 127, joint = gx < 2 || gy < 2 || gx > 125 || gy > 125;
      const slabTone = .94 + .1 * (hash(sx, sy, 34) - .5);
      let m = slabTone + .1 * (stain(x, y) - .5) + .05 * (pore(x, y) - .5);
      const ch = chip(x, y); if (ch[0] < .08 && (gx < 10 || gy < 10)) m *= .86;
      if (hash(x, y, 35) < .02) m *= .88;
      if (joint) m *= .62;
      return [m, m * .99, m * .96, joint ? .05 : .55 + .1 * pore(x, y), .07, 1];
    }, { bump: 1.4 });
  }
  {
    const st = F([4, 8, 16], 41), pore = F([48, 96], 42), streakN = F([8, 16], 44);
    T.concrete = material((x, y) => {
      let m = .92 + .14 * (st(x, y) - .5) + .07 * (pore(x, y) - .5) - (hash(x, y, 43) < .04 ? .08 : 0);
      const streak = clamp((streakN(x, 0) - .55) * 3, 0, 1) * (1 - y / SIZE) * .12; m -= streak;
      return [m, m, m * .98, .5 + .2 * pore(x, y), .06, 1];
    }, { bump: .8 });
  }
  {
    const nz = F([32, 64], 51), st = F([4, 8], 52);
    T.tiles = material((x, y) => {
      const gx = x & 63, gy = y & 63, grout = gx < 2 || gy < 2;
      let m = (((x >> 6) + (y >> 6)) & 1 ? 1.04 : .95) + .08 * (nz(x, y) - .5) + .06 * (st(x, y) - .5);
      if (grout) m *= .74;
      return [m * 1.01, m, m * .97, grout ? .1 : .6, grout ? .05 : .22, 1];
    }, { bump: 1.2 });
  }
  {
    const peb = cells(40, 61), dust = F([8, 16], 62);
    T.gravel = material((x, y) => {
      const p = peb(x, y), edge = clamp((p[1] - p[0]) * 4, 0, 1), dome = clamp(1 - p[0] * 1.6, 0, 1);
      const m = (.72 + .4 * p[2]) * (.75 + .25 * edge) + .1 * (dust(x, y) - .5);
      return [m * 1.03, m, m * .92, dome * .8 + .1, .05, 1];
    }, { bump: 1.5 });
  }
  {
    const warp = F([4, 8], 71), strata = F([16, 32], 72), crack = F([8, 16, 32], 73), lich = F([12, 24], 74);
    T.rock = material((x, y) => {
      const sv = Math.sin((y / SIZE * 10 + warp(x, y) * 4) * Math.PI);
      let m = .82 + .14 * sv + .14 * (strata(x, y) - .5);
      const c = Math.abs(crack(x, y) - .5) < .015; if (c) m *= .62;
      const l = clamp((lich(x, y) - .66) * 5, 0, 1);
      return [m * (1.03 - .1 * l), m * (1 + .05 * l), m * (.92 - .08 * l), .5 + .3 * sv - (c ? .4 : 0), .05, 1];
    }, { bump: 1.3 });
  }
  {
    const w1 = F([4, 8], 81), w2 = F([12, 24], 82);
    T.water = material((x, y) => {
      const r = Math.sin(x / SIZE * Math.PI * 6 + w1(x, y) * 6) * Math.sin(y / SIZE * Math.PI * 4 + w2(x, y) * 3);
      const m = .92 + .1 * r + .06 * (w2(x, y) - .5);
      return [m * .95, m, m * 1.06, .5 + .3 * r, .9, 1];
    }, { bump: .6 });
  }
  // ---- roofs -----------------------------------------------------------------------
  {
    const grit = F([64, 128], 91), stain = F([4, 8, 16], 92);
    T.roof = material((x, y) => {
      const seam = (x & 63) < 2, g = grit(x, y);
      let m = .86 + .2 * (g - .5) + .14 * (stain(x, y) - .5) + (hash(x, y, 93) < .05 ? .1 : 0);
      if (seam) m *= .84;
      return [m, m, m, seam ? .75 : .4 + .3 * g, .06, 1];
    }, { bump: 1.1 });
  }
  {
    const age = F([4, 8, 16], 101), moss = F([6, 12], 102), grain = F([32, 64], 103);
    T.roofTiles = material((x, y) => {
      const row = Math.floor(y / 32), off = (row & 1) * 16, col = Math.floor((x + off) / 32), tx = ((x + off) & 31) / 31, ty = (y & 31) / 31;
      const tone = .9 + .2 * (hash(col, row, 104) - .5), round = Math.sin(tx * Math.PI);
      const overlap = ty; // tiles overlap the row below: darker at the top edge
      let m = tone * (.78 + .26 * overlap) * (.9 + .12 * round) + .08 * (grain(x, y) - .5);
      const mo = clamp((moss(x, y) - .64) * 5, 0, 1) * (1 - ty);
      m *= 1 - .1 * age(x, y);
      const gap = (tx < .04 || tx > .96) ? .7 : 1; m *= gap;
      return [m * (1 - .25 * mo), m * (1 + .12 * mo), m * (1 - .3 * mo), .25 + .5 * overlap * round, .1, 1];
    }, { bump: 1.6 });
  }
  // ---- vegetation ------------------------------------------------------------------
  {
    const leaf = cells(22, 111), tone = F([8, 16], 112), hole = F([16, 32], 113);
    T.leaves = material((x, y) => {
      const p = leaf(x, y), a = p[2] * 6.283, dx = Math.cos(a);
      const inside = p[0] < .42 + .1 * Math.abs(dx);
      const m = .56 + .78 * p[2] * .5 + .35 * tone(x, y) + (hash(x, y, 114) < .06 ? .22 : 0);
      const solid = inside || hole(x, y) > .38 ? 1 : 0;
      return [m * .95, m, m * .8, inside ? 1 - p[0] * 1.6 : .2, .18, solid];
    }, { cutout: true, bump: 1.4 });
  }
  {
    const fur = F([16, 32], 121), knot = cells(6, 122), fine = F([64, 128], 123);
    T.bark = material((x, y) => {
      const f = Math.sin(x / SIZE * Math.PI * 22 + fur(x * .3, y) * 7), k = knot(x, y);
      let m = .78 + .16 * f + .1 * (fine(x, y) - .5); if (k[0] < .1) m *= .7;
      return [m * 1.05, m, m * .9, .5 + .45 * f - (k[0] < .1 ? .3 : 0), .04, 1];
    }, { bump: 1.8 });
  }
  {
    const rust = F([4, 8, 16], 131), streak = F([24, 48], 132);
    T.metal = material((x, y) => {
      const rib = Math.sin(x / SIZE * Math.PI * 32), r = clamp((rust(x, y) - .6) * 3 + (streak(x, 0) - .5) * (1 - y / SIZE) * .8, 0, 1);
      const m = .9 + .1 * rib + .05 * (streak(x, y) - .5) - (y < 3 ? .1 : 0);
      return [m * (1 + .25 * r), m * (1 - .05 * r), m * (1 - .25 * r), .5 + .4 * rib, .45 - .35 * r, 1];
    }, { bump: 1.1 });
  }
  // ---- facades: 4 bays × 4 floors per tile, row 0 at street level --------------------
  // (v17.8) A bay is 4.3 m and a floor 2.9 m, so a texel is about 6.7 cm across and 4.5 cm up.
  // Brick: two tall sash windows to a bay, each with a stone sill, a soldier-course lintel and a
  // meeting rail; finer bricks with soft mortar; rain streaks under the sills.
  {
    const dirt = F([4, 8, 16], 141), brickN = F([64, 128], 142), streakN = F([128, 256], 144);
    const WIN = [[9, 28], [36, 55]], Y0 = 15, Y1 = 53;   // the two openings in a bay; their bottom and top
    // plain (v21.24): the same wall with no windows, for the part of a wall above a row its top cuts
    const brick = plain => (x, y) => {
      const bay = x >> 6, fl = y >> 6, cx = x & 63, cy = y & 63, lit = hash(bay, fl, 11) < .42;
      const grime = .07 * (dirt(x, y) - .5);
      if (!plain) for (let k = 0; k < 2; k++) {
        const [a, b] = WIN[k], wi = bay * 2 + k;
        if (cx >= a - 2 && cx <= b + 2 && cy >= Y0 - 3 && cy <= Y0 - 1) return [1.2 + grime, 1.17 + grime, 1.1 + grime, .95, .1, 0];   // stone sill, a little wider
        if (cx >= a - 1 && cx <= b + 1 && cy >= Y1 + 1 && cy <= Y1 + 5) {                                                      // soldier lintel
          const j = (cx - a + 1) % 3 === 0 || cy === Y1 + 1; const t = .9 + .16 * (hash(cx >> 1, fl * 8 + bay, 145) - .5);
          return j ? [1.08, 1.06, 1.0, .3, .04, 0] : [t * 1.02 + grime, t * .97 + grime, t * .93 + grime, .7, .05, 0];
        }
        if (cx >= a && cx <= b && cy >= Y0 && cy <= Y1) {
          const fr = cx <= a + 1 || cx >= b - 1 || cy <= Y0 + 1 || cy >= Y1 - 1, rail = cy >= 33 && cy <= 34, bar = (cx === ((a + b) >> 1)) && cy > 34;
          if (fr || rail || bar) return [1.25, 1.24, 1.2, fr ? .55 : .5, .35, 0];                                       // painted frame, meeting rail, glazing bar
          const reveal = cx <= a + 2 || cy >= Y1 - 2;                                                                  // the shadowed reveal inside the frame
          const cur = hash(wi, fl, 12), gy = (cy - Y0) / (Y1 - Y0), sky = .22 + .22 * gy + .05 * Math.sin(cx * .7 + fl);
          let r = sky * .78, g = sky * .95, bl = sky * 1.25;
          if (cur < .3 && cy > 42) { r = .78; g = .72; bl = .6; }                                                       // blind half down
          else if (cur > .82 && (k ? cx > b - 6 : cx < a + 6)) { r = .62; g = .5; bl = .42; }                          // a curtain drawn to one side
          else if (cur > .55 && cur < .62) { r = .55; g = .58; bl = .6; }                                              // net curtain
          if (reveal) { r *= .7; g *= .7; bl *= .7; }
          return [r, g, bl, .1, cur < .3 && cy > 42 ? .2 : .92, lit ? 1 : 0];
        }
      }
      if (cy < 2) return [1.12 + grime, 1.1 + grime, 1.04 + grime, .75, .06, 0];                                       // a stone band at each floor
      // (v21.23) the brick wall's tone only. Real courses (7.5 cm) are finer than a texel (4.5 cm up), so the
      // shader draws the courses, the joints and each brick's shade from the coordinates (gl-renderer.js,
      // wallNear); this is their mean, as the 13 cm courses painted here before averaged out (with the shade their
      // joints' creases gave the wall: 3.5% darker)
      let streak = 0;   // rain off the sills: a faint stain below each window, fading down
      if (!plain) for (const [a, b] of WIN) if (cx >= a && cx <= b && cy < Y0 - 3) streak = Math.max(streak, (1 - (Y0 - 3 - cy) / 13) * (.5 + .5 * streakN(x, y)));
      const st = -.09 * clamp(streak, 0, 1), n = .03 * (brickN(x, y) - .5) + grime + st;
      return [.959 + n, .935 + n, .896 + n, .5, .05, 0];
    };
    T.facadeBrick = material(brick(false), { emit: true, bump: .6 });
    T.facadeBrickPlain = material(brick(true), { emit: true, bump: .6 });
  }
  // Houses: painted lap siding, one window to a bay with a trim surround, a sill and, on some,
  // louvred shutters; a trim board at each floor.
  {
    const dirt = F([4, 8, 16], 171), grain = F([64, 128], 172);
    const WX0 = 23, WX1 = 40, WY0 = 18, WY1 = 48;
    const house = plain => (x, y) => {
      const bay = x >> 6, fl = y >> 6, cx = x & 63, cy = y & 63, lit = hash(bay, fl, 11) < .42, sh = hash(bay >> 1, fl, 173) < .45;
      const grime = .05 * (dirt(x, y) - .5);
      if (cy < 3) return [1.22, 1.21, 1.18, .8, .2, 0];                                                               // trim board at the floor line
      if (!plain && cx >= WX0 - 2 && cx <= WX1 + 2 && cy >= WY0 - 3 && cy <= WY1 + 3) {
        if (cy <= WY0 - 2) return [1.26, 1.25, 1.22, .95, .2, 0];                                                     // sill
        if (cx < WX0 || cx > WX1 || cy < WY0 || cy > WY1) return [1.28, 1.27, 1.24, .8, .25, 0];                      // trim surround
        const bar = cx === ((WX0 + WX1) >> 1) || cy === 33 || cy === 34 || ((cy - WY0) % 8 === 0 && cy < 33) || ((cy - 34) % 7 === 0 && cy > 34);
        if (bar) return [1.3, 1.3, 1.28, .5, .3, 0];                                                                    // six-over-six muntins
        const cur = hash(bay, fl, 12), gy = (cy - WY0) / (WY1 - WY0), sky = .24 + .2 * gy;
        let r = sky * .8, g = sky * .96, b = sky * 1.22;
        if (cur < .35 && cy > 37) { r = .8; g = .74; b = .62; }
        else if (cur > .75 && (cx < WX0 + 4 || cx > WX1 - 4)) { r = .7; g = .62; b = .52; }
        return [r, g, b, .1, .9, lit ? 1 : 0];
      }
      if (!plain && sh && cy >= WY0 && cy <= WY1 && ((cx >= WX0 - 9 && cx <= WX0 - 3) || (cx >= WX1 + 3 && cx <= WX1 + 9))) {   // shutters: dark, louvred
        const l = (cy & 1) === 0, edge = cx === WX0 - 9 || cx === WX0 - 3 || cx === WX1 + 3 || cx === WX1 + 9;
        const m = edge ? .38 : l ? .3 : .44;return [m * .92, m, m * 1.05, l ? .3 : .6, .2, 0];
      }
      // lap siding: 4-texel boards (≈18 cm), each its own shade, their relief in the height. (v21.23) The dark line
      // under each lip is drawn by the shader at a pixel's sharpness (gl-renderer.js, wallNear); here, its mean (.935)
      const by = (y - 3) & 3, t = .97 + .03 * (grain(x, y) - .5) + grime + .04 * (hash(x >> 5, (y - 3) >> 2, 174) - .5), m = t * .935;
      return [m, m, m * .99, by === 0 ? .15 : .4 + by * .15, .12, 0];
    };
    T.facadeHouse = material(house(false), { emit: true, bump: 1.4 });
    T.facadeHousePlain = material(house(true), { emit: true, bump: 1.4 });
  }
  {
    const refl = F([2, 4], 151), panel = F([32, 64], 152);
    T.facadeTower = material((x, y) => {
      const col = x >> 5, fl = y >> 6, cx = x & 31, cy = y & 63, lit = hash(col >> 1, fl, 21) < .5;
      if (cx < 2) return [1.16, 1.16, 1.18, .85, .55, 0];                                  // vertical mullion
      if (cy < 16) { const p = .78 + .06 * (panel(x, y) - .5); return [p, p * 1.02, p * 1.04, .55, .4, 0]; } // spandrel
      if (cy === 16) return [1.12, 1.12, 1.12, .7, .5, 0];
      const g = .3 + .22 * (cy - 16) / 48 + .12 * refl(x, y) - .04 * ((cx >> 3) & 1);
      return [g * .75, g * .95, g * 1.15, .1, .97, lit ? 1 : 0];
    }, { emit: true, bump: 1.1 });
  }
  {
    const rust = F([4, 8, 16], 161);
    const shed = plain => (x, y) => {
      const cx = x & 63, cy = y & 63;
      if (!plain && cy >= 40 && cy <= 54 && cx >= 6 && cx <= 57) {
        if (cy === 40 || cy === 54 || cx === 6 || cx === 57 || (cx & 15) === 0) return [1.1, 1.1, 1.05, .6, .3, 0];
        return [.3, .36, .42, .1, .85, hash(x >> 6, y >> 6, 31) < .25 ? 1 : 0];
      }
      const rib = Math.sin(x / SIZE * Math.PI * 64), r = clamp((rust(x, y) - .58) * 3 * (1 - cy / 80), 0, 1);
      const m = .9 + .1 * rib - (cy < 2 ? .14 : 0);
      return [m * (1 + .22 * r), m * (1 - .04 * r), m * (1.02 - .22 * r), .5 + .45 * rib, .35 - .25 * r, 0];
    };
    T.facadeIndustrial = material(shed(false), { emit: true, bump: 1.2 });
    T.facadeIndustrialPlain = material(shed(true), { emit: true, bump: 1.2 });
  }
  // ---- (v25.7) eight more facades, their windows where facades.js says; in this order, one after another: the shader counts
  // from the first -------------------------------------------------------------------------------------------------------
  {
    const dirt = F([4, 8, 16], 401), fine = F([64, 128], 402), broad = F([2, 4, 8], 403), refl = F([2, 4], 404);
    const lift = (m, h, g = .06, t = 0) => [m * (1 + t), m, m * (1 - t), h, g, 0];
    // the glass and what is behind it: sky higher up, a blind half down, a curtain, a net
    const pane = (x, y, W, wi, fl, cx, cy, home) => {
      const [x0, x1, y0, y1] = W.win, gy = (cy - y0) / (y1 - y0), cur = hash(wi, fl, 412), k = .23 + .2 * gy + .06 * (refl(x, y) - .5), lit = hash(x >> 6, fl, 11) < W.lit ? 1 : 0;
      let c = [k * .8, k * .96, k * 1.24], g = .92;
      if (cur < .26 && gy > .62) { c = [.76, .71, .6]; g = .25; } else if (home && cur > .84 && (cx - x0 < 5 || x1 - cx < 6)) c = [.6, .5, .43]; else if (cur > .6 && cur < .67) c = [.52, .54, .55];
      if (cx <= x0 + 2 || cy >= y1 - 3) c = c.map(v => v * .7);   // the shadow of the wall's edge
      return [...c, .1, g, lit];
    };
    const brickTone = (x, y) => { const n = .03 * (fine(x, y) - .5) + .07 * (dirt(x, y) - .5); return [.959 + n, .935 + n, .896 + n, .5, .05, 0]; };   // the shader draws the courses, as on the brick facade
    // which of a bay's windows (or their surrounds) a texel is at: its column in the first one, or -1
    const at = (W, R, cx, cy) => { if (cy < R[2] || cy >= R[3]) return -1; if (cx >= R[0] && cx < R[1]) return 0; return W.off && cx >= R[0] + W.off && cx < R[1] + W.off ? 1 : -1; };
    const facade = (name, wall, trim, bars, home = false, plain = false) => {
      const W = WALLS[name], N = neutral(name), own = o => { o[0] *= N[0]; o[1] *= N[1]; o[2] *= N[2]; return o; };   // glass, frames and stone keep their own colour on a coloured wall
      return material((x, y) => {
        const cx = x & 63, cy = y & 63, fl = y >> 6, k = plain ? -1 : at(W, W.frame, cx, cy); if (k < 0) return wall(x, y, cx, cy, fl);
        const lx = cx - k * W.off, j = at(W, W.win, cx, cy), wi = (x >> 6) * 2 + k; if (j < 0) return own(trim(x, y, lx, cy, fl));
        return own(bars(lx - W.win[0], cy - W.win[2], W.win[1] - W.win[0], W.win[3] - W.win[2], x, y) || pane(x, y, W, wi, fl, lx, cy, home));
      }, { emit: true, bump: .9 });
    };
    // stone: courses of cut blocks, tall sashes in a dressed surround with a keystone
    T.facadeStone = facade('stone', (x, y, cx, cy) => {
      const row = y >> 3, bx = x + (row & 1) * 8, joint = (y & 7) === 0 || (bx & 15) === 0, m = .98 + .07 * (hash((bx >> 4) & 15, row, 421) - .5) + .08 * (dirt(x, y) - .5) + .04 * (fine(x, y) - .5);
      return joint ? lift(m * .87, .35, .05, .01) : lift(m, .6, .07, .015);
    }, (x, y, lx, cy) => {
      const g = .05 * (dirt(x, y) - .5); if (cy < 16) return lift(1.2 + g, .95, .1, .01); if (cy >= 53) return lift(Math.abs(lx - 18.5) < 2.6 ? 1.24 : cy === 53 ? .9 : 1.12 + g, Math.abs(lx - 18.5) < 2.6 ? .98 : .85, .08, .01); return lift(1.1 + g, .8, .08, .01);
    }, (u, v, w, h) => u < 1 || u >= w - 1 || v < 1 || v >= h - 1 || v === 18 || u === 8 && v > 18 ? lift(1.14, .5, .3) : null, true);
    // stucco: smooth render, a little stained, one wide window in a moulded frame
    const render = (x, y, cx, cy) => { const st = clamp((broad(x, y) - .55) * 1.6, 0, .5), dr = cx >= 20 && cx < 44 && cy < 13 ? .035 * (cy / 13) : 0; return lift(1 - .16 * st + .06 * (dirt(x, y) - .5) + .03 * (fine(x, y) - .5) - dr, .5 + .1 * fine(x, y), .05, .008); };
    const stuccoTrim = (x, y, lx, cy) => cy < 17 ? lift(1.2, .95, .1) : cy >= 50 ? lift(cy === 50 ? .95 : 1.18, .92, .08) : lx < 18 + 1 || lx >= 45 ? lift(1.08, .7, .07) : lift(1.16, .82, .08);
    const casement = (u, v, w, h) => u < 2 || u >= w - 2 || v < 1 || v >= h - 1 || Math.abs(u - w / 2 + .5) < 1 || v === 21 ? lift(1.2, .5, .3) : null;
    T.facadeStucco = facade('stucco', render, stuccoTrim, casement, true);
    // concrete frame: columns and floor slabs left bare, a dark panel and a wide window between them
    T.facadeFrame = facade('frame', (x, y, cx, cy) => {
      const slab = cy < 7 || cy >= 57, m = (slab ? 1.03 : .97) + .08 * (dirt(x, y) - .5) + .05 * (fine(x, y) - .5) - (hash(x >> 6, y >> 6, 431) < .3 && cy < 7 ? .06 : 0); return lift(slab && (cy === 6 || cy === 57) ? m * .9 : m, .85, .06, .008);
    }, (x, y, lx, cy) => cy < 21 ? lift(.52 + .05 * (fine(x, y) - .5) - (((lx - 5) % 18) === 0 ? .1 : 0), .3, .25) : lift(.72, .4, .4),
    (u, v, w, h) => u < 1 || u >= w - 1 || v < 1 || v >= h - 1 || Math.abs(u % 17 - 8.5) > 8 && u > 3 && u < w - 3 ? lift(.72, .35, .45) : null);
    // ribbon windows: bands of glass from end to end between smooth panels
    T.facadeRibbon = facade('ribbon', (x, y, cx, cy) => { const m = 1 + .06 * (dirt(x, y) - .5) + .02 * (fine(x, y) - .5); return (x & 31) === 0 || cy === 6 ? lift(m * .86, .4, .15) : lift(m, .6, .18); },
      () => lift(.8, .75, .5), (u, v, w, h, x) => (x & 15) === 0 ? lift(.55, .4, .5) : v === 21 && (x >> 4) % 3 !== 0 ? lift(.6, .35, .5) : null);
    // art deco: fluted piers all the way up, the windows and patterned spandrels set back between them
    T.facadeDeco = facade('deco', (x, y, cx) => {
      const d = cx >= 48 ? cx - 48 : cx + 16, m = 1.01 + .06 * (dirt(x, y) - .5) + .03 * (fine(x, y) - .5), flute = d === 9 || d === 10 || d === 15 || d === 16 || d === 21 || d === 22; return lift(flute ? m * .86 : m, flute ? .45 : .8, .1, .01);
    }, (x, y, lx, cy) => {
      if (lx < 18 || lx >= 46) return lift(.5, .5, .2); const v = cy >= 56 ? cy - 56 : cy + 8, z = Math.abs((lx - 18) % 14 - 7);   // the spandrel, 28 up across the floor line
      if (v < 1 || v > 26) return lift(.8, .7, .3); const c = (v + 28 - z) % 9; return c < 3 ? lift(.78, .7, .3, .05) : lift(.42, .35, .25, .03);
    }, (u, v, w, h) => u < 1 || u >= w - 1 || u === 9 || u === 18 || v % 12 === 0 ? lift(.5, .4, .45, .06) : null);
    // loft: brick piers and big steel windows of many small panes
    T.facadeLoft = facade('loft', brickTone, (x, y, lx, cy) => cy < 14 ? lift(1.12 + .05 * (dirt(x, y) - .5), .9, .08) : cy >= 56 ? lift(cy === 56 ? .6 : .96 + .05 * (dirt(x, y) - .5), .75, .1) : lift(.78, .5, .05, .03),
      (u, v, w, h, x, y) => u < 1 || u >= w - 1 || v < 1 || v >= h - 1 || u % 13 === 0 || v % 10 === 0 ? lift(.42, .5, .3) : hash((x >> 6) * 4 + Math.floor(u / 13), (y >> 6) * 5 + Math.floor(v / 10), 441) < .07 ? lift(.6, .15, .5) : null);
    // mid-century panel: a coloured panel under each pair of windows, in a bright metal grid
    T.facadePanel = facade('panel', (x, y, cx, cy) => { const e = (cx & 31) < 1 || (cx & 31) > 30 || cy < 1 || cy > 24, m = 1 + .05 * (dirt(x, y) - .5) + .05 * (hash(x >> 5, y >> 6, 451) - .5); return e ? lift(m * .8, .3, .3) : lift(m, .5, .4); },
      () => lift(1.45, .85, .5), (u, v, w, h) => u === 29 || u === 30 ? lift(1.45, .85, .5) : v === 9 && u < 29 ? lift(1.1, .15, .3) : null);
    // shopfront row: brick, pairs of tall windows under shallow arches with a stone hood
    T.facadeRow = facade('row', brickTone, (x, y, lx, cy) => cy < 13 ? lift(1.18, .95, .1) : cy >= 55 ? (lift(Math.abs(lx - 17.5) < 2 ? 1.28 : 1.15, .95, .1)) : lift(.86, .55, .05, .03),
      (u, v, w, h) => { const d = Math.abs(u - 8.5) / 9, top = h - 9 * (1 - Math.sqrt(1 - d * d)); if (v >= top) return lift(1.12, .85, .1); return u < 1 || u >= w - 1 || v < 1 || v >= top - 1.5 || v === 20 || v === 21 || u === 8 ? lift(1.12, .5, .3) : null; }, true);
    T.facadeStuccoPlain = facade('stucco', (x, y, cx, cy) => render(x, y, 0, cy), stuccoTrim, casement, true, true);
  }
  // Shopfront (v17.8): one tile is 4.8 m of frontage by 2.4 m: a polished stall riser, two big
  // display panes on slim mullions with the shop's goods behind, a transom bar and clerestory.
  {
    const shelf = F([16, 32], 181), stock = cells(48, 182), refl = F([2, 4], 183);
    T.shopfront = material((x, y) => {
      const px = x & 127;
      if (y < 50) { const g = .42 + .06 * refl(x, y); return [g, g, g * 1.03, .6, .85, 0]; }                           // granite stall riser
      if (y < 56 || y >= 250 || px < 5 || (y >= 196 && y < 205)) return [.4, .41, .43, .75, .55, 0];                    // bronze-dark frame, transom bar
      const gy = (y - 56) / 194, r0 = refl(x, y);
      if (y >= 205) { const g = .3 + .15 * r0; return [g * .8, g * .95, g * 1.15, .1, .95, .85]; }                      // clerestory glass
      // behind the display glass: lit shelves and stock, a darker floor, the reflection over it
      // three shelves of stock: boxes, tins and bottles in muted colours, with gaps between
      const shelfI = Math.floor((y - 56) / 46), sh = (y - 56) % 46, slot = (x + shelfI * 37) >> 3, hs = hash(slot, shelfI, 186);
      const ih = 14 + Math.floor(hs * 22), gap = hash(slot, shelfI, 187) < .16, edge = ((x + shelfI * 37) & 7) === 0;
      let r = .17 + .06 * shelf(x, y), g = .16 + .05 * shelf(x, y), b = .15 + .05 * shelf(x, y);
      if (sh < 3) { r = .6; g = .57; b = .52; }                                                                        // shelf edge
      else if (!gap && sh < 3 + ih && !edge) {
        const hue = hash(slot, shelfI, 188), sat = .25 + .3 * hash(slot, shelfI, 189), v = .38 + .3 * hs + (sh > ih - 2 ? .08 : 0);
        r = v * (1 + sat * Math.cos(hue * 6.28)); g = v * (1 + sat * Math.cos(hue * 6.28 - 2.1)); b = v * (1 + sat * Math.cos(hue * 6.28 + 2.1));
        if (stock(x, y)[0] < .12) { r *= .82; g *= .82; b *= .82; }   // a label or cap
      }
      const k = .25 + .2 * r0 * (1 - gy);                                                                              // the street reflected in the glass
      return [r * (1 - k) + .6 * k, g * (1 - k) + .7 * k, b * (1 - k) + .85 * k, .1, .95, sh < 3 ? .75 : .5];   // lit, with the stock still showing
    }, { emit: true, bump: 1 });
  }
  // Shop signs (v17.8): 16 rows of lettering, one name a row, in a 5×7 capital font. A sign shows
  // one row (picked by its offset); the letters are pale on the fascia colour and light up at night.
  {
    const WORDS = ['BAKERY', 'DINER', 'HARDWARE', 'PHARMACY', 'BOOKS', 'LAUNDRY', 'DELI', 'FLORIST', 'TAILOR', 'CAFE', 'GROCERY', 'PAWN', 'LIQUOR', 'SHOES', 'BARBER', 'PIZZA'];
    T.signText = material((x, y) => {
      const row = y >> 4, ry = 15 - (y & 15), w = WORDS[row], n = w.length, lw = n * 12 - 2, x0 = (256 - lw) >> 1;   // letters 10×14, 2 apart
      const lx = x - x0, ci = Math.floor(lx / 12), fx = lx - ci * 12, fy = ry - 1;
      let on = false;
      if (lx >= 0 && ci < n && fx < 10 && fy >= 0 && fy < 14) { const g = FONT5x7[w[ci]] || FONT5x7[' ']; on = g[(fy >> 1) * 5 + (fx >> 1)] === '1'; }
      return on ? [1.95, 1.92, 1.85, .9, .3, 1] : [1, 1, 1, .5, .2, 0];
    }, { emit: true, bump: .8 });
  }
  // Sign font (v18.1): the 5×7 capitals, digits and punctuation in a 16×16 grid of 16-texel cells
  // (character code − 32), each glyph 10×14 with the cell's y running up the letter. Cutout: only
  // the letters draw, in the polygon's colour, so one atlas letters every sign.
  T.font = material((x, y) => {
    const ci = (y >> 4) * 16 + (x >> 4), ch = String.fromCharCode(ci + 32), g = FONT5x7[ch];
    const lx = (x & 15) - 3, yy = y & 15;
    if (!g || lx < 0 || lx > 9 || yy < 1 || yy > 14) return [1, 1, 1, .5, .3, 0];
    const on = g[((14 - yy) >> 1) * 5 + (lx >> 1)] === '1';
    return [1, 1, 1, on ? .7 : .5, .3, on ? 1 : 0];
  }, { cutout: true, bump: .4 });
  // Graffiti (v18.1): eight tags in 128×64 cells, two across and four up. Each is a few slanted
  // bubble letters (fat strokes), a dark outline, a light highlight and the odd drip; cutout round
  // them, and the fill takes the polygon's colour.
  {
    const tags = [];
    for (let t = 0; t < 8; t++) {
      const r = rng(9100 + t * 31), n = 3 + Math.floor(r() * 3), caps = [], slant = .25 + r() * .3, w = 104 / n;
      for (let i = 0; i < n; i++) {
        const cx = 12 + w * (i + .5), base = 14 + r() * 6, top = 46 + r() * 10, rad = 5 + r() * 3;
        const k = Math.floor(r() * 4), L = cx - w * .32, R = cx + w * .32, sx = y => (y - 30) * slant;
        const seg = (x0, y0, x1, y1) => caps.push([x0 + sx(y0), y0, x1 + sx(y1), y1, rad]);
        if (k === 0) { seg(L, base, L, top); seg(L, top, R, top - 6); seg(R, top - 6, R, base); }            // an arch
        else if (k === 1) { seg(L, base, cx, top); seg(cx, top, R, base); seg(L + 4, (base + top) / 2, R - 4, (base + top) / 2); }   // an A
        else if (k === 2) { seg(R, top, L, top - 4); seg(L, top - 4, R, base + 4); seg(R, base + 4, L, base); }   // an S-ish zig
        else { seg(L, base, L, top); seg(L, top, R, (base + top) / 2 + 4); seg(R, (base + top) / 2 + 4, L, (base + top) / 2); }   // a P/R
      }
      const drips = []; for (let i = 0; i < 2 + Math.floor(r() * 4); i++) drips.push([12 + r() * 104, 6 + r() * 8, 1 + r() * .8]);
      tags.push({ caps, drips, hl: r() < .7 });
    }
    const dCap = (px, py, c) => { const [x0, y0, x1, y1, rad] = c, dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1, t = clamp(((px - x0) * dx + (py - y0) * dy) / l2, 0, 1); return Math.hypot(px - x0 - dx * t, py - y0 - dy * t) - rad; };
    T.graffiti = material((x, y) => {
      const tg = tags[(y >> 6) * 2 + (x >> 7)], px = x & 127, py = y & 63;
      let d = 1e9; for (const c of tg.caps) d = Math.min(d, dCap(px, py, c));
      for (const [dx, y0, w] of tg.drips) if (Math.abs(px - dx) < w && py > y0 && py < 20 && d < 22) d = Math.min(d, -.5);
      if (d > 2.4) return [1, 1, 1, .5, .1, 0];
      if (d > 0) return [.16, .15, .17, .55, .3, 1];                                       // outline
      let dh = 1e9; if (tg.hl) for (const c of tg.caps) dh = Math.min(dh, dCap(px + 1.6, py - 1.6, c));
      return dh < -3.2 ? [1.75, 1.75, 1.75, .6, .35, 1] : [1, 1, 1, .6, .3, 1];            // highlight, fill
    }, { cutout: true, bump: .5 });
  }
  // ---- floors indoors (v20.1) -------------------------------------------------------
  {
    const grain = F([2, 64], 91), fine = F([128, 256], 92), knot = cells(6, 93);
    T.planks = material((x, y) => {   // eight boards across the tile, butt joints staggered board by board
      const row = y >> 5, gy = y & 31, off = (row * 97) & 255, gx = (x + off) & 255, len = 128, seg = Math.floor((x + off) / len), jx = (x + off) % len;
      const tone = .86 + .2 * (((row * 31 + seg * 17) * 2654435761 >>> 0) % 1000) / 1000, k = knot(x, y);
      const streak = Math.sin((gy + 9 * grain(x, y)) * .9);   // grain lines along the board, wandering (seamless: gy repeats every board)
      let m = tone * (.92 + .07 * streak + .1 * (grain(x, y) - .5) + .06 * (fine(x, y) - .5)) * (k[0] < .05 ? .8 : 1);
      const seam = gy < 1 || jx < 1; if (seam) m *= .55; void gx;
      return [m * 1.02, m, m * .96, seam ? .05 : .55 + .05 * streak, .18, 1];
    }, { bump: .7 });
  }
  {
    const pile = F([128, 256], 94), mott = F([8, 16], 95);
    T.carpet = material((x, y) => { const m = .92 + .14 * (pile(x, y) - .5) + .08 * (mott(x, y) - .5); return [m, m, m, .4 + .3 * pile(x, y), .02, 1]; }, { bump: .5 });
  }
  {
    const nz = F([32, 64], 96), sp = F([128], 97);
    T.floorTile = material((x, y) => {   // 4×4 square tiles, thin pale grout
      const gx = x & 63, gy = y & 63, grout = gx < 2 || gy < 2, t = (((x >> 6) * 7 + (y >> 6) * 13) % 5) / 5;
      let m = .95 + .06 * t + .05 * (nz(x, y) - .5) + .03 * (sp(x, y) - .5); if (grout) m *= .82;
      return [m, m, m * .99, grout ? .2 : .6, grout ? .05 : .45, 1];
    }, { bump: .8 });
    T.checker = material((x, y) => {   // black and white diner floor: two squares each way
      const dark = ((x >> 7) + (y >> 7)) & 1, gx = x & 127, gy = y & 127, edge = gx < 2 || gy < 2;
      let m = dark ? .16 : 1; m *= .97 + .04 * (nz(x, y) - .5); if (edge) m *= .85;
      return [m, m, m, .55, .5, 1];
    }, { bump: .4 });
  }
  // (v21.10) diamond plate: raised lozenges on steel, 32 to a tile each way, turned in a chequer (a tow truck's
  // deck at 1.2 m a tile: a lozenge about 3 cm long). The tops are worn bright; dirt sits between them.
  {
    const dirt = F([4, 8, 16], 151), mott = F([32, 64], 152);
    T.plate = material((x, y) => {
      const cx = x >> 3, cy = y >> 3, u = (x & 7) + .5 - 4, v = (y & 7) + .5 - 4, s = (cx + cy) & 1 ? 1 : -1;
      const a = (u + s * v) * .7071, b = (v - s * u) * .7071, d = Math.abs(a) / 3.1 + Math.abs(b) / 1.05;   // a lozenge along one diagonal
      const top = smooth(clamp((1 - d) / .35, 0, 1)), dr = clamp((dirt(x, y) - .45) * 2.2, 0, 1) * (1 - top);
      const m = (.86 + .1 * (mott(x, y) - .5) + .12 * top) * (1 - .35 * dr);
      return [m, m * .99, m * .97, .35 + .5 * top, .3 + .3 * top - .2 * dr, 1];
    }, { bump: 1.2 });
  }
  // (v21.11) spray-on bed liner: a fine, rough grain, a few softer blotches, and flat-topped ribs every 15 cm
  // (eight to a 1.2 m tile, across u: the pickup's floor maps u across the bed so they run along it)
  {
    const grain = F([128, 256], 161), blot = F([8, 16], 162);
    T.liner = material((x, y) => {
      const p = (x & 31) + .5, e = Math.min(smooth(clamp(p / 3, 0, 1)), smooth(clamp((14 - p) / 3, 0, 1)));   // a rib 14 texels wide, 3-texel slopes
      const sp = hash(x, y, 163), g = grain(x, y), b = blot(x, y);
      const m = (.92 + .22 * (g - .5) + .08 * (sp - .5) + .1 * (b - .5)) * (1 + .08 * e);
      return [m, m, m * 1.02, .3 + .45 * e + .12 * (g - .5) + .05 * sp, .1 + .06 * e * (1 - b), 1];
    }, { bump: 1 });
  }
  return T;
}
