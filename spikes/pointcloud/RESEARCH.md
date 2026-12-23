# Research log: a compressor for the geometry of San Francisco

Purpose: Which mix of methods rebuilds the most of the measured city from the fewest bytes, with no hand-made parts?
Status: research. Nothing here goes to the live site until George picks a way forward.
Last verified: 2026-12-23

The PC is the compressor: it searches for the shortest recipe that still matches the laser points. The phone is the decompressor: it follows the recipe.

## Rules of the experiments

1. One yardstick for all: bytes after packing against the measured city, on the same squares.
2. A method covers the whole city or it is not a method. No hand-made parts.
3. A method stays only if it lowers the total error for its bytes and makes no square clearly worse.
4. Failures are written down too, with the reason.
5. A gain that looks too good is checked with a second yardstick before it counts.
6. The eight test squares have been looked at and tuned on. Final claims need squares that nobody tuned on.

## What was tried

| # | Experiment | Result | Verdict |
|---|---|---|---|
| 1 | Building recipes: straight cuts and simple roofs (`fit.py`) | whole city: 170,681 buildings, 2.5 MB, 90.3% of roof area within 0.5 m | keep, the base |
| 2 | Simplified triangle meshes (`measure.py`) | Alamo Square: 88% as well, but 263 bytes per building against 18 | drop |
| 3 | Wavelets on roof heights (`race.py`) | four squares: 140 to 194 bytes per building for 82% to 93%; recipes 15 for 88% | drop for buildings, untested for ground |
| 4 | Sparse voxels (`race.py`) | 1 m: 108 bytes for 83%; 0.5 m: 365 bytes | drop for buildings |
| 5 | Bred formulas, first round (`learn.py`) | seemed to beat the recipes | wrong: it had learned the blur at the edge of outlines |
| 6 | Bred formulas, graded inside the outline | 2,732 unseen houses, roof shape only: 8 shapes, 2.1 bytes, 89.5%; hand-chosen gable, hip and slope 1.6 bytes, 86%; recipes 2.6 bytes, 91% and 8 bytes, 96% | promising as extra recipe parts |
| 7 | Bridges as ribbons along map lines (`decks.py`) | whole city: 26.5 KB, 96.0% of 4.26 million deck points within 0.35 m | keep |
| 8 | Streets sent as lines, drawn by the page | average square 42 KB to 21 KB on the same run | keep |
| 9 | Flags for high error (`flags.py`) | eight squares: 173 places hold 58% of the lost volume, the rest is thin or small | keep; cause names are a first guess |

Sizes in 1, 3, 4 and 6 are not comparable with each other: 6 leaves out where a building stands and how large it is.

## Open questions, most promising first

- Bred shapes as parts of the recipes: do they pay for themselves over the whole city?
- One method for anything that stands and has no outline, found by the flags.
- Outlines corrected by the laser: a quarter of the lost volume lies along their edges in the test squares.
- Shared recipes: many houses are near copies. How much does a dictionary of whole houses save?
- Wavelets or a coarse grid with corrections for the ground.
- House fronts by rules (wave function collapse, split grammars). The laser hardly sees fronts, so this needs photos as its yardstick.
- Curbs and sidewalks from the ground points.
- Speed on a real phone: not measured yet.
