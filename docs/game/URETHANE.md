# How the wheels' urethane is modelled: a review

George, 2027-01-02: wheels "die out too quickly", leave "faint thane lines when I don't expect them to - in hard carves that I'm still gripping", and "at the end of slides I'm expecting my slide to hook a bit harder into the turn". Is it simulated with the right fidelity?

All numbers are from the game's own ride (`open/rides.js`) or the gear bench (`tools/gear-lab`). Part 4 sets them beside recorded slides of one rider. **Apart from that nothing here was measured on a real wheel.** Race board: the workshop's board without a kick. 200 lb rider.

## In short

| He says | Cause | Change (`THANE` in `skater/wheel_wear.js`, on since his yes of 2027-01-02) |
|---|---|---|
| Faint lines in gripped carves | Real, and a fault. Every joule a wheel takes counts as sliding, also while it grips | `scrub`: only the part of the contact that slides takes urethane off |
| Wheels die too quickly | Partly the same fault: ten seconds of hard carving wore them as much as a slide or more. Besides that wear was set to three times life on purpose (`WEAR.pace`) | `scrub`, and wear at the pace of life (George, 2027-01-02: "Wheels wear out too soon") |
| Weak hook | Three things: grip lost twice over for one cause, grip that ends too abruptly past its limit, and a board that swings straight so fast that front and rear wheels never hold together | `holds` for the second. `fresh` for the first is built but off (part 3). The third is the body's |

"Today" in the tables is the game before these changes.

Only workshop boards are concerned. Ready-made boards draw no lines below 14 degrees of slide and don't wear, so he was on a board of his own.

## 1. Lines and wear while gripping

A wheel in a turn always runs at a small slip angle and takes power from the ride. In `warm_wheels.js` about two thirds of it became rubbing on the road, and `wheel_wear.js` took urethane off in proportion, wherever it came from.

Held turns, no wheel past its limit, darkness of the line (a line is drawn from 4 %):

| Board, lean, speed | Share of the limit's slip angle | Before | With `scrub` |
|---|---|---|---|
| Race, 0.7, 9 m/s | 0.85 | 15 % | 1.6 % |
| Race, 0.7, 17 m/s | 0.66 | 10 % | 0.7 % |
| Single kick, full, 6 m/s | 0.98 | 18 % | 2.5 % |
| Single kick, full, 13 m/s | 0.72 | 11 % | 0.9 % |

Raising the threshold alone would have hidden the lines and kept the wear.

Real urethane and rubber: while it grips, only the back of the contact slides, slowly. The bench's wheel slides with 7 to 18 % of its contact at 8 degrees and with all of it at 45 to 60. And wear grows faster than the energy: rubber abrasion rises with the severity of the sliding, in one recent tire study with the sliding speed to the power 2.2 and with the second to fourth power of the slip angle ([KIT](https://publikationen.bibliothek.kit.edu/1000181766/160106917)); the plain "wear goes with energy" law, which the game uses, is not "generally valid" ([review of rubber wear](https://arxiv.org/pdf/2503.19494)). Those are tires, not skate wheels. Shops agree on direction only: wheels that leave lots of lines wear faster, some last less than a week of sliding, others months ([Motion](https://www.motionboardshop.com/pages/how-do-i-make-my-wheels-last-longer-which-wheels-last-the-longest)).

`slidShare` is fitted to the bench's share by eye. It multiplies what comes off, not the heat: holding a turn still warms the wheel.

| Urethane gone, mm a wheel | Before | With the changes |
|---|---|---|
| One big slide (single kick / race) | 0.073 / 0.064 | 0.071 / 0.061 |
| 10 s of linked hard carves, 0.9 lean | 0.060 / 0.109 | 0.005 / 0.027 |

A run with 40 s of hard carving and six slides wears 34 % (single kick) and 42 % (race) less.

Above the limit lines begin faint and grow. The race board at full lean is past it at every speed (1.1 to 1.8 times), so there a faint line stays at low speed: that wheel is slipping.

## 2. How wheels fade

- **Worn wheels slow him as well as new ones while cold**: 0.35 to 0.37 g on the single kick from new to 12 mm gone.
- **Slides back to back do fade**, because thin urethane gets hot faster. One every 5.5 s: 0.34 g, 0.28 at the 50th slide, 0.21 at the 100th. From about 6 mm of urethane down it gets icy on top, as George asked.
- **Pace**: `WEAR.pace` was 3 times life and is 1 since George's answer. Big slides from 14 m/s, wheels cooled in between:

| Until the first wheel has | Single kick, pace 3 | pace 1 | Race, pace 3 | pace 1 |
|---|---|---|---|---|
| 12 mm of urethane left | 56 slides | 169 | 86 | 260 |
| 6 mm, where it starts to get icy | 95 | 284 | 123 | 372 |
| 3 mm | 110 | 329 | 136 | 410 |

  The rate itself is an estimate, and flat spots already wore at the pace of life. The figures in mm in section 1 and the slides back to back above are from before, at 3 times.
- **Heat** is fair: the surface ends a slide about 28 C warmer, in the bench 23 to 29. George agreed to its effect on 2026-12-31 and nothing here changes it. The bench would take more grip per degree, not less.

## 3. The hook

192 thumb slides per board at 9 to 19 m/s, strongest pull into the turn as the wheels grip again:

| | Race | Single kick | Double kick |
|---|---|---|---|
| Today | 0.69 g | 0.73 g | 0.81 g |
| **`holds`, as the game rides now** | **0.73** | **0.78** | **0.84** |
| `fresh` and `holds` (off) | 0.79 | 0.82 | 0.89 |
| The path turns, today | 8.4 deg | 5.9 | 6.1 |
| now | 10.5 | 7.9 | 8.1 |
| A slide slows him, today | 0.34 g | 0.31 | 0.32 |
| now | 0.38 | 0.38 | 0.39 |

The bench's whole board hooks up with 0.94 g (race), 1.06 and 1.09 g (kick boards).

- **Counted twice** (`fresh`). A warm wheel holds less when it comes back, and on top of that a "memory" of the slide took up to another 8 to 24 %, for a fixed time, and let go of it only once the wheel was well under its limit. In the bench the heat alone makes a wheel hook up 16 % weaker than it broke loose. Rubber's own memory of sliding is about the size of the road's stones, millimetres ([Persson](https://arxiv.org/pdf/1007.2713)), and a rolling wheel brings fresh urethane with every turn. `fresh` lets it fade with the distance rolled. Without the memory the hook is 8 to 13 % stronger, without the heat's effect 7 to 12 %.
- **Ends too abruptly** (`holds`). George, 2027-01-02: "I want to match the physics". See the next part.
- **Bracing (PR 483) does not soften it.** Without it the hook is 12 to 14 % weaker.
- **The rest is the swing.** The board comes straight at about 270 degrees a second. As the rear wheels take hold at 10 degrees, the front ones are still at 34; when the front ones do, the rear has swung past and pulls the other way. No wheel can mend that: it is his hips and feet, and belongs to the work on his body.

**Who is thrown off.** His body was trained on the old wheels. Slides of this table lost: 1 of 576 (today none). On faster ones, 38 to 51 mph, counted by the review's `rough.mjs` (200 lb, 400 slides each):

| Lost | Today | now | with `fresh` too |
|---|---|---|---|
| Race, riding switch | 6.5 % | 3.5 % | 19 % |
| Single kick, switch | 4.5 % | 3.0 % | 8 % |
| Double kick, switch | 2.0 % | 2.0 % | 2 % |
| Nose first, all three | 0 % | 0 to 0.8 % | 0 to 0.8 % |

(The last column still had a tenth less sliding grip, see part 4.) On another 300 slides each: race switch 9.3 and 7.3 %, single switch 7.7 and 7.7 %, double nose first 2.3 and 2.7 %. So `fresh` stays off until he has practised on these wheels, and the recordings don't ask for it either.

## 4. Grip past the limit, matched

`holds` is one rule read off the bench's wheel at nine speeds, three loads and five wheels: past its limit a wheel has lost half of what it will lose at 4.15 times the slip angle of its limit, sooner with speed (to the power 0.56), later with load (to the power 1/3). The bench's shape hardly depends on its own guess about waves in the urethane: with that from a twentieth to double, the long hold stays. Average distance from the bench's curve, as a share of the load:

| Speed, m/s | 3 | 5 | 9 | 13 | 20 | 25 |
|---|---|---|---|---|---|---|
| Today | 0.28 | 0.24 | 0.18 | 0.14 | 0.08 | 0.07 |
| `holds` | 0.04 | 0.05 | 0.06 | 0.05 | 0.04 | 0.04 |

**Against recorded slides** (60 slides of one rider whose angle is known, `node tools/physics-bench/slope.mjs`; his wheel, 78 mm and 76A, mounted as the Board page would build it). How hard the wheels held, in g, as the board came back:

| Slide angle, degrees | 14 to 20 | 20 to 27 | 27 to 35 | 35 to 45 | 45 to 60 | 60 to 90 | As they grip again |
|---|---|---|---|---|---|---|---|
| Recorded | 0.76 | 0.80 | 0.80 | 0.69 | 0.57 | 0.55 | 0.85 |
| Today | 0.62 | 0.59 | 0.56 | 0.55 | 0.54 | 0.52 | 0.70 |
| `holds` | 0.72 | 0.69 | 0.64 | 0.58 | 0.52 | 0.46 | 0.74 |

- **Is the compound the same?** Size and durometer are the rider's own. His wheel's rebound is not printed; 0.85 is a guess. So every slide was ridden again with others. Misfit in g, and in brackets what is left of it if the whole curve may be moved up or down freely, that is, the misfit of the shape alone:

| Rebound | 0.70 | 0.80 | 0.85 | 0.90 | 0.95 |
|---|---|---|---|---|---|
| Today | 0.120 (0.065) | 0.144 (0.073) | 0.155 (0.077) | 0.166 (0.081) | 0.177 (0.085) |
| `holds` | 0.059 (0.045) | 0.087 (0.044) | 0.103 (0.044) | 0.120 (0.044) | 0.138 (0.044) |

- **The shape is better at every rebound**, by a third to a half. It is not perfect: real wheels hold on even longer, to 35 degrees.
- **The level is not settled.** Both grip less than recorded, `holds` by 6 to 23 % depending on the rebound. A ball drop on that wheel (`tools/gear-lab/MEASURE.md`) would tell how much of it is the guess.
- **Speed lost in a slide can't tell them apart**: off by 3.2 km/h today, 3.3 with `holds`; on average both brake too little, by 1.9 and 1.7.
- **`fresh`** brings the pull as the wheels grip again from 0.74 to 0.79 g, nearer to 0.85. But with the level put right it would be 0.90, and 0.85 without it.
- **Taken back:** a first version also took a tenth off the sliding grip. That was chosen with the wheel of the ready-made boards, which holds more. With an own board's wheel it was wrong: misfit 0.130 instead of 0.101, and 2.4 km/h a slide too little braking instead of 1.6.
- Weak points: one rider, a slide angle that is only good to about 10 degrees, and weight on the hand and the lean of the deck are assumed.

## Is the fidelity right?

- **Too low:** wear and lines while gripping (1); the shape of grip past the limit (4).
- **Good enough:** heat.
- **Finer than anyone can check:** wear in twelve strips, five flats a wheel. They do no harm, but they rest on a wear rate that could be off by a factor of two or more. Better numbers would do more than more detail.
- **What would settle it:** the weight of a wheel before and after a day of counted slides; a thermometer on it after a run; a phone's sensors on the board through a few slides, for the pull as it hooks up.

Run it again: `node tools/play/compare.mjs run hook` and `run thane`; the same two are in the Compare tab of the animations playground.
