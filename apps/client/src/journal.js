// Port Meridian — the journal (J) and its pages: the garage, the QUICK page, the ticket machine; and Q's map pin (split from
// game.js in v22.12, docs/PANELS-DESIGN.md).
import { PAINT_SHOP, WHEEL_STYLES, GARAGE_LIMIT } from '@port-meridian/shared/sim';
import { QUICK } from './gamepad.js';
import * as W from '@port-meridian/shared/world';
const { clamp, TYPES, groundZ } = W;

export function createJournal(game) {
const {
  $, esc, viewVeh, toast, sigTime, cameraState, pad, sendAction, leaseText, pressKey
} = game;
const mmss = t => { t = Math.max(0, Math.round(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
function menuItems() {
  const s = game.status, v = game.currentVehicle, items = [];
  if (game.menuOpen === 'rail') {   // the departures board at a station's door
    const st = s.station, now = sigTime();
    if (!st) { items.push({ key: '–', label: 'NO MACHINE HERE', sub: 'Ticket machines are in the station hall and on the platforms', run: null }); }
    else st.to.forEach((o, i) => items.push({ key: String(i + 1), label: `TO ${o.name} · PLATFORM ${o.plat}`, sub: `<i class="sw" style="background:${esc(o.col)}"></i> ${esc(o.line)} · leaves in ${mmss(o.dep - now)} · ${o.km} km, ${mmss(o.ride)} · $${st.fare}`, run: () => { sendAction({ t: 'rail', op: 'go', to: o.key }); closeMenu(); } }));
    items.push({ key: 'Esc', label: 'CLOSE', run: () => closeMenu() });
    return items;
  }
  if (s.rail) {
    const R = s.rail;
    if (R.phase === 'ticket') items.push({ key: '0', label: 'CANCEL TICKET', sub: `Refund $${R.fare}`, run: () => sendAction({ t: 'rail', op: 'cancel' }) });
    items.push({ key: 'S', label: R.phase === 'ticket' ? 'SKIP THE TRIP' : 'SKIP THE RIDE', sub: `Arrive on the platform at ${esc(R.toName)} now`, run: () => sendAction({ t: 'rail', op: 'skip' }) });
  }
  if (game.menuOpen === 'garage') {
    const g = s.garage || [];
    g.forEach((c, i) => items.push({ key: String(i + 1), label: `DELIVER · ${TYPES[c.type]?.label || c.type}`, sub: `<i class="sw" style="background:${esc(c.color)}"></i> ${WHEEL_STYLES[c.wheel | 0]} wheels`, run: () => sendAction({ t: 'garage', op: 'deliver', i }) }));
    if (!g.length) items.push({ key: '–', label: 'GARAGE EMPTY', sub: 'Buy a car at a dealer or any mechanic’s pad (green wrench)', run: null });
    if (s.sale) items.push({ key: 'B', label: `BUY THIS ${s.sale.label.toUpperCase()} · $${s.sale.price}`, sub: `From the dealer · ${g.length}/${GARAGE_LIMIT} slots used`, run: () => sendAction({ t: 'garage', op: 'buy' }) });
    if (s.mech && s.mech.canGarage) {
      items.push({ key: 'B', label: s.mech.owned ? 'ALREADY YOURS' : `BUY THIS CAR · $${s.mech.price}`, sub: `${g.length}/${GARAGE_LIMIT} slots used`, run: s.mech.owned ? null : () => sendAction({ t: 'garage', op: 'buy' }) });
      items.push({ key: 'P', label: 'RESPRAY · $120', sub: PAINT_SHOP.map((c, i) => `<i class="sw${i === paintPick ? ' on' : ''}" style="background:${c}"></i>`).join('') + ' ← → to choose', run: () => sendAction({ t: 'garage', op: 'paint', c: paintPick }) });
      items.push({ key: 'W', label: 'SWAP WHEELS · $80', sub: `Next: ${WHEEL_STYLES[((v?.wheel | 0) + 1) % WHEEL_STYLES.length]}`, run: () => sendAction({ t: 'garage', op: 'wheels' }) });
    }
    items.push({ key: 'Esc', label: 'BACK', run: () => { game.menuOpen = 'main'; } });
    return items;
  }
  if (game.menuOpen === 'quick') {   // (v21.34) the phone's second page: every one-key action, so the pad reaches them all
    for (const q of QUICK) items.push({ key: q.key, label: q.label, run: () => { closeMenu(); pressKey(q.code); } });
    items.push({ key: 'Esc', label: 'BACK', run: () => { game.menuOpen = 'main'; } });
    return items;
  }
  // the journal: where the story stands (read-only rows), then the garage
  const C = s.campaign;
  if (C) {
    const sv = C.grid.services, st = x => x === 'online' ? 'ON' : x === 'limited' ? 'LIMITED' : 'OFF';
    if (C.chapterName) items.push({ key: '§', label: `CHAPTER ${C.chapter} · ${esc(C.chapterName)}`, sub: '', run: null });   // (v22.5)
    items.push({ key: '◆', label: C.title, sub: esc(C.brief), run: null });
    items.push({ key: '⚡', label: `POWER · ${C.grid.label}`, sub: `RADIO ${st(sv.radio)} · WORKSHOPS ${st(sv.workshop)} · FUEL ${st(sv.fuel)} · TRANSIT ${st(sv.transit)}`, run: null });
    if (C.rank) items.push({ key: 'e⁻', label: `ELECTRON · ${C.callsign ? esc(C.callsign.toUpperCase()) + ' · ' : ''}RANK ${C.rank}`, sub: `FEEDERS LOCKED IN · ${C.locked.length ? esc(C.locked.join(' · ').toUpperCase()) : 'NONE YET'}`, run: null });   // (v22.3)
    if (C.lease) items.push({ key: '⏳', label: `BORROWED POWER · ${leaseText(C.lease)} LEFT`, sub: 'THE SOCIETY OF WATT DIVERTED THIS. IT RUNS OUT. LEARN FAST.', run: null });
    if (C.access.length || C.equipment.length) items.push({ key: '▣', label: 'ACCESS & GEAR', sub: esc([...C.access, ...C.equipment].map(x => x.replace(/-/g, ' ')).join(' · ')), run: null });
  }
  items.push({ key: '1', label: 'GARAGE', sub: `${(s.garage || []).length} car${(s.garage || []).length === 1 ? '' : 's'} owned${s.mech ? ' · on a mechanic pad' : s.sale ? ` · buy this car $${s.sale.price}` : ''}`, run: () => { game.menuOpen = 'garage'; } });
  items.push({ key: '2', label: 'QUICK', sub: 'Tow · skip the hour · drop a pin · radio presets · mute · settings', run: () => { game.menuOpen = 'quick'; } });
  return items;
}
let paintPick = 0;
function renderMenu() {
  const items = menuItems();
  let k = 0; const sel = pad.on ? game.menuSel : -1;
  game.setHTML('actMenuBody', items.map(it => `<button class="menuitem${it.run ? '' : ' off'}${it.run && k++ === sel ? ' sel' : ''}" data-k="${esc(it.key)}"><kbd>${esc(it.key)}</kbd><span><b>${esc(it.label)}</b>${it.sub ? `<small>${it.sub}</small>` : ''}</span></button>`).join(''));
  game.setText('actMenuTitle', game.menuOpen === 'garage' ? 'GARAGE' : game.menuOpen === 'quick' ? 'QUICK' : game.menuOpen === 'rail' ? `TICKETS · ${game.status.station ? game.status.station.name : ''}` : 'JOURNAL');
}
function openMenu(which) { game.menuOpen = which; game.menuSel = 0; $('actMenu').classList.remove('hidden'); game.textCache.delete('h:actMenuBody'); renderMenu(); if (document.pointerLockElement) document.exitPointerLock?.(); }
function closeMenu() { game.menuOpen = null; $('actMenu').classList.add('hidden'); }
function menuKey(code) {
  if (code === 'Escape' || code === 'KeyJ') { if ((game.menuOpen === 'garage' || game.menuOpen === 'quick') && code === 'Escape') { game.menuOpen = 'main'; renderMenu(); } else closeMenu(); return true; }
  if (game.menuOpen === 'garage' && (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'KeyA' || code === 'KeyD')) { paintPick = (paintPick + (code === 'ArrowLeft' || code === 'KeyA' ? -1 : 1) + PAINT_SHOP.length) % PAINT_SHOP.length; game.textCache.delete('h:actMenuBody'); renderMenu(); return true; }
  const key = code.startsWith('Digit') ? code.slice(5) : code.startsWith('Key') ? code.slice(3) : code;
  const it = menuItems().find(i => i.key === key);
  if (it && it.run) runMenuItem(it);
  return true;
}
// after an item: a page of its own (main, garage) is drawn again; a page change shows the new page; the QUICK page closes
function runMenuItem(it) {
  const before = game.menuOpen; it.run(); if (!game.menuOpen) return;
  if (game.menuOpen !== before) game.menuSel = 0;
  if (game.menuOpen === before && before !== 'main' && before !== 'garage') closeMenu(); else { game.textCache.delete('h:actMenuBody'); renderMenu(); }
}
$('actMenuBody').addEventListener('click', e => { const b = e.target.closest('.menuitem'); if (!b) return; const k = b.dataset.k; menuKey(k === 'Esc' ? 'Escape' : /^\d$/.test(k) ? 'Digit' + k : 'Key' + k); });
$('actMenuClose').addEventListener('click', closeMenu);
// (v22.9) Q: a pin on the map where the camera is looking (the view ray marched to the ground), or just ahead;
// the GPS then routes to it like the big map's pin. Q again with a pin set clears it.
function dropPin() {
  if (game.gps && game.gps.kind === 'pin') { game.clearGps(); toast('Pin cleared.'); return; }
  const c = cameraState(), dirx = Math.cos(c.yaw), diry = Math.sin(c.yaw), slope = Math.tan(clamp(c.pitch - .05, -.6, .3)), q = viewVeh() || game.me;
  let x = c.x, y = c.y, z = c.z, hit = null;
  for (let i = 0; i < 160; i++) { x += dirx * 40; y += diry * 40; z += slope * 40; if (z < groundZ(x, y)) { hit = { x, y }; break; } }
  if (!hit || Math.hypot(hit.x - q.x, hit.y - q.y) < 200) hit = { x: q.x + dirx * 600, y: q.y + diry * 600 };   // (the GPS counts 140 as arrived)
  game.setGps({ kind: 'pin', name: 'Pin · ' + game.placeName(hit.x, hit.y), x: hit.x, y: hit.y });
}
return {
  mmss, menuItems, renderMenu, openMenu, menuKey, runMenuItem, dropPin
};
}
