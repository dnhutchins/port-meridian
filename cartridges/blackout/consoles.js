// Port Meridian — the consoles' answers (v22.12, docs/PANELS-DESIGN.md): one row per panel, pure.
//
// near: where you must stand: 'relay' (the municipal relay), 'cabinet' (a lesson's own cabinet), 'rack' (the
// exchange's carrier rack) 'far-rack' (the next city's), 'server' (the switching centre's), 'records' (City Hall's) or 'under' (a machine in the Underlay). check(seed, answer, key) → { ok, why }: `why` is what a
// wrong answer is told. sim.js's consoleSolve does the rest: the place, the mission, the save, the toast and the reply.
// A row may name the mission it always belongs to (the relay's), and a right answer may carry a `trip` (sim.js's
// AFTER_TRIP says what follows). A new panel: a row here, a module in panels/, and its mission.
import { createRelayPuzzle, relayCircuitComplete } from './relay-puzzle.js';
import { continuityPuzzle, continuityCheck, loadPuzzle, loadCheck, inductionPuzzle, inductionCheck, shortPuzzle, shortCheck, splicePuzzle, spliceCheck, budgetPuzzle, budgetCheck, farSplicePuzzle, farSpliceCheck } from './lessons.js';
import { handshakePuzzle, handshakeCheck, keyPuzzle, keyCheck, rootPuzzle, rootCheck, HOST_ANNEX } from './underlay.js';
import { ladderPuzzle, ladderCheck, loopPuzzle, loopCheck, rundownPuzzle, rundownCheck, BLOCKS } from './control.js';
import { teachPuzzle, teachCheck, warmth, home, megawatts } from './teach.js';
import { queryPuzzle, queryCheck, sealPuzzle, sealCheck, CLAUSES } from './records.js';
import { addressPuzzle, addressCheck, routePuzzle, routeCheck, routeText, ipText, servicePuzzle, serviceCheck } from './systems.js';

const say = (ok, why) => ok ? { ok: true } : { ok: false, why };
const ADDR_NAME = { harold: 'HAROLD\'S PLACE', exchange: 'THE EXCHANGE', farcell: 'THE FAR CELL', link: 'THE LINK' };

export const CONSOLES = {
  relay: { near: 'relay', mission: 'dark-city',   // `key`: the relay's building
    check: (seed, a, key) => say(relayCircuitComplete(createRelayPuzzle(seed, key), a), 'SIGNAL OPEN · Every connector must mate cleanly from feed to output.') },
  continuity: { near: 'cabinet',   // [the open link]
    check: (seed, a) => say(continuityCheck(continuityPuzzle(seed), Array.isArray(a) ? a[0] : null), 'STILL OPEN · That link was whole. Test again.') },
  resistance: { near: 'cabinet',   // each load's breaker
    check: (seed, a) => say(loadCheck(loadPuzzle(seed, 'resistance'), a), 'OVERLOAD · A breaker is still over its rating.') },
  load: { near: 'cabinet',
    check: (seed, a) => say(loadCheck(loadPuzzle(seed, 'load'), a), 'OVERLOAD · A transformer is still over its rating, or a feeder is still on the export line.') },
  induction: { near: 'cabinet',   // [three taps, the core]
    check: (seed, a) => say(inductionCheck(inductionPuzzle(seed), a), 'WRONG VOLTAGE · A winding is on the wrong tap, or the core is open.') },
  short: { near: 'cabinet',   // [the point]; one that beats the civic breaker too is right, at a price
    check(seed, a) {
      const Z = shortPuzzle(seed), r = shortCheck(Z, a), amps = r && Math.round(Z.volts / Z.points[a[0]]);
      if (!r) return say(false, 'NO SUCH POINT.');
      if (r === 'none') return say(false, `NOTHING TRIPS · The bar glows red. ${amps} A is under the fence breaker's ${Z.fence} A. Short nearer the supply.`);
      return r === 'civic' ? { ok: true, trip: 'civic', why: `CIVIC BREAKER TRIPPED · ${amps} A beat the civic breaker's ${Z.civic} A. City Hall is dark and the guards are coming. Everything else holds still.` } : { ok: true };
    } },
  splice: { near: 'rack',   // for each near strand: its far strand's place, x, y
    check: (seed, a) => say(spliceCheck(splicePuzzle(seed), a), 'BAUD: "Not like that." Every strand to its own colour, every splice under 0.07 dB.') },
  budget: { near: 'rack',   // [optic, the strand on TX]
    check(seed, a) {
      const r = budgetCheck(budgetPuzzle(seed), a);
      return say(r === 'ok', { weak: 'TOO WEAK · What arrives is under the receiver\'s sensitivity plus Baud\'s 3 dB. Launch minus loss.', blind: 'BLINDED · What arrives is over the receiver\'s overload. A weaker optic.', polarity: 'WRONG STRAND · Your transmitter is shining into the far side\'s transmitter. Look up the tag\'s place in the far tube.' }[r] || 'NO SUCH OPTIC.');
    } },
  'far-splice': { near: 'far-rack',   // the splices, then the strand on RX
    check(seed, a) {
      const r = farSpliceCheck(farSplicePuzzle(seed), a);
      return say(r === true, r === 'polarity' ? 'NO LIGHT · The far receiver is on the strand that carries nothing. Your transmitter in Port Meridian lights the other one.' : 'SPLICE REJECTED · Every strand to its own colour, each under 0.07 dB.');
    } },
  address: { near: 'rack',   // [prefix, start, gateway] for each site; a wrong plan is explained, not solved
    check(seed, a) {
      const Z = addressPuzzle(seed), r = addressCheck(Z, a);
      if (!r) return say(false, 'COMMIT FAILED · The plan doesn\'t parse.');
      const n = ADDR_NAME[r.site], hosts = Z.hosts[r.site];
      return say(r.ok, {
        unset: `INCOMPLETE · ${n} has no subnet yet.`,
        link: 'THE LINK · Two ends, so a /30: four addresses, two of them usable.',
        align: `MISALIGNED · ${n}'s subnet must start on a multiple of its own size, inside the block.`,
        small: `TOO SMALL · ${n} needs ${hosts} hosts. Two addresses in every subnet aren't usable.`,
        reserved: `CITY RANGE · ${n} sits over the city's old range. Its machines still answer.`,
        overlap: `OVERLAP · ${n} and ${ADDR_NAME[r.with]} share addresses.`,
        gateway: `WRONG GATEWAY · ${n}'s gateway goes on its first usable address.`
      }[r.why]);
    } },
  route: { near: 'rack',   // the route picked at each hop
    check(seed, a) {
      const Z = routePuzzle(seed), r = routeCheck(Z, a);
      if (!r) return say(false, 'TRAIL INCOMPLETE · Four hops, one route at each.');
      if (r.ok) return say(true);
      const H = Z.hops[r.hop], t = routeText(H.routes[a[r.hop]]), v = ipText(Z[H.seek]);
      return say(false, r.why === 'miss' ? `NO MATCH · At ${H.name}, ${t} doesn't hold ${v}.` : `SHORTER MATCH · At ${H.name}, ${t} holds ${v}, but a longer prefix holds it too, and the longest wins.`);
    } },
  service: { near: 'server',   // (v22.16) [source, destination, port, place in the list]
    check(seed, a) {
      const r = serviceCheck(servicePuzzle(seed), a);
      if (!r) return say(false, 'NO RULE · Set a source, a destination and a port first.');
      return say(r.ok, {
        open: 'OPENED · Your rule stands above a deny and lets through a machine they had blocked. They would see that.',
        low: 'NEVER FIRES · An earlier rule already takes that traffic, and the first match decides.',
        miss: 'NO MATCH · Nothing on its way to ANNEX\'s relay fits that rule.',
        narrow: 'HALF OF IT · One collector is copied and the other isn\'t. Two machines are sending.',
        broad: 'TOO BROAD · Other traffic is copied too. They would see the load.'
      }[r.why]);
    } },
  interlock: { near: 'cabinet',   // (v23.7) the six things in ANNEX's yard, each 0 or 1
    check(seed, a) {
      const r = ladderCheck(ladderPuzzle(seed), a);
      if (!r) return say(false, 'NO SETTING · Six things, each on or off.');
      return say(r.ok, {
        jumper: 'ALARM · The jumper makes the guard look shut, and the ALARM rung reads the jumper itself. Whoever drew this had met people like us. Take it out and shut the guard.',
        alarm: 'ALARM · One of the lines beside the ALARM coil passes from end to end. Find it, and break one contact in it.',
        guard: 'NO DOOR · Nothing on the GUARDED rung passes. It wants the guard over the intake shut.',
        hot: 'NO DOOR · The COOLING rung is open. One line of it must pass from end to end: a pump, with the bypass the way that pump needs it.',
        key: 'NO DOOR · Cooled, guarded and no alarm. One contact is left on the DOOR rung.'
      }[r.why]);
    } },
  feedback: { near: 'hall',   // (v23.8) [gauge, way, how hard, memory]
    check(seed, a) {
      const r = loopCheck(loopPuzzle(seed), a);
      if (!r) return say(false, 'NO SETTING · Four rows, one choice in each.');
      return say(r.ok, {
        blind: 'IT CAN\'T SEE · That gauge hangs outdoors. Nothing the valve does ever reaches it, so it never learns.',
        away: 'THE WRONG WAY · The hotter it gets, the less water it lets in. Each correction makes the next one worse.',
        late: 'OLD NEWS · The pipe warms long after the machines do. It answers a heat that has gone by, and swings.',
        swing: 'IT SWINGS · It overdoes it, then overdoes the cure. It reacts too hard, or remembers too much.',
        weak: 'TOO LITTLE · It leans the right way, and the heat gets to the trip before it has done enough.',
        short: 'NEAR IT, NOT ON IT · It settles, and stays off the mark. How hard it reacts can\'t cure that alone: something has to add up what is left over.'
      }[r.why]);
    } },
  rundown: { near: 'heart',   // (v23.9) the blocks' numbers, in the order they go
    check(seed, a) {
      const r = rundownCheck(rundownPuzzle(seed), a);
      if (!r) return say(false, 'NO ORDER · Eight blocks, each of them once.');
      if (r.ok) return say(true);
      const b = BLOCKS[a[r.at]], n = r.at + 1;
      return say(false, r.why === 'blind' ? `NOBODY STEERING · H went at step ${n}, and the rest ran on without it. It goes last.`
        : r.why === 'hot' ? `TOO HOT · ${b} went at step ${n}, and it was cooling ${BLOCKS[r.block]}, which was still running.`
        : `TOO FAST · Letting ${b} go at step ${n} left the plant pushing at nothing. The frequency passed 60.5 and it tripped. Small ones give it time to catch up.`);
    } },
  query: { near: 'records',   // (v24.10) [the column joined on, day, door, depot, status], -1 where there is none
    check(seed, a) {
      const r = queryCheck(queryPuzzle(seed), a);
      if (!r) return say(false, 'NO QUERY · Join the two lists first.');
      return say(r.ok, {
        apart: 'TWO LISTS · The roll has people and no doors, the log has doors and no people. Join them first.',
        column: `WRONG COLUMN · The log writes down badges. A ${r.col} number can look just like one, and it gives you rows, and they mean nothing.`,
        none: 'NOBODY · No one fits all of that. One of your filters isn\'t something we know.',
        many: `${r.n} PEOPLE · All of them fit what you asked. What else do we know?`,
        other: 'ONE, AND THE WRONG ONE · They fit what you asked. Hold it against what we know: the day, the door, the stamp.'
      }[r.why]);
    } },
  seal: { near: 'archive',   // (v24.11) the draft chosen for each of the six clauses
    check(seed, a) {
      const r = sealCheck(sealPuzzle(seed), a);
      if (!r) return say(false, 'NO ORDER · Six clauses, one draft of each.');
      return say(r.ok, {
        filed: `AS THEY FILED IT · The seals stop holding at clause ${r.at + 1}. Somebody changed the words after it was signed.`,
        broken: `BROKEN AT ${r.at + 1} · ${r.at ? 'Everything above it holds. ' : ''}Look at ${CLAUSES[r.at]}, and at nothing below it yet: every later seal carries this one.`
      }[r.why]);
    } },
  teach: { near: 'cabinet',   // (v24.12) the four nights the small machine learns from, in the notebook's order
    check(seed, a) {
      const P = teachPuzzle(seed), r = teachCheck(P, a);
      if (!r) return say(false, 'NOT FULL · It has room for four nights.');
      const t = r.at, night = `${warmth(t.c)}° with ${home(t.h)}% at home`;
      return say(r.ok, {
        self: 'IT CAN\'T MAKE THEM AGREE · Those four don\'t follow one rule. Gauges lie sometimes. Which night doesn\'t belong?',
        else: `RIGHT ON ITS OWN FOUR, WRONG OUTSIDE THEM · At ${night} it said ${megawatts(r.said)} MW. The city drew ${megawatts(t.y)}. It had seen nothing like it, and it was just as sure.`
      }[r.why]);
    } },
  root: { near: 'under', at: () => HOST_ANNEX,   // (v22.20) [the three jobs to change, in order]
    check(seed, a) {
      const r = rootCheck(rootPuzzle(seed), a);
      if (!r) return say(false, 'NOTHING CHANGED · Three jobs, in order: climb JOB JOB JOB.');
      return say(r.ok, {
        may: `DENIED AT STEP ${r.step} · You are ${r.who} there, and ${r.who} may not change ${r.file}. Look at who may.`,
        low: `NOT THE TOP · All three worked, and you end up as ${r.who}. Work back from a job that runs as root.`
      }[r.why]);
    } },
  key: { near: 'under', at: seed => handshakePuzzle(seed).right,   // (v22.19) [login, word], at the machine the handshake opened
    check(seed, a) {
      const r = keyCheck(keyPuzzle(seed), a);
      if (!r) return say(false, 'NO LOGIN · A name and a word: login NAME WORD.');
      return say(r.ok, {
        word: 'REFUSED · That word doesn\'t scramble to what the file has for that name. Try words here first: nobody hears that.',
        closed: 'ACCOUNT CLOSED · The word is right, and nobody has used that name in years. Who else has the same scramble?'
      }[r.why]);
    } },
  handshake: { near: 'under', at: (seed, a) => Array.isArray(a) ? a[0] : null,   // (v22.18) [machine, port, sequence, acknowledgement]; the sim also asks that you stand at that machine
    check(seed, a) {
      const r = handshakeCheck(handshakePuzzle(seed), a);
      if (!r) return say(false, 'NO CONNECTION · Knock on a port that answers first.');
      return say(r.ok, {
        none: 'NO ANSWER · Something drops the knock before the machine hears it. That port is filtered.',
        rst: 'REFUSED · The machine answers, but nothing listens at that port. It is closed.',
        seq: 'DROPPED · Your knock used up your number. The next thing you send carries the one after it.',
        ack: 'DROPPED · You didn\'t say you heard it. Acknowledge the machine\'s own number: the one after it is what you expect next.',
        city: 'CONNECTED, AND NOWHERE TO GO · It only knows the city\'s old range. Find one that also talks to the corporation.'
      }[r.why]);
    } }
};
// what the carrier rack opens, by the current mission's console
export const rackLesson = id => !!CONSOLES[id] && CONSOLES[id].near === 'rack';
// said when you've walked away from it
export const lostText = id => CONSOLES[id]?.near === 'under' ? 'CONNECTION LOST · Stand at the machine you are talking to.' : `CONNECTION LOST · Return to the ${/rack/.test(CONSOLES[id]?.near || '') ? 'carrier rack' : CONSOLES[id]?.near === 'server' ? 'server' : CONSOLES[id]?.near === 'hall' ? 'controller' : CONSOLES[id]?.near === 'heart' ? 'last machine' : /^(records|archive)$/.test(CONSOLES[id]?.near) ? 'records room\'s terminal' : 'cabinet'}.`;
