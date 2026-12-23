// Lesson 4.2, Key, at the terminal (v22.19, docs/DECK-DESIGN.md): an old copy of a login file. Words are scrambled here, on
// the copy, as often as you like and with nobody listening; only `login` goes to the gate.
import { scramble } from '@port-meridian/shared/underlay';
import { createTerm, say } from './terminal.js';

// `tried` is the words scrambled so far (places in the list), `last` the newest
export function createKeyTerminal(P) {
  const T = createTerm(KEY, P, { tried: [], last: -1, prompt: 'old$' });
  say(T, 'LOGIN FILE · AN OLD COPY · help', 'Two of these are alike. Find their word.');
  return T;
}
// the logins a word opens, its salt mixed in where there is one
export const opens = (P, w) => P.rows.map((_, i) => i).filter(i => scramble(P.words[w], P.rows[i].salt) === P.rows[i].hash);
export const KEY = {
  commands: [['scramble', 'a word: what does it come out as?'], ['login', 'a name and its word, at the gate']],
  help: () => ['scramble WORD · tried against the whole file, here, unheard', 'login NAME WORD · the gate hears this one', 'salt: letters mixed in before the word · clear · exit'],
  suggest(T, done) {
    const P = T.P, n = done.length, words = () => P.words.map((w, i) => ({ tok: w, note: !T.tried.includes(i) ? 'not tried yet' : opens(P, i).length ? 'opens ' + opens(P, i).map(k => P.rows[k].name).join(', ') : 'opens nothing' }));
    if (done[0] === 'scramble') return n === 1 ? words() : [];
    if (done[0] !== 'login') return [];
    return n === 1 ? P.rows.map(R => ({ tok: R.name, note: `${R.open ? 'open' : 'closed'}${R.salt ? ', salted' : ''}` })) : n === 2 ? words() : [];
  },
  complete: (T, t) => t[0] === 'scramble' ? t.length === 2 : t[0] === 'login' && t.length === 3,
  run(T, t) {
    const P = T.P, w = P.words.indexOf(t[t[0] === 'login' ? 2 : 1]);
    if (t[0] === 'login') {
      const n = P.rows.findIndex(R => R.name === t[1]);
      if (n < 0 || w < 0) { say(T, n < 0 ? '% login NAME WORD · a name from the file' : '% a word from the list people used'); return null; }
      say(T, 'knocking at the gate…'); return { send: [n, w] };
    }
    if (w < 0) { say(T, '% a word from the list people used'); return null; }
    if (!T.tried.includes(w)) T.tried.push(w); T.last = w;
    const o = opens(P, w); say(T, `${P.words[w]} → ${scramble(P.words[w])}`, o.length ? `the same as ${o.map(i => P.rows[i].name).join(' and ')}` : 'nobody in the file has that'); return null;
  }
};
