# The learned controller for the rider's body (sim2, 2026-12-28)

The newest state is the last section; the ones before it are history, their "angle" mode and `slide_weights_body.js` are gone.

A small network sits between the thumb and sim2's body: `site/v3/game/skater/slide_sense.js`, its trained numbers in
`slide_weights.js`. It sees the board and the body, and adjusts lean, weight, twist, kick, height and a shove on one foot. It only acts while
a slide is asked for, under way or just over; in a plain carve the thumb goes straight to the body. The limits in `biomech.js` stay.

It learns by evolution strategies, a simple form of reinforcement learning, on made-up slides: four boards, 29 to 68 km/h, 3 to 12 % grade,
a quarter of them riding switch. About fifteen minutes in all on four processor cores, no graphics card. It never saw Ryan's runs.

- `practice.mjs` makes up slides and scores them. `train.mjs` trains. `swipes.mjs` and `ryan.mjs` judge (`ryan.mjs` needs `data/calibration/`).

| | reflexes only | with the controller |
|---|---|---|
| 180 thumb swipes: slid | 134 | 180 (also 180 riding switch and 180 by keyboard) |
| still sideways 2 s after letting go | 27 | 0 |
| turned past 95 degrees | 8 | 0 |
| practice slides: over 45 degrees off balance at some moment | 61 % (switch 90 %) | 14 % (switch 36 %) |
| Ryan's 28 slides: speed lost off by, run left out | 6.6 km/h | 5.8 km/h |
| Ryan's 28 slides: a wheel under 10 N, aim 45 | 5 % | 2 % |

Ryan's own runs differ by 5.7 km/h. Five trainings along the way gave 5.5 to 6.1, so differences of a few tenths mean nothing.

What fixed the balance: more weight on it in the score, raised slowly (at full weight from the start he refuses to slide), seeing his own
balance error, more time to bring a slide out, and a change in `biomech.js`: the hand on the road only takes weight that hangs over it.
He now leans into the slide before the wheels grip again, instead of being thrown out.

Read with care:
- In 10 of Ryan's 28 slides he is still over 45 degrees off balance at some moment. Falls are off, so the simulation lets him.
- The worst are swipes made while he is still dropping into a tuck, and slides riding switch.
- How far the thumb leans sets the angle, 26 to 63 degrees. That mapping is a guess. Spins and checks past 90 degrees were not practised. (Pendulums past 90 degrees are, since 2026-12-29.)

Found in the review before beta (2026-12-28), made-up thumbs riding `player2.js`, beta before against this:
- One slide at 7 to 22 m/s, race board: rides with a moment over 45 degrees off balance 97 % -> 3 %, still sideways at the end 23 -> 0 of 150.
  The cruiser board is weaker: 21 %, and it turns past 95 degrees in 37 of 150 (38 before).
- Three slides linked side to side: 224 -> 311 of 450 come off, but the board turns past 95 degrees in 56 of 150 rides (14 before) and he is
  still off balance in 79 % (99 % before). Linked slides were not practised: train on them next. Straightening the board first before
  taking the new side did not help enough (40 of 150, balance a little worse), so it was left out.
- The U (180) and circle (360) hardly turned him before (past 90 degrees in 21 and 17 of 200) and now never really do (2 and 4).

## Second training, with linked slides (2026-12-28, the weights in the game now)
Practice now also has rides with up to four slides from side to side, the cruiser board and more starts from a deep tuck, and it is stricter on holding the asked angle. About 25 minutes of training on, from the first weights. A fourth round got better at practice and worse in the game and on Ryan's slides, so it was dropped: the game rides on 80 % of round three and 20 % of the weights it started from.

| made-up thumb rides in the game, 150 each | first weights | these |
| --- | --- | --- |
| linked slides that turn past 95 degrees, race / freeride / cruiser | 49 / 77 / 73 | 10 / 22 / 32 |
| linked slides that come off, of 450 | 311 / 383 / 395 | 350 / 418 / 405 |
| single slides past 95 degrees | 0 / 2 / 19 | 0 / 0 / 2 |
| Ryan's 28 slides, speed lost off by (Ryan against himself 5.7) | 5.6 km/h | 6.1 km/h |

Every one of 540 simulated swipes (thumb, switch, keys) still slides and ends. Still weak: in linked slides he is far off balance at some moment in 67 to 79 % of the rides, and a swipe from an already deep tuck on the race board throws him off balance in 304 of 480. The weights were chosen among several with Ryan's slides in view, so his 6.1 is no longer an untouched check. Real thumbs have not been tried.

## Third training: the thumb sets his body (2026-12-28, on beta behind the "Swipes" button, off at first)
George: the thumb should control the skater's body, the board turns from that, and whatever traction is lost is lost. And a good slide is one where a small
bump settles instead of spiralling, and where a fall would go into the hill, never downhill. So there are now two ways a swipe can work, `sense(..., thumb)`:
- `angle`, on beta: the thumb asks for an angle and the controller does what it takes to get there.
- `body`: the thumb sets how he stands, how far he leans and how hard he kicks. His body comes across first (while he leans the old way the road would shove
  his feet out from under him), then he kicks once, as hard as the thumb swiped. The controller only corrects a little to keep his balance. The angle is
  whatever comes of it, so a weak or slow swipe only turns him. Weights: `slide_weights_body.js`.

The practice ground changed with it: one fixed form each for standing, squatting and a hand down, one skill (0.9, since the review all skills); weak legs and roads that hold more or
less than he expects; and on every ride a knock at a random moment (a push, a twist, a slip or a catch of the wheels, a dip), after which the same ride goes
on twice, with and without it, and the difference is scored. Being thrown out of the turn or downhill costs about three times what falling in or uphill does.
The game has no falls from slides, so `tipLat` and `tipLon` in `biomech.js` say when nothing he could do would bring him back over the board; more than 0.2 s of
that is counted as a fall here.

What went wrong on the way:
- With a say in when to kick, he first learned to kick too early and hang at the end of his lean, then, once that counted as a fall, never to slide at all.
  Now the kick is the thumb's alone.
- The controller was switched off while he brought the board back from one slide to swipe into the next. That is when he needs it: with it on, the board
  stopped overturning there.
- Most of the gain came from the order of his movements (across, then kick) and from letting the rail follow his body on the way across, not from training.

Round five of five, chosen by the game and the practice ground before Ryan's slides were looked at. Made-up thumb strokes through the game at skill 0.55:

| | swipes ask for an angle | swipes move his body |
| --- | --- | --- |
| single slides (360): would have fallen, race low / the rest | 25 % / 0 to 10 % | 0 % |
| four linked slides (60 a board), would have fallen: race / freeride / cruiser | 88 / 23 / 25 % | 22 / 52 / 0 %, all into the hill |
| of those thrown out or downhill | 83 / 18 / 18 % | 0 / 0 / 0 % |
| linked slides past 95 degrees | 18 / 8 / 10 % | 0 / 5 / 3 % |
| hard swipes that slide | 98 to 100 % | 90 to 100 % |
| practice, spirals after a knock: one slide / linked | 5.7 / 6.7 % | 2.3 / 5.3 % |
| spread of the way he leaves, worst tenth: one slide / linked | 10.9 / 25.7 degrees | 7.5 / 17.7 degrees |
| the same swipe a hair different ends differently: one slide / linked | 5 / 10 % | 20 / 22 % |
| Ryan's 28 slides, speed lost off by (Ryan against himself 5.7), run left out | 6.1 km/h | 4.6 km/h |
| there: a wheel under 10 N, at the setting picked | 11 % | 11 % |

`node spikes/controller/ryan.mjs spikes/controller/weights_body.json body` for the last two. Still weak: linked slides on the freeride (into the hill), bolt upright with a
hard lean he leans in too far, swipes near the edge of sliding go either way, and light wheels. No real thumb has tried it.

### After the review: body first, then the board (same day)
The review rode a wider range (skill 0.2 to 1, strength 0.7 to 1.3, slopes of 3 to 12 %) and found that he still fell in about a third of linked rides, leaned in
too far bolt upright, and flashed "Wobble! Slow down" in low slides. Looking at single rides showed one mistake three times over: his body reacted to a push from
the road after it had come, or was gone. `AHEAD` in `biomech.js` now has him go first, only with these swipes:
- crossing over he aims lower the faster he is moving, so he arrives over the board instead of flying past it (good riders did that most, being quicker);
- as the board comes round its wheels push him sideways less and brake more, and he leans for that a quarter of a second early;
- letting go, he gets up first and only then lets the board come back.

Trained nothing for it: another nine minutes of practice over all skills, strengths and heights (the practice ground now covers them) changed nothing beyond chance,
so the weights are still round five's. The warning now goes by `tipLat` and `tipLon`: how near he is to where nothing brings him back.

| Swipes that move his body, faster than 4.5 m/s | before | after |
| --- | --- | --- |
| linked rides (750, wide range) that would have been a fall; today's angle swipes: 200 | 191 | 10 |
| single low slides (750, half of them riding switch) | 197 | 87 |
| bolt upright, hard lean | 19 % | 2 % |
| warning shown while a low slide is held | up to 28 % | up to 1.2 % |
| Ryan's 28 slides on the rebuilt road, speed lost off by (angle swipes 6.5 km/h) | 4.9 km/h | 5.3 km/h |
| the same linked slides a hair different end differently | 18 % | 25 % |

Tried and dropped: keeping his hand down while he gets up (more falls), and a limit on how fast his body may cross. Still weak: riding switch low on the race board
(18 % would have fallen, 16 of 288 stay sideways; its axles steer by different amounts, so it is truly nervous backwards), full leans at walking pace, where his body moves faster
than the board can follow (so do the angle swipes), and swipes near the edge of sliding.


### Holding a check with the shoulders (same day)
A check curved because the board was held at about 66 degrees. Held steeper it curves less, but without more counter-rotation it spins on: of 450 linked rides 27 would
have been falls and 34 went past 95 degrees. With `CHECK` in `biomech.js` (his weight between the feet and his hips work harder to keep his chest toward the road) 5 and 9,
the same as the shallow hold. No training; same weights.

| Stand-up check held for a second, both sides alike | before | after |
| --- | --- | --- |
| board across | 65 to 68 degrees | 79 to 80 |
| his way turns | 13 to 18 degrees | 7 to 10 |
| shoulders wound against the board | 40 to 52 degrees | 60 to 67 |
| Ryan's 28 slides, speed lost off by | 5.3 km/h | 5.2 km/h |
| bolt upright, hard lean, past catching himself | 2 % | 4 % |

### Wobbles, walking pace, sliding round (same day)
George asked for a better skater. Sorting the falls first: about two thirds of those after a low slide came from riding switch on the split race board, which is
truly unstable backwards (docs/game/SKATING.md), and nearly all in linked slides came after he had slowed to walking pace, where he leaned over further than he
could catch. So three rules in `biomech.js` (`WOBBLE`, `CATCH`, `ROUND`), and the same weights as before.

| Falls counted down to walking pace, wide range of settings | before | now |
| --- | --- | --- |
| linked rides (450) | 101 | 21 |
| linked rides, 3600 of six other draws | 999 | 253 |
| low slides without switch on the race board, 3600 rides | 153 | 116 |
| linked and low rides past 95 degrees, of 7200 | 241 | 256 |
| Ryan's 28 slides on today's road, speed lost off by | 5.4 km/h | 5.4 km/h |

The U brings the board round in 86 to 100 % of 864 tries a board and way, all speeds from 6 to 18 m/s; before, a swipe never brought it round on purpose. In a wobble test (small
knock, thumb still, 20 m/s, race board) a beginner loses it, skill 0.55 has 19 % of it left after two seconds and full skill 5 %.

Tried and dropped: seven more minutes of practice, without switch on split trucks (`practice.mjs` leaves it out now: George does not want that learned). It halved the
falls in low slides (116 to 62 of 3600) but Ryan's slides came out worse at nearly every setting (7.0 km/h off instead of 5.4), and real rides count for more.

The review found that the first `WOBBLE` (0.1 m of weight forward) made plain hard carves at 16 m/s and up drift past 13 degrees, at full skill in 20 to 70 % of them.
With 0.03 m that is gone. Looking for the replacement showed something more: ankles that take out a wobble are slow to catch a balance that goes. Applied at every
speed they caused about three to five times the falls (low slides 24 to 122, linked 117 to 328 of 1800), so they come in between 12 and 18 m/s.

## Fourth training: one body (2026-12-28/29)
The physics got a leg for each foot, a trunk that swings on his hips and a back that bends (docs/game/SKATING.md, "One body"), so he had to learn again. "Set the angle"
did not survive it (36 % of its slides ran past 95 degrees after a training of its own) and was taken out with George's yes. `slide_weights.js` and `weights.json` now hold
the only set; `sense(intent, w, r, b, p)` has no thumb argument.

    node spikes/controller/train.mjs out.json 900 spikes/controller/weights.json 85

(where to write, seconds, where to start, seed; since 2026-12-29 the second number is rounds, not seconds: docs/game/TRAINING.md). Six rounds; the network has 600 numbers now. As before the rounds changed little by themselves; what helped was found by sorting falls
and reading single rides: letting the old slide go before swinging over, kicking the moment his weight passes the board, and twisting the board against his hips in a check.
After the last round only `CHECK` and `RIDE.kick` were changed.

| made-up thumbs in the game | beta before | now |
| --- | --- | --- |
| linked slides, 1200 rides: would have fallen / past 95 degrees | 69 / 16 | 36 / 1 |
| linked slides: the second one comes, and after | 67 %, 757 ms | 66 %, 820 ms |
| low slides, 1200 rides: would have fallen in normal stance / in switch on split trucks | 44 / 94 | 13 / 108 |
| low slides past 95 degrees | 68 | 32 |
| Ryan's 28 slides, speed lost off by | 4.9 km/h | 3.8 km/h |
| plain carves side to side: past his balance for a moment, of 432 | 24 | 36 |
| stand-up check: board across | 80 to 85 degrees | 72 to 78 |

Worse than before: the second of two linked slides comes a little later, plain carves are slightly rougher, switch on split trucks, and swipes at walking pace right after an ollie. A pre-carve does not loosen the board (docs/game/SKATING.md).
Weights and constants were chosen with Ryan's slides in view, so 3.8 is not an untouched check, and differences of a few tenths mean nothing. No real thumb has tried it yet.

### After it: a short kick (2026-12-29)
With a kick of a quarter of a second no set-up mattered (docs/game/SKATING.md, pre-carve). It lasts 6 ticks at speed now, and he practised once more with that (seed 91, 560 s, from the weights above).
Two more rounds (seeds 92 and 93) changed nothing that counts and rode Ryan's slides worse or the same, so the first one stayed. As before the cures were mechanical, found by reading single rides:
he stood up out of the hill while the board was still far across (`ACROSS`), he started the kick while the wheels were heavy (`HEAVY`), and he caught himself too hard after it (`KICK.soft`), at first noticed only in stand-up slides.
The review found the same fault in low slides, where it hit much harder: check low slides apart, and weak riders on the race board, after every change (`lowlost`).
With the short kick, stand-up slides also come round further, 75 to 81 degrees held instead of about 64 with the same thumb.

## Fifth training: real boards (2026-12-29, the weights in the game now)
The ready-made boards got their real axles, holes and trucks, and one lever arm sum for all boards. Five trainings, seeds 1 to 5, 120 rounds each from the weights before:

    node spikes/controller/train.mjs out.json 120 <weights before> 4 corners

The one score, named before training: falls in linked and low slides, 12,000 rides (split trucks in switch left out). Guards: past 95 degrees no worse than untrained, falls after a U at most 2 % on any board, Ryan's slides at most 4.1 km/h off.

| on commit d6621f19 | untrained | seed 1 | 2 | 3 | **4** | 5 |
| --- | --- | --- | --- | --- | --- | --- |
| falls | 131 | 135 | 121 | 116 | **105** | 102 |
| past 95 degrees | 66 | 45 | 34 | 42 | **39** | 29 |
| after a U: falls of 5,184 | 48 | 74 | 70 | 54 | **34** | 98 |
| worst board after a U, of 864 | 16 | 36 | 32 | 28 | **12** | 42 |

Seed 4 is the only one inside the guards for falls, past 95 and U. On 12,000 slides nobody had looked at: 114 falls and 40 past 95 degrees, untrained 139 and 75, the boards before (beta) 147 and 176. Slightly more of the next slides come. Plain carves are the same to the last digit, as they should be: the trained part does nothing while the wheels hold.
Linked slides lost fewer falls with every seed, low slides did not (43 on the fresh slides, untrained 40). Beginners (skill 0.2) miss the second slide with some thumbs where they made it before, and make it with others: 34 against 36 % over 270 thumbs.
In a deep slide grab the hand is 61 mm from its place in one case (`arm_length` allows 60).

Two trainings before it, on the same boards without the steering back in `TIPPING` (biomech.js), gained nothing: 114 to 190 falls of 2,400 with the new sum, 50 to 67 without it, beta 24. Those falls came between slides, while the wheels held, where practice can't reach. Look where the untrained falls are before you train.
