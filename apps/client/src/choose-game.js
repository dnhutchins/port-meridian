// Which cartridge to play (v23.3, docs/CARTRIDGE-DESIGN.md section 4). No DOM: choose-game.test.mjs drives it.
// The link's #game= decides; a link with a city and no game is the default one's; with neither, it is the game last played.
const part = (hash, k) => { try { const m = new RegExp(`[#&]${k}=([^&]+)`).exec(hash || ''); return m ? decodeURIComponent(m[1]) : null; } catch { return null; } };
export const gameOf = hash => part(hash, 'game'), seedOf = hash => part(hash, 'seed');

// list: the cartridges built in; api: the engine's; def: this site's default; last: pm.last.v1 as saved (or null)
export function chooseGame(list, { hash = '', last = null, def = null, api = 1 } = {}) {
  const get = id => list.find(c => c.id === id && c.api === api) || null, normal = get(def) || list.find(c => c.api === api) || null;
  return { game: get(gameOf(hash)) || (seedOf(hash) ? null : get(last && last.game)) || normal, normal };
}
// the link to a city in a game: the game is only named when it isn't the default, so the story's old links stay as they are
export const linkHash = (seed, id, normalId) => '#seed=' + encodeURIComponent(seed) + (id === normalId ? '' : '&game=' + encodeURIComponent(id));
