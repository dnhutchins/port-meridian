// Distant trees (v21.6): the camera-facing cards drawTree uses past its 3D models, as one table of shapes
// that both the CPU path (drawTreeBillboard) and the GPU instances (gl-renderer TREE_VS) draw from, so
// they can't drift apart. No DOM or WebGL in here, so it is tested on its own.
//
// A card point [sA, sB, uA, uB] lies in the plane through the tree facing the camera: side = sA + sB·r
// along the camera's right, up = uA + uB·r above the tree's foot (r: the tree's drawn radius). A polygon
// has a colour, a light factor (times the light on an upward face) and a depth bias, and is drawn as a fan
// from its first point, as worldPolyT does. The shadow is the one shape on the ground instead: its points
// are fixed in the world (x = cos·1.5r, y = sin·1.1r round the tree) at heights worked out once per tree.
export const TREE_SHADOW_N = 10;
export const TREE_SHADOW_RGBA = [20, 38, 28, .2];
export const TREE_SHADOW_PTS = Array.from({ length: TREE_SHADOW_N }, (_, i) => { const a = i * Math.PI * 2 / TREE_SHADOW_N; return [Math.cos(a) * 1.5, Math.sin(a) * 1.1]; });
const BARK = [0x5f, 0x4a, 0x36, 1], PINE = [0x2e, 0x5a, 0x3f, 1];   // (rgba: worldPolyT takes them as they are)
// The crown's centre (zc) is 30 up for a conifer and 34 + 1.25r for a broadleaf.
// trunk: half-widths at the foot and the top, the top's height (uA, uB)
const trunk = (w0, w1, uA, uB) => [[-w0, 0, 0, 0], [w0, 0, 0, 0], [w1, 0, uA, uB], [-w1, 0, uA, uB]];
// a crown of n points round (side ox·r, up zc + oz·r), radii rr·r across and rz·r up
const crown = (n, ox, oz, rr, rz, step = Math.PI * 2 / n) => Array.from({ length: n }, (_, i) => { const a = i * step; return [0, ox + Math.cos(a) * rr, 34, 1.25 + oz + Math.sin(a) * rz]; });
export const TREE_SHAPE = { FAR_CONIFER: 0, FAR_BROAD: 1, MID_CONIFER: 2, MID_BROAD: 3, SHADOW: 4 };
export const TREE_SHAPES = [
  // far: a handful of triangles each (woods can hold thousands)
  [{ col: PINE, k: .9, bias: 0, pts: [[0, -1.6, 6, 0], [0, 1.6, 6, 0], [0, 0, 74, 0]] }],
  [{ col: BARK, k: .9, bias: 0, pts: trunk(2.4, 1.4, 34, 1.25) },
   { col: [0x3a, 0x6a, 0x4b, 1], k: .9, bias: 0, pts: crown(8, 0, 0, 1.5, 1.2) }],
  // mid: the trunk and five layered triangles, or the trunk and three overlapping crowns
  [{ col: BARK, k: .9, bias: 0, pts: trunk(2.6, 1.5, 34, 0) },
   ...[0, 1, 2, 3, 4].map(k => { const w = 1.65 - k * .29, z0 = 11 + k * 14; return { col: k === 3 ? [0x3a, 0x6b, 0x4a, 1] : PINE, k: .88 + k * .05, bias: 0, pts: [[0, -w, z0, 0], [0, w, z0, 0], [0, 0, z0 + 31, 0]] }; })],
  [{ col: BARK, k: .9, bias: 0, pts: trunk(2.6, 1.5, 38, 1.25) },
   { col: [0x34, 0x63, 0x4a, 1], k: .86, bias: 0, pts: crown(24, 0, 0, 1.5, 1.2) },
   { col: [0x4d, 0x7d, 0x52, 1], k: 1, bias: -.5, pts: crown(18, -.3, .45, .95, .75) },
   { col: [0x3f, 0x70, 0x49, 1], k: .94, bias: -.3, pts: crown(16, .45, -.2, .72, .6) }]
];

// The shapes as vertex and index arrays for the GPU, with the shadow as shape 4.
// Vertex (TREE_VFLOATS): sA, sB, uA, uB · r, g, b (0..1), light factor (<0: unlit) · bias, shadow point (-1: a card point), 0, 0
export const TREE_VFLOATS = 12;
export function treeShapeData() {
  const out = TREE_SHAPES.map(polys => {
    const v = [], idx = [];
    for (const P of polys) {
      const b = v.length / TREE_VFLOATS;
      for (const p of P.pts) v.push(p[0], p[1], p[2], p[3], P.col[0] / 255, P.col[1] / 255, P.col[2] / 255, P.k, P.bias, -1, 0, 0);
      for (let i = 1; i < P.pts.length - 1; i++) idx.push(b, b + i, b + i + 1);
    }
    return { verts: new Float32Array(v), idx: new Uint16Array(idx) };
  });
  const v = [], idx = [];
  TREE_SHADOW_PTS.forEach((p, i) => v.push(p[0], p[1], 0, 0, TREE_SHADOW_RGBA[0] / 255, TREE_SHADOW_RGBA[1] / 255, TREE_SHADOW_RGBA[2] / 255, -1, 0, i, 0, 0));
  for (let i = 1; i < TREE_SHADOW_N - 1; i++) idx.push(0, i, i + 1);
  out.push({ verts: new Float32Array(v), idx: new Uint16Array(idx) });
  return out;
}

// One tile's trees as instances (TREE_STRIDE bytes each), conifers first:
//   x, y (from the tile's corner), foot z, r · flags (1 conifer, 2 wild), shadow heights 0-2 · 3-6 · 7-9, 0
// The shadow heights are relative to the foot. Returns { data, n, groups: [conifers, broadleaves] as {first, count} }.
export const TREE_STRIDE = 64;
export function packTrees(list, ox, oy) {
  const sorted = list.filter(t => t.kind).concat(list.filter(t => !t.kind)), f = new Float32Array(sorted.length * 16);
  sorted.forEach((t, i) => {
    const o = i * 16; f[o] = t.x - ox; f[o + 1] = t.y - oy; f[o + 2] = t.z; f[o + 3] = t.r;
    f[o + 4] = (t.kind ? 1 : 0) | (t.wild ? 2 : 0);
    for (let k = 0; k < TREE_SHADOW_N; k++) f[o + 5 + k] = t.sz[k] - t.z;
  });
  const nc = list.filter(t => t.kind).length;
  return { data: new Uint8Array(f.buffer), n: sorted.length, groups: [{ first: 0, count: nc }, { first: nc, count: sorted.length - nc }] };
}

// Which of a tree's versions shows at distance d (in the plane), as drawTree decides it.
// lod: { near, mid, nearW, midW } (already scaled by treeLod). 0: the 3D model (the CPU's), 1: mid card, 2: far card, -1: nothing
export function treeTier(d, conifer, wild, lod) {
  if (d >= 6800) return -1;
  const near = wild ? lod.nearW : lod.near, mid = wild ? lod.midW : lod.mid, far = wild ? 2400 : 3400;
  if (d > mid) return d > far ? 2 : 1;
  return conifer && d > near ? 1 : 0;
}
