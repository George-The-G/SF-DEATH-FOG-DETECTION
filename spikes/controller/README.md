# The learned controller for the rider's body (sim2, 2026-12-28)

A small network (519 numbers) sits between the thumb and sim2's body: `site/v3/game/skater/slide_sense.js`, its trained numbers in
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
- How far the thumb leans sets the angle, 26 to 63 degrees. That mapping is a guess. Spins and checks past 90 degrees were not practised.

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
