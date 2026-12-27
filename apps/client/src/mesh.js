// Packs recorded polygons (the recorder's lists, see REC in game.js) into one static GPU mesh: the
// parts of the world that don't change are built once and drawn many times.
// Positions are relative to the mesh's own corner (ox, oy), so float32 stays exact however far out it
// lies. Sun shading isn't baked in: a vertex carries its normal and the shader applies shadeN's formula.
import { VIEW } from './reach.js';
export const MESH_STRIDE = 40;   // pos 3f · uv 2f · colour 4u8 · layer/mode/emit/night 4u8 · material/style·tone/door 4u8 · normal 4i8 (x, y, z, w = 127 for not shaded) · bias f
// (v21.6) a building mesh's vertices add the building's centre (2f, from the mesh's corner) and its tag (4u8, see OBJ_*);
// (v21.15) and, for a polygon seen from one side only, where its plane lies (1f: the plane's offset along the normal the
// shader reads, from the mesh's corner), the same at every corner, so that the shader decides the side once per polygon
export const MESH_OBJ_STRIDE = 56;
// points, colour, mul, tex, bias, su, sv, ou, ov, emitMul, state (emit | tone << 8 | material << 16), tag (see packMesh)
export const REC_SLOTS = 12;
// A building mesh holds every version of its buildings, and the shader shows the right one (gl-renderer MESH_OBJ):
export const OBJ_NEAR = 1, OBJ_FAR = 2, OBJ_DAY = 4, OBJ_NIGHT = 8;   // near only (in 1500), far only, day only (not lit), lit only
export const OBJ_HOUSE = 16, OBJ_PART = 32, OBJ_SMALL = 64;           // how the building fades: a house gives way to its block; a parcel building drops out (a small one sooner)
// (v21.14) OBJ_DEEP with OBJ_NEAR: a window's depth, shown only within DEEP_R of the building's centre; with OBJ_FAR:
// the flat painted wall it replaces, shown from DEEP_R out to 1500 (in the tag it sits above the facing bits)
export const OBJ_DEEP = 128, DEEP_R = 700 * VIEW, NEAR_R = 1500 * VIEW;   // NEAR_R: where a building's near detail gives way to its far (v25.12: 1500 times VIEW)
// a polygon's plane normal (Newell), turned to the side it is seen from (up: z >= 0), octahedral in two bytes
function planeOct(pts, up) {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; x += (a.y - b.y) * (a.z + b.z); y += (a.z - b.z) * (a.x + b.x); z += (a.x - b.x) * (a.y + b.y); }
  if ((z >= 0) !== up) { x = -x; y = -y; z = -z; }
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / l, v = y / l;
  if (z < 0) { const pu = u; u = (1 - Math.abs(v)) * (pu >= 0 ? 1 : -1); v = (1 - Math.abs(pu)) * (v >= 0 ? 1 : -1); }
  return [Math.round((u * .5 + .5) * 255), Math.round((v * .5 + .5) * 255)];
}
// the normal the shader reads back from planeOct's two bytes (gl-renderer MESH_OBJ), so a polygon's offset uses the same
// (v22.4) texture coordinates far from the origin: a polygon's coordinates (texels·64 per repeat, from world position)
// drop a whole number of UV_WRAP repeats near its first corner, the same at every corner, so they stay small enough for
// 32-bit floats out to the world's edge. 500 repeats move every sample the shader takes by whole repeats too (the
// anti-tiling ×0.37 turned by (0.8, 0.6), the near grain ×4 turned by (0.6, 0.8), ×1.3, the facades' ×4, ×8, ×12), so
// neighbours with different shifts still meet. Lit (emit) and facade (proc) textures hash their window cells on the
// coordinates, so they keep theirs.
export const UV_WRAP = 500 * 64;
export const uvShift = (tex, t) => tex && !tex.proc && !tex.emit ? Math.round(t / UV_WRAP) * UV_WRAP : 0;
export function octNormal(b0, b1) {
  const ex = b0 * (2 / 255) - 1, ey = b1 * (2 / 255) - 1, z = 1 - Math.abs(ex) - Math.abs(ey);
  return z < 0 ? [(1 - Math.abs(ey)) * (ex >= 0 ? 1 : -1), (1 - Math.abs(ex)) * (ey >= 0 ? 1 : -1), z] : [ex, ey, z];
}
const FACE_AXES = [null, [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
// a normal is four signed bytes, read normalized: x, y, z, and w = 1 (127) for not shaded
export const n8 = v => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 255;
// rec: the recording. A negative mul is -(k+1): shade with the k-th normal in normals (x,y,z triples), times
// factors[k] if there is one (a shade taken and then scaled, see shadeK in game.js); otherwise it is a plain
// factor. Opaque triangles come first in the index list, then see-through ones.
// objs (building meshes): a polygon's tag is objs index << 8 | facing << 4 | version bits, objs[i] = { cx, cy, flags };
// facing (1 +x, 2 -x, 3 +y, 4 -y): seen from that side only; 5, 6: from the upper or lower side of its own plane,
// whose normal goes in the tag's last two bytes (octahedral).
// (v21.29) ranges (a props mesh, gl-renderer MESH_PROP): two numbers a polygon, where it shows from and its reach, from its
// object's centre; they go where a building mesh keeps its facing (aSide, and the tag's last two bytes, whole units).
// A props polygon is seen from every side, and its tag's low bits are MESH_PROP's (fade, unit fade, day, lit).
export function packMesh(rec, normals, ox, oy, parse, factors = null, objs = null, ranges = null) {
  const S = objs ? MESH_OBJ_STRIDE : MESH_STRIDE, FW = S / 4;
  const rgbaColor = c => typeof c === 'string' ? parse(c) : c;   // (a colour is a string or, as worldPolyT takes it too, [r, g, b, a])
  let nv = 0, nt = 0, nTrans = 0;
  const trans = i => !rec[i + 3] && rgbaColor(rec[i + 1])[3] < .985;
  for (let i = 0; i < rec.length; i += REC_SLOTS) { const n = rec[i].length; if (n < 3) continue; nv += n; nt += n - 2; if (trans(i)) nTrans += n - 2; }
  const buf = new ArrayBuffer(nv * S), f = new Float32Array(buf), u8 = new Uint8Array(buf), u32 = new Uint32Array(buf);
  const idx = new (nv > 65535 ? Uint32Array : Uint16Array)(nt * 3);
  let v = 0, io = 0, it = (nt - nTrans) * 3;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < rec.length; i += REC_SLOTS) {
    const pts = rec[i], n = pts.length; if (n < 3) continue;
    const col = rgbaColor(rec[i + 1]), mul = rec[i + 2], tex = rec[i + 3], su = rec[i + 5], sv = rec[i + 6], ou = rec[i + 7], ov = rec[i + 8];
    let k = 1, nrm = 127 << 24;   // w = 1: not shaded
    if (mul < 0) { const q = (-mul - 1) * 3; if (!(q + 2 < normals.length) || q % 3) throw new Error('mesh: a shade was changed after it was taken'); nrm = n8(normals[q]) | n8(normals[q + 1]) << 8 | n8(normals[q + 2]) << 16; if (factors && factors[q / 3] !== undefined) k = factors[q / 3]; } else k = mul;
    const c8 = q => Math.max(0, Math.min(255, Math.round(q * k))), mode = tex ? (tex.proc ? 4 | tex.sty >> 3 << 4 : tex.cutout ? 2 : tex.emit ? 3 : 1) : 0;
    const tr = trans(i), a = tr ? Math.round(col[3] * 255) : 255, r = c8(col[0]), g = c8(col[1]), b = c8(col[2]), ne = tex ? Math.max(0, Math.min(255, Math.round(rec[i + 9] * 255))) : 0, base = v;
    const st = rec[i + 10] | 0, sty = (tex && tex.proc ? tex.sty & 7 : 0) | (st >> 8 & 255), tag = rec[i + 11] | 0, ob0 = objs ? objs[tag >> 8] : null, face = ranges ? 0 : tag >> 4 & 7, po = ob0 && face >= 5 ? planeOct(pts, face === 5) : null;
    // (v21.15) one-sided: the plane's offset along the normal the shader uses, at the polygon's centre. Deciding the side
    // from each corner's own position split a polygon whose plane the camera was within a few centimetres of (the normal
    // is two bytes, not exact): the hidden corners went behind the camera and the rest drew a sheet out to the middle
    let side = 0;
    if (ob0 && face) {
      const fn = po ? octNormal(po[0], po[1]) : FACE_AXES[face] || [0, 0, 0];
      let sx = 0, sy = 0, sz = 0; for (const p of pts) { sx += p.x - ox; sy += p.y - oy; sz += p.z; }
      side = (sx * fn[0] + sy * fn[1] + sz * fn[2]) / n;
    }
    const p0 = pts[0], shU = uvShift(tex, (p0.u ?? p0.x) * su + ou), shV = uvShift(tex, (p0.v ?? p0.y) * sv + ov);
    for (const p of pts) {
      const o = v * FW, ob = v * S, x = p.x - ox, y = p.y - oy;
      f[o] = x; f[o + 1] = y; f[o + 2] = p.z;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z;
      if (tex) { f[o + 3] = ((p.u ?? p.x) * su + ou - shU) / 64; f[o + 4] = ((p.v ?? p.y) * sv + ov - shV) / 64; }
      u8[ob + 20] = r; u8[ob + 21] = g; u8[ob + 22] = b; u8[ob + 23] = a;
      u8[ob + 24] = tex ? tex.glIndex : 0; u8[ob + 25] = mode; u8[ob + 26] = st & 255; u8[ob + 27] = ne;
      u8[ob + 28] = st >> 16 & 255; u8[ob + 29] = sty;
      // (v21.31) a smooth surface (a shaded polygon whose points carry N): each corner its own direction, w -1 (lit per pixel)
      u32[o + 8] = mul < 0 && p.N ? n8(p.N[0]) | n8(p.N[1]) << 8 | n8(p.N[2]) << 16 | 129 << 24 : nrm; f[o + 9] = rec[i + 4];
      if (ob0 && ranges) { const q = (i / REC_SLOTS) * 2, rch = Math.max(0, Math.min(65535, Math.round(ranges[q + 1]))); f[o + 10] = ob0.cx - ox; f[o + 11] = ob0.cy - oy; u8[ob + 48] = tag & 15; u8[ob + 49] = 0; u8[ob + 50] = rch & 255; u8[ob + 51] = rch >> 8; f[o + 13] = ranges[q]; }
      else if (ob0) { f[o + 10] = ob0.cx - ox; f[o + 11] = ob0.cy - oy; u8[ob + 48] = (tag & 15) | ob0.flags | (tag & OBJ_DEEP); u8[ob + 49] = face; if (po) { u8[ob + 50] = po[0]; u8[ob + 51] = po[1]; } f[o + 13] = side; }
      v++;
    }
    for (let t = 1; t < n - 1; t++) { if (tr) { idx[it++] = base; idx[it++] = base + t; idx[it++] = base + t + 1; } else { idx[io++] = base; idx[io++] = base + t; idx[io++] = base + t + 1; } }
  }
  return { verts: u8, idx, opaque: (nt - nTrans) * 3, trans: nTrans * 3, ox, oy, box: [x0, y0, z0, x1, y1, z1] };
}

// (v21.29) A props mesh records an object at a distance inside each step its drawer distinguishes (game.js recProp).
// propSteps: the steps of edges (in the drawer's distance, ascending) up to cut, where the drawer stops: [lo, hi, d],
// d the distance it is recorded at (lo -Infinity for the first).
export function propSteps(edges, cut) {
  const S = []; let lo = -Infinity;
  for (const e of edges) { if (e >= cut) break; S.push([lo, e]); lo = e; }
  S.push([lo, cut]);
  return S.map(([l, h]) => [l, h, l === -Infinity ? Math.min(h - 1, Math.max(0, h * .5)) : h === cut ? Math.min((l + h) / 2, l + 300) : (l + h) / 2]);
}
// stepRuns: the polygons of each step by identity (keys, in the order drawn; a repeated key counts as another polygon),
// as runs over consecutive steps: { b0, b1, j } (j its index in step b0), so one the same in neighbouring steps is kept once.
export function stepRuns(keysByStep) {
  let open = new Map(); const runs = [];
  keysByStep.forEach((keys, b) => {
    const seen = new Map(), now = new Map();
    keys.forEach((k0, j) => {
      const n = (seen.get(k0) || 0) + 1; seen.set(k0, n); const k = k0 + '#' + n, o = open.get(k);
      if (o) { now.set(k, o); open.delete(k); } else now.set(k, { b0: b, j });
    });
    for (const o of open.values()) runs.push({ ...o, b1: b - 1 });
    open = now;
  });
  for (const o of open.values()) runs.push({ ...o, b1: keysByStep.length - 1 });
  return runs;
}
