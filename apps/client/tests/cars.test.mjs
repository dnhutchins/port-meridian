import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../../../packages/shared/src/world.js';
import { PROFILES, doorSpan } from '../src/vehicle-shapes.js';   // (v21.8: the profiles moved out of game.js, shared with the model generator)

// v18: road vehicles have a cabin you can see into, a driver's door that swings open, and the
// people in them sit in the seat. The geometry comes from each vehicle's side profile.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const block = (start, end) => { const a = game.indexOf(start); assert.ok(a >= 0, start); return game.slice(a, game.indexOf(end, a)); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const src = [block('const CAB_INT=', '// pieces of [x0,x1]'), block('const ease=', 'function boardAnim('), block('function doorAngleOf(', '// the figure partway')].join('\n');
const mk = new Function('TYPES', 'isAir', 'clamp', 'BOARD', 'nowS', 'PROFILES', 'doorSpan', `${src}\nreturn { cabinOf, doorAngleOf };`);
let clock = 0;
const BOARD = new Map(), { cabinOf, doorAngleOf } = mk(W.TYPES, t => W.AIR.has(t), clamp, BOARD, () => clock, PROFILES, doorSpan);
const FIG = { hip: 9.4 * .86 * 1.02, head: (19.56 - 9.4) * .86 * 1.05 };   // the figure: hip height, and hip to the top of the head (largest build)

test('cabins: every road vehicle seats its driver inside the body, head under the roof, hands at the wheel', () => {
  for (const type of ['compact', 'sport', 'pickup', 'van', 'truck', 'bus', 'tow']) {
    const c = cabinOf(type), sp = W.TYPES[type];
    assert.ok(c, `${type} has a cabin`);
    assert.ok(c.hipX > c.cx0 && c.hipX < c.cx1, `${type}: the seat is under the glasshouse (${c.hipX.toFixed(1)} in ${c.cx0.toFixed(1)}..${c.cx1.toFixed(1)})`);
    assert.ok(Math.abs(c.drvY) + 2.5 < sp.width / 2, `${type}: the driver sits inside the body's width`);
    assert.ok(c.drvY < 0, `${type}: left-hand drive`);
    assert.ok(c.hipZ + FIG.head <= c.roof + .3, `${type}: the head clears the roof (${(c.hipZ + FIG.head).toFixed(1)} vs ${c.roof})`);
    assert.ok(c.seatZ > c.floor && c.seatZ < c.belt, `${type}: the seat is between the floor and the window line`);
    assert.ok(c.wheelX > c.hipX + 3 && c.wheelX < c.cx1 + 1, `${type}: the wheel is ahead of the driver, inside the cabin`);
    if (c.door) assert.ok(c.d0 < c.d1 && c.d1 - c.d0 > 8 && c.d0 > -sp.length / 2 && c.d1 < sp.length / 2, `${type}: a door 0.8 m wide or more, within the body (${c.d0.toFixed(1)}..${c.d1.toFixed(1)})`);
  }
  for (const t of ['plane', 'jet', 'heli']) assert.equal(cabinOf(t), null, `${t}: aircraft keep their own cockpits`);
  // the coupe sits low, the cabs high; a lower seat stretches the legs out further
  assert.ok(cabinOf('sport').seatZ < cabinOf('compact').seatZ && cabinOf('compact').seatZ < cabinOf('van').seatZ && cabinOf('van').seatZ < cabinOf('truck').seatZ);
  assert.ok(cabinOf('sport').shin > cabinOf('truck').shin);
});

test('the door opens and shuts again with getting in and out', () => {
  const v = { id: 1 }, at = (kind, t) => { BOARD.clear(); BOARD.set({}, { kind, v, t0: 0 }); clock = t; return doorAngleOf(v); };
  for (const kind of ['in', 'out']) {
    assert.equal(at(kind, 0) < .05, true, `${kind}: shut at the start`);
    const peak = Math.max(...[.2, .3, .4, .5, .6].map(t => at(kind, t)));
    assert.ok(peak > 1, `${kind}: swings open past 57° (${(peak * 57.3).toFixed(0)}°)`);
    assert.ok(at(kind, kind === 'in' ? 1.15 : 1.0) < .02, `${kind}: shut again by the end`);
  }
  BOARD.clear(); clock = 0;
  assert.equal(doorAngleOf(v), 0, 'no one getting in: shut');
});

test('the seated pose, the queue of figures, and getting in drawn in place of walking', () => {
  assert.match(game, /const sit=clamp\(p\.sit\|\|0,0,1\),ns=1-sit/, 'drawHero blends into the seated pose');
  assert.match(game, /SEATED\.push\(poseFigure\(/); assert.match(game, /for \(const f of SEATED\) drawHero\(f\); SEATED\.length = 0;/);
  assert.match(game, /boardAnim\(localAvatar, 'in', currentVehicle, boardPrev\.foot\)/);
  assert.match(game, /boardAnim\(p, 'in', vehicleById\.get\(is\)/, 'other players are animated too');
  assert.match(game, /!boardingOf\(localAvatar, 'out'\) && inFrustum/, 'the walking figure waits for the getting-out one');
});
