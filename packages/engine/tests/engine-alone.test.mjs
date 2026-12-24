import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '#engine/world';
import { createSim } from '#engine/sim';

// v23.0: the engine without a story, and the places it asks a cartridge (docs/CARTRIDGE-DESIGN.md).
const SEED = 'harbor-falcon-42', run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
function game(cartridge, extra = {}) {
  W.buildWorld(SEED, { render: false }); const out = [];
  const sim = createSim({ emit: (to, m) => out.push(m), random: W.rngFactory(5), cartridge, ...extra });
  return { sim, P: sim.addPlayer({ id: 1, profile: { cash: 900 } }), out, said: () => out.filter(m => m.t === 'toast').map(m => m.text).join(' | ') };
}

test('the engine imports no story: nothing sim.js reaches is a story module', () => {
  const seen = new Set(), walk = f => { if (seen.has(f)) return; seen.add(f); for (const m of readFileSync(new URL('../src/' + f, import.meta.url), 'utf8').matchAll(/from '\.\/([\w-]+\.js)'/g)) walk(m[1]); };
  walk('sim.js'); assert.ok(seen.has('world.js') && seen.has('physics.js'));
  for (const f of seen) assert.doesNotMatch(readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), /#kits|#cartridges|cartridges\//, `${f} reaches out of the engine`);
  // (v23.1) nor does the generator know the story's places by name
  for (const f of ['world.js', 'interiors.js', 'parcels.js']) assert.doesNotMatch(readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), /annex|relaySite|exchangeSite|isExchange|switchPick|blackout/i, f);
});

test('alone: the power is on, the clock moves, the streets are busy, and nothing speaks of a campaign', () => {
  const { sim, P, said } = game(undefined), t = sim.clock; run(sim, 4);
  assert.ok(sim.clock > t + 2, 'the night passes'); sim.skipHour(1); assert.match(said(), /skipped one hour/);
  assert.ok(W.vehicles.some(v => v.ai && v.speed > 20), 'traffic'); assert.ok(W.peds.length > 0, 'people');
  sim.rail(1, { op: 'go', to: 'x' }); assert.match(said(), /Tickets are sold/, 'the trains run'); sim.garage(1, { op: 'paint' }); assert.doesNotMatch(said(), /OFFLINE|feeder/);
  const st = sim.statusFor(1); for (const k of ['campaign', 'scene', 'combat', 'under', 'actors']) assert.ok(!(k in st), k); assert.equal(sim.campaign, undefined);
  const b = W.buildings.find(q => W.interiorKindOf(q) === 'office' && W.doorsOf(q).length), d = W.doorPost(b); Object.assign(P, { x: d.x, y: d.y }); sim.interact(1); assert.ok(P.inside, 'in by a door'); assert.match(said(), /Walk out the door to leave/);
});

test('a cartridge: saved state in and out, and each hook is asked where the design says', () => {
  let saved = null, engine = null; const asked = new Set(), note = (k, v) => (...a) => { asked.add(k); return typeof v === 'function' ? v(...a) : v; }; let hold = false, away = false;
  const cart = { id: 'toy', name: 'Toy', api: 1, createSim(E, s, save) { engine = E; saved = s; save({ n: 2 }); return {
    service: note('service', id => ({ state: id === 'transit' ? 'offline' : 'online', why: 'NO TRAINS TODAY' })), commands: note('commands', false), interact: note('interact', false), use: note('use', true),
    doorText: note('doorText', 'A TOY DOOR'), noSkip: note('noSkip', 'NO.'), clockHeld: note('clockHeld', true), holdsWorld: note('holdsWorld', () => hold), tick: note('tick'), status: note('status', (P, st) => { st.toy = P.id; }),
    trafficStops: note('trafficStops', true), away: note('away', () => away) }; } };
  let out2 = null; const { sim, P, said } = game(cart, { saved: { n: 1 }, onSave: s => { out2 = s; } });
  assert.deepEqual(saved, { n: 1 }); assert.deepEqual(out2, { n: 2 }); assert.ok(engine.players.has(1)); assert.equal(sim.statusFor(1).toy, 1);
  const t = sim.clock; run(sim, 6); assert.equal(sim.clock, t, 'it holds the clock'); assert.ok(Math.abs(engine.elapsed - 6) < .01, 'not the time');
  for (const v of W.vehicles) if (v.ai) assert.ok(Math.abs(v.speed) < 1, 'its traffic stops');
  hold = true; const at = W.peds.map(p => p.x + p.y); run(sim, 1); assert.deepEqual(W.peds.map(p => p.x + p.y), at, 'the world stands still'); hold = false;
  sim.rail(1, { op: 'go', to: 'x' }); assert.match(said(), /NO TRAINS TODAY/); sim.skipHour(1); assert.match(said(), /NO\./); sim.interact(1); assert.ok(!P.vehicle && !P.inside, 'use took the key');
  sim.callTow(1); assert.match(said(), /no tow needed/); const n = said().length; away = true; sim.callTow(1); assert.equal(said().length, n, 'away: no tow');
  for (const k of ['service', 'commands', 'interact', 'use', 'noSkip', 'clockHeld', 'holdsWorld', 'tick', 'status', 'trafficStops', 'away']) assert.ok(asked.has(k), k);
});

test('v24.1: what is taken, who is hit, who drove into whom, a door that is shut, giving way; and a car with a driver of its own', () => {
  const log = [], cart = { id: 'toy', name: 'Toy', api: 1, createSim(E) { cart.E = E; return { took: (P, v, jacked) => log.push(['took', v.id, jacked]), hitPed: P => log.push(['hitPed', P.id]), crashed: (a, b, speed, by) => { log.push(['crashed', by.id, speed > 45]); return 0; }, mayEnter: () => 'SHUT.', yields: () => cart.give }; } };
  const { sim, P, said } = game(cart); run(sim, 1); const E = cart.E;
  const b = W.buildings.find(q => W.interiorKindOf(q) === 'office' && W.doorsOf(q).length), d = W.doorPost(b); Object.assign(P, { x: d.x, y: d.y, z: undefined }); sim.interact(1); assert.ok(!P.inside); assert.match(said(), /SHUT\./);
  const c = W.vehicles.find(v => v.dormant && v.type === 'compact' && !v.sale); Object.assign(P, { x: c.x + 20, y: c.y, z: undefined }); sim.interact(1); assert.deepEqual(log.pop(), ['took', P.vehicle.id, false]);
  // a road with room: one car standing, one driven into it by a driver who is no player
  const S = W.roadSpotNear(W.SPAWN.x, W.SPAWN.y, 600, 3000, W.rngFactory(2), 200, r => r.len > 900), a = Math.atan2(S.p.ty, S.p.tx), at = k => ({ x: S.p.x + S.p.tx * k, y: S.p.y + S.p.ty * k });
  for (const v of W.vehicles.slice()) if (v !== P.vehicle && Math.hypot(v.x - S.p.x, v.y - S.p.y) < 500) E.dropVehicle(v);
  const q = at(60), o = at(0), stand = E.spawnVehicle('van', q.x, q.y, a, '#fff'), goes = E.spawnVehicle('compact', o.x, o.y, a, '#fff', { driver: 'toy:1', occupied: true, vx: S.p.tx * 200, vy: S.p.ty * 200, speed: 200 });
  for (let i = 0; i < 20 && !log.some(l => l[0] === 'crashed'); i++) { E.drive(goes, { f: 1, s: 0 }, 1 / 30); sim.tick(1 / 30); } assert.deepEqual(log.find(l => l[0] === 'crashed'), ['crashed', goes.id, true]); assert.ok(!goes.damage && !stand.damage, 'it said how much of the blow counts');
  const ped = W.peds[0], v = P.vehicle; Object.assign(ped, { hidden: false, down: 0 }); Object.assign(v, { x: ped.x, y: ped.y, z: undefined }); v.speed = 90; sim.tick(1 / 30); assert.ok(log.some(l => l[0] === 'hitPed'));
  const flow = () => { const n = W.vehicles.filter(w => w.ai && !w.ai.exit); return n.reduce((s, w) => s + w.ai.speed / w.ai.cruise, 0) / n.length; }; run(sim, 3); const free = flow(); cart.give = true; run(sim, 3); assert.ok(flow() < free * .6 && flow() < .4, 'they pull over');
});

test('v24.2: the horn of a car may be something else', () => {
  let own = true; const cart = { id: 'toy', name: 'Toy', api: 1, createSim: () => ({ horn: (P, v) => own && P.vehicle === v }) };
  const { sim, P, out } = game(cart); run(sim, 1); const c = W.vehicles.find(v => v.dormant && v.type === 'compact' && !v.sale); Object.assign(P, { x: c.x + 20, y: c.y, z: undefined }); sim.interact(1); assert.ok(P.vehicle);
  const honks = () => out.filter(m => m.k === 'horn' && !m.soft).length; sim.horn(1); assert.equal(honks(), 0, 'it took it'); own = false; sim.horn(1); assert.equal(honks(), 1);
});
