# Runs from any rider (RaceBox CSV)

Recordings, and everything made from them, stay in the git-ignored `data/calibration/`. Riders' names, dates and tracks don't go in the repository either.

1. `node tools/calibration/racebox.mjs <out folder> <rider> <files.csv ...>` finds every descent in the files, leaves out lifts back up, matches it to a
   level by position, and works out the board's angle. A road the game lacks gets a makeshift one from the rides themselves: GPS height, no camber.
2. Before looking at any result, put one run per road in `exam.json` beside the runs: `{ "runs": ["<id>"] }`. They are left out until `--exam` is given.
3. `node tools/calibration/predict_rider.mjs <runs.json> --wind <file>` rides each clean tuck and each slide in sim2 with that rider's gear, and compares
   the speed lost with the recording and with how much the rider differs from himself.
4. `riders.mjs` splits a run into slide, tuck, carve, push and stop for other tools.

**Slide angle.** Gyro against the GPS path. The box's mounting and delay are fitted where the board grips. In a slide the gyro is counted from both ends;
`slipMiss` says how far the two disagree. Over about 10 degrees, don't use that slide's angle.

## A second rider, only the gear changed (2026-12-28, 6 runs, 52 slides, 3 more runs kept for the exam)
- ZM-1 trucks, 20 inch wheelbase, 78 mm 76A race wheels with a 70 mm patch. Weight, bushings, stance and wheel rebound are assumed.
- Grip: slide force 0.59 to 0.63 g in sim2, 0.64 to 0.70 g recorded, by road. The wheel table alone gave the new wheel 5 % more peak grip and 3 % more
  sliding friction than Ryan's. No constant was changed.
- Speed lost in a slide, asked for 40 degrees as in Ryan's test: off by 5.8, 7.0 and 8.7 km/h rms on three roads. The same slide in two of this rider's
  own runs differs by 4.8, 2.9 and 8.8. So one road of three is within the bar.
- What is off is timing, not grip. An average real slide is out to 52 degrees in 0.4 s and gripping again 1.4 s after the braking starts. With the learned
  controller sim2 breaks loose 0.2 s early, goes 10 to 15 degrees further, and is still at 20 to 30 degrees when the rider is already rolling.
- Drag (at 90.7 kg and Ryan's drag area): sim2 gains 1 to 3 km/h too much in 3 s of tuck. Drag over weight is what a recording shows, so the rider's weight has to be known first.

## Practising on real slides (2026-12-28)
`spikes/calibration/real_slides.mjs`: 36 slides of the second rider beside as many made-up ones, from the game's `weights.json`, about 8 minutes on four
cores. The table is how far off the speed is at the end of a slide, given the real angle (km/h rms). "Never seen" trainings left that road out.

| | game weights | trained | the rider against himself |
| --- | --- | --- | --- |
| road A, never seen | 8.8 | 2.6 | 4.8 |
| road B, never seen | 8.6 | 4.4 | 2.9 |
| 21 slides of the exam runs (roads known, runs not) | 12.0 | 3.6 | |
| Ryan's 28 slides, never seen, `ryan.mjs` | 6.5 | 5.7 | 5.2 to 5.7 |
| made-up linked slides past 95 degrees | 13 % | 19 % | |
| made-up linked slides within 15 degrees of the angle asked | 75 % | 63 % | |

- An average slide now breaks loose, peaks and grips again within about 0.1 to 0.2 s and 5 degrees of the real one.
- Without varied weight and grip it learned one road by heart: after a minute the unseen road was at its best, after eight much worse. More slides help, more hours don't.
- Not in the game: linked made-up slides got worse, and this is the old control, where the thumb asks for an angle. It says nothing yet about the new swipes.
- Road B has 7 slides, so one bad slide moves its number by 2 or more. The exam has been used once; a new rider or a new day is the next fair one.

## The same slides with one thumb (2026-12-28)
`spikes/calibration/thumb_strokes.mjs` looks for the thumb stroke that recreates each of the 36 slides, through the game's thumb and the new body swipes
(`slide_weights_body.js` as on beta). No training. Rider 91 kg with 0.34 m² of drag in the tuck, no wind.

- Every slide has a stroke that matches it, and none ends in a fall: end speed within 0.8 km/h rms (worst 1.8), back straight within 0.06 s, peak angle
  within 5 degrees. So the late exits above came from the old control and the test pilot, not from the grip model or the body.
- Each stroke was fitted to its own slide with nine numbers. This shows what the controls can reach, not that a player would do it.
- The peak falls 10 to 14 degrees short in five slides, four of them past 65 degrees.
- The typical stroke: a swipe of about 90 pixels in 0.08 to 0.12 s, begun 0.3 s before the braking, held 0.8 to 1 s.

The same strokes, all changed the same way (rms over the 36 slides):

| change | end speed, km/h | back straight, s | didn't slide |
| --- | --- | --- | --- |
| none | 0.8 | 0.06 | 0 |
| 0.1 s earlier or later | 0.9 to 1.2 | 0.09 to 0.14 | 0 |
| 86 or 104 kg, or 7 % less or more grip | 1.2 to 1.7 | 0.07 to 0.12 | 0 |
| swipe 10 % longer | 3.5 | 0.10 | 0 |
| swipe 10 % shorter | 7.0 | 0.36 | 8 |
| swipe 40 ms slower | 8.9 | 0.45 | 14 |

Moment, weight and grip hardly matter; how fast and how far the thumb swipes decides whether the board breaks loose at all.

**Weight and wind.** Coasting shows only drag over weight. This rider's is about 33 to 39 cm² per kg with the board on calm days, Ryan's about 30.
Wind from a 3 km weather model made the coasting less consistent overall and the simulated slides no better, so calm days are the ones to use.

## A computer rider that chooses for itself (2026-12-28)
`spikes/rider/rider.mjs` rides a level with one thumb and the body swipes, as a player would. It looks down the road, takes a line that bends as little
as possible, knows from a few general numbers (`STYLE`, measured with `habits.mjs`) how fast each corner can go, and when it comes in too fast it imagines
about 28 strokes in a second copy of the simulation and plays the best. During the slide it keeps imagining when to let go. No recording is in the code.

`compare.mjs <runs.json>` puts it beside recordings. All 14 rides of commit e09e315 reached the bottom:

| road | speed apart, km/h | the rider against himself | his slides it does too | its slides he does too | time, s | his time, s |
| --- | --- | --- | --- | --- | --- | --- |
| A, 2.6 km, tuned on | 5.6 | 3.7 | 87 % | 70 % (himself 77 %) | 186 to 196 | 205 to 211 |
| B, 4.2 km | 9.5 | one run | 68 % | 76 % | 267 to 271 | 314 |
| C, 10.2 km | 3.7 | one run | 100 % | 31 % | 722 to 729 | 733 |

- **The exam runs were used on 79b9aa1, the version before**, once each: 4.0, 8.6 and 3.7 km/h apart, but 3 of its 9 rides left the road early (as did 1 of 9 on
  the other runs). They can't judge a later version.
- Why it left the road: a slide can move the middle of the thumb's ball, and the rider steered from where the middle had been. It now steers from where it is.
- Still off: too fast on road B, where the recorded rider simply rolls slower; about three times his slides on road C; up to 5.5 s of a ride with the board
  past the edge of the asphalt.
- A ride takes 20 to 50 s to work out. For one that can ride live see the end of this file.
- To watch one: `dump.mjs` writes the simulation's state at every tick; load those into `game.body.sim` tick by tick on the game page (`&test=1&clipcam=1`),
  and save the ride there as a clip.

**The carve before the slide** (e3c0ed93, `setup.mjs`). The first rider kicked out of nearly nothing. Medians on road A, side force into the slide:

| before the board passes 15 degrees | recorded | first rider | now |
| --- | --- | --- | --- |
| 1.5 s | -0.34 g (swinging the other way) | 0.01 g | 0.00 g |
| 0.6 s | 0.39 g | 0.10 g | 0.22 g |
| 0.2 s | 0.68 g | 0.31 g | 0.57 g |
| length of the carve | 0.96 s | 0.35 s | 0.68 s |

The swing the other way was still mostly missing in that version.

**The pre-carve** (45ea3a04, `precarve.mjs`). In the recordings 46 of 50 slides have a carve the other way in the 3 s before, 44 of them clearly more than the
road asks for. Medians: 0.64 g (the road asks for 0.14 g), strongest 1.5 s before 15 degrees, then 1.0 s of carving in that reaches 0.98 g. When the board lets
go he is 2.0 m to the outside and his path points 7.7 degrees into the corner. Only 4 slides have none, so the recordings can't show whether it makes sliding easier.

- **The simulated board does not slide more easily after one.** On a uniform 8 % slope at 39 and 54 km/h the weakest kick that slides is about the same.
- The rider skipped it because he already rode at the outside edge, with no road left to swing out on. Now his line stays nearer the middle (`room`), he
  minds a kick without a pre-carve (`hurry`), and each plan has its own swing and carve times.
- That first sent 3 of 16 rides off the road (8cb4f764). Causes: a quick swing could itself break the board loose the wrong way, and he couldn't give up a bad set-up (`quit`).

Side force into the slide, medians, recorded / rider:

| before 15 degrees | road A | road B | road C |
| --- | --- | --- | --- |
| 1.5 s | -0.34 / -0.07 g | -0.38 / -0.37 g | -0.39 / -0.24 g |
| 0.9 s | 0.28 / -0.18 g | 0.14 / -0.14 g | 0.33 / 0.21 g |
| 0.2 s | 0.68 / 0.51 g | 0.89 / 0.55 g | 0.73 / 0.58 g |
| length of the carve | 0.96 / 0.62 s | 0.72 / 0.68 s | 1.00 / 0.93 s |

All 20 rides finish: 5.1, 9.1 and 3.4 km/h apart, at most 5.3, 2.9 and 1.6 s of a ride past the edge. Still off: he swings back later and carves softer than the
recorded rider, slides more often on roads A and C, is too fast on road B, and one ride on road B went past his balance 20 times (not looked into).

**Why it is faster on road B** (`why_faster.mjs`, one recording). It tucks all the way down; the recorded rider doesn't. Drag area over weight while rolling nearly
straight, medians, recorded / rider: 63 / 39 cm²/kg on road B, 53 / 40 on A, 43 / 39 on C, and 38 / 40 on road A above 50 km/h, where he does tuck. The simulated tuck
was set from his coasting, so that match is a consistency check. With his typical drag the rider takes 299 s instead of 268 s (he: 314 s). In gripped corners on road B
he pulls 0.71 g, the rider 0.58 g. He also loses more while carving (88 / 65, 71 / 56 and 69 / 54 on A, B and C): posture or a carving loss that is too small, not known.
The road's height is doubtful on about 750 m of road B.

**On the new body** (e36b041d, one body for physics and drawing). As close as before: 5.1, 8.8 and 3.5 km/h apart on roads A, B and C. All 36 recorded slides still
have a thumb stroke that recreates them (1.1 km/h, 0.08 s), but the widest come out too narrow (76, 71 and 95 degrees become 52, 50 and 78).

**Sitting up** (`rest`). He now sits up while rolling, some seconds more, some less. That alone brought his drag in carves to 86 cm²/kg on road A (recorded: 88), so the
loss there was posture, not the wheels. One habit doesn't fit all roads: rolling nearly straight, recorded / rider, 53 / 55 on A, 63 / 47 on B, 43 / 59 on C.
Not tuned per road, since B and C are one or two recordings each.

**A mistake in what he imagined, now fixed.** He replayed only his last 1.2 s of thumb and left out his pushes, so what he expected was up to 10 m off. Now 7 s,
and what he imagines is exactly what then happens.

## A rider that can ride live (03bc56f9)
`site/v3/game/partner/instinct.js`: two small nets that suggest when to slide, with which stroke, and how long to hold. They learned from 468 slides of the thinking rider on simulated
rides (`watch.mjs`, `learn.mjs copy`); nothing in `instinct_weights.js` comes from a recording. `glance()` in `partner/rider.js` imagines 6 strokes near the suggestion and rolling
on, and plays the best; if all look bad he thinks from scratch. Add `--fast` to `compare`, `setup`, `why_faster` or `dump`.

| recorded rider's roads, 8, 8 and 4 rides | road A | road B | road C |
| --- | --- | --- | --- |
| speed apart, fast / thinking, km/h | 4.4 / 4.4 | 7.6 / 7.4 | 3.7 / 3.9 |
| the recorded rider against himself | 3.7 | | |
| time, fast / thinking / recorded, s | 197 / 197 / 205 to 211 | 281 / 284 / 314 | 760 / 764 / 733 |
| longest time past the edge in a ride, fast / thinking, s | 2.7 / 1.4 | 0.7 / 0.3 | 0 / 0 |

- All 40 of these rides finish. On the branch's own five roads, whole and with fresh seeds, 15 of 20 do. The others miss a tight corner: Montevina at 1.2, 3.3 and 4.9 km,
  Jamison Creek at 1.5 km, Mount Hamilton at 0.8 km. The thinking rider wasn't run on those five roads since the fix above.
- Still off: 0.2 s before a slide he carves at 0.49, 0.45 and 0.52 g, the recorded rider at 0.68, 0.89 and 0.73 g.
- He takes about 3 % of a cloud core, the thinking rider 12 to 15 %. **But he thinks in bursts** (`pause.mjs`): half his steps take 0.03 ms, the longest 130 to 200 ms,
  and a phone is slower. So he must not run in the drawing loop; see below.
- Practice by trial and error (`learn.mjs ride`) made him blunt and worse on unseen roads. The nets alone, without the look ahead, leave the road.

**On the shorter kick** (29ba2916). As close to the recorded rider as before: 4.4, 7.5 and 3.8 km/h apart on roads A, B and C, all 20 rides finish. All 36 slides are recreated
(1.2 km/h, 0.08 s); the widest get further round (76, 71 and 95 degrees become 63, 56 and 77). A swipe 10 % shorter loses 11 of them (8 before), 40 ms slower 12 (10), 7 % more
grip 2 (0). 13 strokes begin with the thumb going the other way: without that all still slide, but end 2.4 km/h off instead of 0.9.

## In the game: riding ahead (2026-12-29)
His code is in `site/v3/game/partner/` now; `spikes/rider/` keeps the tools. In the game he stands on the race board (`gear.js`), not on the recorded rider's.

- He rides up to 15 s ahead of the picture in a worker. When he gets more than 3.6 m from the middle, loses his balance or stands still, he goes back 4 to 12 s and rides on
  differently (`lead.js`). Of 20 whole rides on five roads 14 finished without this and 20 with it, for about the same work. On Montevina and Tuna Canyon he goes back one to four times a ride.
- On a processor six times slower than the cloud's (reckoned from measured times, not a real phone): 9 to 32 % of one core and never late in 18 whole rides, once only 0.9 s ahead. In two of them a miss was shown because it was too late to take it back; he still finished.
