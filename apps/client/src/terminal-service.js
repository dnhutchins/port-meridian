// Lesson 3.3, Service, at the terminal (v22.16, docs/SYSTEMS-DESIGN.md): one rule for the corporation's firewall. The
// rule is made from the lists servicePuzzle gives (source, destination, port), then moved to its place among theirs.
import { ipText, rangeText, serviceList, SERVICES } from '@port-meridian/shared/systems';
import { createTerm, say } from './terminal.js';

// `rule` is [source, destination, port] as places in the lists, or null; `place` is where it stands, from 0
export function createServiceTerminal(P) {
  const T = createTerm(SERVICE, P, { rule: null, place: P.rules.length, prompt: 'fw#' });
  say(T, 'FIREWALL · SWITCHING CENTRE · help', 'Copy what goes to ANNEX\'s telemetry relay, and nothing else.');
  return T;
}
export const serviceAnswer = T => T.rule ? [...T.rule, T.place] : null;
export const serviceName = (P, dst, port) => { const s = P.services.find(([, a, p]) => a === dst && p === port); return s ? SERVICES[s[0]] : ''; };
const portText = p => p ? String(p) : 'any';
export const ruleText = R => `${R.act.padEnd(6)}${rangeText(R.src).padEnd(19)}${rangeText(R.dst).padEnd(17)}${portText(R.port)}`;
const SRC_NOTE = ['everyone', 'the whole floor, 512 addresses'], DST_NOTE = ['everywhere', 'ANNEX', 'the time server', 'the web server'];
const srcNote = (P, i) => SRC_NOTE[i] || (P.src[i].p < 32 ? `${2 ** (32 - P.src[i].p)} addresses side by side` : 'one machine');
const portNote = (P, p) => { const s = P.services.find(q => q[2] === p); return s ? SERVICES[s[0]] : 'every service'; };
const show = {
  services: (T, P) => say(T, ...P.services.map(([k, a, p]) => `${SERVICES[k].padEnd(17)}${ipText(a).padEnd(17)}port ${p}${a === P.annex ? '  ANNEX' : ''}`)),
  traffic: (T, P) => say(T, ...P.flows.map(f => `${ipText(f.src).padEnd(16)}to ${ipText(f.dst).padEnd(16)}port ${f.port}`))
};
export const SERVICE = {
  commands: [['rule', 'make your rule: from, to, port'], ['move', 'its place in the list'], ['show', 'the services or the traffic'], ['commit', 'put it in the list']],
  help: () => ['rule FROM TO PORT · copies what fits and lets it through', 'move PLACE · 1 is read first', 'show services · show traffic · commit · clear · exit'],
  suggest(T, done) {
    const P = T.P, n = done.length;
    if (done[0] === 'show') return n === 1 ? [{ tok: 'services', note: 'what listens where' }, { tok: 'traffic', note: 'who sent what, this last minute' }] : [];
    if (done[0] === 'move') return n === 1 ? Array.from({ length: P.rules.length + 1 }, (_, i) => ({ tok: String(i + 1), note: i < P.rules.length ? `above "${P.rules[i].act} ${rangeText(P.rules[i].dst)}"` : 'read last' })) : [];
    if (done[0] !== 'rule') return [];
    if (n === 1) return P.src.map((r, i) => ({ tok: rangeText(r), note: srcNote(P, i) }));
    if (n === 2) return P.dst.map((r, i) => ({ tok: rangeText(r), note: DST_NOTE[i] }));
    return n === 3 ? P.ports.map(p => ({ tok: portText(p), note: portNote(P, p) })) : [];
  },
  complete: (T, t) => t[0] === 'commit' ? t.length === 1 : t[0] === 'show' || t[0] === 'move' ? t.length === 2 : t[0] === 'rule' && t.length === 4,
  run(T, t) {
    const P = T.P, c = t[0];
    if (c === 'show') { if (Object.hasOwn(show, t[1] || '')) show[t[1]](T, P); else say(T, '% show services, or show traffic'); return null; }
    if (c === 'commit') {
      if (!T.rule) { say(T, '% no rule yet · rule FROM TO PORT'); return null; }
      say(T, 'writing the list…'); return { send: serviceAnswer(T) };
    }
    if (c === 'move') {
      const k = Number(t[1]);
      if (!T.rule) say(T, '% no rule to move yet · rule FROM TO PORT');
      else if (!Number.isInteger(k) || k < 1 || k > P.rules.length + 1) say(T, `% a place from 1 to ${P.rules.length + 1}`);
      else { T.place = k - 1; report(T); }
      return null;
    }
    const at = [P.src.findIndex(r => rangeText(r) === t[1]), P.dst.findIndex(r => rangeText(r) === t[2]), P.ports.findIndex(p => portText(p) === t[3])], bad = at.indexOf(-1);
    if (bad >= 0) { say(T, t[bad + 1] ? `% "${t[bad + 1]}" isn't one of the ${['sources', 'destinations', 'ports'][bad]} seen here` : '% rule FROM TO PORT'); return null; }
    T.rule = at; report(T); return null;
  }
};
// what the rule catches where it stands: the numbers, not whether they are the right ones
function report(T) {
  const { rules, mine, hits } = serviceList(T.P, serviceAnswer(T)), n = hits.filter(h => rules[h] === mine).length;
  say(T, `your rule is number ${T.place + 1} · it catches ${n} of ${T.P.flows.length} flows`);
}
