import test from 'node:test';
import assert from 'node:assert/strict';
import { N, CELL, LOW, HIGH, MOVE, KINDS, TOOLS, buildGrid, idx, createFight, current, fighter, playerOf, act, foePlan, canSee, sightOf, coverAgainst, hitChance, reach, pathTo, options, fightView, jammedAt } from '#kits/combat';

// v22.0: the turn-based fight's rules. Pure: no world needed, grids are drawn by hand.
const open = () => new Array(N * N).fill(0);
const put = (g, cx, cy, v) => { g[idx(cx, cy)] = v; return g; };
const wall = (g, x0, y0, x1, y1, v = HIGH) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(g, x, y, v); return g; };
const fight = (grid, fighters, first = 'player', seed = 'test-1') => createFight({ seed, ox: 0, oy: 0, grid, fighters, first });
const me = (cx, cy, extra = {}) => ({ id: 'P', side: 'player', kind: 'player', cx, cy, charge: 100, tools: ['arc', 'baton'], ...extra });
const guard = (id, cx, cy) => ({ id, side: 'foe', kind: 'guard', cx, cy });
const drone = (id, cx, cy) => ({ id, side: 'foe', kind: 'drone', cx, cy });
// play the fight out: the player's moves come from `mine`, the opponents' from their own plans
function playOut(F, mine, cap = 400) {
  for (let i = 0; i < cap && !F.result; i++) {
    const f = current(F);
    const a = f.side === 'player' ? mine(F, f) : foePlan(F);
    const r = act(F, f.id, a); if (!r.ok) act(F, f.id, { k: 'end' });
  }
  return F;
}
const shootNearest = (F, f) => {
  const t = F.fighters.filter(o => o.side === 'foe' && !o.down).map(o => ({ o, ch: hitChance(F, f, o, 'arc') || hitChance(F, f, o, 'baton') })).sort((a, b) => b.ch - a.ch)[0];
  if (t && t.ch) return { k: 'attack', target: t.o.id, tool: hitChance(F, f, t.o, 'arc') ? 'arc' : 'baton' };
  const o = F.fighters.find(o => o.side === 'foe' && !o.down), R = reach(F, f, MOVE);
  let best = null, bd = Infinity; for (const [k] of R.cost) { const d = Math.hypot(k % N - o.cx, Math.floor(k / N) - o.cy); if (d < bd) { bd = d; best = k; } }
  return best === idx(f.cx, f.cy) ? { k: 'end' } : { k: 'move', cx: best % N, cy: Math.floor(best / N) };
};

test('grid: a square takes the most solid thing touching it', () => {
  const g = buildGrid(0, 0, (x, y) => x > 3 * CELL && x < 5 * CELL && y < 2 * CELL ? HIGH : (x > 10 * CELL && x < 11 * CELL ? LOW : 0));
  assert.equal(g[idx(3, 0)], HIGH, 'a wall over part of a square fills it'); assert.equal(g[idx(4, 1)], HIGH); assert.equal(g[idx(4, 2)], 0);
  assert.equal(g[idx(10, 7)], LOW); assert.equal(g[idx(12, 7)], 0);
  assert.equal(g.length, N * N);
});

test('sight: tall squares block it, low ones do not, and you can lean out past a corner', () => {
  const g = wall(open(), 10, 0, 10, 20); put(g, 5, 25, LOW);
  const F = fight(g, [me(8, 10), guard('g', 14, 10)]), P = playerOf(F);
  assert.equal(canSee(F, P, 14, 10), false, 'a wall between');
  assert.equal(canSee(F, { ...P, cx: 5, cy: 23 }, 5, 27), true, 'over a low crate');
  // standing beside the wall's end, the line can start from the open square next to you
  const corner = { ...P, cx: 9, cy: 20 }; assert.equal(canSee(F, corner, 14, 21), true, 'leaning round the end of the wall');
  assert.equal(canSee(F, { ...P, cx: 8, cy: 20 }, 14, 21), false, 'one square back from the corner there is no leaning');
  assert.equal(canSee(F, { ...P, cx: 9, cy: 12 }, 13, 12), false, 'in the middle of the wall there is no leaning past it');
  assert.equal(canSee(F, P, 8, 10 + KINDS.player.sight + 1), false, 'beyond sight range');
  const s = sightOf(F, P); assert.equal(s[idx(9, 10)], 1); assert.equal(s[idx(12, 10)], 0);
});

test('cover: the side the shot comes from decides it; drones and point-blank attackers get none', () => {
  const g = open(); put(g, 11, 10, LOW); put(g, 10, 11, HIGH);
  const F = fight(g, [me(2, 10), guard('g', 10, 10), drone('d', 20, 20)]), G = fighter(F, 'g');
  assert.equal(coverAgainst(F, G, 20, 10), LOW, 'half cover toward the east');
  assert.equal(coverAgainst(F, G, 10, 20), HIGH, 'full cover toward the south');
  assert.equal(coverAgainst(F, G, 2, 10), 0, 'nothing toward the west');
  assert.equal(coverAgainst(F, G, 11, 11), 0, 'from the square next to it');
  assert.equal(coverAgainst(F, fighter(F, 'd'), 30, 20), 0, 'a drone has none');
  // the chance: 80 at four squares or less, 3 off a square beyond, 20 for half cover and 40 for full
  const P = playerOf(F);
  assert.equal(hitChance(F, P, G, 'arc', 6, 10), 80);
  assert.equal(hitChance(F, P, G, 'arc', 2, 10), 68);
  assert.equal(hitChance(F, P, G, 'arc', 16, 10), 80 - 2 * 3 - 20);
  assert.equal(hitChance(F, P, G, 'arc', 10, 14), 0, 'a tall square in the way: no shot');
  assert.equal(hitChance(F, P, G, 'baton', 9, 9), TOOLS.baton.base); assert.equal(hitChance(F, P, G, 'baton', 8, 10), 0, 'a baton reaches one square');
});

test('moving: six squares an action point, diagonals 1.5, never across a corner or through anyone', () => {
  const g = wall(open(), 5, 0, 5, 4); put(g, 6, 6, LOW);
  const F = fight(g, [me(4, 5), guard('g', 4, 9)]), P = playerOf(F);
  const R = reach(F, P, MOVE);
  assert.ok(R.cost.has(idx(10, 5)) && R.cost.get(idx(10, 5)) === 6, 'six squares east');
  assert.ok(!R.cost.has(idx(11, 5)), 'not seven');
  assert.ok(!R.cost.has(idx(6, 6)), 'walkers cannot stand on a crate');
  const p = pathTo(R, P, 6, 4); assert.ok(p, 'round the wall');
  assert.ok(!(p[0][0] === 5 && p[0][1] === 4), 'not into the wall'); assert.notDeepEqual(p[0], [5, 4]);
  assert.equal(R.cost.get(idx(5, 6)), 1.5, 'a diagonal costs 1.5');
  const RD = reach(F, { ...fighter(F, 'g'), kind: 'drone', ap: 1 }, MOVE); assert.ok(RD.cost.has(idx(6, 6)), 'a drone flies over a crate');
  const R2 = reach(F, P, MOVE * 2); assert.ok(!R2.cost.has(idx(4, 9)), 'not through the guard');
  // a move further than one point spends both and ends the turn
  assert.equal(current(F).id, 'P');
  assert.equal(act(F, 'P', { k: 'move', cx: 4, cy: 17 }).ok, false, 'twelve and a half squares: too far');
  assert.equal(act(F, 'P', { k: 'move', cx: 12, cy: 5 }).ok, true);
  assert.notEqual(current(F)?.id, 'P', 'both points spent: the turn passes');
});

test('initiative: everyone rolls each round and acts highest first; striking first is a head start', () => {
  const F = fight(open(), [me(1, 1), guard('g1', 20, 20), guard('g2', 22, 20), drone('d1', 25, 25)], 'player');
  assert.equal(F.order.length, 4); assert.equal(F.order[0], 'P', 'six extra on the first round for striking first: the player leads');
  const inits = F.order.map(id => fighter(F, id).init); assert.deepEqual(inits, [...inits].sort((a, b) => b - a));
  // round two rolls again; ambushed, the opponents get three extra in round one
  const A = fight(open(), [me(1, 1), guard('g1', 20, 20)], 'foe', 'ambush'); assert.ok(fighter(A, 'g1').init >= KINDS.guard.init + 1 + 3);
  for (let i = 0; i < 4 && A.round === 1; i++) act(A, current(A).id, { k: 'end' });
  assert.equal(A.round, 2); assert.ok(A.log.some(e => e.k === 'round' && e.round === 2));
});

test('a fight replays exactly from its seed and the same choices', () => {
  const g = wall(open(), 12, 8, 13, 20); wall(g, 18, 4, 18, 6, LOW); put(g, 6, 14, LOW);
  const mk = () => fight(g, [me(3, 14), guard('g1', 24, 10), guard('g2', 25, 18), drone('d1', 22, 14)], 'foe', 'replay-7');
  const a = playOut(mk(), shootNearest), b = playOut(mk(), shootNearest);
  assert.ok(a.result, 'the fight ends'); assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
  const c = playOut(createFight({ seed: 'replay-8', ox: 0, oy: 0, grid: g, fighters: [me(3, 14), guard('g1', 24, 10), guard('g2', 25, 18), drone('d1', 22, 14)], first: 'foe' }), shootNearest);
  assert.notDeepEqual(JSON.stringify(a.log), JSON.stringify(c.log), 'another seed rolls differently');
  // a copy taken mid-fight carries on the same
  const m = mk(); for (let i = 0; i < 6 && !m.result; i++) { const f = current(m); act(m, f.id, f.side === 'player' ? shootNearest(m, f) : foePlan(m)); }
  const copy = JSON.parse(JSON.stringify(m)); assert.deepEqual(JSON.parse(JSON.stringify(playOut(m, shootNearest))), JSON.parse(JSON.stringify(playOut(copy, shootNearest))));
});

test('the opponents act only on what they have seen', () => {
  // the player hides behind a long wall; wherever they go behind it, the guard's plan is the same
  const g = wall(open(), 14, 0, 14, 31);
  const plans = [[5, 10], [3, 20], [8, 28]].map(([x, y]) => {
    const F = fight(g, [me(8, 16), guard('g', 24, 16)], 'foe', 'blind');
    const P = playerOf(F); P.cx = x; P.cy = y;   // moved without the guard seeing
    while (current(F).side !== 'foe') act(F, current(F).id, { k: 'end' });
    return JSON.stringify(foePlan(F));
  });
  assert.equal(new Set(plans).size, 1, 'the same plan whatever the hidden player did');
  // and the client is never told where an unseen opponent is
  const F = fight(g, [me(8, 16), guard('g', 24, 16)], 'player', 'blind');
  const V = fightView(F); assert.ok(!V.fighters.some(f => f.id === 'g'), 'the guard behind the wall is not sent');
  assert.ok(!V.order.includes('g'));
  const S = fightView(fight(open(), [me(8, 16), guard('g', 14, 16)], 'player')); assert.ok(S.fighters.some(f => f.id === 'g'), 'a guard in sight is');
});

test('overwatch shoots the first opponent who steps into sight; the Pulse shorts out drones', () => {
  const g = wall(open(), 10, 0, 10, 14);
  const F = fight(g, [me(5, 20), guard('g', 14, 10)], 'player', 'ow-3'); const P = playerOf(F);
  assert.equal(act(F, 'P', { k: 'over' }).ok, true); assert.ok(P.over);
  while (current(F) && current(F).id !== 'g') act(F, current(F).id, { k: 'end' });
  act(F, 'g', { k: 'move', cx: 9, cy: 17 });
  assert.ok(F.log.some(e => e.k === 'shot' && e.id === 'P' && e.over), 'a reaction shot'); assert.equal(P.over, false, 'once');
  // the Pulse: every drone within about three squares, through anything
  const Q = fight(open(), [me(10, 10, { tools: ['arc', 'baton', 'pulse'] }), drone('d1', 12, 10), drone('d2', 10, 13), drone('d3', 18, 10), guard('g', 11, 11)], 'player');
  assert.equal(act(Q, 'P', { k: 'pulse' }).ok, true);
  assert.ok(fighter(Q, 'd1').down && fighter(Q, 'd2').down && !fighter(Q, 'd3').down); assert.equal(fighter(Q, 'g').hp, KINDS.guard.hp - TOOLS.pulse.dmgGuard);
  assert.equal(playerOf(Q).charge, 100 - TOOLS.pulse.charge);
  const noPulse = fight(open(), [me(10, 10), drone('d1', 12, 10)], 'player'); assert.equal(act(noPulse, 'P', { k: 'pulse' }).ok, false, 'not before it is earned');
});

test('charge, fleeing and the end of a fight', () => {
  const F = fight(open(), [me(0, 10, { charge: 5 }), guard('g', 6, 10)], 'player');
  assert.equal(act(F, 'P', { k: 'attack', target: 'g', tool: 'arc' }).ok, false, 'not enough charge for the arc caster');
  assert.deepEqual(options(F, playerOf(F)).tools, ['baton']); assert.equal(options(F, playerOf(F)).flee, true, 'on the edge');
  assert.equal(act(F, 'P', { k: 'flee' }).ok, true); assert.equal(F.result, 'fled');
  // brought to zero: won or lost
  const W = fight(open(), [me(5, 5), guard('g', 6, 5)], 'player'); fighter(W, 'g').hp = 1;
  for (let i = 0; i < 20 && !W.result; i++) act(W, current(W).id, current(W).side === 'player' ? { k: 'attack', target: 'g', tool: 'baton' } : foePlan(W));
  assert.ok(W.result === 'won' || W.result === 'lost'); assert.ok(W.log.some(e => e.k === 'end'));
  assert.equal(act(W, 'P', { k: 'end' }).ok, false, 'nothing after the end');
});

// v22.2: lesson 4's jammer and coil
const jammer = (id, cx, cy) => ({ id, side: 'foe', kind: 'jammer', cx, cy });
test('the jammer drone stops the arc caster within 3 squares of it; the baton and the Pulse still work', () => {
  const F = fight(open(), [me(10, 10, { tools: ['arc', 'baton', 'pulse'] }), jammer('j', 12, 11), guard('g', 10, 16)]), P = playerOf(F);
  assert.equal(current(F), P, 'a breach: you first');
  assert.equal(jammedAt(F, P), true); assert.equal(options(F, P).jammed, true);
  assert.equal(hitChance(F, P, fighter(F, 'g'), 'arc'), 0, 'no arc shot from inside the field');
  const r = act(F, 'P', { k: 'attack', target: 'g', tool: 'arc' }); assert.equal(r.ok, false); assert.match(r.why, /Jammed/);
  assert.equal(P.charge, 100, 'nothing spent on a jammed shot');
  // out of its field the arc works again; the field is the jammer's, so the guard's rifle never jams
  assert.ok(hitChance(F, P, fighter(F, 'g'), 'arc', 6, 10) > 0, 'four squares from it: clear');
  assert.equal(jammedAt(F, fighter(F, 'g')), false, 'it jams only its opponents');
  assert.ok(hitChance(F, fighter(F, 'g'), P, 'rifle') > 0);
  // the Pulse shorts it
  assert.equal(act(F, 'P', { k: 'pulse' }).ok, true); assert.equal(fighter(F, 'j').down, true, 'nine to a drone: shorted');
  assert.equal(jammedAt(F, P), false, 'a downed jammer jams nothing');
  // it tries to keep you in its field
  const G = fight(open(), [me(5, 5), jammer('j', 20, 20)], 'foe', 'jam-chase');
  for (let i = 0; i < 30 && G.round < 4; i++) { const f = current(G); act(G, f.id, f.side === 'player' ? { k: 'end' } : foePlan(G)); }
  const j = fighter(G, 'j'); assert.ok(Math.hypot(j.cx - 5, j.cy - 5) <= 3.5, `in three rounds it has you in its field (${j.cx},${j.cy})`);
});

test('the coil: set on open ground in sight within 4; the first opponent onto it stops there and loses its next turn', () => {
  const g = put(open(), 12, 10, HIGH);
  const F = fight(g, [me(10, 10, { tools: ['arc', 'coil'] }), guard('g', 20, 10)], 'player', 'coil-1'), P = playerOf(F);
  assert.match(act(F, 'P', { k: 'trap', cx: 15, cy: 10 }).why, /Too far/, 'five squares off');
  assert.match(act(F, 'P', { k: 'trap', cx: 12, cy: 10 }).why, /open ground/, 'not on a wall');
  assert.match(act(F, 'P', { k: 'trap', cx: 10, cy: 10 }).why, /open ground/, 'not under your feet');
  const ok = act(F, 'P', { k: 'trap', cx: 13, cy: 11 }); assert.equal(ok.ok, true, ok.why);
  assert.equal(P.charge, 80, 'twenty charge'); assert.equal(P.ap, 1, 'one action');
  assert.deepEqual(fightView(F).traps, [{ cx: 13, cy: 11 }], 'you see your coil');
  assert.equal(act(F, 'P', { k: 'trap', cx: 11, cy: 13 }).ok, true); assert.deepEqual(F.traps.map(q => [q.cx, q.cy]), [[11, 13]], 'one at a time');
  // the guard walks onto it
  while (current(F) && current(F).side === 'player') act(F, 'P', { k: 'end' });
  const G0 = fighter(F, 'g'); assert.equal(current(F), G0);
  G0.cx = 15; G0.cy = 13;
  const r = act(F, 'g', { k: 'move', cx: 9, cy: 13 }); assert.equal(r.ok, true, r.why);
  assert.deepEqual([G0.cx, G0.cy], [11, 13], 'stopped on the coil'); assert.equal(G0.stun, 1); assert.equal(F.traps.length, 0, 'the coil is spent');
  assert.ok(F.log.some(e => e.k === 'sprung' && e.id === 'g'));
  // its next turn is lost: the next round goes straight past it
  let rounds = F.round; while (F.round === rounds && !F.result) act(F, current(F).id, { k: 'end' });
  assert.ok(F.log.some(e => e.k === 'stunned' && e.id === 'g'), 'the lost turn is told');
  assert.notEqual(current(F) && current(F).id, 'g');
  assert.equal(G0.stun, 0, 'one turn only');
  // the opponents never know where it is: their plans don't read F.traps
  assert.ok(!/traps/.test(foePlan.toString()));
});

// v22.16: lesson 3.3's watch camera
const camera = (id, cx, cy) => ({ id, side: 'foe', kind: 'camera', cx, cy });
test('the watch camera: no turns, its side aims 15 better at what it sees, a tall thing between ends that', () => {
  const F = fight(open(), [me(10, 10), guard('g', 10, 18), camera('c', 16, 10)]), P = playerOf(F), G = fighter(F, 'g'), base = hitChance({ ...F, fighters: [P, G] }, G, P, 'rifle');
  assert.deepEqual(F.order.slice().sort(), ['P', 'g']); assert.equal(hitChance(F, G, P, 'rifle'), base + 15); assert.equal(options({ ...F, turn: F.order.indexOf('P') }, P).marked, true);
  assert.equal(hitChance(F, P, G, 'arc'), hitChance({ ...F, fighters: [P, G] }, P, G, 'arc'), 'it does nothing for you');
  const B = fight(wall(open(), 13, 8, 13, 12), [me(10, 10), guard('g', 10, 18), camera('c', 16, 10)]); assert.equal(hitChance(B, fighter(B, 'g'), playerOf(B), 'rifle'), base, 'behind a container');
  fighter(F, 'c').down = true; assert.equal(hitChance(F, G, P, 'rifle'), base, 'shorted');
  assert.ok(!reach(F, { ...P, cx: 15, cy: 10, ap: 1 }, MOVE).cost.has(idx(16, 10)), 'its mast still stands there');
});
test('the watch camera: the others know where it sees you; the Pulse shorts it; it doesn\'t hold the ground', () => {
  const F = fight(wall(open(), 4, 14, 28, 14), [me(10, 10, { tools: ['arc', 'baton', 'pulse'] }), guard('g', 10, 20), camera('c', 12, 10)], 'player', 'cam-2'), P = playerOf(F);
  for (let i = 0; i < 5 && current(F) !== P; i++) act(F, current(F).id, { k: 'end' });
  act(F, 'P', { k: 'move', cx: 9, cy: 10 }); assert.deepEqual(F.known, { cx: 9, cy: 10 }, 'told by the camera: the guard is behind a wall');
  act(F, 'P', { k: 'pulse' }); assert.equal(fighter(F, 'c').down, true);
  const H = fight(open(), [me(10, 10), guard('g', 11, 10), camera('c', 20, 20)], 'player', 'cam-3'); fighter(H, 'g').hp = 1; for (let i = 0; i < 40 && !H.result; i++) { const f = current(H); if (f.side === 'foe') act(H, f.id, { k: 'end' }); else act(H, 'P', { k: 'attack', target: 'g', tool: 'baton' }); }
  assert.equal(H.result, 'won'); assert.equal(fighter(H, 'c').down, false);
});

test('the tender: no attack; it mends a friend beside it, gets one that is down going again, and walks slowly; the Pulse hurts it', () => {
  const at = (id, kind, cx, cy, o = {}) => ({ id, side: 'foe', kind, cx, cy, ...o });
  const turnOf = (F, id) => { for (let i = 0; i < 40 && current(F)?.id !== id; i++) act(F, current(F).id, { k: 'end' }); assert.equal(current(F)?.id, id); };
  const F = fight(open(), [me(1, 1), at('d1', 'drone', 20, 20), at('t1', 'tender', 21, 20)], 'player', 'tend'), d = fighter(F, 'd1'), t = fighter(F, 't1');
  turnOf(F, 't1'); assert.equal(act(F, 't1', { k: 'mend', target: 'd1' }).ok, false, 'nothing to mend'); assert.equal(foePlan(F).k, 'end', 'it keeps by its friend');
  d.hp = d.max - 1; assert.deepEqual(foePlan(F), { k: 'mend', target: 'd1' }); assert.equal(act(F, 't1', foePlan(F)).ok, true); assert.equal(d.hp, d.max, 'never over the top'); assert.notEqual(current(F)?.id, 't1', 'and that is its turn');
  turnOf(F, 't1'); d.hp = 0; d.down = true; const p = foePlan(F); assert.equal(p.k, 'mend'); assert.equal(act(F, 't1', p).ok, true); assert.equal(d.down, false); assert.equal(d.hp, KINDS.tender.mend[1]);
  turnOf(F, 't1'); d.hp = 1; t.cx = 28; const q = foePlan(F); assert.equal(q.k, 'move'); assert.ok(Math.hypot(q.cx - 28, q.cy - 20) <= KINDS.tender.pace, 'slow'); assert.equal(act(F, 't1', { k: 'mend', target: 'd1' }).ok, false, 'not from there');
  assert.equal(act(F, 't1', { k: 'mend', target: 'P' }).ok, false, 'not you'); assert.equal(act(F, 't1', { k: 'mend', target: 't1' }).ok, false, 'nor itself');
  const Q = fight(open(), [me(10, 10, { tools: ['pulse'], charge: 100 }), at('t1', 'tender', 11, 10), at('d1', 'drone', 25, 25)], 'player', 'tend2'); turnOf(Q, 'P'); const h = fighter(Q, 't1').hp; assert.equal(act(Q, 'P', { k: 'pulse' }).ok, true); assert.equal(fighter(Q, 't1').hp, Math.max(0, h - TOOLS.pulse.dmgDrone));
});
