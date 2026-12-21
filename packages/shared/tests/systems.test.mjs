import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { createSim } from '../src/sim.js';
import { createCampaign, completeMission, grantLease, campaignSummary, MISSIONS, chapterOf } from '../src/campaign.js';
import { lessonSites, resetLessonSites } from '../src/lessons.js';
import { addressPuzzle, addressCheck, addressSolve, ADDR_SITES, subnetSize, usableOf, prefixFor } from '../src/systems.js';

// v22.8: chapter 3, lesson 3.1, Address. One /24 with the city's old /27 still in it; four sites to give subnets and
// gateways. Any plan that keeps the rules passes; a wrong one is explained without the answer.
const SEED = 'harbor-falcon-42';
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };

test('the address plan: 400 seeds, each solvable, each rule caught', () => {
  for (let k = 0; k < 400; k++) {
    const s = 'addr-' + k, P = addressPuzzle(s);
    assert.deepEqual(addressPuzzle(s), P, 'the same each time');
    assert.equal(P.block[0], 10); assert.ok(P.block[1] >= 1 && P.block[1] <= 250 && P.block[2] >= 0 && P.block[2] <= 255);
    assert.equal(P.reserved.start % 32, 0); assert.equal(P.reserved.prefix, 27);
    assert.ok(P.hosts.harold >= 40 && P.hosts.harold <= 100 && P.hosts.exchange >= 10 && P.hosts.exchange <= 30 && P.hosts.farcell >= 10 && P.hosts.farcell <= 30);
    const A = addressSolve(P); assert.ok(A, s);
    assert.deepEqual(addressCheck(P, A), { ok: true }, s);
    const at = (site, j, v) => { const B = A.slice(); B[ADDR_SITES.indexOf(site) * 3 + j] = v; return B; };
    assert.equal(addressCheck(P, at('exchange', 2, A[5] + 1)).why, 'gateway');
    assert.equal(addressCheck(P, at('link', 0, 29)).why, 'link');
    assert.equal(addressCheck(P, at('harold', 1, A[1] + 4)).why, 'align');
    assert.equal(addressCheck(P, at('exchange', 1, -1)).why, 'unset');
    const tooSmall = prefixFor(P.hosts.harold) + 1;   // one size down
    if (tooSmall <= 30) { const B = at('harold', 0, tooSmall); assert.equal(addressCheck(P, B).why, 'small'); }
    // over the city's range, and over another site
    const city = at('link', 1, P.reserved.start); city[ADDR_SITES.indexOf('link') * 3 + 2] = P.reserved.start + 1;
    assert.equal(addressCheck(P, city).why, 'reserved');
    const ex = ADDR_SITES.indexOf('exchange') * 3, fc = ADDR_SITES.indexOf('farcell') * 3, B = A.slice();
    B[fc] = B[ex]; B[fc + 1] = B[ex + 1]; B[fc + 2] = B[ex + 2];
    if (usableOf(B[fc]) >= P.hosts.farcell) { const r = addressCheck(P, B); assert.equal(r.why, 'overlap'); assert.deepEqual([r.site, r.with], ['exchange', 'farcell']); }
    assert.equal(addressCheck(P, null), null); assert.equal(addressCheck(P, A.slice(1)), null); assert.equal(addressCheck(P, at('harold', 0, 23)), null);
    assert.equal(addressCheck(P, at('harold', 0, 1.5)), null);
  }
  assert.equal(subnetSize(26), 64); assert.equal(usableOf(30), 2); assert.equal(prefixFor(62), 26); assert.equal(prefixFor(63), 25); assert.equal(prefixFor(14), 28);
});

function game(mission) {
  W.buildWorld(SEED, { render: false }); resetLessonSites();
  const c = createCampaign(W.worldSeed()); completeMission(c, 'dark-city'); grantLease(c, 5000);
  c.locked.push('residential', 'commerce', 'transit', 'industrial', 'civic'); c.lease = null; c.flags.push('rank-arc', 'near-spliced', 'light-sent', 'farx-won', 'link-up'); c.callsign = 'Tesla';
  c.done.push('short-done', 'exchange', 'splice', 'splice-done', 'budget', 'budget-done', 'far-road', 'far-fight', 'far-splice', 'link-up'); c.mission = mission;
  const out = [], sim = createSim({ offline: true, emit: (to, m) => out.push([to, m]), campaign: c, onCampaign: () => {} });
  return { sim, P: sim.addPlayer({ id: 1, name: 'T' }), out };
}
const put = (P, q, off = 0) => Object.assign(P, { x: q.x + Math.cos(q.a || 0) * off, y: q.y + Math.sin(q.a || 0) * off, inside: null, vehicle: null, vx: 0, vy: 0 });
function talkThrough(sim) { for (let i = 0; i < 40 && sim.statusFor(1).scene; i++) { const n = sim.statusFor(1).scene; if (n.wait) { run(sim, n.wait + .2); continue; } sim.sceneChoose(1, 0); } }

test('lesson 3.1: Harold calls, Shannon at the exchange, wrong plans explained, then the network is up', () => {
  const { sim, P, out } = game('link-done'), X = lessonSites().exchange;
  assert.equal(chapterOf('link-done'), 3);
  put(P, X.meet, 300); run(sim, 42); let st = sim.statusFor(1);
  assert.equal(st.campaign.chapter, 3); assert.equal(st.scene?.who, 'harold-radio', 'Harold calls'); assert.match(st.scene.text, /Tesla/);
  talkThrough(sim); st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'shannon'); assert.ok(st.campaign.brief.includes(X.address), 'the exchange named');
  put(P, X.meet, 4); run(sim, 3); st = sim.statusFor(1);
  assert.equal(st.scene?.who, 'shannon', 'Shannon talks'); talkThrough(sim); st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'address'); assert.equal(st.campaign.target.buildingId, X.buildingId, 'the marker on the exchange');
  const b = W.exchangeSite(), R = W.interiorFor(b).utilityCloset.interaction;
  put(P, W.doorPost(b)); sim.interact(1); P.ix = R.x; P.iy = R.y; sim.interact(1);
  const m = last(out, 'console'); assert.equal(m.id, 'address');
  const Z = addressPuzzle(m.seed), A = addressSolve(Z);
  const bad = A.slice(); bad[2] = A[1] + 2;
  assert.equal(sim.consoleSolve(1, 'address', bad), false); assert.match(last(out, 'console-result').text, /WRONG GATEWAY · HAROLD'S PLACE/);
  const small = A.slice(); small[9] = 29;
  assert.equal(sim.consoleSolve(1, 'address', small), false); assert.match(last(out, 'console-result').text, /\/30/);
  assert.equal(sim.consoleSolve(1, 'address', 'x'), false); assert.match(last(out, 'console-result').text, /doesn't parse/);
  assert.equal(sim.campaign.mission, 'address');
  P.ix = R.x + 200; assert.equal(sim.consoleSolve(1, 'address', A), false, 'only at the rack'); P.ix = R.x;
  assert.equal(sim.consoleSolve(1, 'address', A), true);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'address-done'); assert.equal(st.campaign.open, true);
  assert.ok(sim.campaign.flags.includes('addressed')); assert.match(last(out, 'toast').text, /NETWORK UP/);
  sim.interact(1); assert.match(last(out, 'toast').text, /addressed/);
  assert.equal(JSON.stringify(campaignSummary(sim.campaign)).includes('plot'), false);
  assert.equal(JSON.stringify(st).includes('meridian-research-annex'), false);
  assert.equal(MISSIONS['address-done'].chapter, 3);
});
