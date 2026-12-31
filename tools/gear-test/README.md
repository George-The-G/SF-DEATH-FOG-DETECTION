# Gear test

Does every setting on the Board and Skater tabs change how the board rides, and how? This turns each setting from low to high with everything else left alone, rides the same made-up rides in the realistic simulation, and says what came of it. No recordings are used. Same code, same numbers.

```
node tools/gear-test/gear.mjs                                   everything, 2 to 3 minutes on 4 cores
node tools/gear-test/gear.mjs run --only truck.angle,wheels     a few settings, seconds each
node tools/gear-test/gear.mjs run --save after.json             keep the numbers
node tools/gear-test/gear.mjs compare before.json after.json    what a change to the physics did to the gear
node tools/gear-test/gear.mjs check [after.json]                do the descriptions on the page still hold?
node tools/gear-test/gear.mjs list                              settings and measures
```

`--full` shows every measure on each board.

## When to run it
- **Changing the skating physics:** `run --save` before and after, `compare`, then `check`. When a claim no longer holds, correct the text in `site/v3/game/open/effects.js` and its numbers in `claims.json` together. How close the ride is to real riders is a different question: `tools/physics-bench/`.
- **Adding a setting:** give it a usual range in `site/v3/game/open/settings.js`, run it, write its text and claims. `tests_js/game/gear_test.test.mjs` fails until all three are there.

## What is ridden
Three fresh workshop boards (no kick, single, double), a 200 lb rider. Tuck, roll-out and pushing; half and full lean turns at 9, 18 and 31 mph; 20 thumb swipes into slides; and a nudge at rising speed to find where the board wobbles by itself. Results are averaged over the boards, so that one odd ride decides nothing.

| Verdict | Meaning |
|---|---|
| clear | A rider would notice it from low to high of what people really use |
| only at the ends | Noticed only at settings hardly anybody uses |
| too little | It reaches the ride, but nobody would notice |
| nothing | The ride is the same, bit for bit |

What counts as noticed (`feel` in `site/v3/game/open/rides.js`) is our own judgement, not measured on riders. So are the usual ranges.

`!` marks a setting that does otherwise than real gear, or misses something real gear does. A plain text on the page doesn't make up for that: it says what the simulation does.

## Found on 2026-12-29
- **Nothing, looks only:** fabric, glasses, height, stance (mirrored), feet apart, front foot, back foot, In the wind, Slide entry.
- **Too little to notice:** deck length (since 2026-12-30 it no longer moves the trucks), hanger width, wheel diameter, wheel core, bushing rebound, deck stiffness, flush mount up to 5 mm, bolts to kingpin, arms. Since the trucks of own boards come from the gear bench (2026-12-30): pivot length, all three pivot cup sizes, washers, a washer cup's height and wall. Space between bushings and bushing height no longer belong here.
- **Unlike real gear:**
  - Ride height and riser: makers say higher turns more. Here that is so only at walking pace (see "Board workshop" in `docs/game/SKATING.md`).
  - 16 degrees more baseplate angle leans the deck far less in a slow turn for about the same radius (2026-12-30); makers say steeper turns tighter, which holds per degree of lean, not per push.
  - Contact patch and wheel core hardly change grip in a turn, wheel hardness hardly changes the slide angle.
  - Wheel diameter should help on rough roads, but the simulation's roads are smooth.

## What real gear is said to do
Used for the `!` marks. Makers and riders, no measurements:
[narrow hangers, Max Dubler](https://www.maxdubler.com/blog/2019/5/20/narrow-hangars-for-downhill-and-freeriding-explained),
[trucks, Motion](https://www.motionboardshop.com/pages/how-to-truck-information),
[bushings, Motion](https://motionboardshop.com/pages/bushings-guide),
[trucks, The House](https://www.the-house.com/learn/understanding-longboard-trucks/),
[wheels, Orangatang](https://orangatangwheels.com/pages/longboard-wheel-buyers-guide),
[wheels, Stoked](https://stokedrideshop.com/blogs/ultimate-guides/the-ultimate-longboard-wheel-guide),
[longboard wiki, skatedeluxe](https://www.skatedeluxe.com/blog/en/wiki/longboarding/longboard-wiki/).

## While things change

The rides above hold a turn and read it off. `moving.mjs` holds nothing: linked carves, a quick flick, the game's bad pavement, a stone under one side, five slides on the same wheels, a nudge at speed, carving on the flat. Every setting goes through in seven even steps, so that a bend, a jump or a turning point shows, and `pairs` turns two at a time. A difference has to be more than a rider notices and more than twice the ride's own luck (the same board under a rider half a pound heavier or lighter).

```
node tools/gear-test/moving.mjs                              every setting, 50 seconds on 4 cores
node tools/gear-test/moving.mjs run --only wheels --full     a few, with every measure
node tools/gear-test/moving.mjs pairs --base single          which settings change what another one does, 90 seconds
node tools/gear-lab/moving_lab.mjs --board none              the same kind of question to the detailed models, also for settings that are only drawn, 3 minutes
```

How to read a row: "2.6 steps, +19 %" is the change over what people use. A step is the least a rider would notice (our own judgement), so 2.6 steps is NOT 2.6 times. For a list, the percent is from the lowest to the highest choice. The numbers are the mean of three boards; `BOARDS DIFFER` marks a row where some go up and others down, with the steps of each. Look at those boards one by one (`--base`).

A nudge is held against the same ride without it, and read by how much of each swing is left in the next one. 100 % would never die out.

Found 2026-12-30 (made-up rides, nothing measured on a real board; over what people use):

- **Felt only once the road is not smooth:** hanger width (a stone at 27 mph knocks a 105 mm board round 40 % harder than a 180 mm one, 9 to 43 % between 16 and 35 mph), wheel diameter (+16 % shimmy from 65 to 80 mm), bushing rebound (+19 % from 35 to 85 %), foot places (13 to 14 %). The descriptions on the page come from smooth roads.
- **The road was too smooth in the small, and wheel set the wrong way round.** Both put right the same day for own boards (`skater/grit.js`, `wheelShape` in `skater/workshop.js`); see "Rough road and wheel shape" below. Until then speed lost on rough road did not depend on the wheels at all.
- **Deck twist does little, but what it does is there now.** Until 2026-12-30 the page's softest deck (400 Nm per rad) was three to four times as firm as plain maple. Own boards now twist as the deck model says (`twistOf` in `skater/deck_ride.js`): 104 at 0 %, 560 at 25 %, 2,450 at 100 % on a 21 in wheelbase, softer the longer and narrower it is. The start boards ride as before within what a rider notices. What a stiffer deck (0 to 95 %) does: a single kick wobbles from 80 mph instead of 75, with a steep rear truck from 68 instead of 60; a race board of plain maple lets 1 in 5 swipes pass without a slide, a carbon one none. A guess like the cloth in it: nothing measured on a real deck.
- **Firm ankles hide part of the wobble.** `CALM` in `board_sim.js` calms every board. As it is, 35 to 85 % of bushing rebound leaves 38 to 45 % of each swing at 35 mph on the double kick, 28 to 31 on the single, 19 to 21 without a kick. With `CALM` off in a scratch copy: 84 to 101, 58 to 67, 30 to 32. Weight counts either way (at 55 mph, 140 to 260 lb: 25 more points on average).
- **Not even.** Softer bushings let a slide hook up more suddenly, and faster the softer they are: +19 % at 5A under the start board's own, +45 % at 8A; harder than that changes little on average. Most other settings act evenly over what people use.
- **Little in both the game and the detailed models:** space between bushings, bolts to kingpin, bushing seat, seat depth, the pivot cup's sizes, contour.
- **Wheelbase, truck angle, ride height, length** (measured with the geometry of PR 460): a longer wheelbase shimmies more on bad pavement at 22 mph (4.2 to 9.3 deg/s from 17 to 26 in) but calms a nudge (at 35 mph 39 down to 25 % of a swing is left). Steeper trucks shimmy much more there, and unevenly (8 degrees flatter -45 %, steeper +90 %), and calm a nudge less (19 to 43 %). Taller trucks turn less (-16 to -19 %) and hardly change the road's part. Length alone changes next to nothing. At 40 mph the wheelbase with the most shimmy lies in the middle, elsewhere for each board and speed. The detailed models agree on angle over bumps and on wheelbase turning less per bump, not on shimmy. On the single kick they do not agree that a longer wheelbase is calmer either: quick bumps swing it more (5.3 to 6.7), its shake at 56 mph grows faster (1.44 to 1.97 a second), and only slow bumps fall.

### Deck shape and weights

In the ride since 2026-12-30 (`skater/deck_ride.js`), measured both ways, mean of three boards over what people use:

- **Concave:** 6 % less shimmy on bad pavement from 6 to 20 mm, 6 % less knocked round by a stone, slides begin a touch sooner. Evenly.
- **Drop length:** only counts where it reaches a foot: turns begun at 18 mph get 5 % tighter on the kick boards between 19 and 24 in and do not change below 14.
- **Weights:** a stone knocks the board round 4 % less at 4 lb than at 1. 3 lb out at the tail (40 in) delay a slide by 28 ms, between the trucks by no more than 5 on average.
- **Little everywhere:** contour, rocker and camber, their place and reach, the drop's place, how low a weight hangs, deck stiffness.

### All of it together

Rough road, wheels, trucks, bushings, deck and weights in one ride (2026-12-30), against rough road and wheels alone. Made up, nothing measured on a real board:

- **Hard slides:** 1,296 of them (three boards, good and bad pavement and dirt, 150 to 260 lb, 20 to 45 mph). Nobody fell in either. He leans past 25 degrees off balance in 36 % of them, 32 % before; the middle slide goes 1 to 3 degrees further on good pavement. Trucks and deck share this about equally.
- **Light swipes** (192, 56 to 68 px, 18 to 49 mph) begin a slide as before: 97, 98 before. Without a kick 29 of 64, 28 before.
- **Shimmy on bad pavement** is 4 % more without a kick, 8 on the single kick, 13 on the double. Longest wheelbase and heaviest rider shake most: 17 to 26 in gives 5.8 to 11.4 deg/s, 140 to 260 lb 8.2 to 12.6. What the other settings change of it, in percent, stayed about the same.
- **The double kick** wobbles sooner, most with the front foot back (4 in: from 73 mph, was 80).
- **Got worse:** a light rider (140 lb) riding switch on the no kick board loses his balance for 0.2 s in about 6 % of hard slides, 2.4 % before (500 slides, two seeds; found in the review of PR 472). It comes from the truck table; at 200 and 350 lb nothing clear changes.
- **Added weights** need nothing more against rough road. The 15 % less shaking of `tools/gear-lab/MASS.md` is for a stutter above about 60 Hz; the short bumps here come at 22 to 58 Hz at 22 mph, where a heavier board moves the same.

### Flex along the length

`deck.flex`, own boards, since 2026-12-31: mm that 200 lb in the middle press the deck down. The softest deck of the bench (plain maple, seven plies) gives about 2 mm under his feet, so a carving deck of thin bamboo and glass could not be set at all. From 0 to 45 mm, mean of three boards: a slow turn 2.43 to 2.07 m, one begun at 18 mph 10.3 to 9.2 m, shimmy on bad pavement 9.4 to 12.3 degrees per second, wobble 78 to 75 mph (double kick 60 to 55). On the double kick at 13 mph his middle rises 0.8 cm in linked carves on a stiff deck, 4.2 on one of 40 mm. How far real decks give, how firm riders hold their knees on them and how much they play along are guesses.

### Warm wheels and new skin

`skater/warm_wheels.js`, own boards, since 2026-12-31. `fadePct` (six slides in a row on the same wheels) shows it: the last two slow him less than the first two by 7 % on the usual wheels, 11 % at 55 % rebound, 5 % at 90 %, 14 % with new skin; more on soft and narrow wheels and under heavy riders (16 % at 350 lb). A wheel of low rebound grips more while it is cold and slides like a lively one once it is warm. Three minutes of linked full carves at 29 mph warm the front wheels by 40 to 55 C, gentle ones by 8 to 17; rolling straight hardly warms them. The front wheels warm more than the rear ones: he steers with them. Skin: 0.03 to 0.05 g more in the first slides, all gone after four. Nothing was measured on a wheel: MEASURE.md of the gear lab, number 14, would settle the warmth, and one new wheel slid until it stops shining the skin.

### Speed wobble

Until 2026-12-30 firm ankles (`CALM` in `board_sim.js`) hid what gear does here. On own boards they now firm up less, but sooner, while the board rolls, so the settings riders name show, the way they say it: a steep rear truck, sharper edges, livelier bushings, a front foot further back and more weight wobble sooner; a steeper front truck and round lips later. On the double kick, mph at which a nudge begins to grow: as it comes 60, both trucks 8 degrees flatter or steeper 70 or 50, only the rear one 73 or 48, front foot 0 or 4 in back 63 or 55, rider 140, 200, 260 lb 68, 60, 58.

- **The speed is held** in the nudge, as a hill does. Until the review of PR 474 the board rolled free on the flat; a swing brakes, so it slowed below its own limit before it was read, and every wobble speed here came out 5 to 17 mph too high. Numbers from before that are not comparable.
- He stands low in it. Standing up a double kick swings from 56 mph (64 before this change), with the rear truck 8 degrees steeper from 40 (52); on a 10 % hill within 4 mph the same. No single setting within what people use goes below that; `gear_wobble.test.mjs` holds the shakiest up to 36 mph.
- A rider of 260 lb on a steep rear truck wobbled from 20 mph before; now from 40. With the ankles firming up as slowly as on ready-made boards (18 instead of 11 m/s) a second, slower swing begins at 24 mph on steep trucks.
- In a slide (`CALM.slides`) they are never less firm than before, or the kick boards ended hard slides far off balance more often; between 6 and 18 m/s they are firmer, 2.4 times at 11 m/s, because `ownFull` counts there too.
- Of 1,296 hard slides begun at 20 to 45 mph nobody fell; past 25 degrees off balance 150 of 432 without a kick (160 before), 112 (119) on the single, 192 (187) on the double. A 350 lb rider in switch without a kick loses his balance in 11 % of slides, 44 before.
- **Got worse:** on the double kick a rider of skill 0.3 to 0.55 who begins a slide at 47 to 56 mph is off balance for 0.2 s in 24 % of them at 200 lb (6 before), 14 % (4) at 140 lb. Nobody falls; above skill 0.55 hardly anything changes. Found in the review, 400 slides each, two seeds.
- Bad pavement shakes own boards about 10 % less than before, because his ankles are firm sooner.

### Rough road and wheel shape

`gear.mjs` rides two things on rough roads: `shimmyDeg`, straight over bad pavement at 18, 22 and 27 mph from four places each, and `dirtMph`, half a minute down a dirt road. Before and after the short bumps and the wheel's shape (2026-12-30, mean of three boards, over what people use; nothing measured on a real road):

| | shimmy before | now | dirt road before | now |
|---|---|---|---|---|
| Hanger 105 to 180 mm | -7 % | -17 % | +0.1 mph | +0.3 mph |
| Wheel 65 to 80 mm | +15 % | +14 % | +0.1 mph | +1.1 mph |
| Wheel 75A to 86A | +8 % | +8 % | +0.1 mph | -0.7 mph |
| Core -60 to 100 | +3 % | -11 % | -0.0 mph | +0.3 mph |
| Contact 36 to 65 mm | +7 % | +9 % | -0.0 mph | -0.7 mph |
| Bushing rebound 35 to 85 % | +19 % | +17 % | +0.0 mph | +0.0 mph |

- By board (no kick, single, double) at 22 mph: hanger -20, -17, -12 %; wheel size +16, +13, +15 %; core -17, -11, -8 %; bushing rebound +10, +16, +23 %. At 18 and 27 mph the same way and about as much. Hardness is no rule: harder shimmies less without a kick (-13 %) and more on the double kick (+17 %).
- Lip and edge radius stay under what a rider would notice (since 2026-12-31). Until then a hand-set table let 1 mm slow a slide 26 % more than 10 mm; whole wheels solved with each lip don't show that (`tools/gear-lab/lips_lab.mjs`). Ready-made boards still use the table until the next body training.
- Width by itself, core size and core width stay under what a rider would notice. What is felt of a wide wheel is its contact patch and where its core sits.
- A bigger wheel still shimmies more, unlike what riders say: its side force builds up over a longer way (`relaxLen`), and with that held the difference is gone.

## Files
`site/v3/game/open/settings.js` what is turned and how far · `site/v3/game/open/rides.js` the rides and measures (the Board tab runs some of them too) · `judge.mjs` verdicts and claims · `claims.json` the numbers behind each text · `gear.mjs` the command · `moving.mjs` the moving rides

## Where he stands

Measured 2026-12-30 on own boards, with the skater trained with many foot places. Made-up slides with the hand down, 600 for each number, share in which he was far off balance for a fifth of a second. Middle: how far ahead of the middle between the trucks he stands, toward the nose, both feet 26 cm from there.

| Riding switch | 5.5 cm back | usual | 3.5 cm forward | 5.5 cm |
|---|---|---|---|---|
| No kick, 200 lb | 4.7 % | 14.2 | 22.2 | 29.0 |
| Single kick, 200 lb | 0.7 | 5.5 | 10.3 | 14.5 |
| Double kick, 260 lb | 0.2 | 3.8 | 12.7 | 18.3 |

Nose first it was 0.0 % at every one of these places, but for 0.3 % on the double kick at 5.5 cm back. So the page warns from 3.5 cm forward, and only about riding switch. An earlier table mixed both ways of riding and hid that. How wide he stands made no difference beyond chance, and a new board's own places (2 in behind the front bolts, 1 in ahead of the back ones) came out no worse than the usual ones (1,200 slides each, both ways of riding mixed). The gear test rides nose first, so it does not see this; it covers where a double kick begins to wobble.
