# The truck in 3D

`truck.mjs` puts one truck under load: baseplate with kingpin, and hanger, both rigid. They touch through the pivot cup, the two bushings, the kingpin in its hole and the rims of the bushing seats, and seated bushings hold a new hanger sideways on its kingpin. The hanger is free to move all six ways, and the model finds where it comes to rest, with the axle level on two wheels. Steer, height and slop follow from that; no ideal turning axis is put in.

```
node tools/gear-lab/truck_lab.mjs trucks                      four trucks side by side
node tools/gear-lab/truck_lab.mjs truck caliber44 --side 200  one truck, lean by lean, with 200 N of cornering force
node tools/gear-lab/truck_lab.mjs sweep cupDuro 78,92,99      one setting from low to high
node tools/gear-lab/truck_lab.mjs sweep play 0,0.1,0.3        the same for room on the kingpin, and `sweep hold 0,1000,5000` for how firmly it is held
node tools/gear-lab/truck_lab.mjs check                       does it do what geometry, makers and riders say?
node tools/gear-lab/truck_lab.mjs table caliber44 --out t.json   for the game: about 2 s for 625 points
node tools/gear-lab/truck_lab.mjs path caliber44 --out p.json    how the hanger moves on its bushings
```

Trucks are given in the tuning page's fields (mm, degrees, and the nut in eighths of a turn). Extra here: `play` (mm of room the hanger has sideways on its kingpin, 0 on a new truck), `hold` (N per mm, how firmly it is held past that room), `hole` (across the kingpin hole), `bias` (how far the middle of the bushings stands off the pivot line, plus is toward the nut), `cupWall`, `cupPlay` (room in a worn cup), and `pivot: 'ball'`, `guide: 'ball'` for spherical bearings at pivot and kingpin. Frames and signs: top of `truck.mjs`. Everything is told for the front truck; the rear one is its mirror image.

**Bushings** come from [`bushing.mjs`](BUSHINGS.md), in its fast form; `--bushings standin` gives the simple columns used before it was there.

**How the hanger is held sideways on its kingpin** decides more than any other number here, and it is not measured. Since 2026-12-29 a new truck is held firmly: `hold`, 5,000 N per mm, which is a guess. The reason is George, who rides these: a cast and a precision truck of the same geometry lean and turn the same when new, the lean is "entirely based on their geometry", and a cast one can at most have "marginally more play due to weaker tolerances". `play` (mm, 0 on a new truck) is that room: inside it only the bushings' own shear holds the hanger (130 to 160 N per mm in the bushing model), at its edge the firm hold starts. Before that day the shear was all that held it: the hanger shifted 1 to 2 mm under its bushings' torque and lost a third of its turn, and this guide read that as "cast trucks turn less". **That finding is withdrawn**; `hold: 0` still gives that model. `--firm 125` adds N per mm inside the play as well.

## Where the inputs come from

- **[MEASURED]** by Riot on real parts, [truck database](https://riot-mfg.com/riot-truck-database/), read 2026-12-29: hanger, rake, axle offset, pivot length and diameter, gap and bias of the bushings, seat depth, kingpin hole, pivot cavity. The cup's wall is the difference of cavity and pivot. The list has no baseplate angles: those are the makers'. The trucks the game offers by name follow the same rules, in `site/v3/game/skater/real_trucks.js`. Every record as downloaded: `/mnt/project-files/game/gear-lab/riot-truck-database-2026-12-29.json`.
- **[LIT]** Hardness to stiffness (`urethane.mjs`); a thin confined strip is stiffer (Gent and Lindley 1959); 3/8-24 kingpin thread, 1.058 mm a turn.
- **[RIDER], maker** the claims in `trucks.mjs`. Riot on harder cups, by way of [Stoked](https://stokedrideshop.com/blogs/other/the-ultimate-guide-to-pivot-cups); [angle against effort](https://stokedrideshop.com/knowledge-base/truck-baseplate-angles-turn-vs-lean.html).
- **[MEASURED]** height of the axle and its place along the board, by Nelson Longboards: see the shape, below.
- **[GUESS]** The same two for the Aera, the Caliber III and the ZM-1, hardness of stock cups, the Paris's seat depth, width of seat rims and washers, how much of the pivot presses on its cup.

## The shape

From the deck's end inward, along the pivot line: pivot, kingpin with its bushings, axle. The pivot sits outermost, about 10 mm under the deck, its cup in the plate. The axle is innermost and furthest from the deck. The kingpin leans outward, nut end down. `truck_lab.mjs points` prints where each part is, `pointsOf` gives it to a drawing.

Two sources that know nothing of each other agree on it. Riot measured the parts, [Nelson Longboards](https://nelsonlongboards.com/blogs/blog/15600437-4-truck-specs-that-manufacturers-dont-bother-telling-you-the-longboard-truck-showdown-part-2) the whole truck: height of the axle, and how much longer axle to axle is than bolts to bolts. Put together, the pivot's tip lands 8 to 13 mm below the deck and 62 to 68 mm out on the Caliber, Paris, Bear and Atlas, which is inside the plate. With the pivot on the other side it would hang 80 to 90 mm down, below the axle. Aera and ZM-1 were in neither list of whole trucks; they are placed by the same rule [GUESS]. Nelson's trucks are of 2014 and 2015: a Caliber 44, a Paris V2, and a Bear with a 52 degree plate, whose height stands here on the 50 (at 52 its pivot's tip would lie about 7 mm down). Nelson doesn't say whether a riser was under them.

**The game.** Its ride heights are right to within 4 mm for the 44 and 50 degree boards. Its bolts to kingpin was 26 to 27 mm until the ready-made boards were put right (own boards on 2026-12-29, ready-made ones with the next training of the body): 3 mm fits the measured trucks (-3 to 7), in the page's formula, where it is the place under which the bushings' height starts and not where a real bolt goes through. Axle to axle came out about 2 in too long, and turns 6 to 8 percent too wide.

## Found, 2026-12-29, 490 N on the truck

- **A new truck turns nearly as its geometry says, however it was made.** Degrees of steer per degree of lean, over 10 degrees:

  | Truck | Perfect axis at the plate's angle | With its bushings where they sit, soft, no load | Loaded, on bearings | Loaded, as it is, new | With 0.4 of the load sideways | Before 2026-12-29 |
  |---|---|---|---|---|---|---|
  | Caliber II 44 | 0.95 | 0.92 | 0.89 | 0.86 | 0.85 | 0.67 |
  | Caliber III 44 | 0.95 | 0.93 | 0.89 | 0.87 | 0.86 | 0.68 |
  | Paris V3 50 | 1.17 | 1.16 | 1.11 | 1.08 | 1.07 | 0.76 |
  | Bear 50 | 1.17 | 1.17 | 1.12 | 1.09 | 1.08 | 0.78 |
  | Atlas 48 | 1.09 | 1.09 | 1.04 | 1.00 | 0.98 | 0.69 |
  | Aera 46 | 1.02 | 0.99 | 0.95 | 0.93 | 0.92 | 0.90 |
  | ZM-1 front 55, on bearings | 1.39 | 1.37 | 1.25 | 1.25 | 1.24 | 1.25 |
  | ZM-1 rear 20, on bearings | 0.36 | 0.36 | 0.35 | 0.35 | 0.35 | 0.35 |

  "On bearings" is the same truck with a ball for a pivot and a ball guide on its kingpin. What is lost on the way from the perfect axis to there is the same for every make, and it is what "turns as its geometry says" means here: bushings that sit off the pivot line (the Caliber's 0.8 mm cost 3 %), and the weight squeezing the bushings, which flattens the line the hanger turns about (3 to 9 %, most on the steep ZM-1 front with its soft bushings). A cup and seated bushings in place of the bearings cost 2 to 4 % more: the cup's urethane gives (the Caliber with a 99A cup of 1 mm wall: 0.88), and the hold is not endless (20,000 N per mm: 0.87; 1,000: 0.83). The live game uses the perfect axis. Home measurement 6 tells which column is true.
- **Cornering force hardly steers a new truck.** 0.4 of the load sideways turns the level Caliber II 0.12 degrees out of the turn and takes 0.15 off its 8.6 degrees at 10 of lean; on bearings 0.00 and 0.03. Held at 1,000 N per mm it is 0.39 and 0.41. Before 2026-12-29 it was 1.6 and 1.8, and a board on such trucks needed three times the lean at speed (README, "The whole board in a turn"): the guessed hold did that, not the trucks.
- **How firm the hold is, is the open number.** The Caliber II by `hold`, N per mm: 0.67 with none, 0.75 at 150, 0.81 at 500, 0.83 at 1,000, 0.85 at 2,000, 0.86 at 5,000, 0.87 at 20,000. A rough estimate for urethane squeezed between kingpin and seat wall over the seats' depth comes to some hundreds of N per mm; bushings bulged tight by nut and rider will hold more, how much is not known. The 5,000 taken is George's rule put into a number, not that estimate. A single truck hardly cares between 1,000 and 20,000; a whole board at speed does (README: 0.4 g at 14 m/s takes 0.9, 0.6 or 0.5 degrees of lean). Home measurements 5 and 6 decide.
- **Play is its own setting.** The Caliber II with 0.1 mm of room on its kingpin turns 0.85 instead of 0.86, 2 Nm twist its axle 0.13 degrees instead of 0.05, and 0.4 of the load sideways steers it 0.26 degrees out, level, instead of 0.12. With 0.3 mm: 0.82, 0.37 and 0.58. This is where a truck made to looser tolerances or a worn one differs from a new tight one; within its play it is the truck of before 2026-12-29.
- **The kingpin's hole** is reached only on the Aera, whose 10.7 mm hole meets the kingpin at 13.5 degrees of lean, before a wheel reaches the deck. While the hanger could shift, the hole ended the shift on the Paris and the Aera.
- **What makes a truck precise**, by how much 2 Nm twists the axle of the Caliber II (0.05 degrees): wear in the cup (0.5 mm of room 0.47), play on the kingpin (above), cup hardness (78A 0.10, 99A 0.03) and wall (4 mm 0.11, 1.5 mm 0.03), distance from bushings to the pivot's tip (45 mm 0.06, 58 mm 0.04). Bushing hardness and seat depth no longer show in it (0.04 to 0.05), because the hold is taken the same for every bushing and seat, which is a guess too: a deep seat may well hold better than a flat one. Seat depth does show in the effort: 10.7 Nm at 10 degrees of lean with a flat seat, 13.7 with 1.6 mm, 19.6 with 4 mm.
- **Bushings that sit off the pivot line change the angle.** The hanger turns about the line from the pivot through the middle of the bushings. 3 mm toward the nut is worth about 4 degrees of baseplate (0.89 to 1.02 degrees of steer per degree of lean on the Caliber II; 3 mm the other way 0.78). Riot measured from -3 to +7 mm; most are within 1.
- **Rake** adds height (6 mm of it 4.5 mm) and stability upright, and changes nothing about the turn (0.86 both), as geometry says.
- **Tightening the nut** stiffens the truck, 35 Nm per radian upright at finger tight, 60 at one turn, 88 at two, and changes the turn little (0.88 to 0.84).
- **Effort:** the Caliber II takes 14 Nm at 10 degrees with an 87A and an 85A barrel, the ZM-1 rear 29 with 97A and 93A. A rider of 100 kg on two Calibers gets that by moving his weight about 28 mm.
- **Bolts to kingpin** only moves the axle, so it only changes the wheelbase.
- **Lean ends at the wheel on the deck** on a 9.5 in deck with 72 mm wheels, at 16.5 degrees (Caliber II) to 21.5 (Bear), except on the Aera, where the hole above comes first.

## Checks

`tests_js/game/gear_lab_truck.test.mjs`: with nothing giving, tan(steer) = sin(lean) tan(angle); the torque that holds a lean equals the change of stored energy and of the rider's height, within 0.01 Nm (with the stand-in, which knows its energy); left mirrors right, with the real bushings too; bearings ten times harder change nothing; each measured truck on its cup and seated bushings steers within 7 % of itself on bearings, at full and half load and with 0.4 of the load sideways either way, holds its lean with the same torque within 1.5 Nm, and its bushings press the inner wheel as hard within 6 %, so holding the hanger sideways takes none of the bushings' torque over; with play it turns less and gives more, and never more than with no hold at all. `truck_lab.mjs check`: 12 claims. "Deeper seats feel tighter" was taken out: with one hold for every seat the model cannot say it. Two are geometry. Most of the others follow from what was put in, so they show that the model isn't broken, not that its sizes are right.

Every one of the 5,000 points of the eight trucks' tables comes to rest. Before the hanger was held, 12 on the Bear at 20 degrees and beyond did not: it slipped sideways until metal held it. Tables mark such points `reached: 0`.

## Not in it

- Friction in cup and seats, so no stickiness and no difference between leaning in and coming back.
- What the hold really is: a seat's depth and wall, the bushing's fit on the kingpin and how hard nut and rider squeeze it are all taken as one number, the same for every truck.
- Wear. A hanger bent or a seat widened by use is not modeled; `play` and `cupPlay` stand in for it.
- Bending of hanger, axle and kingpin. Bearing play.
- The hanger's body against the baseplate: its shape isn't known, so an earlier metal contact there is not found.
- Bushings that are taller or shorter than the room under the hanger, which tip the hanger before anyone stands on it.
- The pivot's shape: every one is taken as a round-ended pin, though some are square or a ball.
- Split axles or trucks with two pivots. Traditional kingpin trucks, whose kingpin is not square to the pivot line.
- Nothing here is measured on a loaded truck yet.
