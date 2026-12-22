import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import { createSim } from '../src/sim.js';
import { createCampaign, completeMission, grantLease, campaignSummary } from '../src/campaign.js';
import { dotted, addressPuzzle } from '../src/systems.js';
import { underlay, underFloor, underClear, stepUnder, tickUnder, underAt, goUnder, watcherAt, watcherSees, handshakePuzzle, handshakeCheck, HAND_PORTS, SEQ_RIGHT, ACK_RIGHT, TRACE, UNDER_R } from '../src/underlay.js';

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
    for (const s of U.stacks) { const m = by[s.mat], y = s.y + (s.y >= m.y ? -1 : 1) * (s.d / 2 + 12); assert.ok(underFloor(U, s.x, y).d < .01, s.name); assert.equal(underAt({ U, x: s.x, y }), s, `${seed}: E at ${s.name}`); }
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
  const b = W.exchangeSite(), I = W.interiorFor(b), rack = () => { P.inside = { id: b.id, I }; P.ix = I.utilityCloset.interaction.x; P.iy = I.utilityCloset.interaction.y; };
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
  assert.equal(sim.statusFor(1).scene.who, 'hartley-radio'); talk(sim); st = sim.statusFor(1); assert.equal(st.campaign.mission, 'key'); assert.equal(st.campaign.open, true);
  rack(); sim.interact(1); assert.ok(P.under, 'you can go back any time'); assert.equal(P.under.U.links.find(l => l.b === 'edge').open, true);
  assert.equal(sim.campaign.plot.found, false); const sum = JSON.stringify([campaignSummary(sim.campaign), sim.statusFor(1)]); for (const w of ['plot', 'meridian-research-annex', 'divertedMw']) assert.equal(sum.includes(w), false, w);
});
