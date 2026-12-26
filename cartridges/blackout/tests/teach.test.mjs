import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { playerOf, createFight, act, foePlan, current, N } from '#kits/combat';
import { groundAt, lineUp } from '#kits/fights';
import { Pl } from './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission } from '../campaign.js';
import { teachPuzzle, teachCheck, fours, learn, says, NIGHTS } from '../teach.js';
import { siteOf, raidSolid } from '../lessons.js';

// v24.12: chapter 6, lesson 6.3, Teach (docs/RECORDS-DESIGN.md): Gilbert's cabin, the defence of the small machine, what it learns, the end.
const SEED = 'harbor-falcon-42', last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
const talk = sim => { for (let i = 0; i < 300 && sim.statusFor(1).scene; i++) { sim.sceneChoose(1, i % 2) || sim.sceneChoose(1, 0); sim.tick(1 / 30); } };

test('teach: on 200 seeds some choice of nights is right, most are not, and none that believes the gauge', () => {
  let own = 0, all = 0;
  for (let s = 0; s < 200; s++) {
    const P = teachPuzzle('t-' + s), L = [...fours()].map(a => [a, teachCheck(P, a)]), right = L.filter(([, r]) => r.ok); assert.equal(L.length, 210);
    assert.ok(right.length >= 6 && right.length <= 52, `t-${s}: ${right.length}`); assert.ok(right.every(([a]) => !a.includes(P.liar))); assert.equal(teachCheck(P, P.right).ok, true);
    all += 210; own += L.filter(([, r]) => !r.ok && r.why === 'else').length; for (const t of P.nights) assert.ok(t.y > 0 && t.y < 120, 't-' + s);
    for (const t of P.unseen) assert.ok(!P.nights.some(q => q.c === t.c && q.h === t.h), 'it hasn\'t seen it');
  }
  assert.ok(own / all > .4, 'often it is right about its own four and wrong elsewhere');
  const P = teachPuzzle('same'); assert.deepEqual(teachPuzzle('same'), P); assert.equal(P.nights.length, NIGHTS); const rule = learn([{ c: 0, h: 0, y: 10 }, { c: 4, h: 0, y: 26 }, { c: 0, h: 4, y: 22 }]); assert.equal(says(rule, { c: 8, h: 8 }), 66);
  for (const a of [null, 'x', [], [0, 1, 2], [0, 1, 2, 3, 4], [0, 1, 1, 2], [3, 2, 1, 0], [0, 1, 2, 10], [-1, 0, 1, 2], [0, 1, 2, 2.5]]) assert.equal(teachCheck(P, a), null);
});

test('the cabin: by itself in the country, the same whichever side you come from, with a yard to fight in and a door to go in by', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
  for (const seed of [SEED, 'foggy-falcon-44', 'misty-comet-81']) {
    W.buildWorld(seed, { render: false }); const C = Pl.cabinSite(), d = Math.hypot(C.x, C.y); assert.ok(C, seed); assert.equal(Pl.cabinSite(), C); assert.ok(d > 15000 && d < 33000);
    const sig = () => W.buildings.filter(b => W.inRect(b.x, b.y, C.box)).map(b => [b.x, b.y, b.w, b.h, b.id].join()).sort().join('|');
    W.ensureAround([{ x: C.x - 3000, y: C.y }], 4500); const one = sig(), house = W.buildings.find(b => b.cabin); assert.ok(house, seed); assert.ok(W.interiorFor(house), 'it has an inside');
    assert.equal(W.buildings.filter(b => W.inRect(b.x, b.y, C.box)).length, 2, 'the house and the shed'); assert.ok(!W.roadPaths.some(r => r && r.pts.some(p => W.inRect(p.x, p.y, C.box, 100))));
    const Y = siteOf('cabin'), G = groundAt(Y.cx, Y.cy, (x, y) => raidSolid(Y, x, y), false), sq = q => G.grid[Math.floor((q.y - G.oy) / 15) * N + Math.floor((q.x - G.ox) / 15)];
    for (const q of [...Y.posts, ...Y.waves.flat(), Y.machine, Y.step, Y.wake, Y.meet]) assert.equal(sq(q), 0, `${seed}: ${q.id || 'a spot'} at ${Math.round(q.x)},${Math.round(q.y)} is on open ground`);
    W.buildWorld(seed, { render: false }); W.ensureAround([{ x: C.x + 2500, y: C.y + 2500 }], 4500); assert.equal(sig(), one);
  }
});

test('a defence, by the fight\'s own rules: two waves, lost if either of you falls, and nobody hangs back', () => {
  W.buildWorld(SEED, { render: false }); const C = Pl.cabinSite(); W.ensureAround([{ x: C.x, y: C.y }], 2500); const Y = siteOf('cabin'), G = groundAt(Y.cx, Y.cy, (x, y) => raidSolid(Y, x, y), false), friends = [{ id: 'm1', kind: 'keep', ...Y.machine }];
  const line = L => lineUp(G, { ...Y.step, a: 0 }, { charge: 50, tools: ['arc'] }, L, { friends }), make = s => createFight({ seed: s, ox: G.ox, oy: G.oy, grid: G.grid, first: 'player', fighters: line(Y.posts), waves: Y.waves.map(L => line(L).filter(f => f.side === 'foe')), rally: 40 });
  const F = make('a'); assert.equal(playerOf(F).kind, 'player'); assert.deepEqual([F.wave, F.of], [1, 2]);
  for (const f of F.fighters) if (f.side === 'foe') { f.hp = 0; f.down = true; } act(F, 'P', { k: 'end' }); assert.equal(F.result, null, 'more are coming'); assert.equal(F.wave, 2); assert.equal(playerOf(F).charge, 90); assert.equal(F.fighters.filter(f => f.side === 'foe' && !f.down).length, Y.waves[0].length);
  for (const f of F.fighters) if (f.side === 'foe') f.down = true; for (let i = 0; i < 9 && !F.result; i++) act(F, current(F).id, { k: 'end' }); assert.equal(F.result, 'won');
  // left alone, they reach it, on every seed: none of them stands about
  for (const s of ['b', 'c', 'd', 'e']) { const Q = make(s); playerOf(Q).hp = playerOf(Q).max = 999; let i = 0; for (; i < 600 && !Q.result; i++) { const f = current(Q), a = f.side === 'player' ? { k: 'end' } : foePlan(Q); if (!act(Q, f.id, a).ok) act(Q, f.id, { k: 'end' }); } assert.equal(Q.result, 'lost'); assert.ok(Q.fighters.find(f => f.kind === 'keep').down); assert.ok(Q.round < 25, `round ${Q.round}`); }
});

test('lesson 6.3 through the sim: the call, Gilbert, the defence (lost, left, won), the four nights, the porch, the street', () => {
  W.buildWorld(SEED, { render: false }); const c = createCampaign(SEED); while (c.mission !== 'somebody-beside-it') completeMission(c, c.mission);
  c.lease = null; c.callsign = 'Tesla'; c.flags.push('powered', 'annex-seen'); const out = [], sim = createSim({ campaign: JSON.parse(JSON.stringify(c)), emit: (to, m) => out.push([to, m]) }), P = sim.addPlayer({ id: 1, name: 'T' });
  const put = (x, y) => { W.ensureAround([{ x, y }], 2500); Object.assign(P, { x, y, z: undefined, vx: 0, vy: 0, inside: null, vehicle: null }); }, on = () => sim.campaign.mission;
  run(sim, 27); assert.equal(sim.statusFor(1).scene?.who, 'candela-radio', 'a save at v24.11\'s end goes on'); talk(sim); assert.equal(on(), 'the-cabin');
  const Y = siteOf('cabin'), T = sim.statusFor(1).campaign.target; assert.ok(Math.hypot(T.x - Y.meet.x, T.y - Y.meet.y) < 2); assert.doesNotMatch(JSON.stringify([sim.statusFor(1).campaign, out.map(o => o[1])]), /\{\w+\}/, 'every blank is filled');
  put(Y.meet.x + Math.cos(Y.meet.a) * 60, Y.meet.y + Math.sin(Y.meet.a) * 60); run(sim, 1); assert.equal(sim.statusFor(1).scene?.who, 'gilbert'); talk(sim); assert.equal(on(), 'stand-by');
  // nothing starts until you say so; the machine is solid
  put(Y.cx, Y.cy - 20); run(sim, 2); assert.equal(sim.fight, null); put(Y.machine.x + 1, Y.machine.y); run(sim, .1); assert.ok(Math.hypot(P.x - Y.machine.x, P.y - Y.machine.y) >= 7);
  const begin = () => { put(Y.step.x, Y.step.y); run(sim, .1); assert.equal(sim.statusFor(1).breach, true); sim.interact(1); assert.ok(sim.fight); };
  begin(); const V = sim.statusFor(1).combat; assert.deepEqual([V.wave, V.of], [1, 2]); assert.ok(V.fighters.some(f => f.kind === 'keep')); const K = sim.fight.F.fighters.find(f => f.kind === 'keep'); K.hp = 0; K.down = true; for (let i = 0; i < 900 && sim.fight; i++) { sim.combatAct(1, { k: 'end' }); sim.tick(1 / 30); } assert.match(last(out, 'toast').text, /THE MACHINE WENT DOWN/); assert.equal(on(), 'stand-by'); assert.ok(Math.hypot(P.x - Y.wake.x, P.y - Y.wake.y) < 60);
  begin(); sim.fight.F.result = 'fled'; run(sim, 3); assert.equal(sim.fight, null); assert.match(last(out, 'toast').text, /slip away/); assert.equal(on(), 'stand-by');
  begin(); sim.fight.F.result = 'won'; run(sim, 3); assert.equal(on(), 'teach');
  const Z = teachPuzzle(W.worldSeed()), four = why => [...fours()].find(a => { const r = teachCheck(Z, a); return !r.ok && r.why === why; }); put(Y.cx, Y.cy - 100); run(sim, .1); assert.equal(sim.consoleSolve(1, 'teach', Z.right), false, 'not from there');
  put(Y.step.x, Y.step.y); run(sim, .1); sim.interact(1); assert.equal(last(out, 'console').id, 'teach'); assert.equal(sim.consoleSolve(1, 'teach', four('else')), false); assert.match(last(out, 'console-result').text, /RIGHT ON ITS OWN FOUR/); assert.equal(sim.consoleSolve(1, 'teach', four('self')), false); assert.match(last(out, 'console-result').text, /Gauges lie/);
  assert.equal(sim.consoleSolve(1, 'teach', Z.right), true); assert.equal(on(), 'same-porch');
  // Harold comes across the field to you, only at the cabin, and doesn't go away again
  put(Y.cx + 1500, Y.cy); run(sim, 6); assert.ok(!sim.statusFor(1).actors, 'not out here'); assert.ok(Math.hypot(sim.statusFor(1).campaign.target.x - Y.meet.x, sim.statusFor(1).campaign.target.y - Y.meet.y) < 2); put(Y.step.x, Y.step.y); run(sim, 5); assert.equal(sim.statusFor(1).actors?.[0].id, 'harold'); for (let i = 0; i < 40 && !sim.statusFor(1).scene?.text; i++) run(sim, 1);
  assert.equal(sim.statusFor(1).scene?.who, 'harold'); talk(sim); assert.equal(on(), 'one-street'); assert.ok(!sim.statusFor(1).actors, 'he stays on the porch');
  const S = siteOf('street'); assert.ok(S); assert.ok(sim.statusFor(1).campaign.target); put(S.x + Math.cos(S.a) * 12, S.y + Math.sin(S.a) * 12); run(sim, .1); assert.equal(sim.statusFor(1).street, 'new'); sim.interact(1); assert.match(last(out, 'toast').text, /AND ASK/); assert.equal(on(), 'kept-lit'); assert.equal(sim.statusFor(1).campaign.open, true); assert.ok(!sim.statusFor(1).campaign.target);
  sim.interact(1); assert.match(last(out, 'toast').text, /LISTENING/); assert.equal(createCampaign(W.worldSeed(), JSON.parse(JSON.stringify(sim.campaign))).mission, 'kept-lit');
});
