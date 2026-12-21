// Port Meridian — the terminal (v22.8, docs/SYSTEMS-DESIGN.md): chapter 3's console screen.
//
// One command line. Every token can be picked from a short list (the arrows or the pad's D-pad, then accept), and on a
// keyboard it can be typed, completed from the same lists. This file is the logic only (no drawing, no DOM), so the
// tests can drive it: game.js draws `T` and sends the answer `termRun` hands back. Only the sim checks an answer.
import { ADDR_SITES, ADDR_PREFIXES, subnetSize, usableOf, dotted, maskOf } from '@port-meridian/shared/systems';

export const TERM_PROMPT = 'exch#';
export const TERM_OUT_MAX = 60;
export const SITE_LABEL = { harold: 'HAROLD\'S PLACE', exchange: 'THE EXCHANGE', farcell: 'THE FAR CELL', link: 'THE LINK' };

// a fresh terminal for lesson 3.1's puzzle `P` (systems.js addressPuzzle); `names` may rename a site for display
export function createTerminal(P, names = {}) {
  const T = { P, line: '', sel: 0, out: [], plan: {}, names: { ...SITE_LABEL, ...names } };
  for (const k of ADDR_SITES) T.plan[k] = { p: -1, start: -1, gw: -1 };
  say(T, `SOCIETY BLOCK ${dotted(P, 0)}/24 · TYPE OR PICK A COMMAND · help`);
  return T;
}
function say(T, ...lines) { for (const l of lines) T.out.push(l); if (T.out.length > TERM_OUT_MAX) T.out.splice(0, T.out.length - TERM_OUT_MAX); }

const COMMANDS = [
  ['subnet', 'give a site a subnet'], ['gateway', 'set a site\'s gateway'], ['show', 'the plan or the needs'],
  ['commit', 'send the plan to the rack'], ['help', 'what each command does'], ['clear', 'clear the screen'], ['exit', 'close the terminal']
];
// the tokens typed so far (all complete) and the partial one being typed
export function termTokens(line) {
  const parts = line.replace(/^\s+/, '').split(/\s+/);
  const part = parts.pop() || '';
  return { done: parts.map(t => t.toLowerCase()), part };
}
const fmtRange = (P, s, n) => `.${s}–.${s + n - 1}`;
const overlaps = (s0, n0, s1, n1) => s0 < s1 + n1 && s1 < s0 + n0;
// what may come next: [{ tok, note }], filtered by the partial token
export function termSuggest(T) {
  const { done, part } = termTokens(T.line), P = T.P, c = done[0];
  let L = [];
  if (!done.length) L = COMMANDS.map(([tok, note]) => ({ tok, note }));
  else if (c === 'show' && done.length === 1) L = [{ tok: 'plan', note: 'every site\'s subnet and gateway' }, { tok: 'needs', note: 'hosts per site, the city\'s range' }];
  else if ((c === 'subnet' || c === 'gateway') && done.length === 1) L = ADDR_SITES.map(k => ({ tok: k, note: `${T.names[k]} · ${P.hosts[k]} HOSTS` }));
  else if (c === 'subnet' && done.length === 2 && ADDR_SITES.includes(done[1])) L = ADDR_PREFIXES.map(p => ({ tok: `/${p}`, note: `${subnetSize(p)} addresses · ${usableOf(p)} usable` }));
  else if (c === 'subnet' && done.length === 3 && ADDR_SITES.includes(done[1]) && prefixOf(done[2])) {
    const p = prefixOf(done[2]), n = subnetSize(p);
    for (let s = 0; s + n <= 256; s += n) {
      const city = overlaps(s, n, P.reserved.start, subnetSize(P.reserved.prefix));
      const who = ADDR_SITES.find(k => k !== done[1] && T.plan[k].p > 0 && overlaps(s, n, T.plan[k].start, subnetSize(T.plan[k].p)));
      L.push({ tok: dotted(P, s), note: `${fmtRange(P, s, n)}${city ? ' · CITY RANGE' : who ? ` · ${who.toUpperCase()}` : ''}` });
    }
  } else if (c === 'gateway' && done.length === 2 && ADDR_SITES.includes(done[1])) {
    const q = T.plan[done[1]];
    if (q.p > 0) for (let o = q.start + 1; o < q.start + subnetSize(q.p) - 1; o++) L.push({ tok: dotted(P, o), note: '' });
  }
  const pl = part.toLowerCase();
  return pl ? L.filter(s => s.tok.toLowerCase().startsWith(pl)) : L;
}
function prefixOf(t) { const m = /^\/?(\d{1,2})$/.exec(t || ''); const p = m ? +m[1] : 0; return ADDR_PREFIXES.includes(p) ? p : 0; }
// an address token: the dotted form in the block, or a bare offset (0 to 255)
function offsetOf(P, t) {
  if (/^\d{1,3}$/.test(t)) { const v = +t; return v <= 255 ? v : -1; }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(t || '');
  if (!m || +m[1] !== P.block[0] || +m[2] !== P.block[1] || +m[3] !== P.block[2] || +m[4] > 255) return -1;
  return +m[4];
}
// is the line a whole command (Enter runs it rather than taking a suggestion)?
export function termComplete(T) {
  const { done, part } = termTokens(T.line), t = part ? [...done, part.toLowerCase()] : done, c = t[0];
  if (['commit', 'help', 'clear', 'exit'].includes(c)) return t.length === 1;
  if (c === 'show') return t.length === 2 && (t[1] === 'plan' || t[1] === 'needs');
  if (c === 'subnet') return (t.length === 4) || (t.length === 3 && /\//.test(t[2]) && t[2].split('/')[0] !== '');
  if (c === 'gateway') return t.length === 3;
  return false;
}
export function termAccept(T, i = T.sel) {
  const L = termSuggest(T); if (!L.length) return false;
  const s = L[Math.max(0, Math.min(L.length - 1, i))], { done } = termTokens(T.line);
  T.line = [...done, s.tok].join(' ') + ' '; T.sel = 0;
  return true;
}
export function termBack(T) {   // a whole token back (the pad, the touch button)
  const { done, part } = termTokens(T.line);
  if (part) done.push(part.toLowerCase());
  done.pop(); T.line = done.length ? done.join(' ') + ' ' : ''; T.sel = 0;
}
export function termType(T, ch) { if (T.line.length < 64 && /^[ -~]$/.test(ch)) { T.line += ch; T.sel = 0; } }
export function termErase(T) { T.line = T.line.slice(0, -1); T.sel = 0; }
// the answer the sim checks: [prefix, start, gateway] per site in ADDR_SITES order, -1 where unset
export function termAnswer(T) { return ADDR_SITES.flatMap(k => [T.plan[k].p, T.plan[k].start, T.plan[k].gw]); }
export function planLine(T, k) {
  const q = T.plan[k], P = T.P;
  if (q.p < 0) return `${k.padEnd(9)}${String(P.hosts[k]).padStart(4)} hosts · no subnet`;
  return `${k.padEnd(9)}${String(P.hosts[k]).padStart(4)} hosts · ${dotted(P, q.start)}/${q.p} · ${usableOf(q.p)} usable · gw ${q.gw >= 0 ? '.' + q.gw : '—'}`;
}
// Run the line. Returns { send: answer } for commit, { exit: true }, or null; prints what happened.
export function termRun(T) {
  const { done, part } = termTokens(T.line), t = part ? [...done, part.toLowerCase()] : done, P = T.P;
  if (!t.length) return null;
  say(T, `${TERM_PROMPT} ${t.join(' ')}`); T.line = ''; T.sel = 0;
  const c = t[0], site = t[1];
  if (c === 'help') { say(T, 'subnet SITE /PREFIX NETWORK · e.g. subnet link /30 ' + dotted(P, 0), 'gateway SITE ADDRESS · a site\'s way out', 'show plan · show needs · commit · clear · exit'); return null; }
  if (c === 'clear') { T.out.length = 0; return null; }
  if (c === 'exit') return { exit: true };
  if (c === 'show' && t[1] === 'needs') {
    say(T, ...ADDR_SITES.map(k => `${k.padEnd(9)}${String(P.hosts[k]).padStart(4)} hosts`), `city     ${dotted(P, P.reserved.start)}/${P.reserved.prefix} · in use, keep off`);
    return null;
  }
  if (c === 'show' && t[1] === 'plan') { say(T, ...ADDR_SITES.map(k => planLine(T, k))); return null; }
  if (c === 'commit') {
    const miss = ADDR_SITES.find(k => T.plan[k].p < 0 || T.plan[k].gw < 0);
    if (miss) { say(T, `% ${miss}: ${T.plan[miss].p < 0 ? 'no subnet' : 'no gateway'} yet`); return null; }
    say(T, 'committing…'); return { send: termAnswer(T) };
  }
  if ((c === 'subnet' || c === 'gateway') && !ADDR_SITES.includes(site)) { say(T, `% no site "${site || ''}" · ${ADDR_SITES.join(', ')}`); return null; }
  if (c === 'subnet') {
    let pt = t[2], nt = t[3];
    if (t.length === 3 && /\//.test(pt)) { const [a, b] = pt.split('/'); nt = a; pt = b; }   // subnet harold 10.x.y.128/25
    const p = prefixOf(pt), s = offsetOf(P, nt || '');
    if (!p) { say(T, `% prefix /24 to /30`); return null; }
    if (s < 0) { say(T, `% network must be in ${dotted(P, 0)}/24`); return null; }
    const n = subnetSize(p);
    if (s % n || s + n > 256) { say(T, `% a /${p} starts on a multiple of ${n}: ${dotted(P, s - (s % n))}`); return null; }
    T.plan[site] = { p, start: s, gw: -1 };
    const city = overlaps(s, n, P.reserved.start, subnetSize(P.reserved.prefix));
    const who = ADDR_SITES.find(k => k !== site && T.plan[k].p > 0 && overlaps(s, n, T.plan[k].start, subnetSize(T.plan[k].p)));
    say(T, `${site} ${dotted(P, s)}/${p} · mask ${maskOf(p)} · ${usableOf(p)} usable for ${P.hosts[site]}${usableOf(p) < P.hosts[site] ? ' · TOO SMALL' : ''}${city ? ' · OVER THE CITY RANGE' : ''}${who ? ` · OVERLAPS ${who.toUpperCase()}` : ''}`);
    return null;
  }
  if (c === 'gateway') {
    const q = T.plan[site], o = offsetOf(P, t[2] || '');
    if (q.p < 0) { say(T, `% ${site} has no subnet yet`); return null; }
    if (o < q.start || o >= q.start + subnetSize(q.p)) { say(T, `% ${dotted(P, o < 0 ? 0 : o)} isn't in ${site}'s subnet`); return null; }
    if (o === q.start || o === q.start + subnetSize(q.p) - 1) { say(T, `% ${dotted(P, o)} is the subnet's ${o === q.start ? 'own name' : 'broadcast'}, not usable`); return null; }
    q.gw = o; say(T, `${site} gateway ${dotted(P, o)}`);
    return null;
  }
  say(T, `% unknown command "${c}" · help`);
  return null;
}
