// Lesson 6.1, Query (v24.10, docs/RECORDS-DESIGN.md): City Hall's two lists. The commands are terminal-query.js; this is its
// page: what is known, the question so far in words, and the first rows of what it gives.
import { queryPuzzle, queryRun, DAYS, DOORS, DEPOTS, STATUS, JOINS, FILTERS, COLUMNS } from '../records.js';
import { createQueryTerminal } from '../terminal-query.js';
import { terminalInput, drawTerminal, TERM_GREEN, TERM_DIM, TERM_LIT } from '#kits/terminal-screen';

const AMBER = '#ffb23e', HEAD = '#7f8db8', ROWS = 5;
export default {
  id: 'query', title: 'CITY HALL · RECORDS',
  hint: 'The roll has people, the log has doors. Join them on what they share, and keep only the rows that fit what we know. A query answers what you asked, not what you meant.',
  hold: 2600,
  open(m) { const puzzle = queryPuzzle(m.seed); return { puzzle, term: createQueryTerminal(puzzle) }; },
  ...terminalInput,
  result(C, m) { C.term.out.push(m.ok ? 'FILED · one person, by that door, on that day' : `% ${C.fault}`); },
  feed: (C, ctx) => C.done ? 'ONE ROW LEFT' : terminalInput.prompt(ctx),
  draw
};
function draw(g, cv, C) {
  const P = C.puzzle, T = C.term, q = T.q, R = queryRun(P, q, T.view), joined = q[0] >= 0, roll = joined || T.view === 'roll', log = joined || T.view === 'log';
  g.font = '12px ui-monospace, monospace'; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillStyle = AMBER;
  [`Signed the day before the surge. The surge was a ${DAYS[P.surge].toUpperCase()}.`, 'Orders are signed behind the ORDERS door, nowhere else.', `The stamp by the name is the ${DEPOTS[P.right[3]].toUpperCase()} depot's.`].forEach((t, i) => { g.fillText('·', 10, 10 + i * 14); g.fillText(t, 22, 10 + i * 14); });
  g.fillStyle = TERM_LIT; g.fillText(joined ? `roll JOIN log ON roll.${JOINS[q[0]]} = log.badge` : `FROM ${T.view}`, 10, 58);
  const W = FILTERS.map((c, i) => q[i + 1] < 0 ? null : `${c}=${COLUMNS[c][q[i + 1]]}`).filter(Boolean); g.fillStyle = W.length ? TERM_LIT : TERM_DIM; g.fillText(W.length ? 'WHERE ' + W.join(' AND ') : 'WHERE anything', 10, 72);
  const cols = [...(roll ? [['NAME', x => x.name, 92]] : []), ...(roll && !joined ? [['BADGE', x => x.badge, 54], ['LOCKER', x => x.locker, 60], ['TRUCK', x => x.truck, 54]] : [[roll ? JOINS[q[0]].toUpperCase() : 'BADGE', x => roll ? x[JOINS[q[0]]] : x.badge, 60]]),
    ...(roll ? [['DEPOT', x => DEPOTS[x.depot], 60], ['STATUS', x => STATUS[x.status], 68]] : []), ...(log ? [['DAY', x => DAYS[x.day], 40], ['DOOR', x => DOORS[x.door], 64], ['HOUR', x => `${x.hour}h`, 40]] : [])];
  let x = 10; for (const [name, of, w] of cols) {
    g.fillStyle = HEAD; g.fillText(name, x, 92); g.fillStyle = R.people === 1 ? TERM_LIT : TERM_GREEN; R.rows.slice(0, ROWS).forEach((row, i) => g.fillText(String(of(row)), x, 107 + i * 13)); x += w;
  }
  g.fillStyle = R.rows.length ? TERM_DIM : AMBER; g.fillText(!R.rows.length ? 'nobody fits that' : `${R.people === null ? '' : `${R.people} ${R.people === 1 ? 'person' : 'people'} · `}${R.rows.length} ${R.rows.length === 1 ? 'row' : 'rows'}${R.rows.length > ROWS ? `, the first ${ROWS} shown` : ''}`, 10, 174);
  drawTerminal(g, C);
}
