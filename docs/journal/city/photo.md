---
id: photo
name: Level generator's steps
where: Playground only, one part of the city: Golden Gate Heights, 1.3 by 1.9 km
date: 2026-12-29
status: testing
how: The city with real street widths, and on top of it what the generator of our mountain roads has learned. Every roof has the color of the aerial photo, yards and parks have the photo's ground, the cliffs around the parks follow the laser survey, and bushes stand where the survey has them, if they can be seen from a street.
good: Pale roofs beside dark ones, green yards and sandy slopes as in reality, instead of made-up tones. The steep edges of Grandview Park, Hawk Hill and Laguna Honda are where they really are; the city's 10 m ground was off by over 4 m there. Roofs and ground color add no triangles.
bad: The photo shows only 14 % of the area as open ground; under trees and in the shade the color is guessed from around it. Bushes add triangles. A flat photo laid over a steep bank is smeared.
score: 5,282 of the buildings have a measured roof color. 0.7 MB more to load for this part.
looks: George has not seen it yet.
decision: George, 2026-12-29: in a playground first, San Francisco before and after, because of what it may cost in speed.
---

# The level generator's steps in the city

**Question.** Which steps of the generator for mountain roads (`tools/tracks/`) make San Francisco more realistic, and what do they cost?

**Measured first**, over the whole test part, against the survey `CA_SanFrancisco_1_B23` (211 million points) and the aerial photo (NAIP, 0.6 m):

| | |
|---|---|
| Share of the area | roofs 31 %, streets 18 %, sidewalks 9 %, open ground 43 % |
| Height of the city's ground against the survey, middle value | street 0.19 m, sidewalk 0.22 m, open ground 0.33 m |
| Open ground that is over 1 m off, over 3 m off | 14 %, 2 %: nearly all of it on the edges of the parks and on steep banks |
| Open ground under trees | 40 %; low plants (0.4 to 4 m) stand on 38 % of the rest |

So true ground is worth it only at cliffs, and color is worth it everywhere.

| Generator step | In the city today | Verdict |
|---|---|---|
| Color from the aerial photo, on roofs | made-up tones | in: seen from the air and down every steep street; 3 bytes a building, no triangles |
| The same on the ground | one grey-green for yards and parks | in: one picture |
| True ground beside the road | 10 m grid | in, only where that grid is wrong |
| Bushes from the survey | none | in, only those a street can see |
| Trees, poles, wires, curbs, street widths | measured already | nothing to pass on |
| Better building shapes (`tools/tracks/shapes.py`) | older version with a known fault in `solids.py` | later: needs the whole survey again, on George's PC |
| Low walls | none | later |
| Lane paint, reflector posts, turnouts | traffic lanes only | little or no use here |

**Method.** `python3 spikes/pointcloud/photo.py photo --over widths --box 6080,-8240,7360,-6320 --cache <folder>`, about one minute once the survey is there. No street or house is edited by hand, and any other box works.
1. The photo is moved onto the survey: here it lay 2.0 m west and 0.5 m north. Its balance and the filling of gaps come from `near_color.py`.
2. A roof's color is the middle value of the photo's pixels on it, without trees that hang over it.
3. Ground color comes from pixels that show open ground; streets, roofs and tree crowns are filled in from around them.
4. The ground of `near.py`: a 10 m cell is divided only where it is over 0.6 m wrong, and never closer to a street than the sidewalk.
5. Bushes of `brush.py`: only what is plant in the photo's infrared band, not on a sidewalk, and only when a straight line from a street over the houses reaches it.

The variant holds only what is new and names the files of the city it lies on; `site/v3/city/real.js` reads it. The app's own city names none of these files, so nothing of it is loaded there.
