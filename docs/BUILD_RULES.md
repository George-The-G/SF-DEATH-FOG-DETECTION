# Build rules for made objects

**Rule (George, 2026-12-28): every new object of a level fits the procedural build rules, so that it can be used again on any road. Lines start and end at realistic points of a tower.**

An object is a tower, a pole, a post, a sign: anything the generator makes rather than measures as ground or road. It is described once, as data; the same description is drawn and checked.

| Rule | Checked by |
| --- | --- |
| Each of its feet ends in the ground, 0.3 m (`ROOT`) below the lowest ground there. One foot on the ground is not enough. | `faults` in `site/v3/game/world/build.js` |
| A house or wall reaches the ground under its whole outline, so that nobody can look under it. | `reachFaults` (houses), `check_build.mjs` (walls) |
| A house stands on at most 12 m of wall below its measured foot. More means that its place or its foot is wrong. | `check_build.mjs` |
| No tower is over 75 m tall. A tower stands where the slope of the wires jumps, and nowhere else: a wire lost over a canyon or behind trees goes on in one span (`join` in `towers.py`). | `check_build.mjs` |
| No tower or pole stands on a street. A steel tower close to one stands on narrower feet (`off_streets` in `frames.py`): the laser shows its middle, never how wide it stands. | `check_build.mjs` |
| It stands inside the level's ground, and its measured foot is within 12 m of the game's ground. | `check_build.mjs` |
| Every part touches another part that leads to the ground. Nothing floats. | `faults` |
| Every place that holds something is on a part. | `faults` |
| A wire, chain or rail names two holds, of two different objects. It has no coordinates of its own. | `linkFaults` |
| A strip along the road (curb, rail, wall) rests on the ground, without holes. | `stripFaults` |
| No wire comes within 4 m of the ground. | `tools/tracks/check_build.mjs` |

`node tools/tracks/check_build.mjs <level folder>` lists all faults of a finished level and ends with exit code 1 if there are any. The steps that write objects (`towers.py`, `edge.py`) run it themselves, so a level with a loose wire is not built.

## The ground is the ground that is drawn

**Rule (George, 2026-12-29): things that are planted on the ground are connected to the ground.**

A level draws its ground twice: finely around the camera, and as large triangles far away, which can lie some metres lower. Beside the road it also lies lower than the road's shoulder. So "the ground" for everything that stands is the lowest of what is drawn at a place:

- In the game: `world.foot(x, z)`, set by `render/city.js` once the ground is there. A foot goes to `world.foot` minus `ROOT`; a wide thing takes `lowest(outline, world.foot)`.
- In the check: `check_build.mjs` builds the far ground for every picture quality and tests against each, every 0.5 m along an outline.
- `world.surface` is what a wheel rolls on. It is right for the height something stands at, never for how deep its foot goes.
- What lies flat on the ground (gravel) or grows on it (plants) moves with the drawn ground instead: `standing` and `SEAT` in `render/farground.js`.

| Thing | How it reaches the ground |
| --- | --- |
| Houses | `rootsOf` in `site/v3/city/laser_parts.js`: every wall goes down, so no underside is ever seen |
| Towers, tall poles, wooden poles | their legs end at `world.foot` |
| San Francisco's poles and wires | `tools/game/wires.mjs` builds them and checks the whole city with the same rules (`--check`) |
| Marker posts, curbs | `postFoot` and `curbBack` in `world/edge.js` |
| Rubble walls, barriers, parapets | `dips` in `render/barriers.js` |
| Fences, gates | posts end at `world.foot`; every board and the netting go into the ground (`world/fence.js`) |
| Bales and water walls of a skate event | each lies on the road's side at its two ends; on the road, its shoulder or a bridge its underside ends there, beyond them it goes down to the lowest ground drawn (`restsOn` in `world/course.js`) |
| Steel rails, the road's own side | `render/roads.js` (made from the road, so there is no file to check) |

## One generator: what is made for one place reaches every place

**Rule (George, 2026-12-29): each improvement made for one place continues to improve the level generator, so that every new location gets better.**

- `STEPS` in `tools/tracks/features.py` is the one list of what a build puts beside a road. Every build runs all of it. A new object is a line there, with where it comes from and what a place gets that lacks this source.
- San Francisco has files of its own (`CITY` in the same file). Each names the step that makes the same on other roads, or says `open:` and what is still to be done. A special rule for one kind of place (`only:`) needs George's yes.
- `tests/test_features.py` fails when the game reads a file that is in neither list, and when the generator names a single road.
- City records (DataSF and the like) are one source of a step, never the only one: say what the open map, street photos or the laser survey give where there is no such record.
- Example: speed humps. San Francisco reads the city's list (`tools/game/humps.py`); every other road gets those the laser survey shows and those the open map has (`tools/tracks/road_humps.py`). Shape, ride and paint are one piece of code (`game/world/humps.js`). What changes the ride goes in the level's worldId and to the online server (`server/cloud/files.mjs`).
- Example: stop signs and traffic lights. San Francisco reads the city's lists (`tools/game/signs.py`), every other road the open map and street photos (`tools/tracks/road_signs.py`); one piece of code stands and draws them (`game/world/signs.js`). Where neither source has a stop sign, none is made up.
- Example: street lamps. San Francisco's stand by rule along its streets, every other road has those the open map and street photos know (`tools/tracks/lamps.py`); one piece of code describes and draws them (`game/world/lamps.js`). In photos the light is recognized, not the post, so the post goes to the kerb, or the lamp hangs on the wooden pole that stands there.
- After each build `source/report.json` says for every step what came from measurements, what was placed by rule, and what is missing and why. The level tool shows it under "Beside the road".

## Adding an object

0. **Put it in the list**, `STEPS` in `tools/tracks/features.py`.

1. **Decide where it stands** in a Python step in `tools/tracks/`, from measurements, with the same rules for every road. Write numbers (place, way, size, design), not shapes.
2. **Describe it** in `site/v3/game/world/<name>.js` as a function of those numbers: `{ parts: [{ a, b, w, w2, c }], holds: { name: [x, y, z] }, feet: [[x, y, z]] }`. Shape and holds come from the same few sizes, so that they always fit. Examples: `tower` in `power.js`, `post` in `edge.js`.
3. **Draw it** with `partsMesh` (`site/v3/game/render/parts.js`). No shape is made in the render file.
4. **Check it**: add its kind to `checkBuild`, and to `tests_js/game/build.test.mjs` in its smallest and largest size, on level ground and on a slope.
5. **Show it** in the playground ([PLAYGROUNDS.md](PLAYGROUNDS.md)) and write a journal entry.

Measurements are never complete. When the laser shows only some parts, choose the design that explains them best for the whole line or group, then build that design completely (`tools/tracks/frames.py` does this for power lines). Don't build a shape round loose measurements.
