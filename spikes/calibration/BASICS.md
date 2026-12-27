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
