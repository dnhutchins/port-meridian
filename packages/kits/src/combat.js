// Port Meridian — turn-based combat (v22.0, docs/COMBAT-DESIGN.md).
//
// A fight freezes the world where it starts and lays a grid of 1.5 m squares on the ground round it. Each
// round every fighter rolls initiative (a base from their kind plus a seeded die) and they act from the
// highest down, sides mixed. On their turn a fighter has two action points: a move of up to six squares
// costs one, an attack costs one and ends the turn, overwatch costs both. Cover comes from what is solid
// beside you on the side the shot comes from: low things (a car, a crate, a barrier) give half cover,
// tall ones (a wall, a transformer) full cover. The fights are non-lethal: a guard brought to zero is
// stunned, a drone shorts out; a player brought to zero wakes at a safehouse.
//
// Pure and deterministic: a fight is a plain object (it can be copied with JSON), every roll comes from
// its own seeded stream, and the same choices give the same fight. The sim owns the fight; the client
// only draws it and sends the player's choices, which act() checks.

export const CELL = 15;          // world units per square (1.5 m)
export const N = 32;             // squares along each side of the grid (48 m)
export const MOVE = 6;           // squares per action point (a diagonal step counts 1.5)
export const AP = 2;             // action points per turn
export const DROP = 3;           // (v22.19) nothing there: no walking, no cover, nothing in the way of a shot; what flies crosses it
export const LOW = 1, HIGH = 2;  // what a square holds: half cover (blocks walking), full cover (blocks walking and sight)
export const COVER_PCT = [0, 20, 40];   // taken off the chance to hit for none, half and full cover
export const OVERWATCH_PCT = 15;        // taken off a reaction shot

// What each side carries. range in squares; base chance in percent; damage low..high; charge used per use.
export const TOOLS = {
  arc: { label: 'ARC CASTER', range: 12, base: 80, dmg: [4, 5], charge: 10, jam: true },   // jam: a jammer drone near the one using it stops it (v22.2)
  baton: { label: 'INSULATED BATON', melee: true, base: 90, dmg: [3, 3], charge: 0 },
  pulse: { label: 'PULSE', radius: 3.2, charge: 35, dmgDrone: 9, dmgGuard: 1 },
  coil: { label: 'INDUCTION COIL', trap: true, reach: 4, charge: 20 },   // (v22.2) set on a square in sight within 4; the first opponent onto it loses its next turn
  rifle: { label: 'SHOCK RIFLE', range: 12, base: 70, dmg: [2, 3], charge: 0 },
  stick: { label: 'STUN BATON', melee: true, base: 85, dmg: [3, 3], charge: 0 },
  gaze: { label: 'GAZE', range: 10, base: 75, dmg: [2, 4], charge: 0 },   // (v22.19) a watcher's, in the Underlay
  order: { label: 'ORDER', range: 9, base: 65, dmg: [1, 3], charge: 0 },   // (v22.20) the warden's
  grip: { label: 'GRIP', melee: true, base: 85, dmg: [4, 4], charge: 0 },
  zap: { label: 'ZAPPER', range: 7, base: 70, dmg: [2, 2], charge: 0 }
};
export const KINDS = {
  player: { hp: 14, init: 8, sight: 14 },
  guard: { hp: 6, init: 6, sight: 12, tools: ['rifle', 'stick'] },
  drone: { hp: 4, init: 9, sight: 10, fly: true, tools: ['zap'] },
  jammer: { hp: 5, init: 7, sight: 10, fly: true, tools: ['zap'], jam: 3 },   // (v22.2) jams the arc caster within 3 squares of it
  // (v22.16) the watch camera on its mast: it takes no turns and can't attack, but while it sees you its side shoots
  // `mark` percent better. It stands above cover, and it doesn't hold the ground: with everyone else down the fight is won
  camera: { hp: 4, init: 0, sight: 13, still: true, tools: [], mark: 15 },
  // (v22.19) in the Underlay: a watcher hovers and looks; a filter stands in a way and drops part of what comes at its
  // friends within `shield[0]` squares (shield[1] percent off a shot)
  watcher: { hp: 7, init: 7, sight: 12, fly: true, tools: ['gaze'] },
  filter: { hp: 6, init: 0, sight: 4, still: true, tools: [], shield: [4, 25] },
  // (v22.20) at ANNEX: the warden. While one of its `eyes` is up it keeps its post and a hit does half to it (never less than 1); then it comes for you
  warden: { hp: 8, init: 5, sight: 13, tools: ['order', 'grip'], eyes: 'watcher' },
  // (v23.8) in ANNEX's hall: a tender, a slow crawler with no attack. Beside a friend it gives back `mend[0]` health, and a machine
  // that is down it gets going again with `mend[1]`. `pace`: squares an action, in place of MOVE; `machine`: the Pulse hurts it as it does a drone
  tender: { hp: 8, init: 3, sight: 10, tools: [], mend: [2, 2], pace: 3, machine: true },
  // (v24.12) something of yours to keep standing: it takes no turns, and with it down the fight is lost. An opponent whose `after` is
  // 'keep' goes for it even while it sees you
  keep: { hp: 20, init: 0, sight: 0, still: true, tools: [], keep: true }
};
export const CHARGE_MAX = 100;

// ---- the seeded stream: xorshift32, its state kept in the fight so a copy carries on identically
function seedOf(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) || 0x9e3779b9; }
function roll(F) { let s = F.rs; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; F.rs = s || 0x9e3779b9; return F.rs / 4294967296; }
const die = (F, lo, hi) => lo + Math.floor(roll(F) * (hi - lo + 1));

// ---- the grid
export const idx = (cx, cy) => cy * N + cx;
export const inGrid = (cx, cy) => cx >= 0 && cy >= 0 && cx < N && cy < N;
export const cellCentre = (F, cx, cy) => ({ x: F.ox + (cx + .5) * CELL, y: F.oy + (cy + .5) * CELL });
export const cellAt = (F, x, y) => ({ cx: Math.floor((x - F.ox) / CELL), cy: Math.floor((y - F.oy) / CELL) });
// what a square holds, from a function of a world point (0 open, LOW, HIGH): its centre and four points round it,
// the highest wins, so a wall that covers part of a square fills it
export function buildGrid(ox, oy, solid) {
  const g = new Array(N * N).fill(0), q = CELL * .3;
  for (let cy = 0; cy < N; cy++) for (let cx = 0; cx < N; cx++) {
    const x = ox + (cx + .5) * CELL, y = oy + (cy + .5) * CELL;
    let v = 0; for (const [dx, dy] of [[0, 0], [-q, -q], [q, -q], [q, q], [-q, q]]) { v = Math.max(v, solid(x + dx, y + dy) | 0); if (v === HIGH) break; }
    g[idx(cx, cy)] = v;
  }
  return g;
}

// ---- the fight
// (v24.12) waves: more opponents, a list for each wave, who come when the ones before them are down; you get `rally` charge back then
// fighters: [{ id, side: 'player'|'foe', kind, cx, cy, charge?, tools?, after? }]; first: 'player' (you struck first), 'foe' (they saw you)
export function createFight({ seed, ox, oy, grid, fighters, first = 'foe', z = 0, exits = null, waves = null, rally = 0 }) {
  const F = { seed: String(seed), rs: seedOf(seed), ox, oy, z, n: N, cell: CELL, grid: grid.slice(), fighters: [], traps: [], round: 0, order: [], turn: -1, seen: new Array(N * N).fill(0), known: null, log: [], seq: 0, result: null, first, exits };   // exits: the squares you can slip away from, in place of the grid's edge
  if (waves) Object.assign(F, { waves: waves.map(w => w.slice()), wave: 1, of: waves.length + 1, rally });
  for (const f of fighters) join(F, f);
  const P = playerOf(F); if (P) { F.known = { cx: P.cx, cy: P.cy }; updateSeen(F); }
  nextRound(F);
  return F;
}
function join(F, f) {
    const K = KINDS[f.kind];
    F.fighters.push({ id: f.id, side: f.side, kind: f.kind, cx: f.cx, cy: f.cy, hp: f.hp ?? K.hp, max: K.hp, ap: 0, over: false, down: false, init: 0, face: f.face ?? 0, charge: f.charge ?? 0, tools: (f.tools || K.tools || []).slice(), ...(f.after ? { after: f.after } : {}) });
}
export const fighter = (F, id) => F.fighters.find(f => f.id === id) || null;
export const playerOf = F => F.fighters.find(f => f.side === 'player' && !KINDS[f.kind].keep) || null;
export const current = F => F.result ? null : fighter(F, F.order[F.turn]);
const say = (F, e) => { e.s = ++F.seq; F.log.push(e); if (F.log.length > 40) F.log.shift(); return e; };
const living = (F, side) => F.fighters.filter(f => !f.down && (!side || f.side === side));
const occupied = (F, cx, cy, except) => F.fighters.some(f => f !== except && (!f.down || KINDS[f.kind].still) && f.cx === cx && f.cy === cy);

function nextRound(F) {
  F.round++;
  for (const f of living(F)) {
    if (KINDS[f.kind].still) continue;
    let bonus = 0;
    if (F.round === 1) bonus = F.first === 'player' ? (f.side === 'player' ? 6 : 0) : (f.side === 'foe' ? 3 : 0);
    f.init = KINDS[f.kind].init + die(F, 1, 6) + bonus;
  }
  // highest first; on a tie the player, then the order they were listed in
  F.order = living(F).filter(f => !KINDS[f.kind].still).map((f, i) => ({ f, i })).sort((a, b) => b.f.init - a.f.init || (a.f.side === 'player' ? -1 : b.f.side === 'player' ? 1 : a.i - b.i)).map(o => o.f.id);
  F.turn = -1;
  say(F, { k: 'round', round: F.round, order: F.order.slice() });
  nextTurn(F);
}
function nextTurn(F) {
  if (checkEnd(F)) return;
  for (;;) {
    F.turn++;
    if (F.turn >= F.order.length) return nextRound(F);
    const f = fighter(F, F.order[F.turn]);
    if (f && !f.down && f.stun) { f.stun = 0; say(F, { k: 'stunned', id: f.id }); continue; }   // caught in a coil: this turn is lost
    if (f && !f.down) { f.ap = AP; f.over = false; say(F, { k: 'turn', id: f.id, round: F.round }); return; }
  }
}
function checkEnd(F) {
  if (F.result) return true;
  if (playerOf(F)?.down !== false || F.fighters.some(f => f.down && KINDS[f.kind].keep)) F.result = 'lost';
  else if (!living(F, 'foe').some(f => !KINDS[f.kind].still)) { if (F.waves?.length) nextWave(F); else F.result = 'won'; }
  if (F.result) { say(F, { k: 'end', result: F.result }); return true; }
  return false;
}

// the next wave: each at its square, or the nearest open one; they take their turns from the next round on
function nextWave(F) {
  for (const f of F.waves.shift()) {
    let at = null; for (let r = 0; r < N && !at; r++) for (let cy = f.cy - r; cy <= f.cy + r && !at; cy++) for (let cx = f.cx - r; cx <= f.cx + r && !at; cx++) if (Math.max(Math.abs(cx - f.cx), Math.abs(cy - f.cy)) === r && passable(F, f, cx, cy) && !occupied(F, cx, cy)) at = [cx, cy];
    if (at) join(F, { ...f, cx: at[0], cy: at[1] });
  }
  const P = playerOf(F); P.charge = Math.min(CHARGE_MAX, P.charge + F.rally); F.wave++; say(F, { k: 'wave', n: F.wave, of: F.of });
}

// ---- sight: a line from square centre to square centre, sampled four times a square, blocked by any tall square
// between (not the two ends). A fighter beside a tall square may lean out past it: the line can also start from an
// open square next to them on that side.
function clearLine(F, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 4);
  for (let i = 1; i < steps; i++) {
    const t = i / steps, cx = Math.floor(ax + .5 + dx * t), cy = Math.floor(ay + .5 + dy * t);
    if ((cx === ax && cy === ay) || (cx === bx && cy === by)) continue;
    if (F.grid[idx(cx, cy)] === HIGH) return false;
  }
  return true;
}
function leanFrom(F, cx, cy) {
  const out = [[cx, cy]];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (!inGrid(cx + dx, cy + dy) || F.grid[idx(cx + dx, cy + dy)] !== HIGH) continue;
    // a tall square to this side: lean out at right angles to it
    for (const s of [1, -1]) { const lx = cx + dy * s, ly = cy + dx * s; if (inGrid(lx, ly) && F.grid[idx(lx, ly)] === 0) out.push([lx, ly]); }
  }
  return out;
}
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
export function canSee(F, a, bx, by, range = KINDS[a.kind].sight) {
  if (dist(a.cx, a.cy, bx, by) > range) return false;
  for (const [lx, ly] of leanFrom(F, a.cx, a.cy)) if (clearLine(F, lx, ly, bx, by)) return true;
  return false;
}
// every square a fighter can see (1) or not (0)
export function sightOf(F, f) {
  const out = new Array(N * N).fill(0), r = KINDS[f.kind].sight;
  for (let cy = Math.max(0, f.cy - r); cy <= Math.min(N - 1, f.cy + r); cy++) for (let cx = Math.max(0, f.cx - r); cx <= Math.min(N - 1, f.cx + r); cx++) if (canSee(F, f, cx, cy, r)) out[idx(cx, cy)] = 1;
  return out;
}
function updateSeen(F) { const P = playerOf(F); if (!P || P.down) return; const s = sightOf(F, P); for (let i = 0; i < s.length; i++) if (s[i]) F.seen[i] = 1; }

// ---- cover: the most solid square beside the target on the side the attack comes from (none for a drone, or
// against an attacker standing next to it)
export function coverAgainst(F, t, ax, ay) {
  if (KINDS[t.kind].fly || KINDS[t.kind].still) return 0;
  const vx = ax - t.cx, vy = ay - t.cy, L = Math.hypot(vx, vy); if (L < 1.5) return 0;
  let c = 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const nx = t.cx + dx, ny = t.cy + dy; if (!inGrid(nx, ny)) continue;
    const v = F.grid[idx(nx, ny)]; if (!v || v === DROP) continue;
    if ((dx * vx + dy * vy) / (Math.hypot(dx, dy) * L) > .6) c = Math.max(c, v);
  }
  return c;
}
// (v22.2) is a fighter at (cx, cy) inside an opponent's jamming field?
export function jammedAt(F, f, cx = f.cx, cy = f.cy) {
  return F.fighters.some(o => !o.down && o.side !== f.side && KINDS[o.kind].jam && dist(o.cx, o.cy, cx, cy) <= KINDS[o.kind].jam);
}
// (v22.16) does an opposing watch camera see this fighter? The bonus its side shoots with, or 0
export function markOn(F, t) {
  let m = 0; for (const o of F.fighters) { const k = KINDS[o.kind].mark; if (k && !o.down && o.side !== t.side && canSee(F, o, t.cx, t.cy)) m = Math.max(m, k); }
  return m;
}
// (v22.20) what a hit does to this fighter: half while its eyes are open
export const wardedBy = (F, t) => !!KINDS[t.kind].eyes && F.fighters.some(o => o !== t && !o.down && o.side === t.side && o.kind === KINDS[t.kind].eyes);
const taken = (F, t, dmg) => wardedBy(F, t) ? Math.max(1, dmg >> 1) : dmg;
// (v22.19) is this fighter behind a friend's filter? What it takes off a shot, or 0
export function shieldOn(F, t) {
  let m = 0; for (const o of F.fighters) { const S = KINDS[o.kind].shield; if (S && o !== t && !o.down && o.side === t.side && dist(o.cx, o.cy, t.cx, t.cy) <= S[0]) m = Math.max(m, S[1]); }
  return m;
}
// the chance (percent) that `a` hits `t` with a tool from a's own square (or from (fx, fy))
export function hitChance(F, a, t, tool, fx = a.cx, fy = a.cy) {
  const T = TOOLS[tool]; if (!T || T.radius || T.trap) return 0;
  if (T.jam && jammedAt(F, a, fx, fy)) return 0;
  const d = dist(fx, fy, t.cx, t.cy);
  if (T.melee) return Math.max(Math.abs(fx - t.cx), Math.abs(fy - t.cy)) <= 1 ? T.base : 0;
  if (d > T.range || !canSee(F, { ...a, cx: fx, cy: fy }, t.cx, t.cy, T.range)) return 0;
  return Math.max(5, Math.min(95, Math.round(T.base - Math.max(0, d - 4) * 3 - COVER_PCT[coverAgainst(F, t, fx, fy)] + markOn(F, t) - shieldOn(F, t))));
}

// ---- moving: every square a fighter can reach this turn and what it costs (a step 1, a diagonal 1.5, never across
// a corner), up to `budget` squares
const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.5], [1, -1, 1.5], [-1, 1, 1.5], [-1, -1, 1.5]];
const passable = (F, f, cx, cy) => inGrid(cx, cy) && (KINDS[f.kind].fly ? F.grid[idx(cx, cy)] !== HIGH : F.grid[idx(cx, cy)] === 0);
const paceOf = f => KINDS[f.kind].pace || MOVE;
export function reach(F, f, budget = f.ap * paceOf(f)) {
  const cost = new Map(), prev = new Map(), open = [[0, f.cx, f.cy]];
  cost.set(idx(f.cx, f.cy), 0);
  while (open.length) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
    const [c, cx, cy] = open.splice(bi, 1)[0];
    if (c > cost.get(idx(cx, cy))) continue;
    for (const [dx, dy, s] of STEPS) {
      const nx = cx + dx, ny = cy + dy, nc = c + s;
      if (nc > budget + 1e-9 || !passable(F, f, nx, ny) || occupied(F, nx, ny, f)) continue;
      if (dx && dy && (!passable(F, f, cx + dx, cy) || !passable(F, f, cx, cy + dy))) continue;
      const k = idx(nx, ny); if (cost.has(k) && cost.get(k) <= nc) continue;
      cost.set(k, nc); prev.set(k, idx(cx, cy)); open.push([nc, nx, ny]);
    }
  }
  return { cost, prev };
}
export function pathTo(R, f, cx, cy) {
  let k = idx(cx, cy); if (!R.cost.has(k)) return null;
  const out = []; while (k !== idx(f.cx, f.cy)) { out.push([k % N, Math.floor(k / N)]); k = R.prev.get(k); }
  return out.reverse();
}
export const apFor = (c, pace = MOVE) => Math.max(1, Math.ceil((c - 1e-9) / pace));

// ---- what a fighter may do now (for the client's buttons and the checks in act)
export function options(F, f) {
  if (!f || f.down || F.result || current(F) !== f) return null;
  return {
    ap: f.ap,
    tools: f.tools.filter(t => (TOOLS[t].charge || 0) <= (f.side === 'player' ? f.charge : Infinity)),
    overwatch: f.ap >= AP && f.tools.some(t => TOOLS[t].range),
    jammed: jammedAt(F, f),
    marked: markOn(F, f) > 0,
    flee: f.side === 'player' && (F.exits ? F.exits.includes(idx(f.cx, f.cy)) : f.cx === 0 || f.cy === 0 || f.cx === N - 1 || f.cy === N - 1)
  };
}

// ---- the actions. Each returns { ok, why } and adds what happened to F.log for the client to play.
export function act(F, id, a) {
  const f = fighter(F, id);
  if (F.result) return { ok: false, why: 'The fight is over.' };
  if (!f || current(F) !== f) return { ok: false, why: 'Not your turn.' };
  const r = doAct(F, f, a || {});
  if (r.ok) { if (f.side === 'player') updateSeen(F); if (f.ap <= 0 || f.down) nextTurn(F); else checkEnd(F); }
  return r;
}
function doAct(F, f, a) {
  if (a.k === 'move') {
    const cx = a.cx | 0, cy = a.cy | 0, R = reach(F, f), p = pathTo(R, f, cx, cy);
    if (!p || !p.length) return { ok: false, why: 'Can\'t get there.' };
    const c = R.cost.get(idx(cx, cy)), cost = apFor(c, paceOf(f)); if (cost > f.ap) return { ok: false, why: 'Too far.' };
    f.ap -= cost;
    const walked = [];
    for (const [sx, sy] of p) {
      f.face = Math.atan2(sy - f.cy, sx - f.cx); f.cx = sx; f.cy = sy; walked.push([sx, sy]);
      if (f.side === 'player') { F.known = null; updateSeen(F); }
      const ti = f.side === 'foe' ? F.traps.findIndex(q => q.cx === sx && q.cy === sy) : -1;
      if (ti >= 0) {   // (v22.2) onto a coil: stopped here, and the next turn is lost
        F.traps.splice(ti, 1); f.stun = 1; f.ap = 0;
        say(F, { k: 'move', id: f.id, path: walked.splice(0), ap: 0 }); say(F, { k: 'sprung', id: f.id, cx: sx, cy: sy });
        break;
      }
      if (reactions(F, f, walked)) break;
    }
    if (walked.length) say(F, { k: 'move', id: f.id, path: walked, ap: f.ap });
    noteSighting(F);
    return { ok: true };
  }
  if (a.k === 'attack') {
    const t = fighter(F, a.target), tool = a.tool, T = TOOLS[tool];
    if (!t || t.down || t.side === f.side) return { ok: false, why: 'No target.' };
    if (!T || T.radius || !f.tools.includes(tool)) return { ok: false, why: 'You don\'t have that.' };
    if (f.side === 'player' && (T.charge || 0) > f.charge) return { ok: false, why: 'Not enough charge.' };
    if (T.jam && jammedAt(F, f)) return { ok: false, why: 'Jammed: a jammer drone is within 3 squares.' };
    const ch = hitChance(F, f, t, tool); if (!ch) return { ok: false, why: T.melee ? 'Too far for a baton.' : 'No clear shot.' };
    if (f.side === 'player') f.charge -= T.charge || 0;
    f.face = Math.atan2(t.cy - f.cy, t.cx - f.cx);
    shoot(F, f, t, tool, ch, false);
    f.ap = 0; noteSighting(F);
    return { ok: true };
  }
  if (a.k === 'pulse') {
    const T = TOOLS.pulse;
    if (!f.tools.includes('pulse')) return { ok: false, why: 'You don\'t have the Pulse.' };
    if (f.charge < T.charge) return { ok: false, why: 'Not enough charge.' };
    f.charge -= T.charge; f.ap = 0;
    const hits = [];
    for (const t of living(F)) if (t.side !== f.side && dist(f.cx, f.cy, t.cx, t.cy) <= T.radius) {
      const dmg = KINDS[t.kind].fly || KINDS[t.kind].still || KINDS[t.kind].machine ? T.dmgDrone : taken(F, t, T.dmgGuard); t.hp = Math.max(0, t.hp - dmg); hits.push({ id: t.id, dmg });
    }
    say(F, { k: 'pulse', id: f.id, hits });
    for (const h of hits) { const t = fighter(F, h.id); if (t.hp <= 0 && !t.down) { t.down = true; say(F, { k: 'down', id: t.id }); } }
    return { ok: true };
  }
  if (a.k === 'trap') {   // (v22.2) the coil: one at a time (a new one takes the old one's place)
    const T = TOOLS.coil, cx = a.cx | 0, cy = a.cy | 0;
    if (!f.tools.includes('coil')) return { ok: false, why: 'You don\'t have the coil.' };
    if (f.charge < T.charge) return { ok: false, why: 'Not enough charge.' };
    if (!inGrid(cx, cy) || F.grid[idx(cx, cy)] !== 0 || occupied(F, cx, cy) || (cx === f.cx && cy === f.cy)) return { ok: false, why: 'The coil needs open ground.' };
    if (dist(f.cx, f.cy, cx, cy) > T.reach || !canSee(F, f, cx, cy, T.reach)) return { ok: false, why: 'Too far for the coil.' };
    f.charge -= T.charge; f.ap -= 1;
    F.traps = [{ cx, cy, by: f.id }];
    say(F, { k: 'trap', id: f.id, cx, cy });
    return { ok: true };
  }
  if (a.k === 'mend') {   // (v23.8) a tender's: a friend beside it, hurt or down
    const t = fighter(F, a.target), M = KINDS[f.kind].mend;
    if (!M || !t || !mendable(F, f, t) || Math.max(Math.abs(t.cx - f.cx), Math.abs(t.cy - f.cy)) > 1) return { ok: false, why: 'Nothing to mend.' };
    const up = t.down, was = t.hp; if (up) { t.down = false; t.stun = 0; t.ap = 0; t.hp = Math.min(t.max, M[1]); } else t.hp = Math.min(t.max, t.hp + M[0]);
    f.face = Math.atan2(t.cy - f.cy, t.cx - f.cx); f.ap = 0; say(F, { k: 'mend', id: f.id, at: t.id, n: t.hp - was, up });
    return { ok: true };
  }
  if (a.k === 'over') {
    const o = options(F, f); if (!o.overwatch) return { ok: false, why: 'Overwatch takes both action points.' };
    f.ap = 0; f.over = true; say(F, { k: 'over', id: f.id }); return { ok: true };
  }
  if (a.k === 'end') { f.ap = 0; say(F, { k: 'wait', id: f.id }); return { ok: true }; }
  if (a.k === 'flee') {
    if (!options(F, f).flee) return { ok: false, why: 'Get to the edge of the grid first.' };
    F.result = 'fled'; f.ap = 0; say(F, { k: 'end', result: 'fled' }); return { ok: true };
  }
  return { ok: false, why: 'Unknown action.' };
}
// can this tender do something for that friend? (one that is down needs its square free to get up in)
const mendable = (F, f, t) => t !== f && t.side === f.side && !KINDS[t.kind].mend && (t.down ? !occupied(F, t.cx, t.cy, t) : t.hp < t.max);
function shoot(F, f, t, tool, ch, over) {
  const T = TOOLS[tool], hit = roll(F) * 100 < ch, dmg = hit ? taken(F, t, die(F, T.dmg[0], T.dmg[1])) : 0;
  if (hit) t.hp = Math.max(0, t.hp - dmg);
  say(F, { k: 'shot', id: f.id, at: t.id, tool, hit, dmg, chance: Math.round(ch), over });
  if (t.hp <= 0 && !t.down) { t.down = true; t.over = false; say(F, { k: 'down', id: t.id }); }
}
// overwatch: each opponent watching takes one shot at a fighter who steps into its sight; returns true if the mover fell
function reactions(F, f, walked) {
  for (const o of F.fighters) {
    if (!o.over || o.down || o.side === f.side) continue;
    const tool = o.tools.find(t => TOOLS[t].range); if (!tool) continue;
    const ch = hitChance(F, o, f, tool); if (!ch) continue;
    o.over = false;
    if (walked.length) say(F, { k: 'move', id: f.id, path: walked.splice(0), ap: f.ap });
    shoot(F, o, f, tool, Math.max(5, ch - OVERWATCH_PCT), true);
    if (f.down) return true;
  }
  return false;
}
// the security team share what any of them sees (by radio): that is all they know of where you are
function noteSighting(F) {
  const P = playerOf(F); if (!P || P.down) return;
  if (living(F, 'foe').some(o => canSee(F, o, P.cx, P.cy))) F.known = { cx: P.cx, cy: P.cy };
}

// ---- the opponents. They act on what they can see, and where they last saw you (F.known); never on more.
export function foePlan(F) {
  const f = current(F); if (!f || f.side !== 'foe') return null;
  const you = playerOf(F), K = KINDS[f.kind], keep = F.fighters.find(o => KINDS[o.kind].keep && !o.down), beside = Math.abs(you.cx - f.cx) < 2 && Math.abs(you.cy - f.cy) < 2;
  const P = keep && !beside && (f.after === 'keep' || !canSee(F, f, you.cx, you.cy)) ? keep : you;   // (v24.12) what it goes for: the others go for it too while they can't see you, so nobody hangs back
  if (K.mend) return tenderPlan(F, f);
  const sees = canSee(F, f, P.cx, P.cy);
  if (canSee(F, f, you.cx, you.cy)) F.known = { cx: you.cx, cy: you.cy };
  const tgt = sees ? P : null, known = P === keep ? { cx: P.cx, cy: P.cy } : F.known;   // (it stands where it stood)
  const melee = f.tools.find(t => TOOLS[t].melee), gun = f.tools.find(t => TOOLS[t].range);
  if (tgt && melee && hitChance(F, f, tgt, melee)) return { k: 'attack', target: P.id, tool: melee };
  const chNow = tgt && gun ? hitChance(F, f, tgt, gun) : 0;
  const coverNow = tgt ? coverAgainst(F, f, P.cx, P.cy) : 0;
  // a jammer outside its field spends its first action closing in (its field is worth more than a zap)
  const closing = K.jam && known && f.ap >= AP && dist(f.cx, f.cy, known.cx, known.cy) > K.jam;
  if (!closing && chNow >= (f.ap >= AP ? (K.fly || coverNow ? 45 : 70) : 20)) return { k: 'attack', target: P.id, tool: gun };
  if (!known || wardedBy(F, f)) return { k: 'end' };   // (v22.20) a warden stays where it is while its eyes are open
  // a square to move to, this action point's reach: cover from where you are (or were), a shot at you, not too far off
  const R = reach(F, f, MOVE), best = { s: -Infinity, cx: f.cx, cy: f.cy };
  const kp = { ...P, cx: known.cx, cy: known.cy };
  for (const [k] of R.cost) {
    const cx = k % N, cy = Math.floor(k / N), d = dist(cx, cy, known.cx, known.cy);
    if (d < 1.5) continue;
    let s = K.jam ? -Math.abs(d - 2.5) * 6 : -d * (P === keep ? 2.5 : K.fly ? .3 : .6);   // a jammer keeps you inside its field
    if (!K.fly) s += coverAgainst(F, { ...f, cx, cy }, known.cx, known.cy) * (P === keep ? 5 : 22);   // (v24.12: going for the keep, ground gained counts for more than cover)
    if (gun) { const ch = hitChance(F, { ...f }, kp, gun, cx, cy); s += ch ? 25 + ch * .4 : 0; }
    if (K.fly && !K.jam && d < 3) s -= 15;
    s += roll(F) * 2;   // two guards with the same choice don't always take the same square
    if (s > best.s) { best.s = s; best.cx = cx; best.cy = cy; }
  }
  if (best.cx === f.cx && best.cy === f.cy) {
    if (gun && f.ap >= AP && !tgt) return { k: 'over' };
    return chNow ? { k: 'attack', target: P.id, tool: gun } : { k: 'end' };
  }
  return { k: 'move', cx: best.cx, cy: best.cy };
}

// (v23.8) a tender goes to the nearest friend it can do something for, one that is down first; with none, it keeps by the nearest one up
function tenderPlan(F, f) {
  const near = L => L.map(t => ({ t, d: dist(f.cx, f.cy, t.cx, t.cy) })).sort((a, b) => a.d - b.d)[0]?.t, all = F.fighters.filter(t => mendable(F, f, t));
  const t = near(all.filter(q => q.down)) || near(all); if (t && Math.max(Math.abs(t.cx - f.cx), Math.abs(t.cy - f.cy)) <= 1) return { k: 'mend', target: t.id };
  const to = t || near(living(F, f.side).filter(q => q !== f)); if (!to || (!t && dist(f.cx, f.cy, to.cx, to.cy) < 3)) return { k: 'end' };
  // the way there, over any distance; as far along it as this action goes, and never onto the friend's own square
  const R = reach(F, f, 80), now = reach(F, f, paceOf(f)); let best = null;
  for (const [k, c] of R.cost) { const x = k % N, y = Math.floor(k / N), d = Math.max(Math.abs(x - to.cx), Math.abs(y - to.cy)); if (d === 1 && (!best || c < best.c)) best = { c, x, y }; }
  if (!best) return { k: 'end' };
  const step = [...(pathTo(R, f, best.x, best.y) || [])].reverse().find(([x, y]) => now.cost.has(idx(x, y))); return step ? { k: 'move', cx: step[0], cy: step[1] } : { k: 'end' };
}

// ---- what the client is sent: the grid once (by fight id), the order, and only the opponents the player can see now
export function fightView(F) {
  const P = playerOf(F), vis = P && !P.down ? sightOf(F, P) : new Array(N * N).fill(0), cur = current(F);
  const show = f => f.side === 'player' || f.down || vis[idx(f.cx, f.cy)];
  return {
    ox: F.ox, oy: F.oy, z: F.z, n: N, cell: CELL, round: F.round, result: F.result, ...(F.of ? { wave: F.wave, of: F.of } : {}),
    order: F.order.filter(id => { const f = fighter(F, id); return f && !f.down && show(f); }),
    turn: cur && show(cur) ? cur.id : (cur ? '?' : null),
    fighters: F.fighters.filter(show).map(f => ({ id: f.id, side: f.side, kind: f.kind, cx: f.cx, cy: f.cy, hp: f.hp, max: f.max, ap: f.ap, over: f.over, down: f.down, face: +f.face.toFixed(2), charge: f.side === 'player' ? f.charge : undefined, tools: f.side === 'player' ? f.tools.slice() : undefined, stun: f.stun ? 1 : 0, ...(wardedBy(F, f) ? { ward: 1 } : {}) })),
    vis: vis.join(''), seen: F.seen.join(''), traps: F.traps.map(q => ({ cx: q.cx, cy: q.cy })),
    log: F.log.filter(e => logShown(F, e, vis)).slice(-12)
  };
}
// a hidden opponent's move is not told; its shots are (you hear them), but not where they came from
function logShown(F, e, vis) {
  if (!e.id) return true;
  const f = fighter(F, e.id); if (!f || f.side === 'player') return true;
  if (e.k === 'move') return e.path.some(([x, y]) => vis[idx(x, y)]);
  if (e.k === 'sprung') return true;   // your coil tells you when it catches something
  return f.down || vis[idx(f.cx, f.cy)] || e.k === 'shot';
}
