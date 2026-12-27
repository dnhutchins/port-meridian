// Port Meridian — the lessons' and the fights' places, drawn (split from game.js in v22.12, docs/PANELS-DESIGN.md): the
// substation, the street cabinets, the cable's markers, and the yards with their guards, drones and fences.
import * as W from '#engine/world';
import * as Pl from './places.js';
import { lessonSites, farSites, siteOf } from './lessons.js';
const { clamp, groundZ } = W;

export function createFightSites(game) {
const {
  shadeN, fp, inFrustum, prismW, ellipsoidW, worldBox, nowS, drawPerson, at
} = game;
// ===========================================================================
// LESSON SITES (v21.33) — the substation, the two street cabinets and the buried cable's markers, where
// lessons.js says they are (worked out from the spawn town, the same in the sim). Drawn each frame near the
// camera: a few dozen boxes.
// ===========================================================================
let lessonS = null;
function lessonSitesReady() { if (!lessonS && Pl.relaySite()) lessonS = lessonSites(); return lessonS; }
const cableStrength = d => clamp(1 - (d - 25) / 375, 0, 1);   // full within 2.5 m of the cable, nothing past 40 m
function lessonCabinetNear() {
  const C = game.status.campaign, S = lessonSitesReady(); if (!C || !S || game.me.inside || game.currentVehicle) return null;
  const site = C.fightAt && C.fightAt !== 'farx' && C.fightAt !== 'switchyard' && S[C.fightAt];
  const c = C.mission === 'continuity-trace' ? S.cabinets.residential : C.mission === 'resistance-load' ? S.cabinets.commerce : C.mission === 'short-fence' && S.civic ? S.civic.panel : C.mission === 'interlock' ? siteOf('annexpanel') : C.mission === 'teach' ? siteOf('cabin')?.panel : site && C.raid === 'won' ? site.panel : null;
  return c && Math.hypot(game.me.x - c.x, game.me.y - c.y) <= 30 ? c : null;
}
function drawCabinet(q, live, night) {
  const g = groundZ(q.x, q.y);
  worldBox(q, q.a, 6, 14, g, g + 15, '#3d6a4b', '#335a40');
  worldBox(at(q, q.a, 3.1), q.a, .4, 12.4, g + 1.5, g + 13.5, '#46795a');   // the doors
  worldBox(at(q, q.a, 3.4, -4), q.a, .5, 1, g + 7, g + 9, '#c8ccd0');       // the handle
  worldBox(at(q, q.a, 3.2, 3), q.a, .3, 4, g + 10.5, g + 12.5, '#e6d24a');  // the warning label
  if (live) { game.emitLevel = 200; worldBox(at(q, q.a, 3.4, 5), q.a, .4, 1.2, g + 13, g + 14, (nowS() % 1.2) < .6 ? '#ffb23e' : '#5a3a10'); game.emitLevel = 0; }
}
// a van: a box body and a lower cab at one end (`stripe`: a line along its sides)
function drawVan(q, ang, L, Wd, H, g, body, top, cab, stripe) {
  const ca = Math.cos(ang), sa = Math.sin(ang), at2 = (u, v) => ({ x: q.x + ca * u - sa * v, y: q.y + sa * u + ca * v });
  worldBox(at2(-L * .12, 0), ang, L * .76, Wd, g + 3, g + H, body, top);
  worldBox(at2(L * .38, 0), ang, L * .24, Wd, g + 3, g + H * .7, body, cab);
  worldBox(at2(L * .5, 0), ang, .4, Wd * .8, g + H * .4, g + H * .66, '#111418');
  for (const f of [-.32, .32]) for (const s2 of [-1, 1]) worldBox(at2(L * f, s2 * Wd * .5), ang, 6, 1.2, g, g + 6, '#141414');
  for (const s2 of stripe[1]) worldBox(at2(-L * .12, s2 * Wd * .505), ang, L * .5, .2, g + H * .45, g + H * .62, stripe[0]);
}
// (v23.7) at ANNEX: the door's panel behind the hall, and Pascal's van in the field before the fence, once Harold has said so
function drawAnnexYard(c, night) {
  const C = game.status.campaign; if (!C || !C.annex || Math.abs(C.annex.x - c.x) > 5000 || Math.abs(C.annex.y - c.y) > 5000) return;
  const A = Pl.annexSite(), near = q => Math.abs(q.x - c.x) < 2200 && Math.abs(q.y - c.y) < 2200 && inFrustum(q.x, q.y, 60); if (!A) return;
  if (near(A.panel)) {
    const q = A.panel, g = groundZ(q.x, q.y); drawCabinet(q, C.mission === 'interlock', night);
    game.emitLevel = 190; for (let i = 0; i < 6; i++) worldBox(at(q, q.a, 3.4, -4.5 + i * 1.8), q.a, .4, .9, g + 5, g + 5.9, i % 3 ? '#ffb23e' : '#39ff9c'); game.emitLevel = 0;
  }
  if (C.done.includes('out-there') && near(A.van.at)) {
    const V = A.van.at, g = groundZ(V.x, V.y), VN = Pl.VAN; drawVan(V, V.a, VN.L, VN.W, VN.H, g, '#6f7f5a', '#7c8c66', '#7c8c66', ['#d9d2b8', [-1, 1]]);
    game.emitLevel = night ? 220 : 60; worldBox(at(V, V.a, -8, VN.W * .51), V.a, 9, .3, g + 17, g + 21, '#ffd9a0'); worldBox(at(V, V.a, -8, -VN.W * .51), V.a, 9, .3, g + 17, g + 21, '#ffd9a0'); game.emitLevel = 0;   // someone is at home
    worldBox(at(V, V.a, -20, 5), V.a, 1.4, 1.4, g + VN.H, g + VN.H + 7, '#3a3f44');   // the stove's pipe
  }
}
function drawSubstation(S, night) {
  const B = S.substation, g = groundZ(B.cx, B.cy), x0 = B.x + 4, y0 = B.y + 4, x1 = B.x + B.w - 4, y1 = B.y + B.h - 4;
  fp([{ x: x0, y: y0, z: g + 1.5 }, { x: x1, y: y0, z: g + 1.5 }, { x: x1, y: y1, z: g + 1.5 }, { x: x0, y: y1, z: g + 1.5 }], '#77736b');   // gravel
  // the chain-link fence: posts, a top rail and see-through mesh, with a gap for the gate on the street side
  const G = B.gate, gx = clamp(G ? G.x : B.cx, x0, x1), gy = clamp(G ? G.y : B.cy, y0, y1);
  const sides = [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]];
  for (const [ax, ay, bx, by] of sides) {
    const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / 30)), ux = (bx - ax) / L, uy = (by - ay) / L, ang = Math.atan2(uy, ux);
    for (let i = 0; i < n; i++) {
      const sx = ax + ux * L * i / n, sy = ay + uy * L * i / n, ex = ax + ux * L * (i + 1) / n, ey = ay + uy * L * (i + 1) / n, mx = (sx + ex) / 2, my = (sy + ey) / 2;
      worldBox({ x: sx, y: sy }, ang, 1.2, 1.2, g, g + 24, '#8c9196');
      if (Math.hypot(mx - gx, my - gy) < 22) continue;   // the gate
      worldBox({ x: mx, y: my }, ang, L / n, .6, g + 23, g + 24, '#8c9196');
      fp([{ x: sx, y: sy, z: g + 1 }, { x: ex, y: ey, z: g + 1 }, { x: ex, y: ey, z: g + 23 }, { x: sx, y: sy, z: g + 23 }], 'rgba(150,156,162,.28)');
    }
    // a warning sign on each side
    worldBox({ x: (ax + bx) / 2 - uy * .8, y: (ay + by) / 2 + ux * .8 }, ang, 7, .4, g + 12, g + 18, '#e6d24a');
  }
  // two transformers with radiator fins and bushings, a steel gantry, and the control hut
  const T = [[B.cx - B.w * .18, B.cy - B.h * .08], [B.cx + B.w * .12, B.cy - B.h * .08]];
  for (const [tx, ty] of T) {
    const p = { x: tx, y: ty };
    worldBox(p, 0, 20, 15, g, g + 2, '#9a9892');
    worldBox(p, 0, 17, 12, g + 2, g + 21, '#7b8879', '#6a7668');
    for (const o of [-6, -2, 2, 6]) { worldBox({ x: tx + o, y: ty - 7.6 }, 0, 1, 3, g + 4, g + 18, '#6f7b6d'); worldBox({ x: tx + o, y: ty + 7.6 }, 0, 1, 3, g + 4, g + 18, '#6f7b6d'); }
    for (const o of [-5, 0, 5]) { worldBox({ x: tx + o, y: ty }, 0, 1.6, 1.6, g + 21, g + 29, '#8a4f32'); worldBox({ x: tx + o, y: ty }, 0, 2.4, 2.4, g + 29, g + 30, '#c9c9c4'); }
  }
  const gxA = B.cx + B.w * .32;
  for (const o of [-1, 1]) worldBox({ x: gxA, y: B.cy + o * B.h * .3 }, 0, 2, 2, g, g + 46, '#8b9096');
  worldBox({ x: gxA, y: B.cy }, Math.PI / 2, B.h * .6 + 2, 2, g + 42, g + 45, '#8b9096');
  for (const o of [-.15, 0, .15]) worldBox({ x: gxA, y: B.cy + o * B.h }, 0, 1.4, 1.4, g + 34, g + 42, '#8a4f32');
  const hut = { x: B.cx - B.w * .2, y: B.cy + B.h * .3 };
  worldBox(hut, 0, 34, 20, g, g + 26, '#b5ae9f', '#55585b');
  worldBox({ x: hut.x, y: hut.y - 10.2 }, 0, 8, .4, g, g + 20, '#59626b');   // the door
  if (night) { game.emitLevel = 220; worldBox({ x: hut.x, y: hut.y - 10.6 }, 0, 3, 1, g + 21, g + 22.5, '#ffe2a0'); game.emitLevel = 0; }
}
// (v24.12) the small machine: a cream case on a trestle, a round screen, a lead to the wall; and the chair that belongs beside it
function drawMachine(q, g, down, ask) {
  const t = nowS(); for (const s of [-1, 1]) worldBox(at(q, q.a, 0, s * 4.4), q.a, 6, 1, g, g + 7, '#6b4a2e'); worldBox(q, q.a, 8, 12, g + 7, g + 8, '#7d5a3a');
  worldBox(q, q.a, 6.4, 9.4, g + 8, g + (down ? 15 : 17), '#d9d0b6', '#e6dec6'); worldBox(at(q, q.a, 3.3, -1), q.a, .4, 6, g + 10, g + 15.6, '#1a211c');
  worldBox(at(q, q.a, 3.4, 3.4), q.a, .5, 1, g + 11, g + 12, '#6b6f75'); worldBox(at(q, q.a, -1, 2), q.a, 1, 1, g + 17, g + 21, '#6b6f75');
  if (down) return;
  game.emitLevel = 230; for (let i = 0; i < (ask ? 4 : 3); i++) worldBox(at(q, q.a, 3.6, -1.4 + (i % 2) * .3), q.a, .3, i === 3 ? 2.2 : 4 - i * .7, g + 14.2 - i * 1.2, g + 14.8 - i * 1.2, i === 3 && t % 1.2 < .6 ? '#ffb23e' : '#8dffb0');
  worldBox(at(q, q.a, 3.6, 3.4), q.a, .5, .9, g + 13.4, g + 14.3, t % 2 < 1 ? '#39ff9c' : '#1a6a40'); game.emitLevel = 0;
}
function drawChair(q, g) {
  worldBox(q, q.a, 5, 5, g + 5, g + 5.8, '#7a5636'); worldBox(at(q, q.a, -2.3), q.a, .7, 5, g + 5.8, g + 12, '#7a5636');
  for (const u of [-2, 2]) for (const v of [-2, 2]) worldBox(at(q, q.a, u, v), q.a, .8, .8, g, g + 5, '#5b3f28');
}
const HAROLD = { who: 'harold-porch', ri: 9171, figure: 'cast-harold', body: 'person-c', face: 1, shirt: '#ff7a1a', pants: '#232a36', skin: '#c9946c', hair: '#b8bcc6', phase: 0, speed: 0, panic: 0, down: 0 };
const OHM = { who: 'ohm-chair', ri: 9310, figure: 'cast-ohm', body: 'person-c', face: 1, shirt: '#3d5fa8', pants: '#3a3226', skin: '#d6a47e', hair: '#5a4632', phase: 0, speed: 0, panic: 0, down: 0 }, GILBERT = { who: 'gilbert-yard', ri: 9907, figure: 'cast-gilbert', body: 'person-b', face: 1, shirt: '#8f7a52', pants: '#2f3136', skin: '#b98662', hair: '#f0ece4', phase: 0, speed: 0, panic: 0, down: 0 };
function drawCabinYard(c, night) {
  const C = game.status.campaign; if (!C || C.chapter !== 6) return;
  const A = Pl.cabinSite(), near = q => Math.abs(q.x - c.x) < 2200 && Math.abs(q.y - c.y) < 2200 && inFrustum(q.x, q.y, 300);
  if (A && near(A)) {
    const Y = siteOf('cabin'), gone = C.done.includes('same-porch'), M = Y.machine, seat = { ...at(M, M.a, 2, -15), a: M.a };
    drawFightSite({ ...Y, parts: Y.parts.filter(p => p.kind !== 'van' || C.mission === 'stand-by') }, 'cabin', night);
    if (!gone && !game.cb.on) drawMachine(M, groundZ(M.x, M.y), false);
    if (!gone) drawChair(seat, groundZ(seat.x, seat.y));
    // Gilbert by the machine while you teach it; from the last scene on Gilbert and Harold, on the one porch
    if (C.mission === 'teach' || C.mission === 'same-porch' || gone) drawPerson(Object.assign(GILBERT, { x: Y.meet.x, y: Y.meet.y, a: C.mission === 'teach' ? Math.atan2(M.y - Y.meet.y, M.x - Y.meet.x) : Y.meet.a + (gone ? .5 : 0) }), 2);
    if (gone) { const h = at(Y.meet, Y.meet.a, 3, 16); drawPerson(Object.assign(HAROLD, { x: h.x, y: h.y, a: Y.meet.a - .5 }), 2); }
  }
  if (C.done.includes('same-porch')) {
    const q = siteOf('street'); if (!q || !near(q)) return; const g = groundZ(q.x, q.y), s = q.chair;
    drawMachine(q, g, false, C.done.includes('one-street')); drawChair(s, groundZ(s.x, s.y));
    const o = at(s, s.a, 7); drawPerson(Object.assign(OHM, { x: o.x, y: o.y, a: Math.atan2(q.y - o.y, q.x - o.x) }), 2);
  }
}
function drawLessonSites(c, night) {
  const S = lessonSitesReady(); if (!S) return;
  drawAnnexYard(c, night);   // (v23.7)
  drawCabinYard(c, night);   // (v24.12)
  const near = (x, y, r) => Math.abs(x - c.x) < r && Math.abs(y - c.y) < r && inFrustum(x, y, 60);
  if (S.substation && near(S.substation.cx, S.substation.cy, 2600)) drawSubstation(S, night);
  for (const key of ['raid', 'plant', 'civic']) if (S[key] && near(S[key].cx, S[key].cy, 2600)) drawFightSite(S[key], key, night);   // (v22.2: lesson 4's plant too)
  const M = game.status.campaign && game.status.campaign.mission;
  if (M === 'far-road' || M === 'far-fight') { const F = farSites(); if (F && near(F.farx.cx, F.farx.cy, 2600)) drawFightSite(F.farx, 'farx', night); }   // (v22.7) the closed street, once the next city is built
  if (S.switchyard && (M === 'route-done' || M === 'switch-yard') && near(S.switchyard.cx, S.switchyard.cy, 2600)) drawFightSite(S.switchyard, 'switchyard', night);   // (v22.16) the switching centre's forecourt
  for (const [k, q] of Object.entries(S.cabinets)) if (q && near(q.x, q.y, 1800)) drawCabinet(q, (k === 'residential' && M === 'continuity-trace') || (k === 'commerce' && M === 'resistance-load'), night);
  for (const q of S.markers || []) if (near(q.x, q.y, 1500)) {
    const g = groundZ(q.x, q.y);
    worldBox(q, q.a, 1.6, 1.6, g, g + 9, '#e8e4da');
    if (night) game.emitLevel = 90; worldBox(q, q.a, 1.9, 1.9, g + 9, g + 11.5, '#ff7a1a'); game.emitLevel = 0;
  }
}
// ===========================================================================
// THE REGIONAL SUBSTATION AND FIGHTS (v22.0, docs/COMBAT-DESIGN.md) — the yard is drawn from lessons.js's parts (the
// sim's grid comes from the same ones); its guards stand at their posts until the fight; the fight itself is the sim's
// (status.combat) and this draws it: the raised camera, the grid, the fighters, the bolts, the HUD and the controls.
// ===========================================================================
const GUARD_LOOK = [
  { ri: 9411, figure: 'officer', shirt: '#1e2a3a', pants: '#171c24', skin: '#c9946c', hair: '#1c1612' },
  { ri: 9433, figure: 'officer', shirt: '#1e2a3a', pants: '#171c24', skin: '#6b4430', hair: '#2a2018' }
];
function drawDrone(x, y, z, a, down, own) {
  const t = nowS(), q = { x, y }, tilt = down ? .5 : 0;
  worldBox(q, a, 7, 7, z, z + 2.4, '#2a2f36', '#3a414a');
  for (const k of [0, 1, 2, 3]) {
    const ang = a + Math.PI / 4 + k * Math.PI / 2, ax = x + Math.cos(ang) * 6, ay = y + Math.sin(ang) * 6;
    worldBox({ x: (x + ax) / 2, y: (y + ay) / 2 }, ang, 6, 1, z + 1, z + 1.8, '#3a414a');
    const r = 3.6, n = 10, pts = []; for (let i = 0; i < n; i++) { const b = i / n * Math.PI * 2; pts.push({ x: ax + Math.cos(b) * r, y: ay + Math.sin(b) * r, z: z + 2.6 + (down ? tilt * Math.cos(b) : 0) }); }
    fp(pts, down ? '#30353c' : 'rgba(170,180,190,.35)');
  }
  if (!down) { game.emitLevel = 255; worldBox(at(q, a, 3.6), a, .6, 2.4, z + .6, z + 1.8, (t % .8) < .4 ? '#ff3b3b' : '#9a1010'); game.emitLevel = 0; }
}
// (v22.2) the jammer: a drone with a mast, its tip pulsing magenta while it jams
function drawJammer(x, y, z, a, down) {
  drawDrone(x, y, z, a, down);
  worldBox({ x, y }, a, 1, 1, z + 2.4, z + (down ? 4 : 9), '#3a414a');
  if (!down) { game.emitLevel = 255; worldBox({ x, y }, a, 2.2, 2.2, z + 9, z + 10.6, (nowS() % .6) < .3 ? '#ff2bd6' : '#7a1466'); game.emitLevel = 0; }
}
// (v22.16) the watch camera on its mast: the head turns to you, its light red while it works
function drawCamera(x, y, down) {
  const q = { x, y }, I = game.me.inside, g = I ? 0 : groundZ(x, y), h = g + (I ? 24 : 34), a = down ? .4 : game.cb.on ? Math.atan2((I ? game.me.iy : game.me.y) - y, (I ? game.me.ix : game.me.x) - x)   // (v24.11: inside, on the floor, and under the ceiling)
    : Math.sin(nowS() * .5) * 1.2 + x;
  worldBox(q, 0, 8, 8, g, g + 1.6, '#6f747a'); worldBox(q, 0, 2, 2, g + 1.6, h, '#8b9096'); worldBox(q, a, 3, 3, h, h + 1.4, '#3a414a');
  const c = at(q, a, 1.5); worldBox(c, a, 8, 4, h + (down ? -1.6 : 1.4), h + (down ? 2 : 5), '#d5d9dc', '#e6e9eb'); worldBox(at(c, a, 4.3), a, .8, 3, h + (down ? -1 : 2), h + (down ? 1.4 : 4.4), '#0c0f13');
  if (!down) { game.emitLevel = 255; worldBox(at(c, a, 4.4, 1.2), a, 1, .9, h + 4.2, h + 5.1, (nowS() % 1) < .6 ? '#ff3b3b' : '#7a1010'); game.emitLevel = 0; }
}
const drawFlyer = (kind, x, y, z, a, down) => kind === 'camera' ? drawCamera(x, y, down) : kind === 'jammer' ? drawJammer(x, y, z, a, down) : drawDrone(x, y, z, a, down);
// (v23.8) a tender: a low tracked body, an arm with a lamp at its end, a tray of parts; stopped, the arm lies down
function drawTender(x, y, z, a, down) {
  const q = { x, y }, t = nowS(), lift = down ? 0 : Math.sin(t * 1.7 + x) * 1.2;
  for (const s of [-1, 1]) worldBox(at(q, a, 0, s * 4.6), a, 13, 2.6, z, z + 3.6, '#1b1e22', '#25292e');
  worldBox(q, a, 11, 7, z + 2, z + 6.4, '#b98a2e', '#caa044'); worldBox(at(q, a, -3), a, 4.4, 6, z + 6.4, z + 8, '#5b6268', '#6b7278');
  if (down) { worldBox(at(q, a, 7), a, 9, 1.4, z + 5, z + 6.4, '#8b949b'); return; }
  worldBox(at(q, a, 2.6), a, 1.8, 1.8, z + 6.4, z + 13 + lift, '#8b949b'); worldBox(at(q, a, 6), a, 8, 1.4, z + 12 + lift, z + 13.4 + lift, '#8b949b');
  game.emitLevel = 240; worldBox(at(q, a, 10), a, 1.6, 2.2, z + 10.6 + lift, z + 12.4 + lift, (t % 1.4) < .7 ? '#7fe0a0' : '#2f8a4c'); game.emitLevel = 0;
}
// the hall's machines at their posts, or lying where they fell
function drawHallPosts(H) {
  const t = nowS();
  for (const q of H.list) if (q.kind === 'tender') drawTender(q.x, q.y, 0, H.up ? Math.sin(t * .3) : .4, !H.up);
    else if (q.kind === 'guard') drawGuard(q.id, q.x, q.y, Math.PI / 2 + (H.up ? Math.sin(t * .4 + q.x) * .7 : 0), !H.up, GUARD_LOOK[q.id === 'g1' ? 0 : 1], false, 0);   // (v24.11)
    else drawFlyer(q.kind, q.x + (H.up && q.kind !== 'camera' ? Math.cos(t * .5 + q.y) * 5 : 0), q.y + (H.up && q.kind !== 'camera' ? Math.sin(t * .5 + q.x) * 5 : 0), H.up ? 18 + Math.sin(t * 2 + q.x) * 1.2 : 1, t * .3, !H.up);
}
const FLYERS = new Set(['drone', 'jammer', 'camera']);   // the machines: drawn here, SHORTED rather than stunned
// (v22.3) the operator's fence round City Hall's plaza: mesh panels on posts; live, it hums and sparks at the joints
function drawCivicSite(R, C, night) {
  if (!CIVIC_FENCE.has(C.mission)) return;
  const live = CIVIC_LIVE.has(C.mission), t = nowS();
  for (const f of R.fence) {
    const L = Math.hypot(f.bx - f.ax, f.by - f.ay); if (L < 1) continue;
    const n = Math.max(1, Math.round(L / 30)), ux = (f.bx - f.ax) / L, uy = (f.by - f.ay) / L, ang = Math.atan2(uy, ux), g = groundZ((f.ax + f.bx) / 2, (f.ay + f.by) / 2);
    for (let i = 0; i <= n; i++) { const q = { x: f.ax + ux * L * i / n, y: f.ay + uy * L * i / n }; worldBox(q, ang, 1.4, 1.4, g, g + 24, '#6f747a'); worldBox(q, ang, 3, 1.2, g + 23, g + 25, '#2a2e33'); }
    fp([{ x: f.ax, y: f.ay, z: g + 1 }, { x: f.bx, y: f.by, z: g + 1 }, { x: f.bx, y: f.by, z: g + 22 }, { x: f.ax, y: f.ay, z: g + 22 }], live ? 'rgba(120,200,255,.26)' : 'rgba(130,136,142,.22)');
    for (const z of [8, 15, 22]) { if (live) game.emitLevel = 140; worldBox({ x: (f.ax + f.bx) / 2, y: (f.ay + f.by) / 2 }, ang, L, .4, g + z - .3, g + z + .3, live ? '#7fd4ff' : '#4c5258'); game.emitLevel = 0; }
    if (live && L > 60) { const k = Math.floor(t * 3 + f.ax) % (n + 1), q = { x: f.ax + ux * L * k / n, y: f.ay + uy * L * k / n }; game.emitLevel = 255; worldBox(q, ang, 2.6, 2.6, g + 21, g + 23.6, (t * 7 % 1) < .5 ? '#e8f8ff' : '#62c8ff'); game.emitLevel = 0; }
    // the warning plates on the long runs
    if (L > 120) { const m = { x: (f.ax + f.bx) / 2 - uy * .8, y: (f.ay + f.by) / 2 + ux * .8 }; worldBox(m, ang, 8, .4, g + 11, g + 17, live ? '#ffd84a' : '#8a7a3a'); }
  }
}
function drawGuard(id, x, y, a, down, look, aim, g = null) {   // g: the floor they stand on, inside
  const p = guardPeds.get(id) || { who: id, phase: 0, speed: 0, panic: 0, down: 0, ...look };
  guardPeds.set(id, p); p.x = x; p.y = y; p.a = a; p.down = down ? 1 : 0; p.speed = 0; if (g === null) { delete p.z; g = groundZ(x, y); } else p.z = g;
  if (inFrustum(x, y, 20)) drawPerson(p, 2);
  if (!down) { const h = at({ x, y }, a, 2.5, 2.2); worldBox(h, a, 6, .9, g + 11, g + 12, '#2c3138'); game.emitLevel = aim ? 255 : 120; worldBox(at(h, a, 3), a, .5, .5, g + 11.2, g + 11.8, '#ff7a1a'); game.emitLevel = 0; }
}
const guardPeds = new Map();
// a fight's site (lesson 3's yard, lesson 4's plant): what lessons.js adds to it (parts the world already draws are
// `keep`), its panel, and its guards at their posts until the fight
const SITE_MISSION = { raid: 'load-raid', plant: 'induction-raid', civic: 'short-raid', farx: 'far-fight', switchyard: 'switch-yard' };
// (v22.3) City Hall's plaza: the operator's things are there from Harold's call; the fence until the fight is won
const CIVIC_LIVE = new Set(['short', 'short-fence']), CIVIC_FENCE = new Set(['short', 'short-fence', 'short-raid']);
function drawFightSite(R, key, night) {
  const g = groundZ(R.cx, R.cy), C = game.status.campaign, mission = SITE_MISSION[key];
  if (key === 'civic') { if (!C || !(C.done.includes('induction-done') || CIVIC_FENCE.has(C.mission))) return; drawCivicSite(R, C, night); }
  if (key === 'raid') fp([{ x: R.x + 4, y: R.y + 4, z: g + 1.4 }, { x: R.x + R.w - 4, y: R.y + 4, z: g + 1.4 }, { x: R.x + R.w - 4, y: R.y + R.h - 4, z: g + 1.4 }, { x: R.x + 4, y: R.y + R.h - 4, z: g + 1.4 }], '#6f6b63');
  if (!R.own && key !== 'civic') for (const f of R.fence) {   // (a lot with a fence of its own keeps it: the game draws that one)
    const L = Math.hypot(f.bx - f.ax, f.by - f.ay), n = Math.max(1, Math.round(L / 30)), ux = (f.bx - f.ax) / L, uy = (f.by - f.ay) / L, ang = Math.atan2(uy, ux);
    for (let i = 0; i <= n; i++) worldBox({ x: f.ax + ux * L * i / n, y: f.ay + uy * L * i / n }, ang, 1.2, 1.2, g, g + 26, '#8c9196');
    const mx = (f.ax + f.bx) / 2, my = (f.ay + f.by) / 2;
    worldBox({ x: mx, y: my }, ang, L, .6, g + 25, g + 26, '#8c9196');
    fp([{ x: f.ax, y: f.ay, z: g + 1 }, { x: f.bx, y: f.by, z: g + 1 }, { x: f.bx, y: f.by, z: g + 25 }, { x: f.ax, y: f.ay, z: g + 25 }], 'rgba(150,156,162,.28)');
    worldBox({ x: mx - uy * .8, y: my + ux * .8 }, ang, 7, .4, g + 12, g + 18, '#e6d24a');
  }
  for (const p of R.parts) {
    if (p.keep) continue;
    const q = { x: p.x + p.w / 2, y: p.y + p.h / 2 };
    if (p.kind === 'transformer') {
      worldBox(q, 0, p.w + 3, p.h + 3, g, g + 2, '#9a9892'); worldBox(q, 0, p.w, p.h, g + 2, g + p.z, '#7b8879', '#6a7668');
      const along = p.w > p.h; for (const o of [-6, -2, 2, 6]) for (const s of [-1, 1]) worldBox(along ? { x: q.x + o, y: q.y + s * (p.h / 2 + .6) } : { x: q.x + s * (p.w / 2 + .6), y: q.y + o }, 0, along ? 1 : 3, along ? 3 : 1, g + 4, g + p.z - 3, '#6f7b6d');
      for (const o of [-5, 0, 5]) { const b = along ? { x: q.x + o, y: q.y } : { x: q.x, y: q.y + o }; worldBox(b, 0, 1.6, 1.6, g + p.z, g + p.z + 8, '#8a4f32'); worldBox(b, 0, 2.4, 2.4, g + p.z + 8, g + p.z + 9, '#c9c9c4'); }
    } else if (p.kind === 'hut') {
      worldBox(q, 0, p.w, p.h, g, g + p.z, '#b5ae9f', '#55585b');
      const d = { x: R.panel.x, y: R.panel.y }, dx = d.x - q.x, dy = d.y - q.y, a = Math.atan2(dy, dx), e = at(q, a, Math.abs(dx) > Math.abs(dy) ? p.w / 2 + .3 : p.h / 2 + .3);
      worldBox(e, a + Math.PI / 2, 8, .4, g, g + 20, '#59626b');
      const won = C && C.raid === 'won'; game.emitLevel = 220; worldBox(at(e, a, .5), a + Math.PI / 2, 3, 1, g + 21, g + 22.5, won && C.mission === mission ? ((nowS() % 1) < .5 ? '#39ff9c' : '#1a6a40') : night ? '#ffe2a0' : '#9a9a8a'); game.emitLevel = 0;
    } else if (p.kind === 'gantry') worldBox(q, 0, p.w, p.h, g, g + p.z, '#8b9096');
    else if (p.kind === 'barrier') { worldBox(q, 0, p.w, p.h, g, g + p.z - 2, '#a9a59b', '#b8b4aa'); worldBox(q, 0, p.w * .8, p.h * .6, g + p.z - 2, g + p.z, '#b8b4aa'); }
    else if (p.kind === 'planter') { worldBox(q, 0, p.w, p.h, g, g + p.z, '#a9a59b', '#b8b4aa'); ellipsoidW({ x: q.x, y: q.y, z: g + p.z + 2 }, [1, 0], [0, 1], p.w * .42, p.h * .42, 6, 8, 3, '#3f6b3a', 0, Math.PI / 2); }
    else if (p.kind === 'bench') { worldBox(q, 0, p.w, p.h, g + 3, g + 4.2, '#6b4a2e'); for (const s of [-1, 1]) worldBox(p.w > p.h ? { x: q.x + s * p.w * .38, y: q.y } : { x: q.x, y: q.y + s * p.h * .38 }, 0, 1.2, 1.2, g, g + 3, '#3a3d40'); }
    else if (p.kind === 'cabinet') { const won = C && C.mission === 'short-fence'; worldBox(q, 0, p.w, p.h, g, g + p.z, '#5d6b62', '#4b574f'); game.emitLevel = 220; worldBox({ x: q.x, y: q.y + p.h / 2 + .3 }, 0, 3, .6, g + p.z - 3, g + p.z - 1.6, won ? ((nowS() % 1) < .5 ? '#ffb23e' : '#6a4a10') : '#3a3a3a'); game.emitLevel = 0; }
    else if (p.kind === 'flood') {
      const lit = C && (CIVIC_LIVE.has(C.mission) || (key === 'farx' && C.mission === 'far-fight') || (key === 'switchyard' && (C.mission === 'route-done' || C.mission === 'switch-yard'))), hz = g + p.z, a = Math.atan2(R.cy - q.y, R.cx - q.x);
      worldBox(q, 0, p.w, p.h, g, hz, '#5a5f66'); worldBox(at(q, a, 3), a, 6, 8, hz - 3, hz + 2, '#2c3036');
      if (lit) { game.emitLevel = 255; worldBox(at(q, a, 6.4), a, .6, 7, hz - 2.4, hz + 1.4, '#fff6d8'); game.emitLevel = 0; const c0 = at(q, a, 90), pts = []; for (let i = 0; i < 16; i++) { const b = i / 16 * Math.PI * 2; pts.push({ x: c0.x + Math.cos(b) * 80, y: c0.y + Math.sin(b) * 80, z: groundZ(c0.x, c0.y) + 1.2 }); } fp(pts, 'rgba(255,246,210,.14)'); }
    }
    else if (p.kind === 'van') {   // (v22.7) the operator's vans across the lanes: a box body, a lower cab at one end
      const along = p.w > p.h; drawVan(q, along ? 0 : Math.PI / 2, along ? p.w : p.h, along ? p.h : p.w, p.z, g, '#2b2f36', '#33383f', '#3a3f47', ['#e6d24a', [1]]);
    }
    else if (p.kind === 'container') {   // (v22.16) a shipping container: ribbed sides, doors at one end, no markings
      const along = p.w > p.h, L = along ? p.w : p.h, Wd = along ? p.h : p.w, ang = along ? 0 : Math.PI / 2, col = ['#3f5f73', '#7a4a34', '#4d6650', '#6b6f75'][Math.abs(Math.round(p.x * 3 + p.y)) % 4];
      worldBox(q, ang, L, Wd, g + .8, g + p.z, col);
      for (let k = -4; k <= 4; k++) for (const s of [-1, 1]) worldBox(at(q, ang, k * L / 9.5, s * (Wd / 2 + .2)), ang, 2.2, .5, g + 2.4, g + p.z - 1.6, k % 2 ? '#2f3a42' : col);
      const e = at(q, ang, L / 2 + .2); for (const s of [-1, 1]) { worldBox(at(e, ang, 0, s * Wd * .25), ang, .5, Wd * .44, g + 2, g + p.z - 1.4, '#59636b'); worldBox(at(e, ang, .5, s * Wd * .1), ang, .5, .6, g + 3, g + p.z - 2.4, '#c3cacf'); }
    }
    else if (p.kind === 'pallet') { for (const s of [-1, 0, 1]) worldBox({ x: q.x, y: q.y + s * p.h * .4 }, 0, p.w, 1.4, g, g + 1.2, '#8a6d48'); worldBox(q, 0, p.w, p.h, g + 1.2, g + 2, '#a5855a'); worldBox(q, 0, p.w * .88, p.h * .88, g + 2, g + p.z, '#8f9aa3', '#a7b1b9'); worldBox(q, 0, p.w * .92, 1, g + 2, g + p.z + .2, '#2c3138'); }
    else if (p.kind === 'wall') { const along = p.w > p.h, n = 9, L = along ? p.w : p.h; for (let k = 0; k < n; k++) { const o = (k - (n - 1) / 2) * L / n, e = along ? { x: q.x + o, y: q.y } : { x: q.x, y: q.y + o }, v = Math.abs(k * 7 + Math.round(p.x)) % 3; worldBox(e, 0, along ? L / n - .5 : p.w - v * .5, along ? p.h - v * .5 : L / n - .5, g - 1, g + p.z - v * .8, ['#7f7d76', '#8b897f', '#74726b'][v]); } }   // (v24.12) a dry-stone wall
    else if (p.kind === 'logs') { const along = p.w > p.h, L = along ? p.w : p.h, D2 = along ? p.h : p.w; for (let r = 0; r < 3; r++) for (let k = 0; k < 3 - (r > 1 ? 1 : 0); k++) { const o = (k - (r > 1 ? .5 : 1)) * D2 / 3.2; worldBox(along ? { x: q.x, y: q.y + o } : { x: q.x + o, y: q.y }, 0, along ? L : D2 / 3.4, along ? D2 / 3.4 : L, g + r * p.z / 3, g + (r + .92) * p.z / 3, ['#6d4f33', '#7d5d3e', '#8a6a48'][(r + k) % 3]); } }
    else if (p.kind === 'trough') { worldBox(q, 0, p.w, p.h, g, g + p.z, '#8b897f'); worldBox(q, 0, p.w - 3, p.h - 3, g + p.z, g + p.z + .2, '#2f4a55'); }
    else if (p.kind === 'crate') worldBox(q, 0, p.w, p.h, g, g + p.z, '#7a6a4f', '#8a7a5c');
    else if (p.kind === 'drum') { prismW({ x: q.x, y: q.y, z: g }, { x: q.x, y: q.y, z: g + p.z }, p.w / 2, p.w / 2, 10, shadeN(0, 0, 1), '#7a5a3a', null, 0, true); }
  }
  // the gantry's beam between its posts (lesson 3's yard)
  const gp = R.parts.filter(p => p.kind === 'gantry'); if (gp.length === 2) { const a = { x: gp[0].x + 1.5, y: gp[0].y + 1.5 }, b = { x: gp[1].x + 1.5, y: gp[1].y + 1.5 }; worldBox({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, Math.atan2(b.y - a.y, b.x - a.x), Math.hypot(b.x - a.x, b.y - a.y) + 2, 2, g + 42, g + 45, '#8b9096'); }
  // the plant's panel: a cabinet in front of the transformer bay, its light blinking green once the plant is quiet
  if (R.bay) {
    const a = Math.atan2(R.panel.y - R.bay.y, R.panel.x - R.bay.x), pg = groundZ(R.panel.x, R.panel.y), won = C && C.fightAt === key && C.raid === 'won';
    worldBox(R.panel, a + Math.PI / 2, 9, 4, pg, pg + 15, '#5d6b62', '#4b574f');
    game.emitLevel = 220; worldBox(at(R.panel, a, 2.2), a + Math.PI / 2, 2.4, .6, pg + 12, pg + 13.4, won && C.mission === mission ? ((nowS() % 1) < .5 ? '#39ff9c' : '#1a6a40') : night ? '#ff7a3a' : '#9a6a4a'); game.emitLevel = 0;
  }
  // the guards: at their posts before a fight (facing the gate), lying where they fell after it
  if (game.cb.on || !C || C.mission !== mission) return;
  if (C.raid === 'won') { for (const d of game.status.raidDown || []) FLYERS.has(d.kind) ? drawFlyer(d.kind, d.x, d.y, groundZ(d.x, d.y) + 1, 0, true) : drawGuard(d.id, d.x, d.y, 0, true, GUARD_LOOK[d.id === 'g1' ? 0 : 1]); return; }
  for (const q of R.posts) {
    const a = Math.atan2(R.door.y - q.y, R.door.x - q.x) + Math.sin(nowS() * .4 + q.x) * .6;
    if (FLYERS.has(q.kind)) drawFlyer(q.kind, q.x + Math.cos(nowS() * .5 + q.y) * 6, q.y + Math.sin(nowS() * .5 + q.x) * 6, g + 18 + Math.sin(nowS() * 2) * 1.2, nowS() * .3, false);
    else drawGuard(q.id, q.x, q.y, a, false, GUARD_LOOK[q.id === 'g1' ? 0 : 1], false);
  }
}
return {
  lessonSitesReady, cableStrength, lessonCabinetNear, drawLessonSites, GUARD_LOOK, drawFlyer, FLYERS, drawGuard, drawTender, drawHallPosts, drawMachine
};
}
