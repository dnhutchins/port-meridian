import test from 'node:test';
import assert from 'node:assert/strict';
import { packMesh, MESH_STRIDE, MESH_OBJ_STRIDE, OBJ_NEAR, OBJ_NIGHT, OBJ_HOUSE } from '../src/mesh.js';
import { createGroundChunks, bandAt, BAND_EDGES, BAND_DIST, CHUNK } from '../src/ground-chunks.js';

const rgba = s => Array.isArray(s) ? s : [200, 100, 50, s === 'faint' ? .5 : 1];
const quad = (x, y, z = 0) => [{ x, y, z }, { x: x + 10, y, z }, { x: x + 10, y: y + 10, z }, { x, y: y + 10, z }];

// a stand-in for the game and the renderer: counts what is recorded, built, freed and drawn
function world(cost = 0) {
  const w = { t: 0, live: new Set(), drawn: [], recorded: [], freed: 0 };
  w.G = createGroundChunks({
    now: () => w.t,
    startMesh: () => ({ items: [] }),
    terrain(M, x, y) { w.t += cost; M.items.push('terrain'); M.terrain = [x, y]; },
    piece(M, pc, d) { w.t += cost; w.recorded.push([pc, d]); M.items.push(pc); },
    finish(M, ox, oy) { if (!M.items.length) return null; const m = { items: M.items, ox, oy, box: [0, 0, 0, CHUNK, CHUNK, 5] }; w.live.add(m); return m; },
    free(m) { assert.ok(w.live.delete(m), 'freed twice'); w.freed++; },
    draw(m, near, reach) { assert.ok(w.live.has(m), 'drew a freed mesh'); w.drawn.push({ m, near, reach }); }
  });
  w.frame = (x, y, z = 20, o = {}) => { w.drawn = []; return w.G.frame({ x, y, z }, 8800, 9000, o.view || (() => true), o.budget ?? 3); };
  w.settle = (x, y, z) => { for (let i = 0; i < 5000; i++) { w.frame(x, y, z); if (!w.G.info.pending) return i; } assert.fail('never finished building'); };
  w.drawnPieces = () => w.drawn.flatMap(d => d.m.items).filter(i => i !== 'terrain');
  return w;
}

test('mesh packing: positions relative to the corner, opaque first, normals and plain shades kept', () => {
  const tex = { glIndex: 5, emit: false };
  const rec = [quad(1e6 + 3, -2e6), 'faint', 1, null, 9, 1, 1, 0, 0, 1, 0, 0, quad(1e6, -2e6, 7), 'solid', -2, tex, 5, 2, 2, 0, 0, 1, 0, 0];
  const m = packMesh(rec, [0, 0, 1, 1, 0, 0], 1e6, -2e6, rgba), f = new Float32Array(m.verts.buffer), i32 = new Int32Array(m.verts.buffer), at = v => v * MESH_STRIDE / 4;
  assert.equal(m.opaque, 6); assert.equal(m.trans, 6);
  assert.deepEqual([...m.idx], [4, 5, 6, 4, 6, 7, 0, 1, 2, 0, 2, 3]);   // the see-through quad came first but is drawn last
  assert.deepEqual([f[0], f[1], f[2]], [3, 0, 0]); assert.equal(f[at(4) + 2], 7);
  assert.equal(m.verts[23], 128); assert.equal(m.verts[4 * MESH_STRIDE + 23], 255);
  assert.equal(m.verts[4 * MESH_STRIDE + 24], 5); assert.equal(m.verts[4 * MESH_STRIDE + 25], 1);
  assert.equal(i32[8] >> 24, 127, 'a plain shade is flagged'); assert.equal(i32[at(4) + 8] & 255, 127, 'normal x = 1'); assert.equal(i32[at(4) + 8] >> 24, 0);   // (signed bytes: x, y, z, w)
  assert.equal(f[9], 9); assert.equal(f[at(4) + 9], 5);
  assert.deepEqual(m.box, [0, 0, 0, 13, 10, 7]);
  assert.throws(() => packMesh([quad(0, 0), 'solid', -1.5, null, 0, 1, 1, 0, 0, 1, 0, 0], [0, 0, 1], 0, 0, rgba), /shade/);
});

test('mesh packing (v21.6): emit, tone and material levels, scaled shades, and building tags', () => {
  // state: emit 200, tone 5<<3, material 4; the shade is normal 1 times .5 (a darker plinth)
  const rec = [quad(10, 20), 'solid', -2, null, 0, 1, 1, 0, 0, 1, 200 | (5 << 3) << 8 | 4 << 16, 1 << 8 | OBJ_NEAR | OBJ_NIGHT];
  const objs = [{ cx: 0, cy: 0, flags: 0 }, { cx: 15, cy: 26, flags: OBJ_HOUSE }];
  const m = packMesh(rec, [0, 0, 1, 1, 0, 0], 10, 20, rgba, [undefined, .5], objs), f = new Float32Array(m.verts.buffer);
  assert.equal(m.verts.byteLength, 4 * MESH_OBJ_STRIDE);
  assert.deepEqual([...m.verts.slice(20, 23)], [100, 50, 25], 'the colour carries the factor');
  assert.equal(m.verts[26], 200); assert.equal(m.verts[28], 4); assert.equal(m.verts[29], 5 << 3);
  assert.deepEqual([f[10], f[11]], [5, 6], 'the building centre, from the corner');
  assert.equal(m.verts[48], OBJ_NEAR | OBJ_NIGHT | OBJ_HOUSE);
  // a ground mesh (no objs) keeps its 40-byte vertices
  assert.equal(packMesh(rec, [0, 0, 1, 1, 0, 0], 10, 20, rgba).verts.byteLength, 4 * MESH_STRIDE);
});

test('building meshes: a polygon seen from one side of its own plane carries that side\'s normal', () => {
  // decoded as the shader does (octahedral, two bytes)
  const dec = (u, v) => { let x = u * 2 / 255 - 1, y = v * 2 / 255 - 1; const z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) { const px = x; x = (1 - Math.abs(y)) * (px >= 0 ? 1 : -1); y = (1 - Math.abs(px)) * (y >= 0 ? 1 : -1); } const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
  const objs = [{ cx: 0, cy: 0, flags: 0 }];
  const one = (pts, face) => { const m = packMesh([pts, 'solid', 1, null, 0, 1, 1, 0, 0, 1, 0, face << 4 | OBJ_NEAR], [], 0, 0, rgba, null, objs); return { face: m.verts[49], n: dec(m.verts[50], m.verts[51]) }; };
  const flat = quad(0, 0, 5), back = [...flat].reverse();
  for (const pts of [flat, back]) {   // either winding
    const up = one(pts, 5), down = one(pts, 6);
    assert.equal(up.face, 5); assert.ok(up.n[2] > .99, 'upper side: up'); assert.equal(down.face, 6); assert.ok(down.n[2] < -.99, 'lower side: down');
  }
  // an awning: 13 out from a wall facing +y, down 3 over it; its top's normal leans out from the wall
  const awn = one([{ x: 0, y: 0, z: 24 }, { x: 20, y: 0, z: 24 }, { x: 20, y: 13, z: 21 }, { x: 0, y: 13, z: 21 }], 5).n;
  const want = [0, 3, 13].map(v => v / Math.hypot(3, 13));
  awn.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < .02, `awning normal ${awn} vs ${want}`));
  // the other faces leave those bytes alone
  assert.equal(packMesh([flat, 'solid', 1, null, 0, 1, 1, 0, 0, 1, 0, OBJ_NEAR], [], 0, 0, rgba, null, objs).verts[50], 0);
});

test('detail bands sit inside the distances the road pieces use, and do not flap at an edge', () => {
  BAND_DIST.forEach((d, b) => assert.equal(bandAt(d), b));
  assert.equal(bandAt(BAND_EDGES[0] + 50, 0), 0); assert.equal(bandAt(BAND_EDGES[0] + 150, 0), 1);
  assert.equal(bandAt(BAND_EDGES[0] - 1, 1), 0, 'finer detail comes at once'); assert.equal(bandAt(5000, 0), 5);
});

test('every road piece is drawn exactly once, by its mesh or by the stand-in, while chunks are being built', () => {
  const w = world(1), pieces = []; for (let i = 0; i < 400; i++) pieces.push({ mx: (i * 733) % 9000 - 4500, my: (i * 397) % 9000 - 4500 });
  w.G.add(pieces);
  let mixed = 0;
  for (let f = 0; f < 400; f++) {
    const miss = w.frame(f * 5, 0), got = w.drawnPieces().concat(miss.roads.flatMap(C => C.pieces));
    assert.equal(got.length, pieces.length); assert.equal(new Set(got).size, pieces.length);
    if (miss.roads.length && w.drawnPieces().length) mixed++;
  }
  assert.ok(mixed > 5, 'the hand-over was exercised');
});

test('building keeps to its time slice and starts with what is in view', () => {
  const w = world(1); w.G.add(Array.from({ length: 300 }, (_, i) => ({ mx: 100 + i, my: 100 })));
  for (let i = 0; i < 50; i++) { const t = w.t; w.frame(0, 0); assert.ok(w.t - t <= 4, `a frame spent ${w.t - t}`); }
  const v = world(1); v.frame(0, 0, 20, { view: x => x > 3000, budget: 1 });
  v.frame(0, 0, 20, { view: x => x > 3000, budget: 1 });
  assert.ok([...v.live].every(m => m.ox > 2000));
});

test('loading and unloading roads rebuilds the chunks they touch, and only those', () => {
  const w = world(), A = [{ mx: 100, my: 100 }, { mx: 5000, my: 100 }], B = [{ mx: 200, my: 200 }];
  w.G.add(A); w.settle(0, 0); w.recorded = [];
  w.G.add(B); w.settle(0, 0);
  assert.deepEqual(w.recorded.map(r => r[0]), [A[0], B[0]]); assert.equal(w.drawnPieces().length, 3);
  w.G.remove(B); w.settle(0, 0); assert.deepEqual(new Set(w.drawnPieces()), new Set(A));
});

test('a unit arriving half way through a build is not left out', () => {
  const w = world(1), many = Array.from({ length: 40 }, (_, i) => ({ mx: 10 + i, my: 10 })), late = [{ mx: 60, my: 60 }];
  w.G.add(many); for (let i = 0; i < 4; i++) w.frame(0, 0); w.G.add(late); w.settle(0, 0);
  assert.equal(w.drawnPieces().length, 41);
});

test('buffers are freed behind a long drive, on a new city, and after a lost graphics context', () => {
  const w = world(); let most = 0;
  for (let x = 0; x < 200000; x += 700) { w.G.add([{ mx: x, my: 0 }]); w.frame(x, 0, 20, { budget: 1e9 }); w.G.sweep({ x, y: 0 }, 8800); most = Math.max(most, w.live.size); }
  assert.ok(most < 420, `held ${most} meshes`);
  w.G.reset(); assert.equal(w.live.size, 0); assert.equal(w.G.info.chunks, 0);
  const L = world(); L.G.add([{ mx: 5, my: 5 }]); L.settle(0, 0); const before = L.freed; L.live.clear();   // the driver took them
  L.G.lost(); assert.equal(L.freed, before, 'buffers of a dead context are not freed again'); L.settle(0, 0); assert.equal(L.drawnPieces().length, 1);
});

test('only chunks by the camera use the per-pixel bias, only those at the edge are cut off', () => {
  const w = world(); w.settle(700, 700, 20);
  assert.equal(w.drawn.filter(d => d.near).length, 1); assert.ok(w.drawn.some(d => d.reach) && w.drawn.some(d => !d.reach));
  w.settle(700, 700, 3000); assert.equal(w.drawn.filter(d => d.near).length, 0, 'high up, none is near');
});
