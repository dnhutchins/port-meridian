// Where the page starts (v23.3): it picks the cartridge (choose-game.js), loads it and the engine side by side, and starts one
// with the other in it. This and far-worker.js are the only files of the engine that reach the cartridges, through their list.
// (No top-level await here: in the built game the chunks import each other, and one that waited could wait for itself.)
import { CARTRIDGES } from '#cartridges';
import { CARTRIDGE_API } from '#engine';
import { chooseGame } from './choose-game.js';

const env = import.meta.env, last = (() => { try { return JSON.parse(localStorage.getItem('pm.last.v1')); } catch { return null; } })();
const { game, normal } = chooseGame(CARTRIDGES, { hash: location.hash, last, def: env.VITE_DEFAULT_CARTRIDGE, api: CARTRIDGE_API });
const games = CARTRIDGES.map(c => ({ id: c.id, name: c.name, about: c.about, ok: c.api === CARTRIDGE_API }));
Promise.all([game.load(), import('./game.js')]).then(([cartridge, engine]) => engine.start(cartridge, { games, normal: normal.id })).catch(e => {
  console.error(e); document.body.classList.remove('undressed'); document.getElementById('introText').textContent = 'The game could not be loaded. Reload the page; if it happens again, the site may be in the middle of an update.';
});
