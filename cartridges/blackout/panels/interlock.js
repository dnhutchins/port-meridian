// Lesson 5.1's panel, Interlock (v23.7): a ladder diagram and the six things in the yard that it reads. Set them, then TRY THE
// DOOR. After a try the diagram shows how far the power got, until something is changed.
// Actions: a switch to turn, { sel } to move to one, or 'try'.
import { ladderPuzzle, ladderRun, YARD, RUNGS, COIL } from '../control.js';
import { UP, DOWN, LEFT, RIGHT, GO, hit } from '#kits/panel-common';

const LINE = 28, GAP = 12, TOP = 30, X0 = 20, X1 = 428, SLOT = i => 70 + i * 82, COILX = 396;
const SW = i => ({ x: i < 3 ? 14 : 230, y: 290 + (i % 3) * 33, w: 204, h: 28 }), TRY = { x: 124, y: 398, w: 200, h: 38 };
export default {
  id: 'interlock', title: 'ANNEX · DOOR INTERLOCK',
  hint: 'Set the six things in the yard (arrows and Space, or click), then TRY THE DOOR. A plain contact passes when its thing is ON (lit), a struck one when it is OFF. In a line all must pass; of lines side by side, one is enough. DOOR must pull in, and ALARM must not.',
  open: m => { const puzzle = ladderPuzzle(m.seed); return { puzzle, set: puzzle.start.slice(), sel: 0, shown: null }; },
  act(C, a, ctx) {
    C.fault = null;
    if (a === 'try') { C.sel = 6; C.shown = [...C.set, ...ladderRun(C.puzzle, C.set)].map(Boolean); ctx.sfx.blip(); ctx.send(C.set.slice()); }
    else if (a.sel !== undefined) { C.sel = a.sel; ctx.sfx.beep(false); }
    else { C.sel = a; C.set[a] ^= 1; C.shown = null; ctx.sfx.beep(false); }
  },
  key(C, code, ctx) {
    const s = C.sel;
    if (GO(code)) this.act(C, s === 6 ? 'try' : s, ctx);
    else if (UP(code)) this.act(C, { sel: Math.max(0, s - 1) }, ctx); else if (DOWN(code)) this.act(C, { sel: Math.min(6, s + 1) }, ctx);
    else if (RIGHT(code) && s < 3) this.act(C, { sel: s + 3 }, ctx); else if (LEFT(code) && s > 2 && s < 6) this.act(C, { sel: s - 3 }, ctx);
  },
  tap(C, x, y, ctx) {
    if (hit(TRY, x, y)) { this.act(C, 'try', ctx); return; }
    for (let i = 0; i < 6; i++) if (hit(SW(i), x, y)) { this.act(C, i, ctx); return; }
  },
  feed: C => C.done ? 'DOOR COIL IN · ALARM OUT · THE BOLTS DRAW BACK' : 'SET THE YARD, THEN TRY THE DOOR',
  draw
};
function draw(g, cv, C) {
  const P = C.puzzle, on = C.shown, dim = '#4a3d78', live = '#39ff9c', wire = '#7f8db8';
  const seg = (x0, y0, x1, y1, col) => { g.strokeStyle = col; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const total = P.rungs.reduce((n, R) => n + R.length * LINE, 0) + GAP * 3;
  g.lineWidth = 3; seg(X0, TOP - 14, X0, TOP + total - 14, '#19f3ff'); seg(X1, TOP - 14, X1, TOP + total - 14, '#19f3ff');
  let y = TOP;
  P.rungs.forEach((R, k) => {
    const n = Math.max(...R.map(l => l.length)), xe = SLOT(n - 1) + 44, y0 = y, hot = on && on[COIL + k];
    R.forEach((line, j) => {
      const Y = y0 + j * LINE; let pass = !!on, x = X0; g.lineWidth = 2;
      line.forEach((c, i) => {
        const cx = SLOT(i), mine = c.of < COIL && c.of === C.sel; seg(x, Y, cx - 6, Y, pass ? live : wire);
        if (on) pass = pass && on[c.of] !== c.not;
        const col = on && on[c.of] !== c.not ? live : mine ? '#ff2bd6' : '#e6fdff'; g.lineWidth = 2.5; seg(cx - 6, Y - 8, cx - 6, Y + 8, col); seg(cx + 6, Y - 8, cx + 6, Y + 8, col); if (c.not) seg(cx - 10, Y + 8, cx + 10, Y - 8, col); g.lineWidth = 2;
        g.textAlign = 'center'; g.font = '600 10px ui-monospace, monospace'; g.fillStyle = mine ? '#ff2bd6' : c.of >= COIL ? '#ffb23e' : '#9fb2c8'; g.fillText(c.of < COIL ? YARD[c.of].id : RUNGS[c.of - COIL], cx, Y - 13); x = cx + 6;
      });
      seg(x, Y, xe, Y, pass ? live : wire); if (j) seg(xe, Y - LINE, xe, Y, pass ? live : wire);
    });
    seg(xe, y0, COILX - 11, y0, hot ? live : wire); seg(COILX + 11, y0, X1, y0, hot ? live : wire);
    const col = hot ? (k === 2 ? '#ff3b3b' : live) : k === 2 ? '#ff6a8a' : k === 3 ? '#ffb23e' : '#e6fdff';
    g.lineWidth = 2.5; g.strokeStyle = col; g.beginPath(); g.arc(COILX, y0, 11, 0, 7); if (hot) { g.fillStyle = col; g.globalAlpha = .45; g.fill(); g.globalAlpha = 1; } g.stroke();
    g.fillStyle = col; g.textAlign = 'right'; g.font = '700 11px ui-monospace, monospace'; g.fillText(RUNGS[k], COILX - 18, y0 - 9);
    y += R.length * LINE + GAP;
  });
  g.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const B = SW(i), sel = C.sel === i, s = C.set[i]; g.fillStyle = sel ? 'rgba(255,43,214,.16)' : '#0d1020'; g.strokeStyle = sel ? '#ff2bd6' : dim; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 5); g.fill(); g.stroke();
    g.fillStyle = s ? '#ffd36b' : '#1b1f33'; g.strokeStyle = s ? '#ffd36b' : wire; g.beginPath(); g.arc(B.x + 15, B.y + B.h / 2, 6, 0, 7); g.fill(); g.stroke();
    g.font = '600 13px ui-monospace, monospace'; g.textAlign = 'left'; g.fillStyle = '#e6fdff'; g.fillText(YARD[i].id, B.x + 30, B.y + B.h / 2 + 1);
    g.textAlign = 'right'; g.fillStyle = s ? '#ffd36b' : '#7f8db8'; g.fillText(s ? YARD[i].on : YARD[i].off, B.x + B.w - 10, B.y + B.h / 2 + 1);
  }
  g.fillStyle = C.awaiting ? dim : '#ff2bd6'; g.beginPath(); g.roundRect(TRY.x, TRY.y, TRY.w, TRY.h, 6); g.fill(); if (C.sel === 6) { g.strokeStyle = '#e6fdff'; g.lineWidth = 2; g.stroke(); }
  g.textAlign = 'center'; g.font = '700 15px ui-monospace, monospace'; g.fillStyle = '#04050c'; g.fillText('TRY THE DOOR', TRY.x + TRY.w / 2, TRY.y + TRY.h / 2 + 1);
}
