// Lesson 1, Continuity (v21.33): 8 terminals and the 7 links between them, one open. Pick two terminals to test
// between them (`pick`), then a link to replace. Items along the row alternate terminal (even) and link (odd).
import { continuityPuzzle, probeContinuity, TERMINALS } from '@port-meridian/shared/lessons';
import { LEFT, RIGHT, GO } from './common.js';

const CT_X = i => 28 + i * 56, CT_Y = 150;   // terminal i's place on the canvas
export default {
  id: 'continuity', title: 'RESIDENTIAL FEEDER · STREET CABINET',
  hint: 'Click two terminals to test between them: a beep means every link between them is whole. Then click the open link to replace it.',
  open: m => ({ puzzle: continuityPuzzle(m.seed), pick: -1, log: [] }),
  act(C, i, ctx) {
    C.fault = null;
    if (i % 2) { C.tried = (i - 1) / 2; ctx.send([C.tried]); return; }
    const t = i / 2;
    if (C.pick < 0 || C.pick === t) { C.pick = C.pick === t ? -1 : t; ctx.sfx.blip(); return; }
    const a = Math.min(C.pick, t), b = Math.max(C.pick, t), ok = probeContinuity(C.puzzle, a, b);
    C.log.unshift({ a, b, ok }); C.log.length = Math.min(C.log.length, 6); C.pick = -1; ctx.sfx.beep(ok);
  },
  key(C, code, ctx) {
    if (LEFT(code)) C.sel = Math.max(0, C.sel - 1); else if (RIGHT(code)) C.sel = Math.min(TERMINALS * 2 - 2, C.sel + 1);
    else if (GO(code)) this.act(C, C.sel, ctx);
  },
  tap(C, x, y, ctx) {
    if (Math.abs(y - CT_Y) > 26) return;
    for (let t = 0; t < TERMINALS; t++) if (Math.abs(x - CT_X(t)) < 16) { C.sel = t * 2; this.act(C, t * 2, ctx); return; }
    for (let k = 0; k < TERMINALS - 1; k++) if (x > CT_X(k) + 16 && x < CT_X(k + 1) - 16) { C.sel = k * 2 + 1; this.act(C, k * 2 + 1, ctx); return; }
  },
  feed: C => C.done ? 'LINK REPLACED · FEEDER CONTINUOUS' : 'FEEDER OPEN',
  draw
};
function draw(g, cv, C) {
  const P = C.puzzle;
  for (let k = 0; k < TERMINALS - 1; k++) {   // the links all look the same: only the tester tells
    const x0 = CT_X(k), x1 = CT_X(k + 1), sel = C.sel === k * 2 + 1, fixed = C.done && k === P.broken;
    g.strokeStyle = fixed ? '#39ff9c' : sel ? '#ff2bd6' : '#4a3d78'; g.lineWidth = sel ? 8 : 6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x0 + 12, CT_Y); g.lineTo(x1 - 12, CT_Y); g.stroke();
    g.fillStyle = '#7f8db8'; g.fillText(`L${k + 1}`, (x0 + x1) / 2, CT_Y + 26);
  }
  for (let t = 0; t < TERMINALS; t++) {
    const x = CT_X(t), sel = C.sel === t * 2, pk = C.pick === t;
    g.fillStyle = pk ? '#ffb23e' : '#0d1020'; g.strokeStyle = sel ? '#ff2bd6' : '#19f3ff'; g.lineWidth = sel ? 3 : 2;
    g.beginPath(); g.arc(x, CT_Y, 12, 0, 7); g.fill(); g.stroke();
    g.fillStyle = pk ? '#04050c' : '#e6fdff'; g.fillText(P.terminals[t], x, CT_Y - 30);
  }
  g.textAlign = 'left'; g.fillStyle = '#7f8db8'; g.fillText(C.pick >= 0 ? `PROBE ON ${P.terminals[C.pick]} · pick the second terminal` : 'TESTER · pick two terminals', 20, 230);
  C.log.forEach((L, i) => { g.fillStyle = L.ok ? '#39ff9c' : '#ff6a8a'; g.fillText(`${P.terminals[L.a]} – ${P.terminals[L.b]}   ${L.ok ? 'BEEP · whole' : 'silent · open between them'}`, 20, 262 + i * 26); });
}
