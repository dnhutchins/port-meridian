// Port Meridian: cars that burn and explode (v25.15, docs/CAR-PHYSICS-DESIGN.md).
//
// A car lying on its roof or side, or smashed up completely, catches fire. Four to five seconds later it explodes: what is near is
// thrown, dented or set alight in its turn. What is left is a burnt shell. Aircraft and cars on a tow truck's hook don't burn.
//
// On a car: v.fire, seconds it has burnt; v.fuse, when it goes; v.burnt, afterwards; v.embers, seconds the shell still burns for.
import * as W from './world.js';
import { crashDamage, vehicleFloorZ, footZ } from './physics.js';
import { strike, startBody, SHAPE } from './car-body.js';

const { TYPES, AIR, clamp } = W;
export const FUSE = 4, FUSE_MORE = 1, OVER_FOR = .5;        // it burns for 4 to 5 seconds; it lies on its roof this long before it starts
export const BLAST = { reach: 130, throw: 145, hurt: 1.5, near: 48, kill: 52, people: 105, props: 75 };   // world units (10 to a metre)
export const FARE_HOME = 150, REBUILD = .22;                // what waking up costs, and rebuilding a car of your own, over its price
const EMBERS = 25;

export function createFires({ vehicles, peds, players, random, emit, toast, scarePeds, knockProp, isDown, driverOut, hurt, price }) {
  const burns = v => !!SHAPE[v.type] && !AIR.has(v.type) && !v.burnt && !v.towed && !v.service;
  const near = (v, r, m) => emit({ near: { x: v.x, y: v.y, r } }, m);
  function ignite(v) {
    if (!burns(v) || v.fire !== undefined) return false;
    v.fire = 0; v.fuse = FUSE + random() * FUSE_MORE; scarePeds(v, 260);
    near(v, 2600, { t: 'fx', k: 'fire', id: v.id });
    const P = players.get(v.driver); if (P) toast(P, v.over ? 'It’s on fire! Press E and get away from it.' : 'Your car’s on fire! Get out and get away from it.');
    else { if (v.ai) { v.ai = null; v.aboard = true; } driverOut(v); }
    return true;
  }
  // how far a point is from a car's bodywork
  const gap = (v, x, y) => { let d = Infinity; for (const c of W.vehCircles(v)) d = Math.min(d, Math.hypot(x - c.x, y - c.y) - c.r); return Math.max(0, d); };
  function explode(v) {
    const z = vehicleFloorZ(v), at = players.get(v.driver) || null, by = players.get(v.blame) || at;
    v.fire = undefined; v.burnt = true; v.over = false; v.damage = 1; v.body = 1; v.embers = EMBERS; v.ai = null; v.transient = true; v.idleT = 0; v.bar = v.bar ? 'off' : v.bar;
    near(v, 9000, { t: 'fx', k: 'explode', id: v.id, x: v.x, y: v.y, z });
    if (at) hurt(at, true, v);
    for (const P of players.values()) if (v.owner === P.id) {   // your own: not lost
      const cost = Math.min(P.cash, Math.round((price[v.type] || 1500) * REBUILD / 10) * 10); P.cash -= cost; P.dirty = true; if (P.ownedCarId === v.id) P.ownedCarId = null; v.owner = null;
      toast(P, `Your ${TYPES[v.type].label} is a wreck. The garage will rebuild it for $${cost}: have it delivered from there.`);
    }
    // up it goes
    startBody(v); if (v.rb) { v.vz = Math.max(v.vz || 0, 0) + 70 + random() * 25; for (let k = 0; k < 3; k++) v.rb.w[k] += (random() - .5) * 2.6; v.rb.rest = 0; }
    // the other cars
    for (const o of vehicles) {
      if (o === v || o.towed || (o.alt || 0) > 60 || Math.abs(o.x - v.x) > BLAST.reach + 80 || Math.abs(o.y - v.y) > BLAST.reach + 80 || Math.abs(vehicleFloorZ(o) - z) > 30) continue;
      const d = Math.min(gap(o, v.x, v.y) - TYPES[v.type].width / 2, Math.hypot(o.x - v.x, o.y - v.y)), k = 1 - Math.max(0, d) / BLAST.reach; if (k <= 0) continue;
      const dx = o.x - v.x, dy = o.y - v.y, l = Math.hypot(dx, dy) || 1, dv = BLAST.throw * k * k / TYPES[o.type].mass;
      if (AIR.has(o.type)) { crashDamage(o, 500 * k); continue; }
      o.blame ??= v.blame; if (v.blame === undefined && at) o.blame = at.id;
      o.body = 1 * Math.max(o.body || 0, k); if (!o.burnt) o.damage = Math.min(1, o.damage + BLAST.hurt * clamp(1 - Math.max(0, d) / BLAST.near, 0, 1));
      if (dv > 14) {
        if (o.ai) o.ai.stun = Math.max(o.ai.stun, 2.5);
        o.vx += dx / l * dv; o.vy += dy / l * dv; const w = TYPES[o.type].width / 2; if (dv > 40) strike(o, dx / l * dv, dy / l * dv, { x: o.x - dx / l * w, y: o.y - dy / l * w }, 3, .45);
        o.speed = o.vx * Math.cos(o.a) + o.vy * Math.sin(o.a); o.idleT = 0;
      }
    }
    // people: thrown down, and up again later (nobody in this city is killed by it)
    for (const p of peds) {
      if (p.hidden) continue; const dx = p.x - v.x, dy = p.y - v.y, d = Math.hypot(dx, dy); if (d > BLAST.people || Math.abs((p.z ?? W.groundZ(p.x, p.y)) - z) > 30) continue;
      const k = 1 - d / BLAST.people; p.down = 5 + random() * 3; p.panic = 0; p.dvx = dx / (d || 1) * (60 + 190 * k); p.dvy = dy / (d || 1) * (60 + 190 * k);
    }
    scarePeds(v, 700);
    W.propsNear(v.x, v.y, BLAST.props, p => { const dx = p.x - v.x, dy = p.y - v.y, d = Math.hypot(dx, dy); if (d < BLAST.props && !isDown(p.id)) { const s = 190 * (1 - d / BLAST.props) + 45; knockProp(p, dx / (d || 1) * s, dy / (d || 1) * s, s, null); } });
    for (const P of players.values()) {
      if (P === at || P.inside || P.riding || P.vehicle || P.dead) continue;
      const dx = P.x - v.x, dy = P.y - v.y, d = Math.hypot(dx, dy), g = gap(v, P.x, P.y); if (Math.abs(footZ(P) - z) > 40 || d > BLAST.reach) continue;
      if (g < BLAST.kill) hurt(P, true, v); else { const k = 1 - g / BLAST.reach; hurt(P, false, v); P.vx += dx / d * 260 * k; P.vy += dy / d * 260 * k; P.z = footZ(P) + .5; P.vz = 95 * k; }
    }
    return by;
  }
  // once a tick. gone(v, P): one has gone up, and P is to blame for it (or null)
  function tick(dt, gone) {
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v.fire !== undefined) { v.fire += dt; if (v.towed) { v.fire = undefined; continue; } if (v.fire >= v.fuse) { const by = explode(v); gone?.(v, by); } continue; }
      if (v.embers > 0) { v.embers -= dt; continue; }
      if (v.damage >= 1 && burns(v)) { ignite(v); continue; }
      if (v.over && burns(v)) { v.overT = (v.overT || 0) + dt; if (v.overT > OVER_FOR) ignite(v); } else if (v.overT) v.overT = 0;
    }
  }
  return { tick, ignite, explode, burning: v => v.fire !== undefined };
}
