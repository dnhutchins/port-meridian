// Port Meridian — chapter 5, Machines & Control (v23.7, docs/CONTROL-DESIGN.md): its puzzles, pure.
//
// Lesson 5.1, Interlock. A ladder diagram: four rungs, each a line of contacts from the left rail to a coil at the right.
// A contact follows one of six things in ANNEX's yard, or a coil above it: a plain one passes when that is ON, a struck one
// when it is OFF. Contacts in a line must all pass (AND); of lines side by side any one will do (OR). You set the six, and
// the door's coil must pull in while the alarm's stays out. The sixth is a jumper: a wire across the guard's contact.
import { rngOf } from './underlay.js';

export const GUARD = 0, JUMPER = 5, COIL = 6;   // (a contact's `of` from COIL on is the coil of rung of - COIL)
export const YARD = [
  { id: 'GUARD', what: 'the gate over the intake', on: 'SHUT', off: 'OPEN' },
  { id: 'PUMP 1', what: 'the first cooling pump', on: 'RUNS', off: 'STOPPED' },
  { id: 'PUMP 2', what: 'the second cooling pump', on: 'RUNS', off: 'STOPPED' },
  { id: 'VALVE', what: 'the bypass valve', on: 'OPEN', off: 'SHUT' },
  { id: 'KEY', what: 'the key on the panel', on: 'LOCAL', off: 'REMOTE' },
  { id: 'JUMPER', what: 'a wire across the guard\'s contact', on: 'FITTED', off: 'OUT' }
];
export const RUNGS = ['COOLING', 'GUARDED', 'ALARM', 'DOOR'];
// what each coil does with the six set so: [four coils]
export function ladderRun(P, set) {
  const v = set.map(Boolean);
  for (const R of P.rungs) v.push(R.some(line => line.every(c => v[c.of] !== c.not)));
  return v.slice(COIL);
}
const NC = 64, bits = k => Array.from({ length: 6 }, (_, i) => (k >> i) & 1);
export function ladderPuzzle(seed) {
  const r = rngOf(seed, 'interlock|v1'), flip = () => r() < .5;
  for (let t = 0; ; t++) {
    const c = (of, not = false) => ({ of, not }), way = flip();
    const P = { rungs: [
      [[c(1), c(3, way)], [c(2), c(3, !way)]],                       // one pump cools with the bypass open, the other with it shut
      [[c(GUARD)], [c(JUMPER)]],                                     // the guard, and the wire someone could put across it
      [[c(JUMPER)], [c(1, flip()), c(2, flip())], [c(4, flip()), c(3, flip())]],
      [[c(COIL), c(COIL + 1), c(COIL + 2, true), c(4, flip())]]      // the door: cooled AND guarded AND no alarm AND the key
    ], start: [] };
    const all = Array.from({ length: NC }, (_, k) => bits(k)), out = all.map(s => ladderRun(P, s)), right = all.filter((_, k) => out[k][3]);
    if (right.length < 1 || right.length > 2) continue;
    // as they left it: the guard open, no jumper, and at least three things from every right setting; and cooling alone isn't it
    const far = s => Math.min(...right.map(q => q.reduce((n, x, i) => n + (x !== s[i] ? 1 : 0), 0)));
    const from = all.filter(s => !s[GUARD] && !s[JUMPER] && far(s) >= 3); if (!from.length) continue;
    if (!all.some((s, k) => s[GUARD] && !s[JUMPER] && out[k][0] && out[k][2])) continue;   // somewhere it is cooled and guarded, and the alarm sounds
    P.start = from[Math.floor(r() * from.length)]; P.right = right[0]; P.n = right.length;
    return P;
  }
}
// → null (not six switches), or { ok, why, coils }. The alarm is told first, then what is missing.
export function ladderCheck(P, a) {
  if (!Array.isArray(a) || a.length !== 6 || a.some(v => v !== 0 && v !== 1)) return null;
  const k = ladderRun(P, a);
  if (k[3]) return { ok: true, coils: k };
  return { ok: false, coils: k, why: a[JUMPER] ? 'jumper' : k[2] ? 'alarm' : !k[1] ? 'guard' : !k[0] ? 'hot' : 'key' };
}
