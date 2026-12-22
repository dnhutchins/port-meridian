// The municipal relay (mission 1): turn the couplers until the feed on the left reaches the output on the right.
import { createRelayPuzzle, rotateRelayTile, relayCircuitComplete, relayPoweredCells } from '@port-meridian/shared/relayPuzzle';
import { LEFT, RIGHT, UP, DOWN, GO } from './common.js';

const CON_TILE = 64, CON_DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export default {
  id: 'relay', title: 'MUNICIPAL RELAY · CABINET 4',
  hint: 'Turn the couplers (click or Space) until the feed on the left reaches the output on the right.',
  open(m) { const puzzle = createRelayPuzzle(m.seed, m.key); return { puzzle, rot: puzzle.tiles.map(t => t.rotation), sel: puzzle.start[1] * puzzle.size + 1 }; },
  act(C, i, ctx) {   // turn tile i
    const next = rotateRelayTile(C.puzzle, C.rot, i); if (next === C.rot) return;
    C.rot = next; C.sel = i; C.fault = null; ctx.sfx.beep(false);
    if (relayCircuitComplete(C.puzzle, C.rot)) ctx.send(C.rot);
  },
  key(C, code, ctx) {
    const n = C.puzzle.size; let x = C.sel % n, y = Math.floor(C.sel / n);
    if (GO(code)) { this.act(C, C.sel, ctx); return; }
    if (LEFT(code)) x = Math.max(0, x - 1); else if (RIGHT(code)) x = Math.min(n - 1, x + 1);
    else if (UP(code)) y = Math.max(0, y - 1); else if (DOWN(code)) y = Math.min(n - 1, y + 1);
    C.sel = y * n + x;
  },
  tap(C, px, py, ctx) {
    const n = C.puzzle.size, x = Math.floor(px / CON_TILE), y = Math.floor(py / CON_TILE);
    if (x >= 0 && y >= 0 && x < n && y < n) this.act(C, y * n + x, ctx);
  },
  live: C => relayCircuitComplete(C.puzzle, C.rot),
  feed: C => C.done ? 'CIRCUIT CLOSED · RELAY ONLINE' : relayCircuitComplete(C.puzzle, C.rot) ? 'CIRCUIT CLOSED' : 'SIGNAL OPEN',
  draw
};
function draw(g, cv, C) {
  const P = C.puzzle, n = P.size, T = CON_TILE;
  const live = relayPoweredCells(P, C.rot), ok = C.done || (relayCircuitComplete(P, C.rot));
  const port = (i, p) => { const cx = (i % n) * T + T / 2, cy = Math.floor(i / n) * T + T / 2, d = CON_DIRS[p]; return [cx + d[0] * T / 2, cy + d[1] * T / 2]; };
  for (let i = 0; i < n * n; i++) {
    const x = (i % n) * T, y = Math.floor(i / n) * T, t = P.tiles[i], cx = x + T / 2, cy = y + T / 2;
    g.fillStyle = i === C.sel ? '#1b1038' : '#080a16'; g.strokeStyle = i === C.sel ? 'rgba(255,43,214,.85)' : 'rgba(25,243,255,.10)'; g.lineWidth = 1.5;
    g.beginPath(); g.roundRect(x + 3, y + 3, T - 6, T - 6, 7); g.fill(); g.stroke();
    if (t.kind === 'blank') { g.fillStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.arc(cx, cy, 2, 0, 7); g.fill(); continue; }
    const base = t.kind === 'line' ? [0, 2] : [0, 1], r = C.rot[i] | 0, lit = live.has(i);
    g.strokeStyle = lit ? '#19f3ff' : '#4a3d78'; g.lineWidth = 9; g.lineCap = 'round'; g.shadowColor = lit ? '#19f3ff' : '#8a5cff'; g.shadowBlur = lit ? 16 : 5;
    g.beginPath();
    for (const b of base) { const [px, py] = port(i, (b + r) & 3); g.moveTo(cx, cy); g.lineTo(cx + (px - cx) * .86, cy + (py - cy) * .86); }
    g.stroke(); g.shadowBlur = 0; g.fillStyle = lit ? '#e6fdff' : '#8a5cff'; g.beginPath(); g.arc(cx, cy, 6, 0, 7); g.fill();
  }
  // the feed (left) and the output (right)
  const fy = P.start[1] * T + T / 2, oy = P.end[1] * T + T / 2;
  g.shadowBlur = 10; g.shadowColor = '#ffb23e'; g.fillStyle = '#ffb23e'; g.fillRect(0, fy - 5, 6, 10); g.shadowColor = ok ? '#39ff9c' : '#ff2bd6'; g.fillStyle = ok ? '#39ff9c' : '#ff2bd6'; g.fillRect(cv.width - 6, oy - 5, 6, 10); g.shadowBlur = 0;
}
