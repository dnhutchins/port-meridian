import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/world.js';
import * as Pl from '../src/blackout-places.js';
import { lessonSites, resetLessonSites } from '../src/lessons.js';

// v23.1: what a cartridge adds to the world, and that it adds nothing else (docs/CARTRIDGE-DESIGN.md).
const SEED = 'harbor-falcon-42', plain = (k, v) => k[0] === '_' || k === 'grid' ? undefined : v;
const insides = () => new Map(W.buildings.filter(b => b._u?.spawn && ['office', 'warehouse'].includes(W.interiorKindOf(b))).map(b => [b.id, JSON.stringify(W.interiorFor(b), plain)]));
const around = A => { W.ensureAround([A], 3000); return new Map(W.loadedUnits().filter(u => Math.abs(u.box.x + 2000 - A.x) < 6000 && Math.abs(u.box.y + 2000 - A.y) < 6000).map(u => [u.key, JSON.stringify([u.buildings, u.lots, u.lamps, u.trees, u.props], plain)])); };
const differ = (a, b) => [...a.keys()].filter(k => a.get(k) !== b.get(k));

test('the story adds three rooms to the town and one place to the country; everything else is the bare world', () => {
  W.usePlaces(Pl.PLACES); W.buildWorld(SEED, { render: false }); resetLessonSites();
  const own = [Pl.relaySite().id, Pl.exchangeSite().id, lessonSites().switch.buildingId], A = Pl.annexSite(), at = { x: A.x, y: A.y }, full = insides(), land = around(at);
  W.usePlaces(null); W.buildWorld(SEED, { render: false });
  const bare = insides(), field = around(at);
  assert.equal(full.size, bare.size); assert.deepEqual(differ(full, bare).sort(), own.slice().sort(), 'the three buildings, and no other');
  assert.ok(land.size >= 9); assert.deepEqual([...land.keys()].sort(), [...field.keys()].sort()); assert.equal(differ(land, field).length, 1, 'one square of country, and not its neighbours');
  assert.ok(!W.buildings.some(b => b.annex || b.sealed));
});

test('a cartridge of your own: a building in an empty field, and a room in an office, the same each time', () => {
  W.usePlaces(null); W.buildWorld(SEED, { render: false }); let mine = null, resets = 0, C = null;
  for (let i = 9; !C; i++) { const B = { x: i * W.CHUNK, y: 36000, w: W.CHUNK, h: W.CHUNK }; if (!W.settlementsNear(B, 3000).length) C = B; }
  const toy = {
    reset() { resets++; mine = null; },
    *chunk(B, T) { if (B.x !== C.x || B.y !== C.y) return; yield; const api = T.api(77), b = api.building({ x: B.x + 1500, y: B.y + 1500, w: 300, h: 200 }, { front: 0, kind: 'warehouse', H: 60, levels: 1, shop: false, noProps: true, sealed: true }); mine = b; T.lamp(B.x + 1400, B.y + 1400, 1, 0); },
    room: (b, kind) => kind === 'office' ? { last: I => { I.utilityCloset = { mine: true }; } } : null
  };
  W.usePlaces(toy); const once = () => { W.buildWorld(SEED, { render: false }); W.ensureAround([{ x: C.x + 2000, y: C.y + 2000 }], 1000); return JSON.stringify([mine.x, mine.y, mine.id]); };
  const a = once(); assert.equal(W.interiorKindOf(mine), null, 'sealed: no way in'); assert.ok(W.lamps.some(l => l.x === C.x + 1400 && l.y === C.y + 1400)); assert.equal(once(), a); assert.equal(resets, 2);
  W.buildWorld(SEED, { render: false }); const o = W.buildings.find(b => b._u?.spawn && W.interiorKindOf(b) === 'office'); assert.deepEqual(W.interiorFor(o).utilityCloset, { mine: true });
});
