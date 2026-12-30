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
- **Too little to notice:** deck length (since 2026-12-30 it no longer moves the trucks), hanger width, wheel diameter, wheel core, bushing rebound, deck stiffness, flush mount up to 5 mm, bolts to kingpin, space between bushings, bushing height, arms.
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

## Files
`settings.mjs` what is turned and how far · `site/v3/game/open/rides.js` the rides and measures (the Board tab runs some of them too) · `judge.mjs` verdicts and claims · `claims.json` the numbers behind each text · `gear.mjs` the command

## Where he stands

Measured 2026-12-30 on own boards, with the skater trained with many foot places. Made-up slides with the hand down, 600 for each number, share in which he was far off balance for a fifth of a second. Middle: how far ahead of the middle between the trucks he stands, toward the nose, both feet 26 cm from there.

| Riding switch | 5.5 cm back | usual | 3.5 cm forward | 5.5 cm |
|---|---|---|---|---|
| No kick, 200 lb | 4.7 % | 14.2 | 22.2 | 29.0 |
| Single kick, 200 lb | 0.7 | 5.5 | 10.3 | 14.5 |
| Double kick, 260 lb | 0.2 | 3.8 | 12.7 | 18.3 |

Nose first it was 0.0 % at every one of these places, but for 0.3 % on the double kick at 5.5 cm back. So the page warns from 3.5 cm forward, and only about riding switch. An earlier table mixed both ways of riding and hid that. How wide he stands made no difference beyond chance, and a new board's own places (2 in behind the front bolts, 1 in ahead of the back ones) came out no worse than the usual ones (1,200 slides each, both ways of riding mixed). The gear test rides nose first, so it does not see this; it covers where a double kick begins to wobble.
