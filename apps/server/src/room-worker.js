// One world per worker thread: the shared generator builds the spawn town from
// the seed and streams the rest in around players,
// the shared sim runs at 30 Hz, and each player gets an interest-managed binary
// snapshot at 15 Hz, relative to an origin near them.
import { parentPort, workerData } from 'node:worker_threads';
import * as W from '../../../packages/shared/src/world.js';
import { createSim } from '../../../packages/shared/src/sim.js';
import {
  HEADER, VEH_REC, PED_REC, PLY_REC, writeHeader, writeVehicle, writePed, writePlayer, writeSelf, selfBytes, snapshotOrigin
} from '../../../packages/shared/src/protocol.js';
import { SIMULATION_HZ, SNAPSHOT_HZ, INTEREST_NEAR, INTEREST_FAR, INTEREST_PEDS } from '../../../packages/shared/src/index.js';

const { seed, records: recordList = [], weather = 'live', density = 'full', campaignState = null } = workerData;
const t0 = performance.now();
const fingerprint = W.buildWorld(seed, { render: false, fill: density, pinSpawn: true });
const buildMs = Math.round(performance.now() - t0);

const meta = new Map();     // pid → {name, color, status}
const post = (msg, transfer) => parentPort.postMessage(msg, transfer);
const sendTo = (to, obj) => post({ t: 'send', to, data: JSON.stringify(obj) });

function emit(target, msg) {
  if (target === '*') return sendTo('*', msg);
  if (typeof target === 'number') return sendTo([target], msg);
  if (target && target.near) {
    const { x, y, r } = target.near, list = [];
    for (const P of sim.players.values()) {
      if (P.id === target.except) continue;
      if (Math.abs(P.x - x) < r && Math.abs(P.y - y) < r) list.push(P.id);
    }
    if (list.length) sendTo(list, msg);
  }
}
const sim = createSim({
  emit, offline: false, campaignMode: true, campaignState, records: new Map(recordList), stream: true, streamBudget: 5,
  onCampaignChange: state => post({ t: 'campaign', state }),
  onScore: s => post({ t: 'score', ...s })
});
if (weather !== 'live') sim.setWeather(weather);

// ---------------------------------------------------------------- snapshots
let tick = 0, snapCount = 0;
const stats = { bytes: 0, snaps: 0, tickMs: 0 };
const CELL = 1000, grid = new Map();
function gridVehicles() {
  grid.clear();
  for (const v of W.vehicles) { if (v.dormant) continue; const k = W.hkey(Math.floor(v.x / CELL), Math.floor(v.y / CELL)); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(v); }
}
function vehiclesFor(P, far) {
  const q = P.vehicle || P, cx = q.x, cy = q.y, R = far ? INTEREST_FAR : INTEREST_NEAR, R2 = R * R, out = [];
  const g0 = Math.floor((cx - R) / CELL), g1 = Math.floor((cx + R) / CELL), h0 = Math.floor((cy - R) / CELL), h1 = Math.floor((cy + R) / CELL);
  const must = new Set();
  if (P.vehicle) must.add(P.vehicle);
  if (P.tow) { must.add(P.tow.truck); must.add(P.tow.car); }
  for (let gx = g0; gx <= g1; gx++) for (let gy = h0; gy <= h1; gy++) {
    const a = grid.get(W.hkey(gx, gy)); if (!a) continue;
    for (const v of a) { const dx = v.x - cx, dy = v.y - cy; if (dx * dx + dy * dy <= R2 || must.has(v)) { out.push(v); must.delete(v); } }
  }
  for (const v of must) if (Math.abs(v.x - cx) < 8000 && Math.abs(v.y - cy) < 8000) out.push(v);   // must fit the 16-bit relative range
  return out;
}
function pedsFor(P) {
  const q = P.vehicle || P, out = [], R2 = INTEREST_PEDS * INTEREST_PEDS;
  for (const p of W.peds) { const dx = p.x - q.x, dy = p.y - q.y; if (dx * dx + dy * dy <= R2) out.push(p); }
  return out;
}
function snapshotFor(P, time) {
  const far = (snapCount + P.id) % 3 === 0, [ox, oy] = snapshotOrigin(P);
  const vs = vehiclesFor(P, far), ps = pedsFor(P), players = [...sim.players.values()];
  const size = HEADER + selfBytes(P) + 1 + players.length * PLY_REC + 2 + vs.length * VEH_REC + 2 + ps.length * PED_REC;
  const buf = new ArrayBuffer(size), view = new DataView(buf);
  writeHeader(view, tick, P.ack, time, sim.clock, ox, oy);
  let o = writeSelf(view, HEADER, P, ox, oy);
  view.setUint8(o, players.length); o += 1;
  for (const Q of players) { writePlayer(view, o, Q, P); o += PLY_REC; }
  view.setUint16(o, vs.length, true); o += 2;
  for (const v of vs) { writeVehicle(view, o, v, ox, oy); o += VEH_REC; }
  view.setUint16(o, ps.length, true); o += 2;
  for (const p of ps) { writePed(view, o, p, p.id, ox, oy); o += PED_REC; }
  return buf;
}
function sendSnapshots() {
  snapCount++;
  gridVehicles();
  const time = sim.elapsed;
  for (const P of sim.players.values()) {
    const buf = snapshotFor(P, time);
    stats.bytes += buf.byteLength; stats.snaps++;
    post({ t: 'bin', to: P.id, data: buf }, [buf]);
  }
}
function sendStatus() {
  for (const P of sim.players.values()) {
    const m = meta.get(P.id); if (!m) continue;
    const json = JSON.stringify({ t: 'me', s: sim.statusFor(P.id) });
    if (json !== m.status) { m.status = json; post({ t: 'send', to: [P.id], data: json }); }
  }
}
// police helicopters: tiny, so everyone gets all of them at 10 Hz while any are up
let heliWasUp = false;
function sendHelis() {
  const up = sim.helis.length > 0; if (!up && !heliWasUp) return; heliWasUp = up;
  post({ t: 'send', to: '*', data: JSON.stringify({ t: 'heli', h: sim.heliList(), now: +sim.elapsed.toFixed(2) }) });
}
let lastActs = '';
function sendActs() {
  const json = JSON.stringify({ t: 'acts', a: sim.publicActs() });
  if (json !== lastActs) { lastActs = json; post({ t: 'send', to: '*', data: json }); }
}
function saveProfiles(all) {
  for (const P of sim.players.values()) {
    if (!all && !P.dirty) continue;
    P.dirty = false;
    post({ t: 'profile', pid: P.id, cash: P.cash, garage: P.garage, stats: P.stats });
  }
}

// ---------------------------------------------------------------- loop
const DT = 1 / SIMULATION_HZ, SNAP_EVERY = Math.round(SIMULATION_HZ / SNAPSHOT_HZ);
let next = performance.now();
function loop() {
  const now = performance.now();
  let steps = 0;
  while (now >= next && steps < 4) {
    const a = performance.now();
    sim.tick(DT); tick++;
    if (tick % SNAP_EVERY === 0) sendSnapshots();
    if (tick % 8 === 0) sendStatus();
    if (tick % 3 === 0) sendHelis();
    if (tick % 30 === 0) sendActs();
    if (tick % 300 === 0) saveProfiles(false);
    stats.tickMs = stats.tickMs * .95 + (performance.now() - a) * .05;
    next += DT * 1000; steps++;
  }
  if (now - next > 500) next = now;            // fell far behind: drop time rather than spiral
  setTimeout(loop, Math.max(0, next - performance.now()));
}

parentPort.on('message', msg => {
  if (msg.t === 'join') {
    const P = sim.addPlayer({ id: msg.pid, name: msg.name, color: msg.color, profile: msg.profile });
    meta.set(P.id, { name: P.name, color: P.color, status: '' });
    const roster = [...sim.players.values()].map(Q => ({ id: Q.id, name: Q.name, color: Q.color }));
    sendTo([P.id], {
      t: 'welcome', pid: P.id, seed: fingerprint.seed, fingerprint, x: P.x, y: P.y, a: P.a, clock: sim.clock,
      simulationHz: SIMULATION_HZ, snapshotHz: SNAPSHOT_HZ, roster, catalog: sim.catalog(), acts: sim.publicActs(), tick, props: sim.knockedList(), fences: sim.brokenList(), now: sim.elapsed, weather: sim.weatherFix, density, woken: [...sim.woken]
    });
    for (const Q of sim.players.values()) if (Q.id !== P.id) sendTo([Q.id], { t: 'roster', add: [{ id: P.id, name: P.name, color: P.color }] });
    sendTo('*', { t: 'toast', text: `${P.name} arrived in the city.`, quiet: true });
    return;
  }
  if (msg.t === 'leave') {
    const P = sim.players.get(msg.pid);
    if (P) { post({ t: 'profile', pid: P.id, cash: P.cash, garage: P.garage, stats: P.stats, final: true }); const name = P.name; sim.removePlayer(msg.pid); sendTo('*', { t: 'roster', remove: [msg.pid] }); sendTo('*', { t: 'toast', text: `${name} left the city.`, quiet: true }); }
    meta.delete(msg.pid);
    return;
  }
  if (msg.t === 'msg') {
    const { pid, data: d } = msg; if (!sim.players.has(pid) || !d) return;
    switch (d.t) {
      case 'cmd': sim.queueCmds(pid, d.c); break;
      case 'e': sim.interact(pid); break;
      case 'relay-solve': sim.solveRelay(pid, Array.isArray(d.rotations) ? d.rotations.slice(0, 49) : []); break;
      case 'bail': sim.bail(pid); break;
      case 'horn': sim.horn(pid); break;
      case 'tow': sim.callTow(pid); break;
      case 'act': if (typeof d.kind === 'string') sim.activity(pid, { kind: d.kind }); break;
      case 'garage': sim.garage(pid, { op: String(d.op || ''), i: d.i | 0, c: d.c | 0 }); break;
      case 'rail': sim.rail(pid, { op: String(d.op || ''), to: String(d.to || '').slice(0, 40) }); break;
      case 'chat': sim.chat(pid, d.text); break;
      case 'emote': sim.emote(pid, d.e); break;
      case 'ping': sim.ping(pid, d.x, d.y); break;
      case 'vote': sim.voteHour(pid); break;
      case 'rtt': sendTo([pid], { t: 'rtt', time: d.time }); break;
      case 'ghost': {
        // Only accept a ghost for a race this player just finished, at the time the server measured.
        const P = sim.players.get(pid), f = P && P.lastFinish, data = d.data;
        if (!f || f.race !== Number(d.race) || !Array.isArray(data) || data.length < 30 || data.length > 9000 || data.length % 3) break;
        if (!data.every(n => Number.isInteger(n) && Math.abs(n) <= 40000000)) break;
        P.lastFinish = null;
        post({ t: 'ghost', seed: fingerprint.seed, race: f.race, time: +f.time.toFixed(2), name: P.name, data });
        break;
      }
    }
    return;
  }
  if (msg.t === 'stats') {
    const avg = stats.snaps ? Math.round(stats.bytes / stats.snaps) : 0;
    post({ t: 'stats', players: sim.players.size, avgSnapshotBytes: avg, kbpsPerPlayer: +(avg * SNAPSHOT_HZ * 8 / 1000).toFixed(1), tickMs: +stats.tickMs.toFixed(2), vehicles: W.vehicles.length, peds: W.peds.length, units: W.unitStats().ready, buildMs });
    stats.bytes = 0; stats.snaps = 0;
    return;
  }
  if (msg.t === 'shutdown') { saveProfiles(true); setTimeout(() => process.exit(0), 50); }
});

post({ t: 'ready', fingerprint, buildMs });
loop();
