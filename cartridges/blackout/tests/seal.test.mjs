import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { interiorBlocked } from '#engine/interiors';
import { playerOf } from '#kits/combat';
import { Pl } from './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission } from '../campaign.js';
import { sealPuzzle, sealCheck, sealRun, sealOf, firstBreak, CLAUSES } from '../records.js';
import { siteOf } from '../lessons.js';

// v24.11: chapter 6, lesson 6.2, Seal (docs/RECORDS-DESIGN.md): the order's six clauses, the corporation's floor and the fight on it.
const SEED = 'harbor-falcon-42', last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
const talk = sim => { for (let i = 0; i < 300 && sim.statusFor(1).scene; i++) { sim.sceneChoose(1, i % 2) || sim.sceneChoose(1, 0); sim.tick(1 / 30); } };

test('seal: on 400 seeds one order of 729 holds, and the first broken seal is the first changed clause', () => {
  for (let s = 0; s < 400; s++) {
    const P = sealPuzzle('s-' + s), changed = P.start.map((v, i) => v !== P.right[i]), n = changed.filter(Boolean).length;
    assert.equal(sealCheck(P, P.right).ok, true); assert.deepEqual(sealRun(P, P.right), P.paper); assert.ok(n === 3 || n === 4, `${n} changed`); assert.ok(changed[2] && changed[3] && changed[4]);
    assert.deepEqual(sealCheck(P, P.start), { ok: false, why: 'filed', at: changed.indexOf(true) });
    // put right from the top, one at a time: the break moves on to the next one that was changed, and never back
    const a = P.start.slice(); for (let i = 0; i < 6; i++) { if (!changed[i]) continue; assert.equal(firstBreak(P, a), i); const w = a.slice(); w[i] = [0, 1, 2].find(v => v !== P.right[i] && v !== a[i]); assert.equal(firstBreak(P, w), i, 'the third draft doesn\'t pass either'); a[i] = P.right[i]; } assert.equal(firstBreak(P, a), -1);
    // from the bottom nothing starts to hold until the first is right
    const b = P.right.slice(); b[changed.indexOf(true)] = P.start[changed.indexOf(true)]; assert.ok(sealRun(P, b).every((x, i) => i < changed.indexOf(true) ? x === P.paper[i] : x !== P.paper[i]), 's-' + s);
    if (s < 40) { let ok = 0; for (let k = 0; k < 729; k++) if (sealCheck(P, [0, 1, 2, 3, 4, 5].map(i => Math.floor(k / 3 ** i) % 3)).ok) ok++; assert.equal(ok, 1); }
    for (const t of P.drafts.flat()) assert.ok(t.length <= 52, t);
  }
  assert.deepEqual(sealPuzzle('same'), sealPuzzle('same')); assert.equal(CLAUSES.length, 6); assert.match(sealOf('1', 'a'), /^[0-9a-f]{6}$/); assert.notEqual(sealOf('1', 'a'), sealOf('1', 'a.'));
  for (const a of [null, 'x', [], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 3], [0, 0, 0, 0, 0, -1], [0, 0, 0, 0, 0, .5], ['0', 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]]) assert.equal(sealCheck(sealPuzzle('a'), a), null);
});

test('the tower: a floor to fight on and a records room at the back, reached on foot, and no other lesson\'s building', () => {
  for (const seed of [SEED, 'foggy-falcon-44', 'misty-comet-81', 'copper-raven-7']) {
    W.buildWorld(seed, { render: false }); const b = Pl.towerSite(); assert.ok(b, seed); assert.ok(b !== Pl.relaySite() && b !== Pl.exchangeSite() && b !== Pl.cityHall()); assert.equal(Pl.towerSite(), b);
    const I = W.interiorFor(b), C = I.utilityCloset, F = Pl.towerFloor(I); assert.ok(C?.archive, seed); assert.equal(I.people.length, 0, 'nobody is there at night'); assert.equal(interiorBlocked(I, C.interaction.x, C.interaction.y), false);
    assert.equal(F.posts.length, 3); for (const q of F.posts) { const k = Math.floor((q.y - F.oy) / 15) * 32 + Math.floor((q.x - F.ox) / 15); assert.equal(F.grid[k], 0, `${seed}: ${q.id} stands on open floor`); assert.ok(q.y > C.y + C.h, 'not in a room'); }
    assert.ok(F.grid.filter(v => v === 1).length > 60, 'desks to hide behind');
    const S = 4, key = (x, y) => x * 4096 + y, seen = new Set(), Q = [[Math.round(I.spawn.x / S), Math.round(I.spawn.y / S)]]; seen.add(key(...Q[0]));
    let there = false; while (Q.length && !there) { const [x, y] = Q.pop(); there = Math.hypot(x * S - C.interaction.x, y * S - C.interaction.y) < 8; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = key(x + dx, y + dy), X = (x + dx) * S, Y = (y + dy) * S; if (X < 0 || Y < 0 || X > I.L || Y > I.D || seen.has(k) || interiorBlocked(I, X, Y)) continue; seen.add(k); Q.push([x + dx, y + dy]); } }
    assert.ok(there, `${seed}: no way to the terminal`);
  }
});

test('lesson 6.2 through the sim: the call, the guards (lost, left, won), the order, and what it said', () => {
  W.buildWorld(SEED, { render: false }); const c = createCampaign(SEED); while (c.mission !== 'first-electron') completeMission(c, c.mission);
  c.lease = null; c.callsign = 'Tesla'; c.flags.push('powered', 'annex-seen');
  const out = [], sim = createSim({ campaign: JSON.parse(JSON.stringify(c)), emit: (to, m) => out.push([to, m]) }), P = sim.addPlayer({ id: 1, name: 'T' });
  const hidden = () => assert.doesNotMatch(JSON.stringify([sim.statusFor(1), out]), /5\.86|load management|"plot"|meridian-research/i);
  run(sim, 27); assert.equal(sim.statusFor(1).scene?.who, 'candela-radio', 'a save at v24.10\'s end goes on'); talk(sim); assert.equal(sim.campaign.mission, 'paper-floor');
  for (const m of out.map(o => o[1]).filter(m => m.t === 'toast')) assert.doesNotMatch(m.text, /\{\w+\}/, 'every blank is filled'); assert.doesNotMatch(JSON.stringify(sim.statusFor(1).campaign), /\{tower\}/); hidden();
  const b = Pl.towerSite(), I = W.interiorFor(b), F = Pl.towerFloor(I), K = I.utilityCloset.interaction, go = (x, y) => { P.inside = { id: b.id, key: I.key, b, I }; P.ix = x; P.iy = y; P.ia = -Math.PI / 2; P.ivx = P.ivy = 0; const d = W.doorPost(b); P.x = d.x; P.y = d.y; };
  assert.equal(sim.statusFor(1).campaign.target.buildingId, b.id); const Z = sealPuzzle(W.worldSeed()); go(K.x, K.y); assert.equal(sim.consoleSolve(1, 'seal', Z.right), false, 'not before the floor is quiet');
  // seen: they go first, and you wake beside Candela
  go(F.posts[0].x, F.posts[0].y + 60); run(sim, .2); assert.ok(sim.fight, 'a guard has seen you'); assert.equal(sim.statusFor(1).combat.room, true); assert.deepEqual(sim.fight.F.fighters.filter(f => f.side === 'foe').map(f => f.kind).sort(), ['camera', 'guard', 'guard']);
  for (let i = 0; i < 6000 && sim.fight; i++) { const p = playerOf(sim.fight.F); if (p.hp > 1) p.hp = 1; sim.combatAct(1, { k: 'end' }); sim.tick(1 / 30); } assert.equal(P.inside, null); assert.match(last(out, 'toast').text, /KNOCKED OUT.*beside Candela.*Candela has/); const S = siteOf('steps'); assert.ok(Math.hypot(P.x - S.x, P.y - S.y) < 60);
  // in first from the door, and out by it again: they stay
  go(F.gate.x, F.gate.y); run(sim, .1); const st = sim.statusFor(1); assert.equal(st.breach, true); assert.deepEqual(st.hall.list.map(q => q.kind), ['guard', 'guard', 'camera']); sim.interact(1); assert.ok(sim.fight); assert.equal(sim.fight.F.first, 'player');
  for (let i = 0; i < 4000 && sim.fight && !sim.statusFor(1).combat?.mine; i++) { playerOf(sim.fight.F).hp = 14; sim.tick(1 / 30); } { const f = playerOf(sim.fight.F), e = sim.fight.F.exits[0]; f.cx = e % 32; f.cy = Math.floor(e / 32); } assert.equal(sim.combatAct(1, { k: 'flee' }), true); run(sim, 3); assert.equal(sim.fight, null); assert.equal(P.inside, null); assert.equal(sim.campaign.mission, 'paper-floor');
  // won
  go(F.gate.x, F.gate.y); run(sim, .1); sim.interact(1); for (const f of sim.fight.F.fighters) if (f.kind === 'guard') { f.hp = 0; f.down = true; } sim.fight.F.result = 'won'; run(sim, 3); assert.equal(sim.campaign.mission, 'seal'); assert.equal(sim.statusFor(1).hall.up, false, 'they lie where they fell'); hidden();
  assert.equal(sim.consoleSolve(1, 'seal', Z.right), false, 'not from the door'); go(K.x, K.y); sim.interact(1); assert.equal(last(out, 'console').id, 'seal');
  assert.equal(sim.consoleSolve(1, 'seal', Z.start), false); assert.match(last(out, 'console-result').text, /AS THEY FILED IT/); const w = Z.start.slice(); w[4] = Z.right[4]; assert.equal(sim.consoleSolve(1, 'seal', w), false); assert.match(last(out, 'console-result').text, /BROKEN AT \d/); hidden();
  assert.equal(sim.consoleSolve(1, 'seal', Z.right), true); assert.equal(sim.campaign.mission, 'order-read'); sim.interact(1); assert.match(last(out, 'toast').text, /as it was signed/);
  run(sim, 6); assert.equal(sim.statusFor(1).scene?.who, 'candela-radio', 'the call reaches you in there'); talk(sim); assert.equal(sim.campaign.mission, 'somebody-beside-it'); assert.equal(sim.statusFor(1).campaign.open, true); assert.match(JSON.stringify(sim.statusFor(1).campaign), /5\.86/);
  assert.equal(createCampaign(W.worldSeed(), JSON.parse(JSON.stringify(sim.campaign))).mission, 'somebody-beside-it');
});

test('the tower and City Hall are known however far from the town you are', () => {
  W.buildWorld(SEED, { render: false }); const c = createCampaign(SEED); while (c.mission !== 'paper-floor') completeMission(c, c.mission); c.lease = null; c.flags.push('powered', 'annex-seen');
  const sim = createSim({ campaign: JSON.parse(JSON.stringify(c)), emit() {} }), P = sim.addPlayer({ id: 1, name: 'T' });
  Object.assign(P, { x: 60000, y: 0, z: undefined }); W.streamWorld([{ x: 60000, y: 0 }], { load: 1, keep: 2, budget: 9999 }); assert.equal(W.buildings.some(b => b._u?.spawn), false, 'the town is taken down');
  const C = sim.statusFor(1).campaign; assert.ok(C.target?.buildingId, 'the tower is on the map'); assert.doesNotMatch(C.hint, /Harold gave you|\{/); assert.ok(Pl.cityHall()); assert.ok(siteOf('steps'));
  // and back again: the same building, with its room
  W.streamWorld([W.SPAWN], { load: 1, keep: 2, budget: 9999 }); W.ensureAround([W.SPAWN], 2500); const b = W.buildings.find(q => q.id === C.target.buildingId); assert.ok(b, 'the same building again'); assert.ok(W.interiorFor(b).utilityCloset?.archive);
  for (const [site, has] of [[Pl.relaySite(), q => q && !q.carrier], [Pl.exchangeSite(), q => q?.carrier], [Pl.towerSite(), q => q?.archive], [Pl.cityHall(), q => q?.records]]) { const now = W.buildings.find(q => q.id === site.id); assert.notEqual(now, site, 'built again'); W.forgetInside(now); assert.ok(has(W.interiorFor(now).utilityCloset), 'and it still has its room'); }
  W.buildWorld('foggy-falcon-44', { render: false }); assert.ok(W.buildings.includes(Pl.towerSite()) && W.buildings.includes(Pl.cityHall()), 'another world, other buildings');
});
