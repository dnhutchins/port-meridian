// Port Meridian — dialogue (v21.2). Conversations are data: a graph of nodes. The sim walks the
// graph and applies each node's effects; the client only draws whichever node it is shown.
//
// node: { who, text, next?, choices?: [{ t, next, set? }], effect?, wait? }
//   who      'harold' | 'you' | 'radio' | 'sys'
//   next     the node to go to when advanced (omitted: the conversation ends)
//   choices  the player's lines; `set` names a flag to remember the choice by
//   view     'sky' (v22.15): the client's camera is over the city while the node plays (scene-camera.js)
//   effect   something the sim does on entering the node: 'power-on' (the lease and the light wave)
//   wait     seconds to hold on this node (no key needed) before moving on, for a beat that plays out
// A text may name a lesson's address as {farad} or {ohm} (v21.33); the sim fills it in (nodeView's `fill`).
// A conversation with `radio: true` comes over the commlink: nobody walks up, and the world carries on.
import { nodeOf, viewOf } from '#kits/talk';

export const SPEAKERS = {
  harold: { name: 'HAROLD', tag: 'SOCIETY OF WATT', glyph: 'H', color: '#ffb23e' },
  you: { name: 'YOU', tag: '', glyph: '◆', color: '#19f3ff' },
  radio: { name: 'SPARKS', tag: 'ON THE RADIO', glyph: '≈', color: '#ff2bd6' },
  'harold-radio': { name: 'HAROLD', tag: 'ON THE COMMLINK', glyph: '≈', color: '#ffb23e' },
  farad: { name: 'FARAD', tag: 'ELECTRON', glyph: 'F', color: '#6be38f' },
  ohm: { name: 'OHM', tag: 'ELECTRON', glyph: 'Ω', color: '#8ab4ff' },
  henry: { name: 'HENRY', tag: 'ELECTRON', glyph: 'H', color: '#ff8a5c' },
  joule: { name: 'JOULE', tag: 'ELECTRON', glyph: 'J', color: '#ffd84a' },
  baud: { name: 'BAUD', tag: 'ELECTRON', glyph: 'B', color: '#c58cff' },   // (v22.5) chapter 2's teacher
  'baud-radio': { name: 'BAUD', tag: 'ON THE COMMLINK', glyph: '≈', color: '#c58cff' },   // (v22.6)
  shannon: { name: 'SHANNON', tag: 'ELECTRON', glyph: 'S', color: '#5ce0c6' },   // (v22.8) chapter 3's teacher
  'shannon-radio': { name: 'SHANNON', tag: 'ON THE COMMLINK', glyph: '≈', color: '#5ce0c6' },
  hartley: { name: 'HARTLEY', tag: 'ELECTRON', glyph: 'H', color: '#ff7a9c' },   // (v22.18) chapter 4's guide
  'hartley-radio': { name: 'HARTLEY', tag: 'ON THE COMMLINK', glyph: '≈', color: '#ff7a9c' },
  pascal: { name: 'PASCAL', tag: 'ELECTRON', glyph: 'P', color: '#a9d65c' },   // (v23.7) chapter 5's teacher
  'pascal-radio': { name: 'PASCAL', tag: 'ON THE COMMLINK', glyph: '≈', color: '#a9d65c' },
  candela: { name: 'CANDELA', tag: 'ELECTRON', glyph: 'C', color: '#f0e0a8' },   // (v24.10) chapter 6's teacher
  'candela-radio': { name: 'CANDELA', tag: 'ON THE COMMLINK', glyph: '≈', color: '#f0e0a8' },
  gilbert: { name: 'GILBERT', tag: 'THE FIRST ELECTRON', glyph: 'G', color: '#ffe9c4' },   // (v24.12)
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
      n8: { who: 'radio', text: 'Copy, Harold. Throwing it.', next: 'n8a' },
      // (v21.32) the lights come on with the pause, not with the line before it
      // (v22.15) the camera lifts over the city first, watches the light cross it, and is back down before he speaks
      n8a: { who: 'sys', text: '…', wait: 2.8, view: 'sky', next: 'n8b' },
      n8b: { who: 'sys', text: '…', wait: 8, view: 'sky', effect: 'power-on', next: 'n8c' },
      n8c: { who: 'sys', text: '…', wait: 2.6, next: 'n9' },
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
      n14: { who: 'harold', text: 'The catch is the corporation. The why is that you picked a good time to show up. The lessons come first, and I don\'t teach them all myself.', next: 'n15' },
      // (v21.33) the first address
      n15: { who: 'harold', text: 'Go to {farad}. Ask for Farad. She knows every cable under this town, and she\'s expecting you.', next: 'n16' },
      n16: { who: 'harold', text: 'Keep your head down, keep the lights on. Welcome to the Society of Watt.' }
    }
  },
  // (v21.33) Lesson 1: Farad at her door
  'farad-intro': {
    start: 'f0',
    nodes: {
      f0: { who: 'farad', text: 'You\'re Harold\'s new one. The one who found cabinet four in the dark.', next: 'f1' },
      f1: {
        who: 'farad', text: 'I\'m Farad. Callsign, not a name. You\'ll get one too, if you last.',
        choices: [
          { t: 'Why Farad?', next: 'f2a' },
          { t: 'What\'s the lesson?', next: 'f3' }
        ]
      },
      f2a: { who: 'farad', text: 'A farad is how much charge a thing can hold. I hold a grudge about as well.', next: 'f3' },
      f3: { who: 'farad', text: 'Lesson one is continuity. Current only flows if the path is whole, end to end. One broken link and everything after it is dead.', next: 'f4' },
      f4: { who: 'farad', text: 'The houses round here hang off the residential feeder. It leaves the substation underground, and somewhere between the fence and the street, it\'s open.', next: 'f5' },
      f5: { who: 'farad', text: 'Go to the substation fence. From there, follow the orange cable markers. Your commlink will hum louder the closer you are to the cable.', next: 'f6' },
      f6: { who: 'farad', text: 'At the street cabinet, use this.', next: 'f7' },
      f7: { who: 'sys', text: 'Farad hands you a continuity tester: two probes on coiled leads and a little speaker.', next: 'f8' },
      f8: {
        who: 'farad', text: 'Touch two terminals. If it beeps, everything between them is whole. Find the open link, then close it. Don\'t just poke at random. Think.',
        choices: [
          { t: 'Halve it, then halve it again.', next: 'f9a', set: 'bisect' },
          { t: 'I\'ll manage.', next: 'f9b' }
        ]
      },
      f9a: { who: 'farad', text: '(a short laugh) Harold was right about you. Go on.' },
      f9b: { who: 'farad', text: 'We\'ll see. Go on.' }
    }
  },
  // (v21.33) between the lessons: Harold on the commlink with the second address
  'harold-call': {
    start: 'c0', radio: true,
    nodes: {
      c0: { who: 'harold-radio', text: 'Electron-in-training, this is Harold. Farad says the houses held. Nice work.', next: 'c1' },
      c1: { who: 'harold-radio', text: 'The shops are another story. Borrowed current is running hot on the commercial line, and something\'s going to trip.', next: 'c2' },
      c2: { who: 'harold-radio', text: 'Go to {ohm}. Ohm keeps that street alive. Listen to him; he talks slow for a reason.' }
    }
  },
  // (v21.33) Lesson 2: Ohm at his shop
  'ohm-intro': {
    start: 'o0',
    nodes: {
      o0: { who: 'ohm', text: 'Easy. Easy. No need to run. Nothing good in electricity happens in a hurry.', next: 'o1' },
      o1: { who: 'ohm', text: 'I\'m Ohm. Lesson two is resistance. Everything that uses power pushes back against it, and how hard it pushes decides how much current it draws.', next: 'o2' },
      o2: { who: 'ohm', text: 'Two-forty volts on the line. A heavy load with low resistance pulls a lot of amps. Pile too many on one breaker and it overheats, then it trips, then the street goes dark.', next: 'o3' },
      o3: {
        who: 'ohm', text: 'The corporation wired these shops however suited them. The cabinet out front is a mess.',
        choices: [
          { t: 'So I spread the load.', next: 'o4' },
          { t: 'Why not just fit bigger breakers?', next: 'o3b', set: 'bigger-breakers' }
        ]
      },
      o3b: { who: 'ohm', text: 'Because the breaker is there to save the wire, and the wire doesn\'t get bigger. Respect the rating.', next: 'o4' },
      o4: { who: 'ohm', text: 'Move each shop to a breaker until none of them goes over what it\'s rated for. The meters will tell you. Take your time.', next: 'o5' },
      o5: { who: 'ohm', text: 'And kid: resistance is what we are, too. Remember that when the corporation pushes.' }
    }
  },
  // (v22.0) Lesson 3: Harold calls with the third address; Henry, who leads the Society's raids, arms you
  'harold-call-3': {
    start: 'h0', radio: true,
    nodes: {
      h0: { who: 'harold-radio', text: 'Static. Ohm says the shops are humming. Two feeders locked in, and you did it without a single spark out of place.', next: 'h1' },
      h1: { who: 'harold-radio', text: 'The rest is harder. The regional substation on the edge of town feeds the corporation first and us last, and they keep people on it.', next: 'h2' },
      h2: { who: 'harold-radio', text: 'Go to {henry}. Henry runs our raids. He\'ll get you ready.' }
    }
  },
  'henry-intro': {
    start: 'y0',
    nodes: {
      y0: { who: 'henry', text: 'You\'re the Static who closed the relay. Good. I\'m Henry. Lesson three is load, and today the load is ours.', next: 'y1' },
      y1: { who: 'henry', text: 'The regional substation sends most of its power to the corporation. Two guards with shock rifles, two drones. Nobody gets hurt: we stun people and we short machines.', next: 'y2' },
      y2: { who: 'henry', text: 'Take these. An arc caster: it throws a shock and draws on its charge. An insulated baton for close work, no charge needed.', next: 'y3' },
      y3: {
        who: 'henry', text: 'When they spot you, everything stops and it gets slow and careful. Use cover. Low walls help, tall ones help more.',
        choices: [
          { t: 'And if I want to go in first?', next: 'y4' },
          { t: 'What if it goes wrong?', next: 'y3b' }
        ]
      },
      y3b: { who: 'henry', text: 'Then you wake up here with a headache and a lighter wallet, and we try again. Back off to the edge if it turns bad.', next: 'y4' },
      y4: { who: 'henry', text: 'Walk up to the gate and breach it, and you get the first move. Get spotted on the way and they do.', next: 'y5' },
      y5: { who: 'henry', text: 'Once the yard is quiet, the control hut has the switchgear. Move the city\'s feeders off the export line. Charge refills at any live street lamp, so keep the lights on.' }
    }
  },
  // (v22.2) Lesson 4, Induction
  'harold-call-4': {
    start: 'h0', radio: true,
    nodes: {
      h0: { who: 'harold-radio', text: 'Spark. The trains are running, and Henry hasn\'t stopped talking about you.', next: 'h1' },
      h1: { who: 'harold-radio', text: 'The works are next. The plant\'s big transformer is failing, and the whole industrial line is hanging off it on borrowed current. The corporation has put a new kind of drone on it.', next: 'h2' },
      h2: { who: 'harold-radio', text: 'Farad will meet you at the plant gate, {plant}. Induction was her first love. Listen to her.' }
    }
  },
  'farad-induction': {
    start: 'f0',
    nodes: {
      f0: { who: 'farad', text: 'There you are. Lesson four is induction. A current in one coil makes a current in another, and the two never touch.', next: 'f1' },
      f1: { who: 'farad', text: 'Inside, the transformer\'s primary is live, thousands of volts\' worth of no. You never touch it. You work the secondary windings, and they take whatever the core induces in them.', next: 'f2' },
      f2: {
        who: 'farad', text: 'Each winding\'s voltage is the primary\'s volts per turn times its own turns. Pick the tap with the right number of turns, then close the core.',
        choices: [
          { t: 'Why not change the taps with the core closed?', next: 'f2b' },
          { t: 'What about the new drone?', next: 'f3' }
        ]
      },
      f2b: { who: 'farad', text: 'Because then the winding is live and the tap arcs in your hand. Open the core, change the tap, close it again. Every time.', next: 'f3' },
      f3: { who: 'farad', text: 'Two guards, a drone, and a jammer. Within a few metres of the jammer your arc caster won\'t fire. Short it with the Pulse, or get close with the baton.', next: 'f4' },
      f4: { who: 'farad', text: 'Breach the gate and you go first, the same as with Henry. Knocked out, you wake at my door. Off you go, Spark.' }
    }
  },
  // (v22.3) lesson 5
  'harold-call-5': {
    start: 'h0', radio: true,
    nodes: {
      h0: { who: 'harold-radio', text: 'Current. The works are humming, and Farad says you never once touched the primary. Good.', next: 'h1' },
      h1: { who: 'harold-radio', text: 'One feeder left: civic. The corporation has taken City Hall. They\'ve put a live fence round the plaza and floodlights on it, and they\'re running the lot off the civic line itself.', next: 'h2' },
      h2: { who: 'harold-radio', text: 'Joule will meet you outside the plaza, {civic}. Joule knows more about short circuits than is good for anyone.' }
    }
  },
  'joule-short': {
    start: 'j0',
    nodes: {
      j0: { who: 'joule', text: 'You\'re the Current Harold keeps on about. I\'m Joule. Lesson five is the short circuit, and it\'s the only lesson where you break something on purpose.', next: 'j1' },
      j1: { who: 'joule', text: 'Give a current almost no resistance and it all comes at once. The heat is my department. A breaker sees that flood and trips, and everything past it goes dead.', next: 'j2' },
      j2: {
        who: 'joule', text: 'The fence hangs off the civic line through its own little breaker. Put a short across the run in the right place and only the fence\'s breaker trips. Amps are volts over the resistance up to your bar, and every length of cable adds some.',
        choices: [
          { t: 'And in the wrong place?', next: 'j2b' },
          { t: 'Then what?', next: 'j3' }
        ]
      },
      j2b: { who: 'joule', text: 'Too near the supply and the civic breaker goes as well. City Hall goes dark and every guard in there knows we\'re here. Too far along and the bar just glows. Do the sums.', next: 'j3' },
      j3: { who: 'joule', text: 'With the fence dead the floodlights go too, and you breach the gate in the dark. Three guards, two drones and a jammer. Knocked out, you wake at my door, {joule}.', next: 'j4' },
      j4: { who: 'joule', text: 'The fence\'s cabinet is outside the fence, by the front. Don\'t touch the fence while it\'s live. Go on.' }
    }
  },
  'ceremony': {
    start: 'c0',
    nodes: {
      c0: { who: 'harold', text: 'Look at that. City Hall lit, and nobody can take it back. Every feeder in this city is the city\'s again.', next: 'c1' },
      c1: { who: 'farad', text: 'You found my broken link.', next: 'c1b' },
      c1b: { who: 'ohm', text: 'You shared a load without blowing my breakers.', next: 'c1c' },
      c1c: { who: 'henry', text: 'You took a substation off the corporation.', next: 'c1d' },
      c1d: { who: 'joule', text: 'And you shorted it in the right place, first time. Mostly.', next: 'c2' },
      c2: {
        who: 'harold', text: 'Rank ARC. An Electron needs a name the rest of us call you by on the commlink. Pick one.',
        choices: [
          { t: '{cs0}', callsign: 0, next: 'c3' },
          { t: '{cs1}', callsign: 1, next: 'c3' },
          { t: '{cs2}', callsign: 2, next: 'c3' }
        ]
      },
      c3: { who: 'harold', text: '{callsign}. Welcome to the Society of Watt, {callsign}. Get some sleep. We have more for an ARC than you think.' }
    }
  },
  // (v22.5) chapter 2: the city has power and no voice
  'harold-call-6': {
    start: 'h0', radio: true,
    nodes: {
      h0: { who: 'harold-radio', text: '{callsign}, Harold. The lights are ours. Now try ringing anyone outside the metro.', next: 'h1' },
      h1: { who: 'harold-radio', text: 'You can\'t. The phones are dead, the radio stops at the city limits, and nothing comes in. The corporation cut our fiber to the next city the night they took City Hall. Nobody out there knows what happened here.', next: 'h2' },
      h2: { who: 'harold-radio', text: 'A city that can\'t talk can\'t ask for help. I\'ve found an Electron who knows light the way we know current. Baud ran the telephone exchange for thirty years. Meet Baud there, {exchange}.' }
    }
  },
  'baud-splice': {
    start: 'b0',
    nodes: {
      b0: { who: 'baud', text: 'So you\'re {callsign}. Harold says you\'re good with current. Forget current. Down here we move light.', next: 'b1' },
      b1: { who: 'baud', text: 'A fiber is a thread of glass thinner than a hair. Light goes in at one end and bounces along inside it for kilometres. Our cable to the next city has a dozen of them, and they cut it right where it leaves this building.', next: 'b2' },
      b2: {
        who: 'baud', text: 'Every strand has a colour: blue, orange, green, brown, slate, white, then red, black, yellow, violet, rose, aqua. Always that order. Blue joins blue. Join blue to orange and the light goes to the wrong place.',
        choices: [
          { t: 'How do you join glass?', next: 'b3' },
          { t: 'Why does it matter how well?', next: 'b4' }
        ]
      },
      b3: { who: 'baud', text: 'You fuse it. The splicer lines the two cores up and melts them together with a spark. Line them up badly and some light leaks out at the joint.', next: 'b4' },
      b4: { who: 'baud', text: 'Light gets weaker along every kilometre and at every joint. We count that loss in decibels. Every splice you make is light we don\'t have later. Keep each one under 0.07 dB, or I\'ll make you do it again.', next: 'b5' },
      b5: { who: 'baud', text: 'Whoever re-terminated the far side of the cut didn\'t care about the order, so the strands are all over the place. Read the colours, not the positions. Six strands will do for now.', next: 'b6' },
      b6: { who: 'baud', text: 'One more thing. There\'s a pair in that rack that\'s still lit. It isn\'t ours, and it isn\'t the city\'s. Leave it alone. The carrier rack is in the back room.' }
    }
  },
  // (v22.6) lesson 2.2
  'baud-call-budget': {
    start: 'b0', radio: true,
    nodes: {
      b0: { who: 'baud-radio', text: '{callsign}, Baud. Good splices. Now the light has to get there. The cable runs along the roads to {nextcity}, {cablekm} km of it.', next: 'b1' },
      b1: { who: 'baud-radio', text: 'Every kilometre takes 0.35 dB. Every splice takes a tenth, and there\'s one at each end and one wherever two 2 km reels meet. Each connector takes half a dB, and there are two. Add it up. That\'s your loss.', next: 'b2' },
      b2: {
        who: 'baud-radio', text: 'There are three optics in the drawer under the rack. What arrives is the launch power minus the loss. The far receiver hears anything above its sensitivity, and I want 3 dB to spare. Above its overload it\'s blinded.',
        choices: [
          { t: 'So the strongest one is safest?', next: 'b3' },
          { t: 'And which strand?', next: 'b4' }
        ]
      },
      b3: { who: 'baud-radio', text: 'The strongest one on a short run is a torch in someone\'s eyes. Pick the one that lands in the window.', next: 'b4' },
      b4: { who: 'baud-radio', text: 'Blue and orange are the working pair. Our transmitter has to go to their receiver. Whoever re-terminated the far side tagged it by place in the tube, not by colour, so look the place up. Come back to the rack.' }
    }
  },
  // (v22.7) lesson 2.3
  'baud-call-far': {
    start: 'f0', radio: true,
    nodes: {
      f0: { who: 'baud-radio', text: '{callsign}. The light is leaving at the right level and nothing comes back. That\'s not your budget. The far end is still cut.', next: 'f1' },
      f1: { who: 'baud-radio', text: 'The cable ends in the exchange in {nextcity}, and the operator got there first. They\'ve closed the street in front of it.', next: 'f2' },
      f2: { who: 'baud-radio', text: 'Drive out. {cablekm} km along the same roads the cable follows. I\'ll meet you where the road comes into town.' }
    }
  },
  'baud-far': {
    start: 'g0',
    nodes: {
      g0: { who: 'baud', text: 'You made it. Same roads as the cable, so you\'ve driven over your own fibre the whole way.', next: 'g1' },
      g1: { who: 'baud', text: 'The exchange is downtown. Barriers across the street at both ends, two vans, four guards, a drone, and a jammer by the door.', next: 'g2' },
      g2: {
        who: 'baud', text: 'There\'s a gate in the barrier on this side. On foot. Once the street is quiet, the rack is in the back room, same as ours.',
        choices: [
          { t: 'What do I do at the rack?', next: 'g3' },
          { t: 'Let\'s go.', next: 'g4' }
        ]
      },
      g3: { who: 'baud', text: 'Splice our cable to their pigtails, colour to colour, under 0.07. Then their receiver goes on the strand our transmitter lights. You know which one.', next: 'g4' },
      g4: { who: 'baud', text: 'If they knock you down, you\'ll wake up here. I\'ll keep your charge topped up.' }
    }
  },
  'harold-call-7': {
    start: 'h0', radio: true,
    nodes: {
      h0: { who: 'baud-radio', text: 'Harold, it\'s up. Port Meridian to {nextcity}, and the level is exactly what {callsign} worked out.', next: 'h1' },
      h1: { who: 'baud-radio', text: 'There\'s a second carrier on the meter. The lit pair, the one I said to leave alone. It runs here too, into this exchange, and on. Someone has been using the dark city\'s fibre the whole time.', next: 'h2' },
      h2: { who: 'harold-radio', text: '{callsign}, this is Harold. Two cities on the same light again. The Society hasn\'t done that in a long time.', next: 'h3' },
      h3: {
        who: 'harold-radio', text: 'Power was the first thing. Links were the second. What runs over them is the third, and that second carrier is running something.',
        choices: [
          { t: 'Whose is it?', next: 'h4' },
          { t: 'Where does it go?', next: 'h4' }
        ]
      },
      h4: { who: 'harold-radio', text: 'Not on an open channel. Come home. We have work to do.' }
    }
  },
  // (v22.8) chapter 3, lesson 3.1
  'harold-call-8': {
    start: 'h0', radio: true,
    nodes: {
      h0: { who: 'harold-radio', text: '{callsign}, Harold. Closed channel. Baud is staying in {nextcity} to keep the far end lit.', next: 'h1' },
      h1: { who: 'harold-radio', text: 'A lit fibre is a road with nothing on it yet. Ours needs addresses before anything can talk over it, and that carrier on the other pair is already talking.', next: 'h2' },
      h2: { who: 'harold-radio', text: 'Shannon ran the city\'s network until the corporation took City Hall and walked everyone out. Shannon is one of us now. Meet at the exchange, {exchange}.' }
    }
  },
  'shannon-address': {
    start: 's0',
    nodes: {
      s0: { who: 'shannon', text: 'You\'re {callsign}. You fixed the power, then the glass. This part is the bit that runs on top: who is who on the wire.', next: 's1' },
      s1: { who: 'shannon', text: 'Every machine on a network has an address. Ours come from one block, 256 of them, written like 10.4.7.0/24. The /24 says the first 24 bits are the block. The last 8 are ours to hand out.', next: 's2' },
      s2: {
        who: 'shannon', text: 'We cut the block into subnets, one per site. A /25 is half of it, 128 addresses. A /26 is 64, a /27 is 32, down to a /30, which is 4.',
        choices: [
          { t: 'Why not give everyone 128?', next: 's3' },
          { t: 'How many can I use in each?', next: 's4' }
        ]
      },
      s3: { who: 'shannon', text: 'Because there are only 256, and the city\'s old range is still in the middle of ours. Its machines still answer. Put anything on top of it and both go deaf.', next: 's4' },
      s4: { who: 'shannon', text: 'Two in every subnet are taken: the first is the subnet\'s own name, the last is for shouting at everyone. A /26 holds 62 machines, not 64. And a subnet has to start on a multiple of its own size.', next: 's5' },
      s5: { who: 'shannon', text: 'Each site gets a gateway, its way out: the first address you can use. The link between the cities only has two ends, so it gets a /30.', next: 's6' },
      s6: { who: 'shannon', text: 'I\'ve put a terminal on the rack. Type, or pick from the list. When the plan is right, commit it. Then I want to listen to that other carrier.' }
    }
  },
  // (v22.13) lesson 3.2
  'shannon-route': {
    start: 's0',
    nodes: {
      s0: { who: 'shannon', text: 'Everything answers. Good work, {callsign}. Now the other pair. I\'ve copied its light onto a spare port, so we can read it and nobody loses a packet.', next: 's1' },
      s1: { who: 'shannon', text: 'It says the same small thing once a second, all day and all night. I can\'t read what\'s inside. But every packet says where it came from and where it\'s going, or it would never arrive.', next: 's2' },
      s2: {
        who: 'shannon', text: 'Routers don\'t know the whole way. Each has a table: this range of addresses, that next hop. The packet goes one hop, and the next router looks it up again.',
        choices: [
          { t: 'What if two routes match?', next: 's3' },
          { t: 'What if none do?', next: 's4' }
        ]
      },
      s3: { who: 'shannon', text: 'They often do, and the longest prefix wins, because it says more. A /16 knows the district. A /23 knows the street.', next: 's5' },
      s4: { who: 'shannon', text: 'Then there\'s the default, 0.0.0.0/0. No bits at all, so it holds everything. It means: I don\'t know, ask them. It only wins when nothing longer does.', next: 's6' },
      s5: { who: 'shannon', text: 'And 0.0.0.0/0, the default, holds everything and says nothing. It only wins when nothing else matches.', next: 's7' },
      s6: { who: 'shannon', text: 'And when several match, the longest prefix wins, because it says more. A /16 knows the district. A /23 knows the street.', next: 's7' },
      s7: { who: 'shannon', text: 'Don\'t trust the numbers by eye: 172.20.96.0/19 holds 172.20.113.7. Look at the bits. Only the first nineteen have to agree.', next: 's8' },
      s8: { who: 'shannon', text: 'The corporation never closed its routers\' console ports to this rack, so you can read their tables. Follow the source back, hop by hop. If a router sends you where you came from, you took the wrong route: step back.' }
    }
  },
  'shannon-call-switch': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'shannon-radio', text: 'I know that port, {callsign}. I wired it. On paper it\'s a warehouse, {switch}. Inside is the corporation\'s switching centre.', next: 's1' },
      s1: {
        who: 'shannon-radio', text: 'The other end is what bothers me. Past {nextcity} the last router has no route for it, only a default. And the default goes to a name: ANNEX.',
        choices: [
          { t: 'Where is that?', next: 's2' },
          { t: 'Whose is it?', next: 's2' }
        ]
      },
      s2: { who: 'shannon-radio', text: 'I ran that network for nine years and I never saw it. No address, no site, no one to ask. Someone added it after they walked us out.', next: 'h0' },
      h0: { who: 'harold-radio', text: 'Then we start at the end we can reach. That warehouse will be held, and not by clerks. I\'ve put it on your map. Look, and don\'t touch. We go in when we\'re ready.' }
    }
  },
  // (v22.16) lesson 3.3 and the chapter's end
  'shannon-service': {
    start: 's0',
    nodes: {
      s0: { who: 'shannon', text: 'Keep your voice down, {callsign}. Stay on this side of the barrier. Nine years of my work in there, and they\'ve put a fence round it.', next: 's1' },
      s1: {
        who: 'shannon', text: 'Three guards and a drone. And see the mast by the door? That\'s a watch camera. It can\'t touch you, but while it sees you it tells the others exactly where to aim.',
        choices: [
          { t: 'How do I deal with it?', next: 's2' },
          { t: 'And once I\'m inside?', next: 's3' }
        ]
      },
      s2: { who: 'shannon', text: 'Short it like anything else with a wire in it: the arc caster, or the Pulse if you\'re close. Or keep a container between you and the mast. You don\'t have to take it down to win.', next: 's3' },
      s3: { who: 'shannon', text: 'Inside there\'s a server, and in it a firewall: a list of rules. A packet comes in, and the list is read from the top. The first rule that fits decides, and nothing below it is read.', next: 's4' },
      s4: { who: 'shannon', text: 'A rule says where from, where to, and which port. An address gets you to the building. The port is which door: every service on a machine listens at its own.', next: 's5' },
      s5: {
        who: 'shannon', text: 'Add one rule. It lets the traffic for ANNEX\'s relay through, as now, and sends us a copy.',
        choices: [
          { t: 'Why not just cut it off?', next: 's6' },
          { t: 'What can go wrong?', next: 's7' }
        ]
      },
      s6: { who: 'shannon', text: 'Because then they\'d know. A line that goes quiet gets a visit. A line that\'s being read looks the same as ever.', next: 's7' },
      s7: { who: 'shannon', text: 'Too broad, and you copy everything: they\'ll see the load. Too narrow, and we get half. Too low in the list, and something above takes it first. Too high, and you may open a door they had shut.', next: 's8' },
      s8: { who: 'shannon', text: 'The gate\'s in the barrier on this side. If it goes wrong, I\'ll drag you back here. Go.' }
    }
  },
  'annex-call': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'shannon-radio', text: 'Closed channel. It\'s coming through, {callsign}, every second. I know what these are. They\'re meter readings. From the plant.', next: 's1' },
      s1: { who: 'shannon-radio', text: 'Output, six hundred and forty megawatts. That\'s flat out. All five of the city\'s feeders together get fifty-four.', next: 'h0' },
      h0: { who: 'harold-radio', text: 'I told you the first night it never went down. I\'ve been saying it for years, and people looked at me like I was grieving. Now I can show them.', next: 'h1' },
      h1: {
        who: 'harold-radio', text: 'And the rest?',
        choices: [
          { t: 'It goes to ANNEX.', next: 's2' },
          { t: 'Five hundred and eighty-six megawatts.', next: 's2' }
        ]
      },
      s2: { who: 'shannon-radio', text: 'All of it, to one line. You could light a dozen cities with that. Whatever ANNEX is, it eats more than everything we\'ve ever switched on, and it isn\'t on a single map.', next: 'h2' },
      h2: { who: 'harold-radio', text: 'Then a map won\'t find it. We\'ve followed the current, and we\'ve followed the light. There\'s one road left that goes there, and it\'s the one that copy is running on.', next: 's3' },
      s3: { who: 'shannon-radio', text: 'He means going in. Along the wire. I know how to build something that could do it. I don\'t know what it does to the person using it.', next: 'h3' },
      h3: { who: 'harold-radio', text: 'Nobody has to answer that tonight. You did well, {callsign}. Go and look at some lights.' }
    }
  },
  // (v22.18) chapter 4, lesson 4.1
  'hartley-deck': {
    start: 's0',
    nodes: {
      s0: { who: 'hartley', text: 'You\'re {callsign}. I\'m Hartley. Harold says you\'re the one who\'s going in. I told him he should have asked me first, so I could say no.', next: 's1' },
      s1: {
        who: 'hartley', text: 'This is the deck. Shannon built it. I told them which parts hurt.',
        choices: [
          { t: 'You\'ve been in there?', next: 's2' },
          { t: 'What does it do?', next: 's3' }
        ]
      },
      s2: { who: 'hartley', text: 'Once, for the corporation, before it was the corporation. Four minutes. I came up and handed in my badge. Don\'t ask me what I saw. I\'m still not sure it was there.', next: 's3' },
      s3: { who: 'hartley', text: 'It plugs into the carrier rack. Your body stays on the chair. The rest of you goes down to the strands themselves, under all the names and pages people see. We call it the Underlay. Going in is going under.', next: 's4' },
      s4: { who: 'hartley', text: 'You\'ll know some of it. Every site you gave an address to is a place down there. Amber is ours. Blue is the city\'s old range: six machines nobody ever switched off. Red is theirs.', next: 's5' },
      s5: { who: 'hartley', text: 'One of those six still talks to both sides. Knock on a machine\'s ports and listen. If it answers, the port is open. If it refuses, it\'s closed: nobody home. If you hear nothing at all, something is eating your knock. That\'s a filter.', next: 's6' },
      s6: {
        who: 'hartley', text: 'When one answers, you open the connection by hand. Three packets. You send a number. It answers with a number of its own, and yours plus one, to prove it heard you.',
        choices: [
          { t: 'And the third?', next: 's7' },
          { t: 'Why plus one?', next: 's8' }
        ]
      },
      s7: { who: 'hartley', text: 'You prove you heard it. Your next number, and its number plus one. Get that right and the line is yours. Get it wrong and it forgets you, loudly.', next: 's9' },
      s8: { who: 'hartley', text: 'Because it means "I have everything up to here, send me the next one." So the third packet is your next number, and its number plus one. Get it wrong and it forgets you, loudly.', next: 's9' },
      s9: { who: 'hartley', text: 'Watchers walk the blue. Keep out of their light: put a machine between you and them. If they get a full trace on you, you\'re thrown out. It\'s like being woken with a bucket. You lose nothing but your place.', next: 's10' },
      s10: { who: 'hartley', text: 'To come up, go back to where you came down. The rack\'s in the back room. I\'ll be on the line. I\'m not going any nearer than that.' }
    }
  },
  // the first time under: nothing moves while they talk
  'hartley-under': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'hartley-radio', text: 'Breathe. That\'s your idea of breathing, but do it anyway. You\'re standing in the exchange. Same place, other side.', next: 's1' },
      s1: { who: 'hartley-radio', text: 'The bundles are links. You can walk on them. The blue one goes to the city\'s old range. The column beside you is the way up.', next: 's2' },
      s2: { who: 'hartley-radio', text: 'A lit plate on a machine is a port that answers. Get close and look at who it talks to.' }
    }
  },
  'hartley-call-gate': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'hartley-radio', text: 'You\'re up. Count your fingers. Good. How long do you think you were down there?', next: 's1' },
      s1: {
        who: 'hartley-radio', text: 'It was no time at all. The clock on the rack hasn\'t moved. That\'s the part I never got used to.',
        choices: [
          { t: 'There\'s a gate at the red edge.', next: 's2' },
          { t: 'What\'s past the red?', next: 's2' }
        ]
      },
      s2: { who: 'hartley-radio', text: 'The gate. It wants a name and a password, and it only lets you be wrong so many times. I had a name once. They\'ll have burned it.', next: 's3' },
      s3: { who: 'hartley-radio', text: 'But that old machine you came through is from before all this. Machines like that keep copies of things, and nobody remembers to tell them to stop. Let me think about what it might still have.', next: 'h0' },
      h0: { who: 'harold-radio', text: 'I\'ve known Hartley eleven years and never heard them talk about it this long. You did that. Get some rest, {callsign}.' }
    }
  },
  // (v22.19) lesson 4.2
  'hartley-call-copy': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'hartley-radio', text: 'I have it. That machine you opened used to check people in at the door, before there was a gate. To do that it kept a copy of the login file. Nobody ever told it to stop.', next: 's1' },
      s1: {
        who: 'hartley-radio', text: 'Names, and passwords. The passwords are scrambled, and you can\'t turn a scramble back into the word. That\'s the point of it.',
        choices: [
          { t: 'Then what use is it?', next: 's2' },
          { t: 'Can we guess?', next: 's2' }
        ]
      },
      s2: { who: 'hartley-radio', text: 'You can go forwards. Take a word, scramble it, and see if the file has the same thing. On your own copy nobody hears you guess. At the gate they hear every one.', next: 's3' },
      s3: { who: 'hartley-radio', text: 'And the same word always comes out the same. So if two people picked the same one, you\'ll see it. Unless somebody put salt in: a few odd letters mixed in first, different for everyone. Then nothing matches anything.', next: 's4' },
      s4: { who: 'hartley-radio', text: 'They started salting after I left. Look for the ones from before. And mind which accounts are still open.' }
    }
  },
  'hartley-call-past': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'hartley-radio', text: 'It let you in. On a name somebody forgot, with a word somebody used twice. It\'s always something like that.', next: 's1' },
      s1: {
        who: 'hartley-radio', text: 'I got as far as that gate, once. From the inside. I was meant to go the other way, down the last route, and look at what they were building there.',
        choices: [
          { t: 'And you didn\'t?', next: 's2' },
          { t: 'ANNEX.', next: 's2' }
        ]
      },
      s2: { who: 'hartley-radio', text: 'It didn\'t have a name then. I stood there and I could hear it. It was already running. I handed in my badge the same day.', next: 's3' },
      s3: { who: 'shannon-radio', text: 'The login you have is nobody\'s in particular. It can open the door and read the notices. If we want ANNEX to tell us anything, you\'ll need to be somebody. Give us some time.' }
    }
  },
  // (v22.20) lesson 4.3
  'hartley-call-root': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'shannon-radio', text: 'I\'ve been looking at what your login can do past that gate. It can say its own name. That\'s about all.', next: 's1' },
      s1: {
        who: 'hartley-radio', text: 'That\'s how you\'re meant to build it. Give everyone just enough for their work and nothing more. Least privilege. Whoever has everything is called root, and nobody should need to be root for long.',
        choices: [
          { t: 'So we find root\'s password?', next: 's2' },
          { t: 'So we\'re stuck?', next: 's2' }
        ]
      },
      s2: { who: 'hartley-radio', text: 'No. We let the machine do it. It runs jobs by itself all night. Turn the fans, copy the files. Every job runs as somebody. And every job runs a file, and somebody\'s allowed to change that file.', next: 's3' },
      s3: { who: 'hartley-radio', text: 'If I can change the file and the job runs as you, then I\'m you, next time it runs. Do that three times and you can be anyone. People check who may read things. They forget to check that.', next: 's4' },
      s4: { who: 'shannon-radio', text: 'There\'s something at the end of that route, {callsign}. It isn\'t like the others. The others look. This one waits, and they look for it.', next: 's5' },
      s5: { who: 'hartley-radio', text: 'The warden. Put its eyes out before you go near it. I mean the watchers. You know what I mean.' }
    }
  },
  'hartley-call-found': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'shannon-radio', text: 'I have it. I have all of it. It writes a line every hour, and it has never missed one. It runs day and night.', next: 's1' },
      s1: { who: 'shannon-radio', text: 'The first line is from the evening of the surge. That\'s when they switched it on.', next: 's2' },
      s2: {
        who: 'harold-radio', text: 'Switched what on?',
        choices: [
          { t: 'It doesn\'t say.', next: 's3' },
          { t: 'It says it isn\'t finished.', next: 's3' }
        ]
      },
      s3: { who: 'shannon-radio', text: 'There\'s a field for what it\'s for. Somebody left it empty. And under that: state, not finished. Every hour since. Not finished.', next: 's4' },
      s4: { who: 'hartley-radio', text: 'It has a place. A real one. {annexkm} kilometres out, in {annexland}. No road goes there. I must have looked across those fields a hundred times and thought it was a farm.', next: 'h0' },
      h0: { who: 'harold-radio', text: 'Then it\'s a place, and a place has a door. Not tonight. Look at it from a long way off, {callsign}, if you have to look at it at all.', next: 'h1' },
      h1: { who: 'harold-radio', text: 'You went in where Hartley stopped, and you came back. That\'s the part I\'ll be writing down.' }
    }
  },
  // the first time you stand before its fence
  'hartley-call-there': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'hartley-radio', text: 'You\'re there, aren\'t you? I can hear it down your line. It\'s the same sound. It was coming out of the wire, and now it\'s coming out of the ground.', next: 's1' },
      s1: { who: 'hartley-radio', text: 'No sign on the fence. No cars. Nobody going home. Don\'t knock.' }
    }
  },
  // (v23.7) chapter 5, lesson 5.1
  'harold-call-pascal': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'harold-radio', text: 'I said not tonight. Well, it isn\'t that night any more. We\'ve talked it over, {callsign}, and somebody has to go and look at that place properly.', next: 's1' },
      s1: {
        who: 'harold-radio', text: 'Not you by yourself. There\'s an Electron called Pascal. Pumps and boilers, thirty years. They know more about machines that run themselves than all of us together.',
        choices: [
          { t: 'Where do I find them?', next: 's2' },
          { t: 'Do they know what it is?', next: 's3' }
        ]
      },
      s2: { who: 'harold-radio', text: 'They\'re there already. They took the van out over the fields and parked before the fence. They say you can\'t learn anything about a machine from a map.', next: 's4' },
      s3: { who: 'harold-radio', text: 'No. They parked the van before its fence two days ago, and all they\'ll tell me is that it\'s breathing wrong.', next: 's4' },
      s4: { who: 'harold-radio', text: 'It\'s {annexkm} kilometres {annexdir}. No road, so take something that doesn\'t mind a field. Or fly. After that Pascal will drive you.' }
    }
  },
  'pascal-hello': {
    start: 'n0',
    nodes: {
      n0: { who: 'pascal', text: 'Don\'t say anything yet. Listen. ...There. Up, and then down, and then up. Hear it?', next: 'n1' },
      n1: {
        who: 'pascal', text: 'It\'s been doing that for two days and it never settles. I\'m Pascal. You\'ll be {callsign}.',
        choices: [
          { t: 'How do we get in?', next: 'n2' },
          { t: 'What is it?', next: 'n1b' }
        ]
      },
      n1b: { who: 'pascal', text: 'I don\'t guess. I read gauges. The gauges are inside.', next: 'n2' },
      n2: { who: 'pascal', text: 'There\'s no handle and no lock on that door, because nobody opens it. It opens by itself, when it believes it\'s safe to. That\'s called an interlock. Your washing machine has one.', next: 'n3' },
      n3: { who: 'pascal', text: 'What it believes is a drawing. Rungs, like a ladder. Power comes in on the left and wants to get to the right, and everything on the way has to let it through. Two switches in a line: this AND that. Two side by side: this OR that. One with a stroke through it passes when the thing is off: NOT.', next: 'n4' },
      n4: {
        who: 'pascal', text: 'Six things in that yard feed it. Pumps, a valve, a key, a guard. Set them so the door\'s rung is whole and the alarm\'s isn\'t. The panel is round the back, by the stacks.',
        choices: [
          { t: 'And if a wire is cut?', next: 'n5' },
          { t: 'Couldn\'t we just bridge the switches?', next: 'n6' }
        ]
      },
      n5: { who: 'pascal', text: 'Then the rung goes dead and the door stays shut. That\'s on purpose. You build it so that anything broken looks like danger. It\'s when a broken thing looks fine that people get hurt.', next: 'n7' },
      n6: { who: 'pascal', text: 'There\'s a wire on that panel somebody has cut to length for just that. I\'ve pulled a man out from behind a guard that was bridged. He was in a hurry. You leave the guard alone, and you shut it.', next: 'n7' },
      n7: { who: 'pascal', text: 'I\'ll be in the van. When you want a lift to the city, or back out here, say so. It\'s slow and it\'s dry.' }
    }
  },
  'pascal-inside': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'pascal-radio', text: 'You\'re in. It shut nothing behind you? Good. Tell me what you see. Not what you think. What you see.', next: 's1' },
      s1: {
        who: 'pascal-radio', text: 'How many of them?',
        choices: [
          { t: 'Eight blocks of machines. All of them running.', next: 's2' },
          { t: 'No chairs. No desks. No light switch.', next: 's3' }
        ]
      },
      s2: { who: 'pascal-radio', text: 'Eight. I can feel eight of them in the ground out here. That\'s more than a town uses, going in at one end and coming out as heat. And nobody at any of them?', next: 's4' },
      s3: { who: 'pascal-radio', text: 'Nobody was ever meant to be in there, then. You don\'t build that by accident.', next: 's4' },
      s4: { who: 'pascal-radio', text: 'I can hear the pumps through you. That\'s where it comes from, the up and down. It\'s the cooling. Something in there keeps correcting it, and keeps getting it wrong.', next: 's5' },
      s5: { who: 'pascal-radio', text: 'Look round, touch nothing, and come out when you like. I want to think about that sound.' }
    }
  },
  // (v23.8) lesson 5.2
  'pascal-call-loop': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'pascal-radio', text: 'I\'ve got it. That sound. It\'s hunting.', next: 's1' },
      s1: {
        who: 'pascal-radio', text: 'You\'re under a shower and it\'s cold. You turn it up. Nothing comes, so you turn it up more. Then it all comes at once and you\'re scalded, and you turn it right down. Up and down, all morning.',
        choices: [
          { t: 'So it\'s reacting too hard?', next: 's2' },
          { t: 'So it\'s reacting too late?', next: 's2' }
        ]
      },
      s2: { who: 'pascal-radio', text: 'One or the other. Or both, they look alike. There\'s a box on that floor that reads a gauge, compares it with where it should be, and turns a valve. Then it does it again. Measure, compare, act. That\'s called feedback, and everything that runs by itself has it somewhere.', next: 's3' },
      s3: { who: 'pascal-radio', text: 'You know whose name the Society has? Watt put two iron balls on a spinning rod. Engine too fast, they fly out and close the steam. Too slow, they drop and open it. It had no brain at all, and it held an engine steady for fifty years.', next: 's4' },
      s4: {
        who: 'pascal-radio', text: 'Four things to set. Read a gauge that\'s near the trouble. Turn the valve the way that helps. Don\'t shove. And give it a little memory, or it\'ll stop near the mark and call that good enough.',
        choices: [
          { t: 'Why help it at all?', next: 's5' },
          { t: 'I\'m going in.', next: 's6' }
        ]
      },
      s5: { who: 'pascal-radio', text: 'Because one day we\'ll want to stop it, and you don\'t stop a thing that\'s swinging. You steady it first. Then you can put a hand on it.', next: 's6' },
      s6: { who: 'pascal-radio', text: 'Wait. There\'s something moving in there now. Not you. Small ones up high, and one on the ground, slow. If the slow one is what I think it is, it mends the others. Stop it first, or you\'ll be there all night.' }
    }
  },
  'pascal-call-steady': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'pascal-radio', text: '...Do you hear that?', next: 's1' },
      s1: {
        who: 'pascal-radio', text: 'No. That\'s right. You don\'t. Two days and two nights of it, and now it\'s one note. I could sleep.',
        choices: [
          { t: 'It was reading the wrong gauge.', next: 's2' },
          { t: 'It only needed a little memory.', next: 's2' }
        ]
      },
      s2: { who: 'pascal-radio', text: 'It could have had that right on the first day. Somebody only had to stand there and look. So nobody ever stood there.', next: 's3' },
      s3: { who: 'pascal-radio', text: 'Here\'s what bothers me. The cooling is a small loop. One gauge, one valve. The big ones in there are doing the same thing. Up and down, all together. I can feel it in the van\'s floor. So what are they reading? And what have they got their hand on?', next: 's4' },
      s4: { who: 'pascal-radio', text: 'Don\'t answer. Give me a night with some paper. And don\'t switch anything off, {callsign}. Not one thing. Not till I\'ve worked out what lets go when you do.' }
    }
  },
  // (v23.9) lesson 5.3
  'pascal-call-rundown': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'pascal-radio', text: 'I\'ve done the sums, {callsign}. Four sheets, both sides. We can let it down.', next: 's1' },
      s1: {
        who: 'pascal-radio', text: 'But you don\'t pull the plug. You\'re on a bicycle, pushing hard up a hill, and the chain comes off. What do your legs do?',
        choices: [
          { t: 'They spin.', next: 's2' },
          { t: 'I fall off.', next: 's2' }
        ]
      },
      s2: { who: 'pascal-radio', text: 'They race. That\'s a power plant when its load goes. There\'s no shelf to put power on. What\'s made has to be used, that same moment, or the machines speed up. Sixty turns a second, everywhere at once. That\'s the pulse of the whole grid.', next: 's3' },
      s3: { who: 'pascal-radio', text: 'Sixty and a half, and every plant lets go to save itself. Then it\'s dark from here to the sea, and we\'ve done that. So: one block at a time, and give the plant room to follow you down. After a big one, small ones.', next: 's4' },
      s4: {
        who: 'pascal-radio', text: 'Two more things. Some of those blocks cool others, so they stay till the hot ones are out. And the one at the end steers. You let the driver out last.',
        choices: [
          { t: 'And then it\'s over?', next: 's5' },
          { t: 'What\'s between me and it?', next: 's6' }
        ]
      },
      s5: { who: 'pascal-radio', text: 'Then it\'s quiet. I don\'t know about over.', next: 's6' },
      s6: { who: 'pascal-radio', text: 'It\'s called up what it has left. I can hear them from here, up among the racks. One of them doesn\'t move, so I\'d say that one watches. I\'ll have the kettle on. Go on.' }
    }
  },
  'annex-last-words': {
    start: 'e0', radio: true,
    nodes: {
      e0: { who: 'sys', text: 'The hum stops. It has been there since the night of the surge, and you only hear it now that it\'s gone. One page is still lit on the last machine.', next: 'e1' },
      e1: { who: 'sys', text: 'STATE: FINISHED. Then, a letter at a time, in the field that was always empty:', next: 'e2' },
      e2: { who: 'sys', text: 'PURPOSE: LEARN TO KEEP THEM LIT', next: 'e3' },
      e3: {
        who: 'pascal-radio', text: 'It\'s stopped. The stacks have stopped. The light on the roof\'s gone out, {callsign}, I can see stars over it. What does it say in there?',
        choices: [
          { t: '"Learn to keep them lit."', next: 'e4' },
          { t: 'It was trying to help.', next: 'e4' }
        ]
      },
      e4: { who: 'pascal-radio', text: 'Learn. So that\'s the surge. It wasn\'t an accident, and it wasn\'t an attack. It was practice. Somebody gave it 586 megawatts and the whole region to learn on, and that night it had its first go. It switched us off to see what would happen.', next: 'e5' },
      e5: { who: 'pascal-radio', text: 'And it\'s been hunting for a setting that holds ever since. A loop with nobody standing by it. I could almost be sorry for the thing. Who gives a machine a job like that and tells nobody?', next: 'e6' },
      e6: { who: 'sys', text: 'One more line comes up under the others. SIGNED FOR: E. GILBERT. The date is the day before the surge. Then the screen goes dark.', next: 'e7' },
      e7: {
        who: 'harold-radio', text: 'I\'m on the line too. I\'ve been listening. You did it, you two, you clever, stubborn... Read me that last bit again?',
        choices: [
          { t: 'Signed for by E. Gilbert.', next: 'e8' },
          { t: 'E. Gilbert. Do you know them?', next: 'e8' }
        ]
      },
      e8: { who: 'sys', text: '...', wait: 3, next: 'e9' },
      e9: { who: 'pascal-radio', text: 'Harold?', next: 'e10' },
      e10: { who: 'sys', text: 'The line clicks, and it\'s only you and Pascal on it.', next: 'e11' },
      e11: { who: 'pascal-radio', text: 'In all the years I\'ve known Harold, I\'ve never once heard Harold run out of things to say. Come out of there, {callsign}. Come and look at the stars.' }
    }
  },
  // (v24.10) chapter 6, lesson 6.1
  'candela-call': {
    start: 's0', radio: true,
    nodes: {
      s0: { who: 'candela-radio', text: 'This is Candela. We haven\'t met. I keep the city\'s records, and I don\'t care for telephones, so I\'ll be quick.', next: 's1' },
      s1: {
        who: 'candela-radio', text: 'Pascal read me a name and a date. Harold won\'t discuss it. Harold hasn\'t discussed anything with anybody since that night.',
        choices: [
          { t: 'Do you know who E. Gilbert is?', next: 's2' },
          { t: 'Is Harold all right?', next: 's3' }
        ]
      },
      s2: { who: 'candela-radio', text: 'No. I know where to look, which is better. Nobody called Gilbert was ever born here, paid here or buried here. I checked while the kettle boiled.', next: 's4' },
      s3: { who: 'candela-radio', text: 'He\'s at home with every light on. Farad walked past and saw him sitting there. Leave him be for now.', next: 's4' },
      s4: { who: 'candela-radio', text: 'An order that size is signed by hand, at City Hall, at one counter. The counter is behind a door, and the door keeps a log. So somebody walked through it. Meet me on the steps.' }
    }
  },
  'candela-query': {
    start: 'n0',
    nodes: {
      n0: { who: 'candela', text: '{callsign}. Good, you\'re prompt. Candela. It\'s the unit for light thrown in one direction. That\'s also how I work.', next: 'n1' },
      n1: { who: 'candela', text: 'I have two lists for you. The roll is everybody on the municipal lines: who they were, which depot, what became of them. The log is every badge that went through a door in this building that week.', next: 'n2' },
      n2: {
        who: 'candela', text: 'Neither will answer you alone. The roll has people and no doors. The log has doors and no people. So you join them, on the one thing they share. Mind which. Two columns can hold the same sort of number and have nothing to do with each other.',
        choices: [
          { t: 'Why the crew\'s roll?', next: 'n3' },
          { t: 'And when they\'re joined?', next: 'n4' }
        ]
      },
      n3: { who: 'candela', text: 'Because of the stamp beside the name. It\'s a depot stamp, off the crew\'s own bench. Nobody lends those.', next: 'n4' },
      n4: {
        who: 'candela', text: 'Then you filter. Each filter is a question, and it answers what you asked, not what you meant. Use what we know. Never add one only because it makes the list shorter.',
        choices: [
          { t: 'What if two people are left?', next: 'n5' },
          { t: 'What if it\'s nobody?', next: 'n6' }
        ]
      },
      n5: { who: 'candela', text: 'Then you don\'t know yet, and you say so. I\'ve seen a man lose his pension because somebody picked the likelier of two.', next: 'n7' },
      n6: { who: 'candela', text: 'Then one of the things you know isn\'t so. That\'s worth finding out too.', next: 'n7' },
      n7: { who: 'candela', text: 'My room is along the back, the one with the shelves. You\'ll find out who. You won\'t find out why. People mix those up all the time.' }
    }
  },
  'harold-gilbert': {
    start: 'h0',
    nodes: {
      h0: { who: 'harold', text: 'Candela rang. I didn\'t pick up. Then I thought, no, I\'ll go and stand there and hear it. So. Read it to me.', next: 'h1' },
      h1: {
        who: 'harold', text: 'Go on.',
        choices: [
          { t: 'T. Ashdown. Cut the same day you were.', next: 'h2' },
          { t: 'It doesn\'t say Gilbert anywhere.', next: 'h2' }
        ]
      },
      h2: { who: 'harold', text: 'No. That\'s what it says on the roll, and nobody ever called them that. What\'s a farad, {callsign}? What\'s an ohm? They\'re units. So is a gilbert.', next: 'h3' },
      h3: { who: 'harold', text: 'It isn\'t an initial, that E. It\'s a rank. Electron Gilbert. That\'s how we signed things, back when there were two of us and it was mostly a joke.', next: 'h4' },
      h4: {
        who: 'harold', text: 'The first one. I picked the name myself. The best hands on the lines, and the only person who ever told me I was wrong and stayed for supper.',
        choices: [
          { t: 'What happened?', next: 'h5' },
          { t: 'Is that why you hung up?', next: 'h5' }
        ]
      },
      h5: { who: 'harold', text: 'They cut the crew on a Friday. On the Monday, Gilbert had a desk at the corporation. I told everybody they\'d sold us, and I went on telling them. It was easy. Gilbert never once came round to argue.', next: 'h6' },
      h6: {
        who: 'harold', text: 'And now it\'s under that thing in the field. So I was right all along. I never wanted anything less in my life.',
        choices: [
          { t: 'Did you ever ask them?', next: 'h7' },
          { t: 'We know who signed. Not what they signed.', next: 'h8' }
        ]
      },
      h7: { who: 'harold', text: '...No. No, I never did.', next: 'h9' },
      h8: { who: 'harold', text: 'You\'ve been talking to Candela.', next: 'h9' },
      h9: { who: 'harold', text: 'The order itself is somewhere in the corporation\'s files. Candela wants to see the paper before anybody says another word about it. Me most of all. Give us a day, {callsign}.' }
    }
  },
  // (v24.11) lesson 6.2
  'candela-paper': {
    start: 'p0', radio: true,
    nodes: {
      p0: { who: 'candela-radio', text: 'Candela. I\'ve found the paper. The corporation keeps its orders in a records room of its own, at {tower}. I\'ve seen their index. It\'s a disgrace.', next: 'p1' },
      p1: { who: 'candela-radio', text: 'I also asked for a copy, politely. It came within the hour, already typed out, and it says what Harold thinks it says. That\'s what bothers me. Nobody sends me anything within the hour.', next: 'p2' },
      p2: {
        who: 'candela-radio', text: 'So I want the original. It\'s sealed, clause by clause, and seals don\'t do people favours.',
        choices: [
          { t: 'What\'s a seal?', next: 'p3' },
          { t: 'What if somebody changed it?', next: 'p4' }
        ]
      },
      p3: { who: 'candela-radio', text: 'A short number worked out from the words. The same words always give the same number. Change a comma and it\'s another number altogether. You can\'t get the words back from it, but you can tell if they\'re the ones.', next: 'p4' },
      p4: { who: 'candela-radio', text: 'And they\'re chained. Each seal is worked out from its clause and from the seal before it. So nobody can change one clause and leave the rest alone. Everything after it stops matching too.', next: 'p5' },
      p5: {
        who: 'candela-radio', text: 'Which means you start at the first one that\'s broken. The ones after it may have nothing wrong with them. People always start at the end, where the signature is, and put right things that were never wrong.',
        choices: [
          { t: 'And the signature?', next: 'p6' },
          { t: 'Who\'s in the building?', next: 'p7' }
        ]
      },
      p6: { who: 'candela-radio', text: 'It\'s on the last seal. And the last seal holds all six. A signature proves who, and it proves what. Everyone remembers the first half.', next: 'p7' },
      p7: { who: 'candela-radio', text: 'Two guards on the floor at night, and a camera by the door you want. They\'re only at work, {callsign}. Put them to sleep and leave them their hats.' }
    }
  },
  'order-read': {
    start: 'r0', radio: true,
    nodes: {
      r0: { who: 'candela-radio', text: 'I\'m here, and so is Harold. He asked to be. Read me the third clause, please.', next: 'r1' },
      r1: {
        who: 'candela-radio', text: 'As it was signed. Not as they sent it to me.',
        choices: [
          { t: 'It may draw 5.86 megawatts.', next: 'r2' },
          { t: 'Somebody moved the point two places.', next: 'r2' }
        ]
      },
      r2: { who: 'candela-radio', text: '5.86. Not 586. That isn\'t a region. That\'s one district, on a warm evening. And the fifth?', next: 'r3' },
      r3: {
        who: 'sys', text: 'You read it off the screen. The line under it, the one that was filed, says that nobody need be there.',
        choices: [
          { t: 'One person stands by it at all times.', next: 'r4' }
        ]
      },
      r4: { who: 'harold-radio', text: '...Say that again?', next: 'r5' },
      r5: { who: 'harold-radio', text: 'No, don\'t. I heard. That\'s ours, that is. You never left a thing running on the lines without somebody stood next to it. We used to toss a coin for who brought the chair.', next: 'r6' },
      r6: {
        who: 'candela-radio', text: 'The signature is good. It\'s good for this order. It was never worth anything on the other one. Is there a slip with the changes?',
        choices: [
          { t: 'Stamped LOAD MANAGEMENT. No name on it.', next: 'r7' }
        ]
      },
      r7: { who: 'candela-radio', text: 'That\'s a desk. There\'ll have been six people round it, and each will tell you it was one of the others. I\'ll write it down as it stands.', next: 'r7b' },
      r7b: { who: 'harold-radio', text: 'Load management. I said that to you the night we met. I thought it was only their word for it.', next: 'r8' },
      r8: {
        who: 'harold-radio', text: 'All those years. I told everybody. I told new people, when they joined. I told you.',
        choices: [
          { t: 'You didn\'t know.', next: 'r9' },
          { t: 'Where is Gilbert now?', next: 'r10' }
        ]
      },
      r9: { who: 'harold-radio', text: 'I didn\'t ask. It isn\'t the same thing, {callsign}.', next: 'r10' },
      r10: { who: 'harold-radio', text: 'I don\'t know where they went. Somewhere with nobody in it, if I know Gilbert at all. I\'d like to find out, Candela. If you\'ve a list for that.', next: 'r11' },
      r11: { who: 'candela-radio', text: 'I\'ve a list for everything, Harold.' }
    }
  },
  // (v24.12) lesson 6.3 and the end
  'candela-cabin': {
    start: 'c0', radio: true,
    nodes: {
      c0: { who: 'candela-radio', text: 'Candela. It was the water rates. People change their names and burn their letters, and they go on paying the water rates.', next: 'c1' },
      c1: { who: 'candela-radio', text: 'There\'s a cabin in {cabinland}, {cabinkm} kilometres {cabindir} of the city. Somebody has paid for it every quarter, in coins, by post. The slips are signed with one letter. I\'ve seen that G before. It\'s on the order.', next: 'c2' },
      c2: {
        who: 'candela-radio', text: 'There\'s no road. I\'ve marked it for you.',
        choices: [
          { t: 'Does Harold know?', next: 'c3' },
          { t: 'Does anybody else?', next: 'c4' }
        ]
      },
      c3: { who: 'candela-radio', text: 'I told him first. He said "good", and then he said it again, and then he asked me what the weather was doing out there. Let him get there in his own time.', next: 'c4' },
      c4: { who: 'candela-radio', text: 'Somebody took that order out of the archive last night, and the corporation counts its paper. If I could follow a G across a field, {callsign}, so can they. Don\'t be long.' }
    }
  },
  'gilbert-door': {
    start: 'g0',
    nodes: {
      g0: { who: 'gilbert', text: 'You\'re not the post. The post doesn\'t come this far, it leaves things on the wall. So you\'re an Electron. You\'ve got the shoulders for it already.', next: 'g1' },
      g1: {
        who: 'gilbert', text: 'I\'m Gilbert. I expect you\'ve heard.',
        choices: [
          { t: 'We read the order. The one you signed.', next: 'g2' },
          { t: 'Harold told us you sold them out.', next: 'g3' }
        ]
      },
      g3: { who: 'gilbert', text: 'He would. He was meant to. If he\'d known what I was doing he\'d have come and helped, and then there\'d have been two of us in it.', next: 'g2' },
      g2: { who: 'gilbert', text: 'Twenty-six years that crew knew how to keep this city lit, and none of it was written down. When they were cut, it was going to go out of the door with them. So I went in, and I built something that could learn it.', next: 'g4' },
      g4: { who: 'gilbert', text: 'That. By the door. It learned one district from our old notebooks, and I sat next to it, and when it was wrong I told it so. That was the whole idea, the sitting there.', next: 'g5' },
      g5: { who: 'gilbert', text: 'They copied it a hundred times over, and they gave the copy a region, and they left out the chair. I found out from the electricity bill.', next: 'g6' },
      g6: {
        who: 'gilbert', text: 'I took this one home. It\'s the only one that ever had anybody say no to it.',
        choices: [
          { t: 'ANNEX is dark now. It let us do it.', next: 'g7' },
          { t: 'There are lights on the field.', next: 'g8' }
        ]
      },
      g7: { who: 'gilbert', text: 'Did it. ...Well. It learned that from somebody, then.', next: 'g8' },
      g8: { who: 'gilbert', text: 'Those are vans. They\'ll want it back. It remembers what the paper said, you see, and they\'d rather nothing did.', next: 'g9' },
      g9: { who: 'gilbert', text: 'I\'m too old to run, and it hasn\'t any legs. Stand by it, {callsign}. That\'s all there ever was to the job. I\'ve a charged cell put by for when they come the second time. They always come a second time.' }
    }
  },
  'same-porch': {
    start: 's0',
    nodes: {
      s0: { who: 'harold', text: 'Gilbert.', next: 's1' },
      s1: { who: 'gilbert', text: 'Harold. You\'ve got old.', next: 's2' },
      s2: { who: 'harold', text: 'I walked across a field. It puts years on you.', next: 's3' },
      s3: { who: 'sys', text: 'Neither of them says anything for a while. The machine ticks over by the door.', next: 's4' },
      s4: { who: 'harold', text: 'I told everybody you sold us.', next: 's5' },
      s5: { who: 'gilbert', text: 'I know. I let you. It was a good story, and it kept you angry enough to go on.', next: 's6' },
      s6: { who: 'harold', text: 'I should have come round and asked.', next: 's7' },
      s7: {
        who: 'gilbert', text: 'I should have put the kettle on and told you. There. That\'s both of us.',
        choices: [
          { t: 'It learned. It was right about nights it had never seen.', next: 's8' },
          { t: 'What happens to the machine?', next: 's9' }
        ]
      },
      s8: { who: 'gilbert', text: 'From four nights, chosen by somebody who looked at them. They fed the other one everything there was, and nobody read any of it.', next: 's9' },
      s9: { who: 'harold', text: 'One street. That\'s what I say. Not a district. One street, and a chair next to it, and one of us in the chair. If it gets that right for a year, then we can talk about two.', next: 's10' },
      s10: { who: 'gilbert', text: 'That\'s what it said in the order.', next: 's11' },
      s11: { who: 'harold', text: 'Well, somebody ought to do what it says in the order.', next: 's12' },
      s12: { who: 'gilbert', text: 'It wants a word changing on the screen. LEARN TO KEEP THEM LIT. I wrote that, and I left half of it out, because I thought the other half went without saying.', next: 's13' },
      s13: {
        who: 'gilbert', text: 'Nothing goes without saying. Put AND ASK.',
        choices: [
          { t: 'Who has the first chair?', next: 's14' }
        ]
      },
      s14: { who: 'harold', text: 'Ohm. Ohm\'s been sitting there since this morning. I didn\'t like to say it was the wrong day.', next: 's15' },
      s15: { who: 'harold', text: 'Go and look at it, {callsign}. Go on. We\'ll be along. We\'ve a few years to get through first.' }
    }
  }
};

export const dialogueNode = (dialogue, node) => nodeOf(DIALOGUES, dialogue, node), nodeView = (dialogue, node, fill = null) => viewOf(DIALOGUES, dialogue, node, fill);   // (v23.3: the kit's)
