import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRelayPuzzle, relayPuzzleSolution, relayCircuitComplete, rotateRelayTile
} from '../src/relayPuzzle.js';

test('relay wiring board is deterministic for a city and office', () => {
  const a = createRelayPuzzle('blackout-seed-21', 4182);
  const b = createRelayPuzzle('BLACKOUT-SEED-21', 4182);
  const other = createRelayPuzzle('blackout-seed-21', 4183);
  assert.deepEqual(a, b);
  assert.equal(a.size, 7);
  assert.equal(a.tiles.length, 49);
  assert.notDeepEqual(a, other, 'a different relay cabinet receives a different wiring layout');
});

test('relay wiring puzzle accepts a complete source-to-output route and rejects faults', () => {
  const puzzle = createRelayPuzzle('blackout-seed-21', 4182);
  const solution = relayPuzzleSolution('blackout-seed-21', 4182);
  const initial = puzzle.tiles.map(tile => tile.rotation);
  assert.equal(relayCircuitComplete(puzzle, solution), true, 'the generated solution closes the circuit');
  assert.equal(relayCircuitComplete(puzzle, initial), false, 'the scrambled board begins disconnected');
  const shorted = solution.slice();
  const source = puzzle.start[1] * puzzle.size + puzzle.start[0];
  shorted[source] = (shorted[source] + 1) & 3;
  assert.equal(relayCircuitComplete(puzzle, shorted), false, 'misaligning the source terminal breaks continuity');
  assert.equal(relayCircuitComplete(puzzle, solution.slice(1)), false, 'incomplete submissions are rejected');
});

test('rotating a relay coupler returns a new orientation array', () => {
  const puzzle = createRelayPuzzle('rotation-test', 91);
  const rotations = puzzle.tiles.map(tile => tile.rotation);
  const index = puzzle.tiles.findIndex(tile => tile.kind !== 'blank');
  const next = rotateRelayTile(puzzle, rotations, index);
  assert.notEqual(next[index], rotations[index]);
  assert.equal(rotations[index], puzzle.tiles[index].rotation, 'the original state is not mutated');
  assert.equal(rotateRelayTile(puzzle, rotations, -1), rotations, 'invalid tile indices are ignored');
});

test('powered cells follow the feed through mated connectors only', async () => {
  const { relayPoweredCells } = await import('../src/relayPuzzle.js');
  const puzzle = createRelayPuzzle('blackout-seed-21', 4182), solution = relayPuzzleSolution('blackout-seed-21', 4182);
  const live = relayPoweredCells(puzzle, solution), end = puzzle.end[1] * puzzle.size + puzzle.end[0];
  assert.ok(live.has(puzzle.start[1] * puzzle.size + puzzle.start[0]) && live.has(end), 'a solved board is live from feed to output');
  assert.equal(relayCircuitComplete(puzzle, solution), true);
  const scrambled = relayPoweredCells(puzzle, puzzle.tiles.map(t => t.rotation));
  assert.ok(!scrambled.has(end), 'a scrambled board does not reach the output');
  assert.equal(relayPoweredCells(null, []).size, 0);
});
