// Lesson 3.2, Route (v22.13, docs/SYSTEMS-DESIGN.md): the same terminal, on the corporation's routers. The commands are
// terminal-route.js; this is its page: the trail, the router's table, and the picked route's 32 bits over the address's.
// It never says whether they agree: that is what you are here to see.
import { routePuzzle, ipText, routeText } from '@port-meridian/shared/systems';
import { createRouteTerminal, routeAt, routeDone } from '../terminal-route.js';
import { termSuggest, termTokens } from '../terminal.js';
import { terminalInput, drawTerminal, TERM_GREEN, TERM_DIM, TERM_LIT } from './terminal-screen.js';

const AMBER = '#ffb23e';
export default {
  id: 'route', title: 'TELEPHONE EXCHANGE · TERMINAL',
  hint: 'Follow the packet. A route holds an address when the first bits of both agree, as many as its prefix says. Of the routes that hold it, the longest prefix wins. If a router sends you where you came from, step back.',
  hold: 2600,
  open(m) { const puzzle = routePuzzle(m.seed); return { puzzle, term: createRouteTerminal(puzzle) }; },
  ...terminalInput,
  result(C, m) { C.term.out.push(m.ok ? 'TRACED · Shannon has the port' : `% ${C.fault}`); },
  feed: (C, ctx) => C.done ? 'TRACED · FROM PORT MERIDIAN TO ANNEX' : terminalInput.prompt(ctx),
  draw
};
// the route being picked, while `follow` is on the line
function picked(T, A) {
  if (termTokens(T.line).done[0] !== 'follow') return null;
  const s = termSuggest(T)[T.sel]; return s ? A.routes.find(r => routeText(r) === s.tok) : null;
}
function draw(g, cv, C) {
  const T = C.term, P = C.puzzle, A = routeAt(T), done = routeDone(T), R = done ? null : picked(T, A), G = TERM_GREEN, D = TERM_DIM;
  g.font = '12px ui-monospace, monospace'; g.textBaseline = 'middle'; g.textAlign = 'left';
  // the trail
  const trail = P.hops.flatMap((h, i) => i < T.picks.length ? [h.name] : i === T.picks.length ? [h.name] : ['·····']); if (done) trail.push('ANNEX');
  let x = 10; trail.forEach((n, i) => {
    const here = !T.stray && !done && i === T.picks.length || done && i === trail.length - 1;
    g.fillStyle = here ? TERM_LIT : i < T.picks.length ? G : D; g.fillText(n, x, 12); x += n.length * 7.3 + 4;
    if (i < trail.length - 1) { g.fillStyle = D; g.fillText('›', x, 12); x += 12; }
  });
  if (T.stray) { g.fillStyle = AMBER; g.textAlign = 'right'; g.fillText(`LOST AT ${T.stray}`, 438, 12); g.textAlign = 'left'; }
  g.fillStyle = '#7f8db8'; g.fillText(done ? 'THE TRAIL IS COMPLETE' : `${A.name} · ROUTES TO ${A.seek === 'src' ? 'THE SOURCE' : 'THE DESTINATION'}`, 10, 32);
  g.fillStyle = AMBER; g.textAlign = 'right'; g.fillText(ipText(A.addr), 438, 32); g.textAlign = 'left';
  // the table
  A.routes.forEach((r, i) => {
    const y = 51 + i * 15, on = r === R;
    if (on) { g.fillStyle = '#13301f'; g.fillRect(6, y - 7, 436, 15); }
    g.fillStyle = on ? TERM_LIT : G; g.fillText(routeText(r), 10, y); g.fillStyle = on ? G : D; g.fillText(`via ${r.via}`, 196, y);
  });
  // the bits: the picked route's over the address's, in eights
  const bits = (v, y, col, p) => { for (let i = 0; i < 32; i++) { g.fillStyle = i < p ? col : '#4a5d72'; g.fillText((v >>> (31 - i)) & 1 ? '1' : '0', 78 + i * 10.6 + (i >> 3) * 6, y); } };
  g.fillStyle = R ? G : D; g.fillText(R ? `/${R.p}` : 'ROUTE', 10, 150); g.fillStyle = AMBER; g.fillText('ADDRESS', 10, 168);
  if (R) bits(R.net, 150, G, R.p); else { g.fillStyle = D; g.fillText(done ? '' : 'follow, then pick a route to see its bits', 78, 150); }
  bits(A.addr, 168, AMBER, R ? R.p : 32);
  drawTerminal(g, C);
}
