# Chapter 4, Hacking & Decking: proposal

Against the code at v22.17 (2026-12-22). Chapter 3 ends at `tapped`: the plant is running, 586 of its 640 MW go to ANNEX, and ANNEX has no address and no place on a map. Harold: "There's one road left that goes there." Shannon can build something to go in with, and doesn't know what it does to the person using it. This document designs the chapter and the space inside the network.

## The space: the Underlay

In networking, the underlay is the real network beneath the ones people see. The Electrons use the word for the place; going in is "going under". It is ours: no film's look, no copyrighted names. The player's tool is a **deck**, a common word in the genre.

**The look: strands.** Everything is made of what the player spliced in chapter 2.
- Each site on the network is a **mat**: a floor of woven strands hanging in the dark, frayed at its edges.
- Mats are joined by **bundles** of strands. You walk along them. Pulses of light running through them are the traffic.
- Machines are **stacks** of plates standing on a mat. A lit plate is a service that is listening: a port.
- Colour says whose it is: amber the Society's, cyan the city's, red the corporation's.
- Never: a glowing grid floor, neon-outlined buildings, falling characters, chrome.

A mock-up was drawn in the game's own renderer (thrown away; pictures only). A second look, the city's real buildings as dark outlines, was tried and dropped: hard to read, and too close to a well-known film.

## How it plays

- You go under at the carrier rack in Port Meridian's exchange. The world outside stands still, as it does in a fight. Coming back up puts you beside the rack.
- You walk in real time, with the same camera and controls as on foot (keys, pad, touch). E at a stack opens it.
- **The trace** is the pressure. It rises when you are seen or give a wrong answer, and falls slowly while you are unseen. When it is full you are thrown out beside the rack. What you have solved stays solved.
- **Fights** are the turn-based ones, with the same rules, on a mat's own grid. A mat's edge is a drop: you can see and shoot across it, and can't walk over it.
  - Your deck's **programs** stand in for the tools: a ranged one, a close one, one that hits everything near, and a decoy that costs an opponent its turn.
  - Opponents: **watchers** (they shoot, and a hit also raises the trace), **filters** (they stand still and block a way, like the watch camera's rules turned round), and the **warden** at ANNEX.
  - A lost fight throws you out. There is no cash loss: nobody carried you anywhere.

## The story

A new Electron: **Hartley** (the hartley is a unit of information, as the shannon is). Hartley went under once, years ago, for the corporation, and stopped. They know the way and don't want to go. Shannon stays on the commlink while you are under.

1. **Lesson 4.1, *Handshake*** (the Society's network, then the city's old range). The deck, the first walk under. The mats are the four sites you addressed in lesson 3.1. You cross to the city's old range and look for a way into the corporation's side.
   - *Puzzle:* scan the stacks and read what is open, closed or filtered. One forgotten machine still answers on both sides. Then open it by hand: it answers your number with its own, and you answer with the right next ones.
   - *Teaches:* ports, scanning, the three-way handshake. No fight.
2. **Lesson 4.2, *Key*** (the corporation's network). The gate toward {nextcity} wants a login. The forgotten machine holds an old copy of the login file.
   - *Puzzle:* names with scrambled passwords. Two are the same because nobody salted them, so one guess opens both. Find them, find the word, and choose the login that still works.
   - *Teaches:* hashes, salts, why a reused password is a weak one. The first fight under: two watchers and a filter.
3. **Lesson 4.3, *Root*** (ANNEX). Past the last default route. The login you hold can read almost nothing.
   - *Puzzle:* a table of jobs: who each runs as, what file it runs, and who may change that file. Find the chain of three that leads from your login to the top.
   - *Teaches:* accounts, privileges, least privilege. The chapter's fight: the warden and its watchers.

The hashes and logins are made up for the panel and match no real system. Nothing here works outside the game.

**The chapter's end:** at the top, ANNEX's own records give the one thing no map has: where it stands. It goes on the player's map, a real place out in the country. What it is for is shown only in part: it runs day and night, it was switched on the evening of the surge, and it is not finished. `plot.found` becomes true for the first time; the rest of `plot` still never reaches a client. Going in through the door is a later chapter.

## Technical shape

- **`packages/shared/src/underlay.js`:** the space, pure and seeded: mats, bundles, stacks, where you can stand and how high. Its coordinates are its own, as an inside's are. Nothing in the world changes until ANNEX gets its place, so generator 39 stays until 4.3.
- **The sim:** `P.under`, beside `P.inside`. `tick` returns early while someone is under, as it does for a fight. Fights take their grid and their coordinates from the site, so the fight code needs a site that isn't on the ground, and `combat.js` a third kind of square: a drop (no walking, no cover, no blocking of sight).
- **The client:** `underlay-view.js`, a scene of its own like the insides, given `game`. No city, sky or map is drawn while under.
- **Cost:** the mock-up, rebuilt from scratch every frame, took about 9 to 24 ms of JavaScript a frame on the sandbox's i5-4590. The strands never move, so they are kept on the GPU and only the pulses are made each frame.
- **Puzzles:** three rows in `consoles.js`, three panels. 4.2 and 4.3 use the terminal.
- **Saves:** a mission is all that is saved, as now. A save made while under loads beside the rack. A save waiting at `tapped` continues here.

## Releases

- **v22.18:** the deck, Hartley, the Underlay, the trace, lesson 4.1.
- **v22.19:** fights under, lesson 4.2.
- **v22.20:** ANNEX, lesson 4.3, its place on the map, the chapter's end. Generator 40.

v22.18 is the largest: a new space, on every kind of control.

## Checks

- Each puzzle on 400 seeds, with exactly one right answer where there should be one.
- The space on many seeds: every mat reachable, no way to fall or get stuck.
- Each panel by keys alone and by taps alone. Each lesson run through in the sim, and in real time on the built client at several frame rates.
- The city: `world-sig` and the 56 shots unchanged. `plot` in no summary.
- Fights under: a bot's win rate over many seeds, beside those of the fights so far.

## Open questions

1. **The look:** strands (recommended), or something else.
2. **How you move under:** walking in real time, with turn-based fights (recommended); or turns the whole way; or a map of nodes with no walking.
3. **The name:** the Underlay (recommended); the Undertow; or yours.
4. **The end:** ANNEX's place found, its purpose only hinted at, going in later (recommended); or a fourth lesson that goes there in person; or the end also says that ANNEX is why the night doesn't end (your idea from December 18, not used unless you want it now).
