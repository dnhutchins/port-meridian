// Saves (v22.10, docs/MAINTENANCE-PLAN.md "v22.10: saves"): which city the title opens, what CONTINUE offers, and
// keeping a save this build can't read. No DOM: it works on a Storage-like object (getItem, setItem, removeItem,
// key, length), so saves.test.mjs drives it with a fake one. game.js draws the title and the notes from it.
import { savedCampaignState, MISSIONS, CHAPTERS, chapterOf } from '@port-meridian/shared/campaign';

export const LAST_KEY = 'pm.last.v1';                       // the last city a game was started in: { seed, t }
export const CAMP_PREFIX = 'pm.campaign.v21.';
export const campaignKey = seed => CAMP_PREFIX + seed;     // a solo game's campaign, per world seed (since v21.0)
export const backupKey = (seed, n = 1) => `pm.campaign.bak.${seed}${n > 1 ? '.' + n : ''}`;
export const BACKUP_MAX = 9;                                 // bak.<seed>, then .2 … .9: one is never written over

// localStorage with failures reported once (private mode, a full disk); `storage` may be null (no storage at all)
export function createStore(storage, onFail) {
  let failed = false;
  const fail = () => { if (!failed) { failed = true; onFail?.(); } return false; };
  const S = {
    getText(k) { try { return storage ? storage.getItem(k) : null; } catch { return null; } },
    setText(k, v) { try { if (!storage) return fail(); storage.setItem(k, v); return true; } catch { return fail(); } },
    remove(k) { try { storage?.removeItem(k); } catch { /* nothing to remove */ } },
    keys() { try { const out = []; for (let i = 0; i < (storage ? storage.length : 0); i++) out.push(storage.key(i)); return out; } catch { return []; } },
    get(k, d) { const v = S.getText(k); if (v === null) return d; try { return JSON.parse(v); } catch { return d; } },
    set(k, v) { return S.setText(k, JSON.stringify(v)); },
    get failed() { return failed; }
  };
  return S;
}

// What a saved campaign text is: state 'ok' (this build carries it on) or 'unknown' (it can't), with its mission's
// chapter and title for the title screen. null when nothing is saved.
export function infoOf(seed, text) {
  if (text === null || text === undefined) return null;
  let saved; try { saved = JSON.parse(text); } catch { saved = undefined; }
  const state = saved === undefined || saved === null ? 'unknown' : savedCampaignState(seed, saved);
  const id = saved && saved.mission === 'trace-feeder' ? 'meet-harold' : saved && saved.mission;
  const known = typeof id === 'string' && !!MISSIONS[id], ch = known ? chapterOf(id) : 0;
  return {
    seed, state, mission: typeof id === 'string' ? id : null, title: known ? MISSIONS[id].title : null,
    chapter: ch, chapterName: CHAPTERS[ch] || null, done: Array.isArray(saved && saved.done) ? saved.done.length : 0
  };
}
export const saveInfo = (store, seed) => infoOf(seed, store.getText(campaignKey(seed)));

// The last city played: pm.last.v1, or for players from before it, the readable save with the most missions done
export function lastPlayed(store) {
  const l = store.get(LAST_KEY, null);
  if (l && typeof l.seed === 'string' && l.seed) return l.seed;
  let best = null;
  for (const k of store.keys()) {
    if (!k || !k.startsWith(CAMP_PREFIX)) continue;
    const i = saveInfo(store, k.slice(CAMP_PREFIX.length));
    if (i && i.state === 'ok' && (!best || i.done > best.done)) best = i;
  }
  return best ? best.seed : null;
}
// the city the title opens: the link's #seed= first, then the last one played; null means roll a new one
export const openingSeed = (store, urlSeed) => urlSeed || lastPlayed(store) || null;
// written when a game starts (not when the title rolls a city, or the rolls would overwrite it)
export const markPlayed = (store, seed, now) => store.set(LAST_KEY, { seed, t: now });

// The title's two buttons. main: CONTINUE when this city has a game to carry on, else PLAY. second: NEW CITY beside
// a CONTINUE, or CONTINUE for the last city played when a link opened another one.
export function titleChoice(store, seed) {
  const can = i => i && i.state === 'ok';
  const here = saveInfo(store, seed), lastSeed = lastPlayed(store), last = lastSeed && lastSeed !== seed ? saveInfo(store, lastSeed) : null;
  return {
    main: can(here) ? { kind: 'continue', info: here } : { kind: 'play' },
    second: can(here) ? { kind: 'new' } : can(last) ? { kind: 'continue', info: last } : null
  };
}
// "CHAPTER 3 · LESSON 3.1 · ADDRESS"
export const whereLabel = info => info && info.title ? `CHAPTER ${info.chapter} · ${info.title}` : '';

// Before the sim reads this city's save: a save it can't read (a mission from a newer build, after a rollback) is
// copied to a backup first, as the very text it was, since the next save would write over it. blocked: the copy
// couldn't be written, so the caller must not save this city's campaign (or the original is lost).
export function guardSave(store, seed) {
  const text = store.getText(campaignKey(seed)), info = infoOf(seed, text);
  if (!info || info.state !== 'unknown') return { backedUp: null, blocked: false, info };
  const key = keepBackup(store, seed, text);
  return { backedUp: key, blocked: !key, info };
}
// a copy under the first free backup key (or the one already holding this same text); null if it can't be kept
export function keepBackup(store, seed, text) {
  for (let n = 1; n <= BACKUP_MAX; n++) {
    const k = backupKey(seed, n), have = store.getText(k);
    if (have === text) return k;
    if (have === null) return store.setText(k, text) ? k : null;
  }
  return null;
}
// a backup this build can read now (the most missions done) and further on than the game here, to offer back:
// { key, info } or null. (A game a restore replaced is kept, but not offered again unless it is ahead.)
export function restoreOffer(store, seed) {
  const cur = saveInfo(store, seed), floor = cur && cur.state === 'ok' ? cur.done : -1;
  let best = null;
  for (let n = 1; n <= BACKUP_MAX; n++) {
    const k = backupKey(seed, n), i = infoOf(seed, store.getText(k));
    if (i && i.state === 'ok' && i.done > floor && (!best || i.done > best.info.done)) best = { key: k, info: i };
  }
  return best;
}
// put a backup back; the game it replaces is backed up in its turn, so nothing is lost either way
export function restoreBackup(store, seed, key) {
  const text = store.getText(key); if (text === null) return false;
  const cur = store.getText(campaignKey(seed));
  if (cur !== null && cur !== text && !keepBackup(store, seed, cur)) return false;
  if (!store.setText(campaignKey(seed), text)) return false;
  store.remove(key);   // the replaced game went to another slot (this one held different text), so this copy is free
  return true;
}
