// Port Meridian — procedural material library (v9.2).
// Every material is generated at 256×256 and tiles seamlessly. Each texel has:
//   colour multiplier (≈1.0 average, applied over the polygon's own colour),
//   height (→ tangent-space normal map), gloss, and an optional cutout/emission mask.
// The GPU renderer uploads colour + "material" (normal.xy, gloss, cavity AO) arrays.
// The software renderer gets the colour mips box-filtered down to the original 64×64.
const SIZE = 256, SOFT = 64;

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

// fn(x, y) → [r, g, b, height 0..1, gloss 0..1, mask 0..1]
function material(fn, { cutout = false, emit = false, bump = 1 } = {}) {
  const N = SIZE * SIZE, col = new Float32Array(N * 3), hgt = new Float32Array(N), gls = new Float32Array(N), msk = new Float32Array(N);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const o = fn(x, y), i = y * SIZE + x;
    col[i * 3] = o[0]; col[i * 3 + 1] = o[1]; col[i * 3 + 2] = o[2]; hgt[i] = o[3] ?? .5; gls[i] = o[4] ?? .05; msk[i] = o[5] ?? 1;
  }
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
  // ---- software mips: box-filter to 64×64, then halve down to 1×1 (same layout as v8)
  const mips = []; const f = SIZE / SOFT;
  let size = SOFT, cc = new Float32Array(SOFT * SOFT * 3), aa = cutout ? new Float32Array(SOFT * SOFT) : null, ee = emit ? new Float32Array(SOFT * SOFT) : null;
  for (let y = 0; y < SOFT; y++) for (let x = 0; x < SOFT; x++) {
    let r = 0, g = 0, b = 0, m = 0;
    for (let j = 0; j < f; j++) for (let k = 0; k < f; k++) { const i = (y * f + j) * SIZE + x * f + k; r += col[i * 3]; g += col[i * 3 + 1]; b += col[i * 3 + 2]; m += msk[i]; }
    const n = f * f, o = y * SOFT + x; cc[o * 3] = r / n; cc[o * 3 + 1] = g / n; cc[o * 3 + 2] = b / n; if (aa) aa[o] = m / n; if (ee) ee[o] = m / n;
  }
  for (;;) {
    mips.push({ size, mask: size - 1, c: cc, a: aa ? Uint8Array.from(aa, v => v >= .5 ? 1 : 0) : null, e: ee ? Uint8Array.from(ee, v => Math.round(clamp(v, 0, 1) * 255)) : null });
    if (size === 1) break;
    const ns = size >> 1, nc = new Float32Array(ns * ns * 3), na = aa ? new Float32Array(ns * ns) : null, ne = ee ? new Float32Array(ns * ns) : null;
    for (let y = 0; y < ns; y++) for (let x = 0; x < ns; x++) {
      const o = y * ns + x, q0 = 2 * y * size + 2 * x, q = [q0, q0 + 1, q0 + size, q0 + size + 1];
      for (let k = 0; k < 3; k++) nc[o * 3 + k] = (cc[q[0] * 3 + k] + cc[q[1] * 3 + k] + cc[q[2] * 3 + k] + cc[q[3] * 3 + k]) / 4;
      if (na) na[o] = (aa[q[0]] + aa[q[1]] + aa[q[2]] + aa[q[3]]) / 4;
      if (ne) ne[o] = (ee[q[0]] + ee[q[1]] + ee[q[2]] + ee[q[3]]) / 4;
    }
    size = ns; cc = nc; aa = na; ee = ne;
  }
  return { mips, maxL: mips.length - 1, cutout, gl: { size: SIZE, color, mat } };
}

export function buildMaterials() {
  const n = (f, s) => noise(f, s), F = (f, s) => fbm(f, s);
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
      const p = leaf(x, y), a = p[2] * 6.283, dx = Math.cos(a), dy = Math.sin(a);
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
  {
    const dirt = F([4, 8, 16], 141), brickN = F([64, 128], 142);
    T.facadeBrick = material((x, y) => {
      const bay = x >> 6, fl = y >> 6, cx = x & 63, cy = y & 63, lit = hash(bay, fl, 11) < .42, curtain = hash(bay, fl, 12);
      const grime = .08 * (dirt(x, y) - .5) - .07 * (1 - cy / 63) * 0;
      // string course at each floor line
      if (cy < 4) return [1.16 + grime, 1.13 + grime, 1.06 + grime, .8, .06, 0];
      // window: opening 16..47 × 18..53, sill below, lintel above
      if (cx >= 14 && cx <= 49 && cy >= 15 && cy <= 56) {
        if (cy <= 17) return [1.18, 1.16, 1.1, .95, .1, 0];                               // stone sill (projects)
        if (cy >= 54) return [1.1, 1.08, 1.02, .75, .06, 0];                              // lintel
        if (cx <= 16 || cx >= 47 || cy <= 20 || cy >= 51 || (cx >= 31 && cx <= 32) || cy === 36) return [1.2, 1.2, 1.18, .45, .35, 0]; // frame + mullion/transom
        const gy = (cy - 21) / 30, sky = .26 + .2 * gy;
        let r = sky * .78, g = sky * .95, b = sky * 1.25;
        if (curtain < .35 && cy > 40) { r = .7; g = .62; b = .5; }                          // drawn blind
        else if (curtain > .8) { const s = cx < 31 ? 1 : 0; if (s) { r = .55; g = .45; b = .38; } } // half curtain
        return [r, g, b, .12, curtain < .35 && cy > 40 ? .2 : .92, lit ? 1 : 0];
      }
      // brick courses with stretcher bond
      const course = y >> 2, off = (course & 1) * 6, mortar = (y & 3) === 0 || ((x + off) % 12) === 0;
      if (mortar) return [1.12 + grime, 1.1 + grime, 1.05 + grime, .25, .04, 0];
      const t = .88 + .2 * (hash((x + off) / 12 | 0, course, 143) - .5) + .07 * (brickN(x, y) - .5) + grime;
      return [t * 1.03, t, t * .96, .62 + .08 * brickN(x, y), .05, 0];
    }, { emit: true, bump: 1.3 });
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
    T.facadeIndustrial = material((x, y) => {
      const cx = x & 63, cy = y & 63;
      if (cy >= 40 && cy <= 54 && cx >= 6 && cx <= 57) {
        if (cy === 40 || cy === 54 || cx === 6 || cx === 57 || (cx & 15) === 0) return [1.1, 1.1, 1.05, .6, .3, 0];
        return [.3, .36, .42, .1, .85, hash(x >> 6, y >> 6, 31) < .25 ? 1 : 0];
      }
      const rib = Math.sin(x / SIZE * Math.PI * 64), r = clamp((rust(x, y) - .58) * 3 * (1 - cy / 80), 0, 1);
      const m = .9 + .1 * rib - (cy < 2 ? .14 : 0);
      return [m * (1 + .22 * r), m * (1 - .04 * r), m * (1.02 - .22 * r), .5 + .45 * rib, .35 - .25 * r, 0];
    }, { emit: true, bump: 1.2 });
  }
  {
    T.shopfront = material((x, y) => {
      const gx = x & 127;
      if (y < 14) return [.5, .5, .52, .7, .2, 0];                                          // kick plate
      if (y >= 224) return [1, 1, 1, .6, .2, 0];                                            // sign band
      if (gx < 6 || y < 18 || (y >= 166 && y <= 170) || y >= 218) return [.45, .45, .47, .7, .5, 0]; // frame
      if (gx >= 80 && gx <= 110 && y < 166) { if (gx <= 83 || gx >= 107 || y >= 162) return [.4, .4, .42, .7, .5, 0]; return [.22, .25, .3, .2, .85, .7]; } // door
      const g = .32 + .18 * (y - 14) / 208;
      return [g * .85, g * .95, g * 1.1, .1, .95, .95];
    }, { emit: true, bump: 1 });
  }
  return T;
}
