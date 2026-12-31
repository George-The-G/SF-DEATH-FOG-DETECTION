# Gear test bench

Slow, detailed models of the parts of a skateboard, run offline, and the tables the game reads from them. The live game never runs these models. Plan and order of work: https://claude.ai/artifact/KM1xNktWmidiSUKz2kQy15

`tools/gear-test/` is a different tool: it rides the live physics and says what each setting does there. Use both: the bench says what a part should do, the gear test says what the game does with it.

```
node tools/gear-lab/lab.mjs wheels                      George's reference wheels side by side
node tools/gear-lab/lab.mjs wheel snakes75              one wheel: patch, the whole curve, how hot it gets
node tools/gear-lab/lab.mjs sweep duroA 73,78,83,88     one property from low to high, all else left alone
node tools/gear-lab/lab.mjs check                       do the wheels behave as George reports?
node tools/gear-lab/lab.mjs live usual                  a wheel in the numbers the live game uses, beside the game's own rules
node tools/gear-lab/lab.mjs table usual --out t.json    side force over slip angle, load and speed
node tools/gear-lab/calibrate.mjs                       where the three calibrated numbers stand
```

## Built so far: urethane, road friction, wheel

| File | What it models | From |
|---|---|---|
| `urethane.mjs` | Stiffness from durometer, energy lost from rebound, both at any rate of working and temperature. Read its head before using it for bushings: slow damping rests on a guess | Gent's hardness relation, rebound and loss tangent, WLF time and temperature shift |
| `friction.mjs` | Friction of urethane sliding on a rough road at a pressure, sliding speed and surface temperature. Hysteresis from the road's texture kneading the surface, adhesion where it really touches, and the heat of sliding that takes both away | Persson's rubber friction theory, Grosch's adhesion, heat partition after Blok and Jaeger |
| `wheel.mjs` | Where the load sits across the running surface (lip shape, core size and set, side force leaning on the leading lip), then side force at any slip angle, load and speed: each bit of the surface sticks until the road can't hold it and then slides | Hertz contact, the brush model of tire mechanics, radiation damping after Rice (1993) |
| `wheel3d.mjs`, `wheel3d_store.mjs`, `tables/wheels3d/` | The urethane between core and road as one piece of rubber in 3D: where the load sits across the wheel at any load and side force, lips, overhang and core set included. `wheel.mjs` reads it for every shape that was solved | Finite elements at large deformation with contact and friction (`solid.mjs`, built for the bushings), checked against Hertz's line contact |
| `core3d.mjs`, `core_shapes.mjs`, `core3d_lab.mjs` | A whole wheel with a drawn core that bends: diameter, width, set, valleys, ribs, plastic, spokes. See "Core shapes". `wheel.mjs` doesn't read it yet |
| `summary.mjs` | A wheel's numbers as a rider asks for them, and in the form `compileWheel` in the live game uses | |
| `warm.mjs` | How warm the urethane is through a ride: heat from sliding, holding and rolling, soaking in, cooling to road and air. Command `warm_lab.mjs` | Carslaw & Jaeger (conduction), Hilpert (air); depth of the inner heat and the cooling are guesses |
| `board.mjs` | The whole board in a steady turn: both trucks in 3D on their solved bushings (`truck.mjs`), four wheels each with its own load, the rider's weight where his feet put it (`mass.mjs`), and the load the turn's own drag moves to the front wheels. Radius, slip of each end, what the feet hold, which end lets go first. Command `board_lab.mjs` | Steady-state cornering of a two-axle vehicle (as in Gillespie, *Fundamentals of Vehicle Dynamics*, ch. 6), with this bench's own parts |
| `board_time.mjs` | The whole board in time, seen from above: it runs along and across its own length and turns, with its own weight and turning weight, on the same trucks and wheels. How it answers a lean; a slide twisted out, held and let back. Command `board_time_lab.mjs` | Planar motion of a two-axle vehicle (Gillespie ch. 6; Pacejka, *Tyre and Vehicle Dynamics*, ch. 1), with this bench's own parts |
| `wobble.mjs` | Speed wobble: whether a small shake of a board rolling straight dies or grows, by speed, and how fast it swings. The deck leans on its trucks, the rider above the deck on his ankles, the wheels slip. The rider is a passenger, or rights himself with his ankles some time late. Command `wobble_lab.mjs` | Hubbard, *Lateral dynamics and stability of the skateboard*, J. Appl. Mech. 46 (1979); Kremnev and Kuleshov (2008); Varszegi, Takacs, Stepan and Hogan, J. R. Soc. Interface 13 (2016), https://pmc.ncbi.nlm.nih.gov/articles/PMC5014061; Stepan, *Delay effects in the human sensory system during balancing*, Phil. Trans. R. Soc. A 367 (2009), for an upside-down pendulum held by late reactions |
| `moving_lab.mjs` | Every setting, the drawn ones too, through linked carves, bumps under one wheel and a shake, as small swings of the board in `wobble.mjs`. Bushings and wheels in their quick forms. What it found beside the game: `tools/gear-test/README.md`, "While things change" | |
| `against_live.mjs` | The bench beside the game as it rides today: the same boards and rides, read from a file `tools/gear-test` saved | |
| `live_wheels.mjs` | The wheel table the live game rides on: makes it, writes the game's copy, shows wheels by the game's rules and as ridden, and rides the far ends | |
| `live_trucks.mjs` | The solved bushings the live game puts its trucks together from: writes the game's copy, shows what each setting does | |
| `reference.mjs` | Wheels George knows, with makers' sizes, and his reports as checks | Makers' pages, George |
| `table.mjs` | The shared form of every result table, and its reader | |

Units are SI inside (m, N, Pa, m/s, C). `y` across a wheel is positive toward the board.

The deck and the feet on it have their own guide, [DECK.md](DECK.md), and their own command, `decklab.mjs`.

What every part weighs, and weights bolted under the deck: [MASS.md](MASS.md), with the command `mass_lab.mjs`.
So does the truck: [TRUCK.md](TRUCK.md), `truck_lab.mjs`.

Bushings, washers and seats: [BUSHINGS.md](BUSHINGS.md), `bushing_lab.mjs`.

## Where each input comes from

Every constant in the code carries one of these.

- **[MEASURED]** sizes makers print: diameter, width, contact patch, durometer, and the core's set where given in millimetres. Lip radius, core size and the other sets are guesses.
- **[LIT]** published relations: Gent (1958) for durometer; rebound = exp(-pi tan delta); WLF; [Persson 2001 and 2006](https://arxiv.org/abs/cond-mat/0605273), [Persson on tires](https://arxiv.org/abs/1007.2713); Grosch (1963); Johnson, Contact Mechanics; Pacejka, Tire and Vehicle Dynamics.
- **[RIDER]** George's reports, in `reference.mjs`, each marked by how much a pass is worth: `predicted`, `fitted`, `calibrated`, `hardness`.
- **[GUESS]** our own estimates. The large ones:
  - Rebound of every wheel. No maker prints it. "Very high" is read as 0.88, SSF Pro as 0.84, "lower" as 0.6.
  - The road: texture of asphalt as in tire papers, not a San Francisco street.
  - Three numbers for how urethane sticks to stone and how hot a touching spot gets (`SHEAR`). `calibrate.mjs` sets them so that the game's usual wheel grips as it does in the live game (limit 1.10 for 1.08, slide 0.53 for 0.53, with the wheels solved in 3D; set on the strips' springs after the corrections of PR 379 and left there) and so that one of George's reports holds. Most of the grip, and all of what rebound does to the limit, comes from these.
  - Where hot urethane starts to smear, 80 to 200 C (`SMEAR`).
  - How long the stress of the running surface's shear wave lasts (`FADE`).
  - For shapes that were not solved in 3D: how soft a lip with no core under it is (`HANG`), and how much of the tipping moment of the side force the road's pressure carries (`ARM`). For solved shapes: core size, straight side walls, a level axle.
  - How much more the mold release skin holds (`SKIN`, 1.08). That it holds more is George's.
  - How the loss of a urethane splits between a part that is the same at every rate and a part that grows with rate (`tail`). This is the handle for formulas that feel different at equal durometer and rebound.

Nothing has been measured on a real wheel yet. `MEASURE.md` describes what George can measure at home and what each number would replace.

## Found with the wheel model, 2026-12-29

All at 233 N on a wheel and 10 m/s, on the reference asphalt, with the load across the wheel from the 3D solve (below). "Limit" is the most side force over the load, "slide" the same at 40 to 60 degrees of slide.

`lab.mjs check` sorts George's and the maker's reports by how much a pass is worth:

| Kind | Holds | Reports |
|---|---|---|
| predicted: comes out of shape, material and heat | 2 of 4 | Holds: 75A Snakes lose least between limit and slide (limit over slide 1.74; 82A Snakes 1.94; 82A of lower rebound 2.63). 82A Snakes are icy (slide 0.40 against 0.58). These two are nearly one statement and depend on the calibrated `spot`. Fails: round lips hold less than square ones. Fails: 82A Snakes hold more at the limit than 75A (model 0.77 against 1.00) |
| fitted | 1 of 1 | An 82A wheel of lower rebound grips more than 75A Snakes |
| calibrated: follows from the fitted number and guessed rebounds | 2 of 2 | It also grips more than 82A Snakes. SSF Pro grips a little more than SSF |
| hardness: follows from harder being stiffer | 2 of 2 | 82A passes on more vibration, and holds a line more firmly before the limit |

So the model has passed two real tests and failed two. It is not yet shown to be right about wheels.

What it says, with that in mind:

- **Rebound** moves the limit, not the slide: 0.55 holds 1.43 and slides at 0.56, 0.9 holds 0.88 and slides at 0.49. A lively wheel therefore loses less when it lets go. How much the limit moves is the calibrated `perLoss` (see `calibrate.mjs`): Persson's hysteresis by itself gives under a tenth of the grip, and with `perLoss` 0 rebound changes nothing at the limit. So this is George's report fed back, not a finding.
- **Hardness** moves both: 73A holds 1.29 and slides at 0.74, 88A 0.74 and 0.29. Harder lets go at a smaller angle (9 against 21 degrees) and is 1.6 times as stiff near straight.
- **Core set**, solved in 3D for the usual wheel: on the outside wheels of a turn an offset core (set 1) holds 1.11, half offset 1.10, centerset 1.06, inset (-1) 0.97. The inset one lets go later (21 to 23 against 15 degrees) and slides at 0.55 to 0.59 against 0.52 to 0.53. On the inside wheels the road pushes the other way, so there it is the other way round: offset 0.97, inset 1.11. Across an axle the set therefore nearly cancels; what is left goes with the outside wheel, which carries more: offset a little more grip and a sharper let-go. Near straight both ends are softer than the middle (7.4 and 7.2 against 8.8 per radian). The reason in the solve: side force moves the load onto the leading lip, and a lip with no core under it spreads that load while a lip on the core takes it on a narrow band. The strips' springs had it the other way round (1.08, 1.12, 1.13). Riders say sideset wheels slide easiest; the model does not show that, and its core's width is a guess.
- **Slow slides grab.** Below about 6 m/s a sliding bit of the surface does not slide smoothly: the road takes hold of it, drags it along and lets it snap back, several times on its way through the patch. That is why a slide holds 0.93 at 4 m/s and 0.53 at 10 m/s. Riders know slow slides as grabby; nothing was fitted to that, and nothing has measured it.
- **Contact patch, diameter, core diameter** hardly change grip. Diameter changes rolling resistance.
- While sliding, the surface runs at 100 to 150 C and the slide is limited by heat. That is why the slide depends on pressure (hardness, patch) and little on rebound.

## The wheel in 3D

`wheel.mjs` by itself cuts the running surface into strips that each stand on springs of their own. A lip then knows nothing of the urethane beside it, so lip shape could not matter. `wheel3d.mjs` solves a slice of the wheel as one body instead: urethane bonded to a rigid core, pressed on a flat road and pushed sideways while the road holds it. From that come tables of where the load sits across the wheel, for any load and side force. The sliding itself stays with `wheel.mjs`, which reads the load from the table where a shape was solved.

    node tools/gear-lab/wheel3d_lab.mjs show usualRound --side 0.8     the load across the wheel, the road pushing with 0.8 of the load
    node tools/gear-lab/wheel3d_lab.mjs solve '{"patch":0.06,"lip":"square"}'   solve a new shape: about 13 minutes on four cores
    node tools/gear-lab/wheel3d_lab.mjs hertz                          the check against the textbook
    node tools/gear-lab/lab.mjs wheel usual --strips                   any wheel command with the old springs, to compare

One table serves every durometer and rebound of a shape, because the solve is in units of the urethane's stiffness. The seven shapes of the reference wheels are solved and stored. A shape that was not solved falls back to the strips' springs, and the commands mark it with `*`.

**Checks.** A plain cylinder on a plane has Hertz's contact length within 4 % and his peak pressure within 4 % (a core 26 mm below makes it a little shorter and harder than on endless rubber). Blocks of 0.5 mm in place of 0.8 mm at the lips move the load across the wheel by under 2 %. Seven layers in place of five make the wheel 3 % softer. Reading between the solved loads and side forces is off by about 1 % against a direct solve. The bushings' results are unchanged by what was added to their solver.

**What it shows**, usual wheel, 233 N:

- Rolling straight, the load sits over the core. A lip that overhangs the core carries little: 4 mm out from the core's edge the surface carries half of what the middle does, 8 mm out a quarter, past 11 mm under a tenth. A core set half way to the board, 8.5 to 9 mm from the middle, moves the load's middle 6.5 to 7 mm toward the board.
- Side force moves the load onto the lip that leads, and the other lip lifts off the road. At 0.8 of the load the leading edge carries the highest pressure of the whole wheel and the last 5 to 8 mm on the other side carry nothing.
- **Lip radius by itself still does almost nothing.** Square (1.5 mm) and round (9 mm) lips on the same wheel hold 1.10 and 1.10 and slide at 0.52 and 0.53, and at 90 and 500 N they are as close. The strips' springs had said the same; now it is no longer for want of the urethane beside the lip. Both have their core at the same place, 9.0 mm toward the board (`set` is counted by the wheel's whole width in the slice as in `strips()`; until the review of PR 427 the slice counted it from where the solved outline ends, which put the square wheel's core at 6.1 mm). What the radius changes is how much of the load rides on the lip's rounding: 1, 2 and 0 % for square lips rolling straight, at the limit and sliding, against 5, 9 and 4 % for round ones.
- That share is what **mold release skin** on the lips can act on (George: skin holds a bit more than broken-in urethane, and a stone ground wheel with skinned round lips slides differently until the lips are broken in). `"skin": "lips"` or `"all"` on a wheel gives the skinned strips `SKIN` (1.08, the size is a guess) times the grip. With under a tenth of the load on the lips that is under 1 % of the wheel's grip; skin all over gives 7 % more at the limit and 8 % more in the slide. So either skin holds much more than a bit, or a real wheel rides its lips more than this one does. See "Open".
- Against the strips' springs the limit comes at a smaller angle (15 against 21 degrees), the wheel is stiffer near straight (8.5 against 8.0 per radian) and about a third as stiff straight down (453 against 1274 N/mm): the old springs knew the contact, not the urethane behind it. In the solve the load grows with the sink to the power 1.3, between a flat punch's 1 and a ball's 1.5, and the spring is that curve's slope at the load.

**Guesses in it.** Side walls are straight from the lip to the core's edge. The core is `wheelOf`'s 40 by 30 mm unless given: how far a lip overhangs it decides more than the lip's radius, and no maker prints it. The axle is rigid and level, so the wheel never tips. The road in the solve holds with a friction of 1.5, and the core is pushed up to 3 to 4.5 mm. That reaches a side force of 1.1 to 1.2 times the load on a lightly pressed wheel, 0.9 at about 400 N on the usual wheel and 0.7 at 800 N. Past that the load stays where it was at the last solved push, so for heavy loads and soft wheels near their limit the lean on the leading lip is cut short. Loads beyond the solved ones (about 160 to 830 N on the usual wheel) are scaled from the nearest.

## Core shapes

`core3d.mjs` solves a whole wheel with a drawn core: urethane bonded to plastic that bends too, held at its two bearings, pressed on the road and pushed sideways. It splits the round wheel into waves round the axle, so that each is a flat problem on the cross section. A wheel takes about ten seconds instead of 13 minutes, and valleys, ribs and thin edges can be meshed finely. The price is small strain: no large bending of the urethane. The outer and the inner lip may differ: give `patch`, `lipR` or `lipThick` as a pair [outer, inner] (`ride()` and `compare` take one value for both sides).

    node tools/gear-lab/core3d_lab.mjs compare [name ...]   the cores in core_shapes.mjs side by side (two minutes for all)
    node tools/gear-lab/core3d_lab.mjs spokes               over a spoke against between two, solved all the way round (a minute and a half)
    node tools/gear-lab/core3d_lab.mjs mesh base            the same wheel on finer blocks
    node tools/gear-lab/core3d_lab.mjs against usual        a reference wheel beside the 3D slice's table
    node tools/gear-lab/core3d_lab.mjs strips out.json      load on every point across the width for 14 wheels, as in tables/core_strips.json (a minute)
    node tools/gear-lab/core3d_lab.mjs sizes out.json       how much a wheel gives by size, width, place and form of its core: 70 wheels, as in tables/core_sizes.json (two minutes)
    node tools/gear-lab/core3d_lab.mjs draw cores.svg       cuts through wheels in a hard corner

**Checks.** Against the stored tables of the 3D slice (large deformation, rigid 40 x 30 mm block; 11 of the 13 shapes, review of PR 537): straight down it carries 2 to 5 % less at 0.4 mm of sink, 3 to 7 % at 0.9 and 6 to 11 % at 1.6; side force is off by at most 4 to 11 % of the load depending on the shape, cores off the middle most; the load's middle by up to 1.5 mm. At 233 N a wheel sinks about 0.6 mm. The other two shapes can't be solved here: their core is flush with one side, and a lip's rounding is followed for 60 degrees only, so the core reaches past the end of it. A separate 3D solver written for the review agrees within 2 % on closed discs, and the contact with the textbook's (Hertz) within 1 %. A thick tube on a rigid core comes out as the textbook has it within 1 %. Finer blocks (0.6 against 1.1 mm at the lips, checked on three cores) move the stiffness by up to 4 %, the lip's by up to 6 % and the load's middle by 0.1 mm. So differences of a few percent between two cores mean nothing. Nothing here has been compared with a real wheel.

**What it shows**: 72 mm wheel, 52 mm contact, 78A, 233 N; the core 44 mm across and 36 wide unless named. "Lip" is how hard its outer 8 mm are to press in when only they find road.

| Core | Wheel straight down, N/mm | Sideways, N/mm | Lip, N/mm |
|---|---|---|---|
| 36, 44, 52 mm across | 430, 544, 790 | 131, 155, 190 | 50, 52, 62 |
| 26, 36, 48 mm wide | 443, 544, 616 | 141, 155, 162 | 37, 52, 73 |
| 28 mm wide, lips 6 and 11 mm thick | 447, 501 | 141, 151 | 34, 48 |
| 46 mm wide, lips 6 and 11 mm thick | 611, 614 | 161, 162 | 68, 74 |
| valley 3 and 4.5 mm deep in the middle | 505, 491 | 149, 147 | 52, 52 |
| grooves 2 to 4 mm deep | 528 to 532 | 154 to 155 | 52 |
| edges raised, lowered 3 mm | 625, 505 | 171, 150 | 55, 51 |
| hard urethane (0.1 GPa), 1 GPa, aluminium | 425, 534, 554 | 130, 153, 158 | 46, 51, 52 |

- **Width holds the lips.** From 26 to 48 mm the lip gets twice as hard to push in. With a narrow core the lip's own thickness counts (34 against 48 N/mm); with a wide one it hardly does.
- **Diameter sets how the whole wheel gives.** From 36 to 52 mm it is 1.8 times as stiff straight down and 1.45 times sideways. The lip gains little until the urethane is thin.
- **Set moves the support**: a core 6 mm off the middle gives 74 N/mm at the lip it is near and 35 at the other.
- **Valleys, grooves and rim shape do little**: up to 10 % on the ride, nothing on the lips. What counts is how far out the core's edges reach.
- **Any firm plastic is stiff enough.** From 1 GPa to aluminium the wheel changes by 4 %. A core of hard urethane is 22 % softer than plastic. A 1.5 mm rim with only the disc under it loses 13 %, ribs under it bring that back.
- **Spokes.** Eight, or a closed disc with eight ribs, sink the same within 2 % over a spoke and between two, so the flat section with its spokes smeared round will do. Five spokes: 2 %, three: 7 %. On a 52 mm core with a 2 mm rim five sink 22 % deeper between spokes and three 46 % (the review's 3D solver, without friction: 44 %): a wheel that should hum. Those need the solve all the way round. What stands in the gaps is a ten thousandth of the plastic's stiffness: at a hundredth it is stiffer than the urethane and holds the rim up.
- **Grip hardly moves** (1.04 to 1.09, within what the friction law gives for any footprint). That law is known to miss what lips do ("Open", Lips), so this says nothing about a core's grip on the road.

**In a corner the way there counts**: one big shove or many small ones differ by 4 % in side force near the limit, because the sink is corrected after each shove (review of PR 537).

**In the game.** The board page offers five cores, their size, width and place, three surfaces and four middles. `GIVES` in `skater/hardware.js` and `FORM` in `skater/workshop.js` are fitted to `tables/core_sizes.json`: straight down a wheel gives as (ring - 5.7 mm)^0.46 / width^0.47, sideways as (ring - 1.9)^0.62 / width^0.27, ring being the depth of urethane; within 3 % on average, 11 % at worst. Before, the ride took the cube root of the ring straight down, which made a big core three times too little firmer. What reaches the ride: bumps, rolling, and how fast side force builds. All of it is small: from 34 to 54 mm 0.6 mph on dirt and 7 % more shimmy. The larger effect is wear: less urethane to slide through. Left out: a core off the middle (up to 5 % softer), and the hum of three or five spokes on a big thin core. Rings under 7.5 mm, so worn wheels, weren't solved for this. A valley also holds a little more urethane in the middle; the wear does not know that.

**Guesses in it**: the plastic's stiffness (2 GPa), rim, disc and rib sizes, how a side wall curves, bearings that hold the core rigidly. Core sizes a maker prints are in `core_shapes.mjs`. Not in it: large bending of a thin lip, warmth, the wheel tipping, a core that comes off its bearings. A drawing with a very steep step can turn a block inside out on a finer mesh; the solver then says so.

## Lips in the game
`lips_lab.mjs` solves the wheel as the board page draws it (72 mm, 78A, usual core made solid) with each of its four lips, on contact patches of 44 and 56 mm at 130, 233 and 400 N, at 10 m/s. Mean of the six against the beveled lip, on the same contact patch:

| Lip | most it holds | angle of it | sliding | load on the middle third |
|---|---|---|---|---|
| square | -3 % | +1 % | +1 % | -1 % |
| thin square | +0.4 % | -2 % | -1 % | +4.5 % |
| round | +1 % | -3 % | 0 % | -7 % |

- The angles are read from a flat top and scatter by some 5 %; there is no trend in them. Stiffness near straight is the same within 1 %.
- A round lip comes out ahead here only because its wheel is wider for the same patch. On wheels of one whole width, 57 mm (`same-width`), thin square holds most: at 233 N 2.6 % more than round and 3.7 % more than thick square. So George's thought, that a soft thin lip flexes to the road, is right in direction and small in size.
- `worn`: a round lipped wheel with 3 to 11 mm gone, its edge sharp and undercut, holds 2 to 4 % more at the limit and slides within 5 % of new on average (up to 10 % more at 233 N and above, less at 130). The game: 2 % less at the limit, 6 % more sliding at 11 mm.
- `SOLVED` in `site/v3/game/skater/hardware.js` holds the table, rounded. The beveled lip is the anchor: it rides as it always did, the others only differ from it by this.
- **What it can't show:** the strain is small, so no lip folds over; the friction law hardly cares where the load sits (Open, Lips), and no edge digs into the road. If real lips matter more than this, it is through one of those. MEASURE.md number 1 with two wheels that differ only in their lips would tell.

## Warmth carried from slide to slide

`warm.mjs` follows how warm a wheel's urethane is, from the surface inward, sector by sector round the wheel, through any ride. `wheel.mjs` takes the temperature the surface comes into the contact with as given; this works it out, so a slide is felt in the rest of that slide and in the next one. Asked for by George, 2026-12-29: a ridden wheel "heats up and slides easier due to being hotter", and rebound and durometer probably decide how fast.

    node tools/gear-lab/warm_lab.mjs slide [name] [--speed 10] [--deg 45] [--secs 1.5]   one slide, second by second, beside the live game's wheel heat
    node tools/gear-lab/warm_lab.mjs slide usual --deg 16 --secs 3                       held at the limit instead
    node tools/gear-lab/warm_lab.mjs again [name] [--rest 3] [--times 4]                 the same slide again and again
    node tools/gear-lab/warm_lab.mjs roll [name] [--speed 15] [--mins 5]                 minutes of rolling straight
    node tools/gear-lab/warm_lab.mjs wheels [--deg 16 --secs 3]                          the reference wheels side by side
    node tools/gear-lab/warm_lab.mjs loop [name ...] [--deg 50] [--secs 1]               into a slide and out again: breaking loose, sliding, hooking up

**Where the heat comes from.** A wheel at a slip angle takes side force times speed times the sine of the angle from the ride, and all of it becomes heat; that much is mechanics. `sideForce` now says where: `work` is friction between urethane and road, of which the wheel keeps `warm` (24 %, the rest goes into the road, which is always new under it), and `inside` is the rest, which left the surface as shear waves each time the road took hold of it and each time it snapped back, and is lost in the urethane. Rolling adds the rolling resistance times the speed, also inside.

**Where it goes.** Into the urethane by conduction, which is slow: a second reaches 0.3 mm, a minute 2 mm. To the road, each time a sector touches it, over the few percent of the patch that really touch. To the air.

**Checks.** A steady flow of heat warms the surface as Carslaw and Jaeger's half space does (29.8 C for 30.1 after 1 s, 51.8 for 52.1 after 3 s); the heat held equals the heat put in to four digits. Step sizes: a slide's end temperature moves by under 0.5 C with a quarter of the time step, twice the sectors, or an outermost layer of 4 instead of 10 micrometres. Nothing is compared with a real wheel: nobody has pointed a thermometer at one yet (MEASURE.md, number 14).

**Found** (usual wheel, 233 N, 10 m/s, air and road at 20 C; all untested):

- *A slide eases while it lasts.* At 45 degrees it starts at 0.55 of the load and is at 0.47 after 1.5 s, 14 % less, with the surface coming round 25 C warmer. At 18 m/s 18 % less, at 5 m/s 14 %. This rests on the wheel's 24 % share of the friction heat: with half that share it is 7 %, with 1.5 times 19 %, and with half of the heat going to the wheel 26 % (review of PR 433).
- *The next slide starts easier.* Three seconds of rolling later the surface is still 7 C warm and the next slide starts at 0.52; the fourth in a row at 0.50. With ten seconds between: 0.53, then 0.52. The surface cools fast at first, because the heat soaks inward, then slowly: 9 C left after 2 s, 6 C after 5 s.
- *Holding near the limit warms a wheel about as much as sliding, perhaps up to twice as much, above about 8 m/s, and from inside.* At 16 degrees the wheel takes 707 W from the ride; 263 W is friction on the road (64 W of it into the wheel) and 444 W leaves the surface as waves. A slide at 45 degrees takes 899 W, nearly all friction, 215 W into the wheel. So 508 against 215 W, if every wave is lost in the urethane. Two limits on that (review of PR 433). At 5 m/s it is the other way round: 259 W held, 460 W sliding at 45 degrees, where the surface still grabs and snaps. And a layer that returned every wave would lose only a third of the power inside at its limit, and holding would then heat as much as sliding (146 against 150 W). The truth lies between; the lost share stays at 49 to 63 % for `FADE` from 0.25 to 4. The surface, which grip reads, warms more slowly held than sliding: 13 C after 1.5 s against 25 C, and grip is 11 against 14 % less. Three seconds at the limit: grip falls from 1.10 to 0.93 and the urethane 1 mm down is at 29 C, where a slide leaves it at 20.5. That fade does not rest on the heat lost inside: with none of it lost inside and all of it friction heat, it is 19 % in place of 16.
- *Rebound decides the heat from holding and rolling; hardness and grip the heat from sliding.* At the limit, with every wave lost, the 82A wheel of lower rebound loses 553 W inside, the usual wheel 444 W, the 75A Snakes 351 W. Rolling at 15 m/s: 30, 22 and 14 W. Sliding at 45 degrees it is the other way round: the 75A Snakes put 191 W into the wheel through the surface and end at 51 C, the 82A Snakes 142 W and 43 C, because the softer wheel slides with more resistance.
- *A wheel warms up on a long roll.* Five minutes at 15 m/s: the usual wheel's surface is at 29 C and 36 C 4 mm down, the low-rebound 82A at 34 and 46 C, the 75A Snakes at 26 and 32 C, all still rising. The model then gives the usual wheel 1.00 at the limit for 1.08 cold.
- *Weather.* The same slide on a 5 C day starts at 0.59, on a 35 C day at 0.50.
- *A wheel hooks up with less than it took to break it loose* (`loop`: up to 50 degrees in 0.3 s, held 1 s, back in 0.5 s). It comes back warm, so the most it holds on the way out is 11 to 21 % under what it held on the way in:

  | | breaks loose | slides, start to end | hooks up | break / slide | hook / slide |
  |---|---|---|---|---|---|
  | Snakes 75A | 1.00 | 0.53 to 0.47 | 0.87 | 2.13 | 1.86 |
  | Snakes 82A | 0.77 | 0.38 to 0.35 | 0.68 | 2.23 | 1.96 |
  | 82A of lower rebound | 1.16 | 0.42 to 0.38 | 0.92 | 3.04 | 2.42 |
  | Reimer purple | 1.01 | 0.54 to 0.49 | 0.90 | 2.06 | 1.83 |
  | usual wheel | 1.10 | 0.50 to 0.45 | 0.92 | 2.41 | 2.02 |

  "Break / slide" is how much is lost on letting go (George's icy), "hook / slide" how hard the wheel takes hold again when the board straightens (what throws a rider). The 75A wheels are lowest in both, the 82A of low rebound far highest: George's forgiving Snakes and his notably grippy 82A. This is the same ordering as limit over slide above, so it is not a new test; what is new is the size of the hookup, which no number of the bench gave before. Square and round lips come out alike (2.44 and 2.03 against 2.39 and 2.02). The table is at a constant 10 m/s. A slide that also slows the board hooks up nearer to what it broke loose with, because slow slides hold more: slowing from 10 to 5 m/s during the hold, the usual wheel hooks up 10 % under breaking loose and the Snakes 75A 6 %, and hook / slide falls from 2.02 to 1.62 (found in the review of PR 435, run again here).

**Beside the live game** (`board_sim.js`: a 0.6 mm skin over a core; its numbers are marked assumed there). `gameWarmth` runs the game's own formula through the same ride.

| | bench | live game |
|---|---|---|
| Share of the friction heat that stays in the wheel | 24 % | 20 % (`SKIN_SHARE`) |
| Surface after a 1.5 s slide at 45 degrees | 24.9 C warmer | 10.0 C |
| 2 s and 5 s after it | 8.9 and 5.7 C | 2.4 and 0.5 C |
| After 3 s held at the limit | 21 C | 10 C |
| What 10 C of warmth costs a slide | 6 % | 4 % |
| What 10 C costs at the limit | 8 % | 2 % |
| The slide above, start to end | 14 % less | 4 % less |
| Heat from rolling | 22 W at 15 m/s | none |

The share agrees, though both rest on the same textbook idea. The bench's surface gets hotter because 1.5 s of heat reaches 0.3 mm, not the game's 0.6 mm, and it stays warm far longer because the game cools its skin within a few seconds while the bench's heat is still inside the wheel. Each degree also costs more grip in the bench, most of all at the limit, where the game has the smaller effect. None of this is a reason to change the game yet: the bench's numbers are as untested as the game's. They say what to measure.

**Guesses in it.** How deep the heat made inside sits (`REACH`: it falls off over one contact half length; over half that, three seconds at the limit end at 0.89 instead of 0.93, over three times that at 0.97). How much of it there is rests on `FADE` and on how a held bit of surface snaps back in `wheel.mjs`. Cooling to road and air (`LOSE`): with none the same three seconds end at 0.90, with three times as much at 0.97; over a few seconds cooling matters little, over minutes it decides. The rolling resistance, three times the live game's, sets the warmth of a long roll. Urethane's conductivity and heat capacity are textbook numbers for polyurethane, not a wheel maker's.

**Not in it.** Warm urethane being softer (only friction reads the temperature). A wheel that stops turning: square to its path it is taken to turn at 2 % of its speed, so a flat spot cannot form. Heat into the core and bearings, and out of the side walls. The road warmed by the wheel in front.

## The whole board in a turn

```
node tools/gear-lab/board_lab.mjs turn none --lean 2 --speed 8      one turn: radius, slip of each end, load on each wheel, what the feet hold
node tools/gear-lab/board_lab.mjs show [none single double]         each start board's handling in a few numbers per speed
node tools/gear-lab/board_lab.mjs what none --speed 8               one setting changed at a time
```

`board.mjs` is where the parts meet. It takes a build as the tuning page keeps it and a rider (weight, share over the front foot), and for a lean of the deck and a speed finds the steady turn: each end gives the side force that goes with the weight standing over it; its two wheels give that at some slip angle, each wheel read at its own load; each truck steers by its lean, its load and that side force; where the two ends then point is the turn. The acceleration is searched until it agrees with itself. Nothing here was tested on a real board.

**How the load gets to the four wheels.**
- *Between the wheels of one truck.* The bushings press the inner wheel down as the deck leans (`roll` of `truck.mjs`), and the side force, which acts at the road, a wheel's radius under the axle, presses the outer one down.
- *Between the axles.* Steered wheels' side forces point partly backwards, and wheels roll with some loss. The rider's weight is high over a short wheelbase (`high`, 0.9 m, a guess, on 0.54 m for the race board), so that drag moves load from the rear axle to the front: 23 N on the race board at 8 m/s and 0.65 g (2 degrees of lean), which leaves the front truck 132 N on its inner wheel and 396 N on its outer one, the rear 168 and 234. The side force each end must give stays with where the weight stands, so the rear has to hold more per load than the front. Which of the two stays put is the rider's doing: here his body stays and his feet press further forward; if he kept the press of his feet he would have moved back, and the rear would again give more side force per load. Certain is only that the two come apart by drag times height over weight. `--high 0` leaves this out.

**Checks.** At a crawl the radius is what the two axles point to, within 0.4 %. The wheel is read from a grid of 28 angles by 10 loads per speed (`sideForce` is too slow to ask thousands of times): off the grid it is within 1.1 % of the wheel model, and half the grid changes a turn's g by under 0.5 %. The four wheels carry the whole weight; what each end's wheels give at the slip found is the turn's pull on the weight over it; what the feet hold equals the moments of the four wheels' forces about the line under the soles (within 2 %; the review of PR 436 found the same from its own sum). The same truck at both ends under even weight, with `high` 0: both ends steer, slip and load alike. A board ridden in time (`board_time.mjs`, below) settles on the same turn within 0.5 % (0.3163 against 0.3165 g, 0.644 against 0.648) and spins where this model says no steady turn exists. 11 tests, `tests_js/game/gear_lab_board.test.mjs`.

**Found, the three start boards** (`show`; 200 lb, 60 % over the front foot). All of it is what the models say together, untested. The race board has ball pivots and ball guides on its kingpins; the two kick boards have trucks with cup pivots, taken as new: no play (numbers redone 2026-12-29 with trucks that hold their hangers, see below).

| | m/s | g per degree of lean | lean for 0.4 g | radius over the trucks' own | most it turns | what ends it |
|---|---|---|---|---|---|---|
| race board | 4 | 0.085 | 4.6 | 1.00 | 0.73 g at 7.1 degrees | rear lets go, it spins |
| | 8 | 0.317 | 1.3 | 1.10 | 0.80 g at 2.3 | rear, spins |
| | 14 | 0.746 | 0.5 | 1.34 | 0.85 g at 1.1 | rear, spins |
| single kick | 4 | 0.078 | 5.1 | 1.04 | 0.86 g at 9.3 | rear, spins |
| | 8 | 0.276 | 1.4 | 1.17 | 0.87 g at 2.7 | rear, spins |
| | 14 | 0.690 | 0.6 | 1.52 | 0.77 g at 1.1 | rear, spins |
| double kick | 4 | 0.081 | 4.9 | 1.04 | 0.92 g at 9.7 | rear, spins |
| | 8 | 0.284 | 1.4 | 1.18 | 0.96 g at 2.9 | rear, spins |
| | 14 | 0.684 | 0.6 | 1.54 | 0.84 g at 1.1 | rear, spins |

- *At speed a turn takes very little lean.* 0.4 g at 14 m/s is a radius of 50 m: the two axles together need 0.6 degrees of steer for it, which the race board gives at 0.4 degrees of lean without slip and 0.5 with.
- *Slip widens the race board's turn more the faster it goes*, by nothing at 4 m/s and a third at 14: the front slips a few tenths of a degree more than the rear, and at speed that is a large part of all the steer there is. Why the front: it carries 54 % of the weight, and in the wheel model a wheel's side force near straight grows far slower than its load (at 2 degrees of slip, 0.57 of the load at 50 N, 0.32 at 200 N, 0.23 at 420 N). This rests on that one property of the wheel model, which nothing has tested.
- **The rear lets go first, and before its wheels are at their limit.** As the turn tightens, its drag takes load off the rear, the rear slips more, and that tightens the turn further. Past some lean no steady turn is left: at that held lean the board turns ever tighter until it is sideways (`spins`). On the race board at 8 m/s that is at 2.3 degrees of lean and 0.80 g, where the wheels alone would hold 0.94 (`--high 0`: the front then gives first, at 7 degrees). A rider can steer against a spin; a held lean cannot. This is the steady model's version of a hard carve turning into a drift, and it hangs on how high his weight is and on him not moving it: 0.3 m lower gives 0.82 g at 2.7 degrees.
- **The kick boards turn like the race board; "cast trucks steer out of the turn at speed" is withdrawn.** Until 2026-12-29 this guide had the single kick need 9.2, 4.8 and 3.3 degrees of lean for 0.4 g at 4, 8 and 14 m/s, three to five times what it needs now, and laid that on its cast trucks. George, who rides them: a cast and a precision truck of the same geometry lean and turn the same when new; casting only makes the metal softer, so it bends sooner with wear, and looser tolerances can give marginally more play. What the model had was a hanger held sideways by its bushings' shear alone, which let the turn's side force push it a millimetre or two along the axle and steer it out. `truck.mjs` now holds a new hanger on its kingpin (TRUCK.md), and the single kick's level front truck turns about 0.12 degrees out under 200 N sideways where it turned 1.9.
- **What is left of it: how firmly the hanger is held still counts at speed, and that number is a guess.** At 14 m/s a turn of 0.4 g needs well under a degree of steer from both axles together, so hundredths of a degree of give per 100 N are a large part of it. The single kick, lean for 0.4 g at 4, 8 and 14 m/s:

  | hanger held with | 4 m/s | 8 | 14 | most it turns at 14 m/s |
  |---|---|---|---|---|
  | 20,000 N per mm | 5.0 | 1.4 | 0.5 | 0.77 g |
  | 5,000, as taken | 5.1 | 1.4 | 0.6 | 0.77 |
  | 1,000 | 5.6 | 1.8 | 0.9 | 0.90 |
  | 5,000 past 0.1 mm of play | 5.3 | 1.6 | 0.8 | 0.77 |
  | 5,000 past 0.3 mm of play | 5.6 | 2.0 | 1.1 | 0.77 |
  | the bushings' shear alone, as before | 9.2 | 4.8 | 3.3 | 0.80 |

  The most it turns at 8 m/s is 0.87 g in every row but the last (0.86). So a new board answers within a few tenths of a degree of lean whatever the hold, and a truck with play needs a little more lean before it turns, most near straight. MEASURE.md numbers 5 (how far a pull moves the hanger) and 6 (lean against radius, ridden) would put a measured number in place of the 5,000.
- *What the feet hold* (`hold`, and `toRail`: how far from the middle of the deck toward the rail the rider's weight has to press) is mostly the turn's side force on the lever from the road to his soles, less the bushings.

**One setting at a time** (`what none --speed 8`, race board):

| | g per degree | lean for 0.4 g | radius over the trucks' own | feet hold, Nm | most it turns, g | at a lean of |
|---|---|---|---|---|---|---|
| as it is | 0.317 | 1.3 | 1.10 | 21.4 | 0.80 | 2.3 |
| front truck 5 degrees steeper | 0.375 | 1.1 | 1.09 | 20.3 | 0.80 | 1.9 |
| rear truck 5 degrees steeper | 0.333 | 1.2 | 1.11 | 21.3 | 0.81 | 2.3 |
| hangers 20 mm wider | 0.318 | 1.3 | 1.09 | 21.4 | 0.81 | 2.2 |
| axles 2 in further apart | 0.288 | 1.4 | 1.10 | 21.8 | 0.81 | 2.6 |
| 1/4 in risers | 0.317 | 1.3 | 1.10 | 23.7 | 0.80 | 2.3 |
| rider 50 lb heavier | 0.308 | 1.3 | 1.12 | 25.5 | 0.77 | 2.3 |
| weight 10 % further back | 0.390 | 1.0 | 0.90 | 21.2 | 0.79 | 1.9 |
| his weight 0.3 m lower (a tuck) | 0.313 | 1.3 | 1.11 | 21.5 | 0.82 | 2.7 |
| 3 lb under the deck behind the front truck | 0.313 | 1.3 | 1.11 | 21.7 | 0.81 | 2.4 |
| rear bushings 5A harder (beside the fast form's 21.3) | 0.316 | 1.3 | 1.10 | 25.9 | 0.81 | 2.4 |
| rear bushings 5A softer | 0.316 | 1.3 | 1.09 | 19.1 | 0.79 | 2.2 |
| wheels 4A harder (beside the unsolved wheel's 0.79) | 0.317 | 1.3 | 1.09 | 21.4 | 0.70 | 2.0 |
| wheels of 15 points less rebound | 0.323 | 1.2 | 1.08 | 21.3 | 0.89 | 2.3 |
| contact patch 10 mm narrower | 0.313 | 1.3 | 1.10 | 21.5 | 0.77 | 2.2 |
| mold skin all over | 0.313 | 1.3 | 1.10 | 21.5 | 0.83 | 2.3 |

The most it turns is the last steady turn before the spin and is good to about 0.1 g, not the 0.02 g this guide said before (the review of PR 452). Just before a spin the turn's balance is almost flat: on the single kick at 13.5 m/s it stays within 0.03 g of nought from 0.72 to 0.92 g, with ripples that cross nought, so a hundredth of a degree of lean picks 0.77 or 0.87 (by speed it reads 0.87 at 13 and 13.5 m/s, 0.77 from 14 to 17; the race board 0.79, 0.85, 0.78 at 13.5, 14, 16). Differences under 0.1 g in this column are not findings; the LEAN at which it lets go is smooth with speed and is the better number to compare. The ripples may come from the grid of the wheel curves (`wheelCurves`): a finer grid is worth one try (Open). The wheel table the game reads does not use this column: it is read off each wheel's own curve. What a steady turn can show: truck angles, wheelbase and where the weight stands change how hard the board turns for a lean and at what lean it lets go; bushings and risers change what the feet hold; the wheel's urethane and the rider's weight change the most it can turn. Weight moved 10 % toward the back foot is the largest single change: 23 % more turn per degree, and the rear now slips more than the front from the start, so the turn tightens instead of widening. Hanger width, wheel size, core set and a 3 lb plate change next to nothing here. That is not a finding that they do not matter: what riders say of them is about how a board lets go, hooks up and shakes, which a steady turn does not hold. `what` takes about 6 minutes on a kick board.

**Taken for granted, each a guess.** The rider's body stays where it is over the board as the turn builds, 0.9 m up, and he does not twist the board with his feet. The deck does not twist, so both trucks lean alike. Both wheels of a truck slip at the same angle, on a level axle. The wheels' own trail does not twist the axle: the review of PR 436 put that at 0.15 to 0.23 degrees out of the turn per Nm on the kick boards' trucks as they were held then, and 0.02 on the race board; held as now it is about 0.03 (2 Nm twist a new Caliber's axle 0.05 degrees), and it is not in here. No slope, no air, no braking beyond the turn's own drag. Wheels at the air's temperature. When a wheel's load comes down to nothing the model ends (`lifts`), it does not tip the hanger.

## The whole board in time

```
node tools/gear-lab/board_time_lab.mjs answer none --speed 8 --lean 1     how quickly it answers a lean
node tools/gear-lab/board_time_lab.mjs slide none --speed 10 --deg 60     twisted out into a slide, held, let back: the numbers
node tools/gear-lab/board_time_lab.mjs trace none                         the same slide, every 0.05 s
node tools/gear-lab/board_time_lab.mjs wheels none                        that slide with other urethane on the same board
```

`board_time.mjs` rides the board of `board.mjs` through time. Seen from above the board is one stiff body that runs along and across its own length and turns. The rider's weight goes where the point under him goes; his body does not turn with the board (`bodySpin`, 0, a guess), so the board with his feet on it swings under him: 0.45 kg m2 on the race board. What he twists it with he takes from his own body. Each millisecond every end is asked the same things as in a steady turn: the truck's steer for the lean and side force (from a grid of `truck.mjs` answers, worked out once per board), each wheel's side force for its slip angle, load and speed. Nothing here was tested on a real board.

**What the rider does** is given, not found: the deck's lean through time, and either a twist or an angle between board and path that he wants (`aim`), toward which he twists like a spring with a damper and no harder than 120 Nm (`hand`, all three numbers guesses). In `answer` he holds the deck at a lean whatever the board does. In `slide` the deck stays level and he only twists: a real slide also has him lean back against it and drop his weight, which is not in here.

**Checks.** Held at 1 and 2 degrees at 8 m/s the ride settles on `turn()`'s g within 0.5 % (0.3163 against 0.3165, 0.644 against 0.648); at 3 degrees, where `turn()` says no steady turn exists, it goes sideways. What the wheels take out of a slide (side force times sideways sliding, and rolling loss) is what the board loses in motion, less what his twist puts in: within 0.5 % at steps of 1 ms, 0.25 % at half that. Half the step, or the trucks feeling a change of side force three times slower (`settle`, there for the solver), change no number of a slide by more than 1 %. A slide to the left is the mirror image. The review's own ride (board and rider as two pinned bodies, another way of stepping, the side force solved in every step) gives the same slide within 1 %, and the spin starting at the same lean, 2.34 degrees at 8 m/s, as `limit()`. In a slide the board is slowed and pushed aside by exactly its wheels' side force. 5 tests, `tests_js/game/gear_lab_board_time.test.mjs`.

**Found, race board, 200 lb** (untested). A slide here is from 10 m/s, out to 60 degrees in 0.3 s, held 1 s, back in 0.4 s (`slide`).

- *It answers a lean slower the faster it goes*, and without swinging past: leant to 1 degree within 0.1 s, it is at 90 % of its turn after 0.10 s at 4 m/s, 0.25 s at 8 and 0.42 s at 14.
- *What the board decides: braking, speed lost, hook-up.* It brakes at 0.45 g at first and 0.59 g at the end, because the wheels hold more the slower they slide, and has lost 5.3 m/s by then. Let back, it pulls sideways with up to 0.94 g, building at 3.2 g per second, and is straight again 0.40 s after he starts. These move little with how the rider is guessed: his spring half or twice as stiff, or his body turning with the board or not, change the braking and the hook-up's pull by under 5 %, the speed lost by up to 8 % (the board is out sooner or later) and how fast the hook-up builds by up to 15 % (2.7 to 3.6 g per second). A slower way out is a longer slide and so a different one: out in 1 s it has lost 8.4 m/s and hooks up with 0.69 g.
- *What the rider's guess decides: the twist.* Getting it out takes 83 Nm at most; once the rear has let go the board swings out by itself and he holds it back with up to 49 Nm; holding the slide takes a few Nm, because both ends slide and nothing wants to turn. But the 83 is the pace he is told to keep: out in 0.15, 0.3, 0.6, 1 s it is 120 (all he is allowed), 83, 58, 46 Nm, and with his spring at 200 or 800 Nm per rad 64 or 107. The 49 hangs on how much of his body turns with the board: 49, 73, 113 Nm for 0, 0.5, 1.3 kg m2 (`--body`).
- *A twist alone is not how a slide is started or held.* What he twists the board with turns his own body the other way. A body of 1.3 kg m2, left free, would have been turned back 87 degrees when the board is out and 316 by the end of the hold (`body` in the rows, `turned` from `slide`). No rider does that: he gets the board out by leaning, by taking weight off the rear and by what his arms and the road give him, none of which is in here. So read the twists as what the board asks for by this one way, not as what a rider's feet feel.
- *How far out*, at the same pace: to 30 degrees brakes at 0.39 g and hooks up gently (0.8 g per second); to 85 degrees brakes at 0.41 to 0.51 g and hooks up at 4.5 g per second. (The twists, 58 and 101 Nm, are again the pace's.)
- *The two kick boards* (longer, 78A wheels of lower rebound, trucks on cups) brake at 0.44 g rising to 0.69 and 0.73, and hook up with 1.06 and 1.09 g at 4.2 and 4.4 g per second. The single kick takes 115 Nm to get out and all 120 he is allowed to be held back, the double kick 120 both ways, and they swing past the 60 degrees he wants, to 64 and 72; allowed 300 Nm, the single kick is held back with 127 and reaches 64 all the same, so it is the board that swings out, not the limit on his twist. How the hangers are held hardly shows in a slide: with hangers free to shift, as before 2026-12-29, the same numbers were 0.67 and 0.70, 1.04 and 1.08, 64 and 70.
- *Other urethane on the same board* (`wheels`; none of these wheels is solved in 3D, so the first row differs a little from the slide above):

  | | brakes, g, start to end | m/s lost | hooks up, g | g per s | twist out, Nm, in 0.3 s | in 1 s |
  |---|---|---|---|---|---|---|
  | as it is (76A, rebound 0.90) | 0.46 to 0.63 | 5.4 | 0.96 | 3.2 | 78 | 42 |
  | 6A harder | 0.34 to 0.39 | 3.8 | 0.78 | 3.0 | 76 | 41 |
  | 30 points less rebound | 0.52 to 1.01 | 7.0 | 1.13 | 6.2 | 86 | 47 |
  | 6A harder and 30 points less rebound | 0.39 to 0.50 | 4.6 | 1.12 | 6.6 | 88 | |
  | mold skin all over | 0.49 to 0.72 | 5.9 | 1.01 | 3.4 | 79 | |

  The hard high-rebound wheel brakes least and takes hold again softly (George's icy); the low-rebound wheels brake more and hook up twice as fast (his notably grippy). These orderings come from the wheel model, where rebound's effect is his own report fed back (see "Where each input comes from"), so they are no new test of it; what is new is their size on a board. At a set pace the twist to get out differs little between them (76 to 88 Nm in 0.3 s, 41 to 47 in 1 s), though the wheels' limits differ by half: at that pace most of the twist goes into turning the board, not into breaking the wheels loose. The 1.01 g at the end of the third row is a board nearly stopped.
- *How good the numbers are.* With a finer wheel grid (42 angles, 17 loads, 12 speeds; the review's run) braking, hook-up and the twists move by up to 3 %. The twist while it slides does not hold: 1.5 Nm instead of 3.0, so read it as "a few Nm". The tests' coarse grid is rougher still (the twist to hold back 42 instead of 49 Nm).

**Taken for granted, each a guess.** The rider as above, and that his body takes his twist without turning. Wheels give their side force at once: a wheel's side force builds over about its contact's length of rolling, a few milliseconds here. Trucks answer at once: no bushing damping, no hanger weight, so nothing here can shake. Wheels stay at the air's temperature, so a slide does not ease as it lasts (`warm.mjs` does that for one wheel, by 14 % in 1.5 s). The snap and grab of slow slides (`wheel.mjs`, below about 6 m/s) is averaged out in the wheel's curves. The deck is level and stiff, the road flat and even.

## Wobble

```
node tools/gear-lab/wobble_lab.mjs show none      by speed, forwards and switch: does a shake grow, how fast it swings, what swings
node tools/gear-lab/wobble_lab.mjs rider none     the same board under other riders: ankles tense or loose, weight forward or back, standing or low
node tools/gear-lab/wobble_lab.mjs what none      one setting changed at a time
node tools/gear-lab/wobble_lab.mjs reacts none    by speed, under a rider who rights himself with his ankles, 0.2 s late (--late): with walking-pace habits, and the best found (4 minutes)
node tools/gear-lab/wobble_lab.mjs reacts-rider none, reacts-what none   those two riders on the lists of rider and what
node tools/gear-lab/wobble_lab.mjs reacts-tight none                     kingpin nuts tightened, under six riders who each keep one way of reacting
```

`wobble.mjs` asks one question of a board rolling straight: if it is shaken a little, does the shake die or grow, and how fast does it swing? Four things move: the board sideways, its heading, the deck's lean on its trucks, and the rider's lean above the deck. Everything is taken as straight lines about rolling straight, so there is no time step in it: the answer is the motion's own rates (eigenvalues), one set per speed. It says whether a small shake grows, not how large it gets. Nothing here was tested on a real board.

- *The trucks* are `truck.mjs` asked at small swings (half a degree of lean, a twentieth of the load sideways): how much the axle steers per lean and per side force, what the feet must hold per lean (and how much of that is the bushings', whose loss damps it), how far the axle moves sideways under the soles per lean, and how much a side force tips the deck.
- *The wheels* are `wheel.mjs` at a quarter of a degree of slip: about 9 times their load per rad on the race board, the same from 0.05 to 1 degree. Their side force follows the slip within 10 mm of rolling (`RELAX`, a guess; 3 or 30 mm change nothing).
- *The board* is `mass.mjs`: what leans with the deck (deck, feet, baseplates, a weight under it) and what does not (hangers, wheels).
- *The rider does nothing.* He is a stiff body on the spring and damping his ankles have by themselves when he stands still: 0.9 of what his weight asks of them and 8 Nm s per rad (Loram and Lakie 2002, measured at swings of 0.06 degrees). He does not balance, tense up or react. A skater does all three, so read the speeds below as what the board does to a passenger. A rider who rights himself, late, follows under "A rider who reacts".

**Checks** (10 tests, `tests_js/game/gear_lab_wobble.test.mjs`).

- A rider stiff on his board on wheels that do not slip is the textbook's case (Hubbard 1979): the lean then obeys one equation, and the model gives its swing and damping within 0.3 % at 2, 5 and 10 m/s, never shakes with his weight ahead of where the trucks' steering balances, shakes at any speed the other way round (Kremnev and Kuleshov), and holds him up from the speed the equation gives.
- The half of it that turns is the board ridden in time: with the deck leant a quarter of a degree and held, it settles on the turn `board_time.mjs` settles on within 0.2, 0.9 and 1.8 % at 4, 8 and 14 m/s and takes as long to get there (0.10, 0.22, 0.32 s against 0.10, 0.23, 0.34).
- The trucks obey virtual work: a side force tips the deck by exactly as much as a lean moves the axle sideways (38 and 57 mm on the race board, within 2 %; two separate answers of `truck.mjs`).
- The review's own equations (from the parts' energies, in other coordinates) give the growth within 0.05 a second and the swings within 0.01 a second at 5 to 30 m/s on all three boards.
- Stepped through time (RK4) from a small push, a shake at 15 m/s grows and swings as its eigenvalue says within 3 % and 1 %, and half the step changes the growth by under 0.5 %. So no damping here comes from a time step.

**Found** (200 lb, 60 % over the front foot, the rider doing nothing; untested).

- *Split angles calm a board, on the same trucks.* The race board as it is, 55 degrees in front and 20 behind: a shake grows from 7.1 m/s and by 1.75 a second at 15 m/s. The same board with 40 and 40: from walking pace, 2.5 a second, and doubling within a swing from 8.5 m/s instead of 14.8. The single kick with 50 and 50: from walking pace, 1.80, doubling within a swing from 11.3 m/s; as it is, 50 and 38: from 4.6 m/s, 1.60, doubling from 14.1; with 50 and 20: from 7.1 m/s, 1.35, doubling from 16.5. Riders say the same. The model was not told.
- *Wheels that slip are what lets a board shake at all.* On wheels 30 times stiffer sideways the race board never shakes forwards, as the textbook says. On the bench's wheels a board answers a lean later the faster it goes (0.1 s at 4 m/s, 0.3 s at 14), and steering that comes late under a body that is falling over swings it back too far. With wheels twice as stiff the shake starts at 14 m/s instead of 7 and never doubles within a swing; with half, it doubles within a swing from 7 m/s. So every speed below hangs on the wheel model's stiffness near straight, which nothing has tested.
- *What swings.* The board goes from side to side under him while his own middle hardly moves: 2 to 3 swings a second, he leans about twice as far as the deck, and the board moves 3 to 4 cm sideways per degree of deck lean. That is what a speed wobble looks like. A second, quick shake (6 to 7 a second on the race board, 7 to 10 on the kick boards, he stands nearly still in it) dies out at every speed up to 30 m/s, but ever more slowly.
- *By speed*, growth per second and swings a second:

  | | holds him up from | shake grows from | doubles within a swing from | at 10 m/s | 15 | 20 | 30 | switch at 15 |
  |---|---|---|---|---|---|---|---|---|
  | race board | 1.8 m/s | 7.1 m/s (16 mph) | 14.8 m/s (33 mph) | 0.65, 1.9 | 1.75, 2.5 | 2.5, 2.9 | 3.0, 3.4 | 4.0 |
  | single kick | 1.9 | 4.6 | 14.1 | 0.89, 1.8 | 1.60, 2.2 | 1.9, 2.6 | 1.7, 3.0 | 2.7 |
  | double kick | 1.9 | 3.8 | 13.8 | 0.92, 1.7 | 1.59, 2.2 | 1.9, 2.5 | 1.7, 2.9 | 2.5 |

  A growth of 1.75 a second at 2.5 swings a second doubles the shake in one swing. Below the first speed the board cannot hold a passenger up at all: he balances himself.
- *Switch on split trucks shakes from the start* and more than twice as fast (4.0 against 1.75 a second at 15 m/s), with the steep truck behind. George knows this one; the model was not told.
- *The rider decides more than the board* (`rider none`, at 15 m/s):

  | | grows, 1/s | swings a second | shake grows from | doubles within a swing from |
  |---|---|---|---|---|
  | as he is | 1.75 | 2.5 | 7.1 m/s | 14.8 m/s |
  | ankles twice as tense | 3.4 | 2.8 | 6.8 | 10.9 |
  | four times as tense | 4.3 | 3.0 | 6.9 | 10.4 |
  | half as tense | dies | 2.0 | not up to 40 | never |
  | ankles damped four times as much | 0.65 | 2.8 | 12.0 | 21.1 |
  | weight 80 % over the front foot | 1.2 | 2.4 | 9.3 | 20.6 |
  | weight 40 % over the front foot | 2.6 | 2.5 | 3.9 | 10.2 |
  | his middle 0.3 m lower | 0.86 | 2.8 | 9.0 | never |
  | 60 lb lighter | 1.25 | 2.4 | 8.1 | 23.2 |
  | 60 lb heavier | 2.1 | 2.5 | 6.5 | 12.7 |

  Loose, forward and low is what riders say, and what the model says without having been told. Tensing up is the worst a passenger can do.
- *One setting at a time* (`what none`, at 15 m/s): a steeper front truck, a flatter rear truck and a longer wheelbase each calm it a little (1.65, 1.65, 1.60 against 1.75 a second); wheels 6A harder more (1.48, and doubling within a swing only from 18 m/s). On the race board bushings 8A harder or softer change next to nothing, and trucks held three times or a third as firmly hardly more. On the single kick the same (`what single`: rear bushings 8A softer or harder 1.58 against 1.60 a second). A 4 lb weight under the deck makes it a little worse, most at the rear (1.79 behind the front truck, 1.88 in the middle, 2.10 ahead of the rear truck) and a little worse hung lower (2.01 at 60 mm under the deck against 1.88).
- *The kick boards shake much as the race board does.* They start sooner (4.6 and 3.8 m/s against 7.1), grow about as fast at 15 m/s (1.60 and 1.59 against 1.75 a second) and double within a swing from 14 m/s, as it does. Until 2026-12-29 this guide had them calmer at speed (1.07, never doubling). That was the sideways give the truck model then let their hangers have, which calms a passenger's shake here and which George says a new truck does not have ("The whole board in a turn"). The hold's number moves it little: 1.44 a second at 1,000 N per mm, 1.64 at 20,000, against 1.60. A truck with play is another matter: inside its play the hanger is as loose as it was before, so the answer hangs on how large the shake already is (the single kick with 0.1 mm of play, read at a side pull of 5 % of the load: 1.08; at 20 %: 1.37), and a model of small swings cannot follow that.
- *The side force tipping the deck back calms it most of all.* The axle sits 38 to 67 mm under the soles in the leaning, so the turn's side force pushes the deck upright. Without that the race board's shake grows 4.3 a second at 15 m/s instead of 1.75.
- *More loss in the bushings makes it worse*, not better (five times the loss: 2.3 against 1.75 a second): the deck then follows his lean later.

**A rider who reacts** (`reacts`). He feels his own lean off upright and how fast it changes, and some time later his ankles push with P times the one and D times the other: on him toward upright, on the deck the other way, which leans the deck into his fall and steers the board back under him. That is the rider of Varszegi et al. (2016), here on trucks and wheels that give, and on top of the ankles' own spring. All of it is the model's, untested.

- *Checked against the textbook.* On a deck that can neither lean nor steer he is an upside-down pendulum held by late ankles, and the edge of what holds is known in closed form (Stepan): at ten points on it, 0.15 and 0.3 s late, the model neither grows nor dies within 0.00003 a second and swings at the edge's own rate to four places. The slowest reaction that holds comes out at 0.92 of the textbook's limit and never beyond it; the last tenth is a strip of gains under 1 % wide. The delay is carried as three pieces in a row; six give the same within 1 %.
- *Three riders by speed*, race board, 0.2 s late (grows, 1/s; below 0 a shake dies out):

  | m/s | mph | passenger | walking-pace habits | best found | with P (times m g h) and D (Nm s per rad) |
  |---|---|---|---|---|---|
  | 2 | 4 | -0.28 | -2.86 | -2.86 | 0.19, 166 |
  | 3 | 7 | -0.32 | -1.50 | -4.33 | -0.25, 52 |
  | 5 | 11 | -0.29 | 2.62 | -6.19 | -0.46, -9 |
  | 8 | 18 | 0.19 | 5.32 | -6.27 | -0.31, -17 |
  | 10 | 22 | 0.65 | 6.33 | -4.53 | -0.17, -16 |
  | 15 | 34 | 1.75 | 7.72 | -2.31 | 0.09, -11 |
  | 20 | 45 | 2.48 | 8.37 | -1.43 | 0.23, -6 |
  | 25 | 56 | 2.88 | 8.70 | -1.20 | 0.27, -1 |
  | 30 | 67 | 3.02 | 8.86 | -1.45 | 0.24, 2 |

- **Reflexes that balance him at walking pace are what shakes a board at speed.** Below about 2 m/s a board does not hold a passenger up (at 1 m/s he falls over, 2.1 a second), so a rider balances with his ankles. What holds him best at 2 m/s is mostly damping: D 166 Nm s per rad and a little spring. Kept at every speed, those habits start a shake at 3.6 m/s (8 mph) that grows 7.7 a second at 15 m/s, four times as fast as under a passenger. The reason is timing. The shake swings 2 to 3 times a second, so a push that comes 0.2 s late comes about half a swing late and feeds what it was meant to damp: damping of 50 Nm s per rad with no delay lets nothing grow at 8, 15 or 25 m/s; 0.2 s late it grows 2.5, 4.9 and 5.7 a second.
- **The best a late rider can do is very little.** From about 8 m/s the gains that hold the board best are a tenth of his habits and partly turned round (D between -17 and 2, P between -0.3 and 0.3 of m g h). With them the shake dies, 2.3 a second at 15 m/s, where under a passenger it grows 1.75: a little reaction at the right moment beats none, and a lot is far worse than none. Varszegi et al. found the same on wheels that do not slip: what holds shrinks toward no reaction as speed rises. Riders say it as "relax, don't fight it". How good the search is: against the review's own model, which has an exact delay, what it finds is within 0.1 a second of the best from 10 m/s up and within about 1 below that (at 5 m/s the review found -7.12 where this found -6.19). And that doing little is best is not the search's doing. Of 8,000 pairs that push toward upright and damp (P up to 1 m g h, D up to 20), none holds the race board 0.1 s late at any speed from 10 to 40 m/s, and none 0.2 s late from 10 to 24 m/s; a coarser grid up to P 4 and D 400 finds no other. From 26 m/s (single kick: 34) a narrow strip does hold 0.2 s late: P 0.13 to 0.37 of m g h with D 0.5 to 7. The shake there swings about 2.5 times a second, so a push 0.2 s late comes half a swing late and a late push toward upright works as one away from it.
- *How late he is sets how fast he can go.* Reacting 0.1 or 0.2 s late, some gains hold the race board at every speed up to 40 m/s; 0.3 s late none were found above 25 m/s (56 mph), 0.4 s late above 17.5 (39 mph). The single kick is held up to 40 m/s even 0.4 s late. This is a search, so "none" means none found; where what holds is a thin strip the search can miss it.
- **How tense he stands counts far more than any setting** (`reacts-rider`, `reacts-what`; race board, 0.2 s late, what the best found leaves at 15 and at 25 m/s; as he is -2.31 and -1.20):

  | | at 15 m/s | at 25 m/s |
  |---|---|---|
  | ankles twice as tense | -0.61 | 1.95 |
  | ankles four times as tense | 0.19 | 3.70 |
  | ankles half as tense | -4.70 | -4.97 |
  | weight 80 % over the front foot | -3.03 | -1.80 |
  | weight 40 % over the front foot | -1.25 | -0.12 |
  | his middle 0.3 m lower | -2.86 | -3.08 |
  | 60 lb lighter, heavier | -2.78, -1.97 | -1.83, -0.68 |
  | wheelbase 3 in longer, shorter | -2.56, -2.05 | -1.17, -1.50 |
  | front truck 5 degrees steeper, rear truck 5 flatter | -2.37, -2.44 | -1.63, -1.29 |
  | wheels 6A harder | -2.61 | -1.84 |
  | rear bushings 8A harder, softer | -2.42, -2.27 | -0.81, -1.62 |
  | 4 lb ahead of the rear truck | -1.90 | -0.54 |

  A rider who stands twice as tense is not held at 25 m/s by any reaction found; one who stands loose has the most room. Gear moves the same number by a tenth or two. Under the rider with walking-pace habits the lines of `reacts-what` differ little: the shake starts between 3.3 and 3.7 m/s and grows 7.4 to 8.1 a second at 15 m/s. (That list finds his habits anew on each board. With one way of reacting kept, tighter trucks do help a little: below.)
- *Ankles that damp more* calm a passenger at 15 m/s (0.65 against 1.75 a second) and make it worse at 25 (3.9 against 2.9): the shake moves up to 4 swings a second, and there even the best late reaction no longer holds it (0.28).

**Tighter trucks, and what is missing.** Riders tighten their trucks against wobble. The model gives them the direction, and a small size (`reacts-tight`). Both kingpin nuts tightened by three turns take the bushings' spring on the race board from 45 + 161 to 89 + 271 Nm per rad. For a passenger that changes nothing (1.75 against 1.77 a second at 15 m/s; trucks held three times as firmly: 1.76; the review's own model: 1.66 against 1.72). Under every rider who keeps one way of reacting it helps a little: of six tried (P 0.1 to 0.5 of m g h, D 20 to 166, 0.1 to 0.2 s late), on the race board and on the single kick, each has the shake start 0.2 to 0.6 m/s later and grow slower at 8 and at 15 m/s.

  | rider: P of m g h, D, late (race board) | shake starts at, m/s: as it is, 3 turns tighter | grows at 8 m/s, 1/s | grows at 15 m/s, 1/s |
  |---|---|---|---|
  | 0.1, 20, 0.1 s | 7.6, 7.9 | 0.26, 0.03 | 3.82, 3.45 |
  | 0.1, 20, 0.2 s | 5.2, 5.5 | 1.42, 1.16 | 3.40, 3.33 |
  | 0.2, 50, 0.1 s | 6.9, 7.5 | 1.26, 0.57 | 6.15, 5.57 |
  | 0.2, 50, 0.2 s | 4.4, 4.8 | 2.72, 2.34 | 4.92, 4.76 |
  | 0.19, 166, 0.2 s: the walking-pace habits | 3.6, 3.8 | 5.33, 4.83 | 7.73, 7.45 |
  | 0.5, 100, 0.15 s | 4.4, 4.7 | 4.50, 3.86 | 7.80, 7.39 |

  The review of PR 449 found this (the first version of this part said no setting does anything, from one bushing 8A harder, which is too small a change to show it). Its own model with an exact delay agrees: over 2,091 pairs of P and D, 0.2 s late at 5 m/s, those that hold the race board go from 13 to 21 % with bushings four times as firm. So the sign is the riders'. The size is not: most of the help is below 10 m/s, and at 15 m/s three turns take 2 to 10 % off how fast the shake grows. For the best late rider, 8A harder at the rear is a little better at 15 m/s (-2.42 against -2.31 on the race board, -2.99 against -2.59 on the single kick) and worse at 25 (-0.81 against -1.20, -1.44 against -1.93). Three things could carry the rest of what riders feel, and none is in here. At speed a turn takes tenths of a degree of lean, where the bushings' spring is under a tenth of what the feet hold (1.6 of the 19 Nm of a turn of 0.4 g at 14 m/s on the race board; the rest is the side force on its lever), so friction in cup and seats, which a tight nut raises, may well count for more than the spring. A model of small swings says whether a shake grows, not how large it gets, and tight trucks may be what keeps it small. And his legs are not one stiff piece. Left out and small, by the review's own run (under 0.16 a second all together): the wheels' trail, the axle's plain sideways shift under side force, the wheels' spin. Also left out: play in the trucks (they are taken as new and read at half a degree of swing; from 0.1 to 2 degrees neither the race board nor the single kick changes), the cup's rubbing, the hangers' own turning weight, the rider's turning about his long axis, a road that is not flat, and any way of reacting but ankles pushing on his lean: steering with his weight, arms, or knowing what comes. What decides the speeds, the wheels' stiffness near straight, can be measured at home: MEASURE.md number 15.

**Guesses.** How the rider reacts (what he feels, that he answers with his ankles alone, that he is one reaction time late in all of it), and that his habits are those that hold him best at 2 m/s. The ankles (measured on people standing still, not on skaters), the body as one stiff piece with its turning weight scaled by how high he stands, `RELAX`, where the bushings' loss is read (at each shake's own rate, from `urethane.mjs`), and all of `truck.mjs`'s and `wheel.mjs`'s own.

## Beside the live game

`against_live.mjs` puts the bench beside the game as it rides today (the realistic skater, `tools/gear-test`): the same boards, the same 200 lb rider, the same rides. It reads a file the gear test saved and runs nothing of the game.

```
node tools/gear-test/gear.mjs run --only deck.wb,truck.angle,truck.hanger,bushing.duro,wheels,weight --full --save live.json
node tools/gear-lab/against_live.mjs boards live.json      the three start boards (5 minutes)
node tools/gear-lab/against_live.mjs settings live.json    each of those settings over its usual range, race board (half a minute a line)
```

Neither side is the truth. The live game was compared with one rider's recorded runs as whole rides (speed and sideways g along the road); what its gear settings do is written by rule (`hardware.js`, marked assumed there). The bench is built from parts and compared with no real board. Where they agree, two unlike models agree. Where they differ, a measurement has to say which.

**The speed of a held turn.** The gear test rolls a board into its turn at 9, 18 or 31 mph and reads the radius 2 to 3 s later. By then the turn has slowed it to about 7.5, 15.5 and 27 mph. The gear test now saves that speed (`slowSpeedMs` and so on) and everything here is compared at it. The first version of this part used the starting speed, which made the game's sideways g 27 to 47 % too high and the bench's turns up to 48 % wider than the game's; the review of PR 452 found it.

**The three start boards.** All numbers of the game here are from the side branch at ee65e857, 2026-12-29 19:42 UTC: the skater trained again on the real boards (PR 434) and the start boards of that day. They age with every training, so save the runs again before leaning on them. A lean held at half thumb: the live game's deck lean and radius, and the bench at that same lean and speed.

| | begun at, mph | read at, mph | deck lean | live game: m, g | bench: m, g | bench wider by | lean the bench needs for the game's g |
|---|---|---|---|---|---|---|---|
| race board | 9 | 7.5 | 7.05 | 2.44, 0.47 | 2.60, 0.44 | 6 % | 7.45 |
| | 18 | 15.5 | 2.10 | 8.50, 0.57 | 9.43, 0.52 | 11 % | 2.31 |
| | 31 | 26.7 | 0.69 | 27.7, 0.52 | 34.3, 0.42 | 24 % | 0.86 |
| single kick | 9 | 7.4 | 6.92 | 2.74, 0.41 | 2.96, 0.38 | 8 % | 7.47 |
| | 18 | 15.7 | 1.74 | 11.2, 0.45 | 13.1, 0.39 | 16 % | 2.02 |
| | 31 | 26.9 | 0.57 | 37.3, 0.40 | 50.9, 0.29 | 37 % | 0.76 |
| double kick | 9 | 7.5 | 6.94 | 2.66, 0.43 | 2.84, 0.40 | 7 % | 7.41 |
| | 18 | 15.9 | 1.70 | 11.1, 0.46 | 12.9, 0.40 | 16 % | 1.98 |
| | 31 | 27.0 | 0.55 | 36.4, 0.41 | 50.1, 0.30 | 38 % | 0.74 |

| | hardest turn held, g | a slide slows him, g | a shake grows by itself from |
|---|---|---|---|
| race board, live game | 1.02 to 1.08, for about a second | 0.43 down a 6 % hill, at 41 degrees | not below 100 mph |
| race board, bench | 0.78 to 0.81, rear lets go | 0.42 to 0.53 on the flat at 41 degrees, from 10 m/s | 16 mph under a passenger, doubling within a swing from 33 |
| single kick, live game | 0.80 to 0.88 | 0.30, at 39 degrees | not below 100 mph |
| single kick, bench | 0.77 to 0.90, rear lets go | 0.49 to 0.63, twisted to 39 degrees (it swings on to 45) | 10 mph, 33 |
| double kick, live game | 0.82 to 0.93 | 0.34, at 39 degrees | 83 mph |
| double kick, bench | 0.85 to 0.95, rear lets go | 0.49 to 0.65, twisted to 39 degrees (it swings on to 47) | 8 mph, 32 |

- *Turning.* In the slow turn the two agree within 6 to 8 %. The faster it goes, the wider the bench turns for the same lean: 11 to 16 % in the middle one, 24 to 38 % in the fast one. In the bench a side force steers the trucks back and the wheels slip; how much of that the game has is the open question, and a board with a lean sensor and GPS would answer it.
- *Hardest turn.* The kick boards agree (0.8 to 0.9 g). The race board does not: 1.02 to 1.08 g in the game, 0.8 in the bench, where the turn's drag unloads the rear until it lets go (with the rider's weight at road height the bench says 0.94). The game's number is the highest in 2.5 s of full lean, held for about a second; as the board slows it is 0.81 to 1.00 two to four seconds in (the review's run). The bench's is a steady turn. Recorded runs hold sideways g, so the highest g carved without a slide on a race board decides this one.
- *Slides.* The race board brakes alike. The game's 0.43 is down a 6 % hill with air drag (about 0.05 g at 14 m/s, the review's number), which the bench does not have, so the road brakes about 0.44 there; the bench says 0.42 to 0.53. The kick boards brake more in the bench (0.49 to 0.65 against 0.30 and 0.34). The game's number is a mean over 9 to 19 m/s and the bench's is from 10 m/s, and the bench's slide fades faster with speed (Open, below), so this is not yet like for like.
- *Wobble* cannot be compared as it stands: the game's rider firms his ankles with speed (`CALM`), the bench's first number is a passenger. With a rider who reacts 0.2 s late and loosely, the bench also holds the race board at every speed tried (Wobble, above). In the game only the double kick still shakes by itself below 100 mph (from 83; before the training of 2026-12-29 the three started at 70, 55 and 53). Under the bench's passenger the kick boards also start sooner than the race board (10 and 8 mph against 16); for a late rider the bench has the single kick as the one he can still hold when he is 0.4 s late.

**One setting at a time, race board** (`settings`; live game | bench). Turn: the radius one degree of deck lean gives, m, in the turn begun at 18 mph (the game's radius times its deck lean, about two degrees, taken as in proportion; the bench at one degree and the game's speed by then). Smaller turns tighter. Most: hardest turn held. Slide: what a slide slows him (game) and one wheel's side force over its load in a slide (bench). Limit: one wheel's most side force over its load. Shake: from which speed it grows (game: its own rider, who since the training of 2026-12-29 lets no line here shake below 100 mph; bench: a passenger), and how fast at 15 m/s.

| | turn, m at one degree | most, g | slide | wheel's limit | shake from, mph | grows, 1/s |
|---|---|---|---|---|---|---|
| as it is | 17.9 \| 20.2 | 1.05 \| 0.80 | 0.43 \| 0.54 | 0.96 | not below 100 \| 16 | 1.72 |
| wheelbase 17 in | 15.9 \| 17.4 | 1.05 \| 0.80 | 0.41 \| 0.54 | 0.96 | not below 100 \| 14 | 1.88 |
| wheelbase 26 in | 22.7 \| 26.4 | 1.03 \| 0.82 | 0.40 \| 0.54 | 0.96 | not below 100 \| 19 | 1.48 |
| both baseplates 8 degrees flatter | 24.6 \| 28.7 | 0.99 \| 0.80 | 0.40 \| 0.54 | 0.96 | not below 100 \| 16 | 1.65 |
| both 8 degrees steeper | 14.3 \| 15.8 | 1.08 \| 0.80 | 0.42 \| 0.54 | 0.96 | not below 100 \| 16 | 1.79 |
| hangers 105 mm | 17.9 \| 20.2 | 1.05 \| 0.79 | 0.44 \| 0.54 | 0.96 | not below 100 \| 16 | 1.72 |
| hangers 180 mm | 17.8 \| 20.2 | 1.06 \| 0.80 | 0.40 \| 0.54 | 0.96 | not below 100 \| 16 | 1.78 |
| bushings 8A softer | 18.0 \| 21.0 | 1.06 \| 0.79 | 0.42 \| 0.54 | 0.96 | not below 100 \| 16 | 1.75 |
| bushings 8A harder | 17.8 \| 19.6 | 1.03 \| 0.82 | 0.40 \| 0.54 | 0.96 | not below 100 \| 15 | 1.69 |
| rider 140 lb | 17.7 \| 19.5 | 1.03 \| 0.87 | 0.46 \| 0.56 | 0.98 | not below 100 \| 18 | 1.22 |
| rider 260 lb | 18.0 \| 20.8 | 1.04 \| 0.82 | 0.41 \| 0.54 | 0.94 | not below 100 \| 15 | 2.07 |
| wheels 65 mm | 17.8 \| 20.4 | 1.05 \| 0.79 | 0.44 \| 0.55 | 0.97 | not below 100 \| 14 | 2.13 |
| wheels 80 mm | 17.9 \| 20.2 | 1.05 \| 0.80 | 0.43 \| 0.55 | 0.97 | not below 100 \| 15 | 1.85 |
| contact patch 36 mm | 18.0 \| 20.5 | 0.99 \| 0.68 | 0.39 \| 0.54 | 0.92 | not below 100 \| 13 | 2.42 |
| contact patch 50.5 mm | 17.9 \| 20.4 | 1.02 \| 0.80 | 0.41 \| 0.54 | 0.96 | not below 100 \| 14 | 2.07 |
| wheels 75A | 17.9 \| 20.2 | 1.05 \| 0.89 | 0.45 \| 0.57 | 0.99 | not below 100 \| 16 | 1.79 |
| wheels 86A | 17.7 \| 19.9 | 0.90 \| 0.54 | 0.30 \| 0.31 | 0.64 | not below 100 \| 20 | 0.90 |
| rebound 55 % | 17.7 \| 19.5 | 1.09 \| 1.12 | 0.48 \| 0.69 | 1.55 | not below 100 \| 16 | 1.72 |
| rebound 72.5 % | 17.8 \| 19.8 | 1.07 \| 0.91 | 0.46 \| 0.61 | 1.23 | not below 100 \| 16 | 1.72 |
| square lips | 17.8 \| 20.2 | 1.07 \| 0.80 | 0.43 \| 0.54 | 0.96 | not below 100 \| 16 | 1.72 |
| round lips | 18.4 \| 20.0 | 0.92 \| 0.80 | 0.32 \| 0.54 | 0.96 | not below 100 \| 16 | 1.72 |
| core set -60, 100 | 17.9, 17.9 \| 20.4, 20.6 | 1.05, 1.03 \| 0.80, 0.79 | 0.43, 0.43 \| 0.55, 0.57 | 0.99, 0.95 | 100, 100 \| 14, 13 | 2.08, 2.35 |

"As it is" is the race board: 65 mm contact, 90 % rebound, thin square lips.

- *Agree in direction and about in size:* wheelbase (26 in against 17 turns 1.43 times as wide in the game, 1.52 in the bench; plain geometry says 1.53), baseplate angle (8 degrees flatter against 8 steeper: 1.72 against 1.82 times), a narrow contact patch gripping less, and that hanger width, wheel size, core set and rider weight hardly change the turn for a lean. Bushings change how far a thumb leans the deck in the game, and the turn per degree of lean hardly in either.
- *How far the bench's "most" can be read:* it is good to about 0.1 g ("The whole board in a turn"). The race board at about 0.8 against 1.05 in the game stands, and so do 86A and 55 % rebound; differences under 0.1 g between lines of that column do not (75A at 0.89 against 0.80 as it is: borderline). The wheel's own limit beside it is read off the wheel's curve and has no such doubt.
- *Same direction, bench far stronger:* wheel hardness (86A against 75A: the game's hardest turn falls 14 %, the bench's 39 %; in a slide 33 against 46 %) and rebound (55 against 90 %: the game's hardest turn rises 4 %, the bench's 40 %, its wheel's limit 61 %). The bench's size for rebound is George's report fed back through one fitted number (`perLoss`), so neither size is measured.
- *Only the game had it:* lips. Its hand-set table let round lips cost 14 % of the hardest turn and 26 % in a slide against square ones; the bench never showed that. Since 2026-12-31 lips on own boards follow the bench (Lips in the game, below), ready-made boards the table until the next body training.
- *Only the bench has it:* one degree of lean turns 9 to 17 % wider in the bench on every line, and a passenger's shake grows faster with a heavier rider, a shorter wheelbase, narrower or smaller wheels, and softer wheels. (Wheel shapes that were not solved in 3D, here every size, width and set but the race board's own, read about 0.3 a second higher than the solved one: compare them among themselves.)

**What this means for tables.** The game's wheel takes its numbers from one place (`compileWheel`), and `summary.mjs` gives a bench wheel in that form (`lab.mjs live`). So wheels went first: the next part. Truck tables, taken "on bearings" so that no guessed hold reaches the game (review of PR 444), would change little: the geometry already agrees. What would change the ride most is what is least sure: wider turns at speed and the race board's rear letting go at 0.8 g. Each is a proposal to George before it is built, and each has a measurement that would settle it first.

## The wheel table the game rides on

George chose it on 2026-12-29 ("Wheels first, on beta"). The realistic skater's wheel now takes what hardness, rebound, contact width and size do to its grip partly from the bench. Lips stay the game's own.

```
node tools/gear-lab/live_wheels.mjs make --shard 0/4     a quarter of the table; run the four side by side (12 minutes on 4 cores)
node tools/gear-lab/live_wheels.mjs join                 tables/live_wheels.json and the game's copy, site/v3/game/skater/bench_wheels_table.js
node tools/gear-lab/live_wheels.mjs show [--share 1]     wheels by the game's rules alone and as ridden
node tools/gear-lab/live_wheels.mjs rides [--boards none,single,double] [--shares 0,0.5,1]     the game's own skater on the far ends (a minute a board)
```

**The table.** 540 wheels: hardness 72, 75, 78, 82, 86, 92A; rebound 40, 55, 75, 90, 95 %; contact 28 to 75 mm in six steps; 58, 72, 85 mm across. Each is the bench's wheel with beveled lips and a centre set core under a quarter of a 95 kg rider, worked out without a solved 3D shape so that the table has no steps between solved and unsolved shapes (5 seconds a wheel). Kept for each: the most side force over load, the stiffness near straight, the side force sliding at 10 m/s; also the slip angle at the limit, the fade with speed, the load exponent and rolling resistance, which the game does not read.

**How the game reads it** (`site/v3/game/skater/bench_wheels.js`, `compileWheel` in `hardware.js`).

- Only how a wheel DIFFERS from the usual wheel is taken, never the bench's own level. A wheel's limit is the rules' limit for the usual wheel with this wheel's lips, times the bench's ratio between the two wheels. Sliding grip is taken the same way, but not exactly: the bench's ratio is for sliding at 10 m/s and goes onto the game's sliding grip at walking pace (`muSlideBase`), and the rules' own fade with speed (`speedHalfV`, which also changes with hardness and width) then works on top of it. So at 10 m/s the hardness effect comes out a little stronger than the bench's: at a share of 1 an 82A wheel slides at 0.79 of the usual wheel where the bench says 0.82, 86A at 0.60 for 0.64; at 0.5 the ridden ratios (0.83 and 0.67) lie between the rules' (0.88, 0.76) and the bench's. Found by the review of PR 454 and left so: the fade with speed is not taken from the bench at all (above). The slip angle at the limit is the limit over the stiffness, because the bench's own angles are read off whole degrees. The stiffness then follows as it does in the rules, so the curve keeps its shape.
- One number says how much of that is taken: `BENCH.share`, 0.5. Each number is the rules' own times (the bench's over the rules') to the power of the share: 0 is the rules alone, 1 the bench's differences in full. Tools set it to measure another share (`rides --shares`); the game never changes it and players have no switch.
- The usual wheel is the single kick's own: 72 mm, 44 mm of contact, 78A, 70 % rebound. It rides exactly as before at any share, bit for bit, and the double kick's wheel (70 mm, 48 mm, 78A, 68 %) within 2 %. Why this wheel: the bench makes lively urethane grip less and dead urethane more, so the kick boards (68 and 70 %) and the race boards (84 and 90 %) move against each other whichever wheel is held. The skater's short flicks are tuned on the kick boards and sit at the edge of sliding there. With a 78A wheel of 75 % held, the kick boards' wheels gripped 3 to 4 % more and a 60 px flick on the double kick slid 10 times of 24, not 18; five tests of `slide_thumb`, `slide_control` and `player2` failed. With the single kick's wheel held all of them pass at 0.5. One of them ("112 of 192 slides", more than 110 asked) sits so near its edge that it reads 108 at a share of 0.25 and 112 again at 0.5: such counts move by chance, not with the share.
- No wheel leaves the range the rules allow a wheel (`WHEEL_RANGE`: limit 0.65 to 1.48, sliding grip at walking pace 0.35 to 0.98, slip angle at the limit 5.5 to 12.5 degrees). Without that, ratios on top of wide contact and sharp lips reach a grip of 1.9 (72A of 40 % rebound on the race board's shape: 1.7 at 0.5), and the skater was thrown far off balance in 30 to 50 % of hard slides on such wheels.
- Left to the rules: lips (the bench cannot show them), rolling resistance (the bench's is a guess three times the rules', and speeds are fitted to recorded runs with the rules'), how a slide fades with speed, load and warmth.
- Ready-made boards, built boards and the online server's check all go through `compileWheel`, so the same wheel rides the same on any of them. A wheel that brings its own `urethane` numbers keeps them.

**Wheels by the rules and as ridden** (`show`, 2026-12-29; the usual wheel's shape and beveled lips unless said):

| wheel | limit: rules \| as ridden | sliding at 10 m/s | slip angle at the limit, degrees | stiffness near straight |
|---|---|---|---|---|
| usual: 72 mm, 44 mm, 78A, 0.7 | 1.09 \| 1.09 | 0.54 \| 0.54 | 8.6 \| 8.6 | 10.3 \| 10.3 |
| 72A | 1.22 \| 1.25 | 0.64 \| 0.77 | 9.4 \| 10.5 | 10.5 \| 9.7 |
| 75A | 1.15 \| 1.17 | 0.59 \| 0.67 | 9.0 \| 9.5 | 10.4 \| 10.0 |
| 82A | 1.01 \| 0.98 | 0.47 \| 0.45 | 8.0 \| 7.4 | 10.2 \| 10.8 |
| 86A | 0.92 \| 0.87 | 0.41 \| 0.36 | 7.5 \| 6.2 | 10.0 \| 11.4 |
| 92A | 0.80 \| 0.70 | 0.31 \| 0.23 | 6.6 \| 5.5 | 9.8 \| 10.3 |
| rebound 0.4 | 1.23 \| 1.37 | 0.65 \| 0.72 | 8.6 \| 10.1 | 11.7 \| 11.0 |
| rebound 0.55 | 1.15 \| 1.22 | 0.59 \| 0.57 | 8.6 \| 9.4 | 10.9 \| 10.6 |
| rebound 0.75 | 1.07 \| 1.05 | 0.53 \| 0.53 | 8.6 \| 8.3 | 10.2 \| 10.2 |
| rebound 0.9 | 1.03 \| 0.92 | 0.49 \| 0.49 | 8.6 \| 7.5 | 9.7 \| 10.0 |
| rebound 0.95 | 1.01 \| 0.87 | 0.48 \| 0.48 | 8.6 \| 7.2 | 9.6 \| 9.9 |
| contact 28 mm | 1.05 \| 1.05 | 0.51 \| 0.54 | 8.6 \| 9.0 | 9.9 \| 9.5 |
| contact 36 mm | 1.07 \| 1.08 | 0.53 \| 0.52 | 8.6 \| 8.7 | 10.1 \| 10.0 |
| contact 52 mm | 1.11 \| 1.10 | 0.55 \| 0.55 | 8.6 \| 8.5 | 10.5 \| 10.5 |
| contact 65 mm | 1.15 \| 1.12 | 0.58 \| 0.57 | 8.6 \| 8.5 | 10.8 \| 10.7 |
| contact 75 mm | 1.17 \| 1.14 | 0.60 \| 0.59 | 8.6 \| 8.6 | 11.1 \| 10.8 |
| 58 mm | 1.09 \| 1.09 | 0.54 \| 0.55 | 8.6 \| 9.2 | 10.3 \| 9.7 |
| 65 mm | 1.09 \| 1.09 | 0.54 \| 0.55 | 8.6 \| 8.9 | 10.3 \| 10.0 |
| 80 mm | 1.09 \| 1.09 | 0.54 \| 0.54 | 8.6 \| 8.3 | 10.3 \| 10.6 |
| 85 mm | 1.09 \| 1.09 | 0.54 \| 0.54 | 8.6 \| 8.2 | 10.3 \| 10.8 |
| round lips | 1.01 \| 1.01 | 0.46 \| 0.46 | 9.5 \| 9.5 | 8.7 \| 8.7 |
| square lips | 1.22 \| 1.22 | 0.63 \| 0.63 | 7.2 \| 7.2 | 13.8 \| 13.8 |
| Snakes 75A: 69 mm, 44 mm, 0.88, round | 1.01 \| 0.94 | 0.46 \| 0.49 | 9.9 \| 9.5 | 8.3 \| 8.1 |
| 82A of low rebound, same shape | 0.98 \| 0.99 | 0.43 \| 0.40 | 8.9 \| 8.8 | 8.9 \| 9.2 |
| Snakes 82A | 0.88 \| 0.77 | 0.36 \| 0.35 | 8.9 \| 7.3 | 8.0 \| 8.6 |
| race board: 76 mm, 65 mm, 76A, 0.9 | 1.23 \| 1.10 | 0.67 \| 0.67 | 8.1 \| 7.1 | 12.4 \| 12.5 |
| race board 2: 78.5, 68.5 mm, 73.5A, 0.84 | 1.36 \| 1.27 | 0.74 \| 0.78 | 7.8 \| 7.5 | 14.1 \| 13.9 |
| single kick: 72 mm, 44 mm, 78A, 0.7 | 1.01 \| 1.01 | 0.46 \| 0.46 | 9.5 \| 9.5 | 8.7 \| 8.7 |
| double kick: 70 mm, 48 mm, 78A, 0.68 | 1.11 \| 1.11 | 0.55 \| 0.55 | 8.6 \| 8.8 | 10.5 \| 10.4 |

Hardness from 75A to 86A takes 20 % off the limit by the rules and 26 % as ridden (31 % at a share of 1); rebound from 55 to 90 % takes 10 % by the rules and 25 % as ridden (37 % at 1). Two of George's wheels come out as he tells them: the lively 75A gives up its grip gently (0.94 at the limit, 0.49 sliding), the dead 82A of the same shape holds more and drops further once it slides (0.99 and 0.40). The lively 82A comes out icy, as he says (0.77 and 0.35), but with less grip at the limit than the 75A, where he reports "a bit more edge grip": open, with the question what edge grip is.

**The game's own skater on the far ends** (`rides`, 200 lb, the gear test's rides, 2026-12-29, the skater trained in PR 434; each cell: share 0 \| 0.5 \| 1; "far off balance" counts 20 hard slides, so one slide is 5 %):

| wheels | race board: hardest turn, g | slide slows him, g | far off balance, % | single kick: hardest turn | slide slows | far off balance | double kick: hardest turn | slide slows | far off balance |
|---|---|---|---|---|---|---|---|---|---|
| as it is | 1.05 \| 0.98 \| 0.87 | 0.43 \| 0.41 \| 0.39 | 0 \| 0 \| 0 | 0.83 \| 0.83 \| 0.83 | 0.30 \| 0.30 \| 0.30 | 0 \| 0 \| 0 | 0.85 \| 0.85 \| 0.85 | 0.34 \| 0.34 \| 0.34 | 0 \| 0 \| 0 |
| 72A | 1.08 \| 1.03 \| 0.97 | 0.49 \| 0.51 \| 0.47 | 0 \| 0 \| 0 | 0.83 \| 0.82 \| 0.81 | 0.36 \| 0.43 \| 0.49 | 0 \| 0 \| 5 | 0.85 \| 0.84 \| 0.84 | 0.43 \| 0.51 \| 0.52 | 10 \| 10 \| 5 |
| 75A | 1.05 \| 0.99 \| 0.91 | 0.45 \| 0.43 \| 0.41 | 0 \| 0 \| 0 | 0.84 \| 0.83 \| 0.82 | 0.33 \| 0.37 \| 0.42 | 0 \| 0 \| 0 | 0.85 \| 0.85 \| 0.84 | 0.37 \| 0.43 \| 0.48 | 0 \| 0 \| 0 |
| 82A | 0.99 \| 0.82 \| 0.66 | 0.35 \| 0.33 \| 0.28 | 0 \| 0 \| 0 | 0.81 \| 0.81 \| 0.80 | 0.26 \| 0.24 \| 0.22 | 0 \| 0 \| 10 | 0.86 \| 0.86 \| 0.86 | 0.29 \| 0.27 \| 0.25 | 0 \| 0 \| 5 |
| 86A | 0.90 \| 0.69 \| 0.54 | 0.30 \| 0.26 \| 0.21 | 0 \| 0 \| 0 | 0.78 \| 0.75 \| 0.68 | 0.22 \| 0.19 \| 0.17 | 0 \| 0 \| 0 | 0.84 \| 0.82 \| 0.78 | 0.25 \| 0.21 \| 0.19 | 0 \| 15 \| 0 |
| 92A | 0.76 \| 0.54 \| 0.54 | 0.23 \| 0.17 \| 0.15 | 0 \| 0 \| 0 | 0.67 \| 0.53 \| 0.53 | 0.16 \| 0.14 \| 0.14 | 0 \| 0 \| 0 | 0.76 \| 0.62 \| 0.53 | 0.19 \| 0.14 \| 0.13 | 0 \| 0 \| 0 |
| rebound 40 % | 1.09 \| 1.10 \| 1.09 | 0.48 \| 0.51 \| 0.54 | 5 \| 5 \| 10 | 0.84 \| 0.84 \| 0.84 | 0.36 \| 0.44 \| 0.50 | 0 \| 5 \| 10 | 0.86 \| 0.86 \| 0.85 | 0.41 \| 0.45 \| 0.51 | 0 \| 0 \| 10 |
| rebound 55 % | 1.09 \| 1.09 \| 1.10 | 0.48 \| 0.49 \| 0.52 | 5 \| 5 \| 5 | 0.84 \| 0.84 \| 0.83 | 0.33 \| 0.34 \| 0.36 | 0 \| 0 \| 0 | 0.85 \| 0.85 \| 0.85 | 0.36 \| 0.38 \| 0.40 | 0 \| 5 \| 5 |
| rebound 75 % | 1.06 \| 1.05 \| 1.03 | 0.45 \| 0.47 \| 0.49 | 0 \| 0 \| 0 | 0.83 \| 0.82 \| 0.82 | 0.29 \| 0.29 \| 0.29 | 0 \| 0 \| 0 | 0.86 \| 0.86 \| 0.86 | 0.32 \| 0.32 \| 0.32 | 0 \| 0 \| 0 |
| rebound 95 % | 1.04 \| 0.95 \| 0.77 | 0.43 \| 0.39 \| 0.40 | 0 \| 0 \| 0 | 0.80 \| 0.73 \| 0.60 | 0.27 \| 0.25 \| 0.24 | 0 \| 0 \| 0 | 0.86 \| 0.80 \| 0.66 | 0.30 \| 0.28 \| 0.28 | 0 \| 0 \| 0 |
| 72A, rebound 40 % | 1.09 \| 1.09 \| 1.07 | 0.49 \| 0.54 \| 0.57 | 5 \| 0 \| 15 | 0.84 \| 0.84 \| 0.85 | 0.45 \| 0.54 \| 0.55 | 5 \| 5 \| 10 | 0.86 \| 0.85 \| 0.85 | 0.48 \| 0.54 \| 0.54 | 0 \| 10 \| 5 |
| 92A, rebound 95 % | 0.74 \| 0.54 \| 0.54 | 0.22 \| 0.16 \| 0.15 | 0 \| 0 \| 0 | 0.56 \| 0.53 \| 0.53 | 0.15 \| 0.14 \| 0.14 | 0 \| 0 \| 0 | 0.64 \| 0.53 \| 0.53 | 0.17 \| 0.13 \| 0.13 | 0 \| 0 \| 0 |

- The kick boards as they are ride as before. The race board as it is loses 7 % of its hardest turn (1.05 to 0.98 g), its swipes break loose more often (75 to 85 % of them slide) and a turn begun at 18 mph at half lean is 8.9 m wide for 8.5.
- Harder wheels now count on the race board (86A: 0.69 g for 0.90; from 75A to 86A the hardest turn falls 30 % for 14 % by the rules, 41 % at a share of 1). Rebound from 55 % to the board's own 90 %: 10 % for 4 %, 21 % at 1. On the kick boards the rider, not the wheel, sets the hardest turn up to 86A, so hardness shows there in slides first (72A slows him 0.43 g for 0.36, 86A 0.19 for 0.22).
- 92A is the hardest ride: 0.53 to 0.62 g at most and 0.14 to 0.17 g in a slide. It stays rideable (nobody far off balance, the half-lean turn at 18 mph holds) because the range above keeps its limit at 0.65 or more; unchecked, 92A of 95 % rebound came to 0.47 to 0.57 and that turn slid wide on two boards.
- Nothing ends more than 15 % far off balance at any share. Before the range was held, 40 % rebound ended 30 % of slides on the race board far off balance at 0.5 and 50 % at 1.

**Checked.** `tests_js/game/bench_wheels.test.mjs` (13): the usual wheel and the single kick ride exactly as the rules at any share; share 0 is the rules for every ready-made board; only the limit, its angle, the stiffness and sliding grip change; the game's reader agrees with `table.mjs` to 1e-12 on, between and past the grid; the game's copy is what `live_wheels.mjs game` writes; no wheel the workshop can build leaves the range; a board handed to the online server as numbers mounts the same wheel; only repeatable arithmetic in the reader. Three older tests on the slidy 88A, 36 mm wheels and on dirt were settled for the new wheels, each with its reason beside it (`groove.test.mjs`: rolling in a rail's groove leaves 4.45 m/s of 6, was 4.69; at 11 m/s hard to the left his lean presses the wheels into the wall with 0.11 to 0.13 of their load, right at what counts as caught, so he is warned but not thrown; `pave.test.mjs`: speed lost on dirt is compared at half lean, and "holds less" by sideways g). The board page's seven lines that moved were measured again on this change by its thread (`open/effects.js`, `tools/gear-test/claims.json`). Results of the whole run: the PR.

**Not known.** Neither the rules' sizes nor the bench's are measured on a real wheel; the bench's size for rebound is George's report fed back through one fitted number (`perLoss`). 0.5 is a middle between two unmeasured sizes, not a finding. What would settle it: the highest sideways g carved without a slide on the race board in the recorded runs (the game says 1.05, now 0.98; the bench's whole board 0.8 with 0.1 g of doubt), MEASURE.md for rebound and wheel stiffness, and George's own feel on beta between a lively and a dead wheel of one hardness. The skater was trained on the rules' wheels; a later training on the table's would let the share rise.

## The truck table the game rides on

```
node tools/gear-lab/live_trucks.mjs game                 writes the game's copy of the solved bushings, site/v3/game/skater/bench_trucks_table.js
node tools/gear-lab/live_trucks.mjs show [single] [200]  what each truck and bushing setting does to that board's trucks under a rider of that weight (lb)
```

The game does not read finished trucks but the solved bushings themselves, and puts each truck together when a board is mounted (`site/v3/game/skater/bench_trucks.js`, `benchMount` in `hardware.js`, 0.1 ms a truck). Only boards from the workshop use it; ready-made boards, which the skater was trained on, ride bit for bit as before.

**What is taken.**

| | What it is | Settings that reach the ride by it |
|---|---|---|
| `K` | How hard a truck pushes back at each lean of the deck: the hanger comes to rest between its two bushings under the rider, and leans 1 / cos(angle) as far as the deck | bushing height, width, shape, hardness; washers, their height and wall; seat and its depth; nut; space between bushings; baseplate angle; the rider's weight |
| `sag` | The rider squeezes the boardside bushing, so the line the hanger turns about gets flatter and the truck turns less for the same lean. The same for cast and precision trucks | pivot length, soft or tall bushings, nut, weight |
| `give` | The road's side force presses the pivot into its cup and the axle steers out of the turn. Trucks on bearings have none | pivot cup's depth, width, hardness; pivot length |
| `reach` | How far the deck can lean before a bushing's edge is squeezed too flat | bushing height and width, baseplate angle |

**Only differences are taken.** The usual truck (44 degrees, barrels of 90 and 88A, 460 N on it) pushes back exactly as the game's rules say, because the skater was trained on that and no truck was ever measured. Every other truck differs from it as much as on the bench (`BENCH_T.share` 1; 0 is the rules alone).

**Where the game leaves the bench.** Each is a judgement, not a measurement.
- Hardness follows the rules' law, 1.8 times for ten points. Gent's formula runs off above 90A, see `stiffOf`.
- A bushing lets go over 3 mm where the table ends. The bench drops it at once, and odd pairs then flip between two answers at deep leans.
- The usual pivot cup counts as a bearing (George, 2026-12-29: cast and precision trucks of one geometry lean and turn the same). Only the difference to the usual cup is ridden.
- `sag` stops at 12 degrees.

**Checked** (`tests_js/game/bench_trucks.test.mjs`): on 300 random trucks the game's push-back is 2.5 % off the bench's fast form on average; the turn with `sag` within 1.5 % of the truck in 3D; the cup within 10 to 20 % of it.

**What it changed** (200 lb, one setting at a time, mean of the three start boards).
- The race board leans 8.6 degrees in a slow turn, not 6.8, and turns it in 2.11 m, not 2.54 (begun at 18 mph: 8.25, not 8.94). Its hardest turn, slides and shimmy stay. The kick boards stay within 2 %; the double kick wobbles from 82.5 mph, not 85.
- Baseplate angle, 16 degrees more: a slow turn leans 5.8 degrees, not 9.8, for about the same radius. By the rules the steeper truck turned tighter; on the bench its hanger works the bushings harder.
- Bushing height is the largest of the new settings: 6.5 degrees of lean at 12 mm, 8.4 at 18 mm.

**Not even.** Softer bushings make the board hook up more suddenly after a slide, and most of that comes at the soft end: 12 g/s at 18A softer, 5.5 on the usual ones.

**What stays small, and why.** With the deck held at one lean a soft cup (75A against 97A) takes 0.12 to 0.2 degrees off the steer at 400 N, up to a fifth of it at speed. A rider doesn't hold a lean, he balances the side force: he leans a hair more and the turn stays within 0.5 %. How far a bump twists the axle in its cup is about a tenth of what the bump steers through the truck, and is left out. The height of a washer's cup does not show in the ride either.

**Not known.** Nothing here was measured on real gear. What would settle it: MEASURE.md 2 (a bushing's push by lean) and 6 (the turn for a lean, loaded).

## Open

- **Lips.** Solved in 3D, the lip's radius still changes grip by about 1 % at equal width and core. George and every rider say lips matter, and that round lips can let go unexpectedly. **The cause is the friction law, not the wheel** (review of PR 427, repeated here). Handed made-up footprints in place of a solved one, `wheel.mjs` gives the usual wheel at 233 N a limit of 1.13 with the load spread evenly over all 52 mm of its width, 1.07 over 26 mm, 1.02 over 13 mm and 0.94 over 6 mm. Halving the width in use costs 5 %, and a lip moves a few percent of the load, so no lip can change grip by more than about a percent here, however exactly the wheel is solved. The other candidates fail the same way in this model: tipped 2.5 degrees either way, round and square lips stay within 0.01 of each other (the review's solve), and skin on the lips adds at most 0.004. An axle that bends, a crowned road and skinned lips can only matter together with a friction law that cares about pressure peaks or edges: a sharp edge catching the road's texture, urethane that tears or smears where the pressure peaks. A more exact solve of the same shape will not do it. Apart from that, makers pair lip shapes with widths, cores and urethanes, so part of what riders feel is those. A wheel sawn in half, to see the core and the side walls, would settle the largest guess in the shape. What is known from elsewhere, 2026-12-29: (1) Fortunato, Ciaravola, Furno, Scaraggi, Lorenz and Persson, "On the dependency of rubber friction on the normal force or load: theory and experiment" (arXiv:1512.01359), go through five reasons why rubber friction on roads falls with pressure and find that in most cases it is mainly frictional heating, which also makes friction depend on the slide's history. That is the pressure dependence this bench has, and since `warm.mjs` the history too. The paper is about friction against the nominal pressure, so it speaks against a further law for even pressure; it says nothing on an edge digging in or urethane tearing, and those stay open. (2) A shop's guide says lips change grip itself, through flex, and so backs George's report: "a sharp lip will flex and dig into the pavement when turning, providing more grip", rounded lips "generally offer less traction", and with square lips "the thickness of the lips will determine how much they grip"; a lip with more urethane behind it "allows for smoother slides as the lips aren't digging into the pavement as hard" and makes "the kickout of the slide easier with less hookup" ([Motion Boardshop](https://motionboardshop.com/pages/how-lip-shape-and-profile-effects-wheels); a shop's account, not a measurement). The bench's slice has straight side walls, so it knows no thin or thick lip. Since a thin lip flexing is a claim about shape, that shape (a `lipThick`) is tried first, with the limit and the loop of a slide (`warm_lab.mjs loop`) as the measures; a law for edges that dig in or tear is the other candidate and stays open. Whether the shape alone will show anything is open too, for the reason above: this friction law gives little for moving load across the width. Two wheels that differ only in their lips, through MEASURE.md number 1, would say whether there is an effect to explain. The bench does agree with George on where the load goes: `site/v3/game/skater/lip_load.js` gives the share on 12 strips across the wheel, fitted to the 13 shapes solved in 3D and to the 14 wheels of `tables/core_strips.json` with cores of other sizes and places (the leading third of the wheel within 10 % at worst). One rule covers them: the load moves toward the leading lip in step with the depth of urethane, since the road pushes at one end of it and the core holds the other. It holds for worn wheels too, which were not fitted: 6 worn and 2 new ones in `tables/worn_strips.json`, within 8 %. It is there for wheels that wear; grip does not read it.
- **The lips scrub.** In the solve an overhanging lip slides outward on the road each time it is pressed, at the full friction of the road. That costs grip and wears the lip, and it is not handed to `wheel.mjs` yet.
- **82A against 75A Snakes at the limit.** George felt a bit more edge grip on the 82A, and the maker calls the 82A "a totally new SSF formula", "grippier than the 75a SSF". The model gives it less, with the same guessed rebound (0.88) for both. A lower rebound for the 82A would lift its limit but also make it less icy than the 75A. A ball drop on both wheels would settle the rebound.
- **Fade with speed.** Sliding grip falls from about 0.93 at 4 m/s to 0.41 at 18 m/s, faster than in the live game (`lab.mjs live usual`: half speed 7 against 32 m/s). Recorded runs through `tools/physics-bench` should decide.
- **Limit angle.** The limit comes at 9 to 21 degrees of slip, 15 for the usual wheel; the live game has it near 9. Near straight the bench is softer than the live game (8.5 against 10.4 per radian). The 3D solve brought both closer (they were 21 degrees and 8.0).
- **The hardest steady turn is only good to 0.1 g** (`limit` in board.mjs; review of PR 452): just before the spin the balance ripples about nought. The ripples may come from the grid of the wheel curves (`wheelCurves`); one try with a finer grid would tell. Until then compare the lean at which a board lets go.
- **Rolling resistance** is 0.8 % for the usual wheel, the live game has 0.25 %. It also sets how warm a wheel runs.
- **Who gets the friction heat.** Wheel and road share it as two bodies that meet cold (24 % to the wheel). But the spots that touch are the road's high points: each stays under the wheel for the whole pass while new urethane streams over it, which argues for nearer half to the wheel. That would change the friction calibration too, so it is left for a review.
- **Does a slide ease while it lasts? Untested.** The model says 14 to 18 % over 1.5 s, about 9 to 13 % per second. The recorded runs neither show it nor rule it out (skating simulation thread, 2026-12-29: 26 slides of 1.2 s or more from two riders give 0 % per second, with a 90 % range of -10 to +9; the two riders disagree, and the speed falls by half meanwhile, which by itself would raise the grip). The bench sits at the edge of that range. Half of the friction heat going to the wheel would mean about -17 % per second, outside it. Several slides of 3 s at a held angle on one even slope would tell, or the thermometer of MEASURE.md number 14.
- The steps along the patch, usual wheel, 18, 36 and 144 steps: at 10 m/s the limit is 1.11, 1.11, 1.10 and the slide at 50 degrees 0.52, 0.52, 0.52; at 4 m/s 1.15, 1.14, 1.13 and 0.93, 0.96, 0.96; at 18 m/s 1.04, 1.03, 1.05 and 0.41, 0.41, 0.41. The 75A Snakes move as little. (On the strips' springs other wheels stayed within 4 % between 36 and 288 steps.)
- **How long the wave's stress lasts** (`FADE` in wheel.mjs) is a guess: half the time its echo takes to return from the core. With half that the limit falls by about 7 %; the calibration would take that up, the shape of the curve would not.

## What is not in it yet

- Wear and break-in: the surface a slid wheel gets depends on the pavement's grit (George), and skin wears off; here skin is either on or off (`skin`). The warmth of a wheel is worked out by `warm.mjs` but `summary.mjs` and the live tables still take a wheel at the air's temperature.
- Any shape a player builds: a new shape takes 13 minutes to solve in 3D. The tuning page needs a fast form fitted to solved shapes, as the bushings have.
- Wet roads.
- Hook-up after a slide as a process in time. The curves are steady states. `board_time.mjs` rides a whole board through a slide on those steady curves; a wheel's own build-up of side force and warmth during the slide are not in it.
- A rider who steers. `wobble.mjs` has a passenger and a rider who rights himself with late ankles; the slide of `board_time.mjs` a twist that follows an angle. None of them looks where he is going, shifts his weight or uses his arms.
- Of all this the live game reads the wheels ("The wheel table the game rides on") and the trucks' bushings and pivots ("The truck table the game rides on"). Deck, weights, warmth and wobble stay here. What they would change: "Beside the live game".
