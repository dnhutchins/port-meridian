// Campaign progression is data-driven and separate from simulation mechanics.
import { normalizeCitySeed } from './index.js';
export const CAMPAIGN_ID = 'the-blackout';
export const CAMPAIGN_VERSION = 1;

export function createCampaignProgress(seed, saved = null) {
  const worldSeed = normalizeCitySeed(seed);
  if (saved && saved.version === CAMPAIGN_VERSION && saved.seed === worldSeed) {
    return {
      ...saved,
      completed: Array.isArray(saved.completed) ? [...saved.completed] : [],
      access: Array.isArray(saved.access) ? [...saved.access] : [],
      equipment: Array.isArray(saved.equipment) ? [...saved.equipment] : [],
      relationships: Array.isArray(saved.relationships) ? [...saved.relationships] : [],
      influence: saved.influence || { restoredDistricts: [], serviceAccess: [] }
    };
  }
  return {
    version: CAMPAIGN_VERSION, id: CAMPAIGN_ID, seed: worldSeed,
    step: 'restore-civic-relay', completed: [],
    access: ['public-streets'], equipment: ['basic-commlink'], relationships: [],
    influence: { restoredDistricts: [], serviceAccess: [] }
  };
}

export function advanceCampaignProgress(progress, event) {
  if (!progress || event !== 'civic-relay-restored' || progress.completed.includes(event)) return false;
  progress.completed.push(event);
  progress.step = 'trace-regional-feeder';
  if (!progress.access.includes('municipal-network')) progress.access.push('municipal-network');
  if (!progress.equipment.includes('basic-grid-interface')) progress.equipment.push('basic-grid-interface');
  if (!progress.influence.serviceAccess.includes('emergency-radio')) progress.influence.serviceAccess.push('emergency-radio');
  progress.influence.restoredDistricts = ['civic-quarter'];
  return true;
}

export function campaignSummary(progress, power) {
  if (!progress || !power) return null;
  const firstStep = progress.step === 'restore-civic-relay';
  return {
    id: CAMPAIGN_ID, title: 'THE BLACKOUT', step: progress.step,
    objective: firstStep
      ? 'Find the municipal relay hidden inside a downtown office building and restore the emergency circuit.'
      : 'The relay is alive. Use the municipal network to find a technician who can trace the regional feeder.',
    hint: firstStep ? 'Enter the marked office building and search its back rooms for a network closet.'
      : 'Emergency services have limited power. The wider city and transit network remain dark.',
    relay: power.relay ? {
      id: power.relay.id, label: power.relay.label, buildingId: power.relay.buildingId,
      x: power.relay.x, y: power.relay.y, a: power.relay.a || 0,
      insideX: power.relay.insideX, insideY: power.relay.insideY,
      radius: power.relay.radius || 20, restored: !!power.relay.restored
    } : null,
    target: firstStep && power.relay && !power.relay.restored
      ? { id: power.relay.id, label: power.relay.label, buildingId: power.relay.buildingId,
        x: power.relay.x, y: power.relay.y, radius: 90 }
      : null,
    powerState: power.state, powerLabel: power.label, services: { ...(power.services || {}) },
    access: [...progress.access], equipment: [...progress.equipment],
    relationships: [...progress.relationships],
    restoredDistricts: [...progress.influence.restoredDistricts], completed: [...progress.completed]
  };
}
