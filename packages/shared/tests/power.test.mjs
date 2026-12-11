import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { createRegionalPowerState, restoreCivicRelay, powerSummary } from '../src/power.js';
import { createCampaignProgress, advanceCampaignProgress, campaignSummary } from '../src/campaign.js';

test('regional power is deterministic and keeps the corporate diversion private', () => {
  W.buildWorld('blackout-seed-21', { render: false });
  const a = createRegionalPowerState('blackout-seed-21', W.SPAWN);
  const b = createRegionalPowerState('BLACKOUT-SEED-21', W.SPAWN);
  assert.deepEqual(a, b);
  assert.equal(a.hidden.generation.operational, true);
  assert.equal(a.hidden.diversion.active, true);
  const visible = powerSummary(a);
  assert.equal(visible.state, 'blackout');
  assert.equal(JSON.stringify(visible).includes('meridian-research-annex'), false);
  assert.equal(visible.districts.find(d => d.id === 'hospital').state, 'backup');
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
  assert.equal(campaignSummary(p, network).target.id, 'civic-relay');
  assert.equal(advanceCampaignProgress(p, 'civic-relay-restored'), true);
  assert.equal(advanceCampaignProgress(p, 'civic-relay-restored'), false);
  assert.equal(p.step, 'trace-regional-feeder');
  assert.ok(p.access.includes('municipal-network'));
  assert.ok(p.equipment.includes('basic-grid-interface'));
  assert.equal(campaignSummary(p, { ...network, state: 'emergency', label: 'EMERGENCY POWER' }).target, null);
});
