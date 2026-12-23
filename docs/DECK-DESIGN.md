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
- **Saves:** a mission is all that is saved, as now. Where you stand isn't saved, so a save made while under loads where every save does. A save waiting at `tapped` continues here.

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

## Decisions (2026-12-22)

1. **The look:** strands.
2. **Moving under:** walking in real time, turn-based fights.
3. **The name:** the Underlay.
4. **The end:** ANNEX's place is found and goes on the map, its purpose is only hinted at, and going in is a later chapter. The endless night stays unexplained.

## As built: v22.18

- **The space** has six mats: three amber (the exchange, Harold's place, the far cell), two cyan for the city's old range with three machines each, and one red, the corporation's edge. Lesson 3.1's fourth site is the link to the far cell, so here it is a bundle and not a mat. The seed moves the mats a little and mirrors the whole space.
- **The red bundle** hangs dark and can't be walked until the handshake is done (`handshaken`). At its end is the gate that lesson 4.2 opens.
- **The watchers** are here already, one on each cyan mat, without fights: they walk a line, and their light is 11.5 m long. A machine hides you. In the light the trace fills in about two seconds. A second after you are out of it, it falls by 7 of 100 a second. A wrong answer adds 25. Nothing moves while a panel is open or someone talks.
- **The puzzle:** each machine's panel shows what five ports say to a knock and which addresses it was heard talking to. Three machines talk to the corporation: one has a port that answers, one refuses every knock, one drops them all. The other three only know the city. Then the third packet: two numbers, each picked from four.
- **Going under again** is free at any time once you own the deck.
- **The strands** are one buffer on the GPU, and the shader moves the pulses too, so nothing about them is made per frame. The mats' plates, the machines, the watchers and you are ordinary shapes.
- **Not done:** Hartley doesn't stand in the exchange's back room while you are under; they wait outside and then speak on the commlink.

## As built: v22.19

- **The order:** a call (`key`), the login file at the machine the handshake opened (`crack`), the fight at the gate (`gate-fight`), a call outside (`gate-open`), and lesson 4.3's open stub (`root`).
- **The puzzle:** seven logins and eight words. Two logins share a scramble, one of them closed. A third, closed, opens to another word. Two are salted and two more open to no word on the list. The words are tried on the player's own copy, which is the lesson's point: guessing there is free, at the gate it is heard. The scramble is a toy, made for the panel.
- **The corporation's mat** grew to 20 by 16 squares and holds low and tall plates. A tall wall crosses the middle with two ways through, and the filter stands in the narrow one. The watchers wait behind the wall.
- **The rules:** a fourth kind of square, a drop. The programs are the tools under other names, with the same numbers. The watcher has 7 health and hits for 2 to 4 within 10 squares. The filter is the watch camera turned round: it covers its friends instead of marking you.
- **How hard:** a simple bot wins 64% over 60 spaces, 12 fights each. Lesson 3.3's figure was 0 to 45% with its own bot.
- **Changed from the design:** in a fight the trace and your health are the same thing, so a hit doesn't also raise a second number.

## As built: v22.20

- **The order:** a call (`root`), the fight at the end of the last route (`warden`), the table of jobs (`climb`), a call outside (`found`), and the open stub `out-there`, which marks ANNEX. The fight comes before the puzzle, so that the chapter ends on what the records say.
- **ANNEX's mat** is pale, 22 by 16 squares, and all its lights move in step. Its bundle starts beside the gate and is shut until the gate's fight is won. It has its own stream of numbers, so the rest of the space stands where it did.
- **The puzzle:** eight jobs. Three are the way up. Two lead to an account that may change nothing, one can be changed by anyone and runs as somebody with no rights, and two run as root but can't be reached. At each of the three steps there is at least one wrong turn. Your login is the one lesson 4.2 gave you.
- **The warden:** 8 health, 1 to 3 harm within 9 squares, 4 close by. The first version walked from the start and a simple bot won 15%. Keeping it at its post until its watchers are down made it a fight in two halves and brought that to 54%, a little harder than the gate's 64%.
- **The place** is worked out from the seed alone (`annexSite` in `world.js`): of the squares of country 3.5 to 7.5 km out, the flattest with no town, road, railway, water or wind farm near. The ground isn't changed for it. It faces the city.
- **What the player learns** comes from the world and the missions' own words. `plot.found` becomes true when the climb is solved; the rest of `plot` still never leaves the sim.
- **Not done:** the endless night stays unexplained, as agreed. Nothing happens at ANNEX beyond a call at the fence and a door with no handle.
