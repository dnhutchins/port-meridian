export const GAME_VERSION = '21.28';
export const PROTOCOL_VERSION = 46;
export const GENERATOR_VERSION = 35;
export const CITY_LAYOUT_SCALE = 2.2; // town layouts are drawn up in 1/2.2 units and scaled by this
export const WORLD_TO_METERS = 0.1;
export const DEFAULT_CITY_SEED = 'port-meridian-12';
export const SIMULATION_HZ = 30;
export const SNAPSHOT_HZ = 15;
export const MAX_PLAYERS_PER_ROOM = 24;
export const INTEREST_NEAR = 3500;   // 350 m: every snapshot
export const INTEREST_FAR = 6500;    // 650 m: every third snapshot (vehicles draw to 700 m)
export const INTEREST_PEDS = 2600;   // 260 m
export function dailySeed(date = new Date()) { return `daily-${date.toISOString().slice(0, 10)}`; }

export function normalizeCitySeed(value) {
  const seed = String(value ?? DEFAULT_CITY_SEED).trim().toLowerCase().slice(0, 40);
  return seed || DEFAULT_CITY_SEED;
}

// FNV-1a of the normalised seed. Every world is derived from this number: never change it.
export function hashSeed(value) {
  const seed = normalizeCitySeed(value);
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function sanitizePlayerName(value) {
  const name = String(value ?? 'Driver').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 20);
  return name || 'Driver';
}
