import { PROTOCOL_VERSION } from '@port-meridian/shared';

function websocketEndpoint(value, roomId = 'port_meridian') {
  const raw = String(value || '').trim();
  if (!raw) throw new Error('Enter a game server URL.');
  let parsed;
  try { parsed = new URL(raw.includes('://') ? raw : `http://${raw}`); }
  catch { throw new Error('Enter a valid game server URL, such as http://localhost:8000.'); }
  if (parsed.protocol === 'http:') parsed.protocol = 'ws:';
  else if (parsed.protocol === 'https:') parsed.protocol = 'wss:';
  else if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') throw new Error('Game server URL must use http://, https://, ws://, or wss://.');
  const suffix = `/ws/${encodeURIComponent(roomId)}`;
  const cleanPath = parsed.pathname.replace(/\/$/, '');
  if (!cleanPath.endsWith(suffix)) parsed.pathname = `${cleanPath}${suffix}`;
  parsed.hash = '';
  return parsed.toString();
}

export function createMultiplayerClient(hooks = {}) {
  let socket = null;
  let connected = false;
  let sessionId = null;
  let roomId = null;
  let lastStatus = '';
  let inputSequence = 0;

  function status(message, online = connected) {
    if (message === lastStatus) return;
    lastStatus = message;
    hooks.onStatus?.(message, online);
  }

  async function connect({ endpoint, seed, name, spawn, manifest }) {
    if (socket) await disconnect();
    const url = websocketEndpoint(endpoint);
    status('Connecting to Python simulation…', false);
    const nextSocket = new WebSocket(url);
    socket = nextSocket;

    return await new Promise((resolve, reject) => {
      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Timed out waiting for the simulation server handshake.'));
          try { nextSocket.close(4000, 'Handshake timeout'); } catch { /* ignore */ }
        }
      }, 12000);

      const fail = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        reject(error instanceof Error ? error : new Error(String(error)));
      };

      nextSocket.addEventListener('open', () => {
        try {
          nextSocket.send(JSON.stringify({
            type: 'join', protocolVersion: PROTOCOL_VERSION, seed, name, spawn, manifest
          }));
        } catch (error) { fail(error); }
      });

      nextSocket.addEventListener('message', (event) => {
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        if (!message || typeof message !== 'object') return;

        if (message.type === 'welcome') {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          connected = true;
          sessionId = message.sessionId || null;
          roomId = message.roomId || 'port_meridian';
          inputSequence = 0;
          status(`Connected · ${message.playerCount || 1} player online · ${message.simulationHz || 30} Hz simulation`, true);
          resolve({
            roomId, sessionId, seed: message.seed, generatorVersion: message.generatorVersion,
            x: message.x, y: message.y, a: message.a,
            simulationHz: message.simulationHz, snapshotHz: message.snapshotHz
          });
          return;
        }
        if (message.type === 'snapshot') {
          hooks.onSnapshot?.(message);
          const players = Array.isArray(message.players) ? message.players : [];
          hooks.onPlayers?.(players);
          return;
        }
        if (message.type === 'action_result') {
          hooks.onAction?.(message);
          return;
        }
        if (message.type === 'notice') {
          hooks.onNotice?.(message.text || 'Server notice');
          return;
        }
        if (message.type === 'event') {
          hooks.onEvent?.(message);
          return;
        }
        if (message.type === 'error') {
          const error = new Error(message.message || 'Game server error.');
          if (!settled) fail(error);
          else status(`Server error · ${error.message}`, false);
        }
      });

      nextSocket.addEventListener('close', (event) => {
        const wasConnected = connected;
        connected = false;
        sessionId = null;
        roomId = null;
        hooks.onSnapshot?.(null);
        hooks.onPlayers?.([]);
        if (!settled) fail(new Error(`Connection closed before joining (code ${event.code}).`));
        else if (wasConnected) status(`Disconnected from city (code ${event.code}).`, false);
      });

      nextSocket.addEventListener('error', () => {
        if (!settled) fail(new Error('Could not reach the Python simulation server. Check the URL and server status.'));
        else status('Game server connection error.', false);
      });
    });
  }

  function send(message) {
    if (!connected || !socket || socket.readyState !== WebSocket.OPEN) return false;
    try { socket.send(JSON.stringify(message)); return true; }
    catch { return false; }
  }

  function sendInput(input) {
    return send({ type: 'input', sequence: ++inputSequence, ...input });
  }

  function interact() { return send({ type: 'interact' }); }
  function skipHour() { return send({ type: 'skip_hour' }); }
  function horn() { return send({ type: 'horn' }); }

  async function disconnect() {
    const previous = socket;
    socket = null;
    connected = false;
    sessionId = null;
    roomId = null;
    if (previous && previous.readyState < WebSocket.CLOSING) {
      try { previous.close(1000, 'Client left city'); } catch { /* already closed */ }
    }
    hooks.onSnapshot?.(null);
    hooks.onPlayers?.([]);
    status('Offline · local simulation', false);
  }

  return {
    connect, disconnect, sendInput, interact, skipHour, horn,
    get connected() { return connected; },
    get sessionId() { return sessionId; },
    get roomId() { return roomId; }
  };
}
