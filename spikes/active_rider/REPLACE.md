# Replacing the old skater on beta

Purpose: what a full switch to the new skater (`rider.js`, `slide.js`, `pose.js`) touches in the game, and what breaks.
Status: list made from reading the code, 2026-12-25. Built and tried on test pages: streets, houses, cars, events, points, sound, every mode on a board, clips, the thumb. The switch itself is not made: nothing on the site hands the game this skater.

George, 2026-12-25: a full replacement on beta, no work on making the old and new skater run together, rough flips are fine. The normal page stays as it is.

**Where the switch goes.** `createPlayer` in `modes/util.js` asks `ctx.createBody(world, 'skater')` for every player. It takes `ctx.createPlayerBody` when there is one. `createGameApp({ setup: { skater: { createPlayerBody, dress } } })` with `createBody` and `dress` from `player.js` is the whole switch, and `build_game.mjs` makes a copy of the game that does it. For beta the files have to move under `site/`, loaded only when the flag is on. Buses and cars come through the same call and keep theirs. The normal page never asks for the new one.

| Part | What has to happen | Without it |
|---|---|---|
| Streets: hills, crests, houses, cars, the bay | **Done** in `street.js` and `rider.js` ("streets"), tried on all six runs and by random riding across the city. The body is made with `createRider(createStreet(world))` and stepped with `env.cars` | |
| Events and points | **Done** in `player.js`: the same events and tables, so a slide pays between half and twice what the old one did and a flip the same | |
| Fields others read | **Done** in `player.js`. All modes on a board run through in `tests_js/game/slide_game.test.mjs`, with saving half way | |
| Controls | **Done**: with this skater the thumb takes the trial options (`slides` in `ui/input.js`), and with keys or a gamepad forward pushes while slow and crouches once fast. Keys were not tuned | |
| Two sticks and buttons | GRAB, BOOST and the ground TRICK mean other things in the new physics. Not hidden yet | Switch these layouts off on beta at first |
| Boost meter | **Done**: `boost` is null, which hides it. The push from gates and slipstreams works | |
| Other skaters, crowd and race pack | The pack drives the old physics with inputs tuned to it. Leave them on the old body and the old figure | Nothing breaks. They look different from the player |
| Speed of drawing | The new body takes about 0.4 ms a frame per skater on the build machine, the physics less than the old one. Fine for one or two, not for a crowd. Not measured on a phone | |
| Saved rides | The physics number in the file changes, so rides saved on beta before the switch no longer replay there. The normal page's rides do | Old beta rides fail their check |
| Clips | **Done**: a clip keeps the body as numbers (`figure`), `dress` turns them back. Clips made before still play | |
| Online | **Off** by itself with this skater. The relay replays runs with the old `createBody`, and the message to other players has no room for feet or board | |
| Races and group runs on your own device | Run on the player's body and the pack's | Work once events and streets do, but the balance of who wins shifts |
| Getting on a bus, walking, sitting | `walk.js` and `moves.js` draw these over the old figure | Hand over to the old figure while on foot. Falls and getting up are the new body's own |
| Hints and lessons | Timed on old events and names | Work once events do. The manual has no thumb gesture yet |

**Left before beta:** the files under `site/`, the flag, two sticks hidden, the stop gesture (it counts, but the body does not show it), getting on a bus looked at.

**Street differences from the old skater.** A wall takes him off the board from 5 m/s (old 7.5), because a fall here is mostly run out or slid out. Near misses count. Wet streets and the tuck's lower air drag are not in the new physics. As in today's game, parked cars are scenery and can be ridden through, and the pavement is drawn a kerb higher than the physics has it, so the board sinks a little into it.
