export const GAME_VERSION = '24.11';
export const GENERATOR_VERSION = 44;
export const CARTRIDGE_API = 1;   // (v23.3) the joints a cartridge is written for (docs/MAKING-A-CARTRIDGE.md); up when one changes so that an old cartridge breaks
export const CITY_LAYOUT_SCALE = 2.2; // town layouts are drawn up in 1/2.2 units and scaled by this
export const WORLD_TO_METERS = 0.1;
export const DEFAULT_CITY_SEED = 'port-meridian-12';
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
