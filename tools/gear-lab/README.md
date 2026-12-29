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
| `urethane.mjs` | Stiffness from durometer, energy lost from rebound, both at any rate of working and temperature. Read its head before using it for bushings: slow damping rests on a guess | Gent's hardness relation, rebound and loss tangent, WLF time and temperature shift |
| `friction.mjs` | Friction of urethane sliding on a rough road at a pressure, sliding speed and tread temperature. Hysteresis from the road's texture kneading the surface, adhesion where it really touches, and the heat of sliding that takes both away | Persson's rubber friction theory, Grosch's adhesion, heat partition after Blok and Jaeger |
| `wheel.mjs` | Where the load sits across the tread (lip shape, core size and set, side force leaning on the leading lip), then side force at any slip angle, load and speed: each bit of tread sticks until the road can't hold it and then slides | Hertz contact, the brush model of tire mechanics, radiation damping after Rice (1993) |
| `summary.mjs` | A wheel's numbers as a rider asks for them, and in the form `compileWheel` in the live game uses | |
| `reference.mjs` | Wheels George knows, with makers' sizes, and his reports as checks | Makers' pages, George |
| `table.mjs` | The shared form of every result table, and its reader | |

Units are SI inside (m, N, Pa, m/s, C). `y` across a wheel is positive toward the board.

The deck and the feet on it have their own guide, [DECK.md](DECK.md), and their own command, `decklab.mjs`.

What every part weighs, and weights bolted under the deck: [MASS.md](MASS.md), with the command `mass_lab.mjs`.
So does the truck: [TRUCK.md](TRUCK.md), `truck_lab.mjs`.

Bushings, washers and seats: [BUSHINGS.md](BUSHINGS.md), `bushing_lab.mjs`.

## Where each input comes from

Every constant in the code carries one of these.

- **[MEASURED]** sizes makers print: diameter, width, contact patch, durometer, and the core's set where given in millimetres. Lip radius, core size and the other sets are guesses.
- **[LIT]** published relations: Gent (1958) for durometer; rebound = exp(-pi tan delta); WLF; [Persson 2001 and 2006](https://arxiv.org/abs/cond-mat/0605273), [Persson on tires](https://arxiv.org/abs/1007.2713); Grosch (1963); Johnson, Contact Mechanics; Pacejka, Tire and Vehicle Dynamics.
- **[RIDER]** George's reports, in `reference.mjs`, each marked by how much a pass is worth: `predicted`, `fitted`, `calibrated`, `hardness`.
- **[GUESS]** our own estimates. The large ones:
  - Rebound of every wheel. No maker prints it. "Very high" is read as 0.88, SSF Pro as 0.84, "lower" as 0.6.
  - The road: texture of asphalt as in tire papers, not a San Francisco street.
  - Three numbers for how urethane sticks to stone and how hot a touching spot gets (`SHEAR`). `calibrate.mjs` sets them so that the game's usual wheel grips as it does in the live game (limit 1.09 for 1.08, slide 0.53 for 0.53; set again after the corrections of PR 379) and so that one of George's reports holds. Most of the grip, and all of what rebound does to the limit, comes from these.
  - Where hot urethane starts to smear, 80 to 200 C (`SMEAR`).
  - How long the stress of the tread's shear wave lasts (`FADE`).
  - How soft a lip with no core under it is (`HANG`), and how much of the tipping moment of the side force the road's pressure carries (`ARM`).
  - How the loss of a urethane splits between a part that is the same at every rate and a part that grows with rate (`tail`). This is the handle for formulas that feel different at equal durometer and rebound.

Nothing has been measured on a real wheel yet. `MEASURE.md` describes what George can measure at home and what each number would replace.

## Found with the wheel model, 2026-12-29

All at 233 N on a wheel and 10 m/s, on the reference asphalt. "Limit" is the most side force over the load, "slide" the same at 40 to 60 degrees of slide.

`lab.mjs check` sorts George's and the maker's reports by how much a pass is worth:

| Kind | Holds | Reports |
|---|---|---|
| predicted: comes out of shape, material and heat | 2 of 4 | Holds: 75A Snakes lose least between limit and slide (limit over slide 1.74; 82A Snakes 1.96; 82A of lower rebound 2.61). 82A Snakes are icy (slide 0.40 against 0.58). These two are nearly one statement and depend on the calibrated `spot`. Fails: round lips hold less than square ones. Fails: 82A Snakes hold more at the limit than 75A (model 0.78 against 1.01) |
| fitted | 1 of 1 | An 82A wheel of lower rebound grips more than 75A Snakes |
| calibrated: follows from the fitted number and guessed rebounds | 2 of 2 | It also grips more than 82A Snakes. SSF Pro grips a little more than SSF |
| hardness: follows from harder being stiffer | 2 of 2 | 82A passes on more vibration, and holds a line more firmly before the limit |

So the model has passed two real tests and failed two. It is not yet shown to be right about wheels.

What it says, with that in mind:

- **Rebound** moves the limit, not the slide: 0.55 holds 1.35 and slides at 0.56, 0.9 holds 0.88 and slides at 0.49. A lively wheel therefore loses less when it lets go. How much the limit moves is the calibrated `perLoss` (see `calibrate.mjs`): Persson's hysteresis by itself gives under a tenth of the grip, and with `perLoss` 0 rebound changes nothing at the limit. So this is George's report fed back, not a finding.
- **Hardness** moves both: 73A holds 1.24 and slides at 0.79, 88A 0.74 and 0.29. Harder lets go at a smaller angle (10 against 25 degrees) and is 1.5 times as stiff near straight.
- **Core set:** an offset core (1) holds 1.08, centerset 1.12, inset (-1) 1.13. The offset one reaches its limit at a larger angle (25 against 18 to 21 degrees). Both are softer near straight than centerset (7.1 and 7.2 against 8.4 per radian).
- **Slow slides grab.** Below about 6 m/s a sliding bit of tread does not slide smoothly: the road takes hold of it, drags it along and lets it snap back, several times on its way through the patch. That is why a slide holds 0.93 at 4 m/s and 0.53 at 10 m/s. Riders know slow slides as grabby; nothing was fitted to that, and nothing has measured it.
- **Contact patch, diameter, core diameter** hardly change grip. Diameter changes rolling resistance.
- While sliding, the tread runs at 100 to 150 C and the slide is limited by heat. That is why the slide depends on pressure (hardness, patch) and little on rebound.

## Open

- **Lips.** The edge radius changes nothing at an equal contact patch. George and every rider say lips matter. Missing, most likely: the wheel tipping onto its edge when axle and bushings give, and how a sharp edge meets the road's texture.
- **82A against 75A Snakes at the limit.** George felt a bit more edge grip on the 82A, and the maker calls the 82A "a totally new SSF formula", "grippier than the 75a SSF". The model gives it less, with the same guessed rebound (0.88) for both. A lower rebound for the 82A would lift its limit but also make it less icy than the 75A. A ball drop on both wheels would settle the rebound.
- **Fade with speed.** Sliding grip falls from about 0.93 at 4 m/s to 0.42 at 18 m/s, faster than in the live game (`lab.mjs live usual`: half speed 7 against 32 m/s). Recorded runs through `tools/physics-bench` should decide.
- **Limit angle.** The limit comes at 14 to 25 degrees of slip, the live game has it near 9. Near straight the bench is softer than the live game (8.0 against 10.4 per radian).
- **Rolling resistance** is 0.7 % for the usual wheel, the live game has 0.25 %.
- The steps along the patch, usual wheel, 18, 36 and 144 steps: at 10 m/s the limit is 1.09, 1.09, 1.09 and the slide 0.53, 0.53, 0.53; at 4 m/s 1.18, 1.17, 1.16 and 0.95, 0.93, 0.92. Other wheels stay within 4 % between 36 and 288 steps.
- **How long the wave's stress lasts** (`FADE` in wheel.mjs) is a guess: half the time its echo takes to return from the core. With half that the limit falls by about 7 %; the calibration would take that up, the shape of the curve would not.

## What is not in it yet

- Wear, break-in and the skin of a new wheel. Tread that stays warm from one slide to the next (the table takes a tread temperature, nothing computes it).
- Wet roads.
- Hook-up after a slide as a process in time. The curves are steady states.
- The live game reads nothing from here yet.
