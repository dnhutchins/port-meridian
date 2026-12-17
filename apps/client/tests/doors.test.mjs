import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// v21.25: a door, not a building, has the inside (packages/shared/tests/doors.test.mjs checks the world's
// side). Here: the client draws the doors where world.js works them out, draws every doorway inside, and
// finds the door a player is behind the way the server does; and the parked-car test's sizes are the models'.
const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const shared = readFileSync(new URL('../../../packages/shared/tests/doors.test.mjs', import.meta.url), 'utf8');

test('shopfront units and their doors come from world.js', () => {
  const body = game.slice(game.indexOf('function shopfront('), game.indexOf('\n}\n', game.indexOf('function shopfront(')));
  assert.match(body, /W\.shopUnits\(b,si,wl\)/);
  assert.match(body, /da=SU\.units\[i\]\.da/);
  assert.doesNotMatch(body, /uw\*\.22|uw\*\.78/, 'no copy of the door rule left in the client');
});

test('every doorway is drawn inside, and the door is found as the server finds it', () => {
  assert.match(game, /for \(const e of I\.exits\)/);
  assert.doesNotMatch(game, /I\.exit\.x/);
  assert.match(game, /W\.doorInside\(b, S\.x, S\.y\)/);
  assert.match(game, /me\.inside\.key !== \(b && W\.interiorKey\(b, d\)\)/);
  assert.match(game, /W\.doorAtPoint\(me\.x, me\.y, 16, me\.z\)/);
});

test('the parked-car test measures the models as they are', () => {
  const SIZE = Function(`return ${shared.match(/const SIZE = (\{[^}]+\})/)[1]}`)();
  const dir = new URL('../public/models/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.glb') && !f.includes('-far'))) {
    const b = readFileSync(new URL(f, dir)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const m of j.meshes) for (const p of m.primitives) { const a = j.accessors[p.attributes.POSITION]; for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], a.min[i]); mx[i] = Math.max(mx[i], a.max[i]); } }
    const type = f.replace('.glb', ''), [L, W] = SIZE[type];
    // the models are in metres, x across, z along; the test's sizes in world units (0.1 m), rounded up
    assert.ok(L >= (mx[2] - mn[2]) * 10 - .5 && L <= (mx[2] - mn[2]) * 10 + 1.5, `${type}: length ${L} for ${((mx[2] - mn[2]) * 10).toFixed(1)}`);
    assert.ok(W >= (mx[0] - mn[0]) * 10 - .5 && W <= (mx[0] - mn[0]) * 10 + 1.5, `${type}: width ${W} for ${((mx[0] - mn[0]) * 10).toFixed(1)}`);
  }
});
