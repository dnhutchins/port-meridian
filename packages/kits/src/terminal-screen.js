// The terminal's screen and input, common to its lessons (v22.8; shared since v22.13): the output, the line, the
// suggestions. A lesson's panel spreads `terminalInput`, keeps its terminal in C.term, and draws the page above.
// Actions: ['sel', ±1], ['take', i?] (a suggestion), ['back'] (a token), ['enter'] (take, or run a whole command).
import { termSuggest, termAccept, termBack, termType, termErase, termRun, termComplete, termTokens, termPrompt } from './terminal.js';
import { hit } from './panel-common.js';

export const TERM_GREEN = '#39ff9c', TERM_DIM = '#1f7a52', TERM_LIT = '#e6fdff';
const TERM_UI = { outY: 196, outN: 7, lineY: 330, sugY: 362, sugH: 17, sugN: 5,
  back: { x: 336, y: 318, w: 44, h: 24 }, run: { x: 386, y: 318, w: 54, h: 24 }, more: { x: 380, y: 420, w: 62, h: 20 } };
function termWrap(s, n = 60) {   // by words; a word longer than the line is cut
  const o = []; let l = '';
  for (const w of s.split(' ')) {
    if (l && (l + ' ' + w).length > n) { o.push(l); l = ''; }
    l = l ? l + ' ' + w : w;
    while (l.length > n) { o.push(l.slice(0, n)); l = l.slice(n); }
  }
  o.push(l); return o;
}
export const terminalInput = {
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
  prompt: ctx => ctx.pad() ? 'D-PAD PICKS · A TAKES OR RUNS · ◀ BACK' : 'TYPE OR PICK · ↑ ↓ · TAB TAKES · ENTER RUNS'
};
// everything below the lesson's own page (which has the canvas down to y 184)
export function drawTerminal(g, C) {
  const T = C.term, U = TERM_UI, G = TERM_GREEN, D = TERM_DIM;
  g.strokeStyle = D; g.lineWidth = 1; g.beginPath(); g.moveTo(8, U.outY - 12); g.lineTo(440, U.outY - 12); g.stroke();
  const lines = T.out.flatMap(l => termWrap(l)), show = lines.slice(-U.outN);
  show.forEach((l, i) => { g.fillStyle = l.startsWith('%') ? '#ff6a8a' : l.startsWith(termPrompt(T)) ? '#e6fdff' : G; g.fillText(l, 10, U.outY + i * 17); });
  const blink = !C.awaiting && !C.done, ln = `${termPrompt(T)} ${T.line}`;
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
