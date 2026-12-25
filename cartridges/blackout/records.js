// Port Meridian — chapter 6, Records & Proof (v24.10, docs/RECORDS-DESIGN.md): its puzzles, pure.
//
// Lesson 6.1, Query. Two lists: the municipal crew's roll (people, no doors) and the door log of one week at City Hall
// (badges, no people). You join them on a column, keep only what is known to be true, and one person must be left. Three
// columns hold the same kind of number, and only one of them is the badge the log means.
import { rngOf } from './underlay.js';

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], DOORS = ['front', 'orders', 'taxes', 'court', 'archive'], DEPOTS = ['north', 'harbor', 'east', 'yard'], STATUS = ['working', 'retired', 'cut'];
export const JOINS = ['badge', 'locker', 'truck'], ORDERS = 1, CUT = 2;
export const COLUMNS = { day: DAYS, door: DOORS, depot: DEPOTS, status: STATUS }, FILTERS = Object.keys(COLUMNS);   // (an answer: [join, then one for each filter], -1 where there is none)
const NAMES = ['ALDER', 'BRANDT', 'CORLISS', 'DUFFY', 'EKLUND', 'FARROW', 'GANNON', 'HOLLIS', 'IVES', 'JARVIS', 'KEMP', 'LOWRY', 'MERCER', 'NAGLE', 'OAKES', 'PRUITT', 'QUILL', 'ROURKE', 'SAYER', 'TULLY', 'UPTON', 'VANCE', 'WICK', 'YOUNT'];
const ROLL_N = 48, LOG_N = 220;
export function queryPuzzle(seed) {
  const r = rngOf(seed, 'query|v1'), int = n => Math.floor(r() * n), other = (n, k) => (k + 1 + int(n - 1)) % n;
  const shuffled = a => { for (let i = a.length - 1; i > 0; i--) { const j = int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }, hundred = () => shuffled(Array.from({ length: 100 }, (_, i) => 100 + i));
  const badge = hundred(), locker = hundred(), truck = hundred(), who = shuffled(NAMES.flatMap((n, i) => [`${'ADGKR'[i % 5]}. ${n}`, `${'JLMPS'[i % 5]}. ${n}`]));
  const roll = Array.from({ length: ROLL_N }, (_, i) => ({ name: who[i], badge: badge[i], locker: locker[i], truck: truck[i], depot: int(4), status: int(3) }));
  const me = int(ROLL_N), M = roll[me], surge = int(7), day = (surge + 6) % 7; M.name = 'T. ASHDOWN'; M.status = CUT;
  const crew = new Map(roll.map(p => [p.badge, p])), clash = l => { const p = crew.get(l.badge); return p && p !== M && p.depot === M.depot && l.day === day && l.door === ORDERS; };
  const log = Array.from({ length: LOG_N }, () => ({ badge: 100 + int(100), day: int(7), door: int(5), hour: 7 + int(14) }));
  // every fact is needed: without any one of the three, somebody else is left as well
  const find = ok => { const L = roll.filter(p => p !== M && ok(p)); return L[int(L.length)]; };
  let near = find(p => p.depot === M.depot), far = find(p => p.depot !== M.depot);
  if (!near) { near = roll[(me + 1) % ROLL_N]; near.depot = M.depot; } if (!far) { far = roll[(me + 2) % ROLL_N]; far.depot = (M.depot + 1) % 4; }
  log.push({ badge: M.badge, day, door: ORDERS, hour: 19 }, { badge: near.badge, day: other(7, day), door: ORDERS, hour: 10 }, { badge: near.badge, day, door: other(5, ORDERS), hour: 11 }, { badge: far.badge, day, door: ORDERS, hour: 15 });
  return { roll, log: log.filter(l => !clash(l)).sort((a, b) => a.day - b.day || a.hour - b.hour || a.badge - b.badge), me, surge, right: [0, day, ORDERS, M.depot, -1] };
}
const keeps = (q, row) => FILTERS.every((c, i) => q[i + 1] < 0 || row[c] === undefined || row[c] === q[i + 1]);
// what a query gives: the rows, and how many people are in them. Not joined, it is one list (`view`), with its own filters
export function queryRun(P, q, view = 'roll') {
  if (q[0] < 0) { const rows = P[view].filter(x => keeps(q, x)); return { rows, people: view === 'roll' ? rows.length : null }; }
  const col = JOINS[q[0]], by = new Map(P.roll.map(p => [p[col], p])), rows = [];
  for (const l of P.log) { const p = by.get(l.badge); if (p) { const row = { ...p, day: l.day, door: l.door, hour: l.hour, p }; if (keeps(q, row)) rows.push(row); } }
  return { rows, people: new Set(rows.map(x => x.p)).size };
}
export function queryCheck(P, a) {
  if (!Array.isArray(a) || a.length !== 5 || !a.every((v, i) => Number.isInteger(v) && v >= -1 && v < (i ? COLUMNS[FILTERS[i - 1]] : JOINS).length)) return null;
  if (a[0] < 0) return { ok: false, why: 'apart' };
  if (a[0] > 0) return { ok: false, why: 'column', col: JOINS[a[0]] };
  const R = queryRun(P, a), M = P.roll[P.me];
  if (!R.people) return { ok: false, why: 'none' };
  if (R.people > 1) return { ok: false, why: 'many', n: R.people };
  return R.rows.some(x => x.p === M && x.day === P.right[1] && x.door === ORDERS) ? { ok: true } : { ok: false, why: 'other' };
}

// Lesson 6.2, Seal (v24.11). The order has six clauses, and each is sealed together with the seal before it, so one change breaks
// that seal and every one after it. The archive keeps three drafts of each clause. Three are always changed (how much it may
// draw, how far it may reach, who stands by it) and on half the seeds one of the others. You put back what was signed, from the first break on.
export const CLAUSES = ['WHAT IT IS', 'WHERE', 'HOW MUCH', 'HOW FAR', 'WHO IS THERE', 'WHO MAY STOP IT'];
const DRAFTS = [   // (of each clause: as signed, as filed, and one that was neither)
  ['A machine, ANNEX, to learn the load of a city.', 'A machine, ANNEX, to carry the load of a region.', 'A study of such a machine. Nothing is to be built.'],
  ['In open country, clear of the town.', 'In open country, on no map.', 'In the yard of the east depot.'],
  ['It may draw 5.86 megawatts.', 'It may draw 586 megawatts.', 'It may draw 58.6 megawatts.'],
  ['It may reach one district.', 'It may reach every district.', 'It may reach one street.'],
  ['One person stands by it at all times.', 'No person need stand by it.', 'One person looks in once a week.'],
  ['Anyone on the city\'s lines may shut it off.', 'Load Management alone may shut it off.', 'It may shut itself off.']
];
export const SIGNED = 0, FILED = 1;
// a clause's seal: a number worked out from its words and the seal before it
export function sealOf(before, text) { let h = 2166136261; for (const c of before + '|' + text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 13; return (h >>> 0).toString(16).padStart(8, '0').slice(0, 6); }
export function sealPuzzle(seed) {
  for (let k = 0; ; k++) {
    const r = rngOf(seed, 'seal|v1|' + k), int = n => Math.floor(r() * n), docket = String(1000 + int(9000));
    const changed = new Set([2, 3, 4]), rest = [0, 1, 5]; for (let n = int(2); n > 0; n--) changed.add(rest.splice(int(rest.length), 1)[0]);
    const which = DRAFTS.map(() => { const o = [0, 1, 2]; for (let i = 2; i > 0; i--) { const j = int(i + 1); [o[i], o[j]] = [o[j], o[i]]; } return o; });   // (what each draft on the page is)
    const drafts = which.map((o, i) => o.map(d => DRAFTS[i][d])), right = which.map(o => o.indexOf(SIGNED)), start = which.map((o, i) => o.indexOf(changed.has(i) ? FILED : SIGNED));
    const P = { docket, drafts, right, start, paper: [] }; P.paper = sealRun(P, right);
    // on this order no other draft may give the same seal as the one that was signed, whatever stands before it
    let clash = false; for (let i = 0, was = docket; i < 6; was = P.paper[i++]) if (new Set(drafts[i].map(t => sealOf(was, t))).size < 3) clash = true;
    if (!clash) return P;
  }
}
// the six seals of a set of drafts, one after another
export function sealRun(P, a) { const out = []; let was = P.docket; for (let i = 0; i < 6; i++) out.push(was = sealOf(was, P.drafts[i][a[i]])); return out; }
export const firstBreak = (P, a) => sealRun(P, a).findIndex((s, i) => s !== P.paper[i]);   // -1 when the chain is whole
export function sealCheck(P, a) {
  if (!Array.isArray(a) || a.length !== 6 || !a.every(v => Number.isInteger(v) && v >= 0 && v < 3)) return null;
  const at = firstBreak(P, a); if (at < 0) return { ok: true };
  return { ok: false, why: a.every((v, i) => v === P.start[i]) ? 'filed' : 'broken', at };
}
