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
- **Depth** (until the standard below). Each level kept the depth of woods it shipped with, so its trees did not change: `--maxdepth 9 --building-depth 10` for Jamison Creek, Old San Marcos and Tuna Canyon, and Mount Hamilton from its own 838 shipped tiles (`--offline`). At depth 9 Mount Hamilton would have 67,610 trees.
- **`tracks/mt-hamilton.toml`** was not the spec the level shipped from; now it is.

**Fixed: ground through a bridge.** Old San Marcos showed a green patch 6 m long on the road at 4.87 km, up to 0.3 m high. That piece is a bridge on the map, and the generator did not hold the ground down under bridges, nor count them in "points above pavement".
- Now `press_terrain` in `tools/game/build_roads.py` also keeps the ground under a bridge's deck. It lowers only what stands above the deck and no farther, and pulls nothing up, so a creek stays. A first version lowered the whole ground triangle, as under streets, and dug a pit 7 to 11 m deep beside a driveway on a slope.
- All six generated roads were looked at each metre along and half metre across, on every run and bridge. Two had the fault and are rebuilt: Old San Marcos (also a driveway bridge off the run, 1.2 m) and Jamison Creek (a side street's bridge, 0.07 m). Their roads are the same byte for byte; seven points of the 10 m ground moved by over 2 cm.
- Mount Hamilton, Tuna Canyon, HWY 35 and Metcalf do not have it.
- The test for this looked at 80 places a run and missed it; `road_shape.test.mjs` now looks at them all. San Francisco's own ground is built without this rule and was not checked.

**Online play.** The world id covers the roads and the ground, so it changes for all four: the page and the server must carry the same files.
- `server.yml` publishes the server again on a merge that changes `site/v3/game/tracks/**`: a merge into the side branch switches beta's page and beta's server, a release switches the live pair. The server is ready a few minutes before the page. In between, a player whose files differ is told to reload and rides alone. An undo puts both back. No server code changes.
- Best scores stay: they are kept on the device under the run's id, which is the same. They were set on the old road; the runs are now 1 to 2 % longer.
- Saved rides still play. Figures are set on the new ground, but not moved sideways, so a skater can appear beside the road by as much as the line moved there (up to about 9 m). Where the zero point moved, they are moved with it: see "The zero point moved".

**Hairpins (later the same day).** Five hairpins of the rebuilt roads lay on the inner edge of the asphalt or beside it: Mount Hamilton at 1.65, 6.28 and 7.69 km, Old San Marcos at 0.87 and 1.13 km. Roughness is now measured against a plane, so the road's own grade on the outside of a bend no longer counts as roughness. Tried and dropped: a wider and faster search in bends under 30 m radius (see "Metcalf's start"), and counting roughness less in bends (the line slips to the inside).

**The hairpins again: the finder was right, a later step was not.** Built from the raw map line, as every level is, the five hairpins still cut the inside. The finder's line was on the asphalt; `smooth_plan_spline` in `tools/game/roadshape.py` then opened every bend under 8 m radius by as much as it took, without the 0.2 m limit that measured roads have elsewhere in it. That is meant for coarse map lines. A measured road now keeps its bends: only a radius under half the road's width plus 1 m is opened, gently, and the last smoothing is 2 m instead of 4.5 m.
- On the laser pictures all five now run on the asphalt; the line moved up to 8.9 m (Mount Hamilton) and 8.7 m (Old San Marcos). Worst height error: Mount Hamilton 0.45 → 0.23 m, Old San Marcos 0.62 → 0.40 m. The 95 % figures in the table stay within 0.1.
- The junction corners of Old San Marcos at 5.77 and 5.86 km lie on the asphalt. The last 48 m of Mount Hamilton rise 0.4 m in the survey too: the 44 m uphill is real. Before it, 50 m have no laser points and are bridged.
- New test: a synthetic hairpin through the whole way from map line to finished road. The finder alone passed while the road was wrong.

**One generator (audit).** George, 2026-12-28: "I want just one generator for the levels and not a bunch of hand edited exceptions." All six levels were rebuilt with the same code.
- **Code:** no road names, no rules by place, no edits to finished files. HWY 35 and Metcalf, built from fresh downloads, give the same laser points, ground cells and trees as shipped; only the road, the ground pressed to it and the plants beside it changed, by this day's fixes.
- **Settings:** four of the six level files had values set by hand (steepest slope, width of the land, ground cells, a land outline), and each level had its own laser depth on the command line. All of that is gone; see the next section.

**The standard.** One set of settings for every level, the one a new road gets from the Overworld batch: `build_all.py tracks/<id>.toml`, with 2.4 m between laser points in the woods, one octree level finer at buildings, and 0.3 m on the road. The Claude session that ran this project chose it, to carry out George's sentence above; George has not yet judged the new trees.
- `tracks/*.toml` now say only where a road is: names, waypoints, online, ocean. Any other key stops the build ("a level has no settings of its own"), and a test reads all the files.
- `lidar.py` uses only the tiles of its own last fetch, so leftovers in the folder no longer give other trees (tested).
- All six levels were rebuilt with it from empty download folders.

| against beta | Mount Hamilton | Jamison Creek | Old San Marcos | Tuna Canyon | HWY 35 | Metcalf |
|---|---|---|---|---|---|---|
| trees | 19,214 → 67,309 | 50,509 → 62,327 | 89,551 → 106,610 | 12,415 → 76,884 | 32,769 → 38,888 | 4,304 → 3,754 |
| level files, MB | 1.42 → 1.89 | 1.57 → 1.64 | 2.29 → 2.42 | 1.45 → 2.11 | 1.02 → 1.21 | 0.70 → 0.85 |
| height moved, 95 % / most | 0.52 / 1.25 m | 0.30 / 0.64 m | 0.34 / 1.08 m | 1.41 / 2.69 m | 0.02 / 0.04 m | 0.10 / 0.14 m |
| slope moved, 95 % / most (points) | 2.0 / 6.0 | 0.8 / 2.8 | 1.5 / 6.7 | 3.4 / 6.2 | 0.1 / 0.2 | 0.5 / 0.7 |
| height off the survey, 95 % / worst | 0.09 / 0.22 m | 0.13 / 0.27 m | 0.11 / 0.39 m | 0.14 / 0.25 m | 0.04 / 0.07 m | 0.14 / 0.22 m |
| most triangles drawn, five spots | 0.56 → 0.83 M | 1.39 → 1.28 M | 0.84 → 0.80 M | 0.31 → 0.58 M | 0.68 → 0.66 M | 0.27 → 0.28 M |

- HWY 35 and Metcalf fit the survey a little less closely than with their own settings (95 %: 2 → 4 cm and 7 → 14 cm). That is the price of one standard.
- Triangles are for a page of 390 × 844 points on a desktop computer. Trees are thinned by distance, so no road draws more than Jamison Creek does on beta. Memory, loading and speed on a real phone are not measured; Old San Marcos, Tuna Canyon and Mount Hamilton hold the most trees.

**Metcalf's start.** The wider hairpin search above moved Metcalf's line by up to 4 m about 21 m from the start. On the laser picture the new line was wrong: for some 60 m it followed the painted line at the inner edge, up to 3.6 m from the middle. Beta's line was right there, but up to 2.9 m off in other places.
- Cause: a single bright painted line scored as the middle of the road.
- Now a pair of painted lines, one to each side, counts for more than one line alone. The wider search is removed. The hairpins stay on the asphalt.
- Test: that piece of the public survey (`tests/road_bend_metcalf.json.gz`); the line stays within 0.4 m of the middle.

**The zero point moved on three levels.** A level's positions count from the corner of its land (`x0`, `y0` in `meta.json`), and the standard gives another width of land. So the zero point moved by 380 and 420 m on Metcalf, 400 and 400 m on HWY 35, and 200 and 200 m on Old San Marcos; not on the other three. The roads did not move on the map.
- `calibration.test.mjs` failed by this (12.19 m, limit 12): the recorded rides were placed by the old zero point, 565 m from the road. `tools/calibration/loss.mjs` now uses the zero point that the recordings name, measures their distance to the road of today, and stops when a ride is not on the road. The same ride is now 5.53 m off, against 5.48 m on beta's road. The limit is unchanged.
- The road playground compared the wrong places on these three; it now puts both versions in the same metres.
- Clips and rides that players saved on the old Old San Marcos (live and beta), HWY 35 or Metcalf (beta) would have played 283 to 566 m from the road. Now a clip keeps the zero point it was made with, and the film is moved by the difference (`movedBy` in `core/clip.js`). Clips from before that do not name one; the generator therefore keeps a level's first zero point in `meta.json` (`first_zero`) once it moves. No rule by road.
- Checked: rides saved with beta's game on these three and Jamison Creek, played in the new one at the same address. The camera is moved by exactly the difference (none on Jamison Creek), and the rider is at the same place on the road.

**Also changed** (first rebuild). HWY 35 got 32,769 trees instead of 180: the thinned points had hidden the woods.

**Found in the review.** On a phone the asphalt and curbs of a level went out where its street, filed under the 500 m square it begins in, had run more than 1,100 m (curbs 350 m) away: the last 26 m of HWY 35, 390 m of Tuna Canyon, 128 m of Old San Marcos, 18 m of Mount Hamilton. `render/roads.js` now goes by the ground a level's streets cover.

**Not measured.** Speed on a real phone, with the new woods or on the four rebuilt levels; drawn on a phone-sized page the woods of HWY 35 are about 600,000 triangles, half of Jamison Creek's. Lane widths are still the generator's (7.4 m).

**Reaction and decision.** George, 2026-12-28, after riding both in the road playground: "Yes this road looks a lot better." HWY 35 and Metcalf are on beta as first rebuilt. All six levels at the standard settings wait for George in the road playground.

**Links.** `tools/play/road.mjs` (private page), `site/v3/play/road.js`, `tests/test_road_survey.py`, `tests_js/game/road_shape.test.mjs`.

**A seventh road: Montevina Road.** 2.58 km, 223 m down, built with the standard settings. George, 2026-12-28, after seeing its playground page: "It looks fine for testing."
- Rebuilt from the same downloads with the generator as it was then: the same level. Only build times and time stamps differ.

**Palms and starts: two general rules.** Seen on Montevina, true or possible on every road; all seven levels are rebuilt with them.
- **Palms only near recorded ones.** Slim trees over 8 m on land mapped as developed became palms, 3 in 10, wherever the road was. Now only within 500 m of a palm somebody recorded on iNaturalist (`PALM_NEAR` in `biome.py`); records with a hidden or rough place do not count. The species report names only the 35 plants seen most, so palms are asked for by themselves: the first look at that report alone said "none on any road", which was wrong for five of the seven.
- Palms before and after: Montevina 646 and 0, Mount Hamilton 422 and 0, Jamison Creek 263 and 0, HWY 35 249 and 29, Old San Marcos 863 and 430, Tuna Canyon 279 and 141, Metcalf 90 and 68. The others are now slim column trees, by the next line of the same rule.
- **No start on a stub.** A run that begins with less than 30 m of another road and then turns by more than 45 degrees begins after the turn (`starts_on_a_stub` in `build_track.py`). Only Montevina had one: 7 m of Sherrys Way, then a turn of about 95 degrees. It is now 2,570 m long, and a rider who tucks and does not steer stays on the road for 22 m, not 10.
- **A fault found on the way:** when a point on the way lay past the end of the run, the first search for the route dropped the last road. On Montevina, side roads were then kept only around the start. It has 15 roads now, not 5.
- The roads and runs of the other six are the same to the byte; only their trees changed.
- Checked on Montevina: the start faces down the road, reset, the cars at the end, and an online run from top to finish that the server's checker confirmed. The online tests ran on it too. One check of theirs counts every message and got one more: a third skater standing in the junction where the run starts. Old San Marcos does the same.
- Best scores are kept by road and run name, so a moved start keeps them, though the run is a little shorter. Nobody has any on Montevina, which is on neither beta nor live. Saved rides stay in place: no zero point moved.
- The Overworld page's .toml button still wrote settings by road, which the generator refuses, and the command it showed for a laser build did not run. The file is now the one `dynamic_spec` writes (`trackSpec` in `tracks/registry.js`), the commands build from that file, and a test compares them with the generator.
- Montevina's last bend is the road itself: on the laser picture Montevina Road makes a hairpin there and goes on down for about 1.4 km. The end point of the run lay in the middle of that hairpin; it is now 35 m earlier, on the straight before it (2,535 m).
