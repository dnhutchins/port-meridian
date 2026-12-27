# People: a new set of detailed models

Status: **agreed 2026-12-26** (the player first, then stop for the owner; realistic like the cars; the same outfit, done properly). **Release 1, the player, is built (v25.8); see "As built" at the end.** The measurements below were made against v25.7.

The owner: "Lets see if you can get the people models as good as the car models now. Still not very realistic at all. The player even kind of looks like he has a full diaper swinging there."

## Why they look as they do

- **The diaper.** The hips are a rounded shell of their own that hangs 23 cm below the hip joints. It follows the pelvis alone, so both legs swing past it. Every body has it (`legs` in `make-people.mjs`).
- **A person is about fifteen separate tubes and balls pushed into each other.** Nothing joins them: arms sit beside the chest with a ball on top, the neck is a pipe, thighs start inside the hips. When a joint bends, one tube slides through another.
- **The face is stuck on.** The skull is an egg; eyes, nose and lips are small ellipsoids on it. There are no sockets, cheeks, brow or jaw. Hair is a cap with a straight edge.
- **Clothes are the body in another colour.** No folds, thickness, seams, or gap at a cuff, hem or collar.
- **Proportions.** The arms are nearly as thick as the legs, hands are mittens, and there is no shoulder slope.
- **Everything has one finish.** Skin, hair, denim and leather all shine alike, and the files have no baked corner shading.
- **The skeleton is stiff:** 16 bones, with no waist, collarbone or toes. The feet aren't held to the ground.

| Triangles as worn | Player | Passer-by in a top and trousers | The coupe, for scale |
| --- | --- | --- | --- |
| Close | 3,094 | about 2,900 | 29,400 |
| Far (from 36 m) | 743 | about 650 | 1,842 |

## The method

1. **One body.** The figure is described as solid forms (ribcage, pelvis, muscles, joints) that melt into each other, and one closed surface is taken from the whole. There are no seams at the shoulder, hip or neck because there are no separate parts. It is built with the arms held a little out, so the armpits are clean.
2. **Weights from the same description.** Each point follows its nearby bones smoothly. The crotch and seat belong to the pelvis and both thighs.
3. **Clothes grown from the body.** A garment is the body's surface moved out and given its own cut, thickness, hem, and folds where cloth really gathers: elbow, knee, waist, ankle. Skin that is covered is left out of the picture, so it can't poke through.
4. **A sculpted head:** brow, sockets with lids over real eyeballs, nose, cheeks, lips, jaw, ears. Hair is a volume with locks and an uneven hairline.
5. **Hands with fingers,** in a relaxed curl. Boots and shoes with a sole, a heel and laces.
6. **Finish by material:** skin, hair, denim, knit, leather, each with its own shine and a fine weave worked out in the shader. The baked corner shading the vehicles have.
7. **A better skeleton and walk.** A waist, collarbones and toes. Heel strike, roll and push-off, hips and shoulders turning against each other, and a foot that stays where it lands.

It stays plain JavaScript with no new dependency. The files are generated and checked against their generator, as now.

## Levels

| Level | Distance | Triangles | Who |
| --- | --- | --- | --- |
| Close (new) | to 8 m | up to 15,000 | the player always; whoever you talk to |
| Middle | 8 to 36 m | about 4,000 | near passers-by |
| Far | from 36 m | under 800 | as now |

These are targets. How many people are usually near still has to be counted in a busy street.

## What must not change

- The simulation, the generator (51), saves and the story. This is drawing only.
- A person's height, where the feet, hips, hands and head are when seated, and the vehicle roofs checked against them (`people.test.mjs`, `cars.test.mjs`).
- What each person wears and their colours, chosen from their seed.
- The built-in figures stay as the fallback.
- Nobody is modelled on a real person.

## Releases

1. **v25.8 The Player.** The builder, the new body, the player's head, hands and clothes, the finish, and the hip repair for everybody. **Stop here for the owner to judge the look and the frame time.**
2. **v25.9 Passers-by.** Several bodies and faces, ages and builds, every garment and hair, middle and far levels. (The owner, 2026-12-26: the models first, then the movement. The new joints went in here, so no model has to be made twice.)
3. **v25.10 The Cast.** Harold and the other named people get faces and clothes of their own; police uniforms with no real force's badge.
4. **v25.11 The Walk.** Standing, walking, running, turning and sitting: weight, less stiffness.

## Done when (each release)

- The people and vehicle tests pass, with the people tests extended: one closed surface, no body showing through clothes in any pose, triangle limits.
- `people-shots.mjs` before and after: four sides, every pose, faces, night, rain, and each change of level.
- Frame time before and after on the Intel HD 4600 here, and F3 on the owner's RTX 3080 Ti.

## As built: v25.8, the player

- `dev-tools/figure.mjs` is the builder: forms as signed distances, joined smoothly; the surface taken on a grid and thinned by quadric error; normals, colours and weights worked out from a corner's place afterwards. `dev-tools/player.mjs` is the figure, a table of pieces (`PIECES`). Making both files takes about 11 s.

| | Triangles | File |
| --- | --- | --- |
| `player.glb` | 15,237 | 401 KB |
| `player-far.glb` | 882 | 31 KB |

- **Slightly over both targets** (15,000 and 800).
- **The rest pose has the arms out** (`ARM_OUT` in `people.js`), for the player's rig only. The player's shoulders are narrower, and higher when standing (`PL_SH`); seated, the hands come to the wheel as before.
- **The finish** travels in the vertex colour's alpha (255 less its number; `FINISH` in `player.mjs`). 0 is plain, which the older bodies are.
- **What it costs,** on an Intel HD 4600: about 2 to 3 ms with the player in view, near the noise of the measurement, and about 22 ms with ten of them. Passers-by therefore need the middle level.
- **Everybody's hips** end at the crotch and give way to the thighs. A test holds this for every file.

## As built: v25.9, passers-by

- `dev-tools/passersby.mjs`: four bodies as measures (`BODIES`), eight faces (`FACES`), and one table of pieces. `make-people.mjs` runs a process a body; all of it takes about 40 s. `people.json` keeps a mark of what the files were made from, so the quick check sees at once that they are out of date; the full comparison is a long test.

| As worn | Close | From 8 m | From 36 m |
| --- | --- | --- | --- |
| Triangles, the largest outfit | about 12,000 | under 3,800 | under 950 |

- **Over the design's targets for the lesser levels** in some outfits only.
- **A shirt is one form taken in two pieces,** the trunk and the sleeves, because sleeves may be skin or cloth. The bare legs stop just inside a skirt, which follows the thighs almost wholly.
- **Shoulders are the model's own** (`FIGS` in `people.js`, passed to the poses as `fig`). The built-in figures keep theirs.
- **21 bones** instead of 16: `waist`, `clavicle_l/r`, `toe_l/r` are placed from their neighbours until the walk is made.
- **A look may name its `body` and `face`** (the story does for the four people its text calls he or she).

## As built: v25.10, the cast

- `dev-tools/cast.mjs` is a table: a body between the lighter and the heavier one (`stout`), a face, and what they `wear`. The forms are in `passersby.mjs` (`upper`, one shirt, jacket, vest and cardigan with options, and `wardrobe`).
- **Thirteen files at three levels:** eleven people, `officer-a` and `officer-b`. A close file is up to about 14,000 triangles as worn. All of it is drawn, with one of its heads.
- `people.json` lists them under `cast`, apart from `people`: the game fetches those at the start and these when first drawn (`CASTING` in `game.js`).
- **Which body each has** is new: the story's words call only Harold, Ohm and Henry he and Farad she, and still do. Joule, Hartley, Candela and Shannon are on a woman's body; Baud, Pascal and Gilbert on a man's.

## As built: v25.11, the walk

- `apps/client/src/gait.js`. `gaitOf` remembers a little of each person between frames (how far into walking, the pace, the heading drawn, how far fallen); `movingJoints` gives the bones. The built-in figures, the seat and the lying pose keep `people.js`'s formulas, and the walk blends into the last two.
- **The feet come first.** A stride's length is the simulation's own (`strideRate`), so the ankle's path backwards while a foot is down follows from it. The foot turns about the ball or the heel, the pelvis is set no higher than the legs on the ground reach, and each leg is solved from hip to ankle.
- **A pace is a mix,** by speed: how long a foot is down (`DOWN`), and the amounts for a walk, a run and a sprint. There are no recorded animations.
- **A person's own:** which foot stands ahead, how the arms hang, when they look about, all from their seed.
- **Left as it was:** the simulation still turns people at once and keeps a walking speed for those who wait; the drawing works around both (`paceOf`).
