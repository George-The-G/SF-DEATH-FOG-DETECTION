# Research log: a compressor for the geometry of San Francisco

Purpose: Which mix of methods rebuilds the most of the measured city from the fewest bytes, with no hand-made parts?
Status: research, with a first version in the game on beta (`to_game.py`, `to_game.mjs`, `site/v3/city/laser.js`). The normal page stays as it is.
Last verified: 2026-12-23

The PC is the compressor: it searches for the shortest recipe that still matches the laser points. The phone is the decompressor: it follows the recipe.

## Rules of the experiments

1. One yardstick for all: bytes after packing against the measured city, on the same squares.
2. A method covers the whole city or it is not a method. No hand-made parts.
3. A method stays only if it lowers the total error for its bytes and makes no square clearly worse.
4. Failures are written down too, with the reason.
5. A gain that looks too good is checked with a second yardstick before it counts.
6. The eight test squares have been looked at and tuned on. Final claims need squares that nobody tuned on.

## What was tried

| # | Experiment | Result | Verdict |
|---|---|---|---|
| 1 | Building recipes: straight cuts and simple roofs (`fit.py`) | whole city: 170,681 buildings, 2.5 MB, 90.3% of roof area within 0.5 m | keep, the base |
| 2 | Simplified triangle meshes (`measure.py`) | Alamo Square: 88% as well, but 263 bytes per building against 18 | drop |
| 3 | Wavelets on roof heights (`race.py`) | four squares: 140 to 194 bytes per building for 82% to 93%; recipes 15 for 88% | drop for buildings, untested for ground |
| 4 | Sparse voxels (`race.py`) | 1 m: 108 bytes for 83%; 0.5 m: 365 bytes | drop for buildings |
| 5 | Bred formulas, first round (`learn.py`) | seemed to beat the recipes | wrong: it had learned the blur at the edge of outlines |
| 6 | Bred formulas, graded inside the outline | 2,732 unseen houses, roof shape only: 8 shapes, 2.1 bytes, 89.5%; hand-chosen gable, hip and slope 1.6 bytes, 86%; recipes 2.6 bytes, 91% and 8 bytes, 96% | promising as extra recipe parts |
| 7 | Bridges as ribbons along map lines (`decks.py`) | whole city: 26.5 KB, 96.0% of 4.26 million deck points within 0.35 m | keep |
| 8 | Streets sent as lines, drawn by the page | average square from about 42 KB to about 20 KB (measured while the city run was still growing, so not on identical squares) | keep |
| 9 | Flags for high error (`flags.py`) | whole city: 10,037 places hold 46% of the lost volume, the rest is thin or small. Largest: decks 25% (since built, see 7), no outline 15% | keep; cause names are a first guess |
| 10 | Roofs below bridges: carry the visible roof on, stay 2 m below the road (`fit.py`) | buildings that reach into a deck: 23 to 14, worst overlap 774 to 69 m2; squares without decks unchanged | keep |
| 11 | Buildings without an outline, second rule set by hand | 12 worst squares: that loss fell 42%, but one square got worse | drop: glass towers taken for trees |
| 12 | Building or tree, learned from the map's buildings and the parks (`kinds.py`) | unseen squares: keeps 98.0% of 1,932 buildings (hand-set rule 67%), takes 1.0% of 501 tree objects. Same 12 squares: loss from missing outlines down 83%, no square worse | keep |
| 13 | Last step after fitting: trim whatever stands in a road deck (`decks.py`) | whole city: 15 buildings before, 0 after; footbridges left out | keep, as a hard rule |
| 14 | Freeway edges: wall only where the deck ends, no trees on decks, lanes from the map | 62% of edges keep a wall; seen by eye, no yardstick yet | keep; ramp splits still rough |
| 15 | Laser and map on the same coordinates (`DATUM` in `city.py`) | 16 squares: 5.3% fewer bytes, 6.6% fewer pieces, 90.13% to 90.34% within 0.5 m, off by over 3 m 3.07% to 2.91%. Bernal fell from 91.6% to 90.0%: it now has 1,843 more cells that are 0.5 to 1 m off and 6% fewer bytes, so the fit traded small errors for bytes; Mission 90.7% to 90.2%, no clear cause | keep: it was a mistake, not a tuning |
| 16 | Outlines snapped to the laser, block by block (`snap()` in `city.py`) | same squares: no change overall; SoMa off by over 3 m 3.3% to 2.7% | keep for the places with another survey |
| 17 | Fine-tuning finished recipes (`polish()` in `fit.py`, `tune.py`) | 8 new squares: 91.06% to 91.10% with 1.6% fewer bytes; at half the price per byte 92.04% with 24% more bytes | keep at the old price |
| 18 | Dictionary of whole houses (`share.py`) | 10.6% of houses share an exact recipe, but only 0.9% of those with more than one roof piece; at most 0.03 of 2.44 MB saved | drop |
| 19 | More bytes for the same recipes | test squares: 89.1% in 51 KB, 90.3% in 64 KB, 90.9% in 81 KB, 91.4% in 109 KB | the recipes level off; more bytes are not the way |
| 20 | Wires and poles from the points (`wires.py`) | four squares by eye: false lines along eaves and in trees gone since a wire needs clear air around it; faint wires and house drops are still missed; no yardstick yet | keep |
| 21 | Tapered solids for every building whose recipe leaves a loss over 400 (`city_solids.py`) | whole city, 18.6 minutes: 5,769 tried, 5,236 changed, 29,549 solids of about 10 bytes; loss down 6.1%, 91.09% to 92.08% within 0.5 m. In the game: city file 2.73 to 2.96 MB, ready at phone size 7.9 to 8.2 s | keep |
| 22 | The same from a loss over 100 (`--over 100 --to trial`) | two neighborhoods: 92.5% to 93.0% and 92.9% to 93.5% within 0.5 m, with 6 and 13 times as many solids | dropped at first: about as many bytes as error saved. Reopened, since it looks best to George: whole city 92.1% to 92.5%, 0.48 MB more, loading and memory the same; in beta's city since 2026-12-24 (docs/journal/city/shapes.md) |

Trap in 15: `EPSG:4326` and `EPSG:6318` count as the same thing in pyproj, so no error shows. The real difference in San Francisco is 1.17 m east and 0.55 m north.

What 19 also showed: of the cells that miss by over 0.5 m, 56% lie on a step in height (walls, roof edges), which are 15% of all cells. Away from steps 94.4% are right.

Sizes in 1, 3, 4 and 6 are not comparable with each other: 6 leaves out where a building stands and how large it is.

Trap in 9: a building that had been fitted up to a freeway got a perfect score, because the laser had measured the freeway. The score now leaves out what lies under a deck.

Trap in 9, second one: most of the largest "buildings that the map lacks" in the flags of `city2` were strips along tower walls, made by the shift of 15, and large sheds whose middle lies far into the next square, which `flags.py` did not know.

## Open questions, most promising first

- Bred shapes as parts of the recipes: do they pay for themselves over the whole city?
- Edges: over half of the misses lie on steps in height. Cuts sit on a 0.5 m grid, and the laser itself blurs an edge. How much of it can be won at all?
- Buildings and wires against leaves, balconies and cars: a yardstick from photos or a second flight.
- Wavelets or a coarse grid with corrections for the ground.
- House fronts by rules (wave function collapse, split grammars). The laser hardly sees fronts, so this needs photos as its yardstick.
- Parts of a house share hidden inner walls. How much less does the phone draw once they are merged?
- Curbs and sidewalks from the ground points.
- True 3D wavelets (solid or empty at each point in space, then a mesh) for landmarks, in one race with FlexiCubes and bred shapes. Only wavelets on roof heights were tested so far (3). Asked by George.
- FlexiCubes itself for landmarks and for shapes from photos. A mesh costs far more bytes than a recipe, so not for ordinary buildings. Not tested yet.
- Speed on a real phone: not measured yet.

## Landmarks (`landmarks.py`, `solids.py`, pictures with `solids_picture.py`)

Eight landmarks, same laser points, same grade (harmonic mean of points found and roof cells that are true, within 0.5 m).

| | recipe today | tapered solids | 3D wavelets |
|---|---|---|---|
| Coit Tower | 55% in 118 bytes | 77% in 69 bytes | 77% in 1,533 bytes |
| City Hall | 66% in 253 bytes | 78% in 641 bytes | 79% in 7,397 bytes |
| Palace of Fine Arts | 65% in 182 bytes | 89% in 201 bytes | 89% in 2,484 bytes |
| Transamerica | 50% in 237 bytes | 80% in 79 bytes | 79% in 6,730 bytes |

- Tapered solids (box, cylinder, cone, dome and all between, added or cut away) win. Halls with gabled roofs (Grace Cathedral, St. Mary's) do better with the recipe plus solids: fit both, keep the cheaper.
- 3D wavelets are dropped: one height per place already describes nearly all that the laser saw, so the third dimension only costs bytes.
- FlexiCubes was not run. A mesh that stores only its corners, cheaper than FlexiCubes could, needs 1,300 to 5,300 bytes.
- `solids_picture.py` draws false dots on smooth sloped roofs (the recipe column). The grades are not affected.
- City wide only added solids are used (no cuts), since one bent mesh draws them all, plus a hollow ring for crowns and courtyards. See 21.
- Still off: small odd bumps on some flat roofs, and City Hall's dome comes out as a pointed roof.

How many shapes a building needs, in 150 of the 532 squares: median 2; 34% need 3 or more, 18% 4, 4% 8, 1.4% 16, 0.4% 32. The top 1% of buildings hold 12% of all shapes.

ShapeCoder (arXiv 2305.05661), asked by George: it learns functions shared by many shapes that are already split into parts. Here each building is fitted alone, from points. Whole-house sharing (18) saved nothing; patterns inside a building are worth a try for house fronts.

ShapeCoder as a second pass on the fitted shapes, George's idea, measured on `city3`: buildings take 2.30 MB of recipes and 0.24 MB of solids, 1.0 MB of it place, angle, size and foot. 39% of buildings are one shape. Parts that nearly repeat an earlier one of their building: 1.8% of roof parts, 5.4% of solids; equal eaves heights 33.6% (5.4% by chance). Rough guess: 0.1 MB to win with simple matching. Better as a loop (find patterns, price them lower, fit again), and first on house fronts.
