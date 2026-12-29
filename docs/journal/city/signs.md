---
id: signs
name: Stop signs and traffic lights
where: Whole San Francisco (`whole` in city/sets.js), beta when PR 383 goes in
date: 2026-12-29
status: open
how: Stop signs stand where the city's list has them. Traffic lights stand where street photos show them, on a post or on an arm over the street, with the lights for walkers; one set of rules builds them all. A lamp shows what the game's cars obey at that junction. Only for the eye, nothing collides.
good: You see a junction coming on a hill, with the lights it really has. 9,833 stop signs at their real corners; 5,586 lights for drivers, 566 of them on arms, and 2,763 for walkers on 6,678 posts. Three drawing steps.
bad: 1,756 lights (3 in 10) stand by rule, because no photo shows one for that way in. Photos of 48 random arms and 48 random posts show 4 of each to be the other kind. 1,190 places had no free spot. Where the game's traffic has no lights the lamps flash. He rolls through the posts.
score: Placement, build-rule and determinism tests pass. No post stands on a street or off the ground. Not timed on a phone.
looks: George on the first version, 2026-12-29: "That looks about right." He then asked for the real kinds of lights. He has not seen those yet.
decision: George, 2026-12-29: yes to stop signs and traffic lights; generate the lights from a record of their places and kinds.
---

# Stop signs and traffic lights

**Data.**
- DataSF [stop signs](https://data.sf.gov/d/4542-gpa3) (11,179 rows, the way of travel each one faces) and [traffic signals](https://data.sf.gov/d/ybh5-27n2) (1,507 rows; 1,303 are signals), both public domain. The signals list says where, and whether walkers have lights. DataSF has no list of posts, arms or kinds of heads.
- [Mapillary](https://www.mapillary.com) (CC BY-SA) recognizes traffic lights in street photos: 90,445 sightings around the 1,303 signals, with place, facing and kind (for drivers or for walkers). `tools/game/lights.py` fetches them and works out how high each one for drivers hangs, half from the recorded places of light and camera and half from how big the light looks in the photo. Lights over 5.1 m hang on arms, unless the photos show a pole right under them (`HIGH`, `POST` in `signs.py`).
- `tools/game/signs.py` makes one light of the sightings that lie together and writes `signs.<hash>.bin`.

**Rules** (`game/world/signs.js`; nothing is kept by street number):
1. A record finds the nearest junction within 20 m, a sign the way in that fits its direction of travel and street name.
2. A stop sign stands at the stop line, beside the curb on the driver's right.
3. A light seen low stands on a post there. One seen high over the street hangs on an arm from the drivers' right (24 of 25 photos), from their left only if there is no place. No arm goes through a house, and it hangs at its height above the highest street under its lights. Lights within 2.5 m of each other share a post; a stop sign keeps 1.5 m from it.
4. A way in that no photo shows a light for gets one across the junction on the driver's right.
5. No post on a street, in a house, on stairs or in a driveway or curb ramp; it moves along, and is left out if there is no free spot.
6. Where a pole of the wires stands within 1.2 m, the sign or light hangs on that pole.

**Lamps.** At junctions where the game's traffic has lights, the lamp follows it, and walkers' lights with it. At the others it flashes as the cars behave: red where they stop, yellow where they roll on. Traffic is unchanged.

**Cost.** 3 instanced draws. Within 230 m: 36 to 69 posts, 1,750 to 4,060 triangles at four places. Placing the whole city takes 6 s in Node; the game places only the squares it comes near. The file is 164 kB.

**Checked against photos.** All by looking at the photo each light was recognized in.
- Rule: 154 random lights, 41 of them on arms. The first rule (one height, over 5.5 m) found 29 of the 41 and called 14 posts arms. The one above finds 31 and calls 6 posts arms; `POST` was then set by a first look at the finished city, where 10 of 46 arms were false.
- Finished city, other lights: 44 of 48 arms are real arms, 44 of 48 posts are real posts. Only lights with a usable photo can be judged, about two in three; those placed by rule are not in this.
- In 24 of 25 photos taken from the drivers' side the arm starts on the drivers' right. The game had many on the left; now 501 start on the right and 65 on the left.

**Open.** Cars do not read this list. Stop lines and crosswalks are still painted from the game's own guess. No street names or turn arrows. Heads that hang on wires across the street are drawn on posts or arms.
