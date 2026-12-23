// Worlds for the story's tests (v23.1): with its places in them (relay, exchanges, switching centre, ANNEX). A test file that
// needs one imports this; an engine test doesn't, and gets the bare world.
import { usePlaces } from '../src/world.js';
import * as Pl from '../src/blackout-places.js';
usePlaces(Pl.PLACES);
export { Pl };
