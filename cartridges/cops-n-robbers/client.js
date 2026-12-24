// Cops & Robbers, the page's half: the title screen's words, the stars, and what is at your feet in a shop. It names no look:
// the city is the engine's own gritty one.
import * as W from '#engine/world';
import { createPoliceView } from '#kits/police-view';
import { ROBBERS } from './index.js';

const TITLE = {
  introKicker: 'COPS & ROBBERS · NO STORY, NO ORDERS',
  introText: 'You have two hundred dollars and a whole city that hasn’t locked its doors. Take a car, empty a till, and lose the police on the way home. What you get away with is yours.',
  introFeatures: `
        <div class="feature"><b>★ ONE TO FIVE STARS</b>Crimes count when somebody sees them, or an alarm goes. The more stars, the more cars; at four they block the road, at five they fly.</div>
        <div class="feature"><b>🚓 LOSE THEM</b>Break their line of sight and stay out of it. They search where they last saw you.</div>
        <div class="feature"><b>💵 THE TILL</b>Any shop with a counter. The alarm always rings; know your other way out.</div>
        <div class="feature"><b>🚗 ANY WHEELS</b>Parked cars are easy. One with a driver in it is a crime. A police car comes with its siren.</div>
      `
};

function create(game) {
  const police = createPoliceView(game), inRoom = () => game.me.inside && game.me.inside.I;
  return {
    update: police.update, radar: police.radar,
    first: () => police.line(),
    line: () => { const I = inRoom(); return I && I.till ? `<b>${game.esc(I.label)}</b>&nbsp;&nbsp; The till is at the counter. The alarm rings the moment you touch it.`
      : '<b>COPS &amp; ROBBERS</b>&nbsp;&nbsp; <span class="kbonly">Shops have tills (E) · cars have drivers (E) · N opens the map</span><span class="padonly">Shops have tills (Y) · cars have drivers (Y)</span><span class="touchonly">Shops have tills · cars have drivers (USE)</span>'; },
    here() { const I = inRoom(); return I && W.atTill(I, game.me.ix, game.me.iy) ? { name: 'THE TILL', sub: 'E · EMPTY IT' } : null; },
    fx(m) {
      if (m.k === 'arrest') game.bigText('ARRESTED', 'red', 2.4);
      else if (m.k === 'till') game.bigText(`+$${m.take}`, 'gold', 1.4);
      else police.fx(m);
    }
  };
}

export default { id: ROBBERS.id, name: ROBBERS.name, api: 1, sim: ROBBERS, start: { cash: 200 }, title: TITLE, create };
