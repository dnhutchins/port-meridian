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
  // (v21.28) the vehicles' files, as index.json lists them (people.json lists the people's)
  const vehicleFiles = Object.values(JSON.parse(readFileSync(new URL('index.json', dir), 'utf8')).vehicles).map(e => e.file);
  for (const f of readdirSync(dir).filter(f => vehicleFiles.includes(f))) {
    const b = readFileSync(new URL(f, dir)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const m of j.meshes) for (const p of m.primitives) { const a = j.accessors[p.attributes.POSITION]; for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], a.min[i]); mx[i] = Math.max(mx[i], a.max[i]); } }
    const type = f.replace('.glb', ''), [L, W] = SIZE[type];
    // the models are in metres, x across, z along; the test's sizes in world units (0.1 m), rounded up
    assert.ok(L >= (mx[2] - mn[2]) * 10 - .5 && L <= (mx[2] - mn[2]) * 10 + 1.5, `${type}: length ${L} for ${((mx[2] - mn[2]) * 10).toFixed(1)}`);
    assert.ok(W >= (mx[0] - mn[0]) * 10 - .5 && W <= (mx[0] - mn[0]) * 10 + 1.5, `${type}: width ${W} for ${((mx[0] - mn[0]) * 10).toFixed(1)}`);
  }
});

// (v21.25) sidewalks: one slab the walk's 2.2 m (the slab texture's slab is 32 of the density's units), laid
// out from the kerb, so the joints run along the kerb and the back edge, not down the walk
test('sidewalk slabs start at the kerb and span the walk', () => {
  assert.match(game, /SLAB_D=32\/22;/);
  assert.match(game, /if\(along&&kerb\)\{const k=kerb\.side;pts\[0\]\.v=k\*o-kerb\.ha;/);
  assert.match(game, /roadStrip\(ra,rb,w,4\.0,SIDEWALK,3,side\*\(ha\+w\/2\),0,slab,SLAB_D,S\(run\.t0\),S\(run\.t1\),w,side\*\(hb\+w\/2\),qa,qb,\{side,ha,hb\}\);/);
  const world = readFileSync(new URL('../../../packages/shared/src/world.js', import.meta.url), 'utf8');
  assert.match(world, /return kerbed\(r,end,p\)\?22:0;/, 'a sidewalk is 22 wide: change SLAB_D with it');
});

// (v21.25) entrances are solid: the steps, a tower porch's size and a bank's columns are drawn from
// world.js's entranceParts, which the physics uses, so what you see is what stops you
test('entrances are drawn from the same numbers the physics uses', () => {
  assert.match(game, /const TE=\{\.\.\.W\.TOWER_PORCH,/);
  assert.match(game, /const EP=W\.entranceParts\(b\),n=EP\.n,sh=EP\.sh;/);
  assert.match(game, /const EP=W\.entranceParts\(b\);if\(!EP\)return;/);
  assert.match(game, /const n=EP\.n,sh=EP\.sh,house=!!b\.house,sw=EP\.sw;/);
  assert.match(game, /for\(const a of EP\.cols\)\{prismW\(/);
  assert.doesNotMatch(game, /Math\.ceil\(rise\/1\.8\)/, 'no copy of the step rule left in the client');
});
