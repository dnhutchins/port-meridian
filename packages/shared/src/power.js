// Regional infrastructure state. Keep electrical behavior abstract and deterministic.
import { hashSeed, normalizeCitySeed } from './index.js';
import * as W from './world.js';
const clone = value => JSON.parse(JSON.stringify(value));

export function createRegionalPowerState(seed, spawn = { x: 0, y: 0 }, saved = null) {
  const worldSeed = normalizeCitySeed(seed);
  const savedShape = saved && [1, 2].includes(saved.version) && saved.seed === worldSeed && saved.relay && Array.isArray(saved.districts);
  const savedDistance = savedShape && Number.isFinite(saved.relay.x) && Number.isFinite(saved.relay.y)
    ? Math.hypot(saved.relay.x - (spawn.x || 0), saved.relay.y - (spawn.y || 0))
    : Infinity;
  // Keep valid v2 placements. Earlier builds put the terminal within a block
  // of spawn (or, briefly, billions of units away); migrate those saves while
  // preserving any restored circuit and service state.
  if (savedShape && saved.version === 2 && savedDistance >= 4200 && savedDistance <= 14000 && Number.isFinite(saved.relay.a)) return clone(saved);

  const roll = hashSeed(worldSeed);
  const angle = ((roll >>> 3) % 65536) / 65536 * Math.PI * 2;
  // Seed a civic worksite several blocks into the starter town, not beside the
  // player's spawn point. Probe progressively farther along one stable bearing.
  let relayX = (spawn.x || 0) + Math.cos(angle) * 6200;
  let relayY = (spawn.y || 0) + Math.sin(angle) * 6200;
  let relayA = angle;
  for (const radius of [6200, 8000, 9800]) {
    const preferredX = (spawn.x || 0) + Math.cos(angle) * radius;
    const preferredY = (spawn.y || 0) + Math.sin(angle) * radius;
    const sample = W.nearestRoadSample(preferredX, preferredY, 2400);
    if (!sample || !W.roadPaths[sample.ri]) continue;
    const road = W.roadPaths[sample.ri], p = W.sampleRoad(road, sample.s);
    if (Math.hypot(p.x - (spawn.x || 0), p.y - (spawn.y || 0)) < 4200) continue;
    const shoulder = W.halfAt(road, sample.s) + 55;
    const firstSide = (roll & 1) ? 1 : -1;
    for (const side of [firstSide, -firstSide]) {
      const x = p.x - p.ty * shoulder * side, y = p.y + p.tx * shoulder * side;
      const ground = W.playerGround(x, y).g;
      if (!W.solidAt(x, y, 10, 9, ground, 6)) {
        relayX = x; relayY = y; relayA = Math.atan2(p.ty, p.tx); break;
      }
    }
    if (Math.hypot(relayX - (spawn.x || 0), relayY - (spawn.y || 0)) >= 4200) break;
  }
  const fresh = {
    version: 2, seed: worldSeed, revision: 0,
    relay: { id: 'civic-relay', label: 'Municipal relay terminal',
      x: Math.round(relayX), y: Math.round(relayY), a: relayA, radius: 95, restored: false },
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
  if (savedShape) {
    const rebased = clone(saved);
    rebased.version = 2;
    rebased.relay.x = Math.round(relayX);
    rebased.relay.y = Math.round(relayY);
    rebased.relay.a = relayA;
    rebased.relay.radius = 95;
    return rebased;
  }
  return fresh;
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
