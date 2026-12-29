---
id: walks
name: Sidewalks to skate on
where: Playground only, the whole city
date: 2026-12-29
status: open
how: Sidewalks are part of the ground you ride, in the same shape as they are drawn. They roll like the street and stand a curb higher. The city's own list of driveways and corner ramps says where the curb goes down; there the pavement slopes up behind it. One set of rules for the whole city, no street is edited by hand.
good: Along a sidewalk you keep your speed, where it used to be as slow as grass. You drop off a curb without losing speed and roll up at any of 148,892 driveways and corner ramps in their real places. 1,237 public stairways climb the hills where the open map has them; you can roll down their steps, which rattles you to a steady speed.
bad: Every sidewalk is 3 m wide, though the city's list says 3.7 m for the middle one. The curb is a step, so riding straight into one costs speed. Handrails on stairs are only drawn, he rolls through them, and short sets of steps in plazas are missing, because the hill's heights are too coarse for them. More triangles near the camera.
score: Ridden and drawn sidewalk agree within 6 mm in 90 % of 7,301 places, against 110 mm before. Not timed on a phone yet.
looks: George has not seen it yet.
decision: George, 2026-12-29: sidewalk skating is notorious in San Francisco and should work smoothly; rules for sidewalks and driveways, so that the whole city can be skated, and stairs.
---

# Sidewalks to skate on

**Question.** George stood inside the sidewalk. It was drawn 0.11 m above the street, but the physics had no curb, and it slowed the board like grass. Can one rule give the city sidewalks and driveways one can ride?

**Data.** SFMTA "Digital Curb" (`atn5-adnf`, public domain, updated daily): 152,557 stretches of curb whose first rule is "Driveways & Curb Ramps". 95 % of their middles lie within 2 m of our curb and 97 % run along it, so no shift is needed.

**Method.** `site/v3/game/world/walks.js`, used by riding (`world.surface`) and drawing (`game/render/roads.js`):
1. Width: the rule of 2026-12-29 (`2026-12-29-street-seams.md`), A sidewalk is as wide as there is room, and two streets share what is between them. Since 2026-12-29 this also counts for two roadways on different levels of a slope, going the same way (14th Avenue, Geary Boulevard, 15th Avenue): before, the upper sidewalk kept its full 3 m and hung over the lower roadway, and began with a block. Now each gets half of what is between them and a wall stands in the middle. It changes 0.3 % of all places. The wall goes on 0.9 m above the upper roadway and is solid from both sides (5.7 km in the city), as street photos show it at Broadway, Geary Boulevard, 14th Avenue and 15th Avenue. Streets that cross, bridges and tunnels are left out. The curb now also starts exactly at the drawn edge of the asphalt, so no dark gap shows there.
2. Height: a curb of 0.11 m. At a driveway it goes down to 0.012 m, rises again over a 1.1 m apron, and to both sides over 0.5 m. Driveways that touch become one.
3. A driveway is kept by place, not by street number, and finds the nearest curb within 3.5 m when somebody first comes near. `tools/game/driveways.py` writes the file (427 kB).
4. `skater/rider.js`: up a curb without a jump costs 0.9 m/s and 15 % of the speed straight into it, never more than 70 %, and nobody falls. An agent's choice that George can change.
5. Nobody parks across a driveway of the list (`world/parking.js`); the made-up driveways between parked cars are gone where the list is there. On every eighth street, 1,560 of 8,912 cars stood across one; now none of 10,489.

Mountain roads have no sidewalks and stay as they are. Without the file the city is as before.

**Stairways.** `site/v3/game/world/stairs.js` for riding, `game/render/stairs.js` for drawing; places from the open map (`highway=steps`, 2,703 ways; 2,365 outdoors and public), written by `tools/game/stairs.py` (37 kB). Rules:
1. A stairway never goes down on its way up. Wherever the hill has risen by 0.16 m there is a step; a flat part becomes a landing.
2. It ends on the sidewalk, or where the street begins, and lies on the highest ground across its width, unless that is a bank beside it (over 1 m higher at the edge).
3. A line of the map is cut where it meets a street and where it turns from up to down by more than 1 m. George's check of Quintara Street and Fanning Way (2026-12-29) showed why: the map draws the two flights there as one line, up one side and down the other, and they came out as 3 steps instead of 83. 110 lines of the map turn like that.
4. Left out: what stands more than a quarter in houses, runs along a street, gains less than 0.32 m, is steeper than 0.85 or more than 3 m off the ground. 1,237 stay, with 36,807 steps in 1,330 flights. On the finer ground of `ground` the hill still covers the middle of 11 flights by more than 0.25 m, because it rises above the top and falls again by less than 1 m.
5. The board rolls over the noses. That costs 1 m/s² and 0.4 of the speed each second, so on 30 % he settles at about 4 to 6 m/s. In the air it costs nothing. Riding up, he stops after a meter or two. Nobody falls by rolling. An agent's choice that George can change. Bushes on a stairway are left out.

Handrails: the open map says for 1,131 of the 2,365 stairways whether there are any (3 in 4: yes) and for 142 on which side. The stairs file carries that. Where the map is silent there is one on each side; a flight shorter than 3 m has none. A rail follows the steps, lies level over a landing, and gets a post at most every 3 m or where it bends. 902 of 1,331 flights have them, 32 km. They are in the sidewalks' mesh, so there is no extra drawing step; around Quintara, Vulcan and Greenwich they add 1, 4 and 3 % to the triangles of streets and sidewalks. They stop nobody and cannot be ground on.

Vulcan Stairway comes out with 246 steps; the open map counts 219.

**Rides** (simulated, realistic skater, a flat block):

| | Before | Now |
|---|---|---|
| Along the sidewalk from 6.0 m/s, after 1.5 s | 3.7 m/s | 5.7 m/s (street: 5.7) |
| Straight up a curb at 4.0 m/s | not there | 2.3 m/s |
| Straight up a driveway at 4.0 m/s | not there | 3.8 m/s |
| Off a curb at 7.0 m/s | not there | 7.1 m/s |

**Open.** Real sidewalk widths (`4g86-grxu`: known for 10,337 of 16,174 street pieces) would move poles, trees and house fronts. Short sets of steps, front steps of houses. Moving cars and buses at curbs were not looked at. Triangles of the street tiles around the player: +39 % at low, +31 % at medium quality (63,000 and 123,000 more), no more drawing steps.

**Against reality.** `tools/game/photos.py` puts Mapillary photos beside the game's view from the same spot, with the same lens, at true heights. Looked at on 2026-12-29: 15 places; at 2 of them no photo showed what was asked for. The stairways at Quintara Street, 15th Avenue and Vulcan Stairway stand where the photos show them, and so do the walls between the roadways of Broadway, Geary Boulevard and 15th Avenue. Different in reality: planted slopes beside the stairs, and at the foot of the Greenwich Steps a brick wall with parked cars. The handrails were added afterwards and looked at beside the photos of the first three and Greenwich.
