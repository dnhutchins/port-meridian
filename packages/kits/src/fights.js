// A fight, run (v22.0; out of the Blackout's rules in v23.3): combat.js has the rules of a turn, and this puts one in the
// world: the squares under it, who stands where, the pace at which turns follow each other so the page can show them, and
// what the page may know. Why there is a fight, and what winning or losing it means, is the cartridge's.
//
//   const fights = createFights(engine, { seed, over(P, end), body?, put?, why? })
//     over(P, { F, me, key, result })   it is finished: 'won', 'lost' or 'fled'
//     body(P)      what fights: you, or your body in a space of the cartridge's own; with `room` set, on the floor inside a building
//     put(P, at)   stands it at { x, y, z, a }, with the fight's `tag`       why(P, text)  the words for a refused move
//   fights.begin(P, { key, ground, fighters, first, exits, tag, waves, rally })
//   fights.tick(dt)  each tick while fights.on: nothing else in the world should move;   fights.act(id, a);   fights.view(P)
import * as W from '#engine/world';
import { N, CELL, HIGH, LOW, buildGrid, createFight, current, playerOf, act as turn, foePlan, canSee, reach, cellCentre, cellAt, idx, fightView, options, KINDS } from './combat.js';
const { TYPES, vehicles } = W, PACE = { move: .25, step: .11, shot: .85, pulse: 1.1, over: .45, wait: .25, mend: .9, round: .7, turn: .35, down: .5, wave: 1.4, end: 1.2 };

// the squares round (cx, cy) in the world: what `solid` says (0, LOW or HIGH), walls and water, and with `cars` those parked about
export function groundAt(cx, cy, solid = () => 0, cars = true) {
  const ox = Math.round(cx - N * CELL / 2), oy = Math.round(cy - N * CELL / 2), z = W.terrainHeight(cx, cy);
  const near = cars ? vehicles.filter(v => !W.AIR.has(v.type) && Math.abs(v.x - cx) < 400 && Math.abs(v.y - cy) < 400) : [];
  const at = (x, y) => {
    let c = solid(x, y); if (c === HIGH) return c;
    if (W.solidAt(x, y, 4, 4, z, 2)) return HIGH;
    if (W.waterAt(x, y, 2)) return HIGH;
    for (const v of near) { const s = TYPES[v.type], dx = x - v.x, dy = y - v.y, ca = Math.cos(v.a), sa = Math.sin(v.a); if (Math.abs(dx * ca + dy * sa) < s.length / 2 && Math.abs(-dx * sa + dy * ca) < s.width / 2) { c = Math.max(c, LOW); break; } }
    return c;
  };
  return { ox, oy, z, grid: buildGrid(ox, oy, at) };
}
// the nearest square a fighter can stand on to (cx, cy), not in `taken`
export function freeSquare(G, cx, cy, taken, fly, open = null) {
  for (let r = 0; r < (open ? N : 8); r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= N || y >= N) continue;
    const v = G.grid[idx(x, y)]; if (v === HIGH || (v && !fly) || taken.has(idx(x, y)) || (open && !open.has(idx(x, y)))) continue;
    return [x, y];
  }
  return [Math.max(0, Math.min(N - 1, cx)), Math.max(0, Math.min(N - 1, cy))];
}
// (v25.0) the squares somebody at (x, y) can walk to, or null where that is next to nothing (stood in a corner of the board)
export function walkable(G, x, y) {
  const c = cellAt(G, x, y), e = v => Math.max(0, Math.min(N - 1, v)), [cx, cy] = freeSquare(G, e(c.cx), e(c.cy), new Set(), false);
  const open = reach({ grid: G.grid, fighters: [] }, { id: 'P', side: 'player', kind: 'player', cx, cy }, 1e4).cost; return open.size > 40 ? open : null;
}
// posts moved to where they can be walked to from (x, y): a guard in a walled-off corner can't be fought, and the fight never ends
export function settle(G, x, y, posts) {
  const open = walkable(G, x, y); if (!open) return posts;
  const taken = new Set(); return posts.map(q => { if (KINDS[q.kind].fly) return q; const c = cellAt(G, q.x, q.y); if (open.has(idx(c.cx, c.cy))) { taken.add(idx(c.cx, c.cy)); return q; } const [a, b] = freeSquare(G, c.cx, c.cy, taken, false, open); taken.add(idx(a, b)); return { ...q, ...cellCentre(G, a, b) }; });
}
// (v24.12) friends: what stands on your side ([{ id, kind, x, y }], placed first)
// you where you stand and them at their posts ([{ id, kind, x, y }]), facing each other. you: { charge, tools, hp? }
export function lineUp(G, body, you, posts, { exact = false, friends = [] } = {}) {
  const taken = new Set(), kept = friends.map(q => { const c = cellAt(G, q.x, q.y), [x, y] = freeSquare(G, c.cx, c.cy, taken, true); taken.add(idx(x, y)); return { id: q.id, side: 'player', kind: q.kind, cx: x, cy: y, face: body.a }; }), edge = c => Math.max(0, Math.min(N - 1, c)), pc = cellAt(G, body.x, body.y), [px, py] = exact ? freeSquare(G, pc.cx, pc.cy, taken, false) : freeSquare(G, edge(pc.cx), edge(pc.cy), taken, false); taken.add(idx(px, py));
  const out = [{ id: 'P', side: 'player', kind: 'player', cx: px, cy: py, ...you, face: body.a }];
  if (!exact) posts = settle(G, body.x, body.y, posts);
  for (const q of posts) { const c = cellAt(G, q.x, q.y), [x, y] = exact ? [c.cx, c.cy] : freeSquare(G, c.cx, c.cy, taken, !!KINDS[q.kind].fly); taken.add(idx(x, y)); out.push({ id: q.id, side: 'foe', kind: q.kind, cx: x, cy: y, face: Math.atan2(py - y, px - x), ...(q.after ? { after: q.after } : {}) }); }
  return out.concat(kept);
}
// can one of them see (x, y) from its post, within `range` squares?
export function spotted(G, posts, x, y, range) {
  const c = cellAt(G, x, y); if (c.cx < 0 || c.cy < 0 || c.cx >= N || c.cy >= N) return false;
  return posts.some(q => { const p = cellAt(G, q.x, q.y); return canSee({ grid: G.grid }, { kind: q.kind, cx: p.cx, cy: p.cy }, c.cx, c.cy, range); });
}

export function createFights({ players, emit, toast, hop }, { seed, over, body = P => P, put = (P, at) => { P.x = at.x; P.y = at.y; P.a = at.a; P.z = undefined; }, why = (P, t) => t }) {
  let now = null, wait = 0, tries = 0;   // now: { F, pid, kind, tag }
  function place(P) { const f = playerOf(now.F); if (!f) return; const c = cellCentre(now.F, f.cx, f.cy); put(P, { x: c.x, y: c.y, z: now.F.z, a: f.face }, now.tag); }
  // how long the page needs to show what just happened, before the next fighter acts
  const paceOf = events => { let t = 0; for (const e of events) t += e.k === 'move' ? PACE.move + PACE.step * e.path.length : PACE[e.k] || 0; return Math.min(t, 4); };
  function step(F, id, a) { const s0 = F.seq, r = turn(F, id, a); if (r.ok) wait = paceOf(F.log.filter(e => e.s > s0)); return r; }
  return {
    get now() { return now; }, get on() { return !!now; },
    begin(P, { key, name = key, ground: G, fighters, first, exits = null, tag = null, waves = null, rally = 0 }) {
      tries++;
      now = { F: createFight({ seed: `${seed()}|${name}|${tries}`, ox: G.ox, oy: G.oy, z: G.z, grid: G.grid, fighters, first, exits, waves, rally }), pid: P.id, kind: key, tag }; wait = PACE.round + .6;
      const B = body(P); if (B === P && P.vehicle) { P.vehicle = null; hop(P); }
      B.vx = B.vy = 0; P.cmds.length = 0; place(P); emit(P.id, { t: 'fx', k: 'fight', first });
    },
    act(id, a) {
      const P = players.get(id); if (!P || !now || now.pid !== id) return false;
      const F = now.F, f = current(F);
      if (wait > 0 || !f || f.side !== 'player') return false;
      const r = step(F, 'P', a || {});
      if (!r.ok) { toast(P, why(P, r.why)); return false; }
      place(P); return true;
    },
    tick(dt) {
      const P = players.get(now.pid); if (!P) { now = null; return; }
      P.cmds.length = 0; P.vx = P.vy = 0;
      if ((wait -= dt) > 0) return;
      const F = now.F;
      if (F.result) { const key = now.kind; now = null; wait = 0; over(P, { F, me: playerOf(F), key, result: F.result }); return; }
      const f = current(F);
      if (f && f.side === 'foe') { const a = foePlan(F); if (!step(F, f.id, a).ok) step(F, f.id, { k: 'end' }); place(P); }
    },
    // the fight as this player may know it, for status.combat, and whether it is waiting on them; null when it isn't theirs
    view(P) {
      if (!now || now.pid !== P.id) return null;
      const F = now.F, f = current(F), mine = !!f && f.side === 'player';
      return { ...fightView(F), under: body(P) !== P && !body(P).room, room: !!body(P).room, grid: F.grid.join(''), busy: wait > 0, mine: mine && wait <= 0, opts: mine ? options(F, playerOf(F)) : null };
    }
  };
}
