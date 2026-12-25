import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { N, buildGrid, idx, cellAt } from '#kits/combat';
import { spotted } from '#kits/fights';
import { Pl } from './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission, campaignSummary, MISSIONS } from '../campaign.js';
import { DIALOGUES } from '../dialogue.js';
import { rundownPuzzle, rundownCheck, runDown, LOAD, LIMIT } from '../control.js';

// v23.9: chapter 5, lesson 5.3, Run-down (docs/CONTROL-DESIGN.md): the order, the fight among the racks, and ANNEX going dark.
const SEED = 'harbor-falcon-42', last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
const talk = sim => { for (let i = 0; i < 300 && sim.statusFor(1).scene; i++) { sim.sceneChoose(1, i % 2) || sim.sceneChoose(1, 0); sim.tick(1 / 30); } };

test('run-down: on 400 seeds the blocks make 586 MW, an order is right, at most a quarter are, and each kind of wrong one is told apart', () => {
  let greedy = 0;
  for (let i = 0; i < 400; i++) {
    const P = rundownPuzzle('rd-' + i); assert.equal(P.mw.reduce((a, b) => a + b, 0), LOAD); assert.ok(P.mw.every(v => Number.isInteger(v) && v > 0)); assert.ok(P.share > 0 && P.share <= .25);
    assert.equal(rundownCheck(P, P.right).ok, true); assert.ok(runDown(P, P.right).every(s => s.q <= LIMIT && s.hz <= 60.5)); assert.equal(P.right[7], 7);
    assert.equal(rundownCheck(P, [7, ...P.right.slice(0, 7)]).why, 'blind'); const k = P.cools.findIndex(c => c.length); assert.equal(rundownCheck(P, [k, ...P.right.filter(v => v !== k)]).why, 'hot');
    const o = [], left = new Set([0, 1, 2, 3, 4, 5, 6]); while (left.size) { const b = [...left].filter(v => P.cools[v].every(q => !left.has(q))).sort((a, c) => P.mw[c] - P.mw[a])[0]; o.push(b); left.delete(b); } const r = rundownCheck(P, [...o, 7]); if (r.ok) greedy++; else assert.equal(r.why, 'high');
  }
  assert.ok(greedy < 120, `biggest first is right on ${greedy}`); assert.deepEqual(rundownPuzzle('same'), rundownPuzzle('same'));
  for (const a of [null, 'x', [], [0, 1, 2, 3, 4, 5, 6], [0, 0, 1, 2, 3, 4, 5, 6], [0, 1, 2, 3, 4, 5, 6, 8], [0, 1, 2, 3, 4, 5, 6, NaN], ['0', 1, 2, 3, 4, 5, 6, 7]]) assert.equal(rundownCheck(rundownPuzzle('a'), a), null);
});

test('lesson 5.3 through the sim: the call, the racks lost and won, the last machine, what it writes, and the dark', () => {
  W.buildWorld(SEED, { render: false }); const c = createCampaign(SEED); while (c.mission !== 'steady') completeMission(c, c.mission);
  c.lease = null; c.callsign = 'Tesla'; for (const f of ['powered', 'edge-won', 'warden-won', 'annex-seen', 'hall-won']) if (!c.flags.includes(f)) c.flags.push(f);
  const out = [], sim = createSim({ campaign: JSON.parse(JSON.stringify(c)), emit: (to, m) => out.push([to, m]) }), P = sim.addPlayer({ id: 1, name: 'T' }), A = Pl.annexSite(); W.ensureAround([{ x: A.x, y: A.y }], 2500);
  const b = W.buildings.find(q => q.annexHall), goIn = at => { P.inside = { id: b.id, b, I: W.interiorFor(b) }; Object.assign(P, { x: A.door.x, y: A.door.y, ix: at.x, iy: at.y, ia: -Math.PI / 2, ivx: 0, ivy: 0 }); };
  const hidden = () => { const j = JSON.stringify([campaignSummary(sim.campaign), sim.statusFor(1)]); for (const w of ['plot', 'meridian-research-annex', 'divertedMw', '586', 'Gilbert', 'GILBERT']) assert.equal(j.includes(w), false, w); };
  const R = Pl.hallSite(W.interiorFor(b), 'racks'), G = { ...R, grid: buildGrid(R.ox, R.oy, R.solid) }; for (const q of [...R.posts, R.gate]) { const e = cellAt(R, q.x, q.y); assert.equal(G.grid[idx(e.cx, e.cy)], 0, q.id || 'gate'); } assert.equal(spotted(G, R.posts, R.gate.x, R.gate.y, 7), false, 'the gate is out of their sight');
  goIn({ x: 450, y: 446 }); run(sim, 22); assert.equal(sim.statusFor(1).scene?.who, 'pascal-radio'); talk(sim); assert.equal(sim.campaign.mission, 'racks'); hidden();
  run(sim, .3); assert.ok(!sim.fight, 'not from the door'); assert.equal(sim.statusFor(1).hall.list.length, 4); P.iy = 230; run(sim, .2); assert.ok(sim.fight, 'seen in the aisle');
  sim.fight.F.fighters.find(f => f.side === 'player').down = true; sim.fight.F.result = 'lost'; run(sim, 6); assert.ok(!P.inside); assert.ok(Math.hypot(P.x - A.van.meet.x, P.y - A.van.meet.y) < 40);
  goIn(R.gate); run(sim, .1); assert.equal(sim.statusFor(1).breach, true); sim.interact(1); assert.ok(sim.fight); assert.ok(sim.fight.F.exits.length > 0 && sim.fight.F.exits.every(k => k < N * N)); for (const f of sim.fight.F.fighters) if (f.side === 'foe') { f.hp = 0; f.down = true; } sim.fight.F.result = 'won'; run(sim, 5); assert.equal(sim.campaign.mission, 'rundown'); hidden();
  const Z = rundownPuzzle(W.worldSeed()); assert.equal(sim.consoleSolve(1, 'rundown', Z.right), false, 'not from here'); P.ix = Pl.HALL.heart.x; P.iy = Pl.HALL.heart.y; assert.equal(sim.statusFor(1).heart, 'open'); sim.interact(1); assert.equal(last(out, 'console').id, 'rundown');
  assert.equal(sim.consoleSolve(1, 'rundown', [7, ...Z.right.slice(0, 7)]), false); assert.match(last(out, 'console-result').text, /H went at step 1/); const lit = JSON.stringify(sim.campaign.grid.feeders);
  assert.equal(sim.consoleSolve(1, 'rundown', Z.right), true); assert.equal(sim.campaign.mission, 'last-words'); assert.ok(sim.campaign.flags.includes('annex-dark')); assert.equal(JSON.stringify(sim.campaign.grid.feeders), lit, 'the city stays lit');
  run(sim, 8); assert.equal(sim.statusFor(1).scene?.who, 'sys'); talk(sim); run(sim, 4); talk(sim); assert.equal(sim.campaign.mission, 'a-name'); assert.ok(!sim.statusFor(1).campaign.target);
  sim.interact(1); assert.match(last(out, 'toast').text, /LEARN TO KEEP THEM LIT/); assert.equal(createCampaign(W.worldSeed(), JSON.parse(JSON.stringify(sim.campaign))).mission, 'a-name');
});

test('what ANNEX is, its load and the name are said only once it is dark', () => {
  const after = ['a-name', 'records', 'query', 'harold-steps', 'first-electron', 'paper-floor', 'seal', 'order-read', 'somebody-beside-it', 'the-cabin', 'stand-by', 'teach', 'same-porch', 'one-street', 'kept-lit'], said = ['annex-last-words', ...after.map(k => MISSIONS[k].scene)];   // (v24.10: and what comes after it)
  for (const [k, D] of Object.entries(DIALOGUES)) if (!said.includes(k)) assert.doesNotMatch(JSON.stringify(D), /586|gilbert/i, k);
  for (const [k, M] of Object.entries(MISSIONS)) if (!after.includes(k)) assert.doesNotMatch(JSON.stringify(M), /586|gilbert/i, k);
});
