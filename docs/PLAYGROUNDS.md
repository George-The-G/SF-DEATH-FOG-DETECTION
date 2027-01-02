# Playgrounds

A playground is a page that shows one feature of the app by itself, so that George can compare ways of doing it and pick one. It runs the app's own code, so what is picked needs no second build of it.

## When to use one

**Rule (George, 2026-12-28):** before you put a change on beta, run

    node tools/play/playground.mjs for

It names the playgrounds that cover what your branch changed.
- **A big change** (it alters how the feature looks, feels or works): ask George once, "Preview it in the playground, or straight to beta?" and do what he picks.
- **A small change or a fix, or nothing is named:** straight to beta after the review.

## The list

<!-- playgrounds: written by tools/play/playground.mjs list -->
| Playground | For | Good to know |
| --- | --- | --- |
| [Clouds and fog](https://claude.ai/artifact/3b18yJ9Y1xta9PrMyCLNwA) (`clouds`) | How clouds, fog and haze look, near and far |  |
| [San Francisco streets and buildings](https://claude.ai/artifact/PQBB2hKTNpiwbAg1ZdK3u6) (`city`) | Buildings, streets, freeways, trees, poles and wires of the city | Variants that are not in git are on George's PC: build there, with `-- --with roads,boxes`. |
| [Generated roads](https://claude.ai/artifact/7bkpficCNm1ybGjSzK6jj3) (`roads`) | Levels made from any road: the road's shape, the ground, plants, walls and wires beside it |  |
| [Skating physics and slides](https://claude.ai/artifact/VfTeWh4dZZ9CESBRi7zzJt) (`skating`) | How slides, grip, balance and the thumb feel | Shows the live page's skater (slide.js), not beta's realistic one (sim2.js). Keep George's saved attempts: they are in the page's database (collection `attempts`), which a new version leaves alone. |
| [Pushing and tricks](https://claude.ai/artifact/KrBNCdCNdLzwH3oAuPtpHE) (`tricks`) | Pushes, ollies, flips, grabs, manuals and falls | Rides on the live page's physics (slide.js), not on beta's (sim2.js). |
| [Camera and sense of speed](https://claude.ai/artifact/QubaJuDGHDt8mhBsQgvY4k) (`camera`) | The follow camera, blur, wind and shake at speed |  |
| [Skater animations](https://claude.ai/artifact/Frp8ryWSqNHxbMe6ArVHzy) (`animations`) | Poses, movements and walking of the skaters, and the realistic skater (Physics Lab) | Compare: up to four boards or versions side by side, any gear setting from low to high, with beta's code as the old one. Add one in `site/v3/animations/comparisons.js`, try it with `tools/play/compare.mjs` (see Compare boards below). Moves, Clips and Poses show the figure of the other skaters. |
| [Clothes editor](https://claude.ai/artifact/JWRcsyxXvFN2BqY3Zeyre9) (`clothes`) | Build outfits for the skater, and see how his clothes move in wind, at speed and in a storm |  |
| [Skater form check](https://claude.ai/artifact/FuyRVT71yg6qHua1AyA41x) (`form`) | The skater's form: George marks a body part and a stretch of a ride and says what is off | Beta's realistic skater. George's notes are in the page's database; read them with `tools/play/form.mjs`. To ask him which version looks right, `form.mjs ask` (see Ask George about the skater's form below); no build needed. |
| [How he falls](https://claude.ai/artifact/8sMeDmgWmQZRfghfAhqXzu) (`falls`) | Falls: the body with weight, how he tries to save himself, what he learned | Made-up falls on an endless hill, the same one again under the same number. Limp and today's fall stand beside it. |
<!-- /playgrounds -->

The list itself is [`tools/play/playgrounds.json`](../tools/play/playgrounds.json): one entry a playground, with the files it covers and how its page is built. Change it there; `playground.mjs list` checks it and writes this table. Tests, by hand after any change to a playground: `PLAYGROUNDS=1 node --test tests_js/test_playgrounds.mjs`.

## Show George a change

    node tools/play/playground.mjs build <id>

It collects the page in `playground_pages/<id>/` and prints which files to publish at the playground's address. Ask the artifact tools for the list of files of the page that is up (`list_files`), save the answer to a file and pass it as `--live <file>`: then only the files that changed are named, and nothing else has to be sent. Publish at the same address each time, so that George's link and what he saved on the page stay. Pages take 256 files at a time.

`roads` and `camera` need to know what to show, after two dashes: `build roads -- montevina-road "On beta now"=<folder of the older build>`. Without another build the page shows the one road.

## Add a playground

    node tools/play/playground.mjs new <id> --name "Rain" --covers "How rain looks" --paths site/v3/rain.js

That makes `spikes/playgrounds/<id>/`, a page that already works, and its entry in the list. In `page.js`, replace the two made-up variants with yours: a name, a sentence, settings, and `make()`, which calls the app's own code. The panel, the A/B line, the sliders, the views and the camera come along (`site/v3/play/stage.js`). Look at it with `python tools/preview.py --serve --root .` at `/spikes/playgrounds/<id>/index.html` of the address that prints, build it, publish it, then `playground.mjs link <id> <address>`.

A feature that only shows on the whole map or on a level belongs in the app's own panel instead: `play/<name>.js`, added to `GROUNDS` in `play.js`.

## Compare boards, or versions of the skater

For anything about gear or how he rides, don't build a page: the Compare tab of `animations` shows up to four sides next to each other, under the same thumb on the same road. George wants different settings beside each other (a stiff board, a flexy one) and the old one as well, not only old against new.

1. **One setting** needs nothing: the list on the page has every setting of the board page, from low to high of what people use, beside the old one. A setting added to `workshop.js` and `game/open/settings.js` is there by itself.
2. **Find where it shows:** `node tools/play/compare.mjs run deck.wb=17 deck.wb=26,wheels.duro=78 old --ride turns` prints the numbers of each side in seconds, without a browser, and the line to paste. `best` with the same words tries the rides and says where the difference is largest. If nobody would notice it, say so to George instead of asking him to look.
3. **Put it on the list:** paste the line into `site/v3/animations/comparisons.js` with a name, what to look at, and in `ask` the question he should answer; the first entry opens with the page. Take `ask` out when he has answered.
4. **Build and publish** as above. `tools/play/compare.mjs run <id>` shows what George will see, in numbers.

- **Real wheels** on one side: `wheels: 'snakes-69'`, by their id in `game/skater/real_wheels.js`; on the page, "Its wheels" in the panel.
- **Old** is beta's code, taken from its branch by `build` (`--old <commit>` for another). Never write the old way by hand again. It covers physics and body (`player2.js` and all it loads); clothes and how the figure is drawn are this checkout's on every side.
- **A number in the code** on one side alone: `tune: { 'slide_sense.BRACE.on': false }`, for the tables of the files named in `compare.js`.
- **Work that George hasn't approved** and that shares the page: leave it off by default and turn it on with `tune` in its own entry, or it changes every other comparison too.
- After a change to the physics, and for a new setting: `node tools/play/compare.mjs best --all` (a minute on 4 cores) writes which ride shows each setting best.
- "Copy setup" on the page gives George's board and ride as text; `compare.mjs run '<text>'` rides it here.
- Tests: `node --test tests_js/game/compare_page.test.mjs`.

## Look at a road, or watch it skated

- The level tool's View button, or `game.html?track=<level id>&route=<road id>&beta=1&play=world`: the camera is free, nobody skates. Tap the height chart to go to a place.
- `node tools/play/watch.mjs <level id> [--route <road id>] [--from 1200 --to 1600]`: the computer rider skates the road and the ride is saved as a clip, without a browser. A stretch takes seconds, a whole road one or two minutes. It prints the address to watch it at; the road playground lists it as "Watch: ...", and `build roads -- <level id> --ride <file>` puts it on a private page. Use it to show George a road or a new physics instead of asking him to skate it. It keeps what was seen, not the inputs, so a clip stays right when the physics changes; the clip says which physics and which build of the road it was made on. Look at it yourself before George does: slides, corners, and that he gets down the road. The rider is `spikes/rider/`.

## The camera

Every playground moves like the San Francisco map: drag turns, two fingers or the right button slide along the ground, wheel or pinch comes closer, and it glides to a stop. On the map it is the app's own camera; elsewhere `site/v3/play/camera.js`, with the same numbers.

## How the panel works

Made objects (towers, posts, curbs) also follow [BUILD_RULES.md](BUILD_RULES.md).

Every variant has an entry with the same id in the [research journal](journal/README.md); read it before you add one.

- Open: `?beta=1&play=clouds` or `?beta=1&play=world`. `app.js` loads `site/v3/play/play.js` only then, and carries on if it fails, so a playground cannot stop a live or beta page.
- Over a level outside San Francisco: `game.html?track=mt-hamilton&route=mt-hamilton-run&beta=1&play=clouds`. `play/level.js` gives the same panel and techniques the level's scene and clouds, with the real forecast there or days made up to try (sea of fog, fair, broken, clear), and an hour slider.
- The road of a level: `game.html?track=<id>&beta=1&play=world` (`play/road.js`) compares builds of it, with slope and camber along both, the places where they differ most, and a button to ride the one shown.
- `play/play.js` is the shared part: two sides with a line to drag (or tap to flip), views, clock, settings, explanations, frame rate, cost. Its header lists what a playground hands it. It knows nothing about clouds.
- A window at least 1000 pixels wide has panel A on the left, panel B on the right and the shared controls between them; a smaller one has a single panel that folds.
- The line appears when a playground says `both: true`: `show('both', cut)` then draws side A left of `cut` (0 to 1 of the width) and side B right of it in one picture, and is called again while the line is dragged. `clouds/switch.js` does it with two scissored passes, `play/pair.js` (cities) by cutting every object of a side at the line in one pass.
- The techniques live in a registry in the app's own code, for clouds `site/v3/clouds/registry.js`: one entry with `create(ctx)`, its settings, and its phone and strong-computer presets. A technique with drawing code of its own names that file in `load`: it is fetched only where the technique is used, and if it fails the page takes its default instead.
- What a technique is, how it did and what George said about it is written once, in its page in the research journal (`docs/journal/README.md`), under the same id. `node tools/play/journal.mjs` turns those pages into `play/notes.json` for the panels, and `build.mjs` refuses a technique without a page. The app itself never needs them.

## Rolling a technique out
Change `DEFAULT` in the registry (`beta` first, `live` after George's go) and make a normal release. On beta `?clouds=<id>` tries any of them without the panel.

## How fast is it on a real device
Settings > Performance > Run benchmark flies the same way in the same recorded weather with any clouds and city, and saves a file that can be compared: [perf/README.md](perf/README.md).

## The saved weather
A published page can't ask for the forecast, so `playground.mjs build clouds` and `build city` take the weather published now along and stop the clock there (`tools/play/snapshot.mjs`, `tools/play/build.mjs`; the snapshot is kept in `playground_pages/weather` and used again; delete it for newer weather). Variants that are data files can come along without being in git: `build city -- --with a,b`.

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
- **column-next** (on beta from 2026-12-24 until **column-glide** took over on 2026-12-25; that is still on the live page, `clouds/steady.js`): the column march, each frame a part of the pixels at their exact places, the rest carried along. A technique without a `march` of its own draws the column march its own way; `even: true` keeps the samples free of a random start.
- **column-haze**, **column-glide**, **column-even**: column with only the weather haze; that plus smooth motion; column-next with fewer visible layers (settings `starts` and `under`). Clouds that run on a page or that George has judged are not changed any more: a later change gets an entry and a journal page of its own.
- **column-bright** (on beta since 2026-12-30): column-glide, brighter and with soft patches when seen from below by day (settings `bright`, `belly`, `under`, `close`).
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
- On the private page the app starts in the first; start in one that others can stand beside (same ground).

## Animations: things to know
- Studio page: `site/v3/animations.html` (standalone, needs no live weather or city data). It loads the real `rig.js`, `frames.js`, `moves.js`, `walk.js`, `human.js`, `ragdoll.js`, `entities.js`, and `tricks.js` in a bright grid studio with drag-orbit camera, rear-chase/side/front/foot/top presets, playback speed and frame step.
- Side-by-side A/B compares `classic` (`createRig(false)`, 27 poses) and `frames` (`createRig(true)`, 84 poses + 21 tracks + 8-frame walk) driven by the same `body.s`.
- Overlays include 17-joint skeleton, live `human.js` `strain()` limit violations, CoM plumb line over the board, foot angles, onion-skin ghost trail, slope/step test, notes from the footage study, expected-move gap checklist, and journal notes (`site/v3/play/notes.json` under `animation`).
- Variants live in `docs/journal/animation/<id>.md` and compile via `node tools/play/journal.mjs`.

## Ask George about the skater's form
Use this whenever you need his word on how the skater looks: a before and after, or two to four options to pick from. No page has to be built. For gear, or how he rides, use Compare above.

1. **Make the question**, in seconds:

       node tools/play/form.mjs ask playground_pages/ask-shoulders --ask "Which shoulders look right in a carve?" --parts shoulders --by "<title of your thread>" --take "Before=beta" --take "Squarer=."

   A take is a name and whose code rides: `beta`, a branch, a commit, or `.` for your checkout; behind it, if needed, ` + file.patch` and a number of the code as `tune` above names it. All ride the same ride under the same thumb. A version in between is another take, such as `"Halfway=. @ pose.STYLE.square=0.5"`, for a number your checkout has; many of them don't show on this skater, because his simulated body decides them. Rides: carves, fast, low, slides, tuck, grab (`--ride`). A ride can hold buttons that a thumb alone can't press (`buttons` in `ride.js`), as `grab` does. It takes the five seconds in which they differ most, or `--from` and `--to`.
2. **Read what it prints**: the range of each number and how much it jumps in one tick, for each version. If they look the same, don't ask him. Say in the question what to look at.
3. **Send it**: one `db_write_files` call with the list it prints, to the form check page. The page opens on the newest open question.
4. **Ask in your thread** with a decision card whose options have the same names as the takes, and link the page. The card is what wakes you; a pick on the page wakes nobody. Before you go on, read `asks/<id>` (`pick`, `say`) and the notes: he may have posed one of your versions by hand, then the note has `take` with its name.
5. **When he has answered** on the card only, write `{ state: "picked", pick: "<name>" }` into `asks/<id>`, so that the page doesn't ask again.

- To answer a note of his, add `--note <id> --notes <file> --films <file>`: his ride, his moment, his parts. Then write `reply` into the note.
- `--show` is a finished before and after, with nothing to pick. The page opens on it by itself once; don't open it there yourself before he has.

## Form check: George's notes on the skater
- Page: `spikes/playgrounds/form/`. He watches a set ride (or rides one himself), stops it, taps a body part, drags his joints to where they should be (or says what is off under Words), and marks a stretch of the timeline. A yellow bar on the timeline is a note, and that part of the body lights up as the ride passes it.
- The rides are the game's own skater under a made-up thumb, the same every time. A note keeps what the thumb did and how he was drawn, joint by joint, so a page built from a changed skater shows "When marked", "Now" or both.
- Read the notes: `db_list` with `as_file` for `notes` and for `films` of the page, then `node tools/play/form.mjs <notes> <films>`. It rides each one again with the skater of your checkout and prints the angles then and now. With a pose made by hand it prints was, should be and now for every part at that moment (`want` in the note), and how far each joint has to go. A `*` is what he moved himself; the rest only went along, so don't chase it.
- **Slices of his own rides** (`slice.js`): on beta he saves a ride, opens it under Clips and taps "Cut a slice"; "Open a slice" on the page shows it with what the game read, his hands, balance, wind-up, muscles and wheels at every moment. The line on the timeline is the share of his balance limit in use (dashed: past saving), blue below it a hand on the road. Which move was asked is a guess; he confirms or corrects it, and that (or a note) keeps the slice in the page's database: `slices` (what he meant) and `sliceparts` (the file). Opening one saves nothing. They hold where he rode: private, never into the repository.
- Read slices: `db_list` with `as_file` for `slices` and `sliceparts`, then `node tools/play/form.mjs slice <slices> <sliceparts> [<id>] [--at <s>]`; a file from the game works too. A note on a slice has its id in `ride.slice` and is not ridden again, so "now" is what was marked.
- After a change: show him before and after with `form.mjs ask --note` (above). Once the change is on beta, build the page from the side branch and publish it at the same address (his notes stay), and write `reply` and `state: "changed"` into the note; he can answer there with "Looks right now" or "Still off".
- Turned and tilted are against the road, never against the board. When the shoulder line is nearly upright, "turned" says little; go by `frontLower`.
