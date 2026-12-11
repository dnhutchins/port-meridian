import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { createRegionalPowerState, restoreCivicRelay, powerSummary } from '../src/power.js';
import { createCampaignProgress, advanceCampaignProgress, campaignSummary } from '../src/campaign.js';
import { createSim } from '../src/sim.js';

test('regional power is deterministic and keeps the corporate diversion private', () => {
  W.buildWorld('blackout-seed-21', { render: false });
  const a = createRegionalPowerState('blackout-seed-21', W.SPAWN);
  const b = createRegionalPowerState('BLACKOUT-SEED-21', W.SPAWN);
  assert.deepEqual(a, b);
  const relayDistance = Math.hypot(a.relay.x - W.SPAWN.x, a.relay.y - W.SPAWN.y);
  assert.ok(relayDistance >= 4200 && relayDistance <= 14000,
    'relay must be placed several blocks from the Port Meridian spawn, not beside the player');
  assert.ok(Number.isFinite(a.relay.a), 'relay has a stable roadside facing');
  assert.equal(a.relay.radius, 95, 'relay interaction should be local to the physical cabinet');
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

  // Put a normal parked car inside the relay's broad 25 m interaction radius.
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

test('campaign simulation restores the relay and disables legacy recreational activities', () => {
  W.buildWorld('blackout-sim-21', { render: false });
  const sim = createSim({ offline: true, campaignMode: true });
  const player = sim.addPlayer({ id: 'local', name: 'Tester' });
  const initial = sim.statusFor('local');
  assert.equal(initial.campaign.powerState, 'blackout');
  assert.equal(initial.campaign.step, 'restore-civic-relay');
  player.x = initial.campaign.target.x; player.y = initial.campaign.target.y;
  sim.interact('local');
  const restored = sim.statusFor('local');
  assert.equal(restored.campaign.powerState, 'emergency');
  assert.equal(restored.campaign.step, 'trace-regional-feeder');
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
  const distance = Math.hypot(migrated.relay.x - W.SPAWN.x, migrated.relay.y - W.SPAWN.y);
  assert.ok(distance >= 4200, 'legacy close-in coordinates are moved several blocks away');
  assert.equal(migrated.version, 2);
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
  const distance = Math.hypot(migrated.relay.x - W.SPAWN.x, migrated.relay.y - W.SPAWN.y);
  assert.ok(distance >= 4200 && distance <= 14000,
    'stale relay coordinates are rebased to the new civic worksite, away from spawn');
  assert.equal(migrated.version, 2, 'legacy placements migrate to the v2 site format');
  assert.equal(migrated.relay.restored, true, 'relay completion is preserved');
  assert.equal(powerSummary(migrated).state, 'emergency', 'regional services retain their restored state');
});
