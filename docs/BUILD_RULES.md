# Build rules for made objects

**Rule (George, 2026-12-28): every new object of a level fits the procedural build rules, so that it can be used again on any road. Lines start and end at realistic points of a tower.**

An object is a tower, a pole, a post, a sign: anything the generator makes rather than measures as ground or road. It is described once, as data; the same description is drawn and checked.

| Rule | Checked by |
| --- | --- |
| It stands on the ground. | `faults` in `site/v3/game/world/build.js` |
| No tower or pole stands on a street. | `check_build.mjs` |
| It stands inside the level's ground, and its measured foot is within 12 m of the game's ground. | `check_build.mjs` |
| Every part touches another part that leads to the ground. Nothing floats. | `faults` |
| Every place that holds something is on a part. | `faults` |
| A wire, chain or rail names two holds, of two different objects. It has no coordinates of its own. | `linkFaults` |
| A strip along the road (curb, rail, wall) rests on the ground, without holes. | `stripFaults` |
| No wire comes within 4 m of the ground. | `tools/tracks/check_build.mjs` |

`node tools/tracks/check_build.mjs <level folder>` lists all faults of a finished level and ends with exit code 1 if there are any. The steps that write objects (`towers.py`, `edge.py`) run it themselves, so a level with a loose wire is not built.

## Adding an object

1. **Decide where it stands** in a Python step in `tools/tracks/`, from measurements, with the same rules for every road. Write numbers (place, way, size, design), not shapes.
2. **Describe it** in `site/v3/game/world/<name>.js` as a function of those numbers: `{ parts: [{ a, b, w, w2, c }], holds: { name: [x, y, z] } }`. Shape and holds come from the same few sizes, so that they always fit. Examples: `tower` in `power.js`, `post` in `edge.js`.
3. **Draw it** with `partsMesh` (`site/v3/game/render/parts.js`). No shape is made in the render file.
4. **Check it**: add its kind to `checkBuild`, and to `tests_js/game/build.test.mjs` in its smallest and largest size, on level ground and on a slope.
5. **Show it** in the playground ([PLAYGROUNDS.md](PLAYGROUNDS.md)) and write a journal entry.

Measurements are never complete. When the laser shows only some parts, choose the design that explains them best for the whole line or group, then build that design completely (`tools/tracks/frames.py` does this for power lines). Don't build a shape round loose measurements.
