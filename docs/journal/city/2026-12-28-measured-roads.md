# Roads measured on their asphalt

**Question.** George, 2026-12-28, who knows the road: in the game HWY 35 goes uphill in places and its corners are far more off camber than in real life, where it is flat or downhill and a state highway's camber should follow the state's rules. Where does that come from?

**Cause.** Two faults in the level generator, none in the drawing or the sign of the camber.
1. The laser points were read to a fixed octree depth (9). A depth means another distance between points in each survey, by the size of its cube: 0.3 m in the San Francisco one, 1.2 to 2.1 m in Santa Cruz, Santa Clara and the Santa Barbara one, 3.9 m in Los Angeles and 6.4 m in the one HWY 35 is in. There it left one ground point per 30 m².
2. The road followed the map's line, up to a few metres beside the asphalt, and corners were rounded by up to 1.6 m more. Camber was then read off ditches and cut slopes.

**Method.** `tools/tracks/pavement.py`. Ground points within 15 m of the route at full density (0.3 m); the middle of the asphalt every 2 m by flatness across, darkness and the painted middle, as one smooth path; a plane fitted there gives height and camber. The corridor's own depth now follows from a distance (`--spacing`, 1.6 m).

**Measured** against planes fitted to the laser points under each finished road (this check shares its points with the method, so it shows that the road follows the survey, not that the survey is right; the survey's own roughness on the asphalt is about 2 cm). The ride only for uphill and bends (radius under 200 m); errors over the whole road.

| | HWY 35 before | after | Metcalf before | after |
|---|---|---|---|---|
| height off, 95 % of places / worst | 1.46 m / 4.5 m | 3 cm / 18 cm | 3.8 m / 5.3 m | 5 cm / 20 cm |
| camber off, 95 % of places | 20 points | 0.8 points | 30 points | 1.5 points |
| uphill on the ride | 56 m, up to 7.5 % | none | | |
| bends leaning away by over 2 % | 454 of 1,116 m, up to 20 % | none | | |

**The state's rule.** The [Caltrans Highway Design Manual, topic 202](https://dot.ca.gov/-/media/dot-media/programs/design/documents/chp0200-a11y.pdf) allows up to 12 % on two-lane conventional highways. In the bends of the ride the survey shows about 7 to 13 % into the turn (middle 10 %), up to about 15 % in short stretches: 22 % of the bends' length is over the manual's limit. The game keeps what was built, not the rule.

**The other levels** have the second fault, and Tuna Canyon also much of the first (shipped files against the survey; not rebuilt):

| | bends leaning away by over 2 %: game | survey | camber off, 95 % | height off, 95 % |
|---|---|---|---|---|
| Mount Hamilton | 48 % | 3 % | 12 points | 4.6 m |
| Jamison Creek | 36 % | 3 % | 13 points | 0.2 m |
| Old San Marcos | 27 % | 3 % | 12 points | 0.3 m |
| Tuna Canyon | 38 % | 22 % (few points on the road, uncertain) | 13 points | 1.0 m |

**Hairpins (later the same day).** Five hairpins of the rebuilt roads lay on the inner edge of the asphalt or beside it: Mount Hamilton at 1.65, 6.28 and 7.69 km, Old San Marcos at 0.87 and 1.13 km. The map's line cuts them by up to 8 m, and the finder could not follow: it looked for a strip as wide as the straight road, moved sideways too slowly, took the road's own grade on the outside of the bend for roughness, and stopped after two rounds. In bends under 30 m radius it now tries wider strips, may move further and faster, measures roughness against a plane, and goes on until it stays. Against the first version from the same start the line moves 4.5 to 7.9 m at those five; elsewhere under 0.5 m for 95 % of the way on all six roads, and nowhere over 0.5 m on HWY 35 and Jamison Creek. Tried and dropped: counting roughness less in bends (the line slips to the inside).

**Also changed.** HWY 35 has 32,769 trees instead of 180: the thinned points had hidden the woods. Metcalf keeps its trees.

**Found in the review.** On a phone the asphalt and curbs of a level went out where its street, filed under the 500 m square it begins in, had run more than 1,100 m (curbs 350 m) away: the last 26 m of HWY 35, 390 m of Tuna Canyon, 128 m of Old San Marcos, 18 m of Mount Hamilton. `render/roads.js` now goes by the ground a level's streets cover.

**Not measured.** Speed on a real phone with the new woods; drawn on a phone-sized page they are about 600,000 triangles, half of Jamison Creek's. Lane widths are still the generator's (7.4 m).

**Reaction and decision.** George, 2026-12-28, after riding both in the road playground: "Yes this road looks a lot better." On beta.

**Links.** `tools/play/road.mjs` (private page), `site/v3/play/road.js`, `tests/test_road_survey.py`, `tests_js/game/road_shape.test.mjs`.
