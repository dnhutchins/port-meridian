// Lesson 6.1, Query, at the terminal (v24.10, docs/RECORDS-DESIGN.md): one question, built up a piece at a time. The page
// shows what it gives at every step, so nothing has to be run; `file` puts it to the sim.
import { JOINS, FILTERS, COLUMNS, queryRun } from './records.js';
import { createTerm, say } from '#kits/terminal';

// `q` is the query as the sim takes it: [the column joined on, day, door, depot, status], -1 where there is nothing
export function createQueryTerminal(P) {
  const T = createTerm(QUERY, P, { q: [-1, -1, -1, -1, -1], view: 'roll', prompt: 'records$' });
  say(T, 'CITY RECORDS · TWO LISTS · help', 'Join them, keep what we know, and file one person.');
  return T;
}
const NOTE = { day: 'in the log', door: 'in the log', depot: 'on the roll', status: 'on the roll' };
const times = n => n === 1 ? 'once through a door' : `${n} times through a door`;
const count = T => { const R = queryRun(T.P, T.q, T.view); return R.people === null ? times(R.rows.length) : T.q[0] < 0 ? `${R.people} people` : `${R.people} ${R.people === 1 ? 'person' : 'people'}, ${times(R.rows.length)}`; };
export const QUERY = {
  commands: [['show', 'the roll, or the log, on its own'], ['join', 'the two lists, on a column'], ['where', 'keep only the rows that say so'], ['drop', 'take a piece out again'], ['file', 'this is the one']],
  help: () => ['show roll · show log', 'join COLUMN · the log\'s badge against that column of the roll', 'where COLUMN VALUE · one for each column; a new one replaces it', 'drop COLUMN · drop join · file · clear · exit'],
  suggest(T, done) {
    const n = done.length, q = T.q;
    if (done[0] === 'show') return n === 1 ? [{ tok: 'roll', note: 'the crew: people, no doors' }, { tok: 'log', note: 'the doors: badges, no people' }] : [];
    if (done[0] === 'join') return n === 1 ? JOINS.map(tok => ({ tok, note: `the roll's ${tok} numbers` })) : [];
    if (done[0] === 'where') return n === 1 ? FILTERS.map(tok => ({ tok, note: NOTE[tok] })) : n === 2 && COLUMNS[done[1]] ? COLUMNS[done[1]].map(tok => ({ tok, note: '' })) : [];
    if (done[0] === 'drop') return n === 1 ? ['join', ...FILTERS].map((tok, i) => ({ tok, i })).filter(s => q[s.i] >= 0).map(({ tok, i }) => ({ tok, note: i ? COLUMNS[tok][q[i]] : 'on ' + JOINS[q[0]] })) : [];
    return [];
  },
  complete: (T, t) => t[0] === 'file' ? t.length === 1 : t[0] === 'where' ? t.length === 3 : t.length === 2,
  run(T, t) {
    const q = T.q;
    if (t[0] === 'file') { say(T, 'filing it…'); return { send: q.slice() }; }
    if (t[0] === 'show') {
      if (t[1] !== 'roll' && t[1] !== 'log') { say(T, '% show roll, or show log'); return null; }
      T.view = t[1]; q[0] = -1; say(T, count(T)); return null;
    }
    if (t[0] === 'join') { const k = JOINS.indexOf(t[1]); if (k < 0) { say(T, '% join badge, locker or truck'); return null; } q[0] = k; say(T, count(T)); return null; }
    if (t[0] === 'where') {
      const c = FILTERS.indexOf(t[1]), v = c < 0 ? -1 : COLUMNS[t[1]].indexOf(t[2]);
      if (v < 0) { say(T, c < 0 ? '% where day, door, depot or status' : `% ${t[1]} is ${COLUMNS[t[1]].join(', ')}`); return null; }
      q[c + 1] = v; say(T, count(T)); return null;
    }
    const k = ['join', ...FILTERS].indexOf(t[1]); if (k < 0 || q[k] < 0) { say(T, '% nothing there to drop'); return null; }
    q[k] = -1; say(T, count(T)); return null;
  }
};
