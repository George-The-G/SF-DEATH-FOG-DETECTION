# Skating physics test

Purpose: two experiments for physics and intent based skating. Nothing in the game uses them.
Status: experiment, 2026-12-25

- `slide.js`: a longboard on wheels that slide, beside today's drift. Each truck pushes only across its own wheels; the thumb is a push on the board, not an angle. A lean or a throw stops well short of square (`side`, less out of a hard carve); letting go of it, or a U, makes the 180. Bushings are a deck that leans over like a weight on a spring: `opt.trucks` is their hardness, `opt.rebound` how much they want back to straight. No wobble, on purpose. The body leans back against the wheels' push. Trial thumb controls are the `hook` and `rise` options of `ui/thumb.js`, off in the game; tests: `tests_js/game/slide_trial.test.mjs`. "Send my thumb" keeps the last half minute in the page's own storage.
- `setups.js`, `measure_setups.mjs`: real boards as numbers (truck angles, wheelbase, hangers) and which of them a rider would feel. The Board choice on the page uses them; Plain is the slide model without them.
- `body.js`: a skater as a weight on two pushing legs, balancing on the board. The thumb sets a target height and lean and controllers chase it.
- `course.js`: made-up streets with the game's world API, so today's skater (`sim/rider.js`) rides the same ground.
- `measure_slides.mjs`, `measure.mjs`: the numbers. `node spikes/active_rider/measure_slides.mjs`
- `pose.js`: a skater with no key poses. Each frame the pose is searched for from what the body has to do: feet on the board, weight along the push of the wheels (`push` from `slide.js`), joints inside human limits, least effort, the height the thumb asks for. `STYLE` holds only what counts as comfortable. The shoulders start a slide, lock against the road, and turn back to hold or end it (`turn` from `slide.js`); the back arm swings forward with them and is pulled back, the front arm points down the road, and the board spins under an upper body with a turn of its own. The New skater on the page and the white one under Poses use it; the game does not. Fast half turns while low still show strained knees. Test: `tests_js/game/slide_pose.test.mjs`, which fails on a lean the wrong way for the turn.
- `index.html`, `page.js`: the page. Uses the game's own figure (`render/entities.js`) and thumb reader (`ui/thumb.js`). `node spikes/active_rider/build.mjs <new folder>` makes it ready to host.

The only change to game code is one line in `site/v3/game/render/rig.js` that places the hips where a body with `hips` says. No body in the game sends it.

Known gaps: the two are not joined (no balance in a slide, no slides over bumps), flips and pushes have no body behind them, falls in a slide are missing, and the numbers are tuned by eye and by script, not by a rider. The game stretches hills 1.5 times when it draws; these pages do not.

Thumb, trial options of `ui/thumb.js` (off in the game): out to a side holds a check; down alone stands up; a U (rest out there, down, back in) is the 180. There is no kick on the thumb: the rider sinks as a carve nears its grip (`near`) and kicks the board out as it lets go, harder the quicker the lean (`pop`), and only the drawing knows. `tests_js/game/slide_trial.test.mjs` rides crouch-to-stand-up slides that must never spin.

Let go (`letGo` on a thumb reader, instead of the U): lifting the thumb while it is out to a side in a slide is a 180, with a flick or straight out of a wind-up a 360, and touching again catches it. Lifting near the middle, or in a carve that still grips, does nothing. Thumb forward is the full tuck (leaned into a corner, the inside glove goes down; looks only, the grip is the same), and in a slide a hand on the road; `rise` reaches both sooner than the game does.

One range, no stances: `slide.js` gives a height (`deep`, 0 standing to 1 a full tuck, below 0 extra tall), a lean (`push`) and a slide angle, and every hint in `pose.js` is a smooth function of them. The thumb means the same height rolling and sliding: level rides and slides standing, forward crouches, all the way forward is a tuck or a hand on the road. `slide_pose.test.mjs` sweeps the range slowly and quickly on both edges and fails if a joint jumps.

Thumb travel (`travel` of a thumb reader, 0 in the game; the Thumb slider): the whole area under the line is the range, measured from wherever the thumb lands, with as much way between two heights in the middle as anywhere. A slow thumb has further to go for a full lean than a quick one, so swipes and lifts read as before. On the one recorded ride the thumb was between standing and a full tuck 13% of the time; the same movements now give 49%.

Waist and knees: a quick move forward folds the waist first and the knees follow (`legs`, `dive`), and speed folds the rider into the wind at the same height (`bow`). Not over the heels, where a fold would hang out of the turn.

Balance: the weight can only be swung so hard (`save`), so a quick change leaves the rider off balance (`astray`, rad, + too far to the right). `risk` is how much of what can be saved is used up; past 1 no pose would hold it. It uses the ride alone, so the same ride always gives the same number. It only drives the drawing: falling into a low turn puts the inside hand down, and steady riding (`nerve` in `STYLE`, the Rider slider) lets the hands go behind the back. Nobody falls yet. A fall would start where `risk` passes 1, with the body going on as it is; the feet are placed in one line of `build`, which would then have to be let go of the board.

Put aside for now: a style measured from a video (`STYLES.freeride`), last in commit 25c0a26.
