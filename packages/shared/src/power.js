// Regional infrastructure state. Keep electrical behavior abstract and deterministic.
import { hashSeed, normalizeCitySeed } from './index.js';
import * as W from './world.js';
const clone = value => JSON.parse(JSON.stringify(value));

function selectRelaySite(worldSeed, spawn, roll) {
  const sx = spawn.x || 0, sy = spawn.y || 0;
  const offices = W.buildings.filter(b => {
    if (W.interiorKindOf(b) !== 'office' || b.store || b.mall || b.bank || b.hall || b.shop || b.gasShop) return false;
    const x = b.x + b.w / 2, y = b.y + b.h / 2;
    return Math.hypot(x - sx, y - sy) < 18000;
  });
  // Downtown is preferred strictly; smaller generated settlements use the same
  // central business-area classification for their high-street blocks.
  const downtown = offices.filter(b => W.areaKind(b.x + b.w / 2, b.y + b.h / 2) === 'downtown');
  const downtownIds = new Set(downtown.map(b => b.id));
  const choices = [...downtown, ...offices.filter(b => !downtownIds.has(b.id))]
    .sort((a, b) => {
      const ad = downtownIds.has(a.id), bd = downtownIds.has(b.id);
      return ad === bd ? a.id - b.id : ad ? -1 : 1;
    });
  if (!choices.length) return null;

  const start = roll % choices.length;
  for (let i = 0; i < choices.length; i++) {
    const b = choices[(start + i) % choices.length];
    const I = W.interiorFor(b, { utilityCloset: true });
    if (!I?.utilityCloset) continue;
    const post = W.doorPost(b), closet = I.utilityCloset;
    return {
      buildingId: b.id,
      x: Math.round(post.x), y: Math.round(post.y), a: post.a,
      insideX: closet.interaction.x, insideY: closet.interaction.y,
      radius: 20
    };
  }
  return null;
}

export function createRegionalPowerState(seed, spawn = { x: 0, y: 0 }, saved = null) {
  const worldSeed = normalizeCitySeed(seed);
  const savedShape = saved && [1, 2, 3].includes(saved.version) && saved.seed === worldSeed && saved.relay && Array.isArray(saved.districts);
  const roll = hashSeed(worldSeed);
  const site = selectRelaySite(worldSeed, spawn, roll);
  if (!site) throw new Error('Unable to find a downtown office interior for the municipal relay.');

  // v3 relocates the objective into a generated office interior. Preserve the
  // power-restoration state from older outdoor-relay saves while rebasing the site.
  if (savedShape && saved.version === 3 && saved.relay.buildingId === site.buildingId &&
      Number.isFinite(saved.relay.insideX) && Number.isFinite(saved.relay.insideY)) return clone(saved);

  const fresh = {
    version: 3, seed: worldSeed, revision: savedShape ? (saved.revision || 0) : 0,
    relay: { id: 'civic-relay', label: 'Municipal relay terminal', ...site,
      restored: !!(savedShape && saved.relay.restored) },
    nodes: [
      { id: 'regional-plant', kind: 'generation', state: 'operational', capacityMw: 640 },
      { id: 'regional-bus', kind: 'transmission', state: 'energized', capacityMw: 640 },
      { id: 'civic-relay', kind: 'switching', state: savedShape && saved.relay.restored ? 'emergency' : 'offline', capacityMw: savedShape && saved.relay.restored ? 42 : 0 },
      { id: 'old-town-feeder', kind: 'distribution', state: savedShape && saved.relay.restored ? 'limited' : 'open', capacityMw: savedShape && saved.relay.restored ? 42 : 0 },
      { id: 'transit-feeder', kind: 'distribution', state: 'open', capacityMw: 0 }
    ],
    districts: [
      { id: 'civic-quarter', name: 'Civic Quarter', state: savedShape && saved.relay.restored ? 'emergency' : 'blackout', feeder: 'old-town-feeder' },
      { id: 'old-town', name: 'Old Town', state: savedShape && saved.relay.restored ? 'partial' : 'blackout', feeder: 'old-town-feeder' },
      { id: 'hospital', name: 'Meridian General', state: 'backup', feeder: 'emergency-backup' },
      { id: 'transit', name: 'Transit Network', state: 'blackout', feeder: 'transit-feeder' },
      { id: 'industrial', name: 'Industrial Quarter', state: 'blackout', feeder: 'industrial-feeder' }
    ],
    services: { hospital: 'backup',
      emergencyRadio: savedShape && saved.relay.restored ? 'online' : 'offline',
      municipalNetwork: savedShape && saved.relay.restored ? 'online' : 'offline',
      workshop: savedShape && saved.relay.restored ? 'limited' : 'offline',
      publicTransit: 'offline', commerce: 'offline' },
    // Private campaign truth. Never include this in the ordinary client-facing summary.
    hidden: savedShape && saved.hidden ? clone(saved.hidden) : {
      generation: { operational: true, outputMw: 640 },
      diversion: { active: true, destination: 'meridian-research-annex', divertedMw: 586, discovered: false }
    }
  };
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
    relay: { id: state.relay.id, label: state.relay.label, buildingId: state.relay.buildingId,
      x: state.relay.x, y: state.relay.y, a: state.relay.a,
      insideX: state.relay.insideX, insideY: state.relay.insideY,
      radius: state.relay.radius, restored },
    districts: state.districts.map(({ id, name, state: districtState }) => ({ id, name, state: districtState })),
    services: { ...state.services }
  };
}
