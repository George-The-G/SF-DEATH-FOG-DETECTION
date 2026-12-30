# What the board weighs, and weights under the deck

`mass.mjs` lists every part of a build with its weight and its place: deck with grip tape, baseplates, kingpins with bushings, hangers, axles, wheels, bearings, bolts, risers, and any weight a rider bolts under the deck. From that list come the numbers that say how hard the board is to swing round, where it pivots when a foot shoves it, and what its own weight does when the deck leans.

```
node tools/gear-lab/mass_lab.mjs parts                         every part: kg and place
node tools/gear-lab/mass_lab.mjs board                         the bare board's numbers
node tools/gear-lab/mass_lab.mjs weight 3 --behind 4 --below 30   with and without a 3 lb weight
node tools/gear-lab/mass_lab.mjs sweep behind 3,6,10,14,17     the weight moved from the front truck to the rear
node tools/gear-lab/mass_lab.mjs sweep gap 0,10,20,30          hung lower, on a spacer of so many mm
node tools/gear-lab/mass_lab.mjs table --out t.json            for the game: kg, middle and turning numbers over weight, place and spacer
```

`--board single` or `double` takes the tuning page's other starts, `--build file.json` a board saved from the page, `--rider 165` another rider.

`behind` counts inches from the front truck's closest bolts back toward the tail, as the page counts the front foot. `below` is mm from the deck's underside to the middle of the weight; `gap` is the spacer between deck and weight instead.

## What the numbers mean

| Number | Meaning |
|---|---|
| % front | Share of the board's own weight on the front wheels |
| mm over | How far the weight of what leans with the deck sits above the line the deck leans about. That line runs through both trucks, where each pivot line crosses the upright through its axle, a few mm above the axles |
| Nm/rad | The board's own weight tipping the deck further, per radian of lean. Below 0 it would right the deck. In a turn the same number, over g, leans the deck out of the turn per m/s2 |
| kg m2 | How hard the board is to swing round, with the rider's feet and shoes on it |
| deg/s2 | The swing it picks up when both feet push 100 N opposite ways and the wheels have let go |
| Nm s | What a swing of 180 degrees a second carries: the feet or the wheels have to take this out to stop it |
| shove | Where the board pivots when the back foot shoves the tail out, in mm ahead of the front foot. Ahead of that point the board goes with the shove, behind it against |
| knock | The point that stays still when the back wheels catch, in mm ahead of the front foot. A foot standing there feels nothing of it. It holds while all four wheels slide |
| shift | In a slide the weight pulls its end of the board ahead. This is how far the rider would move his own weight to do the same |
| % front, light | Share of the load on the front wheels while only a fifth of the rider's weight is on the board |
| Hz | Sideways stutter of the bare board on its wheels |
| % shake | How much a stutter well quicker than that shakes the board, against the same board without the weight, with the rider's feet on it. Slower bumps move any board alike |

A row that ends in `!` names a place where the weight can't sit: in a baseplate, past the deck's end, in the wood or on the road. `table` holds only places that fit.

## What it finds

The page's race board (30.75 in, 4.1 kg) under a 200 lb rider, with a 3 lb plate 4 in behind the front truck's bolts. Rocket sells such a plate, [to go behind the front truck](https://hopkin.com.au/products/rocket-gravity-plate); the page names no material, steel is taken here.

| | Bare | With the plate |
|---|---|---|
| Board | 4.09 kg | 5.45 kg |
| Own weight on the front wheels | 49 % | 56 % |
| Hard to swing, feet on | 0.445 kg m2 | 0.474 (7 % more) |
| Still point when the back wheels catch, ahead of the front foot | 26 mm | 9 mm |
| Its pull in a slide | | like the rider moving his weight 1.7 mm forward |
| Shake from a quick stutter | | 15 % less with feet on, 25 % less bare |
| Top speed down a hill | | 0.7 % more |

- **Along the board matters most, and still not much.** The block fits between the baseplates, from 2.5 to 17 in behind the front bolts. Near either truck it makes the board about 8 % harder to swing, in the middle not at all.
- **The still point moves toward the tail.** With the plate behind the front truck, the point the board turns about when the back wheels catch moves back by 1 to 3 cm, toward the front foot. The direction holds however much of the rider is counted with the board; the place does not. With nothing of him on it the point lies 50 and 17 mm ahead of the foot, with his feet and shoes 26 and 9, with twice that 16 and 5.
- **Height matters little by itself.** Tight under the deck the plate sits above the line the deck leans about and tips it; with its middle more than 30 mm below the deck it sits below that line and rights it. Either way it changes the board's own 1 Nm per radian by a few tenths, against 45 Nm per radian from the rider's own weight standing above that line. Riders mount weights low; this model agrees with the direction and finds the size small.
- **In a drift** the weight pulls its end of the board ahead with 1.6 Nm per g of slide. The rider does the same by moving his weight 1.7 mm. The swing itself: board and feet carry 1.4 Nm s at 180 degrees a second, and the plate adds 5 to 9 %, depending on how much of the legs swings with it. We expect the rider's legs and hips to carry far more than that, but he is not in this model, so nothing here shows it.
- **The plain heft is the largest change**: a third more board. A stutter quicker than about 60 Hz (the bare board on its wheels, with the wheel spring from the 3D solve) shakes it 15 % less with the feet on (25 % bare); slower bumps move it as before. More of the load stays on the wheels while the rider is light.
- **Wheels.** One 76 mm wheel takes 2.3 kg cm2 to spin. Spinning all four up makes the board pick up speed as if it were 0.6 kg heavier. At 10 m/s they carry 0.24 Nm s, small against the board's own swing.

## Where the weights come from

| Input | Source |
|---|---|
| Deck | The plies of the deck model times its true curved area. Agrees with that model's own count within 0.1 % |
| Wheels | Urethane ring times density, plus a core. Three Orangatang wheels on the maker's scale come out within a tenth (Stimulus 160 g, Kegel 230 g, Caguama 270 g) |
| Urethane, steel, a 608 bearing, a 3/8 in kingpin, the body's foot | Literature |
| Truck | **Guess**: a 165 mm truck is taken as 0.46 kg, as the live game has it, split into baseplate 0.14, hanger 0.9 kg per m of width, axle and kingpin by size. No maker's weight found |
| Wheel core 30 g, how much of the ring is urethane (0.9), grip tape 0.75 kg/m2, shoe 0.45 kg | **Guess** |
| How much of the rider goes with the board | **Guess**: his feet and shoes, 1.7 kg each for 200 lb. `knockRange` and `spinRange` give the answers with none of him and with twice that |
| An added weight | A steel block 100 by 80 mm unless told otherwise |

A kitchen scale replaces every guess: `partsOf(build, { weighed: { deck, truck: [front, rear], wheel } })`. See [MEASURE.md](MEASURE.md), number 12.

## What it leaves out

- The rider above his ankles. He weighs twenty times the board, and how he holds it decides most of a drift. That comes with the whole-board bench, which rides the wheel, truck, bushing and deck models together in time; these numbers are its mass inputs.
- The hangers steering under the deck while it swings.
- Nothing here is checked against a ride. The findings are plain mechanics from guessed part weights.

## For the tuning page and the game

- A weight needs three numbers: how heavy (lb), how far behind the front bolts (in), and the spacer between deck and weight (mm). `roomFor(build)` gives the places where it fits. Several weights are a list.
- The live game rides weights under the deck since 2026-12-30 (`skater/deck_ride.js`): kg, swing, lean, the load on each end and the pull in a slide, with rougher sums than here. For 3 lb at 4 in on the race board: pull 1.45 against 1.60 Nm per g, added swing 0.032 against 0.025 kg m2.
- The live game has the board's weight, its swing (`Iz`) and its lean (`Iroll`) in `mountBoard`, from rougher sums. `handling()` gives all three (`kg`, `spin`, `roll`) for any build.
