// Every console panel (v22.12, docs/PANELS-DESIGN.md). A new one: a module here, a row in packages/shared/src/consoles.js,
// and its mission.
import relay from './relay.js';
import continuity from './continuity.js';
import { resistance, load } from './load.js';
import induction from './induction.js';
import short from './short.js';
import splice from './splice.js';
import budget from './budget.js';
import farSplice from './far-splice.js';
import address from './address.js';
import route from './route.js';
import service from './service.js';

export const PANELS = Object.fromEntries([relay, continuity, resistance, load, induction, short, splice, budget, farSplice, address, route, service].map(p => [p.id, p]));
