// Worlds for the story's tests (v23.1): with its places in them (relay, exchanges, switching centre, ANNEX). A test file that
// needs one imports this; an engine test doesn't, and gets the bare world.
import { usePlaces } from '#engine/world';
import * as Pl from '../places.js';
usePlaces(Pl.PLACES);
export { Pl };
