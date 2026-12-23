// A console's answer, judged (v22.12; out of the Blackout's rules in v23.3): the page draws a panel (panel-host.js) and sends
// what the player did with it; only this, in the sim, says whether it is right.
//   rows        { id: { check(seed, answer, key) → { ok, why? }, … } }, one for each panel
//   stands(P, id, row, answer)   is this player at that console, and is it for them now;   lost(id)  the words when not
//   done(P, id, row)             it was solved before: nothing to do;   keyOf(id)  what it was opened with, for its check
//   passed(P, id, row, r, reply) what a right answer does; it replies { ok: true };        refused(P, r)  what a wrong one does
export function createPanelRules({ players, emit }, { rows, seed, stands, lost = () => 'CONNECTION LOST', done = () => false, keyOf = id => id, passed, refused }) {
  return {
    open(P, id, key = id) { emit(P.id, { t: 'console', id, seed: seed(), key }); },
    answer(pid, id, a) {
      const P = players.get(pid); if (!P) return false;
      const R = Object.hasOwn(rows, id) ? rows[id] : null, reply = m => { emit(P.id, { t: 'console-result', ...m }); return m.ok; };
      if (!R || !stands(P, id, R, a)) return reply({ ok: false, text: lost(id) });
      if (done(P, id, R)) return reply({ ok: true });
      const r = R.check(seed(), a, keyOf(id));
      if (!r.ok) { reply({ ok: false, text: r.why }); refused?.(P, r); return false; }
      return passed(P, id, R, r, reply);
    }
  };
}
