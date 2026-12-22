// Lesson 3.2, Route, at the terminal (v22.13, docs/SYSTEMS-DESIGN.md): follow a packet through the routers' tables.
// A route that doesn't hold the address can't be followed. One that does, but isn't the longest, leads to a router that
// only sends you back where you came from: a loop, seen by the player, and undone with `back`.
import { ipText, routeText, holds } from '@port-meridian/shared/systems';
import { createTerm, say } from './terminal.js';

// `picks` are the routes taken so far; `stray` is the wrong router you are on, or null
export function createRouteTerminal(P) {
  const T = createTerm(ROUTE, P, { picks: [], stray: null });
  say(T, 'CONSOLE PORTS OPEN, READ ONLY · help', 'Follow the packet\'s source back, hop by hop.');
  return T;
}
export const routeDone = T => T.picks.length === T.P.hops.length;
// where you are: the router's name, its table, and the address you are looking up there
export function routeAt(T) {
  const P = T.P, i = Math.min(T.picks.length, P.hops.length - 1), H = P.hops[i], addr = P[H.seek];
  return T.stray ? { i, name: T.stray, seek: H.seek, addr, routes: [{ net: 0, p: 0, via: H.name }] } : { i, name: H.name, seek: H.seek, addr, routes: H.routes };
}
const enter = T => { const A = routeAt(T); say(T, `at ${A.name} · looking up ${ipText(A.addr)} (${A.seek === 'src' ? 'where it comes from' : 'where it goes'})`); };
const showTable = T => say(T, ...routeAt(T).routes.map(r => `${routeText(r).padEnd(19)}via ${r.via}`));
export const ROUTE = {
  commands: [['follow', 'take a route to the next router'], ['back', 'step back one router'], ['show', 'the packet or the table'], ['commit', 'send the trail to Shannon']],
  help: () => ['follow NETWORK/PREFIX · e.g. follow 0.0.0.0/0', 'back · undo the last hop', 'show packet · show route · commit · clear · exit'],
  suggest(T, done) {
    if (done.length !== 1) return [];
    if (done[0] === 'show') return [{ tok: 'packet', note: 'what was captured' }, { tok: 'route', note: 'this router\'s table' }];
    return done[0] === 'follow' && !routeDone(T) ? routeAt(T).routes.map(r => ({ tok: routeText(r), note: `via ${r.via}` })) : [];
  },
  complete: (T, t) => t[0] === 'commit' || t[0] === 'back' ? t.length === 1 : t[0] === 'show' ? t.length === 2 && ['packet', 'route'].includes(t[1]) : t[0] === 'follow' && t.length === 2,
  run(T, t) {
    const P = T.P, c = t[0], A = routeAt(T);
    if (c === 'show' && t[1] === 'packet') { say(T, `from ${ipText(P.src)}`, `to   ${ipText(P.dst)}`, `${P.bytes} bytes, one a second, day and night`); return null; }
    if (c === 'show' && t[1] === 'route') { showTable(T); return null; }
    if (c === 'show') { say(T, '% show packet, or show route'); return null; }
    if (c === 'back') {
      if (T.stray) T.stray = null; else if (T.picks.length) T.picks.pop(); else { say(T, '% this is the first router'); return null; }
      enter(T); return null;
    }
    if (c === 'commit') {
      if (T.stray) say(T, `% ${T.stray} sends you back to ${P.hops[A.i].name}: a loop · back`);
      else if (!routeDone(T)) say(T, `% the trail stops at ${A.name}, hop ${A.i + 1} of ${P.hops.length}`);
      else { say(T, 'sending the trail…'); return { send: T.picks.slice() }; }
      return null;
    }
    if (routeDone(T)) { say(T, '% the trail is complete · commit, or back'); return null; }
    const k = A.routes.findIndex(r => routeText(r) === t[1]), r = A.routes[k];
    if (!r) { say(T, `% no route "${t[1] || ''}" at ${A.name} · show route`); return null; }
    if (!holds(r, A.addr)) { say(T, `% ${routeText(r)} doesn't hold ${ipText(A.addr)}: its first ${r.p} bits differ`); return null; }
    if (T.stray) { T.stray = null; say(T, `${r.via} again: you have gone round in a loop`); enter(T); return null; }
    if (k !== P.hops[A.i].right) { T.stray = r.via; say(T, `at ${r.via} · its only route for this is 0.0.0.0/0 via ${A.name}, where you came from`); return null; }
    T.picks.push(k);
    if (A.i === 2) say(T, `${r.via}, directly connected: the packet starts here`, `Now the other way: ${P.hops[3].name}, past the far exchange.`);
    if (routeDone(T)) say(T, `${r.via} · no address, no site · the trail ends · commit`); else enter(T);
    return null;
  }
};
