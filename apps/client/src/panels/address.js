// Lesson 3.1, Address (v22.8): the exchange's terminal. The logic (tokens, suggestions, commands) is terminal.js; this is
// its screen and its input: the block's 256 addresses as four rows of 64, the plan, the output, the line, the suggestions.
// Actions: ['sel', ±1], ['take', i?] (a suggestion), ['back'] (a token), ['enter'] (take, or run a whole command).
import { addressPuzzle, ADDR_SITES, subnetSize, dotted } from '@port-meridian/shared/systems';
import { nextCity, titleCase } from '@port-meridian/shared/lessons';
import { createTerminal, termSuggest, termAccept, termBack, termType, termErase, termRun, termComplete, termTokens, TERM_PROMPT } from '../terminal.js';
import { hit } from './common.js';

const TERM_UI = { barX: 40, barY: 30, cell: 6, rowH: 13, tabY: 100, outY: 196, outN: 7, lineY: 330, sugY: 362, sugH: 17, sugN: 5,
  back: { x: 336, y: 318, w: 44, h: 24 }, run: { x: 386, y: 318, w: 54, h: 24 }, more: { x: 380, y: 420, w: 62, h: 20 } };
const TERM_COL = { harold: '#ffb23e', exchange: '#19f3ff', farcell: '#c58cff', link: '#ff2bd6' };
function termWrap(s, n = 60) {   // by words; a word longer than the line is cut
  const o = []; let l = '';
  for (const w of s.split(' ')) {
    if (l && (l + ' ' + w).length > n) { o.push(l); l = ''; }
    l = l ? l + ' ' + w : w;
    while (l.length > n) { o.push(l.slice(0, n)); l = l.slice(n); }
  }
  o.push(l); return o;
}
export default {
  id: 'address', title: 'TELEPHONE EXCHANGE · TERMINAL',
  hint: 'Give each site a subnet that holds its hosts (two addresses in every subnet aren\'t usable), starting on a multiple of its own size, clear of the city\'s range and of each other; the link is a /30. Each gateway is its subnet\'s first usable address. Type, or pick (↑ ↓, then → or Tab); Enter runs. commit when done.',
  hold: 2200,
  open(m) { const puzzle = addressPuzzle(m.seed), N = nextCity(); return { puzzle, term: createTerminal(puzzle, N && N.name ? { farcell: `${titleCase(N.name).toUpperCase()} CELL` } : {}) }; },
  act(C, [kind, i], ctx) {
    const T = C.term, L = termSuggest(T);
    if (kind === 'sel') { if (L.length) T.sel = (T.sel + i + L.length) % L.length; }
    else if (kind === 'take') { if (termAccept(T, i ?? T.sel)) ctx.sfx.blip(); }
    else if (kind === 'back') termBack(T);
    else if (kind === 'enter') {
      const { part } = termTokens(T.line), exact = L.some(s => s.tok.toLowerCase() === part.toLowerCase());
      if (L.length && (!termComplete(T) || (part && !exact))) { termAccept(T); ctx.sfx.blip(); return; }
      const r = termRun(T);
      if (r && r.exit) ctx.close();
      else if (r && r.send) { C.fault = null; ctx.sfx.blip(); ctx.send(r.send); }
      else ctx.sfx.beep(false);
    }
  },
  key(C, code, ctx) {   // the pad's route (D-pad, A): ↑ ↓ pick, → take, ← a token back, A: take or run
    if (code === 'ArrowUp' || code === 'ArrowDown') this.act(C, ['sel', code === 'ArrowUp' ? -1 : 1], ctx);
    else if (code === 'ArrowRight') this.act(C, ['take'], ctx); else if (code === 'ArrowLeft') this.act(C, ['back'], ctx);
    else if (code === 'Space' || code === 'Enter') this.act(C, ['enter'], ctx);
  },
  type(C, e, ctx) {   // a keyboard types into the line, before the game's keys
    const k = e.key;
    if (k === 'ArrowUp' || k === 'ArrowDown') this.act(C, ['sel', k === 'ArrowUp' ? -1 : 1], ctx);
    else if (k === 'Tab' || k === 'ArrowRight') this.act(C, ['take'], ctx);
    else if (k === 'Enter') this.act(C, ['enter'], ctx);
    else if (k === 'Backspace') termErase(C.term);
    else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) termType(C.term, k);
  },
  tap(C, x, y, ctx) {   // a suggestion row takes it; ⌫ and RUN
    const U = TERM_UI;
    if (hit(U.run, x, y)) { this.act(C, ['enter'], ctx); return; }
    if (hit(U.back, x, y)) { this.act(C, ['back'], ctx); return; }
    const n = termSuggest(C.term).length, top = C.term._top || 0;
    if (n > U.sugN && hit(U.more, x, y)) { C.term.sel = top >= n - U.sugN ? 0 : Math.min(top + U.sugN, n - U.sugN) + 2; ctx.sfx.blip(); return; }   // (v22.12) ▼ the next page: touch had no way past the fifth row
    const k = Math.floor((y - U.sugY + U.sugH / 2) / U.sugH);
    if (y > U.sugY - U.sugH / 2 && k >= 0 && k < U.sugN) this.act(C, ['take', top + k], ctx);
  },
  result(C, m) { C.term.out.push(m.ok ? 'COMMITTED · every site answers its gateway' : `% ${C.fault}`); },
  feed: (C, ctx) => C.done ? 'NETWORK UP · FOUR SUBNETS, FOUR GATEWAYS' : ctx.pad() ? 'D-PAD PICKS · A TAKES OR RUNS · ◀ BACK' : 'TYPE OR PICK · ↑ ↓ · TAB TAKES · ENTER RUNS',
  draw
};
function draw(g, cv, C) {
  const T = C.term, P = T.P, U = TERM_UI, G = '#39ff9c', D = '#1f7a52';
  g.font = '12px ui-monospace, monospace'; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillStyle = G; g.fillText(`BLOCK ${dotted(P, 0)}/24`, 10, 12);
  g.fillStyle = '#7f8db8'; g.textAlign = 'right'; g.fillText(`CITY ${dotted(P, P.reserved.start)}/${P.reserved.prefix} · IN USE`, 438, 12); g.textAlign = 'left';
  const owner = new Array(256).fill(null), clash = new Array(256).fill(false), rs = P.reserved.start, rn = subnetSize(P.reserved.prefix);
  for (let o = rs; o < rs + rn; o++) owner[o] = 'city';
  for (const k of ADDR_SITES) { const q = T.plan[k]; if (q.p < 0) continue; for (let o = q.start; o < q.start + subnetSize(q.p); o++) { if (owner[o]) clash[o] = true; owner[o] = k; } }
  for (let r = 0; r < 4; r++) {
    const y = U.barY + r * U.rowH; g.fillStyle = D; g.fillText(`.${r * 64}`, 6, y + 5);
    for (let c = 0; c < 64; c++) {
      const o = r * 64 + c, w = owner[o];
      g.fillStyle = clash[o] ? '#ff3b5c' : w === 'city' ? '#4a5068' : w ? TERM_COL[w] : '#0f1a14';
      g.fillRect(U.barX + c * U.cell, y, U.cell - 1, U.rowH - 3);
    }
  }
  ADDR_SITES.forEach((k, i) => {
    const y = U.tabY + i * 22, q = T.plan[k], small = q.p > 0 && subnetSize(q.p) - 2 < P.hosts[k];
    g.fillStyle = TERM_COL[k]; g.fillRect(10, y - 6, 10, 12);
    g.fillStyle = G; g.fillText(T.names[k].slice(0, 18), 28, y);
    g.fillStyle = small ? '#ff3b5c' : '#e6fdff'; g.fillText(`${P.hosts[k]} hosts`, 168, y);
    g.fillStyle = q.p > 0 ? '#e6fdff' : D; g.fillText(q.p > 0 ? `.${q.start}/${q.p}` : 'no subnet', 248, y);
    g.fillText(q.gw >= 0 ? `gw .${q.gw}` : q.p > 0 ? 'no gw' : '', 342, y);
  });
  g.strokeStyle = D; g.lineWidth = 1; g.beginPath(); g.moveTo(8, U.outY - 12); g.lineTo(440, U.outY - 12); g.stroke();
  const lines = T.out.flatMap(l => termWrap(l)), show = lines.slice(-U.outN);
  show.forEach((l, i) => { g.fillStyle = l.startsWith('%') ? '#ff6a8a' : l.startsWith(TERM_PROMPT) ? '#e6fdff' : G; g.fillText(l, 10, U.outY + i * 17); });
  const blink = !C.awaiting && !C.done, ln = `${TERM_PROMPT} ${T.line}`;
  g.fillStyle = '#e6fdff'; g.fillText(ln.length > 44 ? '…' + ln.slice(-43) : ln + (blink ? '█' : ''), 10, U.lineY);
  for (const [B, t] of [[U.back, '⌫'], [U.run, 'RUN']]) { g.fillStyle = B === U.run && termComplete(T) ? G : '#13241b'; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 5); g.fill(); g.fillStyle = B === U.run && termComplete(T) ? '#04050c' : G; g.textAlign = 'center'; g.fillText(t, B.x + B.w / 2, B.y + B.h / 2 + 1); g.textAlign = 'left'; }
  const L = termSuggest(T), top = T._top = Math.max(0, Math.min(T.sel - 2, L.length - U.sugN));
  L.slice(top, top + U.sugN).forEach((s, i) => {
    const y = U.sugY + i * U.sugH, on = top + i === T.sel;
    if (on) { g.fillStyle = '#13301f'; g.fillRect(6, y - U.sugH / 2, 436, U.sugH); }
    g.fillStyle = on ? '#e6fdff' : G; g.fillText(`${on ? '›' : ' '} ${s.tok}`, 10, y);
    g.fillStyle = on ? G : D; g.fillText(s.note.slice(0, 34), 196, y);
  });
  if (L.length > U.sugN) { const B = U.more; g.fillStyle = '#13241b'; g.beginPath(); g.roundRect(B.x, B.y, B.w, B.h, 5); g.fill(); g.fillStyle = G; g.textAlign = 'center'; g.fillText(`▼ ${T.sel + 1}/${L.length}`, B.x + B.w / 2, B.y + B.h / 2 + 1); g.textAlign = 'left'; }
  if (!L.length && T.line.trim()) { g.fillStyle = D; g.fillText(termComplete(T) ? '  Enter runs it' : '  nothing matches', 10, U.sugY); }
}
