# How the skater moves

Purpose: how the skater's body is posed, blended and dropped, and how to change it.
Status: current
Last verified: 2026-12-23
Where it should go, and why: [`SKATING.md`](SKATING.md). This page describes the first skater; the skater on the live page and beta since is posed by rules in `render/pose.js`, with no key poses, and has no page of its own yet (one is due after the new body lands).
Reference study: [`ANIMATION_REFERENCE.md`](ANIMATION_REFERENCE.md) (keyframe breakdown, pose strips, and 3D pose data)

The physics decides everything. The body on top only shows it, so a replay of the same inputs always rides the same line. Nothing here may write to a `body.s`.

## Files

| File | Does |
|---|---|
| `site/v3/game/render/rig.js` | The first 27 key poses, what blends them, springs, stance, feet on the board, knees and elbows. Gives 17 joints. No three.js |
| `site/v3/game/render/frames.js` | 57 more key poses and the 21 rows of key frames that run through them, as data. Beta only |
| `site/v3/game/render/moves.js` | Everything done on foot, as data: shapes, moves, and how the board is carried |
| `site/v3/game/render/walk.js` | Where the feet go on foot. Each stays where it was put down |
| `site/v3/game/render/carry.js` | The board popped up into the hand when the player steps off, and held under the arm |
| `site/v3/game/render/human.js` | What a person's joints can do, in degrees (`LIMIT`), and how a body is brought back inside it |
| `site/v3/game/render/ragdoll.js` | A fall: the same 17 joints as weights on bones |
| `site/v3/game/render/cloth.js` | Cloth as a net of points: threads that hardly stretch or shrink (so it folds), weight, the push and suction of the air he feels, and touch: it stays off the limbs, off itself and off what is worn over or under it. No three.js. Beta only (`cloth`) |
| `site/v3/game/render/garments.js` | The clothes cut from it (`CUTS`: a row of numbers a ring), each one piece with real armholes and a crotch seam, and their mesh. Only for figures with a kit; you and the nearest two wear them, everybody else the stiff ones of the body. Yours has a finer weave. When they take over 3 ms a picture for a second they get simpler by themselves (`LEVELS`). `FABRICS` is what they are made of, medium to extra heavy: weight, stiffness, how it answers the wind, and thickness, which is drawn outwards and as a hem with an inside. Medium is how the cuts were tuned. A cut is made to measure (`tailor`): `BODY` is cloth lying close, `FITS` how much of a cut's room beyond that is left, so one row of numbers gives baggy to fitted, for any girth. `EDGES` hold a sleeve, a top or a leg: a knitted band, elastic, or a cord with free cloth beyond it; the band and the pleats above it are drawn finer than the weave (`fine`). A held hem rides up in a tuck (`ride`, `tilt`). `NECKS` are the necklines (one that is lower in front pulls the rows down the chest), `endsOf` says where sleeves, top, waist and legs end for what was chosen (0 to 1, `ENDS`), `shapedTop` and `shapedLegs` cut or let down the pattern; entities.js reads the same places to know what of him is bare. The bottom edge `raw` is a top cut short with scissors: `CROPS` its lengths, `ROUGH` how unevenly it was cut, shallow teeth among the `fine` faces; his belly is bare under it. `SPOTS` name the parts, `glow` lights them up and `hit` finds the one under a ray, for the editor. Another weave is cut a step a picture (`cutting`) while he still wears the old one. Changed the body, a limb or a shoe? Then change `ROUND` too, or it pokes through |
| `site/v3/game/render/room.js` | Room for clothes, in the picture only: in a deep tuck the pose puts a knee inside the chest and a forearm inside the back, so the chest comes up off the knees and the arms off the trunk before the clothes go on. A hand on the road stays there. The change is eased, so nothing jumps |
| `tools/clothes/clip.mjs` | Measures what shows through the clothes: rides 13 moves, looks from twelve sides and counts the dots where something worn underneath is seen. Run it after every change of body, pose or cut: `THREE_PATH=... node tools/clothes/clip.mjs hoodie+long tuck,deep` |
| `site/v3/game/render/entities.js` | Puts the joints on the street and draws the figure from them |

## What George asked for (2026-12-23)

- Quality movement between poses and falls with intent, from a few poses rather than hand-made clips.
- Goofy and regular, goofy by default.
- The weight comes off the board by rising from bent to slightly standing, while the upper body stays steady.
- Stand-up, squat (sometimes with a hand on the board, never on the ground) and glove-down slides, each toeside and heelside.
- The upper body controls the turn: still to hold a slide, thrown round for a 180 or 360. Spins can be caught and held, and snapped back.

From George, a rider, later the same day:

- Movements are small and controlled, with the centre of balance over the board.
- Arms move weight off the board to turn it, balance a body that leans off it, or brake on the wind in a T. Nothing else.
- Knees are the suspension. Hips and upper body place the weight and set the tuck.
- Most of the weight is on the front foot, which stands at 45 degrees. The back foot pivots: straight across on a heelside, turned to 45 to 25 degrees off the nose and up on the toes on a toeside.

## What the footage showed

Chase-camera runs of freeride skaters were stepped through frame by frame, for body positions only. No likeness or name is used in the game.

- Before a slide the knees load for about half a second, then the legs lengthen as the board comes round. When the wheels grip again the rider drops into a deep bend and stands up out of it.
- Toeside: the back heel lifts and the back knee drops in behind the front one, the hips open toward the nose, the chest folds over the front leg, the arms go wide.
- Heelside: both feet flat, hips behind the heels, chest forward to balance them, back arm raised.
- Glove-down: the hand on the road is the one inside the turn, the front hand heelside and the back hand toeside (goofy: right turn right hand, left turn left hand). A board grab uses the other hand. Toeside the back knee is nearly on the board and the back flat.
- The back knee points somewhat forward. In a heelside squat or glove-down it folds down and in toward the front knee, which stands up by the chest, with the arms open (from George's photo, 2026-12-23).
- Arms stay near the ribs with bent elbows, loose rather than pinned. They go wide only for the air brake, thrown spins, a deep lean and the low heelside squat.
- The head looks down the road the whole time.

## How a pose is chosen

A pose is written once as (along the way you travel, up, toward the toes). Goofy, regular and riding switch are that pose turned round, so never write a second one for a stance.

| From the physics | Shows as |
|---|---|
| `slide`, `stance`, `fakie` | Toeside or heelside, and how far into the slide pose |
| `style` 0, 1, 2 | Stand-up, squat, glove-down. Without it: `low` and how long the slide is held |
| a long squat slide | The hand takes the rail (drawing only) |
| `light` | The rise that takes weight off the wheels |
| `sh` winding up, `low`, a hard carve | Loaded legs |
| a crouch with `sh` wound past 0.4 rad | Loaded legs with the arms free. Straight ahead the same crouch is the speed tuck, hands behind the back |
| `turned` changing, `more` false | The crouch that catches a spin, for a third of a second. With `more` true it goes round again and stays tall |
| the same, lower still (`low` past about 0.5) | Both hands out in front of the knees, near the road, ready to catch a slip |
| `low`, riding straight | The rider's height, any value held: standing tall from -0.6, riding at 0, leaning forward at 0.3, crouched at 0.6 with the arms free, then the tuck by `tuck` as `low` goes from 0.6 to 0.95 |
| `kick` 0 to 1, `kickF` 0 to 1 | One push, and how hard. The foot is on the road from 0.14 to 0.55 (`PLANT`, `LEAVE`), then trails and comes home to the tail. Harder is deeper and longer. Above about 0.6 the leg follows through: held out behind for a beat with the chest tipped forward against it (George: "a modified warrior 3"). The beat is drawing only, runs on after `kick` ends, and a new push, slide, tuck or hard carve cuts it short. `kickF` may grow while the foot is on the road, and the kick grows with it. Without `kickF` it is 0.6 |
| `dab` 0 to 1 | Balance lost: the inside hand is on the road within about 0.15 s and the body drops into glove-down |
| `sit` 0 to 2, in a slide | One scale for the body: 0 stand-up, 1 squat, 2 hand down. Any value between is a blend, so slides flow into each other. Without it `style` decides |
| `wt` -1 to 1 | The rider's weight, ahead of the board: hips and shoulders go to that side before the board turns. Signed like `slide`. Without it the shoulders stand in |
| `press` 0 to 1, in a slide | The weight lands: the knees give and the arms float up |
| `shV` fast, or not | A built-up start throws the arms and rises tall; a calm one only sinks and leans into the slide |
| `sh` against `slide` | The twist at the waist. Hips turn a third as much |
| `shV` | Arms flung out, trailing the turn |
| a spin slowing fast | Shoulders brake against it |
| `hung` | A caught spin: sunk into the legs, arms wide |
| `creep`, without `spun` or `letGo` | A slide held too long: stiff legs, arms up, chest left behind |
| `airbrake` 0 to 1 | Standing tall, chest to the wind, arms in a T with small corrections |
| `lean` | The body leans into the turn, torso included: left turn left lean, on the heels as on the toes and at every height. Arms go the other way, back foot pivots. In a tuck the torso reaches forward into the turn. With the key frames only (beta); without them the torso still tips out of heelside turns |
| `y` | Knees fold and stretch so the hips and head stay level over bumps |
| `foot` | Which foot pushes, on which side of the board |
| `vAir` | Nose up off the pop, knees up at the top, legs long to land |
| end of a slide, a landing | The legs give and come back |

`balance` in `rig.js` keeps the weight over the board, 62% of it toward the front foot, plus what a slide holds off it. `feet` turns the feet, `counter` moves the arms against a lean.

Feet are the quickest springs and hands the loosest (`STIFF`, `DAMP`). Board and wheels stay flat on the road however far the rider leans. The realistic skater's deck leans as his simulation says (SKATING.md).

## Key frames

Added 2026-12-23 for George's "add more animations and frames. That way, there's more poses to interpolate between in general". On beta only, by `morePoses` of `createEntities`. `?beta=1&feat=-poses` shows the skaters as on the public page, and in `game.html` `?poses=1` turns them on. Without it nothing moves differently, bit for bit. To bring it to everyone (needs George's approval), pass `morePoses: true` in `cityHost` in `site/v3/app.js`.

The first poses covered riding, pushing and slides well, but one pose stood for the whole of a jump, for all five flips and for standing still. Now:

![The same eight moments before and after](img/key-frames.jpg)

| When | Poses it goes through | Runs on |
|---|---|---|
| Any height | tall, easy, ride, soft, lean, half, crouch, then hands round the hips into the tuck | `low`, `tuck` |
| Just rolling | Two small shifts of weight | time |
| Carving | An edge pose and a deep one, for heels and for toes | `lean` |
| Ollie | Back foot to the tail, pop, front foot drags, knees up, legs open, reaching for the road | `crouch`, then `vAir` |
| Off a crest | Long and light, folded, open, reaching | `vAir`, when not `popped` |
| Landing | Knees take it, half way up, riding. Deeper the harder it lands | time since touching down |
| Five flips | Each its own kick or scoop, feet over the board, the catch | `flip`, by `trick` |
| Four grabs | Taken, then shown off when held past about 0.3 s | time held, by `grab` |
| Spinning in the air | Arms in | `spinV` |
| Manual | Too far back, level, nose about to drop | `bal` |
| Slides | The moment the wheels let go, half way to a squat, half way to a hand down | how far open, `sit` |
| Standing | Breathing, looking up and down the street, weight on the other leg, gloves | time |
| Stopping a car | The palm pushed out, the finger jabbed | time |
| Getting up | Hands and knees, one knee, half way, standing | time |
| Walking and running | Eight frames for two steps instead of four | distance walked |
| Waiting, talking | Also phone, stretch, point, laugh | time |

The push keeps its own formula, which George tuned by hand.

A row (`TRACKS`) goes through its poses without stopping at each one, and never swings past the two it is between. Two of the same pose in a row are a rest. The springs come after that, as for every pose.

To add one: write the pose in `FRAMES`, put it in a row of `TRACKS` with the moment it is reached, and run `node --test tests_js/game/frames.test.mjs tests_js/game/rig.test.mjs`. Every test of `rig.test.mjs` and `walk.test.mjs` runs on both rigs.

Beyond 45 m a skater is drawn from the first poses, so a crowd costs what it did. In Node on 2026-12-23, 48 near skaters took the same time with and without the key frames (0.7 to 0.9 ms a frame). Not measured on a phone.

## On foot

Added 2026-12-23 for George's "walk animation when going to the bus" and "make sure their skeletal rigs are easy to work with". It is the same skeleton, springs and joint limits as riding.

### Making a skater walk

Set these on the body given to `entities.skater(p)`. The player's skater can use them too.

| Field | Meaning |
|---|---|
| `move` | Missing: riding. `'walk'`: on foot; stands when it stops, runs above about 2 m/s. `'wait'`: stands about, looks up the street, shifts weight, each person in their own order. Any other name in `MOVES` also works |
| `act`, with `'wait'` | 1 talking, 2 sitting on the kerb |
| `x`, `z`, `h` | Steps follow the distance moved, so any speed fits and planted feet do not slide |
| `rise` | Metres above the street where the next foot lands, for bus steps |
| `pants`, `hat`, `skin`, `tall` | Looks, fixed per person |

Stepping off, picking the board up, putting it down and stepping on are drawn when `move` appears or goes away. They take about 0.8 s.

`entities.play(id, 'wave')` plays one move once, over whatever that skater is doing on foot.

### Adding a move

1. Add a shape to `SHAPES` in `moves.js`: hips, chest, turn, hand a, hand b, look. Side b carries the board. Never write a mirrored one: `'~name'` is the same shape the other way round.
2. Add a line to `MOVES`: the seconds it lasts and which shape is reached when.
3. Run `node --test tests_js/game/walk.test.mjs`. It tries every move in both stances against the joint limits.

```js
nod: { time: 1.2, keys: [[0, 'stand'], [0.4, 'breathe'], [1.2, 'stand']] },
```

### The joints

`J` in `rig.js` names the 17 joints: `HIPS`, `CHEST`, `HEAD`, and a pair each of `HIP`, `KNEE`, `ANK`, `TOE`, `SH`, `ELB`, `HAND`. The last letter is the side of the board: `N` nose, `T` tail. On foot the `T` hand carries the board.

### Far away

Beyond 45 m from the camera a skater is eleven boxes in one draw call instead of about 1,500 to 1,900 triangles. Its body is worked out every 2nd, 3rd or 6th frame and only moved along in between. 96 are drawn fully and 320 more simply.

## Everybody else on the street

Since January 2027 for everyone (`strangers`, off with `?feat=-strangers`) the skaters of `npc/` move like the player's new one, without his physics or the search in `pose.js`, which costs about 0.35 ms a skater. `render/easy.js` looks their pose up instead:

- `node tools/npc/bake_poses.mjs` rides the player's own skater with a random thumb and writes `render/easy_data.js`: joints for 5 heights x 5 leans x 7 angles of the board, and one push. **Run it again when the player's skater looks different**, or the street keeps the old look. It prints how far the table is off in rides it has not seen (5.8 cm a joint on 2026-12-31, mostly the hands).
- In play height, lean and angle go through springs, the eight nearest poses are mixed, and the limbs get their length back. Each skater has small differences of his own. Ollies, falls and everything on foot stay with `rig.js`; he goes over in 0.22 s.
- Within 30 m up to 10 of them also wear a kit (`dressStranger`): hoodies, T-shirts, helmets, caps. Never real cloth.
- Drawing only, so rides, replays and online are untouched. A player can turn it off under Settings, "Other skaters". Test: `tests_js/game/easy.test.mjs`.

## Joint limits

Elbows and knees fold one way, and shoulders, hips and waist turn only so far. George saw the first tuck bend its elbows backward, so this is now checked everywhere. `strain(joints, stance)` in `human.js` names every limit a body passes and by how many degrees. Use it on any new pose.

- On the board, arms and waist are held inside the limits. Legs are not moved, because the feet are on the deck: the knee turns instead, and the hips stay far enough up.
- With a hand behind the back the elbow points out to the side. Elbows swing round over a few frames, so they cannot flip.
- In a fall the limits work on the tumbling body and once more on what is drawn.
- A held pose may pass a leg limit by 6 degrees, and a leg halfway between two poses by 20 for a moment. The tests allow no more.

## A fall

1. About 0.4 s with working muscles: stays up if it can, hands go out.
2. Limp. The body tumbles within 0.7 m of the simulated skater, on the drawn road.
3. The last 0.6 s: up through one knee, back onto the board.

Before that, `wobble` shows as swaying hips and waving arms.

Since January 2027 for everyone (`falls`, off with `?feat=-falls`) a fall of the player is worked out instead, and nothing of it is drawn beforehand (`skater/fallen.js`). When he falls is decided where it was before, in `skater/rider.js`.

- `skater/tumble.js` is his body: 13 parts with weight, 12 joints with limits, muscles of human strength, contacts with the road, a wall and a car's push. `skater/reflex.js` says every tick where each joint should go: hands and knees under him, run it out while a foot is down, arms behind him and chin in on his back. A small network on top (`skater/fall_net.js`, `skater/fall_weights.js`) was trained on made-up falls and scored by damage alone.
- One honest help: up to 70 Nm that keep him upright while a foot is on the ground.
- `skater/harm.js` adds up damage by part of the body and force. At 100 he is out cold, goes limp and lies there 2.5 s before he gets up.
- The player steers with the usual controls. A second finger (L on keys), pressed after he fell, lets him go limp.
- His 17 joints travel at the end of `figure` (`FALL_AT` in `skater/player.js`), so clips, rewind and friends show the same fall. The state is at the end of the body's `save()`, only while he is down. A run says that it was ridden this way (`skater: 3`), and the server repeats it so.
- Try it: the playground `falls` (docs/PLAYGROUNDS.md). Score and training: `spikes/playgrounds/falls/score.mjs`, `train.mjs`.

## Changing it

Edit the numbers in `POSES` (or `FRAMES`, above), then run `node --test tests_js/game/rig.test.mjs`. It checks that both stances mirror, feet stay on the deck, bones keep their length, squats keep their hands off the road, the weight stays over the board, the feet stand at their angles, the knees take a bump and nothing jumps in a check, 180 or 360. Look at the result from behind as well as from the side: behind is what the player sees.

Cost, in Node on 2026-12-23: 48 skaters take about 0.8 ms a frame (0.44 before this body, 0.72 before the joint limits) and about 1,870 triangles each (950 before). Draw calls do not grow with the crowd. With 20 near and 130 far it takes 1.15 ms and 47,000 triangles, with 40 near and 260 far 2 to 3.5 ms and 94,000. Not yet measured on a phone.
