export const GAME_VERSION = '10.2.0';
export const PROTOCOL_VERSION = 7;
export const GENERATOR_VERSION = 10;
export const WORLD_BOUNDS = Object.freeze({ width: 14080, height: 11440 });
export const CITY_LAYOUT_SCALE = 2.2; // 2.2× each dimension = 4.84× world area.
export const WORLD_TO_METERS = 0.1;
export const VEHICLE_SPEED_LIMITS = Object.freeze({
  compact: 290, sport: 410, pickup: 270, van: 255,
  truck: 205, bus: 190, tow: 240, plane: 520
});
export const DEFAULT_CITY_SEED = 'port-meridian-8';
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

// FNV-1a, kept byte-for-byte compatible with the v7 browser generator.
export function hashSeed(value) {
  const seed = normalizeCitySeed(value);
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function finiteNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeAngle(value) {
  const angle = finiteNumber(value, 0);
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function sanitizePlayerName(value) {
  const name = String(value ?? 'Driver').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 20);
  return name || 'Driver';
}
