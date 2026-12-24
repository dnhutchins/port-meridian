# Chapter 5, Machines & Control

Written against the code at v23.6 (2026-12-23). Status: **agreed 2026-12-23** ("Decisions" below); lesson 5.1 built as v23.7, lesson 5.2 as v23.8 and lesson 5.3 as v23.9 ("As built" at the end). Chapter 4 ends at `out-there`: ANNEX is on the map, a hall without windows in a field, with a steel door that has no handle. It takes 586 MW day and night, it was switched on the evening of the surge, the field for its purpose is empty, and its records say NOT FINISHED every hour. Hartley, at the fence: "No cars. Nobody going home." This chapter goes in.

## The subject

So far: electricity, then the lines that carry data, then the systems on them, then getting into those. What is left is where a program moves something real: a sensor, a decision, a valve. That is **control**, and it is how power plants, water works and ANNEX itself run.

It also closes a circle. James Watt's governor, two spinning balls that hold a steam engine at one speed, is the best-known early controller. The Society of Watt has had it in its name all along.

**The teacher is Pascal,** a new Electron (the pascal is the unit of pressure). Pascal kept pumps and boilers running for thirty years and trusts gauges more than people. They wait in a van in the field outside ANNEX's fence.

## What ANNEX is

The proposal, to be agreed (question 1): **a machine that is learning to run the region by itself.** The surge was not an accident and not an attack. It was the first time it tried. It switched things off to see what would happen, and it has been trying to find a setting that holds ever since. That is what NOT FINISHED means: its loop never settles.

- It has been watching. Every feeder the player locked in is in its log, by date, under *disturbance*.
- It isn't evil and it doesn't speak. Nobody is there because it was built to need nobody.
- It can't just be unplugged. Take 586 MW off a running plant at once and the plant races, trips, and the region gets a second surge. It must be let down in steps.
- Who ordered it is found at the very end as a name and an address, and is for a later chapter.

## The lessons

1. **Lesson 5.1, *Interlock*** (outside, at the door). There is no lock to pick. The door opens when the machine believes it is safe to: a rule made of switches. Pascal shows you the panel at the cooling stacks.
   - *Puzzle:* a ladder diagram of four rungs, each a line of contacts, some that must be on and some that must be off. Six things in the yard can each be set. Find the setting that opens the door and doesn't sound the alarm.
   - *Teaches:* AND, OR and NOT as wiring; why a safe design fails shut; why you never bridge out a guard.
   - No fight. You see the hall for the first time.
2. **Lesson 5.2, *Feedback*** (inside, the cooling floor). You want the hall calm enough to walk through, and its cooling is hunting: too hot, too cold, too hot.
   - *Puzzle:* choose which gauge the controller reads, which way the valve turns, how hard it reacts and how much it remembers. Run it and watch the line. Too weak and it drifts to the trip. Too strong and it swings. Without memory it stops near the mark and never on it.
   - *Teaches:* measure, compare, act; overshoot; the governor.
   - *The fight:* the hall's own machines, two drones and a **tender**, a slow crawler that repairs the others. Stop it first or the fight goes on for ever.
3. **Lesson 5.3, *Run-down*** (inside, the heart of it). Eight blocks of load, 586 MW together.
   - *Puzzle:* the order to let them go in. The plant can follow only so much at each step, some blocks cool others and must go after them, and the controller itself goes last. A dial shows the grid's frequency move with each choice, 60 Hz in the middle.
   - *Teaches:* supply must equal load at every moment; frequency as the grid's pulse; why things are shut down in order.
   - *The fight:* before the puzzle, as at the warden's: tenders, drones and a camera among the racks.

**The chapter's end.** The last block goes and the hum stops, for the first time since the surge. The stacks stop smoking, the line of light along the roof goes out, and you can see it from the road. The purpose field is filled in while you watch, by the machine's last write. Harold has nothing to say for once. Under it is the name of whoever signed for it: chapter 6.

## The puzzles, tried

In a throwaway script, on 400 seeds each:
- **The loop:** 120 settings. Every seed has an answer, one to three of them right, and which one changes with the seed.
- **The run-down:** with the plant following 70 MW a step and a limit of 190, every seed has a right order. Between 5% and 85% of the orders the other rules allow are right, which is too wide, so the puzzle will redraw its numbers until it is under 25%.
- **The ladder** hadn't been tried when this was written; see "As built".

## Technical shape

- **ANNEX's inside:** a hall about 90 by 50 m. The largest inside today is 56 by 36, so its drawing cost is measured before it is furnished. It is the cartridge's own (`places.js`); if the engine must be asked something new for it, that is one optional hook, in the guide. The door opens only once lesson 5.1 is done. **Generator 41:** the building is no longer sealed, and the panel stands at the stacks. Nothing else in the world moves.
- **Fights inside:** the world outside already stands still, and a fight can already bring its own ground (chapter 4). New: a grid laid over a room of the hall, and the view's cut for its walls. `KINDS.tender` in the kit: slow, no attack, gives 2 health a turn to a friend beside it.
- **Getting there:** 3.5 to 7.5 km with no road. You can drive over the fields or fly. After the first visit Pascal's van gives you a lift between the field and the exchange, both ways. A lost fight wakes you beside the van.
- **Puzzles:** three rows in `consoles.js` and three panels, all with picks and no typing. The sim checks every answer with whole numbers.
- **The world after:** a flag puts out the hall's light and the stacks' smoke. The city's feeders are already locked in, so its lights don't change.
- **`plot`:** what ANNEX is stays in the sim until the last lesson is solved, then reaches the page as words. The existing test grows to cover it.
- **Saves:** a save at `out-there` gets Harold's call and goes on.

## Releases

- **v23.7:** Pascal, the panel at the stacks, lesson 5.1, the door and the hall behind it. Generator 41. The largest of the three.
- **v23.8:** lesson 5.2, fights inside, the tender.
- **v23.9:** lesson 5.3, the end, ANNEX dark.

## Checks

- Each puzzle on 400 seeds, by keys alone and by taps alone; every wrong answer says why.
- The hall on many seeds: every aisle reachable, no way to get stuck, no way in before the door opens, and always a way out.
- The rest of the world unchanged (`world-sig`, the 56 shots), the frame time inside on the HD 4600, `plot` in no summary.
- The fights: a bot's win rate beside chapter 4's 54% and 64%.
- The story played through in the sim and in the page.

## Open questions

1. **What ANNEX is:**
   - a machine learning to run the region, the surge its first try (recommended);
   - the same, and it is also why that first night didn't end until you brought the power back: its log has more hours in it than the city's clocks do. This is your idea from December 18;
   - or something of yours.
2. **How the chapter ends:**
   - ANNEX is let down and goes dark (recommended);
   - the Society keeps it running, with the player's hand on it;
   - or the player chooses, and later chapters must allow for both.
3. **The fights:** two, inside, against machines only (recommended); or one, at the end; or people as well.
4. **Getting there:** Pascal's van after the first trip (recommended); or make your own way each time.

## Decisions (2026-12-23)

1. **What ANNEX is:** a machine learning to run the region by itself; the surge was its first try. The endless first night stays unexplained.
2. **The end:** ANNEX is let down in steps and goes dark. A name in its records leads to chapter 6.
3. **The fights:** two, inside, machines only.
4. **Getting there:** Pascal's van after the first trip. Build it: v23.7, v23.8, v23.9.

## As built: v23.7, lesson 5.1

- **The ladder** (`control.js`): COOLING is pump 1 with the bypass valve one way or pump 2 with it the other. GUARDED is the guard or the jumper. ALARM is the jumper, or a pair of pump states, or the key with the valve. DOOR is COOLING and GUARDED and not ALARM and the key. Which contacts are struck comes from the seed. On 2,000 seeds, one setting of 64 is right on 40% and two on 60%, never with the jumper in, and at least three things must change from how they were left.
- **The panel** shows the power's way through the diagram after a try, until something is changed. Every wrong setting is told apart: the jumper, the alarm, the guard, the cooling, the key.
- **The hall** is 90 by 50 m: the cooling floor with six pumps and four exchangers, eight blocks of machines in two rows, and the last machine at the end of the middle aisle, which has a screen you can read.
- **Different from the proposal:** the van's lift from the city is asked for in the journal, from anywhere well away from ANNEX, and not at a parked van by the exchange: there is no spot there that is clear on every seed. It still sets you down at the exchange. The 586 MW is not said yet; it stays for lesson 5.3.
- **Two lamps** more stand at ANNEX, one where Pascal parks and one at the panel: it was too dark to see either.

## As built: v23.8, lesson 5.2

- **The loop** (`control.js`): 90 steps, more load from step 45. The seed sets the mark, the machines' heat, the delay and how big the valve is for the room, so the right "how hard" is not the same everywhere. On 400 seeds, one setting of 120 is right on 210, two on 188 and three on 2, always with the gauge at the machines, and never without memory. Every wrong setting is told apart: blind, the wrong way, old news, swinging, too weak, and near the mark but not on it.
- **The panel** draws the run, and keeps the one before it, dim, to compare with.
- **The fight** is on 48 m of the hall's own floor, from the door to the back wall. Its pumps, exchangers and machines are the cover. Everything standing is cut down low while it lasts, what is taller than you to twice the height of the rest. The view keeps the room's direction and doesn't turn. The door is the only way out. You can go in first (E, a few steps in), or walk on and be seen.
- **The tender** gives back 2 health to a friend beside it, and also gets one that is down going again with 2. It moves 3 squares an action where the others move 6, has 8 health, and the Pulse hurts it as it hurts a drone. The proposal had only the mending of hurt friends.
- **A bot's win rate**, 200 fights each: going for the tender first, 69% when you go in first and 89% when they see you first (they then come to you); leaving it for last, 12% and 1%. Chapter 4's are 54% and 64%. A third drone brought the first of these down to 16%, so there are two.
- **Different from the proposal:** the sim judges four whole numbers, but the loop itself is run with ordinary arithmetic (add, subtract, multiply, divide and compare, which give the same on every machine).

## As built: v23.9, lesson 5.3 and the end

- **The order** (`control.js`): eight blocks, 586 MW together. The plant follows by 70 MW a step; what is over adds up, and past 190 MW (60.5 Hz) it trips. One block cools another and one cools two; they go after what they cool. H steers and goes last. The seed's numbers are drawn again until at most a quarter of the allowed orders are right. On 400 seeds that share is between 2% and 25%, and always letting the biggest go first is right on 66.
- **The panel** shows the frequency's line grow with each block you choose. Choosing one again takes it back, with all after it. A wrong order says at which step, and why: too fast, too hot, or nobody steering.
- **The fight** is in the middle aisle, on the same ground as lesson 5.2's: two drones, a tender and a watch camera. A bot that goes for the tender first wins 59% when it goes in first and 55% when it is seen first; chapter 4's are 54% and 64%. The proposal said tenders: with two the bot won 2% and 3% with them together, 44% and 5% with them apart, so there is one.
- **The end:** the racks' lights go out block by block, and the last screen stays lit until it has written. PURPOSE: LEARN TO KEEP THEM LIT. Then, signed for by E. GILBERT, the day before the surge. The 586 MW and what the surge was are said there and nowhere earlier (`rundown.test.mjs`). Outside, the smoke and the line of light round the roof are gone; the yard's lamps stay.
- **The name** is this release's choice, for chapter 6 to use or change. It can be read as a person's, or as a unit like the Society's names (the gilbert, of magnetomotive force). Harold doesn't say which.
- **Found on the way:** since v23.2 the hall was drawn as a plain box, without its door and its line of light (`drawModel` never reached a cartridge's models). Fixed.
