---
id: signs
name: Stop signs and traffic lights
where: Playground only, the whole city
date: 2026-12-29
status: open
how: Stop signs and traffic lights stand where the city's own two lists have them, placed by one set of rules. A lamp shows what the game's cars obey at that junction. Only for the eye, nothing collides.
good: You see a junction coming on a hill. 9,835 stop signs at their real corners, 3,846 signal posts at 1,200 junctions. Four drawing steps.
bad: 604 posts had no free spot and are left out. Where the real city has lights and the game's traffic has none (about 1 post in 5), they flash. He rolls through the posts.
score: 58 of 58 placement, build-rule and determinism tests pass. No post stands on a street or off the ground. Not timed on a phone.
looks: George has not seen it yet.
decision: George, 2026-12-29: yes to stop signs and traffic lights.
---

# Stop signs and traffic lights

**Data.** DataSF [stop signs](https://data.sf.gov/d/4542-gpa3) (11,179 rows, the way of travel each one faces) and [traffic signals](https://data.sf.gov/d/ybh5-27n2) (1,507 rows; 1,303 are signals), both public domain. `tools/game/signs.py` writes `signs.<hash>.bin` (10,630 signs after doubles, 71 kB).

**Rules** (`game/world/signs.js`; nothing is kept by street number):
1. A record finds the nearest junction within 20 m, a sign the way in that fits its direction of travel and street name.
2. A stop sign stands at the stop line, beside the curb on the driver's right.
3. A signal stands across the junction on the driver's right, one post for each way in. From half a street of 7 m a mast arm holds the head over the lanes.
4. No post on a street, in a house, on stairs or in a driveway or curb ramp; it moves along, and is left out if there is no free spot.

**Lamps.** At junctions where the game's traffic has lights, the lamp follows it. At the others it flashes as the cars behave: red where they stop, yellow where they roll on. Traffic is unchanged.

**Cost.** 4 instanced draws. Within 230 m: 19 to 39 posts, 1,300 to 2,700 triangles at five places.

**Checked against photos** (`tools/game/photos.py`, 4 places): both stop signs and both signalled corners have their real posts; at one corner near Market the real mast arm is a plain post here.

**Open.** Cars do not read this list. Stop lines and crosswalks are still painted from the game's own guess. No street names, turn arrows or walk signals.
