# Replacing the old skater on beta

Purpose: what a full switch to the new skater (`rider.js`, `slide.js`, `pose.js`) touches in the game, and what breaks.
Status: list made from reading the code, 2026-12-25. Streets, houses and cars are built (test page only), the rest is not.

George, 2026-12-25: a full replacement on beta, no work on making the old and new skater run together, rough flips are fine. The normal page stays as it is.

**Where the switch goes.** `createPlayer` in `modes/util.js` asks `ctx.createBody(world, 'skater')` for every player. A body picked there from the beta flag is the one place to change. Buses and cars come through the same call and keep theirs. The normal page never asks for the new one.

| Part | What has to happen | Without it |
|---|---|---|
| Streets: hills, crests, houses, cars, the bay | **Done** in `street.js` and `rider.js` ("streets"), tried on all six runs and by random riding across the city. The body is made with `createRider(createStreet(world))` and stepped with `env.cars` | |
| Events | Send push, jump, land, slide on and off, trick and bail as `EV` says, with the points for each trick | No score, combos, gates, sound or camera shake |
| Fields others read | `boost`, `charge`, `wobble`, `driftPts`, `holdT`, `popped` and others are read by the HUD, gates, sound, follow mode, climbs and the draft in races | Wrong or missing readings, possibly errors |
| Controls | The game's thumb already sends everything the moves need. The slides are tuned to trial options that are off in the game (`travel`, `steady`, `letGo`, `rise`), so they and their settings come along | The new slides feel wrong. 180s cannot be let go |
| Two sticks and buttons | GRAB, BOOST and the ground TRICK mean other things in the new physics | Switch these layouts off on beta at first |
| Boost meter | Does not exist in the new physics | Hide it |
| Other skaters, crowd and race pack | The pack drives the old physics with inputs tuned to it. Leave them on the old body and the old figure | Nothing breaks. They look different from the player |
| Speed of drawing | The new body takes about 0.4 ms a frame per skater on the build machine, the physics less than the old one. Fine for one or two, not for a crowd. Not measured on a phone | |
| Saved rides | The physics number in the file changes, so rides saved on beta before the switch no longer replay there. The normal page's rides do | Old beta rides fail their check |
| Clips | A clip keeps what was drawn from the body's fields. It has to keep the feet, board and hands too, or work the pose out again | Clips show a wrong body |
| Online | The relay replays runs with the same `createBody`, and the message to other players has no room for feet or board. Also shared with the normal page | **Switch Online off on beta with the new skater**, or keep it on the old one |
| Races and group runs on your own device | Run on the player's body and the pack's | Work once events and streets do, but the balance of who wins shifts |
| Getting on a bus, walking, sitting | `walk.js` and `moves.js` draw these over the old figure | Hand over to the old figure while on foot. Falls and getting up are the new body's own |
| Hints and lessons | Timed on old events and names | Work once events do. The manual has no thumb gesture yet |

**Order that gets it on beta soonest:** events and points, then the trial thumb with the switch, Online and two sticks off, clips last.

**Street differences from the old skater.** A wall takes him off the board from 5 m/s (old 7.5), because a fall here is mostly run out or slid out. Near misses, wet streets and the tuck's lower air drag are not in the new physics; near misses belong with the events. As in today's game, parked cars are scenery and can be ridden through, and the pavement is drawn a kerb higher than the physics has it, so the board sinks a little into it.
