import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission, grantLease, campaignSummary } from '../campaign.js';
import { FEEDERS } from '../grid.js';
import { lessonSites, resetLessonSites, loadPuzzle, loadCheck, raidSolid, EXPORT_LINE } from '../lessons.js';
import { N, CELL, HIGH, LOW, current, hitChance, reach, MOVE, idx } from '#kits/combat';

// v22.0: lesson 3, Load. Henry arms you, the regional substation is a turn-based fight, then the hut's panel.
const SEED = 'harbor-falcon-42', OTHER = 'amber-north-7';
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
const strip = S => JSON.parse(JSON.stringify(S));

W.buildWorld(OTHER, { render: false }); resetLessonSites();
const other = strip(lessonSites());
W.buildWorld(SEED, { render: false }); resetLessonSites();
const sites = strip(lessonSites());

test('the regional substation and Henry: found for every seed, the same each time, away from lesson 1\'s', () => {
  for (const S of [sites, other]) {
    const R = S.raid; assert.ok(R && R.gate, 'a regional substation with a gate');
    assert.ok(S.henry && /^\d+ [A-Z0-9 ]+$/.test(S.henry.address), 'Henry has an address');
    assert.ok(Math.hypot(R.cx - S.substation.cx, R.cy - S.substation.cy) > 300, 'not lesson 1\'s lot');
    assert.ok(R.w <= N * CELL && R.h <= N * CELL, 'the yard fits on a fight\'s grid');
    assert.equal(R.posts.length, 4); assert.equal(R.posts.filter(p => p.kind === 'guard').length, 2);
    for (const p of R.posts) assert.ok(p.x > R.x && p.x < R.x + R.w && p.y > R.y && p.y < R.y + R.h, `${p.id} inside the fence`);
    assert.equal(R.parts.filter(p => p.kind === 'transformer').length, 3); assert.ok(R.parts.some(p => p.kind === 'hut'));
  }
  assert.notDeepEqual(sites.raid, other.raid);
  resetLessonSites(); assert.deepEqual(strip(lessonSites()), sites, 'the same again');
});

test('the yard is solid where its parts are: transformers and the hut full cover, barriers, drums and the fence half', () => {
  const R = sites.raid;
  for (const p of R.parts) assert.equal(raidSolid(R, p.x + p.w / 2, p.y + p.h / 2), p.cover, p.kind);
  assert.equal(raidSolid(R, R.door.x, R.door.y), 0, 'the gate is open');
  const f = R.fence[2]; assert.equal(raidSolid(R, (f.ax + f.bx) / 2, (f.ay + f.by) / 2), LOW, 'the fence');
});

test('the hut\'s panel: every feeder off the export line, under the transformers\' ratings', () => {
  for (const seed of [SEED, OTHER, 'a', 'b', 'c', 'd']) {
    const P = loadPuzzle(seed, 'load'); assert.ok(P.divert); assert.equal(P.ratings[EXPORT_LINE], 0);
    assert.equal(loadCheck(P, P.start), false, 'as the corporation left it');
    let answers = 0; const a = [0, 0, 0, 0, 0, 0];
    for (let n = 0; n < 729; n++) { let k = n; for (let i = 0; i < 6; i++) { a[i] = k % 3; k = Math.floor(k / 3); } if (loadCheck(P, a)) { answers++; assert.ok(!a.includes(EXPORT_LINE)); } }
    assert.ok(answers >= 1, `${seed}: ${answers} answers`);
  }
  assert.notDeepEqual(loadPuzzle(SEED, 'load'), loadPuzzle(SEED, 'resistance'), 'not lesson 2\'s panel again');
});

function raidGame(mission = 'lessons-done') {
  const c = createCampaign(W.worldSeed()); completeMission(c, 'dark-city'); grantLease(c, 5000);
  c.locked.push('residential', 'commerce'); c.mission = mission;
  const out = [], saves = [];
  const sim = createSim({ emit: (to, m) => out.push([to, m]), campaign: c, onCampaign: s => saves.push(s) });
  const P = sim.addPlayer({ id: 1, name: 'T' });
  return { sim, P, out, saves };
}
const put = (P, q, off = 0) => Object.assign(P, { x: q.x + Math.cos(q.a || 0) * off, y: q.y + Math.sin(q.a || 0) * off, inside: null, vehicle: null, vx: 0, vy: 0 });
function talkThrough(sim) { for (let i = 0; i < 40 && sim.statusFor(1).scene; i++) { const n = sim.statusFor(1).scene; if (n.wait) { run(sim, n.wait + .2); continue; } sim.sceneChoose(1, 0); } }
// wait out the opponents' turns until it is the player's (or the fight ends)
function untilMine(sim, cap = 60) { for (let i = 0; i < cap * 30; i++) { const C = sim.statusFor(1).combat; if (!C || C.mine) return C; sim.tick(1 / 30); } return sim.statusFor(1).combat; }
// a plain player: shoot the best visible target, else close in, else wait
function playTurn(sim) {
  const F = sim.fight.F, me = F.fighters.find(f => f.side === 'player'), foes = F.fighters.filter(f => f.side === 'foe' && !f.down);
  let best = null; for (const o of foes) for (const tool of me.tools) { const ch = hitChance(F, me, o, tool); if (ch && (!best || ch > best.ch) && (tool !== 'arc' || me.charge >= 10)) best = { o, tool, ch }; }
  if (best) return sim.combatAct(1, { k: 'attack', target: best.o.id, tool: best.tool });
  const o = foes[0], R = reach(F, me, MOVE); let pick = null, bd = Infinity;
  const walk = reach(F, { ...o, id: me.id }, 999).cost;   // (v25.0) as one walks, not as the crow flies: that stuck behind a wall
  for (const [k] of R.cost) { const d = walk.get(k) ?? 1e6 + Math.hypot(k % N - o.cx, Math.floor(k / N) - o.cy); if (d < bd) { bd = d; pick = k; } }
  return pick !== idx(me.cx, me.cy) && sim.combatAct(1, { k: 'move', cx: pick % N, cy: Math.floor(pick / N) }) || sim.combatAct(1, { k: 'end' });
}

test('lesson 3: Harold calls, Henry arms you, you breach the gate, the world holds still, the yard falls, the panel; transit locked in, rank Spark', () => {
  const { sim, P, out } = raidGame(), S = lessonSites();
  put(P, S.henry, 900); run(sim, 27); let st = sim.statusFor(1);
  assert.equal(st.scene?.who, 'harold-radio'); talkThrough(sim);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'load'); assert.match(st.campaign.hint, new RegExp(S.henry.address));
  assert.deepEqual(st.campaign.kit.tools, [], 'nothing to fight with yet');
  put(P, S.henry, 60); run(sim, .3); assert.equal(sim.statusFor(1).scene?.who, 'henry'); talkThrough(sim);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'load-raid'); assert.deepEqual(st.campaign.kit, { tools: ['arc', 'baton'], charge: 100 });
  const R = S.raid; assert.ok(Math.hypot(st.campaign.target.x - R.gate.x, st.campaign.target.y - R.gate.y) < 5, 'the marker is on the gate');
  // at the gate: E breaches it, and the player moves first
  put(P, R.door); run(sim, .1); st = sim.statusFor(1); assert.ok(st.breach, 'E breaches the gate here');
  const cars = W.vehicles.filter(v => !v.dormant).map(v => [v, v.x, v.y]), clock = sim.clock;
  assert.ok(cars.some(([v]) => v.ai && v.speed > 30), 'some traffic is moving as the fight starts');
  sim.interact(1); st = sim.statusFor(1);
  assert.ok(st.combat, 'a fight'); assert.equal(st.combat.grid.length, N * N); assert.equal(last(out, 'fx').k, 'fight');
  st = sim.statusFor(1); untilMine(sim); st = sim.statusFor(1); assert.equal(st.combat.turn, 'P', 'breaching gives the first move'); assert.equal(sim.fight.F.round, 1);
  // play it out (with the opponents a little weaker, so the test is about the flow rather than the dice)
  for (const f of sim.fight.F.fighters) f.hp = f.side === 'foe' ? 1 : 99;
  for (let i = 0; i < 200 && sim.fight; i++) { const C = untilMine(sim); if (!C) break; playTurn(sim); }
  assert.equal(sim.fight, null, 'the fight is over'); assert.ok(sim.campaign.flags.includes('raid-won'));
  assert.ok(Math.abs(sim.clock - clock) < .05, 'the clock held still through the fight (to the tick it ended on)');
  for (const [v, x, y] of cars) assert.ok(Math.hypot(v.x - x, v.y - y) < 1, `vehicle ${v.id} held still`);
  run(sim, 2);
  st = sim.statusFor(1); assert.equal(st.campaign.raid, 'won'); assert.equal(st.raidDown.length, 4);
  assert.ok(Math.hypot(st.campaign.target.x - R.panel.x, st.campaign.target.y - R.panel.y) < 5, 'the marker moves to the hut');
  assert.ok(sim.campaign.kit.charge < 100, 'the charge was spent'); assert.match(last(out, 'toast').text, /QUIET/);
  // the panel
  put(P, R.panel); out.length = 0; sim.interact(1); assert.equal(last(out, 'console').id, 'load');
  const Pz = loadPuzzle(W.worldSeed(), 'load');
  sim.consoleSolve(1, 'load', Pz.start); assert.equal(last(out, 'console-result').ok, false);
  const a = [0, 0, 0, 0, 0, 0]; for (let n = 0; n < 729; n++) { let k = n; for (let i = 0; i < 6; i++) { a[i] = k % 3; k = Math.floor(k / 3); } if (loadCheck(Pz, a)) break; }
  sim.consoleSolve(1, 'load', a.slice()); assert.equal(last(out, 'console-result').ok, true);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'load-done'); assert.equal(st.campaign.rank, 'SPARK');
  assert.deepEqual(st.campaign.locked, ['residential', 'commerce', 'transit']); assert.ok(st.campaign.kit.tools.includes('pulse'));
  sim.campaign.lease.left = .01; run(sim, .1);
  for (const f of FEEDERS) assert.equal(sim.campaign.grid.feeders[f.id], ['residential', 'commerce', 'transit'].includes(f.id) ? 'live' : 'emergency', f.id);
});

test('lesson 3: spotted on the way in, they move first; knocked out, you wake at Henry\'s; from the edge you can slip away', () => {
  const { sim, P, out } = raidGame('load-raid'), S = lessonSites(), R = S.raid;
  sim.campaign.kit.tools.push('arc', 'baton'); sim.campaign.kit.charge = 100;
  // at the gate, outside the fence, they never see you (in every yard, however small: you can always breach)
  put(P, R.door); run(sim, .5); assert.equal(sim.fight, null, 'not spotted at the gate');
  // walk into the yard past the gate: a guard sees you
  put(P, { x: R.cx, y: R.cy }); run(sim, .1);
  let st = sim.statusFor(1); assert.ok(st.combat, 'spotted'); assert.equal(sim.fight.F.first, 'foe');
  assert.equal(sim.combatAct(1, { k: 'end' }) && false, false);
  // knocked out
  sim.fight.F.fighters.find(f => f.side === 'player').hp = 1;
  for (let i = 0; i < 400 && sim.fight; i++) { const C = untilMine(sim); if (!C) break; sim.combatAct(1, { k: 'end' }); }
  run(sim, 2); assert.equal(sim.fight, null);
  assert.ok(Math.hypot(P.x - S.henry.x, P.y - S.henry.y) < 60, 'at Henry\'s door'); assert.match(last(out, 'toast').text, /KNOCKED OUT/);
  assert.equal(sim.campaign.kit.charge, 100, 'Henry tops you up'); assert.ok(!sim.campaign.flags.includes('raid-won'));
  // again; this time from the edge of the grid, slip away
  put(P, R.door); sim.interact(1); assert.ok(sim.fight); untilMine(sim);
  const me = sim.fight.F.fighters.find(f => f.side === 'player'); me.cx = 0;
  assert.equal(sim.combatAct(1, { k: 'flee' }), true); run(sim, 2);
  assert.equal(sim.fight, null); assert.match(last(out, 'toast').text, /slip away/);
  run(sim, 1); assert.equal(sim.fight, null, 'not spotted again straight away');
  // nobody is ever sent an opponent the player can't see
  put(P, R.door); sim.interact(1); untilMine(sim); const C = sim.statusFor(1).combat;
  for (const f of C.fighters) if (f.side === 'foe' && !f.down) assert.equal(C.vis[f.cy * N + f.cx], '1', `${f.id} is in sight`);
  assert.equal(JSON.stringify(C).includes('plot'), false);
});

test('charge refills beside a lit street lamp, not in the dark', () => {
  const { sim, P } = raidGame('load-raid'); sim.campaign.kit.tools.push('arc'); sim.campaign.kit.charge = 20;
  const L = W.lamps.find(l => Math.hypot(l.x - W.SPAWN.x, l.y - W.SPAWN.y) < 8000); assert.ok(L, 'a lamp near the spawn');
  put(P, { x: L.x + 10, y: L.y }); run(sim, 2); assert.ok(sim.campaign.kit.charge >= 60, `charged to ${sim.campaign.kit.charge}`);
  for (const f of FEEDERS) sim.campaign.grid.feeders[f.id] = 'emergency'; sim.campaign.kit.charge = 20; run(sim, 2); assert.equal(sim.campaign.kit.charge, 20, 'no live feeder, no charge');
  const s = campaignSummary(createCampaign(W.worldSeed())); assert.deepEqual(s.kit, { tools: [], charge: 0 }, 'a new campaign carries nothing');
  const old = JSON.parse(JSON.stringify(createCampaign(W.worldSeed()))); delete old.kit; assert.deepEqual(createCampaign(W.worldSeed(), old).kit, { tools: [], charge: 0 }, 'an older save loads with an empty kit');
});
