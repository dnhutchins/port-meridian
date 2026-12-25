// Cops & Robbers, the page's half: the title screen's words, the stars, the jobs (jobs-view.js), and what is at your feet in a shop. It names no look:
// the city is the engine's own gritty one.
import * as W from '#engine/world';
import { createPoliceView } from '#kits/police-view';
import { ROBBERS } from './index.js';
import { createJobsView } from './jobs-view.js';
import { VERSION } from './jobs.js';

const TITLE = {
  introKicker: 'COPS & ROBBERS · NO STORY, NO ORDERS',
  introText: 'You have two hundred dollars and a whole city that hasn’t locked its doors. Take a car, empty a till, and lose the police on the way home. What you get away with is yours.',
  introFeatures: `
        <div class="feature"><b>★ ONE TO FIVE STARS</b>Crimes count when somebody sees them, or an alarm goes. The more stars, the more cars; at four they block the road, at five they fly.</div>
        <div class="feature"><b>🚓 LOSE THEM</b>Break their line of sight and stay out of it. They search where they last saw you.</div>
        <div class="feature"><b>💵 THE TILL</b>Any shop with a counter. The alarm always rings; know your other way out.</div>
        <div class="feature"><b>🚗 ANY WHEELS</b>Parked cars are easy. One with a driver in it is a crime. A police car comes with its siren.</div>
        <div class="feature"><b>⚑ ODD JOBS</b>Parcels, fares, hot food, races, a getaway, a demolition derby. J has the list, and your best times.</div>
      `
};
// what is kept, for each city: best times and takings (jobs.js)
const SAVES = {
  read: (seed, s) => ({ ok: s?.version === VERSION && s.seed === seed, done: Object.values(s?.takings || {}).reduce((a, t) => a + t.n, 0), sum: Object.values(s?.takings || {}).reduce((a, t) => a + t.cash, 0) }),
  where: i => i.done ? `$${i.sum} EARNED · ${i.done} JOB${i.done === 1 ? '' : 'S'}` : 'NO JOBS DONE YET', named: () => 'best times and takings'
};

function create(game) {
  const police = createPoliceView(game), jobs = createJobsView(game), inRoom = () => game.me.inside && game.me.inside.I;
  return {
    update: police.update, radar(c) { jobs.radar(c); police.radar(c); },
    objective: jobs.objective, journal: jobs.journal, marks: jobs.marks, markKinds: jobs.markKinds, draw: jobs.draw,
    first: () => { const L = police.line(); return L ? L + jobs.short() : game.status.job ? jobs.line() : null; },
    line: () => { const I = inRoom(); return I && I.till ? `<b>${game.esc(I.label)}</b>&nbsp;&nbsp; The till is at the counter. The alarm rings the moment you touch it.`
      : jobs.line() || '<b>COPS &amp; ROBBERS</b>&nbsp;&nbsp; <span class="kbonly">Shops have tills (E) · cars have drivers (E) · J has the jobs</span><span class="padonly">Shops have tills (Y) · cars have drivers (Y) · ▲ has the jobs</span><span class="touchonly">Shops have tills · cars have drivers (USE) · JOURNAL has the jobs</span>'; },
    here() { const I = inRoom(); return I && W.atTill(I, game.me.ix, game.me.iy) ? { name: 'THE TILL', sub: 'E · EMPTY IT' } : null; },
    fx(m) {
      if (m.k === 'arrest') game.bigText('ARRESTED', 'red', 2.4);
      else if (m.k === 'till') game.bigText(`+$${m.take}`, 'gold', 1.4);
      else if (!jobs.fx(m)) police.fx(m);
    }
  };
}

export default { id: ROBBERS.id, name: ROBBERS.name, api: 1, sim: ROBBERS, saves: SAVES, start: { cash: 200 }, title: TITLE, create };
