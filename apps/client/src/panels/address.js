// Lesson 3.1, Address (v22.8): the exchange's terminal. The commands are terminal-address.js, the screen and the input
// terminal-screen.js; this is its page: the block's 256 addresses as four rows of 64, and the plan.
import { addressPuzzle, ADDR_SITES, subnetSize, dotted } from '@port-meridian/shared/systems';
import { nextCity, titleCase } from '@port-meridian/shared/lessons';
import { createTerminal } from '../terminal-address.js';
import { terminalInput, drawTerminal, TERM_GREEN, TERM_DIM } from './terminal-screen.js';

const PLAN_UI = { barX: 40, barY: 30, cell: 6, rowH: 13, tabY: 100 };
const TERM_COL = { harold: '#ffb23e', exchange: '#19f3ff', farcell: '#c58cff', link: '#ff2bd6' };
export default {
  id: 'address', title: 'TELEPHONE EXCHANGE · TERMINAL',
  hint: 'Give each site a subnet that holds its hosts (two addresses in every subnet aren\'t usable), starting on a multiple of its own size, clear of the city\'s range and of each other; the link is a /30. Each gateway is its subnet\'s first usable address. Type, or pick (↑ ↓, then → or Tab); Enter runs. commit when done.',
  hold: 2200,
  open(m) { const puzzle = addressPuzzle(m.seed), N = nextCity(); return { puzzle, term: createTerminal(puzzle, N && N.name ? { farcell: `${titleCase(N.name).toUpperCase()} CELL` } : {}) }; },
  ...terminalInput,
  result(C, m) { C.term.out.push(m.ok ? 'COMMITTED · every site answers its gateway' : `% ${C.fault}`); },
  feed: (C, ctx) => C.done ? 'NETWORK UP · FOUR SUBNETS, FOUR GATEWAYS' : terminalInput.prompt(ctx),
  draw
};
function draw(g, cv, C) {
  const T = C.term, P = T.P, U = PLAN_UI, G = TERM_GREEN, D = TERM_DIM;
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
  drawTerminal(g, C);
}
