// (v21.5) Far towns as GPU instances. Every far block is one of four shapes (a box, a house with its
// ridge along x or along y, a round tank) stretched to the block's size by the vertex shader, which also
// does the size and distance tests the CPU did per block: leaving out what is too small to see, the
// screen-door fades, the plain "tiny" version under 6 px, and giving way to the loaded town up close.
// This file packs a far record's blocks into instance data and holds the shapes. No WebGL in here.
//
// A shape vertex is 8 floats: corner x, corner y, height (0 bottom, 1 top, 2 ridge), face, then
// normal x, y, z and t (how far along a wall, 0..1; the facade's bays are counted from t = 0).
// Faces: 0-3 walls (far facade), 4 flat roof, 5 roof slope, 6 gable end, 7 round side, 8 round top.
// For a roof slope the normal holds only the direction it faces; the shader tilts it by the pitch.
// For the round shape, corner x and y are the cosine and sine around the centre.
export const SHAPE_FLOATS = 8;
export const INST_STRIDE = 64;   // box 4f · heights 4f · size/fit 4f · wall rgb+style · roof rgb+tone · light, flags
export const SHAPES = ['box', 'houseX', 'houseY', 'round'];
export const FLAG_PART = 1, FLAG_HIDE_TINY = 2, FLAG_HOUSE = 4;

function shape(quads, tris = []) {
  const v = [], idx = [];
  const put = p => { v.push(...p); return v.length / SHAPE_FLOATS - 1; };
  for (const q of quads) { const a = put(q[0]), b = put(q[1]), c = put(q[2]), d = put(q[3]); idx.push(a, b, c, a, c, d); }
  for (const t of tris) { const a = put(t[0]), b = put(t[1]), c = put(t[2]); idx.push(a, b, c); }
  return { verts: new Float32Array(v), idx: new Uint16Array(idx) };
}
// the four walls as farWalls draws them: each from its own first corner (t = 0) to the next
const WALLS = [[0, 0, 1, 0, 0, -1], [1, 1, 0, 1, 0, 1], [0, 1, 0, 0, -1, 0], [1, 0, 1, 1, 1, 0]];
const walls = () => WALLS.map(([x0, y0, x1, y1, nx, ny], f) => [[x0, y0, 0, f, nx, ny, 0, 0], [x1, y1, 0, f, nx, ny, 0, 1], [x1, y1, 1, f, nx, ny, 0, 1], [x0, y0, 1, f, nx, ny, 0, 0]]);
const flatRoof = [[0, 0, 1, 4, 0, 0, 1, 0], [1, 0, 1, 4, 0, 0, 1, 0], [1, 1, 1, 4, 0, 0, 1, 0], [0, 1, 1, 4, 0, 0, 1, 0]];
function house(ridgeX) {
  if (ridgeX) return shape([...walls(),
    [[0, 0, 1, 5, 0, -1, 0, 0], [1, 0, 1, 5, 0, -1, 0, 0], [1, .5, 2, 5, 0, -1, 0, 0], [0, .5, 2, 5, 0, -1, 0, 0]],
    [[1, 1, 1, 5, 0, 1, 0, 0], [0, 1, 1, 5, 0, 1, 0, 0], [0, .5, 2, 5, 0, 1, 0, 0], [1, .5, 2, 5, 0, 1, 0, 0]]],
  [[[0, 0, 1, 6, -1, 0, 0, 0], [0, 1, 1, 6, -1, 0, 0, 0], [0, .5, 2, 6, -1, 0, 0, 0]], [[1, 0, 1, 6, 1, 0, 0, 0], [1, 1, 1, 6, 1, 0, 0, 0], [1, .5, 2, 6, 1, 0, 0, 0]]]);
  return shape([...walls(),
    [[0, 1, 1, 5, -1, 0, 0, 0], [0, 0, 1, 5, -1, 0, 0, 0], [.5, 0, 2, 5, -1, 0, 0, 0], [.5, 1, 2, 5, -1, 0, 0, 0]],
    [[1, 0, 1, 5, 1, 0, 0, 0], [1, 1, 1, 5, 1, 0, 0, 0], [.5, 1, 2, 5, 1, 0, 0, 0], [.5, 0, 2, 5, 1, 0, 0, 0]]],
  [[[0, 0, 1, 6, 0, -1, 0, 0], [1, 0, 1, 6, 0, -1, 0, 0], [.5, 0, 2, 6, 0, -1, 0, 0]], [[0, 1, 1, 6, 0, 1, 0, 0], [1, 1, 1, 6, 0, 1, 0, 0], [.5, 1, 2, 6, 0, 1, 0, 0]]]);
}
// prismW's six sides (normals at each side's middle) and its cap
function round() {
  const ring = i => { const a = i / 6 * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; }, quads = [], cap = [];
  for (let i = 0; i < 6; i++) {
    const [ca, sa] = ring(i), [cb, sb] = ring(i + 1), m = (i + .5) / 6 * Math.PI * 2, nx = Math.cos(m), ny = Math.sin(m);
    quads.push([[ca, sa, 0, 7, nx, ny, 0, 0], [cb, sb, 0, 7, nx, ny, 0, 0], [cb, sb, 1, 7, nx, ny, 0, 0], [ca, sa, 1, 7, nx, ny, 0, 0]]);
  }
  for (let i = 1; i < 5; i++) cap.push([[...ring(0), 1, 8, 0, 0, 1, 0], [...ring(i), 1, 8, 0, 0, 1, 0], [...ring(i + 1), 1, 8, 0, 0, 1, 0]]);
  return shape(quads, cap);
}
export const SHAPE_DATA = [shape([...walls(), flatRoof]), house(true), house(false), round()];

// Which shape a far item (farItemOf) is, as drawFarBox decides it.
export const shapeOf = f => f.prism ? 3 : !f.sb && f.pitch > 0 ? (f.ridgeX ? 1 : 2) : 0;

// Pack a far record tile's items (sorted largest first, as farRecord keeps them) into instance data,
// grouped by shape, each group still largest first so the caller can draw just the first n that are
// big enough to see from where it stands. A setback tower is two boxes, the lower one standing in for
// the whole when tiny. ox, oy: the tile's corner; positions are stored relative to it.
export function packFarItems(items, ox, oy) {
  const lists = [[], [], [], []];
  for (const f of items) {
    const s = shapeOf(f), part = f.part ? FLAG_PART : 0;
    if (s === 3) lists[3].push([f, f.x, f.y, f.w, f.h, f.base, f.top, 0, part]);
    else if (s > 0) lists[s].push([f, f.x, f.y, f.w, f.h, f.base - 4, f.top, f.pitch, part | FLAG_HOUSE]);
    else if (f.sb) {
      const { zs, ins } = f.sb;
      lists[0].push([f, f.x, f.y, f.w, f.h, f.base - 4, zs, f.top, part]);
      lists[0].push([f, f.x + ins, f.y + ins, f.w - 2 * ins, f.h - 2 * ins, zs, f.top, f.top, part | FLAG_HIDE_TINY]);
    } else lists[0].push([f, f.x, f.y, f.w, f.h, f.base - 4, f.top, f.top, part]);
  }
  const n = lists.reduce((s, l) => s + l.length, 0), buf = new ArrayBuffer(n * INST_STRIDE), F = new Float32Array(buf), U = new Uint8Array(buf);
  const groups = [];
  let k = 0;
  lists.forEach((list, s) => {
    if (!list.length) return;
    const ms = new Float32Array(list.length);
    groups.push({ shape: s, first: k, count: list.length, ms });
    list.forEach(([f, x, y, w, h, z0, z1, ex, flags], i) => {
      const o = k * 16, b = k * INST_STRIDE;
      F[o] = x - ox; F[o + 1] = y - oy; F[o + 2] = w; F[o + 3] = h;
      F[o + 4] = z0; F[o + 5] = z1; F[o + 6] = f.base; F[o + 7] = ex;
      F[o + 8] = f.m; F[o + 9] = f.rad; F[o + 10] = f.fou; F[o + 11] = f.fov;
      U[b + 48] = f.col[0]; U[b + 49] = f.col[1]; U[b + 50] = f.col[2]; U[b + 51] = f.sty;
      U[b + 52] = f.roof[0]; U[b + 53] = f.roof[1]; U[b + 54] = f.roof[2]; U[b + 55] = f.tone || 0;
      U[b + 56] = Math.max(0, Math.min(255, Math.round(f.em * 255))); U[b + 57] = flags;
      ms[i] = f.m; k++;
    });
  });
  return { data: U, n, groups, ox, oy };
}
// How many of a group (largest first) are at least `m` big: the ones worth sending to the GPU.
export function countAtLeast(ms, m) {
  let lo = 0, hi = ms.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (ms[mid] >= m) lo = mid + 1; else hi = mid; }
  return lo;
}
