# Playgrounds

A playground is the real app with a panel on top, to compare ways of doing one thing, choose together, and then roll the choice out by changing one word. It is not a second system: the techniques in it are the ones beta and the live page run.

**Rule (George, 2026-12-24): whenever an agent changes fog, clouds or world geometry, it uses the playground.** Add the change as an entry or a setting that is off, show George the comparison, and make it the default only after he has picked.

Made objects (towers, posts, curbs) also follow [BUILD_RULES.md](BUILD_RULES.md).

Every variant has an entry with the same id in the [research journal](journal/README.md); read it before you add one.

- Open: `?beta=1&play=clouds` or `?beta=1&play=world`. `app.js` loads `site/v3/play/play.js` only then, and carries on if it fails, so a playground cannot stop a live or beta page.
- Over a level outside San Francisco: `game.html?track=mt-hamilton&route=mt-hamilton-run&beta=1&play=clouds`. `play/level.js` gives the same panel and techniques the level's scene and clouds, with the real forecast there or days made up to try (sea of fog, fair, broken, clear), and an hour slider.
- The road of a level: `game.html?track=<id>&beta=1&play=world` (`play/road.js`) compares builds of it, with slope and camber along both, the places where they differ most, and a button to ride the one shown. Private page: `node tools/play/road.mjs <out dir> <level id> "On beta now"=<folder of the older build>`.
- `play/play.js` is the shared part: two sides with a line to drag (or tap to flip), views, clock, settings, explanations, frame rate, cost. Its header lists what a playground hands it. It knows nothing about clouds.
- A window at least 1000 pixels wide has panel A on the left, panel B on the right and the shared controls between them; a smaller one has a single panel that folds.
- The line appears when a playground says `both: true`: `show('both', cut)` then draws side A left of `cut` (0 to 1 of the width) and side B right of it in one picture, and is called again while the line is dragged. `clouds/switch.js` does it with two scissored passes, `play/pair.js` (cities) by cutting every object of a side at the line in one pass.
- `play/<name>.js` is one playground. Add it to `GROUNDS` in `play.js`.
- The techniques live in a registry in the app's own code, for clouds `site/v3/clouds/registry.js`: one entry with `create(ctx)`, its settings, and its phone and strong-computer presets. A technique with drawing code of its own names that file in `load`: it is fetched only where the technique is used, and if it fails the page takes its default instead.
- What a technique is, how it did and what George said about it is written once, in its page in the research journal (`docs/journal/README.md`), under the same id. `node tools/play/journal.mjs` turns those pages into `play/notes.json` for the panels, and `build.mjs` refuses a technique without a page. The app itself never needs them.

## Rolling a technique out
Change `DEFAULT` in the registry (`beta` first, `live` after George's go) and make a normal release. On beta `?clouds=<id>` tries any of them without the panel.

## How fast is it on a real device
Settings > Performance > Run benchmark flies the same way in the same recorded weather with any clouds and city, and saves a file that can be compared: [perf/README.md](perf/README.md).

## A private page, without a release
    node tools/play/snapshot.mjs <dir>        # saves the weather published now
    node tools/play/build.mjs clouds <out dir> --weather <dir> --at 27 --hours 21-43
Publish the folder as a private page. The app's files are copied unchanged; `index.html` gets a few lines that open the playground and stop the clock at the saved weather. Variants that are data files (`--with a,b`) can come along without being in git.

## A level to ride, without a release
    node tools/play/ride.mjs <out dir> <level id>
A private page with one level as beta would have it, for trying how riding feels, with a button for the camera before and one that copies the camera sliders as a line of text, to send in as new defaults (`site/v3/game/render/feel.js`: the follow cam at speed, the blur over the picture and their sliders; `render/bend.js`: how sharp the bend ahead is, for Look ahead; beta switch `fastcam`).

## Clouds: things to know
- `clouds/switch.js` holds two cloud controllers behind the one the app has. A side made later is told everything the app said before.
- "clouds n/s" beside the frame rate is how often the clouds were drawn anew. The column march draws only after they have moved about a pixel, roughly 10 to 15 times a second: that is what looked choppy. Film and the ones with smooth motion draw on every frame.
- Near the street the app draws a haze that ends the view and hides the clouds, unless there is fog on the ground. The setting "Near the street" of each side replaces it with clear air (`clear`) or with a haze that follows humidity and rain (`weather`); a technique that brings `near` has that everywhere (`docs/journal/fog/column-next.md`).

### The techniques (results: `docs/journal/fog.md`)
- **classic** (live until 2026-12-25) and **column** (on beta until 2026-12-24): `docs/fog/one-sky.md`.
- **film** (`clouds/film.js`): the measured field with bulges up and down, frayed edges, a short march toward the sun from every sample, and a history that follows the camera and the wind. A technique of its own is `{ march, fun, uniforms, set, create }`, given to `createFogVol` as `tech`.
- **column-next** (on beta from 2026-12-24 until **column-glide** took over, there and on the live page, on 2026-12-25, `clouds/steady.js`): the column march, each frame a part of the pixels at their exact places, the rest carried along. A technique without a `march` of its own draws the column march its own way; `even: true` keeps the samples free of a random start.
- **column-haze**, **column-glide**, **column-even**: column with only the weather haze; that plus smooth motion; column-next with fewer visible layers (settings `starts` and `under`). Clouds that run on a page or that George has judged are not changed any more: a later change gets an entry and a journal page of its own.
- Software-rendered cost of one picture at 900 x 560, looking up from the street: film 0.78 s, column 0.75 s still and 0.14 s moving, classic 0.86 s still and 0.07 s moving. Film pays its price on every frame. These only compare the techniques with each other; real devices are not measured.
- Gaps over the city: the column march starts its rays too low where the cloud is thin, so **column** shows clear holes where the data has thin cloud. The setting `close` puts that right (on in **column-next**); film and classic never had it (checked 2026-12-24, 15:00 forecast, from above).

## City: things to know
- Panel: `play/world.js`. Ways of building the city: `site/v3/city/cities.js` (`DEFAULT = { live, beta }`). A variant is a set of data files, `site/v3/lasercity/try/<id>.json` with its files beside it, not in git; the app draws it with the code it always uses.
- An experiment on some neighborhoods becomes a variant with `python spikes/pointcloud/beta.py <id>`; what it did not change it shares with the laser city. Write `docs/journal/city/<id>.md` with it: the panel takes its texts from there.
- Real street widths: `python tools/game/curbs.py` once, then `node spikes/pointcloud/widths.mjs widths [x0,z0,x1,z1]` (2.5 minutes for the whole city) makes the variant. The verdicts of the laser on what hangs over a street are kept in `overroad.json`; for a new city file they are read again from the public survey (about 6 minutes; needs `pip install laspy lazrs`). It brings poles and trees of its own (`POLES`, `STAND`), which `--adopt` does not take over: run `poles/pack.mjs` and `trees_stand.mjs` after adopting. `node spikes/pointcloud/variant.mjs --ship widths` puts it in git for beta (`city/sets.js`).
- `node spikes/pointcloud/variant.mjs --adopt <id>` makes a variant the laser city itself. It refuses one that did not refit every square: blocked streets and false buildings are rare, and show only citywide.
- Variants on the same ground are swapped while the app runs, with their buildings, freeways, trees and wires; on a computer two of them stand side by side with a line to drag (`play/pair.js`). For others, and for today's city, the app starts again at the same place and hour, and only one shows at a time. Side by side costs about 85 MB more memory (360 instead of 276 MB of JavaScript memory in Edge on George's PC, 2026-12-24).
- What you bump into, and the cars and crossings, stay those of the city the app started with.
- Dots under "Show where it misses" are the 400 places with the most volume off from the laser points. The score counts roof area within half a meter.
- Private page: `node tools/play/build.mjs world <out dir> --weather <dir> --at 27 --hours 26-28 --with roads,boxes`. The app starts in the first; start in one that others can stand beside (same ground).

## Animations: things to know
- Studio page: `site/v3/animations.html` (standalone, needs no live weather or city data). It loads the real `rig.js`, `frames.js`, `moves.js`, `walk.js`, `human.js`, `ragdoll.js`, `entities.js`, and `tricks.js` in a bright grid studio with drag-orbit camera, rear-chase/side/front/foot/top presets, playback speed and frame step.
- Side-by-side A/B compares `classic` (`createRig(false)`, 27 poses) and `frames` (`createRig(true)`, 84 poses + 21 tracks + 8-frame walk) driven by the same `body.s`.
- Overlays include 17-joint skeleton, live `human.js` `strain()` limit violations, CoM plumb line over the board, foot angles, onion-skin ghost trail, slope/step test, notes from the footage study, expected-move gap checklist, and journal notes (`site/v3/play/notes.json` under `animation`).
- Variants live in `docs/journal/animation/<id>.md` and compile via `node tools/play/journal.mjs`.
