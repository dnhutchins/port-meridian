// Lesson 2, Resistance (v21.33), and lesson 3, Load (v22.0): each load on one of three breakers until none is over its
// rating. The same panel with two puzzles: at the substation the third breaker is the export line. `sel` = load * 3 + breaker.
import { loadPuzzle, breakerAmps, loadCheck } from '@port-meridian/shared/lessons';
import { LEFT, RIGHT, UP, DOWN, GO } from './common.js';

const panel = {
  open: m => { const puzzle = loadPuzzle(m.seed, m.id); return { puzzle, assign: puzzle.start.slice() }; },
  act(C, i, ctx) {
    C.fault = null; C.assign[Math.floor(i / 3)] = i % 3; C.sel = i; ctx.sfx.beep(false);
    if (loadCheck(C.puzzle, C.assign)) ctx.send(C.assign.slice());
  },
  key(C, code, ctx) {
    const n = C.puzzle.loads.length; let L = Math.floor(C.sel / 3), b = C.sel % 3;
    if (/^Digit[1-3]$/.test(code)) { this.act(C, L * 3 + (+code.slice(5) - 1), ctx); return; }
    if (GO(code)) { this.act(C, C.sel, ctx); return; }
    if (UP(code)) L = Math.max(0, L - 1); else if (DOWN(code)) L = Math.min(n - 1, L + 1);
    else if (LEFT(code)) b = Math.max(0, b - 1); else if (RIGHT(code)) b = Math.min(2, b + 1);
    C.sel = L * 3 + b;
  },
  tap(C, x, y, ctx) {
    const i = Math.round((y - 160) / 46), b = Math.round((x - 190) / 90);
    if (i >= 0 && i < C.puzzle.loads.length && b >= 0 && b < 3 && Math.abs(x - 190 - b * 90) < 36 && Math.abs(y - 160 - i * 46) < 18) this.act(C, i * 3 + b, ctx);
  },
  feed: C => C.done ? 'LOAD SHARED · ALL BREAKERS IN RATING' : 'OVERLOAD',
  draw
};
export const resistance = { ...panel,
  id: 'resistance', title: 'COMMERCIAL FEEDER · STREET CABINET',
  hint: 'Click a breaker on each shop\'s row (or arrows and 1 to 3) until no breaker is over its rating. Amps = 240 V ÷ the load\'s resistance.'
};
export const load = { ...panel,
  id: 'load', title: 'REGIONAL SUBSTATION · SWITCHGEAR',
  hint: 'Move every feeder off the EXPORT line onto the town\'s two transformers (click, or arrows and 1 to 3) without taking either over its rating.'
};
function draw(g, cv, C) {
  const P = C.puzzle;
  const amps = breakerAmps(P, C.assign);
  for (let b = 0; b < 3; b++) {   // the breakers: load against rating
    const x = 190 + b * 90, over = amps[b] > P.ratings[b] + 1e-9, k = P.ratings[b] ? Math.min(1.4, amps[b] / P.ratings[b]) : (amps[b] > 0 ? 1.4 : 0);
    g.fillStyle = '#0d1020'; g.fillRect(x - 36, 20, 72, 92);
    g.fillStyle = over ? '#ff2bd6' : k > .85 ? '#ffb23e' : '#19f3ff'; g.fillRect(x - 30, 106 - 80 * Math.min(1, k), 60, 80 * Math.min(1, k));
    g.fillStyle = '#e6fdff'; g.fillText(P.divert ? (b === 2 ? 'EXPORT' : `T${b + 1}`) : `B${b + 1}`, x, 10); g.fillText(P.divert && b === 2 ? `${Math.round(amps[b] * 10) / 10} A OUT` : `${Math.round(amps[b] * 10) / 10} / ${P.ratings[b]} A`, x, 124);
  }
  P.loads.forEach((L, i) => {
    const y = 160 + i * 46;
    g.textAlign = 'left'; g.font = '600 13px ui-monospace, monospace'; g.fillStyle = '#e6fdff'; g.fillText(L.name, 8, y - 4); g.fillStyle = '#7f8db8'; g.fillText(`${L.ohm} Ω · ${L.amps} A`, 8, y + 12);
    g.textAlign = 'center'; g.font = '600 15px ui-monospace, monospace';
    for (let b = 0; b < 3; b++) {
      const x = 190 + b * 90, on = C.assign[i] === b, sel = C.sel === i * 3 + b;
      g.fillStyle = on ? '#19f3ff' : '#0d1020'; g.strokeStyle = sel ? '#ff2bd6' : 'rgba(25,243,255,.25)'; g.lineWidth = sel ? 3 : 1.5;
      g.beginPath(); g.roundRect(x - 34, y - 14, 68, 30, 6); g.fill(); g.stroke();
      g.fillStyle = on ? '#04050c' : '#4a5a80'; g.fillText(on ? 'ON' : P.divert ? (b === 2 ? 'EXP' : `T${b + 1}`) : `B${b + 1}`, x, y + 1);
    }
  });
}
