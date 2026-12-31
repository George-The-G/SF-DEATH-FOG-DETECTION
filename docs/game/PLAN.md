# Death Fog game: plan and status

Purpose: where the game stands, what is being built and what comes next.
Status: current
Last verified: 2026-12-31, at 02fad8a5

What the game is: [DESIGN.md](DESIGN.md). Rules for code: [CONTRACTS.md](CONTRACTS.md). Testing: [PLAYTEST.md](PLAYTEST.md). Multiplayer: [NETWORK.md](NETWORK.md).

**Main goal (George, 2026-12-22):** one city that is both the weather app and a living open world you zoom into with your own skater, where the game modes are activities, with the real bus runs as its major levels, at production quality. Core rules: gravity first (levels start high, end low and roll on momentum, and the bus takes you back up), and one seamless world (the game plays in the app's own map).

## 1. Where it stands

| Piece | State | Tried by |
|---|---|---|
| Streets: joined, smooth, with lanes, signals and stops | landed | tests |
| Drift skating, tricks, score, combos, drift gates | landed | scripted riders |
| City at night, fog banks, parked cars, trees, wires | landed | screenshots and draw counts |
| Traffic, Waymos, shuttle buses | landed | tests, up to 1,800 cars |
| NPC skaters and their bus loop | landed | tests |
| Blocking | landed | tests |
| Eight modes: hill run, race, group run, free skate, crazy bus, bus line, film car, bumper car | landed | scripted players; the first six with a finish reach it |
| Menu, touch controls, drift lesson, ranks, goals, sound and music | landed | headless browser; sound has not been listened to by a person |
| Multiplayer relay, client and run checking | live, with an "Online" switch under Pause that starts off (PRs 125, 131, 132, 134, 135) | 20 scripted players on Cloudflare for 4 minutes: nobody dropped, all finished runs confirmed |
| Gravity check: a level fails the tests if it ends high or momentum runs out | landed | tests |
| Open world: own skater, modes as activities, stars, bus back up | landed | tests, scripted browser run at phone and desktop size |
| Game inside the weather app: living city from above, six runs as levels, zoom to the street and back | landed, [private test page](https://claude.ai/artifact/SehP5PhGm2gjT9yHsCNSFy) | headless browser at phone and desktop size |
| Warnings before flat and uphill stretches | landed | tests |
| One 3D world: the game plays in the app's own map, no swap on the way down | landed | headless browser at phone size |
| Runs picked only at the top of the app; arrows and a light guide you to activities | landed | headless browser at phone size |
| City look from above: night lights, water, roofs, tone by block and neighbourhood | landed | stills at phone size, day and night |
| The map's real weather and time of day on the street | landed | headless browser; not with live weather |
| Landmarks and bridges, city lights through thin fog | landed | stills at phone size |
| One map: the game's city on every visit, finishing a run rides on | landed (the reviewed part of PR 103) | headless browser; George's phone |
| One street surface for the whole city, run lines inside their street | landed (PR 105) | screenshots, 992,342 sampled points |
| Physical skating with one-thumb controls, two sticks as an option | landed (PR 104) | tests, scripted riders on all six hills; George's phone |
| The skater's body moved by the physics, both stances, falls | landed (PR 106) | tests; George's phone |
| Speed camera, push shove, wind streaks | landed (PR 107) | tests |
| Skating, second round: slides from grip and thumb height, swipe pushes, wheels and steering area sliders | landed (PR 112) | tests; George's phone |
| Save this ride, with exact replay | landed (PR 112) | tests; a ride from George's phone |
| Skater's body, second round | landed (PR 110) | tests; George's phone |
| A guide down every run | landed (PR 108) | tests, screenshots at phone size |
| Back on your street after a reload; flyover through the living city | landed (PR 103) | headless browser |
| Clear start button, map markers that never hide each other | landed (PR 114) | headless browser |
| Steps from tuck to standing, brake on purpose, easier flips, kicks like the swipe | live (PRs 115, 120) | tests; George's phone |
| One-thumb buses and cars, scheduled stop times | live (PR 117) | headless browser at phone size |
| Clearer pause menu; less slide dust | live (PRs 120, 122) | simulated browser with an iPhone's edges |
| Filming other skaters from your board | live (PR 121) | tests |
| Clips: watch, trim and share what you filmed | live (PRs 187, 273) | tests, desktop browser |
| Street weather switch: plain roads from above | live (PR 123) | headless browser |
| Skaters on every street, and on foot | live (PRs 124, 127) | tests |
| Trick lessons that show the swipe, hints switch | live (PR 126) | tests ride every path as drawn |
| Publishing in one step, with a check and an undo: [RELEASE.md](../runbooks/RELEASE.md) | in use (PR 128) | the second release |
| Clouds as one sky, with haze from the weather | live | pictures against satellite; not on a phone |
| Laser city: buildings and freeways from the laser survey | live (PR 187) | headless browser |
| Benchmark flight in settings, "How it works" page, playgrounds with a journal | live | headless browser |
| New skater replaces the old one: balance and weight instead of key poses | live (PR 194) | tests; George on beta |
| Slide grabs; any height held in a lean, slow turns as wide as the trucks allow | live (PRs 199, 202) | tests; George likes the second |
| Nose-up pivot; walking and running, with turns at a run | live (PRs 204, 205, 208) | tests; George on the first walk |
| Balancing arms, grabs with names, the held big push | live (PRs 209, 211) | tests; not judged by George |
| Trick practice: Reset, a thumb hint that stays, your own swipes | live (PR 218) | tests; not on a phone |
| Natural crowds, short queues at bus stops, a rare parade | live (PR 210) | tests |
| Shorter menus, a top bar that names the hill, Hide hints | live (PRs 217, 224) | browser at iPhone size |
| Solid parked cars, knocked aside by a fast bus | live (PR 213) | tests; not on a phone |
| Strength limit | live (PR 226) | tests; George on the test page |
| One gesture for 180, 270 and 360 | live (PR 230) | tests; George: "Spins feel great for beta now" |
| One fixed grab cross with quiet names; bigger pushes with counter-swinging arms | live (PRs 223, 231, 232) | tests; not judged by George |
| Skater page: clothes, board, strength and style | live (PR 228) | browser at phone size |
| Smooth street weather; map buttons clear of the bottom bar | live (PRs 215, 212) | headless browser |
| 295,000 trees at every height, real street kinds | live (PRs 195, 200, 214) | headless browser; George on the first part |
| Real power lines and Muni wires | live (PR 196) | headless browser |
| Real speeds for everyone; real street widths citywide | live (PR 273) | tests; widths not judged by George |
| Overworld with four generated roads, end zone, hilltop options and events | live (PR 273) | George on beta |
| Online with friends: names, outfits, crews, shared events | live (PR 273) | George with one other person on beta; not two people on live |
| Tool to build new roads in batches | on George's PC (PR 270) | tests |
| Realistic skater: simulated board and body, with pushes, flips, walking and falls | live (PR 480) | tests; George on beta |
| Swipes that move his body, held checks, calmer wobble | live (PR 480) | tests; George on the second |
| Arms in tricks; top push speed, 20 mph by default | live (PR 480) | tests; not judged by George |
| Seven generated levels from one generator, on measured asphalt | live (PR 480) | tests; George on HWY 35 |
| Ground, color, walls, brush and poles beside generated roads | live (PR 480) | pictures; George on Tuna Canyon |
| Round buildings on generated levels | live (PR 480) | tests, pictures |
| Several drop-ins and ends per road; the level tool; the map glides to a road | live (PR 480) | tests; George: the tool looks a lot better |
| Get out of vehicles, short menus, one message, one scores page | live (PR 480) | tests, pictures; not judged by George |
| One connected body, a real board page, rewind, a camera to try | live (PR 480) | tests; not judged by George on live |
| San Francisco's sidewalks, signs, rails and wires; online on every level and the new city | live (PR 480) | tests; not two people on live |
| Own boards: trucks, bushings, deck, weights, rough road and wheel shape change the ride; WebGPU by default | live (PR 480) | tests; frame rate on a phone |
| Clothes that flap and a clothes editor; storm on levels; night sky; brighter overcast | live (PR 521) | tests; not judged by George on live |
| One trip from the Overworld to the street; one route system with parked-car checkpoints | live (PR 521) | tests, desktop browser |
| Gear decides speed wobble, deck flex, level shoulders, near-miss hand, road tilt | live (PR 521) | tests |
| Save spot, imperial or metric units, steadier loading | live (PR 521) | tests; frame rate on a phone |
| Split screen for four players | beta (PR 455) | George's PC with made-up controllers |
| Bare view: one look for the app and the game | landed | screenshots at four sizes; not read outdoors |

Everything above marked live is on the [live site](https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/), version 0d5c1419a1 since 2026-12-31 about 07:15 UTC (PR 521). New work goes first to [beta](https://deathfog-beta.dgcnpbvrvf.workers.dev/v3/), a site of its own.

Known costs of that release: a road's first loading takes longer (Tuna Canyon on an iPhone: 12 s, was 9), and the wide Bay cloud view above 30 km is gone from the San Francisco map.

### What became of the road problems

| Was, in the beta's road file | Now |
|---|---|
| Centre lines stopped short of junctions | They run junction to junction, tested in all three axes |
| Height steps at junctions | No step over 0.05 m on any of the six runs |
| 107 broken-off pieces | One connected city, islands dropped |
| No lanes, direction or signals | Filled in; signals are inferred, because the map source has none |
| 42 MB | 2.7 MB for the whole city |

## 2. Work now

- **Friends ask for new roads:** they mark a road on a map and send it to George, who builds the batch (PR 520).
- **Wheels on your own board:** new skin and warmth change the grip (PR 518). Wear, with flat spots, coring and wheel swaps, follows.

**Waiting for the next release:** the Overworld loading ahead (PR 525) and crowd skaters standing on the slope (PR 517).

**Parked by George:** falls from slides, two sticks, building fronts and fog that runs over hill crests.

## 3. Next

1. **Fix what George and his friends find** on the live page.
2. **Motion capture** from skating video, once there are clips that may be used.
3. **Later:** activities beyond the six runs, filming and riding with real players, a traffic setting in the city, and room for more than 20 online.

## 4. How work runs

- Pull requests target `claude/project-thread-3tee9c`, never `v3-dev` or `main`: the site deploys from those.
- **New work must not collide with existing work (George).** Own files first. Agree changes to shared or viewer files with the integrator before making them.
- One adversarial review per PR. Tested and reviewed work may go to beta, a site of its own, without asking, and George judges it there; a playground or test page is an option, not a step (George, 2026-12-28). Anything that changes the normal page needs his yes each time.
- Opus 5.6 for simulation, roads, network and integration. Sonnet 5.6 for looks, menus, models and sound. About eight threads at most, and mind the account's usage limit.
- When something major lands, update section 1, DESIGN.md if players notice it, and the roadmap page.

## 5. Needed from George

| What | For |
|---|---|
| The follow camera slider values he likes | The camera's defaults |
| A skating clip of 20 to 30 seconds that he filmed or may use | Trying motion capture |
| Ride videos of Metcalf, Montevina and lower Tuna Canyon that he filmed or may use | Roads with few or no street photos |
| Allow `imagery.nationalmap.gov` in the cloud network settings | Sharper aerial photos for road colors |
| How the live page feels on his phone, with the clothes, the flight to the street and the new graphics | Tuning |
| Two people riding together on the live page | It has only been tried on beta |
| Approval of each release that changes the normal page | Merging into `v3-dev` publishes live |

Outside the game: PR 25, building detail data for the weather app, has been open against `v3-dev` since November. It may help the bird's-eye view, so check whether to use it before anyone merges or closes it.

## 6. Risks

- **Phone speed and memory** with the weather app and the game on one page. A headless browser measured 92 MB of JavaScript memory for the weather alone and 204 MB on the street. Graphics memory was not measured. Only a real phone can show whether that is comfortable.
- **Feel.** Only George's rides can judge it; scripted riders only show that it works.
- **The Pi** runs George's Home Assistant. The relay must not go on it. The installer now only looks unless told to install, and stops on Home Assistant OS (PR 109).
- **Rank limits** in `modes/run.js` only roughly fit the new physics.
- **Cloudflare's free plan.** Memory held with 20 scripted players, but the exact use cannot be read. A busy day can use up the plan.
- **Two kinds of bus** on one map, real and simulated, may confuse people.
- **Usage limit.** It stalled all work from 16:39 to 17:36 UTC on 2026-12-22.
