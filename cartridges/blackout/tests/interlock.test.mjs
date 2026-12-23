import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { interiorBlocked } from '#engine/interiors';
import { Pl } from './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission, campaignSummary, MISSIONS } from '../campaign.js';
import { ladderPuzzle, ladderCheck, GUARD, JUMPER, COIL } from '../control.js';
import { siteOf } from '../lessons.js';

// v23.7: chapter 5, lesson 5.1, Interlock (docs/CONTROL-DESIGN.md): the ladder, ANNEX's door and the hall behind it, Pascal's van.
const SEED = 'harbor-falcon-42', bits = k => Array.from({ length: 6 }, (_, i) => (k >> i) & 1);
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };
const talk = sim => { for (let i = 0; i < 60 && sim.statusFor(1).scene; i++) sim.sceneChoose(1, i % 2) || sim.sceneChoose(1, 0); };
function game(mission) {
  W.buildWorld(SEED, { render: false }); const c = createCampaign(SEED); while (c.mission !== mission) completeMission(c, c.mission);
  c.lease = null; c.callsign = 'Tesla'; for (const f of ['powered', 'edge-won', 'warden-won', 'annex-seen']) if (!c.flags.includes(f)) c.flags.push(f);
  const out = [], sim = createSim({ campaign: JSON.parse(JSON.stringify(c)), emit: (to, m) => out.push([to, m]) }); return { sim, P: sim.addPlayer({ id: 1, name: 'T' }), out };
}
const stand = (P, q, d = 0) => { P.inside = null; Object.assign(P, { x: q.x + Math.cos(q.a || 0) * d, y: q.y + Math.sin(q.a || 0) * d, vx: 0, vy: 0, z: undefined }); };
const atDoor = P => { const A = Pl.annexSite(), o = [[0, -14], [0, 14], [-14, 0], [14, 0]][A.front]; stand(P, { x: A.door.x + o[0], y: A.door.y + o[1] }); };

test('interlock: on 400 seeds one or two settings open the door, none with the jumper, and each kind of wrong one is there and told apart', () => {
  for (let i = 0; i < 400; i++) {
    const P = ladderPuzzle('il-' + i), ok = [], why = new Set();
    for (let k = 0; k < 64; k++) { const r = ladderCheck(P, bits(k)); if (r.ok) ok.push(bits(k)); else why.add(r.why); assert.equal(r.ok, r.coils[3] && !r.coils[2]); }
    assert.ok(ok.length === P.n && P.n >= 1 && P.n <= 2, `${i}: ${ok.length}`); assert.deepEqual([...why].sort(), ['alarm', 'guard', 'hot', 'jumper', 'key']);
    for (const s of ok) { assert.equal(s[GUARD], 1); assert.equal(s[JUMPER], 0); assert.ok(s.filter((v, k) => v !== P.start[k]).length >= 3, 'not nearly right as they left it'); }
    assert.deepEqual(P.rungs.map(R => R.length), [2, 2, 3, 1]); P.rungs.forEach((R, k) => R.flat().forEach(c => assert.ok(c.of < COIL + k, 'a rung reads only coils above it')));
  }
  for (const a of [null, 'x', [], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 2], [0, 0, 0, 0, 0, NaN], [true, 0, 0, 0, 0, 0]]) assert.equal(ladderCheck(ladderPuzzle('a'), a), null);
});

test('ANNEX\'s hall: on 3 seeds the same inside, every bit of floor reached from the door, the last machine too, and nobody there', () => {
  let one = null;
  for (const seed of [SEED, 'annex-b', 'annex-c']) {
    W.buildWorld(seed, { render: false }); const A = Pl.annexSite(); W.ensureAround([{ x: A.x, y: A.y }], 2500); const b = W.buildings.find(q => q.annexHall), I = W.interiorFor(b);
    assert.deepEqual([I.label, I.L, I.D, I.exits.length, I.people.length, I.shop], ['ANNEX', 900, 500, 1, 0, false]); const D = W.doorsOf(b); assert.equal(D.length, 1); assert.ok(Math.hypot(D[0].x - A.door.x, D[0].y - A.door.y) < 1, 'its door is where it is drawn');
    const seen = new Set(), Q = [[Math.round(I.spawn.x / 6), Math.round(I.spawn.y / 6)]]; let free = 0;
    while (Q.length) { const [x, y] = Q.pop(), k = x * 1000 + y; if (seen.has(k) || x < 0 || y < 0 || x * 6 > I.L || y * 6 > I.D || interiorBlocked(I, x * 6, y * 6)) continue; seen.add(k); Q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); }
    for (let x = 0; x * 6 <= I.L; x++) for (let y = 0; y * 6 <= I.D; y++) if (!interiorBlocked(I, x * 6, y * 6)) free++;
    assert.equal(seen.size, free, 'nowhere shut off'); assert.ok(!interiorBlocked(I, Pl.HALL.heart.x, Pl.HALL.heart.y));
    const s = JSON.stringify(I.items); if (one) assert.equal(s, one); one = s;
    for (const q of [A.panel, A.van.meet]) assert.ok(!W.solidAt(q.x + Math.cos(q.a) * 20, q.y + Math.sin(q.a) * 20, 5, 5, W.terrainHeight(q.x, q.y)), 'room to stand');
    assert.ok(!W.inRect(A.van.at.x, A.van.at.y, A.box), 'the van is outside the fence');
  }
});

test('lesson 5.1 through the sim: Harold\'s call, Pascal, a shut door, wrong settings, the right one, the hall, the way out, and the van both ways', () => {
  const { sim, P, out } = game('out-there'), hidden = () => { const j = JSON.stringify([campaignSummary(sim.campaign), sim.statusFor(1)]); for (const w of ['plot', 'meridian-research-annex', 'divertedMw', '586']) assert.equal(j.includes(w), false, w); }, A = Pl.annexSite();
  assert.equal(sim.statusFor(1).lift, undefined, 'no van before Pascal'); sim.act(1, { t: 'lift' }); assert.ok(Math.hypot(P.x - A.x, P.y - A.y) > 9000);
  run(sim, 22); assert.equal(sim.statusFor(1).scene?.who, 'harold-radio'); talk(sim); assert.equal(sim.campaign.mission, 'meet-pascal'); hidden();
  W.ensureAround([{ x: A.x, y: A.y }], 2500); atDoor(P); assert.equal(sim.statusFor(1).steelDoor, 'shut'); sim.interact(1); assert.ok(!P.inside); assert.match(last(out, 'toast').text, /no handle/);
  const t = sim.statusFor(1).campaign.target, V = A.van.meet; assert.ok(Math.hypot(t.x - V.x, t.y - V.y) < 2); stand(P, V, 60); run(sim, 1); assert.equal(sim.statusFor(1).scene?.who, 'pascal'); talk(sim); assert.equal(sim.campaign.mission, 'interlock'); hidden(); run(sim, 3);
  // the panel, from the back of the hall
  const Z = ladderPuzzle(W.worldSeed()), jump = Z.right.slice(); jump[JUMPER] = 1; assert.equal(sim.consoleSolve(1, 'interlock', Z.right), false, 'not from the field'); stand(P, A.panel, 15); sim.interact(1); assert.equal(last(out, 'console').id, 'interlock');
  assert.equal(sim.consoleSolve(1, 'interlock', Z.start), false); assert.equal(sim.consoleSolve(1, 'interlock', jump), false); assert.match(last(out, 'console-result').text, /jumper/); atDoor(P); sim.interact(1); assert.ok(!P.inside, 'still shut');
  stand(P, A.panel, 15); assert.equal(sim.consoleSolve(1, 'interlock', Z.right), true); assert.equal(sim.campaign.mission, 'go-in'); assert.ok(sim.campaign.flags.includes('annex-open'));
  atDoor(P); assert.equal(sim.statusFor(1).steelDoor, 'open'); sim.interact(1); assert.ok(P.inside?.b.annexHall); run(sim, .2); assert.equal(sim.statusFor(1).scene?.who, 'pascal-radio'); talk(sim); assert.equal(sim.campaign.mission, 'inside'); assert.equal(sim.statusFor(1).campaign.open, true); assert.equal(sim.statusFor(1).campaign.target, null, 'you are there'); hidden();
  P.ix = Pl.HALL.heart.x; P.iy = Pl.HALL.heart.y; assert.equal(sim.statusFor(1).heart, true); sim.interact(1); assert.match(last(out, 'toast').text, /NOT FINISHED/); assert.ok(P.inside); hidden();
  sim.act(1, { t: 'lift' }); assert.ok(P.inside, 'no lift from inside'); P.ix = 450; P.iy = 490; sim.interact(1); assert.ok(!P.inside); assert.ok(Math.hypot(P.x - A.door.x, P.y - A.door.y) < 20);
  // in the yard and away from the van: no lift; at it, to the exchange; from the city, back
  assert.equal(sim.statusFor(1).lift.to, null); sim.act(1, { t: 'lift' }); assert.ok(Math.hypot(P.x - A.door.x, P.y - A.door.y) < 20); stand(P, V, 10); assert.deepEqual(sim.statusFor(1).lift, { to: 'city', at: true }); sim.interact(1);
  const X = W.doorPost(Pl.exchangeSite()); assert.ok(Math.hypot(P.x - X.x, P.y - X.y) < 2); assert.deepEqual(sim.statusFor(1).lift, { to: 'field', at: false }); sim.act(1, { t: 'lift' }); assert.ok(Math.hypot(P.x - V.x, P.y - V.y) < 20); assert.equal(sim.statusFor(1).lift.at, true);
  // you can't walk through it
  for (let k = 0; k < 24; k++) { stand(P, A.van.at); P.x += Math.cos(k) * 14; P.y += Math.sin(k) * 8; run(sim, .1); const c = Math.cos(A.van.at.a), s = Math.sin(A.van.at.a), dx = P.x - A.van.at.x, dy = P.y - A.van.at.y; assert.ok(Math.abs(dx * c + dy * s) > Pl.VAN.L / 2 + 3 || Math.abs(dy * c - dx * s) > Pl.VAN.W / 2 + 3); }
  const c = createCampaign(W.worldSeed(), JSON.parse(JSON.stringify(sim.campaign))); assert.equal(c.mission, 'inside'); assert.ok(c.flags.includes('annex-open'));
});

test('a 23.6 save at the fence hears Hartley first, and Pascal is still waiting after; every spot named in a mission is there', () => {
  const { sim, P } = game('meet-pascal'), A = Pl.annexSite(); sim.campaign.flags.splice(sim.campaign.flags.indexOf('annex-seen'), 1); W.ensureAround([{ x: A.x, y: A.y }], 2500);
  stand(P, A.van.meet, 200); run(sim, .5); assert.equal(sim.statusFor(1).scene?.who, 'hartley-radio'); talk(sim); run(sim, .3); assert.equal(sim.statusFor(1).actors?.[0].m, 'wait', 'they don\'t walk off'); stand(P, A.van.meet, 50); run(sim, .3); assert.equal(sim.statusFor(1).scene?.who, 'pascal');
  for (const M of Object.values(MISSIONS)) if (M.chapter === 5) for (const k of [M.markAt, M.meetAt]) if (k) assert.ok(siteOf(k), k);
});
