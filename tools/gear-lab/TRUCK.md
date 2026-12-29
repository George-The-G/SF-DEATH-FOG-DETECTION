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

Trucks are given in the tuning page's fields (mm, degrees, turns). Extra here: `pivot: 'ball'` and `guide: 'ball'` for spherical bearings at pivot and kingpin, `cupWall` (thickness of the cup), `cupPlay` (room in a worn cup). Frames and signs: top of `truck.mjs`. Everything is told for the front truck; the rear one is its mirror image.

**Bushings.** With `bushing.mjs` in this folder the lab uses its `stackOf(spec).force(pose)`. Until then a stand-in: compression-only columns with a wall holding them sideways. Every number below that has to do with stiffness (spring, play, give, loss of turn) will move when the real one is in. Geometry (ideal turn, unloaded height) will not.

## Where the inputs come from

- **[MEASURED]** Angle, hanger, rake, offset, heights, gap, bushing to pivot: Riot's truck database, by way of the live game's boards. The live game's notes don't say which of the AP1 numbers are measured, so that truck is left out. Pivot cup sizes of Caliber II and Paris: [calliper list at Stoked](https://stokedrideshop.com/blogs/other/the-ultimate-guide-to-pivot-cups).
- **[LIT]** Hardness to stiffness (`urethane.mjs`); a thin confined layer is stiffer (Gent and Lindley 1959); 3/8-24 kingpin thread, 1.058 mm a turn.
- **[RIDER], maker** the claims in `trucks.mjs`. They are checked, not fitted. Riot on harder cups, from the same page; [angle against effort](https://stokedrideshop.com/knowledge-base/truck-baseplate-angles-turn-vs-lean.html).
- **[GUESS]** Bolts to kingpin, seat depth, hardness of stock cups, room round the kingpin (1.6 mm, more in thick hangers), width of seat rim and washers, stiffness of a spherical bearing, and how firmly the seat's wall holds the urethane.

## Found, 2026-12-29, stand-in bushings, 490 N on the truck

- **A real truck turns less than its angle says.** At 10 degrees of lean the 44 degree truck steers 8.5 degrees, a perfect axis 9.5. The rider's weight and the bushings pitch and twist the hanger. The live game uses the perfect axis.
- **Cornering force steers cast trucks out of the turn.** 0.4 of the load sideways takes the same truck from 8.5 to 7.2 degrees; pushed the other way it has 9.8. On bearings (ZM-1 front) the loss is 0.15 degrees. This is what precision buys.
- **What makes a truck precise**, by how much 2 Nm twists the axle: bushings to pivot distance (25 mm 1.16 degrees, 48 mm 0.27), seat depth (0 mm 0.76, 6 mm 0.25), wear in the cup (0.5 mm of room 0.99 against 0.42), cup hardness (78A 0.54, 99A 0.33), cup wall (4 mm 0.51, 1.5 mm 0.35). Cup depth and width hardly matter.
- **Rake** adds height and stability upright, and changes nothing about the turn, as geometry says.
- **Tightening the nut** stiffens the truck and costs turn: 0.89 degrees per degree of lean at finger tight, 0.77 at three turns.
- **Bolts to kingpin** only moves the axle, so it only changes the wheelbase.
- **Lean ends at the wheel on the deck**, not at metal, for every truck here on a 9.5 in deck with 72 mm wheels: 17 degrees for the cast trucks, 14 and 9 for the ZM-1, whose rear is taken here without the 8.5 mm riser the race board has under it. They are ridden on narrower decks too. Metal follows at about 28 degrees in the cast ones, the kingpin meeting its hole, which rests on a guess.
- The tuning page lets the nut go to 16 turns. That is 17 mm, more than a bushing. About 4 is the most that makes sense.

## Checks

`tests_js/game/gear_lab_truck.test.mjs`: unloaded height and length are the live game's; with nothing giving, tan(steer) = sin(lean) tan(angle); the torque that holds a lean equals the change of stored energy and of the rider's height, within 0.01 Nm; left mirrors right. `truck_lab.mjs check`: 11 claims.

## Not in it

- Friction in cup and seats, so no stickiness and no difference between leaning in and coming back.
- Bending of hanger, axle and kingpin. Bearing play.
- The hanger's body against the baseplate: its shape isn't known, so an earlier metal contact there is not found.
- Split axles or trucks with two pivots. Traditional kingpin trucks, whose kingpin is not square to the pivot line.
- Nothing here is measured on a loaded truck yet.
