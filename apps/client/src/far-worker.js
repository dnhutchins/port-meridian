// Far worker: generates towns beyond the streamed world, in the background, so the far layer can
// draw their real skylines, street lights and streets instead of stand-ins. It runs its own copy of
// the shared generator (same seed, same density), builds one town at a time, nearest first, sends
// back plain data (far-data.js) and lets the town go again.
import * as W from '#engine/world';
import { PLACES_OF } from '../../../cartridges/places.js';
import { farTownData, glowColour } from './far-data.js';

let look = null;   // (v24.0) the lights of the look being worn, sent with the seed
let gen = 0, ready = false, queue = [], busy = false, glowQ = [];
const done = new Set(), glowDone = new Set();   // (v21.26) glowQ: towns past the far layer whose glow colour is wanted (after the towns it draws)

function pump() {
  if (busy || !ready || (!queue.length && !glowQ.length)) return;
  busy = true;
  setTimeout(() => {
    const glowOnly = !queue.length, key = glowOnly ? glowQ.shift() : queue.shift(), g = gen;
    if (key === undefined) { busy = false; return; }   // a new seed or wish list emptied the queue since
    try {
      if (glowOnly) {
        if (!glowDone.has(key)) {
          const [, i, j] = key.split(':').map(Number), S = W.settlement(i, j);
          W.streamWorld([{ x: S.cx, y: S.cy }], { load: 10, keep: 20, budget: Infinity });
          const u = W.unitOf(key);
          if (u && u.state === 'ready' && g === gen) { glowDone.add(key); self.postMessage({ t: 'glow', gen: g, key, rgb: glowColour(u.buildings, look) }); }
        }
      } else if (!done.has(key)) {
        const [, i, j] = key.split(':').map(Number), S = W.settlement(i, j);
        // just this town: a tiny load radius, and everything else let go
        W.streamWorld([{ x: S.cx, y: S.cy }], { load: 10, keep: 20, budget: Infinity });
        const u = W.unitOf(key);
        if (u && u.state === 'ready' && g === gen) { done.add(key); glowDone.add(key); self.postMessage({ t: 'town', gen: g, data: farTownData(W, u, look) }); }
      }
    } catch (e) { self.postMessage({ t: 'error', gen: g, key, message: String(e && e.message || e) }); }
    busy = false; pump();
  }, 0);
}

self.onmessage = async e => {
  const m = e.data;
  if (m.t === 'seed') {
    gen = m.gen; look = m.look; ready = false; queue = []; glowQ = []; done.clear(); glowDone.clear();
    const places = await PLACES_OF[m.game]?.(); if (gen !== m.gen) return;   // (v23.3) the wish list may come first: it waits for `ready`
    W.usePlaces(places);   // (v23.1) the same world as the page's
    W.buildWorld(m.seed, { render: false, fill: m.density });
    ready = true;
    // the spawn town is built as part of the world; hand it over straight away
    const u = W.unitOf('S:0:0');
    if (u && u.state === 'ready') { done.add(u.key); glowDone.add(u.key); self.postMessage({ t: 'town', gen, data: farTownData(W, u, look) }); }
    pump();
  } else if (m.t === 'glow' && m.gen === gen) {
    glowQ = m.keys.filter(k => !glowDone.has(k));   // nearest first, as for towns
    pump();
  } else if (m.t === 'want' && m.gen === gen) {
    queue = m.keys.filter(k => !done.has(k));   // the page sends its wish list nearest first
    pump();
  }
};
