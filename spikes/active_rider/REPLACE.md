# Replacing the old skater on beta

Purpose: what a full switch to the new skater (`rider.js`, `slide.js`, `pose.js`) touches in the game, and what breaks.
Status: built, waiting for George to judge the skating before it goes to beta, 2026-12-25.

George, 2026-12-25: a full replacement on beta, no work on making the old and new skater run together, rough flips are fine. The normal page stays as it is.

**The switch.** `newSkater` in `site/v3/app.js` (`featOn`, so beta only). `?beta=1&feat=-newskater` turns him off for one visit; `featOn('newskater', false)` turns him off on beta for everybody. `loadParts({ newSkater })` in `game/wire.js` then loads `game/skater/player.js`, and `createPlayer` in `modes/util.js` makes the player's body with it. If it does not load, the player keeps today's skater. The normal page loads none of it. In `game.html` it is `?newskater=1`.

| Part | What has to happen | Without it |
|---|---|---|
| Streets: hills, crests, houses, cars, the bay | **Done** in `street.js` and `rider.js` ("streets"), tried on all six runs and by random riding across the city. The body is made with `createRider(createStreet(world))` and stepped with `env.cars` | |
| Events and points | **Done** in `player.js`: the same events and tables, so a slide pays between half and twice what the old one did and a flip the same | |
| Fields others read | **Done** in `player.js`. All modes on a board run through in `tests_js/game/slide_game.test.mjs`, with saving half way | |
| Controls | **Done**: with this skater the thumb takes the trial options (`slides` in `ui/input.js`), and with keys or a gamepad forward pushes while slow and crouches once fast. Keys were not tuned | |
| Two sticks and buttons | **Parked**: only one thumb is offered with this skater, and the choice kept for today's is not touched | |
| Boost meter | **Done**: `boost` is null, which hides it. The push from gates and slipstreams works | |
| Other skaters, crowd and race pack | The pack drives the old physics with inputs tuned to it. Leave them on the old body and the old figure | Nothing breaks. They look different from the player |
| Speed of drawing | The new body takes about 0.4 ms a frame per skater on the build machine, the physics less than the old one. Fine for one or two, not for a crowd. Not measured on a phone | |
| Saved rides | `tools/game/playtest/ride.mjs` picks the skater who rode by the physics number in the file. Rides saved on beta before still replay there | |
| Clips | **Done**: a clip keeps the body as numbers (`figure`), `dress` turns them back. Clips made before still play. With him turned off, a clip of him shows today's body | |
| Online | **Done**: the whole figure goes to the other players (`packBody` in `net/protocol.js`), and the relay replays a run with the skater who rode it. Beta has its own server | |
| Races and group runs on your own device | Run on the player's body and the pack's | Work once events and streets do, but the balance of who wins shifts |
| Getting on a bus | **Nothing to do**: aboard a bus the player is not drawn | |
| Hints and lessons | **Done**: `NEW_LESSONS` in `ui/lessons.js`, every path ridden in `tests_js/game/lessons.test.mjs`, and the help table in the menu. No air brake lesson: he has none, he slows by sliding. The manual has no thumb gesture yet | |

**Left:** George's judgement of arms, pushing and falls. A real phone. Keyboard and gamepad are not tuned. The raised hand that stops a car is still the old figure's.

**Street differences from the old skater.** A wall takes him off the board from 5 m/s (old 7.5), because a fall here is mostly run out or slid out. Near misses count. Wet streets and the tuck's lower air drag are not in the new physics. As in today's game, parked cars are scenery and can be ridden through, and the pavement is drawn a kerb higher than the physics has it, so the board sinks a little into it.

## The thumb, after George tried it (2026-12-25)

He found it hard to know whether he was flicking or going into a deep tuck or a hand down, and asked for mongo pushes. Measured with hand-like strokes through the reader and the ride (`tests_js/game/thumb_apart.test.mjs`):

- A thumb landing just above the line, where a full tuck is, did nothing two times out of three and popped one time out of ten. Now 40 px over the line still steer, and a touch higher up that lies still steers too.
- A kickflip or heelflip thrown from below the line was one about one time in five: the way to the side was taken for a slide or a carve, and the pop got lost. Now a stroke going up as well as to a side leaves the lean and the wheels alone until it is clear what it is.
- From below the line only lifting the thumb while it goes up fast, past the line, is a trick. Holding it or moving it there never is. The line lights up and the trick is named while a lift would do it.
- The push-off is quicker (`legs`, `dip`, `sink` in `rider.js`), and the board is let go sooner. A kickflip turns 230 ms after the stroke starts above the line (was 370) and 350 ms from below (was 450). What is left from below is the thumb's own way to the line: before it lifts, the same stroke could be a tuck.
- A held turn in the air goes to as many half turns as there is time for.
- The foot on the side of the swipe pushes (`LEFT`, `RIGHT` in `rider.js`); in the middle, or from the keyboard, the one behind.

## On foot (George, 2026-12-26)

He asked for walking and running, with a button of its own near the top of the screen, and turning in place.

- `MOVE.WALK` in `rider.js`, section "on foot". The thumb is a stick that points where to go, as the camera sees it: which way is his direction, how far is only his speed, a walk (1.5 m/s) or a run (5.2 m/s). Pushed a little he turns where he stands. George, 2026-12-26: he had to slow down, turn and start running again, because speed and turning shared the thumb's way.
- `aimOnFoot` in `ui/input.js` does that, for the arrow keys and a gamepad too, so a recorded ride still holds plain steer and speed. The camera comes round behind him more slowly on foot (`render/camera.js`); quicker, and a thumb to the side would have him run in tight circles. For a sharp corner he slows a little by himself (`plant`) and leans into it (`bend`). The speeds and turning rates are in `RIDER`, estimates.
- The steps come from `render/walk.js`, which the other skaters in the city already use. `render/onfoot.js` hands the feet to `pose.js`, so the rest of the body follows the same rules as on the board. He carries the board under his arm.
- Getting off (George, 2026-12-29: "Have him pop up the board and get off it", and the held board belongs inside his arm): `render/carry.js`, rules only, no trained part and no key frames. The front foot steps down beside the board, the foot behind him presses the end of it (the tail, or the nose if he rode switch), it jumps up, the hand on that side takes it by the edge with the wheels toward his arm, turns the grip in and lays it under his arm (so his arm is on the outside from the catch on and never goes through the deck; George's word on the first version, 2026-12-29): the grip against his hip, his arm over the wheels' side, his fingers round the lower edge. It is worked out from his joints and the size of his board, so any height and any workshop board fit. The time there is to press follows from the steps, so it is quick at a run. Stepping on puts the board down as before. Friends online and riders in clips pop it too; the city's own skaters only hold it the same way. Drawing only: rides and clips are the same.
- Off and on is `HOLD` and `HORN` together (`AFOOT`), so rides and clips record it like any input. The button (`.df-feet`), F, or the right stick pressed in. Off the board up to 6.5 m/s, the button shows below 5.8. Stepping on at a run keeps the speed.
- Only in the open city, not in runs with a clock. No jumping on foot and no sound of steps yet.
