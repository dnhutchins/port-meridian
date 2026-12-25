// Port Meridian — the Blackout campaign (v21.0): missions, what they grant, and what they change.
//
// A mission is data: where its objective is (`console` names a site the world provides), what the
// player is told, and what finishing it does to the grid and to what the player holds. The sim owns
// when a mission is done; this file owns what that means. The state is one small JSON object the
// server stores per world seed (and a solo game keeps in the browser).
import { createGrid, setFeeder, gridSummary, FEEDERS } from './grid.js';
import { savedState, finish, fillText } from '#kits/missions';

export const CAMPAIGN_ID = 'the-blackout';
export const CAMPAIGN_VERSION = 2;   // (v21.2 adds flags and the lease without a version bump: older saves load with them empty)
export const LEASE_DAYS = 3;          // the Society's borrowed power, in game days
export const CONSOLE_REACH = 24;   // how close to a console's spot you must stand to use it (interior units)

export const MISSIONS = {
  'dark-city': {
    title: 'DARK CITY',
    brief: 'Port Meridian has been dark since the surge. A municipal relay is hidden in a downtown office: find its network cabinet in the back rooms and bring the emergency circuit up.',
    hint: 'Enter the marked office and search the private rooms at the back.',
    console: 'relay',
    done: {
      feeders: { civic: 'emergency' },
      grant: { access: ['municipal-network'], equipment: ['commlink'], relationships: [] },
      toast: 'MUNICIPAL RELAY ONLINE · Emergency radio and the civic workshops are back. The rest of the city is still dark.'
    },
    next: 'meet-harold'
  },
  // Leaving the office: Harold runs up (the scene is in dialogue.js, played by the sim), the city is
  // lit on borrowed power, and he offers the training.
  'meet-harold': {
    title: 'SIGNAL IN THE DARK',
    brief: 'The cabinet is closed. Somewhere out there, someone noticed.',
    hint: 'Leave the office.',
    scene: 'harold-intro',
    done: {
      feeders: {},
      grant: { access: [], equipment: [], relationships: ['harold'] },
      toast: 'SOCIETY OF WATT · Harold wants to train you as an Electron.'
    },
    next: 'continuity'
  },
  // (v21.33) The lessons. Harold's scene ends with an address; at each one an Electron waits by the door and
  // sets the job (`meet`: who, from lessons.js lessonSites). Between the two, Harold calls on the commlink (`call`).
  'continuity': {
    title: 'LESSON 1 · CONTINUITY',
    brief: 'Harold gave you an address: {farad}. An Electron called Farad is waiting there with your first lesson.',
    hint: 'Go to {farad} and talk to Farad at the door.',
    scene: 'farad-intro', meet: 'farad',
    done: { grant: { relationships: ['farad'] }, toast: 'LESSON 1 · Farad has sent you to the substation fence.' },
    next: 'continuity-trace'
  },
  'continuity-trace': {
    title: 'LESSON 1 · CONTINUITY',
    brief: 'The residential feeder leaves the substation underground. Follow its cable markers from the fence to the street cabinet, find the open link with the tester and close it.',
    hint: 'Go to the substation fence, then follow the orange cable markers. The commlink\'s meter rises while you are over the cable.',
    console: 'continuity',
    done: {
      feeders: { residential: 'live' }, lock: ['residential'],
      grant: { equipment: ['tester'] },
      toast: 'RESIDENTIAL FEEDER LOCKED IN · The houses keep their lights when the lease runs out.'
    },
    next: 'resistance-call'
  },
  'resistance-call': {
    title: 'LESSON 2 · RESISTANCE',
    brief: 'Harold will call on the commlink.',
    hint: 'Wait for Harold\'s call.',
    scene: 'harold-call', call: 25,
    done: { toast: 'LESSON 2 · Harold has given you a second address.' },
    next: 'resistance'
  },
  'resistance': {
    title: 'LESSON 2 · RESISTANCE',
    brief: 'The second address is {ohm}. An Electron called Ohm keeps the commercial street running there.',
    hint: 'Go to {ohm} and talk to Ohm at the door.',
    scene: 'ohm-intro', meet: 'ohm',
    done: { grant: { relationships: ['ohm'] }, toast: 'LESSON 2 · Ohm has shown you the commercial cabinet.' },
    next: 'resistance-load'
  },
  'resistance-load': {
    title: 'LESSON 2 · RESISTANCE',
    brief: 'The borrowed current is cooking the commercial line. At the street cabinet, share the shops\' loads between the breakers so none of them goes over its rating.',
    hint: 'Open the commercial cabinet outside Ohm\'s shop.',
    console: 'resistance',
    done: {
      feeders: { commerce: 'live' }, lock: ['commerce'], flags: ['rank-static'],
      toast: 'COMMERCIAL FEEDER LOCKED IN · The shops and the fuel pumps keep their power. Harold names you an Electron: rank STATIC.'
    },
    next: 'lessons-done'
  },
  // (v22.0) Lesson 3, Load: Harold calls with a third address; Henry arms you (`kit`); the regional substation is a
  // fight (`fight`), then its control hut's panel (`console`)
  'lessons-done': {
    title: 'LESSON 3 · LOAD',
    brief: 'Two feeders are yours for good. The rest of the city still runs on borrowed time. Harold will call.',
    hint: 'Wait for Harold\'s call.',
    scene: 'harold-call-3', call: 25,
    done: { toast: 'LESSON 3 · Harold has given you a third address.' },
    next: 'load'
  },
  'load': {
    title: 'LESSON 3 · LOAD',
    brief: 'The third address is {henry}. Henry runs the Society\'s raids.',
    hint: 'Go to {henry} and talk to Henry at the door.',
    scene: 'henry-intro', meet: 'henry',
    done: { grant: { relationships: ['henry'] }, kit: { tools: ['arc', 'baton'], charge: 100 }, toast: 'LESSON 3 · Henry has given you an arc caster and an insulated baton.' },
    next: 'load-raid'
  },
  'load-raid': {
    title: 'LESSON 3 · LOAD',
    brief: 'The regional substation on the edge of town feeds the corporation first. Get past its two guards and two drones, then move the city\'s feeders off the export line at the control hut.',
    hint: 'Go to the regional substation. At the gate, E breaches the fence and you move first.',
    fight: 'raid', console: 'load',
    done: {
      feeders: { transit: 'live' }, lock: ['transit'], flags: ['rank-spark'], kit: { tools: ['pulse'] },
      toast: 'TRANSIT FEEDER LOCKED IN · The trains keep running when the lease runs out. Henry names you rank SPARK and gives you the Pulse.'
    },
    next: 'load-done'
  },
  // (v22.2) Lesson 4, Induction: Harold calls; Farad meets you at the town's plant (`meetAt`); the plant is a fight,
  // then its transformer bay's panel
  'load-done': {
    title: 'LESSON 4 · INDUCTION',
    brief: 'Three feeders are yours for good. Harold will be in touch.',
    hint: 'Wait for Harold\'s call.',
    scene: 'harold-call-4', call: 25,
    done: { toast: 'LESSON 4 · Harold is sending you to the plant.' },
    next: 'induction'
  },
  'induction': {
    title: 'LESSON 4 · INDUCTION',
    brief: 'Farad is waiting at the plant gate, {plant}.',
    hint: 'Go to the plant gate at {plant} and talk to Farad.',
    scene: 'farad-induction', meet: 'farad', meetAt: 'plant',
    done: { toast: 'LESSON 4 · Two guards, a drone and a jammer hold the plant. Keep out of the jammer\'s field or the arc caster won\'t fire.' },
    next: 'induction-raid'
  },
  'induction-raid': {
    title: 'LESSON 4 · INDUCTION',
    brief: 'The plant\'s failing transformer is pulling the works onto borrowed current. Get past the guards, the drone and the jammer, then set the transformer\'s taps without touching the live side.',
    hint: 'Go to the plant. At the gate, E breaches the fence and you move first.',
    fight: 'plant', console: 'induction',
    done: {
      feeders: { industrial: 'live' }, lock: ['industrial'], flags: ['rank-current'], kit: { tools: ['coil'] },
      toast: 'INDUSTRIAL FEEDER LOCKED IN · The works keep their power when the lease runs out. Farad names you rank CURRENT and gives you the induction coil.'
    },
    next: 'induction-done'
  },
  // (v22.3) Lesson 5, Short circuit: Harold calls; Joule meets you at City Hall's plaza; the short at the fence's
  // cabinet (outside the fence), then the fight in the plaza, then the Society on City Hall's steps and your callsign
  'induction-done': {
    title: 'LESSON 5 · SHORT CIRCUIT',
    brief: 'Four feeders are yours for good. One is left. Harold will be in touch.',
    hint: 'Wait for Harold\'s call.',
    scene: 'harold-call-5', call: 25,
    done: { toast: 'LESSON 5 · Harold is sending you to City Hall.' },
    next: 'short'
  },
  'short': {
    title: 'LESSON 5 · SHORT CIRCUIT',
    brief: 'Joule is waiting outside City Hall\'s plaza, {civic}.',
    hint: 'Go to City Hall\'s plaza at {civic} and talk to Joule by the fence.',
    scene: 'joule-short', meet: 'joule', meetAt: 'civic',
    done: { toast: 'LESSON 5 · The fence\'s cabinet is outside the fence by the front. Short it in the right place.' },
    next: 'short-fence'
  },
  'short-fence': {
    title: 'LESSON 5 · SHORT CIRCUIT',
    brief: 'The operator\'s fence round City Hall\'s plaza is live off the civic feeder. Put a short across its run where it trips the fence\'s breaker and not the civic one.',
    hint: 'Open the fence\'s cabinet outside the plaza\'s front.',
    console: 'short',
    done: { toast: 'THE FENCE IS DOWN · The floodlights die and the plaza goes dark. City Hall stays lit. At the gate, E breaches and you move first.' },
    next: 'short-raid'
  },
  'short-raid': {
    title: 'LESSON 5 · SHORT CIRCUIT',
    brief: 'Three guards, two drones and a jammer hold City Hall\'s plaza. Clear it.',
    hint: 'Go to the plaza\'s gate. E breaches and you move first.',
    fight: 'civic',
    done: {
      feeders: { civic: 'live' }, lock: ['civic'], flags: ['rank-arc'], endLease: true,
      toast: 'CIVIC FEEDER LOCKED IN · City Hall\'s lights come back. All five feeders are the city\'s now, and the lease doesn\'t matter any more. The Society is waiting on City Hall\'s steps.'
    },
    next: 'ceremony'
  },
  'ceremony': {
    title: 'LESSON 5 · SHORT CIRCUIT',
    brief: 'Harold and the Electrons are waiting on City Hall\'s steps.',
    hint: 'Go up to Harold on City Hall\'s steps.',
    scene: 'ceremony', meet: 'harold', meetAt: 'steps', crowd: ['farad', 'ohm', 'henry', 'joule'],
    done: { toast: 'ELECTRON {callsign} · Rank ARC. All five feeders are the city\'s.' },
    next: 'short-done'
  },
  // (v22.5) chapter 1 ends here; Harold's call opens chapter 2
  'short-done': {
    title: 'ELECTRON · ARC',
    brief: 'The city\'s grid is the city\'s again. The Society has more for an ARC. Harold will be in touch.',
    hint: 'Wait for Harold\'s call.',
    scene: 'harold-call-6', call: 40,
    done: { toast: 'CHAPTER 2 · DATA & COMMUNICATIONS · Harold is sending you to the telephone exchange.' },
    next: 'exchange'
  },
  // (v22.5) Chapter 2, lesson 2.1, Splice: Baud meets you at the telephone exchange; the near end of the cut fiber is
  // spliced at the carrier rack in its back room
  'exchange': {
    chapter: 2, title: 'LESSON 2.1 · SPLICE',
    brief: 'Baud is waiting outside the telephone exchange, {exchange}.',
    hint: 'Go to the telephone exchange at {exchange} and talk to Baud.',
    scene: 'baud-splice', meet: 'baud', meetAt: 'exchange',
    done: { toast: 'LESSON 2.1 · The carrier rack is in the exchange\'s back room. Splice six strands, each to its own colour, under 0.07 dB a splice.' },
    next: 'splice'
  },
  'splice': {
    chapter: 2, title: 'LESSON 2.1 · SPLICE',
    brief: 'The fiber to the next city was cut where it leaves the exchange. Splice the near end at the carrier rack: each strand to the strand of its own colour, every splice under 0.07 dB.',
    hint: 'Go into the telephone exchange at {exchange} and find the carrier rack in the back room.',
    console: 'splice',
    done: { flags: ['near-spliced'], toast: 'NEAR END SPLICED · Six strands, every one under Baud\'s limit. Next, the light has to reach the next city.' },
    next: 'splice-done'
  },
  // (v22.6) lesson 2.2, Budget: Baud calls; back at the rack, the optic for the cable's length and the polarity
  'splice-done': {
    chapter: 2, title: 'LESSON 2.2 · BUDGET',
    brief: 'The near end is spliced. Baud is working out what it takes to send light all the way to the next city.',
    hint: 'Baud will call.',
    scene: 'baud-call-budget', call: 30,
    done: { toast: 'LESSON 2.2 · Back to the carrier rack. Pick the optic for the cable\'s length, patch TX and RX, and send light.' },
    next: 'budget'
  },
  'budget': {
    chapter: 2, title: 'LESSON 2.2 · BUDGET',
    brief: 'The cable to {nextcity} is {cablekm} km. Work out its loss, pick the optic that lands inside the far receiver\'s window with Baud\'s 3 dB margin, and put TX on the strand the far tag names.',
    hint: 'Go back to the carrier rack in the telephone exchange at {exchange}.',
    console: 'budget',
    done: { flags: ['light-sent'], toast: 'LIGHT SENT · It leaves Port Meridian at the right strength on the right strand, and nothing comes back. The far end is still cut.' },
    next: 'budget-done'
  },
  // (v22.7) lesson 2.3, Far end: Baud calls; drive to the next city; the operator's closed street; the far rack
  'budget-done': {
    chapter: 2, title: 'LESSON 2.3 · FAR END',
    brief: 'The light leaves Port Meridian and nothing answers. The far end is in {nextcity}, and the operator holds its exchange. Baud is getting ready.',
    hint: 'Baud will call.',
    scene: 'baud-call-far', call: 30,
    done: { toast: 'LESSON 2.3 · Drive to the next city. Baud is waiting where the road comes into town.' },
    next: 'far-road'
  },
  'far-road': {
    chapter: 2, title: 'LESSON 2.3 · FAR END',
    brief: 'The cable runs {cablekm} km along the roads to {nextcity}. Drive there. Baud is waiting on the verge where the road comes into town.',
    hint: 'Follow the marker to the edge of {nextcity}.',
    meet: 'baud', meetAt: 'fargate', scene: 'baud-far',
    done: { toast: 'THE CLOSED STREET · Through the gate in the barrier on this side, on foot.' },
    next: 'far-fight'
  },
  'far-fight': {
    chapter: 2, title: 'LESSON 2.3 · FAR END',
    brief: 'The operator has closed the street in front of the exchange: barriers, vans, four guards, a drone and a jammer. Get through the gate in the barriers and clear the street.',
    hint: 'The exchange is at {farexchange}. On foot, through the gate.',
    fight: 'farx',
    done: { toast: 'THE STREET IS QUIET · The crew is down. The exchange\'s door is open; the carrier rack is in the back room.' },
    next: 'far-splice'
  },
  'far-splice': {
    chapter: 2, title: 'LESSON 2.3 · FAR END',
    brief: 'Splice the cable from Port Meridian to the far pigtails, every strand to its own colour under 0.07 dB. Then put the far receiver on the strand your transmitter lights, and bring the link up.',
    hint: 'The carrier rack in the exchange at {farexchange}.',
    console: 'far-splice',
    done: { flags: ['link-up'], toast: 'LINK UP · Light from Port Meridian, at exactly the level you worked out. And a second carrier, on the pair that isn\'t yours.' },
    next: 'link-up'
  },
  'link-up': {
    chapter: 2, title: 'LESSON 2.3 · FAR END',
    brief: 'The link between Port Meridian and {nextcity} is up. Harold will want to hear.',
    hint: 'Step outside. Harold will call.',
    scene: 'harold-call-7', call: 6,
    done: { toast: 'CHAPTER 2 COMPLETE · Two cities back on the same light. Something else was on it first.' },
    next: 'link-done'
  },
  // (v22.8) Chapter 3, lesson 3.1, Address: Harold calls you home and names Shannon; Shannon meets you at the exchange;
  // the Society's network is addressed at the rack's terminal
  'link-done': {
    chapter: 3, title: 'LESSON 3.1 · ADDRESS',
    brief: 'Power and links are back between two cities. Next: what runs over them, and whose the second carrier is. Harold will call.',
    hint: 'Head back to Port Meridian. Harold will call.',
    scene: 'harold-call-8', call: 40,
    done: { toast: 'LESSON 3.1 · Shannon is waiting outside the telephone exchange.' },
    next: 'shannon'
  },
  'shannon': {
    chapter: 3, title: 'LESSON 3.1 · ADDRESS',
    brief: 'Shannon, who ran the city\'s network until the corporation came, is waiting outside the telephone exchange, {exchange}.',
    hint: 'Go to the telephone exchange at {exchange} and talk to Shannon.',
    scene: 'shannon-address', meet: 'shannon', meetAt: 'exchange',
    done: { toast: 'LESSON 3.1 · The rack has a terminal now. Give every site a subnet that holds it and a gateway, clear of the city\'s old range.' },
    next: 'address'
  },
  'address': {
    chapter: 3, title: 'LESSON 3.1 · ADDRESS',
    brief: 'The link is lit, but nothing on it can talk. At the rack\'s terminal, carve the Society\'s block into four subnets: Harold\'s place, the exchange, the cell in {nextcity}, and the link. Each must hold its hosts, start on its own size, stay off the city\'s old range, and have its gateway on its first address.',
    hint: 'Go back to the carrier rack in the telephone exchange at {exchange} and use the terminal.',
    console: 'address',
    done: { flags: ['addressed'], toast: 'NETWORK UP · Harold\'s place, the exchange and the far cell answer each other. And the second carrier keeps talking on the pair beside yours.' },
    next: 'address-done'
  },
  // (v22.13) Lesson 3.2, Route: Shannon, still at the exchange, has the second carrier on a spare port; a packet followed
  // back through the corporation's routers to its switching centre, and on to a hop nobody can place
  'address-done': {
    chapter: 3, title: 'LESSON 3.2 · ROUTE',
    brief: 'The Society\'s network is up. Shannon is still outside the telephone exchange, {exchange}, and wants a look at what the second carrier is saying.',
    hint: 'Talk to Shannon outside the telephone exchange at {exchange}.',
    scene: 'shannon-route', meet: 'shannon', meetAt: 'exchange',
    done: { toast: 'LESSON 3.2 · One packet is waiting at the rack\'s terminal. Follow it back: at each router, the longest prefix that holds the address wins.' },
    next: 'route'
  },
  'route': {
    chapter: 3, title: 'LESSON 3.2 · ROUTE',
    brief: 'Shannon has copied one of the second carrier\'s packets. At the rack\'s terminal, follow its source back through three of the corporation\'s routers, then its destination on from {nextcity}. Of the routes that hold the address, the longest prefix wins.',
    hint: 'Go back to the carrier rack in the telephone exchange at {exchange} and use the terminal.',
    console: 'route',
    done: { flags: ['carrier-traced'], toast: 'TRACED · It starts on a port in Port Meridian, and it ends at a name with no address: ANNEX.' },
    next: 'traced'
  },
  'traced': {
    chapter: 3, title: 'LESSON 3.2 · ROUTE',
    brief: 'The second carrier starts in Port Meridian. Shannon is matching the port to a building.',
    hint: 'Step outside. Shannon will call.',
    scene: 'shannon-call-switch', call: 6,
    done: { toast: 'THE SWITCHING CENTRE · {switch}. It is on your map.' },
    next: 'route-done'
  },
  // (v22.16) lesson 3.3, Service, and the chapter's end: Shannon down the street from the switching centre; its forecourt
  // is the fight; one firewall rule at the server copies the traffic to ANNEX; what it says comes over the commlink
  'route-done': {
    chapter: 3, title: 'LESSON 3.3 · SERVICE',
    brief: 'The second carrier comes out of a warehouse at {switch}: the corporation\'s switching centre. The operator has closed the street in front of it. Shannon is watching from outside the barrier.',
    hint: 'Meet Shannon down the street from the switching centre, {switch}.',
    scene: 'shannon-service', meet: 'shannon', meetAt: 'switchmeet',
    done: { toast: 'THE FORECOURT · Through the gate in the barrier. While the camera on the mast sees you, everyone shoots straighter.' },
    next: 'switch-yard'
  },
  'switch-yard': {
    chapter: 3, title: 'LESSON 3.3 · SERVICE',
    brief: 'Three guards, a drone and a watch camera hold the forecourt. The camera can\'t hurt you, but while it sees you the others hardly miss. Short it, or stay behind the containers.',
    hint: 'The switching centre is at {switch}. On foot, through the gate.',
    fight: 'switchyard',
    done: { toast: 'THE FORECOURT IS QUIET · The warehouse door is open. The server room is in the back corner.' },
    next: 'service'
  },
  'service': {
    chapter: 3, title: 'LESSON 3.3 · SERVICE',
    brief: 'At the server, add one rule to the firewall: copy what the two collectors send to ANNEX\'s relay, and nothing else. The list is read from the top and the first match decides.',
    hint: 'The console in the server room of the switching centre, {switch}.',
    console: 'service',
    done: { flags: ['tapped'], toast: 'COPYING · Every reading now goes to ANNEX and to the Society. Nothing on their side has changed.' },
    next: 'service-done'
  },
  'service-done': {
    chapter: 3, title: 'LESSON 3.3 · SERVICE',
    brief: 'The copy is running: the plant\'s own readings. Shannon and Harold have them too.',
    hint: 'Step outside. Shannon will call.',
    scene: 'annex-call', call: 6,
    done: { toast: 'CHAPTER 3 COMPLETE · The plant never stopped. Almost all of it goes to ANNEX.' },
    next: 'tapped'
  },
  // (v22.18) chapter 4 and lesson 4.1, Handshake: Hartley at the exchange with the deck; under at the carrier rack, across
  // the city's old range; one connection opened by hand at the machine that is a way through; the call about the gate
  'tapped': {
    chapter: 4, title: 'LESSON 4.1 · HANDSHAKE',
    brief: 'ANNEX has no address and no place on any map. The only way there is along the wire, and Shannon has built something to go in with. Hartley, who went in once and stopped, is waiting outside the telephone exchange, {exchange}.',
    hint: 'Go to the telephone exchange at {exchange} and talk to Hartley.',
    scene: 'hartley-deck', meet: 'hartley', meetAt: 'exchange',
    done: { grant: { equipment: ['deck'], relationships: ['hartley'] }, toast: 'THE DECK · Plug it in at the carrier rack in the exchange. They call it going under.' },
    next: 'under'
  },
  'under': {
    chapter: 4, title: 'LESSON 4.1 · HANDSHAKE',
    brief: 'Go under at the carrier rack and cross to the city\'s old range. One of its six machines still talks to the corporation and still answers. Find it, and open a connection by hand: send your number, take theirs, answer with the next of each. Stay out of the watchers\' light.',
    hint: 'The carrier rack in the telephone exchange at {exchange}: plug in the deck.',
    console: 'handshake',
    done: { flags: ['handshaken'], toast: 'CONNECTED · The bundle to the corporation\'s edge is lit. Look if you like, then come up: Hartley will call.' },
    next: 'handshake-done'
  },
  'handshake-done': {
    chapter: 4, title: 'LESSON 4.1 · HANDSHAKE',
    brief: 'There is a way onto the corporation\'s side now, and a gate at the end of it. Hartley knows that gate.',
    hint: 'Come up from the rack and step outside. Hartley will call.',
    scene: 'hartley-call-gate', call: 6,
    done: { toast: 'THE GATE · It wants a name and a password. Hartley is looking for one.' },
    next: 'key'
  },
  // (v22.19) lesson 4.2, Key: a call about the old login file; the file, at the machine the handshake opened; the watchers
  // and the filter at the gate; the call about what is past it
  'key': {
    chapter: 4, title: 'LESSON 4.2 · KEY',
    brief: 'The gate at the corporation\'s edge wants a login. Hartley thinks the old machine you came through may still have a list of them.',
    hint: 'Hartley will call.',
    scene: 'hartley-call-copy', call: 12,
    done: { toast: 'THE OLD FILE · Go under. The machine you connected to has a copy of the login file.' },
    next: 'crack'
  },
  'crack': {
    chapter: 4, title: 'LESSON 4.2 · KEY',
    brief: 'The old machine kept a copy of the login file. The passwords in it are scrambled and can\'t be turned back, but the same word always scrambles the same way. Find two that are alike, find their word, and choose the login that still works.',
    hint: 'Go under at the carrier rack (the exchange, {exchange}), to the machine you connected to in the old range.',
    console: 'key',
    done: { flags: ['keyed'], toast: 'A LOGIN THAT WORKS · Take it to the gate at the corporation\'s edge. It is guarded now.' },
    next: 'gate-fight'
  },
  'gate-fight': {
    chapter: 4, title: 'LESSON 4.2 · KEY',
    brief: 'You hold a login the gate will take. Two watchers and a filter stand before it. Your deck\'s programs work as your tools do: SPIKE from a distance, CUT close by, FLOOD all round you, and a DECOY that costs whoever steps on it a turn.',
    hint: 'Go under at the carrier rack (the exchange, {exchange}), and cross the red bundle to the gate.',
    fight: 'edge',
    done: { flags: ['gate-open'], toast: 'THE GATE IS OPEN · It took the name without a word. Past it the last route goes on into the dark. Come up: Hartley will call.' },
    next: 'gate-open'
  },
  'gate-open': {
    chapter: 4, title: 'LESSON 4.2 · KEY',
    brief: 'The gate is open. What is past it has no name on any list but one.',
    hint: 'Come up from the rack and step outside. Hartley will call.',
    scene: 'hartley-call-past', call: 6,
    done: { toast: 'PAST THE GATE · ANNEX is at the end of the last route.' },
    next: 'root'
  },
  // (v22.20) lesson 4.3, Root: a call about who may change what; the warden and its watchers at ANNEX; the table of jobs, and
  // ANNEX's own records at the top of it; the call that ends the chapter; and ANNEX on the map
  'root': {
    chapter: 4, title: 'LESSON 4.3 · ROOT',
    brief: 'The gate is open, and the last route behind it ends at ANNEX. The login you hold can read almost nothing there.',
    hint: 'Hartley and Shannon are working out what waits there. They will call.',
    scene: 'hartley-call-root', call: 12,
    done: { toast: 'THE LAST ROUTE · Go under and follow it past the gate. Something keeps watch at the end.' },
    next: 'warden'
  },
  'warden': {
    chapter: 4, title: 'LESSON 4.3 · ROOT',
    brief: 'A warden keeps the machine at the end of the last route, and two watchers see for it. While they see, it stays at its post and a hit does it half the harm. Blind them first. Then it will come for you.',
    hint: 'Go under at the carrier rack (the exchange, {exchange}), past the gate, and along the pale bundle.',
    fight: 'warden',
    done: { flags: ['warden-down'], toast: 'THE WARDEN IS DOWN · Nothing stands between you and the machine now.' },
    next: 'climb'
  },
  'climb': {
    chapter: 4, title: 'LESSON 4.3 · ROOT',
    brief: 'The machine runs jobs by itself. Each one runs as somebody, and runs a file, and somebody may change that file. If you may change what a job runs, it does what you say, as whoever it runs as. Find the three jobs that lead from your login to the top.',
    hint: 'Go under at the carrier rack (the exchange, {exchange}) and follow the last route to its end.',
    console: 'root',
    done: { flags: ['rooted'], found: true, toast: 'ROOT · Its records are yours, and one line in them is a place. Come up: they will call.' },
    next: 'found'
  },
  'found': {
    chapter: 4, title: 'LESSON 4.3 · ROOT',
    brief: 'ANNEX\'s own records say where it stands: {annexkm} km {annexdir} of the city, in {annexland}. Nothing on any map says so.',
    hint: 'Come up from the rack and step outside. They will call.',
    scene: 'hartley-call-found', call: 6,
    done: { toast: 'CHAPTER 4 COMPLETE · ANNEX is on your map.' },
    next: 'out-there'
  },
  'out-there': {
    chapter: 4, title: 'ANNEX',
    brief: 'ANNEX stands {annexkm} km {annexdir} of the city, in {annexland}. It runs day and night, it was switched on the evening of the surge, and its own records say it isn\'t finished. Nobody knows what it is for.',
    hint: 'It is marked on your map. The Society is deciding what to do about it. Harold will call.',
    markAt: 'annex', scene: 'harold-call-pascal', call: 20,
    done: { toast: 'PASCAL · Out in the field before ANNEX\'s fence, in a van.' },
    next: 'meet-pascal'
  },
  // (v23.7) chapter 5, Machines & Control. Lesson 5.1, Interlock: Pascal in the field, the panel at the stacks, the door, and the
  // hall behind it. `enter`: its call comes once you are inside that building.
  'meet-pascal': {
    chapter: 5, title: 'THE VAN IN THE FIELD',
    brief: 'An Electron called Pascal has parked before ANNEX\'s fence, {annexkm} km {annexdir} of the city. They kept pumps and boilers running for thirty years, and they have been listening to it.',
    hint: 'Meet Pascal at the van outside the fence. No road goes there: drive over the fields, or fly.',
    meet: 'pascal', meetAt: 'annexvan', scene: 'pascal-hello',
    done: { grant: { relationships: ['pascal'] }, toast: 'PASCAL · The panel is behind the hall, by the cooling stacks. The van will give you a lift: press E at it, or ask in the journal (J).' },
    next: 'interlock'
  },
  'interlock': {
    chapter: 5, title: 'LESSON 5.1 · INTERLOCK',
    brief: 'ANNEX\'s door has no lock. It opens when a rule made of switches says it is safe: contacts in a line must all pass, of lines side by side one is enough, and a struck contact passes when its thing is off. Set the six things in the yard so that the DOOR coil pulls in and the ALARM coil doesn\'t.',
    hint: 'The panel is behind the hall, facing the cooling stacks.',
    console: 'interlock',
    done: { flags: ['annex-open'], toast: 'THE DOOR IS OPEN · It decided that by itself. Go round to the front.' },
    next: 'go-in'
  },
  'go-in': {
    chapter: 5, title: 'LESSON 5.1 · INTERLOCK',
    brief: 'The bolts have drawn back. Nobody has been through that door since the evening of the surge.',
    hint: 'Go in by the steel door, at the front of the hall.',
    markAt: 'annexdoor', scene: 'pascal-inside', enter: 'annex',
    done: { toast: 'LESSON 5.1 DONE · You are inside ANNEX, and it hasn\'t noticed. Or it has.' },
    next: 'inside'
  },
  // (v23.8) lesson 5.2, Feedback: Pascal has thought about the sound; what looks after the hall; the controller; and a call. A
  // call reaches you in the hall as well as outside.
  'inside': {
    chapter: 5, title: 'ANNEX, INSIDE',
    brief: 'Eight blocks of machines, all of them running, and nobody. Its cooling runs up and down and never settles, and Pascal wants to think about that sound.',
    hint: 'The door stays open to you. Look round, if you like. Pascal will call.',
    markAt: 'annexdoor', scene: 'pascal-call-loop', call: 20,
    done: { toast: 'SOMETHING HAS WOKEN · Two drones have come down from the roof beams, and something slow with them.' },
    next: 'cooling'
  },
  'cooling': {
    chapter: 5, title: 'LESSON 5.2 · FEEDBACK',
    brief: 'The cooling\'s controller stands on the cooling floor, and the hall has sent its machines to look after it: two drones, and a tender that gets the others going again. Stop the tender first, or the fight never ends.',
    hint: 'Go into ANNEX\'s hall. The controller is on the left of the middle aisle.',
    fight: 'hall',
    done: { flags: ['hall-quiet'], toast: 'THE FLOOR IS QUIET · The controller is on the left of the middle aisle.' },
    next: 'feedback'
  },
  'feedback': {
    chapter: 5, title: 'LESSON 5.2 · FEEDBACK',
    brief: 'The controller reads a gauge, compares it with a mark, and turns the valve: measure, compare, act, over and over. It is set up wrong, so it swings. Choose what it reads, which way it turns the valve, how hard it reacts, and how much it remembers.',
    hint: 'The controller is in ANNEX\'s hall, on the left of the middle aisle.',
    console: 'feedback',
    done: { flags: ['cooling-steady'], toast: 'THE COOLING HOLDS · You can hear it: one note, and it stays there.' },
    next: 'steady-call'
  },
  'steady-call': {
    chapter: 5, title: 'LESSON 5.2 · FEEDBACK',
    brief: 'The cooling holds its mark by itself. Pascal must have heard it stop swinging from out in the field.',
    hint: 'Pascal will call.',
    scene: 'pascal-call-steady', call: 5,
    done: { toast: 'LESSON 5.2 DONE · The cooling is steady. The rest of ANNEX isn\'t.' },
    next: 'steady'
  },
  // (v23.9) lesson 5.3, Run-down, and the end of the chapter: Pascal's sums; what is left among the racks; the order; what it writes
  'steady': {
    chapter: 5, title: 'ANNEX, STEADY',
    brief: 'The hall is cool and quiet enough to work in. The eight blocks still run, and the last machine still says NOT FINISHED. Pascal is working out how something this big can be let down without taking the region with it.',
    hint: 'The door stays open to you. Pascal will call.',
    markAt: 'annexdoor', scene: 'pascal-call-rundown', call: 20,
    done: { toast: 'THE LAST MACHINE · It stands at the far end of the middle aisle, and something is moving among the racks.' },
    next: 'racks'
  },
  'racks': {
    chapter: 5, title: 'LESSON 5.3 · RUN-DOWN',
    brief: 'The way to the last machine is up the middle aisle, between the racks. Two drones, a tender and a camera are between you and it. The camera tells the others where you are; the tender mends them.',
    hint: 'Go into ANNEX\'s hall and up the middle aisle.',
    fight: 'racks',
    done: { flags: ['racks-quiet'], toast: 'THE AISLE IS CLEAR · The last machine is at the end of it.' },
    next: 'rundown'
  },
  'rundown': {
    chapter: 5, title: 'LESSON 5.3 · RUN-DOWN',
    brief: 'What is made and what is used must be equal at every moment. Let too much go at once and the plant pushes at nothing: the frequency runs up from 60 and everything trips. Let the eight blocks go in an order the plant can follow. What cools others outlasts them, and what steers goes last.',
    hint: 'The last machine is at the far end of the middle aisle in ANNEX\'s hall.',
    console: 'rundown',
    done: { flags: ['annex-dark'], toast: 'LETTING GO · Block by block, the lights along the racks go out.' },
    next: 'last-words'
  },
  'last-words': {
    chapter: 5, title: 'ANNEX, DARK',
    brief: 'The eight blocks are down, and the grid never left 60. One page is still lit on the last machine\'s screen.',
    hint: 'Wait. It is writing something.',
    scene: 'annex-last-words', call: 6,
    done: { toast: 'CHAPTER 5 DONE · ANNEX is dark. Somebody signed for it.' },
    next: 'a-name'
  },
  // (v23.9 to v24.9: the open stub) Candela's call opens chapter 6
  'a-name': {
    chapter: 5, title: 'A NAME',
    brief: 'ANNEX was learning to run the region by itself, and the surge was its first try. It is dark now. Under the last thing it wrote is the name of whoever signed for it: E. Gilbert. Harold heard the name, and had nothing to say.',
    hint: 'Somebody will call. Pascal\'s van runs both ways (J).',
    scene: 'candela-call', call: 25,
    done: { toast: 'CHAPTER 6 · RECORDS & PROOF · Candela is on City Hall\'s steps.' },
    next: 'records'
  },
  // (v24.10) chapter 6, lesson 6.1, Query: Candela on the steps, the two lists in the records room, and Harold
  'records': {
    chapter: 6, title: 'LESSON 6.1 · QUERY',
    brief: 'Nobody called Gilbert is in the city\'s books. But the order was signed by hand, at City Hall, and Candela keeps the records there.',
    hint: 'Candela is waiting on City Hall\'s steps.',
    scene: 'candela-query', meet: 'candela', meetAt: 'steps',
    done: { toast: 'LESSON 6.1 · Two lists, and one of them knows who. The records room is one of the rooms along the back.' },
    next: 'query'
  },
  'query': {
    chapter: 6, title: 'LESSON 6.1 · QUERY',
    brief: 'The crew\'s roll has people and no doors; the door log has doors and no people. Join them on the column they share, keep only what is known, and leave one person: whoever stood at the orders counter the day before the surge, with a depot\'s stamp in their pocket.',
    hint: 'Go into City Hall. The records room is along the back.',
    console: 'query',
    done: { flags: ['signer-found'], toast: 'ONE ROW · T. ASHDOWN. Municipal lines. Cut, on the same day as the rest of Harold\'s crew.' },
    next: 'harold-steps'
  },
  'harold-steps': {
    chapter: 6, title: 'LESSON 6.1 · QUERY',
    brief: 'The one who signed was on Harold\'s own crew. Harold has come to City Hall after all.',
    hint: 'Harold is on City Hall\'s steps.',
    scene: 'harold-gilbert', meet: 'harold', meetAt: 'steps',
    done: { toast: 'LESSON 6.1 DONE · You know who signed. Nobody has seen what.' },
    next: 'first-electron'
  },
  // (v24.10: the open stub) Candela calls: where the paper is, and what a seal is
  'first-electron': {
    chapter: 6, title: 'THE FIRST ELECTRON',
    brief: 'E. Gilbert is Electron Gilbert: the Society\'s first, and Harold\'s friend, until the corporation cut the crew and Gilbert went to work for it. Harold says they sold everybody out. Candela says nobody has read the order yet.',
    hint: 'Candela is finding out where the corporation keeps its paper.',
    scene: 'candela-paper', call: 25,
    done: { toast: 'LESSON 6.2 · The corporation\'s records floor is at {tower}. Two guards and a camera at night.' },
    next: 'paper-floor'
  },
  // (v24.11) lesson 6.2, Seal: the corporation's floor and who keeps it at night, the order, and what it said
  'paper-floor': {
    chapter: 6, title: 'LESSON 6.2 · SEAL',
    brief: 'The order is in the corporation\'s own records room, in an office tower downtown. At night there are two guards on the floor, and a camera by the door you want. While it sees you, they shoot better. The desks are cover, and the arc caster reaches over them.',
    hint: 'Go in at {tower}.',
    fight: 'tower',
    done: { toast: 'THE FLOOR IS QUIET · The guards are stunned, and the camera is down. The records room is one of the rooms along the back.' },
    next: 'seal'
  },
  'seal': {
    chapter: 6, title: 'LESSON 6.2 · SEAL',
    brief: 'The order has six clauses, and each is sealed together with the one before. The archive keeps every draft of every clause. If the words were changed after the signature, the seals say where: at the first one that doesn\'t hold.',
    hint: 'The archive\'s terminal is in the records room, along the back, at {tower}.',
    console: 'seal',
    done: { flags: ['order-read'], toast: 'EVERY SEAL HOLDS · This is what E. Gilbert signed.' },
    next: 'order-read'
  },
  'order-read': {
    chapter: 6, title: 'WHAT WAS SIGNED',
    brief: 'You have the order as it was signed, and as it was filed. They aren\'t the same order.',
    hint: 'Candela and Harold are on the commlink.',
    scene: 'order-read', call: 4,
    done: { toast: 'LESSON 6.2 DONE · A signature says who, and it says what. Both have to hold.' },
    next: 'somebody-beside-it'
  },
  // (v24.11: the open stub) Candela calls: where Gilbert went
  'somebody-beside-it': {
    chapter: 6, title: 'SOMEBODY BESIDE IT',
    brief: 'Electron Gilbert signed for 5.86 megawatts, one district, and a person standing by at all times. Afterwards a desk called Load Management moved the point two places and struck out the person. Harold has gone very quiet, in a different way than before.',
    hint: 'Candela is looking for where Gilbert went.',
    scene: 'candela-cabin', call: 25,
    done: { toast: 'LESSON 6.3 · A cabin in open country, {cabinkm} km {cabindir} of the city. There is no road to it.' },
    next: 'the-cabin'
  },
  // (v24.12) lesson 6.3, Teach: Gilbert, the defence of the small machine, what it learns, and the end
  'the-cabin': {
    chapter: 6, title: 'LESSON 6.3 · TEACH',
    brief: 'Someone has paid the water rate on a cabin in {cabinland} for years, in coins, and signed the slips with a G. It is {cabinkm} km {cabindir} of the city, by itself in a field.',
    hint: 'Go to the cabin, {cabinkm} km {cabindir} of the city.',
    scene: 'gilbert-door', meet: 'gilbert', meetAt: 'cabin',
    done: { toast: 'VANS ON THE FIELD · The corporation has followed you. Stand by the machine when you are ready.' },
    next: 'stand-by'
  },
  'stand-by': {
    chapter: 6, title: 'LESSON 6.3 · TEACH',
    brief: 'They want the small machine: it is the one ANNEX was copied from, and it remembers what the order said. They come in two waves, first from the vans, then from both sides. Some of them go for you, and some go straight for the machine. If it falls, you have lost.',
    hint: 'Stand by the machine at Gilbert\'s door, and say when.',
    fight: 'cabin',
    done: { toast: 'THE FIELD IS QUIET · They have carried each other back to the vans, and gone. The machine is still running.' },
    next: 'teach'
  },
  'teach': {
    chapter: 6, title: 'LESSON 6.3 · TEACH',
    brief: 'The machine has room for four nights, and Gilbert\'s notebook has ten. Most of them are the same mild evening, and on one the gauge lied. Choose the four it should learn from. Then it is tried on nights it has never seen.',
    hint: 'The machine is by the cabin\'s door.',
    console: 'teach',
    done: { flags: ['taught'], toast: 'IT KNOWS WHAT IT WASN\'T TOLD · Right about nights it has never seen. And it asks when it isn\'t sure.' },
    next: 'same-porch'
  },
  'same-porch': {
    chapter: 6, title: 'THE SAME PORCH',
    brief: 'Pascal\'s van is somewhere down the field, and somebody is walking the rest of the way. It has taken him twenty-odd years.',
    hint: 'Harold is on his way to the cabin.',
    scene: 'same-porch', comesTo: 'cabin',   // (Harold comes to you, as in the first scene, once you are there)
    done: { toast: 'LESSON 6.3 DONE · One street, and somebody beside it.' },
    next: 'one-street'
  },
  'one-street': {
    chapter: 6, title: 'ONE STREET',
    brief: 'The small machine has been given one street to keep, by the feeder cabinet where you once traced a cable. Not a district and not a region. Ohm has the first chair.',
    hint: 'Go and see it keep its street.',
    markAt: 'street',
    done: { flags: ['one-street'], toast: 'CHAPTER 6 DONE · PURPOSE: LEARN TO KEEP THEM LIT, AND ASK.' },
    next: 'kept-lit'
  },
  // the end of the story: nothing completes it, and nothing needs to
  'kept-lit': {
    chapter: 6, title: 'KEPT LIT',
    brief: 'The city is lit, and people keep it that way. One street of it is kept by a small machine, and there is always somebody in the chair. Desks like Load Management go on being desks. If the lights flicker, you know who to call: it\'s you, Electron.',
    hint: 'The story ends here. The city is yours.',
    open: true
  }
};
// (v22.5) the story's chapters; a mission without `chapter` is in chapter 1
export const CHAPTERS = { 1: 'ELECTRICITY', 2: 'DATA & COMMUNICATIONS', 3: 'SYSTEMS & SOFTWARE', 4: 'HACKING & DECKING', 5: 'MACHINES & CONTROL', 6: 'RECORDS & PROOF' };
export const chapterOf = id => (MISSIONS[id] && MISSIONS[id].chapter) || 1;
// (v22.3) the callsign Harold gives you at the ceremony (lessons.js CALLSIGNS); older saves have none
const CALLSIGN_RE = /^[A-Z][a-z]{2,9}$/;

// (v22.10) a save's lists hold up to 512 entries (64 before: chapter 4 could have passed it and lost progress)
export const LIST_MAX = 512;
const strings = a => Array.isArray(a) ? a.filter(x => typeof x === 'string').slice(0, LIST_MAX) : [];
const upgrade = saved => saved && saved.mission === 'trace-feeder' ? { ...saved, mission: 'meet-harold' } : saved;   // v21.0's stub became the Harold scene
const loadable = (seed, saved) => savedState(MISSIONS, CAMPAIGN_VERSION, seed, saved) === 'ok';
// (v22.10) what createCampaign would do with a save: 'none' (nothing saved: a new game), 'ok' (it carries on), or
// 'unknown' (something saved that this build can't read, such as a mission from a newer build after a rollback:
// createCampaign would start again, so the client keeps a copy before anything overwrites it)
export function savedCampaignState(seed, saved) {
  return savedState(MISSIONS, CAMPAIGN_VERSION, seed, upgrade(saved));
}

export function createCampaign(seed, saved = null) {
  saved = upgrade(saved);
  const ok = loadable(seed, saved);
  if (ok) {
    const L = saved.lease && Number.isFinite(saved.lease.left) && Number.isFinite(saved.lease.total) ? { left: Math.max(0, saved.lease.left), total: Math.max(1, saved.lease.total), warned: saved.lease.warned | 0 } : null;
    return {
      version: CAMPAIGN_VERSION, id: CAMPAIGN_ID, seed, mission: saved.mission, flags: strings(saved.flags), lease: L,
      done: strings(saved.done), locked: strings(saved.locked), access: strings(saved.access), equipment: strings(saved.equipment), relationships: strings(saved.relationships),
      grid: createGrid(saved.grid), plot: saved.plot && typeof saved.plot === 'object' ? { ...saved.plot } : newPlot(), kit: kitOf(saved.kit),
      callsign: typeof saved.callsign === 'string' && CALLSIGN_RE.test(saved.callsign) ? saved.callsign : null
    };
  }
  return {
    version: CAMPAIGN_VERSION, id: CAMPAIGN_ID, seed, mission: 'dark-city', done: [], locked: [], flags: [], lease: null,
    access: [], equipment: [], relationships: [], grid: createGrid(), plot: newPlot(), kit: kitOf(null), callsign: null
  };
}
// (v22.0) what you carry into a fight: tools (combat.js TOOLS) and the charge they draw on (older saves: nothing yet)
export const KIT_TOOLS = ['arc', 'baton', 'pulse', 'coil'];
function kitOf(k) {
  const tools = Array.isArray(k?.tools) ? KIT_TOOLS.filter(t => k.tools.includes(t)) : [];
  return { tools, charge: Number.isFinite(k?.charge) ? Math.max(0, Math.min(100, Math.round(k.charge))) : 0 };
}

// The campaign's hidden truth: the regional plant is running; its output is being diverted to a
// facility the player hasn't found (`found`: lesson 4.3 sets it, and the sim then tells the client the place, from the world and
// not from here). Never part of a summary a client receives.
function newPlot() {
  return { plant: 'running', outputMw: 640, divertedMw: 586, destination: 'meridian-research-annex', found: false };
}

// Finish a mission: apply what it grants and changes, and move on. Returns its toast, or null if it
// wasn't the current mission (so a late or repeated call changes nothing).
export function completeMission(c, id) {
  return finish(MISSIONS, c, id, D => {
    for (const [f, level] of Object.entries(D.feeders || {})) setFeeder(c.grid, f, level);
    for (const k of ['access', 'equipment', 'relationships']) for (const g of D.grant?.[k] || []) if (!c[k].includes(g)) c[k].push(g);
    for (const f of D.lock || []) if (!c.locked.includes(f)) c.locked.push(f);
    for (const f of D.flags || []) setFlag(c, f);
    if (D.kit) { for (const t of D.kit.tools || []) if (!c.kit.tools.includes(t)) c.kit.tools.push(t); if (D.kit.charge !== undefined) c.kit.charge = D.kit.charge; }
    if (D.found) c.plot.found = true;   // (v22.20) the one hidden fact the player learns: where the power goes
    if (D.endLease) c.lease = null;   // (v22.3) every feeder locked: nothing is borrowed any more
  });
}

export function hasFlag(c, f) { return c.flags.includes(f); }
export function setCallsign(c, name) { if (typeof name === 'string' && CALLSIGN_RE.test(name)) c.callsign = name; }
export function setFlag(c, f) { if (typeof f === 'string' && f && !c.flags.includes(f) && c.flags.length < LIST_MAX) c.flags.push(f); }

// The Society's borrowed power: every feeder live, for `seconds` of play (the sim's clock, so
// skipping the hour doesn't spend it). Idempotent: it can only be granted once.
export function grantLease(c, seconds) {
  if (hasFlag(c, 'powered')) return false;
  setFlag(c, 'powered');
  for (const f of FEEDERS) setFeeder(c.grid, f.id, 'live');
  c.lease = { left: seconds, total: seconds, warned: 0 };
  return true;
}

// advance the lease; returns 'expired', 'warn-day', 'warn-hours' or null
export function tickLease(c, dt) {
  const L = c.lease; if (!L) return null;
  L.left -= dt;
  if (L.left <= 0) return 'expired';
  if (L.warned < 1 && L.left < L.total / 3) { L.warned = 1; return 'warn-day'; }
  if (L.warned < 2 && L.left < L.total / 12) { L.warned = 2; return 'warn-hours'; }
  return null;
}

// the lease runs out: what was only borrowed drops to the Society's backup trickle
export function expireLease(c) {
  c.lease = null;
  for (const f of FEEDERS) if (c.grid.feeders[f.id] === 'live' && !c.locked.includes(f.id)) setFeeder(c.grid, f.id, 'emergency');   // (v21.33) a locked feeder stays
}

// `fill` replaces {name} in the texts (the lesson addresses); `target` is the objective's world position, which
// the sim works out (the relay office's door, an Electron's door, the substation's gate, a cabinet)
export { fillText };
export function campaignSummary(c, target, fill = null) {
  const M = MISSIONS[c.mission];
  return {
    id: c.id, mission: c.mission, chapter: chapterOf(c.mission), chapterName: CHAPTERS[chapterOf(c.mission)], title: M.title, brief: fillText(M.brief, fill), hint: fillText(M.hint, fill), open: !!M.open,
    target: target && !c.done.includes(c.mission) ? { ...target, console: M.console || null } : null,
    locked: [...c.locked], rank: hasFlag(c, 'rank-arc') ? 'ARC' : hasFlag(c, 'rank-current') ? 'CURRENT' : hasFlag(c, 'rank-spark') ? 'SPARK' : hasFlag(c, 'rank-static') ? 'STATIC' : null,
    kit: { tools: [...c.kit.tools], charge: c.kit.charge }, callsign: c.callsign || null,
    grid: { ...gridSummary(c.grid), ...(c.lease ? { label: 'BORROWED POWER' } : {}) },
    lease: c.lease ? { left: Math.max(0, Math.round(c.lease.left)), total: c.lease.total } : null,
    done: [...c.done], access: [...c.access], equipment: [...c.equipment], relationships: [...c.relationships]
  };
}
