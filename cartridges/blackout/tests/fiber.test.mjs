import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { Pl } from './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission, grantLease, campaignSummary, MISSIONS, CHAPTERS, chapterOf } from '../campaign.js';
import { lessonSites, resetLessonSites, splicePuzzle, spliceCheck, spliceLoss, FIBER_COLOURS, SPLICE_N, SPLICE_REACH } from '../lessons.js';

// v22.5: chapter 2, Data & Communications; lesson 2.1, Splice. Harold calls after the ceremony; Baud waits outside the
// telephone exchange (an office of the spawn town, never the relay's); the near end of the cut fiber is spliced at the
// carrier rack in its back room: six strands, each to its own colour, every splice under 0.07 dB.
const SEED = 'harbor-falcon-42';
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
const right = P => { const a = []; for (let i = 0; i < SPLICE_N; i++) a.push(P.far.indexOf(i), -P.off[i][0], -P.off[i][1]); return a; };

test('the telephone exchange: an office of its own in every spawn town, with the carrier rack in its back room', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
  for (const seed of ['amber-north-7', 'misty-comet-81', 'foggy-falcon-44', SEED]) {
    W.buildWorld(seed, { render: false }); resetLessonSites();
    const b = Pl.exchangeSite(), r = Pl.relaySite();
    assert.ok(b, seed); assert.notEqual(b, r, 'not the relay'); assert.ok(b._u.spawn, 'in the spawn town');
    const I = W.interiorFor(b); assert.ok(I.utilityCloset && I.utilityCloset.carrier, 'the carrier rack');
    const q = I.utilityCloset.interaction; assert.ok(q.x > 0 && q.x < I.L && q.y > 0 && q.y < I.D);
    assert.equal(I.solids.some(z => q.x > z.x0 - 3 && q.x < z.x1 + 3 && q.y > z.y0 - 3 && q.y < z.y1 + 3), false, 'a person fits at the rack');
    assert.ok(!W.interiorFor(r).utilityCloset.carrier, 'the relay keeps its cabinet');
    const S = lessonSites(); assert.equal(S.exchange.buildingId, b.id); assert.ok(S.exchange.address, 'an address');
    const id = b.id; W.buildWorld(seed, { render: false }); assert.equal(Pl.exchangeSite().id, id, 'the same each time');
  }
});

test('the splice tray: every seed has its answer; a wrong colour, or a splice over 0.07 dB, is refused', () => {
  for (let k = 0; k < 400; k++) {
    const P = splicePuzzle('seed-' + k), a = right(P);
    assert.equal(P.far.length, FIBER_COLOURS.length); assert.equal(new Set(P.far).size, FIBER_COLOURS.length);
    assert.ok(P.far.slice(0, SPLICE_N).filter((c, i) => c === i).length <= 1, 're-terminated out of order');
    assert.ok(P.off.every(([x, y]) => Math.abs(x) <= SPLICE_REACH && Math.abs(y) <= SPLICE_REACH && Math.abs(x) + Math.abs(y) >= 2), 'every core off, within reach');
    assert.ok(spliceCheck(P, a), 'the right answer');
    for (let i = 0; i < SPLICE_N; i++) assert.ok(spliceLoss(P, i, a[i * 3 + 1], a[i * 3 + 2]) <= P.limit);
    // one step off on one axis still passes; a step off on both fails
    const b = a.slice(); b[1] += 1; assert.ok(spliceCheck(P, b), 'one step off');
    const c = a.slice(); c[1] += 1; c[2] += 1; assert.ok(!spliceCheck(P, c), 'a step off both ways');
    // the wrong strand: swap two partners
    const d = a.slice(); [d[0], d[3]] = [d[3], d[0]]; assert.ok(!spliceCheck(P, d), 'wrong colours');
    assert.ok(!spliceCheck(P, a.slice(0, 15)) && !spliceCheck(P, null) && !spliceCheck(P, a.map(String)), 'malformed');
  }
  assert.deepEqual(splicePuzzle(SEED), splicePuzzle(SEED), 'the same for a seed');
});

function game(mission) {
  W.buildWorld(SEED, { render: false }); resetLessonSites();
  const c = createCampaign(W.worldSeed()); completeMission(c, 'dark-city'); grantLease(c, 5000);
  c.locked.push('residential', 'commerce', 'transit', 'industrial', 'civic'); c.lease = null; c.flags.push('rank-arc'); c.callsign = 'Tesla';
  c.mission = mission;
  const out = [], sim = createSim({ emit: (to, m) => out.push([to, m]), campaign: c, onCampaign: () => {} });
  return { sim, P: sim.addPlayer({ id: 1, name: 'T' }), out };
}
const put = (P, q, off = 0) => Object.assign(P, { x: q.x + Math.cos(q.a || 0) * off, y: q.y + Math.sin(q.a || 0) * off, inside: null, vehicle: null, vx: 0, vy: 0 });
function talkThrough(sim) { for (let i = 0; i < 40 && sim.statusFor(1).scene; i++) { const n = sim.statusFor(1).scene; if (n.wait) { run(sim, n.wait + .2); continue; } sim.sceneChoose(1, 0); } }

test('chapter 2, lesson 2.1: Harold calls, Baud at the exchange, into the back room, a bad splice, the right one', () => {
  const { sim, P, out } = game('short-done'), S = lessonSites(), X = S.exchange;
  assert.equal(chapterOf('short-done'), 1); assert.equal(chapterOf('exchange'), 2); assert.equal(CHAPTERS[2], 'DATA & COMMUNICATIONS');
  put(P, X.meet, 900); run(sim, 42); let st = sim.statusFor(1);
  assert.equal(st.scene?.who, 'harold-radio', 'Harold calls'); assert.match(st.scene.text, /Tesla/);
  talkThrough(sim); st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'exchange'); assert.equal(st.campaign.chapter, 2); assert.equal(st.campaign.chapterName, 'DATA & COMMUNICATIONS');
  assert.match(st.campaign.hint, new RegExp(X.address)); assert.match(last(out, 'toast').text, /CHAPTER 2/);
  put(P, X.meet, 50); run(sim, .3); assert.equal(sim.statusFor(1).scene?.who, 'baud', 'Baud talks outside the exchange');
  talkThrough(sim); st = sim.statusFor(1); assert.equal(st.campaign.mission, 'splice');
  assert.equal(st.campaign.target.buildingId, X.buildingId, 'the marker on the exchange');
  // in through the door, to the rack
  const b = Pl.exchangeSite(), I = W.interiorFor(b), R = I.utilityCloset.interaction;
  put(P, W.doorPost(b)); sim.interact(1); assert.equal(P.inside && P.inside.id, b.id, 'inside the exchange'); assert.match(last(out, 'toast').text, /carrier rack/);
  P.ix = R.x; P.iy = R.y; sim.interact(1);
  const m = last(out, 'console'); assert.equal(m.id, 'splice');
  const Z = splicePuzzle(m.seed), a = right(Z);
  const bad = a.slice(); bad[1] += 2; bad[2] += 2;
  assert.equal(sim.consoleSolve(1, 'splice', bad), false); assert.match(last(out, 'console-result').text, /0\.07 dB/);
  assert.equal(sim.campaign.mission, 'splice');
  // away from the rack, refused
  P.ix = R.x + 300; assert.equal(sim.consoleSolve(1, 'splice', a), false); P.ix = R.x;
  assert.equal(sim.consoleSolve(1, 'splice', a), true);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'splice-done'); assert.equal(st.campaign.open, false, '(v22.6) Baud calls from here');
  assert.ok(sim.campaign.flags.includes('near-spliced')); assert.match(last(out, 'toast').text, /NEAR END SPLICED/);
  // the rack afterwards
  sim.interact(1); assert.match(last(out, 'toast').text, /near end is spliced/);
  assert.equal(JSON.stringify(campaignSummary(sim.campaign)).includes('plot'), false, 'the plot stays hidden');
  assert.equal(MISSIONS['splice-done'].chapter, 2);
});

test('the relay still works the same: its cabinet opens the relay, not the splice', () => {
  const { sim, P, out } = game('splice'), b = Pl.relaySite(), I = W.interiorFor(b), R = I.utilityCloset.interaction;
  put(P, W.doorPost(b)); sim.interact(1); assert.equal(P.inside.id, b.id);
  P.ix = R.x; P.iy = R.y; sim.interact(1); assert.match(last(out, 'toast').text, /relay is stable/i);
});
