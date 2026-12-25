import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../../../packages/engine/src/world.js';
import { PROFILES, BODIES, cabinSpots } from '../src/vehicle-shapes.js';   // (v21.8: the profiles moved out of game.js, shared with the model generator)
import { readModel, MODEL_STRIDE } from '../src/gltf.js';

// v18: road vehicles have a cabin you can see into, a driver's door that swings open, and the
// people in them sit in the seat. The geometry comes from each vehicle's side profile.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const block = (start, end) => { const a = game.indexOf(start); assert.ok(a >= 0, start); return game.slice(a, game.indexOf(end, a)); };
const NAMES = Object.entries(BODIES).flatMap(([t, B]) => B.map((b, i) => i ? t + '-' + b.id : t));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const src = [block('const CAB_INT=', '// pieces of [x0,x1]'), block('const ease=', 'function boardAnim('), block('function doorAngleOf(', '// the figure partway')].join('\n');
const mk = new Function('TYPES', 'isAir', 'clamp', 'BOARD', 'nowS', 'PROFILES', 'cabinSpots', `${src}\nreturn { cabinOf, doorAngleOf };`);
let clock = 0;
const BOARD = new Map(), { cabinOf, doorAngleOf } = mk(W.TYPES, t => W.AIR.has(t), clamp, BOARD, () => clock, PROFILES, cabinSpots);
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

// v21.12: the models' roofs are rounded and lower over the driver than the side profile, which put headrests and
// heads through them. Every model's roof, straight above, must clear the tallest driver's head and each front
// headrest, as the game places them (cabinOf, a reclined seat tilting both back).
test('cabins: the model roof clears the headrests and the tallest driver\'s head', () => {
  const dir = new URL('../public/models/', import.meta.url);
  for (const name of NAMES) { const type = name.split('-')[0];   // (v24.8: every body of every type)
    const c = cabinOf(type), b = readFileSync(new URL(name + '.glb', dir)), m = readModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    const f = new Float32Array(m.verts), K = MODEL_STRIDE / 4, tris = [];
    for (const p of m.parts) if (!p.name.startsWith('wheel')) for (const q of p.prims) for (let t = q.first; t < q.first + q.count; t += 3) tris.push([0, 1, 2].map(k => [0, 1, 2].map(j => f[m.idx[t + k] * K + j] + p.origin[j])));
    // the lowest surface above z0 straight over (x, y)
    const roofAt = (x, y, z0) => { let best = Infinity; for (const [A, B, C] of tris) { const d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]); if (Math.abs(d) < 1e-9) continue;
      const l1 = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / d, l2 = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue; const z = l1 * A[2] + l2 * B[2] + l3 * C[2]; if (z > z0 && z < best) best = z; } return best; };
    const lowest = (xs, ys, z0) => Math.min(...xs.flatMap(x => ys.map(y => roofAt(x, y, z0))));
    const r = c.recline || 0, cr = Math.cos(r), sr = Math.sin(r), up = c.seatZ + 5;
    // the head (drawHero): its centre in the figure's units, leaned and reclined about the hip, then scaled
    const sc = 1.05, VS = .86, lean = -1.3, hx = .15, hz = 18.24, fx = hx + lean * (hz - 9) / 9, d = hz - 9;
    const gx = fx * cr - d * sr, gz = 9 + fx * sr + d * cr, cx = c.hipX + gx * VS * sc, top = c.hipZ - 9.4 * VS * sc + gz * VS * sc + 1.44 * sc;
    const overHead = lowest([cx - 1.28 * sc, cx, cx + 1.28 * sc], [c.drvY - 1.1 * sc, c.drvY, c.drvY + 1.1 * sc], up);
    assert.ok(overHead - top >= .1, `${name}: the roof clears the tallest driver's head (${(overHead - top).toFixed(2)})`);
    // the headrests: 1.3 thick, 0.55 of the seat's width, their top 10.4 above the seat (tilted back with a recline)
    const w = (c.L < 70 ? 5.2 : 5.6) * .55, seats = c.L < 70 ? [c.drvY, -c.drvY] : [c.drvY];
    const corners = r ? [-.65, .65].map(s => [c.hipX - 3.1 + s * cr - 9.8 * sr, c.seatZ + .6 + s * sr + 9.8 * cr]) : [[c.hipX - 3.85, c.seatZ + 10.4], [c.hipX - 2.55, c.seatZ + 10.4]];
    for (const y of seats) for (const [x, z] of corners) {
      const over = lowest([x], [y - w / 2, y, y + w / 2], up);
      assert.ok(over - z >= .1, `${name}: the roof clears the headrest (${(over - z).toFixed(2)})`);
    }
  }
});

// v24.5: the game draws the dash itself, 0.5 m deep and up to the window line. The bus's old flat face hid one that reached
// to its front end; the new face leans back, and it stood out of it as a dark slab.
test('cabins: the dash stays behind the model\'s face', () => {
  const dir = new URL('../public/models/', import.meta.url);
  for (const name of NAMES) { const type = name.split('-')[0];   // (v24.8: every body of every type)
    const c = cabinOf(type), b = readFileSync(new URL(name + '.glb', dir)), m = readModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), f = new Float32Array(m.verts), K = MODEL_STRIDE / 4;
    // the foremost thing over the middle of the vehicle, at the dash's top
    const z = c.belt + .5; let face = -Infinity;
    for (const p of m.parts) if (p.name === 'body') for (const q of p.prims) for (let t = q.first; t < q.first + q.count; t += 3) {
      const V = [0, 1, 2].map(k => [0, 1, 2].map(j => f[m.idx[t + k] * K + j] + p.origin[j]));
      for (let i = 0; i < 3; i++) { const A = V[i], B = V[(i + 1) % 3]; if ((A[2] - z) * (B[2] - z) > 0 || A[2] === B[2]) continue; const u = (z - A[2]) / (B[2] - A[2]); if (Math.abs(A[1] + (B[1] - A[1]) * u) < 4) face = Math.max(face, A[0] + (B[0] - A[0]) * u); } }
    assert.ok(c.dash + 2.5 < face, `${name}: the dash ends at ${(c.dash + 2.5).toFixed(1)}, the face is at ${face.toFixed(1)}`);
  }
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
  // (v21.28) the pose lives in people.js, shared by drawHero and the people's model files; drawPerson draws either
  const people = readFileSync(new URL('../src/people.js', import.meta.url), 'utf8');
  assert.match(people, /const sit = clamp\(p\.sit \|\| 0, 0, 1\), ns = 1 - sit/, 'heroPose blends into the seated pose');
  assert.match(game, /const PZ=heroPose\(p,base\)/, 'drawHero takes its pose from people.js');
  assert.match(game, /SEATED\.push\(poseFigure\(/); assert.match(game, /for \(const f of SEATED\) drawPerson\(f, 2\); SEATED\.length = 0;/);
  assert.match(game, /boardAnim\(localAvatar, 'in', currentVehicle, boardPrev\.foot\)/);
  assert.match(game, /!boardingOf\(localAvatar, 'out'\) && inFrustum/, 'the walking figure waits for the getting-out one');
});
