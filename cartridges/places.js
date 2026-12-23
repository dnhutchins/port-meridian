// What each cartridge adds to the world, alone, by its id: the far worker (apps/client/src/far-worker.js) builds the same
// world as the page and needs no more of a cartridge than this. One that adds nothing isn't here.
export const PLACES_OF = {
  blackout: () => import('./blackout/places.js').then(m => m.PLACES)
};
