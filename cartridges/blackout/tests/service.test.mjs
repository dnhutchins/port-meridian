import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission, grantLease, campaignSummary, MISSIONS } from '../campaign.js';
import { lessonSites, resetLessonSites, siteOf, raidSolid } from '../lessons.js';
import { servicePuzzle, serviceCheck, serviceList, routePuzzle, holds, netOf } from '../systems.js';
import { N, CELL, hitChance, reach, MOVE, idx, buildGrid, cellAt } from '#kits/combat';

// v22.16: chapter 3, lesson 3.3, Service. Shannon down the street; the switching centre's forecourt; the server room;
// one firewall rule that copies the traffic to ANNEX and nothing else; the call that ends the chapter.
const SEED = 'harbor-falcon-42';
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
const rights = P => { const o = []; for (let s = 0; s < P.src.length; s++) for (let d = 0; d < P.dst.length; d++) for (let p = 0; p < P.ports.length; p++) for (let k = 0; k <= P.rules.length; k++) o.push([[s, d, p, k], serviceCheck(P, [s, d, p, k])]); return o; };

test('the firewall: on 400 seeds a right rule exists, and each of the five mistakes can be made and is told apart', () => {
  for (let i = 0; i < 400; i++) {
    const P = servicePuzzle('fw-' + i), all = rights(P), ok = all.filter(([, r]) => r.ok);
    assert.ok(ok.length >= 4 && ok.length <= 40, `${i}: ${ok.length} right rules`);
    assert.deepEqual([...new Set(all.filter(([, r]) => !r.ok).map(([, r]) => r.why))].sort(), ['broad', 'low', 'miss', 'narrow', 'open'], String(i));
    // judged by what it does: both collectors copied, and only they
    const [a] = ok[0], { rules, mine, hits } = serviceList(P, a); P.flows.forEach((f, k) => assert.equal(rules[hits[k]] === mine, !!f.want));
    // the collectors' own subnet, ANNEX and its port, above their rule for ANNEX, is always one of them
    assert.ok([0, 1, 2].some(k => serviceCheck(P, [2, 1, 1, k]).ok)); assert.equal(serviceCheck(P, [2, 1, 1, P.rules.length]).why, 'low'); assert.equal(serviceCheck(P, [0, 0, 0, 0]).why, 'open');
    assert.equal(P.flows.filter(f => f.want).length, 2); assert.equal(new Set(P.flows.map(f => `${f.src}|${f.dst}|${f.port}`)).size, 7); assert.ok(P.src.every(r => netOf(r.net, r.p) === r.net), 'every range starts on its own size');
  }
  for (const a of [null, 'x', [], [0, 0, 0], [0, 0, 0, 99], [-1, 0, 0, 0], [0, 0, NaN, 0]]) assert.equal(serviceCheck(servicePuzzle('a'), a), null);
});
test('the firewall carries on from lesson 3.2: its packet is one of the collectors\', and a collector ending .127 or .128 works', () => {
  let edge = 0; for (let i = 0; i < 1500; i++) { const R = routePuzzle('e' + i), h = R.src & 255; if (i > 40 && h !== 127 && h !== 128) continue; if (h === 127 || h === 128) edge++; const P = servicePuzzle('e' + i); assert.ok(P.flows.some(f => f.want && f.src === R.src && f.dst === R.dst)); assert.ok(P.flows.filter(f => f.want).every(f => holds(P.src[2], f.src))); }
  assert.ok(edge > 0);
});

test('the forecourt and the server room: a way in on every seed, Shannon on open ground, the same however it was streamed', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
  for (const seed of [SEED, 'sw-1', 'sw-8', 'sw-13']) {
    W.buildWorld(seed, { render: false }); resetLessonSites();
    const A = lessonSites(), S = A.switchyard, b = W.buildings.find(q => q.id === A.switch.buildingId), z = W.terrainHeight(S.cx, S.cy), ox = Math.round(S.cx - 240), oy = Math.round(S.cy - 240);
    const G = { ox, oy, grid: buildGrid(ox, oy, (x, y) => Math.max(raidSolid(S, x, y), W.solidAt(x, y, 4, 4, z, 2) ? 2 : 0)) }, g = cellAt(G, S.door.x, S.door.y), t = cellAt(G, S.panel.x, S.panel.y);
    const seen = new Set([idx(g.cx, g.cy)]), q = [[g.cx, g.cy]]; while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, k = idx(X, Y); if (X < 0 || Y < 0 || X >= N || Y >= N || G.grid[k] || seen.has(k)) continue; seen.add(k); q.push([X, Y]); } }
    assert.ok([...seen].some(k => Math.hypot(k % N - t.cx, Math.floor(k / N) - t.cy) <= 2), `${seed}: from the gate to the door`);
    assert.ok(S.parts.filter(p => p.kind === 'container').length >= 2, 'full cover'); assert.deepEqual(S.posts.map(p => p.kind).sort(), ['camera', 'drone', 'guard', 'guard', 'guard']);
    const M = S.meet; assert.ok(!W.solidAt(M.x, M.y, 4, 4, W.terrainHeight(M.x, M.y), 2), 'Shannon\'s spot is open'); assert.ok(M.x < S.x || M.x > S.x + S.w || M.y < S.y || M.y > S.y + S.h, 'and outside'); assert.equal(siteOf('switchmeet').meet, M);
    const sx = M.x + Math.cos(M.a) * 22, sy = M.y + Math.sin(M.a) * 22; assert.ok(!W.solidAt(sx, sy, 4, 4, W.terrainHeight(sx, sy), 2) && !raidSolid(S, sx, sy) && (sx < S.x || sx > S.x + S.w || sy < S.y || sy > S.y + S.h), 'and the step in front of it, where Shannon stands');
    // the room: furnished whoever opens the building first, and walked to from the door
    const I = W.interiorFor(b), U = I.utilityCloset; assert.ok(U && U.server, seed); assert.equal(I.kind, 'warehouse');
    const st = 6, vis = new Set(), Q = [[Math.round(I.spawn.x / st), Math.round(I.spawn.y / st)]], free = (x, y) => x > 3 && y > 3 && x < I.L - 3 && y < I.D - 3 && !I.solids.some(s => x + 4 > s.x && x - 4 < s.x + s.w && y + 4 > s.y && y - 4 < s.y + s.h); let way = false;
    while (Q.length && !way) { const [x, y] = Q.pop(); if (Math.hypot(x * st - U.interaction.x, y * st - U.interaction.y) < 8) way = true; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = (x + dx) + ',' + (y + dy); if (!vis.has(k) && free((x + dx) * st, (y + dy) * st)) { vis.add(k); Q.push([x + dx, y + dy]); } } }
    assert.ok(way, `${seed}: from the door to the server`);
    assert.equal(W.buildings.filter(o => o._u && o._u.spawn && W.interiorKindOf(o) === 'warehouse').slice(0, 12).filter(o => W.interiorFor(o).utilityCloset).every(o => o.id === b.id), true, 'no other warehouse has one');
    if (seed !== SEED) continue;
    const was = JSON.stringify([S, I.items.length, U]); W.buildWorld(seed, { render: false }); resetLessonSites(); W.ensureAround([W.SPAWN, { x: 60000, y: -40000 }], 3000);
    const b2 = W.buildings.find(q => q.id === b.id), I2 = W.interiorFor(b2); assert.equal(JSON.stringify([lessonSites().switchyard, I2.items.length, I2.utilityCloset]), was, 'the inside asked for first, the world streamed elsewhere');
  }
});

function game(mission) {
  W.buildWorld(SEED, { render: false }); resetLessonSites();
  const c = createCampaign(W.worldSeed()); completeMission(c, 'dark-city'); grantLease(c, 5000);
  c.locked.push('residential', 'commerce', 'transit', 'industrial', 'civic'); c.lease = null; c.callsign = 'Tesla';
  c.flags.push('raid-won', 'plant-won', 'civic-won', 'farx-won', 'rank-arc', 'link-up', 'addressed', 'carrier-traced'); c.kit.tools.push('arc', 'baton', 'pulse', 'coil'); c.kit.charge = 100;
  c.done.push('exchange', 'far-fight', 'link-up', 'route', 'traced'); c.mission = mission;
  const out = [], sim = createSim({ emit: (to, m) => out.push([to, m]), campaign: c, onCampaign: () => {} });
  return { sim, P: sim.addPlayer({ id: 1, name: 'T' }), out };
}
const put = (P, q, off = 0) => Object.assign(P, { x: q.x + Math.cos(q.a || 0) * off, y: q.y + Math.sin(q.a || 0) * off, inside: null, vehicle: null, vx: 0, vy: 0 });
function talkThrough(sim) { for (let i = 0; i < 40 && sim.statusFor(1).scene; i++) { const n = sim.statusFor(1).scene; if (n.wait) { run(sim, n.wait + .2); continue; } sim.sceneChoose(1, 0); } }
function winFight(sim) {
  for (const f of sim.fight.F.fighters) if (f.side === 'foe') f.hp = 1; else f.hp = 99;
  for (let i = 0; i < 900 && sim.fight; i++) {
    const F = sim.fight.F, C = sim.statusFor(1).combat; if (!C) break; if (!C.mine) { sim.tick(1 / 30); i -= .97; continue; }
    const me = F.fighters.find(f => f.side === 'player'), foes = F.fighters.filter(f => f.side === 'foe' && !f.down && f.kind !== 'camera'); me.charge = 100;
    let best = null; for (const o of foes) for (const tool of me.tools) { const ch = hitChance(F, me, o, tool); if (ch && (!best || ch > best.ch)) best = { o, tool, ch }; }
    if (best) { sim.combatAct(1, { k: 'attack', target: best.o.id, tool: best.tool }); continue; }
    const o = foes[0]; if (!o) { sim.tick(1 / 30); continue; } const R = reach(F, me, MOVE); let pick = null, bd = Infinity; const walk = reach(F, { ...o, id: me.id }, 999).cost;   // (v25.0) as one walks, not as the crow flies: that stuck behind a wall
  for (const [k] of R.cost) { const d = walk.get(k) ?? 1e6 + Math.hypot(k % N - o.cx, Math.floor(k / N) - o.cy); if (d < bd) { bd = d; pick = k; } }
    if (pick === idx(me.cx, me.cy) || !sim.combatAct(1, { k: 'move', cx: pick % N, cy: Math.floor(pick / N) })) sim.combatAct(1, { k: 'end' });
  }
  run(sim, 1.5);
}

test('lesson 3.3: Shannon, the forecourt, the server, a wrong rule and a right one, the call, chapter 4', () => {
  const { sim, P, out } = game('route-done'), S = lessonSites(), Y = S.switchyard;   // (a save from v22.13 waits here)
  let st = sim.statusFor(1); assert.equal(st.campaign.open, false); assert.ok(Math.hypot(st.campaign.target.x - Y.meet.x, st.campaign.target.y - Y.meet.y) < 3, 'the marker on Shannon');
  put(P, Y.meet, 60); run(sim, .5); st = sim.statusFor(1); assert.equal(st.scene?.who, 'shannon'); talkThrough(sim); st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'switch-yard'); assert.ok(Math.hypot(st.campaign.target.x - Y.gate.x, st.campaign.target.y - Y.gate.y) < 3, 'then on the gate');
  put(P, Y.door); run(sim, .3); assert.equal(sim.fight, null, 'not spotted in the gate'); assert.ok(sim.statusFor(1).breach); sim.interact(1); assert.equal(sim.fight?.kind, 'switchyard');
  const cam = sim.fight.F.fighters.find(f => f.kind === 'camera'); assert.ok(cam && !sim.fight.F.order.includes(cam.id), 'the camera takes no turns');
  winFight(sim); st = sim.statusFor(1); assert.equal(sim.fight, null); assert.equal(st.campaign.mission, 'service', 'won with the camera still up'); assert.match(last(out, 'toast').text, /FORECOURT IS QUIET/); assert.equal(st.campaign.target.buildingId, S.switch.buildingId);
  // in, and at the server
  const b = W.buildings.find(q => q.id === S.switch.buildingId), U = W.interiorFor(b).utilityCloset.interaction;
  put(P, W.doorPost(b)); sim.interact(1); assert.equal(P.inside?.id, b.id); assert.match(last(out, 'toast').text, /SWITCHING CENTRE/);
  const Z = servicePuzzle(W.worldSeed()), right = rights(Z).find(([, r]) => r.ok)[0];
  assert.equal(sim.consoleSolve(1, 'service', right), false); assert.match(last(out, 'console-result').text, /Return to the server/, 'not from the door');
  P.ix = U.x; P.iy = U.y; out.length = 0; sim.interact(1); assert.equal(last(out, 'console').id, 'service');
  for (const [a, re] of [[[0, 0, 0, 0], /OPENED/], [[2, 1, 1, 5], /NEVER FIRES/], [[2, 2, 1, 0], /NO MATCH/], [null, /NO RULE/]]) { assert.equal(sim.consoleSolve(1, 'service', a), false); assert.match(last(out, 'console-result').text, re); }
  assert.equal(sim.consoleSolve(1, 'service', right), true); st = sim.statusFor(1); assert.equal(st.campaign.mission, 'service-done'); assert.ok(sim.campaign.flags.includes('tapped')); assert.match(last(out, 'toast').text, /COPYING/);
  sim.interact(1); assert.match(last(out, 'toast').text, /still running/);
  run(sim, 8); assert.ok(!sim.statusFor(1).scene, 'no call indoors'); put(P, W.doorPost(b), 30); run(sim, 7); st = sim.statusFor(1);
  assert.equal(st.scene?.who, 'shannon-radio'); talkThrough(sim); st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'tapped'); assert.equal(st.campaign.chapter, 4); assert.ok(!st.campaign.open, '(v22.18) chapter 4 begins'); assert.match(last(out, 'toast').text, /CHAPTER 3 COMPLETE/);
  // the hidden plot stays in the sim
  assert.equal(sim.campaign.plot.found, false); const sum = JSON.stringify([campaignSummary(sim.campaign), st]); for (const w of ['plot', 'meridian-research-annex', 'divertedMw']) assert.equal(sum.includes(w), false, w);
});
test('lesson 3.3: beaten on the forecourt you wake beside Shannon, and the street is closed to traffic', () => {
  const { sim, P, out } = game('switch-yard'), Y = lessonSites().switchyard; put(P, Y.door); run(sim, .2); sim.interact(1); assert.ok(sim.fight);
  sim.fight.F.fighters.find(f => f.side === 'player').hp = 1; for (let i = 0; i < 30 * 200 && sim.fight; i++) { if (sim.statusFor(1).combat?.mine) sim.combatAct(1, { k: 'end' }); sim.tick(1 / 30); }
  assert.equal(sim.fight, null); assert.match(last(out, 'toast').text, /beside Shannon/); assert.ok(Math.hypot(P.x - Y.meet.x, P.y - Y.meet.y) < 40); assert.equal(sim.campaign.mission, 'switch-yard'); assert.ok(Y.street);
  assert.equal(MISSIONS['switch-yard'].fight, 'switchyard');
});
