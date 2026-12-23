import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v22.10: saves (docs/MAINTENANCE-PLAN.md "v22.10: saves").
const { createStore, createSaves } = await import('../../../apps/client/src/saves.js'), { BLACKOUT_SAVES } = await import('../../../cartridges/blackout/saves.js');
const S = { createStore, ...createSaves(BLACKOUT_SAVES, 'blackout') };
const { createCampaign, completeMission, MISSIONS } = await import('../../../cartridges/blackout/campaign.js');
const game = readFileSync(new URL('../../../apps/client/src/game.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../../apps/client/index.html', import.meta.url), 'utf8');

// a Storage-like object; `full` makes every write throw, as a full or private-mode localStorage does
function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    full: false, m,
    getItem: k => m.has(k) ? m.get(k) : null,
    setItem(k, v) { if (this.full) throw new Error('QuotaExceededError'); m.set(k, String(v)); },
    removeItem: k => { m.delete(k); }, key: i => [...m.keys()][i] ?? null, get length() { return m.size; }
  };
}
const SEED = 'harbor-falcon-42';
// a campaign as the game saves it, carried on to `upTo` (a mission id) the way playing would
function played(seed, upTo) {
  const c = createCampaign(seed);
  while (c.mission !== upTo) { assert.ok(completeMission(c, c.mission) !== null || MISSIONS[c.mission].open, c.mission); if (MISSIONS[c.mission].open) break; }
  return c;
}

test('saves: the city the title opens: the link, then the last game started, then the best old save', () => {
  const st = fakeStorage(), store = S.createStore(st);
  assert.equal(S.openingSeed(store, null), null, 'nothing saved: roll a new city');
  store.set(S.saveKey('old-a'), played('old-a', 'continuity'));
  store.set(S.saveKey('old-b'), played('old-b', 'load'));
  store.set(S.saveKey('bad'), { mission: 'nope' });
  assert.equal(S.openingSeed(store, null), 'old-b', 'no pm.last.v1 yet: the readable save with the most done');
  S.markPlayed(store, 'old-a', 1);
  assert.equal(S.openingSeed(store, null), 'old-a', 'then the last game started');
  assert.equal(S.openingSeed(store, 'linked'), 'linked', 'a link wins');
  // rolling cities on the title writes nothing: only startGame marks a city played
  assert.match(game, /gameStarted = true; paused = false; \$\('startOverlay'\)\.classList\.add\('hidden'\);\n {2}SAVES\.markPlayed\(store, W\.worldSeed\(\), Date\.now\(\)\);/);
  assert.equal((game.match(/markPlayed\(/g) || []).length, 1, 'and nothing else does');
  assert.match(game, /newOfflineSession\(SAVES\.openingSeed\(store, seedOf\(location\.hash\)\) \|\| randomSeedName\(\)\);/);
});

test('saves: CONTINUE with its chapter and mission; NEW CITY beside it; CONTINUE the last city from a link', () => {
  const store = S.createStore(fakeStorage());
  store.set(S.saveKey(SEED), played(SEED, 'address')); S.markPlayed(store, SEED, 1);
  const T = S.titleChoice(store, SEED);
  assert.equal(T.main.kind, 'continue'); assert.equal(S.whereLabel(T.main.info), 'CHAPTER 3 · LESSON 3.1 · ADDRESS');
  assert.equal(T.second.kind, 'new');
  const L = S.titleChoice(store, 'someone-elses-city');
  assert.equal(L.main.kind, 'play'); assert.equal(L.second.kind, 'continue'); assert.equal(L.second.info.seed, SEED);
  assert.deepEqual(S.titleChoice(S.createStore(fakeStorage()), SEED), { main: { kind: 'play' }, second: null }, 'a first visit: PLAY alone');
  // the page has both buttons, and the pad walks every visible title button (so CONTINUE and NEW CITY are reachable)
  assert.match(html, /id="startButton"/); assert.match(html, /id="altButton"/); assert.match(html, /id="saveNoteYes"/);
  assert.match(game, /padFocusMove\(\$\('startOverlay'\), steps, edges\)/);
});

test('saves: a save this build cannot read is backed up first and never written over', () => {
  const st = fakeStorage(), store = S.createStore(st);
  const newer = JSON.stringify({ ...played(SEED, 'address'), mission: 'route-from-a-newer-build' });
  st.setItem(S.saveKey(SEED), newer);
  const g = S.guardSave(store, SEED);
  assert.equal(g.backedUp, S.backupKey(SEED)); assert.equal(g.blocked, false); assert.equal(g.info.state, 'unknown');
  assert.equal(st.getItem(S.backupKey(SEED)), newer, 'the very text, kept');
  assert.equal(S.guardSave(store, SEED).backedUp, S.backupKey(SEED), 'loading again reuses the same copy');
  // the new game here is saved over the old key: the backup stays
  store.set(S.saveKey(SEED), createCampaign(SEED));
  assert.equal(st.getItem(S.backupKey(SEED)), newer);
  // another unreadable save later goes to the next slot, never over the first
  const newer2 = JSON.stringify({ ...JSON.parse(newer), mission: 'yet-another' });
  st.setItem(S.saveKey(SEED), newer2);
  assert.equal(S.guardSave(store, SEED).backedUp, S.backupKey(SEED, 2));
  assert.equal(st.getItem(S.backupKey(SEED)), newer); assert.equal(st.getItem(S.backupKey(SEED, 2)), newer2);
  // no room for a copy: blocked, and the game doesn't save this city
  const full = fakeStorage({ [S.saveKey(SEED)]: newer }); full.full = true;
  let told = 0; const fs = S.createStore(full, () => told++);
  assert.deepEqual([S.guardSave(fs, SEED).blocked, full.getItem(S.saveKey(SEED))], [true, newer]);
  assert.equal(told, 1, 'saving failing is reported');
  fs.set('x', 1); fs.set('y', 2); assert.equal(told, 1, 'once');
  assert.match(game, /onSave: state => \{ if \(!saveGuard\.blocked\) store\.set\(key, state\); \}/);
  // a readable save, or none, is left alone
  const ok = fakeStorage({ [S.saveKey(SEED)]: JSON.stringify(played(SEED, 'continuity')) });
  assert.equal(S.guardSave(S.createStore(ok), SEED).backedUp, null); assert.equal(ok.length, 1);
  assert.equal(S.guardSave(S.createStore(fakeStorage()), SEED).info, null);
});

test('saves: a backup this build knows is offered back, and putting it back keeps the game it replaces', () => {
  const st = fakeStorage(), store = S.createStore(st);
  const old = JSON.stringify(played(SEED, 'load')), now = JSON.stringify(played(SEED, 'continuity'));
  st.setItem(S.backupKey(SEED), JSON.stringify({ ...JSON.parse(old), mission: 'unknown-yet' }));
  st.setItem(S.backupKey(SEED, 2), old);
  st.setItem(S.saveKey(SEED), now);
  const o = S.restoreOffer(store, SEED);
  assert.equal(o.key, S.backupKey(SEED, 2), 'only a backup this build can read'); assert.equal(o.info.mission, 'load');
  assert.ok(S.restoreBackup(store, SEED, o.key));
  assert.equal(st.getItem(S.saveKey(SEED)), old, 'restored');
  assert.ok([...st.m.values()].includes(now), 'the game it replaced is a backup now');
  assert.equal(S.restoreOffer(store, SEED), null, 'but not offered back: it is behind the game here');
  st.removeItem(S.saveKey(SEED));
  assert.equal(S.restoreOffer(store, SEED).info.mission, 'continuity', 'with no game here, a readable backup is offered');
  assert.ok(!S.restoreOffer(S.createStore(fakeStorage()), SEED));
});

test('saves: the game saves when the page is hidden or closed, not only on beforeunload', () => {
  assert.match(game, /addEventListener\('beforeunload', saveAll\); addEventListener\('pagehide', saveAll\);/);
  assert.match(game, /if \(document\.visibilityState === 'hidden'\) saveAll\(\);/);
  assert.match(game, /function saveAll\(\) \{ saveOfflineProfile\(\); if \(sim && gameStarted\) sim\.save\(\); \}/);
});

test('saves: another cartridge has its own keys, words, profile and last city (v23.2, v23.3)', () => {
  const T = createSaves({ read: (seed, v) => ({ ok: v?.v === 1, done: v?.n || 0 }), where: i => `ROUND ${i.done}` }, 'toy');
  const st = fakeStorage(), store = createStore(st); store.set(S.saveKey('a'), played('a', 'load')); store.set(T.saveKey('b'), { v: 1, n: 4 }); store.set(T.saveKey('c'), { v: 2 });
  assert.equal(T.saveKey('b'), 'pm.cart.toy.b'); assert.deepEqual([S.profileKey, T.profileKey], ['pm.profile.v9', 'pm.cart.toy.profile']);
  assert.equal(T.lastPlayed(store), 'b', "and the story's saves aren't its own"); assert.equal(S.lastPlayed(store), 'a');
  assert.equal(T.whereLabel(T.titleChoice(store, 'b').main.info), 'ROUND 4'); assert.equal(T.titleChoice(store, 'c').main.kind, 'play'); assert.equal(T.guardSave(store, 'c').backedUp, 'pm.cart.toy.bak.c');
  const F = createSaves(undefined, 'free-roam'); assert.equal(F.titleChoice(store, 'b').main.kind, 'play'); assert.equal(F.lastPlayed(store), null);
});
test('saves: the last city remembers its game, and each game its last city (v23.3)', () => {
  const F = createSaves(undefined, 'free-roam'), st = fakeStorage(), store = createStore(st), last = () => store.get('pm.last.v1');
  store.set('pm.last.v1', { seed: 'old', t: 1 });   // from before v23.3: the story's
  assert.equal(S.lastPlayed(store), 'old'); assert.equal(F.lastPlayed(store), null);
  F.markPlayed(store, 'wide', 2); assert.deepEqual([last().seed, last().game], ['wide', 'free-roam']); assert.equal(F.lastPlayed(store), 'wide'); assert.equal(S.lastPlayed(store), 'old');
  S.markPlayed(store, 'new', 3); assert.equal(last().game, 'blackout'); assert.equal(S.lastPlayed(store), 'new'); assert.equal(F.lastPlayed(store), 'wide');
});
