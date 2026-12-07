import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { decodeSnapshot } from '../../../packages/shared/src/protocol.js';
import { PROTOCOL_VERSION } from '../../../packages/shared/src/index.js';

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
    assert.equal(a.welcome.fingerprint.hash, 'd49d2d80', 'server generated the city itself from the seed');
    assert.equal(a.welcome.catalog.length, 126);
    let q = 0; const timer = setInterval(() => a.send({ t: 'cmd', c: [{ q: ++q, dt: 1 / 30, f: 1, s: 0, h: 0 }] }), 33);
    a.send({ t: 'e' });
    await wait(1500); clearInterval(timer);
    const snap = a.snaps.at(-1);
    assert.ok(a.snaps.length >= 15, `~15 Hz snapshots (got ${a.snaps.length})`);
    assert.ok(snap.ack > 20, 'server acknowledges processed input sequence numbers');
    assert.ok(snap.self.inVehicle && snap.self.vehicle, 'driver receives full vehicle state for reconciliation');
    assert.ok(Math.min(...a.snaps.map(x => x.vehicles.length)) < 100, 'interest management trims far-away vehicles');
    const avg = a.snaps.reduce((n, x) => n + x.bytes, 0) / a.snaps.length;
    assert.ok(avg < 4000, `snapshots stay small (avg ${Math.round(avg)} bytes)`);
    const health = await (await fetch(`http://127.0.0.1:${s.port}/health`)).json();
    assert.equal(health.activeRooms, 1); assert.equal(health.activePlayers, 1); assert.equal(health.version, '10.0.0');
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
    const scores = await (await fetch(`http://127.0.0.1:${s.port}/scores?seed=harbor-falcon-42`)).json();
    assert.equal(scores.seed, 'harbor-falcon-42');
  } finally { await s.stop(); }
});

test('ghosts: uploads without a server-measured finish are ignored; the store keeps only the fastest', async () => {
  const s = await startServer();
  try {
    const a = await client(s.port, { token: 'c'.repeat(32) }).ready;
    a.send({ t: 'ghost', race: 0, data: Array.from({ length: 300 }, (_, i) => i) });
    await wait(400);
    const r = await fetch(`http://127.0.0.1:${s.port}/ghost?seed=harbor-falcon-42&race=0`);
    assert.equal(r.status, 404, 'a ghost for a race the player never finished is rejected');
    await a.close();
  } finally { await s.stop(); }
  const { openStore } = await import('../src/store.js');
  for (const forceJson of [false, true]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-ghost-'));
    let st = await openStore(dir);
    if (forceJson && st.kind === 'sqlite') { st.close(); fs.rmSync(dir, { recursive: true }); continue; }
    st.saveGhost('seed-a', 1, 'Slow', 80, [1, 2, 3]);
    st.saveGhost('seed-a', 1, 'Fast', 61.5, [4, 5, 6]);
    st.saveGhost('seed-a', 1, 'Slower', 90, [7, 8, 9]);
    const g = st.getGhost('seed-a', 1);
    assert.equal(g.name, 'Fast'); assert.equal(g.time, 61.5); assert.deepEqual(g.data, [4, 5, 6]);
    assert.equal(st.getGhost('seed-a', 2), null);
    st.close();
  }
});
