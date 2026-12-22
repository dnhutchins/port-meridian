// Lesson 2.2, Budget (v22.6): the loss as a sum, the far receiver, the optic, the far tube and its tag, TX and RX.
// `sel`: 0 the optic, 1 TX, 2 SEND. Actions: ['optic' | 'tx', ±1], 'send'.
import { budgetPuzzle, FIBER_COLOURS } from '@port-meridian/shared/lessons';
import { LEFT, RIGHT, UP, DOWN, GO, hit, dbm, dB } from './common.js';

const BUD = { opticY: 232, tubeY: 290, txY: 344, send: { x: 124, y: 386, w: 200, h: 44 }, l: 60, r: 388 };
export default {
  id: 'budget', title: 'TELEPHONE EXCHANGE · OPTICS',
  hint: 'Pick the optic (◀ ▶) whose launch power minus the loss lands inside the far receiver\'s window, with Baud\'s 3 dB over its sensitivity. Put TX on the strand the far tag names (look its place up in the far tube). Then SEND LIGHT.',
  open: m => ({ puzzle: budgetPuzzle(m.seed, m.id), optic: 0, tx: 0 }),
  act(C, i, ctx) {
    C.fault = null;
    if (i === 'send') { C.sel = 2; ctx.sfx.blip(); ctx.send([C.optic, C.tx]); }
    else if (i[0] === 'optic') { C.sel = 0; C.optic = (C.optic + i[1] + 3) % 3; ctx.sfx.beep(false); }
    else { C.sel = 1; C.tx = 1 - C.tx; ctx.sfx.beep(false); }
  },
  key(C, code, ctx) {   // ↑ ↓ the row, ◀ ▶ change it, Enter: the next row, or SEND LIGHT
    if (UP(code)) C.sel = Math.max(0, C.sel - 1); else if (DOWN(code)) C.sel = Math.min(2, C.sel + 1);
    else if ((LEFT(code) || RIGHT(code)) && C.sel < 2) this.act(C, [C.sel ? 'tx' : 'optic', RIGHT(code) ? 1 : -1], ctx);
    else if (GO(code)) { if (C.sel === 2) this.act(C, 'send', ctx); else C.sel++; }
  },
  tap(C, x, y, ctx) {
    const B = BUD;
    if (hit(B.send, x, y)) { this.act(C, 'send', ctx); return; }
    for (const [ry, kind] of [[B.opticY, 'optic'], [B.txY, 'tx']]) if (Math.abs(y - ry) < 20 && x > B.l - 36 && x < B.r + 36) { this.act(C, [kind, x < 224 ? -1 : 1], ctx); return; }
  },
  feed: C => C.done ? 'LIGHT SENT · NOTHING COMES BACK YET' : 'PICK THE OPTIC AND THE TX STRAND · THEN SEND LIGHT',
  draw
};
function draw(g, cv, C) {
  const P = C.puzzle, L = P.loss, I = BUD, row = (y, a, b, c, col = '#e6fdff') => { g.textAlign = 'left'; g.fillStyle = '#7f8db8'; g.fillText(a, 14, y); g.fillStyle = col; g.fillText(b, 130, y); g.textAlign = 'right'; g.fillText(c, 434, y); g.textAlign = 'center'; };
  g.font = '600 12px ui-monospace, monospace'; g.fillStyle = '#19f3ff'; g.fillText(`PORT MERIDIAN → ${String(P.next || 'THE NEXT CITY').toUpperCase()} · ${L.km.toFixed(1)} KM OF FIBER`, 224, 18);
  row(46, 'FIBER', `${L.km.toFixed(1)} km × 0.35 dB/km`, dB(L.fiber)); row(66, 'SPLICES', `${L.splices} × 0.10 dB (ends, reel joints)`, dB(L.splice)); row(86, 'CONNECTORS', `2 × 0.50 dB`, dB(L.connector));
  g.strokeStyle = 'rgba(25,243,255,.3)'; g.beginPath(); g.moveTo(14, 98); g.lineTo(434, 98); g.stroke(); row(112, 'TOTAL LOSS', '', dB(L.total), '#ffb23e');
  g.fillStyle = '#0d1020'; g.strokeStyle = '#8ab4ff'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(14, 132, 420, 62, 6); g.fill(); g.stroke();
  g.fillStyle = '#8ab4ff'; g.fillText(`FAR RECEIVER · SENSITIVITY ${dbm(P.sens)} · OVERLOAD ${dbm(P.over)}`, 224, 152);
  g.fillStyle = '#9fb2c8'; g.fillText(`BAUD: AT LEAST ${dbm(P.sens + P.margin)} MUST ARRIVE (3 dB TO SPARE)`, 224, 176);
  const arrows = (y, sel, text, col = '#e6fdff') => { g.strokeStyle = sel ? '#ff2bd6' : 'rgba(25,243,255,.3)'; g.lineWidth = sel ? 3 : 1.5; g.fillStyle = '#0d1020'; g.beginPath(); g.roundRect(I.l - 34, y - 20, I.r - I.l + 68, 40, 6); g.fill(); g.stroke(); g.fillStyle = sel ? '#19f3ff' : '#4a5a80'; g.fillText('◀', I.l - 18, y + 1); g.fillText('▶', I.r + 18, y + 1); g.fillStyle = col; g.fillText(text, 224, y + 1); };
  g.font = '600 13px ui-monospace, monospace';
  arrows(I.opticY, C.sel === 0, `${P.optics[C.optic]} · LAUNCH ${dbm(P.launch[C.optic])}`);
  g.font = '600 10px ui-monospace, monospace'; g.fillStyle = '#7f8db8'; g.textAlign = 'left'; g.fillText(`FAR TUBE, BY PLACE · THE FAR TAG SAYS: RX ON #${P.rxPlace}`, 14, I.tubeY - 20); g.textAlign = 'center';
  P.far.forEach((c, k) => { const x = 14 + k * 36; g.fillStyle = FIBER_COLOURS[c][1]; g.fillRect(x, I.tubeY - 8, 30, 14); g.strokeStyle = k + 1 === P.rxPlace ? '#ff2bd6' : '#5a6788'; g.lineWidth = k + 1 === P.rxPlace ? 2 : 1; g.strokeRect(x + .5, I.tubeY - 7.5, 29, 13); g.fillStyle = '#9fb2c8'; g.fillText(String(k + 1), x + 15, I.tubeY + 16); });
  g.font = '600 13px ui-monospace, monospace';
  arrows(I.txY, C.sel === 1, `TX → ${FIBER_COLOURS[C.tx][0]} · RX → ${FIBER_COLOURS[1 - C.tx][0]}`);
  const S = I.send, on = C.sel === 2; g.fillStyle = on ? '#19f3ff' : '#123a48'; g.strokeStyle = '#19f3ff'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(S.x, S.y, S.w, S.h, 8); g.fill(); g.stroke();
  g.fillStyle = on ? '#04050c' : '#e6fdff'; g.font = '700 15px ui-monospace, monospace'; g.fillText('SEND LIGHT', S.x + S.w / 2, S.y + S.h / 2 + 1);
}
