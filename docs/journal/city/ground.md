---
id: ground
name: Finer ground beside the streets
where: Playground only, one part of the city: Golden Gate Heights, 1.3 by 1.9 km
date: 2026-12-29
status: open
how: The street heights from closer laser points, the roof and ground colors, and ground beside the streets that follows the laser survey as well. Before, it was a grid with one point every 10 m. Now every square that is more than half a meter off is divided, down to 1.25 m where needed, by the same step as on our mountain roads.
good: Banks, terraces and the wall between the two roadways of 15th Avenue stand where they really are, right behind the sidewalk. Sidewalks no longer end over a hole. Trees on a sidewalk stay on it.
bad: More triangles. Only this part of the city so far. Where a house stands on a terrace, the ground is hidden behind the house's front.
score: 4 to 10 m from a street the ground is 10 cm off the survey (middle value), 44 cm before; over 1 m off in 3 % of places, 20 % before. At three places 1 to 6 % more triangles in a picture than with the colors alone and the same number of drawing steps, give or take 1 %. 0.13 MB more to load. Not timed on a phone.
looks: George has not seen it yet.
decision: Part of George's request of 2026-12-29 for a more realistic San Francisco. Playground first.
---

# Finer ground beside the streets

**Question.** The streets of `heights` follow the survey to a centimeter. The ground beside them, on which stairs, trees and houses stand, was still the 10 m grid. How fine must it be?

**Measured** at 73,146 places, 4 to 10 m from a street, against the survey that the ground is made from:

| Squares divided when off by | Height off, middle | 95 % | Over 1 m off | Triangles | File |
|---|---|---|---|---|---|
| never (10 m grid) | 0.44 m | 2.9 m | 20 % | | |
| 1 m (`photo`) | 0.22 m | 0.74 m | 1.9 % | 307,000 | 118 KB |
| **0.5 m (this one)** | **0.08 m** | **0.42 m** | **1.8 %** | **702,000** | **250 KB** |
| 0.3 m | 0.04 m | 0.33 m | 1.8 % | 1,082,000 | 364 KB |

Half a meter is the choice: 0.3 m costs half as many triangles again for 4 cm. The triangles are those of the whole area; one picture shows a part of them.

**The drop behind a sidewalk**, 19,266 places: 95 % within 0.61 m, 2.66 m with `heights` alone, 1.88 m in the city of today. No ground stands above a street or a sidewalk (115,046 and 66,696 places, up to 0.15 m from the sidewalk's back edge).

**Teeth along the sidewalk.** The first build did stand above the back edge at 253 of those places, by up to 1 m, and `photo` at 151; my first check looked only at the sidewalk's middle. The ground may now rise from 1.2 m behind the sidewalk instead of 0.7 m (`BESIDE` in `photo.py`), because it runs straight between points up to 1.8 m apart. Both were built again and stand above it nowhere. The price: 4 to 10 m from a street `ground` went from 0.08 to 0.10 m (95 %: 0.42 to 0.51 m), `photo` from 0.22 to 0.20 m (95 %: 0.74 to 0.78 m). The table above and the counts below are from the first build.

**Drawn in one picture**, `photo` against `ground`, crowd and all; the pictures are not of exactly the same crowd:

| Place | Triangles | Drawing steps |
|---|---|---|
| Noriega Street | 2.97 to 3.14 million | 687 to 692 |
| First heavy spot of 14th Avenue | 3.04 to 3.18 million | 755 to 750 |
| Second, further down | 2.22 to 2.25 million | 480 to 480 |

The count along whole runs (`tools/play/ride_bench.mjs`) did not finish in the container, so there is none.

**A tree in the air.** On Noriega Street a tree floated 4.7 m over the sidewalk, on `photo` too. It stands on the sidewalk; when the bank beside it rose, it was lifted along. Rule now (`seatTrees` in `site/v3/city/real.js`): a tree on a sidewalk stays there, unless the ground is above it. Of 6,870 trees in the area one is still over 0.4 m too high.

**Build.** `photo.py ground --over heights --error 0.5 --box=6080,-8240,7360,-6320 --cache <folder>`, one minute after `heights`.
