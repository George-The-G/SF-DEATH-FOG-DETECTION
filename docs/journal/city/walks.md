---
id: walks
name: Sidewalks to skate on
where: Playground only, the whole city
date: 2026-12-29
status: open
how: Sidewalks are part of the ground you ride, in the same shape as they are drawn. They roll like the street and stand a curb higher. The city's own list of driveways and corner ramps says where the curb goes down; there the pavement slopes up behind it. One set of rules for the whole city, no street is edited by hand.
good: Along a sidewalk you keep your speed, where it used to be as slow as grass. You drop off a curb without losing speed and roll up at any of 148,892 driveways and corner ramps in their real places. 1,450 public stairways climb the hills where the open map has them; you can roll down their steps, which rattles you to a steady speed.
bad: As this page shows them, every sidewalk is 3 m wide; `whole` now has them as wide as they are. The curb is a step, so riding straight into one costs speed. Handrails on stairs are only drawn, he rolls through them, and short sets of steps in plazas are missing, because the hill's heights are too coarse for them. More triangles near the camera.
score: Ridden and drawn sidewalk agree within 6 mm in 90 % of 7,301 places, against 110 mm before. Not timed on a phone yet.
looks: George, 2026-12-29, on the measured stairs and the sidewalks: "Stairs are good and the fixes you had are good, carry on". Before that he had missed the flat zone at Quintara and Fanning and found the stairs too narrow.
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

**Stairways.** `site/v3/game/world/stairs.js` for riding, `game/render/stairs.js` for drawing; places from the open map (`highway=steps`, 2,703 ways; 2,365 outdoors and public), written by `tools/game/stairs.py` (114 kB). Their true place, width and heights come from the city's laser survey (`tools/game/stairs_survey.py`, see below). Rules:
1. A stairway never goes down on its way up. Wherever the hill has risen by 0.15 m there is a step; a flat part becomes a landing.
2. It ends on the sidewalk, or where the street begins, and lies on the highest ground across its width, unless that is a bank beside it (over 1 m higher at the edge).
3. A line of the map is cut where it meets a street and where it turns from up to down by more than 1 m. George's check of Quintara Street and Fanning Way (2026-12-29) showed why: the map draws the two flights there as one line, up one side and down the other, and they came out as 3 steps instead of 83. 110 lines of the map turn like that.
4. Left out: what stands more than a quarter in houses, runs along a street, gains less than 0.30 m, is steeper than 0.85 or more than 3 m off the ground. On the whole city's closer heights (`whole`) 1,450 stay, with 44,096 steps in 1,799 flights; on `ground` it was 1,191 and 1,544, because more of the hills were flat there. Where a landing would lie more than 0.2 m under the hill, the stairway climbs along with the hill instead; that took the flights the hill covers by more than 0.25 m from 62 to 36, mostly at a corner between two parts.
5. The board rolls over the noses. That costs 1 m/s² and 0.4 of the speed each second, so on 30 % he settles at about 4 to 6 m/s. In the air it costs nothing. Riding up, he stops after a meter or two. Nobody falls by rolling. An agent's choice that George can change. Bushes on a stairway are left out.

Handrails: the open map says for 1,131 of the 2,365 stairways whether there are any (3 in 4: yes) and for 142 on which side. The stairs file carries that. Where the map is silent there is one on each side; a flight shorter than 3 m has none. A rail follows the steps, lies level over a landing, and gets a post at most every 3 m or where it bends. 942 of 1,544 flights have them, 29 km. They are in the sidewalks' mesh, so there is no extra drawing step; around Quintara, Vulcan and Greenwich they add 1, 4 and 3 % to the triangles of streets and sidewalks. They stop nobody and cannot be ground on.

**Measured stairways.** George, 2026-12-29: at Quintara and Fanning two stairs lead to a flat zone and one wide stair goes on from there; ours was too narrow and had no flat zone. The map has only lines, so width was a guess (2.4 m for all but 25) and flat zones came from a hill that smooths them away. The laser survey (USGS, 2023, about 40 ground points on a square metre) shows both. `stairs_survey.py` treats all stairways alike:
1. A line is cut into parts at its corners. Steps lie level from side to side, so strips of 0.2 m along the line that rise and rest together (within 3 cm) are one stairway, and the ground beside them is not. That gives the width and moves the line, often drawn 1 to 2 m beside the stairs, onto them.
2. The heights along it, simplified to within 8 cm, are climbs and level landings. In the game landings stay level and the climbs between take up the difference to the game's hill.
3. At a corner the flatter part covers the corner and the other ends at its edge. What ends on another stairway takes its height.
4. If the survey can't tell (houses, trees, walls), a part stays as the map has it. Where the game's hill differs from the survey by more than 1 m plus 0.15 of the height, only width and place are used. Where the shifted line would run into one of the game's houses, the map's line is taken.

Quintara and Fanning now: 1.8 m and 1.6 m wide stairs, a level zone 13 m long and 2.8 m wide, then a 3.0 m wide stair with a 7 m landing and three short ones. The long landing needed a truer hill: away from streets it was still the 10 m grid, 1.5 m too high there. `photo.py --stairs <stairs_survey.py's file>` now fits the ground under stairways as well, to 0.3 m (`photo` and `ground`, Golden Gate Heights; 4 % more triangles in the ground file). 2,191 of 2,980 parts are measured; about 1,500 also get their heights from it. The middle step height of 245 stairways whose steps the map counts is 0.15 m. Weak: 43 of 1,544 flights are covered by the hill by more than 0.25 m (11 of 1,330 before), and at about 100 of 350 corners heights differ by more than 0.25 m, nearly all where the hill is still the 10 m one. 139 stairways that the survey sees rise by more than 1 m are missing, because the game's hill is flat there.

His knees take up a driveway's ramp and a curb (`out.bump` of `world.surface`, `skater/street.js`): about 3 cm at 6 m/s, 0.4 to 1.3 cm at 3 m/s (40 driveways, 23 curbs). Of a stairway's slope they take 30 %; with all of it they were at their limit on one ride in twenty. 448 rides down stairways: 8 falls, 7 without it.

Vulcan Stairway comes out with 268 steps; the open map counts 219.

**Rides** (simulated, realistic skater, a flat block):

| | Before | Now |
|---|---|---|
| Along the sidewalk from 6.0 m/s, after 1.5 s | 3.7 m/s | 5.7 m/s (street: 5.7) |
| Straight up a curb at 4.0 m/s | not there | 2.3 m/s |
| Straight up a driveway at 4.0 m/s | not there | 3.8 m/s |
| Off a curb at 7.0 m/s | not there | 7.1 m/s |

**Open.** Short sets of steps, front steps of houses. Moving cars and buses at curbs were not looked at. Triangles of the street tiles around the player: +39 % at low, +31 % at medium quality (63,000 and 123,000 more), no more drawing steps.

**Against reality.** `tools/game/photos.py` puts Mapillary photos beside the game's view from the same spot, with the same lens, at true heights. Looked at on 2026-12-29: 15 places; at 2 of them no photo showed what was asked for. The stairways at Quintara Street, 15th Avenue and Vulcan Stairway stand where the photos show them, and so do the walls between the roadways of Broadway, Geary Boulevard and 15th Avenue. Different in reality: planted slopes beside the stairs, and at the foot of the Greenwich Steps a brick wall with parked cars. The handrails were added afterwards and looked at beside the photos of the first three and Greenwich.

## As wide as they are (2026-12-29)

**Data.** The city's list "Map of Sidewalk Widths" (`4g86-grxu`, public domain): a line along the middle of each block and the width from curb to property line, for both sides or for one. `tools/game/sidewalks.py` writes it as 15,794 pieces with a width to the left and to the right (137 kB). It covers 57 % of the street sides by length; the middle one is 3.7 m, 90 % lie between 2.1 and 5.8 m.

**Rules** (`sidewalkWidths()` in `game/world/walks.js`), the same for every town:
1. What the list says for that side, from the nearest line within 6 m that runs along the street. Kept by place, not by street number.
2. Where it says nothing: the middle value of the other pieces of the same street, else what is usual for the type of street in San Francisco (3.7 m, or 3.0 m on two types).
3. The list can say that a side has no sidewalk. Then a dirt shoulder is drawn there, as on a mountain road. San Francisco's list has none of these; it is for towns.
4. Round a corner the width goes evenly from one street's to the other's. 0.9 to 5.9 m, 0.8 m on bridges.
5. As before, it never takes more than there is room beside another street, and two streets share what is between them.

The street's height reaches as far as its sidewalk, and `city_near.py` presses the measured ground down as far. Without that, ground stood above the outer part of sidewalks over 4 m at a fifth to a third of the places. Poles, stairs and driveways ask for the edge and follow by themselves.

| | 3 m everywhere | As wide as they are |
|---|---|---|
| Width at 144,000 places, 5 / 50 / 95 % | 2.2 / 3.0 / 3.0 m | 1.8 / 3.7 / 4.6 m |
| Ground above the sidewalk by over 0.1 m | 2 of 833,022 | 6 of 1,025,619 |
| Places with a house somewhere on the sidewalk | 10 % | 18 % |
| Places with a house within 1 m of the curb | 1.2 % | 1.2 % |
| Stairways under the hill by over 0.25 m | 33 of 1,827 | 32 of 1,789 |
| Signs and lights without room | 1,190 | 1,205 |
| Triangles of the ground file | 16.1 million | 16.5 million |

A place counts as sidewalk if any street near it has one that reaches there, so a wide sidewalk goes on behind a corner or a narrower street (`road.flanks()`): it is ridden at all of the 3.8 million places where it is drawn.

A house that reaches onto a sidewalk hides that part of it and is solid as before, so what is left is as wide as in the game's houses, which are up to about 1 m off themselves. On photos of eight places (wide: Divisadero, Baker, Santa Clara, Marston; narrow: Natoma, Linda; usual: Anza, Capitol) wide and narrow ones fit. The city counts planted strips as sidewalk: Santa Clara Avenue has trees and earth there, the game has pavement.

## What the review found (2026-12-29)

The reviewer rode down every flight (3,262 rides), over 1,400 random curbs and looked at 2.4 million places on streets. Riding held. Fixed by rules:

- Walls between two roadways answered differently depending on who had looked at a street first (21 of 57,483 places), which online play and replays cannot have. Vehicles also asked without their height and could be put on the other roadway.
- People of the crowd who sit or stand at the curb take their height from the street, and were drawn up to 14 cm inside the sidewalk. The drawing now adds what is missing; what the crowd does stays the same with and without sidewalks.
- Rolling off a curb counted as a jump for a car or bus in 13 of 73 rides at 3 m/s. In a city with curbs their springs take 11 cm more.
- Without the file of driveways or stairs the ground is another one, so the world now has another name.
- Online, sidewalks and stairs are two lines in PARTS of `site/v3/city/made.js`. The one who checks a run lays them, the server of a session only names them, because traffic goes the same way without them. If one of the two files does not load, that part is left out, the city has another name, and nobody is met there.
