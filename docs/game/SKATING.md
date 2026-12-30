# Skating and the skater's body: the agreed direction

Purpose: how skating should work and why, so that later changes to controls, physics and animation keep the same direction. Read before changing any of them.
Status: current
Last verified: 2026-12-28, against the integration branch at cbb0f45

**(G)** marks what George decided or described as a rider. **(us)** marks an agent's suggestion or choice that George has not approved. Where this page and an older note differ, George's newest word wins. Tuning numbers stay in the code. Live has the skater of sections 2 to 6; beta has the realistic one, described at the end. The new skater's code is in `site/v3/game/skater/` and `render/pose.js`. The first skater's figure is described in [ANIMATION.md](ANIMATION.md), and the rest of the game is in [DESIGN.md](DESIGN.md).

## The rule that comes first

**(G) Movement comes from physics, energy and form.** What the skater does, and what happens to them, follows from the forces on the body and the board, the energy the rider has for the move, and how well they are positioned. It does not come from a trigger on the thumb, a scripted animation or a chance.

So before building anything that moves the skater, answer these:

- Which forces, energy or posture make it happen? A sudden thumb movement is not a reason.
- Would good form avoid it, or do it better, and would bad form show?
- **(us)** What does it add to play? Ask this before polishing realism. For a new mechanic, say the approach in two or three sentences and let George correct it before it is built.

Falls from slides are the lesson. The first version fell on sudden thumb movements, and George said it was not natural: a fall comes from too little energy for the move, or bad form that lets the wheels grip up. Later versions were more realistic but did not add much to play, and the idea was parked (section 6).

## 1. The goal

**(G)** Skating should feel like moving a physical body that is also adapting to its surroundings. The player supplies the intent. The body and the board answer with physics. It is sim-cade: the game may help with input, but what happens underneath should be proper physics.

**(G)** The body should be anatomically and physically right without much hand animation. Physics, intent and procedural rules produce the movement. A trick is judged by the motion that was attempted and what actually came of it.

**(G)** The goal is hyper-realism: a simulation that in the end cannot be told from real life, with movement that looks lifelike and varies endlessly with the input. It is good enough when it differs from a real rider's run no more than that rider's runs differ from each other.

**(G)** The body you see must be the body that is simulated. Riders read the skater's position to decide their next swipe, so a pose that doesn't match the physics is a serious miss.

**(G)** The same swipe from the same starting conditions gives the same movement, so that rides replay. A different board setup should handle differently, so that the player changes the swipe.

**(G)** The road sets the forces. The player's input and the rider's positioning decide how well they get through them. Good results come from skill, not from a bonus for being in a certain place.

## 2. Principles

| Principle | What it means for a change | Why |
|---|---|---|
| Rules, hints and intentions, then physics finds the pose **(G)** | Say what the body is trying to do and what is comfortable. Don't author the joints | It is what people do |
| One continuous range **(G)** | A tuck is the lowest squat. Height, side lean and slide angle blend with no separate modes and no jumps | Riders spend much of their time between a tuck lean and a stand-up lean, mixing all three |
| New moves fit in without rework **(G)** | A new move should work with the existing ones with little or no change to them | The system has to stay easy to maintain and grow |
| Good form is forgiving **(G)** | Good positioning gives a narrow spread of outcomes from the same small inputs. Bad form can still work, but takes more effort and can end in a clean turn, a wobble, or under or over steer. This is sensitivity, not randomness | It is what makes skill matter |
| Judge the path, not only the instant **(G)** | A rider gives up stability on purpose to make the board react, aiming for a balanced pose further on, by a route that leaves room to correct | A slide entry that looks unstable for a moment can be good skating |
| Style is variation **(G)** | Riders differ in preferences and timing on the same rules | Everyone has their own style |

**(us)** For adding a move: describe it as a goal, a few preferences and the physical limits it respects, using the inputs the body already has. Avoid a new pose, state or switch. Then check the whole range again for jumps, not only the new move.

## 3. The rider's body

**(G)** These are preferences for the search for a pose, not fixed positions.

**Balance.** Movements are small and controlled, with the weight over the board and biased toward the front foot. Every part has mass, so what hangs over the edge changes how easy balance is.

**Feet and knees.** The front foot stands near 45 degrees. The back foot moves with the job:

| Doing | Back foot and knee |
|---|---|
| Straight tuck | On the toes, toes and knee pointing fairly far forward, torso over the front leg |
| Toeside | Further up on the toes, toes and knee more forward, which is comfortable and strong |
| Heelside | The foot may sit more across the board, but the knee tries to stay over it |

The knees are the suspension.

**Lean.** Left turn, body to the left. Right turn, body to the right, torso included, on either edge and at any height.

**Upper body.** The shoulders do the large rotations and the arms the fine adjustments. The upper body counterbalances or counterspins the lower body.

- Going into a slide: the shoulders start turning, then hold. The back arm comes forward like a wide throw that stops by the rider's side. Sometimes the front arm points where they want to slide.
- Holding a check or bringing it back: the shoulders return toward the normal stance and the back arm is pulled back and away, most of all on an over-rotating heelside.
- Toeside: look downhill and open the chest downhill to catch and hold the rotation. Riders are rarely fully square.
- A slow, long stand-up 180 can happen when the shoulders don't counter and go round with the board.

**Tuck and hands.** Going straight, the shoulders are square and the hands are behind the back, on the spine. The hands go behind when the rider feels confident, and good riders get back into a tuck sooner. Leaning into a corner, the feet adjust, the rider sinks further to that side, and an arm may drop ready for a glove down. A rider losing balance puts an arm down by instinct. In a tucked corner, above all on grippy wheels, the glove may touch the road without a slide, ready to slide or as an extra point of balance. In a glove down it is the hand inside the turn.

**Arms against the wind.** Fast riders keep their arms in, more so when low: wind drag is weighed against balance. In a heelside glove down the back arm is a rudder, held close for the wind, and further out gives more control at more effort. In a grab the free arm balances like a tightrope walker's pole and the torso counters the grab. The same goes for stand-up slides.

**Heels.** As a heelside gets lower, the back heel touches the board. In a straight tuck and on toeside it stays up.

**Strength.** The rider throws their weight and twists only as hard and as fast as a person can. Strength is a slider, and the middle is the value George approved.

**Stance.** The player picks it, goofy is the default, and controls and body handle both, riding switch too.

**Pushing.** The foot on the side of the swipe pushes, so mongo works too. A short swipe is weak and a long one strong. A big push draws the leg out behind like a warrior three, held only briefly. The arms swing against the pushing leg, and George asked that the skater work that out by themself. **(us)** It is now worked out from how the legs turn the body, not scripted.

## 4. Sliding

### Setting up

**(G)** A slide has an intention: a place on the road to break traction so the line tightens through the corner. The rider positions themself before the wheels let go, has a holding pose in mind, gets there with stable inputs and small corrections, and keeps adjusting while sliding: arms and shoulders steer, legs act as suspension, weight stays toward the front.

**(G)** Where to slide and how to set up is the **player's** job. The game should not quietly do it for them. Lowering and rising well gives a balanced, controlled slide.

**(G)** Straight legs leave little room to react and make it easy to get bucked off. A very good rider can start almost straight-legged, feel the traction go and sink in smoothly. Once sliding, small inputs have a wider range of results. People also don't squat in a perfectly straight line, above all while leaning under force.

**(G)** Standing tall gives less control of the board and more of how the body's mass moves. Wheels gripping up under straight legs can pitch the rider forward down the hill (high side). Falling back into the hill (low side) is the safer way out.

### Holding, spinning and stopping

- **(G)** Every kind of slide (stand-up, squat, glove down, on either edge) can start calmly or with built-up spin, and a good rider can move between them mid-slide.
- **(G)** Carving harder breaks the wheels into a gradual slide, and easing off keeps them gripping. A slide kills speed and so tightens the corner. On slidey wheels or at speed it can instead run wide.
- **(G)** Checks stay clearly under 90 degrees to the road, so the wheels keep turning and don't flat-spot. Riders carve so that they can.
- **(G)** Rising and squatting change the weight on the wheels, and with it the grip.
- Dips and crests (2026-12-29): where the road curves up under him the wheels carry more, over a crest less. That push reaches them once: through his legs, plus the board's own weight (`totalDeckN` in `board_sim.js`). It used to be counted a second time on top of his legs, so the wheels carried almost twice what he pushed in a dip and lost grip too early over a crest.
- **(G)** Slowing hard means leaning back against it, and further back on flatter ground. On a steeper hill the rider can stay more over the board. A slide should not stop dead with the rider still upright over it.
- **(G)** At speed, traction breaks more easily, less kick out is needed, the sliding board resists less and is easy to over-rotate. Inputs need to be smaller and finer.
- **(G)** The rider anticipates the wheels letting go and kicks the board out, more or less sharply with how fast the pose is changing. The kick is shown by feet, knees and hips. It adds no spin of its own.

### Trucks, squatting and turning

**(G)**

- Tight and loose trucks change how the rider balances in a turn. Tight ones slide a little more easily, as in life, but turn just as quickly. Good riders squat on loose boards and still hold tight angles.
- The thumb leans the rider's weight and the bushings decide how far that tilts the deck. George, on the test page: "Feels more lifelike." Keep this feel when tuning.
- Any height between standing and a tuck can be held in a lean, and moving up and down should not steer more than the rider meant.
- A slow turn is no tighter than the board can make it. Slower still, the rider lifts the nose and pivots on the back wheels.
- Rebound is separate from bushing hardness, and high rebound makes slides harder to hold.

### What makes a slide good

George described it on 2026-12-28. Judge, score and train against this.

- **Stayed on (G).** The basic test: balance kept along a path of poses that takes little energy and is stable, not chaotic. Small changes of input must not give widely different results. That is what separates skilled from novice.
- **The bump test (G).** After a small bump at any moment, does the balance stay stable? Judge this, not whether a limb is over the edge: an arm forward can counter a backward lean.
- **Fail toward the hill (G).** A good skater errs toward falling into the hill, never being thrown downhill.
- **Reads the gear (G).** Feels the buzz at the edge of grip and learns where the wheels will let go. Anticipating with too little force is a fault: the board grips and the body is placed for a board that isn't there.
- **Purpose (G).** Racers pick lines for grip or exit speed, slide only as long as needed and come out linked to the next move. Fast freeriders do stand-up slides round corners to control speed, and there the slide or carve is itself the trick.
- **Entry (G).** Weight comes up to lighten the wheels. The front foot is planted firmly, knee about over the ankle or a little ahead.
- **Pre-carve (G).** A small carve the other way before a slide is an important move to master: it helps set up the slide and its direction, and unsettles the board so it lets go more easily, much like a Scandinavian flick in rally driving. The simulated board does too: a kick that is too weak from a straight line slides after a short swing the other way.
- **Steering (G).** Look where you want to go. Head and neck lead the shoulders, and the look is the reference angle. The shoulders counter-rotate ahead of time to slow and stop the turn.
- **Limbs (G).** They stay on the side being turned toward, legs and knees above all. Arms open like a tightrope walker's pole, and the very best balance with the torso. Knees are always the suspension; how deep they bend is style.
- **Coming back from a stand-up slide (G).** The front foot pulls the board to the middle as the rear foot eases its kick. In squat and glove down it is hips, arms and torso.
- **Glove down (G).** The front hand is on the road heelside, the rear hand toeside, where it works as a rudder for the shoulders. In a squat the arm that would touch points forward or rests without strain.
- **Skill (G).** A weaker rider sometimes takes worse paths and reacts more slowly. When asked for something risky, such as a slide from a deep tuck, the rider moves to what the thumb asks as quickly as possible.
- **Planning (G).** Skaters plan their line a few seconds ahead, carry it out, and keep adjusting with their limbs as the road and the ride change.

The order of work, for fixed form and skill first, is an agent's plan **(us)**: the bump test as the main score, then a spread of skill, then variety of style, then energy per limb.

### The road

**(G)** A banked corner grips more, and a slide there drops the rider toward the apex. An off-camber corner lets go sooner. Exception, agreed: hit the bank fast enough and the rider still drifts outward at first. All of this comes from the road's shape and gravity, not a rule per corner. The slide physics reads the road's sideways slope (built, not judged by George).

## 5. Controls

**(G)** One thumb, on a phone: the single swipe scheme is the control scheme for the new skater. Two sticks are parked (2026-12-26); don't bring them up unless George does. The thumb should be like handling a physical weight, with enough finesse to choose between gripping a corner and sliding round it.

- The thumb's height is the body's height, and means the same rolling and sliding: forward is low, back is tall. The range from standing to squatting is where riders live, so it gets plenty of thumb travel.
- The white line is the visible top of the area. Its height, and how far the area may move to meet the thumb, are settings. Later, boards differ in height.
- **Spins are one gesture**, approved: swipe to a side, curve round like a U and lift for a 180. Draw the full circle for a 360. Stop before it closes and stay for a 270 check, held until the lift. A swipe and a plain lift is not a spin, and a stroke out and down never spins. Do not loosen or tighten this without a new word from George.
- A held swipe is a check, and a check never turns into a 180 by itself.
- **Slide grabs:** while one thumb holds the slide, a second finger is the hand on the board. The grabs sit on one cross that never moves: still is melon, up nose, down tail, left Indy, right stalefish. Their names stay quiet.
- Most flips take an upward swipe, so the player pops and controls how hard.
- Steering, standing up from a crouch and tucking must not set off a trick by accident.
- Examples of a move loop until the player moves on, with the thumb motion drawn over them. A taught trick has a Reset, a thumb hint and the player's own swipes to compare.

## 6. Parked, later and not built

**Falls from slides: parked (G).** Falls from the force on the body, form and energy were built in four versions on a branch (draft PR 243) and never reached beta. George: "neat but doesn't add much to gameplay. Let's park it for now." Do not bring it up again unless George does. If it comes back, the direction agreed so far is:

- Causes are too little energy, bad form that grips the wheels, the force on the body, lost balance and feet sliding off. Never thumb speed.
- There is a warning first: a wobble the rider can recover from by sinking down, perhaps with a gut reaction to a sudden loss of grip. Better riders recover sooner and save more.
- No limp ragdoll. The body keeps trying to save itself and may run it out.

The new skater on beta still falls from bad landings, walls, cars and being far off balance **(us)**.

**Later (G)**, none promised for a date: tic-tacs (swinging the board side to side with the nose up to gain speed), speed wobble (the realistic skater already has it, see the end of this page), water hazards, named riding styles (a first one taken from video was set aside). Air grabs were dropped in favour of slide grabs. Road roughness, perhaps from the level generator. Two thumbs and help for the player's input. Buggy ollies and flips are acceptable for now: carving and slides are the bulk of the game.

**(us)** Manuals have no thumb gesture yet. Before more tricks, the physics will likely need the board as its own body that can pitch on an axle, a force from each foot, and feet that can leave the board.

## 7. Where it stands

| | What it has |
|---|---|
| Live for everyone, since 2026-12-27 | The new skater: sliding wheels, a body posed by rules, pushing, spins, slide grabs, trucks and strength |
| Beta ([its own address](https://deathfog-beta.dgcnpbvrvf.workers.dev/v3/)) | The realistic skater, described at the end of this page. `?feat=-sim2` brings the live one back |
| Test pages | Where a change is tried and refined first, including a structured test bed and a small track with banked, flat and off-camber corners |

**(G)** The new skater was a full replacement: no effort goes into running the old one beside it. Animation work stays on beta until it is ready, then one release to everyone, only on George's yes.

**Rules the code keeps to (us).** A ride replays exactly from its inputs. So anything that changes the ride (grip, weight on the trucks, balance that causes falls) belongs in the fixed-step physics, and drawing only reads from it. A change to the physics must not silently break saved rides and clips, and online play must switch both ends together.

## 8. How to judge a change

- **(G)** George tries it on a playground or test page and refines it until both agree it is good. Then it is cleaned up, reviewed once and put on beta. He rides it on his phone, and no script replaces that.
- **(G)** Keep free skate, and add a structured test bed: several tries at a set slide, rating how well it was done, how real the skater moved and how real the board slid, with measurements from the thumb, so results can be reproduced.
- **(G)** Keep a note for each category, but a problem seen in one may need its fix in another, or in several.
- **(us)** Look along the whole chain (thumb, how the game read it, body, weight, slide) before choosing a fix, and replay every kept attempt after it.
- **(us)** Form can be measured: run the same move many times with tiny nudges and see how far the results spread. Stable poses suit cruising and tucks, quicker ones the moment before a move.

## 9. Open questions

- How the captured motion of real riders, from video, should feed the simulation. George asked to explore it and will give his own footage **(G)**.
- Waiting for George's verdict: slide grabs, the pivot, the push's arms, walking and running, trick practice and the skater page. See [DESIGN.md](DESIGN.md) section 9.
- Should strength also make the rider push harder and jump higher?
- How much should the game help a player who sets up badly, short of doing it for them?

## 10. Changing this document

A change to how skating works or looks goes here in the same pull request. Add what George says, mark it **(G)**, and replace what it overrides.

## The realistic skater on beta (sim2, since 2026-12-28)
George, 2026-12-28: on beta it is the skater everybody rides, the live page is the comparison. `sim2: featOn('sim2', true)` in `site/v3/app.js`; `?feat=-sim2` brings today's back, also through the Overworld into the levels. The live page never loads it.
- `site/v3/game/skater/player2.js` (the game's side) on `sim2.js` (`board_sim.js` four wheels, `biomech.js` his body, `hardware.js` real parts). How it compares with recorded runs: `spikes/calibration/`.
- The drawn board (2026-12-30, George: "seems to be static"): deck and wheels are drawn as the simulation has them, `tilt` counted to the right of the nose, in carves, slides and switch alike, and each axle steers by its own truck's angle. His body's lean no longer tips the deck. At speed that is little: about 7 degrees at 9 mph, 3 at 18, 1.5 at 31, 10 to 13 in a slide. Test: `board_lean.test.mjs`.
- Leaning into the hill (2026-12-28): sliding wheels brake him, which tips him downhill over the board, so he leans back uphill against it. `HILL` in `biomech.js`, `thetaLon` beside the older lean across his path; about 27 degrees back at 60 to 80 degrees of slide with full skill. `lonErr` tells how far he is off and which way: plus is downhill (the high side), minus into the hill. When the road suddenly grips more he goes downhill, when it grips less he drops into the hill; a new rider reacts late and hangs 20 degrees or more too far downhill in deep slides. It reads the ride and does not change it: wobble, energy and falls do not use it yet. The drawn body does: before, he was drawn hanging over the downhill edge in deep slides. Far back in a low slide a leg lies almost level and its knee used to snap across in one frame; `swingJoints` in `pose.js` turns it over a few (elbows too). Its reaction times are assumed, not measured. Known: he kicks before his body has crossed over from the turn before, so his lean across his path is still on the old side early in a slide.
- Counter-rotation in a check **(G)** (2026-12-28, after George rode it; rebuilt with the one body): the board is held at 72 to 78 degrees, his shoulders wound about 70 degrees against it, his chest to the road ahead. He twists the board against his hips (`CHECK.twist` in `biomech.js`); weight on the front foot alone swung all of him round. His way still turns 7 to 21 degrees a second, about half of what it does without. Letting go unwinds him. Rotation is traded between board, hips and shoulders and only the road (wheels, the weight on one foot or the other, a glove) gives or takes any; exceptions: a joint at its end is cut at what the shoes hold, spins have a limit, and near standstill he is turned by hand. Convention: `psiUpper` and `psiPelvis` are turns against the board, + to the right, as `slide`; goofy with the nose turned right is a heelside. `near` (the dot, the chirp, getting ready) is how close a carve is to letting go. The other skater, `player.js`, still looks up the road when he slides switch.
- Speed wobble (2026-12-28, George asked whether the simulation shows it: it does, nobody wrote it in). With a passive rider a small wobble starts to grow at about 42 mph on Ryan's 55/20 board, at 18 mph with the 20 degree truck in front, and at 29 mph both ways with two trucks alike. The exact speeds rest on assumed bushing and ankle values. The board stays that way; the rider learns: a little more weight on the front foot and looser ankles with skill, from about 27 mph up (`WOBBLE` in `biomech.js`). **(G)** Riding switch on split trucks is nothing to train for: nobody does it for more than a few seconds before sliding back.
- Sliding round (2026-12-28): the U of section 5 brings the board all the way round, into switch or back out of it, in 93 to 100 % of tries. He presses the end that turns it on, straightens up early and lets the other end take over (`ROUND` in `biomech.js` and `slide_sense.js`). The faster he goes the earlier he stops the turn; still, near-beginners at 13 to 20 m/s on split trucks sometimes come round once more (16 of 250 rides), because the board is unstable in switch. The full circle (360) comes round in more than nine of ten.
- Lessons (2026-12-29): the realistic skater has `edging` set in every slide and no `style`, so he says what a slide was himself (`check` in `player2.js`, in ticks) and `ui/lessons.js` goes by that: a slide of 0.4 s or more, the board at least 0.6 rad across and not brought round, is a hand-down slide with the hand on the road for 0.2 s, else stand-up or squat by his height. His own paths are `REAL_LESSONS` (squat asked level, a wider swirl for the 360). He has **no 270 check**: stopped short of the circle he still goes all the way round, so that lesson is not in his list. Tests: `lessons_real.test.mjs`.
- Walking pace (2026-12-28): he throws himself into a turn only as far as he can still catch (`CATCH` in `biomech.js`); before, a full lean at 2 m/s laid him over.
- **(G)** The thumb controls his body, and the board and its grip follow from that. It is the only way to swipe: "Set the angle" and the Swipes setting are gone (George, 2026-12-28). The thumb sets how he stands, how far he leans and how hard he kicks; he brings his body across, kicks once and keeps his balance. Until the board lets go only the thumb decides, not the trained balance, so weak or badly timed swipes fail. No help for the player for now, only for how lifelike the skater moves. How it was trained: `spikes/controller/README.md`.
- One body (2026-12-28). George: "Seems like a big miss if the player pose does not match his physics". What is drawn is what the physics feels:
  - each foot has a leg of its own, a spring with a limit (`LEGS`), and carries its own share of him; what the two push unequally turns the board;
  - his trunk, head and arms are a weight on his hips that swings and is brought back (`TRUNK`), and his back bends and twists along its length instead of being one rod;
  - the drawn body's weight is put where the physics has it, within 3 mm (it was 2 to 9 cm off in height and up to 26 degrees in lean);
  - his back knee stays tucked toward the front one in low toeside slides;
  - clips and online friends carry the same numbers, so they show the same body. Riders on the older version can't join online rides with the new one.
  The strengths, delays and limits are assumed, not measured. The live page's skater draws exactly as before.
- A connected body **(G)** (George, 2026-12-29: "The real human body is a connected system"; a force on one joint is felt by the next): rules for how joints and weights push on each other, and a trained controller that rides on that body.
  - Head first, then shoulders, torso and hips **(G)**: his chest goes after his gaze, his hips after his chest (`CHEST` in `biomech.js`). How far his hips and chest are turned at rest decides how alike his two sides are: further from the nose, a 180 came round far more easily to one side and short flicks slid less often. The chest that is drawn is the one that is simulated.
  - Two arms with joints and weight of their own (`arms.js`): swinging them one way tips the rest of him the other way. In a tuck both hands lie behind his back **(G)**.
  - Hips and two knees with weight of their own (`KNEES`): the board shoved out, his trunk and his turning hips push them about, and they press the rails. What he asks of a rail still arrives at once, and a steady carve is what it was.
  - Tension (`TENSE`): the controller braces or loosens legs, waist and arms by itself as it rides **(G)**, around the style set with Tension on the skater page, loose to locked in **(G)**. A bump reaches him a moment before his legs have answered.
  - The drawing takes hips, back, neck, arms and knees to the posture with muscles of limited strength, all joints solved together (`render/skeleton.js`). Calm comes first **(G)**: his neck cancels what his chest does. A joint that can't push harder slows all of him, so he moves as one.
  - The strengths, weights and delays are assumed, not measured. It makes him move more like a person; falls in made-up slides are about half of what they were, also thanks to the training.
- Pre-carve **(G)** (George, 2026-12-28: "an important move to master for downhill skating", it sets up the slide and loosens the board, as a Scandinavian flick): the board now lets go more easily after one (physics, 2026-12-29). The weakest kick that slides, mean of six boards and speeds: 0.38 of a full one from a straight line, 0.32 after a swing the other way (measured on real boards and the connected body). Before this change: 0.27, 0.24 to 0.26, 0.26 to 0.29, and since a swipe counts from 0.3 up, the set-up hardly ever decided. Of kicks from 0.12 to 0.52, with a lean of 0.6, clearly more slide after the swing than from a straight line (one_body.test.mjs counts them); a single kick can slide either way. What changed: a kick is a jab of a tenth of a second at speed instead of a quarter of a second under which every carve built up (`KICK`, up to 14 ticks at walking pace, `SLOW`, in slide_sense.js); from a deep crouch, where he has no room to drop, it is a longer shove (`LOW`); he doesn't start it while the road pushes back hard, as in a landing (`HEAVY`); and after it he sinks softly and stays light until the board is round (`KICK.soft` in biomech.js), where catching himself at once pressed the wheels back into the road, and he never drops faster than he can stop gently (`KICK.deep`). That also made glove-down slides reliable: on the race board 0 of 400 lost with default skill and strength (4 % before), a warning in 4 % (32 % before). With a real thumb: 70 px in 120 ms never slides from straight, always after 20 px the other way.
- Control during a slide **(G)** (George, 2026-12-29: once traction breaks he wants to rotate on into a 180, counter-rotate to hold the slide, make fine corrections, and swing it like a pendulum; the angle must not lock by itself): the intent has `turn`, how fast his shoulders go round in rad/s (`CONTROL` in `biomech.js`).
  - His shoulders go first, the board follows 0.13 s later (0.2 s when he turns back). With `turn` at zero he doesn't lock the angle: bumps, bends and the wheels move it (within two seconds on a rough road between some 70 and 90 degrees standing, 77 and 92 with a glove down), and the player corrects it. There is no chance in it.
  - Shoulders that keep going carry the board past square into a 180, in about 1 s to 0.6 s from 65 degrees on, as fast as they turn. His weight starts across together with his shoulders (`see`, `nimble`): when it started only at square, the board stalled at 150 degrees and swung back. Turned back before square, they catch it.
  - A pendulum **(G)** (George, 2026-12-29: round to 120, 150 or 180 degrees, still sliding, through a whole corner on the same hand if you like, and then back to regular, "one continuous long drawn out motion"): where his shoulders stop, he holds the board, before square or past it (100 to 165 degrees tried). At 180 it rolls, and leaning on he rides backwards in a turn the other way, his hand on the road. Shoulders turned back swing the board home: about 0.7 s from 120 degrees to under 30, 1.2 s from 180, because there he has to kick it loose first. The lean in the intent keeps the sign it had when the slide began; `slide_sense.js` (`far`) turns it over past square, because the wheels then push him the other way across his path but against the same edge. Between some 80 and 100 degrees the wheels only brake and there is little to lean on: he passes through. `round` in the board's state says how far round he is. While the board still swings one way he does not throw his weight the other way (`OVER.still`): he fell in 6 of 10. Rolling backwards he keeps resting on his hand; when it only skimmed the road, as in a plain carve, he straightened up in wide bends and it left the road. A whole 90 degree bend ridden that way by a simple steersman (30 and 45 m radius, 13 and 17 m/s, 8 % downhill, three boards): 136 of 144 rides slide in, ride it backwards and come out regular, the drawn hand within 12 cm of the road for 95 % of the way.
  - Odd swirls of the thumb sometimes spun him 3 to 7 times round while he lay over sideways (55 of 24,000 made-up swirls). Leaning over, his ankles and hips have to go right round with every turn of the board, and they can do that only so fast (`JOINTS` in `biomech.js`, assumed: 4 rad/s times how far he leans over). Beyond it they hold his hips back and drag his weight round with them. Now none goes past two turns, and 180s and 360s come as easily as before. There is no limit on the number of turns.
  - With a glove down the same hand stays on the road the whole way and helps his shoulders round, and he stays up the hill of the board.
  - In 6,480 made-up rides (three heights, three boards, 8 to 18 m/s, all skills and strengths) he lost his balance in 0.7 % (43) during these moves, and in 4,320 with a pendulum past square in 0.9 % (37). Another 1 % fell afterwards, riding the split-truck race board backwards with the thumb still far out.
  - All strengths and delays are assumed. Without `turn` (keys, older saved rides) the angle goes by how hard he leans, as before. Tests: `slide_control.test.mjs`.
- The thumb in a slide **(G)** (George, 2026-12-29: "give the thumb a little bit more room to work with so that small twitches when starting a slide don't result in an overrotation or a check. Find a good balance because we also have limited screen real estate"; on the version described here: "Yes feels better"): `follow` in `ui/thumb.js`, on for the realistic skater only. Position, movement and what he is doing count together:
  - A swipe is a check, a long one too. Only one sweep over 160 px (or 41 % of a narrow screen) goes on past square without a stop.
  - The sweep counts from the middle: a carve the other way first (pre-carve), or a slide the other way, adds nothing to it. Thrown straight over from one slide into the next, the thumb starts afresh and `turn` stays away from the body until the board has come through straight (`thrown` in `slide_sense.js`, for the controller too); otherwise he held on to the old angle or went round to backwards (54 of 120 rides with four linked glove-down slides, now 6; 1 before this control existed). Half of the rest came from his hand: it went to the road with the swipe, before his body had crossed over, so he leaned on it the wrong way. Now, swinging over from a slide the other way, it goes down as the board comes through straight (`handWith` in `ui/thumb.js`); out of plain riding it goes down at once, because without it short swipes (50 to 70 px) slide much less often. Until square the hand is on the side where his weight hangs, not where the thumb points. Of 1,440 such rides 33 go round past square by themselves with swipes of 100 px (174 before, 31 without this control), 50 with 120 px (208 before, 54 without).
  - Wherever the thumb rests for a quarter of a second is its new middle. Around it px count little and further out nearly in full (`calm`, 14 px, no dead zone). Outward turns his shoulders on, back closes the angle, and turning back first takes away what they still owe (`owed`, because shoulders can't go as fast as a flick).
  - Past square the thumb's place counts, not its movement: as far out as it is, so far round he goes, up to backwards at the edge of the screen. However little screen is left, it never gets more sensitive than with 44 px (`leastRoom`); without that limit a trembling thumb near the edge spun him round. The price: after a swipe that ended at the edge he has to ease back before he can push on.
  - Riding backwards, the thumb all the way out is straight on, up to 40 px back is a tighter line, further back throws the board out again, and home is regular. Lifting leaves him in switch. Short of about 174 degrees the wheels scrub instead of rolling, so once the thumb means backwards small pulls back wait until he rolls (`nearly`).
  - The upper half of the area is a hand on the road, and in it a slower swipe already slides (`swipeLow`), because that was the move that failed most: 290 of 300 glove-down swipes slide, 126 before.
  - Measured with made-up thumbs: twitches up to 22 px as the slide starts move the angle by 8 degrees or less and never turn him round. After changing the thumb or what the body does with `turn`, run `twitch`, `room`, `tune`, `pend` and `cornerthumb` in `spikes/touch_map/checks/`; `spikes/touch_map/` also builds the map of the area. Tests: `slide_thumb.test.mjs`.
- A swipe that comes before a landing waits: he takes up the landing first, while the wheels carry two to six times his weight, then he kicks (`RIDE.heavy` in `ride2.js`).
- From one slide into the next he first lets the old one go, then swings over and kicks as his weight passes the board. The second slide comes about 0.8 s after the swipe.
- Plain carves (2026-12-28, after George: "notably worse than before"): with normal skill his body tipped to the outside of the turn, because the board turned in before he had leaned. Now he leans first and presses the rail only a little ahead of his lean (`CARVE` in `biomech.js`; it does nothing in a slide he asked for; its numbers are tuned, not measured). A brisk carve is no longer read as a swipe (same limit as the live page), and the score calls it a slide only when the board points about 13 degrees off its way (`isSlide` in `sim2.js`). Tests: `tests_js/game/player2.test.mjs`, at skill 0, 0.55 and 1. He gives more rail coming up out of a turn than going in, and his hips help him over. Known: crossing over from a full lean to the other takes longer than on the live page, and at 20 mph the wobble warning can flash for about a quarter of a second.
- Low turns (2026-12-28): turning in while dropping into a tuck puts his hand on the road. That alone no longer means a slide (`wish` in the intent says whether the player asked for one), and in a carve he leans no further than the wheels can carry. In a carve the hand only skims the road (`CARVE.hand`), because weight on it is grip the wheels lose: with full weight on it, a deep tucked turn still drifted out up to 63 degrees. The longest wobble there went from 0.73 to 0.13 s. The cruiser board still flashes it in hard carves and at about 21 m/s.
- Moves (2026-12-28, George: "push animation does not work", tricks "don't really work"): pushing, mongo, ollies, flips, turns in the air, manual, the nose-up pivot, grabs, crests, walls, falling, getting up and walking are the live page's own code (`rider.js`) on top of this simulation. `skater/ride2.js` gives the simulation the shape of `slide.js`, which is all `rider.js` knows. While he only rides, it changes no number. With a foot on the road the wheels still roll in the simulation and he leans less; in the air, on foot and in a fall the simulation waits. Before, a push only added speed and no foot ever left the board.
- A push here is a leg's force (`legPush` in `ride2.js`): along the line from hip to foot, plus what the hip swings, never more than a shoe grips, nothing left at his top push speed. **(G)** That is 20 mph (George, 2026-12-28), a setting of the skater from 10 to 30 (`push` in `open/gear.js`, `pushTop` on the ride, shown only with this skater); online everybody has 20. The strength is assumed (`LEG`), set so that three pushes take him about as fast as on the live page (4.7 m/s in the example). Pushing on and on, flat: 19 mph, uphill at 10 %: about 15. Set to 30 he gets to about 26 on the flat, more is not in his legs. An ollie rises about 0.55 m instead of 0.68, because his legs throw first.
- Arms in tricks (2026-12-28, George: "make the arms look more natural and animated for counterbalance to his motion"): `feelAir` in `pose.js`, no pose per trick. Off the road his arms swing against what his legs and the board turn, about all three axes, stay behind when he turns, and are weights on a spring: they drop as he pops, float up in the air, swing down at the landing. It is the rule of the pushing arms, in the air. The page draws everybody from the packed figure, so `dress` in `player2.js` switches it on there. Drawing only: the arms do not turn him or save a landing. The trained controller for slides cannot be used here, it only knows wheels on a road. The angles and times (`air`, `spring`, `float`, `trail`) are assumed.
- Online, a run is checked on the board it was ridden on, ready-made (`preset`) or built, with the rider's weight (`own`), with everything the thumb or the controller asked of his body: the intent is recorded beside steer, thr and btn (`MIND` in `core/inputlog.js`) and reaches him in every mode he rides in. A new number in the intent has to be added to `MIND`, or it never reaches the physics. A saved ride keeps it too (`minds`).
- Weak spots: low slides that end in switch on split trucks wobble (108 of 1,200 would have fallen; nothing to train for, see speed wobble). At walking pace (4 m/s) the thumb counts for little: half of the swipes a second after a push and a quarter of those after an ollie fail. A beginner can run a little past sideways in a half-low slide (at most 106 degrees).
- Board workshop (2026-12-29, George: "wrenching on your own skateboard"). A board he builds and the skater's weight go into the simulation (`skater/workshop.js`, kept by `open/garage.js`):
  - Wheelbase (`wb`) is measured between the closest bolts of the two trucks, as makers print it. Axle to axle is that plus what each truck reaches past its closest bolt (`dxAxle`, about 0.8 in on own boards), added once in `mountBoard`; turning, weight on each truck and stability all use axle to axle.
  - Whose measurements (2026-12-29, George: credit Riot and link to their site): the trucks a new board starts from follow the [Riot Truck Database](https://riot-mfg.com/riot-truck-database/), by Riot and the riders who measured for it; the place of the axle past the bolts was checked against whole trucks measured by Nelson Longboards (tools/gear-lab/TRUCK.md). Both stand under the truck settings (`CREDIT` in `open/bench.js`). Keep them there.
  - What a change does (2026-12-29, George: diagrams like the turn for a lean, also with uneven weight and foot places). The turn is not a formula: `skater/turning.js` puts the ride's own board on level ground, holds its deck at the lean and reads the turn off, with his weight split between the feet and the feet where the board has them. With the same lean, speed and 60 % in front it is within 4 to 8 % of what he really rides at half lean (4 to 14 m/s, a test holds it to that); at full lean the two are up to 13 to 25 % apart, because there he moves his weight and eases off. Standing, the split hardly matters; at 8 m/s and 1.5 degrees the single kick turns in 10.3 m with 30 % in front and 13.7 m with 70 %. When the wheels of a truck are past what they can hold, or more lean would only turn it wider, it says so instead of giving a radius. In the ride his weight split counts too, and so do his feet.
  - Where he stands (2026-12-29, George by card: "Wait for the next body training", then connected). `footF` and `footR` reach the ride as `feet: { half, mid }` (`feetOf` in `workshop.js`, `hw.feet` in `biomech.js`): half his stance, and how far ahead of the middle between the trucks he stands. A foot goes 7 cm forward or back of the usual 26 cm from the middle (`STAND`), because that is what he practised; the sliders end there, so their range moves with the wheelbase. The skater in the picture stands there too, also for friends online and in clips (two numbers at the end of the figure, `packStand` in `player.js`). Ready-made boards have no foot places and ride in the usual ones. Standing far forward costs him nothing nose first, but in switch he loses his balance in low slides about twice to five times as often, and the page says so. `rider.js` still puts every foot in the usual place; `feet()` in `player2.js` takes it from there to his own, so that no foot jumps when it comes back to the board. Falls and slides by foot place: tools/gear-test/README.md, "Where he stands".
  - Length and wheelbase are two settings (George, 2026-12-30; before, a longer deck moved the trucks apart). At a fixed wheelbase a longer deck has a longer nose and tail: `beyond(build)` shares it out, and a kick begins 70 mm past the closest bolts on every length. Each slider ends where the other leaves no room: a baseplate needs 80 mm of wood past its closest bolts, 115 mm where there is a kick (`LEAST`, assumed). Boards saved before keep both numbers.
  - Rocker is one smooth curve (George, 2026-12-30: placed precisely, may run past the bolts, directional, or camber): `rocker` mm deep at `rockAt`, run out `rockF` inches ahead and `rockR` behind of that. `skater/deck_line.js` has it, for the page and the gear bench alike. The trucks sit on flat, level mounts wherever it runs (George, 2026-12-29 and 30: flush mounts keep their true geometry), so neither ride height nor baseplate angle changes with it; the wood is drawn cut away or left standing there. Not in the ride yet.
  - A micro drop has a depth, a length and a place (`dropLen`, `dropAt`; George, 2026-12-30: to fit it to the stance). It stays between the trucks. The ride knows its depth and takes him to stand in it, wherever his feet are.
  - Another baseplate angle leaves the ride height as it is (George, 2026-12-30; `setAngle`): the pivot moves in the baseplate (`bpa`). At a fixed height an angle does less to the turn than it seemed: 16 degrees more turn 11 m into 10 m, begun at 18 mph; with the height changing along it was 11.2 into 9.4.
  - Where the holes are (2026-12-29, George: "too far back"): until then the kicktail decks had them 3.5 in from both ends. Makers leave 1.6 to 2.1 in before the first bolts and 5 to 5.5 in behind the last on a 36 in deck with one kick ([Darkside](https://longboardsusa.com/products/rayne-darkside-36-freeride-longboard-deck)), with 22 to 25 in between the trucks ([Roton](https://longboardsusa.com/products/rocket-roton-35-6-downhill-freeride-longboard-deck), [Schenk](https://longboardsusa.com/products/rocket-domination-schenk-pro-35-82-downhill-freeride-longboard-deck), [Speed Kicktail](https://longboardsusa.com/products/speed-kicktail-36-downhill-freeride-longboard-deck)), and 24.5 to 26 in on a 39 in deck with two ([Tesseract](https://loadedboards.com/products/basalt-tesseract-longboard-skateboard)). New boards: 24 in on 36 with one kick, 25.25 on 39 with two. The deck without a kick, 19.69 on 30.75, was within what makers print ([Excalibur](https://longboardsusa.com/products/rocket-excalibur-bumpy-hales-pro-30-downhill-longboard-deck), [Micro](https://longboardsusa.com/products/rocket-micro-freire-pro-30-5-downhill-freeride-longboard-deck)) and stayed. `beyond(build)` in `workshop.js` says how much wood lies past the bolts. Since 2026-12-29 the ready-made boards have them too (Freeride 24 in instead of 24.5, Cruiser 25.25 instead of 26.5) and ride with the axles where they are drawn, before 1.8 in further apart.
  - The turn is wheelbase (axle to axle) / (tan front + tan back), each from tan(steer) = sin(lean) x tan(baseplate angle). Rake does not change it.
  - Ride height and rake set how the board leans in and stands up: his weight tips the deck with load x lean x arm, the turn stands it up with side force x arm, arm = ride height + deck - rake / cos(angle). Checked against the truck worked out in space (`tests_js/game/workshop.test.mjs`). So it is on every board, ready-made ones too: these had a simpler sum before, without the load that tips the deck. In a slide both fade, because his balance was learned that way.
  - Assumed, not measured: a bushing's stiffness grows with (diameter^4 - hole^4), and a wider one stops the lean sooner by the same share.
  - Ready-made boards have the same arms since 2026-12-29, and the axles where their holes put them. For the same thumb the Freeride and the Cruiser now carve 40 to 60 % wider (60 px at 12 m/s: radius 25 to 39 m and 24 to 36 m), as boards built in the workshop already did; the race board carves about 15 % tighter (34 to 29 m).
  - Speed wobble (2026-12-29): with the longer arm of real trucks the board began to swing by itself after fast slides and never calmed down. So on an own board his ankles firm up from 6 to 18 m/s, by the length of the arm (`CALM` in `board_sim.js`, assumed), as a rider does. A short board turns more for the same lean and swings sooner, so below 30 in from axle to axle they firm up more. While he kicks for a slide they let go.
  - Weaving after a slide (2026-12-29): on ready-made boards with the numbers of real trucks he fell 142 times in 2,400 made-up slides (24 with the old ones), nearly always between two linked slides with the wheels holding again. The board swung from side to side under him about twice a second, because he steered it back only by how far he was off balance. Now also by how fast he is tipping (`TIPPING` in `biomech.js`, assumed), as anyone who can ride does. With it, and trained on it: 102 falls in 12,000 slides, against 143 with the old boards, and 30 slides past 95 degrees instead of 66. Ryan's rides: 3.6 km/h off, before 4.1.
    - The kick: longer arms stand the board up more against it, so he digs in harder on such boards (`dig`), and neither the reflex nor his ankles work against his own kick. Short flicks slide about as often as before: standing, 60 / 65 / 70 px, race board 58 / 86 / 82 % (60 / 85 / 82 before), Freeride 60 / 83 / 89 (59 / 83 / 94), Cruiser 54 / 82 / 86 (61 / 89 / 97).
    - The price: two slides linked in less than 0.85 s. At 0.8 s from swipe to swipe the second one reaches 26 degrees instead of 37, from 0.9 s on it comes every time. Held slides stand up to 8 degrees less across (a hard swipe on the race board: 49 instead of 55) and brake up to an eighth less; that comes from the new training. In a whole bend backwards with the hand down he strays further from his line, typically 4.8 m instead of 3.3. Small wheels caught in a rail groove climb out of a full lean up to 9 m/s, before up to 6.
    - Speed wobble comes later: for the usual rider (skill 0.55) from 26 m/s on the Cruiser (before 20) and not up to 30 m/s on the other two (before 23); for a beginner (0.1) from 23 m/s on Cruiser and Freeride (before 17) and 30 on the race board (before 23); on the split race board ridden backwards from 20 (before 11). Whether the reflex should do that much is not measured on real riders.
  - Micro drop and flush mount lower where he stands against the trucks, so they shorten the arm. Bolts to kingpin (`kpo`) moves the axle along the deck, and so axle to axle. It is 3 mm on boards built here since 2026-12-29 (George's choice), as on trucks measured whole (`tools/gear-lab/TRUCK.md`), and saved boards got it too unless the rider had set it himself. Before it was a guess of 26 mm: the axles stood 1.8 in too far apart and boards turned 6 to 8 % wider. The ready-made boards have the real place too (`AT` in `hardware.js`), with holes as makers drill them (Freeride 24 in apart, Cruiser 25.25), and the Freeride has the measured numbers of a Caliber II; it had some of a Paris V3 before, 3.4 mm of rake among them.
  - Drawn and kept, but not in the ride yet (2026-12-29, marked `soon`): seat depth, the pivot and its cup, each bushing's own height, the washer cup's height and wall, wheel width, edge radius, core size and width, and skin. A core set inside the middle rides like a center set. They wait for the physics test bench.
  - The deck's shape and the weights under it ride since 2026-12-30 (`skater/deck_ride.js`, own boards only; `deck.ride` in what `specOf` gives). Everything rests on the bench's models, nothing was measured on a real deck.
    - Rocker, camber, micro drop and flush mount set how high the wood stands under each foot, and so the arm of the truck that foot loads. It follows his weight as he shifts it. The trucks keep their own angle.
    - The loaded deck sags and stands both trucks steeper, 0.5 to 1.6 degrees when he just stands on the three start boards, more in a hard turn, less with concave or a stiffer deck. Table: `deck_ride_table.js`, made by `node tools/gear-lab/live_deck.mjs make`.
    - Concave and contour set how much his feet can turn the board; in a slide the braking takes its share first. That share stops at 0.7 of his weight (`TAKEN`, assumed): without a stop light swipes on the race board failed to slide more often than before.
    - Weights (`build.weights`, up to four of `{ lb, behind, below }`; `weightsOf(build)` gives them where they fit) make the board heavier and slower to swing and to lean, load their end, and in a slide pull that end ahead. So does the longer tail of a single kick.
    - What it comes to is mostly small, in steady turns and while things change alike. Clear: concave on bad pavement (8 % less shimmy at 20 mm than flat). With an 8 mm drop, 4 to 24 in of length turns 7 % tighter. 3 lb at the tail delays a slide by 28 ms. The rest stays under what a rider would notice.
  - Boards saved with outer mounting holes keep their trucks where they were: the holes are added to the wheelbase (`cleanBuild`), up to 28 in. If front and back used different holes, the axles stay as far apart, but he stands in the middle between them again (6 mm for each hole of difference).
  - Risers (George, 2026-12-29): front and back, in eighths of an inch up to a half, set with the deck. One adds to the ride height of its end, and so to the arm.
  - Why taller trucks lean more easily when slow and less when fast. Four things turn the deck: foot pressure (load x its distance c from the middle), the load on a deck that already leans (load x lean x arm, tips it over), the side force of the turn (side force x arm, stands it up) and the bushings (k x lean, stand it up). So load x c = k x lean + arm x (side force - load x lean). The arm, which height makes longer, helps him over while the side force in g is smaller than the deck's lean in radians, and works against him once it is larger. Both sides change over at speed^2 = g x wheelbase / (tan front + tan back), about 2 m/s (4 to 5 mph) for usual boards. Height is all but indifferent there.
    - With the foot pressure 25 mm off the middle, trucks of 50 and 75 mm: 8.8 and 9.5 degrees of lean at 1 m/s, 7.1 and 7.1 at 2 m/s, 2.8 and 2.1 at 5 m/s. Worked out by hand in the review of PR 332, and the simulation gives the same to 0.1 degrees.
    - A rider who leans his body and keeps his ankles stiff gets the same change of sign: his ankles pull the deck over by the angle between body and deck, which grows with the same side force.
    - Shops and makers say "higher means more carve potential, lower means more stability", without naming a speed ([Stoked](https://stokedrideshop.com/blogs/trucks)). That agrees with the slow half. For the fast half we found no measurement either way; it rests on the statics above. If George feels otherwise on a real board, his rides decide.
    - A flat riser lifts the pivot and leaves the angle between baseplate and deck alone. Under one end only it tips the whole deck, and with it both baseplates, by about a quarter of a degree for each eighth of an inch. The turn leaves that out (at most about 2 % for half an inch). Only a wedge changes one angle; set that with the baseplate angle.
  - Rough road and wheel shape (George, 2026-12-30: by card "Rough road and wheels", then "Wheel shape is a must"). Everything here is assumed or worked out from the parts, nothing is measured on a real road or wheel.
    - Short bumps: bad pavement and dirt have waves of 17 to 45 cm and lumps of 1 to 5 mm that every wheel meets by itself (`skater/grit.js`; how much: `fine` in `FEEL`, `world/pave.js`). They tip and twist the trucks, so the board shimmies; they don't lift him. A big wheel climbs a lump over a longer way, soft urethane swallows part of it. The same goes for what a rough road takes from his speed (`costOf`). Good pavement has none.
    - Where the wheels stand: the hanger's end holds the core, so half the core and what the core sits off the wheel's middle say how far out the wheel is. Offset is wider than inset. Ready-made boards keep the old place, which is the other way round, until the body is trained again.
    - Edge radius: the four lips are 1.5, 2.5, 5 and 9 mm round, and what is known of them is drawn straight between those (`lipOf` in `hardware.js`).
    - Core size and core width: a deep ring of urethane on a small or narrow core gives more sideways (`flex`), sinks in more and rolls a little worse (`deep`). Width by itself changes flex and weight, both slightly.
    - Known to be unlike what riders say: a bigger wheel shimmies more, not less, because its side force builds up over a longer way.
  - Rebound: the bushings lose the share of their stiffness that such urethane loses (`lossOf`), spread over a lean of 1.4 s (`PACE` in `hardware.js`, assumed). Low swallows swings, high gives them back.
  - Wheels (George, 2026-12-29, by card: "Wheels first, on beta"): what hardness, rebound, contact width and size do to grip comes half from the rules in `hardware.js` and half from the offline gear bench, through a table of 540 wheels (`skater/bench_wheels.js`, `BENCH.share` 0.5; 0 is the rules alone). Only differences from the usual wheel are taken: the single kick's own, 78A of 70 % rebound, rides exactly as before, and the double kick's within 2 %. Lively urethane now grips less and dead urethane more, harder wheels grip less than before: the race board's 76A wheels of 90 % rebound lose 11 % of their limit (hardest turn 1.05 to 0.98 g), a 92A wheel turns 0.53 to 0.62 g at most. Lips, rolling resistance, fade with speed and warmth stay the rules'. No wheel leaves the range the rules allow (`WHEEL_RANGE`). Ready-made boards, built boards and the online check all go through `compileWheel`. Neither the rules nor the bench is measured on a real wheel; sizes and what would settle them: `tools/gear-lab/README.md`, "The wheel table the game rides on".
  - Not in it: a hanger turns 1 / cos(angle) for every degree of lean, so the same bushing should push harder on a steep baseplate. The kicks are drawn, but do nothing to the ride.
  - He was trained on a few boards only. A back angle much larger than the front, 70A bushings, a 15 inch wheelbase or 85 mm trucks can cost him his balance or make him slide out; the page says so. Nobody falls: falls are off.
  - Online an own board and the rider's weight count as they do alone; the run is checked with the same numbers (NETWORK.md).
- The Board panel picks the parts. "Sliders" takes the board, trucks and wheels of the skater page; the others ignore them.
- Slow or standing he turns on the spot (`RIDE.slow`, `RIDE.turn` in `ride2.js`, assumed values), or nobody gets away from a wall.
- Slides (us, 2026-12-28): a small trained controller (`skater/slide_sense.js`) keeps his balance while the thumb sets his body. A swipe starts the slide, holding the lean keeps it, coming back ends it. The physics and his limits decide what comes of it. How it was trained and its numbers: `spikes/controller/README.md`.

### Agreed next for the realistic skater

None of this is on beta yet.

- **(G)** A computer rider that rides like a second rider: first test the new body on that rider's three roads, then build one fast enough to ride live.
- **(G)** Road chatter can come later, perhaps from the level generator.
