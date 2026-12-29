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

Settings carry the names and units of the tuning page (`skater/workshop.js`). Two are the bench's own: `layup` (a way of building the deck, in place of `stiff`) and `tilt` (see "Rocker" below). One deck with both feet takes about half a second, its two tables 3 to 5 seconds. So tables can be made for a board when it is saved; no fitted shortcut is needed. To give every phone the same numbers in a replay, make them once and keep them with the board.

## The model

| File | What it does |
|---|---|
| `shell.mjs` | Any thin curved plate of any plies, on cubic splines (Kirchhoff-Love shell, exact linear form). Concave stiffens a deck through its shape, with no factor for it. Checked against a clamped strip, a twisted strip and the Scordelis-Lo roof |
| `deck.mjs` | The deck: outline, kicks, contour, rocker and micro drop as the page draws them, plies, wood milled away for a flush mount, a rigid baseplate at each end, and an axle below it that rolls freely. Each foot loads it with ball and heel |
| `foot.mjs` | The sole as a bed of small springs on the deck's real surface, each sticking until the grip tape can't hold it. The toes bend up at the ball |
| `stance.mjs` | Both feet on a deck: heights, leans, holds, and the tables |
| `decks.mjs` | Decks with makers' sizes, and what is said of decks, as checks |

Leaning the deck to the right counts as positive, as in the game. The answers are in proportion to the load, so the deck table holds them per newton and has no axis for the rider's weight. The foot table is for 445 N on the foot.

For the game, `torsion` is `deck.torsionStiff` in `board_sim.js`, and `leanF`, `leanR` say how `footRollTorqueF` and `footRollTorqueR` split between the trucks. Today the game gives each foot's lean wholly to its own truck.

## Where each input comes from

- **[MEASURED]** length, width, wheelbase, concave, rocker, drop, flush depth and weight, by makers ([Genome](https://seismicskate.com/?p=10181), [Simplex](https://longboardsusa.com/products/rocket-simplex-downhill-freeride-30-longboard-deck), [Schenk](https://longboardsusa.com/products/rocket-domination-schenk-pro-35-82-downhill-freeride-longboard-deck), [Mini Hades](https://longboardsusa.com/products/rocket-mini-hades-31-1-downhill-freeride-longboard-deck), [Vanguard](https://www.loadedboards.com/products/vanguard-longboard-deck)). Where a maker gives a range, a value inside it. The Vanguard's concave and camber depth are not printed: [GUESS].
- **[LIT]** [stiffness and density of strips cut from used decks](https://www.mdpi.com/2313-4321/3/2/20); [sugar maple along and across the grain](https://amesweb.info/Materials/Youngs-Modulus-of-Wood.aspx); shell and laminate theory; [bare foot on dry 100-grit emery paper](https://journals.ekb.eg/article_80258.html): 1.44 to 1.40. Maple's shear ratio (0.063) and Poisson ratio are from memory of the Wood Handbook, whose page could not be opened.
- **[RIDER]** front foot about 45 degrees, back foot across; the sentences in `decks.mjs`.
- **[GUESS]**, the large ones:
  - How stiff the wood of a fresh deck is (`WOOD` 0.75 of the books). The strips from used decks bent like 0.41 of it lying flat and 0.63 on edge.
  - Every layup: how thick the plies and the carbon are, and what the page's Stiffness stands for.
  - The truck under it: axle 62 mm below the mount and 55 mm out from the closest bolts, until the truck model gives its own (`height`, `reach`).
  - Friction of a shoe on grip tape: 1.1 fresh, 0.8 worn, 0.6 wet.
  - How soft sole and foot are, how the toes bend, and how hard he can press before it is too much.
  - The micro drop's step is 36 mm long; the page draws a sharper one.

## Found, 2026-12-29

890 N on the page's own start deck (34 x 9.25 in, wheelbase 21), 60 % on the front foot, fresh grip.

- **Twist is where wood and carbon part ways.** Plain 7-ply maple: 133 Nm/rad between the trucks. The same deck with a little carbon cloth at 45 degrees: about 1,000. In bending the carbon makes it only about 1.5 times stiffer. The live game goes from 400 to 1,900, so its softest deck is three times as firm as plain maple. That may be why Stiffness can't be felt there: 400 is already far firmer than the bushings.
- **What twist does.** 20 Nm from the front foot alone, on bushings of 100 Nm/rad a truck: maple leans the front truck 6.8 degrees and the rear 4.6. The carbon deck leans them 5.8 and 5.6.
- **A deck that sinks steepens both trucks**: about 1 degree on a race deck, 1.6 on plain maple, 5 on a flexy carver (its layup is a guess).
- **Concave stiffens.** From 0 to 16 mm the front foot sinks 1.3 mm in place of 2.8. The twist hardly changes.
- **Concave holds the way you press, not in general.** Pressing on toes or heels and pushing that way holds more (back foot, toes: 1.11 flat, 1.43 at 16 mm). Pushing with even pressure holds the same or a little less, because only the edges of the foot carry. At 24 mm he can also press less far out before it hurts.
- **Foot placement decides leverage.** Front foot at the bolts: 87 % of its lean and 60 % of all the weight go to the front truck. 4 in further in: 73 % and 50 %. Both feet can turn the board by pushing opposite ways with 0.22 m times his weight there, 0.18 m from 4 in in. The live game's fixed number is 0.20 m.
- **A foot can only lean the deck as far out as it presses**: about 38 Nm with 534 N on the front foot, 35 Nm with 356 N on the back foot. The live game allows deck width times weight and 38 Nm more, about twice as much.
- **Micro drop**: the back foot pushes harder against the step toward the tail. The front foot, half on the step at 2 in, holds a tenth less sideways.

`decklab.mjs check`: 6 of 10 hold. Nothing was fitted to them. The four that don't:

- **W and tub against an even curve**: a W gains 1 to 3 % with even pressure, a tub next to nothing, against makers' claims. Either the benefit is something else (feeling where the foot is), or a foot that doesn't bend at the arch misses it.
- **Strips from used decks** bend 1.8 times as easily as the model's maple lying flat, 1.2 times on edge. One measured deck settles which is right for a fresh one.
- **Weights**: the Genome weighs 2.0 kg and comes out at 1.7, the Simplex 1.2 and comes out at 1.5. Their layups are guesses, and the Simplex is sold as extra light.

Precision: twice as fine a mesh changes sink by under 2 % and twist by under 3 %. The foot's holds are good to about 0.03, or 0.05 where a foot hangs over the rail of a narrow deck.

## Open

- **Rocker.** The page draws the mounts level however deep the rocker, and so does the bench: then rocker only lowers the feet. If the mounts lie along the curve (`"tilt": 1`), 15 mm of rocker makes both trucks some 6 degrees steeper, more than anything else here. Real decks may be either. A phone laid on each mount tells.
- Not in it: the deck swinging and ringing (all answers are for a steady load), wheel wells, grip tape's weight, wood that softens with age, loads so large that the bend itself changes the lever.

## To measure at home

1. **Sag.** Board on its wheels on flat ground, a straight edge along the deck. Measure the gap in the middle, empty, then with a known weight standing there. Note deck, wheelbase, width, thickness. Replaces `WOOD` and the layup.
2. **Twist.** Trucks off. Clamp one mount flat to a bench, clamp a bar across the other mount, hang a known weight from its end. Read a phone's angle meter on both mounts. Torque over the difference in angle replaces the twist stiffness.
3. **Mounts.** The same phone on each mount of a rockered deck, along the board. Says how much steeper the trucks stand.
4. **Grip.** A shoe with a known weight in it on the grip tape. Pull it sideways with a luggage scale until it slips. Pull over weight replaces the friction.
