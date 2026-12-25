// The whole story, played (v23.0; a file of its own since v23.2): what to press and where to stand, for a host that says how.
// story-record.mjs plays it through the sim alone, page-record.mjs in the real page. It plays in one go, with no waiting.
//   X.mods   the shared modules: { W, Pl, MISSIONS, createCampaign, completeMission, L, S, U, C, R, K, Q, T }
//   X.open(saved) → { sim, P }     X.tick(cmd) one thirtieth of a second     X.call(name, args) → the sim's answer
//   X.snap()   X.last  the last message of each kind   X.mark(name)   X.stop(text)
export function playStory(X, SEED, HALF) {
const { W, Pl, MISSIONS, createCampaign, completeMission, L, S, U, C, R, K, Q, T } = X.mods, { last, mark } = X;
const DT = 1 / 30, ID = 'local', SPLIT = 'exchange';
let sim = null, P = null, ticks = 0;
function open(saved) { ({ sim, P } = X.open(saved)); }
function run(secs, cmd = null) { for (let i = 0; i < Math.round(secs * 30); i++) { X.tick(cmd); ticks++; X.snap(); } }
const call = (name, ...a) => X.call(name, a);
const need = (ok, what) => { if (!ok) { mark('STOPPED'); X.stop(`stuck in ${sim.campaign.mission}: ${what}; last toast: ${last.toast?.text}`); } };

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
  const F = sim.fight.F, me = C.playerOf(F), up = F.fighters.filter(f => f.side === 'foe' && !f.down), mends = up.filter(f => C.KINDS[f.kind].mend), foes = mends.length ? mends : up; let best = null;   // (v23.8) a tender first, or it never ends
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
  interlock: () => { const Z = K.ladderPuzzle(SEED), j = Z.right.slice(); j[5] = 1; return [[Z.start, j, null], Z.right]; },
  feedback: () => { const Z = K.loopPuzzle(SEED), b = Z.right.slice(); b[0] = 2; return [[Z.first, b, null], Z.right]; },
  rundown: () => { const r = K.rundownPuzzle(SEED).right, b = [7, ...r.slice(0, 7)]; return [[b, null], r]; },
  query: () => { const r = Q.queryPuzzle(SEED).right; return [[[-1, ...r.slice(1)], [1, ...r.slice(1)], [0, r[1], -1, -1, -1], null], r]; },
  seal: () => { const Z = Q.sealPuzzle(SEED), b = Z.start.slice(); b[4] = Z.right[4]; return [[Z.start, b, null], Z.right]; },
  teach: () => { const Z = T.teachPuzzle(SEED), four = why => [...T.fours()].find(a => { const r = T.teachCheck(Z, a); return !r.ok && r.why === why; }); return [[four('self'), four('else'), null], Z.right]; },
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
const TRIES = { raid: ['lose', 'flee', 'win'], plant: ['win'], civic: ['lose', 'win'], farx: ['lose', 'win'], switchyard: ['flee', 'win'], edge: ['lose', 'flee', 'win'], warden: ['lose', 'win'], hall: ['lose', 'flee', 'win'], racks: ['lose', 'win'], tower: ['lose', 'flee', 'win'], cabin: ['lose', 'flee', 'win'] };
function inTower() { const b = Pl.towerSite(); if (P.inside?.id !== b.id) { outside(); enter(b); } const F = Pl.towerFloor(P.inside.I); Object.assign(P, { ix: F.gate.x, iy: F.gate.y, ia: -Math.PI / 2 }); return F; }
function inHall(at) { if (!P.inside) { doorOf(Pl.annexSite()); call('interact'); } need(P.inside, 'the hall is shut'); Object.assign(P, { ix: at.x, iy: at.y }); run(.1); }
function under() { if (P.under) return; enter(Pl.exchangeSite()); call('interact'); need(P.under, 'going under'); talk(); run(1, { f: 1, s: 0, h: 0 }); }
function stand(host) { const B = P.under, s = B.U.stacks.find(k => k.host === host), m = B.U.mats.find(k => k.id === s.mat), dy = Math.sign(s.y - m.y) || 1; Object.assign(B, { x: s.x, y: s.y + dy * (s.d / 2 + 8), on: s.mat, trace: 0, busy: false }); run(.1); B.trace = 0; }

function play(id) {
  const M = MISSIONS[id];
  if (M.fight && !sim.campaign.flags.includes(M.fight + '-won')) {
    for (const how of TRIES[M.fight]) {
      if (M.fight === 'hall' || M.fight === 'racks') { const R = Pl.hallSite({ solids: [] }, M.fight); if (how === 'lose') { inHall({ x: 450, y: M.fight === 'hall' ? 380 : 230 }); run(.3); } else { inHall(R.gate); call('interact'); } need(sim.fight, 'no fight in the hall'); fight(how); continue; }
      if (M.fight === 'tower') { const F = inTower(); if (how === 'lose') { Object.assign(P, { ix: F.posts[0].x, iy: F.posts[0].y + 60 }); run(.3); } else { run(.1); call('interact'); } need(sim.fight, 'no fight in the tower'); fight(how); continue; }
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
    if (c === 'query') { outside(); enter(Pl.cityHall()); call('interact'); answer(c); call('interact'); outside(); return; }
    if (c === 'seal') { const b = Pl.towerSite(); if (P.inside?.id !== b.id) outside(); enter(b); call('interact'); answer(c); call('interact'); return; }
    if (c === 'interlock') { const A = Pl.annexSite(); doorOf(A); call('interact'); near(A.panel); run(.2); call('interact'); answer(c); return; }
    if (c === 'feedback' || c === 'rundown') { inHall(c === 'feedback' ? Pl.HALL.loop : Pl.HALL.heart); call('interact'); answer(c); call('interact'); return; }
    if (['handshake', 'key', 'root'].includes(c)) {
      under(); const host = c === 'root' ? U.HOST_ANNEX : U.handshakePuzzle(SEED).right; stand((U.handshakePuzzle(SEED).right + 1) % 6); call('interact'); call('consoleSolve', c, null);
      stand(host); call('interact'); answer(c); P.under.trace = 0; looks(); return;
    }
    const X = L.lessonSites(), k = c === 'continuity' ? X.cabinets.residential : c === 'resistance' ? X.cabinets.commerce : c === 'short' ? X.civic.panel : c === 'teach' ? L.siteOf('cabin').panel : X[M.fight].panel;
    if (c === 'continuity') { near(X.substation.gate); run(.5); }
    if (c === 'short') { put(X.civic.cx, X.civic.cy); run(1); }   // the live fence
    near(k); call('interact'); answer(c); return;
  }
  if (id === 'one-street') { outside(); near(L.siteOf('street')); run(.5); call('interact'); call('interact'); return; }
  if (M.meet) { outside(); const T = sim.statusFor(ID).campaign.target; need(T, 'nobody to meet'); if (id === 'far-road') near(L.siteOf('fargate')); put(T.x + 700, T.y); run(1); const T2 = sim.statusFor(ID).campaign.target; put(T2.x + 25, T2.y); run(.5); talk(id.length); return; }
  if (M.enter) { doorOf(Pl.annexSite()); call('interact'); need(P.inside, 'the door is shut'); run(.5); talk(id.length); return; }
  outside(); run((M.call || 8) + 1, { f: .4, s: 0, h: ticks % 6 });   // a call, or Harold running up
  for (let i = 0; i < 40 && !sim.statusFor(ID).scene; i++) run(.5); need(sim.statusFor(ID).scene, 'nobody spoke'); talk(id.length);
}

function doorOf(A) { const o = [[0, -14], [0, 14], [-14, 0], [14, 0]][A.front]; put(A.door.x + o[0], A.door.y + o[1]); run(.2); }
function secondHalf() { const c = createCampaign(SEED); while (c.mission !== SPLIT) completeMission(c, c.mission); c.lease = null; c.callsign = 'Tesla'; c.flags.push('powered', 'raid-won', 'plant-won', 'civic-won'); return JSON.parse(JSON.stringify(c)); }
open(HALF === 2 ? secondHalf() : null); run(1); if (HALF === 1) errands('dark'); let turns = 0;
while (!MISSIONS[sim.campaign.mission].open && !(HALF === 1 && sim.campaign.mission === SPLIT)) {
  const m = sim.campaign.mission; play(m); need(sim.campaign.mission !== m || ++turns < 4, 'no way on'); if (sim.campaign.mission !== m) { turns = 0; mark(m); }
  if (m === 'resistance' && sim.campaign.lease) { sim.campaign.lease.left = .5; outside(); run(1); mark('the lease ends'); }
  if (m === 'load-raid' && sim.campaign.mission !== m) { errands('lit'); const s = JSON.parse(JSON.stringify(sim.campaign)); open(s); run(1); mark('loaded again'); }
}
if (HALF === 2) {
  const A = Pl.annexSite(); outside(); put(A.gate.x, A.gate.y); run(1); talk(); doorOf(A); call('interact'); run(1); Object.assign(P, { ix: Pl.HALL.heart.x, iy: Pl.HALL.heart.y }); call('interact'); outside(); put(A.van.meet.x, A.van.meet.y); call('interact'); run(1); call('act', { t: 'lift' }); run(1); mark('ANNEX'); again();
  under(); stand(U.HOST_ANNEX); call('interact'); outside(); under(); { const w = P.under.U.stacks.find(k => k.host === 0); for (let i = 0; i < 1800 && P.under; i++) { if (i % 90 === 0) { const m = P.under.U.mats.find(k => k.id === w.mat); Object.assign(P.under, { x: m.x, y: m.y, on: m.id }); } run(DT); } }
  outside(); errands('after');
}
}
