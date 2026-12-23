import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { Pl } from './story.mjs';
import { createSim } from '../index.js';

// What the Blackout does to the engine's own things (out of the engine's tests in v23.3): the night that holds, pumps with no
// power, and one office that is the relay's.
const start = () => { W.buildWorld('harbor-falcon-42', { render: false }); const out = [], sim = createSim({ emit: (to, m) => out.push(m), random: W.rngFactory(7) }); return { sim, P: sim.addPlayer({ id: 'local', profile: { cash: 5000 } }), toasts: () => out.filter(m => m.t === 'toast').map(m => m.text).join(' | ') }; };

test('the night holds until the power-on: no skipping, and the clock stands (v21.32)', () => {
  const { sim, toasts } = start(), h0 = sim.clock; sim.skipHour('local'); for (let i = 0; i < 30; i++) sim.tick(1 / 30);
  assert.equal(sim.clock, h0); assert.match(toasts(), /night holds/);
  sim.campaign.flags.push('powered'); sim.skipHour('local'); assert.ok(Math.abs(sim.clock - h0 - 60) < 1); assert.match(toasts(), /skipped one hour/);
});
test('with the commercial feeder dead the pumps do nothing', () => {
  const { sim, P } = start(), car = sim.pkMap.get(W.SPAWN.pk); P.x = car.x + 18; P.y = car.y; sim.interact('local'); const v = P.vehicle, fc = W.LOTS.find(l => l.k === 'forecourt' && l.canopy);
  const atPumps = () => { P.serviceT = 0; Object.assign(v, { x: fc.canopy.x + fc.canopy.w / 2, y: fc.canopy.y + fc.canopy.h / 2, z: undefined, speed: 0, vx: 0, vy: 0, damage: .6 }); for (let i = 0; i < 60; i++) sim.tick(1 / 30); };
  sim.campaign.grid.feeders.commerce = 'dead'; atPumps(); assert.equal(v.damage, .6);
  sim.campaign.grid.feeders.commerce = 'live'; atPumps(); assert.ok(Math.abs(v.damage - .25) < .01 && P.cash < 5000);
});
test("the relay's office is an ordinary one without the cartridge", () => {
  W.buildWorld('harbor-falcon-42', { render: false }); const id = Pl.relaySite().id; assert.ok(W.interiorFor(Pl.relaySite()).utilityCloset);
  W.usePlaces({}); W.buildWorld('harbor-falcon-42', { render: false }); const b = W.buildings.find(q => q.id === id); assert.ok(b && !W.interiorFor(b).utilityCloset); W.usePlaces(Pl.PLACES);
});
