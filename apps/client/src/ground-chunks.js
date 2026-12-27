// The static ground (terrain and roads) as GPU meshes, one square chunk of the world at a time.
// This decides what to build, when to rebuild and what to draw; the game supplies how to record a piece
// and the renderer holds the buffers. No DOM or WebGL in here, so it is tested on its own.
//
// Roads come in six detail bands by distance (as the pieces always have): a chunk takes the band of its
// nearest point and is rebuilt when that changes. Building is done in slices of a few ms a frame,
// what's in view and nearest first. Until a chunk's mesh is ready the caller draws that chunk the old
// way, so nothing is ever missing; a chunk that is only out of date keeps its old mesh until then.
import { VIEW } from './reach.js';
export const CHUNK = 1400;
export const BAND_EDGES = [1600, 2400, 3000, 3600, 3800];   // the distances in drawRoadPiece (v25.12: true ones divided by VIEW)
export const BAND_DIST = [1000, 2000, 2700, 3300, 3700, 5000];   // a distance inside each band, to record it at
const HOLD = 120;    // a chunk changes to a coarser band only this far past the edge (no flapping on the line)
const KEEP = 2800;   // meshes are freed this far beyond the drawing distance
const NEAR = 400;    // within this the depth bias must be worked out per pixel (gl-renderer MESH_NEAR)

export function bandAt(dist, cur = -1) {
  dist /= VIEW;
  let b = 0; while (b < BAND_EDGES.length && dist >= BAND_EDGES[b]) b++;
  return cur >= 0 && b === cur + 1 && dist < BAND_EDGES[cur] + HOLD ? cur : b;
}

// io: { startMesh() → a new empty mesh recording, terrain(rec, x, y, size), piece(rec, pc, dist),
//       finish(rec, ox, oy) → GPU mesh or null when empty, free(mesh), draw(mesh, near, reach), now() }
export function createGroundChunks(io) {
  const chunks = new Map();
  let pieces = 0, ver = 1, pending = 0, builds = 0, worstMs = 0;
  const keyOf = (ix, iy) => ix * 134217728 + iy;   // (v22.4: as world.js's hkey, unique within the 30,000 km world)
  function chunk(ix, iy) {
    const k = keyOf(ix, iy); let C = chunks.get(k);
    if (!C) chunks.set(k, C = { k, x: ix * CHUNK, y: iy * CHUNK, pieces: [], dirty: 0, terr: null, terrVer: 0, road: null, roadVer: 0, roadDirty: 0, band: -1, job: null, dist: 0, want: 0, view: false });
    return C;
  }
  const at = pc => chunk(Math.floor(pc.mx / CHUNK), Math.floor(pc.my / CHUNK));
  function dropMeshes(C) { if (C.terr) io.free(C.terr); if (C.road) io.free(C.road); C.terr = C.road = C.job = null; C.terrVer = C.roadVer = 0; C.band = -1; }
  const terrOk = C => C.terrVer === ver, roadOk = C => C.roadVer === ver && C.roadDirty === C.dirty && C.band === C.want;

  // (v25.2) a road with a tunnel leaves holes in the ground: the ground round its pieces is recorded again
  function holes(list) { for (const pc of list) if (pc.road?.tunnels) for (const i of [-90, 90]) for (const j of [-90, 90]) { const C = chunks.get(keyOf(Math.floor((pc.mx + i) / CHUNK), Math.floor((pc.my + j) / CHUNK))); if (C) C.terrVer = 0; } }
  function add(list) { holes(list); for (const pc of list) { const C = at(pc); C.pieces.push(pc); C.dirty++; } pieces += list.length; }
  function remove(list) {
    holes(list);
    const gone = new Set(list), touched = new Set(list.map(at));
    for (const C of touched) { const n = C.pieces.length; C.pieces = C.pieces.filter(p => !gone.has(p)); if (C.pieces.length !== n) { pieces -= n - C.pieces.length; C.dirty++; } }
  }
  function reset() { for (const C of chunks.values()) dropMeshes(C); chunks.clear(); pieces = 0; pending = 0; }
  // the graphics context was lost: the buffers went with it, the pieces are still right
  function lost() { for (const C of chunks.values()) { C.terr = C.road = null; dropMeshes(C); } }
  function restyle() { ver++; }   // the same shapes, recorded differently (textures switched)

  // One slice of work on a chunk; true when there is nothing left to do for it.
  function work(C, until) {
    if (!terrOk(C)) {
      const rec = io.startMesh(); io.terrain(rec, C.x, C.y, CHUNK);
      const m = io.finish(rec, C.x, C.y); if (C.terr) io.free(C.terr); C.terr = m; C.terrVer = ver; builds++;
      if (io.now() >= until) return roadOk(C);
    }
    if (roadOk(C)) return true;
    let J = C.job;
    if (!J || J.ver !== ver || J.dirty !== C.dirty || J.band !== C.want) J = C.job = { ver, dirty: C.dirty, band: C.want, i: 0, rec: io.startMesh() };
    while (J.i < C.pieces.length) { io.piece(J.rec, C.pieces[J.i++], BAND_DIST[J.band]); if (io.now() >= until) return false; }
    const m = io.finish(J.rec, C.x, C.y); if (C.road) io.free(C.road);
    C.road = m; C.roadVer = J.ver; C.roadDirty = J.dirty; C.band = J.band; C.job = null; builds++;
    return true;
  }

  // cam {x,y,z}; reach: how far roads are drawn, reachT: terrain; inView(x, y, r).
  // Returns the chunks in view still without a mesh: { terrain: [chunk], roads: [chunk] }.
  function frame(cam, reach, reachT, inView, budgetMs) {
    const t0 = io.now(), far = Math.max(reach, reachT), todo = [], show = [], n0 = Math.floor((cam.x - far) / CHUNK), n1 = Math.floor((cam.x + far) / CHUNK), m0 = Math.floor((cam.y - far) / CHUNK), m1 = Math.floor((cam.y + far) / CHUNK);
    for (let ix = n0; ix <= n1; ix++) for (let iy = m0; iy <= m1; iy++) {
      const x = ix * CHUNK, y = iy * CHUNK, d = Math.hypot(Math.max(x - cam.x, 0, cam.x - x - CHUNK), Math.max(y - cam.y, 0, cam.y - y - CHUNK));
      if (d > far) continue;
      const C = chunk(ix, iy); C.dist = d; C.want = bandAt(d, C.band); C.view = inView(x + CHUNK / 2, y + CHUNK / 2, CHUNK * .71);
      if (C.view) show.push(C);
      if (!terrOk(C) || !roadOk(C)) todo.push(C);
    }
    if (todo.length) {
      const pri = C => C.dist + (C.view ? 0 : 20000) + (C.terrVer && C.roadVer ? 6000 : 0);
      todo.sort((a, b) => pri(a) - pri(b));
      const until = t0 + budgetMs; let i = 0;
      while (i < todo.length && work(todo[i], until)) { i++; if (io.now() >= until) break; }
      pending = todo.length - i; worstMs = Math.max(worstMs, io.now() - t0);
    } else pending = 0;
    const missing = { terrain: [], roads: [] };
    show.sort((a, b) => a.dist - b.dist);   // nearest first: what's behind is rejected early
    for (const C of show) {
      const fx = Math.max(Math.abs(C.x - cam.x), Math.abs(C.x + CHUNK - cam.x)), fy = Math.max(Math.abs(C.y - cam.y), Math.abs(C.y + CHUNK - cam.y)), out = Math.hypot(fx, fy) + 80;   // (+80: pieces reach over the edge)
      const draw = (M, R) => io.draw(M, Math.hypot(C.dist, Math.max(0, cam.z - M.box[5])) < NEAR, out > R ? R : 0);
      if (!C.terrVer) missing.terrain.push(C); else if (C.terr) draw(C.terr, reachT);
      if (!C.roadVer) { if (C.pieces.length) missing.roads.push(C); } else if (C.road && C.dist <= reach) draw(C.road, reach);
    }
    return missing;
  }
  // free what has been left behind (call now and then)
  function sweep(cam, reach) {
    for (const C of chunks.values()) {
      if (Math.hypot(C.x + CHUNK / 2 - cam.x, C.y + CHUNK / 2 - cam.y) < reach + KEEP) continue;
      dropMeshes(C); if (!C.pieces.length) chunks.delete(C.k);
    }
  }
  return { add, remove, reset, lost, restyle, frame, sweep, get pieces() { return pieces; }, get info() { return { chunks: chunks.size, pending, builds, worstMs: +worstMs.toFixed(1) }; }, clearWorst() { worstMs = 0; } };
}
