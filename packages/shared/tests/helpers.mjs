// Set-up shared by the test files. Each file runs in its own process with its own world (world.js keeps
// one per process), so files run side by side; keep tests independent of each other and of file order.
import * as W from '../src/world.js';
import { initVehicleZ } from '../src/physics.js';
import { createSim } from '../src/sim.js';
import { createCampaign } from '../src/campaign.js';
import { FEEDERS } from '../src/grid.js';

// v21.0: a city with its lights on (the Blackout starts dark; most of these tests aren't about that)
export function litCity() { const c = createCampaign(W.worldSeed()); for (const f of FEEDERS) c.grid.feeders[f.id] = 'live'; return c; }

// A standalone copy of the spawn coupe (tests without a sim).
export function spawnCar() { const c = W.unitOf('S:0:0').parked.find(q => q.pk === W.SPAWN.pk), v = W.addVehicle(c.type, c.x, c.y, c.a, c.color); initVehicleZ(v); return v; }

export function offlineSim() {
  W.buildWorld('harbor-falcon-42', { render: false });
  const log = [];
  const sim = createSim({ offline: true, emit: (to, m) => log.push(m), random: W.rngFactory(1234), campaign: litCity() });
  const P = sim.addPlayer({ id: 'local', name: 'Tester' });
  let q = 0;
  const run = (cmd, n) => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30, ...cmd }]); sim.tick(1 / 30); } };
  const car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 18; P.y = car.y; sim.interact('local');
  return { sim, P, run, log };
}
export const put = (P, x, y, a = P.vehicle.a) => { Object.assign(P.vehicle, { x, y, a, z: undefined, speed: 0, vx: 0, vy: 0 }); P.x = x; P.y = y; };

// a building that stands on its own (no other within 20 m): its edges drop to the ground
// (15 m clear all round: since v17.6's denser streets few big roofs stand 20 m from everything)
export const alone = b => !W.buildings.some(o => o !== b && o.x < b.x + b.w + 150 && o.x + o.w > b.x - 150 && o.y < b.y + b.h + 150 && o.y + o.h > b.y - 150);
// Downtown traffic: a few AI cars on every grid street (streamed traffic starts further out).
export function gridTraffic(per) {
  for (const r of W.roadPaths) { if (!r || !r.grid) continue; for (let k = 0; k < per; k++) { const s = (k + .5) / per * r.len, p = W.sampleRoad(r, s), dir = k % 2 ? 1 : -1, lat = r.width * .2 * dir, v = W.addVehicle('compact', p.x - p.ty * lat, p.y + p.tx * lat, Math.atan2(p.ty * dir, p.tx * dir)); v.ai = { ri: r.index, s, dir, lat, speed: 60, cruise: 140, wait: 0, stun: 0, cool: 0, honk: 0 }; initVehicleZ(v); } }
}
// You start at the airport car park now; the street-crime tests want you (and your coupe) on a
// downtown pavement as before.
export function toDowntown(sim, P) {
  const d = W.layoutAt(0, 0).dtBox, ns = W.nearestRoadSample(d.x + d.w / 2, d.y + d.h / 2, 900), r = W.roadPaths[ns.ri], p = W.sampleRoad(r, ns.s), h = W.halfAt(r, ns.s);
  P.x = p.x - p.ty * (h + 14); P.y = p.y + p.tx * (h + 14); P.a = Math.atan2(p.ty, p.tx); P.z = undefined;
  const car = sim.pkMap.get(W.SPAWN.pk), s2 = Math.min(r.len, ns.s + 60), q = W.sampleRoad(r, s2), k = W.halfAt(r, s2) - 12.5;
  for (const v of W.vehicles) if (v !== car && Math.hypot(v.x - (q.x - q.ty * k), v.y - (q.y + q.tx * k)) < 60) { v.x += 2000; v.y += 2000; }
  if (car) Object.assign(car, { x: q.x - q.ty * k, y: q.y + q.tx * k, a: Math.atan2(q.ty, q.tx), z: undefined });
}
export function townSim(seed = 9) {
  W.buildWorld('harbor-falcon-42', { render: false });
  const log = []; const sim = createSim({ offline: true, emit: (to, m) => log.push(m), random: W.rngFactory(seed), campaign: litCity() });
  const P = sim.addPlayer({ id: 'local', name: 'T' }); let q = 0; toDowntown(sim, P);
  const run = (c, n) => { for (let i = 0; i < n; i++) { sim.queueCmds('local', [{ q: ++q, dt: 1 / 30, ...c }]); sim.tick(1 / 30); } };
  return { sim, P, run, log };
}

// Put the player's car on the street outside a car park's gate and steer it round the helix to
// the roof with a simple waypoint autopilot. Returns the highest level reached.
export function deckLap(sim, run, P, b) {
  const D = b.deck, v = P.vehicle, A = D.W / 4, B = D.W * 3 / 4, T = W.DECK_T;
  const out = W.deckXY(b, (D.g0 + D.g1) / 2, -60), inn = W.deckXY(b, (D.g0 + D.g1) / 2, 60);
  Object.assign(v, { x: out.x, y: out.y, a: Math.atan2(inn.y - out.y, inn.x - out.x), speed: 0, vx: 0, vy: 0, z: undefined, air: false, damage: 0 });
  const wp = [[(D.g0 + D.g1) / 2, A]];
  for (let k = 0; k < D.n; k++) wp.push([D.L - T - 40, A], [D.L - T / 2, A + 40], [D.L - T / 2, B - 40], [D.L - T - 20, B], [T + 20, B], [T / 2, B - 40], [T / 2, A + 40], [T + 40, A]);
  let wi = 0, top = 0;
  for (let t = 0; t < 30 * 240 && wi < wp.length; t++) {
    const q = W.deckXY(b, wp[wi][0], wp[wi][1]), dx = q.x - v.x, dy = q.y - v.y;
    if (Math.hypot(dx, dy) < 45) { wi++; continue; }
    const err = W.angleWrap(Math.atan2(dy, dx) - v.a);
    run({ f: Math.abs(v.speed) > 140 ? 0 : .7, s: Math.max(-1, Math.min(1, err * 2.2)) }, 1);
    top = Math.max(top, W.deckSurface(b, v.x, v.y, v.z ?? 0).level);
  }
  return top;
}

export const unitHashes = () => new Map(W.loadedUnits().map(u => [u.key, u.hash]));

export function segD(p, a, b) { const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)); return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t); }
