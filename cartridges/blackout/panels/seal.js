// Lesson 6.2's panel, Seal (v24.11, docs/RECORDS-DESIGN.md): the order's six clauses, the draft of each that is in it, and two
// seals beside each: the one pressed into the paper and the one its words give now. From the first that differs, all differ.
// Actions: { sel } to move to a clause (6: the button), { sel, d } to take its next draft or the one before, or 'go'.
import { sealPuzzle, sealRun, CLAUSES } from '../records.js';
import { UP, DOWN, LEFT, RIGHT, GO, hit } from '#kits/panel-common';

const ROW = i => ({ x: 12, y: 28 + i * 61, w: 424, h: 56 }), RUN = { x: 104, y: 404, w: 240, h: 34 };
export default {
  id: 'seal', title: 'THE ORDER · SIX CLAUSES',
  hint: 'Each seal is worked out from its clause and the seal before it, so one changed word breaks that seal and every one after it. Put back the drafts that were signed (arrows, or click a clause), then READ IT.',
  hold: 2600,
  open(m) { const puzzle = sealPuzzle(m.seed); return { puzzle, pick: puzzle.start.slice(), sel: 0 }; },
  act(C, a, ctx) {
    C.fault = null;
    if (a === 'go') { C.sel = 6; ctx.sfx.blip(); ctx.send(C.pick.slice()); return; }
    C.sel = a.sel; if (a.d) C.pick[a.sel] = (C.pick[a.sel] + a.d + 3) % 3; ctx.sfx.beep(!!a.d);
  },
  key(C, code, ctx) {
    const s = C.sel;
    if (UP(code)) this.act(C, { sel: Math.max(0, s - 1) }, ctx); else if (DOWN(code)) this.act(C, { sel: Math.min(6, s + 1) }, ctx);
    else if (s === 6) { if (GO(code)) this.act(C, 'go', ctx); }
    else if (LEFT(code)) this.act(C, { sel: s, d: -1 }, ctx); else if (RIGHT(code) || GO(code)) this.act(C, { sel: s, d: 1 }, ctx);
  },
  tap(C, x, y, ctx) {
    if (hit(RUN, x, y)) { this.act(C, 'go', ctx); return; }
    for (let i = 0; i < 6; i++) if (hit(ROW(i), x, y)) { this.act(C, { sel: i, d: 1 }, ctx); return; }
  },
  feed(C) { if (C.done) return 'EVERY SEAL HOLDS · THIS IS WHAT WAS SIGNED'; const at = sealRun(C.puzzle, C.pick).findIndex((s, i) => s !== C.puzzle.paper[i]); return at < 0 ? 'EVERY SEAL HOLDS · READ IT' : at ? `${at} OF 6 HOLD` : 'NOT ONE SEAL HOLDS'; },
  draw
};
function draw(g, cv, C) {
  const P = C.puzzle, now = sealRun(P, C.pick), at = now.findIndex((s, i) => s !== P.paper[i]);
  g.textBaseline = 'middle'; g.font = '600 11px ui-monospace, monospace'; g.fillStyle = '#7f8db8';
  g.textAlign = 'left'; g.fillText(`DOCKET ${P.docket}`, 14, 14); g.textAlign = 'right'; g.fillText('ON PAPER', 352, 14); g.fillText('NOW', 428, 14);
  for (let i = 0; i < 6; i++) {
    const B = ROW(i), sel = C.sel === i, ok = now[i] === P.paper[i], first = i === at;
    g.fillStyle = ok ? '#0c1a1c' : first ? '#241024' : '#10142a'; g.strokeStyle = sel ? '#ff2bd6' : ok ? '#1f6a58' : '#4a3d78'; g.lineWidth = sel ? 2.5 : 1.5; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 6); g.fill(); g.stroke();
    g.textAlign = 'left'; g.font = '700 12px ui-monospace, monospace'; g.fillStyle = '#19f3ff'; g.fillText(`${i + 1} ${CLAUSES[i]}`, B.x + 12, B.y + 17);
    g.font = '600 11px ui-monospace, monospace'; g.fillStyle = sel ? '#ff9ae8' : '#7f8db8'; g.fillText(`‹ DRAFT ${C.pick[i] + 1} OF 3 ›`, B.x + 158, B.y + 17);
    g.textAlign = 'right'; g.font = '12px ui-monospace, monospace'; g.fillStyle = '#ffd36b'; g.fillText(P.paper[i], 352, B.y + 17); g.fillStyle = ok ? '#39ff9c' : '#ff6a6a'; g.fillText(`${ok ? '=' : '≠'} ${now[i]}`, 428, B.y + 17);
    g.textAlign = 'left'; g.font = '13px ui-monospace, monospace'; g.fillStyle = '#e6fdff'; g.fillText(P.drafts[i][C.pick[i]], B.x + 12, B.y + 39);
  }
  const on = !C.awaiting; g.fillStyle = on ? '#ff2bd6' : '#4a3d78'; g.beginPath(); g.roundRect(RUN.x, RUN.y, RUN.w, RUN.h, 6); g.fill(); if (C.sel === 6) { g.strokeStyle = '#e6fdff'; g.lineWidth = 2; g.stroke(); }
  g.textAlign = 'center'; g.font = '700 15px ui-monospace, monospace'; g.fillStyle = '#04050c'; g.fillText('READ IT', RUN.x + RUN.w / 2, RUN.y + RUN.h / 2 + 1);
}
