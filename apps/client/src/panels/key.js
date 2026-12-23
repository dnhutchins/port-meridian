// Lesson 4.2, Key (v22.19, docs/DECK-DESIGN.md): the login file on the old machine. The commands are terminal-key.js; this is
// its page: the file, with the names a tried word opens lit, and the words people used.
import { keyPuzzle } from '@port-meridian/shared/underlay';
import { createKeyTerminal, opens } from '../terminal-key.js';
import { terminalInput, drawTerminal, TERM_GREEN, TERM_DIM, TERM_LIT } from './terminal-screen.js';

const AMBER = '#ffb23e', RED = '#ff6a8a', HEAD = '#7f8db8';
export default {
  id: 'key', title: 'THE UNDERLAY · LOGIN FILE',
  hint: 'A scramble can\'t be turned back, but the same word always gives the same one. Guess here, where nobody hears; then log in with a name that is still open.',
  hold: 2600,
  open(m) { const puzzle = keyPuzzle(m.seed); return { puzzle, term: createKeyTerminal(puzzle) }; },
  ...terminalInput,
  result(C, m) { C.term.out.push(m.ok ? 'ACCEPTED · the gate knows that name' : `% ${C.fault}`); },
  feed: (C, ctx) => C.done ? 'A LOGIN THAT WORKS' : terminalInput.prompt(ctx),
  draw
};
function draw(g, cv, C) {
  const P = C.puzzle, T = C.term, hit = T.last >= 0 ? opens(P, T.last) : [], found = new Set(T.tried.flatMap(w => opens(P, w)));
  g.font = '12px ui-monospace, monospace'; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillStyle = HEAD; g.fillText('NAME', 26, 10); g.fillText('SALT', 116, 10); g.fillText('SCRAMBLED PASSWORD', 176, 10); g.fillText('ACCOUNT', 366, 10);
  P.rows.forEach((R, i) => {
    const y = 28 + i * 17; if (hit.includes(i)) { g.fillStyle = '#13301f'; g.fillRect(6, y - 8, 436, 16); }
    if (found.has(i)) { g.fillStyle = AMBER; g.fillText('»', 10, y); }
    g.fillStyle = found.has(i) ? TERM_LIT : TERM_GREEN; g.fillText(R.name, 26, y); g.fillText(R.hash, 176, y);
    g.fillStyle = R.salt ? AMBER : TERM_DIM; g.fillText(R.salt || '-', 116, y); g.fillStyle = R.open ? TERM_GREEN : RED; g.fillText(R.open ? 'open' : 'closed', 366, y);
  });
  g.fillStyle = HEAD; g.fillText('WORDS PEOPLE USED', 10, 152);
  P.words.forEach((w, i) => { const x = 146 + (i % 4) * 74, y = 152 + Math.floor(i / 4) * 16; g.fillStyle = i === T.last ? TERM_LIT : T.tried.includes(i) ? TERM_DIM : TERM_GREEN; g.fillText(w, x, y); });
  drawTerminal(g, C);
}
