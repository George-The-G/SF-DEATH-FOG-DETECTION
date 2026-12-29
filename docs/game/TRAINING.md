# Training the skater's body

Purpose: how the realistic skater's trained part is trained today, how to repeat and compare a training, and what is proposed for adding data. Read before training, or before adding recordings or poses.
Status: current for "Today"; "Proposed" waits for George's yes
Last verified: 2026-12-29, against the integration branch at 656a1bb2

History and results of each training: [`spikes/controller/README.md`](../../spikes/controller/README.md). What good skating is: [`SKATING.md`](SKATING.md).

## Today

### What is trained and what is not

| Part | File | How it gets its numbers |
|---|---|---|
| Balance in slides: small corrections to lean, weight, twist, height, foot pressure and lean into the hill | `site/v3/game/skater/slide_sense.js`, weights in `slide_weights.js` (600 numbers, 28 inputs, 16 hidden, 8 outputs) | Trained |
| When and how hard he kicks | the thumb, `slide_sense.js` | Not trained on purpose. Given a say, he learned never to slide |
| Limits and reflexes of the body, legs, trunk | `site/v3/game/skater/biomech.js` | By hand, checked against measures |
| Arms, knees, head, back as drawn | `site/v3/game/render/pose.js` (`STYLE`) | By hand, a search for the least effort every frame |
| The old skater and other skaters | `rig.js`, `frames.js` | Key poses, by hand |

### How it learns

Evolution strategies: 40 small random changes of the weights are each tried forwards and backwards on the same 24 made-up slides, and the weights move toward what rode better. `practice.mjs` makes the slides and scores them. No recording and no pose is used in training; the recorded slides only judge (`ryan.mjs`).

    node spikes/controller/train.mjs out.json 900 spikes/controller/weights.json 85

Where to write, seconds, where to start (`-` for nothing), seed. It writes `out.json` and `out.json.js`; the second replaces `slide_weights.js`.

### How repeatable it is

Measured 2026-12-29 on one machine with 4 cores and Node 22, on private copies of the trainer:

- **As it stands it can't be repeated.** It stops by the clock, and the learning rate follows the clock (the balance weight too when it starts from nothing). Same start, seed 85, 40 seconds: 18 rounds once, 17 the next time, different weights. So the weights now in the game can't be made again exactly.
- **With a fixed number of rounds** the same seed gives the identical file. A single ride does not depend on the rides before it (80 slides in both orders, all equal).
- **With another number of cores** the file differs, because results are summed grouped by core. Sorted by seed before the ranking and the sum, 2, 3 and 4 cores give the identical file (8 rounds).
- **Any small change gives another skater.** One weight changed by 1e-9: other weights after 12 rounds, about as good.
- **Seeds differ a lot.** Five trainings of 60 rounds from the same weights, each judged on the same 6,000 slides nobody practised on:

| | linked, would have fallen (3,037) | one slide, would have fallen (2,963) | linked, past 95 degrees |
|---|---|---|---|
| start | 4.05 % | 1.45 % | 1.61 % |
| seed 1 | 4.51 % | 1.96 % | 1.75 % |
| seed 2 | 3.85 % | 1.25 % | 1.68 % |
| seed 3 | 3.29 % | 1.18 % | 1.48 % |
| seed 4 | 4.12 % | 1.52 % | 1.68 % |
| seed 5 | 5.14 % | 1.96 % | 1.68 % |

The average of the five is no better than the start. One training alone could have been reported as a fifth fewer falls, or as a quarter more. The trainer's cost differed by less than 1.5 % between all of them.

### What practice does not contain

The practice road (`practice.mjs`) is a slope of 3 to 12 %, the same for the whole slide, that always points where he is heading (`slope()` in `board_sim.js`, so `bank` is always 0). He never practises a hill or a camber that pulls him sideways, a slope that changes, or a corner. The simulation can do it: roads with `at()` give the real surface under each wheel, as the levels do.

### What decides which version is used

In this order, by the thread that trains (2026-12-29): falls in linked and low slides, slides past 95 degrees, Ryan's slides, plain carves, then the tests `player2`, `pose_bio` and `one_body`. The trainer's own cost hardly helps: it barely moves between versions that ride quite differently. About 3,600 rides are needed to tell close versions apart by falls.

The recorded slides are looked at while choosing, so they are a check, not an exam. A result is only an untouched test on runs nobody has looked at while choosing.

The last real gains came from reading single rides and fixing the mechanics; extra rounds of practice changed little.

## Proposed (us, not yet approved by George)

The reasons are in the plan George has. The rules:

1. **Rounds, not seconds.** The trainer takes a number of rounds, and adds up its results in the order of their seeds.
2. **One record per training**, beside the weights, in the same form as the physics benchmark: `what`, `commit`, `data` (neutral name and hash of each set), `road` build, `seed`, `settings` (with rounds and start weights), `node`, `scores` as a list of `{name, value, spread, n, unit, better, set}`. `set` is `practice`, `check` or `exam`.
3. **Practise on real ground too.** Pieces of the generated roads (corner shape, slope, camber) beside even, made-up ones, from varied speeds, lines and poses. One or two whole roads stay out as the exam. Goals for a line (race line, placing the exit, longest drift in the lane through the apex) belong to the computer rider, who picks the line; the body learns to carry out any stroke.
4. **Each source has one job.** Made-up slides teach. George's rules are the score. Recorded runs check. New runs are split before anyone looks, whole runs and riders at a time, and some become the exam. Video poses are first a score for form, later a target with a small weight. Physics and staying on always count for more.
5. **Keep a change** only if the score it was meant to improve is better in all five of five trainings, old against new with the same seeds; if falls (3,600 rides or more), slides past 95 degrees, carves, recorded slides, form and the tests are not worse by more than the spread between seeds; and if George likes riding it. A fix of the physics without training is compared on the same rides instead.
6. **The exam is opened once** per chosen version, and the result written down whatever it is. Then those runs count as a check.

## Private data

Recordings, videos, poses taken from them, and thumb strokes fitted to them stay out of the repository, pages and printed output. They are in `data/calibration/` on George's PC, which git ignores. No rider names other than Ryan's, no ride dates. Footage needs the OK of the rider and of whoever filmed it.
