# Death Fog game: plan and status

Purpose: where the game stands, what is being built and what comes next.
Status: current
Last verified: 2026-12-23 05:55 UTC, at 94dae06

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
| Multiplayer relay, client and run checking | landed, off unless the page is opened with `?online=` | 60 scripted players in a container |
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
| Bare view: one look for the app and the game | landed | screenshots at four sizes; not read outdoors |

"Landed" means merged into `claude/project-thread-3tee9c`. Nothing here is on the live site.

Checked for this update: of 322 tests (game and viewer), 295 pass, none fail and 27 are skipped in a cloud container. The game page downloads 9.0 MB at start, against a limit of 12.

### What became of the road problems

| Was, in the beta's road file | Now |
|---|---|
| Centre lines stopped short of junctions | They run junction to junction, tested in all three axes |
| Height steps at junctions | No step over 0.05 m on any of the six runs |
| 107 broken-off pieces | One connected city, islands dropped |
| No lanes, direction or signals | Filled in; signals are inferred, because the map source has none |
| 42 MB | 2.7 MB for the whole city |

## 2. Work now

George plays the City test page on his phone, and what he says drives this list. A new version of that page reloads it for whoever has it open, so updates are bundled and not published while he rides.

**Skating, second round.** On the test page, not merged: slides chosen by thumb height, pushes as strong as the swipe, sliders for wheels and steering area, "Save this ride", weather switched off for the skating, and the next round of the skater's body. The code is in patches in the project folder until it becomes pull requests. Threads "Build skating feel and tricks" and "Build physics-driven skater animations".

**Showing the way down a run.** PR 108, reviewed, on the test page in a slightly older version. Thread "Guide riders through each run".

**No more sudden jumps out of the ride.** George was thrown back to the map mid-ride. The likely cause is the test page being updated while open; memory is not ruled out. The last part of PR 103 puts you back on the street after a reload and is not reviewed yet. Thread "Join the game and weather app".

**A Pi installer that is safe beside Home Assistant.** PR 109, in review. Thread "Build multiplayer for the Pi".

**The look of the map.** Moving the live map toward video game quality by improving what the app has. Thread "Make the live map look like a game".

## 3. Next, in order

1. **Keep tuning** the skating and controls from George's rides, until he says it feels right.
2. **Gear:** wheels and boards that change the ride, in place of the two sliders.
3. **More life in the world:** activities beyond the six runs, if George wants them.
4. **Gaps in the brief:** film and ride with real players, a traffic setting, NPC skaters beyond the six runs.
5. **Pi relay** with real phones on home Wi-Fi, once PR 109 is merged and George says go.
6. **Going live**, on George's word only. It needs a check of the weather app's own tests and of load time on the public page.

Later: players from outside the home network, looks for the rest of the city, racing your own saved ride, checked leaderboards.

## 4. How work runs

- Pull requests target `claude/project-thread-3tee9c`, never `v3-dev` or `main`: the site deploys from those.
- **New work must not collide with existing work (George).** Own files first. Agree changes to shared or viewer files with the integrator before making them.
- One adversarial review per PR. The integrator merges, after George approves the batch.
- Opus 5.6 for simulation, roads, network and integration. Sonnet 5.6 for looks, menus, models and sound. About eight threads at most, and mind the account's usage limit.
- When something major lands, update section 1, DESIGN.md if players notice it, and the roadmap page.

## 5. Needed from George

| What | For |
|---|---|
| How the latest controls feel, and smoothness and heat on the phone in fog | Tuning |
| Approval of the next batch: PRs 108 and 109, and the second round of skating when it is ready | Merging |
| Whether there should be activities beyond the six runs | What to build next in the world |
| How Home Assistant is installed on the Pi, and a go before anything is installed there | Real multiplayer. Do not run the installer merged with PR 82 |
| How players reach the Pi from outside, if they should | Play beyond his home |
| An OK before anything goes on the live site | Release |

Outside the game: PR 25, building detail data for the weather app, has been open against `v3-dev` since November. It may help the bird's-eye view, so check whether to use it before anyone merges or closes it.

## 6. Risks

- **Phone speed and memory** with the weather app and the game on one page. A headless browser measured 92 MB of JavaScript memory for the weather alone and 204 MB on the street. Graphics memory was not measured. Only a real phone can show whether that is comfortable.
- **Feel.** Only George's rides can judge it; scripted riders only show that it works.
- **The Pi** also runs George's Home Assistant. The relay must never put that at risk.
- **Unmerged work** on the test page lives in patches, so the test page and the side branch differ.
- **Two kinds of bus** on one map, real and simulated, may confuse people.
- **Usage limit.** It stalled all work from 16:39 to 17:36 UTC on 2026-12-22.
