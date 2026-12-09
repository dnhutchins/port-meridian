import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';

// v18.2: a city built after another in the same page (the title screen's, then the one you typed)
// is the same city as one built fresh: its stations stand on its own ground, not the last city's,
// and Port Meridian always has its airport car park, where you start.
const look = () => {
  const st = W.stationAt(0, 0), A = W.layouts().get('S:0:0').airport;
  return {
    fp: W.worldFingerprint(), spawn: { ...W.SPAWN }, stZ: st.z, ground: W.terrainHeight(st.x, st.y),
    lot: !!A.lot, inAirport: W.inRect(W.SPAWN.x, W.SPAWN.y, A, 0),
    blds: W.buildings.length, roads: W.roadPaths.length
  };
};

W.buildWorld('olive-comet-40', { render: false });
const fresh = look();
W.buildWorld('harbor-falcon-42', { render: false });
const other = look();
W.buildWorld('olive-comet-40', { render: false });
const again = look();

test('rebuild: a city built after another is the one built fresh', () => {
  assert.notEqual(other.stZ, fresh.stZ, 'the two cities stand at different heights (else this proves nothing)');
  assert.deepEqual(again, fresh);
});

test('rebuild: the station deck stands a viaduct above its own ground', () => {
  for (const L of [fresh, other]) {
    const h = L.stZ - L.ground;
    assert.ok(h > 80 && h < 160, `deck ${Math.round(h)} above the ground`);
  }
});

test('rebuild: you start in the airport car park, even where the streets end far from it', () => {
  for (const L of [fresh, other]) {
    assert.ok(L.lot, 'the airport has its car park');
    assert.ok(L.inAirport, `the spawn (${Math.round(L.spawn.x)}, ${Math.round(L.spawn.y)}) is at the airport`);
  }
});
