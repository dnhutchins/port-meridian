// Port Meridian — dialogue (v21.2). Conversations are data: a graph of nodes. The sim walks the
// graph and applies each node's effects; the client only draws whichever node it is shown.
//
// node: { who, text, next?, choices?: [{ t, next, set? }], effect?, wait? }
//   who      'harold' | 'you' | 'radio' | 'sys'
//   next     the node to go to when advanced (omitted: the conversation ends)
//   choices  the player's lines; `set` names a flag to remember the choice by
//   effect   something the sim does on entering the node: 'power-on' (the lease and the light wave)
//   wait     seconds to hold on this node (no key needed) before moving on, for a beat that plays out
export const SPEAKERS = {
  harold: { name: 'HAROLD', tag: 'SOCIETY OF WATT', glyph: 'H', color: '#ffb23e' },
  you: { name: 'YOU', tag: '', glyph: '◆', color: '#19f3ff' },
  radio: { name: 'SPARKS', tag: 'ON THE RADIO', glyph: '≈', color: '#ff2bd6' },
  sys: { name: '', tag: '', glyph: '', color: '#7f8db8' }
};

export const DIALOGUES = {
  'harold-intro': {
    start: 'n0',
    // if the lights were already thrown (the game was closed mid-conversation), pick up after them
    resume: 'n9',
    nodes: {
      n0: { who: 'harold', text: 'Hey! Hey — you! The one from the office! Don\'t move.', next: 'n1' },
      n1: {
        who: 'harold', text: '(catching his breath) Cabinet four, the back room. You closed it. Tell me you closed it.',
        choices: [
          { t: 'Who are you?', next: 'n2a', set: 'asked-name' },
          { t: 'Closed what? The city has been dead for weeks.', next: 'n2b' },
          { t: 'Back off. I don\'t talk to strangers.', next: 'n2c', set: 'wary' }
        ]
      },
      n2a: { who: 'harold', text: 'Harold. Twenty-six years on the municipal lines, until they cut the crew. Now I run a different kind of crew.', next: 'n3' },
      n2b: { who: 'harold', text: 'Dead? Friend, the plant never went down. Not for one minute.', next: 'n3' },
      n2c: { who: 'harold', text: 'Wise. Honestly. But give me thirty seconds and you\'ll want to hear this.', next: 'n3' },
      n3: {
        who: 'harold', text: 'The plant is running. Flat out. Six hundred megawatts, every hour of every day.',
        choices: [
          { t: 'Running? Then why is it dark?', next: 'n4' },
          { t: 'Then where is the power going?', next: 'n4', set: 'asked-where' }
        ]
      },
      n4: { who: 'harold', text: 'Out the back door of the grid, to somewhere with no name on any map. The corporation calls it load management. We call it theft.', next: 'n5' },
      n5: { who: 'harold', text: 'We\'re the Society of Watt. My Electrons raid the substations they rerouted and pull the current back where it belongs. This time, here.', next: 'n6' },
      n6: { who: 'harold', text: 'Your cabinet was the last link. Without it the line dies at the substation fence. Hold on.', next: 'n7' },
      n7: { who: 'harold', text: '(into a walkie-talkie) Sparks, cabinet four is closed. All circuits closed — switch now.', next: 'n8' },
      n8: { who: 'radio', text: 'Copy, Harold. Throwing it.', next: 'n8b' },
      // (v21.32) the lights come on with the pause, not with the line before it
      n8b: { who: 'sys', text: '…', wait: 7.5, effect: 'power-on', next: 'n9' },
      n9: { who: 'harold', text: 'There she goes. Twenty-six years, and I still get goosebumps.', next: 'n10' },
      n10: { who: 'harold', text: 'Now the bad news. It\'s borrowed. Three days, maybe. The corporation will notice the draw and cut us off, and then it\'s dark again.', next: 'n11' },
      n11: {
        who: 'harold', text: 'Unless there are more of us. You closed a circuit most of my people couldn\'t even find.',
        choices: [
          { t: 'What do you want from me?', next: 'n12' },
          { t: 'Three days isn\'t a lot.', next: 'n12', set: 'worried' }
        ]
      },
      n12: { who: 'harold', text: 'I want to make you an Electron. A trade: you learn what we know, the city keeps its lights on a little longer. Nobody joins the Society until they can ground themselves, so: training.', next: 'n13' },
      n13: {
        who: 'harold', text: 'So. Are you in?',
        choices: [
          { t: 'I\'m in.', next: 'n14', set: 'eager' },
          { t: 'What\'s the catch?', next: 'n14', set: 'cautious' },
          { t: 'Why me?', next: 'n14', set: 'curious' }
        ]
      },
      n14: { who: 'harold', text: 'The catch is the corporation. The why is that you picked a good time to show up. The lessons come first; I\'ll ping your commlink when the first one is ready.', next: 'n15' },
      n15: { who: 'harold', text: 'Keep your head down, keep the lights on. Welcome to the Society of Watt.' }
    }
  }
};

export function dialogueNode(dialogue, nodeId) { return DIALOGUES[dialogue]?.nodes[nodeId] || null; }

// what a client is shown for a node (no effects, no targets)
export function nodeView(dialogue, nodeId) {
  const n = dialogueNode(dialogue, nodeId); if (!n) return null;
  return { id: nodeId, who: n.who, text: n.text, choices: n.choices ? n.choices.map(c => c.t) : null, wait: n.wait || 0, end: !n.next && !n.choices };
}
