// Port Meridian — a fight on screen (v22.0; split from game.js in v22.12, docs/PANELS-DESIGN.md). The fight is the sim's
// (status.combat); this is the raised camera, the grid, the fighters, the bolts, the HUD and the controls.
import * as W from '#engine/world';
import { CB_KEYS, CB_CURSOR_KEYS, CB_PAD, camYaw, bestSide, cursorStep, screenToGround, fogBytes } from './combat-ui.js';
import { reach, pathTo, hitChance, coverAgainst, sightOf, shieldOn, KINDS, DROP } from './combat.js';
import { mount, accent } from './mount.js';
import { PAGE } from './fight-page.js';
const { clamp } = W;

// words, the cartridge's: foe(f, at, ground, aim, V) draws an opponent, or what you defend;  high(kind) does it shoot from the air;  down(kind) the word
// when it falls;  tools(V) { arc, baton, pulse, coil } their names, and in a sentence `arcs` and `coils`;  ends(V) { won, lost }
export function createFightView(game, words) {
mount('fight', PAGE);
const {
  canvas, ctx, $, esc, localAvatar, toast, bigText, fp, worldBox, nowS, project, padPrompts, sendAction, sfx, pressKey
} = game;
// ---- the fight on screen
const cb = { on: false, gridStr: '', grid: null, vis: '', seen: '', cursor: { cx: 0, cy: 0 }, tool: 'arc', side: 0, yaw: camYaw(0), seq: 0, anim: new Map(), fx: [], tapAt: null, result: null, hover: null, lastMine: false, view: null };
const CB_CELL = 15, ROOM_SIDE = 2;   // (v23.8) inside, the view is the room's own and doesn't turn: camYaw(2) is ISO_H
// (v22.19) the ground of the fight: the world's, or the mat you stand on in the Underlay
const groundZ = (x, y) => cb.view && (cb.view.under || cb.view.room) ? cb.view.z : W.groundZ(x, y);
const toolName = t => words.tools(cb.view)[t];
function cbFighter(id) { return cb.view && cb.view.fighters.find(f => f.id === id); }
function cbMe() { return cb.view && cb.view.fighters.find(f => f.side === 'player'); }
// the fight as combat.js wants it, from what the client is told (only the opponents in sight; the sim checks the rest)
function cbPseudo() { const V = cb.view; return { grid: cb.grid, fighters: V.fighters.map(f => ({ ...f, tools: f.tools || [] })), ox: V.ox, oy: V.oy }; }
function cbCentre(cx, cy) { const V = cb.view; return { x: V.ox + (cx + .5) * CB_CELL, y: V.oy + (cy + .5) * CB_CELL }; }
function cbPos(f) { const A = cb.anim.get(f.id); return A ? A : { ...cbCentre(f.cx, f.cy), a: f.face, moving: false }; }
function cbStart(C) {
  cb.on = true; cb.seq = 0; cb.anim.clear(); cb.fx.length = 0; cb.result = null; cb.gridStr = ''; cb.vis = cb.seen = '';
  for (const e of C.log) cb.seq = Math.max(cb.seq, e.s);
  const P = C.fighters.find(f => f.side === 'player'); cb.cursor = { cx: P.cx, cy: P.cy };
  cb.side = C.room ? ROOM_SIDE : bestSide(P.cx, P.cy, C.n / 2, C.n / 2); cb.yaw = camYaw(cb.side);
  cb.tool = (P.tools || []).includes('arc') ? 'arc' : 'baton';
  document.body.classList.add('combat'); $('combatHUD').classList.remove('hidden');
  if (document.pointerLockElement) document.exitPointerLock?.();
  game.keys = Object.create(null); game.dragging = false; game.touchSet = ''; sfx.walkie();
}
function cbStop() {
  cb.on = false; cb.view = null; game.GLR.setCombat(null); document.body.classList.remove('combat'); $('combatHUD').classList.add('hidden'); game.touchSet = ''; game.sceneCam = null;
}
function updateCombat(dt) {
  const C = game.status.combat;
  if (!C) { if (cb.on) cbStop(); return; }
  if (!cb.on) cbStart(C);
  cb.view = C;
  if (C.grid !== cb.gridStr) { cb.gridStr = C.grid; cb.grid = Array.from(C.grid, ch => +ch); }
  if (C.vis !== cb.vis || C.seen !== cb.seen) { cb.vis = C.vis; cb.seen = C.seen; game.GLR.setCombat(fogBytes(C.vis, C.seen, C.n), C.n); }
  // what happened since last frame: walks to play, bolts, falls
  for (const e of C.log) {
    if (e.s <= cb.seq) continue; cb.seq = e.s;
    const f = e.id && cbFighter(e.id);
    if (e.k === 'move' && f) { const A = cb.anim.get(e.id) || { ...cbCentre(e.path[0][0], e.path[0][1]), a: f.face }; const prev = cb.anim.get(e.id); A.path = (prev && prev.path ? prev.path : []).concat(e.path.map(([x, y]) => cbCentre(x, y))); A.moving = true; cb.anim.set(e.id, A); }
    else if (e.k === 'shot') {
      const from = f ? cbPos(f) : null, t = cbFighter(e.at), to = t ? cbPos(t) : null;
      if (from && to) cb.fx.push({ k: 'bolt', from, to, hit: e.hit, t: 0, side: f.side, kind: f.kind, tool: e.tool, seed: e.s });
      if (t && t.kind === 'player') cb.fx.push({ k: 'flash', t: 0 });
      cbFloat(to, e.hit ? (e.dmg ? `-${e.dmg}` : 'HIT') : 'MISS', e.hit ? (t && t.side === 'player' ? '#ff6a6a' : '#ffd36b') : '#9fb2c8');
      sfx.walkie(); if (e.hit) sfx.thud(140);
    }
    else if (e.k === 'pulse' && f) { cb.fx.push({ k: 'ring', at: cbPos(f), t: 0 }); sfx.surge(); }
    else if (e.k === 'down' && f) { cbFloat(cbPos(f), f.side === 'player' ? 'DOWN' : words.down(f.kind), '#ff9b5c'); sfx.thud(300); }
    else if (e.k === 'mend' && f) { const t = cbFighter(e.at), at = t && cbPos(t); if (at) { cbFloat(at, e.up ? 'UP AGAIN' : `+${e.n}`, '#7fe0a0'); cb.fx.push({ k: 'ring', at, t: 0, small: true }); } sfx.blip(); }   // (v23.8)
    else if (e.k === 'over' && f) cbFloat(cbPos(f), 'OVERWATCH', '#8ab4ff');
    else if (e.k === 'trap') { cbFloat(cbCentre(e.cx, e.cy), `${toolName('coil')} SET`, accent('cyan')); sfx.blip(); }   // (v22.2)
    else if (e.k === 'sprung') { cbFloat(cbCentre(e.cx, e.cy), 'CAUGHT', accent('cyan')); cb.fx.push({ k: 'ring', at: cbCentre(e.cx, e.cy), t: 0, small: true }); sfx.surge(); }
    else if (e.k === 'stunned' && f) cbFloat(cbPos(f), 'LOSES A TURN', accent('cyan'));
    else if (e.k === 'wave') { bigText(`WAVE ${e.n} OF ${e.of}`, 'cb', 2); sfx.walkie(); }   // (v24.12)
    else if (e.k === 'round') bigText(`ROUND ${e.round}`, 'cb', 1);
    else if (e.k === 'end') { cb.result = e.result; bigText(words.ends(C)[e.result] || 'SLIPPED AWAY', 'cb', 2); }
  }
  // walks: a square every 0.11 s, as the sim paces them
  for (const [id, A] of cb.anim) {
    const f = cbFighter(id); if (!f) { cb.anim.delete(id); continue; }
    if (A.path && A.path.length) {
      const T = A.path[0], dx = T.x - A.x, dy = T.y - A.y, d = Math.hypot(dx, dy), s = dt * CB_CELL / .11;
      if (d > .01) A.a = Math.atan2(dy, dx);
      if (d <= s) { A.x = T.x; A.y = T.y; A.path.shift(); } else { A.x += dx / d * s; A.y += dy / d * s; }
      A.moving = true;
    } else { const c = cbCentre(f.cx, f.cy); A.x = c.x; A.y = c.y; A.moving = false; A.a = f.face; cb.anim.delete(id); }
  }
  for (let i = cb.fx.length - 1; i >= 0; i--) { const F = cb.fx[i]; F.t += dt; if (F.t > (F.k === 'float' ? 1.2 : F.k === 'ring' ? .8 : .45)) cb.fx.splice(i, 1); }
  if (C.mine && !cb.lastMine) { const P = cbMe(); if (P) cb.cursor = cbFirstTarget() || { cx: P.cx, cy: P.cy }; }
  cb.lastMine = C.mine;
  { const want = camYaw(cb.side); let d = want - cb.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); cb.yaw += d * Math.min(1, dt * 6); }
  // the player's figure walks the path; the sim has already put you at its end
  const P = cbMe(); if (P) { const q = cbPos(P); localAvatar.x = q.x; localAvatar.y = q.y; localAvatar.a = q.a; localAvatar.speed = q.moving ? 60 : 0; }
  updateCombatHUD();
}
function cbFloat(at, text, col) { if (at) cb.fx.push({ k: 'float', at: { x: at.x, y: at.y }, text, col, t: 0 }); }
function cbFirstTarget() { const P = cbMe(), S = cbPseudo(); let best = null; for (const f of cb.view.fighters) if (f.side === 'foe' && !f.down) { const ch = hitChance(S, P, f, cb.tool) || 0; if (!best || ch > best.ch) best = { cx: f.cx, cy: f.cy, ch }; } return best && { cx: best.cx, cy: best.cy }; }
// the camera: raised behind the side you look from, 45 degrees down, on the fighter whose turn it is (or the cursor)
function combatCamPose() {
  const V = cb.view, cur = V.turn && V.turn !== '?' ? cbFighter(V.turn) : null, P = cbMe();
  let fx, fy;
  // on your turn the view stays on you; a cursor moved by keys or the pad pulls it halfway (never the mouse's: the
  // square under the pointer would slide as the view moved)
  if (V.mine || !cur) { const q = P ? cbPos(P) : cbCentre(cb.cursor.cx, cb.cursor.cy), c = cb.keyCursor ? cbCentre(cb.cursor.cx, cb.cursor.cy) : q; fx = (c.x + q.x) / 2; fy = (c.y + q.y) / 2; }
  else { const q = cbPos(cur); fx = q.x; fy = q.y; }
  const fz = V.z + 6, dist = 300, pitch = -.82, yaw = cb.yaw, hd = Math.cos(pitch) * dist;
  const focus = { x: fx, y: fy, z: fz };
  return { x: fx - Math.cos(yaw) * hd, y: fy - Math.sin(yaw) * hd, z: fz - Math.sin(pitch) * dist, focus, yaw, pitch, roll: 0 };
}
// the grid, the reach, the path, the cursor and cover, the fighters, the bolts
function drawCombat(c, night) {
  const V = cb.view; if (!V) return;
  const P = cbMe(), S = cbPseudo(), n = V.n, z0 = V.z;
  const gz = (cx, cy) => { const q = cbCentre(cx, cy); return groundZ(q.x, q.y) + .5; };
  const quad = (cx, cy, inset, col, lift = 0) => { const q = cbCentre(cx, cy), h = CB_CELL / 2 - inset, z = gz(cx, cy) + lift; game.matLevel = 254; fp([{ x: q.x - h, y: q.y - h, z }, { x: q.x + h, y: q.y - h, z }, { x: q.x + h, y: q.y + h, z }, { x: q.x - h, y: q.y + h, z }], col, 1, 3); game.matLevel = 0; };
  game.emitLevel = 160;
  // where you can walk this turn: blue for one action point, amber for two
  let R = null;
  // (v22.2) a jammer's field (where the arc caster won't fire), your coil, and where the coil could go
  for (const j of V.fighters) if (j.kind === 'jammer' && !j.down) for (let cy = Math.max(0, j.cy - 3); cy <= Math.min(n - 1, j.cy + 3); cy++) for (let cx = Math.max(0, j.cx - 3); cx <= Math.min(n - 1, j.cx + 3); cx++) if (Math.hypot(cx - j.cx, cy - j.cy) <= 3) quad(cx, cy, 1.6, accent('mag', '.30'), .45);
  for (const t of V.traps || []) { quad(t.cx, t.cy, 3.2, accent('cyan', '.5'), .35); const q = cbCentre(t.cx, t.cy), z = gz(t.cx, t.cy); game.emitLevel = 255; worldBox(q, nowS() * 2, 3, 3, z + .4, z + 1.6, accent('cyan')); game.emitLevel = 160; }
  if (P && V.mine && cb.tool === 'coil') for (let cy = Math.max(0, P.cy - 4); cy <= Math.min(n - 1, P.cy + 4); cy++) for (let cx = Math.max(0, P.cx - 4); cx <= Math.min(n - 1, P.cx + 4); cx++) if (cbCoilOk(P, cx, cy)) quad(cx, cy, 1.2, accent('cyan', '.30'));
  if (P && V.mine && V.opts && cb.tool !== 'coil') {
    R = reach(S, P, P.ap * CB_MOVE);
    for (const [k, cost] of R.cost) { const cx = k % n, cy = Math.floor(k / n); if (cx === P.cx && cy === P.cy) continue; quad(cx, cy, 1.2, cost <= CB_MOVE ? 'rgba(40,170,255,.46)' : 'rgba(255,178,62,.40)'); }
  }
  // (v22.19) a filter's field: who stands in it is harder to hit
  for (const j of V.fighters) { const F = KINDS[j.kind].shield; if (F && !j.down) for (let cy = Math.max(0, j.cy - F[0]); cy <= Math.min(n - 1, j.cy + F[0]); cy++) for (let cx = Math.max(0, j.cx - F[0]); cx <= Math.min(n - 1, j.cx + F[0]); cx++) if (Math.hypot(cx - j.cx, cy - j.cy) <= F[0] && cb.grid[cy * n + cx] !== DROP) quad(cx, cy, 5.2, 'rgba(255,190,205,.55)', .3); }
  // the faint grid over the squares you have seen, and full cover marked dark
  for (let cy = 0; cy < n; cy++) for (let cx = 0; cx < n; cx++) {
    const i = cy * n + cx; if (V.seen[i] !== '1') continue;
    const v = cb.grid[i]; if (v === DROP) continue; if (v === 1) quad(cx, cy, 5.5, 'rgba(255,214,107,.35)', .2);
    else if (!R || !R.cost.has(i)) quad(cx, cy, 6.8, 'rgba(160,200,230,.16)');
  }
  // (v22.16) what the watch camera sees from where it stands (it never moves, nor does the ground: worked out once): a red
  // mark in the square, over the walking colours
  for (const j of V.fighters) if (j.kind === 'camera' && !j.down) {
    if (!cb.watch || cb.watch.grid !== cb.grid) cb.watch = { grid: cb.grid, sees: sightOf(S, j) };
    for (let i = 0; i < n * n; i++) if (cb.watch.sees[i] && V.seen[i] === '1' && cb.grid[i] === 0) quad(i % n, Math.floor(i / n), 5.3, 'rgba(255,60,60,.8)', .3);
  }
  // the path to the cursor, and the cursor (red on an opponent, with your chance)
  const cur = cb.cursor, foe = V.fighters.find(f => f.side === 'foe' && !f.down && f.cx === cur.cx && f.cy === cur.cy);
  if (R && !foe) { const path = pathTo(R, P, cur.cx, cur.cy); if (path) for (const [x, y] of path) quad(x, y, 5.6, 'rgba(230,253,255,.85)', .3); }
  if (V.mine) {
    const col = foe ? '#ff4a5a' : '#e6fdff', q = cbCentre(cur.cx, cur.cy), h = CB_CELL / 2 - .6, z = gz(cur.cx, cur.cy) + .4, w = 1;
    for (const [ax, ay, bx, by] of [[-h, -h, h, -h + w], [-h, h - w, h, h], [-h, -h, -h + w, h], [h - w, -h, h, h]]) fp([{ x: q.x + ax, y: q.y + ay, z }, { x: q.x + bx, y: q.y + ay, z }, { x: q.x + bx, y: q.y + by, z }, { x: q.x + ax, y: q.y + by, z }], col);
    // cover beside the cursor: a short post for half, a tall one for full, on each side that has some
    if (!foe) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = cur.cx + dx, y = cur.cy + dy; if (x < 0 || y < 0 || x >= n || y >= n) continue; const v = cb.grid[y * n + x]; if (!v || v === DROP) continue; worldBox({ x: q.x + dx * (h - 1), y: q.y + dy * (h - 1) }, Math.atan2(dy, dx), 1.2, 7, z, z + (v === 2 ? 14 : 7), v === 2 ? '#39c6ff' : '#ffd36b'); }
  }
  game.emitLevel = 0;
  // the fighters (you are drawn as always, from localAvatar); opponents only as the sim sends them (in sight)
  for (const f of V.fighters) {
    if (f.kind === 'player') continue;
    const q = cbPos(f), g = groundZ(q.x, q.y), aim = V.turn === f.id;
    words.foe(f, q, g, aim, V);
    if (!f.down) { game.emitLevel = 220; for (let i = 0; i < f.max; i++) worldBox({ x: q.x + (i - (f.max - 1) / 2) * 2.2 * Math.cos(cb.yaw + Math.PI / 2), y: q.y + (i - (f.max - 1) / 2) * 2.2 * Math.sin(cb.yaw + Math.PI / 2) }, cb.yaw, 1.6, 1.6, g + 24, g + 25.4, f.side === 'player' ? i < f.hp ? accent('cyan') : '#26323a' : i < f.hp ? '#ff4a5a' : '#3a1418'); game.emitLevel = 0; }
    if (f.over && !f.down) { game.emitLevel = 200; worldBox({ x: q.x, y: q.y }, nowS(), 2, 2, g + 27, g + 29, '#8ab4ff'); game.emitLevel = 0; }
  }
  if (P && P.over) { const q = cbPos(P), g = groundZ(q.x, q.y); game.emitLevel = 200; worldBox(q, nowS(), 2, 2, g + 22, g + 24, '#8ab4ff'); game.emitLevel = 0; }
  // the bolts: a jagged line of light, cyan for you and orange for them, ending wide of the mark on a miss
  for (const F of cb.fx) {
    if (F.k === 'ring') { const r = F.small ? 4 + F.t / .8 * 14 : 8 + F.t / .8 * TOOL_PULSE_R * CB_CELL, g = groundZ(F.at.x, F.at.y) + 8, pts = []; for (let i = 0; i < 24; i++) { const b = i / 24 * Math.PI * 2; pts.push({ x: F.at.x + Math.cos(b) * r, y: F.at.y + Math.sin(b) * r, z: g }); } game.emitLevel = 255; fp(pts, `rgba(120,240,255,${(.45 * (1 - F.t / .8)).toFixed(3)})`); game.emitLevel = 0; continue; }
    if (F.k !== 'bolt') continue;
    const melee = F.tool === 'baton' || F.tool === 'stick' || F.tool === 'grip', a = F.from, b = F.to, ga = groundZ(a.x, a.y) + (words.high(F.kind) ? 19 : 12), gb = groundZ(b.x, b.y) + 11;
    const mx = F.hit ? 0 : (hash2(F.seed, 1) - .5) * 30, my = F.hit ? 0 : (hash2(F.seed, 2) - .5) * 30;
    const col = F.side === 'player' ? '#7ff6ff' : '#ffb35a', N2 = melee ? 2 : 9, pts = [];
    for (let i = 0; i <= N2; i++) { const t = i / N2, j = i && i < N2 ? (hash2(F.seed + Math.floor(F.t * 30), i) - .5) * 3.5 : 0; pts.push({ x: a.x + (b.x + mx - a.x) * t + j, y: a.y + (b.y + my - a.y) * t - j, z: ga + (gb - ga) * t + j * .6 }); }
    game.emitLevel = 255;
    for (let i = 1; i < pts.length; i++) { const p0 = pts[i - 1], p1 = pts[i], w = .5; fp([{ ...p0, z: p0.z - w }, { ...p1, z: p1.z - w }, { ...p1, z: p1.z + w }, { ...p0, z: p0.z + w }], col); fp([{ x: p0.x - w, y: p0.y, z: p0.z }, { x: p1.x - w, y: p1.y, z: p1.z }, { x: p1.x + w, y: p1.y, z: p1.z }, { x: p0.x + w, y: p0.y, z: p0.z }], col); }
    game.emitLevel = 0;
  }
  // a dark lid on every building the cut goes through, so it reads as a block from above
  if (!V.under && !V.room) { const cz = z0 + 30, cx = V.ox + n * CB_CELL / 2, cy = V.oy + n * CB_CELL / 2;
    W.buildingsNear(cx, cy, n * CB_CELL, b => { if (b.top <= cz + 1 || b.hollow) return; if (b.x > V.ox + n * CB_CELL || b.x + b.w < V.ox || b.y > V.oy + n * CB_CELL || b.y + b.h < V.oy) return; for (const w of W.wingsOf(b)) if (w.top > cz + 1 && w.z0 < cz) fp([{ x: w.x, y: w.y, z: cz }, { x: w.x + w.w, y: w.y, z: cz }, { x: w.x + w.w, y: w.y + w.h, z: cz }, { x: w.x, y: w.y + w.h, z: cz }], '#0b0d10'); }); }
}
const CB_MOVE = 6, TOOL_PULSE_R = 3.2;
const hash2 = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// floating words and your chance, on the 2D layer over the picture
function drawCombatLabels() {
  const V = cb.view; if (!V) return;
  ctx.save(); ctx.textAlign = 'center'; ctx.font = '800 13px ui-sans-serif,system-ui';
  for (const F of cb.fx) if (F.k === 'float') { const g = groundZ(F.at.x, F.at.y), q = project(F.at.x, F.at.y, g + 30 + F.t * 14, game.activeCamera); if (!q) continue; ctx.globalAlpha = 1 - F.t / 1.2; ctx.fillStyle = '#05070b'; ctx.fillText(F.text, q.x + 1, q.y + 1); ctx.fillStyle = F.col; ctx.fillText(F.text, q.x, q.y); }
  ctx.globalAlpha = 1;
  const P = cbMe(), foe = V.mine && V.fighters.find(f => f.side === 'foe' && !f.down && f.cx === cb.cursor.cx && f.cy === cb.cursor.cy);
  if (P && foe) {
    const S = cbPseudo(), ch = hitChance(S, P, foe, cb.tool), cov = coverAgainst(S, foe, P.cx, P.cy), q0 = cbCentre(foe.cx, foe.cy), q = project(q0.x, q0.y, groundZ(q0.x, q0.y) + 34, game.activeCamera);
    const jam = cb.tool === 'arc' && V.opts && V.opts.jammed;
    if (q) { const txt = ch ? `${ch}% · ${toolName(cb.tool)}${cb.tool === 'arc' && shieldOn(S, foe) ? ' · BEHIND THE FILTER' : ''}${foe.ward ? ' · HALF HARM WHILE ITS WATCHERS SEE' : ''}${cov ? cov === 2 ? ' · FULL COVER' : ' · HALF COVER' : ''}` : jam ? 'JAMMED · ARC CASTER (get out of its field, or use the baton)' : `NO SHOT · ${toolName(cb.tool)}${cb.tool === 'baton' ? ' (get next to it)' : cb.tool === 'coil' ? ' (it goes on the ground)' : ''}`;
      const w = ctx.measureText(txt).width + 16; ctx.fillStyle = 'rgba(8,10,16,.82)'; ctx.fillRect(q.x - w / 2, q.y - 14, w, 22); ctx.fillStyle = ch ? '#ffd36b' : '#9fb2c8'; ctx.fillText(txt, q.x, q.y + 2); }
  }
  // (v22.2) the coil's tip on the square it would go on
  if (P && V.mine && cb.tool === 'coil' && !foe) {
    const okSq = cbCoilOk(P, cb.cursor.cx, cb.cursor.cy), q0 = cbCentre(cb.cursor.cx, cb.cursor.cy), q = project(q0.x, q0.y, groundZ(q0.x, q0.y) + 20, game.activeCamera);
    if (q) { const txt = okSq ? `SET THE ${toolName('coil')} · ${TOOL_COST.coil} CHARGE` : 'TOO FAR, OR NOT OPEN GROUND'; const w = ctx.measureText(txt).width + 16; ctx.fillStyle = 'rgba(8,10,16,.82)'; ctx.fillRect(q.x - w / 2, q.y - 14, w, 22); ctx.fillStyle = okSq ? accent('cyan') : '#9fb2c8'; ctx.fillText(txt, q.x, q.y + 2); }
  }
  // a fighter caught in a coil
  for (const f of V.fighters) if (f.stun && !f.down) { const q0 = cbPos(f), q = project(q0.x, q0.y, groundZ(q0.x, q0.y) + 30, game.activeCamera); if (q) { ctx.fillStyle = accent('cyan'); ctx.fillText('⚡ CAUGHT', q.x, q.y); } }
  ctx.restore();
}
// (v22.2) a square the coil may go on: open, unoccupied, in sight, within 4 (the sim checks again)
function cbCoilOk(P, cx, cy) {
  const V = cb.view, i = cy * V.n + cx;
  if (cx < 0 || cy < 0 || cx >= V.n || cy >= V.n || cb.grid[i] !== 0 || V.vis[i] !== '1' || (cx === P.cx && cy === P.cy)) return false;
  if (V.fighters.some(f => !f.down && f.cx === cx && f.cy === cy)) return false;
  return Math.hypot(cx - P.cx, cy - P.cy) <= COIL_REACH;
}
// the HUD: the round's order along the top, your health, charge and action points, the tools, what to do
const CB_KIND_GLYPH = { player: '◆', guard: 'G', drone: 'D', jammer: 'J', camera: 'C', watcher: 'W', filter: 'F', warden: '▲', tender: 'T' };
let cbHudKey = '';
function updateCombatHUD() {
  const V = cb.view, P = cbMe(); if (!V || !P) return;
  const key = JSON.stringify([V.order, V.turn, V.round, P.hp, P.charge, P.ap, V.mine, cb.tool, V.opts, V.fighters.map(f => [f.id, f.hp, f.down]), padPrompts(), document.body.classList.contains('mobile')]);
  if (key === cbHudKey) return; cbHudKey = key;
  $('cbRound').textContent = `ROUND ${V.round}${V.of ? ` · WAVE ${V.wave}/${V.of}` : ''}`;
  $('cbOrder').innerHTML = V.order.map(id => { const f = cbFighter(id); if (!f) return ''; return `<span class="cbchip ${f.side}${V.turn === id ? ' now' : ''}" title="${esc(id)}">${CB_KIND_GLYPH[f.kind] || '?'}<small>${f.side === 'player' ? 'YOU' : esc(id.toUpperCase())}</small></span>`; }).join('') + (V.turn === '?' ? '<span class="cbchip foe now">?<small>UNSEEN</small></span>' : '');
  $('cbHp').style.width = `${Math.round(P.hp / P.max * 100)}%`; $('cbHpT').textContent = `${P.hp}/${P.max}`;
  $('cbCharge').style.width = `${Math.round(P.charge)}%`; $('cbChargeT').textContent = `${Math.round(P.charge)}`;
  $('cbAp').innerHTML = [0, 1].map(i => `<i class="${i < (V.mine ? P.ap : 0) ? 'on' : ''}"></i>`).join('');
  const tools = (P.tools || []).filter(t => words.tools(V)[t]);
  $('cbTools').innerHTML = tools.map((t, i) => `<button class="cbtool${cb.tool === t ? ' sel' : ''}" data-cbact="tool:${t}"><b><span class="kbonly">${i + 1}</span><span class="padonly">X</span></b>${toolName(t)}<small>${TOOL_COST[t] ? `${TOOL_COST[t]} charge` : 'no charge'}</small></button>`).join('');
  const pad = padPrompts();
  $('cbHint').innerHTML = !V.mine ? (V.turn === '?' ? 'Something moves out of sight…' : V.turn ? 'Their move…' : '…')
    : pad ? (V.opts && V.opts.marked ? '<b style="color:#ff6a6a">WATCHED</b> · ' : '') + 'Stick: square · <b>A</b> go / strike · <b>X</b> tool · ◀▶ targets · ▲ overwatch · <b>Y</b> end turn' + (V.room ? '' : ' · LB/RB turn view') + (V.opts && V.opts.flee ? ' · ▼ slip away' : '')
    : cb.tool === 'coil' ? `Click an open square within 4 to set the ${words.tools(V).coils} (one action) · <b>1</b> back to ${words.tools(V).arcs} · <b>Space</b> end turn`
    : (V.opts && V.opts.marked ? '<b style="color:#ff6a6a">WATCHED</b> · the camera sees you: they aim better · ' : '') + (V.opts && V.opts.jammed ? '<b style="color:var(--mag)">JAMMED</b> · ' + words.tools(V).arcs + ' won\'t fire this close to the jammer · ' : '') + 'Click a square to walk, an opponent to strike · <b>1-4</b> tool · <b>Tab</b> next target · <b>O</b> overwatch · <b>Space</b> end turn' + (V.room ? '' : ' · <b>Q/E</b> turn view') + (V.opts && V.opts.flee ? ' · <b>X</b> slip away' : '');
}
const TOOL_COST = { arc: 10, pulse: 35, baton: 0, coil: 20 };
const COIL_REACH = 4;
// one action, from whichever device
function combatDo(act) {
  const V = cb.view, P = cbMe(); if (!V || !P) return false;
  if (act === 'turn-left' || act === 'turn-right') { if (V.room) return true; cb.side = (cb.side + (act === 'turn-left' ? 3 : 1)) % 4; return true; }
  if (act === 'recentre') { cb.cursor = { cx: P.cx, cy: P.cy }; cb.keyCursor = false; return true; }
  if (act.startsWith('tool:')) { const t = act.slice(5); if ((P.tools || []).includes(t)) { if (t === 'pulse' && V.mine) { sendAction({ t: 'combat', a: { k: 'pulse' } }); return true; } cb.tool = t; sfx.blip(); } return true; }
  if (act === 'tool-next') { const T = (P.tools || []).filter(t => t !== 'pulse'); cb.tool = T[(T.indexOf(cb.tool) + 1) % T.length] || cb.tool; sfx.blip(); return true; }
  if (act === 'target-next' || act === 'target-prev') {
    const F = V.fighters.filter(f => f.side === 'foe' && !f.down); if (!F.length) return true;
    const i = F.findIndex(f => f.cx === cb.cursor.cx && f.cy === cb.cursor.cy), j = (i + (act === 'target-next' ? 1 : F.length - 1) + (i < 0 ? 1 : 0)) % F.length;
    cb.cursor = { cx: F[j].cx, cy: F[j].cy }; cb.keyCursor = true; return true;
  }
  if (!V.mine) return false;
  if (act === 'over') { sendAction({ t: 'combat', a: { k: 'over' } }); return true; }
  if (act === 'end') { sendAction({ t: 'combat', a: { k: 'end' } }); return true; }
  if (act === 'flee') { sendAction({ t: 'combat', a: { k: 'flee' } }); return true; }
  if (act === 'confirm') {
    const foe = V.fighters.find(f => f.side === 'foe' && !f.down && f.cx === cb.cursor.cx && f.cy === cb.cursor.cy);
    if (cb.tool === 'coil') {   // (v22.2) the coil goes on an open square; then back to a strike tool
      if (foe || (cb.cursor.cx === P.cx && cb.cursor.cy === P.cy)) { toast(`The ${words.tools(V).coils} goes on open ground.`); return true; }
      sendAction({ t: 'combat', a: { k: 'trap', cx: cb.cursor.cx, cy: cb.cursor.cy } }); cb.tool = (P.tools || []).includes('arc') ? 'arc' : 'baton'; return true;
    }
    if (foe) sendAction({ t: 'combat', a: { k: 'attack', target: foe.id, tool: cb.tool } });
    else if (cb.cursor.cx !== P.cx || cb.cursor.cy !== P.cy) sendAction({ t: 'combat', a: { k: 'move', cx: cb.cursor.cx, cy: cb.cursor.cy } });
    return true;
  }
  return false;
}
function cbMoveCursor(dx, dy) { cb.keyCursor = true; const [gx, gy] = cursorStep(cb.side, dx, dy), n = cb.view.n; cb.cursor = { cx: clamp(cb.cursor.cx + gx, 0, n - 1), cy: clamp(cb.cursor.cy + gy, 0, n - 1) }; }
function combatKey(code) {
  if (!cb.on) return false;
  if (code === 'Escape') return false;   // still pauses
  const a = CB_KEYS[code]; if (a) { combatDo(a); return true; }
  const m = CB_CURSOR_KEYS[code]; if (m) { cbMoveCursor(m[0], m[1]); return true; }
  return true;   // nothing else does anything in a fight
}
// the square under a screen point
function cbCellAt(sx, sy) {
  const V = cb.view, c = game.activeCamera; if (!V || !c) return null;
  const g = screenToGround(c, game.fPC, game.fPS, game.frameFocal, game.cw / 2, game.frameCenter, sx, sy, V.z); if (!g) return null;
  const cx = Math.floor((g.x - V.ox) / CB_CELL), cy = Math.floor((g.y - V.oy) / CB_CELL);
  return cx >= 0 && cy >= 0 && cx < V.n && cy < V.n ? { cx, cy } : null;
}
canvas.addEventListener('mousemove', e => { if (!cb.on || game.paused) return; const q = cbCellAt(e.clientX, e.clientY); if (q) { cb.cursor = q; cb.keyCursor = false; } });
canvas.addEventListener('click', e => { if (!cb.on || game.paused || game.lastInput === 'touch') return; const q = cbCellAt(e.clientX, e.clientY); if (q) { cb.cursor = q; combatDo('confirm'); } });
// touch: tap a square for the cursor, tap it again to go; a two-finger twist turns the view
canvas.addEventListener('touchstart', e => {
  if (!cb.on || game.paused) return;
  if (e.touches.length === 2) { const [a, b] = e.touches; cb.twist = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX); return; }
  const t = e.changedTouches[0], q = cbCellAt(t.clientX, t.clientY); if (!q) return;
  if (cb.tapAt && cb.tapAt.cx === q.cx && cb.tapAt.cy === q.cy && cb.cursor.cx === q.cx && cb.cursor.cy === q.cy) { combatDo('confirm'); cb.tapAt = null; }
  else { cb.cursor = q; cb.tapAt = q; }
}, { passive: true });
canvas.addEventListener('touchmove', e => { if (!cb.on || e.touches.length !== 2 || cb.twist === undefined) return; const [a, b] = e.touches, t = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX), d = Math.atan2(Math.sin(t - cb.twist), Math.cos(t - cb.twist)); if (Math.abs(d) > .5) { combatDo(d > 0 ? 'turn-right' : 'turn-left'); cb.twist = t; } }, { passive: true });
canvas.addEventListener('touchend', e => { if (e.touches.length < 2) cb.twist = undefined; }, { passive: true });
$('cbTools').addEventListener('click', e => { const b = e.target.closest('[data-cbact]'); if (b) combatDo(b.dataset.cbact); });
// the pad in a fight: the stick moves the cursor (repeating), the buttons as CB_PAD
const cbPadNav = { t: 0, dir: '' };
function combatPad(dt, edges, ax) {
  const x = ax(0), y = ax(1), dir = Math.abs(x) > .5 || Math.abs(y) > .5 ? `${Math.round(x)},${Math.round(-y)}` : '';
  if (dir && dir !== cbPadNav.dir) { cbPadNav.t = .35; const [dx, dy] = dir.split(',').map(Number); cbMoveCursor(dx, dy); }
  else if (dir) { cbPadNav.t -= dt; if (cbPadNav.t <= 0) { cbPadNav.t = .12; const [dx, dy] = dir.split(',').map(Number); cbMoveCursor(dx, dy); } }
  cbPadNav.dir = dir;
  for (const name of edges) { if (name === 'MENU') { pressKey('Escape'); continue; } const a = CB_PAD[name]; if (a) combatDo(a); }
}
return {
  cb, CB_CELL, cbMe, cbPos, cbCentre, updateCombat, combatCamPose, drawCombat, drawCombatLabels, combatDo, combatKey, combatPad
};
}
