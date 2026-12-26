import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { Pl } from './story.mjs';
import { createSim } from '../index.js';
import { createCampaign, completeMission, grantLease, campaignSummary, MISSIONS, chapterOf } from '../campaign.js';
import { lessonSites, resetLessonSites } from '../lessons.js';
import { addressPuzzle, addressCheck, addressSolve, ADDR_SITES, subnetSize, usableOf, prefixFor, routePuzzle, routeCheck, routeText, holds, bestRoute, netOf, ip, ipText } from '../systems.js';

// v22.8: chapter 3, lesson 3.1, Address. One /24 with the city's old /27 still in it; four sites to give subnets and
// gateways. Any plan that keeps the rules passes; a wrong one is explained without the answer.
const SEED = 'harbor-falcon-42';
const last = (out, t) => [...out].reverse().find(([, m]) => m.t === t)?.[1];
const run = (sim, secs) => { for (let i = 0; i < secs * 30; i++) sim.tick(1 / 30); };

test('the address plan: 400 seeds, each solvable, each rule caught', () => {
  for (let k = 0; k < 400; k++) {
    const s = 'addr-' + k, P = addressPuzzle(s);
    assert.deepEqual(addressPuzzle(s), P, 'the same each time');
    assert.equal(P.block[0], 10); assert.ok(P.block[1] >= 1 && P.block[1] <= 250 && P.block[2] >= 0 && P.block[2] <= 255);
    assert.equal(P.reserved.start % 32, 0); assert.equal(P.reserved.prefix, 27);
    assert.ok(P.hosts.harold >= 40 && P.hosts.harold <= 100 && P.hosts.exchange >= 10 && P.hosts.exchange <= 30 && P.hosts.farcell >= 10 && P.hosts.farcell <= 30);
    const A = addressSolve(P); assert.ok(A, s);
    assert.deepEqual(addressCheck(P, A), { ok: true }, s);
    const at = (site, j, v) => { const B = A.slice(); B[ADDR_SITES.indexOf(site) * 3 + j] = v; return B; };
    assert.equal(addressCheck(P, at('exchange', 2, A[5] + 1)).why, 'gateway');
    assert.equal(addressCheck(P, at('link', 0, 29)).why, 'link');
    assert.equal(addressCheck(P, at('harold', 1, A[1] + 4)).why, 'align');
    assert.equal(addressCheck(P, at('exchange', 1, -1)).why, 'unset');
    const tooSmall = prefixFor(P.hosts.harold) + 1;   // one size down
    if (tooSmall <= 30) { const B = at('harold', 0, tooSmall); assert.equal(addressCheck(P, B).why, 'small'); }
    // over the city's range, and over another site
    const city = at('link', 1, P.reserved.start); city[ADDR_SITES.indexOf('link') * 3 + 2] = P.reserved.start + 1;
    assert.equal(addressCheck(P, city).why, 'reserved');
    const ex = ADDR_SITES.indexOf('exchange') * 3, fc = ADDR_SITES.indexOf('farcell') * 3, B = A.slice();
    B[fc] = B[ex]; B[fc + 1] = B[ex + 1]; B[fc + 2] = B[ex + 2];
    if (usableOf(B[fc]) >= P.hosts.farcell) { const r = addressCheck(P, B); assert.equal(r.why, 'overlap'); assert.deepEqual([r.site, r.with], ['exchange', 'farcell']); }
    assert.equal(addressCheck(P, null), null); assert.equal(addressCheck(P, A.slice(1)), null); assert.equal(addressCheck(P, at('harold', 0, 23)), null);
    assert.equal(addressCheck(P, at('harold', 0, 1.5)), null);
  }
  assert.equal(subnetSize(26), 64); assert.equal(usableOf(30), 2); assert.equal(prefixFor(62), 26); assert.equal(prefixFor(63), 25); assert.equal(prefixFor(14), 28);
});

function game(mission) {
  W.buildWorld(SEED, { render: false }); resetLessonSites();
  const c = createCampaign(W.worldSeed()); completeMission(c, 'dark-city'); grantLease(c, 5000);
  c.locked.push('residential', 'commerce', 'transit', 'industrial', 'civic'); c.lease = null; c.flags.push('rank-arc', 'near-spliced', 'light-sent', 'farx-won', 'link-up'); c.callsign = 'Tesla';
  c.done.push('short-done', 'exchange', 'splice', 'splice-done', 'budget', 'budget-done', 'far-road', 'far-fight', 'far-splice', 'link-up'); c.mission = mission;
  const out = [], sim = createSim({ emit: (to, m) => out.push([to, m]), campaign: c, onCampaign: () => {} });
  return { sim, P: sim.addPlayer({ id: 1, name: 'T' }), out };
}
const put = (P, q, off = 0) => Object.assign(P, { x: q.x + Math.cos(q.a || 0) * off, y: q.y + Math.sin(q.a || 0) * off, inside: null, vehicle: null, vx: 0, vy: 0 });
function talkThrough(sim) { for (let i = 0; i < 40 && sim.statusFor(1).scene; i++) { const n = sim.statusFor(1).scene; if (n.wait) { run(sim, n.wait + .2); continue; } sim.sceneChoose(1, 0); } }

test('lesson 3.1: Harold calls, Shannon at the exchange, wrong plans explained, then the network is up', () => {
  const { sim, P, out } = game('link-done'), X = lessonSites().exchange;
  assert.equal(chapterOf('link-done'), 3);
  put(P, X.meet, 300); run(sim, 42); let st = sim.statusFor(1);
  assert.equal(st.campaign.chapter, 3); assert.equal(st.scene?.who, 'harold-radio', 'Harold calls'); assert.match(st.scene.text, /Tesla/);
  talkThrough(sim); st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'shannon'); assert.ok(st.campaign.brief.includes(X.address), 'the exchange named');
  put(P, X.meet, 4); run(sim, 3); st = sim.statusFor(1);
  assert.equal(st.scene?.who, 'shannon', 'Shannon talks'); talkThrough(sim); st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'address'); assert.equal(st.campaign.target.buildingId, X.buildingId, 'the marker on the exchange');
  const b = Pl.exchangeSite(), R = W.interiorFor(b).utilityCloset.interaction;
  put(P, W.doorPost(b)); sim.interact(1); P.ix = R.x; P.iy = R.y; sim.interact(1);
  const m = last(out, 'console'); assert.equal(m.id, 'address');
  const Z = addressPuzzle(m.seed), A = addressSolve(Z);
  const bad = A.slice(); bad[2] = A[1] + 2;
  assert.equal(sim.consoleSolve(1, 'address', bad), false); assert.match(last(out, 'console-result').text, /WRONG GATEWAY · HAROLD'S PLACE/);
  const small = A.slice(); small[9] = 29;
  assert.equal(sim.consoleSolve(1, 'address', small), false); assert.match(last(out, 'console-result').text, /\/30/);
  assert.equal(sim.consoleSolve(1, 'address', 'x'), false); assert.match(last(out, 'console-result').text, /doesn't parse/);
  assert.equal(sim.campaign.mission, 'address');
  P.ix = R.x + 200; assert.equal(sim.consoleSolve(1, 'address', A), false, 'only at the rack'); P.ix = R.x;
  assert.equal(sim.consoleSolve(1, 'address', A), true);
  st = sim.statusFor(1); assert.equal(st.campaign.mission, 'address-done'); assert.equal(st.campaign.open, false, '(v22.13) lesson 3.2 follows');
  assert.ok(sim.campaign.flags.includes('addressed')); assert.match(last(out, 'toast').text, /NETWORK UP/);
  sim.interact(1); assert.match(last(out, 'toast').text, /addressed/);
  assert.equal(JSON.stringify(campaignSummary(sim.campaign)).includes('plot'), false);
  assert.equal(JSON.stringify(st).includes('meridian-research-annex'), false);
  assert.equal(MISSIONS['route-done'].chapter, 3);
});

// v22.13: lesson 3.2, Route
test('the routes: 400 seeds, the longest match decides, a shorter one tempts, only the default goes on to ANNEX', () => {
  assert.ok(holds({ net: ip(172, 20, 96, 0), p: 19 }, ip(172, 20, 113, 7)), 'Shannon\'s example'); assert.equal(ipText(ip(255, 0, 128, 1)), '255.0.128.1'); assert.equal(netOf(ip(255, 255, 255, 255), 0), 0);
  const places = new Set();
  for (let k = 0; k < 400; k++) {
    const s = 'route-' + k, P = routePuzzle(s); assert.deepEqual(routePuzzle(s), P, 'the same each time'); assert.equal(P.hops.length, 4);
    P.hops.forEach((h, i) => {
      const v = P[h.seek], ok = h.routes.map((r, j) => holds(r, v) ? j : -1).filter(j => j >= 0);
      assert.ok(h.routes.length >= 5 && h.routes.length <= 6); assert.equal(new Set(h.routes.map(routeText)).size, h.routes.length, `${s}: no route twice`);
      for (const r of h.routes) assert.equal(netOf(r.net, r.p), r.net, 'a real network');
      assert.equal(h.right, bestRoute(h.routes, v)); assert.equal(ok.length, i < 3 ? 3 : 1, `${s} hop ${i}`);
      if (i < 3) {
        const R = h.routes[h.right]; places.add(h.right); assert.ok(R.p >= 18); assert.notEqual((R.net >>> 8) & 255, (v >>> 8) & 255, 'it doesn\'t look like the address');
        assert.ok(ok.filter(j => j !== h.right).every(j => h.routes[j].via !== R.via), 'a shorter match goes somewhere else'); assert.ok(h.routes.some(r => r.p === 16 && holds(r, v)));
      } else assert.equal(h.routes[h.right].via, 'ANNEX');
    });
    const A = P.hops.map(h => h.right); assert.deepEqual(routeCheck(P, A), { ok: true });
    for (let i = 0; i < 4; i++) P.hops[i].routes.forEach((r, j) => { if (j === A[i]) return; const B = A.slice(); B[i] = j; assert.deepEqual(routeCheck(P, B), { ok: false, why: holds(r, P[P.hops[i].seek]) ? 'short' : 'miss', hop: i }); });
    for (const bad of [null, 'x', [], A.slice(1), [...A, 0], [-1, 0, 0, 0], [99, 0, 0, 0], [.5, 0, 0, 0]]) assert.equal(routeCheck(P, bad), null);
  }
  assert.ok(places.size > 1, 'not always the same row');
});

test('lesson 3.2: Shannon at the exchange, a wrong trail explained, the call, and the switching centre marked', () => {
  const { sim, P, out } = game('address-done'), S = lessonSites(), X = S.exchange, D = S.switch;
  const b = W.buildings.find(q => q.id === D.buildingId); assert.equal(W.interiorKindOf(b), 'warehouse'); assert.ok(b._u.spawn); assert.ok(D.address);
  run(sim, .1); let st = sim.statusFor(1); assert.equal(st.campaign.open, false); assert.ok(st.campaign.brief.includes(X.address));
  put(P, X.meet, 4); run(sim, 3); st = sim.statusFor(1); assert.equal(st.scene?.who, 'shannon'); talkThrough(sim); st = sim.statusFor(1);
  assert.equal(st.campaign.mission, 'route'); assert.equal(st.campaign.target.buildingId, X.buildingId);
  const e = Pl.exchangeSite(), R = W.interiorFor(e).utilityCloset.interaction; put(P, W.doorPost(e)); sim.interact(1); P.ix = R.x; P.iy = R.y; sim.interact(1);
  const m = last(out, 'console'); assert.equal(m.id, 'route'); const Z = routePuzzle(m.seed), A = Z.hops.map(h => h.right), why = () => last(out, 'console-result').text;
  const B = A.slice(); B[1] = Z.hops[1].routes.findIndex(r => r.p === 16 && holds(r, Z.src)); assert.equal(sim.consoleSolve(1, 'route', B), false); assert.match(why(), /SHORTER MATCH/); assert.ok(why().includes(Z.hops[1].name));
  const C = A.slice(); C[3] = 1; assert.equal(sim.consoleSolve(1, 'route', C), false); assert.match(why(), /NO MATCH · At far-1/);
  assert.equal(sim.consoleSolve(1, 'route', 'x'), false); assert.match(why(), /INCOMPLETE/); assert.equal(sim.campaign.mission, 'route');
  assert.equal(sim.consoleSolve(1, 'route', A), true); assert.ok(sim.campaign.flags.includes('carrier-traced')); assert.match(last(out, 'toast').text, /ANNEX/); assert.equal(sim.campaign.mission, 'traced');
  sim.interact(1); assert.match(last(out, 'toast').text, /traced/);
  put(P, X.meet, 60); run(sim, 9); st = sim.statusFor(1); assert.equal(st.scene?.who, 'shannon-radio'); assert.ok(st.scene.text.includes(D.address), 'the warehouse named');
  talkThrough(sim); st = sim.statusFor(1); assert.equal(st.campaign.mission, 'route-done'); assert.equal(st.campaign.open, false, '(v22.16) lesson 3.3 goes on from here');
  assert.deepEqual([st.campaign.target.x, st.campaign.target.y, st.campaign.target.buildingId], [Math.round(S.switchmeet.x), Math.round(S.switchmeet.y), undefined], '(v22.16) the marker on Shannon, down the street from it'); assert.ok(st.campaign.brief.includes(D.address));
  const said = JSON.stringify([st, out.filter(([, q]) => q.t === 'toast')]); assert.ok(!/\{\w+\}/.test(said), 'every name filled in'); for (const secret of ['plot', 'meridian-research-annex', 'outputMw']) assert.ok(!said.includes(secret), secret);
});

test('the switching centre: a large warehouse in the industrial district, the same however the world was streamed', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
  for (const seed of ['harbor-falcon-42', 'salt-wren-71', 'cobalt-lynx-88']) {
    W.buildWorld(seed, { render: false }); resetLessonSites(); const S = lessonSites(), D = S.switch, b = W.buildings.find(q => q.id === D.buildingId);
    assert.ok(Math.max(b.w, b.h) >= 160 && Math.min(b.w, b.h) >= 120, seed); assert.equal(W.areaKind(b.x + b.w / 2, b.y + b.h / 2), 'industrial'); assert.ok(W.doorsOf(b).length);
    for (const L of [S.raid, S.plant, S.substation]) assert.ok(!L || b.x >= L.x + L.w || b.x + b.w <= L.x || b.y >= L.y + L.h || b.y + b.h <= L.y, 'not in another lesson\'s yard');
    W.buildWorld(seed, { render: false }); W.ensureAround([{ x: 40000, y: 9000 }, { x: 600, y: 600 }], 4000); resetLessonSites(); assert.ok(W.buildings.some(q => !q._u.spawn), 'more than the spawn town');
    assert.deepEqual(lessonSites().switch, D, `${seed}: streamed another way first`);
  }
});
