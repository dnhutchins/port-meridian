# Chapter 6, Records & Proof

Written against the code at v24.9 (2026-12-25). Status: **agreed 2026-12-25** ("Decisions" at the end). Chapter 5 ends at `a-name`: ANNEX is dark, its purpose was LEARN TO KEEP THEM LIT, and it was signed for by E. GILBERT the day before the surge. Harold heard the name and hung up. This chapter finds out who that is, and whether they did it.

## The subject

So far the player has learned to make things work and to get into them. What is left is how you **know** something: how to find one fact among thousands, how to tell whether a document was changed, and how a machine comes to believe what it believes. Records, proof, learning.

**The teacher is Candela,** a new Electron (the candela is the unit of light thrown in one direction). Candela kept the city's records at City Hall and never threw a page away. They are exact, dry, and don't care for stories.

## Who E. Gilbert is

The proposal, to be agreed (question 1): **the E isn't an initial. It stands for Electron.**

- A gilbert is a unit, like every name in the Society. Farad said it in the first lesson: "Callsign, not a name." Gilbert was the first Electron, and Harold gave them the name.
- When the corporation cut the crew, twenty-six years of knowing how to keep the city lit went out of the door with it. Gilbert went to work for the corporation to save it: a machine that would learn what the crew knew.
- **Gilbert signed for something else.** One district, 5.86 megawatts, and a person standing by it at all times. After the signature somebody moved the point two places and struck out the person. That is why there isn't a chair in ANNEX. Pascal already said it: "Somebody only had to stand there and look."
- Harold didn't hang up out of guilt over ANNEX. He had told everybody that Gilbert sold them out.

Nothing already said in the story has to change for this.

## The lessons

1. **Lesson 6.1, *Query*** (City Hall, the records room). No one called Gilbert was ever born, paid or buried here. But whoever signed used a door.
   - *Puzzle:* at the terminal, two tables: the municipal crew's roll and the door log. Choose the filters and the column that joins them until one row is left, and it is the right one.
   - *Teaches:* tables, filters, joins; a query answers what you asked, not what you meant.
   - No fight. The row is a member of Harold's own crew. Harold is waiting on City Hall's steps, and tells you what the E stands for.
2. **Lesson 6.2, *Seal*** (the corporation's records floor, in an office tower downtown). The order itself, with its signature.
   - *Puzzle:* six clauses, each sealed together with the one before it, so one change breaks every seal after it. The archive keeps the older drafts of each clause. Find where the chain first breaks, put the right draft back, and go on until the last seal is whole.
   - *Teaches:* hashes, chains, signatures; a signature proves who signed and *what*; you repair from the first break, not the last.
   - *The fight,* before it: guards and a camera, on the office floor among its desks. The first fight inside with people in it.
3. **Lesson 6.3, *Teach*** (a cabin in the country). Gilbert, and the small machine they kept: the one ANNEX was copied from.
   - *Puzzle:* choose four nights out of ten for it to learn from. Most are alike and teach it nothing, and one gauge lied. Then it is tried on nights it has never seen.
   - *Teaches:* learning from examples; a machine that is perfect on what it was shown can be wrong about everything else; why somebody must be there to say no.
   - *The fight,* before it: the corporation has followed you. This one you defend: they come to the cabin, and Gilbert's machine must still be standing at the end.

**The chapter's end.** The small machine, taught properly, is given one street to look after, with an Electron in a chair beside it. The purpose field gets its second line, in Gilbert's words: ...AND ASK. Harold and Gilbert are on the same porch, and neither has much to say. Who changed the order is an office and not a face: the desk called Load Management.

## The puzzles, tried

In a throwaway script, on 400 seeds each:
- **Query:** 3,000 settings, and the median seed accepts 0.8% of them (at most 2.4%). Three seeds had no answer, so the puzzle redraws those.
- **Seal:** the first broken seal is the first changed clause on 399 of 400. Matching the *last* seal alone lets a wrong set of drafts through on 148 seeds, so every seal is checked, and the seals get more digits.
- **Teach:** as first tried it was far too easy (half of all choices were right). With six nights alike, one liar and ten in all, the median is 14%, but it runs from 0 to 36%, so it is redrawn until it is under 25% and has an answer. On half of all choices the machine fits its own nights and fails the new ones, which is the lesson.

## Technical shape

- **Places:** all three exist already, on the six seeds measured. City Hall is 42 m by 18 to 21 with four or five back offices, one of which becomes the records room, as the exchange's rack room did. The largest office tower inside is about 41 by 34 m. There are 14 cabins within 4 km of the start.
- **Generator 43:** one room in City Hall and one tower's floor get new furniture. Nothing else moves. The cabin is one that is there, chosen by the seed.
- **The fight in the tower:** the fight inside already works on a room's own ground (chapter 5), but only in ANNEX's hall. It has to take its grid from a generated room.
- **The defence:** new in the fight's kit, as an option: something to protect, with health of its own, and a second wave. Its odds are measured with a bot before the numbers are fixed.
- **Two terminals and one board:** 6.1 is a file of terminal commands like chapters 3 and 4. 6.2 and 6.3 are panels of picks. All can be played by taps alone.
- **What the page may know:** who Gilbert is stays in the sim until Harold says it, and that the order was changed until lesson 6.2 is solved. The existing test grows to look for both.
- **Saves:** `a-name` becomes a call, so a save standing there goes on.

## Releases

- **v24.10:** Candela, the records room, lesson 6.1, Harold on the steps. Generator 43.
- **v24.11:** lesson 6.2, the tower, the fight in it.
- **v24.12:** lesson 6.3, Gilbert, the defence, the end.

## Checks

- Each puzzle on 400 seeds, by keys alone and by taps alone; every wrong answer says why.
- The three places on many seeds: reachable, no way to get stuck, never the same building as another lesson's.
- The rest of the world unchanged (`world-sig`, the camera shots).
- A bot's win rate in both fights, beside chapter 5's 55% to 69%.
- The story played through in the sim and in the page.

## Open questions

1. **Who E. Gilbert is:**
   - Electron Gilbert, the Society's first, who signed for something smaller that was changed afterwards (recommended);
   - Electron Gilbert, who knew exactly what they signed for, and thinks it was right;
   - a stranger at the corporation, and Harold's silence is about something else.
2. **The last fight:** a defence of the cabin (recommended: it is new, and it suits the story); or an ordinary one, which is less work and less risk.
3. **How it ends:**
   - the small machine keeps one street, with a person beside it (recommended);
   - it is switched off too, and people keep the lights on;
   - or the player chooses, and later chapters must allow for both.
4. **Is this the end of the story?** It can be. If it isn't, Load Management is the thread to chapter 7 (recommended: end this story here, and leave that door ajar).

The endless first night stays unexplained, as decided for chapter 5.

## Decisions (2026-12-25)

1. **Who E. Gilbert is:** Electron Gilbert, the Society's first, who signed for 5.86 MW and a person standing by; the order was changed afterwards.
2. **The last fight:** a defence of the cabin, in two waves.
3. **The end:** the small machine keeps one street, with an Electron beside it.
4. **The story ends with this chapter.** Load Management stays a loose thread. Build it: v24.10, v24.11, v24.12.

## As built: v24.10, lesson 6.1

- **The lists** (`records.js`): 48 on the roll, about 220 lines in the log. Three things are known: the day before the surge, the ORDERS door, the depot on the stamp. On 400 seeds all three are needed: without any one of them somebody else is left as well. Under 0.2% of all questions are right.
- **The answer** is the question itself, not a name: `[join, day, door, depot, status]`. A question that adds *cut* is right as well, since it is true of them.
- **Different from the proposal:** nothing has to be run. The page shows the first five rows and the count after every step.
- **The person** is T. ASHDOWN on the roll, on every seed; the badge, the depot and the day change.
- **Harold** is met on the steps, as at the ceremony, and not by a call.

## As built: v24.11, lesson 6.2

- **The order** (`records.js`): six clauses, three drafts of each. How much, how far and who stands by are changed on every seed, and on half of them one of the others as well. The seals are six hex digits. On 400 seeds one set of 729 holds, and the first broken seal is always the first changed clause.
- **The page** shows both seals of every clause all the time. That makes the way in easy to see, and it is the lesson: a clause that is right stays red until everything before it is right.
- **The tower:** one of the twelve largest offices downtown. On the nine seeds measured each city has over thirty that are big enough. Its floor wasn't furnished for the fight: the desks it had are the cover.
- **The fight:** two guards and a camera. A simple bot wins 58% to 77% on six cities (chapter 5's: 55% to 69%). With a drone too it was about 40%, and with a third guard about 10%.
- **Different from the proposal:** the briefing is a call, not a meeting, so the order of the lesson is call, fight, order, call.

## As built: v24.12, lesson 6.3

- **The cabin** is a place of the story's own, like ANNEX, and not one that was there. The cabins counted for the proposal turned out to be site offices in builders' and lumber yards. It stands 1.5 to 3.3 km out, in the flattest clear piece of country; finding it took 12 to 178 ms on eight seeds.
- **The puzzle** (`teach.js`): six nights alike, one gauge that lied, ten in all, room for four. On 300 seeds 3% to 25% of the 210 choices are right (median 19%), and never one with the lie in it. Two thirds of all choices fit their own four nights and fail on others.
- **The page** doesn't show whether a choice is right until it is tried. Then it draws a map of the nights the machine hasn't seen.
- **The defence:** a guard and a drone, then two guards and a drone from both sides. The machine has 20 health, and 40 charge comes back between the waves. A simple bot wins 68% to 75% (the tower's: 58% to 77%). With seven opponents it won under 15%.
- **The end:** Harold comes across the field to the cabin and stays there. The street is the one by the feeder cabinet of lesson 1.1; Ohm has the first chair. The second line of the purpose field is on the small machine's screen.
- **Load Management** stays a desk, as agreed.
