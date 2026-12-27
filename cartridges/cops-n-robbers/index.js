// Cops & Robbers (v24.1, docs/LOOKS-AND-ROBBERS-DESIGN.md): the rules. No story and nothing you must do: a city, a little
// money, and a police force that minds. Which acts are crimes, what each weighs, the tills and the fine are here; the stars,
// the chase and the arrest are the police kit's, and the honest work, or nearly, is jobs.js. Nobody carries a gun.
import * as W from '#engine/world';
import { TYPE_PRICE } from '#engine/sim';
import { createPolice } from '#kits/police';
import { createJobs } from './jobs.js';

const { TYPES, SIGNALS, roadPaths, sampleRoad, nearestRoadSample, signalState } = W;
// what each act weighs. 20 is one star, 60 two, 120 three, 200 four, 300 five (police.js)
export const CRIMES = {
  jack: [22, 'Carjacking'], hit: [35, 'Hit and run'], till: [62, 'Hold-up'], dealer: [40, 'Drove off without paying'],
  blast: [70, 'Blew up a car'], ram: [40, 'Rammed a police car'], police: [90, 'Stole a police car'], reckless: [8, 'Reckless driving'], red: [10, 'Ran a red light']
};
export const TILL_REST = 300, FINE = .1, FINE_MIN = 100;   // seconds before a shop opens again; the fine: a tenth, and at least this (or all you have)
const LOT = 700;                                            // how far a test drive may go

function createRules(engine, saved, onSave) {
  const { players, emit, toast, chime, hop, random, scarePeds, cancelTow } = engine;
  const robbed = new Map();   // building → when
  const force = createPolice(engine, { car: { color: '#1d2a44', mark: 'POLICE', crew: { figure: 'officer', shirt: '#1f2b44', pants: '#1a2233', cap: '#1f2b44' } }, caught: arrest });
  const crime = (P, id, how) => force.report(P, CRIMES[id][0], CRIMES[id][1], how);
  const sinceRobbed = b => engine.elapsed - (robbed.get(b.id) ?? -Infinity);

  const jobs = createJobs(engine, { force, robbed: b => sinceRobbed(b) < TILL_REST, saved, onSave });

  function arrest(P) {
    jobs.stop(P);
    const fine = Math.min(P.cash, Math.max(FINE_MIN, Math.round(P.cash * FINE))), v = P.vehicle;
    P.cash -= fine; P.dirty = true;
    if (P.tow) cancelTow(P, null);
    if (v) { v.driver = null; v.occupied = false; v.speed = 0; v.throttle = 0; v.vx = v.vy = 0; v.idleT = 0; v.transient ??= !v.owner; P.lastVehicle = v; P.vehicle = null; }
    P.inside = null; P.riding = false;
    // out again on the pavement before City Hall
    const C = W.nearestCivic(P.x, P.y), ns = C ? nearestRoadSample(C.x + C.w / 2, C.y + C.h / 2, 1500) : nearestRoadSample(P.x, P.y, 800);
    if (ns) { const r = roadPaths[ns.ri], p = sampleRoad(r, ns.s), h = W.halfAt(r, ns.s) + 14, side = C && (C.x + C.w / 2 - p.x) * -p.ty + (C.y + C.h / 2 - p.y) * p.tx < 0 ? -1 : 1; P.x = p.x - p.ty * h * side; P.y = p.y + p.tx * h * side; P.a = Math.atan2(-p.tx * side, p.ty * side); }
    P.vx = P.vy = 0; hop(P);
    emit(P.id, { t: 'fx', k: 'arrest', fine });
    toast(P, `Arrested. The fine was $${fine}. You’re let go outside City Hall.`);
  }
  // at the till: what is in it, and an alarm
  function holdUp(P) {
    const b = P.inside.b; if (sinceRobbed(b) < TILL_REST) return toast(P, 'It’s empty. The alarm’s still ringing: go!');
    robbed.set(b.id, engine.elapsed);
    const take = Math.round((120 + random() * (b.gasShop || b.model === 'diner' ? 260 : 200)) / 10) * 10;
    P.cash += take; P.dirty = true; chime(P);
    crime(P, 'till', { alarm: true }); scarePeds(P, 300);
    emit(P.id, { t: 'fx', k: 'till', take });
    toast(P, `$${take} in the bag, and the alarm’s ringing. Go!`);
  }
  // over a red light, in front of police
  function redLight(P, dt) {
    const v = P.vehicle; P.redT = Math.max(0, (P.redT || 0) - dt);
    if (!v || P.redT || W.AIR.has(v.type) || Math.abs(v.speed) < 60) return;
    for (const S of SIGNALS) {
      if (Math.abs(v.x - S.x) > 40 || Math.abs(v.y - S.y) > 40) continue;
      const p = sampleRoad(roadPaths[S.roads[0]], S.s[0]), axis = Math.abs(Math.cos(v.a) * p.tx + Math.sin(v.a) * p.ty) > .7 ? 0 : 1;
      P.redT = 4; if (signalState(S, engine.elapsed, axis) === 0) crime(P, 'red', { police: true });
      return;
    }
  }
  return {
    interact: jobs.held, commands: jobs.held, save: jobs.save,
    action: (P, m) => m.t !== 'job' ? false : m.kind === 'leave' ? (jobs.stop(P, 'You’re off the job.'), true) : jobs.start(P, m.kind),
    use(P) { if (!P.inside || !W.atTill(P.inside.I, P.ix, P.iy)) return false; holdUp(P); return true; },
    mayEnter: (P, b) => sinceRobbed(b) < TILL_REST ? 'The shutters are down. They’ll open again when the till is full.' : null,
    doorText: (P, b, I) => I.till ? `${I.label} · The till is at the counter.` : null,
    took(P, v, jacked) {
      if (force.isUnit(v) || v.mark) { if (v.mark && !v.stolen) { v.stolen = true; crime(P, 'police', { alarm: true }); toast(P, 'A police car, and everybody knows it. Its horn is the siren.'); } return; }
      if (jacked) crime(P, 'jack');
    },
    hitPed: P => { crime(P, 'hit'); },
    exploded(v, P) { if (P && !P.dead) crime(P, 'blast', { alarm: true }); },   // (v25.15)
    wasted(P) { jobs.stop(P); force.forget(P); },
    crashed(a, b, speed, by) {
      const law = force.isUnit(a) || force.isUnit(b), P = players.get(by.driver);
      if (P && engine.elapsed > (P.crashT || 0)) {   // one crash, not every tick of it
        const other = by === a ? b : a;
        if (force.isUnit(other)) { if (speed > 110) { P.crashT = engine.elapsed + 5; crime(P, 'ram'); } }
        else if (other.ai) { P.crashT = engine.elapsed + 1.5; crime(P, 'reckless', { police: true }); }
      }
      return law ? force.SOFT : jobs.blow(a, b);
    },
    yields: force.yields, horn: force.horn,
    // no trains while they are looking for you
    service: id => id === 'transit' && [...players.values()].some(P => force.level(P)) ? { state: 'offline', why: 'The machine won’t sell you a ticket: your face is on the screen.' } : null,
    tick(dt) {
      force.tick(dt); jobs.tick(dt);
      for (const P of players.values()) {
        redLight(P, dt);
        const v = P.vehicle;   // a test drive that doesn't come back
        if (v && v.sale && v.owner !== P.id && v.saleHome && Math.hypot(v.x - v.saleHome.x, v.y - v.saleHome.y) > LOT) { v.sale = 0; v.saleHome = null; crime(P, 'dealer', { alarm: true }); toast(P, `That was a $${Math.round((TYPE_PRICE[v.type] || 1500) * 1.1)} ${TYPES[v.type].label}. The dealer’s called the police.`); }
      }
    },
    status(P, st) { force.status(P, st); jobs.status(P, st); },
    calls: { get police() { return force; }, get jobs() { return jobs; } }   // (for its test)
  };
}
export const ROBBERS = { id: 'cops-n-robbers', name: 'Cops & Robbers', api: 1, createSim: createRules };
