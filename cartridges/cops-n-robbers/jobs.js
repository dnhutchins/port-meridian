// Cops & Robbers, the jobs (v24.6, docs/LOOKS-AND-ROBBERS-DESIGN.md): courier, taxi, a diner's deliveries, races, the getaway
// and the derby, with best times and takings. One at a time, each started from the journal, but for the diner's: pull up at
// its door. Nobody hands you anything while the police are after you. The page's half is jobs-view.js.
import * as W from '#engine/world';
import { initVehicleZ } from '#engine/physics';
import { createDriving } from '#kits/driver';

const { TYPES, clamp, inRect, sampleRoad, nearestRoadSample, roadPaths } = W;
export const VERSION = 1, FLAG = 700, CHECK = 230;                      // how near a flag to start; how near a checkpoint counts
export const PAY = { race: 250, getaway: 800, late: 400, derby: 500 };
const RIVALS = [['pickup', '#8a4b5c'], ['compact', '#d3b66e'], ['van', '#5c8490']], YARD_FAR = 9000, HIT = 2, CABS = new Set(['compact', 'sport', 'pickup', 'van']);
const AWAY = 10;                                                        // seconds out of the car before a race or a getaway is off
const round = (v, to) => Math.round(v / to) * to, far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export function createJobs(engine, { force, robbed, saved, onSave }) {
  const { players, emit, toast, chime, hop, posOf, roadSpotNear, spawnVehicle, random } = engine;
  const { driverOf, command } = createDriving(engine), seed = W.worldSeed();
  const state = saved && saved.version === VERSION && saved.seed === seed ? saved : { version: VERSION, seed, best: {}, takings: {} };
  const jobs = new Map(); let named = 0;                                // player → what they are on
  const of = P => jobs.get(P.id), roadCar = P => P.vehicle && !W.AIR.has(P.vehicle.type) ? P.vehicle : null;
  const save = () => onSave?.(JSON.parse(JSON.stringify(state)));
  const say = (P, text, good) => { toast(P, text); if (good !== undefined) chime(P, good); };
  function pay(P, kind, sum) { const T = state.takings[kind] ||= { n: 0, cash: 0 }; T.n++; T.cash += sum; P.cash += sum; P.dirty = true; save(); }
  // a time better than the best so far is kept. Returns the one before it, or null
  function timed(id, t, more = {}) { const old = state.best[id] || null, better = !old || t < old.t; if (better) { state.best[id] = { t: +t.toFixed(2), ...more }; save(); } return { old, better }; }

  // ---- ends
  function letGo(J) { const p = J.ped; if (p) { p.fare = null; J.ped = null; } }
  function stop(P, why, good = false) {
    const J = of(P); if (!J) return; jobs.delete(P.id);
    if (J.ped && J.ped.hidden) setDown(J.ped, posOf(P)); letGo(J);
    for (const u of J.rivals || []) { u.v.driver = null; u.v.occupied = false; u.v.idleT = 0; }   // the car stays until nobody is there to see it go
    if (why) say(P, why, good);
  }
  const setDown = (p, q) => { const ns = nearestRoadSample(q.x, q.y, 400); if (ns) { p.ri = ns.ri; p.s = ns.s; } p.cross = null; p.hidden = false; };

  // ---- starts, from the journal
  const START = {
    courier(P) { if (!roadCar(P)) return 'A courier needs wheels. Get a car first.'; jobs.set(P.id, { kind: 'courier', phase: 'wait', t: 2 }); say(P, 'COURIER · On the books. The first parcel is on its way to you.', true); },
    taxi(P) { const v = P.vehicle; if (!v || !CABS.has(v.type)) return 'Fares want a car, a pickup or a van.'; jobs.set(P.id, { kind: 'taxi', phase: 'wait', t: 1, away: 0 }); say(P, 'TAXI · On duty. Somebody will wave you down.', true); },
    race(P) {
      const v = roadCar(P); if (!v) return 'Races need a road vehicle.';
      const R = nearFlag(v); if (!R) return 'Drive to a chequered flag to start a race. They’re on the map (N).';
      // on the start line, in your own lane, clear of whoever is there
      const r = roadPaths[R.ri], ca = Math.cos(R.a), sa = Math.sin(R.a), lat = r ? r.width * .2 : 22; let back = 40;
      while (back < 200 && W.vehicles.some(o => o !== v && Math.abs(o.x - (R.x - ca * back - sa * lat)) < 60 && Math.abs(o.y - (R.y - sa * back + ca * lat)) < 60)) back += 40;
      Object.assign(v, { x: R.x - ca * back - sa * lat, y: R.y - sa * back + ca * lat, a: R.a, speed: 0, vx: 0, vy: 0, z: undefined, air: false, steer: 0, throttle: 0, spin: 0 }); initVehicleZ(v); P.x = v.x; P.y = v.y; hop(P);
      jobs.set(P.id, { kind: 'race', phase: 'ready', t: 3, R, cp: 0, time: 0, splits: [], away: 0 }); emit(P.id, { t: 'fx', k: 'countdown' });
    },
    getaway(P) {
      const v = roadCar(P); if (!v) return 'A getaway needs a road vehicle.';
      jobs.set(P.id, { kind: 'getaway', phase: 'run', t: 150, time: 0, away: 0 });
      force.report(P, 120, 'Getaway driver', { alarm: true }); say(P, `GETAWAY · A crew piles in with the bags. Lose the police and there’s $${PAY.getaway} in it.`, true);
    },
    derby(P) {
      const v = roadCar(P); if (!v) return 'A derby needs a car you don’t mind losing.';
      const Y = W.nearestYard(v.x, v.y); if (!Y || far({ x: Y.x + Y.w / 2, y: Y.y + Y.h / 2 }, v) > YARD_FAR) return 'No scrap yard near here. Derbies run in a town’s industrial yard.';
      jobs.set(P.id, { kind: 'derby', phase: 'go', t: 240, Y: { x: Y.x, y: Y.y, w: Y.w, h: Y.h }, out: 0, away: 0 }); say(P, 'DERBY · They’re waiting in the scrap yard. Drive in when you’re ready.', true);
    }
  };
  function nearFlag(q) { let best = null, bd = FLAG; for (const R of W.RACES) { const d = far(R, q); if (d < bd) { bd = d; best = R; } } return best; }
  function start(P, kind) {
    if (!Object.hasOwn(START, kind)) return false;
    const no = P.inside ? 'Step outside first.' : of(P) ? 'One job at a time. Leave this one first (J).' : force.level(P) ? 'Not with the police after you. Lose them first.' : START[kind](P);
    if (no) toast(P, no); return true;
  }

  // ---- each of them, each tick
  // the pavement by some road, lo to hi away
  function kerbSpot(q, lo, hi) {
    for (let i = 0; i < 8; i++) { const S = roadSpotNear(q.x, q.y, lo, hi, 40); if (!S || S.r.ist || S.r.ramp) continue; const off = W.halfAt(S.r, S.s) - 9, x = S.p.x - S.p.ty * off, y = S.p.y + S.p.tx * off, d = Math.hypot(x - q.x, y - q.y); if (d >= lo * .9 && d <= hi) return { x, y, d, ri: S.r.index, s: S.s, name: W.districtAt(x, y) }; }
    return null;
  }
  const slow = (P, most) => !P.vehicle || Math.abs(P.vehicle.speed) < most && !(P.vehicle.alt > 20);
  const hot = (P, J) => { if (!force.level(P)) return false; if (!J.told) { J.told = true; toast(P, 'Not with the police watching. Lose them first.'); } return true; };
  // out of the car for too long: true, and the job is off
  function left(P, J, dt, ok, why) { if (ok) { J.away = 0; return false; } J.away += dt; if (J.away < AWAY) return false; stop(P, why); return true; }

  const RUN = {
    courier(P, J, dt) {
      if (J.phase === 'wait') {
        if (!roadCar(P) || force.level(P) || (J.t -= dt) > 0) return;
        const to = kerbSpot(posOf(P), 1100, 3300); if (!to) { J.t = 2; return; }
        Object.assign(J, { phase: 'carry', to, t: Math.round(to.d / 105 + 24), pay: round(120 + to.d * .12, 10), told: false });
        return say(P, `COURIER · A parcel for ${to.name}. $${J.pay}, more if you’re quick.`, true);
      }
      deliver(P, J, dt);
    },
    food(P, J, dt) { deliver(P, J, dt); },
    taxi(P, J, dt) {
      const v = P.vehicle; if (left(P, J, dt, v && CABS.has(v.type), 'TAXI · You left the cab. Off duty.') || !v) return;
      if (J.phase === 'wait') {
        if ((J.t -= dt) > 0 || force.level(P)) return;
        let best = null, bd = 1300; for (const p of W.peds) { if (p.hidden || p.fare || p.panic > 0 || p.down > 0 || p.cross) continue; const d = far(p, v); if (d > 260 && d < bd) { bd = d; best = p; } }
        if (!best) { J.t = 2; return; }
        best.fare = P.id; Object.assign(J, { phase: 'pickup', ped: best, t: 60, told: false }); return say(P, 'TAXI · Somebody’s waving, not far off.', true);
      }
      J.t -= dt; const p = J.ped;
      if (J.phase === 'pickup') {
        if (J.t <= 0 || p.down > 0) { letGo(J); Object.assign(J, { phase: 'wait', t: 3 }); return say(P, p.down > 0 ? 'TAXI · That was your fare.' : 'TAXI · They got tired of waiting and walked off.', false); }
        p.a = Math.atan2(v.y - p.y, v.x - p.x);
        if (far(p, v) > 75 || !slow(P, 35) || hot(P, J)) return;
        const to = kerbSpot(v, 3000, 11000); if (!to) return stop(P, 'TAXI · Nowhere to go from here. Off duty.');
        p.hidden = true; Object.assign(J, { phase: 'ride', to, t: Math.round(to.d / 95 + 25), pay: round(80 + to.d * .09, 5), told: false }); return say(P, `TAXI · “${to.name}, please.” $${J.pay} on the meter.`, true);
      }
      if (J.t <= 0) { setDown(p, v); letGo(J); p.panic = 2; Object.assign(J, { phase: 'wait', t: 4 }); return say(P, 'TAXI · Too slow. They got out and didn’t pay.', false); }
      if (far(J.to, v) > 110 || !slow(P, 45) || hot(P, J)) return;
      const tip = Math.max(0, Math.round(J.t * 3)); Object.assign(p, { ri: J.to.ri, s: J.to.s, cross: null, hidden: false }); letGo(J); pay(P, 'taxi', J.pay + tip);
      say(P, `TAXI · $${J.pay}${tip ? ` and a $${tip} tip` : ''}.`, true); Object.assign(J, { phase: 'wait', t: 4 });
    },
    race(P, J, dt) {
      const v = roadCar(P);
      if (J.phase === 'ready') { if (!v) return stop(P, 'The race is off.'); v.speed = v.vx = v.vy = 0; if ((J.t -= dt) <= 0) { J.phase = 'run'; J.t = 300; emit(P.id, { t: 'fx', k: 'go' }); } return; }
      if (left(P, J, dt, v, 'You left the car. The race is off.') || !v) return;
      J.time += dt; J.t -= dt; if (J.t <= 0) return stop(P, 'They’ve packed up the finish line. Too slow.');
      const cps = J.R.checkpoints; if (far(cps[J.cp], v) > CHECK) return;
      const id = `race:${J.R.id}`, best = state.best[id]; J.cp++; J.splits.push(+J.time.toFixed(2));
      if (J.cp < cps.length) return emit(P.id, { t: 'fx', k: 'check', n: J.cp, of: cps.length, diff: best?.splits ? +(J.time - best.splits[J.cp - 1]).toFixed(1) : null });
      const { old, better } = timed(id, J.time, { name: J.R.name, splits: J.splits }); pay(P, 'race', PAY.race);
      emit(P.id, { t: 'fx', k: 'finish', time: J.time, record: better }); stop(P, `${J.R.name} · ${clock(J.time)}, $${PAY.race}.${old ? better ? ` Your best, by ${(old.t - J.time).toFixed(1)} s.` : ` Your best is ${clock(old.t)}.` : ''}`, true);
    },
    getaway(P, J, dt) {
      if (left(P, J, dt, roadCar(P), 'GETAWAY · The crew didn’t wait for you.')) return;
      J.time += dt; J.t -= dt;
      if (!force.level(P)) { const { better } = timed('getaway', J.time); pay(P, 'getaway', PAY.getaway); emit(P.id, { t: 'fx', k: 'clear', sum: PAY.getaway, record: better }); return stop(P, `GETAWAY · Clean away in ${clock(J.time)}. $${PAY.getaway}.`, true); }
      if (J.t <= 0) { pay(P, 'getaway', PAY.late); stop(P, `GETAWAY · The crew jumps out and takes its chances. $${PAY.late}, and the police are still yours.`, true); }
    },
    derby(P, J, dt) {
      const v = roadCar(P); if (left(P, J, dt, v, 'DERBY · No car, no derby.') || !v) return;
      const Y = J.Y; J.t -= dt;
      if (J.phase === 'go') {
        if (J.t <= 0) return stop(P, 'DERBY · They started without you.');
        if (!inRect(v.x, v.y, Y, -120) || hot(P, J)) return;
        Object.assign(J, { phase: 'ready', t: 3, rivals: RIVALS.map(([type, color]) => rival(Y, v, type, color)).filter(Boolean) }); v.damage = Math.min(v.damage, .2); emit(P.id, { t: 'fx', k: 'countdown' }); return;
      }
      if (J.phase === 'ready') { if (J.t <= 0) { J.phase = 'run'; J.t = 120; emit(P.id, { t: 'fx', k: 'go' }); toast(P, 'DERBY · Last car running wins. Stay in the yard.'); } return; }
      const up = J.rivals.filter(u => u.v.damage < 1 && !u.v.over && W.vehicleById.get(u.v.id) === u.v); J.up = up.length;
      if (v.damage >= 1 || v.over) return stop(P, 'DERBY · Wrecked. You’re out.');
      J.out = inRect(v.x, v.y, Y, 30) ? 0 : J.out + dt; if (J.out > 5) return stop(P, 'DERBY · You left the yard. You’re out.');
      if (up.length && J.t > 0) { for (const u of up) engine.drive(u.v, ram(u, v, up, Y, dt), dt); return; }
      if (up.some(u => u.v.damage < v.damage)) return stop(P, 'DERBY · Time. Somebody’s car is in better shape than yours.');
      pay(P, 'derby', PAY.derby); emit(P.id, { t: 'fx', k: 'won', sum: PAY.derby }); stop(P, `DERBY · Last one running. $${PAY.derby}.`, true);
    }
  };
  function deliver(P, J, dt) {
    const food = J.kind === 'food', done = () => food ? stop(P) : Object.assign(J, { phase: 'wait', t: 4 }); J.t -= dt;
    if (J.t <= 0) { say(P, food ? 'It’s gone cold. No pay.' : 'COURIER · Too late. They found somebody quicker.', false); return done(); }
    if (far(posOf(P), J.to) > 75 || !slow(P, 110) || hot(P, J)) return;
    const extra = Math.max(0, Math.round(J.t * 4)); pay(P, J.kind, J.pay + extra); say(P, `${food ? 'Still hot' : 'Delivered'}. $${J.pay}${extra ? ` and $${extra} ${food ? 'tip' : 'for the time'}` : ''}.`, true); done();
  }
  // a car in the yard with somebody in it who means it: on clear ground, facing the middle, not on top of anyone
  function rival(Y, you, type, color) {
    for (let k = 0; k < 60; k++) {
      const x = Y.x + 180 + random() * (Y.w - 360), y = Y.y + 180 + random() * (Y.h - 360), a = Math.atan2(Y.y + Y.h / 2 - y, Y.x + Y.w / 2 - x);
      if (W.solidAt(x, y, 40, 40, W.terrainHeight(x, y), 2) || W.hitBuilding(x, y, 40, 40) || far(you, { x, y }) < 260 || W.vehicles.some(o => far(o, { x, y }) < 90)) continue;
      const v = spawnVehicle(type, x, y, a, color, { transient: true, occupied: true }); v.driver = 'derby:' + (++named); return driverOf(v);
    }
    return null;
  }
  // at whoever is nearest, you or one of the others; after a hit it backs away for another run. Out of the
  // yard, or caught on something in it, it makes for the middle first
  function ram(u, you, up, Y, dt) {
    const v = u.v, mid = { x: Y.x + Y.w / 2, y: Y.y + Y.h / 2 };
    if (u.tries > 1 || !inRect(v.x, v.y, Y, -40)) u.mid = 3; if (u.mid > 0) { u.mid -= dt; if (u.mid <= 0) u.tries = 0; if (far(mid, v) > 200) return command(u, mid.x, mid.y, 200, dt); }
    let T = you, bd = far(you, v); for (const o of up) if (o !== u) { const d = far(o.v, v); if (d < bd) { bd = d; T = o.v; } }
    if (bd < 75 && Math.abs(v.speed) < 40 && u.back <= 0) u.back = 1 + random() * .6;
    return command(u, T.x + (T.vx || 0) * .35, T.y + (T.vy || 0) * .35, clamp(bd * 1.5, 160, TYPES[v.type].max), dt);
  }
  // stopped at a diner's door with nothing on: an order to take somewhere while it's hot
  function diner(P, dt) {
    const v = P.vehicle; if (of(P) || force.level(P) || !v || W.AIR.has(v.type) || Math.abs(v.speed) > 18) { P.orderT = 0; return; }
    P.orderT = (P.orderT || 0) + dt; if (P.orderT < 1.5 || P.ordered && far(P.ordered, v) < 200) return; P.orderT = 0;   // (asked once each time you pull up)
    let at = null; W.buildingsNear(v.x, v.y, 120, b => { if (b.model === 'diner' && far(W.shopDoor(b, v.x, v.y), v) < 60) at = b; }); if (!at) { P.ordered = null; return; }
    P.ordered = { x: v.x, y: v.y }; if (robbed(at)) return;
    const homes = []; W.buildingsNear(v.x, v.y, 2800, b => { if (b.driveLot) { const L = b.driveLot, q = { x: L.x + L.w / 2, y: L.y + L.h / 2 }, d = far(q, v); if (d > 700 && d < 2800) homes.push({ ...q, d }); } });
    if (!homes.length) return toast(P, 'Nobody’s ordered anything just now.');
    const to = homes[Math.floor(random() * homes.length)]; to.name = W.districtAt(to.x, to.y);
    jobs.set(P.id, { kind: 'food', phase: 'carry', to, t: Math.round(to.d / 95 + 22), pay: round(80 + to.d * .09, 10) }); say(P, `Order up! ${to.name}, while it’s hot. $${of(P).pay}.`, true);
  }

  function tick(dt) { for (const id of jobs.keys()) if (!players.has(id)) jobs.delete(id); for (const P of players.values()) { const J = of(P); if (J) RUN[J.kind](P, J, dt); else diner(P, dt); } }
  function status(P, st) {
    st.records = state; const J = of(P); if (!J) return;
    const j = st.job = { kind: J.kind, phase: J.phase, t: Math.max(0, J.t), away: J.away > 0 ? Math.ceil(AWAY - J.away) : 0 }, at = J.phase === 'pickup' ? J.ped : J.phase === 'carry' || J.phase === 'ride' ? J.to : null;
    if (at) Object.assign(j, { x: at.x, y: at.y, name: J.to?.name, pay: J.pay });
    if (J.R) Object.assign(j, { race: J.R, cp: J.cp, time: J.time }); if (J.kind === 'getaway') j.time = J.time;
    if (J.Y) Object.assign(j, { yard: J.Y, up: J.up ?? J.rivals?.length ?? 0, out: J.out });
  }
  return {
    // in a derby a hit between two of its cars counts for more than on the street, or it would never end
    blow: (a, b) => { for (const J of jobs.values()) if (J.kind === 'derby' && J.phase === 'run') { const mine = v => players.has(v.driver) && of(players.get(v.driver)) === J || J.rivals.some(u => u.v === v); if (mine(a) && mine(b)) return HIT; } return 1; },
    start, stop, tick, status, save, of, state,
    held: P => { const J = of(P); return !!J && J.kind === 'race' && J.phase === 'ready'; }   // on the line: nobody moves
  };
}
