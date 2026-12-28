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
