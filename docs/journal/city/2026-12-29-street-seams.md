# Seams between streets

**Question.** George, 2026-12-29, on a picture of a strip of dirt between two roadways: check how the roads are stitched together. Better rules for San Francisco must not make other roads worse, and all levels should share one way of drawing. A special rule for dense cities would need his yes first.

**Cause.** The width of a sidewalk was all or nothing. Where two roadways lie closer than two sidewalks, none was drawn and the ground showed. The same happened where a street gets wider and at junctions, because sidewalks were cut in steps of 5 to 9 m that did not follow the bends of the asphalt.

**Rule** (`buildWalk` in `site/v3/game/render/roads.js`), for the city and every generated road:
1. Beside each point of a street's edge, look outward for the next street. A sidewalk (gravel shoulder on a level) is as wide as there is room; where two streets share the room, each takes half, so they meet in the middle: a median. Under 0.9 m in all it is paved over.
2. Its corners are those of the asphalt itself, and where the room changes at once the place is searched to 0.2 m.
3. The ring round a junction follows the real edge of the pavement, also past the square end of a wider street. That end is drawn round, as the surface you ride on already was.
4. The kerb stands on the height of the pavement as ridden. Twin roadways at different heights are blended there, so a kerb could sink by up to half a meter.

There is no special rule for the city. Only looks changed: streets, heights and what counts as street are the same, so rides and online play are not touched.

**Measured** on the drawn meshes from above (`tests_js/game/seams.test.mjs` keeps a few of these places):

| Bare ground on or between streets | before | after |
|---|---|---|
| 36 random junctions of the city, 120 m squares | 1,642 m² | 720 m² |
| HWY 35 | 1,125 m² | 846 m² |
| Old San Marcos | 2,034 m² | 1,865 m² |
| Tuna Canyon | 1,898 m² | 1,821 m² |
| Jamison Creek, Montevina, Mount Hamilton, Metcalf | 3,506 m² | 3,446 m² |

What is left is mostly not a fault: the check also counts the outer corner between two sidewalks and the rough outer line of a shoulder. Guard rails and posts are the same on all levels but Montevina, which has 1 % more. Triangles of the streets near the camera: 5 to 8 % more in the city, 0 to 2 % on six levels, 10 % on Old San Marcos; as many meshes as before. Making the streets of a 500 m tile takes 15 to 45 % longer (about 14 instead of 11 ms on a server). Not timed on a phone.

**Open.** 9,220 bends of the city turn more than 8 degrees at one point, so they look angular; on the levels it is 24. The levels' lines go through a smoother one (`smooth_plan` in `tools/game/roadshape.py`) that the city's do not. That changes the streets one rides on, so it is a step of its own. Wide medians have no planting.
