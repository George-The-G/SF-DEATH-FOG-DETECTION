# Skating and the skater's body: the agreed direction

Purpose: how skating should work and why, so that later changes to controls, physics and animation keep the same direction. Read before changing any of them.
Status: current
Last verified: 2026-12-25 (game: integration branch at 0c9d919; test page: branch claude/project-thread-s8irr0 at 03f0c9d)

**(G)** marks what George decided or described as a rider. **(us)** marks an agent's suggestion or choice that George has not approved. Where this page and an older note differ, George's newest word wins. Tuning numbers stay in the code. How today's figure is posed is in [ANIMATION.md](ANIMATION.md), and the rest of the game is in [DESIGN.md](DESIGN.md).

## 1. The goal

**(G)** Skating should feel like moving a physical body that is also adapting to its surroundings. The player supplies the intent. The body and the board answer with physics. It is sim-cade: the game may help with input, but what happens underneath should be proper physics.

**(G)** The body should be anatomically and physically right without much hand animation. Physics, intent and procedural rules produce the movement. A trick is judged by the motion that was attempted and what actually came of it.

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

**Stance.** The player picks it, goofy is the default, and controls and body handle both, riding switch too.

**Pushing.** The kick follows the swipe: short and quick is weak, long and deliberate is strong, and the hardest one follows through with the leg held out behind.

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
- **(G)** Slowing hard means leaning back against it, and further back on flatter ground. On a steeper hill the rider can stay more over the board. A slide should not stop dead with the rider still upright over it.
- **(G)** At speed, traction breaks more easily, less kick out is needed, the sliding board resists less and is easy to over-rotate. Inputs need to be smaller and finer.
- **(G)** The rider anticipates the wheels letting go and kicks the board out, more or less sharply with how fast the pose is changing. The kick is shown by feet, knees and hips. It adds no spin of its own.

### The road

**(G)** A banked corner grips more, and a slide there drops the rider toward the apex. An off-camber corner lets go sooner. Exception, agreed: hit the bank fast enough and the rider still drifts outward at first. All of this comes from the road's shape and gravity, not a rule per corner.

## 5. Controls

**(G)** One thumb first, on a phone. It should be like handling a physical weight, with enough finesse to choose between gripping a corner and sliding round it. George likes most of today's scheme, so body and physics work goes underneath it.

- The thumb's height is the body's height, and means the same rolling and sliding: forward is low, back is tall.
- The range from standing to squatting is where riders live, so it gets plenty of thumb travel.
- The white line is the visible top of the area. Its height, and how far the area may move to meet the thumb, are settings. Later, boards differ in height.
- Keeping the thumb held out holds a check. A check must not turn into a 180 by itself, and bringing it home, a 180 and a 360 must be easy to tell apart and all possible. A 180 takes a deliberate extra movement.
- Most flips take an upward swipe, so the player pops and controls how hard.
- Steering, standing up from a crouch and tucking must not set off a trick by accident.

**(us, on the test page)** For the 180: lift the thumb while still out to the side, flick as you lift for a 360, touch again to catch. The earlier U-shaped stroke is kept as a choice. George has not settled which.

## 6. Not built yet

All **(G)** as wishes, none of them promised for a date.

- **Falls.** No limp ragdoll taking over. The body keeps trying to save itself all the way through, and may run it out, once walking is on the same rules. How confidence and skill affect this is open.
- **Tricks.** Manuals, tic-tacs (swinging the board side to side with the nose up to gain speed) and more, on a foundation that can carry them.
- **Styles.** Named riding styles. A first one taken from video was set aside on 2026-12-25, to come back to.
- **Speed wobble and water hazards** as game features. No wobble while the body is being tuned.
- **Gear.** Wheels and the height of the control area as properties of what you ride.

**(us)** Before tricks, the physics will likely need the board as its own body that can pitch on an axle, a force from each foot, and feet that can leave the board. Boards as gear would turn real parts into a few feel numbers, not a simulation of every part.

## 7. Where it stands

| | What it has |
|---|---|
| Live for everyone | The drift-style slides in `sim/rider.js` and the first set of key poses in `render/rig.js` |
| Beta | The same physics, with more key frames and the lean into turns (`morePoses`) |
| Test page only | Sliding wheels (`spikes/active_rider/slide.js`), a body posed by rules with no key poses (`pose.js`), looking ahead into a slide (`ahead.js`), thumb trials, a test bed, the touchier-at-speed switch (off unless asked for) |

**(G)** Animation work stays on beta until it is ready, and the new slides are tuned on the test page until they feel right before beta changes.

The test page is changing quickly. Its own [notes](https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/claude/project-thread-s8irr0/spikes/active_rider/README.md) say what it does now.

**Rules the code keeps to (us).** A ride replays exactly from its inputs. So anything that changes the ride (grip, weight on the wheels, balance if it ever causes falls) belongs in the fixed-step physics, and drawing only reads from it. New slide physics would break replays of saved rides unless the old model is kept, and online play must switch both ends together.

## 8. How to judge a change

- **(G)** George rides it on his phone. No script replaces that.
- **(G)** Keep free skate, and add a structured test bed: several tries at a set slide, rating how well it was done, how real the skater moved and how real the board slid, with measurements from the thumb, so results can be reproduced.
- **(G)** Keep a note for each category, but a problem seen in one may need its fix in another, or in several.
- **(us)** Look along the whole chain (thumb, how the game read it, body, weight, slide) before choosing a fix, and replay every kept attempt after it.
- **(us)** Form can be measured: run the same move many times with tiny nudges and see how far the results spread. Stable poses suit cruising and tucks, quicker ones the moment before a move.

## 9. Open questions

- Does the body posed by rules replace the key poses in the game, and when? The direction points that way, and nothing has been decided.
- Which controls for 180 and 360 (section 5)?
- How much should the game help a player who sets up badly, short of doing it for them?
- How do confidence and skill change when a rider falls?

## 10. Changing this document

A change to how skating works or looks goes here in the same pull request. Add what George says, mark it **(G)**, and replace what it overrides.
