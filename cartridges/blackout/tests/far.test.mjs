import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { Pl } from './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission, grantLease, campaignSummary, MISSIONS } from '../campaign.js';
import { lessonSites, resetLessonSites, nextCity, farSites, farGate, siteOf, farSplicePuzzle, farSpliceCheck, budgetPuzzle, splicePuzzle, raidSolid } from '../lessons.js';
import { N, CELL, hitChance, reach, MOVE, idx } from '#kits/combat';

// v22.7: chapter 2, lesson 2.3, Far end. Baud calls; the drive to the next city; Baud at the edge of town; the
// operator's closed street in front of the far exchange; the far splice and patch; the link up; Harold; chapter 3.
const SEED = 'harbor-falcon-42';
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
const strip = o => JSON.parse(JSON.stringify(o, (k, v) => k === 'seed' ? undefined : v));

test('the far exchange: unknown until the next city is built, then the same however the world was streamed', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
  for (const seed of ['foggy-falcon-44', SEED]) {
    W.buildWorld(seed, { render: false }); resetLessonSites();
    const home = strip(lessonSites()), N = nextCity();
    assert.equal(farSites(), null, 'not before the next city is built'); assert.ok(farGate(), 'the gate is known from the roads alone');
    const A = strip(farSites(true)); assert.ok(A.farex && A.farx, seed);
    assert.ok(Pl.isExchange(W.buildings.find(b => b.id === A.farex.buildingId)));
    assert.equal(W.interiorFor(W.buildings.find(b => b.id === A.farex.buildingId)).utilityCloset.carrier, true, 'its rack');
    assert.deepEqual(strip(lessonSites()), home, 'the spawn town is untouched');
    // again from scratch, with the world streamed somewhere else first and the city built by streaming
    W.buildWorld(seed, { render: false }); resetLessonSites(); W.ensureAround([W.SPAWN, { x: N.x + 4000, y: N.y - 3000 }], 3000);
    W.ensureAround([W.SPAWN, { x: N.x, y: N.y }], 300); assert.ok(W.settlementReady(N.key));
    const B = strip(farSites()); assert.ok(B, 'found once streamed in, without build');
    assert.deepEqual([B.farex.x, B.farex.y, B.farx.cx, B.farx.cy, B.farx.posts.length, B.farx.parts.length], [A.farex.x, A.farex.y, A.farx.cx, A.farx.cy, A.farx.posts.length, A.farx.parts.length]);
    W.streamWorld([W.SPAWN], { load: 2000, keep: 3000, budget: 1e9 }); assert.ok(W.settlementReady(N.key), 'pinned: driving away keeps it');
  }
});

test('the closed street: across the road in front of the door, the gate on the side from Port Meridian, the crew on open ground', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
  for (const seed of ['amber-north-7', 'foggy-falcon-44', 'amber-gull-3', SEED]) {
    W.buildWorld(seed, { render: false }); resetLessonSites();
    const F = farSites(true), R = F.farx, G = farGate();
    assert.ok(R.w >= 300 && R.h >= 300 ? false : true);
    assert.ok(Math.max(R.w, R.h) >= 370 && Math.min(R.w, R.h) >= 50, `${seed}: ${R.w}x${R.h}`);
    assert.ok(R.x <= R.exchange.x + 3 && R.exchange.x <= R.x + R.w + 3 && R.y <= R.exchange.y + 3 && R.exchange.y <= R.y + R.h + 3, 'the exchange door on the yard');
    assert.ok(Math.abs(R.cx - R.exchange.x) < N * CELL / 2 - 40 && Math.abs(R.cy - R.exchange.y) < N * CELL / 2 - 40, 'the door in the grid');
    const s = W.nearestRoadSample(R.cx, R.cy, 300); assert.ok(s, 'a road through it');
    const dG = q => Math.hypot(q.x - G.gate.x, q.y - G.gate.y); assert.ok(dG(R.gate) < dG({ x: 2 * R.cx - R.gate.x, y: 2 * R.cy - R.gate.y }), 'the gate on the side nearer the road in');
    assert.equal(R.posts.length, 6); assert.ok(R.parts.filter(p => p.kind === 'van').length >= 1, 'a van at least');
    for (const q of R.posts) assert.ok(q.x > R.x && q.x < R.x + R.w && q.y > R.y && q.y < R.y + R.h, `${seed}: ${q.id} in the yard`);
    for (const p of R.parts) assert.ok(!W.solidAt(p.x + p.w / 2, p.y + p.h / 2, 2, 2, W.terrainHeight(p.x, p.y), 2), 'no part in a building');
    assert.equal(raidSolid(R, R.door.x, R.door.y), 0, 'the gate is open');
  }
});

test('the far panel: every seed has its answer; the near TX strand from 2.2; the meter reads 2.2\'s launch minus loss', () => {
  W.buildWorld(SEED, { render: false }); resetLessonSites();
  for (let k = 0; k < 300; k++) {
    const s = SEED + '#' + k, P = farSplicePuzzle(s), B = budgetPuzzle(s);
    const right = []; for (let i = 0; i < 6; i++) right.push(P.far.indexOf(i), -P.off[i][0], -P.off[i][1]);
    assert.equal(farSpliceCheck(P, [...right, B.rxColour]), true, s);
    assert.equal(farSpliceCheck(P, [...right, 1 - B.rxColour]), 'polarity');
    const bad = right.slice(); bad[0] = P.far.indexOf(1); assert.equal(farSpliceCheck(P, [...bad, B.rxColour]), false, 'a wrong colour');
    assert.equal(farSpliceCheck(P, right), null); assert.equal(farSpliceCheck(P, null), null);
    assert.equal(P.arrive, B.launch[B.right] - B.loss.total); assert.ok(P.second < P.arrive, 'the other carrier is weaker');
    assert.notDeepEqual(P.far, splicePuzzle(s).far, 'the far pigtails are not 2.1\'s tray');
  }
});

function game(mission) {
  W.buildWorld(SEED, { render: false }); resetLessonSites();
  const c = createCampaign(W.worldSeed()); completeMission(c, 'dark-city'); grantLease(c, 5000);
  c.locked.push('residential', 'commerce', 'transit', 'industrial', 'civic'); c.lease = null; c.callsign = 'Tesla';
  c.flags.push('raid-won', 'plant-won', 'civic-won', 'rank-arc', 'near-spliced', 'light-sent'); c.kit.tools.push('arc', 'baton', 'pulse', 'coil'); c.kit.charge = 100;
  c.done.push('short-done', 'exchange', 'splice', 'splice-done', 'budget'); c.mission = mission;
  const out = [], sim = createSim({ emit: (to, m) => out.push([to, m]), campaign: c, onCampaign: () => {} });
  return { sim, P: sim.addPlayer({ id: 1, name: 'T' }), out };
}
const put = (P, q, off = 0) => Object.assign(P, { x: q.x + Math.cos(q.a || 0) * off, y: q.y + Math.sin(q.a || 0) * off, inside: null, vehicle: null, vx: 0, vy: 0 });
function talkThrough(sim) { for (let i = 0; i < 40 && sim.statusFor(1).scene; i++) { const n = sim.statusFor(1).scene; if (n.wait) { run(sim, n.wait + .2); continue; } sim.sceneChoose(1, 0); } }
function untilMine(sim, cap = 60) { for (let i = 0; i < cap * 30; i++) { const C = sim.statusFor(1).combat; if (!C || C.mine) return C; sim.tick(1 / 30); } return sim.statusFor(1).combat; }
function playTurn(sim) {
  const F = sim.fight.F, me = F.fighters.find(f => f.side === 'player'), foes = F.fighters.filter(f => f.side === 'foe' && !f.down);
  let best = null; for (const o of foes) for (const tool of me.tools) { const ch = hitChance(F, me, o, tool); if (ch && (!best || ch > best.ch) && (tool !== 'arc' || me.charge >= 10)) best = { o, tool, ch }; }
  if (best) return sim.combatAct(1, { k: 'attack', target: best.o.id, tool: best.tool });
  const o = foes[0], R = reach(F, me, MOVE); let pick = null, bd = Infinity;
  const walk = reach(F, { ...o, id: me.id }, 999).cost;   // (v25.0) as one walks, not as the crow flies: that stuck behind a wall
  for (const [k] of R.cost) { const d = walk.get(k) ?? 1e6 + Math.hypot(k % N - o.cx, Math.floor(k / N) - o.cy); if (d < bd) { bd = d; pick = k; } }
  return pick !== idx(me.cx, me.cy) && sim.combatAct(1, { k: 'move', cx: pick % N, cy: Math.floor(pick / N) }) || sim.combatAct(1, { k: 'end' });
}
function winFight(sim) {
  for (const f of sim.fight.F.fighters) if (f.side === 'foe') f.hp = 1; else f.hp = 99;
  for (let i = 0; i < 600 && sim.fight; i++) { const C = untilMine(sim); if (!C) break; playTurn(sim); }
  run(sim, 1);
}

test('lesson 2.3: Baud calls, the drive, Baud at the edge of town, the closed street, the far rack, the link, Harold, chapter 3', () => {
  const { sim, P, out } = game('budget-done'), X = lessonSites().exchange, N = nextCity(), G = farGate();
  put(P, X.meet, 300); run(sim, 32); let st = sim.statusFor(1);
  assert.equal(st.scene?.who, 'baud-radio', 'Baud calls'); talkThrough(sim); st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'far-road'); assert.match(st.campaign.brief, /Beacon Bay/);
  assert.ok(Math.hypot(st.campaign.target.x - G.x, st.campaign.target.y - G.y) < 5, 'the marker at the edge of town');
  // the drive: the far city streams in as you arrive
  W.ensureAround([W.SPAWN, G], 1500); put(P, G.meet, 60); run(sim, .5); st = sim.statusFor(1);
  assert.equal(st.scene?.who, 'baud', 'Baud on the verge'); talkThrough(sim); st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'far-fight'); const F = farSites(), R = F.farx; assert.ok(F, 'the far exchange is known now');
  assert.ok(Math.hypot(st.campaign.target.x - R.gate.x, st.campaign.target.y - R.gate.y) < 5, 'the marker at the gate'); assert.match(st.campaign.hint, new RegExp(F.farex.address));
  // inside the barriers in a vehicle: no fight (on foot only); on foot at the gate: the breach
  put(P, { x: R.cx, y: R.cy }); P.vehicle = { id: 999, type: 'sedan', x: R.cx, y: R.cy, a: 0, speed: 0 }; run(sim, .3); assert.equal(sim.fight, null);
  put(P, R.door); run(sim, .3); assert.equal(sim.fight, null, 'not spotted in the gate'); assert.ok(sim.statusFor(1).breach);
  sim.interact(1); assert.ok(sim.fight); assert.equal(sim.fight.kind, 'farx');
  assert.deepEqual(sim.fight.F.fighters.filter(f => f.side === 'foe').map(f => f.kind).sort(), ['drone', 'guard', 'guard', 'guard', 'guard', 'jammer']);
  winFight(sim); st = sim.statusFor(1);
  assert.equal(sim.fight, null); assert.equal(st.campaign.mission, 'far-splice'); assert.match(last(out, 'toast').text, /STREET IS QUIET/);
  assert.equal(st.campaign.target.buildingId, F.farex.buildingId, 'the marker on the far exchange');
  // the near rack doesn't open the far end
  const nb = Pl.exchangeSite(), NR = W.interiorFor(nb).utilityCloset.interaction;
  put(P, W.doorPost(nb)); sim.interact(1); P.ix = NR.x; P.iy = NR.y; sim.interact(1); assert.match(last(out, 'toast').text, /far end is in Beacon Bay/i);
  // the far rack
  const b = W.buildings.find(q => q.id === F.farex.buildingId), FR = W.interiorFor(b).utilityCloset.interaction;
  put(P, W.doorPost(b)); sim.interact(1); assert.equal(P.inside?.id, b.id); P.ix = FR.x; P.iy = FR.y; out.length = 0; sim.interact(1);
  const m = last(out, 'console'); assert.equal(m.id, 'far-splice');
  const Z = farSplicePuzzle(m.seed), right = []; for (let i = 0; i < 6; i++) right.push(Z.far.indexOf(i), -Z.off[i][0], -Z.off[i][1]);
  assert.equal(sim.consoleSolve(1, 'far-splice', [...right, 1 - Z.nearTx]), false); assert.match(last(out, 'console-result').text, /NO LIGHT/);
  assert.equal(sim.consoleSolve(1, 'far-splice', [...right, Z.nearTx]), true);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'link-up'); assert.match(last(out, 'toast').text, /LINK UP/); assert.ok(sim.campaign.flags.includes('link-up'));
  // outside, Harold calls (Baud first)
  run(sim, 8); assert.ok(!sim.statusFor(1).scene, 'no call indoors');
  put(P, W.doorPost(b), 40); run(sim, 7); st = sim.statusFor(1);
  assert.equal(st.scene?.who, 'baud-radio'); assert.match(st.scene.text, /Beacon Bay/); talkThrough(sim); st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'link-done'); assert.equal(st.campaign.open, false, '(v22.8) Harold calls from here'); assert.equal(st.campaign.chapter, 3); assert.match(last(out, 'toast').text, /CHAPTER 2 COMPLETE/);
  assert.equal(JSON.stringify(campaignSummary(sim.campaign)).includes('plot'), false);
});

test('lesson 2.3: lose the street fight and you wake beside Baud at the edge of town; traffic stops at the barriers', () => {
  const { sim, P, out } = game('far-fight'); W.ensureAround([W.SPAWN, farGate()], 1500);
  const R = siteOf('farx'), G = farGate(); assert.ok(R);
  put(P, R.door); sim.interact(1); assert.ok(sim.fight);
  for (const f of sim.fight.F.fighters) if (f.side === 'player') f.hp = 1;
  for (let i = 0; i < 400 && sim.fight; i++) { const C = untilMine(sim); if (!C) break; sim.combatAct(1, { k: 'end' }); }
  run(sim, 1); assert.equal(sim.fight, null);
  assert.ok(Math.hypot(P.x - G.x, P.y - G.y) < 60, 'beside Baud'); assert.match(last(out, 'toast').text, /beside Baud at the edge of town/);
  assert.equal(sim.campaign.mission, 'far-fight');
  // traffic: nothing moves inside the barriers while the street is closed
  run(sim, 5); const inside = v => v.x > R.x - 60 && v.x < R.x + R.w + 60 && v.y > R.y - 60 && v.y < R.y + R.h + 60;
  const cars = W.vehicles.filter(v => !W.AIR.has(v.type) && inside(v)); for (const v of cars) assert.ok(Math.abs(v.speed || 0) < .5, 'stopped'); console.log('# cars held at the barriers: ' + cars.length);
});
