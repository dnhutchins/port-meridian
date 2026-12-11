// A deterministic wire-routing challenge for the municipal relay console.
// The browser presents the rotatable tiles; the simulation independently validates
// the submitted orientations before it restores any regional power.
const SIZE = 7;
const START = [0, 3];
const END = [6, 3];
const LINE_PORTS = [0, 2];   // north / south
const CORNER_PORTS = [0, 1]; // north / east
const PATHS = [
  [[0,3],[1,3],[1,2],[2,2],[2,3],[2,4],[3,4],[4,4],[4,3],[4,2],[5,2],[5,3],[6,3]],
  [[0,3],[1,3],[1,4],[2,4],[3,4],[3,3],[3,2],[4,2],[5,2],[5,3],[6,3]],
  [[0,3],[1,3],[1,2],[2,2],[3,2],[3,3],[3,4],[4,4],[5,4],[5,3],[6,3]],
  [[0,3],[1,3],[1,4],[2,4],[2,3],[2,2],[3,2],[4,2],[4,3],[4,4],[5,4],[5,3],[6,3]]
];

function randomOf(seed, buildingId) {
  let h = 2166136261;
  const s = `${String(seed ?? '').toLowerCase()}|${Number(buildingId) || 0}|municipal-relay-v1`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  let state = h >>> 0 || 0x9e3779b9;
  return () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}
const rotatePorts = (ports, rotation) => ports.map(p => (p + rotation) & 3).sort((a, b) => a - b);
const samePorts = (a, b) => a.length === b.length && a.every((p, i) => p === b[i]);
function encodePorts(ports) {
  const wanted = ports.slice().sort((a, b) => a - b);
  for (const [kind, base] of [['line', LINE_PORTS], ['corner', CORNER_PORTS]]) {
    for (let rotation = 0; rotation < 4; rotation++) {
      if (samePorts(rotatePorts(base, rotation), wanted)) return { kind, rotation };
    }
  }
  throw new Error('Relay route contains an unsupported connector shape.');
}
function direction(from, to) {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  if (dx === 1) return 1; if (dx === -1) return 3;
  if (dy === 1) return 2; if (dy === -1) return 0;
  throw new Error('Relay route contains non-adjacent cells.');
}
function buildRelayPuzzle(seed, buildingId) {
  const rnd = randomOf(seed, buildingId);
  const template = PATHS[Math.floor(rnd() * PATHS.length)];
  const mirror = rnd() < .5;
  const path = template.map(([x, y]) => [x, mirror ? SIZE - 1 - y : y]);
  const tiles = Array.from({ length: SIZE * SIZE }, () => ({ kind: 'blank', rotation: 0 }));
  const solution = Array(SIZE * SIZE).fill(0);
  const routeCells = new Set(path.map(([x, y]) => y * SIZE + x));

  for (let i = 0; i < path.length; i++) {
    const here = path[i], wanted = [];
    wanted.push(i === 0 ? 3 : direction(here, path[i - 1]));
    wanted.push(i === path.length - 1 ? 1 : direction(here, path[i + 1]));
    const shape = encodePorts(wanted), index = here[1] * SIZE + here[0];
    solution[index] = shape.rotation;
    // Every route tile starts misaligned. Straight tiles need an odd turn;
    // corners can be any non-zero quarter-turn from their correct orientation.
    const offset = shape.kind === 'line' ? (rnd() < .5 ? 1 : 3) : 1 + Math.floor(rnd() * 3);
    tiles[index] = { kind: shape.kind, rotation: (shape.rotation + offset) & 3 };
  }

  // Scattered spare couplers make the panel look like a live wiring harness.
  // They are deliberately kept off the board edge; only the source and output
  // terminals may connect through the outer wall.
  for (let y = 1; y < SIZE - 1; y++) for (let x = 1; x < SIZE - 1; x++) {
    const index = y * SIZE + x;
    if (routeCells.has(index) || rnd() > .58) continue;
    tiles[index] = { kind: rnd() < .48 ? 'line' : 'corner', rotation: Math.floor(rnd() * 4) };
  }
  return { puzzle: { size: SIZE, start: START.slice(), end: END.slice(), tiles }, solution };
}

export function createRelayPuzzle(seed, buildingId) {
  return buildRelayPuzzle(seed, buildingId).puzzle;
}

// Kept separate from the client-facing board so tests can verify a known valid route.
export function relayPuzzleSolution(seed, buildingId) {
  return buildRelayPuzzle(seed, buildingId).solution;
}
export function rotateRelayTile(puzzle, rotations, index) {
  if (!puzzle || !Array.isArray(puzzle.tiles) || !Array.isArray(rotations) ||
      !Number.isInteger(index) || index < 0 || index >= puzzle.tiles.length ||
      puzzle.tiles[index]?.kind === 'blank') return rotations;
  const next = rotations.slice();
  next[index] = ((Number(next[index]) || 0) + 1) & 3;
  return next;
}
function tilePorts(tile, rotation) {
  if (!tile || tile.kind === 'blank') return [];
  const base = tile.kind === 'line' ? LINE_PORTS : tile.kind === 'corner' ? CORNER_PORTS : null;
  return base ? rotatePorts(base, rotation) : [];
}
export function relayCircuitComplete(puzzle, rotations) {
  const n = puzzle?.size, tiles = puzzle?.tiles, start = puzzle?.start, end = puzzle?.end;
  if (!Number.isInteger(n) || n < 3 || n > 12 || !Array.isArray(tiles) || tiles.length !== n * n ||
      !Array.isArray(rotations) || rotations.length !== tiles.length ||
      !start || !end || !start.every(Number.isInteger) || !end.every(Number.isInteger) ||
      start[0] < 0 || start[0] >= n || start[1] < 0 || start[1] >= n ||
      end[0] < 0 || end[0] >= n || end[1] < 0 || end[1] >= n) return false;
  if (!rotations.every(r => Number.isInteger(r) && r >= 0 && r <= 3)) return false;

  const startIndex = start[1] * n + start[0], endIndex = end[1] * n + end[0];
  if (tiles[startIndex]?.kind === 'blank' || tiles[endIndex]?.kind === 'blank') return false;
  const seen = new Uint8Array(tiles.length), queue = [startIndex];
  seen[startIndex] = 1;
  let outputConnected = false;
  const dirs = [[0,-1],[1,0],[0,1],[-1,0]], opposite = [2,3,0,1];

  for (let at = 0; at < queue.length; at++) {
    const index = queue[at], x = index % n, y = Math.floor(index / n);
    const ports = tilePorts(tiles[index], rotations[index]);
    if (index === startIndex && !ports.includes(3)) return false;
    if (index === endIndex && !ports.includes(1)) return false;
    for (const port of ports) {
      const nx = x + dirs[port][0], ny = y + dirs[port][1];
      if (nx < 0 || nx >= n || ny < 0 || ny >= n) {
        if (index === startIndex && port === 3) continue;
        if (index === endIndex && port === 1) { outputConnected = true; continue; }
        return false; // a live wire reaching the cabinet wall is a short
      }
      const ni = ny * n + nx, neighbour = tilePorts(tiles[ni], rotations[ni]);
      if (!neighbour.includes(opposite[port])) return false; // every live connector must mate
      if (!seen[ni]) { seen[ni] = 1; queue.push(ni); }
    }
  }
  return outputConnected && !!seen[endIndex];
}

// The cells carrying current from the feed, for the console to light up as the player turns
// couplers: a cell is live if the feed reaches it through connectors that mate end to end.
export function relayPoweredCells(puzzle, rotations) {
  const n = puzzle?.size, tiles = puzzle?.tiles, live = new Set();
  if (!Number.isInteger(n) || !Array.isArray(tiles) || tiles.length !== n * n || !Array.isArray(rotations)) return live;
  const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]], opposite = [2, 3, 0, 1];
  const start = puzzle.start[1] * n + puzzle.start[0], queue = [];
  if (tilePorts(tiles[start], rotations[start] | 0).includes(3)) { live.add(start); queue.push(start); }
  for (let at = 0; at < queue.length; at++) {
    const i = queue[at], x = i % n, y = Math.floor(i / n);
    for (const port of tilePorts(tiles[i], rotations[i] | 0)) {
      const nx = x + dirs[port][0], ny = y + dirs[port][1];
      if (nx < 0 || nx >= n || ny < 0 || ny >= n) continue;
      const j = ny * n + nx;
      if (!live.has(j) && tilePorts(tiles[j], rotations[j] | 0).includes(opposite[port])) { live.add(j); queue.push(j); }
    }
  }
  return live;
}
