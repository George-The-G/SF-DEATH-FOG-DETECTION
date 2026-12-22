# Death Fog game: assessment and phased plan

Purpose: what the beta has today, and the phases and work packages that turn it into a game.
Status: current
Last verified: 2026-12-22

**Direction from George, 2026-12-22 11:42 UTC:** fun drift physics are the core of the skating, ahead of ollie tricks. The playable single-player drifting game comes first and multiplayer (phase 4) waits until it works. The integration branch stays playable after every merge. George is away for the window, so an automated playtest thread stands in for his phone try and nothing waits on it.

Read [CONTRACTS.md](CONTRACTS.md) before starting a package. Times are UTC on 2026-12-22 (Pacific is 8 hours earlier). Target for the test build: **19:25 UTC, 11:25 AM Pacific**.

## 1. What the beta has today

Checked on `v3-dev` at 7260194, and in headless Chromium with the November sample data. Not checked: the public site (blocked from this container), a real graphics card, a real phone.

| Area | State |
|---|---|
| Skater ("Take control") | Works. Push, brake, steer, boost, gravity, wet-street grip, building walls, joystick, keys, gamepad. All `skate_test.mjs` checks pass. 11.4 microseconds a step here. |
| Tricks, jumps, bails, score, timer, goals, menu, sound | None. |
| Scale | The skater is a toy about 7x life size with the camera 70 m back. Cars and other skaters cannot share a street at that scale. |
| Buses | Real 19 and 66 line positions and schedule are shown, and a bus can be driven. No stops, passengers or goals. |
| Cars, Waymos, NPC skaters, multiplayer | None. |
| City | 163,375 box and 5,375 outline buildings, terrain on a 60 m grid, sky, volumetric fog, street wetness by the hour. |
| Start-up | About 12 s to first view here. Page memory 212 MB with the new roads on. |
| Code | `app.js` is 1,496 lines with viewer UI throughout, so the game gets its own page. |

### Roads

The beta has a city-wide road build behind `?beta=1&feat=city_roadnet` (`microclimate/live/roadnet.py`, `site/v3/roadnet.js`): 12,426 nodes, 19,051 edges, 1,758 km. It is a good base. Measured on the published file:

| Problem | Measured | Effect in a game |
|---|---|---|
| Centre lines stop at the junction edge | Typical gap to the junction centre 5.2 m, up to 17.5 m | No road data under the middle of a crossing. Ground falls back to the 60 m terrain. |
| Height steps at junctions | 409 of 38,102 edge ends are over 1 m off | Bumps and launches |
| Broken-off pieces | 107 islands holding 430 nodes | Traffic and NPCs get stranded |
| Roads crossing with no junction | 62 crossings, all under 1 m apart in height | Bridges and tunnels lie flat on the road they cross |
| Steep spikes | 1,348 of 283,601 segments over 35% | Sudden kicks |
| Dead ends near another road | 387 within 6 m | Possible missed joins; some are real |
| Tiny stubs | 1,312 edges under 4 m | Jitter in traffic and steering |
| Widths | Default residential street is 6.8 m | Likely too narrow for two lanes plus parked cars |
| No direction, lane or signal data | The map source has one-way on 10,096 ways and lanes on 9,133. It has no traffic signals. | Needed for traffic. Signals must be inferred from street class. |
| File size | 42 MB, 20 MB compressed | Too big for a phone |
| Old route line | Drawn through the new road surface | Flickering cyan patches on the Potrero run |

The road build runs in a cloud container in 40 s with the source files now in `/mnt/project-files/game/roads-src/`. It gives the same counts as the published file, though not byte for byte the same.

## 2. What fits by 19:25 UTC

**In the test build, if phases 1 to 3 hold:** Potrero Hill and Golden Gate Heights runs on clean roads, skater with tricks and score, traffic with Waymos, intersection blocking, NPC skaters and the bus loop, a drivable bus in both styles, a chaotic car with a film camera, group runs, menu, sound, phone controls.

**In the window but only as a test:** multiplayer through a relay running in a container with simulated players, plus replay checking.

**After the window:** the relay on the Raspberry Pi with real people on it, tuning on real phones, whole-city visual clean-up beyond the two districts, balancing, character art and animation past simple models, and hardening against cheating. "Production quality" is this second stretch, not the 8 hours.

**Cut order if time runs short:** civilian car gimmicks, realistic bus schedule, group formations, Golden Gate Heights. Never cut: roads, skating feel, blocking, performance.

## 3. How work runs

- Branch from and open PRs to `claude/project-thread-3tee9c`. Never `v3-dev` or `main`.
- One adversarial review per PR by a different agent, which tries to break it: run the tests, attack the determinism rules, file ownership and edge cases. Findings as a numbered list, blocking ones first, one line each. The author fixes or answers each in one line, then merges once the tests pass. No second round. A still-open disagreement goes to the integrator, who decides.
- Opus 5.6 takes work where a subtle mistake spreads: simulation, traffic, roads, network, integration. Sonnet 5.6 takes work that is easy to see or test: looks, UI, models, sound, modes.
- Budget: at most 5 build threads at once. Keep a thread for its next package instead of starting cold. Read the contracts and your own files, not the whole repository. One reviewer thread per phase, not per PR.
- Each PR says what was tested and what was not. Headless frame rates mean nothing.
- The integrator publishes a private playable page after each phase, so George can try it on his phone.

## 4. Phases

### Phase 1: one run that feels good (target 14:15)

**Goal:** open `game.html`, pick the Potrero run, drift from 20th & Kansas to 15th & Rhode Island at life size, link slides into a combo, see a score, restart.
**Done when:**
- A scripted rider crosses every junction on all six routes with no height step over 0.05 m and no off-road tick.
- Two runs from one input log end with the same hash.
- First load is under 12 MB with the Potrero district, and road data for that district is under 1.5 MB.
- The run plays start to finish with keyboard and with touch controls in a phone-size browser.

| ID | Package | Owns | Needs | Model | Size |
|---|---|---|---|---|---|
| P1-A | **Shell and integration.** First PR within 40 minutes: `core/`, loopback events, fixed-tick loop, `game.html`, a stub for every factory so the page boots, the determinism test. Then wires in each package, owns the run and finish flow, publishes the test page. Stays as integrator for all phases. | `game.html`, `main.js`, `core/`, `net/loopback.js`, `modes/freeskate.js`, `modes/run.js`, `tests_js/game/determinism.test.mjs` | nothing | Opus | L |
| P1-B | **Roads.** New builder that reuses `roadnet.py` functions: fix every row in the roads table, centre lines node to node, lanes, one-way, inferred signals and stops, home bases from buildings, SF-realistic widths checked against building walls, 500 m tiles in a compact format. World queries. | `tools/game/`, `world/`, `data/`, `render/roads.js`, `tests_js/game/world.test.mjs` | nothing | Opus | L |
| P1-C | **Skating feel.** Rider physics at life size, built round drifting: easy to start, steerable, linkable slides that earn points and boost. Then carve, push, tuck, ollie, spin and grab tricks, manual, bail, speed wobble in the wet, trick scoring and combos. Uses a small made-up world until P1-B lands. | `sim/`, `tests_js/game/sim.test.mjs` | contracts only | Opus | L |
| P1-D | **City look.** Night and fog city at street level: terrain, buildings near you in detail and far ones merged, lit windows, street lamps, the existing sky and fog reused, quality levels. | `render/city.js`, `render/sky.js`, `render/fx.js` | contracts only | Sonnet | M |
| P1-E | **People, vehicles, camera.** Skater, car, Waymo, van and bus models drawn as instances, poses for push, tuck, air, slide, bail, palm and finger. Chase camera and film camera. | `render/entities.js`, `render/models.js`, `render/camera.js` | contracts only | Sonnet | M |
| P1-F | **Menu, controls, HUD, sound.** Title screen, mode and route pick, touch, keys and gamepad to the input format, speed, score, combo and finish panels, pause, generated wheel, wind and landing sounds. | `ui/`, `audio/`, `tests_js/game/input.test.mjs` | contracts only | Sonnet | M |

All six can start now. No two share a file. Start P1-A and P1-B first if threads are limited, because everything waits on them.

### Phase 2: a living city (target 16:15)

**Goal:** traffic, Waymos, NPC skaters and the bus loop, with blocking as the signature move.
**Done when:**
- 1,800 cars run 30 simulated minutes with no overlap, no gridlock lasting over 2 minutes, and equal hashes on two runs. No car appears or disappears within 150 m of the player except at a home base.
- One traffic step costs under 4 ms in Node here.
- Blocking follows section 8 of the contracts, with a test for each scoring rule, including no points without a passer.
- An NPC skater can be followed through its whole loop: spawn, run, wait, board, ride, despawn.

| ID | Package | Owns | Needs | Model | Size |
|---|---|---|---|---|---|
| P2-A | **Traffic.** Trips from home bases, lane following, signals and stops, yielding to skaters, braking that depends on speed, wet road and density. | `traffic/`, its test | P1-B graph format, P1-A core | Opus | L |
| P2-B | **Blocking.** Automatic gesture, holding cars, passer detection, multipliers, HUD cues through the event list. | `modes/block.js`, its test | P2-A event handling, P1-C | Opus | M |
| P2-C | **NPC skaters and bus loop.** Skaters on real downhill routes, numbers by time of day and weather, bus boarding and pooling. | `npc/skaters.js`, its test | P1-B, P1-C, P2-A buses | Sonnet | M |
| P2-D | **Traffic drawing.** Instanced cars, headlights and brake lights, far cars as light points, density setting. | `render/traffic.js` | P1-E, `traffic.view` | Sonnet | S |

P2-A can start as soon as P1-A's first PR is in, on a made-up grid graph. P2-D runs beside it. P2-B and P2-C follow P2-A's first PR and run in parallel.

### Phase 3: all the ways to play (target 18:00)

**Goal:** every mode in George's list can be started from the menu and finished.
**Done when:** each mode has a start, a goal, a score and an end screen, and a scripted player completes each one in a test.

| ID | Package | Owns | Needs | Model | Size |
|---|---|---|---|---|---|
| P3-A | **Buses.** Schedule mode with stops, doors, passengers and lateness, using `bus_schedule.json`. Arcade mode with fares, timer and shortcuts. | `modes/bus_line.js`, `modes/bus_crazy.js` | P2-A | Sonnet | M |
| P3-B | **Civilian car and filming.** Loose arcade car, pile-ups, film camera scored on framing a skater and staying close. | `modes/car.js`, `modes/film.js` | P1-E, P2-A | Sonnet | M |
| P3-C | **Group run and race.** NPC pack that holds formation, drafting, pack score, race against NPCs with tricks adding boost. | `npc/pack.js`, `modes/group.js`, `modes/race.js` | P2-C | Opus | M |

All three run in parallel. Menu entries come from a list each mode exports, so no one else edits `ui/`.

### Phase 4: multiplayer, tested without the Pi (starts once single player works, target 18:15)

**Goal:** 60 simulated players share one session.
**Done when:**
- 60 Node clients run 10 minutes against one relay with equal traffic hashes and no lost ordered events.
- Outgoing bandwidth is measured. Estimate for the packet plan in the contracts: about 3 Mbit/s at 60 players.
- A changed input log or a faked score is rejected by replay, and the time to check a 3-minute run is reported. Estimate: well under a second here, longer on the Pi.
- The relay installs on a Pi 5 with one documented command.

| ID | Package | Owns | Needs | Model | Size |
|---|---|---|---|---|---|
| P4-A | **Protocol, client, relay.** Sessions from a seed, ordered events, pose packets, snapshots for late joiners, interpolation, reconnect. | `net/protocol.js`, `net/client.js`, `server/relay/relay.mjs`, tests | P1-A core | Opus | L |
| P4-B | **Replay checking.** Input log format, headless replay of a run with its events, score check. | `server/relay/validate.mjs`, its test | P1-C, P2-A, P4-A | Opus | M |

The private test page cannot open network connections to other hosts, so multiplayer needs the game served from the Pi itself or a normal web host.

### Phase 5: freeze and polish (17:45 to 19:25)

**Goal:** the build George plays.
**Done when:** a full pass through every mode has no console errors, every bug found is fixed or listed, draw calls and memory are reported for the low and high settings, and the page with a short "what to try" note is published by 19:15.

| ID | Package | Owns | Model | Size |
|---|---|---|---|---|
| P5-A | **Integration and release.** Bug list, fixes in any file (others stop editing at 18:15), publish. | everything | Opus | M |
| P5-B | **Play-test sweep.** Scripted and screenshot runs of every mode and quality level, bugs filed in one list. | `tests_js/game/sweep.mjs`, `docs/game/BUGS.md` | Sonnet | M |

### After the window

1. Pi relay live with real players, then tuning from real network numbers.
2. Real-phone performance and battery pass.
3. Road clean-up by eye for the rest of the city, tunnels and overpasses included.
4. Art, animation and sound upgrade, tutorial, progression, saved scores.
5. Move from the test page to a public address.

## 5. Needed from George

| What | When | Without it |
|---|---|---|
| Raspberry Pi 5: a way for an agent to run commands on it, or 10 minutes to run the install command himself | Phase 4 end | Multiplayer is tested only with simulated players in a container |
| How players reach the Pi from outside his home (a tunnel service or router port), and his upload speed | After the window | Local network play only |
| Which phone he will test on | When he is back | No real frame-rate numbers; automated playtests stand in |
| An OK before anything goes to the live site | After the window | The game stays on the private test page |

## 6. Main risks

- **Roads slip.** P1-C, P1-D and P2-A start on made-up worlds, so only integration waits. Fallback: ship the Potrero district alone.
- **Traffic gridlock.** Common in this kind of simulation. Fallback: lower density, and send stuck cars home when out of sight.
- **Devices drifting apart.** The determinism test runs from the first PR, and hashes are compared live.
- **Phone speed is unknown** until George tries phase 1.
