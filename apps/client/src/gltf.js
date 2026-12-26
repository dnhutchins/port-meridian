// A small reader for binary glTF 2.0 (.glb), written for the game: no library.
// readModel(arrayBuffer, { scale }) returns one vertex buffer and one index buffer for the whole model,
// in the game's vehicle frame (x forward, y right, z up, 1 unit = 0.1 m), split into parts:
//   { verts: ArrayBuffer (MODEL_STRIDE bytes a vertex: position 3f · normal 4i8 · colour 4u8 · texture coordinates 2 half floats),
//     idx: Uint16Array | Uint32Array, parts: [{ name, origin: [x, y, z], prims: [{ material, kind, texture, first, count, alpha, emissive }] }],
//     box: [x0, y0, z0, x1, y1, z1], triangles, notes: [...] }
// A node whose name starts with "wheel", "door", "prop", "rotor", "surf" or "ctl" keeps its own origin (the game turns it there; v25.3:
// about the line in its extras, pmAxis, given in the game's frame, if it has one: part.axis); every other node
// is baked into the model's frame. What a primitive is for comes from its material's name (KINDS), else from
// its values: see-through is glass, fully metallic is metal.
// Read (v24.3): positions and normals as whole numbers (KHR_mesh_quantization), sized by their node's scale.
// Read: meshes (POSITION, NORMAL, COLOR_0, TEXCOORD_0, indices), the node tree, materials' base colour, alpha
// and emissive colour, and (v21.10) the name of one of the game's own materials in a material's extras
// ({ "pmTexture": "metal" }: texture is that name; TEXCOORD_0 is in tiles, 1 = one 256-texel tile). The game
// checks the name against its library. Not read: pictures (textures in the file: noted, the base colour is
// used), animation. Refused: files that require an extension (compressed geometry and the like), skins,
// morph targets, sparse accessors.
export const MODEL_STRIDE = 24;
export const KINDS = { paint: 'paint', shade: 'paint', hub: 'hub', glass: 'glass', lamp_head: 'lamp_head', lamp_tail: 'lamp_tail', sign: 'sign', chrome: 'metal', cloth: 'cloth', gauge: 'gauge', gauge_red: 'gauge', beacon_l: 'beacon', beacon_r: 'beacon',
  accent: 'accent', lamp_red: 'nav', lamp_green: 'nav', lamp_strobe: 'strobe', lamp_beacon: 'flash', lamp_landing: 'landing', lamp_glow: 'glow', lamp_drive: 'drive',
  canopy: 'canopy', canopy_r: 'canopy_r', glow_green: 'screen', glow_cyan: 'screen', glow_amber: 'screen' };   // (beacon: the tow truck's light bar, two halves; from accent on, v24.9: the aircraft's)
// a float as IEEE half (the texture coordinates: ±65504, 11 bits of precision)
const f32b = new Float32Array(1), u32b = new Uint32Array(f32b.buffer);
export function toHalf(v) {
  f32b[0] = v; const x = u32b[0], sgn = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112, m = x & 0x7fffff;
  if (e <= 0) return e < -10 ? sgn : sgn | ((m | 0x800000) >> (1 - e) + 13);
  if (e >= 31) return sgn | 0x7c00;
  return sgn | (e << 10) | ((m + 0x1000) >> 13);   // (rounded; a carry into the exponent is still right)
}
const COMPONENTS = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const srgb = c => { c = Math.max(0, Math.min(1, c)); return c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055; };
const fail = m => { throw new Error('model: ' + m); };

function mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; }
function local(n) {   // a node's own matrix, column-major
  if (n.matrix) return n.matrix.slice();
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
}

const EXTENSIONS = new Set(['KHR_mesh_quantization']);   // (the accessors read every number type already)
export function parseGlb(buffer) {
  const dv = new DataView(buffer);
  if (buffer.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) fail('not a binary glTF file');
  if (dv.getUint32(4, true) !== 2) fail('glTF version ' + dv.getUint32(4, true) + ' is not supported (2 is)');
  const total = dv.getUint32(8, true); if (total > buffer.byteLength) fail('the file is cut short');
  let off = 12, json = null, bin = null;
  while (off + 8 <= total) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true); off += 8;
    if (off + len > total) fail('the file is cut short');
    if (type === 0x4e4f534a) { try { json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, off, len))); } catch { fail('its JSON does not parse'); } }
    else if (type === 0x004e4942 && !bin) bin = new Uint8Array(buffer, off, len);
    off += len + (4 - len % 4) % 4;
  }
  if (!json) fail('no JSON chunk');
  if (json.asset?.version && !String(json.asset.version).startsWith('2')) fail('glTF version ' + json.asset.version + ' is not supported');
  const lacks = (json.extensionsRequired || []).filter(e => !EXTENSIONS.has(e));
  if (lacks.length) fail('it requires ' + lacks.join(', ') + ', which this reader does not have');
  return { json, bin };
}

// (v24.3) what the game draws of a part: its primitives, with neighbours that are drawn alike joined into one. The
// base colours are in the vertices, so two plain materials differ in nothing the renderer is told. A light bar's two
// halves flash in turn, and a textured primitive has its own material: those stay apart.
export function drawsOf(prims) {
  const out = [];
  for (const p of prims) {
    const a = out[out.length - 1];
    if (a && a.kind === p.kind && a.alpha === p.alpha && !a.texture && !p.texture && p.kind !== 'beacon' && a.first + a.count === p.first) a.count += p.count; else out.push({ ...p });
  }
  return out;
}

export function readModel(buffer, { scale = 1 } = {}) {
  const { json, bin } = parseGlb(buffer), notes = [];
  const accessor = (i, want) => {
    const a = json.accessors?.[i]; if (!a) fail('accessor ' + i + ' is missing');
    if (a.sparse) fail('sparse accessors are not supported');
    const v = json.bufferViews?.[a.bufferView]; if (!v || !bin) fail('accessor ' + i + ' has no data');
    if ((v.buffer || 0) !== 0) fail('only the embedded buffer is read');
    const [Arr, size] = COMPONENTS[a.componentType] || fail('component type ' + a.componentType), w = WIDTH[a.type] || fail('accessor type ' + a.type);
    if (want && !want.includes(a.type)) fail('expected ' + want.join(' or ') + ', found ' + a.type);
    const stride = v.byteStride || size * w, start = (v.byteOffset || 0) + (a.byteOffset || 0);
    if (start + stride * (a.count - 1) + size * w > bin.byteLength) fail('accessor ' + i + ' runs past the end of the data');
    const out = new Float64Array(a.count * w), dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
    const k = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] || 1 : 1;
    for (let n = 0; n < a.count; n++) for (let c = 0; c < w; c++) out[n * w + c] = dv[get](start + n * stride + c * size, true) / k;
    return { data: out, count: a.count, width: w };
  };
  if (json.skins?.length) notes.push('skins are not read: the model is drawn in its rest pose');
  if (json.animations?.length) notes.push('animations are not read');
  if (json.textures?.length) notes.push('pictures in the file are not read: base colours are used');

  // glTF (metres, Y up, front +Z) → the game's vehicle frame (x forward, y right, z up, 0.1 m)
  const K = 10 * scale, toGame = (X, Y, Z) => [Z * K, -X * K, Y * K], dirGame = (X, Y, Z) => [Z, -X, Y];
  const V = [], I = [], parts = [], box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  let nv = 0;
  const visit = (ni, parent) => {
    const node = json.nodes?.[ni]; if (!node) fail('node ' + ni + ' is missing');
    const M = mul(parent, local(node));
    if (node.mesh !== undefined) {
      const mesh = json.meshes?.[node.mesh] || fail('mesh ' + node.mesh + ' is missing'), own = /^(wheel|door|prop|rotor|surf|ctl)/i.test(node.name || '');
      const o = own ? [M[12], M[13], M[14]] : [0, 0, 0], og = toGame(o[0], o[1], o[2]), part = { name: node.name || mesh.name || 'part' + parts.length, origin: own ? og : [0, 0, 0], prims: [] }; if (own && Array.isArray(node.extras?.pmAxis)) part.axis = node.extras.pmAxis.slice(0, 3).map(Number);
      for (const pr of mesh.primitives || []) {
        if (pr.mode !== undefined && pr.mode !== 4) fail('only triangle lists are read');
        if (pr.targets?.length) fail('morph targets are not supported');
        if (pr.attributes?.POSITION === undefined) fail('a primitive has no POSITION');
        const P = accessor(pr.attributes.POSITION, ['VEC3']), n = P.count;
        for (const at of ['NORMAL', 'COLOR_0', 'TEXCOORD_0']) if (pr.attributes[at] !== undefined && json.accessors?.[pr.attributes[at]]?.count !== n) fail(at + ' has a different count from POSITION');
        const ix = pr.indices !== undefined ? accessor(pr.indices, ['SCALAR']).data : Float64Array.from({ length: n }, (_, k) => k);
        if (ix.length % 3) fail('an index count is not a multiple of three');
        let Nn = pr.attributes.NORMAL !== undefined ? accessor(pr.attributes.NORMAL, ['VEC3']).data : null;
        if (!Nn) {   // no normals in the file: smooth ones from the faces
          Nn = new Float64Array(n * 3);
          for (let t = 0; t < ix.length; t += 3) {
            const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3, d = P.data;
            const e = [d[b] - d[a], d[b + 1] - d[a + 1], d[b + 2] - d[a + 2]], f = [d[c] - d[a], d[c + 1] - d[a + 1], d[c + 2] - d[a + 2]], g = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
            for (const q of [a, b, c]) { Nn[q] += g[0]; Nn[q + 1] += g[1]; Nn[q + 2] += g[2]; }
          }
        }
        const C = pr.attributes.COLOR_0 !== undefined ? accessor(pr.attributes.COLOR_0, ['VEC3', 'VEC4']) : null;
        const mat = json.materials?.[pr.material] || {}, pbr = mat.pbrMetallicRoughness || {}, bc = pbr.baseColorFactor || [1, 1, 1, 1], name = mat.name || '';
        const UV = pr.attributes.TEXCOORD_0 !== undefined ? accessor(pr.attributes.TEXCOORD_0, ['VEC2']) : null;
        let texture = typeof mat.extras?.pmTexture === 'string' ? mat.extras.pmTexture : null;
        if (texture && !UV) { notes.push(`material ${name || pr.material} names ${texture} but has no TEXCOORD_0: drawn untextured`); texture = null; }
        const alpha = mat.alphaMode === 'BLEND' ? bc[3] ?? 1 : 1;
        const kind = KINDS[name] || (alpha < .999 ? 'glass' : (pbr.metallicFactor ?? 1) > .9 && pbr.baseColorTexture === undefined && name ? 'metal' : 'plain');
        const tinted = kind === 'paint' || kind === 'hub' || kind === 'accent';   // these take a colour from the game; the file's is only a shade
        for (let k = 0; k < n; k++) {
          const x = P.data[k * 3], y = P.data[k * 3 + 1], z = P.data[k * 3 + 2];
          const w = [M[0] * x + M[4] * y + M[8] * z + M[12] - o[0], M[1] * x + M[5] * y + M[9] * z + M[13] - o[1], M[2] * x + M[6] * y + M[10] * z + M[14] - o[2]], g = toGame(w[0], w[1], w[2]);
          const a = Nn[k * 3], b = Nn[k * 3 + 1], c = Nn[k * 3 + 2], m = dirGame(M[0] * a + M[4] * b + M[8] * c, M[1] * a + M[5] * b + M[9] * c, M[2] * a + M[6] * b + M[10] * c), l = Math.hypot(m[0], m[1], m[2]) || 1;
          const col = [0, 1, 2].map(q => srgb((tinted ? 1 : bc[q]) * (C ? C.data[k * C.width + q] : 1)));
          V.push(g[0], g[1], g[2], m[0] / l, m[1] / l, m[2] / l, col[0], col[1], col[2], UV ? UV.data[k * 2] : 0, UV ? UV.data[k * 2 + 1] : 0);
          for (let q = 0; q < 3; q++) { box[q] = Math.min(box[q], g[q] + part.origin[q]); box[3 + q] = Math.max(box[3 + q], g[q] + part.origin[q]); }
        }
        const first = I.length; for (let t = 0; t < ix.length; t++) { if (ix[t] >= n) fail('an index points past its vertices'); I.push(nv + ix[t]); }
        nv += n;
        part.prims.push({ material: name, kind, texture, first, count: ix.length, alpha, emissive: (mat.emissiveFactor || [0, 0, 0]).map(srgb) });
      }
      if (part.prims.length) { part.draws = drawsOf(part.prims); parts.push(part); }
    }
    for (const c of node.children || []) visit(c, M);
  };
  const scene = json.scenes?.[json.scene ?? 0] || fail('no scene');
  const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const r of scene.nodes || []) visit(r, ID);
  if (!nv) fail('no triangles');
  const verts = new ArrayBuffer(nv * MODEL_STRIDE), f32 = new Float32Array(verts), i8 = new Int8Array(verts), u8 = new Uint8Array(verts), u16 = new Uint16Array(verts);
  for (let k = 0; k < nv; k++) {
    const s = k * 11, o = k * MODEL_STRIDE;
    f32[o / 4] = V[s]; f32[o / 4 + 1] = V[s + 1]; f32[o / 4 + 2] = V[s + 2];
    i8[o + 12] = Math.round(V[s + 3] * 127); i8[o + 13] = Math.round(V[s + 4] * 127); i8[o + 14] = Math.round(V[s + 5] * 127); i8[o + 15] = 0;
    u8[o + 16] = Math.round(V[s + 6] * 255); u8[o + 17] = Math.round(V[s + 7] * 255); u8[o + 18] = Math.round(V[s + 8] * 255); u8[o + 19] = 255;
    u16[o / 2 + 10] = toHalf(V[s + 9]); u16[o / 2 + 11] = toHalf(V[s + 10]);
  }
  return { verts, idx: nv > 65535 ? Uint32Array.from(I) : Uint16Array.from(I), parts, box, triangles: I.length / 3, notes };
}

// ---- people (v21.28): a skinned file ----
// readPerson(arrayBuffer, { bones, slots }) returns one vertex buffer and one index buffer for the whole file,
// in the rig's rest pose in the game's frame, and one index range per node:
//   { verts: ArrayBuffer (PERSON_STRIDE bytes a vertex: position 3f · normal 3i8 and the colour slot · colour 4u8 ·
//     bones 4u8 · weights 4u8), idx, parts: { name: { first, count } }, triangles, notes }
// bones: the game's bone names (people.js BONES); the file's joints are matched to them by name, and a joint
// the game lacks is refused. slots: the slot names (people.js SLOTS); a primitive's material "slot_<name>" says
// which of the person's colours its vertex colours are multiplied by. Vertices are taken as they stand in the file
// (glTF draws a skinned mesh from its bind pose, whatever its node's place); the game poses them bone by bone from
// its own rest skeleton, so a hand-made file must be built in that rest pose (people.js restJoints).
export const PERSON_STRIDE = 28;
export function readPerson(buffer, { bones, slots, scale = 1 } = {}) {
  const { json, bin } = parseGlb(buffer), notes = [];
  if (!json.skins?.length) fail('it has no skin');
  const accessor = (i, want) => {
    const a = json.accessors?.[i]; if (!a) fail('accessor ' + i + ' is missing');
    if (a.sparse) fail('sparse accessors are not supported');
    const v = json.bufferViews?.[a.bufferView]; if (!v || !bin) fail('accessor ' + i + ' has no data');
    const [, size] = COMPONENTS[a.componentType] || fail('component type ' + a.componentType), w = WIDTH[a.type] || fail('accessor type ' + a.type);
    if (want && !want.includes(a.type)) fail('expected ' + want.join(' or ') + ', found ' + a.type);
    const stride = v.byteStride || size * w, start = (v.byteOffset || 0) + (a.byteOffset || 0);
    if (start + stride * (a.count - 1) + size * w > bin.byteLength) fail('accessor ' + i + ' runs past the end of the data');
    const out = new Float64Array(a.count * w), dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
    const k = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] || 1 : 1;
    for (let n = 0; n < a.count; n++) for (let c = 0; c < w; c++) out[n * w + c] = dv[get](start + n * stride + c * size, true) / k;
    return { data: out, count: a.count, width: w };
  };
  if (json.animations?.length) notes.push('animations are not read: the game poses people itself');
  const K = 10 * scale, toGame = (X, Y, Z) => [Z * K, -X * K, Y * K];
  const V = [], I = [], parts = {};
  let nv = 0;
  for (const node of json.nodes || []) {
    if (node.mesh === undefined) continue;
    const skin = json.skins[node.skin ?? 0] || fail('node ' + (node.name || '') + ' names no skin');
    const map = skin.joints.map(j => { const n = json.nodes[j]?.name, b = bones.indexOf(n); if (b < 0) fail('joint ' + n + ' is not one of the game\'s bones'); return b; });
    const mesh = json.meshes?.[node.mesh] || fail('mesh ' + node.mesh + ' is missing'), first = I.length;
    for (const pr of mesh.primitives || []) {
      if (pr.mode !== undefined && pr.mode !== 4) fail('only triangle lists are read');
      if (pr.targets?.length) fail('morph targets are not supported');
      for (const at of ['POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0']) if (pr.attributes?.[at] === undefined) fail('a primitive has no ' + at);
      const P = accessor(pr.attributes.POSITION, ['VEC3']), n = P.count, Nn = accessor(pr.attributes.NORMAL, ['VEC3']).data;
      const Jn = accessor(pr.attributes.JOINTS_0, ['VEC4']).data, Wn = accessor(pr.attributes.WEIGHTS_0, ['VEC4']).data;
      const C = pr.attributes.COLOR_0 !== undefined ? accessor(pr.attributes.COLOR_0, ['VEC3', 'VEC4']) : null;
      const mat = json.materials?.[pr.material] || {}, bc = mat.pbrMetallicRoughness?.baseColorFactor || [1, 1, 1, 1], name = mat.name || '';
      let slot = slots.indexOf(name.replace(/^slot_/, ''));
      if (slot < 0) { slot = slots.indexOf('own'); notes.push(`material ${name || pr.material} names no slot: drawn in its own colour`); }
      const ix = pr.indices !== undefined ? accessor(pr.indices, ['SCALAR']).data : Float64Array.from({ length: n }, (_, k) => k);
      if (ix.length % 3) fail('an index count is not a multiple of three');
      for (let k = 0; k < n; k++) {
        const g = toGame(P.data[k * 3], P.data[k * 3 + 1], P.data[k * 3 + 2]), m = toGame(Nn[k * 3], Nn[k * 3 + 1], Nn[k * 3 + 2]), l = Math.hypot(m[0], m[1], m[2]) || 1;
        const col = [0, 1, 2].map(q => srgb(bc[q] * (C ? C.data[k * C.width + q] : 1)));
        const jw = [0, 1, 2, 3].map(q => [map[Jn[k * 4 + q]] ?? 0, Wn[k * 4 + q]]), ws = jw.reduce((a, q) => a + q[1], 0) || 1;
        V.push(g[0], g[1], g[2], m[0] / l, m[1] / l, m[2] / l, slot, col[0], col[1], col[2], ...jw.flatMap(q => [q[0], q[1] / ws]), C && C.width === 4 ? Math.round(C.data[k * 4 + 3] * 255) : 255);
      }
      for (let t = 0; t < ix.length; t++) { if (ix[t] >= n) fail('an index points past its vertices'); I.push(nv + ix[t]); }
      nv += n;
    }
    parts[node.name || mesh.name || 'part' + Object.keys(parts).length] = { first, count: I.length - first };
  }
  if (!nv) fail('no triangles');
  const S = 19, verts = new ArrayBuffer(nv * PERSON_STRIDE), f32 = new Float32Array(verts), i8 = new Int8Array(verts), u8 = new Uint8Array(verts);
  for (let k = 0; k < nv; k++) {
    const s = k * S, o = k * PERSON_STRIDE;
    f32[o / 4] = V[s]; f32[o / 4 + 1] = V[s + 1]; f32[o / 4 + 2] = V[s + 2];
    i8[o + 12] = Math.round(V[s + 3] * 127); i8[o + 13] = Math.round(V[s + 4] * 127); i8[o + 14] = Math.round(V[s + 5] * 127); i8[o + 15] = V[s + 6];
    u8[o + 16] = Math.round(V[s + 7] * 255); u8[o + 17] = Math.round(V[s + 8] * 255); u8[o + 18] = Math.round(V[s + 9] * 255); u8[o + 19] = V[s + 18];   // (v25.8) 255 less the finish (gl-renderer.js, SKIN): cloth, skin, hair and so on
    const w = [V[s + 11], V[s + 13], V[s + 15], V[s + 17]].map(v => Math.round(v * 255)); w[0] += 255 - w.reduce((a, v) => a + v, 0);
    for (let q = 0; q < 4; q++) { u8[o + 20 + q] = V[s + 10 + q * 2]; u8[o + 24 + q] = w[q]; }
  }
  return { verts, idx: nv > 65535 ? Uint32Array.from(I) : Uint16Array.from(I), parts, triangles: I.length / 3, notes };
}
