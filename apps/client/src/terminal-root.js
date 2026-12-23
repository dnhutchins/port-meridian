// Lesson 4.3, Root, at the terminal (v22.20, docs/DECK-DESIGN.md): the jobs ANNEX's machine runs by itself. `who` is free: it
// looks one account up in the table on the page. Only `climb`, the three jobs to change, in order, goes to the machine.
import { mayChange, ANYONE, ROOT_STEPS } from '@port-meridian/shared/underlay';
import { createTerm, say } from './terminal.js';

// `who` is the account looked up last (the page lights what it may change)
export function createRootTerminal(P) {
  const T = createTerm(ROOT, P, { who: P.you, prompt: `${P.you}$` });
  say(T, 'JOBS THIS MACHINE RUNS BY ITSELF · help', `You are ${P.you}. Whoever may change a file becomes whoever runs it.`);
  return T;
}
const accounts = P => [P.you, ...new Set(P.jobs.flatMap(j => [j.as, j.by]).filter(a => a !== P.you && a !== ANYONE && a !== 'root'))];
export const canChange = (P, who) => P.jobs.map((_, i) => i).filter(i => mayChange(P, who, i));
export const ROOT = {
  commands: [['who', 'what may this account change?'], ['climb', `the ${ROOT_STEPS} jobs to change, in order`]],
  help: () => ['who NAME · what that account may change (free)', 'climb JOB JOB JOB · the machine hears this one', 'end at a job that runs as root · clear · exit'],
  suggest(T, done) {
    const P = T.P, n = done.length;
    if (done[0] === 'who') return n === 1 ? accounts(P).map(a => ({ tok: a, note: a === P.you ? 'you' : '' })) : [];
    return done[0] === 'climb' && n <= ROOT_STEPS ? P.jobs.map(j => ({ tok: j.name, note: `runs as ${j.as}, ${j.by} may change it` })) : [];
  },
  complete: (T, t) => t[0] === 'who' ? t.length === 2 : t[0] === 'climb' && t.length === ROOT_STEPS + 1,
  run(T, t) {
    const P = T.P;
    if (t[0] === 'who') {
      if (!accounts(P).includes(t[1])) { say(T, '% an account from the table'); return null; }
      T.who = t[1]; const c = canChange(P, t[1]); say(T, `${t[1]} may change: ${c.map(i => P.jobs[i].name).join(', ')}`); return null;
    }
    const a = t.slice(1).map(w => P.jobs.findIndex(j => j.name === w));
    if (a.length !== ROOT_STEPS || a.some(i => i < 0)) { say(T, `% climb: ${ROOT_STEPS} jobs from the table`); return null; }
    say(T, 'changing three files…'); return { send: a };
  }
};
