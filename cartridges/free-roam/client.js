// Free roam, the client's half: the title screen's words. Everything on the screen is the engine's own.
// (start: what you have in your pocket the first time; there is no story here to earn it in.)
import { FREE_ROAM } from './index.js';

const TITLE = {
  introKicker: 'OPEN CITY · ALL THE LIGHTS ON',
  introText: 'The lights are on, the trains are running, and nobody is waiting for you. Take a car, a jet or the night express across an endless procedurally generated world of cities, towns and airfields. The same seed always builds the same city: share it and anyone gets yours.',
  introFeatures: `
        <div class="feature"><b>🌃 A LIVING CITY</b>Every street lit, every workshop, pump and platform open for business.</div>
        <div class="feature"><b>🏢 WAY INSIDE</b>Walk into almost any building: offices, shops, homes, plants.</div>
        <div class="feature"><b>🚗 ANY WHEELS</b>Cars, trucks, trains, planes and a helicopter; tow, repair and paint.</div>
        <div class="feature"><b>🗺 NO EDGE IN SIGHT</b>Interstates to the next city and the one after it. Pin a place and go.</div>
      `
};

export default { id: FREE_ROAM.id, name: FREE_ROAM.name, api: 1, sim: FREE_ROAM, start: { cash: 25000 }, title: TITLE, create: () => ({}) };
