// The record of the story (v23.0, docs/CARTRIDGE-DESIGN.md section 6): node dev-tools/story-record.mjs <projectRoot> [seed] [1|2] [--log file]
// Plays the whole campaign through the sim's own calls (every mission, wrong answers first, fights lost, fled and won,
// a lease that runs out, a drive, a tow, a garage, trains) and hashes everything that comes out: each message,
// each save, each tick's status, the player, every vehicle and pedestrian, and how many random numbers were drawn.
// Two builds that play the same print the same lines; the first line that differs names the mission where they part.
// --log writes every recorded line to a file, so `cmp` or `diff` finds the exact tick.
// The story is two halves of about a minute: 1 is chapter 1, 2 is the rest (from a save made by completing
// chapter 1's missions). Run them side by side.
import { openSync, writeSync, closeSync } from 'node:fs';
import { resolve } from 'node:path';
const args = process.argv.slice(2), li = args.indexOf('--log'), logFile = li >= 0 ? args.splice(li, 2)[1] : null;
const root = resolve(args[0] || '.'), SEED = args[1] || 'harbor-falcon-42', HALF = args[2] === '2' ? 2 : 1, SPLIT = 'exchange', at = f => import(`${root}/packages/shared/src/${f}.js`);
const W = await at('world'), Pl = await at('blackout-places').catch(() => W), { createSim } = await at('blackout').catch(() => at('sim')), { MISSIONS, createCampaign, completeMission } = await at('campaign');
const L = await at('lessons'), S = await at('systems'), U = await at('underlay'), C = await at('combat'), R = await at('relayPuzzle');
const DT = 1 / 30, ID = 'local';

// ---- the record
const log = logFile ? openSync(logFile, 'w') : 0;
let h = 0x811c9dc5, h2 = 7, lines = 0, ticks = 0, draws = 0;
function rec(tag, v) {
  const s = tag + ' ' + (typeof v === 'string' ? v : JSON.stringify(v));
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = Math.imul(h ^ c, 0x01000193) >>> 0; h2 = (Math.imul(h2, 31) + c) >>> 0; }
  lines++; if (log) writeSync(log, `${ticks} ${s}\n`);
}
const mark = name => console.log(`${name.padEnd(18)} t${String(ticks).padStart(6)} lines ${String(lines).padStart(6)} draws ${String(draws).padStart(7)} ${h.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`);

W.usePlaces?.(Pl.PLACES);
W.buildWorld(SEED, { render: false });
const base = W.rngFactory(4711), random = () => { draws++; return base(); };
let sim = null, P = null, q = 0; const last = {};
function open(saved) {
  sim?.dispose();
  sim = createSim({ emit: (to, m) => { last[m.t] = m; rec('M', [to, m]); }, random, campaign: saved, onCampaign: s => rec('S', s), stream: true, streamBudget: Infinity });
  P = sim.addPlayer({ id: ID, profile: { cash: 5000 } }); q = 0;
}
const r3 = v => Math.round(v * 1000);
function snap() {
  rec('T', sim.statusFor(ID)); let a = 0, b = 0;
  for (const v of W.vehicles) { a = (a * 31 + r3(v.x) + r3(v.y) * 7 + r3(v.a) * 13 + r3(v.speed || 0)) % 1e12; } for (const p of W.peds) b = (b * 31 + r3(p.x) + r3(p.y) * 7) % 1e12;
  rec('P', [r3(P.x), r3(P.y), r3(P.a), P.ix === undefined ? 0 : r3(P.ix), P.tp, P.cash, !!P.inside, P.under ? [r3(P.under.x), r3(P.under.y), r3(P.under.trace)] : 0, r3(sim.clock), r3(sim.elapsed), W.vehicles.length, a, W.peds.length, b, draws]);
}
function run(secs, cmd = null) { for (let i = 0; i < Math.round(secs * 30); i++) { if (cmd) sim.queueCmds(ID, [{ q: ++q, dt: DT, ...cmd }]); sim.tick(DT); ticks++; snap(); } }
const call = (name, ...a) => { const v = sim[name](ID, ...a); rec('C', [name, a, v === undefined ? null : v]); snap(); return v; };
const need = (ok, what) => { if (!ok) { mark('STOPPED'); console.log(`stuck in ${sim.campaign.mission}: ${what}; last toast: ${last.toast?.text}`); process.exit(1); } };

// ---- getting about
function put(x, y, a = 0) { if (P.vehicle) { P.vehicle.driver = null; P.vehicle.occupied = false; } Object.assign(P, { x, y, a, z: undefined, inside: null, vehicle: null, vx: 0, vy: 0 }); P.tp++; run(.1); }
const near = (s, off = 0) => put(s.x + Math.cos(s.a || 0) * off, s.y + Math.sin(s.a || 0) * off, s.a || 0);
function enter(b) {   // in by the door, to the console
  if (P.inside?.id !== b.id) { const d = W.doorPost(b); put(d.x, d.y, d.a + Math.PI); call('interact'); need(P.inside?.id === b.id, 'the door of ' + b.id); run(.3, { f: 1, s: 0, h: P.ia || 0 }); }
  const k = P.inside.I.utilityCloset.interaction; P.ix = k.x; P.iy = k.y;
}
function outside() {   // out by a way out, as a player does
  if (P.under) { P.under.x = P.under.U.up.x; P.under.y = P.under.U.up.y; call('interact'); }
  if (!P.inside) return; const e = P.inside.I.exits[0]; P.ix = e.x; P.iy = e.y; call('interact'); if (P.inside) P.inside = null; run(.2, { f: 1, s: 0, h: P.a });
}
function talk(turn = 0) { for (let i = 0; i < 60; i++) { const n = sim.statusFor(ID)?.scene; if (!n) break; if (n.wait) { run(n.wait + .1); continue; } run(.2, { f: 1, s: 0, h: 1 }); call('sceneChoose', n.choices ? turn++ % n.choices.length : 0); } run(.3); }
const building = id => W.buildings.find(b => b.id === id);

// ---- fights
let stuck = 0, keep = 0;   // the health you are held at while a fight is to be won or lost
const mine = () => { for (let i = 0; i < 1800; i++) { const c = sim.statusFor(ID).combat; if (!c || c.mine) return c; if (keep && !sim.fight.F.result) C.playerOf(sim.fight.F).hp = keep; run(DT); } return null; };
function turn() {
  const F = sim.fight.F, me = C.playerOf(F), foes = F.fighters.filter(f => f.side === 'foe' && !f.down); let best = null;
  if (me.tools.includes('pulse') && me.charge >= 35 && foes.filter(o => C.dist(o.cx, o.cy, me.cx, me.cy) <= 3).length > 1 && call('combatAct', { k: 'pulse' })) return;
  for (const o of foes) for (const t of me.tools) { if (t !== 'arc' && t !== 'baton') continue; const ch = C.hitChance(F, me, o, t); if (ch && (!best || ch > best.ch) && (t !== 'arc' || me.charge >= 10)) best = { o, t, ch }; }
  if (best && call('combatAct', { k: 'attack', target: best.o.id, tool: best.t })) return;
  if (++stuck > 40) { foes[0].cx = me.cx + (me.cx < C.N - 1 ? 1 : -1); foes[0].cy = me.cy; if (call('combatAct', { k: 'attack', target: foes[0].id, tool: 'baton' })) return; }   // behind a wall for good: brought to you
  const o = foes[0], Z = C.reach(F, me, C.MOVE); let pick = null, bd = Infinity;
  for (const [k] of Z.cost) { const d = Math.hypot(k % C.N - o.cx, Math.floor(k / C.N) - o.cy); if (d < bd) { bd = d; pick = k; } }
  if (pick === null || pick === C.idx(me.cx, me.cy) || !call('combatAct', { k: 'move', cx: pick % C.N, cy: Math.floor(pick / C.N) })) call('combatAct', { k: 'end' });
}
function fight(how) {   // 'lose', 'flee' or 'win'
  need(sim.fight, 'a fight should have started'); stuck = 0; keep = how === 'win' ? 12 : how === 'lose' ? 1 : 0; const F = sim.fight.F, me = C.playerOf(F);
  if (how === 'lose') { for (let i = 0; i < 400 && sim.fight; i++) { if (!mine()) break; call('combatAct', { k: 'end' }); } }
  else if (how === 'flee') { if (mine()) { if (F.exits) { me.cx = F.exits[0] % C.N; me.cy = Math.floor(F.exits[0] / C.N); } else me.cx = 0; call('combatAct', { k: 'flee' }); } }
  else for (let i = 0; i < 700 && sim.fight; i++) { if (i === 1 && mine()) { call('combatAct', { k: 'attack', target: 'nobody', tool: 'arc' }); if (!F.exits) call('combatAct', { k: 'flee' }); } if (!mine()) break; if (i > 6) for (const f of F.fighters) if (f.side === 'foe') f.hp = Math.min(f.hp, 1); turn(); }
  keep = 0; run(2); need(!sim.fight, 'the fight did not end');
}

// ---- the answers: [wrong ones], right
const splice = Z => { const a = []; for (let i = 0; i < 6; i++) a.push(Z.far.indexOf(i), -Z.off[i][0], -Z.off[i][1]); return a; };
const loads = key => { const Z = L.loadPuzzle(SEED, key), a = Z.loads.map(() => 0), n = 3 ** a.length; for (let k = 0; k < n; k++) { let v = k; for (let i = 0; i < a.length; i++) { a[i] = v % 3; v = Math.floor(v / 3); } if (L.loadCheck(Z, a)) break; } return [[Z.start, null], a]; };
const ANSWERS = {
  relay: () => { const id = Pl.relaySite().id; return [[R.createRelayPuzzle(SEED, id).tiles.map(t => t.rotation), [1]], R.relayPuzzleSolution(SEED, id)]; },
  continuity: () => { const Z = L.continuityPuzzle(SEED); return [[[(Z.broken + 1) % 7], null], [Z.broken]]; },
  resistance: () => loads('resistance'), load: () => loads('load'),
  induction: () => { const Z = L.inductionPuzzle(SEED); return [[[...Z.answer, 0]], [...Z.answer, 1]]; },
  short: () => { const Z = L.shortPuzzle(SEED); return [[[Z.points.length - 1], [99]], [Z.answer]]; },
  splice: () => [[[0]], splice(L.splicePuzzle(SEED))],
  budget: () => { const Z = L.budgetPuzzle(SEED); return [[[(Z.right + 1) % 3, Z.rxColour], [Z.right, 1 - Z.rxColour]], [Z.right, Z.rxColour]]; },
  'far-splice': () => { const Z = L.farSplicePuzzle(SEED), a = splice(Z); return [[[...a, 1 - Z.nearTx]], [...a, Z.nearTx]]; },
  address: () => { const A = S.addressSolve(S.addressPuzzle(SEED)), b = A.slice(); b[2]++; return [[b, 'x'], A]; },
  route: () => { const Z = S.routePuzzle(SEED), A = Z.hops.map(H => S.bestRoute(H.routes, Z[H.seek])), b = A.slice(); b[3] = (b[3] + 1) % Z.hops[3].routes.length; return [[b, 'x'], A]; },
  service: () => { const Z = S.servicePuzzle(SEED); let r = null; for (let s = 0; s < Z.src.length; s++) for (let d = 0; d < Z.dst.length; d++) for (let p = 0; p < Z.ports.length; p++) for (let k = 0; k <= Z.rules.length; k++) if (!r && S.serviceCheck(Z, [s, d, p, k])?.ok) r = [s, d, p, k]; return [[[0, 0, 0, 0], null], r]; },
  handshake: () => { const Z = U.handshakePuzzle(SEED), a = [Z.right, Z.port, U.SEQ_RIGHT, U.ACK_RIGHT]; return [[[Z.right, Z.port, 0, 0]], a]; },
  key: () => { const Z = U.keyPuzzle(SEED); return [[[Z.twin, Z.right[1]], null], Z.right]; },
  root: () => { const r = U.rootPuzzle(SEED).right; return [[[r[1], r[0], r[2]]], r]; }
};
function answer(id) {
  const [wrong, right] = ANSWERS[id](), m = sim.campaign.mission;
  if (id === 'short' && SEED !== 'harbor-falcon-42') { call('consoleSolve', id, [0]); if (sim.fight) { fight('win'); return; } }   // the civic breaker goes too, and they come
  for (const a of wrong) { need(call('consoleSolve', id, a) === false, `a wrong answer to ${id} was taken`); run(.2); }
  need(call('consoleSolve', id, right) === true, `the right answer to ${id} was refused: ${last['console-result']?.text}`); run(.5);
  need(sim.campaign.mission !== m || MISSIONS[m].console !== id, `${id} didn't end its mission`);
}

// ---- things that aren't the story, done dark and done lit: the services, the clock, a drive, a tow
function errands(tag) {
  outside(); pumps(); lamp(); call('skipHour'); call('rail', { op: 'go', to: 'x' }); call('horn'); call('interact');
  const M = W.MECHANICS[0];
  if (M) {
    const car = sim.pkMap.get(W.SPAWN.pk) || W.vehicles.find(v => !v.ai && !v.driver && v.type === 'compact'); need(car, 'a car');
    const x = M.pad.x + M.pad.w / 2, y = M.pad.y + M.pad.h / 2; Object.assign(car, { x, y, z: undefined, speed: 0, vx: 0, vy: 0, damage: .6 }); put(x + 30, y); call('interact');
    for (const op of ['repair', 'paint', 'buy', 'store', 'wheels']) call('garage', { op, color: '#2f6f8f', wheel: 1 });
    run(4); run(3, { f: 1, s: .2, h: 0 }); call('horn'); run(2, { f: -1, s: 0, h: 0 }); run(3); call('interact');
    if (P.vehicle) { P.vehicle.damage = 1; P.vehicle.speed = 0; call('interact'); } call('callTow'); run(12); call('callTow'); run(1);
  }
  run(4, { f: 1, s: 0, h: 1, run: true }); train(); mark('errands ' + tag);
}
// (v23.0) the places it is easy to forget: found by measuring which lines of the story's half the record never reached
function pumps() {
  const F = W.LOTS.find(l => l.k === 'forecourt' && l.canopy), car = sim.pkMap.get(W.SPAWN.pk) || W.vehicles.find(v => !v.ai && !v.driver && v.type === 'compact'); if (!F || !car) return;
  Object.assign(car, { x: F.canopy.x + F.canopy.w / 2, y: F.canopy.y + F.canopy.h / 2, z: undefined, speed: 0, vx: 0, vy: 0, damage: .3 }); P.vehicle = car; car.driver = ID; car.occupied = true; P.x = car.x; P.y = car.y; run(2.5); put(car.x + 40, car.y);
}
function lamp() {
  const K = sim.campaign.kit, l = W.lamps.find(q => Math.hypot(q.x - P.x, q.y - P.y) < 9000); if (!K.tools.length || !l) return;
  outside(); K.charge = 20; put(l.x + 10, l.y); run(4);
}
function train() {
  outside(); const st = W.stationAt(0, 0), m = st && W.stationGeom(st).machines.find(k => k.k < 0); if (!m) return;
  put(st.x + m.u, st.y + m.v - Math.sign(m.v) * 12); const S0 = sim.statusFor(ID).station; if (S0) { call('rail', { op: 'go', to: S0.to[0].key }); run(.5); call('interact'); call('rail', { op: 'cancel' }); call('rail', { op: 'go', to: S0.to[0].key }); call('rail', { op: 'skip' }); run(1); }
}
function again() {   // every console out of its turn
  const X = L.lessonSites(), F = L.farSites(); enter(Pl.relaySite()); call('interact'); call('consoleSolve', 'relay', []); outside();
  if (!sim.campaign.equipment.includes('deck')) { enter(Pl.exchangeSite()); call('interact'); outside(); }
  if (X.switch) { near(X.switch); run(.5); enter(building(X.switch.buildingId)); call('interact'); outside(); } if (F) near(L.siteOf('fargate')); run(.5); const far = F && building(F.farex.buildingId); if (far) { enter(far); call('interact'); outside(); }
}
function looks() {   // under: bare strands, every machine, the gate, no clock, and a watcher that has you
  const B = P.under; call('skipHour'); for (const k of B.U.stacks) if (!k.block) { Object.assign(B, { x: k.x, y: k.y + k.d / 2 + 8, on: k.mat, trace: 0, busy: false }); call('interact'); if (!P.under) return; }
  Object.assign(B, { x: B.U.spawn.x, y: B.U.spawn.y + 40, trace: 0, busy: false }); call('interact');
}
const TRIES = { raid: ['lose', 'flee', 'win'], plant: ['win'], civic: ['lose', 'win'], farx: ['lose', 'win'], switchyard: ['flee', 'win'], edge: ['lose', 'flee', 'win'], warden: ['lose', 'win'] };
function under() { if (P.under) return; enter(Pl.exchangeSite()); call('interact'); need(P.under, 'going under'); talk(); run(1, { f: 1, s: 0, h: 0 }); }
function stand(host) { const B = P.under, s = B.U.stacks.find(k => k.host === host), m = B.U.mats.find(k => k.id === s.mat), dy = Math.sign(s.y - m.y) || 1; Object.assign(B, { x: s.x, y: s.y + dy * (s.d / 2 + 8), on: s.mat, trace: 0, busy: false }); run(.1); B.trace = 0; }

function play(id) {
  const M = MISSIONS[id];
  if (M.fight && !sim.campaign.flags.includes(M.fight + '-won')) {
    for (const how of TRIES[M.fight]) {
      if (M.fight === 'edge' || M.fight === 'warden') { under(); const K = P.under.U.links.find(k => k.b === (M.fight === 'edge' ? 'edge' : 'annex')); Object.assign(P.under, { x: K.bx, y: K.by, on: K.b, trace: 20 }); }
      else { const F = L.siteOf(M.fight); need(F, 'the place of ' + M.fight); outside(); put(F.cx, F.cy - 900); run(.2); near(F.door); }
      if (how === 'flee' && P.under) { const m = P.under.U.mats.find(k => k.id === P.under.on); for (let i = 0; i < 90 && !sim.fight; i++) run(DT, { f: 1, s: 0, h: Math.atan2(m.y - P.under.y, m.x - P.under.x) }); }   // walking on: they see you first
      else if (how === 'lose' && M.fight === 'raid') { const F = L.siteOf('raid'); put(F.cx, F.cy); run(.3); } else call('interact');
      if (!sim.fight) { const F = L.siteOf(M.fight); if (F) near(F.door); run(.3); call('interact'); }
      fight(how);
    }
    return;
  }
  if (M.console) {
    const c = M.console; if (c === 'address' || c === 'far-splice' || c === 'service') again();
    if (c === 'relay') { enter(Pl.relaySite()); call('interact'); answer(c); outside(); return; }
    if (c === 'far-splice') { outside(); near(W.doorPost(Pl.exchangeSite())); enter(Pl.exchangeSite()); call('interact'); outside(); near(L.siteOf('fargate')); run(.5); enter(building(L.farSites().farex.buildingId)); call('interact'); answer(c); return; }
    if (c === 'service') { outside(); near(L.lessonSites().switch); run(.5); enter(building(L.lessonSites().switch.buildingId)); call('interact'); answer(c); return; }
    if (['splice', 'budget', 'address', 'route'].includes(c)) { outside(); enter(Pl.exchangeSite()); call('interact'); answer(c); return; }
    if (['handshake', 'key', 'root'].includes(c)) {
      under(); const host = c === 'root' ? U.HOST_ANNEX : U.handshakePuzzle(SEED).right; stand((U.handshakePuzzle(SEED).right + 1) % 6); call('interact'); call('consoleSolve', c, null);
      stand(host); call('interact'); answer(c); P.under.trace = 0; looks(); return;
    }
    const X = L.lessonSites(), k = c === 'continuity' ? X.cabinets.residential : c === 'resistance' ? X.cabinets.commerce : c === 'short' ? X.civic.panel : X[M.fight].panel;
    if (c === 'continuity') { near(X.substation.gate); run(.5); }
    if (c === 'short') { put(X.civic.cx, X.civic.cy); run(1); }   // the live fence
    near(k); call('interact'); answer(c); return;
  }
  if (M.meet) { outside(); const T = sim.statusFor(ID).campaign.target; need(T, 'nobody to meet'); if (id === 'far-road') near(L.siteOf('fargate')); put(T.x + 700, T.y); run(1); const T2 = sim.statusFor(ID).campaign.target; put(T2.x + 25, T2.y); run(.5); talk(id.length); return; }
  outside(); run((M.call || 8) + 1, { f: .4, s: 0, h: ticks % 6 });   // a call, or Harold running up
  for (let i = 0; i < 40 && !sim.statusFor(ID).scene; i++) run(.5); need(sim.statusFor(ID).scene, 'nobody spoke'); talk(id.length);
}

function secondHalf() { const c = createCampaign(SEED); while (c.mission !== SPLIT) completeMission(c, c.mission); c.lease = null; c.callsign = 'Tesla'; c.flags.push('powered', 'raid-won', 'plant-won', 'civic-won'); return JSON.parse(JSON.stringify(c)); }
open(HALF === 2 ? secondHalf() : null); run(1); if (HALF === 1) errands('dark'); const T0 = performance.now(); let turns = 0;
while (!MISSIONS[sim.campaign.mission].open && !(HALF === 1 && sim.campaign.mission === SPLIT)) {
  const m = sim.campaign.mission; play(m); need(sim.campaign.mission !== m || ++turns < 4, 'no way on'); if (sim.campaign.mission !== m) { turns = 0; mark(m); }
  if (m === 'resistance' && sim.campaign.lease) { sim.campaign.lease.left = .5; outside(); run(1); mark('the lease ends'); }
  if (m === 'load-raid' && sim.campaign.mission !== m) { errands('lit'); const s = JSON.parse(JSON.stringify(sim.campaign)); open(s); run(1); mark('loaded again'); }
}
if (HALF === 2) {
  const A = Pl.annexSite(); outside(); put(A.gate.x, A.gate.y); run(1); talk(); const o = [[0, -14], [0, 14], [-14, 0], [14, 0]][A.front]; put(A.door.x + o[0], A.door.y + o[1]); call('interact'); run(1); mark('ANNEX'); again();
  under(); stand(U.HOST_ANNEX); call('interact'); outside(); under(); { const w = P.under.U.stacks.find(k => k.host === 0); for (let i = 0; i < 1800 && P.under; i++) { if (i % 90 === 0) { const m = P.under.U.mats.find(k => k.id === w.mat); Object.assign(P.under, { x: m.x, y: m.y, on: m.id }); } run(DT); } }
  outside(); errands('after');
}
if (log) closeSync(log);
mark('ALL'); console.log(`# ${SEED} ${HALF}: ${Math.round((performance.now() - T0) / 1000)} s`);
