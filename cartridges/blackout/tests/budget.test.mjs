import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { Pl } from './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission, grantLease, campaignSummary, MISSIONS } from '../campaign.js';
import { lessonSites, resetLessonSites, nextCity, budgetPuzzle, budgetCheck, linkLoss, splicePuzzle } from '../lessons.js';

// v22.6: chapter 2, lesson 2.2, Budget. The next city is the nearest outside the spawn metro by road; the cable's loss
// over that route; three optics, one landing in the far receiver's window with 3 dB to spare; TX on the strand whose
// place the far tag names in lesson 2.1's far tube.
const SEED = 'harbor-falcon-42';
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };

test('the next city: the nearest outside the spawn metro by road, the same each time', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
  for (const seed of ['amber-north-7', 'misty-comet-81', 'foggy-falcon-44', 'quiet-river-7', 'seed-9', SEED]) {
    W.buildWorld(seed, { render: false }); resetLessonSites();
    const N = nextCity(), home = W.settlementsNear({ x: -1, y: -1, w: 2, h: 2 }).find(S => S.key === 'S:0:0');
    assert.ok(N.name, seed); assert.notEqual(N.key, 'S:0:0');
    const S = W.settlementsNear({ x: N.x - 1, y: N.y - 1, w: 2, h: 2 }).find(q => q.key === N.key);
    assert.equal(S.kind, 'city'); assert.ok(!(home.metro && S.metro && S.metro.key === home.metro.key), 'not in the spawn metro');
    assert.ok(N.km >= 1.5 && N.km <= 15, `${seed}: ${N.km} km`);
    assert.ok(N.len >= Math.hypot(N.x, N.y) * .8, 'no shorter than the crow flies (near enough)');
    const k = N.key, km = N.km; W.buildWorld(seed, { render: false }); resetLessonSites();
    W.ensureAround([{ x: 20000, y: -15000 }], 8000);   // what has been built doesn't matter
    assert.deepEqual([nextCity().key, nextCity().km], [k, km], 'the same each time');
  }
});

test('the budget: the loss adds up; one optic lands in the window; the polarity from the far tag', () => {
  for (const seed of ['amber-north-7', 'foggy-falcon-44', SEED]) {
    W.buildWorld(seed, { render: false }); resetLessonSites();
    for (let k = 0; k < 150; k++) {
      const s = seed + '#' + k, P = budgetPuzzle(s), L = P.loss;
      assert.ok(P.launch, s);
      assert.equal(L.total, Math.round(L.km * 35) + L.splices * 10 + 100);
      assert.equal(L.splices, 2 + Math.max(0, Math.ceil(L.km / 2) - 1));
      const rx = P.launch.map(x => x - L.total), ok = rx.map(x => x >= P.sens + P.margin && x <= P.over);
      assert.equal(ok.filter(Boolean).length, 1, 'exactly one optic'); assert.ok(ok[P.right]);
      assert.ok(rx[P.right] >= P.sens + P.margin + 50 && rx[P.right] <= P.over - 50, 'never on the edge');
      assert.ok(P.launch[0] < P.launch[1] && P.launch[1] < P.launch[2], 'short, long, extended');
      assert.equal(splicePuzzle(s).far[P.rxPlace - 1], P.rxColour, 'the tag names the receiver by place');
      assert.equal(budgetCheck(P, [P.right, P.rxColour]), 'ok');
      assert.equal(budgetCheck(P, [P.right, 1 - P.rxColour]), 'polarity');
      for (let o = 0; o < 3; o++) if (o !== P.right) assert.equal(budgetCheck(P, [o, P.rxColour]), o < P.right ? 'weak' : 'blind');
      assert.equal(budgetCheck(P, [3, 0]), null); assert.equal(budgetCheck(P, ['1', 0]), null); assert.equal(budgetCheck(P, null), null);
    }
  }
  assert.deepEqual(linkLoss(4), { km: 4, fiber: 140, splices: 3, splice: 30, connectors: 2, connector: 100, total: 270 });
});

function game(mission) {
  W.buildWorld(SEED, { render: false }); resetLessonSites();
  const c = createCampaign(W.worldSeed()); completeMission(c, 'dark-city'); grantLease(c, 5000);
  c.locked.push('residential', 'commerce', 'transit', 'industrial', 'civic'); c.lease = null; c.flags.push('rank-arc', 'near-spliced'); c.callsign = 'Tesla';
  c.done.push('short-done', 'exchange', 'splice'); c.mission = mission;
  const out = [], sim = createSim({ emit: (to, m) => out.push([to, m]), campaign: c, onCampaign: () => {} });
  return { sim, P: sim.addPlayer({ id: 1, name: 'T' }), out };
}
const put = (P, q, off = 0) => Object.assign(P, { x: q.x + Math.cos(q.a || 0) * off, y: q.y + Math.sin(q.a || 0) * off, inside: null, vehicle: null, vx: 0, vy: 0 });
function talkThrough(sim) { for (let i = 0; i < 40 && sim.statusFor(1).scene; i++) { const n = sim.statusFor(1).scene; if (n.wait) { run(sim, n.wait + .2); continue; } sim.sceneChoose(1, 0); } }

test('lesson 2.2: Baud calls, back to the rack, a weak optic, a blinding one, the wrong strand, then light goes out', () => {
  const { sim, P, out } = game('splice-done'), X = lessonSites().exchange, N = nextCity();
  put(P, X.meet, 300); run(sim, 32); let st = sim.statusFor(1);
  assert.equal(st.scene?.who, 'baud-radio', 'Baud calls'); assert.match(st.scene.text, /Beacon Bay|[A-Z][a-z]+ [A-Z][a-z]+/); assert.match(st.scene.text, new RegExp(N.km.toFixed(1) + ' km'));
  talkThrough(sim); st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'budget'); assert.match(st.campaign.brief, new RegExp(N.km.toFixed(1)));
  assert.equal(st.campaign.target.buildingId, X.buildingId, 'the marker on the exchange');
  const b = Pl.exchangeSite(), R = W.interiorFor(b).utilityCloset.interaction;
  put(P, W.doorPost(b)); sim.interact(1); P.ix = R.x; P.iy = R.y; sim.interact(1);
  const m = last(out, 'console'); assert.equal(m.id, 'budget');
  const Z = budgetPuzzle(m.seed);
  for (let o = 0; o < 3; o++) if (o !== Z.right) { assert.equal(sim.consoleSolve(1, 'budget', [o, Z.rxColour]), false); assert.match(last(out, 'console-result').text, o < Z.right ? /TOO WEAK/ : /BLINDED/); }
  assert.equal(sim.consoleSolve(1, 'budget', [Z.right, 1 - Z.rxColour]), false); assert.match(last(out, 'console-result').text, /WRONG STRAND/);
  assert.equal(sim.campaign.mission, 'budget');
  assert.equal(sim.consoleSolve(1, 'budget', [Z.right, Z.rxColour]), true);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'budget-done'); assert.equal(st.campaign.open, false, '(v22.7) Baud calls from here');
  assert.match(st.campaign.brief, new RegExp(N.name.split(' ')[0], 'i')); assert.ok(sim.campaign.flags.includes('light-sent')); assert.match(last(out, 'toast').text, /LIGHT SENT/);
  sim.interact(1); assert.match(last(out, 'toast').text, /Nothing comes back/);
  assert.equal(JSON.stringify(campaignSummary(sim.campaign)).includes('plot'), false);
  assert.equal(MISSIONS['budget-done'].chapter, 2);
});
