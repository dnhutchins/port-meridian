// An example cartridge, the pure half: a dispatcher by your car has a parcel for an office across town. It is here to be copied
// (docs/MAKING-A-CARTRIDGE.md); example.test.mjs plays it. Nothing in this half may know the page, the time or chance.
import * as W from '#engine/world';
import { savedState, finish, fillText } from '#kits/missions';
import { createTalk } from '#kits/talk';

const VERSION = 1, PAY = 250;
export const JOBS = {
  meet: { title: 'NIGHT COURIER', brief: 'Talk to the dispatcher by your car.', next: 'drop', done: { toast: 'PARCEL · It goes to {to}. The arrow knows the way.' } },
  drop: { title: 'ONE PARCEL', brief: 'Take the parcel to {to}.', next: 'rest', done: { toast: `DELIVERED · $${PAY}. The dispatcher has nothing else tonight.`, cash: PAY } },
  rest: { title: 'DONE FOR TONIGHT', brief: 'The parcel is where it should be. The city is yours.' }
};
const TALKS = {
  hello: { start: 'a', nodes: {
    a: { who: 'dispatcher', text: 'You\'re the one with the car. Good. I have a parcel and no driver.', next: 'b' },
    b: { who: 'dispatcher', text: 'It goes to {to}. Straight in at the front door.', choices: [{ t: 'I\'m on it.' }, { t: 'What\'s in it?', next: 'c' }] },
    c: { who: 'dispatcher', text: 'Paper. It\'s always paper.' }
  } }
};
// the two places, worked out from the city and never from chance: the office nearest to 400 m away, and clear ground by the car
const target = () => { let best = null, bd = Infinity; for (const b of W.buildings) if (W.interiorKindOf(b) === 'office' && W.doorsOf(b).length) { const d = Math.abs(Math.hypot(b.x - W.SPAWN.x, b.y - W.SPAWN.y) - 4000); if (d < bd) { bd = d; best = b; } } return best; };
const beside = () => { for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, x = W.SPAWN.x + Math.cos(a) * 60, y = W.SPAWN.y + Math.sin(a) * 60; if (!W.solidAt(x, y, 6, 6, W.terrainHeight(x, y), 2)) return { x, y }; } return { x: W.SPAWN.x + 60, y: W.SPAWN.y }; };

function createRules({ players, emit, broadcast, toast, chime }, saved, onSave) {
  const seed = W.worldSeed(), state = savedState(JOBS, VERSION, seed, saved) === 'ok' ? saved : { version: VERSION, seed, mission: 'meet', done: [] };
  const b = target(), door = W.doorPost(b), who = beside(), fill = () => ({ to: `the office at ${Math.round(door.x)} / ${Math.round(door.y)}` });
  const save = () => onSave?.(JSON.parse(JSON.stringify(state)));
  function complete(P) { const text = finish(JOBS, state, state.mission, D => { P.cash += D.cash || 0; P.dirty = true; }); if (text) { save(); chime(P); toast(P, fillText(text, fill())); } }
  const talk = createTalk({ emit, broadcast }, { dialogues: TALKS, fill, ended() { for (const P of players.values()) complete(P); } });
  const near = P => state.mission === 'meet' && !P.vehicle && !P.inside && Math.hypot(P.x - who.x, P.y - who.y) < 40;
  return {
    interact(P) { if (talk.scene) return true; if (!near(P)) return false; talk.begin('hello', P); return true; },   // E: true when the key was ours
    tick(dt) { talk.hold(dt); if (state.mission === 'drop') for (const P of players.values()) if (P.inside && P.inside.id === b.id) complete(P); },
    action(P, m) { return m.t === 'scene' && talk.choose(P.id, m.i | 0); },   // what our page sends
    status(P, st) {   // what our page is told, many times a second
      const J = JOBS[state.mission];
      st.job = { id: state.mission, title: J.title, brief: fillText(J.brief, fill()), near: near(P), at: state.mission === 'meet' ? who : state.mission === 'drop' ? { x: door.x, y: door.y } : null };
      if (state.mission === 'meet') st.actors = [{ id: 'dispatcher', ...who, a: Math.atan2(P.y - who.y, P.x - who.x), sp: 0, m: talk.scene ? 'talk' : 'wait' }];
      const S = talk.view(P); if (S) st.scene = S;
    },
    save, calls: { get jobs() { return state; } }   // (for its test)
  };
}
export const COURIER = { id: 'courier', name: 'Night courier', api: 1, createSim: createRules };
