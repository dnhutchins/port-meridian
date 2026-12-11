import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { decodeSnapshot } from '../../../packages/shared/src/protocol.js';
import { PROTOCOL_VERSION, GAME_VERSION } from '../../../packages/shared/src/index.js';
import * as W from '../../../packages/shared/src/world.js';

// What the server should build for this seed: the same pure function of the seed, run here.
const expected = density => W.buildWorld('harbor-falcon-42', { render: false, fill: density, pinSpawn: true });

const ORIGIN = 'http://game.test';
async function startServer(env = {}) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-test-'));
  const proc = spawn(process.execPath, ['--no-warnings', 'src/main.js'], {
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, PORT: String(port), PM_DATA_DIR: dir, ALLOWED_ORIGINS: ORIGIN, PM_ROOM_IDLE_SECONDS: '5', ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  for (let i = 0; i < 100; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/health`); if (r.ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 100)); }
  return { port, dir, stop: () => new Promise(r => { proc.once('exit', r); proc.kill('SIGTERM'); }) };
}
function client(port, join, origin = ORIGIN) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/port_meridian`, { origin });
  const c = { ws, msgs: [], snaps: [], welcome: null };
  c.ready = new Promise((resolve, reject) => {
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', protocolVersion: PROTOCOL_VERSION, seed: 'harbor-falcon-42', name: 'Tester', ...join })));
    ws.on('message', (d, bin) => {
      if (bin) { c.snaps.push(decodeSnapshot(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength))); return; }
      const m = JSON.parse(d.toString()); c.msgs.push(m);
      if (m.t === 'welcome') { c.welcome = m; resolve(c); }
      if (m.t === 'error') reject(new Error(m.message));
    });
    ws.on('error', reject);
    ws.on('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
  });
  c.send = m => ws.send(JSON.stringify(m));
  c.close = () => new Promise(r => { ws.once('close', r); ws.close(); });
  return c;
}
const wait = ms => new Promise(r => setTimeout(r, ms));

test('join → welcome with world fingerprint, binary snapshots, input acks and prediction state', async () => {
  const s = await startServer();
  try {
    const a = await client(s.port, { token: 'a'.repeat(32) }).ready;
    const fp = expected('full');
    assert.equal(a.welcome.fingerprint.hash, fp.hash, 'server generated the city itself from the seed');
    assert.equal(a.welcome.fingerprint.town, 'PORT MERIDIAN'); assert.equal(a.welcome.fingerprint.generator, 12);
    assert.ok(a.welcome.catalog.every(v => !v.dormant), 'dormant parked cars stay out of the catalog (the client builds them from the seed)');
    let q = 0; const timer = setInterval(() => a.send({ t: 'cmd', c: [{ q: ++q, dt: 1 / 30, f: 1, s: 0, h: 0 }] }), 33);
    a.send({ t: 'e' });
    await wait(1500); clearInterval(timer);
    const snap = a.snaps.at(-1);
    assert.ok(a.snaps.length >= 15, `~15 Hz snapshots (got ${a.snaps.length})`);
    assert.ok(snap.ack > 20, 'server acknowledges processed input sequence numbers');
    assert.ok(snap.self.inVehicle && snap.self.vehicle, 'driver receives full vehicle state for reconciliation');
    assert.ok(Math.min(...a.snaps.map(x => x.vehicles.length)) < 100, 'interest management trims far-away vehicles');
    assert.ok(snap.vehicles.length > 3, `traffic streams in around the player (${snap.vehicles.length} cars in view)`);
    assert.ok(a.msgs.some(m => m.t === 'spawn'), 'new cars are announced as they appear');
    const avg = a.snaps.reduce((n, x) => n + x.bytes, 0) / a.snaps.length;
    assert.ok(avg < 4000, `snapshots stay small (avg ${Math.round(avg)} bytes)`);
    const health = await (await fetch(`http://127.0.0.1:${s.port}/health`)).json();
    assert.equal(health.activeRooms, 1); assert.equal(health.activePlayers, 1); assert.equal(health.version, GAME_VERSION);
    await a.close();
  } finally { await s.stop(); }
});

test('rejects foreign origins, wrong protocol, and caps concurrent cities', async () => {
  const s = await startServer({ PM_MAX_ROOMS: '1' });
  try {
    await assert.rejects(client(s.port, {}, 'http://evil.test').ready, /403/);
    await assert.rejects(client(s.port, { protocolVersion: 3 }).ready, /Protocol mismatch/);
    const a = await client(s.port, {}).ready;
    await assert.rejects(client(s.port, { seed: 'some-other-city' }).ready, /maximum of 1 cities/);
    const b = await client(s.port, {}).ready;   // same seed joins the existing room
    assert.equal(b.welcome.roster.length, 2);
    await a.close(); await b.close();
  } finally { await s.stop(); }
});

test('chat and pings are broadcast; cash and garage persist across sessions by token', async () => {
  const s = await startServer();
  try {
    const token = 'b'.repeat(32);
    const a = await client(s.port, { token, name: 'Persist' }).ready, b = await client(s.port, {}).ready;
    a.send({ t: 'chat', text: '<b>hi</b> there' }); a.send({ t: 'ping', x: 5000, y: 5000 });
    await wait(400);
    const chat = b.msgs.find(m => m.t === 'chat'), ping = b.msgs.find(m => m.t === 'ping');
    assert.equal(chat.text, 'bhi/b there', 'markup characters are stripped');
    assert.equal(ping.name, 'Persist');
    await b.close(); await a.close(); await wait(300);
    const db = path.join(s.dir, 'port-meridian.sqlite');
    assert.ok(fs.existsSync(db) || fs.existsSync(path.join(s.dir, 'port-meridian.json')), 'profile store written');
  } finally { await s.stop(); }
});

test('campaign: the store keeps it per seed (sqlite and json), and a room starts from what was saved', async () => {
  const { openStore } = await import('../src/store.js');
  const { createCampaign, completeMission } = await import('../../../packages/shared/src/campaign.js');
  const c = createCampaign('harbor-falcon-42'); completeMission(c, 'dark-city');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-campaign-'));
  let st = await openStore(dir);
  assert.equal(st.getCampaign('harbor-falcon-42'), null, 'nothing saved yet');
  st.saveCampaign('harbor-falcon-42', c); st.saveCampaign('other-seed', createCampaign('other-seed'));
  assert.deepEqual(st.getCampaign('harbor-falcon-42'), c);
  assert.equal(st.getCampaign('other-seed').mission, 'dark-city', 'each seed has its own');
  st.close(); st = await openStore(dir);
  assert.deepEqual(st.getCampaign('harbor-falcon-42'), c, 'survives a restart'); st.close();
  const s = await startServer({ PM_DATA_DIR: dir });
  try {
    const a = await client(s.port, { token: 'd'.repeat(32) }).ready;
    await wait(700);
    const me = [...a.msgs].reverse().find(m => m.t === 'me');
    assert.equal(me.s.campaign.mission, 'trace-feeder', 'the room resumed the saved campaign');
    assert.equal(me.s.campaign.grid.feeders.civic, 'emergency'); assert.equal(me.s.campaign.grid.services.radio, 'online');
    assert.ok(!JSON.stringify(me.s.campaign).includes('annex'), 'the hidden plot never goes over the wire');
    await a.close();
  } finally { await s.stop(); }
});

test('street props: a knock is authoritative, reaches nearby players and is in the welcome for late joiners', async () => {
  const W = await import('../../../packages/shared/src/world.js');
  const { PROP_SPEC } = await import('../../../packages/shared/src/props.js');
  W.buildWorld('harbor-falcon-42', { render: false });
  const s = await startServer();
  try {
    const a = await client(s.port, { name: 'Kicker' }).ready, b = await client(s.port, { name: 'Watcher' }).ready;
    let x = a.welcome.x, y = a.welcome.y, q = 0;
    let target = null, bd = 1e9;
    // a loose prop with open ground on one side of it to run in from
    const clear = (p, k) => !W.solidAt(p.x + p.nx * k, p.y + p.ny * k, 10, 9, 0, 6), side = p => clear(p, 26) ? 26 : clear(p, -26) ? -26 : 0;
    // …that we can walk to: straight, or with one turn (along x then y, or y then x)
    const open = (ax, ay, bx, by) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 8); for (let i = 1; i < n; i++) if (W.solidAt(ax + (bx - ax) * i / n, ay + (by - ay) * i / n, 10, 9, 0, 6)) return false; return true; };
    const route = p => { const k = side(p), gx = p.x + p.nx * k, gy = p.y + p.ny * k; if (open(x, y, gx, gy)) return [{ x: gx, y: gy }];
      for (const m of [{ x: gx, y }, { x, y: gy }]) if (open(x, y, m.x, m.y) && open(m.x, m.y, gx, gy)) return [m, { x: gx, y: gy }]; return null; };
    let wps = null;
    for (const p of W.PROPS) { if (PROP_SPEC[p.k].solid || p.nx === undefined || !side(p)) continue; const d = Math.hypot(p.x - x, p.y - y); if (d >= bd || d > 1500) continue; const r = route(p); if (r) { bd = d; target = p; wps = r; } }
    // walk there, then run straight into it
    wps.push({ x: target.x, y: target.y });
    const deadline = Date.now() + 30000;
    let wi = 0;
    while (Date.now() < deadline && !a.msgs.some(m => m.k === 'prop')) {
      const snap = a.snaps[a.snaps.length - 1]; if (snap) { x = snap.self.x; y = snap.self.y; }
      if (wi < wps.length - 1 && Math.hypot(wps[wi].x - x, wps[wi].y - y) < 6) wi++;
      const tx = wps[wi].x, ty = wps[wi].y;
      const cmds = []; for (let i = 0; i < 3; i++) cmds.push({ q: ++q, dt: 1 / 30, f: 1, s: 0, h: Math.atan2(ty - y, tx - x), run: true, hb: false, dn: false });
      a.send({ t: 'cmd', c: cmds });
      await new Promise(r => setTimeout(r, 100));
    }
    const fx = a.msgs.find(m => m.k === 'prop');
    assert.ok(fx, `the player punted something (target ${target.k} ${Math.round(bd)} away)`);
    await new Promise(r => setTimeout(r, 300));
    assert.ok(b.msgs.some(m => m.k === 'prop' && m.id === fx.id), 'a nearby player sees the same knock');
    const c = await client(s.port, { name: 'Late' }).ready;
    assert.ok(c.welcome.props.some(k => k.id === fx.id && k.t0 === fx.t0), 'a late joiner gets the knocked props in the welcome');
    await Promise.all([a.close(), b.close(), c.close()]);
  } finally { await s.stop(); }
});

test('server weather + city density reach the client in the welcome', async () => {
  const s = await startServer({ PM_WEATHER: 'Rain', PM_FILL_DENSITY: 'light' });
  try {
    const a = await client(s.port, { token: 'w'.repeat(32) }).ready;
    assert.equal(a.welcome.weather, 'rain', 'pinned weather is announced');
    assert.equal(a.welcome.density, 'light');
    assert.equal(a.welcome.fingerprint.density, 'light', 'the server built the light city');
    const fp = expected('light'), full = expected('full');
    assert.equal(a.welcome.fingerprint.hash, fp.hash, 'the light version of the same city');
    assert.deepEqual(fp.spawn, full.spawn, 'same street plan and spawn');
    await a.close();
  } finally { await s.stop(); }
  const t = await startServer({ PM_WEATHER: 'nonsense' });
  try {
    const b = await client(t.port, { token: 'x'.repeat(32) }).ready;
    assert.equal(b.welcome.weather, null, 'anything else means the live cycle');
    assert.equal(b.welcome.density, 'full');
    await b.close();
  } finally { await t.stop(); }
});
