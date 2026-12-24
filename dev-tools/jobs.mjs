// Cops & Robbers' jobs, played by a script (v24.6): a driver that keeps to the roads and brakes for corners takes one job and
// sees it through. Says how it ended, the time it took or had left, and what it paid: are the times fair, is a derby a fight?
//   node dev-tools/jobs.mjs [seeds=harbor-falcon-42] [jobs=courier,taxi,food,race,getaway,derby] [seconds=150] [car=compact]
// One seed and job takes 5 to 50 s; run several at once for more (one per core).
import * as W from '#engine/world';
import { createSim } from '#engine/sim';
import { createDriving } from '#kits/driver';
import { ROBBERS } from '../cartridges/cops-n-robbers/index.js';

const [seeds = 'harbor-falcon-42', kinds = 'courier,taxi,food,race,getaway,derby', secs = '150', type = 'compact'] = process.argv.slice(2), DT = 1 / 30;
function play(seed, kind) {
  W.buildWorld(seed, { render: false }); const log = []; let t = 0;
  const sim = createSim({ emit: (to, m) => { if (m.t === 'toast') log.push(`${t.toFixed(0)}s ${m.text}`); if (m.k === 'check') log.push(`${t.toFixed(0)}s ${m.n}/${m.of}`); }, random: W.rngFactory(5), cartridge: ROBBERS, stream: true });
  const P = sim.addPlayer({ id: 1, profile: { cash: 0 } }), tick = () => { sim.tick(DT); t += DT; }; for (let i = 0; i < 30; i++) tick();
  const v = W.vehicles.filter(q => q.dormant && q.type === type).sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0];
  Object.assign(P, { x: v.x + 20, y: v.y, z: undefined }); tick(); sim.interact(1); if (!P.vehicle) return `${seed} ${kind}: no car`;
  const car = P.vehicle, put = (x, y, a) => { Object.assign(car, { x, y, a, speed: 0, vx: 0, vy: 0, z: undefined }); for (let i = 0; i < 15; i++) tick(); };
  const onRoad = q => { const n = W.nearestRoadSample(q.x, q.y, 2000), p = W.sampleRoad(W.roadPaths[n.ri], n.s); put(p.x, p.y, Math.atan2(p.ty, p.tx)); };
  if (kind === 'food') { const b = W.buildings.filter(q => q.model === 'diner')[0]; if (!b) return `${seed} food: no diner`; const d = W.shopDoor(b, P.x, P.y); onRoad(d); put(d.x, d.y, car.a); for (let i = 0; i < 60; i++) tick(); }
  else { if (kind === 'race') { for (const R of W.RACES.slice(0, 1)) onRoad(R); } if (kind === 'derby') { const Y = W.nearestYard(car.x, car.y); put(Y.x + Y.w / 2, Y.y + 150, 1.57); } sim.act(1, { t: 'job', kind }); }
  const worn = []; const D = createDriving({ random: W.rngFactory(3) }), u = D.driverOf(car); let q = 0, roam = null; const t0 = t, start = P.cash;
  while (t - t0 < +secs && !(P.cash > start) && sim.jobs.of(P)) {
    if (q % 450 === 0 && sim.jobs.of(P).rivals) worn.push([car, ...sim.jobs.of(P).rivals.map(r => r.v)].map(o => Math.round(o.damage * 100)).join('/'));
    const J = sim.statusFor(1).job; let c = { f: 0, s: 0, h: car.a, hb: true };
    if (J.kind === 'derby') { if (process.env.WHERE && q % 90 === 0) console.log(q / 30, [u, ...(sim.jobs.of(P).rivals || [])].map(r => `${Math.round(r.v.x - J.yard.x)},${Math.round(r.v.y - J.yard.y)}@${Math.round(r.v.speed)}t${r.tries}d${Math.round(r.v.damage * 100)}`).join('  '));
      const o = sim.jobs.of(P).rivals?.map(r => r.v).filter(r => r.damage < 1).sort((a, b) => Math.hypot(a.x - car.x, a.y - car.y) - Math.hypot(b.x - car.x, b.y - car.y))[0]; if (o) { if (Math.hypot(o.x - car.x, o.y - car.y) < 70 && Math.abs(car.speed) < 40 && u.back <= 0) u.back = 1.2; c = D.command(u, o.x, o.y, 260, DT); } }
    else {
      let T = J.race ? J.race.checkpoints[J.cp] : J.x !== undefined ? J : null;
      if (J.kind === 'getaway') { if (!roam || Math.hypot(roam.x - car.x, roam.y - car.y) < 300) { const S = W.roadSpotNear(car.x, car.y, 2500, 6000, W.rngFactory(q + 1), 60); roam = S && { x: S.p.x, y: S.p.y }; } T = roam; }
      if (T) { const d = Math.hypot(T.x - car.x, T.y - car.y), stop = !J.race && J.kind !== 'getaway', R = d > 150 ? D.byRoad(u, T, DT) : null, want = stop && d < 60 ? 0 : stop ? Math.min(d * .9 + 20, 260) : 400; c = D.command(u, R && !(R.last && d < 250) ? R.x : T.x, R && !(R.last && d < 250) ? R.y : T.y, Math.min(R ? R.cap : 999, want), DT); }
    }
    sim.queueCmds(1, [{ run: false, dn: false, ...c, q: ++q, dt: DT }]); tick();
  }
  const J = sim.jobs.of(P); sim.dispose();
  return `${seed} ${kind}: ${(t - t0).toFixed(0)} s, $${P.cash - start}, car ${Math.round(car.damage * 100)}% damaged${J ? ', still on it' : ''}${worn.length ? `, damage every 15 s (you first): ${worn.join(' ')}` : ''}\n    ${log.join('\n    ')}`;
}
for (const seed of seeds.split(',')) for (const kind of kinds.split(',')) console.log(play(seed, kind));
