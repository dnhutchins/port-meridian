// Local lights (v21.26): street lamps, headlights and light bars light walls, cars and people, not
// only the ground. Each frame the game lists the lights near the camera; this picks the 64 that matter
// and builds a grid over the ground (30 by 30 cells of 8 m, 120 m round the camera; v21.27, from 20 and 32:
// the lit street seemed to switch on close ahead when driving) naming, in each cell,
// the up to 4 lights that reach it, nearest first, so a pixel adds at most 4 (see FS in gl-renderer.js).
// The same lights in any order give the same result. (v25.12) With detail twice as far, 60 by 60 cells (240 m) and 240 lights: a
// cell's bytes name a light by its number plus one, so 255 is the most there can be.
import { VIEW } from './reach.js';
export const LL_MAX = VIEW > 1 ? 240 : 64, LG_N = 30 * VIEW, LG_CELL = 80, LL_PER = 4;

const BEST = new Float64Array(LG_N * LG_N * LL_PER);   // how near each cell's lights are, while the grid is made

// A light: {x, y, z} in the world, reach (where it ends), r, g, b (colour times strength), fall (the
// distance over which it falls to a fifth, roughly), and for a cone {dx, dy, dz} its direction and cos
// its edge's cosine. (v23.4) A cone with `pair` is two lamps, that far to each side of x, y: a vehicle's headlights. They are one
// light here, so that traffic doesn't take the street lamps' places in a cell; the shader shines it from both. The distance is
// sent as the direction's length less one. cam: {x, y, z}. Returns what gl-renderer's setLights takes, or null for none.
export function buildLights(list, cam, out, at = cam) {   // at: where the grid is centred (inside a building, the room, not the far-off camera)
  const half = LG_N * LG_CELL / 2, ox = Math.floor((at.x - half) / LG_CELL) * LG_CELL, oy = Math.floor((at.y - half) / LG_CELL) * LG_CELL;
  const X1 = ox + LG_N * LG_CELL, Y1 = oy + LG_N * LG_CELL;
  // those that reach the grid at all, nearest the camera first (by how far, against how far they reach)
  const near = [];
  for (const L of list) {
    if (!(L.reach > 0) || L.r + L.g + L.b <= 0) continue;
    const cx = Math.max(ox, Math.min(X1, L.x)), cy = Math.max(oy, Math.min(Y1, L.y));
    if (Math.hypot(L.x - cx, L.y - cy) >= L.reach) continue;
    near.push({ L, k: Math.hypot(L.x - at.x, L.y - at.y, at === cam ? (L.z - cam.z) * .5 : 0) / L.reach });
  }
  if (!near.length) return null;
  const order = (a, b) => a.k - b.k || a.L.x - b.L.x || a.L.y - b.L.y || a.L.z - b.L.z;
  near.sort(order); if (near.length > LL_MAX) near.length = LL_MAX;
  const o = out || { ll: new Float32Array(LL_MAX * 12), grid: new Uint8Array(LG_N * LG_N * 4) };
  o.ll.fill(0); o.grid.fill(0);
  near.forEach(({ L }, i) => {
    const c = L.cone, q = i * 12, m = c ? 1 + (c.pair || 0) : 0;
    o.ll.set([L.x - cam.x, L.y - cam.y, L.z - cam.z, L.reach, L.r, L.g, L.b, L.fall, c ? c.dx * m : 0, c ? c.dy * m : 0, c ? c.dz * m : 0, c ? c.cos : -2], q);
  });
  // each cell: the lights whose reach meets it, the strongest there first (nearest against reach); light by light, over the
  // cells its reach covers, so that many lights and cells cost little (v25.12)
  BEST.fill(Infinity);
  near.forEach(({ L }, n) => {
    const cell = (v, o0) => Math.max(0, Math.min(LG_N - 1, Math.floor((v - o0) / LG_CELL)));
    const i0 = cell(L.x - L.reach, ox), i1 = cell(L.x + L.reach, ox), j0 = cell(L.y - L.reach, oy), j1 = cell(L.y + L.reach, oy);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x0 = ox + i * LG_CELL, y0 = oy + j * LG_CELL, dx = Math.max(x0 - L.x, 0, L.x - x0 - LG_CELL), dy = Math.max(y0 - L.y, 0, L.y - y0 - LG_CELL);
      if (dx * dx + dy * dy >= L.reach * L.reach) continue;
      const k = Math.hypot(L.x - x0 - LG_CELL / 2, L.y - y0 - LG_CELL / 2) / L.reach, q = (j * LG_N + i) * LL_PER;
      let p = LL_PER; while (p > 0 && k < BEST[q + p - 1]) p--;   // (an equal one stays behind: the lower number first)
      if (p === LL_PER) continue;
      for (let m = LL_PER - 1; m > p; m--) { BEST[q + m] = BEST[q + m - 1]; o.grid[q + m] = o.grid[q + m - 1]; }
      BEST[q + p] = k; o.grid[q + p] = n + 1;
    }
  });
  o.n = near.length; o.ox = ox - cam.x; o.oy = oy - cam.y; o.cell = LG_CELL;
  return o;
}
