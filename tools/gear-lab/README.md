# Gear test bench

Slow, detailed models of the parts of a skateboard, run offline, and the tables the game reads from them. The live game never runs these models. Plan and order of work: https://claude.ai/artifact/KM1xNktWmidiSUKz2kQy15

`tools/gear-test/` is a different tool: it rides the live physics and says what each setting does there. Use both: the bench says what a part should do, the gear test says what the game does with it.

```
node tools/gear-lab/lab.mjs wheels                      George's reference wheels side by side
node tools/gear-lab/lab.mjs wheel snakes75              one wheel: patch, the whole curve, how hot it gets
node tools/gear-lab/lab.mjs sweep duroA 73,78,83,88     one property from low to high, all else left alone
node tools/gear-lab/lab.mjs check                       do the wheels behave as George reports?
node tools/gear-lab/lab.mjs live usual                  a wheel in the numbers the live game uses today
node tools/gear-lab/lab.mjs table usual --out t.json    side force over slip angle, load and speed
node tools/gear-lab/calibrate.mjs                       where the three calibrated numbers stand
```

## Built so far: urethane, road friction, wheel

| File | What it models | From |
|---|---|---|
| `urethane.mjs` | Stiffness from durometer, energy lost from rebound, both at any rate of working and temperature | Gent's hardness relation, rebound and loss tangent, WLF time and temperature shift |
| `friction.mjs` | Friction of urethane sliding on a rough road at a pressure, sliding speed and tread temperature. Hysteresis from the road's texture kneading the surface, adhesion where it really touches, and the heat of sliding that takes both away | Persson's rubber friction theory, Grosch's adhesion, heat partition after Blok and Jaeger |
| `wheel.mjs` | Where the load sits across the tread (lip shape, core size and set, side force leaning on the leading lip), then side force at any slip angle, load and speed: each bit of tread sticks until the road can't hold it and then slides | Hertz contact, Mindlin, the brush model of tire mechanics |
| `summary.mjs` | A wheel's numbers as a rider asks for them, and in the form `compileWheel` in the live game uses | |
| `reference.mjs` | Wheels George knows, with makers' sizes, and his reports as checks | Makers' pages, George |
| `table.mjs` | The shared form of every result table, and its reader | |

Units are SI inside (m, N, Pa, m/s, C). `y` across a wheel is positive toward the board.

The deck and the feet on it have their own guide, [DECK.md](DECK.md), and their own command, `decklab.mjs`.

## Where each input comes from

Every constant in the code carries one of these.

- **[MEASURED]** sizes makers print: diameter, width, contact patch, durometer.
- **[LIT]** published relations: Gent (1958) for durometer; rebound = exp(-pi tan delta); WLF; [Persson 2001 and 2006](https://arxiv.org/abs/cond-mat/0605273), [Persson on tires](https://arxiv.org/abs/1007.2713); Grosch (1963); Johnson, Contact Mechanics; Pacejka, Tire and Vehicle Dynamics.
- **[RIDER]** George's reports, in `reference.mjs`. The model is checked against them, not fitted, except the one marked `fitted`.
- **[GUESS]** our own estimates. The large ones:
  - Rebound of every wheel. No maker prints it. "Very high" is read as 0.88, SSF Pro as 0.84, "lower" as 0.6.
  - The road: texture of asphalt as in tire papers, not a San Francisco street.
  - Three numbers for how urethane sticks to stone and how hot a touching spot gets (`SHEAR`). `calibrate.mjs` sets them so that the game's usual wheel grips about as it does in the live game.
  - Where hot urethane starts to smear, 80 to 200 C (`SMEAR`).
  - How soft a lip with no core under it is (`HANG`), and how much of the tipping moment of the side force the road's pressure carries (`ARM`).
  - How the loss of a urethane splits between a part that is the same at every rate and a part that grows with rate (`tail`). This is the handle for formulas that feel different at equal durometer and rebound.

Nothing has been measured on a real wheel yet. `MEASURE.md` describes what George can measure at home and what each number would replace.

## Found with the wheel model, 2026-12-29

`lab.mjs check`: 7 of George's 8 reports hold. One was used to calibrate.

- Rebound is the strongest lever on grip at equal hardness: 0.55 holds 1.21 of the load at the limit, 0.9 holds 0.66. Hardness comes second: 73A 1.02, 88A 0.64.
- 82A Snakes against 75A Snakes: stiffer near straight (16.4 against 14.0 per radian), they let go at a smaller angle (6 against 8 degrees), and resist less while sliding (0.34 against 0.47). The model also gives them less at the limit (0.60 against 0.76), where George felt "a bit more edge grip". That report is listed in both readings.
- An offset core (set 1) lets go later and loses least between limit and slide. Centerset holds most.
- **Open:** the lip's edge radius changes almost nothing at an equal contact patch. Riders say lips matter, so something is missing, most likely how a wheel tips onto its edge when the axle flexes, or how a sharp edge meets the road's texture.
- **Open:** grip fades less with speed than in the live game (from 4 to 18 m/s). Recorded runs through `tools/physics-bench` should decide.
- Wheel diameter and core diameter hardly change grip. Diameter changes rolling resistance.

## What is not in it yet

- Wear, break-in and the skin of a new wheel. Tread that stays warm from one slide to the next (the table takes a tread temperature, nothing computes it).
- Wet roads.
- Hook-up after a slide as a process in time. The curves are steady states.
- Bushings, washers, pivot cup, truck, deck: next, see the plan.
- The live game reads nothing from here yet.
