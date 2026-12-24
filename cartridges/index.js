// The cartridges built into this game (v23.3, docs/MAKING-A-CARTRIDGE.md), in the order the title screen shows them. A new
// one is a folder here, a row below, and, if it adds places to the world, a row in places.js. Each is a download of its own:
// one that isn't played costs nothing.
//   api    the version of the engine's joints it was written for (CARTRIDGE_API); another version is shown and can't be started
//   load   its client half (client.js), which brings its rules with it
export const CARTRIDGES = [
  { id: 'blackout', name: 'THE BLACKOUT', about: 'The story: bring the city back one circuit at a time.', api: 1, load: () => import('./blackout/client.js').then(m => m.default) },
  { id: 'free-roam', name: 'FREE ROAM', about: 'The open world with the lights on and nothing you have to do.', api: 1, load: () => import('./free-roam/client.js').then(m => m.default) },
  { id: 'cops-n-robbers', name: 'COPS & ROBBERS', about: 'Empty tills, take cars, and lose the police.', api: 1, load: () => import('./cops-n-robbers/client.js').then(m => m.default) }
];
