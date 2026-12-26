import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { createSim } from '#engine/sim';
import { ROBBERS, FINE_MIN, TILL_REST } from '../index.js';

// v24.1: which acts are crimes, the tills and the fine. (The chase itself: police.test.mjs, and dev-tools/chase.mjs on more seeds.)
function game(cash = 200) {
  W.usePlaces(ROBBERS.world); W.buildWorld('harbor-falcon-42', { render: false }); const out = [];
  const sim = createSim({ emit: (to, m) => out.push(m), random: W.rngFactory(5), cartridge: ROBBERS }), P = sim.addPlayer({ id: 1, profile: { cash } });
  const run = (s, until) => { for (let i = 0; i < s * 30; i++) { sim.tick(1 / 30); if (until?.()) return true; } return false; }; run(1);
  const put = q => { if (P.vehicle) { P.vehicle.driver = null; P.vehicle.occupied = false; P.vehicle = null; } P.inside = null; Object.assign(P, { x: q.x, y: q.y, z: undefined, vx: 0, vy: 0 }); run(.1); };
  return { sim, P, out, run, put, police: sim.police, said: () => out.filter(m => m.t === 'toast').map(m => m.text).join(' | ') };
}
const shop = P => W.buildings.filter(b => W.doorsOf(b).length && W.interiorFor(b, W.doorsOf(b)[0])?.till).sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0];
const nobody = () => { for (const p of W.peds) p.hidden = true; };

test('a till: money and an alarm, once; the shutters come down; whoever waits is arrested and let go at City Hall, a fine poorer', () => {
  const { sim, P, out, run, put, police, said } = game(), b = shop(P), door = W.doorPost(b, W.doorsOf(b)[0]); put(door); nobody();
  sim.interact(1); assert.ok(P.inside, 'the door is open'); assert.match(said(), /till is at the counter/); sim.interact(1); assert.equal(P.cash, 200, 'not from the door');
  sim.interact(1); const I = P.inside?.I || W.interiorFor(b, W.doorsOf(b)[0]); if (!P.inside) sim.interact(1);
  Object.assign(P, { ix: I.till.x, iy: I.till.y }); sim.interact(1); const got = P.cash - 200; assert.ok(got >= 120 && got <= 380, `$${got}`); assert.equal(police.level(P), 2); assert.ok(out.some(m => m.k === 'till' && m.take === got));
  assert.equal(sim.statusFor(1).police.level, 2); sim.rail(1, { op: 'go', to: 'x' }); assert.match(said(), /your face is on the screen/);
  sim.interact(1); assert.equal(P.cash, 200 + got, 'once'); assert.match(said(), /empty/);
  assert.ok(run(60, () => out.some(m => m.k === 'arrest')), 'they come in for whoever stays'); assert.equal(P.cash, 200 + got - FINE_MIN); assert.ok(!P.inside && !P.vehicle && !police.level(P));
  const C = W.nearestCivic(P.x, P.y); if (C) assert.ok(Math.hypot(C.x + C.w / 2 - P.x, C.y + C.h / 2 - P.y) < 1600); assert.ok(!W.hitBuilding(P.x, P.y, 6, 6), 'on the pavement');
  put(door); sim.interact(1); assert.ok(!P.inside); assert.match(said(), /shutters are down/); sim.elapsed += TILL_REST; sim.interact(1); assert.ok(P.inside, 'open again');
});

test('cars: a parked one is nobody’s business, one with a driver is a crime when it is seen, a police car always is', () => {
  const { sim, P, put, police } = game(); nobody(); const parked = W.vehicles.find(v => v.dormant && v.type === 'compact' && !v.sale); put({ x: parked.x + 22, y: parked.y }); sim.interact(1); assert.ok(P.vehicle); assert.equal(police.level(P), 0);
  const take = mark => { const c = W.vehicles.find(v => v.ai && !v.mark && !v.ai.exit && !W.roadPaths[v.ai.ri].raised && Math.hypot(v.x - P.x, v.y - P.y) > 200); put({ x: c.x + 500, y: c.y }); nobody(); Object.assign(P, { x: c.x - Math.sin(c.a) * 18, y: c.y + Math.cos(c.a) * 18, z: undefined }); if (mark) c.mark = 'POLICE'; sim.interact(1); assert.equal(P.vehicle?.type, c.type); };
  police.units.splice(0); take(false); assert.equal(police.level(P), 0, 'nobody saw'); police.forget(P); take(true); assert.equal(police.level(P), 2);
  police.forget(P); const c = P.vehicle; c.bar = 'off'; sim.horn(1); assert.equal(c.bar, 'on', 'its siren (v24.2)'); sim.horn(1); c.speed = 0; c.vx = c.vy = 0; sim.interact(1); assert.equal(P.vehicle, null); sim.interact(1); assert.equal(P.vehicle, c); assert.equal(police.level(P), 0, 'stolen once, not each time you get in');
});

test('people, other cars and a test drive that never comes back', () => {
  const { sim, P, run, put, police, said } = game(); police.units.splice(0); nobody();
  const sale = W.vehicles.find(v => v.sale && v.type !== 'bus'); assert.ok(sale, 'a dealer in town'); put({ x: sale.x + 22, y: sale.y }); sim.interact(1); const v = P.vehicle; assert.ok(v && v.sale, 'a test drive'); assert.equal(police.level(P), 0);
  v.x = v.saleHome.x + 900; run(.1); assert.equal(police.level(P), 1); assert.match(said(), /called the police/); assert.equal(v.sale, 0);
  police.forget(P); const hooks = sim.cartridge, ped = W.peds[0]; Object.assign(ped, { hidden: false, down: 0, x: v.x + 60, y: v.y }); hooks.hitPed(P, ped); assert.equal(police.level(P), 1, 'hit and run, and a witness');
  police.forget(P); const car = { type: 'compact', ai: {}, driver: null, x: 0, y: 0 }; for (let i = 0; i < 20; i++) hooks.crashed(v, car, 200, v); assert.equal(police.level(P), 0, 'a knock in the traffic: only police mind'); assert.equal(hooks.crashed(v, car, 200, v), 1);
});

test('no story in it, and no save to trip over', () => { const { sim } = game(), st = sim.statusFor(1); for (const k of ['campaign', 'scene', 'combat', 'police']) assert.equal(st[k], undefined, k); });
