// Lesson 5.3's panel, Run-down (v23.9): the order the eight blocks are let go in, and what the grid's frequency does at each step.
// Choosing a block that is already chosen takes it back, and all after it.
// Actions: { sel } to move to a block (8: the button), a block's number to choose it, or 'go'.
import { rundownPuzzle, runDown, BLOCKS, LIMIT, FOLLOW } from '../control.js';
import { UP, DOWN, LEFT, RIGHT, GO, hit } from '#kits/panel-common';

const G = { x: 52, y: 16, w: 382, h: 150 }, CARD = i => ({ x: 14 + (i % 4) * 106, y: 184 + (i >> 2) * 104, w: 100, h: 96 }), RUN = { x: 104, y: 400, w: 240, h: 36 };
export default {
  id: 'rundown', title: 'ANNEX · RUN-DOWN',
  hint: `Choose the order to let the eight blocks go (arrows and Space, or click), then LET IT DOWN. The plant comes down by ${FOLLOW} MW a step; what is over lifts the frequency, and past 60.5 Hz it trips. A block that cools others goes after them. H steers, and goes last.`,
  open: m => ({ puzzle: rundownPuzzle(m.seed), order: [], sel: 0 }),
  act(C, a, ctx) {
    C.fault = null;
    if (a === 'go') { C.sel = 8; if (C.order.length < 8) { ctx.sfx.beep(false); return; } ctx.sfx.blip(); ctx.send(C.order.slice()); }
    else if (a.sel !== undefined) { C.sel = a.sel; ctx.sfx.beep(false); }
    else { const n = C.order.indexOf(a); C.sel = a; if (n >= 0) C.order.length = n; else C.order.push(a); ctx.sfx.beep(n < 0); }
  },
  key(C, code, ctx) {
    const s = C.sel;
    if (GO(code)) this.act(C, s === 8 ? 'go' : s, ctx);
    else if (UP(code)) this.act(C, { sel: s === 8 ? 4 : s > 3 ? s - 4 : s }, ctx); else if (DOWN(code)) this.act(C, { sel: s > 3 ? 8 : s + 4 }, ctx);
    else if (LEFT(code) && s < 8) this.act(C, { sel: Math.max(0, s - 1) }, ctx); else if (RIGHT(code) && s < 8) this.act(C, { sel: Math.min(7, s + 1) }, ctx);
  },
  tap(C, x, y, ctx) {
    if (hit(RUN, x, y)) { this.act(C, 'go', ctx); return; }
    for (let i = 0; i < 8; i++) if (hit(CARD(i), x, y)) { this.act(C, i, ctx); return; }
  },
  feed: C => C.done ? '60.00 HZ · NOTHING LEFT TO CARRY' : C.order.length < 8 ? `${C.order.length} OF 8 CHOSEN` : 'ALL EIGHT CHOSEN · LET IT DOWN',
  draw
};
function draw(g, cv, C) {
  const P = C.puzzle, steps = runDown(P, C.order), lo = 59.9, hi = 60.8, Y = hz => G.y + G.h * (1 - (Math.min(hi, hz) - lo) / (hi - lo)), X = n => G.x + G.w * n / 8;
  const line = (y, col, dash) => { g.strokeStyle = col; g.lineWidth = 1.5; g.setLineDash(dash); g.beginPath(); g.moveTo(G.x, y); g.lineTo(G.x + G.w, y); g.stroke(); g.setLineDash([]); };
  g.fillStyle = '#0a0d1a'; g.fillRect(G.x, G.y, G.w, G.h); line(Y(60), '#39ff9c', []); line(Y(60.5), '#ff3b3b', [6, 4]);
  g.font = '600 11px ui-monospace, monospace'; g.textAlign = 'right'; g.fillStyle = '#39ff9c'; g.fillText('60.0', G.x - 6, Y(60)); g.fillStyle = '#ff6a6a'; g.fillText('60.5', G.x - 6, Y(60.5)); g.textAlign = 'left'; g.fillText('TRIP', G.x + 6, Y(60.5) - 9);
  // each step: up with what is let go, down again as the plant follows
  g.lineWidth = 2.5; g.strokeStyle = '#19f3ff'; g.beginPath(); g.moveTo(X(0), Y(60));
  steps.forEach((s, n) => { g.lineTo(X(n + .25), Y(s.hz)); g.lineTo(X(n + 1), Y(60 + s.left / LIMIT * .5)); }); g.stroke();
  g.textAlign = 'center'; steps.forEach((s, n) => { const bad = s.q > LIMIT, y = Y(s.hz); g.fillStyle = bad ? '#ff3b3b' : '#e6fdff'; g.beginPath(); g.arc(X(n + .25), y, bad ? 5 : 3, 0, 7); g.fill(); g.fillText(BLOCKS[C.order[n]], X(n + .5), G.y + G.h - 8); });
  if (!steps.length) { g.fillStyle = '#7f8db8'; g.fillText('60.00 HZ · CARRYING ALL EIGHT', G.x + G.w / 2, Y(60.25)); }
  g.strokeStyle = '#4a3d78'; g.lineWidth = 1.5; g.strokeRect(G.x, G.y, G.w, G.h);
  for (let i = 0; i < 8; i++) {
    const B = CARD(i), n = C.order.indexOf(i), sel = C.sel === i, off = n >= 0, x = B.x + B.w / 2;
    g.fillStyle = off ? '#07080f' : '#141a33'; g.strokeStyle = sel ? '#ff2bd6' : off ? '#2b2f45' : '#4a3d78'; g.lineWidth = sel ? 2.5 : 1.5; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 6); g.fill(); g.stroke();
    g.textAlign = 'left'; g.font = '700 18px ui-monospace, monospace'; g.fillStyle = off ? '#5a6488' : '#e6fdff'; g.fillText(BLOCKS[i], B.x + 10, B.y + 18);
    g.textAlign = 'right'; g.fillStyle = '#ffb23e'; if (off) g.fillText(String(n + 1), B.x + B.w - 10, B.y + 18);
    g.textAlign = 'center'; g.font = '700 14px ui-monospace, monospace'; g.fillStyle = off ? '#5a6488' : '#ffd36b'; g.fillText(`${P.mw[i]} MW`, x, B.y + 46);
    const c = P.cools[i]; g.font = '600 11px ui-monospace, monospace'; g.fillStyle = off ? '#4a5272' : '#7fd4ff'; if (c.length) g.fillText(`COOLS ${c.map(k => BLOCKS[k]).join(', ')}`, x, B.y + 74); else if (i === 7) { g.fillStyle = off ? '#4a5272' : '#ff9ae8'; g.fillText('STEERS', x, B.y + 74); }
  }
  const on = C.order.length === 8 && !C.awaiting; g.fillStyle = on ? '#ff2bd6' : '#4a3d78'; g.beginPath(); g.roundRect(RUN.x, RUN.y, RUN.w, RUN.h, 6); g.fill(); if (C.sel === 8) { g.strokeStyle = '#e6fdff'; g.lineWidth = 2; g.stroke(); }
  g.textAlign = 'center'; g.font = '700 15px ui-monospace, monospace'; g.fillStyle = '#04050c'; g.fillText('LET IT DOWN', RUN.x + RUN.w / 2, RUN.y + RUN.h / 2 + 1);
}
