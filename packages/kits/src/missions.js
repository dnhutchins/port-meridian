// A list of missions, one after another (v21.0; out of the Blackout's campaign in v23.3): { id: { …, next, done: { toast, … } } }.
// The state is plain and is what is saved: { version, seed, mission, done: [ids], … } and whatever the cartridge keeps beside it.

// what a save is to this build: 'none' (nothing: a new game), 'ok' (it carries on), or 'unknown' (something it can't read, such
// as a mission from a newer build: the page keeps a copy before anything is written over it)
export function savedState(list, version, seed, saved) {
  if (saved === null || saved === undefined) return 'none';
  return saved && saved.version === version && saved.seed === seed && list[saved.mission] ? 'ok' : 'unknown';
}
// the current mission is done: give(done) hands out what it brings, and the next is begun. → its words, or null if it wasn't it
export function finish(list, state, id, give) {
  const M = list[id];
  if (!M || state.mission !== id || !M.done || state.done.includes(id)) return null;
  state.done.push(id); give?.(M.done);
  if (M.next && list[M.next]) state.mission = M.next;
  return M.done.toast;
}
export const fillText = (t, fill) => fill ? String(t).replace(/\{(\w+)\}/g, (m, k) => fill[k] ?? m) : t;
