import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { createRegionalPowerState, restoreCivicRelay, powerSummary } from '../src/power.js';
import { createCampaignProgress, advanceCampaignProgress, campaignSummary } from '../src/campaign.js';
import { createSim } from '../src/sim.js';
import { genInterior, interiorBlocked } from '../src/interiors.js';
import { createRelayPuzzle, relayPuzzleSolution } from '../src/relayPuzzle.js';

test('small office interiors get a walkable utility closet fallback', () => {
  const I = genInterior({ kind: 'office', L: 70, D: 90, seed: 77123, utilityCloset: true });
  assert.ok(I.utilityCloset, 'the small office should still receive a service closet');
  assert.equal(interiorBlocked(I, I.utilityCloset.interaction.x, I.utilityCloset.interaction.y, 5), false,
    'the interaction point remains walkable');
});

test('regional power is deterministic and keeps the corporate diversion private', () => {
  W.buildWorld('blackout-seed-21', { render: false });
  const a = createRegionalPowerState('blackout-seed-21', W.SPAWN);
  const b = createRegionalPowerState('BLACKOUT-SEED-21', W.SPAWN);
  assert.deepEqual(a, b);
  assert.ok(Number.isInteger(a.relay.buildingId), 'relay belongs to a deterministic generated building');
  const building = W.buildingById(a.relay.buildingId, a.relay.x, a.relay.y);
  assert.ok(building, 'the relay building is part of the generated downtown');
  assert.equal(W.interiorKindOf(building), 'office');
  assert.equal(W.areaKind(building.x + building.w / 2, building.y + building.h / 2), 'downtown');
  const I = W.interiorFor(building, { utilityCloset: true });
  assert.ok(I.utilityCloset, 'the selected office contains a generated utility closet');
  assert.equal(W.interiorBlocked(I, I.utilityCloset.interaction.x, I.utilityCloset.interaction.y, 5), false,
    'the relay interaction point is reachable inside the closet');
  assert.equal(a.relay.insideX, I.utilityCloset.interaction.x);
  assert.equal(a.relay.insideY, I.utilityCloset.interaction.y);
  assert.equal(a.relay.radius, 20, 'relay interaction is local to the indoor service cabinet');
  assert.equal(a.hidden.generation.operational, true);
  assert.equal(a.hidden.diversion.active, true);
  const visible = powerSummary(a);
  assert.equal(visible.state, 'blackout');
  assert.equal(JSON.stringify(visible).includes('meridian-research-annex'), false);
  assert.equal(visible.districts.find(d => d.id === 'hospital').state, 'backup');
  const ground = W.playerGround(a.relay.x, a.relay.y).g;
  assert.equal(W.solidAt(a.relay.x, a.relay.y, 10, 9, ground, 6), false, 'relay is placed on walkable ground');
});

test('restoring the civic relay changes only local emergency circuits', () => {
  W.buildWorld('blackout-seed-21', { render: false });
  const p = createRegionalPowerState('blackout-seed-21', W.SPAWN);
  assert.equal(restoreCivicRelay(p), true);
  assert.equal(restoreCivicRelay(p), false);
  const view = powerSummary(p);
  assert.equal(view.state, 'emergency');
  assert.equal(view.services.emergencyRadio, 'online');
  assert.equal(view.services.workshop, 'limited');
  assert.equal(view.services.publicTransit, 'offline');
  assert.equal(view.services.commerce, 'offline');
  assert.equal(view.districts.find(d => d.id === 'old-town').state, 'partial');
});

test('campaign progression grants network access after relay restoration', () => {
  const p = createCampaignProgress('blackout-seed-21');
  const network = { state: 'blackout', label: 'BLACKOUT', relay: { id: 'civic-relay', x: 100, y: 200, radius: 250, restored: false } };
  const initial = campaignSummary(p, network);
  assert.equal(initial.target.id, 'civic-relay');
  assert.equal(initial.relay.id, 'civic-relay', 'the physical site remains available to the renderer after the objective completes');
  assert.equal(advanceCampaignProgress(p, 'civic-relay-restored'), true);
  assert.equal(advanceCampaignProgress(p, 'civic-relay-restored'), false);
  assert.equal(p.step, 'trace-regional-feeder');
  const restoredPower = { ...network, state: 'emergency', label: 'EMERGENCY POWER',
    relay: { ...network.relay, restored: true } };
  const completedView = campaignSummary(p, restoredPower);
  assert.equal(completedView.target, null, 'the completed relay is no longer an active objective');
  assert.equal(completedView.relay.restored, true, 'the physical relay remains represented after completion');
  assert.ok(p.access.includes('municipal-network'));
  assert.ok(p.equipment.includes('basic-grid-interface'));
  assert.equal(campaignSummary(p, { ...network, state: 'emergency', label: 'EMERGENCY POWER' }).target, null);
});

test('campaign relay interaction does not block nearby vehicle entry', () => {
  W.buildWorld('blackout-interaction-21', { render: false });
  const sim = createSim({ offline: true, campaignMode: true });
  const player = sim.addPlayer({ id: 'local', name: 'Tester' });
  const target = sim.statusFor('local').campaign.target;
  const car = W.vehicles.find(v => !W.AIR.has(v.type) && !v.driver && !v.ai && !v.bot && !v.towed && !v.service);
  assert.ok(car, 'world should provide a parked road vehicle for the interaction test');

  // Put a normal parked car beside the marked office entrance.
  Object.assign(car, {
    x: target.x + 80, y: target.y + 20, z: undefined,
    driver: null, ai: null, bot: false, occupied: false,
    towed: false, service: false, speed: 0, vx: 0, vy: 0, hidden: false
  });
  player.x = car.x; player.y = car.y; player.z = undefined;
  sim.interact('local');

  assert.equal(player.vehicle, car, 'E should enter the nearby car before activating the relay');
  assert.equal(sim.statusFor('local').campaign.powerState, 'blackout',
    'the relay should remain untouched when a nearby vehicle is the active interaction');
});

test('campaign relay is restored from the rear closet only after the wiring puzzle is solved', () => {
  W.buildWorld('blackout-sim-21', { render: false });
  const emitted = [];
  const sim = createSim({ offline: true, campaignMode: true, emit: (target, message) => emitted.push({ target, message }) });
  const player = sim.addPlayer({ id: 'local', name: 'Tester' });
  const initial = sim.statusFor('local');
  assert.equal(initial.campaign.powerState, 'blackout');
  assert.equal(initial.campaign.step, 'restore-civic-relay');

  // E at the marked exterior coordinates enters the selected office; it does not
  // restore the relay from the street or the doorway.
  player.x = initial.campaign.target.x; player.y = initial.campaign.target.y;
  sim.interact('local');
  assert.equal(player.inside?.id, initial.campaign.relay.buildingId);
  assert.equal(sim.statusFor('local').campaign.powerState, 'blackout');

  const closet = player.inside.I.utilityCloset;
  assert.ok(closet, 'server generated the office service closet');
  player.ix = closet.interaction.x; player.iy = closet.interaction.y;
  sim.interact('local');
  assert.ok(emitted.some(({ message }) => message.t === 'relay-puzzle'), 'the console opens a wiring challenge');
  assert.equal(sim.statusFor('local').campaign.powerState, 'blackout', 'opening the console must not restore power');

  assert.equal(sim.solveRelay('local', []), false, 'an invalid circuit submission is rejected');
  assert.equal(sim.statusFor('local').campaign.powerState, 'blackout');
  const solution = relayPuzzleSolution(W.worldSeed(), initial.campaign.relay.buildingId);
  assert.equal(sim.solveRelay('local', solution), true, 'a continuous circuit is accepted by the simulation');

  const restored = sim.statusFor('local');
  assert.equal(restored.campaign.powerState, 'emergency');
  assert.equal(restored.campaign.step, 'trace-regional-feeder');
  assert.equal(restored.campaign.relay.restored, true);
  sim.activity('local', { kind: 'getaway' });
  assert.equal(sim.bots.filter(bot => bot.mode === 'pursuit').length, 0);
  assert.equal(player.wanted.level, 0);
});

test('v1 close-to-spawn relay saves migrate to the new site without losing progress', () => {
  W.buildWorld('blackout-seed-21', { render: false });
  const original = createRegionalPowerState('blackout-seed-21', W.SPAWN);
  restoreCivicRelay(original);
  const legacySave = structuredClone(original);
  legacySave.version = 1;
  legacySave.relay.x = W.SPAWN.x + 80;
  legacySave.relay.y = W.SPAWN.y - 65;

  const migrated = createRegionalPowerState('blackout-seed-21', W.SPAWN, legacySave);
  assert.equal(migrated.relay.buildingId, original.relay.buildingId, 'legacy save moves into the deterministic office site');
  assert.equal(migrated.version, 3);
  assert.equal(migrated.relay.restored, true, 'relay completion is preserved during relocation');
  assert.equal(powerSummary(migrated).state, 'emergency');
});

test('out-of-range saved relay coordinates are rebased without losing restored progress', () => {
  W.buildWorld('blackout-seed-21', { render: false });
  const original = createRegionalPowerState('blackout-seed-21', W.SPAWN);
  restoreCivicRelay(original);
  const staleSave = structuredClone(original);
  staleSave.relay.x += 4_790_355_205;
  staleSave.relay.y -= 4_790_355_205;
  const migrated = createRegionalPowerState('blackout-seed-21', W.SPAWN, staleSave);
  assert.equal(migrated.relay.buildingId, original.relay.buildingId,
    'stale outdoor coordinates are rebased into the selected office interior');
  assert.equal(migrated.version, 3, 'legacy placements migrate to the v3 interior site format');
  assert.equal(migrated.relay.restored, true, 'relay completion is preserved');
  assert.equal(powerSummary(migrated).state, 'emergency', 'regional services retain their restored state');
});
