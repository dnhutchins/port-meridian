// Port Meridian — the regional power grid (v21.0, The Blackout).
//
// The grid is abstract on purpose: a few named feeders, each dead, on emergency power or live, and
// a table of what each service needs from which feeder. Missions change feeders (campaign.js);
// everything else in the game asks `serviceState` and reacts. Adding a district or a service is a
// line in each table below, not a new system.
export const LEVEL = { dead: 0, emergency: 1, live: 2 };

export const FEEDERS = [
  { id: 'civic', name: 'Civic feeder' },
  { id: 'residential', name: 'Residential feeder' },
  { id: 'commerce', name: 'Commercial feeder' },
  { id: 'transit', name: 'Transit feeder' },
  { id: 'industrial', name: 'Industrial feeder' }
];

// service → the feeder it hangs off and the level it needs to run. `limited` is how a service
// behaves while its feeder is one step short of `needs` but not dead.
export const SERVICES = {
  radio: { name: 'Emergency radio', feeder: 'civic', needs: 'emergency' },
  workshop: { name: 'Workshops', feeder: 'civic', needs: 'live', limited: 'emergency' },
  fuel: { name: 'Fuel pumps', feeder: 'commerce', needs: 'live' },
  transit: { name: 'Rail transit', feeder: 'transit', needs: 'live' }
};

export function createGrid(saved = null) {
  const feeders = {};
  for (const f of FEEDERS) {
    const v = saved?.feeders?.[f.id];
    feeders[f.id] = v in LEVEL ? v : 'dead';
  }
  return { feeders };
}

// true when something changed
export function setFeeder(grid, id, level) {
  if (!(id in grid.feeders) || !(level in LEVEL) || grid.feeders[id] === level) return false;
  grid.feeders[id] = level;
  return true;
}

// 'online' | 'limited' | 'offline'
export function serviceState(grid, id) {
  const S = SERVICES[id]; if (!S) return 'online';
  const have = LEVEL[grid.feeders[S.feeder]];
  if (have >= LEVEL[S.needs]) return 'online';
  if (S.limited && have >= LEVEL[S.limited]) return 'limited';
  return 'offline';
}

// how lit the city is, 0..1: its lamps, windows and signs follow it
export function cityLight(grid) {
  let sum = 0;
  for (const f of FEEDERS) sum += LEVEL[grid.feeders[f.id]];
  return Math.round(sum / (2 * FEEDERS.length) * 20) / 20;
}

export function gridLabel(grid) {
  const lv = FEEDERS.map(f => LEVEL[grid.feeders[f.id]]);
  if (lv.every(v => v === 2)) return 'POWER RESTORED';
  if (lv.every(v => v === 0)) return 'BLACKOUT';
  return lv.some(v => v === 2) ? 'PARTIAL POWER' : 'EMERGENCY POWER';
}

// what a client may see: never the campaign's hidden facts (those live in campaign.plot)
export function gridSummary(grid) {
  const services = {};
  for (const id of Object.keys(SERVICES)) services[id] = serviceState(grid, id);
  return { label: gridLabel(grid), light: cityLight(grid), feeders: { ...grid.feeders }, services };
}
