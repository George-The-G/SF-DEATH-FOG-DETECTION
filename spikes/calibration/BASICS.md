# Comparing sim2 with the recorded runs: valid parts, drag and sliding friction (2026-12-27)

Builds on PR 276's tools. Run with `node tools/calibration/fit_basics.mjs` (needs the local `data/calibration/`).

## What changed in the comparison
- Forward and side g are now in sim2's terms (gravity left out). The recording's g still had the road's slope in it.
- Every sample has a phase (`tools/calibration/validity.mjs`), and each channel is judged only where the recording is valid.
  Slip angle and tilt are not judged in or just after a slide. Pushing and stops are not judged at all.
- He pushes only when setting off or after a near stop (George, 2026-12-27). Jolts while rolling count as moving his feet.

Scores from before this change can't be compared with scores after it.

## Results, each Metcalf run predicted from the other two
| | PR 276 | Game values | New fit |
| --- | --- | --- | --- |
| Tuck drag area, m2 | 0.15 | 0.21 | 0.33 (0.32 to 0.35) |
| Sliding friction before speed and heat | 0.764 after its cap | 0.89 | 0.82 in all three, scanned in steps of 0.04 |
| Speed error over 3 s of tuck, Metcalf, km/h | 2.2 to 3.4 | 1.5 to 2.7 | 1.6 to 2.0 |
| Same on HWY 35, never fitted, km/h | 2.8 and 3.8 | 2.1 and 3.2 | 1.6 and 2.5 |

- Total slide force: sim 0.66 to 0.69 g, recorded 0.65 to 0.67 g.
- The sim still loses only about half to two thirds of the speed he loses in a braking zone. The force is right, its direction is not:
  the pilot copies the recorded slide angle, which is too small. Asked for at least 45 degrees, the sim slides at about
  54 and loses a median 19.8 km/h, against 19.9 recorded. Single zones are still off by about 11 km/h rms.
- That angle check used the same runs, so it is a lead and not a held-out result.

## Limits
- Drag and rolling resistance can't be told apart; 0.33 assumes a rolling resistance of 0.0022 and the day's area wind.
- 5 or 6 clean tuck windows per Metcalf run. The 564e3f38 run is no better than the game's values (1.65 v 1.53 km/h).
- Peak grip, glove weight and standing drag stay at the game's values; these runs can't judge them.

## Wheel, settings and older limits (2026-12-27, later)
- Wheel corrected from the maker's card George sent: PolYmers Freeride 76 mm (was 80), 860 g a set (was 960), 76A, 65 mm patch.
  Rebound 0.90 (was 0.80): a shop page gives above 90 % as the design target. Slides lose about 4 % less speed; grip barely changes.
- These tests use sim2 directly with Ryan's preset. The game's sliders, outfit, tricks and speed boosts are not in them.
- One change at a time, braking zones asked to reach 45 degrees (base: 19.8 km/h lost, single-zone error 10.7 km/h rms):
  rider skill 0: 19.3 / 11.7. Strength 0.5: 13.8 / 14.0. Strength 2: 20.5 / 9.9. Trucks loose 19.2, tight 17.7.
  Other stance: identical. Slick 0: 17.4 / 12.6. Slick 1: 9.3 / 11.2.
- Without `slipAngleCap` and `antiWashout` in biomech.js the error falls to 7.5 to 8.2 km/h, but peaks reach about 100 degrees.
- Recorded slide force falls with entry speed: 0.67 g at 40 km/h, 0.60 g at 57 (correlation -0.48, 26 slides). That fits a
  `speedHalfV` of about 31 m/s (17 to 61); the model has 43. Speed and heat rise together (0.84), so these runs can't split them.
- Wheel `rebound` only sets rolling resistance. It changes neither sliding friction nor heating, which it should.

## Do wheels lift? (George: all four most likely stayed down)
- HWY 35: practically never. Metcalf: one wheel is down to the model's minimum load in 1 to 4 % of slide time, 0.33 s at the longest.
- (Partly wrong, see the last section: on a smoothed road short lifts fell from 14 to 10 and from 17 to 12 in two of the three runs.)
  The road's shape is not the main cause: under the board it twists less than 1 mm for 95 % of the samples, and taking that out does not stop the lifting.
  A few spikes of up to 67 cm at joins in the map are cut to 2.5 cm by the model. The cause is side load moving weight across each truck.
- Keeping at least about 10 % of a truck's load on its light wheel changes the speed lost in slides by at most 0.5 km/h.
- Missing: how pressure is spread across one wheel's width and lip, and real bumps and cracks, which the 1 m survey can't show.

## Three fixes to the simulation, and a smoothed road (2026-12-28)
- The two scripted limits on slide angle are gone. He now holds a slide with his body: his feet turn the board against his hips and
  chest, he presses harder on one foot when his own body starts to turn along, moves the hand he has down, and presses the rail of a
  wheel that goes light. A slide he didn't ask for he straightens. The strengths of these reflexes (`HOLD`, `BALANCE`) are assumed.
- Each wheel carries its load over three strips, inner edge to outer edge, and a strip never pulls on the road.
- Livelier urethane slides with less friction and fades less with heat; the day's air temperature counts. Heat sits in a thin skin
  first and then the core. For Ryan's wheel the sliding friction itself is still the fitted 0.82, so rebound only acts there through heat.
- `smooth_road.mjs`: the game's road is flat pieces of 2.5 to 3 m as a rule, up to 45 m. At 15 m/s the joints give false up-down
  kicks of over 0.2 g in about 5 % of ticks on Metcalf, 1.8 g at worst; smoothed over 1.5 m the worst is 0.18 g. Calibration now
  rides the smoothed road. The game doesn't. Calibration never fed those kicks to the rider, only slope and twist.
- `fit_slides.mjs`, 28 braking slides, the least angle he aims for picked on two runs and judged on the third (40 degrees every time):
  speed lost is off by 6.0 km/h rms, against 11.6 before these fixes. Guessing the mean every time gives 8.2.
  Two of Ryan's own runs differ by 5.7 km/h rms at the same place (25 pairs).
- Held near 42 degrees when 40 is asked, 50 for 50, 60 for 60; peaks 48, 58 and 68. Slide force 0.60 to 0.61 g there, against about 0.65.
- Tuck drag and sliding friction refitted: 0.33 m^2 and 0.82 again.

Read these with care:
- The reflex strengths were chosen by looking at these same slides, so only the angle is held out. Metcalf runs from another day, or
  Jamison, are the real test.
- Every slide starts from the recording 1.5 s before it, and the pilot is told where he brakes and to which side.
- With the recorded angles instead of 40 degrees many slides don't break loose, and too little speed is lost, as before.
- A wheel is under 10 N in 8 % of slide time at 40 degrees. Over whole runs with the recorded angles it is under 5 N in 1 to 30 % of
  slide time, 1.15 s at the longest, which is worse than before the fixes and longer than George thinks is real.
- Some slides still go too far: 15 % peak above 69 degrees when 40 is asked.

## Wheel lift, skill and arms (2026-12-28, later)
- Wheel lift: he kept shoving one foot until his body hung at the end of his stance, and the far wheels stayed light. In the last third
  of the way to that end he now shoves less and less. Whole Metcalf runs: a wheel under 5 N in 3.5 % of slide time, 0.25 s at the
  longest (13.6 % and 1.15 s before).
- Arms are 10 % of his mass and move sideways up to 0.36 m at most. Swinging them over pushes the body back, and holding them
  out costs drag and energy. The Arms slider sets how wide he holds them.
- Skill: a new rider feels his balance up to 150 ms late, corrects more slowly, holds his arms wider and tenses up. Slalom at 13 m/s, skill
  0, 0.55 and 1: 181, 142 and 116 W, arms out 0.70, 0.63 and 0.59. The balance error hardly moves (28.1, 27.8, 26.3 degrees).
- Arms 0 against 1 at skill 0.55: drag area 0.49 against 0.58 m^2, 14.1 against 13.2 m/s at the end.
- The price: speed lost per braking slide is off by 6.9 km/h rms on the run left out, against 6.0 for the version above. Guessing the
  mean gives 8.2. The angle picked is 40 or 45 degrees, no longer 40 every time.
- All strengths of skill and arms are assumed; no recording shows them. Calibration rides with skill 1 and arms 0.5.
- The switch carve test now averages slip over the last half second and compares it with a regular carve (under 9 degrees and within
  1 degree of regular). Before, one tick had to be under 8 degrees, and it read 8.2 to 8.4 with the arms in.

## The hand and the learned controller (2026-12-28, last)
- The hand on the road only takes weight that hangs over it. Speed lost per braking slide, run left out: 6.6 km/h with the reflexes alone.
- With the learned controller holding the slides: 5.8 km/h. See `spikes/controller/README.md`.
- `report.mjs` writes its replays to `data/calibration/`. Recordings and replays made from them never go into the repository.
