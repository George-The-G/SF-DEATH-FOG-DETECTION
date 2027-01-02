# Physics benchmark

Scores the game's skating physics against recorded rides of real riders, quantity by quantity. Use it before and after every change to the physics,
and add recordings of new riders without touching code.

```
node tools/physics-bench/bench.mjs files                     check every recording
node tools/physics-bench/bench.mjs run --thumb --save before score the physics of this checkout, about a minute
   ... change the physics ...
node tools/physics-bench/bench.mjs run --thumb --save after
node tools/physics-bench/bench.mjs compare before after      better, worse or can't be told, test by test
node tools/physics-bench/bench.mjs check                     break the physics on purpose, see what gets noticed
```

`--physics <checkout>` scores the physics of another checkout with this one's roads and rules. That is the fairest way to compare two branches.

## What makes a physics benchmark good

1. **It judges the physics, not the rider.** A real rider chooses his line, his angle and when to stop braking. The benchmark tells the simulation
   those choices, and never his speed. The speed that comes out is the simulation's own answer.
2. **It asks only what the recording can answer.** A RaceBox measures position and speed 25 times a second and how the board turns. It does not
   measure feet, trucks or grip. The slide angle is used only where it comes back to zero within 10 degrees after the slide.
3. **The bar comes from the rider himself.** Good enough means as near as he is to himself at the same place in another run.
4. **It has to beat a guess.** The guess knows no physics: he loses speed at the average rate of his other runs. Where a guess is as near, the test says so.
5. **Every score says how sure it is.** The 95 % range comes from drawing whole places again and again, because five runs through one corner are not five corners.
   Few places say little: the range is widened for them, and below 10 places no verdict is given. On trial data the range for `leans` then holds 95 % of the time and the one for `off by` about 91 %.
6. **It knows what it can't tell.** Weight on the hand, lean of the deck, temperature, wind, posture and body weight are not recorded. Each is tried both ways,
   and a verdict that one of them could turn round is not given.
7. **It gets the right answer when the answer is known.** Made-up rides, ridden by the game's own physics and written out like a RaceBox file with noise and lost
   samples, have to score as right.
8. **It notices physics that is wrong.** `check` breaks the physics in nine ways and shows which tests see it.
9. **It can be repeated.** Same input, same numbers. Each score keeps fingerprints of the physics, the roads and the rides, and `compare` refuses, and says why, when anything but the physics
   changed: rides, weight or gear in `rider.json`, roads, or the benchmark's own rules.
10. **It keeps fresh rides fresh.** Numbers chosen on a ride will fit that ride. A ledger notes which rides have been used.
11. **It gives no single grade.** One number would let a gain in rolling hide a loss in slides.

Where this comes from: simulation validation in vehicle engineering asks for agreement to a stated accuracy, inside a stated range, against repeated runs
([SAE 900128](https://saemobilus.sae.org/content/900128)). How uncertainty should enter such a comparison is still argued about
([example](https://www.osti.gov/servlets/purl/1343249)). Points 3, 4, 8 and 10 are our own choice for this game.

## The two levels

- **The board on a rig** (`rig.mjs`). The rider is left out. The rig stands on the board with his weight, follows his path and holds his slide angle.
  Wheels, trucks, air and slope do the rest. It judges the wheels' sliding and grip.
  It can't judge bushings, and air drag and rolling resistance are fitted away, because his posture isn't known: a change there shows in the drag area that `compare` prints.
- **The game's rider** (`rider.mjs`, with `--thumb`). For up to 24 slides per rider it searches for the thumb stroke that turns the board as he did and keeps his line.
  Speed is not part of the search. It judges whether body and controls can do what he did.

## Reading the table

| Column | Meaning |
|---|---|
| off by | Typical error. Lower is better, except for tests in %. |
| 95 % range | Where that number would lie with other corners of the same kind. |
| leans | Average error. + in a speed test: the simulation keeps too much speed. |
| can judge | A lean smaller than this could come from what isn't known about the ride. |
| himself | How much he differs from himself at the same place. The bar. |
| a guess | Error of the guess without physics. |

Verdicts: `good` beats the guess and is within the rider's own spread. `fair` beats the guess only. `no better than a guess` means this test can't show that the physics
is right, not that it is wrong. `leans one way` and `poor` are the ones to work on; `may lean one way` is not certain yet. In `compare`, `can not be told` names the unknown that would turn the answer round.

## Results, 29 December 2026 (physics b17673ce1a, 14 runs of two riders)

| Test | Off by | Himself | A guess | Leans | Can judge | Verdict |
|---|---|---|---|---|---|---|
| Rolling straight, 3 s | 1.6 km/h | 1.5 | 2.9 | 0.0 | ±0.7 | fair |
| Speed through gripped corners | 1.6 km/h | 2.3 | 1.8 | +0.7 | ±0.5 | no better than a guess |
| Corners he gripped that the board grips | 100 % | | | | | good |
| Speed lost in a slide | 3.7 km/h | 6.5 | 3.9 | -1.9 | ±1.9 | no better than a guess |
| Force while sliding | 0.09 g | 0.08 | 0.08 | +0.02 | ±0.06 | no better than a guess |
| How far a slide turns him | 0.17 g | | | -0.03 | ±0.05 | good |
| Same slide by the game's rider, speed | 3.3 km/h | 7.4 | 2.8 | +0.7 | ±0.6 | no better than a guess |
| How near he brings the board to the angle | 6.6 deg | | | | | fair (2 deg on made-up rides) |
| Widest angle he gets to | 9.7 deg | | | -6.8 | ±4.0 | may lean one way |
| Slides without losing balance | 100 % | | | | | good |

What it can tell today: 15 % too much sliding friction, friction that doesn't fade with speed, wheels half as stiff. What it can't: 15 % too little sliding friction
(a deck leaned a little less explains the same), 25 % less peak grip and three times the rolling resistance (the fitted drag area drops from 0.41 to 0.37 m2 instead). The rider test rests on one rider so far, because the other's
files have no usable slide angle. More riders help most there.

## Adding a rider

1. **Get the files properly.** The rider exports the CSV from his own RaceBox account or app and sends it, or has published it himself. Don't collect files from
   anyone's storage or pages without the owner's OK.
2. `node tools/physics-bench/bench.mjs add <name> <files.csv ...>` copies them to `data/calibration/bench/<name>/` and writes a `rider.json` with example values. `code` in it is the name that gets printed, so keep it neutral.
3. Fill in `rider.json`:

| Field | Meaning |
|---|---|
| `mass`, `massRange` | kg with clothes and helmet, and the lowest and highest it could be |
| `gear.like` | board preset from `skater/hardware.js` to start from (`ryan_zm1` is a downhill setup) |
| `gear.wheelbaseInches`, `gear.wheels` | what is known; leave out the rest. Grip numbers are refused: the game has to work grip out itself |
| `gear.spec` | instead of the above, a whole board as the game's hardware spec |
| `airC` | air temperature by hour in UTC, `{ "2020-01-01T10": 18 }`. Without it 15 degrees, give or take 10 |
| `skip` | stretches not to score, `{ "track", "fromM", "toM", "why" }`, for example where the road's height is wrong |

4. `files` says what was accepted, and what looks odd. Then decide what the new rides are for, because `run` and `check` leave fresh rides out:
   `mark <name> all spent` to work with them from now on, or keep them for one final test with `run --open`.
   A good habit is to mark some and keep some. 
   A road the game has is found by itself. For any other road, one is made from the rides, with height from GPS and no camber.
5. Record 25 samples a second, box fixed to the **board** and flat, not in a pocket. Several runs on one road are worth most, because only they give the bar.

Refused, with the reason: not a RaceBox CSV, under 10 samples a second, too short, no descent, speeds of a car, speed and position that disagree, more speed than the hill
gives, far from the road, a ride that is already there. latitude and longitude swapped, a height or weight that would need a drag area no rider has.
Flagged but used: missing samples and leaps of the position (that part is left out), lines with a value missing (left out), a clock that jumps (the file is cut there), a speed column more than 2 % off,
an unusual drag area, no gyro or one that doesn't follow the path (slide angles left out). The same ride in another unit counts as the same ride.

## Which rides still count as unseen

`ledger.json` holds a mark for every ride: `fresh` (never scored), `spent` (scored before) or `tuned` (numbers of the physics were chosen on it). `run` leaves fresh rides out and says so.
`run --open` rides them, once, and marks them spent. So: change and compare on the old rides, and open the fresh ones only for the final verdict. If you choose numbers on a ride, say
so: `mark <rider> <road number|all> tuned`. All 14 rides used today had been looked at before, so today's results are a check, not an exam.

## Privacy

Recordings, `rider.json`, scores and ledger stay in `data/calibration/bench/`, which git ignores. Never commit or share them, and don't put them in a page or an issue. Printed output names no date, place or file.
Tests use made-up rides only. `PHYSICS_BENCH_DATA` points the tools to another folder.

## Files

`slope.mjs` how hard the wheels hold at each slide angle as the board comes back, for the wheels of own boards (docs/game/URETHANE.md), `bench.mjs` commands, `library.mjs` recordings and checks, `events.mjs` cutting a run into pieces, `rig.mjs` and `rider.mjs` the two levels, `score.mjs` tests and verdicts, `synth.mjs` made-up rides,
`physics.mjs` loads the physics. Import of RaceBox files: `tools/calibration/racebox.mjs`. Tests: `tests_js/game/physics_bench.test.mjs`.
