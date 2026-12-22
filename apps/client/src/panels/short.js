// Lesson 5's panel, Short circuit (v22.3): read the resistance to a point on the fence's run, then short it there.
// Actions: a point to read, or 'short'.
import { shortPuzzle } from '@port-meridian/shared/lessons';
import { UP, DOWN, GO, hit } from './common.js';

const SHORT_UI = { y: k => 128 + k * 44, x: 52, btn: { x: 288, y: 396, w: 146, h: 40 } };   // the supply and both breakers along the top, the cable's points down the left
export default {
  id: 'short', title: 'CITY HALL · FENCE CABINET',
  hint: 'Pick a point on the fence\'s run (↑ ↓ or click) to read the resistance to it, then SHORT HERE (Enter). Amps = 240 V ÷ the resistance. Trip the fence\'s breaker, not the civic one.',
  open: m => ({ puzzle: shortPuzzle(m.seed, m.id), read: new Set([0]), glow: -1 }),
  act(C, i, ctx) {
    C.fault = null;
    if (i === 'short') { C.tried = C.sel; ctx.sfx.blip(); ctx.send([C.sel]); }
    else { C.sel = i; C.read.add(i); C.glow = -1; ctx.sfx.beep(false); }
  },
  key(C, code, ctx) {
    if (UP(code)) this.act(C, Math.max(0, C.sel - 1), ctx); else if (DOWN(code)) this.act(C, Math.min(C.puzzle.points.length - 1, C.sel + 1), ctx);
    else if (GO(code)) this.act(C, 'short', ctx);
  },
  tap(C, x, y, ctx) {
    if (hit(SHORT_UI.btn, x, y)) { this.act(C, 'short', ctx); return; }
    for (let k = 0; k < C.puzzle.points.length; k++) if (Math.abs(y - SHORT_UI.y(k)) < 18 && x < 420) { this.act(C, k, ctx); return; }
  },
  result(C, m) { if (!m.ok) C.glow = C.tried; },   // the bar that tripped nothing glows
  feed: C => C.done ? (C.trip === 'civic' ? 'CIVIC BREAKER TRIPPED · CITY HALL IS DARK' : 'FENCE BREAKER TRIPPED · THE FENCE IS DEAD') : 'FENCE LIVE · PICK A POINT, THEN SHORT IT',
  draw
};
function draw(g, cv, C) {
  const P = C.puzzle, I = SHORT_UI;
  const boxAt = (x, w, title, line, col) => { g.fillStyle = '#0d1020'; g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x, 12, w, 62, 6); g.fill(); g.stroke(); g.fillStyle = col; g.fillText(title, x + w / 2, 32); g.fillStyle = '#9fb2c8'; g.font = '600 12px ui-monospace, monospace'; g.fillText(line, x + w / 2, 54); g.font = '600 15px ui-monospace, monospace'; };
  boxAt(8, 132, `SUPPLY ${P.volts} V`, `SOURCE ${P.src.toFixed(2)} Ω`, '#ffb23e');
  boxAt(150, 140, 'CIVIC BREAKER', `TRIPS OVER ${P.civic} A`, '#ff6a8a');
  boxAt(300, 140, 'FENCE BREAKER', `TRIPS OVER ${P.fence} A`, '#19f3ff');
  g.strokeStyle = '#4a3d78'; g.lineWidth = 3; g.beginPath(); g.moveTo(140, 43); g.lineTo(150, 43); g.moveTo(290, 43); g.lineTo(300, 43); g.moveTo(370, 74); g.lineTo(370, 92); g.lineTo(I.x, 92); g.lineTo(I.x, I.y(P.points.length - 1) + 16); g.stroke();
  g.textAlign = 'left'; g.fillStyle = '#7f8db8'; g.font = '600 11px ui-monospace, monospace'; g.fillText('THE FENCE\'S RUN ↓', I.x + 200, 104); g.font = '600 15px ui-monospace, monospace';
  P.points.forEach((R, k) => {
    const y = I.y(k), sel = C.sel === k, glow = C.glow === k;
    g.fillStyle = '#7f8db8'; g.font = '600 12px ui-monospace, monospace'; g.fillText(`+${P.segs[k].toFixed(2)} Ω`, I.x + 14, y - 20); g.font = '600 15px ui-monospace, monospace';
    if (sel) { g.fillStyle = 'rgba(255,43,214,.10)'; g.fillRect(I.x - 30, y - 15, 410, 30); }
    g.fillStyle = glow ? '#ff3b3b' : sel ? '#ff2bd6' : '#0d1020'; g.strokeStyle = sel ? '#ff2bd6' : '#19f3ff'; g.lineWidth = 2;
    g.beginPath(); g.arc(I.x, y, 9, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#e6fdff'; g.fillText(`P${k + 1}`, I.x - 34, y + 1);
    g.fillStyle = C.read.has(k) ? '#ffd36b' : '#4a5a80'; g.fillText(C.read.has(k) ? `${R.toFixed(2)} Ω TO HERE` : 'tap to read', I.x + 24, y + 1);
    if (glow) { g.fillStyle = '#ff6a6a'; g.fillText('BAR GLOWS', I.x + 230, y + 1); }
  });
  const B = I.btn; g.fillStyle = C.awaiting ? '#4a3d78' : '#ff2bd6'; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 6); g.fill();
  g.textAlign = 'center'; g.fillStyle = '#04050c'; g.fillText(`SHORT P${C.sel + 1}`, B.x + B.w / 2, B.y + B.h / 2 + 1);
}
