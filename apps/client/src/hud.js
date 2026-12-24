// Port Meridian — the HUD (split from game.js in v22.12, docs/PANELS-DESIGN.md): the objective line, the status card and the
// text writers that touch the page only when a value changes.
import * as W from '#engine/world';
import { WORLD_TO_METERS, KMH_PER_WORLD_SPEED, planeHeight, vehicleFloorZ } from '#engine/physics';
const { clamp, dist, vehicles, TYPES, groundZ, districtAt, vehicleById } = W;

export function createHud(game) {
const {
  isAir, $, esc, towTruck, viewVeh, sigTime, railNow, BAIL_HOLD, clockString, weatherTag
} = game;
// ===========================================================================
// HUD
// ===========================================================================
const textCache = new Map();
function setText(id, val) { if (textCache.get(id) === val) return; textCache.set(id, val); $(id).textContent = val; }
function setHTML(id, val) { const k = 'h:' + id; if (textCache.get(k) === val) return; textCache.set(k, val); $(id).innerHTML = val; }
function objectiveHTML() {
  const s = game.status, cart = game.cart, q = viewVeh() || game.me, m = (x, y) => Math.round(Math.hypot(x - q.x, y - q.y) * WORLD_TO_METERS);
  if (s.rail) { const R = s.rail, t = sigTime(), rc = railNow();
    if (R.phase === 'ticket') return R.board ? `<b>PLATFORM ${R.plat}</b>&nbsp;&nbsp; Your train to ${esc(R.toName)} is here · <b>E: board</b> · leaves in ${game.mmss(R.dep - t)}`
      : `<b>TICKET · ${esc(R.toName)}</b>&nbsp;&nbsp; Platform ${R.plat} · ${R.standing ? `train in, leaves in ${game.mmss(R.dep - t)}` : `train in ${game.mmss(Math.max(0, R.arrives - t))}, leaves in ${game.mmss(R.dep - t)}`} · J: ticket menu`;
    if (R.phase === 'aboard') return `<b>${esc(R.name)}</b>&nbsp;&nbsp; To ${esc(R.toName)} · doors close in ${game.mmss(R.dep - t)} · J: skip`;
    return `<b>${esc(R.name)}</b>&nbsp;&nbsp; To ${esc(R.toName)} · ${rc && rc.run ? Math.round(rc.run.v * KMH_PER_WORLD_SPEED) : 0} km/h · arrives in ${game.mmss(R.arr - t)} · J: skip`; }
  { const L = cart.first?.(s); if (L) return L; }
  const noTransit = cart.closed?.('transit');
  if (s.station && !game.currentVehicle) return noTransit ? `<b>TICKET MACHINE · NO POWER</b>&nbsp;&nbsp; ${noTransit} Trains won’t run until it’s restored.` : `<b>TICKET MACHINE · ${esc(s.station.name)}</b>&nbsp;&nbsp; E: buy a ticket to ${s.station.to.map(o => esc(o.name)).join(', ') || '—'}`;
  if (s.platform && !game.currentVehicle && noTransit) return `<b>PLATFORM ${s.platform.plat} · NO POWER</b>&nbsp;&nbsp; ${noTransit}`;
  if (s.platform && !game.currentVehicle) { const t = sigTime(); return `<b>PLATFORM ${s.platform.plat}</b>&nbsp;&nbsp; ${s.platform.next.map(o => `<i class="sw" style="background:${esc(o.col)}"></i> ${esc(o.to)} ${o.in ? 'in now, leaves ' + game.mmss(o.dep - t) : game.mmss(o.dep - t)}`).join(' · ') || 'No trains from this platform'}${s.rail ? '' : ' · tickets from the machine'}`; }
  if (s.tow) {
    const truck = towTruck(), car = vehicleById.get(s.tow.car);
    if (s.tow.phase === 'enroute') return `<b>TOW</b>&nbsp;&nbsp; Meridian Recovery en route${truck && car ? ` · ${Math.round(dist(truck, car) * WORLD_TO_METERS)} m` : ''} · C to cancel`;
    if (s.tow.phase === 'hook') return `<b>TOW</b>&nbsp;&nbsp; Hooking up your car… ${game.riding ? '' : '· E by the cab to ride along'}`;
    if (s.tow.phase === 'towing') return `<b>TOW</b>&nbsp;&nbsp; Towing to ${esc(s.tow.mech)}${s.tow.mx !== undefined ? ` · ${m(s.tow.mx, s.tow.my)} m` : ''}${game.riding ? ' · riding along' : ' · E by the cab to ride along'}`;
    return `<b>TOW</b>&nbsp;&nbsp; Unloading at ${esc(s.tow.mech)}…`;
  }
  if (s.mech && s.mech.power === 'offline') return `<b>🔧 ${esc(s.mech.name)}</b>&nbsp;&nbsp; <span class="warn">NO POWER</span> · ${cart.closed?.('workshop') || 'it is shut'}`;
  if (s.mech) return s.mech.cost ? `<b>🔧 ${esc(s.mech.name)}</b>&nbsp;&nbsp; Hold still to repair · $${s.mech.cost} · J → GARAGE to buy, paint or swap wheels` : `<b>🔧 ${esc(s.mech.name)}</b>&nbsp;&nbsp; In good shape · J → GARAGE: buy $${s.mech.price}, paint, wheels`;
  { const L = cart.line?.(s); if (L) return L; }
  return '<b>FREE ROAM</b>&nbsp;&nbsp; <span class="kbonly">Grab a car (E) · J opens the journal · Q drops a map pin</span><span class="padonly">Grab a car (Y) · ▲ opens the journal · RB drops a map pin</span><span class="touchonly">Grab a car (USE) · JOURNAL and PIN are in the drawer</span>';   // (v22.9: the chat panel's welcome line, which told a phone where the journal is, is gone)
}
function updateHUD(dt) {
  const t = viewVeh() || game.me, district = districtAt(t.x, t.y);
  const place = game.cart.place?.();   // where you are, when it isn't on the map
  setText('districtName', place ? place.district : district); setText('mapDistrict', district); if (place) setText('townName', place.town); else { const q = viewVeh() || game.me, e = W.edgeDistance(q.x, q.y); setText('townName', e < W.EDGE_WARN ? `EDGE OF THE REGION · ${Math.max(0, Math.round(e * WORLD_TO_METERS / 1000))} KM` : W.townAt(q.x, q.y)); }
  // (v22.12: from v22.4 to v22.11 these sat behind a comment on the line above, and the page kept its first 14:32, CLEAR and $0)
  const clock = clockString(), cash = `$${(game.status.cash || 0).toLocaleString()}`;
  setText('clock', clock); setText('mClock', clock); setText('weatherTag', weatherTag()); setText('cash', cash); setText('mCash', cash);
  const v = viewVeh(), rn = !v && game.status.rail && game.status.rail.phase !== 'ticket' ? railNow() : null, speed = v ? Math.round(Math.abs(v.speed) * KMH_PER_WORLD_SPEED) : rn ? Math.round((rn.run ? Math.abs(rn.run.v) : 0) * KMH_PER_WORLD_SPEED) : Math.round(Math.hypot((game.elsewhere || game.me).vx, (game.elsewhere || game.me).vy) * KMH_PER_WORLD_SPEED);
  setHTML('speedReadout', `${speed}<small>KM/H</small>`);
  const max = v ? TYPES[v.type].max * KMH_PER_WORLD_SPEED : rn ? W.RAIL.vmax * KMH_PER_WORLD_SPEED : 20;
  $('speedMeter').style.width = `${clamp(speed / max * 100, 0, 100).toFixed(1)}%`;
  const here = v ? null : game.cart.here?.();   // what is at your feet that is the cartridge's: { name, sub }, `whole` when nothing of the engine's shows through
  if (!v && game.status.rail && game.status.rail.phase !== 'ticket') { const R = game.status.rail; setText('vehName', R.phase === 'aboard' ? 'ON THE TRAIN' : 'HIGH-SPEED TRAIN'); setText('vehSub', `${R.name} · TO ${R.toName}`); }
  else if (game.riding && v) { setText('vehName', 'RIDING ALONG'); setText('vehSub', 'MERIDIAN RECOVERY · E TO HOP OUT'); }
  else if (!v && game.me.chute) { setText('vehName', 'PARACHUTE'); setText('vehSub', `${Math.max(0, Math.round(((game.me.z ?? 0) - groundZ(game.me.x, game.me.y)) * WORLD_TO_METERS))}M · WASD TO STEER`); }
  else if (v) {
    setText('vehName', (v.owner === game.me.id || v.owned && game.status.owned === v.id ? '★ ' : '') + W.specOf(v).label.toUpperCase());
    const bar = game.eHold ? '▮'.repeat(Math.ceil(game.eHold.t / BAIL_HOLD * 6)).padEnd(6, '▯') : '';
    setText('vehSub', game.eHold ? `HOLD E · BAILING OUT ${bar}` : v.air ? `AIRBORNE · ${(v.airT || 0).toFixed(1)}s` : (v.type === 'interceptor' ? (planeHeight(v) < W.AIR_SPEC.interceptor.low.h ? 'WARP FIELD FURLED · BELOW 200M' : 'WARP FIELD OPEN') : W.specOf(v).class) + (isAir(v.type) ? ` · ALT ${Math.round(v.alt * WORLD_TO_METERS)}M` + (W.WINGS.has(v.type) ? ` · THR ${Math.round((v.thr || 0) * 100)}%` : '') : ` · ENGINE ${Math.round(clamp(1 - v.damage, 0, 1) * 100)}% · BODY ${Math.round(clamp(1 - (v.body || 0), 0, 1) * 100)}%`));
  } else if (here && here.whole) { setText('vehName', here.name); setText('vehSub', here.sub);
  } else if (game.me.inside && game.me.inside.I) {   // (v20.0) inside: what's here, and what E does
    const I = game.me.inside.I, out = W.atExit(I, game.me.ix, game.me.iy);
    setText('vehName', here && here.name || I.label); setText('vehSub', here && here.sub || (out ? 'E OR WALK OUT · LEAVE' : 'WASD TO WALK · OUT BY THE DOOR'));
  } else {
    const n = nearbyVehicle();
    const hit = !n || Math.hypot(n.x - game.me.x, n.y - game.me.y) > 30 ? W.doorAtPoint(game.me.x, game.me.y, 16, game.me.z) : null, door = hit && hit.b, dk = hit && W.doorKind(hit.b, hit.door);
    if (door) { setText('vehName', (W.INTERIOR_KINDS[dk]?.label || 'BUILDING')); setText('vehSub', 'E · GO INSIDE'); }
    else if (n) { setText('vehName', n.sale && !n.owned ? 'FOR SALE' : 'VEHICLE NEARBY'); setText('vehSub', n.sale && !n.owned ? `E · TEST DRIVE ${TYPES[n.type].label.toUpperCase()} · $${n.sale}` : `E · ${n.ai || n.occupied ? 'JACK' : 'ENTER'} ${n.police ? 'POLICE ' : ''}${TYPES[n.type].label.toUpperCase()}`); }
    else { setText('vehName', 'ON FOOT'); setText('vehSub', 'PEDESTRIAN · EXPLORE'); }
  }
  setHTML('objective', objectiveHTML());
  game.updateTouchHUD();
  if (!game.cart.lights) game.gridK += (1 - game.gridK) * Math.min(1, dt * 1.5);   // the city's lights are on, unless they are the cartridge's
  game.cart.update?.(dt);
  if (game.toastTimer > 0) { game.toastTimer -= dt; if (game.toastTimer <= 0) $('toast').classList.remove('show'); }
  if (game.bigTimer > 0) { game.bigTimer -= dt; if (game.bigTimer <= 0) $('bigText').classList.remove('show'); }
  game.crashToastCool -= dt; game.blockedCool -= dt; game.deadCool -= dt;
  if (game.menuOpen) game.renderMenu();
}
function nearbyVehicle() {
  let best = null, bd = 60;
  for (const v of vehicles) {
    if (v.hidden || (isAir(v.type) && planeHeight(v) > 10) || Math.abs(vehicleFloorZ(v) - (game.me.z ?? groundZ(game.me.x, game.me.y))) > 25 || v.towed || v.service || (v.driver && v.driver !== game.me.id)) continue;   // (v24.1: a car with a driver of the cartridge's isn't yours to take)
    if (Math.abs(v.x - game.me.x) > 160 || Math.abs(v.y - game.me.y) > 160) continue;
    const d = Math.hypot(v.x - game.me.x, v.y - game.me.y) - TYPES[v.type].length * .5; if (d < bd) { bd = d; best = v; }
  }
  return best;
}
return {
  textCache, setText, setHTML, updateHUD
};
}
