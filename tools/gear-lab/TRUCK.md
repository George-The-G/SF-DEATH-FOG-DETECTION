# The truck in 3D

`truck.mjs` puts one truck under load: baseplate with kingpin, and hanger, both rigid. They touch through the pivot cup, the two bushings, the kingpin in its hole and the rims of the bushing seats. The hanger is free to move all six ways, and the model finds where it comes to rest, with the axle level on two wheels. Steer, height and slop follow from that; no ideal turning axis is put in.

```
node tools/gear-lab/truck_lab.mjs trucks                      four trucks side by side
node tools/gear-lab/truck_lab.mjs truck caliber44 --side 200  one truck, lean by lean, with 200 N of cornering force
node tools/gear-lab/truck_lab.mjs sweep cupDuro 78,92,99      one setting from low to high
node tools/gear-lab/truck_lab.mjs check                       does it do what geometry, makers and riders say?
node tools/gear-lab/truck_lab.mjs table caliber44 --out t.json   for the game: about 2 s for 625 points
node tools/gear-lab/truck_lab.mjs path caliber44 --out p.json    how the hanger moves on its bushings
```

Trucks are given in the tuning page's fields (mm, degrees, and the nut in eighths of a turn). Extra here: `hole` (across the kingpin hole), `bias` (how far the middle of the bushings stands off the pivot line, plus is toward the nut), `cupWall`, `cupPlay` (room in a worn cup), and `pivot: 'ball'`, `guide: 'ball'` for spherical bearings at pivot and kingpin. Frames and signs: top of `truck.mjs`. Everything is told for the front truck; the rear one is its mirror image.

**Bushings.** With `bushing.mjs` in this folder the lab uses its `stackOf(spec).force(pose)`. Until then a stand-in: compression-only columns with a wall holding them sideways. **Every stiffness figure below (spring, play, loss of turn, steer from side force) is provisional.** With the guess for the seat's wall at a third or nearly three times its value, the reviewer saw the steer under side force move from 6.6 to 7.9 degrees.

## Where the inputs come from

- **[MEASURED]** by Riot on real parts, [truck database](https://riot-mfg.com/riot-truck-database/), read 2026-12-29: angle, hanger, rake, axle offset, pivot length and diameter, gap and bias of the bushings, seat depth, kingpin hole, pivot cavity. The cup's wall is the difference of cavity and pivot. Every record as downloaded: `/mnt/project-files/game/gear-lab/riot-truck-database-2026-12-29.json`.
- **[LIT]** Hardness to stiffness (`urethane.mjs`); a thin confined strip is stiffer (Gent and Lindley 1959); 3/8-24 kingpin thread, 1.058 mm a turn.
- **[RIDER], maker** the claims in `trucks.mjs`. Riot on harder cups, by way of [Stoked](https://stokedrideshop.com/blogs/other/the-ultimate-guide-to-pivot-cups); [angle against effort](https://stokedrideshop.com/knowledge-base/truck-baseplate-angles-turn-vs-lean.html).
- **[MEASURED]** height of the axle and its place along the board, by Nelson Longboards: see the shape, below.
- **[GUESS]** The same two for the Aera, the Caliber III and the ZM-1, hardness of stock cups, the Paris's seat depth, width of seat rims and washers, how much of the pivot presses on its cup, and how firmly the seat's wall holds the urethane.

## The shape

From the deck's end inward, along the pivot line: pivot, kingpin with its bushings, axle. The pivot sits outermost, about 10 mm under the deck, its cup in the plate. The axle is innermost and furthest from the deck. The kingpin leans outward, nut end down. `truck_lab.mjs points` prints where each part is, `pointsOf` gives it to a drawing.

Two sources that know nothing of each other agree on it. Riot measured the parts, [Nelson Longboards](https://nelsonlongboards.com/blogs/blog/15600437-4-truck-specs-that-manufacturers-dont-bother-telling-you-the-longboard-truck-showdown-part-2) the whole truck: height of the axle, and how much longer axle to axle is than bolts to bolts. Put together, the pivot's tip lands 8 to 13 mm below the deck and 62 to 68 mm out on the Caliber, Paris, Bear and Atlas, which is inside the plate. With the pivot on the other side it would hang 80 to 90 mm down, below the axle. Aera and ZM-1 were in neither list of whole trucks; they are placed by the same rule [GUESS]. Nelson's trucks are of 2014 and 2015: a Caliber 44, a Paris V2.

**The live game.** Its ride heights are right to within 4 mm for the 44 and 50 degree boards. Its bolts to kingpin of 26 to 27 mm is not: 3 mm fits the measured trucks (-3 to 7), in the page's formula, where it is the place under which the bushings' height starts and not where a real bolt goes through. Axle to axle comes out about 2 in too long, and turns 6 to 8 percent too wide.

## Found, 2026-12-29, stand-in bushings, 490 N on the truck

- **A loaded truck turns less than its angle says.** At 10 degrees of lean the Caliber II steers 8.7 degrees, a perfect axis 9.5. The weight squeezes the bushings, which flattens the line it turns about, and the bushings' own torque twists the hanger. The live game uses the perfect axis.
- **Bushings that sit off the pivot line change the angle.** The hanger turns about the line from the pivot through the middle of the bushings. 3 mm toward the nut is worth 3 degrees of baseplate. Riot measured from -3 to +7 mm; most are within 1.
- **Cornering force steers cast trucks out of the turn.** 0.4 of the load sideways takes the Caliber II from 8.7 to 7.7 degrees and the Paris V3 from 11.0 to 9.5; pushed the other way they steer more. On bearings (ZM-1 front) the loss is 0.2 degrees.
- **What makes a truck precise**, by how much 2 Nm twists the axle of the Caliber II (0.23 degrees): wear in the cup (0.5 mm of room 0.54), seat depth (0 mm 0.41, 6 mm 0.11), distance from bushings to the pivot's tip (45 mm 0.32, 58 mm 0.18), cup hardness (78A 0.27, 99A 0.21) and wall (4 mm 0.28, 1.5 mm 0.21). Cup depth and width hardly matter.
- **Rake** adds height and stability upright, and changes nothing about the turn, as geometry says.
- **Tightening the nut** stiffens the truck and costs turn: 0.89 degrees per degree of lean at finger tight, 0.84 at two turns, the most the page allows.
- **Bolts to kingpin** only moves the axle, so it only changes the wheelbase.
- **Lean ends at the wheel on the deck**, not at metal, for every truck here on a 9.5 in deck with 72 mm wheels: at 16.5 to 21.5 degrees. The kingpin meets its hole only where the hole is tight: the Aera's 10.7 mm hole stops it at 16.5 degrees with these bushings, just as its wheel arrives. The Caliber II has 17.7 mm.

## Checks

`tests_js/game/gear_lab_truck.test.mjs`: with nothing giving, tan(steer) = sin(lean) tan(angle); the torque that holds a lean equals the change of stored energy and of the rider's height, within 0.01 Nm; left mirrors right; bearings ten times harder change nothing. `truck_lab.mjs check`: 11 claims. Two are geometry. Most of the others follow from what was put in, so they show that the model isn't broken, not that its sizes are right.

## Not in it

- Friction in cup and seats, so no stickiness and no difference between leaning in and coming back.
- Bending of hanger, axle and kingpin. Bearing play.
- The hanger's body against the baseplate: its shape isn't known, so an earlier metal contact there is not found.
- Bushings that are taller or shorter than the room under the hanger, which tip the hanger before anyone stands on it.
- The pivot's shape: every one is taken as a round-ended pin, though some are square or a ball.
- Split axles or trucks with two pivots. Traditional kingpin trucks, whose kingpin is not square to the pivot line.
- Nothing here is measured on a loaded truck yet.
