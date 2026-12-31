# Gear test bench: the deck and the feet on it

What a deck does under a rider, worked out from its shape and what it is made of: how high the feet stand, how the trucks' angles change under load, how far front and back truck can lean apart, how much of each foot's push reaches which truck, and how much side force a shoe on grip tape can pass on there.

```
node tools/gear-lab/decklab.mjs decks                        reference decks side by side
node tools/gear-lab/decklab.mjs deck usual                   one deck with the feet on it, all there is to say
node tools/gear-lab/decklab.mjs sweep concave 0,8,16,24      one setting from low to high, all else left alone
node tools/gear-lab/decklab.mjs check                        does it do what is said of decks?
node tools/gear-lab/decklab.mjs live                         twist stiffness beside what the live game takes
node tools/gear-lab/decklab.mjs table usual --out t.json     both tables, in the shared form of table.mjs
```

`usual` is a 34 in race deck to compare others with; `none`, `single` and `double` are the tuning page's own starts.

Settings carry the names and units of the tuning page (`skater/workshop.js`). Three are the bench's own: `layup` (a way of building the deck, in place of `stiff`), `mount` and `tilt` (see "Rocker" below). One deck with both feet takes about half a second, its two tables some 7 seconds. So tables can be made for a board when it is saved; no fitted shortcut is needed. To give every phone the same numbers in a replay, make them once and keep them with the board.

## The model

| File | What it does |
|---|---|
| `shell.mjs` | Any thin curved plate of any plies, on cubic splines (Kirchhoff-Love shell, exact linear form). Concave stiffens a deck through its shape, with no factor for it. Checked against a clamped strip, a twisted strip and the Scordelis-Lo roof |
| `deck.mjs` | The deck: outline, kicks, contour, rocker and micro drop as the page draws them, plies, wood milled away for a flush mount, a rigid baseplate at each end, and an axle below it that rolls freely. Nose, tail and axles sit where the page puts them (`beyond` in `skater/workshop.js`, `truckPoints` in `skater/truck_points.js`), so on a single kick the tail is the longer end. `wb` is the distance between the closest bolts, as makers print it. Each foot loads it with ball and heel |
| `foot.mjs` | The sole as a bed of small springs on the deck's real surface, each sticking until the grip tape can't hold it. The toes bend up at the ball |
| `stance.mjs` | Both feet on a deck: heights, leans, holds, and the tables |
| `decks.mjs` | Decks with makers' sizes, and what is said of decks, as checks |

Leaning the deck to the right counts as positive, as in the game. The answers are in proportion to the load, so the deck table holds them per newton and has no axis for the rider's weight. The foot table is for 445 N on the foot.

For the game, `torsion` is `deck.torsionStiff` in `board_sim.js`, and `leanF`, `leanR` say how `footRollTorqueF` and `footRollTorqueR` split between the trucks. Today the game gives each foot's lean wholly to its own truck.

The twist figures for carbon decks rest on guessed cloth. The live game has taken them over for own boards, so the twist measurement below would settle them there too.

## Where each input comes from

- **[MEASURED]** length, width, wheelbase, concave, rocker, drop, flush depth and weight, by makers ([Genome](https://seismicskate.com/?p=10181), [Simplex](https://longboardsusa.com/products/rocket-simplex-downhill-freeride-30-longboard-deck), [Schenk](https://longboardsusa.com/products/rocket-domination-schenk-pro-35-82-downhill-freeride-longboard-deck), [Mini Hades](https://longboardsusa.com/products/rocket-mini-hades-31-1-downhill-freeride-longboard-deck), [Vanguard](https://www.loadedboards.com/products/vanguard-longboard-deck)). Where a maker gives a range, a value inside it. The Vanguard's concave and camber depth are not printed: [GUESS].
- **[LIT]** [stiffness and density of strips cut from used decks](https://www.mdpi.com/2313-4321/3/2/20); [sugar maple along and across the grain](https://amesweb.info/Materials/Youngs-Modulus-of-Wood.aspx); shell and laminate theory; [bare foot on dry 100-grit emery paper](https://journals.ekb.eg/article_80258.html): 1.44 to 1.40. Maple's shear ratio (0.063) and Poisson ratio are from memory of the Wood Handbook, whose page could not be opened.
- **[RIDER]** front foot about 45 degrees, back foot across; the sentences in `decks.mjs`.
- **[GUESS]**, the large ones:
  - How stiff the wood of a fresh deck is (`WOOD` 0.75 of the books). The strips from used decks bent like 0.41 of it lying flat and 0.63 on edge.
  - Every layup: how thick the plies and the carbon are, and what the page's Stiffness stands for.
  - The truck under it comes from the page's truck drawing: on its start board without a kick the axle is 52 mm below the mount, 25 mm out from the closest bolts in front and 14 mm at the rear. `height` and `reach` replace them. An earlier version guessed 62 and 55 mm, which made decks sink more and steepen the trucks more than they do.
  - Friction of a shoe on grip tape: 1.1 fresh, 0.8 worn, 0.6 wet.
  - How soft sole and foot are, how the toes bend, and how hard he can press before it is too much.
  - The micro drop's step is 36 mm long; the page draws a sharper one.

## Found, 2026-12-29

890 N on a race deck of 34 x 9.25 in, wheelbase 21 (`usual`), 60 % on the front foot, fresh grip.

- **Twist is where wood and carbon part ways.** Plain 7-ply maple: 132 Nm/rad between the trucks. The same deck with a little carbon cloth at 45 degrees: about 1,060. In bending the carbon makes it less than twice as stiff. Until 2026-12-30 the live game went from 400 to 1,900, so its softest deck was three times as firm as plain maple; own boards now take their twist from here (`twistOf` in `site/v3/game/skater/deck_ride.js`, a fit within 7 %). The page's start decks come to 2,310 (no kick), 530 (single) and 250 (double).
- **What twist does.** 20 Nm from the front foot alone, on bushings of 100 Nm/rad a truck: maple leans the front truck 6.8 degrees and the rear 4.6. The carbon deck leans them 5.9 and 5.6.
- **A deck that sinks steepens both trucks**: front and rear 0.6 and 0.5 degrees on `usual`, 0.7 and 0.6 on the same deck with the thinner `race` layup, 1.0 and 0.8 on plain maple, 1.6 and 1.3 on the page's double kick, 3.2 and 2.6 on a flexy carver (its layup is a guess).
- **Concave stiffens.** From 0 to 16 mm the front foot sinks 0.6 mm in place of 1.3. The twist hardly changes.
- **Concave holds the feet, but the foot has to move for it.** The limit is where the force stops rising. With even pressure the front foot holds 1.09 on a flat deck and 1.28 at 16 mm of concave, 17 % more. Pressed on the toes and pushed that way, the back foot holds 1.11 flat and 1.63 at 16 mm. On a flat deck it gets to an even-pressed limit after 2 mm, on concave after some 5 to 16 mm, while it climbs the rail. In the first 6 mm concave holds no more than flat with even pressure.
- **W and tub hold more than an even curve**: 8 to 9 % for the front foot with even pressure, 3 to 5 % for the back foot, and 7 to 18 % on the toes.
- **Foot placement decides leverage.** Front foot at the bolts: 87 % of its lean and 60 % of all the weight go to the front truck. 4 in further in: 73 % and 49 %. Both feet can turn the board by pushing opposite ways with 0.23 m times his weight there, 0.19 m from 4 in in. The live game's fixed number is 0.20 m.
- **A foot can only lean the deck as far out as it presses**: about 38 Nm with 534 N on the front foot, 35 Nm with 356 N on the back foot. PROVISIONAL: this hangs on two guesses, how soft the sole is and how hard he can press; with a sole half as firm it is 26 and 23 Nm. The live game allows deck width times weight and 38 Nm more, about twice as much. Don't change the game by it before the guesses are replaced.
- **Micro drop**: the back foot holds more against the step toward the tail, and less toward the nose. The front foot, half on the step at 2 in, holds about the same sideways.

`decklab.mjs check`: 8 of 10 hold. Nothing was fitted to them, but some follow almost directly from what is put in (cloth at 45 degrees, flush mount, the step to push against). What the model adds is how much concave stiffens, how much steeper the trucks get, how lean splits between the trucks, and what concave and contours hold. The two that don't:

- **Strips from used decks** bend 1.8 times as easily as the model's maple lying flat, 1.2 times on edge. One measured deck settles which is right for a fresh one.
- **Weight of the Simplex**: 1.2 kg by its maker, 1.5 here. It is sold as extra light and its layup is a guess. The Genome (2.0 by its maker, 1.7 here) and the Vanguard are within the fifth that the check allows.

Precision: twice as fine a mesh changes sink by under 2 % and twist by under 3 %, also with a flush mount. Holds are good to about 0.03, or 0.05 where a foot hangs over the rail of a narrow deck. A sole half or twice as firm (`BED`) leaves a flat deck's limit alone; on concave most limits move by under 4 %, a few of the back foot's on W and tub by up to 10 %. How far the foot moves to get there does depend on it. The `toe` and `heel` holds that `decklab.mjs` prints move more, some 3 to 9 % either way, probably in part because he presses there at 0.7 of his reach, and the reach itself depends on it.

## What the game takes

`live_deck.mjs make` works out two small tables for own boards in the game (`site/v3/game/skater/deck_ride_table.js`, read by `deck_ride.js`); `live_deck.mjs check` puts the tables beside the models on decks between their points: sag within a tenth of a degree for 200 lb on one foot, holds within 0.05.

- **Sag:** how much steeper each truck gets per newton on each foot, over stiffness, wheelbase, concave, width and where the foot stands. Contour, shape and rocker are left out: they change it by 6 % at most.
- **Hold:** the side force and the turning a foot passes on over its weight, by contour and concave, the average of three widths and two places.
- **Not taken:** feet that slip, the reach of toes and heels to the rail, the split of a foot's lean between the trucks (twist itself is taken, `twistOf`).

## Open

- **Rocker.** Rockered decks usually have flush mounts that keep the baseplate's true angle ([RIDER], George). So the mounts are level however deep the rocker, on the page and here, and rocker only lowers the feet. Its curve, with place and reach ahead and behind, comes from `skater/deck_line.js`, as on the page; it may run past the mounts. `"tilt": 1` lays the mounts along the curve, for an odd deck that is built so. Where a maker gives the mounts' own angles, `"mount": [front, rear]` takes them in degrees, positive steeper: the Genome's are +2 at the nose and 0 at the tail (that + means steeper is our reading).
- Not in it: the deck swinging and ringing (all answers are for a steady load), wheel wells, grip tape's weight, wood that softens with age, loads so large that the bend itself changes the lever.

## To measure at home

1. **Sag.** Board on its wheels on flat ground, a straight edge along the deck. Measure the gap in the middle, empty, then with a known weight standing there. Note deck, wheelbase, width, thickness. Replaces `WOOD` and the layup.
2. **Twist.** Trucks off. Clamp one mount flat to a bench, clamp a bar across the other mount, hang a known weight from its end. Read a phone's angle meter on both mounts. Torque over the difference in angle replaces the twist stiffness.
3. **Grip.** A shoe with a known weight in it on the grip tape. Pull it sideways with a luggage scale until it slips. Pull over weight replaces the friction.
