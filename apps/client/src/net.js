// WebSocket client: JSON for events, binary for snapshots, a 30 Hz command pump
// that runs on a timer (not the render loop) so slow devices never starve the server.
import { PROTOCOL_VERSION } from '@port-meridian/shared';
import { decodeSnapshot } from '@port-meridian/shared/protocol';

export function websocketEndpoint(value, roomId = 'port_meridian') {
  const raw = String(value || '').trim();
  if (!raw) throw new Error('Enter a game server URL.');
  let parsed;
  try { parsed = new URL(raw.includes('://') ? raw : `http://${raw}`); }
  catch { throw new Error('Enter a valid game server URL, such as http://localhost:8000.'); }
  if (parsed.protocol === 'http:') parsed.protocol = 'ws:';
  else if (parsed.protocol === 'https:') parsed.protocol = 'wss:';
  else if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') throw new Error('Game server URL must use http://, https://, ws://, or wss://.');
  const clean = parsed.pathname.replace(/\/$/, '').replace(/\/ws\/[^/]*$/, '');
  parsed.pathname = `${clean}/ws/${encodeURIComponent(roomId)}`;
  parsed.hash = ''; parsed.search = '';
  return parsed.toString();
}
export function httpEndpoint(value) {
  const raw = String(value || '').trim(); if (!raw) return null;
  try {
    const u = new URL(raw.includes('://') ? raw : `http://${raw}`);
    if (u.protocol === 'ws:') u.protocol = 'http:'; else if (u.protocol === 'wss:') u.protocol = 'https:';
    u.pathname = u.pathname.replace(/\/$/, '').replace(/\/ws\/[^/]*$/, ''); u.hash = ''; u.search = '';
    return u.toString().replace(/\/$/, '');
  } catch { return null; }
}

export function createNetClient(hooks = {}) {
  let socket = null, connected = false, pid = null, rttTimer = null, pumpTimer = null;
  let outbox = [];
  const stats = { rtt: 0, bytesIn: 0, snaps: 0, lastBytes: 0 };

  function status(message, online = connected) { hooks.onStatus?.(message, online); }

  async function connect({ endpoint, roomId = 'port_meridian', seed, name, token }) {
    if (socket) disconnect(true);
    const url = websocketEndpoint(endpoint, roomId);
    status('Connecting…', false);
    const ws = new WebSocket(url); ws.binaryType = 'arraybuffer'; socket = ws;
    return await new Promise((resolve, reject) => {
      let settled = false;
      const timeout = setTimeout(() => { if (!settled) { settled = true; reject(new Error('Timed out waiting for the game server.')); try { ws.close(4000, 'timeout'); } catch { /* ignore */ } } }, 15000);
      const fail = e => { if (settled) return; settled = true; clearTimeout(timeout); reject(e instanceof Error ? e : new Error(String(e))); };
      ws.addEventListener('open', () => ws.send(JSON.stringify({ t: 'join', protocolVersion: PROTOCOL_VERSION, seed, name, token })));
      ws.addEventListener('message', ev => {
        if (ws !== socket) return;
        if (typeof ev.data !== 'string') {
          stats.bytesIn += ev.data.byteLength; stats.snaps++; stats.lastBytes = ev.data.byteLength;
          const snap = decodeSnapshot(ev.data); if (snap && connected) hooks.onSnapshot?.(snap);
          return;
        }
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (!m || typeof m !== 'object') return;
        if (m.t === 'welcome') {
          if (settled) return; settled = true; clearTimeout(timeout);
          connected = true; pid = m.pid;
          status(`Connected · ${m.roster?.length || 1} in city`, true);
          rttTimer = setInterval(() => send({ t: 'rtt', time: performance.now() }), 2000);
          pumpTimer = setInterval(pump, 1000 / 30);
          resolve(m);
          return;
        }
        if (m.t === 'rtt') { const r = performance.now() - m.time; stats.rtt = stats.rtt ? stats.rtt * .7 + r * .3 : r; return; }
        if (m.t === 'error') { const e = new Error(m.message || 'Game server error.'); if (!settled) fail(e); else status(`Server · ${e.message}`, connected); return; }
        hooks.onMessage?.(m);
      });
      ws.addEventListener('close', ev => {
        if (ws !== socket) return;
        const was = connected; teardown();
        if (!settled) fail(new Error(ev.reason || `Connection closed (code ${ev.code}).`));
        else if (was) { status(`Disconnected${ev.reason ? ' · ' + ev.reason : ''} (code ${ev.code}).`, false); hooks.onClose?.(ev); }
      });
      ws.addEventListener('error', () => { if (!settled) fail(new Error('Could not reach the game server. Check the URL and that it is running.')); });
    });
  }
  function teardown() { connected = false; pid = null; clearInterval(rttTimer); clearInterval(pumpTimer); outbox = []; socket = null; }
  function pump() {
    hooks.onPump?.();
    if (outbox.length && connected && socket?.readyState === 1) { socket.send(JSON.stringify({ t: 'cmd', c: outbox })); outbox = []; }
  }
  function send(m) {
    if (!connected || !socket || socket.readyState !== 1) return false;
    try { socket.send(JSON.stringify(m)); return true; } catch { return false; }
  }
  function queueCmd(c) { outbox.push(c); if (outbox.length > 60) outbox.splice(0, outbox.length - 60); }
  function disconnect(silent) {
    const s = socket; teardown();
    if (s && s.readyState < 2) try { s.close(1000, 'Client left'); } catch { /* ignore */ }
    if (!silent) { status('Offline · local simulation', false); hooks.onClose?.({ code: 1000 }); }
  }
  return {
    connect, disconnect, send, queueCmd, stats,
    get connected() { return connected; }, get pid() { return pid; }
  };
}
