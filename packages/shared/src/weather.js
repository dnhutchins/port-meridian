// Port Meridian — weather (v11). A pure function of the city seed and the shared sim
// clock, so the server, every browser and client-side prediction agree on it without
// any network traffic. Spells of 3–6 minutes blend into each other over ~40 s.
import { rngFactory } from './world.js';

export const WEATHER_KINDS = {
  clear:  { cloud: .05, rain: 0,   fog: 0,   wind: .25, storm: 0, label: 'CLEAR',    icon: '☀' },
  cloudy: { cloud: .7,  rain: 0,   fog: .12, wind: .45, storm: 0, label: 'OVERCAST', icon: '☁' },
  rain:   { cloud: .9,  rain: .7,  fog: .3,  wind: .55, storm: 0, label: 'RAIN',     icon: '☂' },
  fog:    { cloud: .6,  rain: 0,   fog: 1,   wind: .1,  storm: 0, label: 'FOG',      icon: '≋' },
  storm:  { cloud: 1,   rain: 1,   fog: .45, wind: 1,   storm: 1, label: 'STORM',    icon: '⚡' }
};
const ODDS = [['clear', .36], ['cloudy', .24], ['rain', .2], ['fog', .1], ['storm', .1]];
const SPELL = 240, BLEND = 40;

// Per-seed timeline of spells, extended on demand; lookups are a binary search.
const timelines = new Map();
function timeline(seedNum) {
  let T = timelines.get(seedNum);
  if (!T) { T = { starts: [], kinds: [], lens: [], end: 0, r: rngFactory(((seedNum ^ 0x5eed1e) * 2654435761) >>> 0) }; for (let i = 0; i < 6; i++) T.r(); timelines.set(seedNum, T); if (timelines.size > 16) timelines.delete(timelines.keys().next().value); }
  return T;
}
function extend(T, t) {
  while (T.end <= t) {
    const i = T.kinds.length; let kind = 'clear';
    if (i > 0) { let roll = T.r(); for (const [k, w] of ODDS) { if (roll < w) { kind = k; break; } roll -= w; } if (kind === T.kinds[i - 1] && kind !== 'clear') kind = T.r() < .5 ? 'clear' : kind; }
    const len = SPELL * (.75 + T.r() * .75);
    T.starts.push(T.end); T.kinds.push(kind); T.lens.push(len); T.end += len;
  }
}
function locate(seedNum, t) {
  t = Math.max(0, t); const T = timeline(seedNum); extend(T, t);
  let lo = 0, hi = T.starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T.starts[m] <= t) lo = m; else hi = m - 1; }
  return {
    i: lo, start: T.starts[lo], s: { kind: T.kinds[lo], len: T.lens[lo] },
    prev: lo > 0 ? T.kinds[lo - 1] : T.kinds[lo],
    // The timeline is already extended through t. Only append a spell when
    // this lookup is at its current end; repeated render/sim lookups must be O(1).
    next: () => { if (lo + 1 >= T.kinds.length) extend(T, T.end); return T.kinds[lo + 1] || T.kinds[lo]; }
  };
}
// Diagnostic used by the regression test to guard against accidental timeline growth.
export function weatherTimelineSize(seedNum) { return timelines.get(seedNum)?.starts.length || 0; }

const lerp = (a, b, k) => a + (b - a) * k;
function mixKinds(a, b, k) { const A = WEATHER_KINDS[a], B = WEATHER_KINDS[b], o = {}; for (const f of ['cloud', 'rain', 'fog', 'wind', 'storm']) o[f] = lerp(A[f], B[f], k); return o; }

// Weather at sim time t (seconds): cloud, rain, fog, wind, storm in 0..1, wet road 0..1
// (lags the rain and dries off slowly), and the dominant kind for the HUD.
export function weatherAt(seedNum, t) {
  const L = locate(seedNum, t), into = t - L.start;
  const k = Math.min(1, into / BLEND), sm = k * k * (3 - 2 * k);
  const w = mixKinds(L.prev, L.s.kind, sm);
  // wetness: recent rain soaks the streets; they dry over a couple of minutes
  let wet = w.rain;
  for (let back = 30; back <= 180; back += 30) { if (t - back < 0) break; const q = locate(seedNum, t - back), qi = Math.min(1, (t - back - q.start) / BLEND), r = mixKinds(q.prev, q.s.kind, qi * qi * (3 - 2 * qi)).rain; wet = Math.max(wet, r * (1 - back / 210)); }
  w.wet = Math.min(1, wet * 1.15);
  w.kind = sm > .5 ? L.s.kind : L.prev;
  w.next = L.next(); w.untilNext = L.s.len - into;
  return w;
}

// A fixed weather state (offline "weather" setting and tests); wet roads included.
export function fixedWeather(kind) {
  const K = WEATHER_KINDS[kind] || WEATHER_KINDS.clear;
  return { cloud: K.cloud, rain: K.rain, fog: K.fog, wind: K.wind, storm: K.storm, wet: Math.min(1, K.rain * 1.15), kind: WEATHER_KINDS[kind] ? kind : 'clear', next: kind, untilNext: Infinity };
}

// Lightning: deterministic strikes in 6 s slots, so everyone in a room sees the same
// flash and hears the same thunder. Returns the latest strike at or before t (or null):
// t0 (strike time), age, az (bearing, radians), dist (0 overhead .. 1 far away).
function hx(a, b) { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x27d4eb2f); h ^= h >>> 13; return (h >>> 0) / 4294967296; }
export const LIGHTNING_SLOT = 6;
export function lightningAt(seedNum, t, storm) {
  if (!(storm > .3)) return null;
  const s0 = Math.floor(t / LIGHTNING_SLOT);
  for (let s = s0; s >= s0 - 1; s--) {
    if (hx(seedNum, s * 4) >= (storm - .3) * 1.05) continue;
    const t0 = s * LIGHTNING_SLOT + hx(seedNum, s * 4 + 1) * (LIGHTNING_SLOT - 1);
    if (t0 > t) continue;
    return { t0, age: t - t0, az: hx(seedNum, s * 4 + 2) * Math.PI * 2, dist: hx(seedNum, s * 4 + 3) };
  }
  return null;
}
// Sky brightness of a strike at a given age (two quick pulses, then a fade).
export function flashLevel(age) {
  if (age < 0) return 0;
  if (age < .07) return 1;
  if (age < .14) return .25;
  if (age < .22) return .8;
  return Math.max(0, .8 * Math.exp(-(age - .22) * 9));
}
