# True ground beside a level's road

**Question.** George, 2026-12-28: generated roads miss cliffs and other features that are not plants or houses. Can the ground beside the road be the real one?

**Cause.** A level's ground is a grid of 10 m cells, made from thinned laser points and pressed down to the road wherever a cell touches it. A rock wall 5 m from the asphalt becomes a flat strip with a slope behind it.

**Method.** `tools/tracks/near.py` works on a finished level. It reads every ground point of the survey within 34 m of the runs (0.3 m apart) and gives each 10 m cell within 30 m a grid of 1, 2, 4 or 8 parts to a side, the coarsest that stays within 0.15 m. The ground stays 0.15 m under the pavement, and is free from 1 m beside it. `site/v3/game/world/near.js` lays it over the level's ground, for riding and for drawing (`render/city.js`). Neighbouring cells share the coarser one's points, so there are no cracks. The one generator, no settings for single roads.

**Measured** on Tuna Canyon, both runs, against 1 m means of the same survey (so this shows that the game follows the survey, not that the survey is right):

| | 10 m ground | true ground |
|---|---|---|
| height off 4 to 10 m from the middle of the road, half / 90 % of places | 1.78 / 5.39 m | 0.21 / 0.63 m |
| the same, 10 to 30 m | 1.23 / 5.47 m | 0.20 / 0.56 m |
| steeper than 45 degrees, 4 to 10 m (survey: 27.4 %) | 4.4 % | 31.1 % |

`terrain_near.bin` is 245 KB, with 670,000 triangles over the whole road; the chunks near the player are drawn. No place on the asphalt has ground above it. Speed on a phone: not measured.

**Color, brush and walls (same day).** Phone photos of the lower canyon from Mapillary (August 2016) were matched to the survey: the height of trees, hills and rock against the sky, taken from the photo and from the points, gives the camera's place and direction. Of 287 photos 258 could be fitted, 200 of them with more than 60 % of the skyline within 1.5 degrees; four of them, put beside the game from the same camera, line up. The photos look up the canyon, against the run; assuming otherwise spoiled the first try.

- `tools/tracks/near_color.py`: 400,000 survey points seen in 142 of these photos say what ground of a given steepness and brush cover looks like, with the asphalt in each photo as its grey card. Bare earth is the same tan on every slope. The survey's plants say where the brush is, on half a metre. `near_color.webp`, 775 KB, 30 m to each side; drawn by `render/city.js`, which adds creases to steep rock.
- `tools/tracks/barriers.py`: finds narrow ridges beside the asphalt that keep their height and throw the laser back brighter than plants. 27 on both runs of Tuna Canyon. Twelve found on the lower run were looked at in photos that show the place; the rules were set on the same stretch, so other roads are the real test. `barriers.json`, drawn by `render/barriers.js`; no steel rail stands there. They are drawn only: one rides through them, as through the rails.

- `tools/tracks/brush.py`: one bush on each top of the low plants in the survey, as high as measured and as wide as the way to the next one: 69,000 on both runs, 489 KB, up to 30 m from the road. `render/brush.js` draws them as cards of leaves up to 280 m from the camera. First tried as lumpy balls: they looked like boulders.

**A second road, poles and wires (same day).** The same steps on Old San Marcos, with nothing set for that road: 503 squares of color, 46,000 bushes, no low wall found. What did not carry over: `build_stand.mjs` can't place a level's trees again without files that only exist where the level was built. Now `near.py` puts the trees it finds in `stand.bin` on the new ground itself (`clear_road.mjs --seat`).

- `tools/tracks/overhead.py`: thin lines of points 4 to 60 m above the ground, joined into spans that hang in a shallow curve; poles where spans meet or where a post stands in the points; lines that hang above 20 m belong to steel towers and are left out. Old San Marcos: 48 poles, 22 of them seen as posts, the others where the wires say one must be; 2.5 km of wire. Loose ends up to 130 m apart that point at each other are joined by rule. `overhead.json`, 5 KB, drawn by the city's `render/wires.js`.
- Checked by eye against nine street photos of 2018 along the run (m2marsh on Mapillary, CC BY-SA 4.0): the poles looked for in four of them stand there in the game. Often only the thick lowest cable is in the points, so the thinner wires above and their crossarms are missing.
- Tuna Canyon and Mount Hamilton: no wires found; Jamison Creek a few under trees. Whether that is true there has not been checked.

- Build rule for wires (George, 22:07 UTC: lines need start and end points on real points of towers): every end is fastened to a drawn pole or crossarm (`fasten()` in `overhead.py`), and `tests/test_overhead.py` checks it on every level that has wires.

**Hairpins (same day).** George: from the lower road one sees the underside of the upper one. Cause: the 10 m ground is pulled down to the lower road and leaves the upper one hanging, up to 8 m on Mount Hamilton and 14 m on Montevina. Metres of road beside the runs with the ground more than 1 m below: Tuna Canyon 1,395, Old San Marcos 725, Mount Hamilton 1,481, Montevina 371; with true ground 0, 0 and 11 on the three that have it. Two general rules on top: where two roads leave no room for a slope the bank stands as steep as it must (`SHEER` in `near.py`), and the skirt at a level road's edge reaches down to the ground (`hem()` in `render/roads.js`), which also helps levels without true ground. Photos of four of these bends on Mount Hamilton (networklanman on Mapillary, CC BY-SA 4.0) show cut banks of earth, no built walls. `tests_js/game/hairpin.test.mjs`. The relief drawn on slopes looked like melted rock on Mount Hamilton's earth banks; now earth is rough and only what is steeper than about 45 degrees is broken rock.

**Open.** Only Tuna Canyon, Old San Marcos and Mount Hamilton have this, and `build_all.py` does not call the steps yet; the order is near, near_color, barriers, brush, overhead. The colors are Tuna Canyon's; damp forest needs its own photos. In the photos the upper part of Old San Marcos has no lane paint and gray, cracked asphalt, where the game paints lines on every road. Beyond 30 m the hills are still the blurred aerial photo without brush. The tints of the bushes were set by eye next to the photos. The game's road is 7.4 m wide where the real one is narrower, so walls and poles are moved out to its edge. Steel rails are still placed by rule. Speed on a phone: not measured.

**Reaction and decision.** George, 2026-12-28, on Tuna Canyon: "Tuna is looking better. There is still more work being done but we are on the right track." Everything must be general, not made for one road.

**Links.** Compare: `node tools/play/road.mjs <out dir> tuna-canyon "On beta now"=<folder of the older build> [--also <another level> ...]`.

**Part of every build (same day).** `tools/tracks/roadside.py` runs all of it after a level is built (last step of `build_all.py`), or alone on a level that was just built. Color and brush run only where the level's own biome is dry California hills, because they were measured there; ground, walls, poles and wires run everywhere. All three levels in this change came from that one command. It needs about 8 GB of memory on Mount Hamilton, so build one road at a time on a small computer. An `--offline` build without the full survey says so and keeps the coarse ground.

**What it does to riding.** On the road nothing changes: a race without traffic is the same to the second or two. Beside the road the ground now falls away as in real life: on Mount Hamilton a rider who is knocked off went up to 10 m down (5 to 6 m before) and took up to 24 s to climb back (14 s before). The race test's rider now presses Reset 5 s after leaving the road, as the game tells players to; its limits are unchanged.

**Stuck beside the road (found in the review).** The numbers above are of the older skater. The realistic one (beta's) often cannot climb a real bank at all: of 430 rides over the edge at 8 m/s on the three roads, 107 were not back after 60 s. Now, on every level, a skater who stands within 2 m off the asphalt for 3 s while asking to go on is put back on the road (`stranded` in `world/endzone.js`, "Stuck, Resetting"): 1 of the same 430 was not back. One who asks for nothing stays, so does one on foot or in an end zone. It is an ordinary press of Reset in the input, so replays and online play stay the same. As with any Reset he comes back at the nearest road, which after a long fall can be a lower part of it (up to 400 m further along).

**Lane paint (same day).** `tools/tracks/paint.py`, the last step of `roadside.py`, reads the lines on a level's own road from the brightness of the laser's echo: center none, dashed or double, edge lines or none. Tuna Canyon: no center line on 6.8 km, dashed on 2.0 km, double on 0.2 km, edge lines nearly all the way. Old San Marcos: none on 4.0 km, then double; no edge lines. Mount Hamilton: double and edge lines all the way; nine places compared with photos of 2023, double in all eight that show the road. Limit: brightness is all there is, so bright new dashes are read as a double line. The spacing of dashes does not show in the points. Judging the center line by the edge lines was tried and dropped: it made 2.9 km of Mount Hamilton's double line dashed.
