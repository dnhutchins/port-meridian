// Port Meridian — the Blackout campaign (v21.0): missions, what they grant, and what they change.
//
// A mission is data: where its objective is (`console` names a site the world provides), what the
// player is told, and what finishing it does to the grid and to what the player holds. The sim owns
// when a mission is done; this file owns what that means. The state is one small JSON object the
// server stores per world seed (and a solo game keeps in the browser).
import { createGrid, setFeeder, gridSummary, FEEDERS } from './grid.js';

export const CAMPAIGN_ID = 'the-blackout';
export const CAMPAIGN_VERSION = 2;   // (v21.2 adds flags and the lease without a version bump: older saves load with them empty)
export const LEASE_DAYS = 3;          // the Society's borrowed power, in game days
export const CONSOLE_REACH = 24;   // how close to a console's spot you must stand to use it (interior units)

export const MISSIONS = {
  'dark-city': {
    title: 'DARK CITY',
    brief: 'Port Meridian has been dark since the surge. A municipal relay is hidden in a downtown office: find its network cabinet in the back rooms and bring the emergency circuit up.',
    hint: 'Enter the marked office and search the private rooms at the back.',
    console: 'relay',
    done: {
      feeders: { civic: 'emergency' },
      grant: { access: ['municipal-network'], equipment: ['commlink'], relationships: [] },
      toast: 'MUNICIPAL RELAY ONLINE · Emergency radio and the civic workshops are back. The rest of the city is still dark.'
    },
    next: 'meet-harold'
  },
  // Leaving the office: Harold runs up (the scene is in dialogue.js, played by the sim), the city is
  // lit on borrowed power, and he offers the training.
  'meet-harold': {
    title: 'SIGNAL IN THE DARK',
    brief: 'The cabinet is closed. Somewhere out there, someone noticed.',
    hint: 'Leave the office.',
    scene: 'harold-intro',
    done: {
      feeders: {},
      grant: { access: [], equipment: [], relationships: ['harold'] },
      toast: 'SOCIETY OF WATT · Harold wants to train you as an Electron.'
    },
    next: 'continuity'
  },
  // The first lesson. Nothing in the world completes it yet.
  'continuity': {
    title: 'LESSON 1 · CONTINUITY',
    brief: 'Harold will call when the first lesson is ready: following a feeder from the substation fence back to the street. Until then the lights are borrowed, and the clock is running.',
    hint: 'The first lesson is on its way. Watch the lease.',
    open: true
  }
};

const strings = a => Array.isArray(a) ? a.filter(x => typeof x === 'string').slice(0, 64) : [];

export function createCampaign(seed, saved = null) {
  if (saved && saved.mission === 'trace-feeder') saved = { ...saved, mission: 'meet-harold' };   // v21.0's stub became the Harold scene
  const ok = saved && saved.version === CAMPAIGN_VERSION && saved.seed === seed && MISSIONS[saved.mission];
  if (ok) {
    const L = saved.lease && Number.isFinite(saved.lease.left) && Number.isFinite(saved.lease.total) ? { left: Math.max(0, saved.lease.left), total: Math.max(1, saved.lease.total), warned: saved.lease.warned | 0 } : null;
    return {
      version: CAMPAIGN_VERSION, id: CAMPAIGN_ID, seed, mission: saved.mission, flags: strings(saved.flags), lease: L,
      done: strings(saved.done), access: strings(saved.access), equipment: strings(saved.equipment), relationships: strings(saved.relationships),
      grid: createGrid(saved.grid), plot: saved.plot && typeof saved.plot === 'object' ? { ...saved.plot } : newPlot()
    };
  }
  return {
    version: CAMPAIGN_VERSION, id: CAMPAIGN_ID, seed, mission: 'dark-city', done: [], flags: [], lease: null,
    access: [], equipment: [], relationships: [], grid: createGrid(), plot: newPlot()
  };
}

// The campaign's hidden truth: the regional plant is running; its output is being diverted to a
// facility the player hasn't found. Never part of a summary a client receives.
function newPlot() {
  return { plant: 'running', outputMw: 640, divertedMw: 586, destination: 'meridian-research-annex', found: false };
}

// Finish a mission: apply what it grants and changes, and move on. Returns its toast, or null if it
// wasn't the current mission (so a late or repeated call changes nothing).
export function completeMission(c, id) {
  const M = MISSIONS[id];
  if (!M || c.mission !== id || !M.done || c.done.includes(id)) return null;
  c.done.push(id);
  for (const [f, level] of Object.entries(M.done.feeders || {})) setFeeder(c.grid, f, level);
  for (const k of ['access', 'equipment', 'relationships']) for (const g of M.done.grant?.[k] || []) if (!c[k].includes(g)) c[k].push(g);
  if (M.next && MISSIONS[M.next]) c.mission = M.next;
  return M.done.toast;
}

export function hasFlag(c, f) { return c.flags.includes(f); }
export function setFlag(c, f) { if (typeof f === 'string' && f && !c.flags.includes(f) && c.flags.length < 64) c.flags.push(f); }

// The Society's borrowed power: every feeder live, for `seconds` of play (the sim's clock, so
// skipping the hour doesn't spend it). Idempotent: it can only be granted once.
export function grantLease(c, seconds) {
  if (hasFlag(c, 'powered')) return false;
  setFlag(c, 'powered');
  for (const f of FEEDERS) setFeeder(c.grid, f.id, 'live');
  c.lease = { left: seconds, total: seconds, warned: 0 };
  return true;
}

// advance the lease; returns 'expired', 'warn-day', 'warn-hours' or null
export function tickLease(c, dt) {
  const L = c.lease; if (!L) return null;
  L.left -= dt;
  if (L.left <= 0) return 'expired';
  if (L.warned < 1 && L.left < L.total / 3) { L.warned = 1; return 'warn-day'; }
  if (L.warned < 2 && L.left < L.total / 12) { L.warned = 2; return 'warn-hours'; }
  return null;
}

// the lease runs out: what was only borrowed drops to the Society's backup trickle
export function expireLease(c) {
  c.lease = null;
  for (const f of FEEDERS) if (c.grid.feeders[f.id] === 'live') setFeeder(c.grid, f.id, 'emergency');
}

export function campaignSummary(c, site) {
  const M = MISSIONS[c.mission];
  return {
    id: c.id, mission: c.mission, title: M.title, brief: M.brief, hint: M.hint, open: !!M.open,
    // the world position of the current objective, if it has one (the relay office's door)
    target: M.console && site && !c.done.includes(c.mission) ? { x: site.x, y: site.y, buildingId: site.buildingId, console: M.console } : null,
    grid: { ...gridSummary(c.grid), ...(c.lease ? { label: 'BORROWED POWER' } : {}) },
    lease: c.lease ? { left: Math.max(0, Math.round(c.lease.left)), total: c.lease.total } : null,
    done: [...c.done], access: [...c.access], equipment: [...c.equipment], relationships: [...c.relationships]
  };
}
