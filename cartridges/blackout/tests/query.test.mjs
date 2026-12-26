import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { interiorBlocked, genInterior } from '#engine/interiors';
import { Pl } from './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission, campaignSummary, MISSIONS } from '../campaign.js';
import { DIALOGUES } from '../dialogue.js';
import { queryPuzzle, queryCheck, queryRun, JOINS, FILTERS, COLUMNS } from '../records.js';
import { siteOf } from '../lessons.js';

// v24.10: chapter 6, lesson 6.1, Query (docs/RECORDS-DESIGN.md): the two lists, the records room, and who E. Gilbert is.
const SEED = 'harbor-falcon-42', last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
const talk = sim => { for (let i = 0; i < 300 && sim.statusFor(1).scene; i++) { sim.sceneChoose(1, i % 2) || sim.sceneChoose(1, 0); sim.tick(1 / 30); } };

test('query: on 400 seeds one person is left, every fact is needed, and each kind of wrong question is told apart', () => {
  for (let i = 0; i < 400; i++) {
    const P = queryPuzzle('q-' + i), R = P.right, q = (k, v) => R.map((x, j) => j === k ? v : x), M = P.roll[P.me];
    assert.equal(queryCheck(P, R).ok, true, 'q-' + i); assert.equal(queryCheck(P, q(4, 2)).ok, true, 'cut is true of them too'); assert.equal(R[1], (P.surge + 6) % 7);
    for (const k of [1, 2, 3]) assert.equal(queryCheck(P, q(k, -1)).why, 'many', `q-${i}: without ${FILTERS[k - 1]}`);
    assert.equal(queryCheck(P, q(0, -1)).why, 'apart'); for (const c of [1, 2]) assert.deepEqual([queryCheck(P, q(0, c)).why, queryCheck(P, q(0, c)).col], ['column', JOINS[c]]);
    for (const c of ['badge', 'locker', 'truck', 'name']) assert.equal(new Set(P.roll.map(p => p[c])).size, P.roll.length, c); assert.equal(P.roll.filter(p => p.name === M.name).length, 1);
    assert.ok(queryRun(P, [1, -1, -1, -1, -1]).people > 5, 'the wrong column gives rows as well'); assert.ok(P.log.length > 180);
  }
  assert.deepEqual(queryPuzzle('same'), queryPuzzle('same'));
  for (const a of [null, 'x', [], [0, 1, 1, 1], [0, 7, 1, 1, -1], [3, 1, 1, 1, -1], [0, 1, 1, 1, -2], [0, 1.5, 1, 1, -1], [0, NaN, 1, 1, -1], ['0', 1, 1, 1, -1], [0, 1, 1, 1, -1, 0]]) assert.equal(queryCheck(queryPuzzle('a'), a), null);
});

test('query: few questions are right, and no wrong one passes for the right person by another door or day', () => {
  let ok = 0, all = 0; const cols = [JOINS, ...FILTERS.map(f => COLUMNS[f])];
  for (let s = 0; s < 6; s++) { const P = queryPuzzle('all-' + s); (function each(a) { if (a.length < 5) { for (let v = -1; v < cols[a.length].length; v++) each([...a, v]); return; }
    all++; const r = queryCheck(P, a); assert.ok(r); if (r.ok) { ok++; assert.equal(a[0], 0); assert.ok(a[1] < 0 || a[1] === P.right[1]); assert.ok(a[2] < 0 || a[2] === 1); assert.ok(a[3] < 0 || a[3] === P.right[3]); assert.ok(a[4] < 0 || a[4] === 2); } })([]); }
  assert.ok(ok / all < .002, `${ok} of ${all}`);
});

test('the records room: in City Hall on every seed, reached on foot from the door, and the rest of the inside as it was', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
  for (const seed of [SEED, 'foggy-falcon-44', 'misty-comet-81', 'copper-raven-7']) {
    W.buildWorld(seed, { render: false }); const b = Pl.cityHall(); assert.ok(b, seed); const I = W.interiorFor(b), C = I.utilityCloset; assert.ok(C?.records, seed); assert.equal(I.kind, 'civic');
    assert.equal(interiorBlocked(I, C.interaction.x, C.interaction.y), false, 'you can stand at it');
    const S = 4, key = (x, y) => x * 4096 + y, seen = new Set(), Q = [[Math.round(I.spawn.x / S), Math.round(I.spawn.y / S)]]; seen.add(key(...Q[0]));
    let there = false; while (Q.length && !there) { const [x, y] = Q.pop(); there = Math.hypot(x * S - C.interaction.x, y * S - C.interaction.y) < 8; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = key(x + dx, y + dy), X = (x + dx) * S, Y = (y + dy) * S; if (X < 0 || Y < 0 || X > I.L || Y > I.D || seen.has(k) || interiorBlocked(I, X, Y)) continue; seen.add(k); Q.push([x + dx, y + dy]); } }
    assert.ok(there, `${seed}: no way to the terminal`);
    if (seed !== SEED && seed !== 'copper-raven-7') continue;
    W.usePlaces({}); W.buildWorld(seed, { render: false }); const plain = W.interiorFor(W.buildings.find(q => q.id === b.id)), out = L => L.filter(it => it.x + it.w <= C.x || it.x >= C.x + C.w || it.y >= C.y + C.h).map(it => JSON.stringify(it)); W.usePlaces(Pl.PLACES);
    assert.equal(plain.utilityCloset, null); assert.deepEqual(out(I.items), out(plain.items), 'nothing outside the room moved'); assert.deepEqual(I.walls, plain.walls); assert.deepEqual(I.exits, plain.exits);
  }
});

test('lesson 6.1 through the sim: Candela\'s call, the steps, the two lists, and Harold', () => {
  W.buildWorld(SEED, { render: false }); const c = createCampaign(SEED); while (c.mission !== 'a-name') completeMission(c, c.mission);
  c.lease = null; c.callsign = 'Tesla'; c.flags.push('powered', 'annex-seen');
  const out = [], sim = createSim({ campaign: JSON.parse(JSON.stringify(c)), emit: (to, m) => out.push([to, m]) }), P = sim.addPlayer({ id: 1, name: 'T' });
  const hidden = () => { const j = JSON.stringify([campaignSummary(sim.campaign), sim.statusFor(1)]); assert.doesNotMatch(j, /electron gilbert|5\.86|"plot"|meridian-research/i); };
  hidden(); run(sim, 27); assert.equal(sim.statusFor(1).scene?.who, 'candela-radio', 'a save at chapter 5\'s end goes on'); talk(sim); assert.equal(sim.campaign.mission, 'records'); assert.equal(sim.statusFor(1).campaign.chapterName, 'RECORDS & PROOF'); hidden();
  const S = siteOf('steps'), stand = d => Object.assign(P, { x: S.x + Math.cos(S.a) * d, y: S.y + Math.sin(S.a) * d, z: undefined, inside: null, vehicle: null });
  stand(60); run(sim, 1); assert.equal(sim.statusFor(1).scene?.who, 'candela'); talk(sim); assert.equal(sim.campaign.mission, 'query'); hidden(); run(sim, 4);
  const b = Pl.cityHall(), T = sim.statusFor(1).campaign.target; assert.equal(T.buildingId, b.id); const Z = queryPuzzle(W.worldSeed()); assert.equal(sim.consoleSolve(1, 'query', Z.right), false, 'not from the steps');
  const I = W.interiorFor(b), K = I.utilityCloset.interaction; P.inside = { id: b.id, b, I }; P.ix = K.x; P.iy = K.y; sim.interact(1); assert.equal(last(out, 'console').id, 'query');
  assert.equal(sim.consoleSolve(1, 'query', [1, ...Z.right.slice(1)]), false); assert.match(last(out, 'console-result').text, /WRONG COLUMN.*locker/); assert.equal(sim.consoleSolve(1, 'query', [0, Z.right[1], -1, -1, -1]), false); assert.match(last(out, 'console-result').text, /\d+ PEOPLE/); hidden();
  assert.equal(sim.consoleSolve(1, 'query', Z.right), true); assert.equal(sim.campaign.mission, 'harold-steps'); hidden(); sim.interact(1); assert.match(last(out, 'toast').text, /One row/);
  stand(60); run(sim, 1); assert.equal(sim.statusFor(1).scene?.who, 'harold'); talk(sim); assert.equal(sim.campaign.mission, 'first-electron');
  assert.equal(createCampaign(W.worldSeed(), JSON.parse(JSON.stringify(sim.campaign))).mission, 'first-electron');
});

test('who Gilbert is, is said by Harold and not before; what the order said, only once it has been read', () => {
  for (const [k, D] of Object.entries(DIALOGUES)) if (k !== 'harold-gilbert' && k !== 'order-read') assert.doesNotMatch(JSON.stringify(D), /electron gilbert/i, k);
  for (const [k, M] of Object.entries(MISSIONS)) if (k !== 'first-electron' && k !== 'somebody-beside-it') assert.doesNotMatch(JSON.stringify(M), /electron gilbert/i, k);
  const { 'order-read': told, ...lines } = DIALOGUES, { 'somebody-beside-it': after, ...jobs } = MISSIONS; assert.match(JSON.stringify([told, after]), /5\.86/); assert.doesNotMatch(JSON.stringify([lines, jobs]), /5\.86|a desk called load/i);
});
