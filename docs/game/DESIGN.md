# Death Fog game: design

Purpose: what the game is and why, so everyone builds the same thing. Read before adding or changing anything a player notices.
Status: current
Last verified: 2026-12-31, at 02fad8a5; live is version 0d5c1419a1

Technical rules are in [CONTRACTS.md](CONTRACTS.md), progress and open work in [PLAN.md](PLAN.md). **(G)** marks what George decided. **(us)** marks choices made while building, which George can change at any time.

## 1. Core rules

### Gravity first

**(G)** This is a gravity sport. **Every level starts at a high point of the map and ends at a low point. The bus is how you get back up.** Nobody likes to push uphill. On roads outside San Francisco, where no bus runs, a car takes you back up (section 3).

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

This is [live](https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/) since 2026-12-23. New work shows first on a [private test page](https://claude.ai/artifact/SehP5PhGm2gjT9yHsCNSFy), which plays a recorded night of fog and which George rides on his phone:

- The weather app is the one page, and the map and the street are one 3D scene (section 1).
- From above, the game's cars, buses and skaters move over the weather map.
- Tap a skater, bus, car or hill, or keep zooming, and the camera flies down. The cars you saw are the cars you meet. "Back to the city" returns you to the view you left.

### The city from laser points

**(G)** The city is built by a pipeline from the public laser survey and open map data, not modelled by hand: a recognisable, slightly cartoony San Francisco. Everyone has its buildings and freeways since 2026-12-25.

- **Trees.** All 295,000 trees are drawn at every height, with parks that stay dense and no popping in. Distant trees never grow out over a street. Street trees have their real kind from the city's inventory; park and garden trees are guessed **(us)**.
- **Power lines and Muni wires.** Poles and wires stand where the laser survey saw them **(G)**. Simple rules fill gaps between poles that were seen **(us)**.

- **Street widths (G).** Streets are as wide as the real ones, with cars parked on the road.

### Roads beyond San Francisco

**(G)** The Overworld is this map zoomed out until roads elsewhere show. It fits the one-world rule **(G)**, and any road in the world should be able to become a level **(G)**. George builds new roads himself with a tool on his PC and picks which can be played online **(G)**. Its roads include Mount Hamilton, Tuna Canyon, Old San Marcos, Jamison Creek, Montevina Road, HWY 35, Metcalf Road and Cowtown, with its dirt riding.

- At the bottom, parked cars wait, and you and your friends drive back up.
- At the top you set uphill traffic (0 to 100 cars) and the crowd (none up to a skate event), and can start a race, film a friend, film from a car or drive a bumper car.
- **Checkpoints (G).** One system for San Francisco and every level: a route has a start, checkpoints and an end, and each checkpoint is real, the cars the skaters came in, parked at a curb or in a pull off. In the city the bus goes up too. Drop in at one from the map, end a ride there, or drive up to it from any below. Only another top, bottom or middle point, or another road, needs a new build.
- **The level tool is the players' Overworld plus management (G)**, so that what improves one improves the other.

**What a level should be like**

- **Like the real place (G).** Use as much real data as we lawfully can: laser surveys, maps, aerial photos, street photos and George's own videos. Cliffs, banks, walls, rails, poles, power lines and paint belong there. The road's height and camber are what was built.
- **One generator (G).** No hand edits and nothing written for one road. A level's file says only where the road is, its checkpoints, and names. If a road needs more sources, say which.
- **Made things follow build rules (G).** A new kind of object must work on any road. A wire starts and ends where it could really be fixed to a pole or tower.
- **No plant touches the road (G).**
- **No pop-in (G).** Things should not appear, vanish or float as you ride, for any kind of object. San Francisco's way is the model: what is drawn follows its size on the screen.

How to build one is in [LEVELS.md](../runbooks/LEVELS.md).

### Night sky and units

The night sky shows real constellations, planets and the Milky Way, with a larger sun and moon. Distances and speeds are imperial, or metric in Settings.

### Weather on the street

**(G)** The real weather in the map is also in the game world, and so is the current time of day.

- The street has the map's own fog banks, wind, clouds and rain, and its time of day. When the map plays back a past night, the street follows it.
- **Weather does not change the skating for now (G)**, so that tests can be compared. It is drawn only.
- **The colours blend smoothly** along the streets, and trees and houses hide the streets behind them **(G)**.
- **Plain roads (G).** The "Street weather" switch in Layers turns off the weather colours on the streets seen from above.
- Fog must never hide a drift gate or a car close enough to matter.

## 4. How it should feel

The full agreed direction for skating and the skater's body (principles, form, slides, controls, what is still open) is in [SKATING.md](SKATING.md). This section is the summary.

**(G)** It must feel like moving a physical thing with weight. Fun drift physics come first, ahead of ollie tricks. The model is EA's Skate, simplified for a phone, because that is where George mostly plays.

### The thumb is the rider's weight

**(G)** One thumb. Two sticks are parked. The bottom of the screen steers, and the zone above it is for tricks. Controls must allow finesse: fine changes of slide angle, and corrections that decide between gripping a corner and sliding round it.

- **Forward is low, back is tall.** Rolling: forward goes in steps from riding through leaning and crouching to a full tuck. Back stands tall. There is no air brake; he slows down by sliding **(us)**. Sliding: forward is a glove-down slide, the middle a squat, back a stand-up slide. You can move between them during a slide.
- **One physics, real speeds (G).** The whole game, San Francisco and online included, moves at real-world speeds. It is never tuned per level.
- **Tricks.** Swipe up for an ollie, flick and let go for a flip. The direction of the swipe picks the flip.

### Slides and spins

**(G)**

- **Carving to the limit.** Turn harder and the wheels let go into a gradual slide; ease off and they keep gripping.
- **Any slide can start calmly or with built-up spin.** Nothing spins faster by itself; only the thumb turns the board.
- **The shoulders lead.** They stand still to hold a slide angle, and are thrown round to spin.
- **A real 180:** bend the knees, rise to take the weight off the board, turn with the shoulders, crouch to catch it.
- **Low is stable.** Losing balance while low puts a hand down and becomes a glove-down slide instead of a fall.
- Mistiming costs speed, angle or balance. A calm slide always works **(us)**.

### The rider's body

**(G)** His body follows rules of balance and weight instead of key poses, with small, controlled movements over the board. The player picks the stance; goofy is the default. The body follows the physics and never changes them **(us)**. Carving and slides are the bulk of the game; ollies and flips are the cherry on top and may be rough. The agreed direction in full is [SKATING.md](SKATING.md), and how it is animated [ANIMATION.md](ANIMATION.md).

- **Height and lean.** Any height between tuck and standing can be held in a lean, both ways **(G)**.
- **Slow turns** are no tighter than the trucks allow, about 1.1 m **(G; the number is an estimate, us)**.
- **Nose-up pivot.** Slower than that, he lifts the nose and swings round on the back wheels **(G)**: below 6 mph, lean hard with the thumb back **(us)**.
- **Pushing.** The foot on the side of your swipe pushes, so mongo works too **(G)**. A long swipe is a big push, quick or slow **(us)**. It draws the leg out behind him, held only briefly, and the arms swing against the leg **(G)**. The top speed is a setting of the skater, below.
- **Spins in one gesture (G).** Swipe to a side, curve round like a U and lift: a 180. Draw the full circle: a 360. Stop before it closes and stay there: a 270 check, held until the thumb lifts.
- **Weight on the trucks (G).** The thumb leans his weight, and the bushings decide how far that tilts the deck. Loose trucks answer a small lean, tight ones want more of him, and a squat steadies either. Stock trucks ride as before. George, on the test page: "Feels more lifelike."
- **Strength (G).** He throws his weight and twists only as hard and fast as a person can. The skater page has a slider; the middle is what George tried and approved.
- **Slide grabs (G):** melon, stalefish, Indy, nose and tail. While one thumb holds the slide, a second finger is the hand on the board, with a ring that names the grabs **(us)**. Always the same cross, on both edges and in both stances (G): still melon, up nose, down tail, left Indy, right stalefish. On the toes a stalefish can't be done and is dimmed. The names stay quiet: a faint ring before the slide, faint names in it, gone once a grab is held **(G asked, us how)**. The free arm balances: up and out in a grab, both arms wide in a stand-up slide.
- **On foot.** A Walk button at the top lets him walk, run and turn in place **(G)**. The thumb points where to go and he runs into the turn, without stopping to change direction **(G asked, us how)**. Open city only, board under the arm **(us)**.
- **Falls** come only from bad landings, walls, cars or being far off balance. There is no air brake; he slows down by sliding **(us)**.
- Online, others see his whole body as he moves it. Everyone gets the usual strength, trucks and board there, because the server replays finished runs with those.

**The skater page (G).** "Your skater" is a character page as in a video game: he rides in the picture and every change shows at once.

- **Clothes (G).** Jackets and pants flap in the wind of the ride, and an editor makes your own outfits.
- **Look:** helmet, glasses, hair, clothes, gloves, pads, shoes and colours. **Board:** three boards, trucks, bushings and wheels. **Skater:** stance, strength, skill and style.
- Board, trucks, bushings, wheels and strength change the riding. Skill and style change only how he moves, and the page says so for skill **(us)**.

Falls from slides were tried and parked by George (SKATING.md section 6).

### The realistic skater

**(G)** The skater is a physics simulation: four wheels, real parts and a body with weight. It is the skater everybody rides. The goal is hyper-realism: it looks lifelike and moves endlessly differently with the input. Where this differs from the bullets above, it works this way:

- Pushes, flips, grabs, walking and falls are built on top of the simulation.
- **Top push speed is 20 mph (G)**, a setting of the skater from 10 to 30. Online everybody has 20.
- **The thumb controls the body (G).** The board and its grip follow from how he stands, leans and kicks. A weak or badly timed swipe may not slide. Help for the player comes much later.
- **One way to swipe (G).** The thumb always moves the body. The setting for the other way is gone.
- **One body (G).** The drawn body is the simulated one, with a leg of its own for each foot and a back that bends.
- **Pre-carve (G).** A small swing the other way sets up the slide and loosens the board: a swipe too weak from a straight line slides after one.

What makes a slide good, and the rest of the direction, are in [SKATING.md](SKATING.md).

### Speed

**(G)** The camera makes speed felt: it starts at 1 mph, is first noticeable around 15, very fast at 30 and like hyper speed at 50. A push should feel like being shoved forward.

**(G)** The effects grow gradually over the whole speed range. A quick rush comes only from hard acceleration on very steep parts. The view never cuts into the skater. The player can set how close and how wide the camera is and turn the effects down. A newer follow camera, which looks ahead into a turn, has its own menu screen with timing sliders.

### Hints and lessons

**(G)** Hints can be switched off. Flips are taught by showing the swipe, not with text, and the player picks what to work on.

- A line shows where the thumb goes, at real size and speed. There are 16 lessons, from the push to the 360 slide, and doing a trick three times learns it **(us)**.
- "Tricks" under Pause lists them, and any can be practised again. A lesson nobody picked shows only in the open world, briefly **(us)**.
- A new hint should be shown, not written, and must obey the switch.
- **Practice.** Every trick that is taught has a Reset to try again, a thumb hint that can stay on, and your own swipes drawn over it **(G)**. Pause, Tricks, pick one, Practise. Each grab is its own lesson. In the open world only **(us)**.

### Buses and cars

**(G)** They have their own one-thumb controls with a similar weighted feel, with vehicle actions where the skater does tricks. The horn stays, and the jump stays as a hidden extra that nothing on screen mentions.

- **Getting out (G).** A button gets you out of what you drive, or off a bus, and the points earned count.
- **Few words (G).** Menus use short words with icons, one kind of message serves all warnings, and hints stay about three seconds. The rules are in [DESIGN_LANGUAGE.md](../DESIGN_LANGUAGE.md).
- The thumb forward is gas, back is brake and then reverse, a hard flick sideways drifts. Above it, swipes give boost, hard braking and the doors **(us)**.
- Stop times follow Muni's schedule, not live arrivals, with extra time where a hop is too tight to drive **(us)**.

### Gear

**(G)** Settings that are sliders should become properties of what you ride. The skater page already has a choice of boards, trucks and wheels; the steering area is still a slider:

| Setting | Becomes | What it means |
|---|---|---|
| Wheel stickiness | a choice of wheels | slidier wheels let go in a gentler carve |
| Height of the steering area | a property of the board | a longboard has a tall area: easy steering, hard and deliberate ollies. A street deck has a small one: slightly wilder turns, easier ollies |

This gives the player's gear a real effect on the ride, beyond the colours that stars unlock. Online, everyone uses ordinary wheels for now, because the check of finished runs assumes them.

### Saved rides

**Going back (G).** Rewind a few seconds to try a corner again, or save a spot and return to it with one press.

**(G asked, first step built)** "Save" in the pause menu puts your ride into Clips and shows it, in the same screen as what you filmed, from a filmer ahead or behind or in third person **(G)**. The ride kept is the one since you were last put on the street, up to ten minutes **(us)**. Settings still has the file with your inputs, which replays exactly. Racing your own ghost and checked leaderboards can follow from it.

### Scoring

Points grow with angle, time and speed. Corners and drift gates raise the multiplier up to 10. Wiggling and circling must never pay. A fall costs the multiplier, not the run **(us)**.

Drift gates **(us)** give straight hills a reason to slide. Two-way streets keep them on your side; every fourth is gold, in the oncoming lane, worth double and safe to skip.

Skaters, cars and buses are close to life size **(us)**. Skaters are drawn 15% smaller than that, because George found them too big for the street. The weather app's older giant "Take control" skater is gone.

**The cars (G).** Near the bottom and at every checkpoint, in San Francisco too, several cars stand at the side of the road, one with a marker: get in and drive back up. **(us)** You are at the wheel yourself, "Skip to the top" stays on screen, and every level gets its cars from the road's own data. Whoever is off the road and its curb for 3 seconds is told that Pause goes back to the road or to the top.

## 5. Modes

Each mode is an activity in the open world, tied to a place where it makes sense. Every timed one ends with a score, a rank from D to S, and a reason to go again. You start one by riding up to its light.

| Mode | You are | Goal | Status |
|---|---|---|---|
| Hill run | a skater | Drift the gates to the bottom, fast and with style | in the build |
| Race | a skater | Beat five rivals; tuck in behind them for a tow | in the build |
| Group run | a skater | Hold the pocket in a crew of five and slide together **(G: pack riding)** | in the build |
| Free skate | a skater | None. Go anywhere. This becomes the open world itself | in the build |
| Crazy bus | a bus | Take waiting skaters where they ask before time runs out **(G)** | in the build |
| Bus line | a bus | Drive a stretch of the real 19 or 66 to its scheduled times **(G)** | in the build |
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

**Skaters on every street (G).** "Add more skaters to the world so it feels even more lifelike." Wherever you are, some are around: alone or in groups of up to four, hanging out at the top of a street, carving, sliding, popping ollies, or walking to the bus **(us)**. They only ride down. How many, and that three in ten or so stand about, are our choices. The bus loop above runs only on the six levels.

**Natural crowds (G).** Groups are mostly 2 to 5, now and then about 10. A long parade of up to 30 is rare enough to feel lucky. At a bus stop people face the street, in one queue of at most 6 **(the queue size is ours, us)**.

**Filming from your board (G).** When you see another skater and they are up for it, you can film them while you ride. Three in four say yes, you only have to stay close, and a second bump ends the take **(us)**. Every take is really filmed: a camera in your hand, or on the hood of the film car, stays pointed at them **(G)**, and afterwards you can watch it, trim it, change the lens, zoom and how the camera follows, and share it as a video **(G)**. The last six takes are kept, under Clips in the pause menu, beside your last six rides **(us)**.

**Buses.** Two simulated shuttles loop beside each level. The weather app separately shows the real live buses. How the two are told apart is undecided.

## 8. Playing together

**(G)** 30 to 60 players in one open city. The server was planned for a Raspberry Pi 5. That Pi runs George's Home Assistant, so the server runs on Cloudflare's free plan instead. It takes up to 20 players at once for now, and we estimate about 50 player-hours a day when people ride together. Every device works out the same traffic, skaters and fog from one shared seed, so only players' own moves are sent. Finished runs are checked by replaying them.

**One rides with others in the city one sees.** Since the release of 30 December 2026, online play is in the new city and on every level.

**The "Online" switch** under Pause moves you into the shared city on the spot and back again. It is off until you turn it on, then remembered. It waits while you are in a run or on a bus. A page older than the server says so and you ride on alone **(us)**.

**Seeing friends (G).** Friends are drawn where they are, also high up a road.

**Names and looks (G).** Over each other player is the name they chose, and you see their whole outfit.

**Riding with friends (G).** Friends form a crew of up to six that lasts while they are online. One sends a link, and whoever opens it lands beside them on the street; or you ride up to any human and ask, and they say yes or not. Crew names are underlined and show from anywhere, with the distance. "Go to", in the crew list under Pause, puts you a little uphill of a friend, rolling down to them. A friend who is out of the picture has their name at the edge of the screen with an arrow and the metres; a tap goes to them. "Regroup" calls the whole crew to you: each gets "Join", also after the run they are in. With a crew you stay online while you look at the map (for 20 minutes at most): each friend has their name where they are, or an arrow at the edge, a tap offers "Go to", and a call reaches you there too. No accounts, no friends list. It works on the Overworld roads that are set for online, with shared uphill traffic and events.

**Every event works with friends (G).** With a friend online, any event you come to asks "With your crew" or "Alone". Friends get one line, "Race, Potrero Hill, Ann starts in 20 s", and "Join" brings them to the start from anywhere. It begins when all are in, when the one who offered taps "Start now", or after 20 s, on the same moment for everyone, side by side. When all are done, everyone sees the same result, with "Go again". Friends pass through each other for now. The bus up is taken together the same way. What an event needs beyond that is a line in `modes/together.js`; one that is not named there works by itself, everyone for their own score, best score wins:

| Event | With friends |
|---|---|
| Hill run, bumper car, bus line, crazy bus | the same as alone, side by side; best score wins |
| Race | friends only, no computer rivals; the fastest time wins |
| Group run | friends take places in the crew, the leader stays; riding close and sliding at the same time earn points for everyone, on top of all scores added up |
| Film car | one drives, the others ride down as the stars; one score together; "Swap and film again" gives the next one the wheel |

**(us)** One open session that anyone on the page can join, no accounts, no saved leaderboard, players pass through each other, and Low traffic for everyone. Details: [NETWORK.md](NETWORK.md).

## 9. Still being refined

**Being tuned with George, who rides the test page on his phone.**

- Keep: the thumb's weight and how slowly it centres itself, the pushing, and the leg held out behind.
- Changed after his ride on 2026-12-23, and he called the phone test good: the steps between tuck and standing, the brake, stand-up slides, flips, and kicks. The steering area goes down to 12%.
- New skater, after riding beta on 2026-12-26: slides feel better, and held heights and slow turns look and feel better.
- After trying them on the test page on 2026-12-26: the strength limit is good, and spins "feel great for beta now".
- After the last beta rides he said it "is feeling like a real game", and that Jamison Creek ran well.
- Later on 2026-12-28, on beta and test pages: the new flip tricks look good, HWY 35 looks a lot better, Tuna Canyon is on the right track, power lines look significantly better, and the faster follow camera looks really good on a phone.
- Waiting for his verdict: real street widths across the city, slide grabs, the pivot, running turns, the push's arms, trick practice, the skater page, and the shorter menus.
- No word yet: the lessons, the one-thumb buses and cars in detail, and filming other skaters.
- Not known yet: smoothness and heat on the phone in fog, and reading the lettering over bright fog.

**Tried by scripted players only.**

- Are Race and Crazy bus fair?
- Is rank A on Hill run too easy? A clumsy scripted rider reaches it on most hills without traffic.

**Gaps against George's brief.**

| Gap | Now |
|---|---|
| Things to find beyond the six runs | not started |
| Film other players, ride in a pack with them | filming and the group run work with NPC skaters only |
| Player chooses traffic density | set by the mode |
| 30 to 60 players online | 20 at once. Not tried by real players or on an iPhone yet |

**Clouds (G).** The first version is live for everyone, with haze that follows the weather. The aim is a sky you cannot tell from the view out of the window. No pattern may visibly repeat. The wide clouds and the city's fog feed each other's edges and read as one sky. The microclimate simulation's wind guides how clouds form and move.

**Menus (G).** Fewer things at once, the important ones first: one Map menu with the fog in it, nights and time range under the clock, and a short pause screen with one Settings button. The top bar names the hill you picked, with its length, drop and wetness. The first ride offers "Hide hints".

**Parked cars (G).** Fewer, spread like in a real city, and solid. A bus on the boost at 20 mph or more knocks parked and moving cars aside **(the speed is ours, us)**. Other skaters still ride through the wrecks.

**Building fronts, parked by George.** Fronts chosen by rule from the city's records are tried in the city playground only (PR 234, a draft).

**Open design questions.**

- How do you get new wheels and boards: from stars, from levels, or are all open from the start?
- What draws you away from the six runs?

## 10. Changing this document

A change to what players notice goes here in the same pull request. George's word wins over anything marked **(us)**. Numbers used for tuning stay in the code and CONTRACTS.md, not here.
