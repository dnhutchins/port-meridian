import test from 'node:test';
import assert from 'node:assert/strict';
import { createTalk, viewOf } from '#kits/talk';
import { createPanelRules } from '#kits/panel-rules';
import { savedState, finish, fillText } from '#kits/missions';
import { createFights, freeSquare, lineUp, spotted } from '#kits/fights';
import { N, CELL, HIGH, LOW, buildGrid, cellCentre } from '#kits/combat';

// v23.3: the kits by themselves, with no story and no world: what a cartridge can rely on
const engine = () => { const out = [], players = new Map(), P = { id: 'a', x: 0, y: 0, a: 0, vx: 3, vy: 1, cmds: [1], vehicle: null }; players.set('a', P); return { out, players, P, emit: (id, m) => out.push(m), broadcast: m => out.push(m), toast: (p, t) => out.push({ t: 'toast', text: t }), hop() {} }; };

test('talk: nodes, choices, a beat that holds, the words filled in, and the end', () => {
  const D = { hi: { start: 'a', nodes: { a: { who: 'x', text: 'Hello {name}.', next: 'b' }, b: { who: 'x', text: 'Well?', choices: [{ t: 'Yes, {name}', next: 'c', mark: 1 }, { t: 'No' }] }, c: { who: 'sys', text: '…', wait: 1, view: 'sky', next: 'd' }, d: { who: 'x', text: 'Bye.' } } } };
  const E = engine(), log = [], T = createTalk(E, { dialogues: D, fill: () => ({ name: 'Ada' }), entered: n => log.push(n.text), picked: c => log.push(c.mark), ended: id => log.push('end ' + id) });
  assert.equal(T.view(E.P), null); assert.equal(T.choose('a', 0), false);
  T.open('hi', E.P, { spot: 1 }); assert.equal(T.scene.spot, 1); assert.equal(T.view(E.P), null, 'it is only coming'); assert.equal(T.choose('a', 0), false);
  T.begin('hi', E.P); assert.equal(T.view(E.P).text, 'Hello Ada.'); assert.equal(T.view({ id: 'b' }), null); assert.equal(T.choose('b', 0), false, 'someone else can\'t answer');
  assert.ok(T.choose('a', 0)); assert.deepEqual(T.view(E.P).choices, ['Yes, Ada', 'No']); assert.equal(T.choose('a', 7), false);
  assert.ok(T.choose('a', 0)); assert.equal(T.view(E.P).view, 'sky'); assert.equal(T.choose('a', 0), false, 'a beat takes no key'); T.hold(.6); assert.equal(T.scene.node, 'c'); T.hold(.6); assert.equal(T.scene.node, 'd'); assert.ok(T.view(E.P).end);
  T.choose('a', 0); assert.equal(T.scene, null); assert.deepEqual(log, ['Hello {name}.', 'Well?', 1, '…', 'Bye.', 'end hi']); assert.deepEqual(E.out.at(-1), { t: 'scene', end: true });
  assert.equal(viewOf(D, 'hi', 'nope'), null); assert.equal(viewOf(D, 'no', 'a'), null);
});
test('panel rules: only a player at the console is judged, a right answer passes once', () => {
  const E = engine(); let here = false, solved = false; const refused = [];
  const R = createPanelRules(E, { rows: { sum: { check: (seed, a, key) => a === seed + key ? { ok: true } : { ok: false, why: 'NO' } } }, seed: () => 'city', keyOf: () => '!', stands: () => here, done: () => solved, passed(P, id, row, r, reply) { solved = true; return reply({ ok: true }); }, refused: (P, r) => refused.push(r.why) });
  R.open(E.P, 'sum', 'k'); assert.deepEqual(E.out.at(-1), { t: 'console', id: 'sum', seed: 'city', key: 'k' });
  assert.equal(R.answer('a', 'sum', 'city!'), false); assert.equal(E.out.at(-1).text, 'CONNECTION LOST'); here = true;
  for (const id of ['nope', 'constructor', '__proto__']) assert.equal(R.answer('a', id, 'city!'), false, id);
  assert.equal(R.answer('a', 'sum', 'x'), false); assert.deepEqual(refused, ['NO']); assert.equal(R.answer('a', 'sum', 'city!'), true); assert.equal(R.answer('a', 'sum', 'x'), true, 'solved before: nothing to do'); assert.equal(R.answer('zz', 'sum', 'city!'), false);
});
test('missions: one after another, each done once, and a save from a newer build is not taken for a new game', () => {
  const L = { a: { next: 'b', done: { toast: 'A', cash: 5 } }, b: { next: 'gone', done: { toast: 'B' } }, c: {} }, s = { version: 1, seed: 'x', mission: 'a', done: [] }; let got = 0;
  assert.equal(finish(L, s, 'b', null), null); assert.equal(finish(L, s, 'a', d => { got += d.cash; }), 'A'); assert.equal(got, 5); assert.equal(s.mission, 'b'); assert.equal(finish(L, s, 'a', null), null);
  assert.equal(finish(L, s, 'b', null), 'B'); assert.equal(s.mission, 'b', 'the next isn\'t written yet: it stays'); assert.equal(finish(L, s, 'b', null), null); assert.deepEqual(s.done, ['a', 'b']);
  assert.equal(savedState(L, 1, 'x', null), 'none'); assert.equal(savedState(L, 1, 'x', s), 'ok'); assert.equal(savedState(L, 2, 'x', s), 'unknown'); assert.equal(savedState(L, 1, 'y', s), 'unknown'); assert.equal(savedState(L, 1, 'x', { ...s, mission: 'z' }), 'unknown');
  assert.equal(fillText('to {a} and {b}', { a: 1 }), 'to 1 and {b}');
});
test('fights: they stand on free squares, turns wait for the page, only you may act, and the end is told once', () => {
  const G = { ox: 0, oy: 0, z: 0, grid: buildGrid(0, 0, (x, y) => x < CELL ? HIGH : 0) }, at = (cx, cy) => cellCentre(G, cx, cy);
  assert.deepEqual(freeSquare(G, 5, 5, new Set(), false), [5, 5]); assert.notDeepEqual(freeSquare(G, 5, 5, new Set([5 * N + 5]), false), [5, 5]); assert.ok(freeSquare(G, 0, 5, new Set(), true)[0] > 0, 'nor in a wall');
  const posts = [{ id: 'g', kind: 'guard', x: at(9, 5).x, y: at(9, 5).y }], E = engine(), ends = []; Object.assign(E.P, at(5, 5));
  assert.ok(spotted(G, posts, at(6, 5).x, at(6, 5).y, 8)); assert.ok(!spotted(G, posts, at(9, 20).x, at(9, 20).y, 8)); assert.ok(!spotted(G, posts, -50, 0, 8));
  const F = createFights(E, { seed: () => 'city', over: (P, e) => ends.push(e) }); assert.equal(F.on, false); assert.equal(F.view(E.P), null); assert.equal(F.act('a', { k: 'end' }), false);
  F.begin(E.P, { key: 'yard', ground: G, first: 'player', fighters: lineUp(G, E.P, { charge: 100, tools: ['arc'] }, posts) }); assert.ok(F.on); assert.deepEqual([E.P.vx, E.P.cmds.length], [0, 0]);
  assert.equal(F.act('a', { k: 'end' }), false, 'the page is still showing the start'); for (let i = 0; i < 60; i++) F.tick(1 / 30);
  const V = F.view(E.P); assert.ok(V.mine); assert.equal(V.under, false); assert.equal(V.grid.length, N * N); assert.equal(F.view({ id: 'b' }), null); assert.equal(F.act('b', { k: 'end' }), false);
  const n = E.out.length; assert.equal(F.act('a', { k: 'attack', target: 'nobody', tool: 'arc' }), false); assert.equal(E.out[n].t, 'toast');
  let turns = 0; for (let i = 0; i < 40000 && F.on; i++) { if (F.view(E.P)?.mine && F.act('a', { k: 'end' })) turns++; F.tick(1 / 30); }
  assert.equal(ends.length, 1); assert.equal(ends[0].key, 'yard'); assert.equal(ends[0].result, 'lost', 'who never moves is beaten'); assert.ok(turns > 0); assert.equal(F.on, false); assert.equal(LOW < HIGH, true);
});
test('fights: the same city and the same moves are the same fight', () => {
  const run = () => { const G = { ox: 0, oy: 0, z: 0, grid: buildGrid(0, 0, () => 0) }, E = engine(), c = cellCentre(G, 5, 5); Object.assign(E.P, c); const F = createFights(E, { seed: () => 'city', over() {} }), g = cellCentre(G, 9, 5); F.begin(E.P, { key: 'k', ground: G, first: 'foe', fighters: lineUp(G, E.P, { charge: 100, tools: ['arc'] }, [{ id: 'g', kind: 'guard', ...g }]) }); const s = []; for (let i = 0; i < 900 && F.on; i++) { if (F.view(E.P)?.mine) F.act('a', { k: 'end' }); F.tick(1 / 30); s.push(JSON.stringify(F.view(E.P))); } return s.join(); };
  assert.equal(run(), run());
});
