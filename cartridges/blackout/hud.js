// The Blackout's words on the HUD, in the journal and on the map (split from hud.js, journal.js and big-map.js in v23.2): the
// objective line, what is at your feet, the grid chip, the commlink's hum over a cable, and the chapters' title cards.
import { CLOCK_RATE } from '#engine/sim';
import { CONSOLE_REACH } from './campaign.js';
import { WORLD_TO_METERS } from '#engine/physics';
import { clamp } from '#engine/world';

export function createBlackoutHud(game) {
const { $, esc, viewVeh, bigText, sfx } = game;
const setText = (id, v) => game.setText(id, v);
// the lease is counted in sim seconds; the clock runs CLOCK_RATE game minutes per second
function leaseText(L) {
  if (!L) return '';
  const gm = L.left * CLOCK_RATE, d = Math.floor(gm / 1440), h = Math.floor(gm % 1440 / 60), m = Math.floor(gm % 60);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}
// ---- the objective line. first: before anything of the engine's (but a train); line: after it, before FREE ROAM
function first(s) {
  if (s.under && !s.combat) { const n = Math.round(s.under.trace / 10);   // (v22.18)
    return `<b>${esc(s.under.on)}</b>&nbsp;&nbsp; TRACE <span class="cablebar${n > 5 ? ' warn' : ''}">${'▮'.repeat(n)}${'▯'.repeat(10 - n)}</span> · ${s.under.seen ? '<span class="warn">THEY SEE YOU</span> · get behind a machine' : s.campaign.mission === 'under' ? 'find the old machine that also talks to the corporation' : s.campaign.mission === 'crack' ? 'the machine you connected to has the login file' : s.campaign.mission === 'gate-fight' ? s.breach ? 'strike first, or turn back' : 'cross the red bundle to the gate' : s.campaign.mission === 'warden' ? s.breach ? 'strike first, or turn back' : 'past the gate, along the pale bundle' : s.campaign.mission === 'climb' ? 'the machine at the end of the last route' : s.campaign.mission === 'handshake-done' || s.campaign.mission === 'gate-open' || s.campaign.mission === 'found' ? 'the way up is where you came down' : 'look around'}`; }
  return null;
}
function line(s) {
  const q = viewVeh() || game.me, m = (x, y) => Math.round(Math.hypot(x - q.x, y - q.y) * WORLD_TO_METERS);
  if (s.combat) { const V = s.combat, P = V.fighters.find(f => f.side === 'player'), foes = V.fighters.filter(f => f.side === 'foe' && !f.down).length;
    const K = V.fighters.find(f => f.kind === 'keep');   // (v24.12)
    return `<b>FIGHT · ROUND ${V.round}</b>&nbsp;&nbsp; ${V.of ? `WAVE ${V.wave} OF ${V.of} · ` : ''}${K ? `<b>THE MACHINE ${K.hp}/${K.max}</b> · ` : ''}${V.mine ? `Your move · ${P ? P.ap : 0} action point${P && P.ap === 1 ? '' : 's'}` : 'Their move'} · ${foes} in sight`; }
  if (s.breach && !game.currentVehicle) return `<b>${esc(s.campaign.title)}</b>&nbsp;&nbsp; <b>${/^(hall|racks|tower)$/.test(s.campaign.fightAt) ? 'E: go in first' : s.campaign.fightAt === 'cabin' ? 'E: stand by the machine' : 'E: breach the gate'}</b> · you move first`;
  const C = s.campaign;
  if (C) {
    const T = C.target;
    if (T && game.me.inside && game.me.inside.id === T.buildingId) {
      const c = game.me.inside.I && game.me.inside.I.utilityCloset;
      return c ? `<b>${esc(C.title)}</b>&nbsp;&nbsp; ${c.carrier ? 'The carrier rack is in the back room' : c.server ? 'The server room is in the back corner' : C.fightAt === 'tower' && C.raid !== 'won' ? 'Two guards and a camera, between you and the rooms along the back' : c.records || c.archive ? 'The records room is one of the rooms along the back' : 'The relay cabinet is in a back room'} · ${Math.round(Math.hypot(game.me.ix - c.interaction.x, game.me.iy - c.interaction.y) * WORLD_TO_METERS)} m` : `<b>${esc(C.title)}</b>&nbsp;&nbsp; ${esc(C.hint)}`;
    }
    const cab = game.lessonCabinetNear();
    if (cab) return `<b>${esc(C.title)}</b>&nbsp;&nbsp; <b>E: open ${C.mission === 'short-fence' ? 'the fence\'s cabinet' : C.mission === 'interlock' ? 'the door\'s panel' : C.mission === 'teach' ? 'the small machine' : C.fightAt === 'plant' ? 'the tap changer' : C.fightAt === 'raid' ? 'the switchgear' : 'the street cabinet'}</b>`;
    if (C.cable !== undefined) {   // (v21.33) past the substation fence: the commlink's meter over the buried cable
      const k = game.cableStrength(C.cable), n = Math.round(k * 10);
      return `<b>${esc(C.title)}</b>&nbsp;&nbsp; CABLE <span class="cablebar">${'▮'.repeat(n)}${'▯'.repeat(10 - n)}</span> · ${k > .85 ? 'right over it' : k > .4 ? 'close' : k > 0 ? 'faint' : 'no signal: back to the last marker'} · follow the orange markers`;
    }
    return `<b>${esc(C.title)}</b>&nbsp;&nbsp; ${esc(C.hint)}${T ? ` · ${m(T.x, T.y)} m` : ''}`;
  }
  return null;
}
// ---- what is at your feet, and what E does with it
function here() {
  const s = game.status, C = s.campaign, u = s.under;
  if (u) return s.breach ? { whole: true, name: C.fightAt === 'warden' ? 'THE WARDEN' : 'GUARDED GATE', sub: 'E · STRIKE FIRST' }
    : { whole: true, name: u.at === 'up' ? 'THE WAY UP' : u.at || 'THE UNDERLAY', sub: u.at === 'up' ? 'E · COME UP' : u.open ? C.mission === 'crack' ? 'E · OPEN THE LOGIN FILE' : C.mission === 'climb' ? 'E · SEE WHAT IT RUNS' : 'E · LISTEN TO ITS PORTS' : u.at ? 'E · LOOK' : 'WASD TO WALK' };
  if (game.me.inside && game.me.inside.I) {
    if (s.breach) return { whole: true, name: s.campaign.fightAt === 'racks' ? 'THE RACKS' : s.campaign.fightAt === 'tower' ? 'THE CORPORATION' : 'THE COOLING FLOOR', sub: 'E · GO IN FIRST' };   // (v23.8)
    if (s.loop) return { name: 'THE CONTROLLER', sub: s.loop === 'open' ? 'E · OPEN IT' : 'E · LOOK' };
    if (s.heart) return { name: 'THE LAST ONE', sub: s.heart === 'open' ? 'E · OPEN IT' : 'E · READ ITS SCREEN' };   // (v23.7)
    const K = game.me.inside.I.utilityCloset; if (!K) return null;
    const cab = Math.hypot(game.me.ix - K.interaction.x, game.me.iy - K.interaction.y) <= CONSOLE_REACH;
    return { name: K.carrier ? 'EXCHANGE' : K.server ? 'SWITCHING CENTRE' : K.records ? 'CITY HALL' : K.archive ? 'THE CORPORATION' : null,
      sub: cab && K.carrier && C && C.equipment.includes('deck') && !(C.mission === 'far-splice') ? 'E · GO UNDER' : cab ? (K.archive ? (C && C.mission === 'seal' ? 'E · OPEN THE ORDER' : 'THE ARCHIVE') : K.records ? (C && C.mission === 'query' ? 'E · OPEN THE RECORDS' : 'THE RECORDS') : K.server ? (C && C.mission === 'service' ? 'E · OPEN THE SERVER' : 'THE SERVER') : K.carrier ? (C && C.mission === 'splice' ? 'E · OPEN THE SPLICE TRAY' : C && C.mission === 'budget' ? 'E · OPEN THE OPTICS' : C && ['address', 'route'].includes(C.mission) ? 'E · OPEN THE TERMINAL' : C && C.mission === 'far-splice' && C.target && game.me.inside.id === C.target.buildingId ? 'E · OPEN THE FAR END' : 'THE CARRIER RACK') : C && C.done.includes('dark-city') ? 'THE RELAY IS STABLE' : 'E · ACCESS THE MUNICIPAL RELAY') : null };
  }
  if (s.breach && C.fightAt === 'cabin') return { whole: true, name: 'THE SMALL MACHINE', sub: 'E · STAND BY IT' };   // (v24.12)
  if (s.street) return { whole: true, name: 'THE SMALL MACHINE', sub: 'E · READ ITS SCREEN' };
  if (s.breach) return { whole: true, name: C.fightAt === 'plant' ? 'THE PLANT' : C.fightAt === 'civic' ? 'CITY HALL PLAZA' : C.fightAt === 'farx' ? 'THE CLOSED STREET' : C.fightAt === 'switchyard' ? 'THE FORECOURT' : 'REGIONAL SUBSTATION', sub: 'E · BREACH THE GATE' };
  if (s.steelDoor) return { whole: true, name: s.steelDoor === 'open' ? 'ANNEX' : 'A STEEL DOOR', sub: s.steelDoor === 'open' ? 'E · GO INSIDE' : 'E · TRY IT' };   // (v22.20)
  if (s.lift && s.lift.at) return { whole: true, name: 'PASCAL\'S VAN', sub: 'E · RIDE TO THE CITY' };   // (v23.7)
  return null;
}
const place = () => game.status.under ? { district: 'THE UNDERLAY', town: game.status.under.on } : null;   // (v22.18)
// what a dead feeder shuts, said by the engine's own lines; null when it is on
function closed(what) {
  const sv = game.status.campaign && game.status.campaign.grid.services; if (!sv || sv[what] === 'online') return null;
  return what === 'transit' ? 'The transit feeder is dead.' : 'the civic feeder is dead';
}
// ---- the journal's rows
function journal() {
  const C = game.status.campaign, items = [];
  if (C) {
    const sv = C.grid.services, st = x => x === 'online' ? 'ON' : x === 'limited' ? 'LIMITED' : 'OFF';
    if (C.chapterName) items.push({ key: '§', label: `CHAPTER ${C.chapter} · ${C.chapterName}`, sub: '', run: null });   // (v22.5)
    items.push({ key: '◆', label: C.title, sub: esc(C.brief), run: null });
    items.push({ key: '⚡', label: `POWER · ${C.grid.label}`, sub: `RADIO ${st(sv.radio)} · WORKSHOPS ${st(sv.workshop)} · FUEL ${st(sv.fuel)} · TRANSIT ${st(sv.transit)}`, run: null });
    const L = game.status.lift; if (L) items.push({ key: 'V', label: 'PASCAL\'S VAN', sub: L.to ? `Get a lift ${L.to === 'city' ? 'to the exchange, in the city' : 'out to ANNEX'}` : 'A lift from the city to ANNEX, or from the van back to the city, when you are on foot', run: L.to ? () => { game.sendAction({ t: 'lift' }); game.pressKey('KeyJ'); } : null });   // (v23.7)
    if (C.rank) items.push({ key: 'e⁻', label: `ELECTRON · ${C.callsign ? esc(C.callsign.toUpperCase()) + ' · ' : ''}RANK ${C.rank}`, sub: `FEEDERS LOCKED IN · ${C.locked.length ? esc(C.locked.join(' · ').toUpperCase()) : 'NONE YET'}`, run: null });   // (v22.3)
    if (C.lease) items.push({ key: '⏳', label: `BORROWED POWER · ${leaseText(C.lease)} LEFT`, sub: 'THE SOCIETY OF WATT DIVERTED THIS. IT RUNS OUT. LEARN FAST.', run: null });
    if (C.access.length || C.equipment.length) items.push({ key: '▣', label: 'ACCESS & GEAR', sub: esc([...C.access, ...C.equipment].map(x => x.replace(/-/g, ' ')).join(' · ')), run: null });
  }
  return items;
}
// ---- the map: ANNEX once its place is known, and the current mission's objective
const markKinds = { annex: { label: 'ANNEX', icon: '?', col: '#dfe4ff', shown: () => !!(game.status.campaign && game.status.campaign.annex) } };   // (v22.20)
function marks() {
  const C = game.status.campaign, X = C && C.annex, T = C && C.target, out = [];
  if (X) out.push({ kind: 'annex', name: 'ANNEX', x: X.x, y: X.y });
  if (T && !(X && T.x === X.x && T.y === X.y)) out.push({ kind: 'relay', name: C.title, x: T.x, y: T.y });
  return out;
}
// where to go next, until you are inside the building that holds it
function objective() {
  const C = game.status.campaign, T = C && C.target;
  return T && !(game.me.inside && game.me.inside.id === T.buildingId) ? { x: T.x, y: T.y, color: '#63dfe6', label: C.title } : null;
}
// ---- each tick: `scenes` moves the conversation and the fight on, between the cards and the lights
let seenChapter = 0, isUnder = false;   // (v22.5) a new chapter's title card, once, when the story moves into it
// the commlink's hum over the cable: a tick that comes faster as the signal rises
let cableTickT = 0;
function updateCableHum(dt) {
  const C = game.status.campaign; if (!C || C.cable === undefined) return;
  const k = game.cableStrength(C.cable); if (k <= 0) return;
  if ((cableTickT -= dt) <= 0) { cableTickT = 1.4 - k * 1.15; sfx.beep(false); }
}
let waveKOut = 0, waveSeen = false;
function updateWave() {
  // the light wave: the lights snap to "on" at the source and the shader keeps the rest of the city dark until the front passes
  const Wv = game.status.campaign && game.status.campaign.wave;
  if (Wv) { if (!waveSeen) { waveSeen = true; waveKOut = game.gridK; game.gridK = 1; } game.waveU = [Wv.x, Wv.y, Wv.age * Wv.speed * (1 + Wv.age / 6), waveKOut]; }
  else { waveSeen = false; game.waveU = null; }
}
function update(dt, scenes) {
  const C = game.status.campaign;
  if (C && C.chapter) { if (seenChapter && C.chapter > seenChapter) bigText(`CHAPTER ${C.chapter} · ${C.chapterName}`, '', 4); seenChapter = C.chapter; }
  if (!!game.status.under !== isUnder) { isUnder = !isUnder; document.body.classList.toggle('under', isUnder); }   // (style.css hides the radar)
  scenes();
  { const G = C && C.grid, tgt = G ? clamp(G.light * 3, 0, 1) : 1; game.gridK += (tgt - game.gridK) * Math.min(1, dt * 1.5);   // the city's lights come up over a second or two
   // the grid chip: how dark the city is
    $('gridChip').classList.toggle('show', !!G); if (G) { setText('gridLabel', G.label); setText('gridLease', leaseText(C.lease)); $('gridLease').classList.toggle('low', !!C.lease && C.lease.left < C.lease.total / 12); $('gridChip').dataset.level = G.light < .05 ? 'dark' : G.light < 1 ? 'part' : 'full'; $('mPower').dataset.level = $('gridChip').dataset.level; setText('mPower', '⚡ ' + (C.lease ? leaseText(C.lease) : G.label)); } }
}
return { first, line, here, place, closed, journal, markKinds, marks, objective, update, updateWave, updateCableHum };
}
