import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { Pl } from './story.mjs';
import { createSim } from '../index.js';
import { createGrid, setFeeder, serviceState, cityLight, gridSummary, FEEDERS } from '../grid.js';
import { createCampaign, completeMission, campaignSummary, MISSIONS, CAMPAIGN_VERSION, savedCampaignState, setFlag, LIST_MAX } from '../campaign.js';
import { createRelayPuzzle, relayPuzzleSolution } from '../relay-puzzle.js';

// v21.0: The Blackout. The grid, the first mission, and the municipal relay hidden in an office.
const SEED = 'harbor-falcon-42';
W.buildWorld(SEED, { render: false });

test('grid: a dead city is dark; feeders switch services on, and say what is limited', () => {
  const g = createGrid();
  assert.equal(cityLight(g), 0);
  assert.equal(gridSummary(g).label, 'BLACKOUT');
  for (const id of ['radio', 'workshop', 'fuel', 'transit']) assert.equal(serviceState(g, id), 'offline', id);
  assert.equal(setFeeder(g, 'civic', 'emergency'), true);
  assert.equal(setFeeder(g, 'civic', 'emergency'), false, 'setting the same level again changes nothing');
  assert.equal(setFeeder(g, 'nope', 'live'), false);
  assert.equal(serviceState(g, 'radio'), 'online');
  assert.equal(serviceState(g, 'workshop'), 'limited', 'workshops run on emergency power, slowly');
  assert.equal(serviceState(g, 'transit'), 'offline');
  assert.ok(cityLight(g) > 0 && cityLight(g) < .2);
  for (const f of FEEDERS) setFeeder(g, f.id, 'live');
  assert.equal(cityLight(g), 1); assert.equal(gridSummary(g).label, 'POWER RESTORED');
});

test('campaign: a fresh game starts dark on the first mission; saves load only for their own seed and version', () => {
  const c = createCampaign(SEED);
  assert.equal(c.mission, 'dark-city'); assert.equal(c.grid.feeders.civic, 'dead');
  assert.equal(c.plot.plant, 'running', 'the plant is up; the power is being taken');
  const saved = JSON.parse(JSON.stringify(c)); saved.mission = 'continuity'; saved.done = ['dark-city'];
  assert.equal(createCampaign(SEED, saved).mission, 'continuity');
  assert.equal(createCampaign('another-seed', saved).mission, 'dark-city', 'a different city starts over');
  assert.equal(createCampaign(SEED, { ...saved, version: CAMPAIGN_VERSION - 1 }).mission, 'dark-city', 'an old save format starts over');
  assert.equal(createCampaign(SEED, { ...saved, mission: 'made-up' }).mission, 'dark-city');
});

test('campaign: finishing the relay mission grants and changes exactly what it says, once', () => {
  const c = createCampaign(SEED);
  assert.equal(completeMission(c, 'continuity'), null, 'only the current mission can be completed');
  const text = completeMission(c, 'dark-city');
  assert.match(text, /RELAY ONLINE/);
  assert.equal(c.grid.feeders.civic, 'emergency'); assert.equal(c.grid.feeders.transit, 'dead');
  assert.deepEqual(c.access, ['municipal-network']); assert.deepEqual(c.equipment, ['commlink']);
  assert.equal(c.mission, 'meet-harold'); assert.deepEqual(c.done, ['dark-city']);
  assert.equal(completeMission(c, 'dark-city'), null, 'and not twice');
  assert.equal(MISSIONS['kept-lit'].open, true, '(v24.12) the story ends, and the city goes on'); for (const k of ['somebody-beside-it', 'the-cabin', 'stand-by', 'teach', 'same-porch', 'one-street', 'first-electron', 'paper-floor', 'seal', 'order-read', 'a-name', 'records', 'query', 'harold-steps', 'steady', 'racks', 'rundown', 'last-words', 'inside', 'cooling', 'feedback', 'steady-call', 'out-there', 'meet-pascal', 'interlock', 'go-in', 'root', 'warden', 'climb', 'found', 'key', 'crack', 'gate-fight', 'gate-open', 'tapped', 'under', 'handshake-done', 'route-done', 'lessons-done', 'load-done', 'induction-done', 'short-done', 'splice-done', 'budget-done', 'link-up', 'link-done', 'address-done', 'traced']) assert.ok(!MISSIONS[k].open, k);
  // every mission's next exists, and only the last is open
  for (const [k, M] of Object.entries(MISSIONS)) { if (M.next) assert.ok(MISSIONS[M.next], `${k} → ${M.next}`); else assert.ok(M.open, `${k} ends the chain`); }
});

test('campaign: a client summary never carries the hidden plot', () => {
  const c = createCampaign(SEED), sum = campaignSummary(c, { x: 1, y: 2, buildingId: 3 });
  const json = JSON.stringify(sum);
  for (const secret of ['plot', 'divert', 'annex', 'outputMw', 'running']) assert.ok(!json.includes(secret), `no “${secret}” in the summary`);
  assert.deepEqual(sum.target, { x: 1, y: 2, buildingId: 3, console: 'relay' });
});

test('relay site: one downtown office, with a walkable closet, the same however it is asked', () => {
  const b = Pl.relaySite();
  assert.ok(b, 'a relay office exists'); assert.equal(W.interiorKindOf(b), 'office');
  assert.ok(b._u.spawn, 'in the spawn settlement');
  assert.equal(Pl.relaySite(), b, 'stable');
  const I = W.interiorFor(b), C = I.utilityCloset;
  assert.ok(C, 'its interior has the cabinet'); assert.equal(I.rooms.some(r => r.kind === 'utility'), true);
  // reachable: the cabinet's standing spot is open floor, inside the room, clear of every solid
  const q = C.interaction;
  assert.ok(q.x > 0 && q.x < I.L && q.y > 0 && q.y < I.D);
  assert.equal(I.solids.some(s => q.x > s.x0 - 3 && q.x < s.x1 + 3 && q.y > s.y0 - 3 && q.y < s.y1 + 3), false, 'a person fits at the cabinet');
  // no other office carries one (v22.5: but the telephone exchange's carrier rack; v24.11: and the tower's records room)
  let others = 0; const X = Pl.exchangeSite(), T = Pl.towerSite();
  for (const o of W.buildings) if (o !== b && o !== X && o !== T && W.interiorKindOf(o) === 'office') { if (W.interiorFor(o).utilityCloset) others++; if (others > 40) break; }
  assert.equal(others, 0);
});

// walk a player to the cabinet through the real sim
function relayGame() {
  const out = [], saves = [];
  const sim = createSim({ emit: (to, m) => out.push([to, m]), campaign: null, onCampaign: s => saves.push(s) });
  const P = sim.addPlayer({ id: 1, name: 'T' });
  const b = Pl.relaySite(), I = W.interiorFor(b), post = W.doorPost(b);
  P.inside = { id: b.id, b, I }; P.x = post.inX; P.y = post.inY;
  return { sim, P, b, I, out, saves };
}
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];

test('relay: E at the cabinet opens the console; only the sim decides whether the circuit is closed', () => {
  const { sim, P, b, I, out, saves } = relayGame();
  const c = I.utilityCloset.interaction;
  P.ix = I.L / 2; P.iy = I.D / 2;                           // mid-floor, far from the cabinet
  sim.interact(1); assert.equal(last(out, 'console'), undefined, 'not at the cabinet: nothing opens');
  P.ix = c.x; P.iy = c.y;
  sim.interact(1);
  const open = last(out, 'console'); assert.ok(open, 'the console opens'); assert.equal(open.key, b.id);
  const puzzle = createRelayPuzzle(open.seed, open.key), solution = relayPuzzleSolution(open.seed, open.key);
  sim.consoleSolve(1, 'relay', puzzle.tiles.map(t => t.rotation));
  assert.equal(last(out, 'console-result').ok, false, 'the scrambled board is refused');
  assert.equal(sim.campaign.grid.feeders.civic, 'dead'); assert.equal(saves.length, 0);
  sim.consoleSolve(1, 'relay', [1, 2, 3]);
  assert.equal(last(out, 'console-result').ok, false, 'a short or junk answer is refused');
  P.ix = 4; P.iy = 4;                                       // walked away from the cabinet
  sim.consoleSolve(1, 'relay', solution);
  assert.equal(sim.campaign.grid.feeders.civic, 'dead', 'a solution sent from across the room does nothing');
  P.ix = c.x; P.iy = c.y;
  sim.consoleSolve(1, 'relay', solution);
  assert.equal(last(out, 'console-result').ok, true);
  assert.equal(sim.campaign.grid.feeders.civic, 'emergency'); assert.equal(sim.campaign.mission, 'meet-harold');
  assert.equal(saves.length, 1, 'saved once'); assert.equal(saves[0].grid.feeders.civic, 'emergency');
  sim.consoleSolve(1, 'relay', solution); assert.equal(saves.length, 1, 'a repeat changes and saves nothing');
  const st = sim.statusFor(1).campaign;
  assert.equal(st.mission, 'meet-harold'); assert.equal(st.grid.label, 'EMERGENCY POWER'); assert.equal(st.target, null);
});

test('blackout: no repairs, no pumps and no trains until their feeders are up', () => {
  const { sim, P, out } = relayGame(); P.inside = null;
  sim.rail(1, { op: 'go', to: 'x' });
  assert.match(last(out, 'toast').text, /TRANSIT OFFLINE/);
  sim.garage(1, { op: 'paint', i: 0 });
  assert.match(last(out, 'toast').text, /WORKSHOP OFFLINE/);
  sim.campaign.grid.feeders.civic = 'emergency';
  out.length = 0; sim.garage(1, { op: 'paint', i: 0 });
  assert.ok(!out.some(([, m]) => /WORKSHOP OFFLINE/.test(m.text || '')), 'on emergency power the workshop answers');
});

test('the crime and contest systems are gone from the sim', () => {
  const sim = createSim({ emit() {} });
  for (const k of ['activity', 'publicActs', 'bots', 'acts', 'records', 'helis', 'roadblocks']) assert.equal(k in sim, false, k);
  const P = sim.addPlayer({ id: 1, name: 'T' });
  for (const k of ['wanted', 'job', 'taxi', 'act', 'frozen']) assert.equal(k in P, false, k);
  assert.equal('wanted' in sim.statusFor(1) || 'job' in sim.statusFor(1) || 'act' in sim.statusFor(1), false);
});

// v22.10: saves (docs/MAINTENANCE-PLAN.md). Every mission id a release ever saved: today's, and v21.0's stub.
const PAST_MISSIONS = [...Object.keys(MISSIONS), 'trace-feeder'];
test('saves: every mission id ever saved still loads, through JSON as the browser keeps it', () => {
  for (const id of PAST_MISSIONS) {
    const saved = JSON.parse(JSON.stringify({ ...createCampaign(SEED), mission: id, done: ['dark-city'] }));
    assert.equal(savedCampaignState(SEED, saved), 'ok', id);
    const c = createCampaign(SEED, saved);
    assert.equal(c.mission, id === 'trace-feeder' ? 'meet-harold' : id, id); assert.deepEqual(c.done, ['dark-city'], id);
  }
});

test('saves: an unknown mission, another version or another seed is not readable (the client backs it up)', () => {
  const base = createCampaign(SEED);
  assert.equal(savedCampaignState(SEED, null), 'none');
  assert.equal(savedCampaignState(SEED, { ...base, mission: 'from-a-newer-build' }), 'unknown');
  assert.equal(savedCampaignState(SEED, { ...base, version: CAMPAIGN_VERSION + 1 }), 'unknown');
  assert.equal(savedCampaignState('other-seed', base), 'unknown');
  assert.equal(createCampaign(SEED, { ...base, mission: 'from-a-newer-build', done: ['x'] }).done.length, 0, 'createCampaign starts again: hence the backup');
});

test('saves: 100 finished missions and 100 flags survive a save and load (the lists hold 512)', () => {
  const c = createCampaign(SEED);
  for (let i = 0; i < 100; i++) { c.done.push('mission-' + i); setFlag(c, 'flag-' + i); }
  const back = createCampaign(SEED, JSON.parse(JSON.stringify(c)));
  assert.equal(back.done.length, 100); assert.equal(back.flags.length, 100);
  assert.equal(back.done[99], 'mission-99'); assert.equal(back.flags[99], 'flag-99');
  assert.equal(LIST_MAX, 512);
  for (let i = 100; i < 600; i++) setFlag(back, 'flag-' + i);
  assert.equal(back.flags.length, 512, 'setFlag stops at the same bound the load keeps');
});
