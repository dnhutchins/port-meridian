// Roadblocks (v24.2, docs/LOOKS-AND-ROBBERS-DESIGN.md), a part of the police kit: cars standing across the road ahead of
// somebody who is driving away, lights going, with one gap in the row. police.js makes it and says for whom.
import * as W from '#engine/world';

const { TYPES, vehicles, roadPaths, clamp, sampleRoad, nearestRoadSample } = W;
export const BLOCK_LIFE = 75;                 // seconds one stands
const AGAIN = 20, MOST = 2, APART = 900, ON_ROAD = 60;

// car(type, x, y, a): a police car standing there, its lights on. inView(q, x, y): would q see it appear?
export function createBlocks({ random, dropVehicle, farFromPlayers }, { car, inView }) {
  const blocks = [];
  // The place on the road you are on, or else on whichever road lies the way you are going
  function spot(q, h, d) {
    const on = nearestRoadSample(q.x, q.y, ON_ROAD);
    if (on) { const r = roadPaths[on.ri], p = sampleRoad(r, on.s), s = on.s + (Math.cos(h) * p.tx + Math.sin(h) * p.ty > 0 ? d : -d); if (s > 60 && s < r.len - 60) return { r, s }; }
    const ns = nearestRoadSample(q.x + Math.cos(h) * d, q.y + Math.sin(h) * d, 320); return ns && { r: roadPaths[ns.ri], s: ns.s };
  }
  function place(P) {
    if (W.raisedAt(P.vehicle.x, P.vehicle.y, P.vehicle.z)) return null;   // (v25.4) none on the expressway or for somebody up there
    const v = P.vehicle, h = Math.atan2(v.vy, v.vx), S = spot(v, h, clamp(1000 + Math.abs(v.speed) * 2.2, 1000, 1900) * (.8 + random() * .4)); if (!S) return null;
    const { r, s } = S; if (r.ist || r.ramp || r.len < 200 || s < 60 || s > r.len - 60 || r.junctions.some(j => Math.abs(j.s - s) < (roadPaths[j.to]?.half || 30) + 50)) return null;
    const p = sampleRoad(r, s), a = Math.atan2(p.ty, p.tx);
    if (Math.hypot(p.x - v.x, p.y - v.y) < 700 || inView(v, p.x, p.y) || W.areaKind(p.x, p.y) === 'airport' || blocks.some(B => Math.hypot(B.x - p.x, B.y - p.y) < APART)) return null;
    if (vehicles.some(o => !(o.alt > 20) && Math.abs(o.x - p.x) < r.width / 2 + 40 && Math.abs(o.y - p.y) < r.width / 2 + 40)) return null;
    // nose to tail across the road, each a little askew. A wide road has a gap in the row; on a narrow one it is the pavement
    const n = Math.max(2, Math.round(r.width / (TYPES.compact.length * .95))), at = i => -r.width / 2 + r.width * (i + .5) / n, open = n > 2 ? Math.floor(random() * n) : -1, cars = [];
    for (let i = 0; i < n; i++) if (i !== open) cars.push(car(n > 3 && i % 3 === 2 ? 'van' : 'compact', p.x - p.ty * at(i), p.y + p.tx * at(i), a + Math.PI / 2 + (i % 2 ? .35 : -.35)));
    const gap = open >= 0 ? at(open) : (random() < .5 ? 1 : -1) * (r.width / 2 + 16), B = { x: p.x, y: p.y, tx: p.tx, ty: p.ty, half: r.width / 2, gap, cars, t: 0, over: false };
    blocks.push(B); return B;
  }
  // `run`: whoever is driving away from four stars, or null
  let wait = 4;
  function tick(dt, run) {
    let made = null;
    if (!run) wait = 4; else if ((wait -= dt) <= 0) { wait = .7; if (Math.abs(run.vehicle.speed) > 90 && blocks.filter(B => !B.over).length < MOST && (made = place(run))) wait = AGAIN; }
    for (const B of blocks.slice()) {
      B.t += dt; for (const c of B.cars) if (c.driver) c.bar = 'off';
      B.cars = B.cars.filter(c => !c.driver && W.vehicleById.get(c.id) === c);   // (one may have been taken)
      if (!B.over && (B.t > BLOCK_LIFE || !run && B.t > 12)) { B.over = true; for (const c of B.cars) { c.bar = 'off'; c.occupied = false; } }
      if (B.over && farFromPlayers(B.x, B.y, 1600) || !B.cars.length) { for (const c of B.cars) dropVehicle(c); blocks.splice(blocks.indexOf(B), 1); }
    }
    return made;
  }
  // A police driver on the way to T with a roadblock between: the point to steer for, before the gap and then past it
  function through(v, T) {
    for (const B of blocks) {
      const dx = v.x - B.x, dy = v.y - B.y; if (dx * dx + dy * dy > 90000) continue;
      const u = dx * B.tx + dy * B.ty, w = (T.x - B.x) * B.tx + (T.y - B.y) * B.ty, lat = -dx * B.ty + dy * B.tx; if (u * w > 0 && Math.abs(u) > 30 || Math.abs(lat) > B.half + 60) continue;
      const side = Math.sign(u) || 1, to = Math.abs(u) > 75 && Math.abs(lat - B.gap) > 10 ? side * 62 : -side * 70;
      return { x: B.x + B.tx * to - B.ty * B.gap, y: B.y + B.ty * to + B.tx * B.gap, cap: 110 };
    }
    return null;
  }
  return { tick, through, blocks, has: v => blocks.some(B => B.cars.includes(v)) };
}
