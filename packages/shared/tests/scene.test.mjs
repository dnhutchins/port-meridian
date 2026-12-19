import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { createSim, CLOCK_RATE } from '../src/sim.js';
import { createCampaign, completeMission, grantLease, tickLease, expireLease, MISSIONS, LEASE_DAYS } from '../src/campaign.js';
import { DIALOGUES, nodeView, dialogueNode } from '../src/dialogue.js';
import { cityLight, FEEDERS } from '../src/grid.js';

// v21.2: Harold, the lease and the light wave.
const SEED = 'harbor-falcon-42';
W.buildWorld(SEED, { render: false });
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];

// a game whose relay mission is done and whose player stands on the street outside the office
function streetGame(extra = null) {
  const c = createCampaign(W.worldSeed()); completeMission(c, 'dark-city'); if (extra) extra(c);
  const out = [], saves = [];
  const sim = createSim({ offline: true, emit: (to, m) => out.push([to, m]), campaign: c, onCampaign: s => saves.push(s) });
  const P = sim.addPlayer({ id: 1, name: 'T' });
  const post = W.doorPost(W.relaySite()); Object.assign(P, { x: post.x, y: post.y, a: post.a, inside: null });
  return { sim, P, out, saves };
}
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };

test('dialogue: every node leads somewhere real, and the views carry no effects', () => {
  for (const [id, D] of Object.entries(DIALOGUES)) {
    assert.ok(D.nodes[D.start], `${id} start`); assert.ok(D.nodes[D.resume], `${id} resume`);
    for (const [nid, n] of Object.entries(D.nodes)) {
      for (const to of [n.next, ...(n.choices || []).map(c => c.next)].filter(Boolean)) assert.ok(D.nodes[to], `${id}.${nid} -> ${to}`);
      assert.ok(n.text && ['harold', 'you', 'radio', 'sys'].includes(n.who), `${id}.${nid} speaks`);
    }
  }
  const v = nodeView('harold-intro', 'n8'); assert.equal(v.who, 'radio'); assert.equal('effect' in v, false);
  assert.deepEqual(nodeView('harold-intro', 'n1').choices.length, 3);
});

test('lease: three game days of play, spent by the sim clock; expiry drops the borrowed feeders to emergency', () => {
  const c = createCampaign(SEED); completeMission(c, 'dark-city');
  assert.equal(grantLease(c, 100), true); assert.equal(grantLease(c, 100), false, 'only once');
  for (const f of FEEDERS) assert.equal(c.grid.feeders[f.id], 'live');
  assert.equal(cityLight(c.grid), 1);
  assert.equal(tickLease(c, 30), null);
  assert.equal(tickLease(c, 40), 'warn-day'); assert.equal(tickLease(c, 1), null);
  assert.equal(tickLease(c, 21), 'warn-hours');
  assert.equal(tickLease(c, 20), 'expired');
  expireLease(c);
  assert.equal(c.lease, null);
  for (const f of FEEDERS) assert.equal(c.grid.feeders[f.id], 'emergency');
  assert.ok(Math.abs(LEASE_DAYS * 1440 / CLOCK_RATE - 5760) < 1e-9, 'three game days are 96 minutes of play');
});

test('scene: leaving the office brings Harold; his talk lights the city on a lease, once', () => {
  const { sim, P, out, saves } = streetGame();
  assert.equal(sim.campaign.mission, 'meet-harold');
  run(sim, .2);
  let st = sim.statusFor(1); assert.equal(st.actors?.[0]?.id, 'harold', 'Harold is on the street'); assert.equal(st.scene, undefined, 'still running up');
  assert.equal(st.actors[0].m, 'run', '(v21.32) his mode, for the scene camera');
  const clk0 = sim.clock; assert.ok(clk0 >= 20.5 * 60, '(v21.32) the blackout starts at night');
  const d0 = Math.hypot(st.actors[0].x - P.x, st.actors[0].y - P.y); assert.ok(d0 > 250, `he starts a way off (${d0 | 0})`);
  run(sim, 12);
  st = sim.statusFor(1); assert.equal(st.scene.id, 'n0', 'he arrives and speaks'); assert.equal(st.actors[0].m, 'talk');
  assert.equal(sim.clock, clk0, '(v21.32) and the night holds until the lights come back'); assert.equal(last(out, 'scene').node.who, 'harold');
  assert.equal(st.campaign.grid.label, 'EMERGENCY POWER', 'the city is still dark');
  // a choice node does not advance on a bare key, and a junk choice is refused
  assert.equal(sim.sceneChoose(1, 0), true, 'n0 advances');
  assert.equal(sim.statusFor(1).scene.id, 'n1'); assert.equal(sim.sceneChoose(1, 9), false); assert.equal(sim.sceneChoose(1, 0), true);
  assert.ok(sim.campaign.flags.includes('asked-name'), 'the choice is remembered');
  // on to the radio line
  for (let i = 0; i < 30 && sim.statusFor(1).scene?.id !== 'n8'; i++) sim.sceneChoose(1, 0);
  assert.equal(sim.statusFor(1).scene.id, 'n8', 'the radio answers');
  assert.ok(!out.some(([, m]) => m.t === 'fx' && m.k === 'surge'), '(v21.32) the lights wait for the pause, not this line');
  assert.equal(sim.statusFor(1).campaign.grid.label, 'EMERGENCY POWER');
  sim.sceneChoose(1, 0);   // n8 -> n8b: the beat that lets the wave play, and the lights go on with it
  assert.equal(sim.statusFor(1).scene.id, 'n8b');
  assert.equal(last(out, 'fx').k, 'surge');
  const C = sim.statusFor(1).campaign;
  assert.equal(C.grid.label, 'BORROWED POWER'); assert.equal(C.grid.light, 1); assert.equal(C.lease.left, 5760);
  assert.ok(C.wave && C.wave.age < .1, 'the wave has started'); assert.equal(typeof C.wave.x, 'number');
  assert.equal(sim.sceneChoose(1, 0), false, 'the beat plays out by itself');
  run(sim, 8); assert.equal(sim.statusFor(1).scene.id, 'n9'); assert.ok(sim.clock > clk0, '(v21.32) with the power back, the clock runs'); run(sim, 7); assert.equal(sim.statusFor(1).campaign.wave, undefined, 'the wave is over');
  assert.ok(sim.statusFor(1).campaign.lease.left < 5760 - 14);
  for (let i = 0; i < 30 && sim.statusFor(1).scene; i++) sim.sceneChoose(1, 0);
  assert.equal(sim.statusFor(1).scene, undefined, 'the conversation ends');
  assert.equal(sim.campaign.mission, 'continuity'); assert.ok(sim.campaign.relationships.includes('harold'));
  assert.ok(saves.length >= 3, 'progress was saved along the way');
  run(sim, 15); assert.equal(sim.statusFor(1).actors, undefined, 'and Harold goes home');
});

test('scene: the clock\'s hour skips do not spend the lease, and it runs out on schedule', () => {
  const { sim } = streetGame(c => { c.mission = 'continuity'; grantLease(c, 60); });
  run(sim, 1); const L0 = sim.statusFor(1).campaign.lease.left;
  sim.campaign.lease.left; sim.interact; // (the T key is `voteHour`, offline it jumps the clock an hour)
  sim.voteHour(1); run(sim, 1);
  assert.ok(Math.abs(sim.statusFor(1).campaign.lease.left - (L0 - 1)) <= 1, 'an hour skipped costs one second of play, not an hour');
  run(sim, 40); assert.equal(sim.statusFor(1).campaign.grid.label, 'BORROWED POWER');
  run(sim, 25);
  const C = sim.statusFor(1).campaign; assert.equal(C.lease, null); assert.equal(C.grid.label, 'EMERGENCY POWER');
});

test('scene: a game closed after the lights went on resumes past them, and never re-grants the lease', () => {
  const { sim, saves } = streetGame(c => { grantLease(c, 5760); c.lease.left = 4000; });
  assert.equal(sim.campaign.mission, 'meet-harold');
  run(sim, 12);
  assert.equal(sim.statusFor(1).scene.id, 'n9', 'the conversation picks up after the lights');
  assert.ok(Math.abs(sim.campaign.lease.left - 3988) < 1.5, 'the old lease keeps counting; no new one');
  const c2 = createCampaign(W.worldSeed(), JSON.parse(JSON.stringify(sim.campaign)));
  assert.equal(Math.round(c2.lease.left), Math.round(sim.campaign.lease.left), 'the lease survives a save and load');
  assert.deepEqual(c2.flags, sim.campaign.flags);
});

test('scene: a v21.0 save that was waiting on the old stub picks up at the Harold scene', () => {
  const c = createCampaign(W.worldSeed()); completeMission(c, 'dark-city');
  const old = JSON.parse(JSON.stringify(c)); old.mission = 'trace-feeder'; delete old.flags; delete old.lease;
  const c2 = createCampaign(W.worldSeed(), old);
  assert.equal(c2.mission, 'meet-harold'); assert.deepEqual(c2.flags, []); assert.equal(c2.lease, null);
  assert.equal(c2.grid.feeders.civic, 'emergency');
});
