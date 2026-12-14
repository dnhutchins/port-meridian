// Generates the vehicle model files (binary glTF 2.0) from the same profiles the built-in drawing uses:
//   node dev-tools/make-models.mjs            writes apps/client/public/models/*.glb and index.json
// The models are made by code so they can be regenerated and improved here; the game only ever reads the
// files (apps/client/src/gltf.js), so a hand-made .glb with the same node and material names drops in.
//
// Conventions the game reads (see apps/client/src/gltf.js and docs/RENDERER-DESIGN.md, step 4):
//   nodes      "body" · "wheel_<axle>_<l|r>" (its origin is the wheel's centre; it spins about its local X)
//   materials  "paint" (takes the vehicle's colour) · "hub" (takes its wheel style) · "glass" · "lamp_head" ·
//              "lamp_tail" · "sign" · "chrome" · anything else is drawn in its own colour
// Built in the game's vehicle frame (x forward, y right, z up, 1 unit = 0.1 m) and written in glTF's
// (metres, Y up, front +Z).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILES } from '../apps/client/src/vehicle-shapes.js';
import { specOf } from '../packages/shared/src/world.js';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/client/public/models');
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
// name → sRGB colour, alpha, metallic, roughness, emissive
const MATERIALS = {
  paint: { c: [1, 1, 1], m: .35, r: .35 }, hub: { c: [1, 1, 1], m: .8, r: .35 },
  glass: { c: [36 / 255, 60 / 255, 72 / 255], a: .82, m: 0, r: .08 },
  trim: { c: hex('#1e2224'), m: 0, r: .8 }, bumper: { c: hex('#2a2f31'), m: 0, r: .7 }, tyre: { c: [26 / 255, 30 / 255, 32 / 255], m: 0, r: .95 },
  chrome: { c: hex('#c9d0d3'), m: 1, r: .2 }, plate: { c: [232 / 255, 228 / 255, 208 / 255], m: 0, r: .6 },
  lamp_head: { c: hex('#e9e1bb'), m: 0, r: .2, e: hex('#fff4d0') }, lamp_tail: { c: hex('#a84a3e'), m: 0, r: .3, e: hex('#ff5040') },
  sign: { c: hex('#c98b2a'), m: 0, r: .5, e: hex('#ffb347') },
  cargo: { c: hex('#a9b4b2'), m: .2, r: .6 }, cargo_top: { c: hex('#bcc5c2'), m: .2, r: .6 }, chassis: { c: hex('#22282a'), m: 0, r: .9 },
  shade: { c: [1, 1, 1], m: .35, r: .5 }   // paint, darker: the arches and shut lines take the vehicle's colour times this part's own
};
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// A node: triangles per material, positions relative to the node's origin.
class Part {
  constructor(name, origin = [0, 0, 0]) { this.name = name; this.origin = origin; this.prims = new Map(); }
  prim(mat) { if (!MATERIALS[mat]) throw new Error('no material ' + mat); let p = this.prims.get(mat); if (!p) this.prims.set(mat, p = { pos: [], nrm: [], col: [] }); return p; }
  // a convex polygon as a fan; n is one normal or one per corner; k darkens its colour (vertex colour)
  poly(mat, pts, n, k = 1) {
    const p = this.prim(mat), each = Array.isArray(n[0]);
    for (let i = 1; i < pts.length - 1; i++) for (const j of [0, i, i + 1]) {
      const q = pts[j], m = norm(each ? n[j] : n);
      p.pos.push(q[0] - this.origin[0], q[1] - this.origin[1], q[2] - this.origin[2]); p.nrm.push(m[0], m[1], m[2]); p.col.push(k, k, k);
    }
  }
  box(mat, cx, cy, len, wid, z0, z1, topMat = mat) {
    const x0 = cx - len / 2, x1 = cx + len / 2, y0 = cy - wid / 2, y1 = cy + wid / 2;
    this.poly(mat, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]); this.poly(mat, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0]);
    this.poly(mat, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]); this.poly(mat, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
    this.poly(topMat, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]); this.poly(mat, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
  }
}

// ---- the body: the profile extruded across the width, with rounded shoulders (blended normals) ----
function profileBody(P, L, W, { arches = true } = {}) {
  const B = new Part('body'), pts = P.pts, n = pts.length;
  const hw = W / 2, hn = hw * (P.taper || .8), belt = P.belt, bot = P.bottom ?? 2, cL = P.chamfer ?? 1.4, cU = Math.min(1.1, hn * .12);
  for (let i = 0; i < n - 1; i++) {
    const x0 = pts[i][0] * L, z0 = pts[i][1], x1 = pts[i + 1][0] * L, z1 = pts[i + 1][1];
    const cabin = Math.max(z0, z1) > belt + .01, bed = !!(P.bed && P.bed.includes(i)), flat = Math.abs(x1 - x0) > .01;
    const tl = Math.hypot(x1 - x0, z1 - z0) || 1, T = [-(z1 - z0) / tl, 0, (x1 - x0) / tl];   // the top surface's normal
    for (const s of [-1, 1]) {
      const S = [0, s, 0], Bv = norm([0, s * .7, .7]), e1 = norm(add(S, Bv)), e2 = norm(add(Bv, T));
      if (!flat) continue;
      if (bed) {   // an open load bed: outer wall, a rim, an inner wall
        B.poly('paint', [[x0, s * hw, bot], [x1, s * hw, bot], [x1, s * hw, z1], [x0, s * hw, z0]], S);
        B.poly('paint', [[x0, s * hw, z0], [x1, s * hw, z1], [x1, s * (hw - 1), z1], [x0, s * (hw - 1), z0]], [0, 0, 1]);
        B.poly('trim', [[x0, s * (hw - 1), 7.5], [x1, s * (hw - 1), 7.5], [x1, s * (hw - 1), z1], [x0, s * (hw - 1), z0]], [0, -s, 0]);
      } else if (!cabin) {   // wall, then the bevel up to the deck
        B.poly('paint', [[x0, s * hw, bot], [x1, s * hw, bot], [x1, s * hw, z1 - cL], [x0, s * hw, z0 - cL]], [S, S, e1, e1]);
        B.poly('paint', [[x0, s * hw, z0 - cL], [x1, s * hw, z1 - cL], [x1, s * (hw - cL), z1], [x0, s * (hw - cL), z0]], [e1, e1, e2, e2]);
      } else {
        B.poly('paint', [[x0, s * hw, bot], [x1, s * hw, bot], [x1, s * hw, belt], [x0, s * hw, belt]], S);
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
  if (arches) for (const s of [-1, 1]) for (const ax of P.axles) {   // the wheel arch: a dark half disc just proud of the flank
    const cx = ax * L, R = P.wheel + 1.5, y = s * (hw + .07), a = [];
    for (let k = 0; k <= 10; k++) { const t = k / 10 * Math.PI; a.push([cx + Math.cos(t) * R, y, P.wheel + Math.sin(t) * R]); }
    B.poly('shade', a, [0, s, 0], .32);
  }
  return B;
}

// ---- a wheel: a tyre with rounded shoulders, a dished rim, a hub. Local origin at its centre; s = side ----
function wheel(name, cx, s, hw, r, wid = 4) {
  const yi = s * (hw - wid + .6), yo = s * (hw + .6), Wp = new Part(name, [cx, (yi + yo) / 2, r]), N = 24, sh = Math.min(.9, r * .2);
  const ring = (y, rad) => Array.from({ length: N }, (_, k) => { const t = k / N * 2 * Math.PI; return [cx + Math.cos(t) * rad, y, r + Math.sin(t) * rad]; });
  const rn = (ny, k) => Array.from({ length: N }, (_, j) => { const t = j / N * 2 * Math.PI; return norm([Math.cos(t) * k, ny, Math.sin(t) * k]); });
  // across the tread: inner wall edge, inner shoulder, outer shoulder, outer wall edge
  const rows = [[yi, r - sh, rn(-s * .7, .7)], [yi + s * sh, r, rn(-s * .25, 1)], [yo - s * sh, r, rn(s * .25, 1)], [yo, r - sh, rn(s * .7, .7)]].map(([y, rad, nn]) => ({ p: ring(y, rad), n: nn }));
  for (let a = 0; a < rows.length - 1; a++) for (let k = 0; k < N; k++) { const j = (k + 1) % N, A = rows[a], C = rows[a + 1]; Wp.poly('tyre', [A.p[k], A.p[j], C.p[j], C.p[k]], [A.n[k], A.n[j], C.n[j], C.n[k]]); }
  Wp.poly('tyre', ring(yi, r - sh), [0, -s, 0]);   // the inner face
  // the outer sidewall down to the rim, the rim dished in, the hub cap standing proud
  const rimR = r * .62, side = ring(yo, r - sh), rimO = ring(yo, rimR), rimI = ring(yo - s * .7, rimR * .86), capO = ring(yo - s * .7, rimR * .5), capT = ring(yo + s * .25, rimR * .34);
  const quads = (m, A, C, nA, nC) => { for (let k = 0; k < N; k++) { const j = (k + 1) % N; Wp.poly(m, [A[k], A[j], C[j], C[k]], [nA[k], nA[j], nC[j], nC[k]]); } };
  const flatN = Array(N).fill([0, s, 0]);
  quads('tyre', side, rimO, flatN, flatN); quads('hub', rimO, rimI, rn(s * .5, -.8), rn(s * .5, -.8)); quads('hub', rimI, capO, flatN, flatN);
  quads('hub', capO, capT, rn(s * .6, .8), rn(s * .6, .8)); Wp.poly('hub', capT, [0, s, 0]);
  return Wp;
}

// ---- the fittings round a body: bumpers, grille, plate, lamps, mirrors, shut lines, strip, handles ----
function fittings(B, type, P, L, W) {
  const hw = W / 2, truck = type === 'truck', bus = type === 'bus', bot = P.bottom ?? 2;
  B.box('bumper', L / 2 - 1.2, 0, 3.2, W + .8, 2.5, 5.8); if (!truck) B.box('bumper', -L / 2 + 1.2, 0, 3.2, W + .8, 2.5, 5.8);
  const xf = L / 2 + .45, xr = -L / 2 - .45, [f0, f1, r0, r1] = P.lz;
  B.poly('trim', [[xf, -W * .14, f0], [xf, W * .14, f0], [xf, W * .14, f1], [xf, -W * .14, f1]], [1, 0, 0]);
  if (!truck) B.poly('plate', [[xr, -2.6, r0 + .1], [xr, 2.6, r0 + .1], [xr, 2.6, r1 - .1], [xr, -2.6, r1 - .1]], [-1, 0, 0]);
  for (const s of [-1, 1]) {
    B.poly('lamp_head', [[xf, s * W * .38, f0], [xf, s * W * .18, f0], [xf, s * W * .18, f1], [xf, s * W * .38, f1]], [1, 0, 0]);
    if (!truck) B.poly('lamp_tail', [[xr, s * W * .42, r0], [xr, s * W * .22, r0], [xr, s * W * .22, r1], [xr, s * W * .42, r1]], [-1, 0, 0]);
    const mz = bus ? 20 : P.belt; B.box(bus ? 'bumper' : 'paint', P.mirror * L, s * (hw + 1.1), 1.3, 1.9, mz + .9, mz + 2.4);
  }
  if (bus) B.poly('sign', [[L / 2 + .5, -W * .3, 29.5], [L / 2 + .5, W * .3, 29.5], [L / 2 + .5, W * .3, 31.6], [L / 2 + .5, -W * .3, 31.6]], [1, 0, 0]);
  if (truck || bus) return;
  const cab = cabinSpan(P, L), front = P.axles[1] * L - P.wheel - 2.2, rear = P.axles[0] * L + P.wheel + 2.2, mid = (front + rear) / 2, dz = P.belt - .4;
  const cuts = type === 'van' || type === 'pickup' ? [front, mid] : [front, cab ? cab.d0 : mid, ...(type === 'compact' ? [rear] : [])];
  for (const s of [-1, 1]) {
    const y = s * (hw + .07), S = [0, s, 0];
    for (const sx of cuts) B.poly('shade', [[sx - .2, y + s * .02, bot + 1.2], [sx + .2, y + s * .02, bot + 1.2], [sx + .2, y + s * .02, dz], [sx - .2, y + s * .02, dz]], S, .5);
    B.poly('chrome', [[-L * .42, y + s * .03, P.belt - 2.6], [L * .42, y + s * .03, P.belt - 2.6], [L * .42, y + s * .03, P.belt - 2.1], [-L * .42, y + s * .03, P.belt - 2.1]], S);
    for (const hx of (type === 'compact' ? [cuts[1] + 2.4, cuts[2] + 2.4] : [cuts[1] + 2.4])) B.poly('bumper', [[hx, y + s * .05, P.belt - 1.6], [hx + 2.6, y + s * .05, P.belt - 1.6], [hx + 2.6, y + s * .05, P.belt - .9], [hx, y + s * .05, P.belt - .9]], S);
  }
}
// where the driver's door starts (as the built-in drawing works it out, for the shut line)
function cabinSpan(P, L) {
  const xs = P.pts.filter(p => p[1] > P.belt + .01).map(p => p[0] * L); if (!xs.length) return null;
  const cx0 = Math.min(...xs), cx1 = Math.max(...xs); return { d0: cx0 + (cx1 - cx0) * .28 };
}

function vehicle(type) {
  const P = PROFILES[type], sp = specOf({ type }), L = sp.length, W = sp.width, truck = type === 'truck';
  const B = profileBody(P, L, truck ? W * .94 : W, { arches: !truck && type !== 'bus' });
  if (truck) { B.box('chassis', 0, 0, L * .98, W * .7, 3, 6.5); B.box('cargo', -L * .17, 0, L * .66, W * .96, 6.5, 40, 'cargo_top'); }
  fittings(B, type, P, L, W);
  const parts = [B];
  P.axles.forEach((ax, i) => { for (const s of [-1, 1]) parts.push(wheel(`wheel_${i}_${s < 0 ? 'l' : 'r'}`, ax * L, s, W / 2, P.wheel)); });
  return parts;
}

// ---- binary glTF ----
const lin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
function glb(parts, name) {
  const bufs = [], views = [], accessors = [], meshes = [], nodes = [{ name, children: [] }], mats = [], matIndex = new Map();
  let off = 0;
  const view = (data, target) => { const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength), pad = (4 - b.length % 4) % 4; views.push({ buffer: 0, byteOffset: off, byteLength: b.length, target }); bufs.push(b, Buffer.alloc(pad)); off += b.length + pad; return views.length - 1; };
  const matOf = m => {
    if (matIndex.has(m)) return matIndex.get(m);
    const d = MATERIALS[m], o = { name: m, pbrMetallicRoughness: { baseColorFactor: [lin(d.c[0]), lin(d.c[1]), lin(d.c[2]), d.a ?? 1], metallicFactor: d.m, roughnessFactor: d.r } };
    if (d.a !== undefined) o.alphaMode = 'BLEND'; if (d.e) o.emissiveFactor = d.e.map(lin);
    mats.push(o); matIndex.set(m, mats.length - 1); return mats.length - 1;
  };
  for (const part of parts) {
    const prims = [];
    for (const [m, p] of part.prims) {
      // game frame (x forward, y right, z up; 0.1 m) → glTF (metres, Y up, front +Z): X = -y, Y = z, Z = x.
      // Corners that share a place, a normal and a colour become one vertex.
      const nt = p.pos.length / 3, seen = new Map(), P3 = [], N3 = [], C4 = [], raw = new Uint32Array(nt);
      const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (let i = 0; i < nt; i++) {
        const q = [-p.pos[i * 3 + 1] * .1, p.pos[i * 3 + 2] * .1, p.pos[i * 3] * .1].map(Math.fround), m = [-p.nrm[i * 3 + 1], p.nrm[i * 3 + 2], p.nrm[i * 3]].map(Math.fround);
        const c = [0, 1, 2].map(k => Math.round(lin(p.col[i * 3 + k]) * 255)), key = q.join() + '|' + m.join() + '|' + c.join();
        let v = seen.get(key);
        if (v === undefined) { v = P3.length / 3; seen.set(key, v); P3.push(...q); N3.push(...m); C4.push(...c, 255); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], q[k]); mx[k] = Math.max(mx[k], q[k]); } }
        raw[i] = v;
      }
      const nv = P3.length / 3, pos = new Float32Array(P3), nrm = new Float32Array(N3), col = new Uint8Array(C4), idx = nv > 65535 ? new Uint32Array(nt) : new Uint16Array(nt);
      for (let t = 0; t < nt; t += 3) {   // wind each triangle counter-clockwise about its normal, as glTF asks
        const A = raw[t] * 3, Bq = raw[t + 1] * 3, C = raw[t + 2] * 3;
        const e1 = [pos[Bq] - pos[A], pos[Bq + 1] - pos[A + 1], pos[Bq + 2] - pos[A + 2]], e2 = [pos[C] - pos[A], pos[C + 1] - pos[A + 1], pos[C + 2] - pos[A + 2]], g = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const flip = g[0] * nrm[A] + g[1] * nrm[A + 1] + g[2] * nrm[A + 2] < 0;
        idx[t] = raw[t]; idx[t + 1] = raw[flip ? t + 2 : t + 1]; idx[t + 2] = raw[flip ? t + 1 : t + 2];
      }
      const acc = (data, type, extra = {}) => { accessors.push({ bufferView: view(data, data === idx ? 34963 : 34962), componentType: data instanceof Float32Array ? 5126 : data instanceof Uint32Array ? 5125 : data instanceof Uint8Array ? 5121 : 5123, count: data.length / (type === 'SCALAR' ? 1 : type === 'VEC4' ? 4 : 3), type, ...extra }); return accessors.length - 1; };
      prims.push({ attributes: { POSITION: acc(pos, 'VEC3', { min: mn, max: mx }), NORMAL: acc(nrm, 'VEC3'), COLOR_0: acc(col, 'VEC4', { normalized: true }) }, indices: acc(idx, 'SCALAR'), material: matOf(m), mode: 4 });
    }
    meshes.push({ name: part.name, primitives: prims });
    const o = part.origin; nodes.push({ name: part.name, mesh: meshes.length - 1, translation: [-o[1] * .1, o[2] * .1, o[0] * .1] }); nodes[0].children.push(nodes.length - 1);
  }
  const bin = Buffer.concat(bufs);
  const json = { asset: { version: '2.0', generator: 'Port Meridian make-models.mjs' }, scene: 0, scenes: [{ nodes: [0] }], nodes, meshes, materials: mats, accessors, bufferViews: views, buffers: [{ byteLength: bin.length }] };
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const h1 = Buffer.alloc(8); h1.writeUInt32LE(js.length, 0); h1.writeUInt32LE(0x4e4f534a, 4); const h2 = Buffer.alloc(8); h2.writeUInt32LE(bin.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, h1, js, h2, bin]);
}

export const MODEL_TYPES = ['compact', 'sport', 'pickup', 'van', 'bus'];   // (the box truck waits for textures: its load box is corrugated metal)
export function buildModel(type) { return glb(vehicle(type), type); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(OUT, { recursive: true });
  const index = { version: 1, about: 'Vehicle models by type. Generated by dev-tools/make-models.mjs; see CREDITS.md.', vehicles: {} };
  for (const type of MODEL_TYPES) {
    const parts = vehicle(type), file = `${type}.glb`, data = glb(parts, type);
    fs.writeFileSync(path.join(OUT, file), data);
    const tris = parts.reduce((a, p) => a + [...p.prims.values()].reduce((b, q) => b + q.pos.length / 9, 0), 0);
    index.vehicles[type] = { file, length: specOf({ type }).length / 10 };
    console.log(`${file.padEnd(12)} ${(data.length / 1024).toFixed(0).padStart(4)} KB  ${tris} triangles  ${parts.length} nodes`);
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 2) + '\n');
}
