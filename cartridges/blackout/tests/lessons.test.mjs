import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission, grantLease, expireLease, campaignSummary } from '../campaign.js';
import { nodeView } from '../dialogue.js';
import { FEEDERS } from '../grid.js';
import { lessonSites, resetLessonSites, cableDistance, continuityPuzzle, probeContinuity, continuityCheck, loadPuzzle, loadCheck, breakerAmps, TERMINALS } from '../lessons.js';

// v21.33: Harold's first two lessons, Continuity and Resistance. The places are worked out from the spawn town.
const SEED = 'harbor-falcon-42', OTHER = 'amber-north-7';
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
const strip = S => JSON.parse(JSON.stringify(S));

W.buildWorld(OTHER, { render: false }); resetLessonSites();
const other = strip(lessonSites());
W.buildWorld(SEED, { render: false }); resetLessonSites();
const sites = strip(lessonSites());

test('sites: every one is found, the same for a seed and different between seeds', () => {
  for (const S of [sites, other]) {
    assert.ok(S.substation && S.substation.gate, 'a substation with a gate on the street');
    assert.ok(S.farad && S.ohm, 'both Electrons have a door'); assert.match(S.farad.address, /^\d+ [A-Z0-9 ]+$/); assert.match(S.ohm.address, /^\d+ [A-Z0-9 ]+$/);
    assert.ok(S.cabinets.residential && S.cabinets.commerce, 'both street cabinets');
    assert.ok(S.route && S.route.length >= 5 && S.markers.length === S.route.length - 2, 'a cable route with its markers');
  }
  assert.notDeepEqual(sites.substation, other.substation); assert.notEqual(sites.farad.address + sites.ohm.address, other.farad.address + other.ohm.address);
  // built again from scratch, with more of the world streamed in first: the same places
  W.buildWorld(SEED, { render: false }); for (let i = 0; i < 100 && W.unitStats().ready < 2; i++) W.streamWorld([W.SPAWN, { x: W.SPAWN.x + 20000, y: W.SPAWN.y + 8000 }], { load: 2, keep: 3, budget: 99 });   // (as many goes as a busy machine needs: the budget is in milliseconds)
  assert.ok(W.unitStats().ready > 1, 'more than the spawn town is loaded'); resetLessonSites();
  assert.deepEqual(strip(lessonSites()), sites);
});

test('sites: the cable runs from the substation gate to the residential cabinet along the roads, markers beside it', () => {
  const R = sites.route, g = sites.substation.gate, c = sites.cabinets.residential;
  assert.ok(Math.hypot(R[0].x - g.x, R[0].y - g.y) < 200, 'it starts at the gate');
  assert.ok(Math.hypot(R[R.length - 1].x - c.x, R[R.length - 1].y - c.y) < 200, 'it ends at the cabinet');
  let len = 0; for (let i = 1; i < R.length; i++) len += Math.hypot(R[i].x - R[i - 1].x, R[i].y - R[i - 1].y);
  assert.ok(len > 3000 && len < 14000, `a walk of ${Math.round(len / 10)} m`);
  for (const m of sites.markers) assert.ok(cableDistance(m.x, m.y) < 200, 'each marker stands beside the cable');
  assert.ok(cableDistance(sites.ohm.x, sites.ohm.y) > 0);
});

test('continuity: the tester beeps across whole links only; only the open link is the answer', () => {
  const P = continuityPuzzle(SEED), b = P.broken;
  assert.equal(P.terminals.length, TERMINALS); assert.ok(b >= 0 && b < TERMINALS - 1);
  assert.equal(probeContinuity(P, 0, TERMINALS - 1), false, 'end to end is open');
  assert.equal(probeContinuity(P, b, b + 1), false); assert.equal(probeContinuity(P, b + 1, b), false, 'either way round');
  if (b > 0) assert.equal(probeContinuity(P, 0, b), true);
  if (b < TERMINALS - 2) assert.equal(probeContinuity(P, b + 1, TERMINALS - 1), true);
  assert.equal(probeContinuity(P, 3, 3), false); assert.equal(probeContinuity(P, -1, 4), false);
  for (let k = 0; k < TERMINALS - 1; k++) assert.equal(continuityCheck(P, k), k === b);
  assert.equal(continuityCheck(P, '3'), false); assert.equal(continuityCheck(P, undefined), false);
  assert.deepEqual(continuityPuzzle(SEED), P, 'the same for a seed');
  const seen = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(s => continuityPuzzle(s).broken)); assert.ok(seen.size >= 3, 'and varies between seeds');
});

test('resistance: every panel has answers, starts overloaded, and the check refuses junk', () => {
  for (const seed of [SEED, OTHER, 'a', 'b', 'c', 'd', 'e', 'f']) {
    const P = loadPuzzle(seed);
    assert.equal(P.loads.length, 6); for (const L of P.loads) assert.equal(L.amps, 240 / L.ohm);
    assert.equal(loadCheck(P, P.start), false, `${seed}: wired to trip`);
    let answers = 0; const a = [0, 0, 0, 0, 0, 0];
    for (let n = 0; n < 729; n++) { let k = n; for (let i = 0; i < 6; i++) { a[i] = k % 3; k = Math.floor(k / 3); } if (loadCheck(P, a)) answers++; }
    assert.ok(answers >= 1, `${seed}: ${answers} answers`);
  }
  const P = loadPuzzle(SEED);
  assert.equal(loadCheck(P, [0, 1, 2]), false); assert.equal(loadCheck(P, [0, 1, 2, 3, 0, 1]), false); assert.equal(loadCheck(P, 'x'), false);
  assert.deepEqual(breakerAmps(P, [0, 0, 0, 0, 0, 0]), [P.loads.reduce((s, L) => s + L.amps, 0), 0, 0]);
});

test('campaign: a locked feeder stays live when the lease runs out; old saves load with nothing locked', () => {
  const c = createCampaign(SEED); grantLease(c, 100); c.locked.push('residential');
  expireLease(c);
  for (const f of FEEDERS) assert.equal(c.grid.feeders[f.id], f.id === 'residential' ? 'live' : 'emergency', f.id);
  const old = JSON.parse(JSON.stringify(c)); delete old.locked;
  assert.deepEqual(createCampaign(SEED, old).locked, []);
  const s = campaignSummary(createCampaign(SEED), null, { farad: '12 OAK ST' });
  assert.deepEqual(s.locked, []); assert.equal(s.rank, null); assert.equal('plot' in s, false);
});

test('dialogue: Harold ends his scene with the address, filled in by the sim', () => {
  const v = nodeView('harold-intro', 'n15', { farad: '12 OAK ST' });
  assert.match(v.text, /Go to 12 OAK ST\./); assert.doesNotMatch(v.text, /\{/);
  assert.match(nodeView('harold-call', 'c2', { ohm: '9 ELM RD' }).text, /9 ELM RD/);
});

// the lessons played through the sim
function lessonGame() {
  const c = createCampaign(W.worldSeed()); completeMission(c, 'dark-city'); grantLease(c, 5000); completeMission(c, 'meet-harold');
  const out = [], saves = [];
  const sim = createSim({ emit: (to, m) => out.push([to, m]), campaign: c, onCampaign: s => saves.push(s) });
  const P = sim.addPlayer({ id: 1, name: 'T' });
  return { sim, P, out, saves };
}
const put = (P, q, off = 0) => Object.assign(P, { x: q.x + Math.cos(q.a || 0) * off, y: q.y + Math.sin(q.a || 0) * off, inside: null, vehicle: null, vx: 0, vy: 0 });
function talkThrough(sim, out) {   // answer every node: the first choice, or continue
  for (let i = 0; i < 40 && sim.statusFor(1).scene; i++) { const n = sim.statusFor(1).scene; if (n.wait) { run(sim, n.wait + .2); continue; } sim.sceneChoose(1, 0); }
}

test('lessons: Farad at her door, the trace from the fence, the tester at the cabinet; residential locked in', () => {
  const { sim, P, out } = lessonGame(), S = lessonSites();
  let st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'continuity'); assert.match(st.campaign.brief, new RegExp(S.farad.address));
  assert.ok(st.campaign.target && Math.hypot(st.campaign.target.x - S.farad.x, st.campaign.target.y - S.farad.y) < 5, 'the marker is on Farad\'s door');
  put(P, S.farad, 3000); run(sim, .2); assert.equal(sim.statusFor(1).actors, undefined, 'far off: nobody at the door');
  put(P, S.farad, 600); run(sim, .2);
  st = sim.statusFor(1); assert.equal(st.actors?.[0]?.id, 'farad'); assert.equal(st.actors[0].m, 'wait'); assert.equal(st.scene, undefined);
  put(P, S.farad, 60); run(sim, .2);
  st = sim.statusFor(1); assert.equal(st.actors[0].m, 'talk'); assert.equal(st.scene.who, 'farad');
  talkThrough(sim, out);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'continuity-trace'); assert.ok(sim.campaign.relationships.includes('farad'));
  run(sim, 6); assert.equal(sim.statusFor(1).actors, undefined, 'and she goes in');
  // the fence
  const g = S.substation.gate;
  assert.ok(Math.hypot(st.campaign.target.x - g.x, st.campaign.target.y - g.y) < 5, 'the marker is on the substation gate'); assert.equal(st.campaign.cable, undefined);
  put(P, g); run(sim, .1);
  st = sim.statusFor(1); assert.equal(st.campaign.target, null, 'past the fence there is no marker'); assert.ok(st.campaign.cable < 200, 'the meter reads the cable');
  assert.match(last(out, 'toast').text, /cable markers/);
  { const near = st.campaign.cable; put(P, { x: g.x + 3000, y: g.y + 3000 }); assert.ok(sim.statusFor(1).campaign.cable > near + 500, 'off the route the meter drops'); }
  // the cabinet
  const cab = S.cabinets.residential, Pz = continuityPuzzle(W.worldSeed());
  put(P, { x: cab.x + 200, y: cab.y }); out.length = 0; sim.interact(1); assert.equal(last(out, 'console'), undefined, 'not at the cabinet');
  put(P, cab); sim.interact(1); const open = last(out, 'console'); assert.equal(open.id, 'continuity');
  sim.consoleSolve(1, 'continuity', [(Pz.broken + 1) % (TERMINALS - 1)]); assert.equal(last(out, 'console-result').ok, false, 'a whole link is not the answer');
  put(P, { x: cab.x + 200, y: cab.y }); sim.consoleSolve(1, 'continuity', [Pz.broken]); assert.equal(last(out, 'console-result').ok, false, 'not from down the street');
  put(P, cab); sim.consoleSolve(1, 'continuity', [Pz.broken]); assert.equal(last(out, 'console-result').ok, true);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'resistance-call'); assert.deepEqual(st.campaign.locked, ['residential']); assert.equal(sim.campaign.grid.feeders.residential, 'live');
});

test('lessons: Harold calls, Ohm at his shop, the load shared; commerce locked in, rank Static, and both survive the lease', () => {
  const { sim, P, out } = lessonGame(), S = lessonSites();
  sim.campaign.mission = 'resistance-call'; sim.campaign.locked.push('residential');
  put(P, S.farad, 600); run(sim, 10); assert.equal(sim.statusFor(1).scene, undefined, 'not straight away');
  run(sim, 16); let st = sim.statusFor(1);
  assert.equal(st.scene?.who, 'harold-radio', 'Harold on the commlink'); assert.equal(st.actors, undefined, 'and nobody walks up');
  talkThrough(sim, out);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'resistance'); assert.match(st.campaign.hint, new RegExp(S.ohm.address));
  put(P, S.ohm, 60); run(sim, .3); st = sim.statusFor(1); assert.equal(st.scene?.who, 'ohm');
  talkThrough(sim, out);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'resistance-load');
  const cab = S.cabinets.commerce; assert.ok(Math.hypot(st.campaign.target.x - cab.x, st.campaign.target.y - cab.y) < 5);
  put(P, cab); out.length = 0; sim.interact(1); assert.equal(last(out, 'console').id, 'resistance');
  const Pz = loadPuzzle(W.worldSeed());
  sim.consoleSolve(1, 'resistance', Pz.start); assert.equal(last(out, 'console-result').ok, false, 'as wired, it trips');
  const a = [0, 0, 0, 0, 0, 0]; for (let n = 0; n < 729; n++) { let k = n; for (let i = 0; i < 6; i++) { a[i] = k % 3; k = Math.floor(k / 3); } if (loadCheck(Pz, a)) break; }
  sim.consoleSolve(1, 'resistance', a.slice()); assert.equal(last(out, 'console-result').ok, true);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'lessons-done'); assert.equal(st.campaign.rank, 'STATIC');
  assert.deepEqual(st.campaign.locked, ['residential', 'commerce']);
  sim.campaign.lease.left = .01; run(sim, .1);
  for (const f of FEEDERS) assert.equal(sim.campaign.grid.feeders[f.id], ['residential', 'commerce'].includes(f.id) ? 'live' : 'emergency', f.id);
});
