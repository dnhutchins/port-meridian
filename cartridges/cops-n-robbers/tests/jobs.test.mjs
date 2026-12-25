import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { createSim } from '#engine/sim';
import { ROBBERS } from '../index.js';
import { PAY } from '../jobs.js';

// v24.6: the jobs, one at a time, with the car put where it should be. (Driven for real: dev-tools/jobs.mjs.)
const SEED = 'harbor-falcon-42';
function game(saved = null) {
  W.usePlaces(ROBBERS.world); W.buildWorld(SEED, { render: false }); const out = [], kept = [];
  const sim = createSim({ emit: (to, m) => out.push(m), random: W.rngFactory(5), cartridge: ROBBERS, saved, onSave: s => kept.push(s) }), P = sim.addPlayer({ id: 1, profile: { cash: 0 } });
  const run = (s, until) => { for (let i = 0; i < s * 30; i++) { sim.police.units.length = 0; sim.tick(1 / 30); if (until?.()) return true; } return false; }; run(1);
  const car = W.vehicles.filter(v => v.dormant && v.type === 'compact' && !v.sale).sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0];
  const aboard = () => { Object.assign(P, { x: car.x + 20, y: car.y, z: undefined }); run(.1); sim.interact(1); assert.equal(P.vehicle, car); };
  const put = q => { Object.assign(car, { x: q.x, y: q.y, z: undefined, speed: 0, vx: 0, vy: 0 }); run(.1); }, job = kind => sim.act(1, { t: 'job', kind });
  return { sim, P, car, out, kept, run, put, job, aboard, J: () => sim.statusFor(1).job, said: () => out.filter(m => m.t === 'toast').map(m => m.text).join(' | ') };
}

test('a job needs a car, no police, and no other job; parcels and fares pay, more for the quick, and are kept', () => {
  const { sim, P, car, kept, put, run, job, aboard, J, said } = game(); job('courier'); assert.equal(J(), undefined); assert.match(said(), /needs wheels/); aboard();
  sim.police.report(P, 25, 'x', { alarm: true }); job('courier'); assert.equal(J(), undefined, 'not while they are after you'); sim.police.forget(P);
  job('courier'); job('taxi'); assert.equal(J().kind, 'courier', 'one at a time'); assert.ok(run(5, () => J().phase === 'carry')); const { pay, x, y } = J();
  sim.police.report(P, 25, 'x', { alarm: true }); put({ x, y }); assert.equal(P.cash, 0, 'nor is anything handed over'); assert.match(said(), /police watching/); sim.police.forget(P); run(.1);
  assert.ok(P.cash > pay, 'and something for the time'); assert.equal(kept.at(-1).takings.courier.cash, P.cash); assert.equal(J().phase, 'wait', 'the next one comes'); job('leave'); assert.equal(J(), undefined);
  job('taxi'); assert.ok(run(20, () => J().phase === 'pickup'), 'somebody waves'); const p = W.peds.find(q => q.fare); const had = P.cash; put({ x: p.x + 30, y: p.y }); assert.ok(p.hidden, 'in the car'); assert.equal(J().phase, 'ride');
  put(J()); assert.ok(P.cash > had); assert.ok(!p.hidden && !p.fare, 'and out again'); assert.equal(kept.at(-1).takings.taxi.n, 1);
  assert.ok(run(20, () => J().phase === 'pickup')); const q = W.peds.find(o => o.fare); put({ x: q.x + 30, y: q.y }); job('leave'); assert.ok(!q.hidden && !q.fare, 'nobody is left in the car'); assert.ok(!W.peds.some(o => o.fare)); void car;
});

test('a diner has an order for whoever pulls up, once; it goes cold', () => {
  const { P, put, run, aboard, J, said } = game(); aboard(); const b = W.buildings.find(q => q.model === 'diner'), d = W.shopDoor(b, P.x, P.y);
  put(d); assert.ok(run(3, () => J())); assert.equal(J().kind, 'food'); const { t } = J(); run(t + 1); assert.equal(J(), undefined); assert.match(said(), /gone cold/); run(4); assert.equal(J(), undefined, 'not again until you come back'); assert.equal(P.cash, 0);
});

test('a race: from its flag, held on the line, checkpoint by checkpoint; the best time is kept, and carried on from a save', () => {
  const g = game(), { sim, P, car, out, kept, put, run, job, aboard, J, said } = g; aboard(); job('race'); assert.equal(J(), undefined); assert.match(said(), /chequered flag/);
  const R = W.RACES[0]; put(R); job('race'); assert.equal(J().phase, 'ready'); const x = car.x; for (let i = 0; i < 30; i++) { sim.queueCmds(1, [{ q: i + 1, dt: 1 / 30, f: 1, s: 0, h: 0 }]); sim.tick(1 / 30); } assert.equal(car.x, x, 'held'); sim.interact(1); assert.equal(P.vehicle, car, 'and in the car');
  assert.ok(run(3, () => J().phase === 'run')); const lap = wait => { for (const c of R.checkpoints) { run(wait); put(c); } }; lap(1);
  assert.equal(J(), undefined); assert.equal(P.cash, PAY.race); assert.equal(out.filter(m => m.k === 'check').length, R.checkpoints.length - 1); const first = kept.at(-1).best[`race:${R.id}`]; assert.equal(first.splits.length, R.checkpoints.length);
  put(R); job('race'); run(3.1); lap(2); assert.equal(kept.at(-1).best[`race:${R.id}`].t, first.t, 'slower: the old one stands'); assert.ok(out.filter(m => m.k === 'check').at(-1).diff > 0);
  put(R); job('race'); run(3.1); sim.interact(1); assert.equal(P.vehicle, null); run(11); assert.equal(J(), undefined, 'out of the car, and out of the race');
  const again = game(kept.at(-1)); assert.equal(again.sim.statusFor(1).records.best[`race:${R.id}`].t, first.t); assert.deepEqual(game({ ...kept.at(-1), seed: 'elsewhere' }).sim.statusFor(1).records.best, {}, 'another city’s are not this one’s');
});

test('the getaway: three stars; lose them all for the money, or half of it when time runs out; an arrest ends it', () => {
  const { sim, P, kept, run, job, aboard, J, said } = game(); aboard(); job('getaway'); assert.equal(sim.police.level(P), 3); sim.police.forget(P); run(.1); assert.equal(P.cash, PAY.getaway); assert.ok(kept.at(-1).best.getaway.t > 0); assert.equal(J(), undefined);
  job('getaway'); sim.jobs.of(P).t = .05; run(.1); assert.equal(P.cash, PAY.getaway + PAY.late); assert.ok(sim.police.level(P), 'and they are still after you'); sim.police.forget(P);
  job('getaway'); const w = sim.police.wantedOf(P); w.hold = 9; for (let i = 0; i < 90 && J(); i++) { w.hold = 9; sim.tick(1 / 30); } assert.match(said(), /Arrested/); assert.equal(J(), undefined);
});

test('the derby: three cars in the yard that go for each other and for you; the last one running wins', () => {
  const { sim, P, car, run, put, job, aboard, J, said } = game(); aboard(); const Y = W.nearestYard(car.x, car.y), mid = { x: Y.x + Y.w / 2, y: Y.y + 200 };
  job('derby'); assert.equal(J().phase, 'go'); put(mid); assert.equal(J().phase, 'ready'); assert.ok(run(4, () => J().phase === 'run')); const rivals = sim.jobs.of(P).rivals; assert.equal(rivals.length, 3);
  assert.ok(run(30, () => rivals.filter(u => u.v.damage > .05).length > 1), 'they mean it'); assert.ok(rivals.every(u => W.inRect(u.v.x, u.v.y, Y, 300)), 'in the yard'); assert.equal(sim.cartridge.crashed(car, rivals[0].v, 100, car) > 1, true, 'and a hit there tells');
  for (const u of rivals) u.v.damage = 1; car.damage = 0; run(.1); assert.equal(P.cash, PAY.derby); assert.ok(rivals.every(u => !u.v.driver)); assert.equal(sim.cartridge.crashed(car, rivals[0].v, 100, car), 1);
  job('derby'); put(mid); run(3.2); put({ x: Y.x - 900, y: Y.y }); run(6); assert.equal(J(), undefined); assert.match(said(), /left the yard/);
});
