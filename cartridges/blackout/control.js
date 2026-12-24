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

// ---------------------------------------------------------------------------------------------------------------- lesson 5.2
// Feedback. The hall's cooling: machines give heat, a valve lets cold water take it away, and a controller turns the valve by
// what a gauge says. You choose the gauge, which way the valve turns, how hard it reacts to being off the mark, and how much it
// adds up while it stays off (its memory). It is then run for 90 steps, with more load from step 45 on. Right: never at the
// trip, and on the mark before the load comes and at the end.
export const GAUGES = ['AT THE MACHINES', 'IN THE RETURN PIPE', 'OUTDOORS'], WAYS = ['OPENS AS IT HEATS', 'SHUTS AS IT HEATS'];
export const HARD = [.5, 1, 2, 4, 8], KEEP = [0, .05, .2, .8], HARD_NAME = ['VERY SOFT', 'SOFT', 'MIDDLING', 'HARD', 'VERY HARD'], KEEP_NAME = ['NONE', 'A LITTLE', 'SOME', 'A LOT'];
export const LOOP_N = 90, LOOP_LOAD = 45;
const LOOP_SIZE = [3, 2, 5, 4];
export function loopTrace(P, [g, w, h, k]) {
  let T = P.start, sum = 0, peak = T; const line = [], valve = [];
  for (let t = 0; t < LOOP_N; t++) {
    line.push(T); const m = g === 0 ? line[Math.max(0, t - P.lag)] : g === 1 ? line[Math.max(0, t - P.lag * 6)] : P.out;
    const off = (m - P.set) / 10 * (w ? -1 : 1), raw = (HARD[h] * off * .25 + KEEP[k] * sum * .25) / P.size + P.bias, u = Math.max(0, Math.min(1, raw));
    if (raw === u) sum += off; valve.push(u); T += P.heat * (t > LOOP_LOAD ? P.step : 1) - P.cool * u; peak = Math.max(peak, T); if (peak >= P.trip) { line.push(P.trip); break; }
  }
  return { line, valve, peak };
}
function judge(P, a) {
  const { line, peak } = loopTrace(P, a), late = line.filter((_, t) => (t > 38 && t <= LOOP_LOAD) || t > 80), off = Math.max(...late.map(T => Math.abs(T - P.set)));
  if (peak < P.trip && off < 1) return { ok: true };
  if (a[0] === 2) return { ok: false, why: 'blind' };
  if (a[1] === 1) return { ok: false, why: 'away' };
  const swings = peak >= P.trip ? Math.min(...line) < P.set - 2 : Math.max(...late) - Math.min(...late) > 2;
  return { ok: false, why: a[0] === 1 && swings ? 'late' : swings ? 'swing' : peak >= P.trip ? 'weak' : 'short' };
}
export function loopPuzzle(seed) {
  const r = rngOf(seed, 'feedback|v1');
  for (;;) {
    const set = 55 + Math.floor(r() * 10), P = { set, start: set + 14, trip: set + 23, out: 20, bias: .15, lag: 2 + Math.floor(r() * 2), heat: 2 + r(), cool: 5.5 + r() * 1.5, step: 1.25 + r() * .15, size: [.5, 1, 2, 4][Math.floor(r() * 4)] };
    const right = [], why = new Set();
    for (let g = 0; g < 3; g++) for (let w = 0; w < 2; w++) for (let h = 0; h < 5; h++) for (let k = 0; k < 4; k++) { const v = judge(P, [g, w, h, k]); if (v.ok) right.push([g, w, h, k]); else why.add(v.why); }
    if (!right.length || right.length > 3 || right.some(a => a[0] || a[1]) || why.size < 6) continue;
    P.right = right[0]; P.n = right.length; P.first = [1, 1, 0, 0]; return P;
  }
}
export function loopCheck(P, a) {
  if (!Array.isArray(a) || a.length !== 4 || a.some((v, i) => !Number.isInteger(v) || v < 0 || v >= LOOP_SIZE[i])) return null;
  return judge(P, a);
}

// ---------------------------------------------------------------------------------------------------------------- lesson 5.3
// Run-down. Eight blocks of load, let go one at a time. Each step the plant can come down by FOLLOW MW and no more; what it is
// still giving too much lifts the grid's frequency, and past LIMIT it trips. Some blocks cool others and must outlast them, and
// the last machine, which steers the rest, goes last. An order is right when nothing cooks, nothing trips and it is steered
// to the end. Whole numbers throughout.
export const LOAD = 586, FOLLOW = 70, LIMIT = 190, BLOCKS = 'ABCDEFGH';
const HERTZ = q => 60 + q / LIMIT * .5;   // 60.5 at the limit
// what the grid does as `order` (block numbers, as far as it goes) is let go: [{ mw too much at once, hz }], one a step
export function runDown(P, order) { let over = 0; return order.map(i => { const q = over + P.mw[i]; over = Math.max(0, q - FOLLOW); return { q, hz: HERTZ(q), left: over }; }); }
function judgeOrder(P, order) {
  const gone = new Set(), steps = runDown(P, order);
  for (const [n, i] of order.entries()) {
    if (i === 7 && n < 7) return { ok: false, why: 'blind', at: n };
    const hot = P.cools[i].filter(k => !gone.has(k)); if (hot.length) return { ok: false, why: 'hot', at: n, block: hot[0] };
    if (steps[n].q > LIMIT) return { ok: false, why: 'high', at: n };
    gone.add(i);
  }
  return { ok: true };
}
export function rundownPuzzle(seed) {
  const r = rngOf(seed, 'rundown|v1');
  for (;;) {
    const mw = [150, 120, 90, 70, 56, 45, 35, 20].map(v => v + Math.round((r() - .5) * 16)); mw[0] += LOAD - mw.reduce((a, b) => a + b, 0);
    for (let i = 6; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [mw[i], mw[j]] = [mw[j], mw[i]]; }   // (the last machine keeps its 20 or so)
    const o = [0, 1, 2, 3, 4, 5, 6]; for (let i = 6; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
    const cools = Array.from({ length: 8 }, () => []); cools[o[2]] = [o[0]]; cools[o[5]] = [o[1], o[3]].sort((a, b) => a - b);
    const P = { mw, cools }; let all = 0, good = 0, right = null; const order = [];
    const go = (m, over, ok) => {
      if (order.length === 7) { all++; if (ok && over + mw[7] <= LIMIT) { good++; right ||= [...order, 7]; } return; }
      for (let i = 0; i < 7; i++) if (!(m >> i & 1) && cools[i].every(k => m >> k & 1)) { const q = over + mw[i]; order.push(i); go(m | 1 << i, Math.max(0, q - FOLLOW), ok && q <= LIMIT); order.pop(); }
    };
    go(0, 0, true); if (!good || good / all > .25) continue;
    P.right = right; P.share = good / all; return P;
  }
}
export function rundownCheck(P, a) {
  if (!Array.isArray(a) || a.length !== 8 || new Set(a).size !== 8 || a.some(v => !Number.isInteger(v) || v < 0 || v > 7)) return null;
  return judgeOrder(P, a);
}
