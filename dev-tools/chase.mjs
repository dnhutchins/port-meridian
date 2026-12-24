// Cops & Robbers, played by a script (v24.1): a till is emptied, and then the robber stands still, runs, drives off or flees
// in a sports car. Says what became of each, how long police saw them and were near, how often a unit stood idle far from
// them, and the time a tick takes with two or more units out. PLAIN=1: the same drive with no police, to compare the time.
//   node dev-tools/chase.mjs [seeds=harbor-falcon-42,smoke-test-city,delta-9] [plans=stand,walk,drive,flee] [seconds=60]
// HEAT=300 starts with five stars: roadblocks (how many were put up, and how many the robber came to) and the helicopter.
// One seed and plan takes 20 to 60 s; run several at once for more.
import { performance } from 'node:perf_hooks';
import * as W from '#engine/world';
import { createSim } from '#engine/sim';
import { ROBBERS } from '../cartridges/cops-n-robbers/index.js';

const [seeds = 'harbor-falcon-42,smoke-test-city,delta-9', plans = 'stand,walk,drive,flee', secs = '60'] = process.argv.slice(2), DT = 1 / 30, PLAIN = !!process.env.PLAIN;
const quiet = { ...ROBBERS, createSim: e => { const o = ROBBERS.createSim(e); return { use: o.use, calls: Object.defineProperties({}, Object.getOwnPropertyDescriptors(o.calls)) }; } };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), near = (P, list) => list.sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0];

function play(seed, plan) {
  W.buildWorld(seed, { render: false }); const log = [], rng = W.rngFactory(7); let t = 0;
  const said = m => { if (m.t === 'fx' && ['stars', 'arrest', 'heli', 'roadblock'].includes(m.k)) log.push(m.k === 'heli' || m.k === 'roadblock' ? `${t.toFixed(0)}s ${m.k}` : `${t.toFixed(0)}s ${m.k === 'arrest' ? `ARREST -$${m.fine}` : '★'.repeat(m.level) || 'none'}${m.what ? ' ' + m.what : ''}`); };
  const sim = createSim({ emit: (to, m) => said(m), random: W.rngFactory(5), cartridge: PLAIN ? quiet : ROBBERS, stream: true });
  const P = sim.addPlayer({ id: 1, profile: { cash: 900 } }), tick = () => { sim.tick(DT); t += DT; }; for (let i = 0; i < 60; i++) tick();
  const b = near(P, W.buildings.filter(q => W.doorsOf(q).length && W.interiorFor(q, W.doorsOf(q)[0])?.till)); if (!b) return `${seed}: no shop`;
  const d = W.doorPost(b, W.doorsOf(b)[0]); if (P.vehicle) sim.interact(1);
  Object.assign(P, { x: d.x, y: d.y, z: undefined }); tick(); sim.interact(1); if (!P.inside) return `${seed}: could not get in`;
  const I = P.inside.I; Object.assign(P, { ix: I.till.x, iy: I.till.y }); sim.interact(1);
  if (process.env.HEAT) sim.police.report(P, +process.env.HEAT, 'HEAT', { alarm: true });
  if (plan !== 'stand') { Object.assign(P, { ix: I.exits[0].x, iy: I.exits[0].y - 6 }); sim.interact(1); }
  if (plan === 'drive' || plan === 'flee') {
    const v = near(P, W.vehicles.filter(q => q.dormant && q.type === (plan === 'flee' ? 'sport' : 'compact')));
    Object.assign(P, { x: v.x + 20, y: v.y, z: undefined }); sim.interact(1); if (!P.vehicle) return `${seed} ${plan}: no car`;
  }
  // the robber at the wheel: from one place on the roads to the next, braking for corners, backing off walls
  let way = [], wi = 0, stuck = 0, back = 0, q = 0;
  function drive(c) {
    const v = P.vehicle;
    if (wi >= way.length - 2) { const S = W.roadSpotNear(v.x, v.y, 1500, 4000, rng, 60), a = W.nearestRoadSample(v.x, v.y, 600), R = S && a && W.findRoute(a.ri, a.s, S.r.index, S.s); way = R ? W.routePoints(R, 60) : []; wi = 0; }
    while (wi < way.length - 1 && Math.hypot(way[wi].x - v.x, way[wi].y - v.y) < 110) wi++;
    const T = way[wi]; if (!T) return; const e = W.angleWrap(Math.atan2(T.y - v.y, T.x - v.x) - v.a), sp = Math.abs(v.speed);
    c.s = clamp(e * 2.3, -1, 1); c.f = sp < (Math.abs(e) > .5 ? 120 : W.TYPES[v.type].max * (plan === 'flee' ? 1 : .6)) ? 1 : 0;
    stuck = sp < 14 ? stuck + DT : 0; if (stuck > 1) { back = 1; stuck = 0; } if (back > 0) { back -= DT; c.f = -1; c.s *= -1; }
  }
  const met = new Map(); let beam = 0, seen = 0, close = 0, most = 0, idle = 0, out = 0; const ms = [], t0 = t, F = sim.police;
  while (t - t0 < +secs) {
    const c = { f: 0, s: 0, h: P.a, run: false, hb: false, dn: false }; if (plan === 'walk') { c.f = 1; c.run = true; } if (P.vehicle) drive(c);
    sim.queueCmds(1, [{ ...c, q: ++q, dt: DT }]); const a = performance.now(); tick(); const took = performance.now() - a;
    const U = F.units.filter(u => u.state === 'chase').map(u => ({ sp: Math.abs(u.v.speed), d: Math.hypot(u.v.x - P.x, u.v.y - P.y) }));
    most = Math.max(most, U.length); if (PLAIN || U.length > 1) ms.push(took);
    for (const u of U) { out += DT; if (u.sp < 10 && u.d > 150) idle += DT; }
    if (U.some(u => u.d < 200)) close += DT; if (F.wantedOf(P).seen) seen += DT;
    if (!PLAIN) { if (F.air.seen) beam += DT; for (const B of F.blocks) met.set(B, Math.min(met.get(B) ?? Infinity, Math.hypot(B.x - P.x, B.y - P.y))); }
    if (!PLAIN && !F.level(P)) break;
  }
  sim.dispose(); ms.sort((a, b) => a - b); const n = v => v.toFixed(0), at = k => ms[ms.length * k | 0]?.toFixed(1);
  return `${seed} ${plan}: ${log.join(', ')} | ${n(t - t0)} s, seen ${n(seen)}, near ${n(close)}, in the searchlight ${n(beam)} | roadblocks ${met.size}, reached ${[...met.values()].filter(d => d < 120).length} | units ${most}, idle ${n(100 * idle / (out || 1))}% | tick ${(ms.reduce((a, v) => a + v, 0) / (ms.length || 1)).toFixed(1)} ms, median ${at(.5)}, 99% ${at(.99)} | $${P.cash}`;
}
for (const seed of seeds.split(',')) for (const plan of plans.split(',')) console.log(play(seed, plan));
