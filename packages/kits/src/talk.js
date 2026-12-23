// A conversation, run (v21.2; out of the Blackout's rules in v23.3). Conversations are data, a graph of nodes; this walks one,
// and the page draws whichever node it is shown (conversation.js, from status.scene).
//   dialogues   { id: { start, nodes: { id: { who, text, next?, choices?: [{ t, next }], wait?, view? } } } }
//     next      the node after it (left out: it ends);   wait   seconds it holds, with no key, before moving on
//     view      'sky': the camera is over the city while it plays (scene-camera.js)
//   fill()      { word: text } for {word} in a text;   entered(node), picked(choice), ended(id)  what they mean in this cartridge
export function nodeOf(dialogues, id, node) { return dialogues[id]?.nodes[node] || null; }
// what the page is shown of a node (no effects, no targets)
export function viewOf(dialogues, id, node, fill = null) {
  const n = nodeOf(dialogues, id, node); if (!n) return null;
  const f = t => fill ? t.replace(/\{(\w+)\}/g, (m, k) => fill[k] ?? m) : t;   // (v22.3: the choices too, for the callsigns)
  return { ...(n.view ? { view: n.view } : null), id: node, who: n.who, text: f(n.text), choices: n.choices ? n.choices.map(c => f(c.t)) : null, wait: n.wait || 0, end: !n.next && !n.choices };
}
export function createTalk({ emit, broadcast }, { dialogues, fill = () => null, entered, picked, ended }) {
  let scene = null;   // { id, pid, node, t, … }: which, with whom, where in it, how long there; and what the cartridge put with it
  const at = () => scene && nodeOf(dialogues, scene.id, scene.node);
  function enter(node) {
    const n = nodeOf(dialogues, scene.id, node); if (!n) return end();
    scene.node = node; scene.t = 0; entered?.(n);
    emit(scene.pid, { t: 'scene', node: viewOf(dialogues, scene.id, node, fill()) });
  }
  function end() { const id = scene && scene.id; scene = null; ended?.(id); broadcast({ t: 'scene', end: true }); }
  const on = n => { if (n) enter(n); else end(); };
  return {
    get scene() { return scene; }, enter, end,
    // open: it is coming (someone is walking up) and nothing is said yet;  begin: its first words now
    open(id, P, more) { scene = { id, pid: P.id, node: null, t: 0, ...more }; },
    begin(id, P, more) { scene = { id, pid: P.id, node: null, t: 0, ...more }; enter(dialogues[id].start); },
    drop() { scene = null; },
    choose(pid, i) {
      if (!scene || scene.pid !== pid || !scene.node) return false;
      const n = at(); if (!n || n.wait) return false;
      let next = n.next;
      if (n.choices) { const c = n.choices[i | 0]; if (!c) return false; picked?.(c); next = c.next; }
      on(next); return true;
    },
    hold(dt) { const n = at(); if (n && n.wait) { scene.t += dt; if (scene.t >= n.wait) on(n.next); } },   // a beat that plays out by itself
    view: P => scene && scene.node && scene.pid === P.id ? viewOf(dialogues, scene.id, scene.node, fill()) : null
  };
}
