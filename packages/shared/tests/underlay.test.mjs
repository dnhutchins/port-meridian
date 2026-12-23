import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { Pl } from './story.mjs';
import { createSim } from '../src/blackout.js';
import { createCampaign, completeMission, grantLease, campaignSummary } from '../src/campaign.js';
import { hitChance, shieldOn, wardedBy, foePlan, fightView, coverAgainst, reach, createFight, act, current, playerOf, buildGrid, cellAt, idx, N, DROP } from '../src/combat.js';
import { dotted, addressPuzzle } from '../src/systems.js';
import { underlay, underFloor, underClear, stepUnder, tickUnder, underAt, goUnder, watcherAt, watcherSees, handshakePuzzle, handshakeCheck, keyPuzzle, keyCheck, scramble, edgeSite, matSite, rootPuzzle, rootCheck, mayChange, HOST_ANNEX, TOP, HAND_PORTS, SEQ_RIGHT, ACK_RIGHT, TRACE, UNDER_R } from '../src/underlay.js';

// v22.18: chapter 4, lesson 4.1, Handshake, and the space it is played in (docs/DECK-DESIGN.md).
const SEED = 'harbor-falcon-42';
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };

test('handshake: on 400 seeds one machine is a way through, and every kind of wrong one is there and told apart', () => {
  for (let i = 0; i < 400; i++) {
    const seed = 'hs-' + i, P = handshakePuzzle(seed), A = addressPuzzle(seed), ok = [], why = new Set();
    for (let m = 0; m < 6; m++) for (let p = 0; p < HAND_PORTS.length; p++) for (let s = 0; s < 4; s++) for (let a = 0; a < 4; a++) { const r = handshakeCheck(P, [m, p, s, a]); if (r.ok) ok.push([m, p, s, a]); else why.add(r.why); }
    assert.deepEqual(ok, [[P.right, P.port, SEQ_RIGHT, ACK_RIGHT]], seed); assert.deepEqual([...why].sort(), ['ack', 'city', 'none', 'rst', 'seq'], seed);
    assert.equal(P.hosts.filter(h => h.both).length, 3, 'talking to them is not enough'); assert.equal(new Set(P.hosts.map(h => h.addr)).size, 6);
    const range = new Set(Array.from({ length: 30 }, (_, k) => dotted(A, A.reserved.start + 1 + k))); assert.ok(P.hosts.every(h => range.has(h.addr)), 'in the city\'s old range of lesson 3.1');
    for (const h of P.hosts) assert.equal(h.peers.some(p => p.startsWith('172.')), h.both);
  }
  for (const a of [null, 'x', [], [0, 0, 0], [9, 0, 0, 0], [0, 9, 0, 0], [0, 0, 4, 0], [0, 0, 0, NaN]]) assert.equal(handshakeCheck(handshakePuzzle('a'), a), null);
});

// walk to a place by the straight line, as a player would; true if it got there
function walk(B, x, y, dt = 1 / 30, secs = 40) {
  const P = { under: B };
  for (let t = 0; t < secs; t += dt) { if (Math.hypot(x - B.x, y - B.y) < 7) return true; stepUnder(P, { f: 1, s: 0, h: Math.atan2(y - B.y, x - B.x), run: true, turn: true }, dt); }
  return false;
}
test('the space: on 60 seeds every place is walked to over its bundles, and nothing on the way lets you fall or sticks', () => {
  for (let i = 0; i < 60; i++) {
    const seed = 'sp-' + i, B = goUnder(seed, { through: true }), U = B.U, by = Object.fromEntries(U.mats.map(m => [m.id, m]));
    assert.deepEqual(underlay(seed, { through: true }), U, 'the same every time');
    for (const a of U.mats) for (const b of U.mats) assert.ok(a === b || Math.abs(a.x - b.x) > (a.w + b.w) / 2 || Math.abs(a.y - b.y) > (a.h + b.h) / 2, `${seed}: ${a.id} over ${b.id}`);
    for (const id of ['harold', 'farcell', 'old-a', 'old-b', 'edge']) {
      const L = U.links.find(l => l.b === id), from = by[L.a]; B.x = from.x; B.y = from.y; B.vx = B.vy = 0;
      assert.ok(walk(B, L.ax, L.ay), `${seed}: to the bundle for ${id}`); assert.ok(walk(B, L.bx, L.by), `${seed}: over it`); assert.equal(B.on, id);
    }
    for (const s of U.stacks) { if (s.block) continue; const m = by[s.mat], y = s.y + (s.y >= m.y ? -1 : 1) * (s.d / 2 + 12); assert.ok(underFloor(U, s.x, y).d < .01, s.name); assert.equal(underAt({ U, x: s.x, y }), s, `${seed}: E at ${s.name}`); }
    assert.equal(underAt({ U, x: U.up.x, y: U.up.y }), 'up'); assert.notEqual(underAt({ U, ...U.spawn }), 'up', 'you don\'t come up by pressing E twice');
  }
});
test('the space: random walking at 20, 60 and 144 steps a second never leaves the floor or enters a stack', () => {
  for (const hz of [20, 60, 144]) for (let i = 0; i < 8; i++) {
    const B = goUnder('rw-' + i), P = { under: B }; let s = 77 + i * 31 + hz; const r = () => (s = Math.imul(s, 1103515245) + 12345 & 0x7fffffff) / 0x7fffffff;
    for (let k = 0, h = 0; k < hz * 60; k++) {
      if (k % hz === 0) h = r() * 6.283; stepUnder(P, { f: 1, s: r() < .3 ? 1 : 0, h, run: true, turn: r() < .5 }, 1 / hz);
      assert.ok(underFloor(B.U, B.x, B.y).d < .01 && Number.isFinite(B.z)); for (const q of B.U.stacks) assert.ok(Math.abs(B.x - q.x) > q.w / 2 + UNDER_R - 1 || Math.abs(B.y - q.y) > q.d / 2 + UNDER_R - 1, 'in a stack');
    }
    assert.ok(!['edge'].includes(B.on), 'the red bundle is shut before the handshake');
  }
});
test('the watchers: they follow the clock alone, a machine hides you, and the trace fills, falls and waits for a panel', () => {
  const B = goUnder(SEED), U = B.U, w = U.watchers[0]; let hid = 0, saw = 0;
  for (let t = 0; t < 30; t += .1) { const a = watcherAt(w, t), b = watcherAt(w, t); assert.deepEqual(a, b); assert.ok(underFloor(U, a.x, a.y).d < .01 && a.x >= w.x0 - .01 && a.x <= w.x1 + .01); const c = underClear(U, a.x, a.y); assert.ok(Math.hypot(c.x - a.x, c.y - a.y) < .01, 'its lane is clear'); const n = watcherAt(w, t + .1); assert.ok(Math.hypot(n.x - a.x, n.y - a.y) < 6, 'no jumps'); }
  for (const s of U.stacks.filter(s => s.host !== undefined && s.mat === w.mat)) for (let t = 0; t < 12; t += .1) { const y = s.y + Math.sign(s.y - w.y0) * (s.d / 2 + 7); if (watcherSees(U, w, t, s.x, y)) saw++; else hid++; }
  assert.ok(hid > saw * 5, `behind a machine you are mostly hidden: ${hid} to ${saw}`);
  // in the open on its lane it always finds you
  B.x = (w.x0 + w.x1) / 2; B.y = w.y0; let t = 0; while (!tickUnder(B, 1 / 30) && t < 60) t += 1 / 30; assert.ok(t < 60, 'thrown out'); assert.ok(t > 100 / TRACE.rate - .1);
  B.trace = 60; B.calm = 0; B.x = U.spawn.x; B.y = U.spawn.y; for (let i = 0; i < 30 * 5; i++) tickUnder(B, 1 / 30); assert.ok(Math.abs(B.trace - (60 - TRACE.fall * 4)) < 1, String(B.trace));
  const was = [B.t, B.trace]; B.busy = true; for (let i = 0; i < 90; i++) tickUnder(B, 1 / 30); assert.deepEqual([B.t, B.trace], was, 'a panel holds it'); stepUnder({ under: B }, { f: 1, s: 0, h: 0 }, 1 / 30); assert.equal(B.busy, false);
});

function game(mission) {
  W.buildWorld(SEED, { render: false });
  const c = createCampaign(W.worldSeed()); completeMission(c, 'dark-city'); grantLease(c, 5000); c.locked.push('residential', 'commerce', 'transit', 'industrial', 'civic'); c.lease = null; c.callsign = 'Tesla';
  c.flags.push('link-up', 'tapped'); c.done.push('exchange', 'far-splice', 'link-up', 'route', 'service', 'service-done'); c.mission = mission;
  const out = [], sim = createSim({ emit: (to, m) => out.push([to, m]), campaign: c, onCampaign: () => {} });
  return { sim, P: sim.addPlayer({ id: 1, name: 'T' }), out };
}
function talk(sim) { for (let i = 0; i < 40 && sim.statusFor(1).scene; i++) sim.sceneChoose(1, 0); }
test('lesson 4.1 through the sim: Hartley, the deck, under, traced, a wrong machine, the right one, up, the call', () => {
  const { sim, P, out } = game('tapped');   // (an old save that finished chapter 3 stands exactly here)
  let st = sim.statusFor(1); assert.equal(st.campaign.chapter, 4); assert.ok(!st.campaign.open); const T = st.campaign.target; assert.ok(T);
  const b = Pl.exchangeSite(), I = W.interiorFor(b), rack = () => { P.inside = { id: b.id, I }; P.ix = I.utilityCloset.interaction.x; P.iy = I.utilityCloset.interaction.y; };
  rack(); sim.interact(1); assert.equal(P.under, undefined, 'no deck, no going under'); P.inside = null;
  Object.assign(P, { x: T.x, y: T.y }); run(sim, 1); assert.equal(sim.statusFor(1).scene.who, 'hartley'); talk(sim); assert.equal(sim.campaign.mission, 'under'); assert.ok(sim.campaign.equipment.includes('deck'));
  rack(); sim.interact(1); assert.ok(P.under); assert.equal(sim.statusFor(1).scene.who, 'hartley-radio'); const clock = JSON.stringify(sim.campaign.grid); talk(sim);
  // the world stands still, and the tow and the clock don't reach down here
  sim.callTow(1); sim.skipHour(1); run(sim, 3); assert.ok(P.under && P.inside); assert.equal(JSON.stringify(sim.campaign.grid), clock);
  const Z = handshakePuzzle(W.worldSeed()), right = [Z.right, Z.port, SEQ_RIGHT, ACK_RIGHT], at = h => { const s = P.under.U.stacks.find(q => q.host === h), m = P.under.U.mats.find(q => q.id === s.mat); P.under.x = s.x; P.under.y = s.y + Math.sign(s.y - m.y) * (s.d / 2 + 8); P.under.trace = 0; };
  assert.equal(sim.consoleSolve(1, 'handshake', right), false); assert.match(last(out, 'console-result').text, /CONNECTION LOST/, 'not from the exchange');
  const no = Z.hosts.findIndex(h => !h.both), p = Z.hosts[no].ports.indexOf('ack'); at(no); sim.interact(1); assert.equal(last(out, 'console').key, no); assert.equal(P.under.busy, true);
  assert.equal(sim.consoleSolve(1, 'handshake', right), false, 'the right answer at the wrong machine'); P.under.trace = 0;
  assert.equal(sim.consoleSolve(1, 'handshake', [no, p, 1, 3]), false); assert.match(last(out, 'console-result').text, /NOWHERE TO GO/); assert.equal(P.under.trace, TRACE.wrong);
  P.under.trace = 90; assert.equal(sim.consoleSolve(1, 'handshake', [no, p, 0, 0]), false); assert.equal(P.under, null, 'thrown out'); assert.ok(P.inside, 'beside the rack'); assert.match(last(out, 'toast').text, /TRACED/); assert.equal(sim.campaign.mission, 'under', 'nothing is lost');
  sim.interact(1); assert.ok(P.under && !sim.statusFor(1).scene, 'the second time nobody talks'); assert.equal(P.under.U.links.find(l => l.b === 'edge').open, false);
  at(Z.right); sim.interact(1); assert.equal(sim.consoleSolve(1, 'handshake', right), true); assert.equal(sim.campaign.mission, 'handshake-done'); assert.ok(sim.campaign.flags.includes('handshaken')); assert.equal(P.under.U.links.find(l => l.b === 'edge').open, true, 'the red bundle is lit');
  P.under.x = P.under.U.up.x; P.under.y = P.under.U.up.y; sim.interact(1); assert.equal(P.under, null); const d = W.doorPost(b); P.inside = null; Object.assign(P, { x: d.x + Math.cos(d.a) * 30, y: d.y + Math.sin(d.a) * 30, vx: 0, vy: 0 }); run(sim, 8);
  assert.equal(sim.statusFor(1).scene.who, 'hartley-radio'); talk(sim); st = sim.statusFor(1); assert.equal(st.campaign.mission, 'key'); assert.ok(!st.campaign.open);
  rack(); sim.interact(1); assert.ok(P.under, 'you can go back any time'); assert.equal(P.under.U.links.find(l => l.b === 'edge').open, true);
  assert.equal(sim.campaign.plot.found, false); const sum = JSON.stringify([campaignSummary(sim.campaign), sim.statusFor(1)]); for (const w of ['plot', 'meridian-research-annex', 'divertedMw']) assert.equal(sum.includes(w), false, w);
});

test('key: on 400 seeds two logins share a scramble, one word opens both, and only one of them still works', () => {
  for (let i = 0; i < 400; i++) {
    const P = keyPuzzle('ky-' + i), ok = [], why = new Set(); for (let n = 0; n < P.rows.length; n++) for (let w = 0; w < P.words.length; w++) { const r = keyCheck(P, [n, w]); if (r.ok) ok.push([n, w]); else why.add(r.why); }
    assert.deepEqual(ok, [P.right]); assert.deepEqual([...why].sort(), ['closed', 'word']); assert.equal(P.rows[P.twin].hash, P.rows[P.right[0]].hash); assert.equal(P.rows[P.twin].open, false);
    assert.equal(new Set(P.rows.map(r => r.hash)).size, P.rows.length - 1, 'and no other two are alike'); assert.equal(new Set(P.words.map(w => scramble(w))).size, P.words.length); assert.equal(P.rows.filter(r => r.salt).length, 2);
  }
  assert.notEqual(scramble('winter', 'abcd'), scramble('winter', 'abce'), 'a salt hides that two are the same'); for (const a of [null, 'x', [], [0], [0, 99], [99, 0], [0, NaN]]) assert.equal(keyCheck(keyPuzzle('a'), a), null);
});
test('the gate\'s ground: on 60 seeds its squares fit the mat, its posts stand free, and you can walk to every one of them', () => {
  for (let i = 0; i < 60; i++) {
    const U = underlay('gt-' + i, { through: true }), E = edgeSite(U), g = { ox: E.ox, oy: E.oy }, grid = buildGrid(E.ox, E.oy, E.solid), open = grid.filter(v => v !== DROP).length; assert.equal(open, 20 * 16);
    const c = cellAt(g, E.gate.x, E.gate.y); assert.equal(grid[idx(c.cx, c.cy)], 0); const F = { grid, fighters: [{ id: 'P', side: 'player', kind: 'player', cx: c.cx, cy: c.cy }] }, R = reach(F, F.fighters[0], 200);
    for (const q of E.posts) { const p = cellAt(g, q.x, q.y); assert.ok(R.cost.has(idx(p.cx, p.cy)), `${i}: ${q.id}`); } for (const k of R.cost.keys()) assert.notEqual(grid[k], DROP);
    assert.ok(grid.includes(1) && grid.includes(2)); assert.ok(underFloor(U, E.back.x, E.back.y).d < .01 && Math.hypot(E.back.x - E.gate.x, E.back.y - E.gate.y) > 34, 'slipping away puts you off the mat');
  }
});
test('a drop holds a walker and not a shot or a watcher; a filter covers its friends until it is down', () => {
  const grid = new Array(N * N).fill(0); for (let y = 0; y < N; y++) for (const x of [10, 11]) grid[idx(x, y)] = DROP;
  const F = createFight({ seed: 'd', ox: 0, oy: 0, grid, first: 'player', fighters: [{ id: 'P', side: 'player', kind: 'player', cx: 8, cy: 10, charge: 100, tools: ['arc'], hp: 9 }, { id: 'w', side: 'foe', kind: 'watcher', cx: 14, cy: 10 }, { id: 'f', side: 'foe', kind: 'filter', cx: 15, cy: 12 }] }), P = playerOf(F), w = F.fighters[1], f = F.fighters[2];
  assert.equal(P.hp, 9); assert.ok([...reach(F, P, 60).cost.keys()].every(k => k % N < 10)); assert.ok([...reach(F, w, 12).cost.keys()].some(k => k % N < 10)); assert.equal(coverAgainst(F, { ...P, cx: 9 }, 14, 10), 0);
  const a = hitChance(F, P, w, 'arc'); assert.ok(a > 0); assert.equal(shieldOn(F, w), 25); assert.equal(shieldOn(F, f), 0); f.down = true; assert.equal(hitChance(F, P, w, 'arc'), a + 25); f.down = false;
  w.down = true; assert.ok(!F.result); while (current(F)?.side === 'foe') act(F, current(F).id, { k: 'end' }); act(F, 'P', { k: 'end' }); assert.equal(F.result, 'won', 'a filter alone doesn\'t hold the gate');
});
test('lesson 4.2 through the sim: the call, the file at the right machine, seen at the gate, slipping away, traced, won, the last call', () => {
  const { sim, P, out } = game('key'); sim.campaign.flags.push('handshaken', 'been-under'); sim.campaign.equipment.push('deck'); sim.campaign.kit.charge = 40; P.cash = 500;   // (a 22.18 save stands exactly here)
  const b = Pl.exchangeSite(), I = W.interiorFor(b), d = W.doorPost(b), out2 = () => { P.inside = null; Object.assign(P, { x: d.x + Math.cos(d.a) * 30, y: d.y + Math.sin(d.a) * 30, vx: 0, vy: 0 }); }, rack = () => { P.inside = { id: b.id, I }; P.ix = I.utilityCloset.interaction.x; P.iy = I.utilityCloset.interaction.y; sim.interact(1); assert.ok(P.under); };
  out2(); run(sim, 14); assert.equal(sim.statusFor(1).scene?.who, 'hartley-radio'); talk(sim); assert.equal(sim.campaign.mission, 'crack'); assert.ok(sim.statusFor(1).campaign.target);
  const Z = handshakePuzzle(W.worldSeed()), K = keyPuzzle(W.worldSeed()), at = h => { const s = P.under.U.stacks.find(q => q.host === h), m = P.under.U.mats.find(q => q.id === s.mat); P.under.x = s.x; P.under.y = s.y + Math.sign(s.y - m.y) * (s.d / 2 + 8); P.under.trace = 0; };
  rack(); at((Z.right + 1) % 6); out.length = 0; sim.interact(1); assert.ok(!last(out, 'console')); assert.match(last(out, 'toast').text, /No login file/); assert.equal(sim.consoleSolve(1, 'key', K.right), false);
  at(Z.right); sim.interact(1); assert.equal(last(out, 'console').id, 'key'); assert.equal(sim.consoleSolve(1, 'key', [K.twin, K.right[1]]), false); assert.match(last(out, 'console-result').text, /CLOSED/); assert.equal(sim.consoleSolve(1, 'key', K.right), true); assert.equal(sim.campaign.mission, 'gate-fight');
  const L = P.under.U.links.find(q => q.b === 'edge'), step = (x, y) => { Object.assign(P.under, { x, y, on: 'edge', trace: 50, busy: false }); }, ux = (L.bx - L.ax) / L.len, uy = (L.by - L.ay) / L.len;
  // far along the bundle nothing happens; at its end you may strike first; on the mat they see you
  step(L.bx - ux * 70, L.by - uy * 70); P.under.on = L.id; run(sim, .2); assert.ok(!sim.fight && !sim.statusFor(1).breach); assert.equal(sim.statusFor(1).under.guards, 'edge');
  step(L.bx + 40, L.by); run(sim, .1); assert.ok(sim.fight, 'seen'); let st = sim.statusFor(1); assert.equal(st.combat.under, true); assert.equal(sim.fight.F.fighters[0].hp, 7, 'half traced, half as strong'); assert.equal(st.combat.fighters.find(f => f.side === 'player').tools.length, 4);
  // slip away from where the bundle comes in
  const me = playerOf(sim.fight.F), ex = sim.fight.F.exits[0]; me.cx = ex % N; me.cy = Math.floor(ex / N); for (let i = 0; i < 900 && !sim.statusFor(1).combat.mine; i++) { me.hp = 9; sim.tick(1 / 30); } assert.equal(sim.statusFor(1).combat.opts.flee, true); sim.combatAct(1, { k: 'flee' }); run(sim, 2); assert.ok(!sim.fight && P.under); run(sim, 1); assert.ok(!sim.fight, 'and they leave you alone there');
  // lost: thrown out, nothing taken
  step(L.bx, L.by); assert.equal(sim.statusFor(1).breach, true); sim.interact(1); assert.ok(sim.fight); playerOf(sim.fight.F).hp = 1; for (let i = 0; i < 30 * 200 && sim.fight; i++) { if (sim.statusFor(1).combat?.mine) sim.combatAct(1, { k: 'end' }); sim.tick(1 / 30); }
  assert.equal(P.under, null); assert.ok(P.inside); assert.equal(P.cash, 500); assert.equal(sim.campaign.kit.charge, 40, 'the deck\'s charge is its own'); assert.equal(sim.campaign.mission, 'gate-fight');
  // won
  rack(); step(L.bx, L.by); sim.interact(1); for (const f of sim.fight.F.fighters) if (f.side === 'foe') f.hp = 0, f.down = f.id !== 'w1'; const w = sim.fight.F.fighters.find(f => f.id === 'w1'), p = playerOf(sim.fight.F); w.hp = 1; w.cx = p.cx + 1; w.cy = p.cy;
  for (let i = 0; i < 3000 && sim.fight; i++) { p.hp = 9; w.cx = p.cx + 1; w.cy = p.cy; if (sim.statusFor(1).combat?.mine) sim.combatAct(1, { k: 'attack', target: 'w1', tool: 'baton' }); sim.tick(1 / 30); }
  assert.equal(sim.campaign.mission, 'gate-open'); assert.ok(P.under && sim.campaign.flags.includes('edge-won')); run(sim, 1); assert.ok(!sim.fight, 'and it stays quiet'); assert.equal(sim.campaign.kit.charge, 40);
  P.under.x = P.under.U.up.x; P.under.y = P.under.U.up.y; sim.interact(1); out2(); run(sim, 8); assert.equal(sim.statusFor(1).scene?.who, 'hartley-radio'); talk(sim); st = sim.statusFor(1); assert.equal(st.campaign.mission, 'root'); assert.ok(!st.campaign.open);
  assert.equal(sim.campaign.plot.found, false); const sum = JSON.stringify([campaignSummary(sim.campaign), st]); for (const w of ['plot', 'meridian-research-annex', 'divertedMw']) assert.equal(sum.includes(w), false, w);
});

test('root: on 400 seeds one chain of three jobs leads from your login to the top, no shorter one does, and each step has a wrong turn', () => {
  for (let i = 0; i < 400; i++) {
    const P = rootPuzzle('rt-' + i), K = keyPuzzle('rt-' + i), n = P.jobs.length, ok = []; assert.equal(P.you, K.rows[K.right[0]].name, 'the login of lesson 4.2');
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) for (let c = 0; c < n; c++) if (rootCheck(P, [a, b, c]).ok) ok.push([a, b, c]);
    assert.deepEqual(ok, [P.right]); assert.equal(new Set(P.jobs.map(j => j.name)).size, n); assert.equal(new Set(P.jobs.map(j => j.file)).size, n);
    let who = P.you; for (const [k, j] of P.right.entries()) { const may = P.jobs.map((_, q) => q).filter(q => mayChange(P, who, q)); assert.ok(may.length >= 2, 'a wrong turn'); assert.ok(k === 2 || may.every(q => P.jobs[q].as !== TOP), 'no shortcut'); who = P.jobs[j].as; } assert.equal(who, TOP);
    const no = P.jobs.findIndex(j => j.by === TOP); assert.deepEqual([rootCheck(P, [no, 0, 0]).why, rootCheck(P, [no, 0, 0]).step, rootCheck(P, [no, 0, 0]).who], ['may', 1, P.you]);
    const any = P.jobs.findIndex(j => j.by === 'anyone'); assert.equal(rootCheck(P, [any, any, any]).why, 'low');
  }
  for (const a of [null, 'x', [], [0, 0], [0, 0, 99], [0, 0, NaN], [0, 0, 0, 0]]) assert.equal(rootCheck(rootPuzzle('a'), a), null);
});
test('ANNEX under: on 60 seeds the way there is shut until the gate is open, then walked; its ground fits, and nothing before it moved', () => {
  for (let i = 0; i < 60; i++) {
    const seed = 'an-' + i, shut = underlay(seed, { through: true }), U = underlay(seed, { through: true, past: true }), L = U.links.find(l => l.b === 'annex'), m = U.mats.find(q => q.id === 'annex'); assert.equal(shut.links.find(l => l.b === 'annex').open, false); assert.equal(L.open, true);
    for (const q of U.mats) assert.ok(q === m || Math.abs(q.x - m.x) > (q.w + m.w) / 2 || Math.abs(q.y - m.y) > (q.h + m.h) / 2);
    const B = goUnder(seed, { through: true, past: true }), gate = B.U.stacks.find(s => s.name === 'THE GATE'), e = B.U.mats.find(q => q.id === 'edge'), side = Math.sign(L.ay - e.y); B.x = e.x + 75; B.y = e.y + side * 45; assert.ok(underClear(B.U, B.x, B.y).x === B.x);
    assert.ok(walk(B, gate.x - 20, L.ay) && walk(B, L.ax, L.ay) && walk(B, L.bx, L.by), `${seed}: past the gate`); assert.equal(B.on, 'annex');
    const S = matSite(U, 'annex'), g = { ox: S.ox, oy: S.oy }, grid = buildGrid(S.ox, S.oy, S.solid); assert.equal(grid.filter(v => v !== DROP).length, 22 * 16); assert.deepEqual(S.posts.map(q => q.kind).sort(), ['warden', 'watcher', 'watcher']); assert.equal(edgeSite(U).posts.length, 3);
    const c = cellAt(g, S.gate.x, S.gate.y); assert.equal(grid[idx(c.cx, c.cy)], 0); const R = reach({ grid, fighters: [{ id: 'P', side: 'player', kind: 'player', cx: c.cx, cy: c.cy }] }, { id: 'P', side: 'player', kind: 'player', cx: c.cx, cy: c.cy }, 200);
    for (const q of S.posts) { const p = cellAt(g, q.x, q.y); assert.ok(R.cost.has(idx(p.cx, p.cy)), `${seed}: ${q.id}`); }
    const A = U.stacks.find(s => s.host === HOST_ANNEX); assert.equal(underAt({ U, x: A.x - A.w / 2 - 8, y: A.y }), A); assert.ok(underFloor(U, S.back.x, S.back.y).d < .01 && Math.hypot(S.back.x - S.gate.x, S.back.y - S.gate.y) > 34);
  }
});
test('the warden keeps its post and takes half while a watcher sees; blind them and it comes', () => {
  const grid = new Array(N * N).fill(0), F = createFight({ seed: 'w', ox: 0, oy: 0, grid, first: 'player', fighters: [{ id: 'P', side: 'player', kind: 'player', cx: 4, cy: 10, charge: 100, tools: ['arc', 'pulse'] }, { id: 'k', side: 'foe', kind: 'warden', cx: 15, cy: 10 }, { id: 'w', side: 'foe', kind: 'watcher', cx: 15, cy: 14 }] });
  const P = playerOf(F), k = F.fighters.find(f => f.id === 'k'), w = F.fighters.find(f => f.id === 'w'), turn = id => { for (let i = 0; i < 20 && current(F).id !== id; i++) act(F, current(F).id, { k: 'end' }); };
  assert.equal(wardedBy(F, k), true); assert.equal(wardedBy(F, w), false); assert.equal(fightView(F).fighters.find(f => f.id === 'k').ward, 1); F.known = { cx: 4, cy: 10 }; turn('k'); assert.equal(foePlan(F).k, 'end', 'it waits');
  turn('P'); P.cx = 9; let hp = k.hp; for (let i = 0; i < 40 && k.hp === hp; i++) { turn('P'); P.charge = 100; P.hp = 14; act(F, 'P', { k: 'attack', target: 'k', tool: 'arc' }); } assert.equal(hp - k.hp, 2, 'half of 4 or 5');
  w.down = true; assert.equal(wardedBy(F, k), false); assert.equal(fightView(F).fighters.find(f => f.id === 'k').ward, undefined); P.cx = 4; F.known = { cx: 4, cy: 10 }; turn('k'); assert.equal(foePlan(F).k, 'move', 'now it comes');
  hp = k.hp = 8; P.cx = 9; for (let i = 0; i < 40 && k.hp === hp; i++) { turn('P'); P.charge = 100; P.hp = 14; act(F, 'P', { k: 'attack', target: 'k', tool: 'arc' }); } assert.ok(hp - k.hp >= 4);
});
test('lesson 4.3 through the sim: the call, the last route, the warden, a wrong chain, the right one, ANNEX on the map, and its fence', () => {
  const { sim, P, out } = game('root'); sim.campaign.flags.push('handshaken', 'been-under', 'edge-won', 'gate-open'); sim.campaign.equipment.push('deck');   // (a 22.19 save stands exactly here)
  const b = Pl.exchangeSite(), I = W.interiorFor(b), d = W.doorPost(b), out2 = () => { P.inside = null; Object.assign(P, { x: d.x + Math.cos(d.a) * 30, y: d.y + Math.sin(d.a) * 30, vx: 0, vy: 0 }); }, rack = () => { P.inside = { id: b.id, I }; P.ix = I.utilityCloset.interaction.x; P.iy = I.utilityCloset.interaction.y; if (!P.under) sim.interact(1); assert.ok(P.under); };
  const hidden = () => { const j = JSON.stringify([campaignSummary(sim.campaign), sim.statusFor(1)]); for (const w of ['plot', 'meridian-research-annex', 'divertedMw']) assert.equal(j.includes(w), false, w); return j; };
  out2(); run(sim, 14); assert.equal(sim.statusFor(1).scene?.who, 'shannon-radio'); talk(sim); assert.equal(sim.campaign.mission, 'warden'); assert.equal(sim.statusFor(1).campaign.annex, undefined, 'its place is not told before it is found'); hidden();
  rack(); const L = P.under.U.links.find(q => q.b === 'annex'), step = (x, y) => Object.assign(P.under, { x, y, on: 'annex', trace: 0, busy: false }); assert.equal(L.open, true); assert.equal(sim.statusFor(1).under.guards, 'annex');
  const Z = rootPuzzle(W.worldSeed()), A = P.under.U.stacks.find(s => s.host === HOST_ANNEX); step(L.bx, L.by); assert.equal(sim.statusFor(1).breach, true); sim.interact(1); assert.ok(sim.fight); assert.equal(P.under.on, 'annex');
  for (const f of sim.fight.F.fighters) if (f.side === 'foe') f.down = f.id !== 'k1'; const k = sim.fight.F.fighters.find(f => f.id === 'k1'), p = playerOf(sim.fight.F);
  for (let i = 0; i < 3000 && sim.fight; i++) { p.hp = 9; k.hp = Math.min(k.hp, 1); k.cx = p.cx + 1; k.cy = p.cy; if (sim.statusFor(1).combat?.mine) sim.combatAct(1, { k: 'attack', target: 'k1', tool: 'baton' }); sim.tick(1 / 30); }
  assert.equal(sim.campaign.mission, 'climb'); assert.ok(P.under && sim.campaign.flags.includes('warden-won')); assert.equal(sim.statusFor(1).under.guards, null);
  assert.equal(sim.consoleSolve(1, 'root', Z.right), false, 'not from where the bundle comes in'); step(A.x - A.w / 2 - 8, A.y); assert.equal(sim.statusFor(1).under.open, true); sim.interact(1); assert.equal(last(out, 'console').id, 'root');
  assert.equal(sim.consoleSolve(1, 'root', [Z.right[1], Z.right[0], Z.right[2]]), false); assert.match(last(out, 'console-result').text, /DENIED AT STEP 1/); assert.equal(P.under.trace, TRACE.wrong); assert.equal(sim.campaign.plot.found, false); hidden();
  assert.equal(sim.consoleSolve(1, 'root', Z.right), true); assert.equal(sim.campaign.mission, 'found'); assert.equal(sim.campaign.plot.found, true, 'found, for the first time'); const site = Pl.annexSite(); hidden();
  let st = sim.statusFor(1); assert.deepEqual(st.campaign.annex, { x: Math.round(site.gate.x), y: Math.round(site.gate.y) }); assert.match(st.campaign.brief, /\d\.\d km [a-z-]+ of the city, in [A-Z]/);
  P.under.x = P.under.U.up.x; P.under.y = P.under.U.up.y; sim.interact(1); out2(); run(sim, 8); assert.equal(sim.statusFor(1).scene?.who, 'shannon-radio'); talk(sim); st = sim.statusFor(1); assert.equal(st.campaign.mission, 'out-there'); assert.equal(st.campaign.open, true); assert.equal(st.campaign.target.x, st.campaign.annex.x);
  // a save keeps it, and a new game doesn't know it
  assert.equal(createCampaign(W.worldSeed(), JSON.parse(JSON.stringify(sim.campaign))).plot.found, true); assert.equal(createCampaign(W.worldSeed()).plot.found, false);
  // there in person: a call at the fence, once; a door that doesn't open
  W.ensureAround([{ x: site.gate.x, y: site.gate.y }], 2500); Object.assign(P, { x: site.gate.x, y: site.gate.y, z: undefined }); run(sim, 1); assert.equal(sim.statusFor(1).scene?.who, 'hartley-radio'); talk(sim); run(sim, 1); assert.ok(!sim.statusFor(1).scene);
  const n = site.front, o = [[0, -14], [0, 14], [-14, 0], [14, 0]][n]; Object.assign(P, { x: site.door.x + o[0], y: site.door.y + o[1] }); assert.equal(sim.statusFor(1).steelDoor, true); sim.interact(1); assert.match(last(out, 'toast').text, /no handle/); assert.ok(!P.inside); hidden();
});
