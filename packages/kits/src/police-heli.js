// The police helicopter (v24.2, docs/LOOKS-AND-ROBBERS-DESIGN.md), a part of the police kit: at five stars one comes, stays
// above the roofs near you and holds its searchlight on you, or sweeps it round where you were last seen. In the light you are
// seen; under a roof or a bridge, or once you outrun it, you are not. It arrests nobody.
//
// It is one of the engine's helicopters with a pilot of ours (v.driver), flown here and not by the aircraft physics: it keeps
// to a height over the roofs. `v.spot` { x, y, z, on } is where its light falls; the engine draws that.
import * as W from '#engine/world';

const { clamp, angleWrap, groundZ } = W;
const SPEED = 300, SLEW = 360, REACH = 520, FROM = 2300, OFF_AFTER = 8;
export const SPOT_R = 105;                    // how far from the middle of its light it still sees you

export function createHeli({ random, spawnVehicle, dropVehicle, farFromPlayers, posOf }, { color, mark }) {
  let H = null;
  const above = (x, y) => { const b = W.roofAt(x, y); return Math.max(groundZ(x, y) + 230, b ? b.top + 120 : 0); };
  const heightOf = P => { const q = posOf(P); return q.alt !== undefined && W.AIR.has(q.type) ? groundZ(q.x, q.y) + q.alt : q.z ?? groundZ(q.x, q.y); };
  function covered(x, y, z) { const b = W.roofAt(x, y); if (b && b.top > z + 14) return true; const D = W.istDeckZ(x, y); if (D !== null && D > z + 14) return true; if (W.raisedHits(x, y).some(h => !h.solid && h.z > z + 14)) return true; const T = W.tunnelAt(x, y); if (T && T.lid && z < T.g - 18) return true; const O = W.overAt(x, y); return !!O && O.open && O.z > z + 14; }
  function sees(P) {
    if (P.inside || H.leaving) return false;
    const q = posOf(P); return Math.hypot(q.x - H.v.spot.x, q.y - H.v.spot.y) < SPOT_R && !covered(q.x, q.y, heightOf(P));
  }
  function send(P) {
    const q = posOf(P), a = random() * Math.PI * 2, x = q.x + Math.cos(a) * FROM, y = q.y + Math.sin(a) * FROM;
    const v = spawnVehicle('heli', x, y, a + Math.PI, color, { transient: true, mark, bar: 'on', driver: 'police:air', occupied: true, throttle: 1, spot: { x, y, z: groundZ(x, y), on: false } });
    H = { v, z: above(x, y), a, orb: random() * 6.28, t: 0, lose: 0, leaving: false }; v.alt = H.z - groundZ(x, y);
  }
  // P: who has five stars, or null. w: what the police know of them (police.js). Returns true when one has just been sent
  function tick(dt, P, w) {
    let sent = false;
    if (H && W.vehicleById.get(H.v.id) !== H.v) H = null;
    if (P && (!H || H.leaving && farFromPlayers(H.v.x, H.v.y, 1500))) { if (H) dropVehicle(H.v); send(P); sent = true; }
    if (!H) return false;
    const v = H.v, S = v.spot; H.t += dt; H.lose = P ? 0 : H.lose + dt; if (H.lose > OFF_AFTER) H.leaving = true; else if (P) H.leaving = false;
    let tx, ty, sx = S.x, sy = S.y, over = 0;
    if (H.leaving || !P) {
      S.on = false; tx = H.leaving ? v.x + Math.cos(H.a) * 3000 : v.x; ty = H.leaving ? v.y + Math.sin(H.a) * 3000 : v.y; sx = v.x + Math.cos(v.a) * 90; sy = v.y + Math.sin(v.a) * 90;
      if (H.leaving && farFromPlayers(v.x, v.y, 3400)) { dropVehicle(v); H = null; return false; }
    } else {
      S.on = sees(P);
      const q = posOf(P), known = !P.inside && (S.on || w.seen), F = known ? q : w.last || q, lead = known ? .8 : 0;
      H.orb += dt * .22; tx = F.x + (q.vx || 0) * lead + Math.cos(H.orb) * 170; ty = F.y + (q.vy || 0) * lead + Math.sin(H.orb) * 170;
      if (known) { sx = q.x; sy = q.y; over = Math.min(2400, heightOf(P) + 90); } else { const n = H.t * .85, r = 150 + 110 * Math.sin(H.t * .31); sx = F.x + Math.cos(n) * r; sy = F.y + Math.sin(n) * r; }
      S.z = known ? heightOf(P) : null;
    }
    // to its station, easing in
    const dx = tx - v.x, dy = ty - v.y, d = Math.hypot(dx, dy) || 1, want = Math.min(SPEED, d * 1.1), k = Math.min(1, dt * 1.1), a0 = v.a;
    v.vx += (dx / d * want - v.vx) * k; v.vy += (dy / d * want - v.vy) * k; v.x += v.vx * dt; v.y += v.vy * dt; v.speed = Math.hypot(v.vx, v.vy);
    const face = v.speed > 45 ? Math.atan2(v.vy, v.vx) : Math.atan2(S.y - v.y, S.x - v.x); v.a = angleWrap(v.a + angleWrap(face - v.a) * Math.min(1, dt * 1.6));
    const top = Math.max(over, above(v.x, v.y), above(v.x + v.vx * 1.5, v.y + v.vy * 1.5)); H.z += clamp(top - H.z, -60 * dt, 90 * dt); v.alt = H.z - groundZ(v.x, v.y);
    // nose down as it goes, and over into a turn
    const fwd = v.vx * Math.cos(v.a) + v.vy * Math.sin(v.a), turn = dt > 0 ? angleWrap(v.a - a0) / dt : 0;
    v.pitch += (-clamp(fwd / 300, -.6, 1) * .2 - v.pitch) * Math.min(1, dt * 3); v.roll += (clamp(-turn * .5, -.3, .3) - v.roll) * Math.min(1, dt * 3);
    // the light swings no faster than it can, and reaches only so far
    let ex = sx - S.x, ey = sy - S.y; const ed = Math.hypot(ex, ey), most = SLEW * dt; if (ed > most) { ex *= most / ed; ey *= most / ed; } S.x += ex; S.y += ey;
    const rx = S.x - v.x, ry = S.y - v.y, rd = Math.hypot(rx, ry); if (rd > REACH) { S.x = v.x + rx * REACH / rd; S.y = v.y + ry * REACH / rd; }
    if (S.z === null || S.z === undefined || !S.on) S.z = groundZ(S.x, S.y);
    return sent;
  }
  return { tick, get v() { return H && H.v; }, get seen() { return !!H && H.v.spot.on; } };
}
