# Runs from any rider (RaceBox CSV)

Recordings, and everything made from them, stay in the git-ignored `data/calibration/`. Riders' names, dates and tracks don't go in the repository either,
nor numbers of a single ride or road: only figures over all of a rider's roads together.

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
- Speed lost in a slide, asked for 40 degrees as in Ryan's test: off by 6 to 9 km/h rms over three roads. The same slide in two of this rider's
  own runs differs by 3 to 9. So one road of three is within the bar.
- What is off is timing, not grip. An average real slide is out to 52 degrees in 0.4 s and gripping again 1.4 s after the braking starts. With the learned
  controller sim2 breaks loose 0.2 s early, goes 10 to 15 degrees further, and is still at 20 to 30 degrees when the rider is already rolling.
- Drag (at 90.7 kg and Ryan's drag area): sim2 gains 1 to 3 km/h too much in 3 s of tuck. Drag over weight is what a recording shows, so the rider's weight has to be known first.

## Practising on real slides (2026-12-28)
`spikes/calibration/real_slides.mjs`: 36 slides of the second rider beside as many made-up ones, from the game's `weights.json`, about 8 minutes on four
cores. The table is how far off the speed is at the end of a slide, given the real angle (km/h rms). "Never seen" trainings left that road out.

| | game weights | trained | the rider against himself |
| --- | --- | --- | --- |
| two roads, each never seen | about 9 | 3 to 4 | 3 to 5 |
| 21 slides of the exam runs (roads known, runs not) | 12.0 | 3.6 | |
| Ryan's 28 slides, never seen, `ryan.mjs` | 6.5 | 5.7 | 5.2 to 5.7 |
| made-up linked slides past 95 degrees | 13 % | 19 % | |
| made-up linked slides within 15 degrees of the angle asked | 75 % | 63 % | |

- An average slide now breaks loose, peaks and grips again within about 0.1 to 0.2 s and 5 degrees of the real one.
- Without varied weight and grip it learned one road by heart: after a minute the unseen road was at its best, after eight much worse. More slides help, more hours don't.
- Not in the game: linked made-up slides got worse, and this is the old control, where the thumb asks for an angle. It says nothing yet about the new swipes.
- One road has few slides, so a single bad one moves its number by 2 or more. The exam has been used once; a new rider or a new day is the next fair one.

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

| over three roads | |
| --- | --- |
| speed apart | 4 to 10 km/h (the rider against himself, on the one road with several rides: about 4) |
| his slides it does too | 68 to 100 % |
| its slides he does too | 31 to 76 % (himself 77 %) |
| time | 1 to 14 % shorter than his |

- **The exam runs were used on 79b9aa1, the version before**, once each: 4 to 9 km/h apart, but 3 of its 9 rides left the road early (as did 1 of 9 on
  the other runs). They can't judge a later version.
- Why it left the road: a slide can move the middle of the thumb's ball, and the rider steered from where the middle had been. It now steers from where it is.
- Still off: too fast where the recorded rider simply rolls slower; on one road about three times his slides; up to 5.5 s of a ride with the board
  past the edge of the asphalt.
- A ride takes 20 to 50 s to work out. For one that can ride live see the end of this file.
- To watch one: `dump.mjs` writes the simulation's state at every tick; load those into `game.body.sim` tick by tick on the game page (`&test=1&clipcam=1`),
  and save the ride there as a clip.

**The carve before the slide** (e3c0ed93, `setup.mjs`). The first rider kicked out of nearly nothing. Medians, side force into the slide, rounded:

| before the board passes 15 degrees | recorded | first rider | now |
| --- | --- | --- | --- |
| 1.5 s | -0.3 to -0.4 g (swinging the other way) | 0.0 g | 0.0 g |
| 0.6 s | about 0.4 g | 0.1 g | 0.2 g |
| 0.2 s | 0.7 to 0.9 g | 0.3 g | 0.6 g |
| length of the carve | 0.7 to 1.0 s | 0.4 s | 0.7 s |

The swing the other way was still mostly missing in that version.

**The pre-carve** (45ea3a04, `precarve.mjs`). In the recordings 46 of 50 slides have a carve the other way in the 3 s before, 44 of them clearly more than the
road asks for. Medians: 0.64 g (the road asks for 0.14 g), strongest 1.5 s before 15 degrees, then 1.0 s of carving in that reaches 0.98 g. When the board lets
go he is 2.0 m to the outside and his path points 7.7 degrees into the corner. Only 4 slides have none, so the recordings can't show whether it makes sliding easier.

- **The simulated board does not slide more easily after one.** On a uniform 8 % slope at 39 and 54 km/h the weakest kick that slides is about the same.
- The rider skipped it because he already rode at the outside edge, with no road left to swing out on. Now his line stays nearer the middle (`room`), he
  minds a kick without a pre-carve (`hurry`), and each plan has its own swing and carve times.
- That first sent 3 of 16 rides off the road (8cb4f764). Causes: a quick swing could itself break the board loose the wrong way, and he couldn't give up a bad set-up (`quit`).

Side force into the slide, medians, over three roads:

| before 15 degrees | recorded | rider |
| --- | --- | --- |
| 1.5 s | -0.3 to -0.4 g | -0.1 to -0.4 g |
| 0.9 s | 0.1 to 0.3 g | -0.2 to 0.2 g |
| 0.2 s | 0.7 to 0.9 g | 0.5 to 0.6 g |
| length of the carve | 0.7 to 1.0 s | 0.6 to 0.9 s |

All 20 rides finish: 3 to 9 km/h apart, at most 5.3 s of a ride past the edge. Still off: he swings back later and carves softer than the recorded rider, slides more
often on two roads, is too fast on the third, and one ride there went past his balance 20 times (not looked into).

**Why it is faster** (`why_faster.mjs`, on the road where it differs most). It tucks all the way down; the recorded rider doesn't. Drag area over weight while rolling
nearly straight, medians over three roads: recorded 40 to 65 cm²/kg, rider about 40; where he does tuck he is at about 40 too. The simulated tuck was set from his
coasting, so that match is a consistency check. With his typical drag two thirds of the difference in time are gone. In gripped corners he pulls about a fifth more than
the rider. He also loses more while carving (70 to 90 against 55 to 65 cm²/kg): posture or a carving loss that is too small, not known.

**On the new body** (e36b041d, one body for physics and drawing). As close as before: 4 to 9 km/h apart. All 36 recorded slides still
have a thumb stroke that recreates them (1.1 km/h, 0.08 s), but the widest come out 17 to 24 degrees too narrow.

**Sitting up** (`rest`). He now sits up while rolling, some seconds more, some less. That alone brought his drag in carves level with the recorded rider's, so the
loss there was posture, not the wheels. One habit doesn't fit all roads: rolling nearly straight he is level on one, a quarter under on another, a third over on the last.
Not tuned per road, since two of them have only one or two recordings.

**A mistake in what he imagined, now fixed.** He replayed only his last 1.2 s of thumb and left out his pushes, so what he expected was up to 10 m off. Now 7 s,
and what he imagines is exactly what then happens.

## A rider that can ride live (03bc56f9)
`site/v3/game/partner/instinct.js`: two small nets that suggest when to slide, with which stroke, and how long to hold. They learned from 468 slides of the thinking rider on simulated
rides (`watch.mjs`, `learn.mjs copy`); nothing in `instinct_weights.js` comes from a recording. `glance()` in `partner/rider.js` imagines 6 strokes near the suggestion and rolling
on, and plays the best; if all look bad he thinks from scratch. Add `--fast` to `compare`, `setup`, `why_faster` or `dump`.

| recorded rider's three roads, 20 rides each | fast | thinking |
| --- | --- | --- |
| speed apart from the recorded rider, km/h | 4 to 8 | 4 to 7 |
| time against his | 11 % shorter to 4 % longer | 10 % shorter to 4 % longer |
| longest time past the edge in a ride, s | 2.7 | 1.4 |

- All 40 of these rides finish. On the branch's own five roads, whole and with fresh seeds, 15 of 20 do. The others miss a tight corner: Montevina at 1.2, 3.3 and 4.9 km,
  Jamison Creek at 1.5 km, Mount Hamilton at 0.8 km. The thinking rider wasn't run on those five roads since the fix above.
- Still off: 0.2 s before a slide he carves at about 0.5 g, the recorded rider at 0.7 to 0.9 g.
- He takes about 3 % of a cloud core, the thinking rider 12 to 15 %. **But he thinks in bursts** (`pause.mjs`): half his steps take 0.03 ms, the longest 130 to 200 ms,
  and a phone is slower. So he must not run in the drawing loop; see below.
- Practice by trial and error (`learn.mjs ride`) made him blunt and worse on unseen roads. The nets alone, without the look ahead, leave the road.

**On the shorter kick** (29ba2916). As close to the recorded rider as before: 4 to 8 km/h apart, all 20 rides finish. All 36 slides are recreated
(1.2 km/h, 0.08 s); the widest get further round (13 to 18 degrees too narrow). A swipe 10 % shorter loses 11 of them (8 before), 40 ms slower 12 (10), 7 % more
grip 2 (0). 13 strokes begin with the thumb going the other way: without that all still slide, but end 2.4 km/h off instead of 0.9.

## In the game: riding ahead (2026-12-29)
His code is in `site/v3/game/partner/` now; `spikes/rider/` keeps the tools. In the game he stands on the race board (`gear.js`), not on the recorded rider's.

- He rides up to 15 s ahead of the picture in a worker. When he gets more than 3.6 m from the middle, loses his balance or stands still, he goes back 4 to 12 s and rides on
  differently (`lead.js`). Of 20 whole rides on five roads 14 finished without this and 20 with it, for about the same work. On Montevina and Tuna Canyon he goes back one to four times a ride.
- On a processor six times slower than the cloud's (reckoned from measured times, not a real phone): 9 to 32 % of one core and never late in 18 whole rides, once only 0.9 s ahead. In two of them a miss was shown because it was too late to take it back; he still finished.
