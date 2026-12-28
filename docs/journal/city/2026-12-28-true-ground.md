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

**Open.** The aerial photo is stretched down the cliffs. Only Tuna Canyon has the new ground, and `build_all.py` does not call the step yet; when it does, it must come before `build_stand.mjs`, which seats the trees. Bushes stand upright on steep faces and can reach out into the air.

**Reaction and decision.** None yet.

**Links.** Compare: `node tools/play/road.mjs <out dir> tuna-canyon "On beta now"=<folder of the older build>`.
