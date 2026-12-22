// The splice tray (v22.5), shared by lesson 2.1 (splice.js) and lesson 2.3's far end (far-splice.js).
// `mode`: 'rows' picks each near strand's partner, 'align' lines the cores up on the splicer.
// Actions: ['row', k], ['strand', ±1], 'splicer', ['x' | 'y', ±1], 'fuse'. `onDone` runs when all six are good.
import { spliceLoss, FIBER_COLOURS, SPLICE_N, SPLICE_REACH } from '@port-meridian/shared/lessons';
import { LEFT, RIGHT, UP, DOWN, GO, hit, clamp } from './common.js';

const SPL = { rowY: i => 56 + i * 36, chip: 22, nearX: 14, lArrow: 150, farX: 166, rArrow: 268, lossX: 360, tubeY: 284, pane: [{ x: 14, y: 322, w: 136, h: 112 }, { x: 160, y: 322, w: 136, h: 112 }], fuse: { x: 312, y: 352, w: 122, h: 52 } };
export const trayState = puzzle => ({ puzzle, pair: Array(SPLICE_N).fill(-1), adj: Array.from({ length: SPLICE_N }, () => [0, 0]), loss: Array(SPLICE_N).fill(null), mode: 'rows' });
const good = (C, j) => C.loss[j] !== null && C.loss[j] <= C.puzzle.limit && C.pair[j] >= 0 && C.puzzle.far[C.pair[j]] === j;
export const trayAnswer = C => C.pair.flatMap((f, j) => [f, C.adj[j][0], C.adj[j][1]]);
export const trayFeed = C => `${C.loss.filter((x, j) => good(C, j)).length} OF 6 SPLICED · ${C.mode === 'align' ? 'LINE THE CORES UP, THEN FUSE' : 'PICK EACH STRAND\'S PARTNER'}`;
export function trayAct(C, i, ctx, onDone) {
  const P = C.puzzle, k = C.sel, [kind, d] = Array.isArray(i) ? i : [i, 0]; C.fault = null;
  if (kind === 'row') { C.sel = d; C.mode = 'rows'; ctx.sfx.blip(); }
  else if (kind === 'strand') { C.pair[k] = ((C.pair[k] < 0 ? (d > 0 ? -1 : 0) : C.pair[k]) + d + P.far.length) % P.far.length; C.loss[k] = null; C.mode = 'rows'; ctx.sfx.beep(false); }
  else if (kind === 'splicer') { if (C.pair[k] < 0) C.fault = 'Pick the far strand first (◀ ▶).'; else { C.mode = 'align'; ctx.sfx.blip(); } }
  else if (kind === 'x' || kind === 'y') { if (C.pair[k] >= 0) { const a = C.adj[k], j = kind === 'x' ? 0 : 1; a[j] = clamp(a[j] + d, -SPLICE_REACH, SPLICE_REACH); C.loss[k] = null; C.mode = 'align'; ctx.sfx.blip(); } }
  else if (kind === 'fuse') {
    if (C.pair[k] < 0) { C.fault = 'Pick the far strand first (◀ ▶).'; return; }
    const near = FIBER_COLOURS[k][0], far = FIBER_COLOURS[P.far[C.pair[k]]][0];
    if (P.far[C.pair[k]] !== k) { C.fault = `BAUD: "That's ${far} on ${near}. Read the colours."`; C.mode = 'rows'; ctx.sfx.smash(.4); return; }   // (back to the strands: the arrows pick again)
    const L = spliceLoss(P, k, C.adj[k][0], C.adj[k][1]); C.loss[k] = L; ctx.sfx.knock(.8, 1.4);
    if (L > P.limit) { C.fault = `${(L / 100).toFixed(2)} dB · over Baud's 0.07. Line the cores up and fuse again.`; return; }
    C.mode = 'rows'; const next = C.loss.findIndex((x, j) => !good(C, j));
    if (next >= 0) C.sel = next; else onDone();
  }
}
export function trayKey(C, code, act) {   // rows: ↑ ↓ a strand, ◀ ▶ its partner, Enter the splicer; the splicer: arrows move the core, Enter fuses
  const side = LEFT(code) || RIGHT(code), upDown = UP(code) || DOWN(code), d = RIGHT(code) || DOWN(code) ? 1 : -1;
  if (C.mode === 'align') { if (side) act(['x', d]); else if (upDown) act(['y', d]); else if (GO(code)) act('fuse'); }
  else if (upDown) act(['row', clamp(C.sel + d, 0, SPLICE_N - 1)]); else if (side) act(['strand', d]); else if (GO(code)) act('splicer');
}
export function trayTap(C, x, y, act) {
  const I = SPL;
  if (hit(I.fuse, x, y)) { act(C.mode === 'align' ? 'fuse' : 'splicer'); return; }
  for (let j = 0; j < 2; j++) { const Q = I.pane[j]; if (hit(Q, x, y)) { C.mode = 'align'; act([j ? 'y' : 'x', y < Q.y + Q.h / 2 + 6 ? -1 : 1]); return; } }
  for (let i = 0; i < SPLICE_N; i++) {
    if (Math.abs(y - I.rowY(i)) > 16) continue;
    if (C.sel !== i) act(['row', i]);
    if (x > I.lArrow - 14 && x < I.lArrow + 14) act(['strand', -1]); else if (x > I.farX && x < I.rArrow + 56) act(['strand', 1]);
    return;
  }
}
export function trayDraw(g, cv, C) {
  const P = C.puzzle, I = SPL, chip = (x, y, c) => { g.fillStyle = FIBER_COLOURS[c][1]; g.strokeStyle = '#5a6788'; g.lineWidth = 1; g.beginPath(); g.roundRect(x, y - 11, 22, 22, 4); g.fill(); g.stroke(); g.fillStyle = '#e6fdff'; g.textAlign = 'left'; g.fillText(FIBER_COLOURS[c][0], x + 30, y + 1); g.textAlign = 'center'; };
  g.font = '600 12px ui-monospace, monospace'; g.fillStyle = '#7f8db8'; g.textAlign = 'left';
  const far = C.id === 'far-splice'; g.fillText(far ? 'CABLE IN' : 'NEAR END', I.nearX, 22); g.fillText(far ? 'FAR PIGTAILS' : 'FAR SIDE (RE-TERMINATED)', I.farX, 22); g.textAlign = 'center'; g.fillText('LOSS', I.lossX, 22);
  g.font = '600 13px ui-monospace, monospace';
  for (let i = 0; i < SPLICE_N; i++) {
    const y = I.rowY(i), sel = C.sel === i, f = C.pair[i], L = C.loss[i], good = L !== null && L <= P.limit && f >= 0 && P.far[f] === i;
    if (sel) { g.strokeStyle = C.mode === 'align' ? '#19f3ff' : '#ff2bd6'; g.lineWidth = 2; g.beginPath(); g.roundRect(6, y - 16, 436, 32, 6); g.stroke(); }
    chip(I.nearX, y, i);
    g.fillStyle = sel ? '#19f3ff' : '#4a5a80'; g.fillText('◀', I.lArrow, y + 1); g.fillText('▶', I.rArrow + 40, y + 1);
    if (f >= 0) { chip(I.farX, y, P.far[f]); g.fillStyle = '#7f8db8'; g.textAlign = 'left'; g.fillText(`#${f + 1}`, I.rArrow, y + 1); g.textAlign = 'center'; }
    else { g.fillStyle = '#4a5a80'; g.fillText('— pick —', I.farX + 50, y + 1); }
    g.fillStyle = good ? '#39ff9c' : L !== null ? '#ffb23e' : '#4a5a80'; g.fillText(L !== null ? `${(L / 100).toFixed(2)} dB` : '—', I.lossX, y + 1);
  }
  // the far tube as it lies: twelve strands, numbered by place
  g.font = '600 10px ui-monospace, monospace'; g.fillStyle = '#7f8db8'; g.textAlign = 'left'; g.fillText('FAR TUBE, BY PLACE', 14, I.tubeY - 18); g.textAlign = 'center';
  P.far.forEach((c, k) => { const x = 14 + k * 36; g.fillStyle = FIBER_COLOURS[c][1]; g.fillRect(x, I.tubeY - 8, 30, 14); g.strokeStyle = '#5a6788'; g.lineWidth = 1; g.strokeRect(x + .5, I.tubeY - 7.5, 29, 13); g.fillStyle = '#9fb2c8'; g.fillText(String(k + 1), x + 15, I.tubeY + 16); });
  // the splicer's two views of the selected splice: each core's offset, in steps
  const k = C.sel, a = C.adj[k], e = [P.off[k][0] + a[0], P.off[k][1] + a[1]];
  I.pane.forEach((Q, j) => {
    g.fillStyle = '#080a16'; g.strokeStyle = C.mode === 'align' ? '#19f3ff' : 'rgba(25,243,255,.3)'; g.lineWidth = 1.5; g.beginPath(); g.roundRect(Q.x, Q.y, Q.w, Q.h, 6); g.fill(); g.stroke();
    const cy = Q.y + Q.h / 2 + 6, mx = Q.x + Q.w / 2, off = C.pair[k] >= 0 ? e[j] * 6 : 0;
    g.fillStyle = '#c9d6e8'; g.fillRect(Q.x + 8, cy - 5, mx - Q.x - 10, 10); g.fillRect(mx + 2, cy - 5 + off, Q.x + Q.w - mx - 10, 10);
    g.fillStyle = '#ffb23e'; g.fillRect(Q.x + 8, cy - 1, mx - Q.x - 10, 2); g.fillRect(mx + 2, cy - 1 + off, Q.x + Q.w - mx - 10, 2);
    g.font = '600 11px ui-monospace, monospace'; g.fillStyle = '#7f8db8'; g.fillText(j ? 'Y VIEW · ▲ ▼' : 'X VIEW · ◀ ▶', mx, Q.y + 13);
  });
  const F = I.fuse; g.fillStyle = C.pair[k] >= 0 ? '#19f3ff' : '#2a3350'; g.beginPath(); g.roundRect(F.x, F.y, F.w, F.h, 8); g.fill();
  g.fillStyle = '#04050c'; g.font = '700 15px ui-monospace, monospace'; g.fillText(C.mode === 'align' ? 'FUSE' : 'SPLICER', F.x + F.w / 2, F.y + F.h / 2 + 1);
  g.font = '600 11px ui-monospace, monospace'; g.fillStyle = '#7f8db8'; g.fillText(`LIMIT ${(P.limit / 100).toFixed(2)} dB`, F.x + F.w / 2, F.y + F.h + 16);
}
