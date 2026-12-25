import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission, grantLease, campaignSummary } from '../campaign.js';
import { FEEDERS } from '../grid.js';
import { lessonSites, resetLessonSites, raidSolid, inductionPuzzle, inductionCheck, windingVolts, TAPS } from '../lessons.js';
import { N, CELL, hitChance, reach, MOVE, idx } from '#kits/combat';

// v22.2: lesson 4, Induction. Farad at the plant gate; the plant is a fight among its own buildings, with a jammer
// drone; then the transformer bay's taps.
const SEED = 'harbor-falcon-42', OTHER = 'amber-north-7';
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
const strip = S => JSON.parse(JSON.stringify(S));

W.buildWorld(OTHER, { render: false }); resetLessonSites();
const other = strip(lessonSites());
W.buildWorld(SEED, { render: false }); resetLessonSites();
const sites = strip(lessonSites());

test('the plant: found for every seed from its own lot, the same each time; Farad waits outside its gate', () => {
  for (const S of [sites, other]) {
    const R = S.plant; assert.ok(R && R.gate && R.door && R.panel, 'a plant with a gate, a way in and a panel');
    assert.ok(/^\d+ [A-Z0-9 ]+$/.test(R.address), 'the plant has an address');
    assert.ok(R.own && R.fence.length > 4, 'its own fence');
    assert.deepEqual(R.posts.map(p => p.kind).sort(), ['drone', 'guard', 'guard', 'jammer']);
    for (const p of [...R.posts, R.panel]) assert.ok(p.x > R.x && p.x < R.x + R.w && p.y > R.y && p.y < R.y + R.h, `${p.id || 'panel'} inside the fence`);
    // the grid starts at the gate: the way in and the panel are both on it
    const ox = R.cx - N * CELL / 2, oy = R.cy - N * CELL / 2, on = q => q.x > ox && q.x < ox + N * CELL && q.y > oy && q.y < oy + N * CELL;
    assert.ok(on(R.door) && on(R.panel), 'the gate and the panel on the grid');
    assert.equal(R.parts.filter(p => p.kind === 'transformer').length, 2);
    assert.ok(R.parts.some(p => p.kind === 'rackpost'), 'the pipe racks\' posts are cover');
    // Farad stands outside the gate, not in the yard
    const m = R.meet; assert.ok(m && !(m.x > R.x + 2 && m.x < R.x + R.w - 2 && m.y > R.y + 2 && m.y < R.y + R.h - 2), 'Farad outside');
    // nothing new stands in a building (checked in the world that is loaded)
    if (S === sites) for (const p of R.parts) if (!p.keep) assert.ok(!W.solidAt(p.x + p.w / 2, p.y + p.h / 2, 2, 2, W.terrainHeight(p.x, p.y), 2), `${p.kind} clear of buildings`);
  }
  assert.notDeepEqual(sites.plant, other.plant);
  resetLessonSites(); assert.deepEqual(strip(lessonSites()), sites, 'the same again');
  const R = sites.plant;
  for (const p of R.parts) assert.equal(raidSolid(R, p.x + p.w / 2, p.y + p.h / 2), p.cover, p.kind);
});

test('the transformer\'s taps: each winding\'s voltage is the volts per turn times its turns; the core must be closed', () => {
  for (const seed of [SEED, OTHER, 'a', 'b', 'c', 'd', 'e', 'f']) {
    const P = inductionPuzzle(seed);
    assert.equal(P.loads.length, 3); assert.deepEqual(P.taps, TAPS);
    assert.equal(inductionCheck(P, [...P.answer, 1]), true, `${seed}: its answer`);
    assert.equal(inductionCheck(P, [...P.answer, 0]), false, 'with the core open, nothing is induced');
    assert.equal(windingVolts(P, P.answer[0], 0), 0);
    assert.ok(P.start.every((t, i) => t !== P.answer[i]), 'every winding starts on the wrong tap');
    assert.equal(inductionCheck(P, [...P.start, 1]), false);
    // one answer only: the taps' voltages differ
    let n = 0; for (let a = 0; a < 9; a++) for (let b = 0; b < 9; b++) for (let c = 0; c < 9; c++) if (inductionCheck(P, [a, b, c, 1])) n++;
    assert.equal(n, 1, `${seed}: one answer`);
    for (const [i, L] of P.loads.entries()) assert.equal(windingVolts(P, P.answer[i], 1), L.volts);
  }
  for (const bad of [null, [], [0, 0, 0], [0, 0, 0, 1, 1], ['1', 0, 0, 1], [9, 0, 0, 1]]) assert.equal(inductionCheck(inductionPuzzle(SEED), bad), false, JSON.stringify(bad));
});

function game(mission) {
  const c = createCampaign(W.worldSeed()); completeMission(c, 'dark-city'); grantLease(c, 5000);
  c.locked.push('residential', 'commerce', 'transit'); c.flags.push('raid-won', 'rank-spark'); c.kit.tools.push('arc', 'baton', 'pulse'); c.kit.charge = 100;
  c.mission = mission;
  const out = [];
  const sim = createSim({ emit: (to, m) => out.push([to, m]), campaign: c, onCampaign: () => {} });
  const P = sim.addPlayer({ id: 1, name: 'T' });
  return { sim, P, out };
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

test('lesson 4: Harold calls, Farad at the plant gate, the breach, a jammer in the fight, the taps; industrial locked in, rank Current, the coil', () => {
  const { sim, P, out } = game('load-done'), S = lessonSites(), R = S.plant;
  put(P, R.meet, 900); run(sim, 27); let st = sim.statusFor(1);
  assert.equal(st.scene?.who, 'harold-radio', 'Harold calls'); talkThrough(sim);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'induction'); assert.match(st.campaign.hint, new RegExp(R.address));
  assert.ok(Math.hypot(st.campaign.target.x - R.meet.x, st.campaign.target.y - R.meet.y) < 5, 'the marker is at the plant gate, not Farad\'s door');
  put(P, R.meet, 50); run(sim, .3); assert.equal(sim.statusFor(1).scene?.who, 'farad', 'Farad talks at the gate'); talkThrough(sim);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'induction-raid');
  assert.ok(Math.hypot(st.campaign.target.x - R.gate.x, st.campaign.target.y - R.gate.y) < 5, 'the marker on the gate');
  // at the gate: not seen; E breaches
  put(P, R.door); run(sim, .5); assert.equal(sim.fight, null, 'not spotted at the gate'); st = sim.statusFor(1); assert.ok(st.breach);
  sim.interact(1); st = sim.statusFor(1); assert.ok(st.combat, 'a fight'); assert.equal(sim.fight.kind, 'plant');
  const kinds = sim.fight.F.fighters.map(f => f.kind).sort(); assert.deepEqual(kinds, ['drone', 'guard', 'guard', 'jammer', 'player']);
  assert.deepEqual(sim.fight.F.fighters.find(f => f.side === 'player').tools, ['arc', 'baton', 'pulse']);
  untilMine(sim); assert.equal(sim.statusFor(1).combat.turn, 'P', 'breaching gives the first move');
  // the plant's buildings are in the grid as full cover
  assert.ok(sim.fight.F.grid.filter(v => v === 2).length > 60, 'buildings and transformers on the grid');
  // a jammed shot is refused, with the reason told
  const F = sim.fight.F, me = F.fighters.find(f => f.side === 'player'), J = F.fighters.find(f => f.kind === 'jammer'), G = F.fighters.find(f => f.kind === 'guard');
  const save = [J.cx, J.cy, G.cx, G.cy]; J.cx = me.cx + (me.cx < N - 3 ? 2 : -2); J.cy = me.cy;
  assert.equal(sim.combatAct(1, { k: 'attack', target: G.id, tool: 'arc' }), false); assert.match(last(out, 'toast').text, /Jammed/);
  assert.equal(sim.statusFor(1).combat.opts.jammed, true);
  [J.cx, J.cy, G.cx, G.cy] = save;
  // play it out
  for (const f of F.fighters) f.hp = f.side === 'foe' ? 1 : 99;
  for (let i = 0; i < 300 && sim.fight; i++) { const C = untilMine(sim); if (!C) break; playTurn(sim); }
  assert.equal(sim.fight, null, 'the fight is over'); assert.ok(sim.campaign.flags.includes('plant-won'));
  run(sim, 1); st = sim.statusFor(1); assert.equal(st.campaign.raid, 'won'); assert.equal(st.campaign.fightAt, 'plant'); assert.equal(st.raidDown.length, 4);
  assert.match(last(out, 'toast').text, /PLANT IS QUIET/);
  assert.ok(Math.hypot(st.campaign.target.x - R.panel.x, st.campaign.target.y - R.panel.y) < 5, 'the marker moves to the panel');
  // the panel
  put(P, R.panel); out.length = 0; sim.interact(1); assert.equal(last(out, 'console').id, 'induction');
  const Z = inductionPuzzle(W.worldSeed());
  sim.consoleSolve(1, 'induction', [...Z.answer, 0]); assert.match(last(out, 'console-result').text, /core is open/);
  sim.consoleSolve(1, 'induction', [...Z.answer, 1]); assert.equal(last(out, 'console-result').ok, true);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'induction-done'); assert.equal(st.campaign.rank, 'CURRENT');
  assert.deepEqual(st.campaign.locked, ['residential', 'commerce', 'transit', 'industrial']); assert.ok(st.campaign.kit.tools.includes('coil'));
  sim.campaign.lease.left = .01; run(sim, .1);
  for (const f of FEEDERS) assert.equal(sim.campaign.grid.feeders[f.id], f.id === 'civic' ? 'emergency' : 'live', f.id);
  assert.equal(JSON.stringify(campaignSummary(sim.campaign)).includes('plot'), false);
});

test('lesson 4: knocked out at the plant, you wake at Farad\'s door; the coil goes into the next fight', () => {
  const { sim, P, out } = game('induction-raid'), S = lessonSites(), R = S.plant;
  sim.campaign.kit.tools.push('coil');
  put(P, R.door); sim.interact(1); assert.ok(sim.fight);
  assert.ok(sim.fight.F.fighters.find(f => f.side === 'player').tools.includes('coil'), 'the coil comes along');
  untilMine(sim);
  sim.fight.F.fighters.find(f => f.side === 'player').hp = 1;
  for (let i = 0; i < 400 && sim.fight; i++) { const C = untilMine(sim); if (!C) break; sim.combatAct(1, { k: 'end' }); }
  run(sim, 2); assert.equal(sim.fight, null);
  assert.ok(Math.hypot(P.x - S.farad.x, P.y - S.farad.y) < 60, 'at Farad\'s door'); assert.match(last(out, 'toast').text, /KNOCKED OUT · You wake up at Farad's door/);
  assert.ok(!sim.campaign.flags.includes('plant-won'));
});
