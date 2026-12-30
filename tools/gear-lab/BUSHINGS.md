# Bushings, washers and seats

The part of the [gear test bench](README.md) that answers: how hard does the truck push back when it leans, and what do hardness, shape, size, washers, seat and the kingpin nut do to that. Nothing here runs in the game.

```
node tools/gear-lab/bushing_lab.mjs check                      do bushings rank as makers and riders say?
node tools/gear-lab/bushing_lab.mjs sweep shape cone,barrel    one setting from low to high
node tools/gear-lab/bushing_lab.mjs known | fast | loop | solve | table --out t.json
```

| File | What it does |
|---|---|
| `solid.mjs` | A ring of nearly incompressible rubber between rigid parts, in 3D at large deformation: finite elements, contact and friction. Knows nothing of bushings |
| `bushing_solve.mjs` | Shapes, washers, seats; one bushing's table over squeeze, shift and tilt |
| `bushing.mjs` | `stackOf(truck)`: both bushings and the nut, as `truck.mjs` asks for them |
| `bushing_plan.mjs`, `store.mjs`, `tables/bushings/` | The 40 bushings that were solved, and the solved tables (about an hour on four cores). Raise `VERSION` in `store.mjs` when the solver would answer differently |
| `bushing_fast.mjs` | Any other setting at once, put together from those |
| `bushing_reference.mjs` | Textbook answers, a maker's load figures, George's bushings, rankings by makers and riders |

A table is in units of the urethane's own stiffness, so hardness, rebound, nut and gap need no new solving. The slow part is only for shape, size, washer, seat and friction.

## How good it is

- **Solver:** within 7 % of the textbook for discs squeezed between plates, 14 % above the simple formula for a tilted one (a finer mesh agrees with the solver). A finer mesh moves the moment of a bushing by about 3 %, near 20 degrees by up to 20 %. Steps ten times smaller move it by less than 1 %.
- **Reach:** the solver gets to every point up to 24 degrees with little sideways shift in 86 % of cases, 65 % over the whole table. The rest is carried on from its neighbours and marked `reached: 0`. Real urethane is stiffer there than the table says.
- **Fast form:** 9 % off on average and 36 % at worst on 11 bushings it was not made from. On the tuning page's own boards at 450 N, the whole stack:

  | Board | to 15 degrees | at 20 | at 25 |
  |---|---|---|---|
  | Freeride, cruiser | within 6 % | 2 to 8 % too hard | 7 to 13 % too hard |
  | Race, front | 5 to 14 % too soft to 10 degrees, 6 % too hard at 15 | 15 % too hard | 20 % too hard |
  | Race, rear | within 5 % | 18 % too hard | 28 % too hard |

  So: good for comparing settings (`sweep`, the truck bench) and for any board to about 15 degrees. For a deep lean, a chubby with a small washer, or a judgement on one board, solve it: `--slow`, minutes for each new bushing. `table`, which a game would read, solves unless told `--fast`.
- **Not quite a spring:** linear reading between grid points makes work round a closed loop come out wrong, by up to 6 % of a lean's work along the kingpin and 9 % sideways (measured in the review of PR 394). A ride that steps through time needs more damping than that, or the truck can feed itself.
- **Hardness above 90A:** uncertain by up to a factor of two. The model squeezes Gallagher's 95A pad at 1,170 to 1,710 psi where the maker prints 700; the 90A pad's 2,000 psi lies between the model's 1,220 (lying free) and 7,570 (stuck). `youngOf` in `urethane.mjs` is Gent's relation, unchanged.

## Where the inputs come from

- **[MEASURED]** Heights of Hardcore and Seismic barrels, Seismic's 25.4 mm diameter, hardnesses, cup washers 23 and 29 mm across, thread of the kingpin.
- **[LIT]** Rubber that keeps its volume, stiffness by Gent, the second rubber constant from [Boedeker's 100 % modulus](https://www.boedeker.com/Portals/0/Documents/Boedeker%20Plastics%20Polyurethane%20-%20Technical%20Guide.pdf).
- **[RIDER]** The rankings in `bushing_reference.mjs`, with sources. Checked against, not fitted.
- **[GUESS]** Outlines of cones, fat cones, chubbies and stepped ones. Hole of a bushing. Wall thickness of cups. Friction 0.5 on metal. Room of 0.5 mm in the seat. Size and hardness of the Hardcore's insert. All rebounds. The share of rebound's loss that is still there at riding rates (`tail`), which is all of the damping.

## Found, 2026-12-29

Both bushings 87A barrels, 25.4 x 15 mm, large flat washers, nut half a turn past finger tight, 450 N on the truck. Nm at 10 degrees of hanger lean unless said.

- **Shape:** cone 8.4, fat cone 12.0, stepped 12.9, barrel 13.3, chubby 16.6. A cone is loosest at the start and catches up late: 37 % below the barrel at 10 degrees, 20 % at 25.
- **Diameter** is the strongest size: 21 mm gives 6.9, 28 mm 18.0. Close to the fourth power, as the live game already assumes.
- **Height:** taller is softer for the same lean, 10.8 at 19 mm against 19.9 at 11 mm.
- **Cupped washers** do nothing until the urethane bulges into them, then hold more the further you lean: 3 % at 15 degrees, 9 % at 25. **The wall's angle matters more than its height:** straight walls add 27 % at 25 degrees over walls that lean out 35, a 7 mm cup only 3 % over a 2 mm one.
- **A barrel in a cone's cup** sits on the rim and rides like on a small flat washer.
- **Seat:** 2 mm deep is like bushings 2.1 points harder than a flat seat, 5 mm like 6.5 points. [heelside.net](https://heelside.net/2026/02/27/bushing-calculation/) gives 2 for a moderate and 4 for an extreme seat, from riding.
- **Nut:** one turn adds 45 % at 2 degrees and 16 % at 20. It firms up the middle.
- **Damping:** friction in washers and seat keeps about 3 % of a slow lean's work. The rest is the urethane: at riding rates 85 % comes back at 75 % rebound, 94 % at 90 %.

`check`: 9 of 13 rankings hold. **Not so in the model:**

- A fat cone above a barrel (10 % below), and a stepped one above a barrel (3 % below). Both hang on outlines nobody prints.
- A tall barrel above a usual one (19 % below). At equal lean a longer spring is softer. Riders may mean something else, such as more squeeze from the same truck.
- A taller cup holding clearly more than a shallow one (1 % at 15 degrees).
- Riders also call cupped washers a clear change; 3 % is hardly one. How snugly the cup fits decides it, so inner width and wall of real cups are worth measuring.

## Not in it

Break-in and set of old bushings. Heat from working. A bushing with more than one hardness, except the hard insert. Twist about the kingpin and sideways motion across the lean are plain springs, as if stuck to the metal. The live game puts its bushings together from these: README.md, "The truck table the game rides on".
