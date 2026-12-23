// Lesson 5.2's panel, Feedback (v23.8): four settings of the hall's cooling controller, and the line the heat draws when it runs.
// The run before stays on the chart, dim, to compare with.
// Actions: { sel } to move to a row, { row, d } to turn it one way or the other, or 'run'.
import { loopPuzzle, loopTrace, GAUGES, WAYS, HARD_NAME, KEEP_NAME, LOOP_N, LOOP_LOAD } from '../control.js';
import { UP, DOWN, LEFT, RIGHT, GO, hit } from '#kits/panel-common';

const ROWS = [['GAUGE', GAUGES], ['THE VALVE', WAYS], ['HOW HARD', HARD_NAME], ['MEMORY', KEEP_NAME]];
const G = { x: 44, y: 18, w: 390, h: 186 }, ROW = i => ({ x: 14, y: 222 + i * 42, w: 420, h: 34 }), RUN = { x: 124, y: 398, w: 200, h: 38 };
export default {
  id: 'feedback', title: 'ANNEX · COOLING CONTROLLER',
  hint: 'It reads a gauge, compares it with the mark, and turns the valve. Set the four rows (arrows, or click the ends), then RUN IT. The line must be on the mark before more load comes, and again at the end, and never reach the trip.',
  open: m => { const puzzle = loopPuzzle(m.seed); return { puzzle, set: puzzle.first.slice(), sel: 0, run: null, old: null }; },
  act(C, a, ctx) {
    C.fault = null;
    if (a === 'run') { C.sel = 4; C.old = C.run; C.run = loopTrace(C.puzzle, C.set).line; ctx.sfx.blip(); ctx.send(C.set.slice()); }
    else if (a.sel !== undefined) { C.sel = a.sel; ctx.sfx.beep(false); }
    else { const n = ROWS[a.row][1].length, v = Math.max(0, Math.min(n - 1, C.set[a.row] + a.d)); C.sel = a.row; C.set[a.row] = v; ctx.sfx.beep(false); }
  },
  key(C, code, ctx) {
    if (GO(code)) this.act(C, C.sel === 4 ? 'run' : { sel: C.sel + 1 }, ctx);
    else if (UP(code)) this.act(C, { sel: Math.max(0, C.sel - 1) }, ctx); else if (DOWN(code)) this.act(C, { sel: Math.min(4, C.sel + 1) }, ctx);
    else if ((LEFT(code) || RIGHT(code)) && C.sel < 4) this.act(C, { row: C.sel, d: LEFT(code) ? -1 : 1 }, ctx);
  },
  tap(C, x, y, ctx) {
    if (hit(RUN, x, y)) { this.act(C, 'run', ctx); return; }
    for (let i = 0; i < 4; i++) if (hit(ROW(i), x, y)) { this.act(C, x > 280 ? { row: i, d: 1 } : x > 124 && x < 190 ? { row: i, d: -1 } : { sel: i }, ctx); return; }
  },
  feed: C => C.done ? 'ON THE MARK · IT HOLDS BY ITSELF NOW' : 'SET THE FOUR ROWS, THEN RUN IT',
  draw
};
function draw(g, cv, C) {
  const P = C.puzzle, lo = P.set - 30, hi = P.trip + 6, Y = T => G.y + G.h * (1 - (Math.max(lo, Math.min(hi, T)) - lo) / (hi - lo)), X = t => G.x + G.w * t / LOOP_N;
  const line = (x0, y0, x1, y1, col, w = 1.5, dash = []) => { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.setLineDash([]); };
  g.fillStyle = '#0a0d1a'; g.fillRect(G.x, G.y, G.w, G.h); g.fillStyle = 'rgba(255,178,62,.07)'; g.fillRect(X(LOOP_LOAD), G.y, G.x + G.w - X(LOOP_LOAD), G.h);
  g.font = '600 11px ui-monospace, monospace'; g.textAlign = 'right';
  line(G.x, Y(P.trip), G.x + G.w, Y(P.trip), '#ff3b3b', 1.5, [6, 4]); g.fillStyle = '#ff6a6a'; g.fillText(`${P.trip}°`, G.x - 5, Y(P.trip));
  line(G.x, Y(P.set), G.x + G.w, Y(P.set), '#39ff9c', 1.5, [6, 4]); g.fillStyle = '#39ff9c'; g.fillText(`${P.set}°`, G.x - 5, Y(P.set));
  g.textAlign = 'left'; g.fillStyle = '#ff6a6a'; g.fillText('TRIP', G.x + 6, Y(P.trip) - 8); g.fillStyle = '#39ff9c'; g.fillText('THE MARK', G.x + 6, Y(P.set) + 10); g.fillStyle = '#ffb23e'; g.fillText('MORE LOAD', X(LOOP_LOAD) + 6, G.y + G.h - 9);
  const plot = (L, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); L.forEach((T, t) => t ? g.lineTo(X(t), Y(T)) : g.moveTo(X(t), Y(T))); g.stroke(); };
  if (C.old) plot(C.old, 'rgba(127,141,184,.5)', 1.5);
  if (C.run) { plot(C.run, '#19f3ff', 2.5); if (C.run.length < LOOP_N) { const x = X(C.run.length - 1), y = Y(P.trip); line(x - 6, y - 6, x + 6, y + 6, '#ff3b3b', 3); line(x - 6, y + 6, x + 6, y - 6, '#ff3b3b', 3); } }
  else { g.textAlign = 'center'; g.fillStyle = '#7f8db8'; g.fillText('NOT RUN YET', G.x + G.w / 2, G.y + G.h * .72); }
  g.strokeStyle = '#4a3d78'; g.lineWidth = 1.5; g.strokeRect(G.x, G.y, G.w, G.h);
  ROWS.forEach(([name, vals], i) => {
    const B = ROW(i), sel = C.sel === i, v = C.set[i], y = B.y + B.h / 2 + 1; g.fillStyle = sel ? 'rgba(255,43,214,.16)' : '#0d1020'; g.strokeStyle = sel ? '#ff2bd6' : '#4a3d78'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 5); g.fill(); g.stroke();
    g.textAlign = 'left'; g.font = '700 13px ui-monospace, monospace'; g.fillStyle = '#9fb2c8'; g.fillText(name, B.x + 12, y);
    g.textAlign = 'center'; g.fillStyle = '#e6fdff'; g.fillText(vals[v], 288, y); g.fillStyle = v ? '#ffd36b' : '#2b2f45'; g.fillText('◀', 152, y); g.fillStyle = v < vals.length - 1 ? '#ffd36b' : '#2b2f45'; g.fillText('▶', 420, y);
  });
  g.fillStyle = C.awaiting ? '#4a3d78' : '#ff2bd6'; g.beginPath(); g.roundRect(RUN.x, RUN.y, RUN.w, RUN.h, 6); g.fill(); if (C.sel === 4) { g.strokeStyle = '#e6fdff'; g.lineWidth = 2; g.stroke(); }
  g.textAlign = 'center'; g.font = '700 15px ui-monospace, monospace'; g.fillStyle = '#04050c'; g.fillText('RUN IT', RUN.x + RUN.w / 2, RUN.y + RUN.h / 2 + 1);
}
