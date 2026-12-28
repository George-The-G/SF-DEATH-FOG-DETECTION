# Trial: a learned controller for the rider's body (2026-12-28)

A small network (487 numbers) sits between the thumb and sim2's body. It sees the board and the body, and adjusts lean, weight, twist,
kick, height and a shove on one foot. The body's own limits in `biomech.js` stay. It learns by evolution strategies, a simple
form of reinforcement learning: about 220,000 made-up slides in two minutes on four processor cores, no graphics card.

- `practice.mjs` makes up slides (four boards, 29 to 68 km/h, 3 to 12 % grade) and scores them. `train.mjs` trains. `swipes.mjs` and `ryan.mjs` judge.
- It was trained on smooth made-up roads only, and never saw Ryan's runs.

| | today's reflexes | hand-made fix | learned |
|---|---|---|---|
| 180 thumb swipes: slid | 134 | 180 | 180 |
| still sideways 2 s after letting go | 27 | 16 | 0 |
| turned past 95 degrees | 8 | 20 | 0 |
| Ryan's 28 slides: speed lost off by, run left out | 6.9 km/h | | 5.5 km/h |
| Ryan's 28 slides: slides that peak highest (85 %), aim 45 | 78 degrees | | 60 degrees |

Three trainings gave 5.5, 6.0 and 6.1 km/h on Ryan's slides; Ryan's own runs differ by 5.7.

Read with care:
- Balance: he is more than 45 degrees off balance at some moment in 9 of the 28 slides (18 with today's reflexes). Falls are off, so
  the simulation lets him. A stronger penalty made him refuse to slide at all.
- A wheel is under 10 N in 7 to 17 % of slide time at an aim of 45 degrees, depending on the training (9 % today).
- `slideTarget` tells him the angle, 26 to 63 degrees by how far the thumb leans. That mapping is a guess.
- It is not in the game yet. Spins, checks past 90 degrees and riding switch were not practised.
