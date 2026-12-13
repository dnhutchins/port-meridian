// Packs recorded polygons (the recorder's lists, see REC in game.js) into one static GPU mesh: the
// parts of the world that don't change are built once and drawn many times.
// Positions are relative to the mesh's own corner (ox, oy), so float32 stays exact however far out it
// lies. Sun shading isn't baked in: a vertex carries its normal and the shader applies shadeN's formula.
export const MESH_STRIDE = 40;   // pos 3f · uv 2f · colour 4u8 · layer/mode/emit/night 4u8 · material 4u8 · normal 10:10:10:2 · bias f
const REC_SLOTS = 10;            // points, colour, mul, tex, bias, su, sv, ou, ov, emitMul
const n10 = v => Math.round(Math.max(-1, Math.min(1, v)) * 511) & 1023;
// rec: the recording. A negative mul is -(k+1): shade with the k-th normal in normals (x,y,z triples);
// otherwise it is a plain factor. Opaque triangles come first in the index list, then see-through ones.
export function packMesh(rec, normals, ox, oy, parse) {
  const rgbaColor = c => typeof c === 'string' ? parse(c) : c;   // (a colour is a string or, as worldPolyT takes it too, [r, g, b, a])
  let nv = 0, nt = 0, nTrans = 0;
  const trans = i => !rec[i + 3] && rgbaColor(rec[i + 1])[3] < .985;
  for (let i = 0; i < rec.length; i += REC_SLOTS) { const n = rec[i].length; if (n < 3) continue; nv += n; nt += n - 2; if (trans(i)) nTrans += n - 2; }
  const buf = new ArrayBuffer(nv * MESH_STRIDE), f = new Float32Array(buf), u8 = new Uint8Array(buf), u32 = new Uint32Array(buf);
  const idx = new (nv > 65535 ? Uint32Array : Uint16Array)(nt * 3);
  let v = 0, io = 0, it = (nt - nTrans) * 3;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < rec.length; i += REC_SLOTS) {
    const pts = rec[i], n = pts.length; if (n < 3) continue;
    const col = rgbaColor(rec[i + 1]), mul = rec[i + 2], tex = rec[i + 3], su = rec[i + 5], sv = rec[i + 6], ou = rec[i + 7], ov = rec[i + 8];
    let k = 1, nrm = 1 << 30;   // w = 1: not shaded
    if (mul < 0) { const q = (-mul - 1) * 3; if (!(q + 2 < normals.length) || q % 3) throw new Error('mesh: a shade was changed after it was taken'); nrm = n10(normals[q]) | n10(normals[q + 1]) << 10 | n10(normals[q + 2]) << 20; } else k = mul;
    const c8 = q => Math.max(0, Math.min(255, Math.round(q * k))), mode = tex ? (tex.proc ? 4 : tex.cutout ? 2 : tex.mips[0].e ? 3 : 1) : 0;
    const tr = trans(i), a = tr ? Math.round(col[3] * 255) : 255, r = c8(col[0]), g = c8(col[1]), b = c8(col[2]), ne = tex ? Math.max(0, Math.min(255, Math.round(rec[i + 9] * 255))) : 0, base = v;
    for (const p of pts) {
      const o = v * 10, ob = v * MESH_STRIDE, x = p.x - ox, y = p.y - oy;
      f[o] = x; f[o + 1] = y; f[o + 2] = p.z;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z;
      if (tex) { f[o + 3] = ((p.u ?? p.x) * su + ou) / 64; f[o + 4] = ((p.v ?? p.y) * sv + ov) / 64; }
      u8[ob + 20] = r; u8[ob + 21] = g; u8[ob + 22] = b; u8[ob + 23] = a;
      u8[ob + 24] = tex ? tex.glIndex : 0; u8[ob + 25] = mode; u8[ob + 27] = ne;
      if (tex && tex.proc) u8[ob + 29] = tex.sty;
      u32[o + 8] = nrm; f[o + 9] = rec[i + 4]; v++;
    }
    for (let t = 1; t < n - 1; t++) { if (tr) { idx[it++] = base; idx[it++] = base + t; idx[it++] = base + t + 1; } else { idx[io++] = base; idx[io++] = base + t; idx[io++] = base + t + 1; } }
  }
  return { verts: u8, idx, opaque: (nt - nTrans) * 3, trans: nTrans * 3, ox, oy, box: [x0, y0, z0, x1, y1, z1] };
}
