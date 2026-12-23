// Lesson 4.3, Root (v22.20, docs/DECK-DESIGN.md): the table of jobs on ANNEX's machine. The commands are terminal-root.js; this
// is its page. Once you are root it shows ANNEX's own records, and the one thing in them that is on no map.
import { rootPuzzle, ANYONE } from '@port-meridian/shared/underlay';
import { annexPlace } from '@port-meridian/shared/lessons';
import { createRootTerminal, canChange } from '../terminal-root.js';
import { terminalInput, drawTerminal, TERM_GREEN, TERM_DIM, TERM_LIT } from './terminal-screen.js';

const AMBER = '#ffb23e', RED = '#ff6a8a', HEAD = '#7f8db8', STEP = .9;
const records = A => [
  ['POWER IN', '586 MW, day and night', TERM_GREEN], ['FIRST ENTRY', 'the evening of the surge', TERM_GREEN], ['LAST ENTRY', 'this hour', TERM_GREEN],
  ['PURPOSE', '(left empty)', TERM_DIM], ['STATE', 'NOT FINISHED', RED], ['SITE', A ? `${A.km.toFixed(1)} km ${A.dir} of the city` : 'on file', AMBER], ['', A ? A.land : '', AMBER]
];
export default {
  id: 'root', title: 'THE UNDERLAY · ANNEX',
  hint: 'Each job runs as somebody, and somebody may change the file it runs. Start from what you may change, or work back from root.',
  hold: 14000,
  open(m) { const puzzle = rootPuzzle(m.seed); return { puzzle, term: createRootTerminal(puzzle), t0: 0 }; },
  ...terminalInput,
  result(C, m, ctx) {
    C.term.out.push(m.ok ? 'root# reading the records…' : `% ${C.fault}`);
    if (m.ok) { C.t0 = ctx.now(); for (let k = 1; k <= 8; k++) ctx.redraw(k * STEP * 1000 + 30); }
  },
  feed: (C, ctx) => C.done ? 'YOU ARE ROOT' : terminalInput.prompt(ctx),
  draw
};
function draw(g, cv, C, ctx) {
  g.font = '12px ui-monospace, monospace'; g.textBaseline = 'middle'; g.textAlign = 'left';
  if (C.done) drawRecords(g, C, ctx); else drawJobs(g, C);
  drawTerminal(g, C);
}
function drawJobs(g, C) {
  const P = C.puzzle, T = C.term, may = canChange(P, T.who);
  g.fillStyle = HEAD; g.fillText('JOB', 26, 10); g.fillText('RUNS THE FILE', 106, 10); g.fillText('RUNS AS', 230, 10); g.fillText('WHO MAY CHANGE IT', 316, 10);
  P.jobs.forEach((J, i) => {
    const y = 29 + i * 17; if (may.includes(i)) { g.fillStyle = '#13301f'; g.fillRect(6, y - 8, 436, 16); g.fillStyle = AMBER; g.fillText('»', 10, y); }
    g.fillStyle = may.includes(i) ? TERM_LIT : TERM_GREEN; g.fillText(J.name, 26, y); g.fillText(J.file, 106, y);
    g.fillStyle = J.as === 'root' ? RED : TERM_GREEN; g.fillText(J.as, 230, y); g.fillStyle = J.by === ANYONE ? AMBER : J.by === 'root' ? RED : TERM_GREEN; g.fillText(J.by, 316, y);
  });
  g.fillStyle = HEAD; g.fillText('YOU ARE', 10, 174); g.fillStyle = TERM_LIT; g.fillText(P.you, 68, 174);
  let x = 190; for (const [t, col] of [['LIT: WHAT ', HEAD], [T.who, AMBER], [' MAY CHANGE', HEAD]]) { g.fillStyle = col; g.fillText(t, x, 174); x += t.length * 7.2; }
}
function drawRecords(g, C, ctx) {
  const n = Math.floor((ctx.now() - C.t0) / STEP); g.fillStyle = HEAD; g.fillText('ANNEX · ITS OWN RECORDS', 10, 14);
  records(annexPlace()).slice(0, n).forEach(([k, v, col], i) => { const y = 42 + i * 20; g.fillStyle = HEAD; g.fillText(k, 10, y); g.fillStyle = col; g.fillText(v, 130, y); });
}
