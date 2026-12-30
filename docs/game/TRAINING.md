# Training the skater's body

Purpose: how the realistic skater's trained part is trained today, how to repeat and compare a training, and what is proposed for adding data. Read before training, or before adding recordings or poses.
Status: current. George agreed to the rules on 2026-12-29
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

    node spikes/controller/train.mjs out.json 120 spikes/controller/weights.json 85 corners

Where to write, rounds, where to start (`-` for nothing), seed, what to practise on (`straight` or `corners`). A round takes about two seconds on four cores. It writes `out.json`, `out.json.js` (replaces `slide_weights.js` in the game) and `out.record.json`. Until 2026-12-29 the second number was seconds, so older commands in the README can't be repeated as written.

### What he practises on

- `straight`: one slope of 3 to 12 %, the same for the whole slide, that always points where he is heading. No camber, no corner, nothing that pulls him sideways. Every training until 2026-12-29.
- `corners`: half the slides as before, a quarter in made-up corners (radius 10 to 80 m, banked or off camber, changing slope), a quarter in pieces cut from five of our roads, half of them mirrored. `spikes/controller/corners.mjs` cuts them when `corners.json` is missing, and again when a road or the code that cuts has changed. Jamison Creek and Tuna Canyon are never practised on.
- In both, since 2026-12-29: one slide in six is a pendulum (`makeSwing`: his shoulders take the board on past square or until he rides backwards, and bring it home), and in six of ten slides his feet stand elsewhere on the board, each up to 7 cm off its usual place (`hw.feet`).

The ground under him is always a flat piece that turns, tips and steepens with the distance down the road. It has no edge, and it leaves out the push a dip gives. His thumb is made up and does not steer to stay in the lane: half the rides end more than 27 degrees off the way the road goes.

### How it is scored

    node spikes/controller/score.mjs out.json                                  one or more
    node spikes/controller/score.mjs new_1.json ... --against old_1.json ...   pair by pair, same seeds in the same order

Falls, slides past 95 degrees and spirals after a knock, on straight slides and in corners; and made-up thumbs through the game itself: linked slides, low slides, plain carves. About a minute per training on four cores. The scores go into the record, and beside them (`scored`) a fingerprint of the code and of the corners, and how many rides. Under five pairs it calls nothing better or worse. `--exam` adds the two roads kept back: once, for the version already picked. Of about 20 measures one can win five of five by luck, so name the one you want to improve before you look.

Not in it: recorded slides (`ryan.mjs`, `tools/physics-bench/`) and the tests `player2`, `pose_bio`, `one_body`.

### How repeatable it is

The same code, start, rounds, seed and mix give the identical file (`tests_js/game/training.test.mjs`). Measured 2026-12-29 with Node 22:

- **The trainer before that day can't be repeated.** It stopped by the clock, and the learning rate followed the clock (the balance weight too when it started from nothing). Same start, seed 85, 40 seconds: 18 rounds once, 17 the next time, different weights. So the weights in the game up to then can't be made again exactly.
- **With a fixed number of rounds** the same seed gives the identical file. A single ride does not depend on the rides before it (80 slides in both orders, all equal).
- **The machine did not matter**: the same five rounds gave the identical file on a cloud machine with one core and in a Linux VM on a Windows PC with four. Other processors or Node versions are not tried.
- **In pieces**: `PART=60` stops after 60 rounds, and the same command again goes on from there, to the identical file. It refuses when the code or the corners changed in between.
- **The number of cores** no longer matters: results are added up in the order of their seeds. Before, 2, 3 and 4 cores gave different files.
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

### Practice in corners, against straight practice

Measured 2026-12-29: ten trainings of 120 rounds from the weights of 8329f0a1, seeds 1 to 5, each seed once with `straight` and once with `corners`, judged on the same 6,000 made-up slides. Falls in corners were named as the measure to improve before anyone looked.

| | start | straight practice, average (range) | corner practice, average (range) | corners better in |
|---|---|---|---|---|
| corner, linked: would have fallen | 2.79 % | 2.59 % (2.26 to 2.76) | 2.53 % (2.43 to 2.69) | 4 of 5 |
| corner, one slide: would have fallen | 0.40 % | 0.44 % (0.37 to 0.47) | 0.49 % (0.47 to 0.53) | 0 of 5 |
| straight, linked: would have fallen | 2.69 % | 2.77 % (2.59 to 3.12) | 2.65 % (2.39 to 2.86) | 3 of 5 |
| corner, linked: spirals after a knock | 3.02 % | 3.12 % (2.96 to 3.39) | 2.81 % (2.46 to 3.06) | 5 of 5 |

- **It did not do what it was meant to do**, so by rule 5 it is not kept as an improvement and none of the ten goes into the game. The exam stayed closed.
- He already rode corners he had never practised about as safely as straight slides. There was little to gain.
- Spirals after a knock got rarer in all five, in linked slides in corners and in single straight slides. Nobody had named them beforehand, and among 19 measures one or two such rows can be luck. To claim it, name it first and train five new pairs.
- Recorded slides (`tools/physics-bench/`, riders' slides ridden by the game's rider): speed lost is off by 2.6 on average after straight practice and 2.8 after corner practice, the widest angle by 10.2 and 10.5 degrees. The range of a single result is far wider than that, so they can't tell the two apart.

Corners stay in the scores, because a later change of the physics could break them.

### The training for real boards

2026-12-29, five seeds with corner practice: 102 to 135 falls of 12,000, untrained 131. Seed 4 (105) went on, because the one with 102 fell more than twice as often after a U. Numbers: `spikes/controller/README.md`, "Fifth training". Trainings on faulty physics just before gained nothing: nearly all falls were between slides, where the trained part does nothing. So sort the untrained falls first (which moment, how far across), and train only when they lie in slides.

### What limits him, tested on 2026-12-30

Trials on random gear, before the new gear physics. 7,200 made-up slides on 300 random boards, five trainings each.

| Version | Would have fallen | Five trainings |
|---|---|---|
| the skater in the game | 2.43 % | |
| more practice on his four boards | 2.29 % | 2.11 to 2.60 % |
| practice on random gear | 2.17 % | 2.11 to 2.28 % |
| a say while the wheels hold, also at firm first swipes, no practice | 1.68 % | |
| the same, then practice on hard slides | 1.67 % | 1.35 to 1.94 % |
| the same, and a forecast of slip and grip as input | 1.76 % | 1.68 to 1.88 % |
| the same, and a reward for taking the grip well | 1.65 % | 1.57 to 1.74 % |

- **Gear:** random boards make him fall no more than his own four. Gear as an input tells him nothing he doesn't feel already.
- **Where he falls:** about 9 of 10 falls begin with the board under 20 degrees, mostly swinging over or kicking, where the trained part had no say.
- **Slip and grip:** a small network sees 91 % of slips and 96 % of grips 0.1 to 0.2 s ahead, with 5 % false alarms. He still tenses his legs only after the grip. Leaning, sinking, twisting or tensing before it prevented no falls, so no score pushes him to do it: bracing is form, and needs a rule or a score of its own.

**In the game since: bracing by a rule** (`BRACE` in `slide_sense.js`, George picked it in the playground on 2026-12-30). He needs no forecast network: how fast the board comes back shows the grip coming. About 0.15 seconds before it he tenses and sinks, holds it 2 ticks and stands up. As the wheels grip his legs are no longer loose (0.00 instead of -0.74) and tense in the push after it, and he is 2 to 5 cm lower. Down low with his hand on the road he rides as before.

| Same rides, the thumb set as on the page | before | after |
|---|---|---|
| linked slides, lost of 3,600 | 366 | 361 |
| a second swipe to the same side, lost of 3,600 | 328 | 334 |
| the same, ends backwards | 180 | 178 |
| the same, only low with the hand down, lost of 5,400 | 512 | 506 |
| and ends backwards | 175 | 187 |
| a weak swipe after a slide, lost of 3,600 | 47 | 40 |
| short swipes to the other side that slide over 35 degrees, of 1,197 | 212 | 217 |
| carving out of a slide, lost of 1,800 | 45 | 38 |
| one slide, lost of 4,800 | 34 | 32 |
| let go while riding backwards, not left in switch, of 396 | 10 | 0 |
| a low slide with the hand down, near his limit after it, of 750 | 0 | 18 |

What the tests found in earlier versions, so test these rides too:

- Bracing as soon as the player let go, with the board still going out (the playground's first version): let go while riding backwards he spun round (22 of 396).
- Staying down 4 ticks and rising more slowly: near his limit after 64 of the 750 low slides. Staying down 9 ticks, a second swipe to the same side ended backwards 1.5 times as often.
- Bracing as much when he is already low (found in the review): a second low swipe to the same side ended backwards 1.3 to 1.6 times as often. Middle and tall rides got a little better and hid it in the total, so count low rides by themselves. So he doesn't brace down there.

**Tried for the game, and left out:** half his say while he swings over from one slide into the next, until the board turns the new way. No new weights, on the gear physics of that day.

| Same rides, before and after | before | after |
|---|---|---|
| linked slides, the thumb without the page's settings: past catching himself, of 18,000 | 142 | 99 |
| the same script on new seeds, by the reviewer, of 4,200 | 31 | 35 |
| the author's strokes, the thumb set as on the page, of 10,800 | 70 | 50 |
| fresh firm linked slides, the thumb set as on the page, of 24,200 | 2,415 | 2,267 |
| weak swipes (25 to 70 px) after a slide that slide over 20 degrees, of 15,246 | 46.4 % | 48.5 % |

- Most of the gain is swipes that failed before and now slide. The same thing breaks weak swipes loose that should not slide. A say in lean and fore and aft only adds hardly any slides and hardly any gain (514 to 504 of 5,200). At hard kicks only it still adds about half of the extra slides, with no gain (591 to 589 of 5,900).
- At the first swipe too, a stick held for a full circle ended wrong at some speeds, and toes and heels differed more.
- **So for the next trial:** set the thumb as the page does (follow on, told slide and round), and count weak swipes after a slide as well as first ones. The trials in the table at the top did neither.

### What decides which version is used

In this order, by the thread that trains (2026-12-29): falls in linked and low slides, slides past 95 degrees, Ryan's slides, plain carves, then the tests `player2`, `pose_bio` and `one_body`. The trainer's own cost hardly helps: it barely moves between versions that ride quite differently. About 3,600 rides are needed to tell close versions apart by falls.

The recorded slides are looked at while choosing, so they are a check, not an exam. A result is only an untouched test on runs nobody has looked at while choosing.

The last real gains came from reading single rides and fixing the mechanics; extra rounds of practice changed little.

## Rules

**(G)** George agreed on 2026-12-29 to repeatable training, five against five, and corners in practice. The details are ours.

1. **Rounds, not seconds.** Done.
2. **One record per training**, beside the weights, in the same form as the physics benchmark: `what`, `commit`, `data` (neutral name and hash of each set), `road` build, `seed`, `settings` (with rounds and start weights), `node`, `scores` as a list of `{name, value, spread, n, unit, better, set}`. `set` is `practice`, `check` or `exam`. `spread` is `[low, high]`, the 95 % range by the luck of the draw of these rides; between trainings with different seeds the numbers differ more.
3. **Practise on real ground too.** Pieces of the generated roads (corner shape, slope, camber) beside even, made-up ones, from varied speeds, lines and poses. One or two whole roads stay out as the exam. Goals for a line (race line, placing the exit, longest drift in the lane through the apex) belong to the computer rider, who picks the line; the body learns to carry out any stroke.
4. **Each source has one job.** Made-up slides teach. George's rules are the score. Recorded runs check. New runs are split before anyone looks, whole runs and riders at a time, and some become the exam. Video poses are first a score for form, later a target with a small weight. Physics and staying on always count for more.
5. **Keep a change** only if the score it was meant to improve is better in all five of five trainings, old against new with the same seeds; if falls (3,600 rides or more), slides past 95 degrees, carves, recorded slides, form and the tests are not worse by more than the spread between seeds; and if George likes riding it. A fix of the physics without training is compared on the same rides instead.
6. **The exam is opened once** per chosen version, and the result written down whatever it is. Then those runs count as a check.

## Private data

Recordings, videos, poses taken from them, and thumb strokes fitted to them stay out of the repository, pages and printed output. They are in `data/calibration/` on George's PC, which git ignores. No rider names other than Ryan's, no ride dates. Footage needs the OK of the rider and of whoever filmed it.
