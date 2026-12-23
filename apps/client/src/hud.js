// Port Meridian — the HUD (split from game.js in v22.12, docs/PANELS-DESIGN.md): the objective line, the status card and the
// text writers that touch the page only when a value changes.
import * as W from '@port-meridian/shared/world';
import { WORLD_TO_METERS, KMH_PER_WORLD_SPEED, planeHeight, vehicleFloorZ } from '@port-meridian/shared/physics';
import { CONSOLE_REACH } from '@port-meridian/shared/campaign';
const { clamp, dist, vehicles, TYPES, groundZ, districtAt, vehicleById } = W;

export function createHud(game) {
const {
  isAir, $, esc, towTruck, viewVeh, bigText, sigTime, railNow, updateCableHum, leaseText, updateScene, BAIL_HOLD, clockString, weatherTag
} = game;
// ===========================================================================
// HUD
// ===========================================================================
const textCache = new Map();
function setText(id, val) { if (textCache.get(id) === val) return; textCache.set(id, val); $(id).textContent = val; }
function setHTML(id, val) { const k = 'h:' + id; if (textCache.get(k) === val) return; textCache.set(k, val); $(id).innerHTML = val; }
function objectiveHTML() {
  const s = game.status, q = viewVeh() || game.me, m = (x, y) => Math.round(Math.hypot(x - q.x, y - q.y) * WORLD_TO_METERS);
  if (s.rail) { const R = s.rail, t = sigTime(), rc = railNow();
    if (R.phase === 'ticket') return R.board ? `<b>PLATFORM ${R.plat}</b>&nbsp;&nbsp; Your train to ${esc(R.toName)} is here · <b>E: board</b> · leaves in ${game.mmss(R.dep - t)}`
      : `<b>TICKET · ${esc(R.toName)}</b>&nbsp;&nbsp; Platform ${R.plat} · ${R.standing ? `train in, leaves in ${game.mmss(R.dep - t)}` : `train in ${game.mmss(Math.max(0, R.arrives - t))}, leaves in ${game.mmss(R.dep - t)}`} · J: ticket menu`;
    if (R.phase === 'aboard') return `<b>${esc(R.name)}</b>&nbsp;&nbsp; To ${esc(R.toName)} · doors close in ${game.mmss(R.dep - t)} · J: skip`;
    return `<b>${esc(R.name)}</b>&nbsp;&nbsp; To ${esc(R.toName)} · ${rc && rc.run ? Math.round(rc.run.v * KMH_PER_WORLD_SPEED) : 0} km/h · arrives in ${game.mmss(R.arr - t)} · J: skip`; }
  if (s.under && !s.combat) { const n = Math.round(s.under.trace / 10);   // (v22.18)
    return `<b>${esc(s.under.on)}</b>&nbsp;&nbsp; TRACE <span class="cablebar${n > 5 ? ' warn' : ''}">${'▮'.repeat(n)}${'▯'.repeat(10 - n)}</span> · ${s.under.seen ? '<span class="warn">THEY SEE YOU</span> · get behind a machine' : s.campaign.mission === 'under' ? 'find the old machine that also talks to the corporation' : s.campaign.mission === 'crack' ? 'the machine you connected to has the login file' : s.campaign.mission === 'gate-fight' ? s.breach ? 'strike first, or turn back' : 'cross the red bundle to the gate' : s.campaign.mission === 'warden' ? s.breach ? 'strike first, or turn back' : 'past the gate, along the pale bundle' : s.campaign.mission === 'climb' ? 'the machine at the end of the last route' : s.campaign.mission === 'handshake-done' || s.campaign.mission === 'gate-open' || s.campaign.mission === 'found' ? 'the way up is where you came down' : 'look around'}`; }
  const noTransit = s.campaign && s.campaign.grid.services.transit !== 'online';
  if (s.station && !game.currentVehicle) return noTransit ? `<b>TICKET MACHINE · NO POWER</b>&nbsp;&nbsp; The transit feeder is dead. Trains won’t run until it’s restored.` : `<b>TICKET MACHINE · ${esc(s.station.name)}</b>&nbsp;&nbsp; E: buy a ticket to ${s.station.to.map(o => esc(o.name)).join(', ') || '—'}`;
  if (s.platform && !game.currentVehicle && noTransit) return `<b>PLATFORM ${s.platform.plat} · NO POWER</b>&nbsp;&nbsp; The transit feeder is dead.`;
  if (s.platform && !game.currentVehicle) { const t = sigTime(); return `<b>PLATFORM ${s.platform.plat}</b>&nbsp;&nbsp; ${s.platform.next.map(o => `<i class="sw" style="background:${esc(o.col)}"></i> ${esc(o.to)} ${o.in ? 'in now, leaves ' + game.mmss(o.dep - t) : game.mmss(o.dep - t)}`).join(' · ') || 'No trains from this platform'}${s.rail ? '' : ' · tickets from the machine'}`; }
  if (s.tow) {
    const truck = towTruck(), car = vehicleById.get(s.tow.car);
    if (s.tow.phase === 'enroute') return `<b>TOW</b>&nbsp;&nbsp; Meridian Recovery en route${truck && car ? ` · ${Math.round(dist(truck, car) * WORLD_TO_METERS)} m` : ''} · C to cancel`;
    if (s.tow.phase === 'hook') return `<b>TOW</b>&nbsp;&nbsp; Hooking up your car… ${game.riding ? '' : '· E by the cab to ride along'}`;
    if (s.tow.phase === 'towing') return `<b>TOW</b>&nbsp;&nbsp; Towing to ${esc(s.tow.mech)}${s.tow.mx !== undefined ? ` · ${m(s.tow.mx, s.tow.my)} m` : ''}${game.riding ? ' · riding along' : ' · E by the cab to ride along'}`;
    return `<b>TOW</b>&nbsp;&nbsp; Unloading at ${esc(s.tow.mech)}…`;
  }
  if (s.mech && s.mech.power === 'offline') return `<b>🔧 ${esc(s.mech.name)}</b>&nbsp;&nbsp; <span class="warn">NO POWER</span> · the civic feeder is dead`;
  if (s.mech) return s.mech.cost ? `<b>🔧 ${esc(s.mech.name)}</b>&nbsp;&nbsp; Hold still to repair · $${s.mech.cost} · J → GARAGE to buy, paint or swap wheels` : `<b>🔧 ${esc(s.mech.name)}</b>&nbsp;&nbsp; In good shape · J → GARAGE: buy $${s.mech.price}, paint, wheels`;
  if (s.combat) { const V = s.combat, P = V.fighters.find(f => f.side === 'player'), foes = V.fighters.filter(f => f.side === 'foe' && !f.down).length;
    return `<b>FIGHT · ROUND ${V.round}</b>&nbsp;&nbsp; ${V.mine ? `Your move · ${P ? P.ap : 0} action point${P && P.ap === 1 ? '' : 's'}` : 'Their move'} · ${foes} in sight`; }
  if (s.breach && !game.currentVehicle) return `<b>${esc(s.campaign.title)}</b>&nbsp;&nbsp; <b>E: breach the gate</b> · you move first`;
  const C = s.campaign;
  if (C) {
    const T = C.target;
    if (T && game.me.inside && game.me.inside.id === T.buildingId) {
      const c = game.me.inside.I && game.me.inside.I.utilityCloset;
      return c ? `<b>${esc(C.title)}</b>&nbsp;&nbsp; ${c.carrier ? 'The carrier rack is in the back room' : c.server ? 'The server room is in the back corner' : 'The relay cabinet is in a back room'} · ${Math.round(Math.hypot(game.me.ix - c.interaction.x, game.me.iy - c.interaction.y) * WORLD_TO_METERS)} m` : `<b>${esc(C.title)}</b>&nbsp;&nbsp; ${esc(C.hint)}`;
    }
    const cab = game.lessonCabinetNear();
    if (cab) return `<b>${esc(C.title)}</b>&nbsp;&nbsp; <b>E: open ${C.mission === 'short-fence' ? 'the fence\'s cabinet' : C.fightAt === 'plant' ? 'the tap changer' : C.fightAt === 'raid' ? 'the switchgear' : 'the street cabinet'}</b>`;
    if (C.cable !== undefined) {   // (v21.33) past the substation fence: the commlink's meter over the buried cable
      const k = game.cableStrength(C.cable), n = Math.round(k * 10);
      return `<b>${esc(C.title)}</b>&nbsp;&nbsp; CABLE <span class="cablebar">${'▮'.repeat(n)}${'▯'.repeat(10 - n)}</span> · ${k > .85 ? 'right over it' : k > .4 ? 'close' : k > 0 ? 'faint' : 'no signal: back to the last marker'} · follow the orange markers`;
    }
    return `<b>${esc(C.title)}</b>&nbsp;&nbsp; ${esc(C.hint)}${T ? ` · ${m(T.x, T.y)} m` : ''}`;
  }
  return '<b>FREE ROAM</b>&nbsp;&nbsp; <span class="kbonly">Grab a car (E) · J opens the journal · Q drops a map pin</span><span class="padonly">Grab a car (Y) · ▲ opens the journal · RB drops a map pin</span><span class="touchonly">Grab a car (USE) · JOURNAL and PIN are in the drawer</span>';   // (v22.9: the chat panel's welcome line, which told a phone where the journal is, is gone)
}
// (v22.5) a new chapter's title card, once, when the story moves into it
let seenChapter = 0, isUnder = false;
function updateHUD(dt) {
  { const C = game.status.campaign; if (C && C.chapter) { if (seenChapter && C.chapter > seenChapter) bigText(`CHAPTER ${C.chapter} · ${C.chapterName}`, '', 4); seenChapter = C.chapter; } }
  const t = viewVeh() || game.me, district = districtAt(t.x, t.y);
  setText('districtName', district); setText('mapDistrict', district); { const q = viewVeh() || game.me, e = W.edgeDistance(q.x, q.y); setText('townName', e < W.EDGE_WARN ? `EDGE OF THE REGION · ${Math.max(0, Math.round(e * WORLD_TO_METERS / 1000))} KM` : W.townAt(q.x, q.y)); }
  if (!!game.status.under !== isUnder) { isUnder = !isUnder; document.body.classList.toggle('under', isUnder); }   // (style.css hides the radar)
  if (game.status.under) { setText('districtName', 'THE UNDERLAY'); setText('townName', game.status.under.on); }   // (v22.18)
  // (v22.12: from v22.4 to v22.11 these sat behind a comment on the line above, and the page kept its first 14:32, CLEAR and $0)
  const clock = clockString(), cash = `$${(game.status.cash || 0).toLocaleString()}`;
  setText('clock', clock); setText('mClock', clock); setText('weatherTag', weatherTag()); setText('cash', cash); setText('mCash', cash);
  const v = viewVeh(), rn = !v && game.status.rail && game.status.rail.phase !== 'ticket' ? railNow() : null, speed = v ? Math.round(Math.abs(v.speed) * KMH_PER_WORLD_SPEED) : rn ? Math.round((rn.run ? Math.abs(rn.run.v) : 0) * KMH_PER_WORLD_SPEED) : Math.round(Math.hypot((game.me.under || game.me).vx, (game.me.under || game.me).vy) * KMH_PER_WORLD_SPEED);
  setHTML('speedReadout', `${speed}<small>KM/H</small>`);
  const max = v ? TYPES[v.type].max * KMH_PER_WORLD_SPEED : rn ? W.RAIL.vmax * KMH_PER_WORLD_SPEED : 20;
  $('speedMeter').style.width = `${clamp(speed / max * 100, 0, 100).toFixed(1)}%`;
  if (!v && game.status.rail && game.status.rail.phase !== 'ticket') { const R = game.status.rail; setText('vehName', R.phase === 'aboard' ? 'ON THE TRAIN' : 'HIGH-SPEED TRAIN'); setText('vehSub', `${R.name} · TO ${R.toName}`); }
  else if (game.riding && v) { setText('vehName', 'RIDING ALONG'); setText('vehSub', 'MERIDIAN RECOVERY · E TO HOP OUT'); }
  else if (!v && game.me.chute) { setText('vehName', 'PARACHUTE'); setText('vehSub', `${Math.max(0, Math.round(((game.me.z ?? 0) - groundZ(game.me.x, game.me.y)) * WORLD_TO_METERS))}M · WASD TO STEER`); }
  else if (v) {
    setText('vehName', (v.owner === game.me.id || v.owned && game.status.owned === v.id ? '★ ' : '') + W.specOf(v).label.toUpperCase());
    const bar = game.eHold ? '▮'.repeat(Math.ceil(game.eHold.t / BAIL_HOLD * 6)).padEnd(6, '▯') : '';
    setText('vehSub', game.eHold ? `HOLD E · BAILING OUT ${bar}` : v.air ? `AIRBORNE · ${(v.airT || 0).toFixed(1)}s` : (v.type === 'interceptor' ? (planeHeight(v) < W.AIR_SPEC.interceptor.low.h ? 'WARP FIELD FURLED · BELOW 200M' : 'WARP FIELD OPEN') : W.specOf(v).class) + (isAir(v.type) ? ` · ALT ${Math.round(v.alt * WORLD_TO_METERS)}M` + (W.WINGS.has(v.type) ? ` · THR ${Math.round((v.thr || 0) * 100)}%` : '') : ` · ENGINE ${Math.round(clamp(1 - v.damage, 0, 1) * 100)}% · BODY ${Math.round(clamp(1 - (v.body || 0), 0, 1) * 100)}%`));
  } else if (game.status.under) {   // (v22.18)
    const u = game.status.under; if (game.status.breach) { setText('vehName', game.status.campaign.fightAt === 'warden' ? 'THE WARDEN' : 'GUARDED GATE'); setText('vehSub', 'E · STRIKE FIRST'); } else { setText('vehName', u.at === 'up' ? 'THE WAY UP' : u.at || 'THE UNDERLAY'); setText('vehSub', u.at === 'up' ? 'E · COME UP' : u.open ? game.status.campaign.mission === 'crack' ? 'E · OPEN THE LOGIN FILE' : game.status.campaign.mission === 'climb' ? 'E · SEE WHAT IT RUNS' : 'E · LISTEN TO ITS PORTS' : u.at ? 'E · LOOK' : 'WASD TO WALK'); }
  } else if (game.me.inside && game.me.inside.I) {   // (v20.0) inside: what's here, and what E does
    const I = game.me.inside.I, out = W.atExit(I, game.me.ix, game.me.iy), cab = I.utilityCloset && Math.hypot(game.me.ix - I.utilityCloset.interaction.x, game.me.iy - I.utilityCloset.interaction.y) <= CONSOLE_REACH;
    setText('vehName', I.utilityCloset && I.utilityCloset.carrier ? 'EXCHANGE' : I.utilityCloset && I.utilityCloset.server ? 'SWITCHING CENTRE' : I.label); setText('vehSub', cab && I.utilityCloset.carrier && game.status.campaign && game.status.campaign.equipment.includes('deck') && !(game.status.campaign.mission === 'far-splice') ? 'E · GO UNDER' : cab ? (I.utilityCloset.server ? (game.status.campaign && game.status.campaign.mission === 'service' ? 'E · OPEN THE SERVER' : 'THE SERVER') : I.utilityCloset.carrier ? (game.status.campaign && game.status.campaign.mission === 'splice' ? 'E · OPEN THE SPLICE TRAY' : game.status.campaign && game.status.campaign.mission === 'budget' ? 'E · OPEN THE OPTICS' : game.status.campaign && ['address', 'route'].includes(game.status.campaign.mission) ? 'E · OPEN THE TERMINAL' : game.status.campaign && game.status.campaign.mission === 'far-splice' && game.status.campaign.target && game.me.inside.id === game.status.campaign.target.buildingId ? 'E · OPEN THE FAR END' : 'THE CARRIER RACK') : game.status.campaign && game.status.campaign.done.includes('dark-city') ? 'THE RELAY IS STABLE' : 'E · ACCESS THE MUNICIPAL RELAY') : out ? 'E OR WALK OUT · LEAVE' : 'WASD TO WALK · OUT BY THE DOOR');
  } else {
    const n = nearbyVehicle();
    const hit = !n || Math.hypot(n.x - game.me.x, n.y - game.me.y) > 30 ? W.doorAtPoint(game.me.x, game.me.y, 16, game.me.z) : null, door = hit && hit.b, dk = hit && W.doorKind(hit.b, hit.door);
    if (game.status.breach) { setText('vehName', game.status.campaign.fightAt === 'plant' ? 'THE PLANT' : game.status.campaign.fightAt === 'civic' ? 'CITY HALL PLAZA' : game.status.campaign.fightAt === 'farx' ? 'THE CLOSED STREET' : game.status.campaign.fightAt === 'switchyard' ? 'THE FORECOURT' : 'REGIONAL SUBSTATION'); setText('vehSub', 'E · BREACH THE GATE'); }
    else if (game.status.steelDoor) { setText('vehName', 'A STEEL DOOR'); setText('vehSub', 'E · TRY IT'); }   // (v22.20)
    else if (door) { setText('vehName', (W.INTERIOR_KINDS[dk]?.label || 'BUILDING')); setText('vehSub', 'E · GO INSIDE'); }
    else if (n) { setText('vehName', n.sale && !n.owned ? 'FOR SALE' : 'VEHICLE NEARBY'); setText('vehSub', n.sale && !n.owned ? `E · TEST DRIVE ${TYPES[n.type].label.toUpperCase()} · $${n.sale}` : `E · ${n.ai || n.occupied ? 'JACK' : 'ENTER'} ${n.police ? 'POLICE ' : ''}${TYPES[n.type].label.toUpperCase()}`); }
    else { setText('vehName', 'ON FOOT'); setText('vehSub', 'PEDESTRIAN · EXPLORE'); }
  }
  setHTML('objective', objectiveHTML());
  game.updateTouchHUD();
  updateScene(dt); updateCableHum(dt); game.updateCombat(dt);
  { const G = game.status.campaign && game.status.campaign.grid, tgt = G ? clamp(G.light * 3, 0, 1) : 1; game.gridK += (tgt - game.gridK) * Math.min(1, dt * 1.5);   // the city's lights come up over a second or two
   // the grid chip: how dark the city is
    $('gridChip').classList.toggle('show', !!G); if (G) { setText('gridLabel', G.label); setText('gridLease', leaseText(game.status.campaign.lease)); $('gridLease').classList.toggle('low', !!game.status.campaign.lease && game.status.campaign.lease.left < game.status.campaign.lease.total / 12); $('gridChip').dataset.level = G.light < .05 ? 'dark' : G.light < 1 ? 'part' : 'full'; $('mPower').dataset.level = $('gridChip').dataset.level; setText('mPower', '⚡ ' + (game.status.campaign.lease ? leaseText(game.status.campaign.lease) : G.label)); } }
  if (game.toastTimer > 0) { game.toastTimer -= dt; if (game.toastTimer <= 0) $('toast').classList.remove('show'); }
  if (game.bigTimer > 0) { game.bigTimer -= dt; if (game.bigTimer <= 0) $('bigText').classList.remove('show'); }
  game.crashToastCool -= dt; game.blockedCool -= dt; game.deadCool -= dt;
  if (game.menuOpen) game.renderMenu();
}
function nearbyVehicle() {
  let best = null, bd = 60;
  for (const v of vehicles) {
    if (v.hidden || (isAir(v.type) && planeHeight(v) > 10) || Math.abs(vehicleFloorZ(v) - (game.me.z ?? groundZ(game.me.x, game.me.y))) > 25 || v.towed || v.service) continue;
    if (Math.abs(v.x - game.me.x) > 160 || Math.abs(v.y - game.me.y) > 160) continue;
    const d = Math.hypot(v.x - game.me.x, v.y - game.me.y) - TYPES[v.type].length * .5; if (d < bd) { bd = d; best = v; }
  }
  return best;
}
return {
  textCache, setText, setHTML, updateHUD
};
}
