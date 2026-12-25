// Lesson 6.3's puzzle, Teach (v24.12, docs/RECORDS-DESIGN.md): ten nights from Gilbert's notebook, and room for four of them in
// the small machine. A night is how warm it was (c, 0 to 8), how many were at home (h, 0 to 8) and what the district drew (y,
// tenths of a megawatt). The machine learns the plainest rule there is, so much for the warmth and so much for the people, and
// is then tried on nights it hasn't seen. Six of the ten are nearly the same night, and the gauge lied on one. Pure and seeded.
import { rngOf } from './underlay.js';

export const NIGHTS = 10, ROOM = 4, TOL = 3;   // TOL: how far out it may be on a night it hasn't seen
export const warmth = c => 12 + c * 2, home = h => 10 + h * 10, megawatts = y => (y / 10).toFixed(1);
// the rule [start, per step of warmth, per step of people] that is least wrong about these nights
export function learn(nights) {
  const A = [[1e-3, 0, 0], [0, 1e-3, 0], [0, 0, 1e-3]], b = [0, 0, 0];
  for (const t of nights) { const x = [1, t.c, t.h]; for (let i = 0; i < 3; i++) { b[i] += x[i] * t.y; for (let j = 0; j < 3; j++) A[i][j] += x[i] * x[j]; } }
  for (let i = 0; i < 3; i++) {
    const p = A[i][i]; for (let j = 0; j < 3; j++) A[i][j] /= p; b[i] /= p;
    for (let k = 0; k < 3; k++) if (k !== i) { const f = A[k][i]; for (let j = 0; j < 3; j++) A[k][j] -= f * A[i][j]; b[k] -= f * b[i]; }
  }
  return b;
}
export const says = (rule, t) => Math.max(0, Math.round(rule[0] + rule[1] * t.c + rule[2] * t.h));
const off = (rule, t) => Math.abs(says(rule, t) - t.y);
const worst = (rule, L) => L.reduce((w, t) => !w || off(rule, t) > off(rule, w) ? t : w, null);
export function* fours() { for (let a = 0; a < NIGHTS; a++) for (let b = a + 1; b < NIGHTS; b++) for (let c = b + 1; c < NIGHTS; c++) for (let d = c + 1; d < NIGHTS; d++) yield [a, b, c, d]; }

const made = new Map();
export function teachPuzzle(seed) {
  if (made.has(seed)) return made.get(seed);
  for (let k = 0; ; k++) {
    const r = rngOf(seed, 'teach|v1|' + k), int = n => Math.floor(r() * n), w = [3 + int(3), 2 + int(3)], base = 8 + int(8);
    const night = (c, h) => ({ c, h, y: base + w[0] * c + w[1] * h + int(3) - 1 }), pool = [], at = (c, h) => pool.some(t => t.c === c && t.h === h);
    for (let i = 0; i < 6; i++) { const c = int(3); pool.push(night(c, c)); }   // the same mild night, over and over
    while (pool.length < NIGHTS) { const c = int(9), h = int(9); if (c + h > 4 && !at(c, h)) pool.push(night(c, h)); }
    const lied = pool[6 + int(4)]; lied.y += lied.y > 40 ? -25 : 25;
    const unseen = []; for (let c = 0; c < 9; c += 2) for (let h = 0; h < 9; h += 2) if (!at(c, h)) unseen.push(night(c, h));
    for (let i = NIGHTS - 1; i > 0; i--) { const j = int(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const P = { nights: pool, unseen, liar: pool.indexOf(lied) }, right = [...fours()].filter(a => teachCheck(P, a).ok);
    // some choice is right, most aren't, and none that believes the gauge
    if (right.length < 6 || right.length > 52 || right.some(a => a.includes(P.liar))) continue;
    P.right = right[0]; if (made.size > 8) made.clear(); made.set(seed, P); return P;
  }
}
// why: 'self' it can't even agree with its own four; 'else' it can, and is wrong about a night it hasn't seen (`at`, and what it said)
export function teachCheck(P, a) {
  if (!Array.isArray(a) || a.length !== ROOM || !a.every((v, i) => Number.isInteger(v) && v >= 0 && v < NIGHTS && (!i || v > a[i - 1]))) return null;
  const own = a.map(i => P.nights[i]), rule = learn(own), at = worst(rule, P.unseen), near = P.unseen.map(t => off(rule, t) <= TOL);
  return { ok: near.every(Boolean), why: off(rule, worst(rule, own)) > 2 ? 'self' : 'else', at, said: says(rule, at), near };
}
