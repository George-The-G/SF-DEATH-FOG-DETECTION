# Going back in time

George, 2026-12-30: a button in the middle of a run that stops the skater, shows the last 20 seconds as 3D snapshots of him along his way, and lets you ride on from any of them, to skate a corner again. On beta only (`rewind` in `site/v3/app.js` and `game/main.js`; `?feat=-rewind` takes it away, `?rewind=30` keeps 30 seconds, up to 60).

## Using it

| | Touch | Keys and mouse | Controller |
|---|---|---|---|
| Open | the arrow beside Pause | Z | D-pad left |
| Choose | drag along your way, or tap a copy; pinch to zoom | Z, arrows, A D, drag, wheel | D-pad, either stick |
| Go there | Skate from here | Enter, Space | A |
| Leave | Cancel | Esc, P | B |
| Ride on, once there | touch the screen | any key | anything |

It is there while you ride your own board, not on foot, in a vehicle, or in a lesson.

## What is kept (`core/rewind.js`)

- **Alone:** the whole game goes back, with cars and everybody else. Its state is kept every 2 s, about 0.4 MB each, with the inputs since, which are ridden again, so the moment is exact to the bit.
- **Online:** the city can't go back, so only you do. Your own part is kept every 6 ticks, and moments are 0.1 s apart. In an event with friends the clock runs on while you choose.
- What was seen of you is kept on every tick, for the pictures.
- Whatever changes the state without an input (another board) must call `past.changed()`. A vehicle or walking clears the past. A reset does not: it is an input, and is ridden again like the others.

## How it looks (`render/echoes.js`, `render/timecam.js`)

- `picks()` chooses the snapshots: even steps in time (0.1, 0.2, 0.4 or 0.8 s, so 10 to about 1 a second), longer where copies would overlap, and longer further back. About 30 stand there.
- They run from the color of now to that of long ago. A line on the road joins them, with a stroke for every second.
- The camera swings round in front of you and looks back up the road: from behind, nothing you did is in the picture.
- You wear a fringe and a dial on the road while you are outside of time. On the way back you fly through your own poses, trailing copies.
- Alone, time starts again slowly for about a second. Not online.

## What it does to a run

- The result says "2 rewinds". Such a run never replaces your best one or meets a goal.
- Online it is not confirmed: the relay replays inputs, and a run that went back is not one line of them.
- These two and the running clock in events were chosen while building, and George can change them.

## Saved rides (`core/reel.js`, `core/clip.js`)

The recording keeps every try. The clip opens as the best take, as if nothing had happened. "Show: Every try" plays each one, with the time running backwards between them.

## Online

Bit 8 of the pose's flags (`net/protocol.js`) says that somebody is outside of time. While you choose, your last pose is sent again; on the way back, the poses you fly through (`beam()` in `net/client.js`). Others see you frozen with the fringe and dial, then flying back.

Tests: `tests_js/game/rewind.test.mjs`, and "one player goes back in time" in `net.test.mjs`.
