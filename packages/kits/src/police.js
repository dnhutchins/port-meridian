// A police force (v24.1, docs/LOOKS-AND-ROBBERS-DESIGN.md), the rules' half: stars, who saw it, the units that come, the
// chase, the search and the arrest. What a crime is, how much it weighs and what an arrest costs are the cartridge's: it
// calls report(), and is called back at caught(). The page's half is police-view.js.
//
//   const police = createPolice(engine, { car: { color, mark, crew }, caught(P) })
//   from the cartridge's hooks: tick → police.tick(dt), status → police.status(P, st), yields → police.yields(v),
//   horn → police.horn(P, v), and police.isUnit(v) says whether a car in a crash was theirs
// Four stars bring roadblocks (police-blocks.js), five the helicopter (police-heli.js).
//
// A unit is a car with a driver of ours (v.driver 'police:n'), stepped by the engine's own car physics, so it takes the same
// corners and the same walls as the player's. A patrol car is one of the traffic's (v.ai) in the same paint, its lights off,
// until somebody gives it a reason.
import * as W from '#engine/world';
import { vehicleFloorZ, footZ } from '#engine/physics';
import { createBlocks } from './police-blocks.js';
import { createHeli } from './police-heli.js';

const { TYPES, vehicles, peds, roadPaths, clamp, angleWrap, sampleRoad, nearestRoadSample, findRoute, hitBuilding } = W;
export const STAR_HEAT = [0, 20, 60, 120, 200, 300], UNITS = [0, 2, 3, 4, 5, 6], HEAT_MAX = 360;
export const starsFor = heat => { let l = 0; for (let i = 1; i < STAR_HEAT.length; i++) if (heat >= STAR_HEAT[i]) l = i; return l; };
export const hideTime = stars => 8 + 3.5 * stars;                       // seconds out of sight for one star to go
const WITNESS = 380, SIGHT = level => 650 + level * 90, HOLD = 2.6;    // HOLD: seconds held before it is an arrest
const PATROLS = 2, GONE = 4200, BLOCK_STARS = 4, AIR_STARS = 5;

export function createPolice(engine, { car = {}, caught }) {
  const { players, emit, toast, posOf, spawnVehicle, dropVehicle, roadSpotNear, farFromPlayers, scarePeds, random, drive } = engine;
  const wanted = new Map(), units = [], sirens = new Set();   // sirens: police cars somebody else is driving with theirs on
  let named = 0, patrolT = 3;
  const W0 = () => ({ heat: 0, level: 0, seen: false, unseen: 0, last: null, spawnT: 0, hold: 0, out: null });
  const of = P => { let w = wanted.get(P.id); if (!w) wanted.set(P.id, w = W0()); return w; };
  const isUnit = v => !!v && (units.some(u => u.v === v) || road.has(v));
  const chasing = () => units.filter(u => u.state === 'chase');
  // where the police would look for you: inside a building, the door you went in by
  const placeOf = (P, w) => P.inside && w.out && Math.hypot(w.out.x - P.x, w.out.y - P.y) < 150 ? w.out : posOf(P);

  // ---- who saw it
  function clear(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(3, Math.ceil(d / 70));
    for (let i = 1; i < n; i++) { const t = i / n; if (hitBuilding(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 3, 3)) return false; }
    return true;
  }
  function sees(v, P, range) {
    if (P.inside || v.towed || v.damage >= 1) return false;
    const q = posOf(P); if ((q.alt || 0) > 200) return false;   // up and away in an aircraft
    return Math.abs(q.x - v.x) < range && Math.abs(q.y - v.y) < range && Math.hypot(q.x - v.x, q.y - v.y) < range && clear(v.x, v.y, q.x, q.y);
  }
  const passerBy = q => peds.some(p => !p.hidden && !(p.down > 0) && Math.abs(p.x - q.x) < WITNESS && Math.abs(p.y - q.y) < WITNESS);

  // would q see a thing appear at (x, y)? Near, ahead, and nothing in the way
  function inView(q, x, y) {
    const dx = x - q.x, dy = y - q.y, h = Math.hypot(q.vx || 0, q.vy || 0) > 30 ? Math.atan2(q.vy, q.vx) : q.a || 0;
    return Math.hypot(dx, dy) < 1700 && dx * Math.cos(h) + dy * Math.sin(h) > 0 && clear(q.x, q.y, x, y);
  }
  const paint = car.color || '#1d2a44', mark = car.mark || 'POLICE';
  const road = createBlocks(engine, { inView, car: (type, x, y, a) => spawnVehicle(type, x, y, a, paint, { transient: true, mark, crew: car.crew, bar: 'on', occupied: true }) });
  const air = createHeli(engine, { color: paint, mark });

  // Something was done. It counts when police see it, when a passer-by does (not with `police`: only they would mind), or
  // when an alarm goes. Returns whether it counted.
  function report(P, heat, what, { police = false, alarm = false } = {}) {
    const w = of(P), q = placeOf(P, w);
    if (!alarm && !units.some(u => sees(u.v, P, SIGHT(w.level))) && (police || !passerBy(q))) return false;
    const before = w.level;
    w.heat = Math.min(HEAT_MAX, w.heat + heat); w.level = Math.max(w.level, starsFor(w.heat));
    w.last = { x: q.x, y: q.y }; w.unseen = 0;
    if (w.level && !before) w.spawnT = 1.5;
    if (w.level > before) emit(P.id, { t: 'fx', k: 'stars', level: w.level, up: true, what });
    // whoever is on patrol nearby comes along
    if (w.level) for (const u of units) if (u.state !== 'chase' && chasing().length < UNITS[w.level] && Math.hypot(u.v.x - q.x, u.v.y - q.y) < 1800) giveChase(u);
    return true;
  }
  function forget(P) { const w = of(P), had = w.level; Object.assign(w, W0()); if (had) emit(P.id, { t: 'fx', k: 'stars', level: 0, quiet: true }); }

  // ---- the cars
  function newCar(type, x, y, a, extra) {
    const v = spawnVehicle(type, x, y, a, paint, { transient: true, mark, crew: car.crew, bar: 'off', ...extra });
    const u = { v, state: 'patrol', path: [], pi: 0, pathT: 0, stuck: 0, tries: 0, back: 0, look: random() * .15, sees: false, at: null, been: { x, y } };
    units.push(u); return u;
  }
  function giveChase(u) { const v = u.v; v.ai = null; v.spin = 0; v.driver = 'police:' + (++named); v.occupied = true; v.bar = 'on'; Object.assign(u, { state: 'chase', path: [], pathT: 0, stuck: 0, tries: 0, back: 0, sweep: null, reached: null }); }
  function standDown(u) { u.state = 'leave'; u.v.bar = 'off'; u.sweep = null; u.path = []; u.pathT = 0; u.t = 0; }
  // out of it: the car stays where it is, with nobody in it, until no one is there to see it go
  function abandon(u) { const v = u.v; v.driver = null; v.occupied = false; v.bar = 'off'; v.idleT = 0; units.splice(units.indexOf(u), 1); }
  function remove(u) { u.v.driver = null; units.splice(units.indexOf(u), 1); dropVehicle(u.v); }
  const asTraffic = (r, s, dir, type) => ({ ri: r.index, s, dir, lat: r.width * .2 * dir, speed: 40, cruise: TYPES[type].cruise * .85, wait: 0, stun: 0, cool: 0, honk: 0 });
  // back into the traffic, once it is on a road and pointing along it
  function rejoin(u) {
    const v = u.v, ns = nearestRoadSample(v.x, v.y, 60); if (!ns) return false;
    const r = roadPaths[ns.ri], p = sampleRoad(r, ns.s), along = Math.cos(v.a) * p.tx + Math.sin(v.a) * p.ty;
    if (Math.abs(along) < .9 || r.oneway && along < 0) return false;
    v.driver = null; v.occupied = false; v.ai = { ...asTraffic(r, ns.s, along > 0 ? 1 : -1, v.type), speed: Math.max(0, v.speed) }; v.ai.lat = (v.y - p.y) * p.tx - (v.x - p.x) * p.ty;
    u.state = 'patrol'; return true;
  }
  // from out of sight: well away, and further still when it would be in front of you
  function spotFor(q, lo, hi, from = q) {
    const S = roadSpotNear(from.x, from.y, lo, hi, 60); if (!S || Math.hypot(S.p.x - q.x, S.p.y - q.y) < lo) return null;
    const { r, s, p } = S; if (inView(q, p.x, p.y)) return null;
    if (vehicles.some(o => Math.abs(o.x - p.x) < 70 && Math.abs(o.y - p.y) < 70)) return null;
    return { r, s, p };
  }
  function sendUnit(P, w) {
    // to where they last saw you, which may not be where you are
    const you = posOf(P), q = w.last; if (Math.hypot(you.x - q.x, you.y - q.y) > GONE - 800) return false;
    const S = spotFor(you, 1100, 2300, q); if (!S) return false;
    const { r, p } = S, dir = r.oneway || (q.x - p.x) * p.tx + (q.y - p.y) * p.ty > 0 ? 1 : -1, lat = r.width * .2 * dir;
    giveChase(newCar(w.level >= 3 && random() < .5 ? 'sport' : 'compact', p.x - p.ty * lat, p.y + p.tx * lat, Math.atan2(p.ty * dir, p.tx * dir)));
    return true;
  }
  function patrols(dt) {
    patrolT -= dt; if (patrolT > 0) return; patrolT = 4;
    for (const P of players.values()) {
      const q = posOf(P); if (of(P).level || units.filter(u => Math.hypot(u.v.x - q.x, u.v.y - q.y) < 4200).length >= PATROLS || !['city', 'town'].includes(W.settlementsNear({ x: q.x - 800, y: q.y - 800, w: 1600, h: 1600 })[0]?.kind)) continue;
      const S = spotFor(q, 1300, 3200); if (!S || S.r.kind === 'highway' || S.r.ist || S.r.ramp) continue;
      const { r, s, p } = S, dir = r.oneway ? 1 : random() < .5 ? 1 : -1, lat = r.width * .2 * dir;
      newCar('compact', p.x - p.ty * lat, p.y + p.tx * lat, Math.atan2(p.ty * dir, p.tx * dir), { ai: asTraffic(r, s, dir, 'compact') });
    }
  }

  // ---- driving
  // Where a unit wants to be. Somebody it can see: them. Otherwise where they were last seen, then the streets round it.
  function goal(u, P, w) {
    if (w.seen) { u.sweep = null; u.reached = null; return posOf(P); }
    const L = w.last; if (!L) return null;
    if (u.reached !== L) { if (Math.hypot(u.v.x - L.x, u.v.y - L.y) > 160) return L; u.reached = L; u.sweep = null; }
    if (P.inside && Math.hypot(P.x - L.x, P.y - L.y) < 200 && chasing().indexOf(u) < 2) return L;   // two wait at the door
    if (!u.sweep || Math.hypot(u.v.x - u.sweep.x, u.v.y - u.sweep.y) < 130) { const S = roadSpotNear(L.x, L.y, 250, 1000, 40); u.sweep = S ? { x: S.p.x, y: S.p.y } : { x: L.x, y: L.y }; }
    return u.sweep;
  }
  // by the roads: the next point of the way there, worked out again now and then
  function byRoad(u, T, dt) {
    const v = u.v; u.pathT -= dt;
    if (u.pathT <= 0 || !u.path.length) {
      u.pathT = 1.4 + random() * .5;
      const near = q => nearestRoadSample(q.x, q.y, 160) || nearestRoadSample(q.x, q.y, 600), a = near(v), b = near(T), route = a && b ? findRoute(a.ri, a.s, b.ri, b.s, 9000) : null;
      u.path = route ? W.routePoints(route, 60) : []; u.pi = 0;
    }
    const pts = u.path; while (u.pi < pts.length - 1 && Math.hypot(pts[u.pi].x - v.x, pts[u.pi].y - v.y) < 90 + Math.abs(v.speed) * .2) u.pi++;
    if (!pts.length) return null;
    // how sharp the corner is that comes next: it brakes for it
    const at = pts[u.pi], on = pts[Math.min(pts.length - 1, u.pi + 2)], turn = Math.abs(angleWrap(Math.atan2(on.ty, on.tx) - v.a));
    return { x: at.x, y: at.y, cap: turn > 1 ? 150 : turn > .5 ? 215 : 999, last: u.pi >= pts.length - 1 };
  }
  // what the driver does with the wheel and the pedals: towards (x, y) at `want`
  function command(u, x, y, want, dt) {
    const v = u.v, err = angleWrap(Math.atan2(y - v.y, x - v.x) - v.a), sp = Math.abs(v.speed);
    if (u.back > 0) { u.back -= dt; return { f: -1, s: -(Math.sign(err) || 1), h: v.a, run: false, hb: false, dn: false }; }
    if (want > 25 && sp < 14) { u.stuck += dt; if (u.stuck > .9) { u.stuck = 0; u.back = .8 + random() * .7; u.tries++; } } else u.stuck = Math.max(0, u.stuck - dt);
    if (Math.hypot(v.x - u.been.x, v.y - u.been.y) > 220) { u.been = { x: v.x, y: v.y }; u.tries = 0; }
    if (Math.abs(err) > 1.4) want = Math.min(want, 90);
    const f = want <= 0 ? 0 : v.speed < want - 6 ? 1 : v.speed > want + 40 ? -.8 : 0;
    return { f, s: clamp(err * 2.3, -1, 1), h: v.a, run: false, hb: want <= 0 || Math.abs(err) > 1.05 && sp > 160, dn: false };
  }
  // each unit's place round a suspect who has all but stopped: across the nose, at each side, behind
  const PLACES = [[1, .35], [.15, 1], [.15, -1], [-1, -.35], [1, -.9], [-1, .9]];
  function chase(u, k, P, w, dt) {
    const v = u.v, T = goal(u, P, w); if (!T) return command(u, v.x, v.y, 0, dt);
    const d = Math.hypot(T.x - v.x, T.y - v.y), car = w.seen ? P.vehicle : null, moving = car ? Math.abs(car.speed) : 0;
    const by = road.through(v, T); if (by) return command(u, by.x, by.y, by.cap, dt);
    const direct = d < 420 && clear(v.x, v.y, T.x, T.y);
    if (!direct) { const R = byRoad(u, T, dt); if (R && !(R.last && d < 260)) return command(u, R.x, R.y, R.cap, dt); }
    else u.pathT = 0;
    if (car && moving > 45) {   // on the move: up beside them and a little ahead, and lean on them
      const n = k % 2 ? 1 : -1, near = clamp(1 - d / 300, 0, 1), side = 15 * n * near, x = T.x + (car.vx || 0) * .35 - Math.sin(car.a) * side, y = T.y + (car.vy || 0) * .35 + Math.cos(car.a) * side;
      return command(u, x, y, moving + clamp(d * 1.1, 35, 260), dt);
    }
    const reach = car ? (TYPES[v.type].length + TYPES[car.type].length) / 2 + 6 : P.inside || !w.seen ? 60 : 55;
    if (d < reach) return command(u, T.x, T.y, 0, dt);
    let x = T.x, y = T.y;
    if (car && d < 200) { const [a, b] = PLACES[k % PLACES.length], ca = Math.cos(car.a), sa = Math.sin(car.a), L = TYPES[car.type].length * .5 + 14, Q = TYPES[car.type].width * .5 + 14; x += ca * a * L - sa * b * Q; y += sa * a * L + ca * b * Q; }
    return command(u, x, y, clamp((d - reach) * 1.5 + 22, 28, 999), dt);
  }
  function leave(u, dt) {
    const v = u.v; u.t += dt;
    if (u.t > 1.5 && rejoin(u)) return null;
    if (!u.sweep || Math.hypot(v.x - u.sweep.x, v.y - u.sweep.y) < 130) { const S = roadSpotNear(v.x, v.y, 500, 1500, 40); u.sweep = S ? { x: S.p.x, y: S.p.y } : { x: v.x + 900, y: v.y }; u.pathT = 0; }
    const R = byRoad(u, u.sweep, dt) || { ...u.sweep, cap: 100 };
    return command(u, R.x, R.y, Math.min(R.cap, 110), dt);
  }

  // ---- the state of it, each tick
  function watch(P, w, dt) {
    if (!P.inside) w.out = { x: posOf(P).x, y: posOf(P).y };
    if (!w.level) { w.heat = Math.max(0, w.heat - dt * .5); w.seen = false; w.hold = 0; return; }   // small things are forgotten
    const mine = chasing(), q = placeOf(P, w);
    w.spawnT -= dt; if (mine.length < UNITS[w.level] && w.spawnT <= 0) w.spawnT = sendUnit(P, w) ? 1.6 : .4;
    w.seen = !P.inside && (units.some(u => u.sees) || w.level >= BLOCK_STARS && road.blocks.some(B => B.sees) || w.level >= AIR_STARS && air.seen);
    if (w.seen) { w.last = { x: q.x, y: q.y }; w.unseen = 0; }
    else if (P.inside && Math.hypot(q.x - w.last.x, q.y - w.last.y) < 200 && mine.some(u => Math.hypot(u.v.x - q.x, u.v.y - q.y) < 600)) { /* they are outside, and they know: the clock stands still */ }
    else w.unseen += dt * (mine.some(u => Math.hypot(u.v.x - w.last.x, u.v.y - w.last.y) < 900) ? 1 : .5);   // half speed until somebody is there to look
    if (w.unseen > hideTime(w.level)) {
      w.level--; w.heat = w.level ? STAR_HEAT[w.level] + 4 : 0; w.unseen = 0;
      emit(P.id, { t: 'fx', k: 'stars', level: w.level });
      if (!w.level) { w.hold = 0; return; }
    }
    let held = false;
    for (const { v } of mine) {
      const d = Math.hypot(v.x - q.x, v.y - q.y); if (v.damage >= 1) continue;
      if (P.inside) { if (d < 130 && Math.abs(v.speed) < 30 && Math.hypot(q.x - w.last.x, q.y - w.last.y) < 200) { held = true; break; } continue; }
      if (Math.abs(vehicleFloorZ(v) - (P.vehicle ? vehicleFloorZ(P.vehicle) : footZ(P))) > 40) continue;   // on a roof above them
      const c = P.vehicle;
      if (c ? d < (TYPES[v.type].length + TYPES[c.type].length) / 2 + 16 && Math.abs(c.speed) < 25 : d < 85 && Math.abs(v.speed) < 40) { held = true; break; }
    }
    w.hold = held ? w.hold + dt * (P.vehicle ? 1 : P.inside ? .4 : 1.5) : Math.max(0, w.hold - dt * 2);
    if (w.hold > HOLD) { forget(P); caught(P); }
  }
  let scareT = 0, lookT = 0;
  function tick(dt) {
    for (const u of units.slice()) if (W.vehicleById.get(u.v.id) !== u.v || (u.state === 'patrol' && !u.v.ai)) { if (W.vehicleById.get(u.v.id) === u.v && !u.v.driver) abandon(u); else units.splice(units.indexOf(u), 1); }   // gone, or somebody else's now
    for (const id of wanted.keys()) if (!players.has(id)) wanted.delete(id);
    for (const u of units) { u.look -= dt; if (u.look <= 0) { u.look = .12; u.sees = false; for (const P of players.values()) if (sees(u.v, P, SIGHT(of(P).level))) u.sees = true; } }
    lookT -= dt; if (lookT <= 0) { lookT = .15; for (const B of road.blocks) B.sees = !B.over && [...players.values()].some(P => B.cars.some(c => sees(c, P, 800))); }
    let hunted = null;
    for (const P of players.values()) { watch(P, of(P), dt); if (of(P).level) hunted = P; }
    const q = hunted && placeOf(hunted, of(hunted)), level = hunted ? of(hunted).level : 0;
    const B = road.tick(dt, level >= BLOCK_STARS && hunted.vehicle && !W.AIR.has(hunted.vehicle.type) ? hunted : null); if (B) emit(hunted.id, { t: 'fx', k: 'roadblock', x: B.x, y: B.y });
    if (air.tick(dt, level >= AIR_STARS ? hunted : null, hunted && of(hunted))) emit(hunted.id, { t: 'fx', k: 'heli' });
    for (const v of sirens) if (v.bar !== 'on' || !players.has(v.driver) || v.damage >= 1) { sirens.delete(v); if (v.bar === 'on') v.bar = 'off'; }   // nobody at the wheel: it stops
    chasing().forEach((u, k) => {
      const v = u.v;
      if (!hunted) { standDown(u); return; }
      if (v.damage >= 1) { abandon(u); return; }
      const far = Math.hypot(v.x - q.x, v.y - q.y);
      if (far > GONE || (u.tries > 3 && far > 450 && !u.sees)) { remove(u); return; }   // left behind, or stuck where nobody sees it: another one comes
      drive(v, chase(u, k, hunted, of(hunted), dt), dt);
    });
    for (const u of units.slice()) if (u.state === 'leave') { if (u.t > 45 || farFromPlayers(u.v.x, u.v.y, 2600)) { if (farFromPlayers(u.v.x, u.v.y, 900)) { remove(u); continue; } } const c = leave(u, dt); if (c) drive(u.v, c, dt); }
    scareT -= dt; if (scareT <= 0) { scareT = .6; for (const v of loud()) if (Math.abs(v.speed) > 80) scarePeds(v, 130); }
    patrols(dt);
  }
  // the traffic makes way for a siren, whoever is driving it
  const loud = () => { const out = [...sirens]; for (const u of units) if (u.v.bar === 'on') out.push(u.v); return out; };
  const gives = (o, v) => o !== v && Math.abs(o.speed) > 60 && (o.x - v.x) ** 2 + (o.y - v.y) ** 2 < 57600;
  const yields = v => { for (const o of sirens) if (gives(o, v)) return true; for (const u of units) if (u.v.bar === 'on' && gives(u.v, v)) return true; return false; };
  // the horn of a police car is its siren. true: it was one
  function horn(P, v) {
    if (!v.mark || !v.bar) return false;
    if (v.bar === 'on') { v.bar = 'off'; sirens.delete(v); } else { v.bar = 'on'; sirens.add(v); scarePeds(v, 300); }
    toast(P, v.bar === 'on' ? 'Siren on.' : 'Siren off.'); return true;
  }
  function status(P, st) {
    const w = of(P); if (!w.level) return;
    st.police = { level: w.level, seen: w.seen, hide: clamp(w.unseen / hideTime(w.level), 0, 1), left: Math.ceil(hideTime(w.level) - w.unseen), hold: clamp(w.hold / HOLD, 0, 1), last: w.last, air: w.level >= AIR_STARS && air.v ? { x: air.v.spot.x, y: air.v.spot.y, on: air.seen } : null, door: !!P.inside && units.some(u => u.state === 'chase' && Math.hypot(u.v.x - placeOf(P, w).x, u.v.y - placeOf(P, w).y) < 600) };
  }
  return { report, forget, tick, status, yields, horn, isUnit, blocks: road.blocks, through: road.through, air, level: P => of(P).level, wantedOf: of, units, SOFT: .3 };   // SOFT: how much of a blow counts when one of the two is a police car: they lean on you, they don't wreck you
}
