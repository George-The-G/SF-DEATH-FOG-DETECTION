# Death Fog game: shared contracts

Purpose: the pieces parallel work relies on. If you need to change one, change it here in the same PR and say so in the PR title.
Status: current
Last verified: 2026-12-22

## 1. Branch, folders, ownership

- Integration branch: **`claude/project-thread-3tee9c`** (cut from `v3-dev` at 7260194). Every PR targets it. Nothing goes to `v3-dev` or `main`: the site deploys from those.
- The game is its own page, `site/v3/game.html`, with its code in `site/v3/game/`. It imports from the viewer's modules but **does not edit them** (`app.js`, `skate.js`, `roadnet.js`, `fog*.js`, `sky.js`, `buses.js`). Need a change there? Copy the function into your own folder.
- Each package edits only the files it owns. `main.js` and `game.html` belong to the integrator (P1-A). Other packages export a factory and the integrator wires it.
- Plain ES modules, no bundler. three.js 0.160.0 from the same import map as `index.html`.
- No file over 5 MB in git. Game data total under 12 MB.

```
site/v3/game.html            integrator
site/v3/game/app.js          integrator: the game as a part a page can hold: loading, scene, mode switching, frame
site/v3/game/main.js         integrator: game.html's page: address options, frame loop, test hook
site/v3/game/core/           const.js dmath.js hash.js rng.js clock.js events.js session.js inputlog.js game.js
site/v3/game/wire.js, stubs/ integrator: which factories are real, and stand-ins
site/v3/game/world/          index.js roads.js walls.js terrain.js   (no DOM, no three.js)
site/v3/game/sim/            rider.js tricks.js vehicle.js score.js  (no DOM, no three.js)
site/v3/game/traffic/        network.js trips.js cars.js junctions.js (no DOM, no three.js)
site/v3/game/npc/            skaters.js pack.js                      (no DOM, no three.js)
site/v3/game/modes/          one file per mode                       (no DOM, no three.js)
site/v3/game/open/           street.js me.js cinema.js: the open world's screens, prompts, guiding and saved skater (render/places.js draws the markers)
site/v3/game/render/         city.js roads.js sky.js entities.js rig.js frames.js moves.js ragdoll.js models.js camera.js lens.js fx.js traffic.js scale.js (scale.js: integrator)
site/v3/game/ui/             menu.js hud.js touch.js input.js clip.js clipstore.js video.js mp4.js game.css
site/v3/game/audio/          audio.js
site/v3/game/net/            protocol.js client.js online.js switch.js server.js sync.js night.js loopback.js city.js
site/v3/game/data/           generated data, written by tools/game/
server/relay/                relay.mjs room.mjs city.mjs world.mjs check.mjs validate.mjs bots.mjs install.sh README.md
server/cloud/                relay.mjs check.mjs parts.mjs files.mjs relay.jsonc check.jsonc README.md
tools/game/                  data builders (Python or Node)
tests_js/game/               node --test files, one per package
```

"No DOM, no three.js" is what lets the same code run in the browser, in tests and on the Raspberry Pi.

## 2. Units and axes

- Metres, seconds, radians. `x` = east, `z` = **minus** north, `y` = up, origin as in `site/v3/data/meta.json`.
- Heading `h`: forward is `(cos h, sin h)` in `(x, z)`. Right of travel is `(-sin h, cos h)`. Lateral offset `lat` is positive to the right.
- Simulation heights are **true metres**. The viewer's 1.5x vertical stretch is a drawing choice only: `VIEW_EX = 1.5` lives in `render/` and nowhere else.
- Entities are life size. `ENTITY_SCALE = 1.25` (render only) makes them read on a phone. The old 7x toy skater is not used.
- Drawn height = `groundY * VIEW_EX + air * ENTITY_SCALE`.

## 3. Determinism rules (apply to world, sim, traffic, npc, modes)

1. Fixed tick: `TICK_HZ = 60`. Riders and vehicles step every tick. Traffic and NPCs step every 6th tick (10 Hz). Rendering interpolates and never writes sim state.
2. `Math.sin cos tan atan2 exp log pow hypot` and `**` are banned: browsers may round them differently. Use `core/dmath.js`. `+ - * /`, `Math.sqrt abs min max floor round imul` are allowed.
3. `Math.random`, `Date`, `performance.now` are banned. Randomness comes from `rng(seed, stream, index)`.
4. Iterate arrays in index order. No iteration over `Set`, `Map` or object keys that depends on insertion order across clients.
5. Inputs are integers (section 5). State changes come only from inputs, the tick and ordered events.
6. Every sim exposes `hash()` (32-bit). `tests_js/game/determinism.test.mjs` runs each twice and compares, and greps these folders for banned calls.

`rng(seed, stream, index)` returns a generator with `u32()`, `f()` in [0,1), `int(n)`, `pick(arr)`. Stream ids: 1 traffic trips, 2 vehicle looks, 3 NPC skaters, 4 weather events, 5 mode layout, 6 signals.

A session is fully described by:

```js
{ v: 1, seed: u32, epochMs: int,          // tick 0 in wall time
  weatherId: string,                       // content hash of the pinned weather and wetness files; 'any' while RULES.weather is off
  todStartMin: int, todRate: number,       // game clock
  density: 0|1|2|3, worldId: string }      // worldId = content hash of the road data
```

Two devices with the same session and the same ordered events produce the same traffic, NPCs, weather and fog. A client whose `worldId` or `weatherId` differs is refused.

## 4. World API (`world/index.js`, owner P1-B)

```js
const world = createWorld({ graph, terrain, walls, wet })
world.surface(x, z, hx, hz, out, yHint) // out: { y, nx, ny, nz, onRoad, edge, s, lat, halfW, tx, tz, grade, node, wet }
world.collide(x, z, r, out, y)   // out: { x, z, nx, nz, hits, wedged }; y is optional: buildings starting 3 m above it are passed under
world.meet(x, z, r, out, y, up)  // collide() with the parked cars too; only where world.parking stands (below). Riders and vehicles use it, placing things does not
world.nearestRoad(x, z, maxR)    // { x, z, tx, tz, edge, s } | null
world.wetAt(edge, s, minute)     // 0..100
world.setWet({ data, frames, cols, stepMin }) // wetness file, day0.u8 layout; world.minute = minute used for out.wet, set it each tick
world.along(edge, s, lat, out)   // { x, y, z, tx, tz, grade } on a street, lat to the right of A to B
world.roofAt(x, z)               // top of the building there in true metres above sea level, or -Infinity; for the camera
world.graph                      // the graph below; render/city.js places street lamps from it
world.terrain                    // { x0, z0, cell, nx, nz, h, at(x, z) }: ground pressed under the roads, true metres
```

- `terrain.h[j * nx + i]` is the height at `x0 + i * cell, z0 + j * cell`; `at` splits each cell from (i+1, j) to (i, j+1). It may cover less than the city: `at` should answer beyond it, and drawing uses `data/terrain.glb` where it returns NaN.
- **Parked cars** (`world/parking.js`, beta: `parking` in `site/v3/app.js`): `createParking(world)` makes them solid and sets `world.parking` and `world.meet`; `session.worldId` then ends in `-cars`. Places come from the street's number and are the same everywhere. On streets with a measured width (flag 8) they stand on the road along the kerb, on both sides, one or none (`kerbs()`), and `graph.edgeFree` is the half width they leave; use `freeHalf(world, sf)` to put something on a street. A car that was hit is loose: it is stepped by `core/game.js`, saved with a ride (`parked` in the state) and part of the game's hash; it goes back to its place once nobody is near. A bus at 9 m/s or more on the boost goes through parked cars and traffic (`plow` in `VEHICLES`, `traffic.take(id)`), slower it is stopped and only shoves. Traffic waits behind wrecks. Without `world.parking` nothing of this runs.
- **Real speeds** (`world.real`, on in every world `createWorld` makes; George, 2026-12-27): skaters, the player's and the pack's, lose what `REAL` in `sim/body.js` says to rolling and to the air in a tuck; buses, cars and the crowd are as they were. It is saved with a ride (`real` in the state, part of the hash), so a ride saved before plays again with the physics it was ridden with. The relay runs the same world. Skating bests are kept under `deathfog.best.real.`; bests set before stay under their old names and still count for stars. Race rivals are happy 1.2 times faster (`BRISK` in `modes/race.js`).
- `node` is the junction id when the point is inside a junction, else -1. `surface` is continuous everywhere on the road, **including across junctions**: no height step over 0.05 m between points 0.25 m apart on a road.
- **Bad pavement and dirt** (`world/pave.js`, `surface.json` of a level): where a road has them, `surface` also answers `pave` (0 good, 1 bad pavement, 2 dirt), `grip` (times what good pavement holds), `drag` (added to the wheels' rolling resistance), `rough` (0 to 1, for camera and sound), `fine` (how much of the short bumps, a hand to a foot apart, that each wheel meets by itself: `skater/grit.js`, not in `y`) and `shake` (how steeply its bumps go up along `hx, hz`), and its `y` has the bumps in it. The realistic skater feels them wheel by wheel: an axle tipped by a bump steers. What each surface is like is the same on every road (`FEEL`). `session.worldId` then has `-pave` and a hash in it.
- `hx, hz` (may be 0, 0) prefer the street you are travelling along.

- **Rail grooves** (`world.rails.near(x, z, most, out)`, only in a city with rails): the realistic skater asks once a tick for the grooves near his board. A wheel narrower than `GROOVE` is held in one while it rolls along it, a wider one never; crossing one costs a little (`skater/groove.js`, all its numbers). `surface` does not know them.
- `yHint` (optional) is the body's current ground height. It picks the level where a bridge or tunnel crosses a street. Leave it out when placing.
- `tx, tz` agree with `hx, hz` when given, `lat` is to the right of `tx, tz`, `grade` is along them (positive uphill), and `s` is always measured from `edgeA`.
- The 3 m sidewalk beyond `halfW` is at road height with `onRoad` false, then the surface blends to the ground over 2 m. It is drawn a kerb higher: `surface().kerb` says how much (0.11 m, 0 on the road and on levels without sidewalks), and whatever is drawn standing there adds it to `y`.
- `terrain.at` also answers outside its grid, from a 20 m city grid (`terrain.city`) that is pressed under the streets too.
- Buildings stand on the drawn ground: `createWorld` sets each base to the mean of `terrain.at` under its corners and moves the roof with it, the same rule as `render/city.js`. Change both together. `walls.base` and `walls.top` from `loadWorld` stay as surveyed.
- `loadWorld({ district })` takes `'all'` (default: both districts' fine ground, with `terrain.h` null, so use `at`), one district, or null.
- **Hard things beside a road** (`world/hard.js`, on every level and in the laser city; George, 2026-12-31): guard rails, concrete barriers, stone walls, fences, gates and tree trunks stop whoever rides, on a board, on foot or at the wheel. `bump(world, ox, oz, x, z, r, out, y, up)` takes a circle that went from (ox, oz) to (x, z) off all of them and off houses and parked cars, in small steps, so that speed does not carry it through; `out` is as from `world.collide`. A new kind that stops people goes in with `world.hard.line(pts, high, half)`: `pts` as `[x, z, true ground height]`, `high` what one must jump to go over it. Where a level's guard rails stand is `world/guard.js`, for the drawing too. Bushes, trees under 2.5 m, poles, signs and lamps give way; so do trees that stand on a street or farther than 90 m from one. Traffic, the crowd and other skaters keep to their lines and do not meet them. `session.worldId` then has `-hard1` in it (a level) or `-trees` (a city); raise `HARD_ID` when what is solid changes on a level.
- **A skate event's course** (`world/course.js`, `render/course.js`; George, 2027-01-02; beta only, off with `?feat=-course`): hay bales before guard rails on the outside of corners, water walls with bales where the ground falls away and no rail stands, one or two bales at a post or trunk in a corner, and a start and a finish line sprayed by hand. `course.json` of a level says where, written by the generator's last step (`tools/tracks/course.py`, `course.mjs`). Shown in a race and with the crowd "Skate event"; not read or made before. **Only for the eye**: nobody is stopped by any of it, so it is in no world id and the server knows nothing of it.
- **Long solid things for his hand** (`world/solids.js`): `world.solids.near(x, z, y, out)` gives the closest line (`gap`, `x`, `z`, `y`, `high`) of rock walls, barriers, guardrails and fences on that road's level. Only for the eye: what stops him is `world.hard`. Whoever draws a new kind adds it with `world.solids.add(key, pts, high)`, and the skater's hand glides along it (`skater/graze.js`).
- `loadWorld({ ridden: true })` also returns what stops a rider on a level: `barriers`, `fences`, `power` (trees keep clear of its lines), each null when the level has none; `bare` is true when one could not be read, and then the world's id says so. A run checker asks for it and also needs `data.dressing` (from `meta.json`) before `readyLevel`, and `plantLevel(world, data, readStand(...))` after it. The relay session, where nobody rides, only names them. A new file that stops a rider also goes into `server/cloud/files.mjs`.
- `loadWorld({ drawn: true })` returns those too, and what a level has only for the eye: `brush`, `overhead`, `paint`. Only the page asks for them.
- `loadWorld` also returns `routes`: the six runs as `edges: [[edge, +1 or -1], ...]` from `s0` on the first to `s1` on the last, with `poly` in the `routes.json` shape.

Graph (typed arrays, identical in browser and Node):

```js
graph = { nNodes, nEdges,
  nodeX, nodeY, nodeZ, nodeR, nodeCtl,            // nodeR = junction radius; ctl 0 none, 1 stop, 2 signal
  nodeOff, nodeEdge,                              // incident edges, counter-clockwise, CSR
  edgeA, edgeB, edgeLen, edgeHalfW, edgeClass,    // class 0 local .. 4 primary
  edgeLanesF, edgeLanesB, edgeSpeed, edgeStreet, edgeFlags, // lanesB = 0 means one-way A to B; flags 1 bridge, 2 tunnel, 4 closed to cars, 8 width measured from curb records
  nodeArm,                                        // beside nodeEdge: how that street meets the junction: 0 free, 1 stops, 2 or 3 signal phase
  nodeGroup,                                      // junctions that act as one (twin roadways); signals in a group switch together
  polyOff, px, py, pz, ps,                        // centre line, ps = distance along
  homeOff, homeS, homeSide, homeKind }            // home bases per edge, CSR: distance along, side -1/1, kind 0 residential 1 commercial
```

**The centre line runs from node centre to node centre.** `px[polyOff[e]]` equals `nodeX[edgeA[e]]`, and the same at the far end, in all three axes. (Today's ROAD2 lines stop at the junction edge, which is the hole being fixed.)

`flags & 4` streets can be skated but not driven: closed to cars, or a one-way trap at the map's edge. The rest is one network where every street can reach every other. Turning round is allowed where there is no other way out. Signals come from mapped signalled crosswalks, stops from street class.

Rebuild with `DEATHFOG_DATA=<folder> python tools/game/build_roads.py` (about 35 s).

### New levels

Gravity first is George's rule ([DESIGN.md](DESIGN.md) section 1). There are two kinds of level.

**In San Francisco** a level is a run in `site/v3/data/routes.json`, matched to the roads by `tools/game/build_roads.py`. Every one must:

- finish lower than it starts;
- never rise more than 4 m above its start, and finish within 4 m of its lowest point;
- keep a tucked rider rolling from start to finish without pushing again, so a flat or uphill stretch must be short enough for the speed gained before it;
- show the player that the route goes over such a stretch;
- have a bus that brings skaters from the finish back to the start.

`tests_js/game/levels.test.mjs` checks the first three on both the map line and the game's own roads. It reads every run in the file, so a new level is covered without editing it. The cue and the bus are checked by hand. George chose to keep the two runs from the weather app that need some pushing (`PUSHED` in the test). Do not add new levels to that list.

**Outside San Francisco** a level is a folder, `site/v3/game/tracks/<id>/`, built from real data by `tools/tracks/build_all.py` ([LEVELS.md](../runbooks/LEVELS.md)). No bus is needed: the way back up is a car (section 12).

- **One generator (George).** `source/level.toml` says where the road is, its checkpoints and named runs, and where it is closed, dirt or bad pavement. Any other setting stops the build, and nothing in the code is written for one road.
- Every run goes down: it climbs at most 4 m above its start and ends within 4 m of its lowest point (`tools/tracks/levels.py`, `tests_js/game/beyond.test.mjs`).
- After a build the level tool runs `beyond`, `endzone`, `hilltop` and `level_events` from `tests_js/game/` over every level, and takes a new one that fails out.
- Made objects follow rules that hold on any road (George).

## 5. Input

```js
input = { steer: -127..127, thr: -127..127, btn: bitmask }   // thr < 0 brakes
BTN = { JUMP: 1, TRICK: 2, SLIDE: 4, BOOST: 8, GRAB: 16, RESPAWN: 32, HORN: 64, HOLD: 128 }
```

`HOLD` is read by the new skater only (beta), and `HOLD` with `HORN` steps him off the board or back on it (`skater/rider.js`). One input per tick. `ui/input.js` produces it from touch, keyboard or gamepad. NPCs and replays produce the same thing. An input log is run-length encoded `(count, steer, thr, btn)`.

The controls and the physics meet only here, so a control scheme can change without touching the sim:

- **One thumb** (`ui/thumb.js` reads the gestures, `ui/thumb_ui.js` draws them): the default on touch for a skater. For the realistic skater it keeps turning the board all through a slide (`follow`, the intent's `turn`; "The thumb in a slide" in SKATING.md). How much of the bottom steers belongs to the board (`BOARD.steer` in `open/me.js`, 30% unless the player moves the slider under Pause): tall is a longboard, easy to steer and slow to pop; short is a street deck, where the same thumb does more. A touch that begins above it, up to 72% of the screen, is a trick or a push. A steering thumb only steers, wherever it goes, with one exception: thrown up past the line and let go at that speed it pops or flips, and a quick stroke down off the screen pushes. Forward is low and back is tall, rolling and sliding alike, and any height in between can be held: tuck, crouch, lean forward, ride, stand; hand down, squat, stand-up. Standing tall does not brake (`thr` down to -0.5); a thumb held right back for 0.4 s, upright and not just out of a slide, does. A flip is the direction of the whole flick (`FLIPS` in `ui/thumb.js`, also the source of the menu's drawings). The heights are measured from where the thumb came down, and that middle follows a thumb that goes on past the back but never forward, so a thumb above the line can not end up braking. The stick swings over no faster than the thumb swept, because that is the swing going in. It never sends `thr` above 0.8, which tucks without pushing.
- **Lessons** (`ui/lessons.js`): the one-thumb controls are taught by a path drawn where the thumb should go, with a ball running along it as fast as the thumb should. `LESSONS` lists them in order; Pause, Tricks picks any one. Doing a trick counts toward its lesson whenever it happens; three times learns it. `tests_js/game/lessons.test.mjs` rides every path exactly as drawn, so a change to the gestures or the physics that breaks a lesson fails there. The realistic skater has its own list, `REAL_LESSONS`, ridden by `lessons_real.test.mjs`, and judges its own slides (`s.check`, see `skater/player2.js`). An unasked lesson shows only in the open world, 7 s at a time. Pause, Hints turns off these, the push feet and the HUD's coaching lines. Progress and the switch are kept in `localStorage['deathfog.lessons']`. Practising a trick (`ui/practise.js`) draws its own path and leaves the switch alone; its panel is headed Practising, and Stop also drops the pick, so no path follows him afterwards. On screen, Hide hints stays under the speed while hints are on, until it has been tapped or a lesson outside Basics has been learned.
- **Two sticks** (`ui/flick_ui.js` beside the stick of `ui/touch.js`): picked under Pause or with `?controls=sticks`. The left stick steers, the right one uses the same gesture reader as one thumb for slides, crouch, ollies and flips, and a button pushes.
- **One thumb, car or bus** (`ui/thumb_drive.js` reads, `ui/drive_ui.js` draws): what a skater on one thumb gets in a car or bus. The bottom drives: a weight that swings home by itself, heavier on a bus. Forward is gas, pushed right up it cruises (and for 1.3 s after lifting) until pulled back; back brakes then reverses; a hard sideways flick drifts. Above: swipe up and hold boosts, down and hold brakes hard, sideways sends `GRAB` (shuts the line bus's doors early; `body.hasDoors` names it on screen). The horn has its own button. Two quick taps on the open area send `JUMP`; this is a secret and stays off the screen.
- **Controller** (`ui/pad.js`, beta: `pads`, off with `?feat=-pads`): a stick springs back and can't be lifted, so it does not draw the thumb's strokes, but it gives the same `{ steer, thr, btn, intent }`. Left stick leans, the triggers set the height, the right stick starts and turns slides and does the tricks. In a slide the intent has `turn` (rad/s, + right) on every tick; the body follows it past square (`PAD.led`); kept on longer, one word asks for the whole 360. What the player used last steers and names the buttons on the screen (`body[data-df-pad]`). A car or bus has the plain gamepad with its own buttons (`DRIVE_BUTTONS`). Menus and maps are not its work but `site/v3/ui/padnav.js`'s (docs/DESIGN_LANGUAGE.md, "With a controller"); while the ring is on something on the street (`padHeld`), A, B and the D-pad are not the skater's.
- **Stick and buttons** (`ui/touch.js`): cars and buses of players on the two other choices, and skaters who pick it under Pause or with `?controls=buttons`.
- For a skater, `thr` above 0.9 pushes, again and again while held. A press of `GRAB` on the ground is one push, with the back foot. While it is held `thr` is its strength, up to 100 for the hardest swipe, not a crouch; 0 is an ordinary push.
- The tick `JUMP` is let go sets the height of the ollie: how long it was held, or `thr` on that tick (a hard flick) plus the crouch, whichever is more.

## 6. Rider and vehicle sim (owner P1-C)

```js
const body = createBody(world, kind)   // 'skater' | 'bus' | 'car'
body.place(x, z, h, speed)
body.step(input, env, emit)            // one tick; env = { tick, wetMinute, cars } ; emit(type, a, b)
body.s                                 // { x, y, z, h, vx, vz, speed, air, vAir, lean, pitch, onRoad, node, edge, state, trick, boost }
body.save() / body.load(f64)           // Float64Array, full state
body.hash()
```

Beyond the list above, `body.s` holds what drawing, HUD and sound need. `h` is the direction of travel and **`yaw` is where the board or vehicle points: draw with `yaw`**.

| Field | Meaning |
|---|---|
| `slide` | drift angle in radians, + = nose to the right; up to about 0.9 in a drift, 1.3 in a speed check |
| `driftPts`, `charge` 0..1, `chargeLvl` 0..3 | points building in this drift, and the boost it has stored |
| `burst`, `boosting` | ticks left of the release burst; any boost firing |
| `pitch`, `lean` | radians: nose up, leaning right |
| `trick`, `flip` 0..1, `grab`, `spin` | flip in progress and how far through; grab held; air spin (already in `yaw`) |
| `kickF` 0..1 | how hard this push is; it can grow until the foot leaves (`kick` 0.5) |
| `kick`, `tuck`, `crouch` 0..1 | push stroke, tuck, ollie charge |
| `stroke` 0..1 | drawing only, from `npc/skaters.js`: the same push without steps, one slow step behind; `render/easy.js` takes it before `kick` |
| `bal` -1..1, `wobble` 0..1 | manual balance; speed wobble, falls at 1 |
| `sh`, `shV` | where the shoulders point against the way you travel (rad), and how fast they turn: the skater's swinging weight |
| `low` -1..1, `foot` | posture, 1 crouched to -1 stood tall; which foot pushes, 1 right or -1 left (always the back one) |
| `stance` | 1 goofy (default) or -1 regular. The app sets it from the player's choice when a game starts; it is saved with the body and changes names, feet and flick directions, never the motion. Online it is sent with a finished run, and a run in which it changed is not checked |
| `load`, `edging`, `slick` | sideways force over what the wheels hold, 1 is where they let go; whether this slide is such a carve; the player's wheels, 0 grippy to 1 slidy, saved with the body |
| `strength`, `trucks`, `rebound`, `ride` | the new skater's only (`skater/player.js`), chosen on the skater page and saved with the body: strength 0.5 to 2, 1 the most measured in people; trucks 0 loose to 1 tight; bushings 0 dead to 1 lively; the board, 0 cruiser, 1 freeride, 2 race. Online everyone gets 1, 0.3, 0.5 and 0 |
| `dab` 0..1 | a hand on the street is catching a fall: 1 while it is down, then easing to 0 |
| `light` 0..1 | weight off the wheels just after rising out of a crouch: less grip, a harder throw |
| `sit` 0..2 | the body in a slide, smoothly: 0 standing, 1 squatting over the board, 2 leaned in with a hand on the street. Only means something in `SLIDE` |
| `style` 0..2 | the same in whole numbers: stand-up, squat, glove-down |
| `wt` -1..1 | which side of the board the weight hangs, + right; it goes about 0.1 s ahead of the board |
| `press` 0..1 | the weight landing hard after dropping fast in a slide |
| `sh`, `shV`, `brace` | shoulders: they lead a spin, and stand still to hold a slide |
| `turned`, `peak`, `thrown` | half turns in this slide, its widest angle, and how hard it was thrown (rad/s) |
| `gesture` | while blocking: 1 palm, 2 finger |
| `fakie` | rolling backwards |

`body.block(1 | 2 | 0)` starts and ends the blocking gesture (only works at a standstill). `body.addBoost(v)` fills the meter. `body.kind` is the kind.

How a drift plays (`sim/drift.js`): hold `SLIDE` and steer. Steer in for a tighter arc, countersteer about half way to run straight down a street and all the way to ease back across it, pull back for a hard speed check, let go for the burst. `SLIDE` without steering does nothing until you steer. The car and the bus use the same model with their own numbers.

How a carve becomes a slide (`edgeDrift` in `sim/drift.js`): the stick sets how hard the rider edges. `load` is the sideways force that needs over what the wheels hold; at 1 the tail slips out by itself, wider the more it is too much, and it grips again as you ease off. A full lean asks for a fifth more than ordinary wheels hold. Rising out of a crouch (`light`) lowers the limit for a moment, and `slick`, the player's wheels, moves it: 0 grippy, 0.4 ordinary, 1 slidy (`stick()` in `sim/swing.js`). A key without `SLIDE` stops just short of the limit.

How a skater swings (`sim/swing.js`): the stick winds the shoulders through a spring, and only its movement turns the board: once, as far as it moves, and moving it back takes that away again. From then on friction slows it and nothing speeds it up. With weight on the wheels the legs hold the angle, however hard the sweep. A 180 takes the whole move: crouch, rise (`light`), sweep the stick over from the other side with `SLIDE`, and crouch again to catch it. How far the stick was wound the other way sets how far it goes. The rise may come up to 8 ticks after the throw; what the wheels were still too planted to take (`wasted`) costs a little speed, and balance when standing and fast. A squat goes round too, from a harder wind-up. Rising in the middle of a hard sweep passes `SWING.more` and becomes a 360. Let `SLIDE` go in mid-swing and it runs on only if it had the speed for it. Just after an ollie's pop the stick can still pull round a 180, and the rider corrects toward a clean half turn.

The accidental 180 (`creep`): above 7 m/s, a slide held with the stick past `SWING.edge` for a second and a half starts to come round at a steady 0.4 rad/s. In town it scrubs to a halt first; on a fast hill it ends as a slow 180. Easing the stick back stops it. After a spin with `SLIDE` still held, the skater rolls straight for half a second and no new slide starts until it is let go.

Height in a slide (`sitDown` in `sim/swing.js`): `thr` asks for it, -0.22 and below standing, 0.5 squatting, 0.8 hand down, and `sit` follows like a mass on a spring. Leaned in on the hand, the board reaches a little wider, turns harder and holds its speed. Above 19 m/s a standing slide slowly loses its balance (`wobble`), a squat from 26 m/s, a hand down never. Coming up quickly lets the board wash out wider; dropping quickly lands on the wheels (`press`), which bite, straighten and brake.

A hand down (`dab`): a rider who is crouched (`low` 0.5 or more) when a speed wobble or a crooked landing would throw them drops into a glove-down slide to that side instead. It takes a tenth of the speed at once and brakes for three quarters of a second, pays nothing, and can't happen again for two and a half seconds. Standing, above 30 m/s, off the street, or more than 1.25 rad crooked, it is still a fall; so is hitting a wall or a car.

Pressing `SLIDE` again while the board goes round catches it (`hung`): the shoulders stop and it holds the angle it reached, trimmed by the stick. A 360 caught after three quarters pays as a 270 check and falls back to `fakie`. Snapping the stick right over (0.95 or more, all at once) against the last throw swings a held board to the other side, a pendulum; easing it over only trims.

`RULES.weather` in `core/const.js` is off: wet streets are drawn and heard but change no grip, brakes, traffic or skater numbers, so a ride can be repeated exactly while the skating is tuned. Tests of the wet physics switch it on.

A push is a stroke of `kick` 0..1, 20 ticks for the softest (`kickF` 0), about 34 for an ordinary one (0.6), 51 for the hardest (1). The foot lands at `TUNE.plant` (0.14), where `push` is sent with the speed and the strength so far, and shoves until `TUNE.leave` (0.5), hardest at first: 0.9 m/s soft, 2.6 ordinary, 3.6 hard. While `GRAB` is held the foot stays down (up to 45 ticks) and `thr` can still raise the strength, so a kick lasts as long as the swipe. `kick` only ever goes forward. One asked for in mid-stroke waits for the foot. Pushing adds nothing above 7.2 m/s (16 mph).

Rolling, `tuck` follows `low`: 0 up to 0.6, all of it at 0.95. The foot brake starts past `thr` -0.55 and the air brake past -0.6.

Events a body emits: `jump` (take-off speed, 0 popped or 1 thrown by a crest), `land` (impact, 1 clean or 0 sketchy), `bail` (speed, cause: 1 landing, 2 wobble, 3 wall, 4 car), `push`, `slide_on/off`, `manual_on/off`, `boost_on/off` (speed), `trick` (id, points), `wall_hit` (impact), `car_hit` (impact, car id), `respawn`, `horn` (-1). Trick ids and names are in `sim/tricks.js`.

Score: a drift round a crossing or through a drift gate adds 1 to the multiplier (up to 10) each time; the last 8 crossings that paid do not pay again. Any other trick adds 1 only its first time in a combo (checks and slide spins count as one trick for this), and its repeats halve, except drifts worth 350 points or more, which pay in full. Drift points grow with angle, time and the square of speed. A combo banks after 1.8 s of plain riding, or 4 s after a gate; small drifts do not restart that clock. A bail pays the combo without its multiplier. `pending` is the open combo before the multiplier.

Drift gates (`modes/gates.js`): laid from the route and road data, about 65 m apart on straights, both posts on the street. One-way streets: left and right in turn. Two-way streets: your own side, by the kerb and by the centre line in turn, and every fourth gate is gold: in the oncoming lane, worth double, and skipping it does not break the chain. Sliding through pays 200 x chain (up to 10), some boost, and a burst on release. `mode.gates` is `{ n, s, x, z, h, side, gold, state }`.

Flats and climbs (`modes/climbs.js`): `mode.climbs` is `{ n, s, e, rise, up, marks }`, worked out in `create()` from the route and `world.surface`, so it is not saved. The hill run, race and group run have it, other modes leave it out. `status.cue` is a short line for the HUD ("Uphill ahead: carry your speed"), and `marks` are arrows on the street 40, 30 and 20 m before each stretch.

A fallen skater gets up where they lie, on the street or off it. `respawn` puts them on the nearest street, and only happens in the bay, wedged in a wall, or on the reset button.

Cars pass through a skater who is down, and for `safeT` ticks (2.5 s, longer while still inside a car) after getting up, a respawn or a standing `place()`. Drawing code can blink the skater while `s.safeT > 0`.

**Drifting is the core skill** (George, 2026-12-22): holding `SLIDE` through a corner should be easy to start, fun to hold, steerable, and the main source of points and boost. Angle, speed, duration, linking left to right, and near misses all pay. Ollies, spins and grabs stay as extras.

`state`: 0 ride, 1 air, 2 slide, 3 manual, 4 bail, 5 stopped, 6 blocking.

## 7. Traffic (owner P2-A)

A city-wide 10 Hz car-following simulation stepped identically by everyone, not streamed. Every car always exists somewhere: trips start and end at home bases, so nothing appears or disappears in view.

```js
const traffic = createTraffic({ graph, session, world, routes }) // routes = loadWorld().routes; without it there are no buses and cars spread evenly over the city
traffic.step(orderedEvents)               // one 10 Hz step
traffic.n; traffic.view(i, alpha, out)    // out: { id, x, y, z, h, speed, braking, kind, held, honk, signal, parked }
traffic.near(x, z, r, outIds)             // lowest id first, cars parked indoors left out
traffic.save() / load() / hash()

// people in junctions, for blocking and NPC skaters
traffic.heldAt(node, out)                 // { cars, waymos } stopped at the lines because someone is in the junction
traffic.approaching(node, 40, 4)          // nearest car within 40 m or 4 s: { id, kind, edge, dist, eta, x, z }, or null
traffic.light(node, edge)                 // 0 green, 1 yellow, 2 red, -1 no signal, for that street arriving
traffic.occupy(who, node, blocking, x, z) / vacate(who, node)  // only for people simulated the same way everywhere (NPCs, who >= 1e6); players send events

// shuttle buses, two on a loop beside each hill run
traffic.lines[l]                          // { id (route id), route, loop, stops: [{ x, y, z, h, road, s, end: 'low' | 'top' | '' }] }; x, z are on the sidewalk
traffic.buses; traffic.bus(b, out)        // out: { id (car id), line, stop (next, or standing at), open, x, y, z, h }
```

- `signal` is -1 left, 1 right, 0 none. `honk` is true for a driver creeping or running out of patience. `held` cars are the ones stopped at the line by a person.
- Someone counts as in one junction at a time. `BLOCK_OFF` leaves them standing there until `VACATE` or the next `OCCUPY`. `who` must be a number. For events it is the sender (`from`). The one exception: `OCCUPY` and `VACATE` may name a skater of the sender's own crew (`npc/pack.js`) as `player`, id `2e6 + 16 * from + k` with `k` 0 to 15; any other `player` is ignored. When a player drops out, the relay vacates them and their crew.
- `x, z` in `BLOCK_ON` is where the blocker stands; without it, traffic assumes the middle of the junction. A driver who loses patience creeps through only if their path clears that spot, and otherwise waits or finds another way.
- Junctions close together act as one box: a person in any of its nodes stops cars at every line into the box.
- `OCCUPY` alone also makes cars wait, with the same 12 s of patience. A car that can no longer stop on that slope and wetness drives on. Send it about a second before the skater reaches the junction for cars to have a fair chance.
- 78% of cars live within 600 m of the hill runs, so streets there are busy and the rest of the city is quiet.

`kind`: 0 car, 1 Waymo, 2 bus, 3 van. Density: None 0, Low 300, Medium 900, High 1800 cars (starting values, tune by measurement).

Players never touch traffic state directly. They change it only through these ordered junction events, so all clients stay equal:

`OCCUPY {node}`, `VACATE {node}`, `BLOCK_ON {node, edge, x, z}`, `BLOCK_OFF {node}`. The player is always the event's sender, `from`.

`modes/block.js` sends these for every skating player. `PASS {node, at}` is one more ordered event that traffic ignores: its sender rode through a blocked junction they entered at tick `at`. A relay should send `VACATE` for a player who drops out, because a Waymo waits for ever.

A hit between a player and a car is resolved on that player's device only and changes the player, not the car.

### On a level outside the city (`traffic/climb.js`)

There `parts.traffic` is `createClimb({ graph, session, world, run, per5 })`: only cars that come up the run, with the interface above (no lines, no buses, kinds car and van). `run` is the longest run in the level's `routes.json` that shares a stretch with the chosen one (`runOf()` in `world/level.js`); a spot on the map counts as the road nearest to it (`roadFor()`). Online it is `data.run`, the longest of all, as everyone there has the same cars; the crowd is each player's own and still keeps to the chosen road, and the bumper car is not offered where no car comes.

- `traffic.set(cars, at)` is the player's setting, 0 to 100 cars every five minutes on average, with random gaps; `traffic.per5` reads it. `traffic.floor(cars, at)` asks for at least so many while an event needs them, 0 ends it, and does not touch the setting. Both work at once in the running city: within `SIGHT` of `at`, the player, no car comes or goes.
- Fair to somebody coming down fast: cars keep to the outside of their own lane, go no faster than lets them stop in half of what they see, and `traffic.unseen(x, z, vx, vz)` names the car that is about to be met and is still hidden by a bend. `modes/util.js` then emits `HORN` for it, 3.6 s ahead at most.
- `crowd.set(name)` takes a name in `FULL` (`npc/crowd.js`): none, light, medium, large, event. None is nobody, at once. `crowd.floor(name)` asks for at least that many while an event needs them, as `traffic.floor` does for cars: a mode says so in `meta.crowd` (the film car: light). Event is as many as every level had before there was a choice, about 40 to 55 people met a minute at 45 mph; the others are shares of it. With `run`, the crowd rides the level's own road to the end of the run.
- `partner/` is somebody to skate with (`company: 'rider'`; on beta, `?feat=-company` leaves it out). `rider.js` rides by the player's own rules: a simulated thumb, `readWish`, `sense` and sim2. `worker.js` lets him ride up to 15 s ahead in the background, and `lead.js` takes back a corner he gets wrong while nobody has seen it. The last 3 s before the picture never change. `index.js` puts the finished ticks into a body of the player's kind. He is only drawn: no score, no collision, not in the hash, not online, not in clips. How he was made: `tools/calibration/RIDERS.md`.
- `open/hilltop.js` holds the choice, `{ traffic, crowd, company }`, in `localStorage` under `deathfog.hilltop`, and shows the panel at the top. `apply()` puts it on the city that is running, at every start and when the panel closes. A host could send the same object to a crew; `hilltopOf(o)` makes any object safe.
- Clothes as cloth (`&feat=-cloth` for without): `createEntities({ fabric: true })`, and `setAir({ wx, wz, rain })` with the same weather object as `fx.setWeather`, read every picture; `null` is a light breeze. `F.cloth` tells the skater page, which then offers Windbreaker, Open jacket, Fabric (`kit.fabric`), and for top and bottoms how close they sit and what holds their edges (`kit.fit`, `cuffs`, `hem`, `legfit`, `ankles`; `FORM` in `render/garments.js`; anything unknown counts as baggy and open), a neckline and lengths (`neck`, `sleeves`, `toplen`, `rise`, `leglen`, `shape`; `null`, the start, is as the garment is cut, and another garment sets them back to that: `usual` and `RECUT` in gear.js). With `F.cloth` the Look tab is the clothes editor (`open/rack.js`, the same one as in the clothes playground), and outfits a player saves are in localStorage `deathfog.outfits` (`open/outfits.js`: also the ready-made ones and the code to hand one on, which goes through `cleanLook`). Drawing only: nothing of it is saved, sent or read by the ride, and after a jump of more than 6 m the clothes start afresh. To see a storm on a dry day: `&storm=1` in San Francisco, the weather Storm on a level.
- `open/outlook.js` holds the weather and the time of day of a level, `{ weather, time }`, in `localStorage` under `deathfog.outlook` (beta, `&feat=-outlook` for without). The Overworld and the panel at every place to drop in read and write the same choice; both begin at `real`, the forecast and the hour there now. It is for the eyes only: nothing of it reaches the simulation, so online everybody has their own. Clouds come from `clouds/madeup.js`; the hour is found by the height of the sun (`momentOf`) and set again at each start. San Francisco always has its real weather.

### NPC skaters (`npc/skaters.js`)

One pool of slots per bus line: a skater comes out on a sidewalk, drifts down the run, queues at the `low` stop, boards, and is gone when the bus opens at the `top` stop. Numbers follow the game hour and the wetness of the run's streets. No lines (no `routes` given to traffic) means no skaters.

- With `crowds` (beta, `&feat=-crowds` for without; never online): runs whose `low` stops are within 30 m (`SAME_KERB`) share one queue of at most 6. Whoever arrives to a full one goes indoors beside the stop (`NPC.HOME`), so a long wait for a bus does not pile people up.

- `n` is the pool size and does not change. `view(i, alpha, out)` fills the fields of a `body.s` that drawing needs, plus `id` (1e6 + i), `npc` (the `NPC` phase), `riding` (boarding or aboard a bus) and `hidden` (nobody to draw: free or aboard; `x` and `z` are then 1e9).
- `near(x, z, r, out)` gives indices for `view`, lowest first, hidden ones left out.
- A skater calls `traffic.occupy(1e6 + i, node)` shortly before each junction and `vacate` after it.

### Skaters on every other street (`npc/crowd.js`)

- `createCrowd({ graph, session, world, traffic, size, crowds, run })` keeps `size` skaters (`CROWD`: 24 on phones, 32, 40) around one place: the player, or what the map looks at. `step({ x, z, vx, vz, h })` runs after `npc.step` in a game (`parts.crowd`) and from `city.advance(sec, at)` on the map, so the same people are there on the way down.
- With `crowds`, groups come in the sizes of `GROUPS` (mostly 2 to 5, now and then 8 to 11); rarely one of 20 to 30 rides by one behind another (`PARADE`), in places of its own, at most one at a time and one in 10 minutes. They hang out near an upper corner, roll down street by street (only streets that fall, of class 0 to 2, never against a one-way), and at the bottom step off. Within 240 m of a shuttle stop they walk there, wait and get on by the front door (at most 3 of them to one place, whichever runs stop there); elsewhere they rest on the kerb.
- **They are this device's own.** Traffic, junctions, `npc` and every scored mode never see them, they are left out of `game.hash()`, and players online each meet their own. They read cars to keep clear of them, and cars do not brake for them.
- `modes/follow.js` does see them ("Film them"), through `together(npc, crowd)`. That is why `game.save()` holds the crowd: a saved ride plays back exactly. A ride saved without one plays back with nobody.
- `view(i, alpha, out)` is a `body.s` as in `npc.view`, with looks and `move`, `act`, `rise` (docs/game/ANIMATION.md, "On foot"). `near(x, z, r, out)` works as in `npc`.
- `render/crowd.js` draws them, nearest first within 210 m, and draws fewer while pictures come slowly. That never changes the simulation.

## 8. Blocking rule

- **Starts by itself** when a player skater is inside a junction, has been under 0.3 m/s for 0.3 s, and a car on one of its arms is within 40 m or 4 s.
- Gesture: raised palm for a normal car, middle finger for a Waymo. Mixed queue: whichever car is nearest.
- While active, cars on every arm hold at the line. A normal car waits up to 12 s and then creeps and honks. A Waymo waits as long as the blocker stands there.
- **Scores only when another skater** (player or NPC) enters the junction above 3 m/s, leaves by a different edge, and at least one car was held at that moment. Blocker gets 500 x multiplier, passer gets 150. Waymo held adds 1 to the multiplier, each further passer in the same block adds 0.5, cap 5.
- The same passer counts once per junction per 20 s. Blocking alone scores nothing.
- "Held at that moment" means at any moment of the ride through, so a driver who runs out of patience behind the passer still counts. The block must have started before the passer entered. A fall inside, a respawn into it, or riding a bus through does not count. A junction needs three streets.
- The hand stays up for 3 s after the last car, and comes down when the skater pushes off or turns.

```js
const block = createBlock(ctx, player)   // modes/block.js; ctx as for a mode, player from createPlayer; skaters only
block.step(tick, input)                  // every tick after the body's step, also after a finish
block.fill(status)                       // "Holding 3 cars, next skater ×1.5" in status.goal when the mode leaves it empty
block.gesture; block.stats               // 0, 1 palm, 2 finger; { let, passes, points } for a finish panel
block.save(); block.load(o); block.hash(h)
```

- The passer is whoever sent `PASS`: only `from` counts, never an id in the payload. **The relay must set `from` itself from the connection and overwrite anything a device puts there**, or one device could pose as many passers.
- The passer's device sends `PASS`, and every device judges it at the same tick from the ordered events and traffic alone. NPC skaters send nothing: the blocker's device watches them with `npc.near` and `npc.view`, which must set `riding` for anyone on a bus.
- `BLOCK_ON` is emitted again when the gesture changes. `body.s.aim` is the heading to the car, for drawing only.

## 9. Events and network (owner P4-A; loopback from P1-A)

All ordered events go through `net`, even in single player (`loopback.js`), so a mode never knows whether it is online.

```js
net.send(type, payload)      // discrete event
net.onOrdered(fn)            // fn({ seq, tick, from, type, payload }), same order for everyone
net.pose(body.s)             // called each tick, sent at 10 Hz
net.peers(tick, out)         // interpolated remote players, 150 ms behind
```

- The relay stamps `seq` and `tick = now + 30` (500 ms, `RELAY_DELAY`). Everyone applies the event at that tick.
- Pose packet: 25 bytes, 197 for a body with `s.figure` (the new skater; `packBody` in `net/protocol.js`), and 301 while he is down in a fall of `skater/fallen.js`: how much of him it is and 17 joints, at the end of the figure. In a message of several poses the length is one byte, and 255 stands for those 301. A figure that grows needs a new `FIGURE` and `PROTO`. Between two of them `F.blend` mixes the figure; `F.dress(p)` turns it into a pose. A finished run says which skater rode it (`skater`; 3 is the realistic one with those falls), and the server replays it with him. Nearest 20 players at 10 Hz, the rest at 2 Hz.
- Late joiners get a traffic and NPC snapshot plus the events since. `hash()` is compared every 10 s and a mismatch reloads the snapshot.
- Online, traffic and NPCs belong to the session and outlive a mode. A mode may start at any tick, so it counts its own time and never assumes tick 0.
- `net.player` is 0 offline and 1 or more online. `net.peers` fills in what drawing needs, with `id` 3e6 + player and `name`.
- Runs are checked by replaying the input log and event log in Node. This only works if a mode's `result` and `hash()` come from inputs, ticks, ordered events, traffic and NPCs, and never from `net.peers`.
- Details, message formats and limits: [NETWORK.md](NETWORK.md).

## 10. Factories, events and frame data (owner P1-A)

`app.js` and `wire.js` call these and nothing else. A stand-in for each lives in `site/v3/game/stubs/`, so the page always boots. Open `game.html?real=city,hud` to try your own file before it is wired, and `?stub=city` to go back to the stand-in.

Constants come from `core/const.js` (`TICK_HZ`, `BTN`, `STATE`, `KIND`, `EV`, `NET`, `STREAM`, `DENSITY`). `VIEW_EX`, `ENTITY_SCALE` and `drawY(y, air)` come from `render/scale.js` (integrator).

**`body.s.y` is the ground height under the entity and `air` is the height above it**, both true metres. Drawn height is `drawY(s.y, s.air)`.

Local events are `emit(type, a, b)` with a string `type` from `EV`. They drive HUD, sound and effects, and never change another simulation. Add new ones to `EV`.

Simulation side (no DOM, no three.js):

```js
loadWorld({ base, district, onProgress })  // world/index.js -> Promise<{ graph, terrain, walls, wet, worldId }>, passed to createWorld
createBody(world, kind)                    // sim/rider.js
createPlayerBody(world, kind)              // optional, skater/player.js: the player's own body where it differs from the pack's (beta). dress(p) goes with it: it gives a drawn or filmed copy of the state its pose back from p.figure. dress(p, style) moves like that skater: fields of STYLE in render/pose.js, from open/gear.js
createScore(emit)                          // sim/score.js -> { on(type, a, b), step(s, tick), total, pending, multiplier, combo, label, bestCombo, tricks, save, load, hash }
createTraffic({ graph, session, world, routes }) // traffic/cars.js; routes = loadWorld().routes, without them there are no buses
createNpc({ graph, session, world, traffic, routes }) // npc/skaters.js; routes = loadWorld().routes, without them they follow the bus's way down -> { step(), n, view(i, alpha, out), near(x, z, r, outIds), save, load, hash }
// every modes/*.js
export const meta = { id, name, blurb, kind, needsRoute, order, density, camera } // kind: 'skater' | 'bus' | 'car'; density 0..3 is the mode's traffic, 2 when left out; camera is the view it starts in ('chase' when left out)
export function create(ctx)                // ctx = { world, graph, session, net, traffic, npc, route, rng, emit, createBody, createScore }
  // -> { start(), step(tick, input), body, score, status, actors, done, result, save(), load(), hash() }
```

Browser side (`base` is the URL of `site/v3/`; every factory may return `ready`, a promise, and `setQuality('low' | 'med' | 'high')`):

```js
createCity({ THREE, scene, meta, world, assets: { buildings, terrain }, quality, base })  // render/city.js -> { update(focus, timeSec), dispose, stats }
createSky({ THREE, scene, camera, renderer, starsUrl, quality, place, night })    // render/sky.js -> { setTime(epochMs), update(), light, dispose, render?() }. night: nightsky.js, constellations and a sky as dark as the place (place: { lat, lon }), beta only, ?feat=-nightsky
createFx({ THREE, scene, camera, renderer, quality })               // render/fx.js -> { update(focus, dt, wet), setFog(0..1), event?(type, a, b, s), dispose, render?() }
createRoads({ THREE, scene, graph, world, quality, base })          // render/roads.js -> { update(focus, minute), dispose, stats }
// skater(p) reads the fields of section 6 and never writes them; poses, stance and falls: ANIMATION.md
createEntities({ THREE, scene, groundAt })                          // render/entities.js -> { begin(), skater(p), vehicle(p), end(dt), dispose }
createTrafficView({ THREE, scene, traffic, entities, quality })     // render/traffic.js -> { update(focus, alpha, dt), dispose }
createChaseCamera({ THREE, camera, groundAt, roofAt })              // render/camera.js -> { setMode('chase' | 'film' | 'pack' | 'tail' | 'orbit'), reset(s), update(s, dt, { others }), nudge(dYaw, dUp), zoomBy(f) }
createInput({ win, doc, root, isTouch, onPause })                   // ui/input.js -> { read(), show(on), reset(), destroy() }
createMenu({ doc, root, modes, routes, onStart, onResume, onRestart, onQuit, audio }) // ui/menu.js -> { showTitle(), showPause(), showFinish(result), hide(), destroy() }
createHud({ doc, root })                                            // ui/hud.js -> { update(status), event(type, a, b), toast(text), show(on), destroy() }
createAudio({ win })                                                // audio/audio.js -> { unlock(), update({ speed, air, state, onRoad, wet }, status, traffic), event(type, a, b), play(name), setMuted, muted, suspend, resume, destroy }
```

- Feeling of speed (`render/camera.js`): `rushAt(speed)` is 0 up to 1 mph, 0.17 at 15, 0.48 at 30, 1 at 50, and drives the lens, the camera's distance and height, and the shake (none under `prefers-reduced-motion`). `SHOVE` answers each push with the foot, as strong as the speed gained while `s.kick` is above 0. `camera.userData.rush = { amount, vx, vz }` hands it to the wind streaks in `render/fx.js`. Skaters only, in the chase and pack views; drawing only, never read by the simulation.
- `sky.render()` or `fx.render()`, if present, replaces the plain `renderer.render(scene, camera)`; `fx` wins.
- `groundAt(x, z)` is true metres. `focus` is `{ x, y, z }` in drawn space.
- `status = { speed, score, combo, pot, trick, timeMs, limitMs, progress, boost, wobble, goal, wrongWay }`, where `combo` is the multiplier, `pot` the points not yet banked and `trick` a display string. `drift` is null or `{ angle, pts, charge, level }`. Leave out what a mode does not use.
- `result = { title, timeMs, score, bestCombo, tricks, rank, rows: [[label, value]], failed? }`. `failed` is true when a run ended without finishing, so it is not saved as a best. `tricks` is an optional list of `{ name, points }`. `rows` are extra lines for the finish panel.
- Objects handed over each frame are reused: copy what you keep.

`game.html?test=1` exposes `window.__game` for scripted play: `setInput`, `stepTicks(n)`, `render()`, `autoLoop(on)`, `events`, `log()` and more (see `main.js`). `stepTicks` runs the same tick as normal play.

`env.cars` in `body.step` is null or `{ n, id, x, z, h, speed, halfL, halfW }` (arrays, first `n` used) for cars within 40 m, in `traffic.near` order. `world.minute` counts minutes from the start of the wetness file and is set before a mode starts and at each tick, so `surface().wet` is current.

In a hill run `RESPAWN` puts you back on the route where you left it; elsewhere the body goes to the nearest road. `game.save()` and `load()` cover the tick, waiting events, network queue, traffic, NPCs and mode, which is what a late joiner needs.

One tick, in this order (`core/game.js`): `net.step(tick)` delivers ordered events due at this tick; every 6th tick traffic then NPCs step; then the mode steps the player. `net.step` is the one addition to section 9.

Skating modes start from `createSkater(ctx)` in `modes/skater.js` (`createPlayer` plus blocking), and call `p.block.fill(status)` last. Bus and car modes use `createPlayer(ctx, kind)`. A car about to hit a skater emits `HORN` with its id.

**Holding the game in another page.** `createGameApp(options)` in `app.js` gives `{ start, title, pause, resume, stop, dispose, frame, draw, resize, phase, body, game, camera, scene }`; the options are listed at the top of that file. The page calls `frame(now)` itself. Parts that are passed in (`renderer`, `F`, `data`, `world`, `buildings`, `meta`, `session`) are used as they are and never freed by the game. `start` takes a `routeId` or a ready `route` from `makeRoute`. A passed-in `session` has `start({ mode, route })` and `pump(active)` like `net/online.js`, so a city that is already running carries on at street level. `stop()` hides everything and goes silent until the next `start`. With `onExit`, "Main menu" stops the game and calls it.

### The open world

Mode `roam` (`modes/roam.js`) is the base state: your own skater, any street, no clock. Everything else is an activity in the world.

```js
createActivities({ world, routes, traffic })  // world/activities.js -> [{ id, modeId, name, kind, x, y, z, h, reach, near, route, level, place, line }]
activitiesAt(list, x, z)                      // what can be joined there: everything at the nearest place in reach
app.start({ modeId: 'roam', route: spotRoute(x, z, h) })           // land on a street (spotRoute from modes/roam.js)
app.start({ modeId: 'roam', route, activity: 'race:potrero' })     // go straight into an activity
app.start({ modeId: 'roam', route, goal: 'top:potrero' })          // be guided to a place (an activity's `place`); '' for none, left out to keep the last one
app.start({ modeId: 'race', route, street: true })                 // a mode at once, that ends back on the street
createWayfinder({ world, buses }).aim(q); .from(x, z)              // world/wayfind.js: the way there -> { points, head, dist, climb, down, line }
mode.board(line); mode.skip(); mode.ride      // roam only: the bus up a hill; ride is 0 on foot, 1 waiting, 2 aboard
createCitySession({ F, data, world, minute, density, seed })       // net/city.js: one running city, start() and pump() as in net/online.js
```

- `kind` is `hill` (hill run, race, group run), `film`, `bumper`, `bus` (drive one), `ride` (be a passenger; `modeId` is empty) or `up` (levels: the car back to the top). Activities with the same `place` share one marker. A new mode joins the world by being added to this list.
- `createActivities({ .., level: true })` (levels in `tracks/`): every event is offered at the top of each run, from the list and the road alone, so a new level needs nothing. Hill run, race, group run, film a friend (`modes/film_friend.js`, hidden from the mode menu), film car and bumper car. What differs there: the film car takes somebody from the crowd (`parts.crowd`) on the chosen run; the bumper car's `meta.cars` is the least traffic while it lasts (`traffic.floor`), and it is put back on the road after 1.2 s beside it; on runs over 3 km the first three rivals stay within 200, 130 and 70 m of you. `tests_js/game/level_events.test.mjs` tries them on every level in the catalog. With friends a real friend is filmed instead (`film_friend` in `modes/together.js`); online on levels: NETWORK.md, "Levels".
- The way back up is a car, everywhere (`kind: 'up'`, `modes/drive_up.js`), in San Francisco beside the bus: `world/endzone.js` puts a row of parked cars near the end of every run and leaves them in `world.endZones`. They stand where cars can really park: along the kerb of a street with a measured width, by the city's own rule (`kerbs()`), in a pull off of the laser survey (`world.pulloffs`), else on a level shoulder, and behind a guardrail only where there is nothing else. All but the one you take are solid: `createParking(world, routes, only)` with a fixed list on a level, `createParking(world, routes, null, zones)` beside the city's own cars. In the city arrows lead up by streets a car may take (`createWayfinder({ world, car: true })`). The drive has `skip()`, called by the page like roam's, and ends at the top of the run last begun (`toTop()` in `app.js`), as does "Back to the top" on Pause. To share it with a crew, take `hidden` off its `meta` where a level is played: it is then an event like any other in `open/match.js`, each friend in a car of their own.
- A road, San Francisco's too, may have checkpoints: places to drop in, to end a ride, and to drive up to. `routes.json` then has a run for each with every one below it, `runs: [{ id, name, of, from, to, a, b, .. }]` beside `routes`: `of` the road's id, `a` and `b` metres down it, no `poly`. `loadStreets` cuts them out (`world/runs.js`) and lists them after the road, each a route like any other, and adds their hash to `worldId`. `choices(routes, run)` gives the drop-ins and ends to choose from. Every checkpoint but the top has parked cars (`world.endZones`), and `drive_up` goes to any checkpoint above them. The catalog lists a road's `checkpoints` with their places, for the map. Best scores belong to a run's id, so an id is never given to another run. One traffic and one crowd serve all: `data.run` is the longest. San Francisco's runs are in `game/data/runs.js`, because its measured streets bring a `routes.json` of their own; its checkpoints are in `game/data/source/level.toml`. What belongs to whole roads only (bus lines, the lines on the map, the film and bumper cars) skips every route with `of`. `from` and `to` carry `found: true` when no person chose the checkpoint (stops.py): its parked cars are the only thing to see on the street. A checkpoint chosen by hand has one ring and one column, at its cars (`pairs`, `quiet` in world/activities.js). At the cars one drives up or rides on.
- `offRoad(world, x, z, y)` in `world/endzone.js` is how far somebody is past the road and its curb (the 3 m flat strip), in metres. `ui/message.js` says so after 3 s, on levels only, on a board or driving back up; never in the end zone, or over a menu or a result. The warning sits across the top of the screen, and a tap on it (the strip at least 15% tall, but for its buttons) is Reset, as is one on Stuck. The same part warns of a vehicle stuck on the gas and says how to drive as you get in.
- **Getting out:** the modes at the wheel (`car`, `film`, `bus_line`, `bus_crazy`) have `leave()`, called by the page between ticks: the round ends with what was earned as its result, without a time and `unchecked`, as the way out is not in the controls the relay replays. False when nothing has begun; the page then only puts you back on your board. `roam.off()` leaves the bus you ride on. The bumper car, like the buses, puts itself back when it is stuck on the gas (`wedged`).
- **Scores:** every number is in `sim/points.js`, which imports nothing. `scores.html` shows them all, read from that file; a new number needs words in `scores.js`. A change reaches the relay with the same release, and does not touch bests already kept.
- An activity started from the street returns to it: finish and pause then offer "Back to the street", which puts the skater where the activity ended, facing downhill. Leaving roam calls `onExit`, or shows the opening screen.
- Finding the way follows the gravity rule: a metre pushed uphill costs as much as 80 m of street, so a hill above you is reached from the nearest bus stop. The way ends at a stop (`line` is the bus to take, also across town) or at the goal. `open/street.js` shows it as arrows on the road, a taller column of light over the goal, and a line at the top with the distance. No simulation reads it.
- The pause screen no longer jumps to a hilltop. It goes up to the map in the weather app, or lists places to be guided to on `game.html`.
- Traffic, buses and NPC skaters carry on between games in one city, at Low density unless a session is passed in.
- `board` takes a bus that is already climbing, so there is seldom a wait. A passenger is not on the street: not drawn, not sent to other players and not in any junction. They get off where the run starts.
- `board` and `skip` are called by the page, not by inputs. This is allowed because roam has no result and is never replayed.
- `open/me.js` keeps the skater in `localStorage` under `deathfog.me`: jacket, board, counts and last place. Stars come from the saved bests and goals (D 1 to S 5 per activity and hill, 1 per goal) and unlock colours.
- `game.html?menu=modes` shows the old list of modes, for tests.

### Filming from your board

`modes/follow.js`, run by `roam`. A rolling NPC skater who has stayed within 22 m for about a second is offered (`mode.film.near`). `film.ask()` and `film.stop()` are called by the page, like `board()`. Three in four agree, chosen from the session seed. Framing is `modes/shot.js`, shared with the film car, and needs no input. Real players will be asked by direct relay messages (`ask(target)`, `answer(to, yes)`, `end(target)`), kept out of simulation state; not built.

### Clips

Every take, from your board or from the film car, becomes a clip to watch, trim and share. So does your own ride, with Save in the pause menu (beta only, by the same switch `clipCam`). One screen plays them all, and Clips lists them as Your rides and Filmed by you. Nothing of this feeds the simulation.

- The camera is real: `render/lens.js` puts it in the filming skater's hand (`entities.lensOf(id)`, where the arm was drawn) or on the film car's hood, and points it at the middle of the filmed skater's drawn body.
- The player can change how a clip was filmed afterwards, because the camera is only played back: `CAM` in `render/lens.js` has the choices (zoom auto or fixed, the lens, follow the skater or not, how far they may drift from the middle). They are kept with the clip as `clip.cam`; a clip without it is locked on, with auto zoom. Beta only: `clipCam` in `site/v3/app.js` is the one switch (`?clipcam=1` on `game.html`), and without it `clip.cam` is not read.
- `core/clip.js` records what was drawn, not the inputs: filmer and filmed on every tick, everybody near them ten times a second. A mode is filmed when it has `filming` (true while the camera runs), `subject(out, alpha)` and `worth` (0 to 1, how good the shot is). A take shorter than three seconds is dropped.
- A clip carries its own list of fields (`keys`, `v: 1`), so changes to the physics do not change it. The city, light and weather are today's when it is played.
- `open/cinema.js` plays it back in the page's own city (phase `clip`) and makes the video: one drawn frame at a time through `ui/video.js` (WebCodecs) and `ui/mp4.js`, 30 frames a second, no sound. `ui/clip.js` is the screen, `ui/clipstore.js` keeps the last six you filmed and the last six rides on the device. A video is at most two minutes.
- Your own ride: `core/reel.js` records you on every tick you are on your board, and everybody near you ten times a second, for the last ten minutes. A ride begins where you were put on the street (more than 60 m in one tick); a fall or a while in a car is a cut in it. Finished parts of ten seconds are packed by `core/table.js`, about 20 KB a second. The clip has `own: true` and `parts`; `openRide` gives it the rows of any other clip, with the skater to watch in `me`.
- A slice (beta only, switch `slices`): your own ride also keeps what was asked and what his body did on every tick (`core/why.js`: thumb, intent, balance, load on hands and feet, wind-up, muscles, wheels), and his whole state every ten seconds. "Cut a slice" on the clip screen saves four seconds each side of the moment shown, or the trimmed stretch when that is under ten seconds, as one file (`open/slice.js`), for the form check page ([PLAYGROUNDS.md](../PLAYGROUNDS.md)). Nothing leaves the device by itself, and nothing of it feeds the simulation. New fields go at the end of `WHY`; all is read by name, so old slices still open.
- `clip.cam.view` is `film`, `third` or `orbit`. `orbit` goes along at the side the player turned it to (`turn`, `rise`, `dist`, measured from the skater's way, which is evened out so that carving does not swing it); a finger on the picture leads into it from any view (`orbitFrom`). Where they turn back on their own line (a rewind in "every try") it stays on its side (`wayAt`). It stays in front of houses, and is in before one comes, because the film knows what follows (`roomAt`: the same at a row wherever one comes from, so a pause moves nothing). Whoever stands in between is not drawn, the filmer included (`hides`; cars and buses by their size, `blocks`). A finished video stays when the camera is moved: the screen then also offers Make again. Third person, and `film` for your own ride (a filmer `ahead` or `behind`), are cameras nobody held: `rigOf` in `render/lens.js` carries them along the skater's own line, so they stay on the road. Lens, zoom, follow and movement work the same for all.
- A clip knows where it was made (`world`, `worldName`, `ground`, and `page`, the way back). The city has more than one ground: a clip from the other one is stood on this one. Elsewhere it is offered with "Go there and watch", which opens that page with `?clip=<id>`.
- Friends (ids from `PEER_ID` on) keep their figure ten times a second and their look once (`clip.looks`); `wear` in `game/app.js` puts them back. Whoever films in an event with friends leaves a clip too: `match.camera` in `open/match.js` stands in for the mode there, because only the connection knows where a friend is.
- "Share ride file for a problem report" in Settings gives the input for input file of `core/ride.js`.
- A ride with rewinds in it (`clip.back`) shows its best take or every try: "Show" in the camera's rows. How, and going back in time itself: [REWIND.md](REWIND.md).
- Where the browser has no video encoder the clip can still be watched; the Share button is not offered.

### The way down a run

One system marks every run; nothing is placed by hand, so a new run in `routes.json` is marked too.

- `open/lead.js` lays the line over the run's streets and finds the corners where a rider could go wrong: sharper than 45 degrees, or slighter where another street goes straighter on. `createLead().look(s, dt)` says where the rider is on it and which corner is next.
- After a wrong turn it asks `world/wayfind.js` (`aimRun`, `back`) for a way to rejoin the run, further down if that saves a climb. A way with more than 10 m of climb is not offered; the reset button is named instead.
- `render/lead.js` draws the line, which turns into arrow heads 45 m before a corner, and arrow heads across the wrong street. `ui/lead.js` puts the next corner into words.
- It is on in hill run, race and group run, and in `roam` when you came down at the top of a run, until you set another goal or have left the run for 12 s.
- None of it is read by a simulation. What did change there is `modes/along.js`: after a wrong turn, progress goes on from wherever you ride onto the run again. Street left out, less what you rode meanwhile, goes on the clock at 3 m/s, slower than anyone rides, so a shortcut never beats the run; race places count it too. Gates passed by count as missed.

## 11. Tests

`node --test tests_js/game/*.mjs` must pass before every merge, plus `node --test tests_js/*.mjs`. Rendering is checked with a screenshot from headless Chromium. Its frame rate means nothing (software rendering), so report draw calls and triangles instead.

## 12. The city view (`site/v3/city/`)

The weather app and the game are one page and one map; there is no play area. All of San Francisco can be skated, and only the player's own tap on Map goes back up. `app.js` makes the city view on every visit, right after the first picture (`cityView()`). The Skaters button shows and hides what moves on the map (traffic, buses, skaters and the pins); the map itself, and zooming in to land, do not change with it. The choice is kept on the device. `?street=0` leaves the city view out.

- `guide.js` is everything you read and tap from above: the button (Start skating, All modes, off), the pins and the ring on the road where you would land. There is one way down, the button, and the line under it says from where. A tap on a pin, a street, a skater or a friend only chooses that start (`choose()`); a second tap on the pin, or one beside the streets, lets it go. With nothing chosen it is the top of the run picked in the app's route picker, and else the middle of the map. After coming up from the street the button is Keep skating, until something else is chosen or the map moves. A card opens at the bottom only for places too close together to tap and for what friends ask, and the bar and the weather make room for it. All modes starts a mode at once on the picked run, as a shortcut for testing. The film and bumper cars have no pin: they are met on the street.
- `ground.js` is the one ground: the game's height files, read in the first load. The map's terrain, the feet of the buildings, `terrainH` and `world.terrain` all come from it, so nothing has to move later.
- `join.js` works in two steps. `createCityView` gives the map its look and detail (`oneworld.js`). `wake` then starts the running city and the way down, in bites of about 12 ms so the map stays smooth; `CL.awake` resolves when it can be joined. From more than 3.5 km away the city moves in ten steps a second, to spare the battery. It runs the rest too: taps on the map, the way down and back. `app.js` hands it the camera (`CL.frame(ts)`) while `CL.holds` is true, then draws as always. `CL.street` is true only while you play.
- The running city is `game/net/city.js`, one `createCitySession`, moved with `advance(sec)` while you look from above.
- Every way down but All modes is `start({ modeId: 'roam', route, goal? })`: you land as your own skater and travel to what you want to do. Pins come from `game/world/activities.js`, one pin per `place`.
- Coming back up, the map is over the place the player skated to, so dropping in again puts them back there. Zooming in lands only while the map's own controls have the camera: not while a live bus is followed or during the fly-along. Going down closes a followed bus (`BUSES.unfollow()`).
- `weather.js`: the app's wetness, fog and time in the game's terms. The columns of `live/day*.u8` are the graph's `wetCol`.
- `flyover.js` is the flight down a run (the skateboard button beside the route's name): a line about 12 m over the street, round tall buildings, with a crew of life-size skaters ahead of the camera (`host.crew()`, drawn by `above.js`). The camera is the map's, so street detail and traffic follow the point it looks at. A tap, Exit or Esc rises back to the map (`endFly()`); Skate here lands on the street below (`dropIn()`).
- `trail.js` keeps a small record on the device: where the player is, sizes, frame rate and errors, every 5 s and when the page goes away. A new version of a hosted page, a phone short of memory or a lost picture can load the page again during a ride. If the last visit ended on the street within the last half hour, `goBack()` in `app.js` keeps the loading cover up and `CL.back()` puts the player on the same spot in `roam`; the map is not shown. Only the player's own tap on Map ends that. Two short-lived tries in a row and it gives up. `whyEnded()` names the cause, and the game app's `notes` option puts the record in the "Save this ride" file as `trail`, with the ride that was cut off (`recent()` of the game app) as `trail.ride`.
- `levels.js`: each run in `data/routes.json` is a level, with the bus line that goes back up. Every level starts high and ends low. `spotRoute(world, x, z)` is a place to land that faces downhill.
- `above.js`: traffic, buses and skaters seen from above. `arrive.js`: the camera's way down and up.

### One world

There is one scene, one camera and one set of buildings and ground: the map's. The game never makes its own. It is handed the map's `scene` and `camera`, and its sky, city and streets are stood in for by `oneworld.js`, which adds to the map what you see from close by:

- **Buildings** keep the map's instances and boxes and get the game's walls, windows and night lights. Each shader holds the look from above and the look from the street, and `uMap` mixes the two by camera height (1 from above, 0 on the street). To improve how the city looks, change these shaders; do not add a second model.
- **Ground**: the map's own terrain, pressed down under the street surface where there is one.
- **Streets** come from one source, the graph in `game/data/roads.bin`, whose surface is the one you ride on. `loadStreets` (`game/world/roads.js`) reads it once for everybody.
  - `city/streets.js` draws the whole city from the first picture, in one mesh: true width, but never thinner than a few pixels. `game/render/roads.js` builds 500 m tiles with kerbs, paint and sidewalks near the focus, below about 1500 m, and tells it (`setTile`), so a tile is only ever drawn by one of them. Add no other street layer.
  - Weather (wetness, sunshine, road temperature) is the colour of the street, not a layer. Grey means no data. "Street weather" in Layers turns the colours off (`setPlain`, kept in `df-street-weather`): every street is then that grey, near and far, through the one `uPlain` value both street shaders read. Both also read the colours from one small texture (`game/render/streetweather.js`): the two hours around the clock, each spot the mean of the columns within 55 m, so streets that meet or overlap agree. The figures people read (`fillWet`, `wetAt`, `runColumns`) are the unsmoothed columns. Close up it fades into asphalt.
  - The runs are one strip inside their street. Runs that share a street lie side by side in it, in the order of `routes.json`; a chosen run takes the whole strip. The strips fade out between 350 and 80 m.
  - `ribbons.js`, `ribbons2.js` and `roadnet.js` are no longer used by the page. The files `data/ribbons.bin` and `live/ribbons_city.bin` still say which column of the weather files belongs to which place (`wetCol`), so the live job keeps writing them.
- Lamps, trees and parked cars are built around the point you look at, like the detailed streets.
- **Weather and time** are the map's, at the moment the map shows, also in a past night (`createStreetAir` in `weather.js`). The map's own fog volume stays on down to the street wherever there is fog within 5 km, with a thin haze over it; with no fog around it is not drawn at all. Wind moves the wisps and trees, low cloud greys the sky and softens the sun, rain falls when the hour has rain. The game's invented fog banks are for the separate game page only.
- **People and vehicles** are one set of models (`entities.js`), from above and on the street.
- `water.js`, `roof.js`, `lights.js`: water and shore, roof detail, street lamps over the whole city at night.

An activity that ends in the open world (`choice.street`) does not stop the game: `rideOn()` in `game/app.js` shows the result in a line at the top (`menu.showPassing`) and carries the same body on in `roam`, at the same speed and with the thumb still on the stick. The full finish panel is only for the game's own page.
