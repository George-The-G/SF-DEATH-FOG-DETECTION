---
id: walks
name: Sidewalks to skate on
where: Playground only, the whole city
date: 2026-12-29
status: open
how: Sidewalks are part of the ground you ride, in the same shape as they are drawn. They roll like the street and stand a curb higher. The city's own list of driveways and corner ramps says where the curb goes down; there the pavement slopes up behind it. One set of rules for the whole city, no street is edited by hand.
good: Along a sidewalk you keep your speed, where it used to be as slow as grass. You drop off a curb without losing speed and roll up at any of 148,892 driveways and corner ramps in their real places.
bad: Every sidewalk is 3 m wide, though the city's list says 3.7 m for the middle one. The curb is a step, so riding straight into one costs speed. No stairs yet. More triangles near the camera.
score: Ridden and drawn sidewalk agree within 6 mm in 90 % of 7,301 places, against 110 mm before. Not timed on a phone yet.
looks: George has not seen it yet.
decision: George, 2026-12-29: sidewalk skating is notorious in San Francisco and should work smoothly; rules for sidewalks and driveways, so that the whole city can be skated, and stairs.
---

# Sidewalks to skate on

**Question.** George stood inside the sidewalk. It was drawn 0.11 m above the street, but the physics had no curb, and it slowed the board like grass. Can one rule give the city sidewalks and driveways one can ride?

**Data.** SFMTA "Digital Curb" (`atn5-adnf`, public domain, updated daily): 152,557 stretches of curb whose first rule is "Driveways & Curb Ramps". 95 % of their middles lie within 2 m of our curb and 97 % run along it, so no shift is needed.

**Method.** `site/v3/game/world/walks.js`, used by riding (`world.surface`) and drawing (`game/render/roads.js`):
1. Width: the rule of 2026-12-29 (`2026-12-29-street-seams.md`), moved there unchanged. A sidewalk is as wide as there is room, and two streets share what is between them.
2. Height: a curb of 0.11 m. At a driveway it goes down to 0.012 m, rises again over a 1.1 m apron, and to both sides over 0.5 m. Driveways that touch become one.
3. A driveway is kept by place, not by street number, and finds the nearest curb within 3.5 m when somebody first comes near. `tools/game/driveways.py` writes the file (427 kB).
4. `skater/rider.js`: up a curb without a jump costs 0.9 m/s and 15 % of the speed straight into it, never more than 70 %, and nobody falls. An agent's choice that George can change.
5. Nobody parks across a driveway of the list (`world/parking.js`); the made-up driveways between parked cars are gone where the list is there. On every eighth street, 1,560 of 8,912 cars stood across one; now none of 10,489.

Mountain roads have no sidewalks and stay as they are. Without the file the city is as before.

**Rides** (simulated, realistic skater, a flat block):

| | Before | Now |
|---|---|---|
| Along the sidewalk from 6.0 m/s, after 1.5 s | 3.7 m/s | 5.7 m/s (street: 5.7) |
| Straight up a curb at 4.0 m/s | not there | 2.3 m/s |
| Straight up a driveway at 4.0 m/s | not there | 3.8 m/s |
| Off a curb at 7.0 m/s | not there | 7.1 m/s |

**Open.** Real sidewalk widths (`4g86-grxu`: known for 10,337 of 16,174 street pieces) would move poles, trees and house fronts. Public stairways: 2,703 in the open map, some of them indoors. Moving cars and buses at curbs were not looked at. Triangles of the street tiles around the player: +39 % at low, +31 % at medium quality (63,000 and 123,000 more), no more drawing steps.
