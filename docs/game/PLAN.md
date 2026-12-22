# Death Fog game: plan and status

Purpose: where the game stands, what is being built and what comes next.
Status: current
Last verified: 2026-12-22 19:00 UTC, at dd6b10c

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
| Game inside the weather app: living city from above, six runs as levels, zoom to the street and back (two 3D scenes until PR 97 merges) | landed, [private test page](https://claude.ai/artifact/SehP5PhGm2gjT9yHsCNSFy) | headless browser at phone and desktop size |
| Warnings before flat and uphill stretches | landed | tests |

"Landed" means merged into `claude/project-thread-3tee9c`. Nothing here is on the live site.

Checked for this update: of 263 tests (game and viewer), 246 pass, none fail and 17 are skipped in a cloud container. The game downloads 9.0 MB at start, against a limit of 12.

### What became of the road problems

| Was, in the beta's road file | Now |
|---|---|
| Centre lines stopped short of junctions | They run junction to junction, tested in all three axes |
| Height steps at junctions | No step over 0.05 m on any of the six runs |
| 107 broken-off pieces | One connected city, islands dropped |
| No lanes, direction or signals | Filled in; signals are inferred, because the map source has none |
| 42 MB | 2.7 MB for the whole city |

## 2. Work now

George tried the joined page on 2026-12-22: closer to what he wants, but the game and the weather app still feel like two things. Two pieces of work follow, with the threads "Join the game and weather app" and "Build open world with activities".

**One 3D world.** The game plays in the app's own map, with the game's level of detail brought into it. First version in PR 97, in review; it includes PR 95 (water, roofs, night lights) and PR 96. Next is the look from above. Done when:

1. Going down to the street and back up shows no swap: the same buildings, hills, streets, light and fog, with detail added as you get closer.
2. All six runs and free roam use that one world.
3. Without street life, the weather app looks, loads and works as before.
4. Phone memory is measured again, against 102 MB for the weather alone and 216 MB on the street before this work. In a headless browser PR 97 measures 92 MB and 204 MB; a phone is still to be tried.

**Getting to activities.** You find them on the map and on the street, and travel there. First version in PR 96, in review. Done when:

1. A player can see from the street which way an activity is, and skate or ride there.
2. The runs already listed at the top of the app are the only list of runs.
3. One button lists every mode, as a shortcut.

Both touch `site/v3/app.js`, `site/v3/city/` and `site/v3/game/app.js`, so the two threads agree who edits what before starting, and the integrator settles any clash.

Still to try from the last batch (PRs 89 to 93), which was tested in a headless browser with recorded or mock data: speed, heat and memory on a phone, real live weather and buses, and riding the bus online with others in view.

## 3. Next, in order

1. **Tuning** of drift, controls, difficulty and speed, from what George says after playing on a phone.
2. **More life in the world:** activities beyond the six runs, if George wants them.
3. **Gaps in the brief:** film and ride with real players, a traffic setting, NPC skaters beyond the six runs.
4. **Pi relay** with real phones on home Wi-Fi.
5. **Going live**, on George's word only. It needs a check of the weather app's own tests and of load time on the public page.

Later: players from outside the home network, looks for the rest of the city, better characters and animation, racing your own best run, saved scores.

## 4. How work runs

- Pull requests target `claude/project-thread-3tee9c`, never `v3-dev` or `main`: the site deploys from those.
- **New work must not collide with existing work (George).** Own files first. Agree changes to shared or viewer files with the integrator before making them.
- One adversarial review per PR. The integrator merges, after George approves the batch.
- Opus 5.6 for simulation, roads, network and integration. Sonnet 5.6 for looks, menus, models and sound. About eight threads at most, and mind the account's usage limit.
- When something major lands, update section 1, DESIGN.md if players notice it, and the roadmap page.

## 5. Needed from George

| What | For |
|---|---|
| A try of the joined test page on a phone, and which phone it is | Tuning; nobody has played it by hand for us yet |
| Whether there should be activities beyond the six runs | What to build next in the world |
| One command run on the Pi 5: `bash server/relay/install.sh` | Real multiplayer |
| How players reach the Pi from outside, if they should | Play beyond his home |
| An OK before anything goes on the live site | Release |

Outside the game: PR 25, building detail data for the weather app, has been open against `v3-dev` since November. It may help the bird's-eye view, so check whether to use it before anyone merges or closes it.

## 6. Risks

- **Phone speed and memory** with the weather app and the game on one page. PR 92 measured 102 MB of JavaScript memory for the weather alone, 177 MB with street life and 216 MB on the street. Only a real phone can show whether that is comfortable.
- **Feel.** Every tuning number comes from scripted riders.
- **Two kinds of bus** on one map, real and simulated, may confuse people.
- **Usage limit.** It stalled all work from 16:39 to 17:36 UTC on 2026-12-22.
