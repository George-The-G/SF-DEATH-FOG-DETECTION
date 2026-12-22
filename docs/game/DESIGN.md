# Death Fog game: design

Purpose: what the game is and why, so everyone builds the same thing. Read before adding or changing anything a player notices.
Status: current
Last verified: 2026-12-22

Technical rules are in [CONTRACTS.md](CONTRACTS.md), progress and open work in [PLAN.md](PLAN.md). **(G)** marks what George decided. **(us)** marks choices made while building, which George can change at any time.

## 1. Core rule: gravity first

**(G)** This is a gravity sport. **Every level starts at a high point of the map and ends at a low point. The bus is how you get back up.** Nobody likes to push uphill, so nothing in the game should ask for it.

- Flat or very short uphill stretches are fine when momentum from the hill before carries you over **(G)**. The player must be shown that the route goes that way **(G)**. That cue is not built yet; it is with the skating thread.
- A new level fails the tests if it does not start high and end low, or if a rider's momentum runs out on the way.
- When choosing between two streets for a new level, take the one that keeps falling.

Four of today's six levels roll all the way. In a worked-out best case (tucked, no boost, no turns), a rider who never pushes stops on the other two:

| Level | Where | Climb |
|---|---|---|
| 12th and 11th Ave | Rockridge Drive, 190 m after the start | 6 m over 105 m, after a drop of only 4 m |
| 14th Ave | 14th Avenue, at 365 m and again at 620 m | 7 m and 8 m |

These follow the runs in the weather app, so they stay until George decides whether to keep the push, give riders help there, or move the line.

## 2. Vision

**(G)** One big San Francisco that is both the weather app and a living sim. From above you see the fog and the streets. You zoom in, land on a street and join what is going on there. The weather app keeps working as it does today.

Three things make it this game and not another skating game:

1. **The city is real.** Real streets, hills, buildings, bus lines and fog.
2. **The weather is the difficulty.** Fog wets the street, and a wet street slides further.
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

A level is a place with its bus line, and it hosts the modes in section 5. Between levels is free roam: any street in the city can be skated or driven.

**Today:** all six runs are playable, picked from a menu on a separate page. **Next:** they become places on the weather map that you tap or zoom into.

### From the sky to the street

Planned, not built. Owned by the thread "Join the game and weather app":

- The weather app is the one page. Game code loads only when you ask for street life.
- From above, the game's cars, buses and skaters move over the weather map.
- Tap a skater, bus, car or hill, or keep zooming, and the camera flies down. The cars you saw are the cars you meet. "Back to the city" returns you to the view you left.
- The street has the wetness, fog and clock time that the app is showing.

### Weather on the street

Wet streets give longer, looser slides, longer braking and speed wobble, and bring out fewer NPC skaters. Fog thickens down a run in banks, but must never hide a drift gate or a car close enough to matter. **Today** every street uses one recorded fog night, 2026-09-20.

## 4. How it should feel

**(G)** Fun drift physics come first, ahead of ollie tricks.

- **One main button.** Hold DRIFT and steer. Easy to start, steerable while it lasts, and worth holding.
- **Letting go is the reward.** A held slide stores a boost in three levels, and release fires it.
- **Lines beat button mashing.** Points grow with angle, time and speed. Corners and drift gates raise the multiplier up to 10. Wiggling and circling must never pay.
- **A fall costs the multiplier, not the run.** You keep the plain points and get up quickly.
- Ollies, flips, grabs and manuals are extras on top.

Drift gates **(us)** give straight hills a reason to slide. Two-way streets keep them on your side; every fourth is gold, in the oncoming lane, worth double and safe to skip.

Skaters, cars and buses are close to life size **(us)**. The weather app's older "Take control" skater is a giant toy and stays as it is.

## 5. Modes

Every timed mode ends with a score, a rank from D to S, and a reason to go again. All modes start from a level.

| Mode | You are | Goal | Status |
|---|---|---|---|
| Hill run | a skater | Drift the gates to the bottom, fast and with style | in the build |
| Race | a skater | Beat five rivals; tuck in behind them for a tow | in the build |
| Group run | a skater | Hold the pocket in a crew of five and slide together **(G: pack riding)** | in the build |
| Free skate | a skater | None. Go anywhere | in the build |
| Crazy bus | a bus | Take waiting skaters where they ask before time runs out **(G)** | in the build |
| Bus line | a bus | Drive a stretch of the real 19 or 66 to a tightened version of its timetable **(G)** | in the build |
| Film car | a car | Keep a skater in the shot for two minutes, close and sideways **(G)** | in the build |
| Bumper car | a car | Crash through traffic for 90 seconds and chain the hits **(G: chaotic physics)** | reviewed, waiting to merge |

Hill run also has three goals per hill **(us)**: rank B, a chain of a third of the gates, and eight drifts in one run.

## 6. Blocking: the signature move

**(G)** Stop in an intersection with a car coming and your skater raises a hand without being asked: a palm for a normal driver, the middle finger for a Waymo. The cars hold. **You score only when another skater gets through while you hold it.** Standing there alone pays nothing.

It turns skating down a hill into something you do for each other, and gives a stopped skater a job.

Our numbers **(us)**: 500 points for the blocker, times a multiplier that a held Waymo and extra passers raise, up to 5. The skater who passes gets 150. A normal driver loses patience after 12 seconds and creeps round. A Waymo waits for as long as you stand there.

## 7. The living city

**Traffic (G).** Every car starts and ends at a building, so none pops in or out in view. Cars brake for skaters in intersections, taking longer on wet or steep streets. Densities are None, Low, Medium and High.
**(us)** High is 1,800 cars, 24% of cars are Waymos, and most live near the levels, so the rest of the city is quiet. Each mode sets its own density; there is no player setting yet.

**NPC skaters (G).** They skate down, wait at the stop, board the bus, and leave the game when it reaches the top. There are more in the late afternoon and fewer at night or in the wet.
**(us)** They appear only on the six levels. George's brief has them at various parts of the city.

**Buses.** Two simulated shuttles loop beside each level. The weather app separately shows the real live buses. How the two are told apart is undecided.

## 8. Playing together

**(G)** 30 to 60 players in one open city, run by a Raspberry Pi 5. Every device works out the same traffic, skaters and fog from one shared seed, so only players' own moves are sent. Finished runs are checked by replaying them.

**(us)** One open session, no accounts, no saved leaderboard, players pass through each other, and Low traffic for everyone. Details: [NETWORK.md](NETWORK.md).

## 9. Still being refined

**Needs George's hands.** No person has judged these for us yet; scripted players have.

- Is drifting fun, and is DRIFT easy to reach while steering?
- Are Race and Crazy bus fair? Scripted bus drivers are too clumsy to tell.
- Is it smooth after five minutes on his phone, without getting hot?
- Is rank A on Hill run too easy? A clumsy scripted rider reaches it on most hills without traffic.

**Gaps against George's brief.**

| Gap | Now |
|---|---|
| Game inside the weather app, levels on the map | being built |
| Live weather on the street | one recorded night |
| Film other players, ride in a pack with them | the film car and group run work with NPC skaters only |
| Player rides the bus back up | only NPC skaters board |
| NPC skaters around the city | on the six levels only |
| Player chooses traffic density | set by the mode |
| Relay on the Pi | tested in a cloud container only |

**Open design questions.**

- Is street life on by default in the weather app, or switched on by the player?
- What does finishing a level give you: just ranks and goals, or something that opens up?
- The bus is the way back up, but so far only NPC skaters ride it. Should riding it be how you choose the next run?
- Can multiplayer be joined from inside the weather app?

## 10. Changing this document

A change to what players notice goes here in the same pull request. George's word wins over anything marked **(us)**. Numbers used for tuning stay in the code and CONTRACTS.md, not here.
