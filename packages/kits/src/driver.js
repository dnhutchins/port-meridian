// Somebody at the wheel (out of police.js, v24.6), the rules' half: how a car of a cartridge's own finds its way by road and
// what its driver does with the wheel and the pedals. It moves nothing: give what it returns to engine.drive(v, command, dt).
//
//   const { driverOf, byRoad, command } = createDriving(engine), u = driverOf(v)
//   each tick: const R = byRoad(u, target, dt); engine.drive(v, command(u, R.x, R.y, Math.min(R.cap, 200), dt), dt)
import * as W from '#engine/world';

const { clamp, angleWrap, nearestRoadSample, findRoute } = W;
export function createDriving({ random }) {
  // what a driver keeps in mind: the way there, and how long it has been stuck
  const driverOf = v => ({ v, path: [], pi: 0, pathT: 0, stuck: 0, tries: 0, back: 0, been: { x: v.x, y: v.y } });
  // by the roads: the next point of the way there, worked out again now and then
  function byRoad(u, T, dt) {
    const v = u.v; u.pathT -= dt;
    if (u.pathT <= 0 || !u.path.length) {
      u.pathT = 1.4 + random() * .5;
      const near = q => W.roadHere(q.x, q.y, q.z, 160) || nearestRoadSample(q.x, q.y, 600), a = near(v), b = near(T), route = a && b ? findRoute(a.ri, a.s, b.ri, b.s, W.roadPaths[a.ri].raised || W.roadPaths[b.ri].raised ? 60000 : 9000) : null;
      u.path = route ? W.routePoints(route, 60) : []; u.pi = 0;
    }
    const pts = u.path; while (u.pi < pts.length - 1 && Math.hypot(pts[u.pi].x - v.x, pts[u.pi].y - v.y) < 90 + Math.abs(v.speed) * .2) u.pi++;
    if (!pts.length) return null;
    // how sharp the corner is that comes next: it brakes for it
    const at = pts[u.pi], on = pts[Math.min(pts.length - 1, u.pi + 2)], turn = Math.abs(angleWrap(Math.atan2(on.ty, on.tx) - v.a));
    return { x: at.x, y: at.y, cap: turn > 1 ? 150 : turn > .5 ? 215 : 999, last: u.pi >= pts.length - 1 };
  }
  // the wheel and the pedals: towards (x, y) at `want`; against a wall it backs off and turns
  function command(u, x, y, want, dt) {
    const v = u.v, err = angleWrap(Math.atan2(y - v.y, x - v.x) - v.a), sp = Math.abs(v.speed);
    if (u.back > 0) { u.back -= dt; return { f: -1, s: -(Math.sign(err) || 1), h: v.a, run: false, hb: false, dn: false }; }
    if (want > 25 && sp < 14) { u.stuck += dt; if (u.stuck > .9) { u.stuck = 0; u.back = .8 + random() * .7; u.tries++; } } else u.stuck = Math.max(0, u.stuck - dt);
    if (Math.hypot(v.x - u.been.x, v.y - u.been.y) > 220) { u.been = { x: v.x, y: v.y }; u.tries = 0; }
    if (Math.abs(err) > 1.4) want = Math.min(want, 90);
    const f = want <= 0 ? 0 : v.speed < want - 6 ? 1 : v.speed > want + 40 ? -.8 : 0;
    return { f, s: clamp(err * 2.3, -1, 1), h: v.a, run: false, hb: want <= 0 || Math.abs(err) > 1.05 && sp > 160, dn: false };
  }
  return { driverOf, byRoad, command };
}
