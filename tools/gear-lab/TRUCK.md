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

**Bushings** come from [`bushing.mjs`](BUSHINGS.md), in its fast form; `--bushings standin` gives the simple columns used before it was there. **The least certain number is how firmly bushing and seat hold the hanger sideways on the kingpin**: about 130 to 160 N per mm in that model, unmeasured. `--firm 125` adds that many N per mm, to see how much hangs on it.

## Where the inputs come from

- **[MEASURED]** by Riot on real parts, [truck database](https://riot-mfg.com/riot-truck-database/), read 2026-12-29: angle, hanger, rake, axle offset, pivot length and diameter, gap and bias of the bushings, seat depth, kingpin hole, pivot cavity. The cup's wall is the difference of cavity and pivot. Every record as downloaded: `/mnt/project-files/game/gear-lab/riot-truck-database-2026-12-29.json`.
- **[LIT]** Hardness to stiffness (`urethane.mjs`); a thin confined strip is stiffer (Gent and Lindley 1959); 3/8-24 kingpin thread, 1.058 mm a turn.
- **[RIDER], maker** the claims in `trucks.mjs`. Riot on harder cups, by way of [Stoked](https://stokedrideshop.com/blogs/other/the-ultimate-guide-to-pivot-cups); [angle against effort](https://stokedrideshop.com/knowledge-base/truck-baseplate-angles-turn-vs-lean.html).
- **[MEASURED]** height of the axle and its place along the board, by Nelson Longboards: see the shape, below.
- **[GUESS]** The same two for the Aera, the Caliber III and the ZM-1, hardness of stock cups, the Paris's seat depth, width of seat rims and washers, how much of the pivot presses on its cup.

## The shape

From the deck's end inward, along the pivot line: pivot, kingpin with its bushings, axle. The pivot sits outermost, about 10 mm under the deck, its cup in the plate. The axle is innermost and furthest from the deck. The kingpin leans outward, nut end down. `truck_lab.mjs points` prints where each part is, `pointsOf` gives it to a drawing.

Two sources that know nothing of each other agree on it. Riot measured the parts, [Nelson Longboards](https://nelsonlongboards.com/blogs/blog/15600437-4-truck-specs-that-manufacturers-dont-bother-telling-you-the-longboard-truck-showdown-part-2) the whole truck: height of the axle, and how much longer axle to axle is than bolts to bolts. Put together, the pivot's tip lands 8 to 13 mm below the deck and 62 to 68 mm out on the Caliber, Paris, Bear and Atlas, which is inside the plate. With the pivot on the other side it would hang 80 to 90 mm down, below the axle. Aera and ZM-1 were in neither list of whole trucks; they are placed by the same rule [GUESS]. Nelson's trucks are of 2014 and 2015: a Caliber 44, a Paris V2, and a Bear with a 52 degree plate, whose height stands here on the 50 (at 52 its pivot's tip would lie about 7 mm down). Nelson doesn't say whether a riser was under them.

**The game.** Its ride heights are right to within 4 mm for the 44 and 50 degree boards. Its bolts to kingpin was 26 to 27 mm until the ready-made boards were put right (own boards on 2026-12-29, ready-made ones with the next training of the body): 3 mm fits the measured trucks (-3 to 7), in the page's formula, where it is the place under which the bushings' height starts and not where a real bolt goes through. Axle to axle came out about 2 in too long, and turns 6 to 8 percent too wide.

## Found, 2026-12-29, 490 N on the truck

- **A loaded cast truck turns clearly less than its angle says. How much less is not measured.** Degrees of steer per degree of lean, over 10 degrees:

  | Truck | Perfect axis | Bushing model | 125 N/mm firmer | 1,000 N/mm firmer |
  |---|---|---|---|---|
  | Caliber II 44 | 0.95 | 0.67 | 0.74 | 0.83 |
  | Paris V3 50 | 1.17 | 0.75 | 0.89 | 1.05 |
  | Bear 50 | 1.17 | 0.78 | 0.89 | 1.05 |
  | Atlas 48 | 1.09 | 0.69 | 0.77 | 0.94 |
  | Aera 46 | 1.02 | 0.90 | 0.90 | 0.90 |
  | ZM-1 front 55, on bearings | 1.39 | 1.26 | 1.26 | 1.26 |

  About a tenth is lost whatever holds the hanger: the weight squeezes the bushings and flattens the line it turns about. The rest is the bushings' own torque, which pushes the hanger sideways on the kingpin, 1.1 mm on the Caliber and 1.8 on the Paris at 10 degrees. That it goes this way is statics; how far is the uncertain number above. A snug seat (0.1 mm of room instead of 0.5) changes 0.69 to 0.69 on the Caliber and 0.80 to 0.82 on the Paris, with both bushings solved in full. The live game uses the perfect axis. Home measurement 6 settles it.
- **Cornering force steers cast trucks further out of the turn.** 0.4 of the load sideways, at 10 degrees of lean: Caliber II 6.7 to 4.9 degrees (7.4 to 6.0 when 125 N/mm firmer), Bear 7.8 to 5.3. The ZM-1 loses 0.2, the Paris 0.1 because its kingpin already leans on its hole.
- **The kingpin's hole can end the give.** With these bushings the kingpin meets it at 9.5 degrees on the Paris (14 mm hole) and 3.5 on the Aera (10.7 mm), and from there it holds the hanger: the Aera, tightest of the cast ones, keeps most of its turn. With a firmer hold it meets later (Paris 14, Aera 5) or not before the wheel bites.
- **What makes a truck precise**, by how much 2 Nm twists the axle of the Caliber II (0.37 degrees): wear in the cup (0.5 mm of room 0.56), distance from bushings to the pivot's tip (45 mm 0.49, 58 mm 0.30), cup hardness (78A 0.41, 99A 0.33) and wall (4 mm 0.41, 1.5 mm 0.35), and harder bushings (78A 0.49, 95A 0.20). Seat depth hardly shows upright (0.37 to 0.36); leaned over it does: a flat seat turns 0.61, a 4 mm one 0.70.
- **Bushings that sit off the pivot line change the angle.** The hanger turns about the line from the pivot through the middle of the bushings. 3 mm toward the nut is worth 3 degrees of baseplate. Riot measured from -3 to +7 mm; most are within 1.
- **Rake** adds height and stability upright, and changes nothing about the turn, as geometry says.
- **Tightening the nut** stiffens the truck, 31 Nm per radian upright at finger tight, 56 at one turn, 81 at two, and hardly changes the turn (0.66 to 0.68).
- **Effort:** the Caliber II takes 12 Nm at 10 degrees with an 87A and an 85A barrel, the ZM-1 rear 29 with 97A and 93A. A rider of 100 kg on two Calibers gets that by moving his weight about 25 mm.
- **Bolts to kingpin** only moves the axle, so it only changes the wheelbase.
- **Lean ends at the wheel on the deck** on a 9.5 in deck with 72 mm wheels, at 16.5 to 17.5 degrees, except where a hole above comes first.

## Checks

`tests_js/game/gear_lab_truck.test.mjs`: with nothing giving, tan(steer) = sin(lean) tan(angle); the torque that holds a lean equals the change of stored energy and of the rider's height, within 0.01 Nm (with the stand-in, which knows its energy); left mirrors right, with the real bushings too; bearings ten times harder change nothing. `truck_lab.mjs check`: 11 claims. Two are geometry. Most of the others follow from what was put in, so they show that the model isn't broken, not that its sizes are right.

Real bushings give way suddenly in places: the hanger slips sideways until metal holds it. There the model finds no rest at 12 of 5,000 points, all on the Bear at 20 degrees and beyond, which is past wheel bite. Tables mark them `reached: 0`.

## Not in it

- Friction in cup and seats, so no stickiness and no difference between leaning in and coming back.
- Bending of hanger, axle and kingpin. Bearing play.
- The hanger's body against the baseplate: its shape isn't known, so an earlier metal contact there is not found.
- Bushings that are taller or shorter than the room under the hanger, which tip the hanger before anyone stands on it.
- The pivot's shape: every one is taken as a round-ended pin, though some are square or a ball.
- Split axles or trucks with two pivots. Traditional kingpin trucks, whose kingpin is not square to the pivot line.
- Nothing here is measured on a loaded truck yet.
