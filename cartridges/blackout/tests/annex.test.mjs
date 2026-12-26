import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '#engine/world';
import { Pl } from './story.mjs';

// v22.20, generator 40: ANNEX's place in the country (docs/DECK-DESIGN.md).
const mine = () => W.buildings.filter(b => b.annex).map(b => [b.x, b.y, b.w, b.h, b.top.toFixed(3), b.id].join()).sort().join('|');
test('ANNEX: one place in the country, clear of everything, the same whichever side you come from', { skip: process.env.PM_QUICK && 'long' }, { skip: process.env.PM_QUICK && 'long' }, () => {
  for (const seed of ['harbor-falcon-42', 'annex-b', 'annex-c']) {
    W.buildWorld(seed, { render: false }); const A = Pl.annexSite(), d = Math.hypot(A.x, A.y); assert.ok(A, seed); assert.equal(Pl.annexSite(), A); assert.ok(d >= 35000 && d <= 75000);
    W.ensureAround([{ x: A.x - 4500, y: A.y }], 6000); const one = mine(), B = A.box, hall = W.buildings.find(b => b.annexHall); assert.equal(W.buildings.filter(b => b.annex).length, 27); assert.ok(hall);
    for (const b of W.buildings) if (!b.annex) assert.ok(b.x > B.x + B.w || b.x + b.w < B.x || b.y > B.y + B.h || b.y + b.h < B.y, 'nothing else inside its fence');
    for (const b of W.buildings) if (b.annex) { assert.ok(b.x >= B.x && b.y >= B.y && b.x + b.w <= B.x + B.w && b.y + b.h <= B.y + B.h); assert.equal(W.interiorKindOf(b), b.annexHall ? 'warehouse' : null, 'only the hall has an inside'); }
    assert.ok(!W.trees.some(t => W.inRect(t.x, t.y, B))); assert.ok(!W.roadPaths.some(r => r && r.pts.some(p => W.inRect(p.x, p.y, B, 600)))); assert.ok(!W.waterAt(A.x, A.y, 900));
    assert.ok(Math.max(hall.g00, hall.g01, hall.g10, hall.g11) - Math.min(hall.g00, hall.g01, hall.g10, hall.g11) < 15, 'the ground under the hall is near level');
    // its front faces the city, the door is in the hall's front wall, and you can walk from the gate to it
    assert.ok(Math.hypot(A.gate.x, A.gate.y) < d); const at = t => { const x = A.gate.x + (A.door.x - A.gate.x) * t, y = A.gate.y + (A.door.y - A.gate.y) * t; return W.solidAt(x, y, 5, 5, W.terrainHeight(x, y)); };
    for (let t = 0; t < .97; t += .02) assert.ok(!at(t), `${seed}: ${t.toFixed(2)} of the way`); assert.equal(at(1.05), hall);
    W.buildWorld(seed, { render: false }); W.ensureAround([{ x: A.x + 3000, y: A.y + 4200 }], 6000); assert.equal(mine(), one);
  }
});
