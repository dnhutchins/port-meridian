// Port Meridian game server: HTTP (health, scores) + WebSocket gateway.
// Each (room, seed) pair runs in its own worker thread; this thread only routes
// messages, enforces limits and owns persistence.
import http from 'node:http';
import { Worker } from 'node:worker_threads';
import { WebSocketServer } from 'ws';
import { openStore, validToken } from './store.js';
import {
  GAME_VERSION, PROTOCOL_VERSION, GENERATOR_VERSION, SIMULATION_HZ, SNAPSHOT_HZ, MAX_PLAYERS_PER_ROOM,
  normalizeCitySeed, sanitizePlayerName
} from '../../../packages/shared/src/index.js';

const PORT = Number(process.env.PORT) || 8000;
const MAX_ROOMS = Math.max(1, Number(process.env.PM_MAX_ROOMS) || 8);
const MAX_PLAYERS = Math.min(MAX_PLAYERS_PER_ROOM, Math.max(1, Number(process.env.PM_MAX_PLAYERS) || MAX_PLAYERS_PER_ROOM));
const ROOM_IDLE_MS = Math.max(5, Number(process.env.PM_ROOM_IDLE_SECONDS) || 90) * 1000;
const DATA_DIR = process.env.PM_DATA_DIR || '/data';
// weather is live (seeded cycle) unless pinned; city density trims the generated fill.
const WEATHER = ['clear', 'cloudy', 'rain', 'fog', 'storm'].includes(String(process.env.PM_WEATHER || '').toLowerCase()) ? String(process.env.PM_WEATHER).toLowerCase() : 'live';
const DENSITY = ['full', 'medium', 'light', 'off'].includes(String(process.env.PM_FILL_DENSITY || '').toLowerCase()) ? String(process.env.PM_FILL_DENSITY).toLowerCase() : 'full';
const COLORS = ['#55d7d6', '#f5c56b', '#ff7a6b', '#9b8cff', '#6be38f', '#ff9ad5', '#ffd36b', '#6bb8ff', '#c8ff6b', '#ffa46b'];

function allowedOrigins() {
  const raw = String(process.env.ALLOWED_ORIGINS || '').trim();
  if (!raw || raw === '*') return ['*'];
  return raw.split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
}
const ORIGINS = allowedOrigins();
const originOk = origin => !origin || ORIGINS.includes('*') || ORIGINS.includes(origin);
if (ORIGINS.includes('*')) console.warn('[port-meridian] ALLOWED_ORIGINS is "*" — any website can open game connections. Set it to your client origin.');

const store = await openStore(DATA_DIR);
const rooms = new Map();    // key → room

function createRoom(roomId, seed) {
  const key = `${roomId}|${seed}`;
  const records = Object.entries(store.topScores(seed, 1)).map(([board, list]) => [board, { name: list[0].name, value: list[0].value }]);
  const campaignState = store.getCampaign(seed);
  const worker = new Worker(new URL('./room-worker.js', import.meta.url), { workerData: { seed, records, weather: WEATHER, density: DENSITY, campaignState } });
  const room = { key, roomId, seed, worker, sockets: new Map(), tokens: new Map(), nextPid: 1, ready: false, fingerprint: null, idleTimer: null, stats: null, pending: [], created: Date.now() };
  worker.on('message', msg => onWorkerMessage(room, msg));
  worker.on('error', error => { console.error(`[room ${key}] worker error`, error); closeRoom(room, 'The city crashed — please reconnect.'); });
  worker.on('exit', () => rooms.delete(key));
  rooms.set(key, room);
  console.log(`[port-meridian] room ${key} created (${rooms.size}/${MAX_ROOMS})`);
  return room;
}
function closeRoom(room, reason) {
  for (const ws of room.sockets.values()) { try { ws.close(1011, reason || 'Room closed'); } catch { /* ignore */ } }
  room.sockets.clear();
  rooms.delete(room.key);
  try { room.worker.postMessage({ t: 'shutdown' }); } catch { /* ignore */ }
  setTimeout(() => room.worker.terminate().catch(() => {}), 500);
}
function touchIdle(room) {
  clearTimeout(room.idleTimer);
  if (room.sockets.size === 0) room.idleTimer = setTimeout(() => { if (room.sockets.size === 0) { console.log(`[port-meridian] room ${room.key} idle — closing`); closeRoom(room); } }, ROOM_IDLE_MS);
}
function onWorkerMessage(room, msg) {
  switch (msg.t) {
    case 'ready':
      room.ready = true; room.fingerprint = msg.fingerprint;
      console.log(`[port-meridian] room ${room.key} built in ${msg.buildMs} ms · ${msg.fingerprint.buildings} buildings · ${msg.fingerprint.roads} roads`);
      for (const fn of room.pending.splice(0)) fn();
      break;
    case 'send': {
      const targets = msg.to === '*' ? room.sockets.values() : msg.to.map(pid => room.sockets.get(pid)).filter(Boolean);
      for (const ws of targets) if (ws.readyState === 1) ws.send(msg.data);
      break;
    }
    case 'bin': {
      const ws = room.sockets.get(msg.to);
      if (ws && ws.readyState === 1 && ws.bufferedAmount < 512 * 1024) ws.send(msg.data, { binary: true });
      break;
    }
    case 'campaign': {
      try { store.saveCampaign(room.seed, msg.state); } catch (e) { console.warn('[campaign] save failed', e.message); }
      break;
    }
    case 'profile': {
      const token = room.tokens.get(msg.pid); if (!token) break;
      const name = room.sockets.get(msg.pid)?.playerName || 'Driver';
      try { store.saveProfile(token.token, { name: token.name || name, cash: msg.cash, garage: msg.garage, stats: msg.stats }); } catch (e) { console.warn('[store] save failed', e.message); }
      if (msg.final) room.tokens.delete(msg.pid);
      break;
    }
    case 'score': {
      const token = room.tokens.get(msg.playerId); if (!token) break;
      try { store.submitScore(room.seed, msg.board, token.token, msg.name, msg.value, msg.better); } catch (e) { console.warn('[store] score failed', e.message); }
      break;
    }
    case 'ghost': {
      try { store.saveGhost(msg.seed, msg.race, msg.name, msg.time, msg.data); } catch (e) { console.warn('[store] ghost failed', e.message); }
      break;
    }
    case 'stats': room.stats = msg; break;
  }
}

// ---------------------------------------------------------------- HTTP
function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && originOk(origin)) { res.setHeader('Access-Control-Allow-Origin', ORIGINS.includes('*') ? '*' : origin); res.setHeader('Vary', 'Origin'); }
}
function json(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); }
const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': '*' }); return res.end(); }
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/health') {
    for (const r of rooms.values()) try { r.worker.postMessage({ t: 'stats' }); } catch { /* ignore */ }
    await new Promise(r => setTimeout(r, 60));
    return json(res, 200, {
      ok: true, service: 'port-meridian-node-simulation', version: GAME_VERSION, protocolVersion: PROTOCOL_VERSION, generatorVersion: GENERATOR_VERSION,
      simulationHz: SIMULATION_HZ, snapshotHz: SNAPSHOT_HZ, maxRooms: MAX_ROOMS, maxPlayersPerRoom: MAX_PLAYERS, store: store.kind,
      activeRooms: rooms.size, activePlayers: [...rooms.values()].reduce((n, r) => n + r.sockets.size, 0),
      rooms: [...rooms.values()].map(r => ({ room: r.roomId, seed: r.seed, players: r.sockets.size, ready: r.ready, ...(r.stats || {}) }))
    });
  }
  if (url.pathname === '/scores') {
    const seed = normalizeCitySeed(url.searchParams.get('seed'));
    try { return json(res, 200, { seed, boards: store.topScores(seed, 5) }); } catch (e) { return json(res, 500, { error: e.message }); }
  }
  if (url.pathname === '/ghost') {
    const seed = normalizeCitySeed(url.searchParams.get('seed')), race = Number(url.searchParams.get('race'));
    if (!Number.isSafeInteger(race)) return json(res, 400, { error: 'Bad race' });
    const g = store.getGhost(seed, race);
    return g ? json(res, 200, { seed, race, ...g }) : json(res, 404, { error: 'No ghost yet' });
  }
  if (url.pathname === '/') return json(res, 200, { service: 'Port Meridian game server', version: GAME_VERSION, health: '/health', scores: '/scores?seed=…', websocket: '/ws/port_meridian' });
  json(res, 404, { error: 'Not found' });
});

// ---------------------------------------------------------------- WebSocket
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024, perMessageDeflate: false });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost');
  const m = /^\/ws\/([A-Za-z0-9_-]{1,40})\/?$/.exec(url.pathname);
  if (!m) { socket.write('HTTP/1.1 404 Not Found\r\n\r\n'); return socket.destroy(); }
  if (!originOk(req.headers.origin)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return socket.destroy(); }
  wss.handleUpgrade(req, socket, head, ws => onSocket(ws, m[1]));
});

function fail(ws, message, code = 1008) { try { ws.send(JSON.stringify({ t: 'error', message })); ws.close(code, message.slice(0, 100)); } catch { /* ignore */ } }

function onSocket(ws, roomId) {
  let room = null, pid = null, joined = false, msgCount = 0, windowStart = Date.now();
  const joinTimer = setTimeout(() => { if (!joined) fail(ws, 'Expected a join message.'); }, 10000);
  ws.on('message', (raw, isBinary) => {
    const now = Date.now();
    if (now - windowStart > 1000) { windowStart = now; msgCount = 0; }
    if (++msgCount > 120) return;                        // flood guard
    if (isBinary || raw.length > 65000) return;
    let data; try { data = JSON.parse(raw.toString()); } catch { return; }
    if (!data || typeof data !== 'object') return;
    if (!joined) {
      if (data.t !== 'join') return fail(ws, 'First message must be a join.');
      if (data.protocolVersion !== PROTOCOL_VERSION) return fail(ws, `Protocol mismatch — client ${data.protocolVersion}, server ${PROTOCOL_VERSION}. Reload the page.`);
      const seed = normalizeCitySeed(data.seed), key = `${roomId}|${seed}`;
      room = rooms.get(key);
      if (!room) {
        if (rooms.size >= MAX_ROOMS) return fail(ws, `This server is hosting its maximum of ${MAX_ROOMS} cities. Join one of the running seeds or try later.`, 1013);
        room = createRoom(roomId, seed);
      }
      if (room.sockets.size >= MAX_PLAYERS) return fail(ws, `That city is full (${MAX_PLAYERS} players).`, 1013);
      joined = true; clearTimeout(joinTimer);
      pid = room.nextPid++; if (room.nextPid > 60000) room.nextPid = 1;
      const name = sanitizePlayerName(data.name);
      const token = validToken(data.token) ? data.token : null;
      const profile = token ? store.getProfile(token) : null;
      ws.playerName = name;
      room.sockets.set(pid, ws); clearTimeout(room.idleTimer);
      if (token) room.tokens.set(pid, { token, name });
      const color = COLORS[(pid - 1) % COLORS.length];
      const go = () => room.worker.postMessage({ t: 'join', pid, name, color, profile });
      if (room.ready) go(); else room.pending.push(go);
      return;
    }
    room.worker.postMessage({ t: 'msg', pid, data });
  });
  ws.on('close', () => {
    clearTimeout(joinTimer);
    if (room && pid !== null) {
      room.sockets.delete(pid);
      try { room.worker.postMessage({ t: 'leave', pid }); } catch { /* ignore */ }
      touchIdle(room);
    }
  });
  ws.on('error', () => {});
}

server.listen(PORT, '0.0.0.0', () => console.log(`[port-meridian] v${GAME_VERSION} listening on :${PORT} · protocol ${PROTOCOL_VERSION} · rooms ≤ ${MAX_ROOMS} · store ${store.kind} (${DATA_DIR})`));
const shutdown = () => { console.log('[port-meridian] shutting down'); for (const r of rooms.values()) closeRoom(r, 'Server restarting'); setTimeout(() => { store.close(); process.exit(0); }, 400); };
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
