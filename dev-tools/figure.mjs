// Figures as solid forms that melt into each other (v25.8, docs/PEOPLE-DESIGN.md). A form is a function (x, y, z) → its
// signed distance (negative inside, about right near the surface); forms are joined, cut and moved out as numbers, and one
// surface is taken from the result. So there is no seam where an arm meets a chest, and a garment is its body moved out.
// surface() makes the mesh, simplify() takes away the triangles nothing would show, and every normal, colour and bone
// weight is worked out afterwards from a corner's place, so none is blurred by the thinning.
// Frame: x forward, y to the figure's right, z up, 1 unit = 0.1 m.
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;

// ---- joining (k: how wide the joint is rounded) ----
export const join = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
export const cut = (a, b, k) => { const h = Math.max(k - Math.abs(a + b), 0) / k; return Math.max(a, -b) + h * h * k * .25; };   // a without b
export const both = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * .25; };

// ---- forms ----
// a limb: a cone from a (radius ra) to b (radius rb) with round ends
export function limb(a, b, ra, rb) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz, rr = ra - rb, a2 = l2 - rr * rr, il = 1 / l2, sg = Math.sign(rr) * rr * rr;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2], yy = px * bx + py * by + pz * bz, zz = yy - l2;
    const qx = px * l2 - bx * yy, qy = py * l2 - by * yy, qz = pz * l2 - bz * yy, x2 = qx * qx + qy * qy + qz * qz, y2 = yy * yy * l2, z2 = zz * zz * l2, k = sg * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il - rb;
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il - ra;
    return (Math.sqrt(x2 * a2 * il) + yy * rr) * il - ra;
  };
}
// an egg: centre, half sizes, and (optional) its own three axes
export function egg(c, r, ax = null) {
  return (x, y, z) => {
    let u = x - c[0], v = y - c[1], w = z - c[2];
    if (ax) { const a = u * ax[0][0] + v * ax[0][1] + w * ax[0][2], b = u * ax[1][0] + v * ax[1][1] + w * ax[1][2], d = u * ax[2][0] + v * ax[2][1] + w * ax[2][2]; u = a; v = b; w = d; }
    const k0 = Math.hypot(u / r[0], v / r[1], w / r[2]), k1 = Math.hypot(u / (r[0] * r[0]), v / (r[1] * r[1]), w / (r[2] * r[2]));
    return k1 < 1e-9 ? -Math.min(...r) : k0 * (k0 - 1) / k1;
  };
}
// one oval section of a trunk: how far (x, y) is outside it. f, b: its depth in front and behind
export const oval = (x, y, w, f, b) => { const h = x > 0 ? f : b, k0 = Math.hypot(x / h, y / w), k1 = Math.hypot(x / (h * h), y / (w * w)); return k1 < 1e-9 ? -Math.min(w, h) : k0 * (k0 - 1) / k1; };

// ---- noise, the same every time ----
const hsh = (i, j, k) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1442695041); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export function noise(x, y, z) {   // smooth, -1..1
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), q = t => t * t * (3 - 2 * t), u = q(x - i), v = q(y - j), w = q(z - k);
  const e = (dy, dz) => mix(hsh(i, j + dy, k + dz), hsh(i + 1, j + dy, k + dz), u);
  return mix(mix(e(0, 0), e(1, 0), v), mix(e(0, 1), e(1, 1), v), w) * 2 - 1;
}

// ---- the surface ----
export function gradient(f, x, y, z, e = .004) {
  const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
  const gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d, l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l, l / (4 * e)];
}
// Where f is 0 in the box lo..hi, as { P: [x, y, z, ...], T: [a, b, c, ...] } seen from outside counter-clockwise. h: the
// grid's step. One corner for each cell the surface passes through, then moved onto the surface.
export function surface(f, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1, B = 6;
  const D = new Float32Array(nx * ny * nz).fill(9), at = (i, j, k) => i + nx * (j + ny * k), on = new Uint8Array(nx * ny * nz);
  // only near the surface: a block of cells well inside or outside is left out
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const d = f(lo[0] + (i + B / 2) * h, lo[1] + (j + B / 2) * h, lo[2] + (k + B / 2) * h), far = Math.abs(d) > B * h * 1.35;
    for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) { const o = at(a, b, c); D[o] = far ? d : f(lo[0] + a * h, lo[1] + b * h, lo[2] + c * h); on[o] = far ? 0 : 1; }
  }
  const V = new Int32Array(nx * ny * nz).fill(-1), P = [], T = [], ED = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], c8 = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = at(i, j, k); let s = 0; for (let q = 0; q < 8; q++) { c8[q] = D[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (c8[q] < 0) s++; }
    if (!s || s === 8) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of ED) if ((c8[a] < 0) !== (c8[b] < 0)) { const t = c8[a] / (c8[a] - c8[b]); x += mix(a & 1, b & 1, t); y += mix(a >> 1 & 1, b >> 1 & 1, t); z += mix(a >> 2, b >> 2, t); n++; }
    let p = [lo[0] + (i + x / n) * h, lo[1] + (j + y / n) * h, lo[2] + (k + z / n) * h];
    for (let r = 0; r < 2; r++) { const g = gradient(f, ...p, h * .1), d = clamp(f(...p) / Math.max(g[3], .35), -h * .5, h * .5); p = [p[0] - g[0] * d, p[1] - g[1] * d, p[2] - g[2] * d]; }
    V[o] = P.length / 3; P.push(...p);
  }
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const l = (p, q) => (P[p * 3] - P[q * 3]) ** 2 + (P[p * 3 + 1] - P[q * 3 + 1]) ** 2 + (P[p * 3 + 2] - P[q * 3 + 2]) ** 2;
    if (flip) [b, d] = [d, b];
    if (l(a, c) < l(b, d)) T.push(a, b, c, a, c, d); else T.push(b, c, d, b, d, a);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = at(i, j, k), s = D[o] < 0;
    if (s !== D[o + 1] < 0) quad(V[at(i, j - 1, k - 1)], V[at(i, j, k - 1)], V[o], V[at(i, j - 1, k)], s);
    if (s !== D[at(i, j + 1, k)] < 0) quad(V[at(i - 1, j, k - 1)], V[at(i - 1, j, k)], V[o], V[at(i, j, k - 1)], s);
    if (s !== D[at(i, j, k + 1)] < 0) quad(V[at(i - 1, j - 1, k)], V[at(i, j - 1, k)], V[o], V[at(i - 1, j, k)], s);
  }
  return { P, T };
}
// only the triangles keep(x, y, z) says yes to (asked at their middles)
export function trim(M, keep) {
  const T = [], { P } = M;
  for (let t = 0; t < M.T.length; t += 3) { const [a, b, c] = [M.T[t] * 3, M.T[t + 1] * 3, M.T[t + 2] * 3]; if (keep((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3)) T.push(M.T[t], M.T[t + 1], M.T[t + 2]); }
  return pack({ P, T });
}
function pack({ P, T }) { const map = new Map(), Q = [], U = []; for (const v of T) { let n = map.get(v); if (n === undefined) { map.set(v, n = Q.length / 3); Q.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); } U.push(n); } return { P: Q, T: U }; }

// Down to about `want` triangles, by joining the two corners whose joining moves the surface least (quadric error). care(x,
// y, z): how much an error matters there (1: usual; a face more). An open edge keeps its line.
export function simplify(M, want, care = () => 1) {
  const n = M.P.length / 3, P = Float64Array.from(M.P), T = Int32Array.from(M.T), nt = T.length / 3, Q = new Float64Array(n * 10), dead = new Uint8Array(nt), of = Array.from({ length: n }, () => []);
  const add = (v, a, b, c, d, w) => { const o = v * 10; Q[o] += w * a * a; Q[o + 1] += w * a * b; Q[o + 2] += w * a * c; Q[o + 3] += w * a * d; Q[o + 4] += w * b * b; Q[o + 5] += w * b * c; Q[o + 6] += w * b * d; Q[o + 7] += w * c * c; Q[o + 8] += w * c * d; Q[o + 9] += w * d * d; };
  const nrm = (a, b, c) => { const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
  const edges = new Map(), ek = (a, b) => a < b ? a * n + b : b * n + a, K = new Float64Array(n);
  for (let v = 0; v < n; v++) K[v] = care(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  for (let t = 0; t < nt; t++) {
    const v = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]], N = nrm(v[0] * 3, v[1] * 3, v[2] * 3), A = Math.hypot(...N) || 1e-12, a = N[0] / A, b = N[1] / A, c = N[2] / A, d = -(a * P[v[0] * 3] + b * P[v[0] * 3 + 1] + c * P[v[0] * 3 + 2]);
    for (let q = 0; q < 3; q++) { add(v[q], a, b, c, d, A * K[v[q]]); of[v[q]].push(t); const e = ek(v[q], v[(q + 1) % 3]); edges.set(e, (edges.get(e) || 0) + 1); }
  }
  for (let t = 0; t < nt; t++) for (let q = 0; q < 3; q++) {   // an open edge: a wall standing on it
    const u = T[t * 3 + q], v = T[t * 3 + (q + 1) % 3]; if (edges.get(ek(u, v)) !== 1) continue;
    const N = nrm(T[t * 3] * 3, T[t * 3 + 1] * 3, T[t * 3 + 2] * 3), e = [P[v * 3] - P[u * 3], P[v * 3 + 1] - P[u * 3 + 1], P[v * 3 + 2] - P[u * 3 + 2]], L = Math.hypot(...e);
    const w = [N[1] * e[2] - N[2] * e[1], N[2] * e[0] - N[0] * e[2], N[0] * e[1] - N[1] * e[0]], l = Math.hypot(...w) || 1, d = -(w[0] * P[u * 3] + w[1] * P[u * 3 + 1] + w[2] * P[u * 3 + 2]) / l;
    for (const x of [u, v]) add(x, w[0] / l, w[1] / l, w[2] / l, d, L * L * 12);
  }
  const err = (o1, o2, x, y, z) => { const q = i => Q[o1 + i] + Q[o2 + i]; return q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9); };
  const best = (u, v) => {
    const a = u * 10, b = v * 10, q = i => Q[a + i] + Q[b + i], A = q(0), Bq = q(1), C = q(2), E = q(4), F = q(5), I = q(7), x3 = -q(3), y3 = -q(6), z3 = -q(8);
    const c0 = E * I - F * F, c1 = C * F - Bq * I, c2 = Bq * F - C * E, det = A * c0 + Bq * c1 + C * c2, mx = (P[u * 3] + P[v * 3]) / 2, my = (P[u * 3 + 1] + P[v * 3 + 1]) / 2, mz = (P[u * 3 + 2] + P[v * 3 + 2]) / 2, len = Math.hypot(P[u * 3] - P[v * 3], P[u * 3 + 1] - P[v * 3 + 1], P[u * 3 + 2] - P[v * 3 + 2]);
    const cand = [[mx, my, mz], [P[u * 3], P[u * 3 + 1], P[u * 3 + 2]], [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]];
    if (Math.abs(det) > 1e-9 * (A + E + I) ** 3) { const p = [(x3 * c0 + y3 * c1 + z3 * c2) / det, (x3 * c1 + y3 * (A * I - C * C) + z3 * (Bq * C - A * F)) / det, (x3 * c2 + y3 * (Bq * C - A * F) + z3 * (A * E - Bq * Bq)) / det]; if (Math.hypot(p[0] - mx, p[1] - my, p[2] - mz) < len) cand.push(p); }
    let g = null, ge = Infinity; for (const p of cand) { const e = err(a, b, ...p); if (e < ge - 1e-15) { ge = e; g = p; } }
    return [Math.max(ge, 0) + 1e-7 * len * len * (K[u] + K[v]), g];
  };
  // a heap of [cost, u, v, the two corners' ages]
  const H = [], age = new Int32Array(n), gone = new Uint8Array(n), less = (a, b) => a[0] !== b[0] ? a[0] < b[0] : a[1] !== b[1] ? a[1] < b[1] : a[2] < b[2];
  const push = e => { let i = H.length; H.push(e); while (i) { const p = i - 1 >> 1; if (!less(e, H[p])) break; H[i] = H[p]; i = p; } H[i] = e; };
  const pop = () => { const r = H[0], e = H.pop(), m = H.length; if (m) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && less(H[c + 1], H[c])) c++; if (!less(H[c], e)) break; H[i] = H[c]; i = c; } H[i] = e; } return r; };
  const offer = (u, v) => { if (u > v) [u, v] = [v, u]; push([best(u, v)[0], u, v, age[u], age[v]]); };
  for (const e of edges.keys()) offer(Math.floor(e / n), e % n);
  let left = nt;
  while (left > want && H.length) {
    const [, u, v, au, av] = pop(); if (gone[u] || gone[v] || age[u] !== au || age[v] !== av) continue;
    const g = best(u, v)[1], ring = w => { const s = new Set(); for (const t of of[w]) if (!dead[t]) for (let q = 0; q < 3; q++) if (T[t * 3 + q] !== w) s.add(T[t * 3 + q]); return s; }, ru = ring(u), rv = ring(v);
    let shared = 0, tris = 0; for (const x of ru) if (rv.has(x)) shared++;
    for (const t of of[u]) if (!dead[t] && (T[t * 3] === v || T[t * 3 + 1] === v || T[t * 3 + 2] === v)) tris++;
    if (shared !== tris) continue;   // (it would pinch the surface)
    let bad = false;
    for (const w of [u, v]) for (const t of of[w]) {   // no triangle may turn over
      if (dead[t] || bad) continue; const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2]; if ((a === u || b === u || c === u) && (a === v || b === v || c === v)) continue;
      const N0 = nrm(a * 3, b * 3, c * 3), s = [P[w * 3], P[w * 3 + 1], P[w * 3 + 2]]; P[w * 3] = g[0]; P[w * 3 + 1] = g[1]; P[w * 3 + 2] = g[2]; const N1 = nrm(a * 3, b * 3, c * 3); P[w * 3] = s[0]; P[w * 3 + 1] = s[1]; P[w * 3 + 2] = s[2];
      if (N0[0] * N1[0] + N0[1] * N1[1] + N0[2] * N1[2] < .35 * Math.hypot(...N0) * Math.hypot(...N1)) bad = true;
    }
    if (bad) continue;
    P[u * 3] = g[0]; P[u * 3 + 1] = g[1]; P[u * 3 + 2] = g[2]; for (let i = 0; i < 10; i++) Q[u * 10 + i] += Q[v * 10 + i]; K[u] = Math.max(K[u], K[v]); gone[v] = 1; age[u]++;
    for (const t of of[v]) { if (dead[t]) continue; if (T[t * 3] === u || T[t * 3 + 1] === u || T[t * 3 + 2] === u) { dead[t] = 1; left--; continue; } for (let q = 0; q < 3; q++) if (T[t * 3 + q] === v) T[t * 3 + q] = u; of[u].push(t); }
    of[u] = of[u].filter(t => !dead[t]); of[v] = [];
    for (const x of ring(u)) offer(u, x);
  }
  const U = []; for (let t = 0; t < nt; t++) if (!dead[t]) U.push(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]);
  return pack({ P, T: U });
}
// how open a place is to the sky, 0..1, from the distances found going out along its normal: folds, collars and armpits darken
export function open(f, p, n, reach = 1, k = 1) { let o = 0, w = 1, s = 0; for (let i = 1; i <= 5; i++) { const h = reach * i * i / 25; o += w * clamp((h - f(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h)) / h, 0, 1); s += w; w *= .8; } return clamp(1 - k * o / s, 0, 1); }
