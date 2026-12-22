// Lesson 3.3, Service (v22.16, docs/SYSTEMS-DESIGN.md): the firewall at the switching centre's server. The commands are
// terminal-service.js; this is its page: the list of rules with yours in its place, and beside each flow seen on the
// wire the rule that decides it. Once the rule is right, the page shows what the copy says: the plant's readings.
import { servicePuzzle, serviceList, ipText } from '@port-meridian/shared/systems';
import { createServiceTerminal, serviceAnswer, serviceName, ruleText } from '../terminal-service.js';
import { terminalInput, drawTerminal, TERM_GREEN, TERM_DIM, TERM_LIT } from './terminal-screen.js';

const AMBER = '#ffb23e', RED = '#ff6a8a', STEP = .8;
// the readings, a line at a time: [what, megawatts, colour]
const READINGS = [['PLANT OUTPUT', 640, TERM_LIT], ['RESIDENTIAL', 17, TERM_GREEN], ['COMMERCE', 12, TERM_GREEN], ['TRANSIT', 8, TERM_GREEN], ['INDUSTRIAL', 14, TERM_GREEN], ['CIVIC', 3, TERM_GREEN], ['ANNEX', 586, AMBER]];
export default {
  id: 'service', title: 'SWITCHING CENTRE · SERVER',
  hint: 'The list is read from the top and the first rule that fits decides. Copy what both collectors send to ANNEX\'s relay, and nothing else.',
  hold: 11000,
  open(m) { const puzzle = servicePuzzle(m.seed); return { puzzle, term: createServiceTerminal(puzzle), t0: 0 }; },
  ...terminalInput,
  result(C, m, ctx) {
    C.term.out.push(m.ok ? 'COPYING · the readings are coming through' : `% ${C.fault}`);
    if (m.ok) { C.t0 = ctx.now(); for (let k = 1; k <= READINGS.length + 1; k++) ctx.redraw(k * STEP * 1000 + 30); }
  },
  feed: (C, ctx) => C.done ? 'LIVE COPY · ANNEX RELAY' : terminalInput.prompt(ctx),
  draw
};
function draw(g, cv, C, ctx) {
  g.font = '11px ui-monospace, monospace'; g.textBaseline = 'middle'; g.textAlign = 'left';
  if (C.done) drawReadings(g, C, ctx); else drawList(g, C);
  g.font = '12px ui-monospace, monospace'; g.textAlign = 'left';
  drawTerminal(g, C);
}
function drawList(g, C) {
  const P = C.puzzle, { rules, mine, hits } = serviceList(P, serviceAnswer(C.term)), G = TERM_GREEN, D = TERM_DIM;
  g.fillStyle = '#7f8db8'; g.fillText('RULES · FIRST MATCH DECIDES', 10, 9); g.fillText('WHO', 60, 98); g.fillText('SENDS TO', 166, 98); g.fillText('PORT', 282, 98); g.fillText('DECIDED BY', 362, 98);
  rules.forEach((R, i) => {
    const y = 23 + i * 12; if (R === mine) { g.fillStyle = '#13301f'; g.fillRect(6, y - 6, 436, 12); }
    g.fillStyle = R === mine ? TERM_LIT : R.act === 'deny' ? RED : G; g.fillText(`${i + 1}  ${ruleText(R)}`, 10, y);
  });
  P.flows.forEach((f, i) => {
    const y = 111 + i * 10.6, R = rules[hits[i]], yours = R === mine;
    g.fillStyle = yours ? TERM_LIT : G; g.fillText(ipText(f.src), 36, y); g.fillText(ipText(f.dst), 154, y); g.fillText(String(f.port), 282, y);
    g.fillStyle = D; g.fillText(serviceName(P, f.dst, f.port).split(' ')[0], 314, y);
    g.fillStyle = yours ? AMBER : R.act === 'deny' ? RED : D; g.fillText(`${hits[i] + 1} ${R.act}`, 386, y); if (yours) g.fillText('»', 18, y);
  });
}
function drawReadings(g, C, ctx) {
  const n = Math.floor((ctx.now() - C.t0) / STEP); g.font = '12px ui-monospace, monospace';
  g.fillStyle = '#7f8db8'; g.fillText('TELEMETRY · FEEDS, MEGAWATTS', 10, 12);
  READINGS.slice(0, n).forEach(([name, mw, col], i) => {
    const y = 36 + i * 20 + (i ? 4 : 0); g.fillStyle = col; g.fillText(name, 10, y); g.textAlign = 'right'; g.fillText(String(mw), 170, y); g.textAlign = 'left';
    g.fillStyle = '#13301f'; g.fillRect(186, y - 5, 250, 10); g.fillStyle = col; g.fillRect(186, y - 5, Math.max(1, 250 * mw / READINGS[0][1]), 10);
  });
}
