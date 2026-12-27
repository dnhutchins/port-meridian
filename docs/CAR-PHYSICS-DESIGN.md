# Car physics, rollovers and explosions

Status: **agreed 2026-12-27.** **Built in v25.15; see "As built" at the end.**

What the owner asked for: cars that can roll over and tumble as in the open-world games of the early 2000s, by ordinary physics and not by special moves; a car that has rolled over catches fire, and explodes 4 to 5 seconds later.

## How a car works now

- It is a point with a heading. `stepVehicle` turns the heading and pulls the speed after it; `verticalPhysics` gives it a height and a fall.
- `pitch` and `roll` are for looks: read from the ground under the wheels and held to about 30 degrees. In the air the roll dies away by itself. So a car can't tip, land crooked or end on its roof.
- Hits (`moveAgainstWalls`, `collidePair`) are flat: they push and spin a car, and never lift it.
- At `damage` 1 a car is a dead wreck and you call a tow. Nothing burns.

## What plain physics would do to it

A car tips when it corners harder than gravity times half its track over the height of its weight. Measured with today's `stepVehicle` on a runway (world units a second, squared), with weights at real heights:

| | corners at | would tip at | |
| --- | --- | --- | --- |
| Compact | 552 | 250 | 2.2 times over |
| Sports coupe | 986 | 321 | 3.1 |
| Pickup | 454 | 235 | 1.9 |
| Delivery van | 433 | 210 | 2.1 |
| Box truck | 235 | 173 | 1.4 |
| Tow truck | 296 | 219 | 1.4 |
| City bus | 123 | 189 | stays up |

The game's tyres grip two to three times as well as real ones. With real weights, every car but the bus would fall over at the first fast corner. Either the grip comes down to a real car's, which makes all driving slower and wider, or the weight sits lower than in life. Games of that kind chose the second, and so does this design.

## The body

One rigid body for cars, the same rules for all of them, with nothing scripted:

- **State:** a place, a speed, a turning speed about three axes and an attitude, with weight and inertia from the type's size and `mass`. `a`, `pitch` and `roll` are worked out from the attitude, so what reads them now still can.
- **Four sprung wheels.** Each looks down from its corner, finds the ground under it (`playerGround`, so decks, ramps, overpasses and tunnels work) and pushes up like a spring with a damper. A wheel off the ground neither pushes, grips nor drives.
- **Tyres** drive, brake and hold sideways at each wheel, up to a limit set by the weight on it. Their strength is fitted to today's speeds, acceleration and turning, type by type.
- **The shell:** eight corners and the roof's edges hit the ground, walls, kerbs and other cars, and bounce, scrape and turn the body there. That is what makes a car tumble and what stops it on its roof or side.
- **The weight sits low,** set per type (`TYPES`). What tips a car is then what does so in life: a kerb or wall struck sideways, a hit in the side from something heavier, one wheel on a ramp, a slope, a crooked landing. Vans and trucks sit higher, and can also go over in a corner taken flat out.
- In the air, W/S and A/D nudge the car's attitude a little, so a jump can be saved.

**Which cars.** Yours, police and racing cars, and any car that has been hit, pushed or is falling. Traffic keeps following its road as now until something touches it, and then becomes a body. A body that has come to rest goes to sleep. Aircraft and towed cars stay as they are.

**What must not change:** top speed, acceleration, braking and turning on flat ground, within 5%, so jobs, races, chases and the story play as they did; the generated world; the same inputs giving the same result.

## Over, fire, explosion

1. **Over:** on its side or roof with no wheels holding it, and nearly still, for 0.7 seconds. A car that rolls and lands on its wheels drives on.
2. **Fire:** smoke, then flames from the bonnet, with their own light and sound. It can't be put out. Whoever was driving traffic climbs out and runs, and people near by run too.
3. **Explosion** 4 to 5 seconds after the fire starts: a flash, a fireball, black smoke, flying parts, a bang that arrives later the farther you are, and a shake of the camera.
   - It throws what is near: cars (which may roll over in their turn), street furniture, people.
   - A car right beside it is wrecked by it and catches fire itself, with 4 to 5 seconds of its own. So a car park can go up one after another.
   - Buildings aren't hurt.
4. **The wreck** is a burnt shell, solid, still burning a little for a while. It goes once nobody is near.

You can get out while it lies on its roof (E), and should. In Cops & Robbers an explosion you caused is a crime the police come for.

A car you own isn't lost: it is back at the garage, at the price of a full repair.

## What the owner decided (2026-12-27)

1. **Handling stays as it is:** the weight sits low.
2. **Caught in the blast,** the screen fades and you wake up on foot a few streets away, some cash poorer. Farther out you are only thrown. No health bar.
3. **A car smashed up without rolling over** (`damage` 1) catches fire and explodes the same way, in place of most dead cars and tows.
4. **Everywhere,** the story too.

## Releases

(Planned as two; the owner had asked for both together, so they came out as one, v25.15.)

1. **Weight:** the body, the wheels, the shell; rolling over, tumbling, other cars and walls; the camera and the driver's view upside down; getting out of a car on its roof. `physics.js` gets a file of its own for the body (`car-body.js`).
2. **Fire:** over, fire, explosion, the blast, chains, the wreck, the police.

## Checking

- Tests that drive every type and compare speed, acceleration, braking and turning with v25.12.
- Tests that it tips when it should (kerb, ramp on one side, side hit, slope) and not when it shouldn't (flat out in a corner on tarmac, in a compact, coupe or pickup).
- Many cars driven at random through a town, as after v23.6: none falls through the ground, gets stuck in a wall, flies off or never comes to rest.
- `chase.mjs`, `jobs.mjs` and `story-record.mjs` before and after, and the time a tick takes with a chase and a burning car park.
- What only the owner can judge: how it feels.

## Risks

- **Driving feel.** Numbers can match and it can still feel different. Expect a round of tuning after release 1.
- **Everything that parks, tows, races or chases** leans on the present model. It is the largest change to the simulation since the engine was split off.
- **Time per tick.** A body costs several times what a car does now. Sleeping cars and traffic on its road keep the number small, but a pile-up is the worst case and has to be measured.

## As built (v25.15)

- **A car has a body only while it needs one.** The design said the same model for yours at all times. With all four wheels flat, the old code moves it still: its handling is then not within 5% of what it was but exactly it, and a tick costs what it did. The body's tyres follow the same rule, so nothing is felt as one takes over from the other.
- **Rolling, measured** (car to car, broadside): a compact struck by a compact goes over from about 70 km/h, by a truck from about 60; a van hardly ever by a car.
- **On its own:** 14 cars driven hard along the roads by the police's driver, 63 minutes in all, rolled over 0 times. Driven at random at full speed, about one car in six within 25 seconds. (Measured again for v25.18, starting on streets with kerbs: 203 of 480 with the old kerbs, 64 with the new.)
- **Straight off a stunt ramp** a car lands on its wheels; the air steadies it a little, as it does in life. With one side on the ramp about half go over.
- **People aren't drawn in a tipped car:** the figures only stand and sit upright. They are there again once out of it.
- **Kerbs** tripped a car from about 38 km/h sideways, and rolled most at 70. **Since v25.18** (`KERB`) a wheel sliding into one loses a tenth of its sideways speed, with nothing to tip the car; tripping begins at 80 km/h and is whole at 130. Slowing and tipping are separate on purpose: as one push, even a mild kerb started a roll.
- **Not done:** wheels that come off, bodywork that bends, aircraft that burn, fire engines, putting a fire out, damage to buildings and fences by the blast.
