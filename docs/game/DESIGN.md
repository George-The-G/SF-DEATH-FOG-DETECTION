# Death Fog game: design

Purpose: what the game is and why, so everyone builds the same thing. Read before adding or changing anything a player notices.
Status: current
Last verified: 2026-12-23, at 489ecc2

Technical rules are in [CONTRACTS.md](CONTRACTS.md), progress and open work in [PLAN.md](PLAN.md). **(G)** marks what George decided. **(us)** marks choices made while building, which George can change at any time.

## 1. Core rules

### Gravity first

**(G)** This is a gravity sport. **Every level starts at a high point of the map and ends at a low point. The bus is how you get back up.** Nobody likes to push uphill.

- Flat or very short uphill stretches are fine when momentum from the hill before carries you over **(G)**. The player must be shown that the route goes that way **(G)**. The game shows it with arrows on the street and a line on screen.
- A new level fails the tests if it does not start high and end low, or if a rider's momentum runs out on the way.
- When choosing between two streets for a new level, take the one that keeps falling.

Four of today's six levels roll all the way. In a worked-out best case (tucked, no boost, no turns), a rider who never pushes stops on the other two:

| Level | Where | Climb |
|---|---|---|
| 12th and 11th Ave | Rockridge Drive, 190 m after the start | 6 m over 105 m, after a drop of only 4 m |
| 14th Ave | 14th Avenue, at 365 m and again at 620 m | 7 m and 8 m |

The skating thread measured the same with the game's real rider, without boost or drifts: about 110 m of pushing on Rockridge Drive, and about 70 m and 75 m on 14th Ave. The last 290 m of both runs also rises about 3 m and is mostly pushed at that pace. The short climb about 950 m into 12th and 11th Ave (4.9 m up) rolls over at 38 mph, which is the feel to aim for.

Both stay as they are **(G)**: they follow the real runs, the player sees the climb coming, and the skater pushes over it. New levels do not get this exception.

### One seamless world

**(G)** **The game plays in the weather app's own map. The levels and the open world are the same 3D place.** Going from the sky to the street must never feel like loading another world.

- **There is no separate play area.** The game's city is the app's map on every visit, with no button that loads the game. Going down is only the camera moving and detail growing. Ending a run never sends you back to the overview.
- **Every surface street in San Francisco can be skated.** Rough areas and grey boxes are fine. Effort goes to the parts people play.
- **One street surface.** Streets, run lines and weather colours must never lie over each other in layers. Fix this for the whole city with rules in code, not by hand.
- **You reach activities by travelling to them.** The map shows where they are, and you skate or ride there. One button that lists every mode is fine as a shortcut, but it is not how the game is meant to be played.
- No second set of controls for something the app already has. The runs are already listed at the top of the app, so the game must not add another menu for them.

- **(G)** The map itself should reach video game quality over time. Improve and reuse what the app has. Do not build copies or parallel worlds.
- **(G)** The game is found through the 3D city: pins, places and people. Never a giant play button. The app and the game share one look, Bare view, with its rules in [DESIGN_LANGUAGE.md](../DESIGN_LANGUAGE.md).

**Today:** one ground, one street surface and one camera from bird's eye to street. 1,904 of the 1,946 km of surface street were on the drawn street when PR 103 was measured, and PR 105 has since added Treasure Island and Yerba Buena Island. The Skaters button only shows or hides what moves, and it is on from the start **(us)**. A finished activity shows its result and you ride on. How it works is in CONTRACTS.md section 12.

## 2. Vision

**(G)** One big San Francisco that is both the weather app and a living sim. From above you see the fog and the streets. You zoom in, land on a street and join what is going on there. The weather app keeps working as it does today.

**(G)** You have **your own skater**, and you drop into **one open world that feels alive**. The game modes are **activities in that world**, as in GTA, Riders Republic or Skate. Free roam is what you do by default, and everything else is something you come across and join.

Three things make it this game and not another skating game:

1. **The city is real.** Real streets, hills, buildings, bus lines and fog.
2. **The sky is real.** The fog, rain and time of day around you are the ones in the weather app.
3. **You share the street.** Skaters hold off traffic for each other, and the bus takes everyone back up.

## 3. The world

### Levels: the real bus runs

**(G)** The bus runs people actually take, already in the weather app, are the major levels of the world. You skate down, and the line's bus takes skaters back to the top.

| Level | From, to | Length | Drop | Bus |
|---|---|---|---|---|
| Potrero Hill | 20th & Kansas to 15th & Rhode Island | 930 m | 77 m | 19 Polk |
| 14th Ave | 12th & Quintara to 9th & Judah | 2,396 m | 127 m | 66 Quintara |
| 12th and 11th Ave | Cragmont & Quintara to 9th & Judah | 2,104 m | 131 m | 66 Quintara |
| 10th Ave | 10th & Quintara to 9th & Judah | 1,541 m | 121 m | 66 Quintara |
| 9th Ave | 9th & Mendosa to 9th & Judah | 1,508 m | 114 m | 66 Quintara |
| 8th Ave | 9th & Mendosa to 9th & Judah | 1,780 m | 114 m | 66 Quintara |

A level is a place with its bus line, and it hosts the activities in section 5. Between levels is free roam: any street in the city can be skated or driven.

**Today:** all six runs are on the weather map and are places you ride up to in the open world.

### Open world and activities

The first version is built. These choices are ours **(us)**:

- **Your skater.** Look, best results, stars and last place are kept on the device only. No accounts.
- **Free roam first.** The game opens in the city, not on a list of modes.
- **Activities are places, each marked by a light.** At the top of each run: Hill run, Race and Group run. Parked just below: Film car and Bumper car. At the bottom stop: ride the bus up, or drive one (Bus line, Crazy bus). Runs that start together share a place.
- **Finishing keeps you in the world (G).** The result shows in a line and you ride on from where you are.
- **The bus is how you choose the next hill.** The five Sunset runs share a bottom stop. You board a bus that is already climbing, so there is seldom a wait, and it drops you where the run starts. You can skip the ride at any time.
- **Stars.** Each activity on each hill gives 1 star for rank D up to 5 for S, and each hill goal gives 1. Stars unlock jacket and board colors and nothing else.
- **Low traffic everywhere** in free roam and activities, the setting the hill modes were tuned at.

### Finding your way

**To a place (us).** You pick a destination on the map from above. Arrows on the road and a tall light lead you there. The way avoids climbing: one metre up counts as 80 m of street, so hills above you are reached by bus, also across town.

**Down a run.** Wrong turns should not happen, and one general system prevents them on every run **(G)**. How it works **(us)**:

- The run's line lies on the street ahead in its own colour, and turns into arrow heads before a corner. Arrow heads also stand across the street that would be wrong.
- The street's name and the distance show about 6 seconds before the corner.
- After a wrong turn you get a way back that does not climb. Cutting a corner costs more time than it saves.

### From the sky to the street

The first version is built, with a [private test page](https://claude.ai/artifact/SehP5PhGm2gjT9yHsCNSFy). George rides it on his phone; it has not been tried with real live weather:

- The weather app is the one page, and the map and the street are one 3D scene (section 1).
- From above, the game's cars, buses and skaters move over the weather map.
- Tap a skater, bus, car or hill, or keep zooming, and the camera flies down. The cars you saw are the cars you meet. "Back to the city" returns you to the view you left.

### Weather on the street

**(G)** The real weather in the map is also in the game world, and so is the current time of day.

- The street has the map's own fog banks, wind, clouds and rain, and its time of day. When the map plays back a past night, the street follows it.
- **Weather does not change the skating for now (G)**, so that tests can be compared. It is drawn only.
- Fog must never hide a drift gate or a car close enough to matter.

## 4. How it should feel

**(G)** It must feel like moving a physical thing with weight. Fun drift physics come first, ahead of ollie tricks. The model is EA's Skate, simplified for a phone, because that is where George mostly plays.

### The thumb is the rider's weight

**(G)** One thumb first, two sticks as an option. The bottom of the screen steers, and the zone above it is for tricks. Controls must allow finesse: fine changes of slide angle, and corrections that decide between gripping a corner and sliding round it.

- **Forward is low, back is tall.** Rolling: forward is a tuck, all the way back is a T pose that brakes with air. Sliding: forward is a glove-down slide, the middle a squat, back a stand-up slide. You can move between them during a slide.
- **Pushing.** One shove gives speed at once, with a low top speed (16 mph, **us**). You swipe down at the side of the screen, and a stronger swipe pushes harder.
- **Tricks.** Swipe up for an ollie, flick and let go for a flip.

### Slides and spins

**(G)**

- **Carving to the limit.** Turn harder and the wheels let go into a gradual slide; ease off and they keep gripping.
- **Any slide can start calmly or with built-up spin.** Nothing spins faster by itself; only the thumb turns the board.
- **The shoulders lead.** They stand still to hold a slide angle, and are thrown round to spin.
- **A real 180:** bend the knees, rise to take the weight off the board, turn with the shoulders, crouch to catch it.
- **Low is stable.** Losing balance while low puts a hand down and becomes a glove-down slide instead of a fall.
- Mistiming costs speed, angle or balance. A calm slide always works **(us)**.

### The rider's body

**(G)** Small, controlled movements with the balance over the board. Knees are the suspension, hips and upper body place the weight, arms stay close. The player picks the stance; goofy is the default. Falls are physical, with a skater who tries to save it first. The body follows the physics and never changes them **(us)**. How it is made: [ANIMATION.md](ANIMATION.md).

### Speed

**(G)** The camera makes speed felt: it starts at 1 mph, is first noticeable around 15, very fast at 30 and like hyper speed at 50. A push should feel like being shoved forward.

### Buses and cars, next

**(G)** They need their own one-thumb controls with a similar feeling, with vehicle actions in the trick area. The horn stays, and the jump stays as a hidden extra. Stop times should come from the real bus data where the app has it.

### Gear, later

**(G)** Two settings are sliders under Pause now and should become properties of what you ride:

| Setting | Becomes | What it means |
|---|---|---|
| Wheel stickiness | a choice of wheels | slidier wheels let go in a gentler carve |
| Height of the steering area | a property of the board | a longboard has a tall area: easy steering, hard and deliberate ollies. A street deck has a small one: slightly wilder turns, easier ollies |

This gives the player's gear a real effect on the ride, beyond the colours that stars unlock. Online, everyone uses ordinary wheels for now, because the check of finished runs assumes them.

### Saved rides

**(G asked, first step built)** "Save this ride" in the pause menu writes your inputs to a file that replays exactly. George's first saved ride did. Racing your own ghost and checked leaderboards can follow from it.

### Scoring

Points grow with angle, time and speed. Corners and drift gates raise the multiplier up to 10. Wiggling and circling must never pay. A fall costs the multiplier, not the run **(us)**.

Drift gates **(us)** give straight hills a reason to slide. Two-way streets keep them on your side; every fourth is gold, in the oncoming lane, worth double and safe to skip.

Skaters, cars and buses are close to life size **(us)**. Skaters are drawn 15% smaller than that, because George found them too big for the street. The weather app's older "Take control" skater is a giant toy and stays as it is.

## 5. Modes

Each mode is an activity in the open world, tied to a place where it makes sense. Every timed one ends with a score, a rank from D to S, and a reason to go again. You start one by riding up to its light.

| Mode | You are | Goal | Status |
|---|---|---|---|
| Hill run | a skater | Drift the gates to the bottom, fast and with style | in the build |
| Race | a skater | Beat five rivals; tuck in behind them for a tow | in the build |
| Group run | a skater | Hold the pocket in a crew of five and slide together **(G: pack riding)** | in the build |
| Free skate | a skater | None. Go anywhere. This becomes the open world itself | in the build |
| Crazy bus | a bus | Take waiting skaters where they ask before time runs out **(G)** | in the build |
| Bus line | a bus | Drive a stretch of the real 19 or 66 to a tightened version of its timetable **(G)** | in the build |
| Film car | a car | Keep a skater in the shot for two minutes, close and sideways **(G)** | in the build |
| Bumper car | a car | Crash through traffic for 90 seconds and chain the hits **(G: chaotic physics)** | in the build |

Hill run also has three goals per hill **(us)**: rank B, a chain of a third of the gates, and eight drifts in one run.

## 6. Blocking: the signature move

**(G)** Stop in an intersection with a car coming and your skater raises a hand without being asked: a palm for a normal driver, the middle finger for a Waymo. The cars hold. **You score only when another skater gets through while you hold it.** Standing there alone pays nothing.

It turns skating down a hill into something you do for each other, and gives a stopped skater a job.

Our numbers **(us)**: 500 points for the blocker, times a multiplier that a held Waymo and extra passers raise, up to 5. The skater who passes gets 150. A normal driver loses patience after 12 seconds and creeps round. A Waymo waits for as long as you stand there.

## 7. The living city

**Traffic (G).** Every car starts and ends at a building, so none pops in or out in view. Cars brake for skaters in intersections, taking longer on wet or steep streets. Densities are None, Low, Medium and High.
**(us)** High is 1,800 cars, 24% of cars are Waymos, and most live near the levels, so the rest of the city is quiet. Each mode sets its own density, and the open world uses Low; there is no player setting yet.

**NPC skaters (G).** They skate down, wait at the stop, board the bus, and leave the game when it reaches the top. There are more in the late afternoon and fewer at night or in the wet.

**Skaters on every street (G).** "Add more skaters to the world so it feels even more lifelike." Wherever you are, some are around: alone or in groups of up to four, hanging out at the top of a street, carving, sliding, popping ollies, or walking to the bus **(us)**. They only ride down. How many, and that three in ten or so stand about, are our choices.
**(us)** They appear only on the six levels. George's brief has them at various parts of the city.

**Buses.** Two simulated shuttles loop beside each level. The weather app separately shows the real live buses. How the two are told apart is undecided.

## 8. Playing together

**(G)** 30 to 60 players in one open city. The server was planned for a Raspberry Pi 5. That Pi runs George's Home Assistant, so the relay does not go there; the plan is Cloudflare's free plan. Our estimate is that it covers about 50 player-hours a day when people ride together. Every device works out the same traffic, skaters and fog from one shared seed, so only players' own moves are sent. Finished runs are checked by replaying them.

**(us)** One open session, no accounts, no saved leaderboard, players pass through each other, and Low traffic for everyone. Details: [NETWORK.md](NETWORK.md).

## 9. Still being refined

**Being tuned with George, who rides the test page on his phone.**

- Keep: the thumb's weight and how slowly it centres itself, the pushing, and the leg held out behind.
- Change: more in-between body heights from full tuck to standing. The air brake comes on too easily where a stand-up slide needs the thumb. Stand-up slides are harder to reach than the low ones. Flips beyond the kickflip and heelflip are hard to find. The kick should match the swipe: small and quick is weak, long and deliberate is strong. The steering area must go smaller than 18%.
- Not known yet: smoothness and heat on the phone in fog, and reading the lettering over bright fog.

**Tried by scripted players only.**

- Are Race and Crazy bus fair?
- Is rank A on Hill run too easy? A clumsy scripted rider reaches it on most hills without traffic.

**Gaps against George's brief.**

| Gap | Now |
|---|---|
| Things to find beyond the six runs | not started |
| Film other players, ride in a pack with them | the film car and group run work with NPC skaters only |
| Player chooses traffic density | set by the mode |
| Online play | works between scripted players; a Cloudflare version runs locally and is not deployed. There is no way to join from the app yet |
| Buses and cars with one thumb | they still use a stick and buttons |

**Open design questions.**

- How do you get new wheels and boards: from stars, from levels, or are all open from the start?
- What draws you away from the six runs?
- Can multiplayer be joined from inside the weather app?

## 10. Changing this document

A change to what players notice goes here in the same pull request. George's word wins over anything marked **(us)**. Numbers used for tuning stay in the code and CONTRACTS.md, not here.
