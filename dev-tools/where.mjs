// Where a module of the engine, a kit or the Blackout is (v23.3), for the scripts here: `where(root, 'world')` is
// 'packages/engine/src/world.js'. The same path with a / before it is its address on serve-src.mjs. A tree older than v23.3
// kept them all in packages/shared/src, under the names in OLD.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
const OLD = { places: 'blackout-places', 'relay-puzzle': 'relayPuzzle' };
export function where(root, name) {
  for (const d of ['packages/engine/src', 'packages/kits/src', 'cartridges/blackout']) if (existsSync(join(root, d, name + '.js'))) return `${d}/${name}.js`;
  for (const n of [OLD[name] || name, 'world']) if (existsSync(join(root, 'packages/shared/src', n + '.js'))) return `packages/shared/src/${n}.js`;   // (before v23.1 the places were in world.js)
  throw new Error(`no module ${name} in ${root}`);
}
// the story's sim, whichever tree: index.js here, blackout.js or sim.js before
export const storySim = root => existsSync(join(root, 'cartridges/blackout/index.js')) ? 'cartridges/blackout/index.js' : `packages/shared/src/${existsSync(join(root, 'packages/shared/src/blackout.js')) ? 'blackout' : 'sim'}.js`;
