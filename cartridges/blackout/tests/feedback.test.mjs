import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { N, HIGH, buildGrid, idx, cellAt } from '#kits/combat';
import { Pl } from './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission, campaignSummary, MISSIONS } from '../campaign.js';
import { loopPuzzle, loopCheck, loopTrace } from '../control.js';

// v23.8: chapter 5, lesson 5.2, Feedback (docs/CONTROL-DESIGN.md): the cooling's loop, the tender, and a fight on the hall's floor.
const SEED = 'harbor-falcon-42', last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
const talk = sim => { for (let i = 0; i < 60 && sim.statusFor(1).scene; i++) sim.sceneChoose(1, i % 2) || sim.sceneChoose(1, 0); };
function game(mission) {
  W.buildWorld(SEED, { render: false }); const c = createCampaign(SEED); while (c.mission !== mission) completeMission(c, c.mission);
  c.lease = null; c.callsign = 'Tesla'; for (const f of ['powered', 'edge-won', 'warden-won', 'annex-seen']) if (!c.flags.includes(f)) c.flags.push(f);
  const out = [], sim = createSim({ campaign: JSON.parse(JSON.stringify(c)), emit: (to, m) => out.push([to, m]) }), P = sim.addPlayer({ id: 1, name: 'T' }), A = Pl.annexSite(); W.ensureAround([{ x: A.x, y: A.y }], 2500);
  const goIn = at => { const b = W.buildings.find(q => q.annexHall); P.inside = { id: b.id, b, I: W.interiorFor(b) }; Object.assign(P, { x: A.door.x, y: A.door.y, ix: at.x, iy: at.y, ia: -Math.PI / 2, ivx: 0, ivy: 0 }); };
  return { sim, P, out, A, goIn };
}
const GATE = { x: 450, y: 446 };

test('feedback: on 400 seeds one to three settings of 120 hold the mark, and every kind of wrong one is there and told apart', () => {
  const kinds = new Set();
  for (let i = 0; i < 400; i++) {
    const P = loopPuzzle('fb-' + i), why = new Set(); let n = 0;
    for (let g = 0; g < 3; g++) for (let w = 0; w < 2; w++) for (let h = 0; h < 5; h++) for (let k = 0; k < 4; k++) { const r = loopCheck(P, [g, w, h, k]); if (r.ok) { n++; assert.deepEqual([g, w], [0, 0]); assert.ok(k > 0, 'never without memory'); assert.ok(loopTrace(P, [g, w, h, k]).peak < P.trip); } else why.add(r.why); }
    assert.ok(n === P.n && n >= 1 && n <= 3, `${i}: ${n}`); assert.deepEqual([...why].sort(), ['away', 'blind', 'late', 'short', 'swing', 'weak']); assert.equal(loopCheck(P, P.first).ok, false); assert.equal(loopCheck(P, P.right).ok, true); kinds.add(P.right.join());
  }
  assert.ok(kinds.size >= 4, 'not the same answer everywhere'); assert.deepEqual(loopPuzzle('same'), loopPuzzle('same'));
  for (const a of [null, 'x', [], [0, 0, 0], [3, 0, 0, 0], [0, 0, 5, 0], [0, 0, 0, NaN], [0, 0, 0, .5], ['0', 0, 0, 0]]) assert.equal(loopCheck(loopPuzzle('a'), a), null);
});

test('the hall\'s fighting ground: the same on 3 seeds, everybody on open floor, the way in and the controller free', () => {
  let one = null;
  for (const seed of [SEED, 'annex-b', 'annex-c']) {
    W.buildWorld(seed, { render: false }); const A = Pl.annexSite(); W.ensureAround([{ x: A.x, y: A.y }], 2500); const R = Pl.hallSite(W.interiorFor(W.buildings.find(b => b.annexHall))), grid = buildGrid(R.ox, R.oy, R.solid), s = grid.join('');
    if (one) assert.equal(s, one); one = s; assert.ok(grid.filter(v => v === HIGH).length > 100 && grid.filter(v => v === 1).length > 40, 'cover of both kinds');
    for (const q of [...R.posts, R.gate]) { const c = cellAt(R, q.x, q.y); assert.ok(c.cx >= 0 && c.cy >= 0 && c.cx < N && c.cy < N); assert.equal(grid[idx(c.cx, c.cy)], 0, q.id || 'gate'); }
  }
});

test('lesson 5.2 through the sim: the call in the hall, the fight lost, left and won, the controller, the last call', () => {
  const { sim, P, out, A, goIn } = game('inside'), hidden = () => { const j = JSON.stringify([campaignSummary(sim.campaign), sim.statusFor(1)]); for (const w of ['plot', 'meridian-research-annex', 'divertedMw', '586']) assert.equal(j.includes(w), false, w); };
  goIn(GATE); run(sim, 22); assert.equal(sim.statusFor(1).scene?.who, 'pascal-radio', 'a call reaches you in the hall'); assert.equal(sim.statusFor(1).breach, undefined); talk(sim); assert.equal(sim.campaign.mission, 'cooling'); hidden();
  // seen from the aisle: they go first; lost, you wake beside the van
  P.iy = 380; run(sim, .2); assert.ok(sim.fight, 'they see you'); let V = sim.statusFor(1).combat; assert.equal(V.room, true); assert.equal(V.under, false); assert.ok(P.inside); assert.equal(sim.consoleSolve(1, 'feedback', [0, 0, 0, 0]), false);
  sim.fight.F.fighters.find(f => f.side === 'player').hp = 0; sim.fight.F.fighters.find(f => f.side === 'player').down = true; sim.fight.F.result = 'lost'; run(sim, 6); assert.ok(!sim.fight); assert.ok(!P.inside); assert.ok(Math.hypot(P.x - A.van.meet.x, P.y - A.van.meet.y) < 40, 'beside the van'); assert.match(last(out, 'toast').text, /Pascal/);
  // in first, and out by the door
  goIn(GATE); run(sim, .1); assert.equal(sim.statusFor(1).breach, true); assert.equal(sim.statusFor(1).hall.up, true); sim.interact(1); assert.ok(sim.fight); run(sim, 3);
  for (let i = 0; i < 600 && !sim.statusFor(1).combat.mine; i++) sim.tick(1 / 30); const F = sim.fight.F, me = F.fighters.find(f => f.side === 'player'); me.cx = F.exits[0] % N; me.cy = Math.floor(F.exits[0] / N); sim.combatAct(1, { k: 'flee' }); run(sim, 4); assert.ok(!sim.fight); assert.ok(!P.inside, 'out in the yard'); assert.equal(sim.campaign.mission, 'cooling');
  // won
  goIn(GATE); run(sim, .1); sim.interact(1); for (const f of sim.fight.F.fighters) if (f.side === 'foe') { f.hp = 0; f.down = true; } sim.fight.F.result = 'won'; run(sim, 5); assert.ok(!sim.fight); assert.ok(P.inside); assert.equal(sim.campaign.mission, 'feedback'); assert.equal(sim.statusFor(1).hall.up, false); assert.equal(sim.statusFor(1).hall.list.length, 3); hidden();
  // the controller
  const Z = loopPuzzle(W.worldSeed()); assert.equal(sim.consoleSolve(1, 'feedback', Z.right), false, 'not from the door'); P.ix = Pl.HALL.loop.x; P.iy = Pl.HALL.loop.y; assert.equal(sim.statusFor(1).loop, 'open'); sim.interact(1); assert.equal(last(out, 'console').id, 'feedback');
  assert.equal(sim.consoleSolve(1, 'feedback', Z.first), false); assert.equal(sim.campaign.mission, 'feedback'); assert.equal(sim.consoleSolve(1, 'feedback', Z.right), true); assert.equal(sim.campaign.mission, 'steady-call'); assert.ok(sim.campaign.flags.includes('cooling-steady'));
  run(sim, 8); assert.equal(sim.statusFor(1).scene?.who, 'pascal-radio'); talk(sim); assert.equal(sim.campaign.mission, 'steady'); assert.equal(sim.statusFor(1).campaign.open, true); sim.interact(1); assert.match(last(out, 'toast').text, /CONTROLLER/); hidden();
  assert.equal(createCampaign(W.worldSeed(), JSON.parse(JSON.stringify(sim.campaign))).mission, 'steady'); assert.equal(MISSIONS.steady.open, true);
});
