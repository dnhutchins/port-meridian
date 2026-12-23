// The example cartridge, the page's half: how the dispatcher looks, the line at the top, and the arrow to the next place.
import { createConversation } from '#kits/conversation';
import { COURIER } from './index.js';

function create(game) {
  const talk = createConversation(game, {
    speakers: { dispatcher: { name: 'DISPATCHER', tag: 'NIGHT COURIER', glyph: 'D' }, sys: { name: '', tag: '', glyph: '' } },
    looks: { dispatcher: { ri: 77, shirt: '#2f7f8f', pants: '#22262e', skin: '#b98a66', hair: '#2a211b' } }
  });
  const job = () => game.status.job, open = () => !!talk.dlg;
  return {
    panelOpen: open, busy: open, holds: open,                                          // a conversation has the keys
    key(code) { if (!open()) return false; talk.dialogKey(code); return true; },
    padPanel: talk.dialogPad, prompts: talk.prompts, camera: () => talk.sceneOn() ? talk.sceneCamPose() : null,
    update: dt => talk.updateScene(dt), draw: () => talk.drawScenePeople(),
    line: () => job() && `<b>${game.esc(job().title)}</b>&nbsp;&nbsp; ${game.esc(job().brief)}`,
    here: () => job()?.near ? { whole: true, name: 'THE DISPATCHER', sub: 'E · TALK' } : null,
    objective: () => job()?.at ? { ...job().at, color: '#63dfe6', label: job().title } : null,
    marks: () => job()?.at ? [{ kind: 'relay', name: job().title, ...job().at }] : [],
    journal: () => job() ? [{ key: '◆', label: job().title, sub: game.esc(job().brief), run: null }] : []
  };
}
const SAVES = { read: (seed, s) => ({ ok: s?.version === 1 && s.seed === seed, done: s?.done?.length || 0 }), where: i => `${i.done} OF 2 JOBS DONE` };
export default { id: COURIER.id, name: COURIER.name, api: 1, sim: COURIER, saves: SAVES, start: { cash: 100 }, title: { introKicker: 'NIGHT COURIER // ONE PARCEL', introText: 'Somebody has to take it across town, and you have the car.' }, create };
