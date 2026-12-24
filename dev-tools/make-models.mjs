// Generates the vehicle model files (binary glTF 2.0) from the same profiles the built-in drawing uses:
//   node dev-tools/make-models.mjs            writes apps/client/public/models/*.glb and index.json
// Each lofted vehicle is written twice: <type>.glb, and <type>-far.glb, the same body at lower detail for
// vehicles beyond FAR_FROM metres (index.json: far). See docs/RENDERER-DESIGN.md, step 4, 'Distant vehicles'.
// The coupe has three (v24.3: <type>-mid.glb from MID_FROM metres), from its own builder, coupe.mjs.
// The models are made by code so they can be regenerated and improved here; the game only ever reads the
// files (apps/client/src/gltf.js), so a hand-made .glb with the same node and material names drops in.
//
// Conventions the game reads (see apps/client/src/gltf.js and docs/RENDERER-DESIGN.md, step 4):
//   nodes      "body" · "wheel_<axle>_<l|r>" (its origin is the wheel's centre; it spins about its local X)
//   materials  "paint" (takes the vehicle's colour) · "hub" (takes its wheel style) · "glass" · "lamp_head" ·
//              "lamp_tail" · "sign" · "chrome" · "beacon_l" and "beacon_r" (the tow truck's light bar) · anything
//              else is drawn in its own colour. A material with `tex` names one of the game's materials
//              (textures.js): its polygons carry texture coordinates in tiles, and the file says the name in
//              the material's extras (pmTexture). The far models leave both out.
// Built in the game's vehicle frame (x forward, y right, z up, 1 unit = 0.1 m) and written in glTF's
// (metres, Y up, front +Z).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILES, doorSpan } from '../apps/client/src/vehicle-shapes.js';
import { specOf } from '../packages/engine/src/world.js';
import { KINDS } from '../apps/client/src/gltf.js';
import { coupe } from './coupe.mjs';
import * as everyday from './everyday.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/client/public/models');
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
// name → sRGB colour, alpha, metallic, roughness, emissive
const MATERIALS = {
  paint: { c: [1, 1, 1], m: .35, r: .35 }, hub: { c: [1, 1, 1], m: .8, r: .35 },
  glass: { c: [22 / 255, 32 / 255, 38 / 255], a: .82, m: 0, r: .08 },
  trim: { c: hex('#1e2224'), m: 0, r: .8 }, bumper: { c: hex('#2a2f31'), m: 0, r: .7 }, tyre: { c: [26 / 255, 30 / 255, 32 / 255], m: 0, r: .95 },
  chrome: { c: hex('#c9d0d3'), m: 1, r: .2 }, plate: { c: [232 / 255, 228 / 255, 208 / 255], m: 0, r: .6 },
  lamp_head: { c: hex('#e9e1bb'), m: 0, r: .2, e: hex('#fff4d0') }, lamp_tail: { c: hex('#a8150f'), m: 0, r: .3, e: hex('#ff5040') },
  sign: { c: hex('#c98b2a'), m: 0, r: .5, e: hex('#ffb347') },
  cargo: { c: hex('#a9b4b2'), m: .2, r: .6, tex: 'metal' }, cargo_top: { c: hex('#bcc5c2'), m: .2, r: .6, tex: 'metal' }, chassis: { c: hex('#22282a'), m: 0, r: .9 },
  shutter: { c: hex('#b4bdbb'), m: .2, r: .6, tex: 'metal' }, deck: { c: hex('#7d8386'), m: .6, r: .45, tex: 'plate' },
  boom: { c: hex('#c9a23a'), m: 0, r: .55 }, rail: { c: hex('#9aa3a6'), m: .7, r: .4 },
  liner: { c: hex('#26292b'), m: 0, r: .9, tex: 'liner' }, mirror: { c: hex('#9fb3bd'), m: 1, r: .05 },   // (v21.11) the pickup's bed; mirror glass (shiny, not see-through)
  beacon_l: { c: hex('#7a5410'), m: 0, r: .3 }, beacon_r: { c: hex('#7a5410'), m: 0, r: .3 },
  carbon: { c: hex('#15181a'), m: 0, r: .4 }, lens_dark: { c: hex('#0b0d0f'), m: 0, r: .1 }, reflector: { c: hex('#dfe5e8'), m: 1, r: .1 },   // (v24.3) the coupe's
  lamp_amber: { c: hex('#ffa22e'), m: 0, r: .2 }, lamp_house: { c: hex('#aab4b8'), m: 1, r: .2 }, lamp_clear: { c: hex('#c9cfd0'), m: 0, r: .2 },   // (v24.4) indicators, the bright back of a headlamp, a reversing lamp
  rotor: { c: hex('#80868a'), m: 1, r: .4 }, rim_dark: { c: hex('#23272a'), m: 1, r: .4 },
  well: { c: hex('#101315'), m: 0, r: 1 }, disc: { c: hex('#3a3f43'), m: .6, r: .5 },
  shade: { c: [1, 1, 1], m: .35, r: .5 }   // paint, darker: the arches and shut lines take the vehicle's colour times this part's own
};
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// A node: triangles per material, positions relative to the node's origin.
class Part {
  constructor(name, origin = [0, 0, 0]) { this.name = name; this.origin = origin; this.prims = new Map(); }
  prim(mat) { if (!MATERIALS[mat]) throw new Error('no material ' + mat); let p = this.prims.get(mat); if (!p) this.prims.set(mat, p = { pos: [], nrm: [], col: [], uv: [] }); return p; }
  // a convex polygon as a fan; n is one normal or one per corner; k darkens its colour (vertex colour); uv: per
  // corner texture coordinates in tiles (a textured material needs them; v21.10)
  poly(mat, pts, n, k = 1, uv = null) {
    const p = this.prim(mat), each = Array.isArray(n[0]);
    if (MATERIALS[mat].tex && !uv) throw new Error(mat + ' is textured: its polygons need texture coordinates');
    for (let i = 1; i < pts.length - 1; i++) for (const j of [0, i, i + 1]) {
      const q = pts[j], m = norm(each ? n[j] : n);
      p.pos.push(q[0] - this.origin[0], q[1] - this.origin[1], q[2] - this.origin[2]); p.nrm.push(m[0], m[1], m[2]); p.col.push(k, k, k);
      p.uv.push(uv ? uv[j][0] : 0, uv ? uv[j][1] : 0);
    }
  }
  // (v21.10) a box with texture coordinates projected on each face, `tile` units to a tile; `across`: the texture
  // runs up and down the sides (a roll-up door's slats) instead of along them
  boxT(mat, cx, cy, len, wid, z0, z1, tile, topMat = mat, faces = 'nsewtb', across = false) {
    const x0 = cx - len / 2, x1 = cx + len / 2, y0 = cy - wid / 2, y1 = cy + wid / 2, U = (a, b) => across ? [b / tile, a / tile] : [a / tile, b / tile];
    const f = (m, pts, n, uvf) => this.poly(m, pts, n, 1, pts.map(uvf));
    if (faces.includes('e')) f(mat, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], q => U(q[1], z1 - q[2]));
    if (faces.includes('w')) f(mat, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0], q => U(q[1], z1 - q[2]));
    if (faces.includes('n')) f(mat, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], q => U(q[0], z1 - q[2]));
    if (faces.includes('s')) f(mat, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], q => U(q[0], z1 - q[2]));
    if (faces.includes('t')) f(topMat, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], q => U(q[0], q[1]));
    if (faces.includes('b')) f(mat, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], q => U(q[0], q[1]));
  }
  // a beam of rectangular section from a to b (a boom, a cable), w across, h in the plane of a, b and up
  beam(mat, a, b, w, h) {
    const d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), side = norm([-d[1], d[0], 0].some(v => Math.abs(v) > 1e-6) ? [-d[1], d[0], 0] : [0, 1, 0]), up = norm([d[1] * side[2] - d[2] * side[1], d[2] * side[0] - d[0] * side[2], d[0] * side[1] - d[1] * side[0]]);
    const c = (p, s, t) => [p[0] + side[0] * s * w / 2 + up[0] * t * h / 2, p[1] + side[1] * s * w / 2 + up[1] * t * h / 2, p[2] + side[2] * s * w / 2 + up[2] * t * h / 2];
    for (const [s0, t0, s1, t1, n] of [[-1, -1, 1, -1, up.map(v => -v)], [1, -1, 1, 1, side], [1, 1, -1, 1, up], [-1, 1, -1, -1, side.map(v => -v)]]) this.poly(mat, [c(a, s0, t0), c(b, s0, t0), c(b, s1, t1), c(a, s1, t1)], n);
    this.poly(mat, [c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)], d); this.poly(mat, [c(a, -1, -1), c(a, 1, -1), c(a, 1, 1), c(a, -1, 1)], d.map(v => -v));
  }
  // a round prism along x (a fuel tank), n sides, with its ends
  cylX(mat, x0, x1, y, z, r, n = 12) {
    const ring = x => Array.from({ length: n }, (_, k) => { const t = k / n * 2 * Math.PI; return [x, y + Math.cos(t) * r, z + Math.sin(t) * r]; });
    const A = ring(x0), C = ring(x1), nn = Array.from({ length: n }, (_, k) => { const t = k / n * 2 * Math.PI; return [0, Math.cos(t), Math.sin(t)]; });
    for (let k = 0; k < n; k++) { const j = (k + 1) % n; this.poly(mat, [A[k], A[j], C[j], C[k]], [nn[k], nn[j], nn[j], nn[k]]); }
    this.poly(mat, A, [-1, 0, 0]); this.poly(mat, C, [1, 0, 0]);
  }
  // another part's triangles moved into this one (a dual wheel: two tyres that turn as one)
  merge(b) {
    const d = [0, 1, 2].map(k => b.origin[k] - this.origin[k]);
    for (const [m, p] of b.prims) { const q = this.prim(m); for (let i = 0; i < p.pos.length; i += 3) q.pos.push(p.pos[i] + d[0], p.pos[i + 1] + d[1], p.pos[i + 2] + d[2]); for (const v of p.nrm) q.nrm.push(v); for (const v of p.col) q.col.push(v); for (const v of p.uv) q.uv.push(v); }
    return this;
  }
  box(mat, cx, cy, len, wid, z0, z1, topMat = mat) {
    const x0 = cx - len / 2, x1 = cx + len / 2, y0 = cy - wid / 2, y1 = cy + wid / 2;
    this.poly(mat, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]); this.poly(mat, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0]);
    this.poly(mat, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]); this.poly(mat, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
    this.poly(topMat, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]); this.poly(mat, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
  }
}

// ---- the body: the profile extruded across the width, with rounded shoulders (blended normals) ----
// What the generator adds to a profile, per type: nose = how much the body narrows toward its ends,
// spokes = alloy wheels with that many spokes (0: a dished steel wheel), and a few fittings.
const STYLE = {
  sport: { nose: .15, spokes: 5, spoiler: true, lightbar: true, exhausts: 2 }, compact: { nose: .1, spokes: 0, exhausts: 1 },
  pickup: { nose: .07, spokes: 0, exhausts: 1 }, van: { nose: .07, spokes: 0, exhausts: 1 }, bus: { nose: .03, spokes: 0, exhausts: 0 }
};
const ARCH = 1.1;   // how far the wheel arch stands clear of the tyre
function profileBody(P, L, W) {
  const B = new Part('body'), pts = P.pts, n = pts.length;
  const hw = W / 2, hn = hw * (P.taper || .8), belt = P.belt, bot = P.bottom ?? 2, cL = P.chamfer ?? 1.4, cU = Math.min(1.1, hn * .12), R = P.wheel + ARCH;
  for (let i = 0; i < n - 1; i++) {
    const x0 = pts[i][0] * L, z0 = pts[i][1], x1 = pts[i + 1][0] * L, z1 = pts[i + 1][1];
    const cabin = Math.max(z0, z1) > belt + .01, bed = !!(P.bed && P.bed.includes(i)), flat = Math.abs(x1 - x0) > .01;
    const tl = Math.hypot(x1 - x0, z1 - z0) || 1, T = [-(z1 - z0) / tl, 0, (x1 - x0) / tl];   // the top surface's normal
    const lerp = (a, b, x) => a + (b - a) * (x - x0) / ((x1 - x0) || 1);
    // the flank between x0 and x1 up to top(x), in strips, leaving the wheel arches open
    const wall = (xa, xb, top, s, nTop) => {
      const xs = new Set([xa, xb]);
      for (const ax of P.axles) for (let k = 0; k <= 14; k++) { const x = ax * L + Math.cos(k / 14 * Math.PI) * R; if (x > xa + 1e-6 && x < xb - 1e-6) xs.add(x); }
      const cols = [...xs].sort((a, b) => a - b), low = x => { let z = bot; for (const ax of P.axles) { const d = x - ax * L; if (Math.abs(d) < R) z = Math.max(z, P.wheel + Math.sqrt(R * R - d * d)); } return Math.min(z, top(x)); };
      for (let k = 0; k < cols.length - 1; k++) {
        const a = cols[k], b = cols[k + 1], la = low(a), lb = low(b), ta = top(a), tb = top(b);
        if (ta - la < .01 && tb - lb < .01) continue;
        B.poly('paint', [[a, s * hw, la], [b, s * hw, lb], [b, s * hw, tb], [a, s * hw, ta]], [[0, s, 0], [0, s, 0], nTop, nTop]);
      }
    };
    for (const s of [-1, 1]) {
      const S = [0, s, 0], Bv = norm([0, s * .7, .7]), e1 = norm(add(S, Bv)), e2 = norm(add(Bv, T));
      if (!flat) continue;
      if (bed) {   // an open load bed: outer wall, a rim, an inner wall
        wall(x0, x1, x => lerp(z0, z1, x), s, S);
        B.poly('paint', [[x0, s * hw, z0], [x1, s * hw, z1], [x1, s * (hw - 1), z1], [x0, s * (hw - 1), z0]], [0, 0, 1]);
        B.poly('trim', [[x0, s * (hw - 1), 7.5], [x1, s * (hw - 1), 7.5], [x1, s * (hw - 1), z1], [x0, s * (hw - 1), z0]], [0, -s, 0]);
      } else if (!cabin) {   // wall (cut round the wheels), then the bevel up to the deck
        wall(x0, x1, x => lerp(z0 - cL, z1 - cL, x), s, e1);
        B.poly('paint', [[x0, s * hw, z0 - cL], [x1, s * hw, z1 - cL], [x1, s * (hw - cL), z1], [x0, s * (hw - cL), z0]], [e1, e1, e2, e2]);
      } else {
        wall(x0, x1, () => belt, s, S);
        if (hn < hw) B.poly('paint', [[x0, s * hn, belt], [x1, s * hn, belt], [x1, s * hw, belt], [x0, s * hw, belt]], [0, 0, 1]);
        const u0 = Math.max(belt, z0 - cU), u1 = Math.max(belt, z1 - cU), lerpU = x => u0 + (u1 - u0) * (x - x0) / (x1 - x0);
        const g0 = belt + (P.gb ?? .6), g1 = Math.min(z0, z1) - Math.max(P.gt ?? 1.2, cU + .3), gx0 = x0 + .8, gx1 = x1 - .8, y = s * hn;
        if (P.side.includes(i) && g1 > g0 && gx1 > gx0) {   // a frame round the window, the glass set in a little
          B.poly('paint', [[x0, y, belt], [x1, y, belt], [x1, y, g0], [x0, y, g0]], S);
          B.poly('paint', [[x0, y, g1], [x1, y, g1], [x1, y, u1], [x0, y, u0]], [S, S, e1, e1]);
          B.poly('paint', [[x0, y, g0], [gx0, y, g0], [gx0, y, g1], [x0, y, g1]], S); B.poly('paint', [[gx1, y, g0], [x1, y, g0], [x1, y, g1], [gx1, y, g1]], S);
          const yi = s * (hn - .25);
          B.poly('glass', [[gx0, yi, g0], [gx1, yi, g0], [gx1, yi, g1], [gx0, yi, g1]], S);
          B.poly('trim', [[gx0, y, g0], [gx1, y, g0], [gx1, yi, g0], [gx0, yi, g0]], [0, 0, 1]); B.poly('trim', [[gx0, y, g1], [gx1, y, g1], [gx1, yi, g1], [gx0, yi, g1]], [0, 0, -1]);
          B.poly('trim', [[gx0, y, g0], [gx0, y, g1], [gx0, yi, g1], [gx0, yi, g0]], [1, 0, 0]); B.poly('trim', [[gx1, y, g0], [gx1, y, g1], [gx1, yi, g1], [gx1, yi, g0]], [-1, 0, 0]);
        } else B.poly('paint', [[x0, y, belt], [x1, y, belt], [x1, y, u1], [x0, y, u0]], [S, S, e1, e1]);
        B.poly('paint', [[x0, y, u0], [x1, y, u1], [x1, s * (hn - cU), z1], [x0, s * (hn - cU), z0]], [e1, e1, e2, e2]);
      }
    }
    if (bed) { B.poly('trim', [[x0, -hw + 1, 7.5], [x1, -hw + 1, 7.5], [x1, hw - 1, 7.5], [x0, hw - 1, 7.5]], [0, 0, 1]); continue; }
    // the top: bonnet, windscreen, roof, back light, boot
    const wd = cabin ? hn - cU : hw - cL, eL = norm(add(norm([0, -.7, .7]), T)), eR = norm(add(norm([0, .7, .7]), T)), round = flat && Math.abs(T[2]) > .3;
    if (P.glass.includes(i)) {
      const pw = 1.7;
      B.poly('paint', [[x0, -wd, z0], [x1, -wd, z1], [x1, -wd + pw, z1], [x0, -wd + pw, z0]], [eL, eL, T, T]); B.poly('paint', [[x0, wd - pw, z0], [x1, wd - pw, z1], [x1, wd, z1], [x0, wd, z0]], [T, T, eR, eR]);
      B.poly('glass', [[x0, -wd + pw, z0], [x1, -wd + pw, z1], [x1, wd - pw, z1], [x0, wd - pw, z0]], T);
    } else if (round) {   // three strips, so only the shoulders curve and the middle stays flat
      const m = wd * .72;
      B.poly('paint', [[x0, -wd, z0], [x1, -wd, z1], [x1, -m, z1], [x0, -m, z0]], [eL, eL, T, T]); B.poly('paint', [[x0, -m, z0], [x1, -m, z1], [x1, m, z1], [x0, m, z0]], T);
      B.poly('paint', [[x0, m, z0], [x1, m, z1], [x1, wd, z1], [x0, wd, z0]], [T, T, eR, eR]);
    } else B.poly('paint', [[x0, -wd, z0], [x1, -wd, z1], [x1, wd, z1], [x0, wd, z0]], T);
  }
  // end caps along the bevelled outline (split at the belt where the glasshouse narrows)
  const cap = (x, zt, nx, frontGlass) => {
    const N = [nx, 0, 0];
    if (zt <= belt + .01) { B.poly('paint', [[x, hw, bot], [x, -hw, bot], [x, -hw, zt - cL], [x, -hw + cL, zt], [x, hw - cL, zt], [x, hw, zt - cL]], N); return; }
    B.poly('paint', [[x, hw, bot], [x, -hw, bot], [x, -hw, belt], [x, hw, belt]], N);
    B.poly('paint', [[x, hn, belt], [x, -hn, belt], [x, -hn, zt - cU], [x, -hn + cU, zt], [x, hn - cU, zt], [x, hn, zt - cU]], N);
    if (frontGlass) B.poly('glass', [[x + .2 * nx, -hn + 1.2, belt - 3], [x + .2 * nx, hn - 1.2, belt - 3], [x + .2 * nx, hn - 1.2, zt - 1.5], [x + .2 * nx, -hn + 1.2, zt - 1.5]], N);
  };
  const xr = pts[0][0] * L, xf = pts[n - 1][0] * L;
  cap(xr, pts[0][1], -1, false); cap(xf, pts[n - 1][1], 1, !!P.frontGlass);
  B.poly('trim', [[xr, -hw, bot], [xf, -hw, bot], [xf, hw, bot], [xr, hw, bot]], [0, 0, -1]);
  // the wheel wells: a dark liner round each opening, a back wall, and a lip on the arch
  const depth = 5.4;
  for (const s of [-1, 1]) for (const ax of P.axles) {
    const cx = ax * L, yo = s * hw, yi = s * (hw - depth), out = [[cx + R, bot]];
    for (let k = 0; k <= 14; k++) { const t = k / 14 * Math.PI; out.push([cx + Math.cos(t) * R, P.wheel + Math.sin(t) * R]); }
    out.push([cx - R, bot]);
    for (let k = 0; k < out.length - 1; k++) {
      const a = out[k], b = out[k + 1], na = norm([cx - a[0], 0, P.wheel - a[1]]), nb = norm([cx - b[0], 0, P.wheel - b[1]]);
      B.poly('well', [[a[0], yo, a[1]], [b[0], yo, b[1]], [b[0], yi, b[1]], [a[0], yi, a[1]]], [na, nb, nb, na]);
    }
    B.poly('well', out.map(q => [q[0], yi, q[1]]), [0, s, 0]);
    for (let k = 1; k < out.length - 2; k++) {   // the lip, standing a little proud
      const a = out[k], b = out[k + 1], ra = norm([a[0] - cx, 0, a[1] - P.wheel]), rb = norm([b[0] - cx, 0, b[1] - P.wheel]), lip = .55;
      const A2 = [a[0] + ra[0] * lip, a[1] + ra[2] * lip], B2 = [b[0] + rb[0] * lip, b[1] + rb[2] * lip];
      B.poly('paint', [[a[0], yo + s * .3, a[1]], [b[0], yo + s * .3, b[1]], [B2[0], yo + s * .02, B2[1]], [A2[0], yo + s * .02, A2[1]]], [[0, s, 0], [0, s, 0], norm([rb[0] * .7, s * .7, rb[2] * .7]), norm([ra[0] * .7, s * .7, ra[2] * .7])]);
      B.poly('well', [[a[0], yo + s * .3, a[1]], [b[0], yo + s * .3, b[1]], [b[0], yo, b[1]], [a[0], yo, a[1]]], [[-ra[0], 0, -ra[2]], [-rb[0], 0, -rb[2]], [-rb[0], 0, -rb[2]], [-ra[0], 0, -ra[2]]]);
    }
  }
  return B;
}

// ---- a wheel: a tyre with rounded shoulders, a dished rim, a hub. Local origin at its centre; s = side ----
function wheel(name, cx, s, hw, r, spokes = 0, wid = 4, far = false) {
  const yi = s * (hw - wid + .6), yo = s * (hw + .6), Wp = new Part(name, [cx, (yi + yo) / 2, r]), N = far ? 10 : 24, sh = Math.min(.9, r * .2);
  const ring = (y, rad) => Array.from({ length: N }, (_, k) => { const t = k / N * 2 * Math.PI; return [cx + Math.cos(t) * rad, y, r + Math.sin(t) * rad]; });
  const rn = (ny, k) => Array.from({ length: N }, (_, j) => { const t = j / N * 2 * Math.PI; return norm([Math.cos(t) * k, ny, Math.sin(t) * k]); });
  if (far) {   // the far model: one band of tread, the inner face, the sidewall and a plain hub disc
    const A = ring(yi, r), C = ring(yo, r), tn = rn(0, 1), ro = ring(yo, r * .62);
    for (let k = 0; k < N; k++) { const j = (k + 1) % N; Wp.poly('tyre', [A[k], A[j], C[j], C[k]], [tn[k], tn[j], tn[j], tn[k]]); Wp.poly('tyre', [C[k], C[j], ro[j], ro[k]], [0, s, 0]); }
    Wp.poly('tyre', A, [0, -s, 0]); Wp.poly('hub', ro, [0, s, 0]);
    return Wp;
  }
  // across the tread: inner wall edge, inner shoulder, outer shoulder, outer wall edge
  const rows = [[yi, r - sh, rn(-s * .7, .7)], [yi + s * sh, r, rn(-s * .25, 1)], [yo - s * sh, r, rn(s * .25, 1)], [yo, r - sh, rn(s * .7, .7)]].map(([y, rad, nn]) => ({ p: ring(y, rad), n: nn }));
  for (let a = 0; a < rows.length - 1; a++) for (let k = 0; k < N; k++) { const j = (k + 1) % N, A = rows[a], C = rows[a + 1]; Wp.poly('tyre', [A.p[k], A.p[j], C.p[j], C.p[k]], [A.n[k], A.n[j], C.n[j], C.n[k]]); }
  Wp.poly('tyre', ring(yi, r - sh), [0, -s, 0]);   // the inner face
  // the outer sidewall down to the rim, the rim dished in, the hub cap standing proud
  const rimR = r * .62, side = ring(yo, r - sh), rimO = ring(yo, rimR), rimI = ring(yo - s * .7, rimR * .86), capO = ring(yo - s * .7, rimR * .5), capT = ring(yo + s * .25, rimR * .34);
  const quads = (m, A, C, nA, nC) => { for (let k = 0; k < N; k++) { const j = (k + 1) % N; Wp.poly(m, [A[k], A[j], C[j], C[k]], [nA[k], nA[j], nC[j], nC[k]]); } };
  const flatN = Array(N).fill([0, s, 0]);
  quads('tyre', side, rimO, flatN, flatN); quads('hub', rimO, rimI, rn(s * .5, -.8), rn(s * .5, -.8));
  if (!spokes) {   // a steel wheel: a dished disc and a hub cap
    quads('hub', rimI, capO, flatN, flatN); quads('hub', capO, capT, rn(s * .6, .8), rn(s * .6, .8)); Wp.poly('hub', capT, [0, s, 0]);
    return Wp;
  }
  // an alloy: the brake disc seen between the spokes, the spokes standing proud of it, a centre cap
  const yd = yo - s * 1.3, ys = yo - s * .15, ri = rimR * .86, pt = (y, rad, t) => [cx + Math.cos(t) * rad, y, r + Math.sin(t) * rad];
  quads('well', rimI, ring(yd, ri), rn(s * .3, -.9), rn(s * .3, -.9)); Wp.poly('disc', ring(yd, ri), [0, s, 0]);
  for (let k = 0; k < spokes; k++) {
    const t = k / spokes * 2 * Math.PI + .3, w0 = .34, w1 = .15, r0 = rimR * .22;
    const f = [pt(ys, r0, t - w0), pt(ys, ri, t - w1), pt(ys, ri, t + w1), pt(ys, r0, t + w0)], bk = [pt(yd, r0, t - w0), pt(yd, ri, t - w1), pt(yd, ri, t + w1), pt(yd, r0, t + w0)];
    Wp.poly('hub', f, [0, s, 0]);
    Wp.poly('hub', [f[0], f[1], bk[1], bk[0]], [Math.sin(t - .25), s * .3, -Math.cos(t - .25)]); Wp.poly('hub', [f[3], f[2], bk[2], bk[3]], [-Math.sin(t + .25), s * .3, Math.cos(t + .25)]);
  }
  const c0 = ring(ys, rimR * .27), c1 = ring(yo + s * .2, rimR * .2); quads('hub', ring(yd, rimR * .27), c0, rn(0, 1), rn(0, 1)); quads('hub', c0, c1, rn(s * .6, .8), rn(s * .6, .8)); Wp.poly('hub', c1, [0, s, 0]);
  return Wp;
}

// ---- the fittings round a body: bumpers, grille, plate, lamps, mirrors, shut lines, strip, handles ----
function fittings(B, type, P, L, W) {
  const hw = W / 2, truck = type === 'truck', bus = type === 'bus', bot = P.bottom ?? 2, St = STYLE[type] || {};
  B.box('bumper', L / 2 - 1.2, 0, 3.2, W + .8, 2.5, 5.8); if (!truck) B.box('bumper', -L / 2 + 1.2, 0, 3.2, W + .8, 2.5, 5.8);
  const xf = L / 2 + .45, xr = -L / 2 - .45, [f0, f1, r0, r1] = P.lz;
  // a lamp: the lens set back in a chrome surround
  const lamp = (mat, x, nx, ya, yb, z0, z1) => {
    const y0 = Math.min(ya, yb), y1 = Math.max(ya, yb), e = .28, xi = x - nx * .22, N = [nx, 0, 0];
    B.poly(mat, [[xi, y0 + e, z0 + e], [xi, y1 - e, z0 + e], [xi, y1 - e, z1 - e], [xi, y0 + e, z1 - e]], N);
    for (const [a, b, c, d] of [[y0, y1, z0, z0 + e], [y0, y1, z1 - e, z1], [y0, y0 + e, z0 + e, z1 - e], [y1 - e, y1, z0 + e, z1 - e]]) B.poly('chrome', [[x, a, c], [x, b, c], [x, b, d], [x, a, d]], N);
  };
  // the grille: a dark recess with chrome bars across it
  { const gw = W * .14, n = 3; B.poly('trim', [[xf - .2, -gw, f0], [xf - .2, gw, f0], [xf - .2, gw, f1], [xf - .2, -gw, f1]], [1, 0, 0]);
    for (let k = 0; k < n; k++) { const z = f0 + (f1 - f0) * (k + .5) / n; B.poly('chrome', [[xf, -gw, z - .12], [xf, gw, z - .12], [xf, gw, z + .12], [xf, -gw, z + .12]], [1, 0, 0]); } }
  if (!truck) { B.poly('chrome', [[xr, -2.9, r0 - .15], [xr, 2.9, r0 - .15], [xr, 2.9, r1 + .15], [xr, -2.9, r1 + .15]], [-1, 0, 0]); B.poly('plate', [[xr - .05, -2.6, r0 + .1], [xr - .05, 2.6, r0 + .1], [xr - .05, 2.6, r1 - .1], [xr - .05, -2.6, r1 - .1]], [-1, 0, 0]); }
  for (const s of [-1, 1]) {
    lamp('lamp_head', xf, 1, s * W * .38, s * W * .18, f0, f1);
    if (!truck) lamp('lamp_tail', xr, -1, s * W * .42, s * W * .22, r0, r1);
    const mz = bus ? 20 : P.belt; B.box(bus ? 'bumper' : 'paint', P.mirror * L, s * (hw + 1.1), 1.3, 1.9, mz + .9, mz + 2.4);
  }
  if (St.lightbar) { const z = (r0 + r1) / 2; B.poly('lamp_tail', [[xr, -W * .22, z - .22], [xr, W * .22, z - .22], [xr, W * .22, z + .22], [xr, -W * .22, z + .22]], [-1, 0, 0]); }
  for (let k = 0; k < (St.exhausts || 0); k++) {   // tail pipes under the rear bumper
    const y = St.exhausts === 1 ? -hw * .55 : (k ? 1 : -1) * hw * .5, rad = .62, x0 = -L / 2 - .1, x1 = -L / 2 - 1.05, z = 2.3, N = 10, ring = x => Array.from({ length: N }, (_, j) => { const t = j / N * 2 * Math.PI; return [x, y + Math.cos(t) * rad, z + Math.sin(t) * rad]; });
    const A = ring(x0), C = ring(x1), nn = Array.from({ length: N }, (_, j) => { const t = j / N * 2 * Math.PI; return [0, Math.cos(t), Math.sin(t)]; });
    for (let j = 0; j < N; j++) { const q = (j + 1) % N; B.poly('chrome', [A[j], A[q], C[q], C[j]], [nn[j], nn[q], nn[q], nn[j]]); }
    B.poly('well', ring(x1 + .2).map(p => [p[0], y + (p[1] - y) * .8, z + (p[2] - z) * .8]), [-1, 0, 0]);
  }
  if (St.spoiler) {   // a lip wing on two stalks over the tail
    const x0 = -L / 2 + .6, x1 = -L / 2 + 4.2, zd = P.pts[0][1] + (P.pts[1][1] - P.pts[0][1]) * .5, zt = zd + 2.1, w = hw * .84;
    B.box('paint', (x0 + x1) / 2, 0, x1 - x0, w * 2, zt, zt + .45); for (const s of [-1, 1]) B.box('bumper', (x0 + x1) / 2 + .3, s * w * .7, 1.4, .5, zd - .6, zt);
  }
  if (bus) B.poly('sign', [[L / 2 + .5, -W * .3, 29.5], [L / 2 + .5, W * .3, 29.5], [L / 2 + .5, W * .3, 31.6], [L / 2 + .5, -W * .3, 31.6]], [1, 0, 0]);
  if (truck || bus) return;
  const cab = cabinSpan(P, L), front = P.axles[1] * L - P.wheel - 2.2, rear = P.axles[0] * L + P.wheel + 2.2, mid = (front + rear) / 2, dz = P.belt - .4;
  const cuts = type === 'van' || type === 'pickup' ? [front, mid] : [front, cab ? cab.d0 : mid, ...(type === 'compact' ? [rear] : [])];
  for (const s of [-1, 1]) {
    const y = s * (hw + .07), S = [0, s, 0];
    for (const sx of cuts) B.poly('shade', [[sx - .2, y + s * .02, bot + 1.2], [sx + .2, y + s * .02, bot + 1.2], [sx + .2, y + s * .02, dz], [sx - .2, y + s * .02, dz]], S, .5);
    { const a = P.axles[0] * L + P.wheel + ARCH + 1, b = P.axles[1] * L - P.wheel - ARCH - 1;   // the rubbing strip, between the arches
      B.poly('chrome', [[a, y + s * .03, P.belt - 2.6], [b, y + s * .03, P.belt - 2.6], [b, y + s * .03, P.belt - 2.1], [a, y + s * .03, P.belt - 2.1]], S); }
    for (const hx of (type === 'compact' ? [cuts[1] + 2.4, cuts[2] + 2.4] : [cuts[1] + 2.4])) B.poly('bumper', [[hx, y + s * .05, P.belt - 1.6], [hx + 2.6, y + s * .05, P.belt - 1.6], [hx + 2.6, y + s * .05, P.belt - .9], [hx, y + s * .05, P.belt - .9]], S);
  }
}
// where the driver's door starts (as the built-in drawing works it out, for the shut line)
function cabinSpan(P, L) {
  const xs = P.pts.filter(p => p[1] > P.belt + .01).map(p => p[0] * L); if (!xs.length) return null;
  const cx0 = Math.min(...xs), cx1 = Math.max(...xs); return { d0: cx0 + (cx1 - cx0) * .28 };
}

// ---- (v21.9) a lofted body: smooth cross-sections along the length, in place of the extruded profile ----
// The profile still gives the proportions (the roofline along the centre, the belt line, where the glass is),
// so the built-in cabin and driver fit inside. Every station along the length gets a cross-section through nine
// control points (floor, rocker, widest point, shoulder, glass base, roof rail, roof), blended between a bonnet
// shape and a glasshouse shape by how far the roofline stands above the belt; a spline through them makes
// the rows. Rows between glass base and rail are side glass, so the windows follow the roofline and the
// pillars rake with the screens; the centre rows are windscreen and back light where the profile says so.
const LOFT = {
  bus: { nose: .05, spokes: 0, exhausts: 0, crown: .5, doors: 0, tumble: .97, windows: 9.5, cabin: { width: .93, inset: 1.5 } },
  // (v21.10) the trucks: only the cab is lofted (cab: true); the load box and the deck are built round it
  truck: { nose: .05, spokes: 0, exhausts: 0, crown: .5, doors: 1, cab: true }, tow: { nose: .07, spokes: 0, exhausts: 0, crown: .6, doors: 1, cab: true }
};
const sstep = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
// far: the lower-detail body for distant vehicles (fewer stations, one row per control point, no shut lines,
// handles, aerial, tail pipes or grille bars, and no separate door)
function loftBody(type, P, L, W, far = false) {
  const B = new Part('body'), St = LOFT[type], hw = W / 2, belt = P.belt, bot = P.bottom ?? 2, taper = P.taper || .8, R = P.wheel + ARCH, K = far ? 1 : 3;
  const pts = P.pts.map(p => [p[0] * L, p[1]]), raw = x => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 0; i < pts.length - 1; i++) if (x <= pts[i + 1][0]) { const [x0, z0] = pts[i], [x1, z1] = pts[i + 1]; return x1 - x0 < .01 ? z1 : z0 + (z1 - z0) * (x - x0) / (x1 - x0); } return pts[pts.length - 1][1]; };
  const top = x => (raw(x - 1.6) + 2 * raw(x) + raw(x + 1.6)) / 4;   // the roofline, its corners eased
  const seg = i => [pts[i][0], pts[i + 1][0]], glassR = P.glass.map(seg), sideR = P.side.map(seg), bedR = (P.bed || []).map(seg);
  const inR = (rs, x, m = 0) => rs.some(([a, b]) => x >= a + m && x <= b - m);
  // the driver's door is where the game puts it (doorSpan); a four-door has a second door behind it
  const cab0 = Math.min(...pts.filter((p, i) => (i < pts.length - 1 && Math.max(p[1], pts[i + 1][1]) > belt + .01)).map(p => p[0])), [dr0, dr1] = doorSpan(type, P, L, cab0), SW = .13;
  const doorF = dr1, doorB = St.doors === 2 ? Math.max(P.axles[0] * L + R + .8, dr0 - (dr1 - dr0) * .8) : dr0;
  const pillars = St.doors === 2 ? [dr0] : [];   // a pillar between two doors
  if (St.windows) for (const [a, b] of sideR) { const n = Math.round((b - a) / St.windows); for (let k = 1; k < n; k++) pillars.push(a + (b - a) * k / n); }   // a row of windows
  const half = x => hw * (1 - St.nose * Math.abs(x / (L / 2)) ** 3);
  const D = St.doors && !far ? new Part('door_driver', [dr1, -half(dr1) * .975, 0]) : null;
  // stations: evenly spaced, plus the profile's own corners, the glass and pillar edges and the wheel arches
  const NS = far ? 10 : 40, NA = far ? 4 : 12, xs0 = []; for (let k = 0; k <= NS; k++) xs0.push(-L / 2 + L * k / NS);
  for (const p of pts) xs0.push(p[0]); for (const [a, b] of [...glassR, ...sideR, ...bedR]) xs0.push(a, b); for (const bp of pillars) xs0.push(bp - .7, bp + .7);
  for (const ax of P.axles) for (let k = 0; k <= NA; k++) xs0.push(ax * L + Math.cos(k / NA * Math.PI) * R);
  xs0.push(-L / 2 + 1.1, L / 2 - 1.1, -L / 2 + 3.4, L / 2 - 3.4);
  // shut lines: doors down the flank (behind the front arch, then a door length apart), bonnet and boot across the top
  const flankSeams = far ? [] : St.doors === 2 ? [doorF, dr0, doorB] : St.doors ? [doorF, doorB] : [];
  if (St.slider && !far) flankSeams.push(Math.max(P.axles[0] * L + R + .8, doorB - 13));
  const gs = glassR.slice().sort((a, b) => a[0] - b[0]), topSeams = [];
  if (gs.length && !far) { topSeams.push(gs[gs.length - 1][1] + .7); if (gs.length > 1 && !bedR.length) topSeams.push(gs[0][0] - .7); }
  for (const x of [...flankSeams, ...topSeams]) xs0.push(x - SW, x + SW);
  const xs = xs0.filter(x => x >= -L / 2 && x <= L / 2).sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > .2);
  // one cross-section (the right half, floor centre to roof centre) at x
  const section = x => {
    const t = Math.abs(x / (L / 2)), w = half(x), zt = top(x), g = sstep((zt - belt - .4) / 2.2), zb = bot + 1.1 * t ** 4, hn = w * taper;
    const zsh = Math.min(zt - .7, zt - 1.5 + (belt - (zt - 1.5)) * g), cr = St.crown, tb = St.tumble ?? .86, gb = Math.max(.5, P.gb ?? 0), gt = Math.max(.9, P.gt ?? 0);
    const C = [[0, zb], [w * .8, zb], [w * .96, zb + .9], [w, zb + (zsh - zb) * .5], [w * .975, zsh],
      [w * .9 + (hn - w * .9) * g, zsh + (zt - zsh) * .5 + (belt + gb - zsh - (zt - zsh) * .5) * g], [w * .72 + (hn * tb - w * .72) * g, zt - .5 * cr - (gt - .5 * cr) * g],
      [w * .4 + (hn * (tb - .08) - w * .4) * g, zt - .18 * cr - .3 * g], [0, zt]];
    const out = [], n = C.length;
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < K; k++) {   // Catmull-Rom through the control points
      const p0 = C[Math.max(0, i - 1)], p1 = C[i], p2 = C[i + 1], p3 = C[Math.min(n - 1, i + 2)], u = k / K, u2 = u * u, u3 = u2 * u;
      out.push([0, 1].map(q => .5 * (2 * p1[q] + (-p0[q] + p2[q]) * u + (2 * p0[q] - 5 * p1[q] + 4 * p2[q] - p3[q]) * u2 + (-p0[q] + 3 * p1[q] - 3 * p2[q] + p3[q]) * u3)));
    }
    out.push(C[n - 1]); out[0][0] = 0; out[out.length - 1][0] = 0;
    return { rows: out.map(q => [Math.max(0, q[0]), q[1]]), g, glassH: C[6][1] - C[5][1] };
  };
  const S = xs.map(section), nr = S[0].rows.length, G = xs.map((x, i) => S[i].rows.map(q => [x, q[0], q[1]]));
  // round the two ends: the last section drawn in toward its middle
  // (v21.11: not the tail of an open bed, which stays square for its tailgate)
  for (const i of [0, xs.length - 1]) { if (i === 0 && bedR.length) continue; const zc = (bot + top(xs[i])) / 2; for (const v of G[i]) { v[1] *= .86; v[2] = zc + (v[2] - zc) * .88; } }
  // the wheel arches: vertices of the flank that fall inside an arch move out to its edge
  const snap = G.map(g => g.map(() => false));
  for (let i = 0; i < xs.length; i++) for (let r = K; r <= 4 * K; r++) for (const ax of P.axles) {
    const v = G[i][r], dx = v[0] - ax * L, dz = v[2] - P.wheel, d = Math.hypot(dx, dz);
    if (d < R - 1e-6) { const k = d < 1e-6 ? [0, 1] : [dx / d, dz / d]; v[0] = ax * L + k[0] * R; v[2] = Math.max(bot, P.wheel + k[1] * R); snap[i][r] = true; }
  }
  // smooth normals from the faces round each vertex
  const Nn = G.map(g => g.map(() => [0, 0, 0]));
  for (let i = 0; i < xs.length - 1; i++) for (let r = 0; r < nr - 1; r++) {
    const a = G[i][r], b = G[i + 1][r], c = G[i + 1][r + 1], d = G[i][r + 1], e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    for (const q of [[i, r], [i + 1, r], [i + 1, r + 1], [i, r + 1]]) { const m = Nn[q[0]][q[1]]; m[0] += n[0]; m[1] += n[1]; m[2] += n[2]; }
  }
  for (const row of Nn) { row[0][1] = 0; row[nr - 1][1] = 0; }   // on the centre line a normal has no sideways part
  for (let i = 0; i < xs.length - 1; i++) {
    const xm = (xs[i] + xs[i + 1]) / 2, some = S[i].g > .06 && S[i + 1].g > .06, tall = S[i].glassH > 1.3 && S[i + 1].glassH > 1.3;
    const bed = inR(bedR, xm), scr = inR(glassR, xm, .25), side = (inR(sideR, xm) || inR(glassR, xm)) && tall && S[i].g > .25 && S[i + 1].g > .25 && !pillars.some(bp => Math.abs(xm - bp) < .7);
    for (let r = 0; r < nr - 1; r++) {
      if (snap[i][r] && snap[i + 1][r] && snap[i][r + 1] && snap[i + 1][r + 1]) continue;   // inside an arch
      const sg = Math.floor(r / K), last = i === xs.length - 2, first = i === 0;
      if (bed && sg >= 5) continue;   // (v21.11) over an open bed there is no top: the bed is built below
      let mat = sg === 0 ? 'trim' : sg === 5 && side ? 'glass' : sg === 7 && scr && some ? 'glass'
        : last && sg === 4 ? 'lamp_head' : first && !St.cab && (St.lightbar ? sg >= 3 : sg === 3 || sg === 4) ? 'lamp_tail' : 'paint';   // lamps wrap round the corners in the rounded ends
      let k = 1;
      if (mat === 'paint') {
        if (sg === 1 || ((xm > L / 2 - 3.4 || (xm < -L / 2 + 3.4 && !St.cab)) && sg === 2)) mat = 'bumper';   // a dark sill, and a valance low on each end (a truck's cab: the front only)
        else if (last && sg <= 2) mat = 'well';                                                 // the intake under the nose
        else if ((sg <= 4 && flankSeams.some(x => Math.abs(xm - x) < SW)) || (sg >= 4 && topSeams.some(x => Math.abs(xm - x) < SW))) { mat = 'shade'; k = .4; }
      }
      for (const s of [1, -1]) {
        const q = [[i, r], [i + 1, r], [i + 1, r + 1], [i, r + 1]];
        const onDoor = D && s < 0 && sg >= 2 && sg <= 5 && xm > dr0 + SW && xm < dr1 - SW;   // the driver's door (left) is its own part, hinged at its front edge
        (onDoor ? D : B).poly(mat, q.map(([a, b]) => [G[a][b][0], s * G[a][b][1], G[a][b][2]]), q.map(([a, b]) => { const m = Nn[a][b]; return [m[0], s * m[1], m[2]]; }), k);
      }
    }
  }
  // the end faces: a band that carries the lamps round onto the face and domes it, then the middle (grille or glass in
  // front; plate and valance behind)
  const ends = {};
  for (const [i, nx, front] of [[0, -1, false], [xs.length - 1, 1, true]]) {
    // (v21.11) a tailgate is flat: the tail of an open bed is hardly domed
    const zt = top(xs[i]), zc = (bot + zt) / 2, hgt = zt - bot, ring = G[i], flat = !front && bedR.length, inner = ring.map(v => [v[0] + nx * (flat ? .12 : .5), v[1] * .6, zc + (v[2] - zc) * .64]), cen = [ring[0][0] + nx * (flat ? .15 : .62), 0, zc];
    ends[front ? 'f' : 'r'] = { x: cen[0], w: ring[4 * K][1] * .6, zc, hgt, zt };
    for (let r = 0; r < nr - 1; r++) {
      const sg = Math.floor(r / K), za = (inner[r][2] + inner[r + 1][2]) / 2;
      const band = sg === 0 ? 'trim' : sg <= 2 ? (front ? 'well' : 'bumper') : front ? (sg === 4 ? 'lamp_head' : 'paint') : !St.cab && (sg <= 4 || St.lightbar) ? 'lamp_tail' : 'paint';
      const mid = 'paint';
      for (const s of [1, -1]) {
        const m = v => [v[0], s * v[1], v[2]], a = ring[r], b = ring[r + 1], c = inner[r + 1], d = inner[r], out = norm([nx * .8, s * (a[1] + b[1]) * .02, ((a[2] + b[2]) / 2 - zc) * .06]);
        B.poly(band, [m(a), m(b), m(c), m(d)], out); B.poly(mid, [cen, m(d), m(c)], [nx, 0, 0]);
      }
    }
  }
  // (v21.11) the open bed: from the top of the flank a rim, then inner walls and a floor in bed liner (ribs along
  // the floor, up the walls), the cab's back as its front wall, the tailgate's inside, humps over the rear wheels
  if (bedR.length) {
    const [bx0, bx1] = bedR[0], fl = 7.5, wall = 1, tile = 12, R5 = 5 * K;
    const iB = xs.map((x, i) => i).filter(i => xs[i] >= bx0 - 1e-6 && xs[i] <= bx1 + .05), yin = i => G[i][R5][1] - wall;
    const liner = (pts, n, uv) => B.poly('liner', pts, n, 1, pts.map(uv));
    for (let k = 0; k < iB.length - 1; k++) {
      const i = iB[k], j = iB[k + 1], a = G[i][R5], b = G[j][R5];
      for (const s of [1, -1]) {
        const ai = [a[0], s * yin(i), a[2]], bi = [b[0], s * yin(j), b[2]];
        B.poly('paint', [[a[0], s * a[1], a[2]], [b[0], s * b[1], b[2]], bi, ai], [0, 0, 1]);                                     // the rim
        liner([ai, bi, [b[0], bi[1], fl], [a[0], ai[1], fl]], [0, -s, 0], q => [q[0] / tile, (a[2] - q[2]) / tile]);              // the inner wall
      }
      liner([[a[0], -yin(i), fl], [b[0], -yin(j), fl], [b[0], yin(j), fl], [a[0], yin(i), fl]], [0, 0, 1], q => [q[1] / tile, q[0] / tile]);   // the floor
    }
    // the front wall (the cab's back, up to the cab's outline there) and the tailgate's inside, with its top
    const outline = (i, x) => { const up = []; for (let r = R5 + 1; r < nr; r++) up.push([x, Math.min(G[i][r][1], yin(i)), G[i][r][2]]); return [[x, -yin(i), fl], [x, yin(i), fl], [x, yin(i), G[i][R5][2]], ...up, ...up.slice(0, -1).reverse().map(q => [x, -q[1], q[2]]), [x, -yin(i), G[i][R5][2]]]; };
    const iF = iB[iB.length - 1], i0 = iB[0], xt = xs[i0] + wall;
    liner(outline(iF, xs[iF]), [-1, 0, 0], q => [q[1] / tile, (G[iF][R5][2] - q[2]) / tile]);
    liner(outline(i0, xt), [1, 0, 0], q => [q[1] / tile, (G[i0][R5][2] - q[2]) / tile]);
    for (let r = R5; r < nr - 1; r++) for (const s of [1, -1]) {
      const a = G[i0][r], b = G[i0][r + 1], m = (q, x) => [x, s * q[1], q[2]];
      B.poly('paint', [m(a, xs[i0]), m(b, xs[i0]), m(b, xt), m(a, xt)], [0, 0, 1]);
    }
    // the tailgate's outside: a shut line at the floor (it hinges there) and a handle under its top
    if (!far) { const e = ends.r, w = e.w * .95;   // (across the flat middle of the face, inside the lamps)
      B.poly('shade', [[e.x - .03, -w, fl - .12], [e.x - .03, w, fl - .12], [e.x - .03, w, fl + .12], [e.x - .03, -w, fl + .12]], [-1, 0, 0], .4);
      B.box('bumper', e.x - .1, 0, .4, 3.2, G[i0][R5][2] - 1.7, G[i0][R5][2] - 1.05); }
    // humps over the rear wheels, standing 4.5 in from the walls
    const ax = P.axles[0] * L, Rh = R + .4, t0 = Math.asin(Math.min(1, (fl - P.wheel) / Rh));
    if (!far && ax > bx0 && ax < bx1) {
      const iA = iB.reduce((p, i) => Math.abs(xs[i] - ax) < Math.abs(xs[p] - ax) ? i : p, iB[0]), N = 8, arc = [];
      for (let k = 0; k <= N; k++) { const t = t0 + (Math.PI - 2 * t0) * k / N; arc.push([ax + Math.cos(t) * Rh, P.wheel + Math.sin(t) * Rh, t]); }
      for (const s of [1, -1]) {
        const y0 = s * (yin(iA) + .05), y1 = s * (yin(iA) - 4.5);
        for (let k = 0; k < N; k++) { const p = arc[k], q = arc[k + 1]; liner([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [[Math.cos(p[2]), 0, Math.sin(p[2])], [Math.cos(q[2]), 0, Math.sin(q[2])], [Math.cos(q[2]), 0, Math.sin(q[2])], [Math.cos(p[2]), 0, Math.sin(p[2])]], c => [c[1] / tile, (c[0] - ax) / tile]); }
        liner(arc.map(p => [p[0], y1, p[1]]), [0, -s, 0], c => [c[0] / tile, c[2] / tile]);
      }
    }
  }
  // wheel wells: a dark liner just inside the flank, following the body's width
  for (const s of [-1, 1]) for (const ax of P.axles) {
    const cx = ax * L, yo = x => s * half(x) * .95, yi = s * (half(cx) - 5.8), Rw = R - .05, out = [[cx + Rw, bot]], NW = far ? 5 : 14;
    for (let k = 0; k <= NW; k++) { const t = k / NW * Math.PI; out.push([cx + Math.cos(t) * Rw, P.wheel + Math.sin(t) * Rw]); }
    out.push([cx - Rw, bot]);
    for (let k = 0; k < out.length - 1; k++) { const a = out[k], b = out[k + 1], na = norm([cx - a[0], 0, P.wheel - a[1]]), nb = norm([cx - b[0], 0, P.wheel - b[1]]); const ta = a[1] < bot + 1.6 ? .82 : 1, tb = b[1] < bot + 1.6 ? .82 : 1;   // (the sill tucks in under the body)
      B.poly('well', [[a[0], yo(a[0]) * ta, a[1]], [b[0], yo(b[0]) * tb, b[1]], [b[0], yi, b[1]], [a[0], yi, a[1]]], [na, nb, nb, na]); }
    B.poly('well', out.map(q => [q[0], yi, q[1]]), [0, s, 0]);
  }
  // on the faces: chrome bars across the grille, the number plate in a dark recess, the bus's destination sign
  const xr = -L / 2 - .06, wr = G[0][4 * K][1];
  const face = (mat, x, nx, y0, y1, z0, z1) => B.poly(mat, [[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]], [nx, 0, 0]);
  { const e = ends.f;
    if (P.frontGlass) { face('glass', e.x + .04, 1, -e.w * 1.15, e.w * 1.15, belt + 1.5, e.zt - 3.2); face('sign', e.x + .06, 1, -e.w * .8, e.w * .8, e.zt - 2.6, e.zt - 1.1); }
    else { const z0 = e.zc - e.hgt * .25, z1 = e.zc - e.hgt * .05; face('well', e.x + .03, 1, -e.w * .82, e.w * .82, z0, z1); for (let k = 0; k < (far ? 0 : 3); k++) { const z = z0 + (z1 - z0) * (k + .7) / 3.4; face('chrome', e.x + .07, 1, -e.w * .76, e.w * .76, z, z + .12); } } }
  if (!St.cab) { const e = ends.r, z = P.frontGlass ? belt - 6 : e.zc - e.hgt * .1; face('trim', e.x - .04, -1, -2.9, 2.9, z - .15, z + 1.35); face('plate', e.x - .08, -1, -2.6, 2.6, z, z + 1.2);
    if (P.frontGlass) face('glass', e.x - .04, -1, -e.w * 1.1, e.w * 1.1, belt + 4, e.zt - 3.2); }
  for (let k = 0; k < (far ? 0 : St.exhausts || 0); k++) {
    const y = St.exhausts === 1 ? -wr * .55 : (k ? 1 : -1) * wr * .5, rad = .6, z = bot + 1.2, N = 10, ring = x => Array.from({ length: N }, (_, j) => { const t = j / N * 2 * Math.PI; return [x, y + Math.cos(t) * rad, z + Math.sin(t) * rad]; });
    const A = ring(xr + .3), C = ring(xr - .7), nn = Array.from({ length: N }, (_, j) => { const t = j / N * 2 * Math.PI; return [0, Math.cos(t), Math.sin(t)]; });
    for (let j = 0; j < N; j++) { const q = (j + 1) % N; B.poly('chrome', [A[j], A[q], C[q], C[j]], [nn[j], nn[q], nn[q], nn[j]]); }
    B.poly('well', ring(xr - .5).map(p => [p[0], y + (p[1] - y) * .8, z + (p[2] - z) * .8]), [-1, 0, 0]);
  }
  // a handle near the back edge of each door, and an aerial fin on the roof
  for (const s of [-1, 1]) for (let d = 1; d < (far ? 0 : St.doors === 2 ? 3 : St.doors ? 2 : 0); d++) { const hx = flankSeams[d] + 1.9, w = half(hx), zh = Math.min(belt, top(hx) - 1.5) - 1.5; (D && s < 0 && d === 1 ? D : B).box('bumper', hx, s * (w * .985 + .12), 2.3, .45, zh, zh + .5); }
  if (gs.length > 1 && !far) { const ax = gs[0][1] + 1.2; B.poly('bumper', [[ax - 1.1, 0, top(ax - 1.1) - .05], [ax + .8, 0, top(ax + .8) - .05], [ax - .9, 0, top(ax - .9) + .7]], [0, 1, 0]); }
  // door mirrors on the shoulder at the foot of the windscreen pillar
  // (v21.11) a car's: a housing in the body colour on a short arm, lofted from four rounded sections outward, the
  // glass on its back face. The bus's and the trucks': a tall dark mirror on a tubular arm. Far: a plain box.
  { const mx = P.mirror * L, w = half(mx), big = !!St.cab || type === 'bus';
    for (const s of [-1, 1]) {
      if (far) { B.box(big ? 'bumper' : 'paint', mx, s * (w + (big ? 2 : 1.4)), 1.2, big ? 1.8 : 2, belt + (big ? 1.5 : .6), belt + (big ? 5.5 : 2)); continue; }
      if (big) {
        const y = s * (w + 2.4), cx = mx - .4;
        B.beam('bumper', [mx, s * (w - .2), belt + 1.2], [cx, y, belt + 1.6], .35, .35); B.beam('bumper', [mx, s * (w - .2), belt + 5.2], [cx, y, belt + 5.4], .35, .35);
        B.box('bumper', cx, y, 1, 1.8, belt + 1.4, belt + 5.8);
        B.poly('mirror', [[cx - .52, y - .75, belt + 1.6], [cx - .52, y + .75, belt + 1.6], [cx - .52, y + .75, belt + 5.6], [cx - .52, y - .75, belt + 5.6]], [-1, 0, 0]);
        continue;
      }
      const cx = mx - .3, cz = belt + 1.3, N = 8;
      B.beam('bumper', [mx + .2, s * (w - .1), belt + .6], [cx, s * (w + 1), cz - .3], .5, .4);
      // sections outward: y, half depth (x), half height (z); the back is flat (the glass), the front rounded
      const S2 = [[w + .8, .5, .62], [w + 1.5, .62, .78], [w + 2.3, .6, .82], [w + 2.9, .42, .68]];
      const ring = ([y, d, h]) => Array.from({ length: N }, (_, k) => { const t = (k + .5) / N * 2 * Math.PI, c = Math.cos(t), sn = Math.sin(t);
        return { p: [cx + Math.max(-.75, Math.sign(c) * Math.abs(c) ** .6) * d, s * y, cz + Math.sign(sn) * Math.abs(sn) ** .6 * h], n: norm([c / d, 0, sn / h]) }; });
      const R = S2.map(ring);
      for (let a = 0; a < R.length - 1; a++) for (let k = 0; k < N; k++) { const j = (k + 1) % N, A = R[a], C = R[a + 1]; B.poly('paint', [A[k].p, A[j].p, C[j].p, C[k].p], [A[k].n, A[j].n, C[j].n, C[k].n]); }
      B.poly('paint', R[R.length - 1].map(q => q.p), [0, s, 0]); B.poly('paint', R[0].map(q => q.p), [0, -s, 0]);
      const gx = cx - .75 * .6 - .03; B.poly('mirror', [[gx, s * (w + 1.6), cz - .6], [gx, s * (w + 2.7), cz - .52], [gx, s * (w + 2.7), cz + .52], [gx, s * (w + 1.6), cz + .65]], [-1, 0, 0]);
    } }
  return { B, D, half };
}

// ---- (v21.10) the two trucks: a lofted cab, then the load box or the recovery deck built round it ----
// The cab is lofted on its own: the profile's cab points (from the first one forward) and the front axle,
// rescaled to the cab's length, then the parts moved back into place. The door is where the game puts it.
function cabLoft(type, P, L, W, far) {
  const a = P.pts[0][0], Lc = (.5 - a) * L, dx = a * L + Lc / 2, f = q => (q - a) / (.5 - a) - .5;
  const Q = { ...P, pts: P.pts.map(p => [f(p[0]), p[1]]), axles: [f(P.axles[P.axles.length - 1])], mirror: f(P.mirror) };
  const r = loftBody(type, Q, Lc, W, far);
  for (const p of [r.B, r.D]) if (p) p.origin = [p.origin[0] + dx, p.origin[1], p.origin[2]];
  return { B: r.B, D: r.D && r.D.prims.size ? r.D : null, half: x => r.half(x - dx) };
}
const side = s => s < 0 ? 'l' : 'r';
function boxTruck(far) {
  const type = 'truck', P = PROFILES.truck, sp = specOf({ type }), L = sp.length, W = sp.width, cw = W * .94, C = cabLoft(type, P, L, cw, far), X = new Part('box');
  const bx0 = -L / 2, bx1 = P.pts[0][0] * L - .6, bw = W * .96, h = bw / 2, z0 = 11, z1 = 40, bh = z1 - z0, mid = (bx0 + bx1) / 2, len = bx1 - bx0;
  const q = (m, pts, n, uv) => X.poly(m, pts, n, 1, pts.map(uv));
  // the load box: corrugated sides and front with the ribs upright, the roof's ribs across; its floor clears the wheels
  for (const s of [-1, 1]) q('cargo', [[bx0, s * h, z0], [bx1, s * h, z0], [bx1, s * h, z1], [bx0, s * h, z1]], [0, s, 0], p => [p[0] / 24, (z1 - p[2]) / bh]);
  q('cargo', [[bx1, -h, z0], [bx1, h, z0], [bx1, h, z1], [bx1, -h, z1]], [1, 0, 0], p => [p[1] / 24, (z1 - p[2]) / bh]);
  q('cargo_top', [[bx0, -h, z1], [bx1, -h, z1], [bx1, h, z1], [bx0, h, z1]], [0, 0, 1], p => [p[0] / 24, p[1] / bw]);
  X.poly('chassis', [[bx0, -h, z0], [bx1, -h, z0], [bx1, h, z0], [bx0, h, z0]], [0, 0, -1]);
  // the back: header, sill and jambs round a roll-up door, its slats across
  const js = 1.2, dz0 = z0 + 1.4, dz1 = z1 - 2.4, xd = bx0 + .35;
  q('shutter', [[xd, -h + js, dz0], [xd, h - js, dz0], [xd, h - js, dz1], [xd, -h + js, dz1]], [-1, 0, 0], p => [(dz1 - p[2]) / 16, p[1] / bw]);
  X.box('rail', bx0 + .5, 0, 1, bw + .4, dz1, z1 + .2); X.box('rail', bx0 + .5, 0, 1, bw + .4, z0, dz0);
  for (const s of [-1, 1]) {
    X.box('rail', bx0 + .5, s * (h - js / 2 + .1), 1, js + .2, dz0, dz1);    // the rear jambs (aluminium, as the rails and posts)
    X.box('rail', bx1 - .5, s * (h - .3), 1, 1, z0, z1 + .2);                // the front corner posts
    X.box('rail', mid, s * (h - .2), len, .8, z1 - 1, z1 + .2);              // the top rails
    X.box('rail', mid, s * (h - .2), len, .8, z0, z0 + 1.6);                 // the bottom rails
    if (!far) for (let k = 1; k < 5; k++) X.box('rail', bx0 + len * k / 5, s * (h + .05), .7, .3, z0 + 1.6, z1 - 1);   // the side posts
  }
  if (!far) {
    X.box('chrome', xd - .25, 0, .4, 5, dz0 + 1.2, dz0 + 1.8);   // the door's handle
    for (const s of [-1, 1]) X.poly('lamp_tail', [[bx0 - .03, s * (h - 1.6), z1 - 1.6], [bx0 - .03, s * (h - 2.8), z1 - 1.6], [bx0 - .03, s * (h - 2.8), z1 - .7], [bx0 - .03, s * (h - 1.6), z1 - .7]], [-1, 0, 0]);   // markers
  }
  // under the box: the rear crossmember with the lamps and the plate, the under-run bar, the frame
  X.box('chassis', bx0 + .8, 0, 1.2, bw * .96, 7.6, z0); X.box('bumper', bx0 + 1, 0, 1.4, bw * .9, 3.4, 5.6);
  const xr = bx0 + .2 - .03;
  for (const s of [-1, 1]) X.poly('lamp_tail', [[xr, s * (h - 1.2), 8.2], [xr, s * (h - 4.4), 8.2], [xr, s * (h - 4.4), 10.4], [xr, s * (h - 1.2), 10.4]], [-1, 0, 0]);
  X.poly('plate', [[xr, -2.6, 8.4], [xr, 2.6, 8.4], [xr, 2.6, 9.6], [xr, -2.6, 9.6]], [-1, 0, 0]);
  for (const s of [-1, 1]) {
    X.box('chassis', (bx0 + 1 + L * .42) / 2, s * W * .28, L * .42 - bx0 - 1, 1.6, 3.6, 7.6);   // the frame rails
    X.box('chassis', mid, s * W * .28, len - 1, 1.6, 7.6, z0);                                   // the box's runners
  }
  if (!far) {
    X.cylX('chrome', -8, 2, W * .38, 5.6, 2.2);                    // the fuel tank
    X.box('chassis', -3, -W * .38, 6, 3.6, 3.6, 7.6);              // the battery box
    for (const s of [-1, 1]) {
      X.box('chassis', P.axles[0] * L - P.wheel - 1.4, s * (h - 2.6), .3, 4.8, 1.4, 10.8);   // mud flaps
      X.box('bumper', 16.6, s * (cw / 2 - 1.2), 3.6, 2.2, 2.2, 2.8);                         // the cab step
    }
  }
  // the roof fairing over the cab, in the cab's colour
  { const xf = P.pts[1][0] * L - 2, xb = P.pts[0][0] * L + 1.2, zr = P.pts[0][1] - .4, zt = z1 - 1.6, w = cw / 2 * .66;
    X.poly('paint', [[xf, -w, zr], [xf, w, zr], [xb, w, zt], [xb, -w, zt]], norm([zt - zr, 0, xf - xb]));
    for (const s of [-1, 1]) X.poly('paint', [[xf, s * w, zr], [xb, s * w, zr], [xb, s * w, zt]], [0, s, 0]);
    X.poly('paint', [[xb, -w, zr], [xb, w, zr], [xb, w, zt], [xb, -w, zt]], [-1, 0, 0]); }
  // wheels: two rear axles of dual tyres (one node each side, so they turn as one), the front pair steering
  const parts = [C.B, ...(C.D ? [C.D] : []), X];
  for (const i of [0, 1]) for (const s of [-1, 1]) { const ax = P.axles[i] * L; parts.push(wheel(`wheel_${i}_${side(s)}`, ax, s, h - .9, P.wheel, 0, 4, far).merge(wheel('inner', ax, s, h - 5.3, P.wheel, 0, 4, far))); }
  const fx = P.axles[2] * L; for (const s of [-1, 1]) parts.push(wheel(`wheel_2_${side(s)}`, fx, s, C.half(fx) - .35, P.wheel, 0, 4, far));
  return parts;
}
function towTruck(far) {
  const type = 'tow', P = PROFILES.tow, sp = specOf({ type }), L = sp.length, W = sp.width, C = cabLoft(type, P, L, W, far), X = new Part('deck');
  const dx0 = -L / 2, dx1 = P.pts[0][0] * L - .8, dw = W * .96, h = dw / 2, dz = 10.6, mid = (dx0 + dx1) / 2, len = dx1 - dx0;
  // the deck: diamond plate on top (1.2 m a tile), a dark fascia, the runners and frame under it
  X.boxT('deck', mid, 0, len, dw, dz - .3, dz, 12, 'deck', 't');
  X.box('bumper', mid, 0, len, dw, dz - 1.1, dz - .3);
  for (const s of [-1, 1]) {
    X.box('chassis', mid, s * W * .28, len - 1, 1.6, 6.6, dz - 1.1);
    X.box('chassis', (dx0 + 1 + L * .42) / 2, s * W * .28, L * .42 - dx0 - 1, 1.6, 3.4, 6.6);
    X.boxT('deck', -6.1, s * W * .355, 13.4, W * .23, 4.2, dz - 1.1, 12, 'deck', 'nsewb');   // toolboxes, in plate
    if (!far) X.box('chrome', -6.1, s * (W * .47 + .05), 3, .2, dz - 2.6, dz - 2.1);       // their handles
  }
  // the headboard: two posts, a top bar, a mesh panel
  for (const s of [-1, 1]) X.box('bumper', dx1 - .6, s * (h - 1), 1.2, 1.2, dz, 22);
  X.box('bumper', dx1 - .6, 0, 1.2, dw - .4, 20.8, 22); X.box('chassis', dx1 - .6, 0, .3, dw - 2.6, dz, 20.8);
  if (!far) X.box('bumper', dx1 - .6, 0, 1.2, dw - .4, 15, 16);
  // the boom from its turret on the deck out over the tail, the ram, the cable and hook, the wheel lift
  const b0 = [-4.4, 0, dz + 2.2], b1 = [-.47 * L, 0, 23];
  X.box('boom', -4.4, 0, 3.6, 4.4, dz, dz + 2.8); X.beam('boom', b0, b1, 1.6, 1.3);
  if (!far) X.beam('chrome', [-10, 0, dz + .2], [b0[0] + (b1[0] - b0[0]) * .4, 0, b0[2] + (b1[2] - b0[2]) * .4 - .6], .7, .7);
  X.beam('trim', [b1[0] - .4, 0, b1[2] - .6], [-L / 2, 0, 9.6], .3, .3);
  X.box('chassis', -L / 2, 0, 1.2, 1.4, 7.4, 9.6);
  X.box('boom', -L / 2 - .2, 0, 1.6, W * .6, 3.6, 5.2); X.box('chassis', -L / 2 + 2.5, 0, 5, 2, 3.8, 5.6);
  // the rear crossmember and its lamps
  X.box('bumper', dx0 + .8, 0, 1.6, dw * .92, 5.2, 8.6);
  for (const s of [-1, 1]) X.poly('lamp_tail', [[dx0 - .03, s * (h - 1.4), 5.8], [dx0 - .03, s * (h - 4.4), 5.8], [dx0 - .03, s * (h - 4.4), 8], [dx0 - .03, s * (h - 1.4), 8]], [-1, 0, 0]);
  // the light bar on the cab roof: two lenses that flash in turn (the game drives them: material beacon_l, beacon_r)
  const lx = .16 * L, rz = P.pts[0][1];
  X.box('chassis', lx, 0, 4, W * .7, rz - .2, rz + 1.2);
  for (const s of [-1, 1]) X.box(s < 0 ? 'beacon_l' : 'beacon_r', lx, s * W * .22, 3.4, W * .24, rz + 1.2, rz + 3);
  if (!far) for (const s of [-1, 1]) {
    X.box('chassis', P.axles[0] * L - P.wheel - 1.4, s * (h - 2.4), .3, 4.4, 1.2, dz - 1.1);   // mud flaps
    X.box('bumper', 7.8, s * (W / 2 - 1.2), 4.4, 2.2, 2, 2.6);                                  // the cab step
  }
  const parts = [C.B, ...(C.D ? [C.D] : []), X], rx = P.axles[0] * L, fx = P.axles[1] * L;
  for (const s of [-1, 1]) parts.push(wheel(`wheel_0_${side(s)}`, rx, s, h - .6, P.wheel, 0, 4.4, far));
  for (const s of [-1, 1]) parts.push(wheel(`wheel_1_${side(s)}`, fx, s, C.half(fx) - .35, P.wheel, 0, 4, far));
  return parts;
}

function vehicle(type, level = 'close') {
  const far = level === 'far';
  if (type === 'sport') { const sp = specOf({ type }); return coupe({ Part, norm, profile: PROFILES.sport, L: sp.length, W: sp.width, level }); }
  if (everyday[type]) {   // (v24.4) the compact, the pickup and the van
    const sp = specOf({ type }), P = PROFILES[type], L = sp.length, cab0 = Math.min(...P.pts.filter((p, i) => i < P.pts.length - 1 && Math.max(p[1], P.pts[i + 1][1]) > P.belt + .01).map(p => p[0] * L));
    return everyday[type]({ Part, norm, profile: P, L, W: sp.width, door: doorSpan(type, P, L, cab0), level });
  }
  if (type === 'truck') return boxTruck(far);
  if (type === 'tow') return towTruck(far);
  const P = PROFILES[type], sp = specOf({ type }), L = sp.length, W = sp.width, truck = type === 'truck', St = STYLE[type] || {};
  if (LOFT[type]) {
    const { B, D, half } = loftBody(type, P, L, W, far), parts = D && D.prims.size ? [B, D] : [B];
    P.axles.forEach((ax, i) => { for (const s of [-1, 1]) parts.push(wheel(`wheel_${i}_${s < 0 ? 'l' : 'r'}`, ax * L, s, half(ax * L) - .35, P.wheel, LOFT[type].spokes, 4, far)); });
    return parts;
  }
  const B = profileBody(P, L, truck ? W * .94 : W);
  if (truck) { B.box('chassis', 0, 0, L * .98, W * .7, 3, 6.5); B.box('cargo', -L * .17, 0, L * .66, W * .96, 6.5, 40, 'cargo_top'); }
  fittings(B, type, P, L, W);
  // the body narrows toward its ends, so the corners are not square in plan
  if (St.nose) for (const p of B.prims.values()) for (let i = 0; i < p.pos.length; i += 3) { const t = (Math.abs(p.pos[i]) - .36 * L) / (.14 * L); if (t > 0) p.pos[i + 1] *= 1 - St.nose * Math.min(1, t) ** 2; }
  const parts = [B];
  P.axles.forEach((ax, i) => { for (const s of [-1, 1]) parts.push(wheel(`wheel_${i}_${s < 0 ? 'l' : 'r'}`, ax * L, s, W / 2, P.wheel, St.spokes || 0)); });
  return parts;
}

// ---- binary glTF ----
const lin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
// how the game draws a material (gltf.js): what is drawn alike is written side by side, so it can go in one draw
const kindOf = m => KINDS[m] || (MATERIALS[m].a !== undefined ? 'glass' : MATERIALS[m].m > .9 ? 'metal' : MATERIALS[m].tex ? 'z-' + MATERIALS[m].tex : 'plain');
// far: the far model's file, written without texture coordinates or material names (at 40 m a rib is under a pixel).
// (v24.3) Positions are written as 16-bit and normals as 8-bit numbers (KHR_mesh_quantization), half the size of
// floats: a part's largest reach over 32,767 is under 0.4 mm on a bus, and the game keeps normals in 8 bits anyway.
function glb(parts, name, level = 'close') {
  const far = level === 'far';
  const bufs = [], views = [], accessors = [], meshes = [], nodes = [{ name, children: [] }], mats = [], matIndex = new Map();
  let off = 0;
  const view = (data, target, stride) => { const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength), pad = (4 - b.length % 4) % 4; views.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(stride ? { byteStride: stride } : {}), target }); bufs.push(b, Buffer.alloc(pad)); off += b.length + pad; return views.length - 1; };
  const matOf = m => {
    if (matIndex.has(m)) return matIndex.get(m);
    const d = MATERIALS[m], o = { name: m, pbrMetallicRoughness: { baseColorFactor: [lin(d.c[0]), lin(d.c[1]), lin(d.c[2]), d.a ?? 1], metallicFactor: d.m, roughnessFactor: d.r } };
    if (d.a !== undefined) o.alphaMode = 'BLEND'; if (d.e) o.emissiveFactor = d.e.map(lin);
    if (d.tex && !far) o.extras = { pmTexture: d.tex };   // one of the game's own materials (apps/client/src/gltf.js)
    mats.push(o); matIndex.set(m, mats.length - 1); return mats.length - 1;
  };
  for (const part of parts) {
    const prims = [], o = part.origin;
    let reach = 0; for (const p of part.prims.values()) for (const v of p.pos) reach = Math.max(reach, Math.abs(v) * .1);
    for (const [m, p] of [...part.prims].map((e, i) => [e, kindOf(e[0]), i]).sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[2] - b[2])).map(e => e[0])) {
      // game frame (x forward, y right, z up; 0.1 m) → glTF (metres, Y up, front +Z): X = -y, Y = z, Z = x.
      // Corners that share a place, a normal and a colour become one vertex.
      const nt = p.pos.length / 3, seen = new Map(), P3 = [], N3 = [], C4 = [], T2 = [], raw = new Uint32Array(nt), tex = !!MATERIALS[m].tex && !far;
      const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (let i = 0; i < nt; i++) {
        const q = [-p.pos[i * 3 + 1], p.pos[i * 3 + 2], p.pos[i * 3]].map(v => Math.round(v * .1 / reach * 32767) + 0), m = [-p.nrm[i * 3 + 1], p.nrm[i * 3 + 2], p.nrm[i * 3]].map(v => Math.round(v * 127) + 0);
        const c = [0, 1, 2].map(k => Math.round(lin(p.col[i * 3 + k]) * 255)), uv = tex ? [p.uv[i * 2], p.uv[i * 2 + 1]].map(Math.fround) : null, key = q.join() + '|' + m.join() + '|' + c.join() + (uv ? '|' + uv.join() : '');
        let v = seen.get(key);
        if (v === undefined) { v = P3.length / 3; seen.set(key, v); P3.push(...q); N3.push(...m); C4.push(...c, 255); if (uv) T2.push(...uv); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], q[k]); mx[k] = Math.max(mx[k], q[k]); } }
        raw[i] = v;
      }
      const nv = P3.length / 3, pos = new Int16Array(P3), nrm = new Int8Array(N3), col = new Uint8Array(C4), idx = nv > 65535 ? new Uint32Array(nt) : new Uint16Array(nt);
      for (let t = 0; t < nt; t += 3) {   // wind each triangle counter-clockwise about its normal, as glTF asks
        const A = raw[t] * 3, Bq = raw[t + 1] * 3, C = raw[t + 2] * 3;
        const e1 = [pos[Bq] - pos[A], pos[Bq + 1] - pos[A + 1], pos[Bq + 2] - pos[A + 2]], e2 = [pos[C] - pos[A], pos[C + 1] - pos[A + 1], pos[C + 2] - pos[A + 2]], g = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const flip = g[0] * nrm[A] + g[1] * nrm[A + 1] + g[2] * nrm[A + 2] < 0;
        idx[t] = raw[t]; idx[t + 1] = raw[flip ? t + 2 : t + 1]; idx[t + 2] = raw[flip ? t + 1 : t + 2];
      }
      // (three 16-bit or 8-bit numbers are padded to four: glTF asks for corners on four-byte steps)
      const pad4 = a => { const b = new a.constructor(a.length / 3 * 4); for (let i = 0, j = 0; i < a.length; i += 3, j += 4) { b[j] = a[i]; b[j + 1] = a[i + 1]; b[j + 2] = a[i + 2]; } return b; };
      const acc = (data, type, extra = {}) => { const small = data instanceof Int16Array || data instanceof Int8Array; accessors.push({ bufferView: view(small ? pad4(data) : data, data === idx ? 34963 : 34962, small ? 4 * data.BYTES_PER_ELEMENT : 0), componentType: data instanceof Float32Array ? 5126 : data instanceof Int16Array ? 5122 : data instanceof Int8Array ? 5120 : data instanceof Uint32Array ? 5125 : data instanceof Uint8Array ? 5121 : 5123, count: data.length / { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type], type, ...extra }); return accessors.length - 1; };
      prims.push({ attributes: { POSITION: acc(pos, 'VEC3', { min: mn, max: mx, normalized: true }), NORMAL: acc(nrm, 'VEC3', { normalized: true }), COLOR_0: acc(col, 'VEC4', { normalized: true }), ...(tex ? { TEXCOORD_0: acc(new Float32Array(T2), 'VEC2') } : {}) }, indices: acc(idx, 'SCALAR'), material: matOf(m), mode: 4 });
    }
    meshes.push({ name: part.name, primitives: prims });
    nodes.push({ name: part.name, mesh: meshes.length - 1, translation: [-o[1] * .1, o[2] * .1, o[0] * .1], scale: [reach, reach, reach] }); nodes[0].children.push(nodes.length - 1);
  }
  const bin = Buffer.concat(bufs);
  const json = { asset: { version: '2.0', generator: 'Port Meridian make-models.mjs' }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'], scene: 0, scenes: [{ nodes: [0] }], nodes, meshes, materials: mats, accessors, bufferViews: views, buffers: [{ byteLength: bin.length }] };
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const h1 = Buffer.alloc(8); h1.writeUInt32LE(js.length, 0); h1.writeUInt32LE(0x4e4f534a, 4); const h2 = Buffer.alloc(8); h2.writeUInt32LE(bin.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, h1, js, h2, bin]);
}

export const MODEL_TYPES = ['compact', 'sport', 'pickup', 'van', 'bus', 'truck', 'tow'];
export const FAR_FROM = 40;   // metres: where the far model takes over (a car is then about 150 px long at 1600×900)
// (v24.3) the types with a middle model, and where it takes over: in reach of the camera one has up to 30,000
// triangles, which a car park full of them can't all have. Beyond this a lamp's bowl is a few pixels.
export const MID_TYPES = ['compact', 'sport', 'pickup', 'van'], MID_FROM = 12;
export function buildModel(type, level = 'close') { return glb(vehicle(type, level), type, level); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(OUT, { recursive: true });
  const index = { version: 1, about: 'Vehicle models by type. Generated by dev-tools/make-models.mjs; see CREDITS.md.', vehicles: {} };
  const tri = parts => parts.reduce((a, p) => a + [...p.prims.values()].reduce((b, q) => b + q.pos.length / 9, 0), 0);
  for (const type of MODEL_TYPES) {
    const write = level => { const parts = vehicle(type, level), file = level === 'close' ? `${type}.glb` : `${type}-${level}.glb`, data = glb(parts, type, level); fs.writeFileSync(path.join(OUT, file), data); console.log(`${file.padEnd(16)} ${(data.length / 1024).toFixed(0).padStart(4)} KB  ${tri(parts)} triangles  ${parts.length} nodes`); return file; };
    // cabin: how the built-in cabin (drawn inside the model up close) is fitted: its width as a share of the
    // vehicle's, how far its ends are drawn in, and whether its rear bench is drawn, so it stays inside a body that narrows
    index.vehicles[type] = { file: write('close'), length: specOf({ type }).length / 10, cabin: LOFT[type]?.cabin || { width: .84, inset: 2.5, rear: false },
      ...(MID_TYPES.includes(type) ? { mid: { file: write('mid'), from: MID_FROM } } : {}), far: { file: write('far'), from: FAR_FROM } };
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 2) + '\n');
}
