// How to solve each panel, as raw input (v22.12, docs/PANELS-DESIGN.md): used by panels.test.mjs on the modules and by
// dev-tools/panel-shots.mjs in the page. `keysFor` uses only what the pad sends a panel (the arrows, and Space for A);
// `tapsFor` only points on the 448 by 448 canvas. Both work from the puzzle alone, never from a panel's code.
// Load it after the '@port-meridian/shared' resolve hook (terminal.js needs it).
import { relayPuzzleSolution, relayCircuitComplete } from '../relay-puzzle.js';
import { loadCheck, SPLICE_N } from '../lessons.js';
import { addressSolve, ADDR_SITES, dotted, routeText, rangeText, serviceCheck } from '../systems.js';
import { SEQ_RIGHT, ACK_RIGHT } from '../underlay.js';
const { createKeyTerminal, opens } = await import('../terminal-key.js');
const { createRootTerminal } = await import('../terminal-root.js'), { createQueryTerminal } = await import('../terminal-query.js'), { JOINS, FILTERS, COLUMNS } = await import('../records.js');
const { termSuggest, termAccept, termRun } = await import('#kits/terminal');
const { createTerminal } = await import('../terminal-address.js'), { createRouteTerminal } = await import('../terminal-route.js'), { createServiceTerminal } = await import('../terminal-service.js');

const rep = (n, x) => Array(Math.max(0, n)).fill(x), lr = d => rep(Math.abs(d), d < 0 ? 'ArrowLeft' : 'ArrowRight'), ud = d => rep(Math.abs(d), d < 0 ? 'ArrowUp' : 'ArrowDown');
export function loadAnswer(P) {
  for (let v = 0; v < 3 ** P.loads.length; v++) { const a = P.loads.map((_, i) => Math.floor(v / 3 ** i) % 3); if (loadCheck(P, a)) return a; }
  return null;
}
// the relay's turns, tile by tile, stopping where the circuit first closes (the panel sends it then)
function relayTurns(P, seed, key) {
  const sol = relayPuzzleSolution(seed, key), rot = P.tiles.map(t => t.rotation), out = [];
  for (let i = 0; i < rot.length; i++) {
    if (P.tiles[i].kind === 'blank' || !Number.isInteger(sol[i])) continue;
    while (rot[i] !== sol[i]) { if (relayCircuitComplete(P, rot)) return out; rot[i] = (rot[i] + 1) & 3; out.push(i); }
  }
  return out;
}
// the loads to set, in order, stopping where the check first passes
function loadMoves(P) {
  const want = loadAnswer(P), a = P.start.slice(), out = [];
  for (let i = 0; i < want.length; i++) { a[i] = want[i]; out.push([i, want[i]]); if (loadCheck(P, a)) break; }
  return out;
}
// the terminal's picks: each step is an index into the suggestions, or 'run'
const TERM = { address: createTerminal, route: createRouteTerminal, service: createServiceTerminal, key: createKeyTerminal, root: createRootTerminal, query: createQueryTerminal };
// the rule a careful player makes: both collectors' subnet, ANNEX, the relay's port, as low in the list as still works
export const serviceAnswer = P => [5, 4, 3, 2, 1, 0].map(k => [2, 1, 1, k]).find(a => serviceCheck(P, a).ok);
function termPicks(id, P) {
  const T = TERM[id](P), out = [];
  const pick = tok => { const i = termSuggest(T).findIndex(s => s.tok === tok); out.push({ i, n: termSuggest(T).length }); termAccept(T, i); }, run = () => { out.push('run'); termRun(T); };
  if (id === 'route') for (const h of P.hops) { pick('follow'); pick(routeText(h.routes[h.right])); run(); }
  if (id === 'query') { pick('join'); pick(JOINS[P.right[0]]); run(); FILTERS.forEach((c, i) => { if (P.right[i + 1] < 0) return; pick('where'); pick(c); pick(COLUMNS[c][P.right[i + 1]]); run(); }); pick('file'); run(); }
  if (id === 'root') { pick('climb'); for (const j of P.right) pick(P.jobs[j].name); run(); }
  if (id === 'service') { const [s, d, p, k] = serviceAnswer(P); pick('rule'); pick(rangeText(P.src[s])); pick(rangeText(P.dst[d])); pick(String(P.ports[p])); run(); pick('move'); pick(String(k + 1)); run(); }
  // every word in turn, until one opens two; then the open one of them
  if (id === 'key') { let w = 0; for (; w < P.words.length; w++) { pick('scramble'); pick(P.words[w]); run(); if (opens(P, w).length > 1) break; } pick('login'); pick(P.rows[opens(P, w).find(i => P.rows[i].open)].name); pick(P.words[w]); run(); return out; }
  const A = id === 'address' && addressSolve(P);
  if (A) ADDR_SITES.forEach((k, i) => {
    pick('subnet'); pick(k); pick('/' + A[i * 3]); pick(dotted(P, A[i * 3 + 1])); run();
    pick('gateway'); pick(k); pick(dotted(P, A[i * 3 + 2])); run();
  });
  pick('commit'); run(); return out;
}
export function keysFor(id, P, seed, key) {
  if (id === 'relay') {
    const n = P.size; let x = 1, y = P.start[1]; const out = [];
    for (const i of relayTurns(P, seed, key)) { const tx = i % n, ty = Math.floor(i / n); out.push(...lr(tx - x), ...ud(ty - y), 'Space'); x = tx; y = ty; }
    return out;
  }
  if (id === 'continuity') return ['Space', ...lr(2), 'Space', ...lr(P.broken * 2 + 1 - 2), 'Space'];
  if (id === 'resistance' || id === 'load') { let L = 0, b = 0; const out = []; for (const [i, w] of loadMoves(P)) { out.push(...ud(i - L), ...lr(w - b), 'Space'); L = i; b = w; } return out; }
  if (id === 'induction') return [...P.answer.flatMap((t, i) => [...(i ? ud(1) : []), ...lr(t - P.start[i])]), ...ud(-3), 'Space'];
  if (id === 'short') return [...ud(P.answer), 'Space'];
  if (id === 'teach') { const out = []; for (let i = 0; i < 10; i++) { if (P.right.includes(i)) out.push('Space'); out.push('ArrowDown'); } return [...out, 'Space']; }
  if (id === 'seal') return [...P.right.flatMap((r, i) => [...lr((r - P.start[i] + 3) % 3), 'ArrowDown']), 'Space'];
  if (id === 'rundown') { let s = 0; const out = []; for (const t of P.right) { while (s > 3 && t < 4) { out.push('ArrowUp'); s -= 4; } while (s < 4 && t > 3) { out.push('ArrowDown'); s += 4; } while (s < t) { out.push('ArrowRight'); s++; } while (s > t) { out.push('ArrowLeft'); s--; } out.push('Space'); } return [...out, 'ArrowDown', 'Space']; }
  if (id === 'feedback') return [...P.first.flatMap((v, i) => [...Array(Math.abs(P.right[i] - v)).fill(P.right[i] > v ? 'ArrowRight' : 'ArrowLeft'), 'ArrowDown']), 'Space'];
  if (id === 'interlock') return [...P.start.flatMap((v, i) => [...(v !== P.right[i] ? ['Space'] : []), 'ArrowDown']), 'Space'];
  if (id === 'budget') return [...lr(P.right), ...ud(1), ...lr(P.rxColour), ...ud(1), 'Space'];
  if (id === 'splice' || id === 'far-splice') {
    const tray = Array.from({ length: SPLICE_N }, (_, k) => [...lr(P.far.indexOf(k) + 1), 'Space', ...lr(-P.off[k][0]), ...ud(-P.off[k][1]), 'Space']).flat();
    return id === 'splice' ? tray : [...tray, ...lr(P.nearTx), 'Space'];
  }
  if (id === 'handshake') return [...ud(P.port), 'Space', ...lr(SEQ_RIGHT), ...ud(1), ...lr(ACK_RIGHT), 'Space'];
  if (TERM[id]) return termPicks(id, P).flatMap(s => s === 'run' ? ['Space'] : [...ud(s.i), 'ArrowRight']);
  throw new Error('no play for ' + id);
}
export function tapsFor(id, P, seed, key) {
  if (id === 'relay') return relayTurns(P, seed, key).map(i => [(i % P.size + .5) * 448 / P.size, (Math.floor(i / P.size) + .5) * 448 / P.size]);
  if (id === 'continuity') return [[28, 150], [84, 150], [28 + P.broken * 56 + 28, 150]];
  if (id === 'resistance' || id === 'load') return loadMoves(P).map(([i, b]) => [190 + b * 90, 160 + i * 46]);
  if (id === 'induction') return [...P.answer.flatMap((t, i) => rep(Math.abs(t - P.start[i]), [t < P.start[i] ? 188 : 308, 168 + i * 86])), [224, 109]];
  if (id === 'handshake') return [[100, 112 + P.port * 26], [361, 414], ...rep(SEQ_RIGHT, [260, 345]), ...rep(4 - ACK_RIGHT, [320, 345]), [361, 414]];
  if (id === 'teach') return [...P.right.map(i => [120, 46 + i * 36]), [224, 420]];
  if (id === 'seal') return [...P.right.flatMap((r, i) => rep((r - P.start[i] + 3) % 3, [150, 56 + i * 61])), [224, 420]];
  if (id === 'rundown') return [...P.right.map(i => [64 + (i % 4) * 106, 230 + (i >> 2) * 104]), [224, 418]];
  if (id === 'feedback') return [...P.first.flatMap((v, i) => Array(Math.abs(P.right[i] - v)).fill([P.right[i] > v ? 420 : 152, 239 + i * 42])), [224, 416]];
  if (id === 'interlock') return [...P.start.flatMap((v, i) => v !== P.right[i] ? [[i < 3 ? 100 : 320, 304 + (i % 3) * 33]] : []), [224, 416]];
  if (id === 'short') return [[200, 128 + P.answer * 44], [361, 416]];
  if (id === 'budget') return [...rep(P.right, [400, 232]), ...rep(P.rxColour, [400, 344]), [224, 408]];
  if (id === 'splice' || id === 'far-splice') {
    const tray = Array.from({ length: SPLICE_N }, (_, k) => {
      const y = 56 + k * 36, [dx, dy] = P.off[k], side = d => d > 0 ? 350 : 420;   // the upper half of a view is −, the lower +
      return [...rep(P.far.indexOf(k) + 1, [308, y]), [373, 378], ...rep(Math.abs(dx), [82, side(dx)]), ...rep(Math.abs(dy), [228, side(dy)]), [373, 378]];
    }).flat();
    return id === 'splice' ? tray : [...tray, ...rep(P.nearTx, [224, 214]), [224, 403]];
  }
  if (TERM[id]) return termPicks(id, P).flatMap(s => {
    if (s === 'run') return [[413, 330]];
    let top = 0; const out = [];   // five suggestions show; MORE (the counter, bottom right) turns the page
    while (s.i >= top + 5) { out.push([424, 430]); top = Math.min(top + 5, s.n - 5); }
    return [...out, [100, 362 + (s.i - top) * 17]];
  });
  throw new Error('no play for ' + id);
}
