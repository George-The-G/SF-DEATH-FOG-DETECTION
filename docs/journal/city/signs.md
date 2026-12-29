---
id: signs
name: Stop signs and traffic lights
where: Playground only, the whole city
date: 2026-12-29
status: open
how: Stop signs stand where the city's list has them. Traffic lights stand where street photos show them, on a post or on an arm over the street, with the lights for walkers; one set of rules builds them all. A lamp shows what the game's cars obey at that junction. Only for the eye, nothing collides.
good: You see a junction coming on a hill, with the lights it really has. 9,833 stop signs at their real corners; 5,611 lights for drivers, 636 of them on arms, and 2,764 for walkers on 6,694 posts. Three drawing steps.
bad: 1,746 lights (3 in 10) stand by rule, because no photo shows one for that way in. Some arms are wrong: of 12 picked at random, photos confirm 6 and contradict 3. 1,172 places had no free spot. Where the game's traffic has no lights the lamps flash. He rolls through the posts.
score: Placement, build-rule and determinism tests pass. No post stands on a street or off the ground. Not timed on a phone.
looks: George on the first version, 2026-12-29: "That looks about right." He then asked for the real kinds of lights. He has not seen those yet.
decision: George, 2026-12-29: yes to stop signs and traffic lights; generate the lights from a record of their places and kinds.
---

# Stop signs and traffic lights

**Data.**
- DataSF [stop signs](https://data.sf.gov/d/4542-gpa3) (11,179 rows, the way of travel each one faces) and [traffic signals](https://data.sf.gov/d/ybh5-27n2) (1,507 rows; 1,303 are signals), both public domain. The signals list says where, and whether walkers have lights. DataSF has no list of posts, arms or kinds of heads.
- [Mapillary](https://www.mapillary.com) (CC BY-SA) recognizes traffic lights in street photos: 90,445 sightings around the 1,303 signals, with place, facing and kind (for drivers or for walkers). `tools/game/lights.py` fetches them and works out how high each one for drivers hangs, from its outline in the photo. Posts hold them at about 4 m and arms at about 7 m, so 5.5 m divides them; the measure is rough.
- `tools/game/signs.py` makes one light of the sightings that lie together and writes `signs.<hash>.bin`.

**Rules** (`game/world/signs.js`; nothing is kept by street number):
1. A record finds the nearest junction within 20 m, a sign the way in that fits its direction of travel and street name.
2. A stop sign stands at the stop line, beside the curb on the driver's right.
3. A light seen low stands on a post there. One seen high over the street hangs on an arm from the nearer side, rather from the drivers' right. No arm goes through a house, and it hangs at its height above the highest street under its lights. Lights within 2.5 m of each other share a post; a stop sign keeps 1.5 m from it.
4. A way in that no photo shows a light for gets one across the junction on the driver's right.
5. No post on a street, in a house, on stairs or in a driveway or curb ramp; it moves along, and is left out if there is no free spot.
6. Where a pole of the wires stands within 1.2 m, the sign or light hangs on that pole.

**Lamps.** At junctions where the game's traffic has lights, the lamp follows it, and walkers' lights with it. At the others it flashes as the cars behave: red where they stop, yellow where they roll on. Traffic is unchanged.

**Cost.** 3 instanced draws. Within 230 m: 36 to 69 posts, 1,750 to 4,060 triangles at four places. Placing the whole city takes 6 s in Node; the game places only the squares it comes near. The file is 164 kB.

**Checked against photos** (`tools/game/photos.py`). 18 junctions picked at random. Of 12 posts with an arm, 6 have the real arm, 3 have only a post in reality (two of them downtown, where recorded photo places are worst) and 3 photos do not show it. Of 6 posts without an arm, 4 match, 1 lacks a real arm and 1 photo does not show it. A sharper measure of height would need more photos per light: most arms rest on one sighting.

**Open.** Cars do not read this list. Stop lines and crosswalks are still painted from the game's own guess. No street names or turn arrows. Heads that hang on wires across the street are drawn on posts or arms.
