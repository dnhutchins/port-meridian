import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { createSim } from '#engine/sim';
import { FREE_ROAM } from '../index.js';

// v23.3: free roam is the engine with nothing added
test('free roam: the power is on, the clock moves, every service is open, and nothing of a story is in the world or the status', () => {
  W.usePlaces(FREE_ROAM.world); W.buildWorld('harbor-falcon-42', { render: false });
  const sim = createSim({ emit() {}, random: W.rngFactory(3), cartridge: FREE_ROAM.createSim ? FREE_ROAM : undefined }), P = sim.addPlayer({ id: 1, profile: { cash: 25000 } }), c = sim.clock;
  assert.equal(P.cash, 25000); for (let i = 0; i < 90; i++) sim.tick(1 / 30); assert.notEqual(sim.clock, c);
  const st = sim.statusFor(1); for (const k of ['campaign', 'scene', 'combat', 'job', 'actors', 'under']) assert.equal(st[k], undefined, k);
  const h = sim.clock; sim.skipHour(1); assert.ok(Math.abs(((sim.clock - h + 1440) % 1440) - 60) < 2, 'an hour can be skipped');
  for (const b of W.buildings) assert.ok(!b.sealed && !b.annex && !b.exchange, 'a place of the story in free roam: ' + b.id);
});
