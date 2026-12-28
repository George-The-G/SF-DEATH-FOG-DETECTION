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

**The other levels** had the second fault, and Tuna Canyon also much of the first. George on the rebuilt HWY 35: "Yes this road looks a lot better." So these four were rebuilt on 2026-12-28 with the same generator and the inputs they shipped from. As a check, the old generator with these inputs gives the shipped roads and ground byte for byte. Errors are over the whole first route; "bends" are those with a radius under 200 m.

| before → after | Mount Hamilton | Jamison Creek | Old San Marcos | Tuna Canyon (drop) | Tuna Canyon (ridge) |
|---|---|---|---|---|---|
| height off, 95 % of places | 0.32 → 0.08 m | 0.22 → 0.13 m | 0.24 → 0.11 m | 1.00 → 0.14 m | 0.81 → 0.16 m |
| height off, worst | 1.28 → 0.45 m | 0.58 → 0.26 m | 0.73 → 0.62 m | 2.7 → 0.26 m | 2.7 → 0.44 m |
| camber off, 95 % (points) | 10.9 → 1.6 | 12.7 → 1.4 | 12.1 → 1.3 | 12.9 → 1.8 | 13.2 → 1.9 |
| slope off, 95 % (points) | 1.6 → 0.6 | 1.2 → 0.9 | 1.1 → 0.7 | 3.9 → 1.0 | 2.8 → 1.1 |
| bends leaning away by over 2 % (survey) | 49 → 1 % (1) | 35 → 3 % (3) | 27 → 1 % (1) | 38 → 25 % (23) | 36 → 16 % (14) |
| uphill by over 0.3 % (survey) | 48 → 44 m (0) | none | 200 → 192 m (184) | 96 → 12 m (40) | 2,408 → 2,364 m (2,380) |
| line beside the asphalt, middle / 95 % | 0.85 / 2.2 → 0.01 / 0.5 m | 0.9 / 2.0 → 0 / 0.5 m | 1.5 / 3.9 → 0 / 0.5 m | 1.1 / 4.6 → 0.1 / 0.7 m | |
| trees | 19,214 → 19,215 | 50,509 | 89,551 → 89,554 | 12,415 | |
| level files | 1.42 → 1.43 MB | 1.57 MB | 2.29 → 2.30 MB | 1.45 → 1.46 MB | |

- **Tuna Canyon** is certain: 99 % of places measured, with 316 laser points within 2.8 m at the middle place (154 at the 5 % mark). Two random halves of the points agree within 9 mm of height and 0.7 points of camber (95 %). The earlier "few points" came from thinned data. The real road does lean away in about a quarter of its bends, by up to 8.7 %.
- **Depth.** Each level keeps the depth of woods it shipped with, so its trees do not change: `--maxdepth 9 --building-depth 10` for Jamison Creek, Old San Marcos and Tuna Canyon, and Mount Hamilton from its own 838 shipped tiles (`--offline`). At depth 9 Mount Hamilton would have 67,610 trees.
- **`tracks/mt-hamilton.toml`** was not the spec the level shipped from; now it is.

**Fixed: ground through a bridge.** Old San Marcos showed a green patch 6 m long on the road at 4.87 km, up to 0.3 m high. That piece is a bridge on the map, and the generator did not hold the ground down under bridges, nor count them in "points above pavement".
- Now `press_terrain` in `tools/game/build_roads.py` also keeps the ground under a bridge's deck. It lowers only what stands above the deck and no farther, and pulls nothing up, so a creek stays. A first version lowered the whole ground triangle, as under streets, and dug a pit 7 to 11 m deep beside a driveway on a slope.
- All six generated roads were looked at each metre along and half metre across, on every run and bridge. Two had the fault and are rebuilt: Old San Marcos (also a driveway bridge off the run, 1.2 m) and Jamison Creek (a side street's bridge, 0.07 m). Their roads are the same byte for byte; seven points of the 10 m ground moved by over 2 cm.
- Mount Hamilton, Tuna Canyon, HWY 35 and Metcalf do not have it.
- The test for this looked at 80 places a run and missed it; `road_shape.test.mjs` now looks at them all. San Francisco's own ground is built without this rule and was not checked.

**Online play.** The world id covers the roads and the ground, so it changes for all four: the page and the server must carry the same files.
- `server.yml` publishes the server again on a merge that changes `site/v3/game/tracks/**`: a merge into the side branch switches beta's page and beta's server, a release switches the live pair. The server is ready a few minutes before the page. In between, a player whose files differ is told to reload and rides alone. An undo puts both back. No server code changes.
- Best scores stay: they are kept on the device under the run's id, which is the same. They were set on the old road; the runs are now 1 to 2 % longer.
- Saved rides still play. Figures are set on the new ground, but not moved sideways, so a skater can appear beside the road by as much as the line moved there (up to about 9 m).

**Hairpins (later the same day).** Five hairpins of the rebuilt roads lay on the inner edge of the asphalt or beside it: Mount Hamilton at 1.65, 6.28 and 7.69 km, Old San Marcos at 0.87 and 1.13 km. The map's line cuts them by up to 8 m, and the finder could not follow: it looked for a strip as wide as the straight road, moved sideways too slowly, took the road's own grade on the outside of the bend for roughness, and stopped after two rounds. In bends under 30 m radius it now tries wider strips, may move further and faster, measures roughness against a plane, and goes on until it stays. Against the first version from the same start the line moves 4.5 to 7.9 m at those five; elsewhere under 0.5 m for 95 % of the way on all six roads, and nowhere over 0.5 m on HWY 35 and Jamison Creek. Tried and dropped: counting roughness less in bends (the line slips to the inside).

**The hairpins again: the finder was right, a later step was not.** Built from the raw map line, as every level is, the five hairpins still cut the inside. The finder's line was on the asphalt; `smooth_plan_spline` in `tools/game/roadshape.py` then opened every bend under 8 m radius by as much as it took, without the 0.2 m limit that measured roads have elsewhere in it. That is meant for coarse map lines. A measured road now keeps its bends: only a radius under half the road's width plus 1 m is opened, gently, and the last smoothing is 2 m instead of 4.5 m.
- On the laser pictures all five now run on the asphalt; the line moved up to 8.9 m (Mount Hamilton) and 8.7 m (Old San Marcos). Worst height error: Mount Hamilton 0.45 → 0.23 m, Old San Marcos 0.62 → 0.40 m. The 95 % figures in the table stay within 0.1.
- The junction corners of Old San Marcos at 5.77 and 5.86 km lie on the asphalt. The last 48 m of Mount Hamilton rise 0.4 m in the survey too: the 44 m uphill is real. Before it, 50 m have no laser points and are bridged.
- New test: a synthetic hairpin through the whole way from map line to finished road. The finder alone passed while the road was wrong.

**One generator (audit).** George, 2026-12-28: "I want just one generator for the levels and not a bunch of hand edited exceptions." All six levels were rebuilt with the same code.
- **Code:** no road names, no rules by place, no edits to finished files. HWY 35 and Metcalf, built from fresh downloads, give the same laser points, ground cells and trees as shipped; only the road, the ground pressed to it and the plants beside it changed, by this day's fixes.
- **Settings that differ by hand** (`tracks/*.toml`; Mount Hamilton and Jamison Creek equal the template that `catalog.py` writes for new roads). Tried on scratch copies: the run moves by at most 0.15 m sideways, which is also what comparing two builds with equal settings gives, and in height as below.

| | differs from the template | what the template would change on the run |
|---|---|---|
| Old San Marcos | steepest slope 20 instead of 24 %, wider land and fine ground | height at most 2 cm |
| Tuna Canyon | steepest slope 22 %, wider fine ground | height at most 2 cm (ridge run 14 cm) |
| HWY 35 | nearly all shaping values, 1 m ground cells, narrower land | height at most 4 cm; 18 % larger ground files |
| Metcalf | the same, and a land outline by hand | height at most 12 cm; 10 % larger ground files |

- **Laser depth of the woods is an exception on the command line.** Jamison Creek and HWY 35 equal the default (1.6 m between points). Old San Marcos and Metcalf (depth 9 instead of 10) and Tuna Canyon (9 instead of 11) are coarser; Mount Hamilton uses its own 838 shipped tiles. The default gives Metcalf 6,478 trees instead of 4,304; the others were not tried. The level list on George's computer uses a third value, 2.4 m.
- **A trap:** `lidar.py` reads every tile in the folder, not only those of this build, so a folder with leftovers gives other trees. Seen here with Metcalf.
- Not changed: settings and depths wait for George.

**Also changed.** HWY 35 has 32,769 trees instead of 180: the thinned points had hidden the woods. Metcalf keeps its trees.

**Found in the review.** On a phone the asphalt and curbs of a level went out where its street, filed under the 500 m square it begins in, had run more than 1,100 m (curbs 350 m) away: the last 26 m of HWY 35, 390 m of Tuna Canyon, 128 m of Old San Marcos, 18 m of Mount Hamilton. `render/roads.js` now goes by the ground a level's streets cover.

**Not measured.** Speed on a real phone, with the new woods or on the four rebuilt levels; drawn on a phone-sized page the woods of HWY 35 are about 600,000 triangles, half of Jamison Creek's. Lane widths are still the generator's (7.4 m).

**Reaction and decision.** George, 2026-12-28, after riding both in the road playground: "Yes this road looks a lot better." HWY 35 is on beta. The four other levels wait for George in the road playground.

**Links.** `tools/play/road.mjs` (private page), `site/v3/play/road.js`, `tests/test_road_survey.py`, `tests_js/game/road_shape.test.mjs`.
