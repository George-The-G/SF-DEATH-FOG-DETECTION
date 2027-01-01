# Going back in time

George, 2026-12-30: a button in the middle of a run that stops the skater, shows the last 20 seconds as 3D snapshots of him along his way, and lets you ride on from any of them, to skate a corner again. On beta only (`rewind` in `site/v3/app.js` and `game/main.js`; `?feat=-rewind` takes it away, `?rewind=30` keeps 30 seconds, up to 60).

## Using it

| | Touch | Keys and mouse | Controller |
|---|---|---|---|
| Open | the arrow beside Pause | Z | D-pad left |
| Choose | slide the bar, tap its arrows, tap a copy, or drag yourself along | the same, or Z, arrows, A D | D-pad, left stick |
| Look around | drag the road; two fingers zoom and turn | drag, wheel; the right button turns | right stick, triggers zoom |
| All of your way, and back to you | Whole path, Back to you | F | X |
| Go there | Skate from here | Enter, Space | A |
| Leave | Cancel | Esc, P | B |
| Keep it as a spot, and go there | Save spot | C | Y |
| Back to the spot | the flag beside the arrow | C | D-pad right |
| Ride on, once there | touch the screen | any key | anything |

It is there while you ride your own board, not on foot, in a vehicle, or in a lesson.

## A spot

George, 2026-12-31: pick a point once and get back to it at the press of a button, without rewinding to it each time. On beta only (`spots`; `?feat=-spots` takes it away).

- The press takes you there at once, without the flight. Time stands still until you touch something, as after a rewind.
- It works however long ago the spot was, also after a fall or a walk. One spot at a time; saving another replaces it. A new game (Again, another run, the end of a run, driving) forgets it.
- `past.mark()` keeps the state and the seconds that led up to it, about 4 MB, so from the spot you can rewind further. `past.recall()` puts them back. Online only you go back, as with a rewind, and in an event the clock has run on.
- Every return counts as a rewind in the result, and the best take of a saved ride goes through the spot (`mark()` and `back()` in `core/reel.js`).
- It is called a spot, because a checkpoint is a place on a road where cars are parked.

## What is kept (`core/rewind.js`)

- **Alone:** the whole game goes back, with cars and everybody else. Its state is kept every 2 s, about 0.4 MB each, with the inputs since, which are ridden again, so the moment is exact to the bit.
- **Online:** the city can't go back, so only you do. Your own part is kept every 6 ticks, and moments are 0.1 s apart. In an event with friends the clock runs on while you choose.
- What was seen of you is kept on every tick, for the pictures.
- Whatever changes the state without an input (another board) must call `past.changed()`. A vehicle or walking clears the past. A reset does not: it is an input, and is ridden again like the others.

## How it looks (`render/echoes.js`, `render/timecam.js`)

- `picks()` chooses the snapshots: even steps in time (0.1, 0.2, 0.4 or 0.8 s, so 10 to about 1 a second), longer where copies would overlap, and longer further back. About 30 stand there.
- They run from the color of now to that of long ago. A line on the road joins them, with a stroke for every second.
- The camera swings round in front of you and looks back up the road: from behind, nothing you did is in the picture. `start()` tries views from near to far, on both sides and steeper, and takes the nearest that shows over half of the way. Going further out has to pay for itself (`PRICE`, `MOST_OUT`), so behind a bend or a hill it may show less: you would be too small to see.
- Once it is moved by hand it stays there, and comes along only when you would leave the picture. Whole path fits all of it from above; the line, its strokes and the dial grow with the distance, and haze thins, or nothing would be seen from there.
- It looks over houses, hills and low trees in between.
- You wear a fringe and a dial on the road while you are outside of time. On the way back you fly through your own poses, trailing copies.
- Alone, time starts again slowly for about a second. Not online.

## The lines on the road (`render/marks.js`)

George, 2027-01-01: lines must be painted fresh in a rewind or a saved ride, not over the old ones.

- Every piece of a line knows the row it was made at. While you choose, only what was there at that moment is shown, both ways along the bar. Nobody who is moved about draws lines meanwhile.
- Riding on forgets what came after. Cancel brings all of it back. Alone that is everybody's lines, online only yours. A spot keeps a copy of the road, up to about 0.9 MB.
- A saved ride puts the road aside, starts bare, draws its lines as its wheels roll, and gives the road back when it is closed. What it has drawn it only shows or hides, so watching it again adds nothing. Under "Every try" the lines of a try go as time runs backwards.
- There is room for 4800 pieces, always the same; the oldest give way. The copies along your way draw no lines and keep no room for them.
- A saved ride doesn't know how worn or warm the wheels were, so its lines are as strong as everybody else's: by how far he is slid round.
- Friends online who go back in time: their undone lines leave your road too. Nothing extra is broadcast. Their pose says for 3 s how many ticks ago the moment was they went back to (`back` in `net/protocol.js`), and each phone forgets what they drew since (`undone()` in `net/client.js` and `render/marks.js`). Cancel says nothing.

## One set of controls with saved rides

George, 2027-01-01: the two should feel like one system, each tuned to its purpose. Going back is about the place, so a finger moves the road, and Save spot and Skate from here lead. A saved ride is about looks, so a finger turns the camera around the skater (`open/cinema.js`, `ui/clip.js`).

- `ui/timebar.js` is the bar of both, with its arrows; a saved ride adds the handles of the video. `ui/hands.js` is the fingers and the mouse of both: `one: 'pan'` or `'orbit'`.
- What is kept stays apart. Both keep the drawn body in the same form (`SELF`, `putSelf` in `core/clip.js`), but only the past has the game's state, about 85 KB a second against about 11 to 20 for a saved ride, which is why one is 20 seconds long and the other ten minutes.
- Wheel wear, flats and warmth are part of the state: they go back too, alone and online, and the garage is told (test in `rewind.test.mjs`).

## What it does to a run

- The result says "2 rewinds". Such a run never replaces your best one or meets a goal.
- Online it is not confirmed: the relay replays inputs, and a run that went back is not one line of them.
- These two and the running clock in events were chosen while building, and George can change them.

## Saved rides (`core/reel.js`, `core/clip.js`)

The recording keeps every try. The clip opens as the best take, as if nothing had happened. "Show: Every try" plays each one, with the time running backwards between them.

## Online

Bit 8 of the pose's flags (`net/protocol.js`) says that somebody is outside of time. While you choose, your last pose is sent again; on the way back, the poses you fly through (`beam()` in `net/client.js`). Others see you frozen with the fringe and dial, then flying back.

Tests: `tests_js/game/rewind.test.mjs`, `timecam.test.mjs`, `marks.test.mjs`, and "one player goes back in time" in `net.test.mjs`.
