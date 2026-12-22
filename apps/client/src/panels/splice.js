// Lesson 2.1, Splice (v22.5): the cut cable's near end, six strands on the splice tray.
import { splicePuzzle } from '@port-meridian/shared/lessons';
import { trayState, trayAct, trayKey, trayTap, trayDraw, trayFeed, trayAnswer } from './splice-tray.js';

export default {
  id: 'splice', title: 'TELEPHONE EXCHANGE · SPLICE TRAY',
  hint: 'Pick a near strand (↑ ↓), give it the far strand of its own colour (◀ ▶), then Enter: line the cores up on the splicer (arrows) and FUSE (Enter). Every splice under 0.07 dB.',
  open: m => trayState(splicePuzzle(m.seed, m.id)),
  act(C, i, ctx) { trayAct(C, i, ctx, () => ctx.send(trayAnswer(C))); },
  key(C, code, ctx) { trayKey(C, code, i => this.act(C, i, ctx)); },
  tap(C, x, y, ctx) { trayTap(C, x, y, i => this.act(C, i, ctx)); },
  feed: C => C.done ? 'NEAR END SPLICED · SIX STRANDS UNDER 0.07 dB' : trayFeed(C),
  draw: trayDraw
};
