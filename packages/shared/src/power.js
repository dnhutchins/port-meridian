// Regional infrastructure state. Keep electrical behavior abstract and deterministic.
import { hashSeed, normalizeCitySeed } from './index.js';
const clone = value => JSON.parse(JSON.stringify(value));

export function createRegionalPowerState(seed, spawn = { x: 0, y: 0 }, saved = null) {
  const worldSeed = normalizeCitySeed(seed);
  if (saved && saved.version === 1 && saved.seed === worldSeed && saved.relay && Array.isArray(saved.districts)) return clone(saved);
  const roll = hashSeed(worldSeed), offset = Math.floor(roll * 4);
  return {
    version: 1, seed: worldSeed, revision: 0,
    relay: { id: 'civic-relay', label: 'Municipal relay terminal',
      x: Math.round((spawn.x || 0) + 1120 + offset * 55),
      y: Math.round((spawn.y || 0) + 640 - offset * 35), radius: 250, restored: false },
    nodes: [
      { id: 'regional-plant', kind: 'generation', state: 'operational', capacityMw: 640 },
      { id: 'regional-bus', kind: 'transmission', state: 'energized', capacityMw: 640 },
      { id: 'civic-relay', kind: 'switching', state: 'offline', capacityMw: 0 },
      { id: 'old-town-feeder', kind: 'distribution', state: 'open', capacityMw: 0 },
      { id: 'transit-feeder', kind: 'distribution', state: 'open', capacityMw: 0 }
    ],
    districts: [
      { id: 'civic-quarter', name: 'Civic Quarter', state: 'blackout', feeder: 'old-town-feeder' },
      { id: 'old-town', name: 'Old Town', state: 'blackout', feeder: 'old-town-feeder' },
      { id: 'hospital', name: 'Meridian General', state: 'backup', feeder: 'emergency-backup' },
      { id: 'transit', name: 'Transit Network', state: 'blackout', feeder: 'transit-feeder' },
      { id: 'industrial', name: 'Industrial Quarter', state: 'blackout', feeder: 'industrial-feeder' }
    ],
    services: { hospital: 'backup', emergencyRadio: 'offline', municipalNetwork: 'offline',
      workshop: 'offline', publicTransit: 'offline', commerce: 'offline' },
    // Private campaign truth. Never include this in the ordinary client-facing summary.
    hidden: {
      generation: { operational: true, outputMw: 640 },
      diversion: { active: true, destination: 'meridian-research-annex', divertedMw: 586, discovered: false }
    }
  };
}

export function restoreCivicRelay(state) {
  if (!state?.relay || state.relay.restored) return false;
  state.relay.restored = true;
  state.revision = (state.revision || 0) + 1;
  const relay = state.nodes.find(node => node.id === 'civic-relay');
  const feeder = state.nodes.find(node => node.id === 'old-town-feeder');
  if (relay) { relay.state = 'emergency'; relay.capacityMw = 42; }
  if (feeder) { feeder.state = 'limited'; feeder.capacityMw = 42; }
  for (const district of state.districts) {
    if (district.id === 'civic-quarter') district.state = 'emergency';
    if (district.id === 'old-town') district.state = 'partial';
  }
  Object.assign(state.services, {
    emergencyRadio: 'online', municipalNetwork: 'online', workshop: 'limited',
    publicTransit: 'offline', commerce: 'offline'
  });
  return true;
}

export function powerSummary(state) {
  if (!state) return null;
  const restored = !!state.relay?.restored;
  return {
    revision: state.revision || 0, state: restored ? 'emergency' : 'blackout',
    label: restored ? 'EMERGENCY POWER' : 'BLACKOUT',
    relay: { id: state.relay.id, label: state.relay.label, x: state.relay.x, y: state.relay.y,
      radius: state.relay.radius, restored },
    districts: state.districts.map(({ id, name, state: districtState }) => ({ id, name, state: districtState })),
    services: { ...state.services }
  };
}
