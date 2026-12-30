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
- **Adding a setting:** give it a usual range in `settings.mjs`, run it, write its text and claims. `tests_js/game/gear_test.test.mjs` fails until all three are there.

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
- **Nothing, looks only:** glasses, height, stance (mirrored), feet apart, front foot, back foot, In the wind, Slide entry.
- **Too little to notice:** hanger width, wheel diameter, wheel core, bushing rebound, deck stiffness, flush mount up to 5 mm, bolts to kingpin, space between bushings, bushing height, arms.
- **Unlike real gear:**
  - Ride height and riser: makers say higher turns more. Here that is so only at walking pace (see "Board workshop" in `docs/game/SKATING.md`).
  - A flat bushing seat holds the deck up more here; guides call it the less stable one.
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

Found 2026-12-30 (made-up rides, nothing measured on a real board):

- **Felt only once the road is not smooth:** hanger width (a stone knocks a 105 mm board round 40 % harder than a 180 mm one), wheel diameter, bushing rebound, foot places. The descriptions on the page come from smooth roads.
- **The road is too smooth in the small.** The game's bad pavement has no waves shorter than 0.5 m, and good pavement has none at all. Long waves tip a wide axle as much as a narrow one; stones and cracks, which lie under one wheel, do not. So bad pavement hardly tells hangers apart (9.0 to 8.4 deg/s of shimmy; a bump under one wheel in the detailed models: 36 % less at 180 mm). Speed lost on it does not depend on the wheels at all. In a scratch copy with bumps of 0.13 to 0.45 m and at most 1 mm [GUESS], hanger width changed the shimmy 20 to 14.5 deg/s.
- **Wheel set is the wrong way round.** An offset core sits near the inner lip, so the wheel stands further out and the track is wider (`tools/gear-lab/mass.mjs`: 128 mm centered, 169 fully offset on the race board). `mountTruck` makes it narrower (165 to 129) and does nothing for inset. 36 mm of track is worth as much as that much hanger.
- **Deck stiffness starts too high.** Twist counts below about 250 Nm per rad; plain maple is at about 130 (DECK.md), the page's softest deck at 400.
- **Firm ankles hide the wobble.** `CALM` in `board_sim.js` calms every board alike. With it off in a scratch copy, bushing rebound, ride height, wheel hardness and weight count in how a shake dies (from 35 to 85 % of bushing rebound a nudge at 35 mph dies 0.65 a second slower; with it on, 0.05).
- **Not even.** What a setting does can hang on another one: on the single kick a longer wheelbase adds 3.5 times as much shimmy on bad pavement with trucks 8 degrees steeper as with trucks 8 degrees flatter. Bushings softer than about 5A under the start board's own let a slide hook up much more suddenly; harder than that changes nothing there. Shimmy at 40 mph is worst near a 20 in wheelbase and less on either side. Most other settings act evenly over what people use.
- **Game and detailed models disagree** on wheelbase over bumps: longer shimmies more in the game (4.2 to 9.2 deg/s from 17 to 26 in), a bump swings it less in the models (10.7 to 6.1 deg/s per mm). Part of it is that `CALM` makes short boards calmer on purpose. Which is right is open.
- **Little in both the game and the detailed models:** space between bushings, bolts to kingpin, bushing seat, seat depth, the pivot cup's sizes, contour and concave (for the board's own motion; concave is about how the feet hold).

## Files
`settings.mjs` what is turned and how far · `site/v3/game/open/rides.js` the rides and measures (the Board tab runs some of them too) · `judge.mjs` verdicts and claims · `claims.json` the numbers behind each text · `gear.mjs` the command · `moving.mjs` the moving rides

## Where he stands

Measured 2026-12-30 on own boards, with the skater trained with many foot places. Made-up slides with the hand down, 600 for each number, share in which he was far off balance for a fifth of a second. Middle: how far ahead of the middle between the trucks he stands, toward the nose, both feet 26 cm from there.

| Riding switch | 5.5 cm back | usual | 3.5 cm forward | 5.5 cm |
|---|---|---|---|---|
| No kick, 200 lb | 4.7 % | 14.2 | 22.2 | 29.0 |
| Single kick, 200 lb | 0.7 | 5.5 | 10.3 | 14.5 |
| Double kick, 260 lb | 0.2 | 3.8 | 12.7 | 18.3 |

Nose first it was 0.0 % at every one of these places, but for 0.3 % on the double kick at 5.5 cm back. So the page warns from 3.5 cm forward, and only about riding switch. An earlier table mixed both ways of riding and hid that. How wide he stands made no difference beyond chance, and a new board's own places (2 in behind the front bolts, 1 in ahead of the back ones) came out no worse than the usual ones (1,200 slides each, both ways of riding mixed). The gear test rides nose first, so it does not see this; it covers where a double kick begins to wobble.
