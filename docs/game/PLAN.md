# Death Fog game: plan and status

Purpose: where the game stands, what is being built and what comes next.
Status: current
Last verified: 2026-12-22 17:50 UTC, at cfebc44

What the game is: [DESIGN.md](DESIGN.md). Rules for code: [CONTRACTS.md](CONTRACTS.md). Testing: [PLAYTEST.md](PLAYTEST.md). Multiplayer: [NETWORK.md](NETWORK.md).

**Main goal (George, 2026-12-22):** one city that is both the weather app and a living open world you zoom into with your own skater, where the game modes are activities, with the real bus runs as its major levels, at production quality. Core rule: gravity first. Levels start high, end low and roll on momentum, and the bus takes you back up.

## 1. Where it stands

| Piece | State | Tried by |
|---|---|---|
| Streets: joined, smooth, with lanes, signals and stops | landed | tests |
| Drift skating, tricks, score, combos, drift gates | landed | scripted riders |
| City at night, fog banks, parked cars, trees, wires | landed | screenshots and draw counts |
| Traffic, Waymos, shuttle buses | landed | tests, up to 1,800 cars |
| NPC skaters and their bus loop | landed | tests |
| Blocking | landed | tests |
| Seven modes: hill run, race, group run, free skate, crazy bus, bus line, film car | landed | scripted players; the six with a finish reach it |
| Menu, touch controls, drift lesson, ranks, goals, sound and music | landed | headless browser; sound has not been listened to by a person |
| Multiplayer relay, client and run checking | landed, off unless the page is opened with `?online=` | 60 scripted players in a container |
| Gravity check: a level fails the tests if it ends high or momentum runs out | in the pull request with this update | tests |
| Bumper car | PR 89, reviewed, waits for George's approval | tests, headless browser |
| Open world: own skater, modes as activities, stars, bus back up | PR 93, in review; playable on the private game page | tests, scripted browser run at phone and desktop size |
| Game inside the weather app: living city from above, six runs as levels, zoom to the street and back | PR 92, in review, [test page](https://claude.ai/artifact/SehP5PhGm2gjT9yHsCNSFy) | headless browser at phone and desktop size |
| Warnings before flat and uphill stretches | PR 91, in review | see the PR |

"Landed" means merged into `claude/project-thread-3tee9c`. Nothing here is on the live site.

Checked for this update: of 218 game tests, 200 pass and 18 are skipped where the relay's packages are not installed. The reviewer ran all 218 with none skipped before PR 88 merged. The game downloads 9.0 MB at start, against a limit of 12.

### What became of the road problems

| Was, in the beta's road file | Now |
|---|---|
| Centre lines stopped short of junctions | They run junction to junction, tested in all three axes |
| Height steps at junctions | No step over 0.05 m on any of the six runs |
| 107 broken-off pieces | One connected city, islands dropped |
| No lanes, direction or signals | Filled in; signals are inferred, because the map source has none |
| 42 MB | 2.7 MB for the whole city |

## 2. Work now

**Open world with activities.** Your own skater, saved on the device; free roam as the base; modes as places you ride up to; the bus back up. First version in PR 93, in review. Being done now: dropping in from the weather app's city view (PR 92) lands in this same open world. Owned by the thread "Build open world with activities". It agrees the drop-in from the map with the joining thread. Done when a player can drop in, reach an activity on each of the six runs, finish it, ride the bus up and carry on, without going through the menu.

**Join the game and the weather app.** One page, zoom from sky to street and back, runs as levels, the app's own weather on the street. First version in PR 92, in review; it includes PR 89, so that merges first. Owned by the thread "Join the game and weather app", with new files in `site/v3/city/`. It agrees any change to existing files with the integrator. Done when, from the weather app:

1. Each of the six runs can be found on the map, entered, played to its finish and left, with the map view as it was.
2. The street shows the wetness, fog and time the app was showing.
3. The cars seen from above are the ones met on the street.
4. Without street life switched on, the weather app loads and works as before.

**Game shell.** PR 89 also splits the game out of `main.js` so that another page can hold it. `game.html` keeps working. PR 92 builds on this.

**Uphill cue.** Players are shown when the route goes over a flat or short uphill stretch, with arrows on the street and a line on screen. PR 91, from the skating thread.

## 3. Next, in order

1. **George's phone try**, then tuning of drift, controls, difficulty and speed from what he says. This outranks new features.
2. **More life in the world:** a map or compass on the street, and activities beyond the six runs if George wants them.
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
| A phone try, and which phone it is | Tuning; nobody has played it by hand for us yet |
| Approval of PR 89 | Bumper car, and starting the game inside another page |
| One command run on the Pi 5: `bash server/relay/install.sh` | Real multiplayer |
| How players reach the Pi from outside, if they should | Play beyond his home |
| An OK before anything goes on the live site | Release |

Outside the game: PR 25, building detail data for the weather app, has been open against `v3-dev` since November. It may help the bird's-eye view, so the joining thread should decide whether to use it before anyone merges or closes it.

## 6. Risks

- **Phone speed and memory** with the weather app and the game on one page. PR 92 measured 102 MB of JavaScript memory for the weather alone, 177 MB with street life and 216 MB on the street. Only a real phone can show whether that is comfortable.
- **Feel.** Every tuning number comes from scripted riders.
- **Two kinds of bus** on one map, real and simulated, may confuse people.
- **Usage limit.** It stalled all work from 16:39 to 17:36 UTC on 2026-12-22.
