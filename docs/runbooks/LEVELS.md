# Levels From Real Roads

Purpose: How to build roads into levels on George's computer, manage each one (its checkpoints and sources), and put them on beta. For people and agents.
Status: current
Last verified: 2027-01-02

**George's rules (2026-12-28).** One generator makes every level: no hand edits and nothing written for one road. A new kind of object must work on any road, and wires start and end where they could really be fixed. Nothing should pop in or float. Get as much of the real place as we lawfully can; Google's maps and Street View are not used, because their terms forbid taking such things from them. A video is used only as an original file with the filmer's agreement, never downloaded from YouTube. If a road needs more sources, tell George which.

**Names (George, 2026-12-31).** A level and its roads go by a nickname, as riders say it (Cowtown, Ham, SMR, Tuna, Jaws, Metcalf, Skyline), and its top and bottom are "Top" and "Bottom": the game should not advertise where a spot is. A new level comes out of the build with the road's real name, so give it a nickname before it goes to beta. The level's page in the tool says which names are still real ones, and `tools/release.py beta` and `tests/test_level_tool.py` refuse them (`name_faults` in `tools/tracks/levels.py`: "Road", "Hwy" and the like, highway numbers, the level's own street names). They cannot know every place name, so look for those yourself. The map with road names ("Map") opens by default in the tool and on the page for asking, and nowhere else: players never see it. There a search also marks what it found, with its name.

Players cannot build roads themselves. They can ask for them ("Roads that others ask for" below); George builds them in batches (his decision, 2026-12-26).

## Build

In the folder of the checkout, with the Python that has the map packages (the `.venv` of the main checkout):

```bash
C:/Users/George/source/repos/SF-DEATH-FOG-DETECTION/.venv/Scripts/python.exe tools/preview.py --serve --port 8147
```

Open http://localhost:8147/overworld.html?beta=1. Only on this computer it has two tabs. **Ask** is the page that everybody has (`request.html`): there is no second way to mark a road (George, 2027-01-02). **Manage** has the levels there are and builds what was asked for.

1. **Ask:** mark the roads, then "Build it in Manage". Only this computer shows that button. A list from somebody else goes in under **Manage**, "Build an ask": paste the messages or open the files.
2. **Build an ask:** choose for each road what it becomes (the table below), give each new level a nickname, then **Build**. One press puts them on the list and starts.
3. **The bar over the list** (`site/v3/overworld_builds.js`) says what becomes of it, on every page of the tool and after a reload: the step, the minutes so far and how long builds here take, then how it ended. The page may be closed; the window with the server must stay open. A build that was cut off waits for "Build now".
4. **A failure** says why and what to do, with a button for it: try again, build from maps without the laser scan, change the road in Ask, or copy it for Claude. The sentences are in `tools/tracks/failures.py`; a new kind of failure gets one there.
5. **Ready:** look at it, ride it, then "Ready for beta" (below).
6. **Online play** is a switch in a level's page under **Manage**. It is on for a new level; switch it off there for a road that is to be ridden alone. What is on beta can be played online there, without a separate yes (George, 2026-12-29).

The bar also says when this copy of the tool is older than beta's branch, or was changed since it was started (`tools/tracks/newest.py`). It only looks, every half hour. To update: bring the checkout to `origin/claude/project-thread-3tee9c` while nothing is built, then start the server again.

A build ends with a check that everything stands in the ground, on every side ([BUILD_RULES.md](../BUILD_RULES.md)). Curbs come from street photos: they need `pip install mapbox-vector-tile` and a `MAPILLARY_TOKEN`; without them a road gets marker posts and turnouts but no curbs, and the build says so.

A road is refused when it is no descent (it climbs more than 4 m above its start, or ends more than 4 m above its lowest point) or when USGS has no aerial photo of it, which leaves out everything beyond the United States.

## Roads that others ask for

**The page to give away** is `request.html` (on beta: https://deathfog-beta.dgcnpbvrvf.workers.dev/v3/request.html). Anybody marks the top and the bottom of a road on the map, taps the road for checkpoints, adds more roads, and sends the list back: a link that holds the whole list after its `#`, or a file. There is no server, account or storage; a list that is not sent yet is kept in the visitor's own browser. It opens on beta and on one's own computer only: for the live page, George's yes, then the check of the host in `request.html` and at `ASK` in `overworld.js` goes.

**The map there is 3D** (`overworld_relief.js`, `overworld_heights.js`): the air photos of USGS from a slant over the open [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), for any place, with roads and names on them. From far away one looks straight down, and the map tips over between zoom 7 and 10.5. Drag moves it, the right button or two fingers turn and tilt it. "Map" and "Satellite" are the flat ones; a device without WebGL and a connection that saves data begin with "Map". Players never see it: it names the roads.

**Its roads and names** (`overworld_roads.js`, also under "Map" in the level editor) are drawn in the browser from OpenStreetMap data, so they are sharp at every size. The tiles come from [OpenFreeMap](https://openfreemap.org): no key, no account, no limit for pages that people look at (no bulk downloads); "© OpenMapTiles" and OpenStreetMap have to stay in the credit line. `overworld_roads_read.js` reads a tile, `overworld_roads_names.js` chooses where names go: on the road where it is straight enough, else beside it with a line to it, the longest and most winding roads first. In 3D the roads are pictures on the ground (`raster()`), on the flat map a sheet that moves along (`drawFlat()`), over contour lines made from the heights (`contoursOf()`, `CONTOURS` has the steps in feet). If OpenFreeMap can't be reached, the older picture shows, taken out of the USGS topographic map, until it can. Never load this file for players: it names the roads. Test: `tests_js/overworld_roads.test.mjs`.

**Several roads at once.** After the first, "Add more roads": two taps a road, top and bottom, until "Done". One marked from the bottom up is turned around by itself, once. Roads within 500 m of each other, directly or through others between them, belong together (`together()`), up to 21 roads and 25 km. The page says so, and "Build an ask" suggests one level for them (`judgeAll()`). Beside a road that a level has already, it suggests that level.

The open road shows its heights over its length, with the same picture as in Manage (`heightsPicture()` in `overworld_level.js`); a click in it picks that place on the road.

**Street View** is a plain link that opens Google Maps at the spot ([Maps URLs](https://developers.google.com/maps/documentation/urls/get-started), no key). Nothing of it is shown, loaded or kept here, and the page says so. Keep it that way: never embed it or read anything from it.

**Build an ask** under Manage: paste the messages as they are, many at once, or open the files. Each road is compared with every road of every level as built, and with the other requests, within 30 m. Orange on the map is what is there already. The suggestion can be changed for each. By hand a road can also share a level with any other request or level up to 5 km away, and "Put them all in one level" does that for all new ones at once:

| What it is | Suggested |
|---|---|
| New, or only next to a level, with no other request close by | Build it as a new level |
| The same road | Only add its checkpoints; without any, leave it out |
| A piece of a road | Its top, bottom and checkpoints become checkpoints there, no build |
| A road, but longer | Make that road longer; today's run stays. Once per road and build: for the next request, another road in that level |
| Shares a stretch | Another road in that level, so that the stretch is not there twice |
| Shares a stretch with another request, or is close to one (parallel streets) | Both in one level; if that one goes into a level that is there, another road in that level |
| The other way round, in San Francisco, or outside the United States | Leave it out |

The one button adds checkpoints at once and builds the rest. Checkpoints that were asked for go on the road after its build, in place of those the build chooses by itself. One that does not fit is named in the list and never fails a build.

Of several roads in one level only the first is checked for being a descent, so look at the drop of each.

Files: `site/v3/overworld_ask.js` (the page), `overworld_inbox.js` (building them), `overworld_asked.js` (what is sent, and how alike two roads are), `put_spots()` in `tools/tracks/level_api.py`. Strangers write these lists: `read()` and `asked_for()` let through plain numbers and short plain text only. Tests: `tests_js/game/asked.test.mjs`, `tests/test_level_tool.py`.

## Manage a level

**Manage** on the card of a level opens everything about it, with the level itself in 3D beside the list (`overworld.html?manage=<id>` opens it straight away). The bar at the foot of the list always says whether all is saved, a name waits for Save, or a road needs a build. Names, checkpoints, sources and another top or bottom on a street that is built are kept at once; only a road where the level has no street needs a build. "Flat map" shows what lies around the level.

- **Checkpoints.** A new level gets up to three by itself at the end of its first build, at places where cars can really park (`tools/tracks/stops.py`); move, rename or delete them, and a later build leaves them as they are. "Add a checkpoint", then tap the road on the map or in the picture of its heights. Drag it later. At a checkpoint one can drop in, end a ride, or take a parked car up to any checkpoint above. The top and the bottom of the road are checkpoints too, so give them names. Each one with every one below it is a run with best scores of its own. Up to six fit between the top and the bottom. A pair shorter than 300 m, or one that climbs, is left out, and the page says so. On the street these show their parked cars and no marker (`found = true` in level.toml); one that you add, move or rename gets a ring and a column of light.
- **A longer or shorter road.** Drag the top or the bottom of the road, also onto a side road. Where the level has a street, it is moved at once: nothing is built, every run keeps its id and its best scores, and a checkpoint that the road no longer passes goes. "Undo last change" takes back up to 30 changes while the tool runs. A later build makes the road as it then is. The ground beside a side road is coarser than beside the road that was built; the page says so. Where no street is built it turns orange and is another road: "Point to pass" makes it take a certain way. "Build this road" builds it, and the bar over the list shows how that goes. "Keep today's run" turns the old top and bottom into checkpoints, and its best scores stay.
- **New build.** What the generator has learned since this level was built (`BETTER` in `tools/tracks/features.py`), or that a new build would change nothing. Nothing is ever built by itself.
- **San Francisco** has Manage too: the top, the bottom and the checkpoints of its roads. All of its streets are built, so nothing there needs a build. After a change commit `source/level.toml`, `runs.js` and `ends.js` in `site/v3/game/data/`.
- **View** opens the road in the world geometry playground, with a free camera; **Skate** rides it.
- **More roads.** The map shows every paved public road around the level: solid white is built already as a side road, faint is not. "Add a route", tap its top and its bottom, then "Build this road". Each road has checkpoints of its own. Traffic, other skaters and so the events are on the longest road only.
- **Beside the road.** What the last build made of each step of the generator: from measurements, by rule, or missing and why. A step that is newer than the build asks for a new build; that is how an older level gets what was added since.
- **Your sources.** "Open the folder" shows `data/raw/levels/<id>/` on this computer. Put original videos, photos and recorded rides there, then "Add". Say who made each and whether they agree: without their yes it is not used. Mark the pieces of a video to use, and draw a box over titles. The generator does not read these yet.

## The folder of a level

`site/v3/game/tracks/<id>/` holds the whole level, in git:

| File | What it is |
|---|---|
| `*.bin`, `*.json`, `*.jpg` | The built level, what players download, about 2 MB |
| `source/level.toml` | Where the road is, its checkpoints (`[[checkpoint]]`) named runs (`[[run]]`), which checkpoint is the bottom for most who ride it (`ends_at` of a `[[route]]`: the map then offers the run from the top to there first), and where it is dirt or bad pavement (`[[surface]]`). Nothing else can be set, so that one generator makes every level |
| `source/report.json` | What the last build got from each step of the generator, and what is missing |
| `source/sources.json` | Everything that went in: links, licences, dates, and how to fetch it again. It is public |

Laser scans, photos, videos and recordings are too large or too private for a public repository. They stay in `data/raw/`, which git ignores.

## Review built levels

Run this first; do by hand only what it flags.

```bash
node tools/tracks/review_levels.mjs            # the levels that differ from beta's branch
node tools/tracks/review_levels.mjs --all      # every level
```

One line a level: `PASS`, `LOOK` (a change that may well be meant: check that it is) or `FAIL` (a fault), with the places. It takes about 7 seconds a level and needs Node and git, no browser and no internet. `--base <git ref or folder>` changes what is compared with (`none`: nothing), `--tree <git ref or folder>` what is reviewed. `--map` also compares every power tower with the open map (internet, under a minute a level); use it after a build that changed power lines.

It checks: the build rules ([BUILD_RULES.md](../BUILD_RULES.md)), that the online server loads the level, parked cars off road and sidewalk, help back onto the road below a checkpoint, lamps and poles off the asphalt, curbs off other streets, rows of road paint, the road's ground and walls against the old level, things that got lost, a changed world id, and new or removed runs. It does **not** look at pictures, ride a run online, or compare with the real place (street photos).

A new kind of fault found by hand gets a check in this script, so the next review finds it by itself.

## Put it on beta

**"Ready for beta"**, on the bar after a build and in the level's page, puts a level in line (`tools/tracks/to_beta.py`). First it says what would go, and where: the folder of the level, its entry in the list, the names in it, files of a kind that no level on beta has, and all that the list of sources says about his own, to the public repository. Videos, photos, recordings and laser scans never go. "Send it for review" then pushes a branch `level/<id>` and opens a pull request "Ready for review: level ..." into `claude/project-thread-3tee9c`, with the git and `gh` sign-in of this computer, and changes nothing in the checkout. It refuses real road names, a name from the private list (`data/raw/private_names.txt` in the main checkout, one a line, never in git; without that list nothing is sent), a level that beta has already, and one that somebody changed on beta meanwhile. Nobody is told by it, so the page asks George to say it in the project chat. Look for open pull requests from `level/*`, review each as above, and merge. Merging puts it on beta. The bar shows how each one stands.

By hand: a ready level is the folder `site/v3/game/tracks/<id>/` and its entry in `site/v3/game/tracks/catalog.json`. Commit both and release as in [RELEASE.md](RELEASE.md). Every level in the list must have its folder on beta, so delete a level you do not want first (**Manage**, then **Delete the level**).

A switch of "Online play" alone changes `meta.json`, `catalog.json` and `source/level.toml`. Release those.

## How it works

- `tools/tracks/batch.py` runs the list, one road at a time, each with `tools/tracks/build_all.py`. What a build printed is in `data/raw/tracks/<id>_build.log`.
- While a level is built, `.building` stands in its folder and the list of levels leaves it out. If the build fails or is cut off, the level is as it was before.
- After the last road, the tests of the game that ride every level run once over all of them. A new level that fails one is taken out.
- `online` is true or false in the level's `meta.json` (the game reads it) and in `catalog.json` (the server reads it). It comes from `online` under `[track]` in `source/level.toml`; without that line a build switches it on.
- Where a road is dirt or really bad pavement, `[[surface]]` says so: `kind = "dirt"` or `"bad"` (or `"good"`, against a wrong tag in the map), `from` and `to` = `"lat,lon"` on the road. Only from someone who knows the road: the laser and the photos take dark dirt for asphalt. The map's own `surface` and `smoothness` tags are read by themselves, and a street that the map calls unpaved is left out when the streets are built, unless a `[[surface]]` begins or ends on it or it lies between its two places (`known_roads()` in `osm.py`): then it is built, and stays dirt outside what `[[surface]]` says. After a change: `python tools/tracks/surface.py site/v3/game/tracks/<id>`; the level need not be built again.
- A road closed to traffic has `closed = true` under `[track]` in `source/level.toml`. The next build puts it in `roads.json`; the level then has no uphill traffic and no bumper car.
- `tools/tracks/level_api.py` does the work of **Manage**, `ends.py` another top or bottom on built streets (the road as built stays in `source/built.json`), `city.py` the same for San Francisco (`site/v3/game/data/ends.js`, laid over the built roads by `site/v3/game/world/ends.js`), `levels.py` the checkpoints and runs, `sources.py` the list of sources.
- `tools/tracks/stops.py <level id> | sf | --all` picks checkpoints for roads that have none, with `stops.mjs`, which asks the game where cars can park. San Francisco's are in `site/v3/game/data/source/level.toml`: change them under Manage, or there and then run `stops.py sf`. Run it too after new measured streets: roads that were moved are then laid over these.
- `routes.json` holds the line of the road once. Its `runs` say where on it each run begins and ends; the page and the server cut them out alike (`site/v3/game/world/runs.js`).
- A level is about 2 MB in about 18 files, kept in git, and every rebuild adds that much again to the history. From about 100 levels on they belong in a storage bucket; that needs George's yes.

## The Overworld map

One map for players and for this tool, and it rests flat (`overworld.js`). A tap on a road goes on to that level's own map screen; a level's own ground in 3D
(`overworld_flyover.js`, camera maths in `overworld_fly.js`) shows only on the way down to it. There is no flyover of a road on this page (George, 2027-01-02). Pins, names and taps use `worldToScreen()` in both.
Names keep clear of each other in `overworld_labels.js`; the line under a name runs on to its point, and a tap on either picks it. The chosen road has its own lettering (`overworld_callout.js`): a stem, the name on a line, drop and length; as the map flies in the name stays at the head of the map. The line between map and list is `setSplit()`. A level needs nothing extra for this: it reads `terrain_city.bin`,
`terrain_vista.bin`, `ground_albedo.jpg` and `routes.json`; the land around comes from the map's USGS air photos.

**How sharp the ground is.** Under everything lies a coarse picture (the level's `ground_albedo.jpg`, tiles of zoom 11 around it). On top come the USGS tiles that this view can make use of, up to zoom 16 (1.9 m a pixel):
`overworld_tiles.js` says which and in what order, `overworld_sharp.js` keeps them in one stack on the graphics card (64 tiles on touch devices, 128 elsewhere) and draws them. Right beside the road the level's own `near_color.webp` is added when the camera comes close.
Nothing of it holds up the first picture. With data saver or a slow connection it stays coarser.

**The line of the road** has three layers (`roadLine()` in `overworld_line.js`): a thin faint one where a hill hides it, a dark rim, and the line itself. The stencil paints each pixel once per layer, because the pieces of a `Line2` overlap.

## Areas instead of places (beta)

So that the map does not tell where a spot is, the flat map shows two hand-set circles (`REGIONS` in `game/tracks/registry.js`) in place of the levels, and the list folds the levels under them with Show and Hide, without their pictures.
Tapping a run still zooms into it. A new level joins the area it is nearest to by its `lat` and `lon`, with nothing to do; one more than 300 km from both stands in a list "Elsewhere" without a circle.
Never work a circle out from the roads in it: its edge would point at the outermost ones. The tool's pages (Ask, Build an ask, a level) still draw the roads. Off: `&feat=-areas`.

## A place builds itself (beta)

`site/v3/overworld_build.js`. While the camera flies in, the place is built from the game's own files with the game's own code: ground, streets, freeways, buildings, trees, poles and wires (`PARTS`, one list for San Francisco and every generated road).
- The names printed on the water pictures of the USGS are taken out before the dark map uses them (`overworld_water.js`); they stood in the land as dark lettering.
- The dark flat map stays laid over the hills until the scan has passed, so no terrain photo is seen before the 3D place. San Francisco loads no photos at all; on the roads the scan uncovers the level's own ground, drawn by the game's own material (`levelGround()` in `game/render/city.js`) in the light of a clear day (`DAY`), and the streets have the brightness of the game's asphalt.
- It begins halfway to three quarters through the flight there: at most `NEAR` zoom steps before its end and with the place near the middle (`MIDDLE`), if the terrain is here by then. The files are asked for at the tap, also while the place one leaves still shows (`ahead()`). The flat map goes on around the land of the place for `ROUND` m, so that no edge shows from so high up. The scan needs no further file: it uncovers the land of `terrain_city.bin`, and the city's finer ground follows as a wave of its own. Of the parts the buildings come first, right behind the scan; the others are put up beside them as their files arrive.
- A part that fails is left out; choosing the place again asks for it once more. A file from which nothing comes for 20 s counts as failed (`steady()`). On the way down a road, hills hide its line; at rest the hidden stretches show faintly.
- Each part runs out as a wave from the spot the camera goes to, as soon as its file is here and at least `GAP` seconds after the part before it. `CROSS`: seconds to the far end.
- Only where the files lie differs (`city()` and `road()` in `overworld_prepare.js`). That file also does the heavy work on them, in a worker beside the page, so the flight stays smooth. A new kind of part: one maker, one entry in `PARTS`, one loader in `overworld_prepare.js`.
- With data saver nothing of this is loaded. Off: `&feat=-buildup`.

## From the map into the street (beta)

`site/v3/overworld_drop.js`. Skate (and Go for San Francisco) opens the game's own page, unchanged, in a frame under the map, and the map's camera sets off at the same moment: one zoom to the start of the road (`dive()` in `overworld_flyover.js`). The loading happens during it.
- Speed: `PACE` doublings a second. While the game is not there the zoom slows down over the start (`WAITS`), without ever standing still; the browser also magnifies the last picture by itself (`GROW`), for the moments in which building the game keeps the page busy.
- Ready before the tap (`getReady()` in `overworld.js`, `warm()` in `overworld_drop.js`): once a place stands and the map is still, its game already starts in the unseen frame, goes on for `SETTLE` ms and then rests, so that Skate finds it there. Another road, run, weather or time of day, or a page nobody looks at, ends it; after half an hour it starts anew, for the light. One that fails says nothing and is not tried again. Not with playing online on (it would join), and not where the browser tells of less than 4 GB of memory.
- Light: the ground takes on the hour of the level on the way (`game/render/light.js`, the same numbers as the game's sky), and once the game is there its exact light and, near the ground, its haze. San Francisco keeps its own.
- When the game has drawn its first pictures, both cameras go on together, and from `BELOW` m on the map fades (`SEEN`). The buttons of the map go at the tap; after 5 s "Back to the map" appears.
- The two pages share only numbers: `game/main.js` and `app.js` each tell the map where their camera stands and take its place on the way (`HOST`). Each keeps its own three.js.
- Once down, the address is the game's: a reload opens its page by itself. Back, and the way out in the game's menu, lead up to the map; Forward opens the game's page.
- Choosing another place while the game still loads calls it off. A failed start, a script that does not come, or 90 s without an answer, opens the page as before. So does data saver. With animations off there is no flight.
- Off: `&feat=-drop`.

## The map of a level (beta)

`site/v3/game/open/aloft.js`. Pause, Map lifts the camera from the skater to a view over the road. One flies around as over San Francisco and comes down anywhere: tap a checkpoint, parked cars or any road and Start skating leads there, with a ring on the road at the spot; with nothing chosen it is the middle of the picture. Zooming in close lands too. Right after coming up the button is Keep skating; once the map has moved, Back beside it does the same. No page loads; it is the level itself with the same renderer.
- Shared with San Francisco, so a change there reaches both: the way up and down (`city/arrive.js`), bar, pins and cards (`city/guide.js`, its `level` option), skaters and cars from above (`city/above.js`), the way out to the Overworld by zooming out or World (`city/outward.js`). The camera's handling is `play/camera.js`; its test holds the numbers to the map's.
- A tapped checkpoint is the same as that run picked in the list at the top. Parked cars within `BESIDE` m of a checkpoint have no pin of their own.
- Pins come from the level's own checkpoints and parked cars. A level needs nothing extra.
- Where the land ends: the spot one looks at stays within `MARGIN` m of the roads, with a soft pull back, and `landOf()` limits how far out one can zoom.
- Cost: from above the level draws about half the triangles of the street, because the haze is thinner but nothing new is built above `DETAIL` m. Far up and still, it draws about ten pictures a second. The road lines are two draws a road.
- Off: `&feat=-map`.

## One trip, one map screen

Overworld, the map of a place and its street are one flight in both directions, for San Francisco and every level alike. A level needs nothing extra. Off: `&feat=-onetrip`, where a tapped road is only shown on the flat map.
- Down: picking a place, in the list or on the map, or zooming in on it goes straight to the map of that place, the same one that Map opens while skating (`goInto()`, `near()` and `goDown()` in `overworld.js`). Its page begins to load at the tap. The flat map flies over the place and moves on slowly (`CREEP`) while something is still missing, so nothing stands still. A road then builds itself out of the flat map on the way down (`dive()` with `sky` in `overworld_flyover.js`) until its own map takes over (`above()` in `game/app.js`, `arrive()` in `aloft.js`). San Francisco has no stand-in: the flat map opens over the city's own page (`descend()`). That page says it is ready once ground and streets stand and the land around lies there, which it waits for 2.5 s at most (beta, `HOST.ready` in `app.js`); houses, weather colors, menus, the finer ground and the fog come after that, each heavy step in a still moment (`stillMoment()` in `city/rise.js`: no flight, no finger down, at most 8 s). Play before the finer ground is in puts that ground first (`hurry`, `cityView()`). From the first offer on the page never reloads itself, also when live weather fails. Opened by its own address, that page builds itself up in view (`city/rise.js`, beta, off with `&feat=-rise`): the coarse ground as soon as its 3 MB are in, with the Bay around it, houses growing out of it, streets, then the menus, and the finer ground and the fog last. So it opens without a spinner; under the Overworld it still waits until all of it is ready, because building and flying at once would stutter. Start skating goes on to the street. `above=1` in the address of a level opens its map first, so a reload stays there.
- Up: World, zooming out or the browser's Back. The game rises to its map if it was on the street, then its own camera flies out until it looks straight down, and the flat map comes in over that picture, around the place first and over it last (`overworld_trip.js`, the sheet is drawn by `thin()` in `overworld.js`). No other 3D picture is in between. It ends high above the place with only its name (`skyOf()`). Straight down a point on the ground lies on the same spot of both pictures, so keep the crossing where `STEADY` is reached. San Francisco's way down is the same flight backwards. Back in the middle of a flight turns it round where it is (`turn()`); on the way down to a road the flat map comes back (`plunge()`).
- Zooming out is the same as World (`city/outward.js`): a map ends where all of the place is in the picture (`reachOf()` for San Francisco, `landOf()` for a level), and one more notch of the wheel or a slightly smaller pinch start the way up, with the fingers still down. Without the one trip San Francisco's map goes out to 150 km and it takes a longer pull there, because a new page opens.
- The Overworld is loaded ahead under San Francisco's map, unseen, so that the way up begins at once: `warm()` and `cool()` in `overworld_lift.js`, when in `app.js`. It needs no 3D ground, only the page and its map pictures. It starts when one has begun to zoom out or points at World, and on a computer with 8 GB or more also after 12 s without a touch (`EARLY` in `app.js`), never while a finger, button or key is down (`city/rest.js`). Coming closer lets go of it, and so does the street. Until it is asked for it draws nothing, gives nothing to the graphics card and touches no address, but it does load: about 2.5 MB of our files (unpacked) and 110 to 140 map pictures (0.9 MB). Off: `&feat=-early`.
- From San Francisco's own page the Overworld opens in a frame over it (`overworld_lift.js`), and the city rests below. The outermost page owns the addresses. On touch devices and with less than 8 GB, going from there to another place gives the city's memory back as soon as that place begins to load (`free()` in `app.js`): the graphics card's (`dropChip()`) and the long lists of numbers (`letGo()`, both in `city/letgo.js`), since a phone that held both places at once closed the page. San Francisco then opens like any other place, and Back before the other place is there loads it anew. Something new that keeps a long list where only a function knows it names it as `lists`. A place whose frame goes gives its graphics card back first (`dark()`).
- The map screen is `game/open/mapframe.js`: runs at the top (every place to drop in, with the longest way down), Skaters, World and View at the right, weather and hour below. View opens weather, time of day and how many skaters there are. Weather now and the time zone come from Open-Meteo.
- Map at the upper right of the street is `.cl-back` in both places.
- Not tried: a real iPhone. Memory is the question: two pages and up to three 3D pictures.
- Tests: `tests_js/game/one_trip.test.mjs`.

Start skating after Explore goes to the top of the run chosen on the Overworld until one picks another run or moves the map (`chosen()` in `game/open/aloft.js`); from the street it is the middle of the map. A new page only opens where the address and the picture would part: Forward in the middle of a flight, and Back after a reload.

A device that asks for no animations (Windows with animation effects off, as George's PC) flies too: `glides()` in `overworld.js` is on with the one trip until the Glide button switches it off, and then every step fades instead. From high up a wide screen shows where the measured trees of a level end; `game/open/woods.js` thins them out there.

## Roads on the device (beta)

`site/v3/held.js`. The road one chooses on the map is loaded in the background once the map is still and has its pictures: first the scripts of the game (once per version), then the files of that road, 1.1 to 3.6 MB. Choosing another road stops it.
- What stays: the last 3 roads and at most 12 MB (`ROADS`, `BYTES`); the one used longest ago goes first. A road that was played stays too. San Francisco (about 16 MB) is never loaded ahead.
- It holds back with data saver, on 2G and 3G, and where it measures less than 100 KB a second.
- Old and new files can't mix: `live_ci/stamp_version.py` writes `game/tracks/files.json` with the hash of every file; it is asked for anew each time, and a kept file is used only under the hash it names. Scripts are not kept by us, only fetched into the browser's cache, which checks them each time.
- The same script puts the names of all scripts of a level into `game.html`, so that on beta they are asked for at once instead of one finding the next.
- Locally there is no `files.json`, so nothing is kept. To try it, stamp a copy of `site/v3` and serve that. Off: `&feat=-ahead` (on the map and on the level). Browsers may throw kept files away; Safari does after a while without a visit. Then the level loads as ever.
