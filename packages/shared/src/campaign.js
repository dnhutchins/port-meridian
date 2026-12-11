// Port Meridian — the Blackout campaign (v21.0): missions, what they grant, and what they change.
//
// A mission is data: where its objective is (`console` names a site the world provides), what the
// player is told, and what finishing it does to the grid and to what the player holds. The sim owns
// when a mission is done; this file owns what that means. The state is one small JSON object the
// server stores per world seed (and a solo game keeps in the browser).
import { createGrid, setFeeder, gridSummary } from './grid.js';

export const CAMPAIGN_ID = 'the-blackout';
export const CAMPAIGN_VERSION = 2;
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
    next: 'trace-feeder'
  },
  // The first thread of the larger story. Nothing in the world completes it yet.
  'trace-feeder': {
    title: 'TRACE THE FEEDER',
    brief: 'The relay is alive, and the municipal network can see the regional bus. Something out there is taking the power the plant should be sending here. Find someone who can trace it.',
    hint: 'More of the campaign is on its way.',
    open: true
  }
};

const strings = a => Array.isArray(a) ? a.filter(x => typeof x === 'string').slice(0, 64) : [];

export function createCampaign(seed, saved = null) {
  const ok = saved && saved.version === CAMPAIGN_VERSION && saved.seed === seed && MISSIONS[saved.mission];
  if (ok) {
    return {
      version: CAMPAIGN_VERSION, id: CAMPAIGN_ID, seed, mission: saved.mission,
      done: strings(saved.done), access: strings(saved.access), equipment: strings(saved.equipment), relationships: strings(saved.relationships),
      grid: createGrid(saved.grid), plot: saved.plot && typeof saved.plot === 'object' ? { ...saved.plot } : newPlot()
    };
  }
  return {
    version: CAMPAIGN_VERSION, id: CAMPAIGN_ID, seed, mission: 'dark-city', done: [],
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

export function campaignSummary(c, site) {
  const M = MISSIONS[c.mission];
  return {
    id: c.id, mission: c.mission, title: M.title, brief: M.brief, hint: M.hint, open: !!M.open,
    // the world position of the current objective, if it has one (the relay office's door)
    target: M.console && site && !c.done.includes(c.mission) ? { x: site.x, y: site.y, buildingId: site.buildingId, console: M.console } : null,
    grid: gridSummary(c.grid), done: [...c.done], access: [...c.access], equipment: [...c.equipment], relationships: [...c.relationships]
  };
}
