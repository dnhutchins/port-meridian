import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission, grantLease, campaignSummary, CAMPAIGN_VERSION } from '../campaign.js';
import { FEEDERS } from '../grid.js';
import { lessonSites, resetLessonSites, raidSolid, shortPuzzle, shortTrip, shortCheck, callsignOptions, CALLSIGNS } from '../lessons.js';
import { N, CELL, hitChance, reach, MOVE, idx } from '#kits/combat';

// v22.3: lesson 5, Short circuit. Joule outside City Hall's plaza; the short at the fence's cabinet (the fence drops,
// or the civic breaker trips too and the guards come first); the fight in the plaza; the Society on City Hall's steps
// and the callsign.
const SEED = 'harbor-falcon-42', OTHER = 'amber-north-7';
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
const strip = S => JSON.parse(JSON.stringify(S));

W.buildWorld(OTHER, { render: false }); resetLessonSites();
const other = strip(lessonSites());
W.buildWorld(SEED, { render: false }); resetLessonSites();
const sites = strip(lessonSites());

test('the civic plaza: found in every spawn town, the same each time; the fence, its cabinet outside it, Joule outside', () => {
  for (const S of [sites, other]) {
    const R = S.civic; assert.ok(R && R.gate && R.door && R.panel && R.cabinet, 'a plaza with a gate, a way in and the cabinet');
    assert.ok(/^\d+ [A-Z0-9 ]+$/.test(R.address), 'the plaza has an address');
    assert.deepEqual(R.posts.map(p => p.kind).sort(), ['drone', 'drone', 'guard', 'guard', 'guard', 'jammer']);
    assert.equal(R.fence.length, 6, 'from City Hall\'s corners round the plaza, a gate in the front');
    const inside = q => q.x > R.x + 2 && q.x < R.x + R.w - 2 && q.y > R.y + 2 && q.y < R.y + R.h - 2;
    for (const p of R.posts) assert.ok(inside(p), `${p.id} inside the fence`);
    assert.ok(!inside(R.panel) && !inside(R.cabinet), 'the cabinet and where you stand at it: outside the fence');
    assert.ok(!inside({ x: R.meet.x + Math.cos(R.meet.a) * 22, y: R.meet.y + Math.sin(R.meet.a) * 22 }), 'Joule outside');
    const ox = R.cx - N * CELL / 2, oy = R.cy - N * CELL / 2, on = q => q.x > ox && q.x < ox + N * CELL && q.y > oy && q.y < oy + N * CELL;
    assert.ok(on(R.door) && on(R.panel), 'the gate and the cabinet on the grid (a tripped civic breaker starts the fight there)');
    for (const p of R.posts) assert.ok(on(p), `${p.id} on the grid`);
    assert.ok(S.steps && S.joule && S.joule.address, 'City Hall\'s steps; Joule\'s door');
    if (S === sites) for (const p of R.parts) if (!p.keep) assert.ok(!W.solidAt(p.x + p.w / 2, p.y + p.h / 2, 2, 2, W.terrainHeight(p.x, p.y), 2), `${p.kind} clear of buildings`);
  }
  assert.notDeepEqual(sites.civic, other.civic);
  resetLessonSites(); assert.deepEqual(strip(lessonSites()), sites, 'the same again');
  const R = sites.civic;
  for (const p of R.parts) assert.equal(raidSolid(R, p.x + p.w / 2, p.y + p.h / 2), p.cover, p.kind);
});

test('the short: one point trips only the fence\'s breaker; nearer the supply, the civic one too; further, nothing', () => {
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const seed = i < 2 ? [SEED, OTHER][i] : `s-${i}`, P = shortPuzzle(seed);
    assert.ok(P, `${seed}: a puzzle`); seen.add(P.answer);
    const trips = P.points.map((_, k) => shortTrip(P, k));
    assert.equal(trips.filter(t => t === 'fence').length, 1, 'one right point'); assert.equal(trips[P.answer], 'fence');
    assert.ok(trips.slice(0, P.answer).every(t => t === 'civic') && trips.slice(P.answer + 1).every(t => t === 'none'), 'civic before it, nothing after');
    let acc = P.src; P.segs.forEach((s, k) => { acc = Math.round((acc + s) * 100) / 100; assert.equal(P.points[k], acc, 'each point is the source plus the cable up to it'); });
    for (const o of P.points) { const a = P.volts / o; assert.ok(Math.abs(a - P.fence) > P.fence * .05 && Math.abs(a - P.civic) > P.civic * .05, 'no point on a breaker\'s edge'); }
    assert.deepEqual(shortPuzzle(seed), P, 'the same again');
  }
  assert.ok(seen.size >= 3, 'the right point moves about');
  const P = shortPuzzle(SEED);
  for (const bad of [null, [], [-1], [99], ['1'], [1.5]]) assert.equal(shortCheck(P, bad), null, JSON.stringify(bad));
  const cs = callsignOptions(SEED); assert.equal(cs.length, 3); assert.equal(new Set(cs).size, 3); assert.ok(cs.every(c => CALLSIGNS.includes(c)));
  assert.deepEqual(callsignOptions(SEED), cs);
});

function game(mission) {
  const c = createCampaign(W.worldSeed()); completeMission(c, 'dark-city'); grantLease(c, 5000);
  c.locked.push('residential', 'commerce', 'transit', 'industrial'); c.flags.push('raid-won', 'plant-won', 'rank-current'); c.kit.tools.push('arc', 'baton', 'pulse', 'coil'); c.kit.charge = 100;
  c.mission = mission;
  const out = [];
  const sim = createSim({ emit: (to, m) => out.push([to, m]), campaign: c, onCampaign: () => {} });
  const P = sim.addPlayer({ id: 1, name: 'T' });
  return { sim, P, out };
}
const put = (P, q, off = 0) => Object.assign(P, { x: q.x + Math.cos(q.a || 0) * off, y: q.y + Math.sin(q.a || 0) * off, inside: null, vehicle: null, vx: 0, vy: 0 });
function talkThrough(sim, pick = 0) { for (let i = 0; i < 40 && sim.statusFor(1).scene; i++) { const n = sim.statusFor(1).scene; if (n.wait) { run(sim, n.wait + .2); continue; } sim.sceneChoose(1, n.choices ? pick : 0); } }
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
  for (let i = 0; i < 400 && sim.fight; i++) { const C = untilMine(sim); if (!C) break; playTurn(sim); }
  run(sim, 1);
}

test('lesson 5: Harold calls, Joule outside the plaza, the live fence, the right short, the breach, the steps, a callsign; every feeder locked, rank Arc', () => {
  const { sim, P, out } = game('induction-done'), S = lessonSites(), R = S.civic;
  put(P, R.meet, 900); run(sim, 27); let st = sim.statusFor(1);
  assert.equal(st.scene?.who, 'harold-radio', 'Harold calls'); talkThrough(sim);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'short'); assert.match(st.campaign.hint, new RegExp(R.address));
  put(P, R.meet, 50); run(sim, .3); assert.equal(sim.statusFor(1).scene?.who, 'joule', 'Joule talks outside the plaza'); talkThrough(sim);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'short-fence');
  assert.ok(Math.hypot(st.campaign.target.x - R.panel.x, st.campaign.target.y - R.panel.y) < 5, 'the marker on the cabinet');
  // the fence is live: walk in and it throws you out, no fight
  put(P, { x: R.cx, y: R.y + R.h - 60 }); run(sim, .2);
  assert.ok(P.y > R.y + R.h, 'thrown back out of the front'); assert.equal(sim.fight, null); assert.match(last(out, 'toast').text, /FENCE IS LIVE/);
  // too far along: nothing trips
  const Z = shortPuzzle(W.worldSeed());
  put(P, R.panel); out.length = 0; sim.interact(1); assert.equal(last(out, 'console').id, 'short');
  sim.consoleSolve(1, 'short', [Z.points.length - 1]); assert.match(last(out, 'console-result').text, /NOTHING TRIPS/); assert.equal(sim.campaign.mission, 'short-fence');
  // the right point: the fence drops, City Hall stays lit, no fight yet
  sim.consoleSolve(1, 'short', [Z.answer]); assert.equal(last(out, 'console-result').ok, true);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'short-raid'); assert.equal(sim.fight, null); assert.match(last(out, 'toast').text, /FENCE IS DOWN/);
  assert.equal(sim.campaign.grid.feeders.civic, 'live');
  // the gate: not seen; E breaches; you move first
  put(P, R.door); run(sim, .5); assert.equal(sim.fight, null, 'not spotted at the gate'); assert.ok(sim.statusFor(1).breach);
  sim.interact(1); assert.ok(sim.fight); assert.equal(sim.fight.kind, 'civic');
  assert.deepEqual(sim.fight.F.fighters.map(f => f.kind).sort(), ['drone', 'drone', 'guard', 'guard', 'guard', 'jammer', 'player']);
  untilMine(sim); assert.equal(sim.statusFor(1).combat.turn, 'P', 'breaching gives the first move');
  assert.ok(sim.fight.F.grid.filter(v => v === 2).length > 30, 'City Hall on the grid as full cover');
  winFight(sim);
  assert.equal(sim.fight, null); st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'ceremony', 'the win is the job'); assert.equal(st.campaign.rank, 'ARC');
  assert.deepEqual([...st.campaign.locked].sort(), FEEDERS.map(f => f.id).sort(), 'every feeder locked'); assert.equal(st.campaign.lease, null, 'nothing borrowed any more');
  assert.match(last(out, 'toast').text, /CIVIC FEEDER LOCKED IN/);
  // the steps: Harold and the four Electrons; you pick a callsign
  put(P, S.steps.meet, 400); run(sim, .3); st = sim.statusFor(1);
  assert.deepEqual(st.actors.map(a => a.id), ['harold', 'farad', 'ohm', 'henry', 'joule'], 'the whole Society on the steps');
  put(P, S.steps.meet, 70); run(sim, .3); st = sim.statusFor(1); assert.equal(st.scene?.who, 'harold');
  const cs = callsignOptions(W.worldSeed());
  for (let i = 0; i < 20 && !sim.statusFor(1).scene?.choices; i++) sim.sceneChoose(1, 0);
  assert.deepEqual(sim.statusFor(1).scene.choices, cs, 'the three callsigns offered');
  sim.sceneChoose(1, 2); st = sim.statusFor(1); assert.match(st.scene.text, new RegExp(`Welcome to the Society of Watt, ${cs[2]}`));
  talkThrough(sim); st = sim.statusFor(1);
  assert.equal(st.campaign.callsign, cs[2]); assert.equal(st.campaign.mission, 'short-done'); assert.equal(st.campaign.open, false, '(v22.5) Harold calls from here: chapter 2');
  assert.match(last(out, 'toast').text, new RegExp(`ELECTRON ${cs[2]}`));
  run(sim, 3); assert.equal(sim.statusFor(1).actors, undefined, 'they go');
  // the lease can't run out any more; the summary keeps the plot out
  run(sim, 2); for (const f of FEEDERS) assert.equal(sim.campaign.grid.feeders[f.id], 'live', f.id);
  assert.equal(JSON.stringify(campaignSummary(sim.campaign)).includes('plot'), false);
  // the callsign is kept in a save; a bad one is dropped
  const saved = JSON.parse(JSON.stringify(sim.campaign));
  assert.equal(createCampaign(W.worldSeed(), saved).callsign, cs[2]);
  assert.equal(createCampaign(W.worldSeed(), { ...saved, callsign: '<b>x</b>' }).callsign, null);
  assert.equal(saved.version, CAMPAIGN_VERSION);
});

test('lesson 5: a short too near the supply trips the civic breaker; City Hall goes dark and the guards move first; knocked out, you wake at Joule\'s door', () => {
  const { sim, P, out } = game('short-fence'), S = lessonSites(), R = S.civic, Z = shortPuzzle(W.worldSeed());
  put(P, R.panel); sim.consoleSolve(1, 'short', [0]);
  assert.equal(last(out, 'console-result').trip, 'civic');
  assert.ok(sim.fight, 'the fight starts at once'); assert.equal(sim.fight.kind, 'civic'); assert.match(last(out, 'toast').text, /CIVIC BREAKER TRIPPED/);
  assert.equal(sim.campaign.grid.feeders.civic, 'dead', 'City Hall is dark');
  assert.ok(Z.answer > 0);
  // they go first
  const F = sim.fight.F; assert.notEqual(F.order[F.turn], 'P');
  // lose it
  F.fighters.find(f => f.side === 'player').hp = 1;
  for (let i = 0; i < 400 && sim.fight; i++) { const C = untilMine(sim); if (!C) break; sim.combatAct(1, { k: 'end' }); }
  run(sim, 2); assert.equal(sim.fight, null);
  assert.ok(Math.hypot(P.x - S.joule.x, P.y - S.joule.y) < 60, 'at Joule\'s door'); assert.match(last(out, 'toast').text, /KNOCKED OUT · You wake up at Joule's door.*Joule has topped up/);
  // the fence stays down: the gate breaches as usual
  assert.equal(sim.campaign.mission, 'short-raid');
  put(P, R.door); run(sim, .3); assert.equal(sim.fight, null); sim.interact(1); assert.ok(sim.fight);
  winFight(sim); assert.equal(sim.campaign.grid.feeders.civic, 'live', 'the win brings City Hall back'); assert.ok(sim.campaign.locked.includes('civic'));
});
