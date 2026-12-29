---
id: widths
name: Real street widths
where: Beta since 2026-12-27, first Potrero Hill, then the whole city
date: 2026-12-26
status: keep
how: Every 4 m a line is drawn across a street to the city's own curb lines on both sides. The middle value of a block is its width, and the street is moved to the middle between its curbs. Where a real wall stands in a street, the street goes round it or is narrower; roofs, balconies and tree crowns that only hang over it are cut back to the curb. The laser survey tells the two apart.
good: Streets are as wide as the city's plans say: 15.2 m on Vermont, De Haro or Missouri Street and 12.8 m on 18th or 20th, where all of them were 11.0 m. Poles and trees stand behind the real curb. Cars park on the road along the curb, not on the sidewalk.
bad: To keep a clear way, cars park on one side of most streets from about 12 m, on both from about 16 m, and nowhere on narrower ones, so the city has fewer parked cars. One width for each block, so curb bulges at corners are missing. The curb file is from 2016 and lacks Mission Bay's new streets, which keep the guessed width. A median in the middle of a street mapped as one line is paved over.
score: 1,599 of 1,953 km of street have their real width; 39 % of the measured ones were more than 2 m off. Streets with a wall within 3 m of the middle: 324 before, 180 now, many of them alleys.
looks: George, 2026-12-27: Potrero's wider streets feel right.
decision: George, 2026-12-27: do it for the whole city by general rules, no hand edits, with no hill run narrower than before.
---

# Real street widths

**Question.** Our widths came from the type of street and its lanes. Can one rule give every street its real width, without hand edits?

**Data.** DataSF "Curbs and Islands" (`emxt-b6yg`, public domain): 6,027 curb lines and 1,168 islands. Its own note says that it comes from working drawings and may differ from what was built; last changed in 2016.

**Method.** `tools/game/curbs.py`, used by the street builder with `--curbs` (and `--box` for a part of the city):
1. Lines across each street, every 4 m, to the first curb that runs along it on either side. Corners and driveways do not count; the middle value of the block does.
2. Median islands are a layer of their own and are ignored, unless another roadway of the map lies beyond: then the island between them is the edge, or half way where there is none.
3. The curb file lies beside the map by 1.46 m east and 0.61 m south, the same all over the city (another datum). The buildings lie 0.4 m off as well, to the north and west. Both offsets are measured, not typed in, and the curbs go where the buildings are.
4. The junctions move so that streets run midway between their curbs: middle value 0.8 m, never more than 2.5 m.
5. A piece too short to measure takes the width of the same street next to it. A street with measured curbs gives way to buildings only where they stand in it along 40 % of the block; the old rule pinched 99 of them for a bay window or a parked truck.

`spikes/pointcloud/widths.mjs` makes the playground variant from the files in git alone. Heights, bridges and junction tilts are taken from the laser city's streets as they are, and streets away from the box stay the same to the byte. Without a box it covers the whole city. Poles that would stand on a street step aside, and the trees are set down again.

**The whole city** (`node spikes/pointcloud/widths.mjs widths`, 2.5 minutes; then `variant.mjs --ship widths`). Rules only, no street is edited by hand:
1. `overroad.py` takes every building part that reaches over a street (1,512) and asks the laser points whether they saw pavement below it. Where they did on 35 % of its area or more (1,066 parts) it is a crown, a balcony or an overhang; elsewhere (446) a real wall. The answers are kept in `overroad.json` and are read again only for a new city file.
2. `trim.mjs` cuts the first kind back to the curb in the packed city file (714 cut, only at the corner where that is enough; 70 that lie mostly on the road left out; round or tapered ones cannot be cut and stay).
3. A street goes round the second kind: up to 2 m to the side, over 14 m (286 streets), and is narrower for what is left (226). On a tight bend a street is only as wide as leaves no step to its own other side (54).
4. A pole on a street looks for a place up to 12 m away: 4,458 stepped aside, 39 found none and are left out with their wires. Muni's wires follow the poles they hang on.
5. A street of a hill run is never narrower than in the laser city (25 are held at that width).

| whole city | laser city | real widths |
|---|---|---|
| Width, middle value of the measured streets | 11.0 m | 11.8 m |
| Streets with a wall within 3 m of the middle | 324 | 180 |
| Points beside the middle that are blocked | 0.08 % | 0.06 % |
| Cross-sections with a step over 0.5 m in the paving | 141 | 79 |
| Parked cars | 161,900 | 71,000 |

**Measured** first, on Potrero alone, x 11280 to 13680, z -9440 to -7040:

| | laser city | real widths |
|---|---|---|
| Width, middle value of the measured streets | 11.0 m | 13.8 m |
| Street surface | 100.5 ha | 121.0 ha |
| Street points inside a building part | 0.04 % | 0.12 % |
| Height steps over 12 cm within 25 cm | 11, up to 0.36 m | 6, up to 0.30 m |
| Trees without a place (of 13,162) | 1,064 | 1,100 |
| Parked cars | 8,349 | 7,486 |

A check that does not use the curb file: utility poles, placed by the laser survey, stand 0.6 m behind the new curbs (middle value), as they do in reality.

**Parked cars** (`site/v3/game/world/parking.js`). `roads.bin` marks a street with a measured width (flag 8). There the cars stand on the road along the curb: on both sides where 11 m stay free between them, on one side where 9.7 m stay free (11 m on a hill run; 10.3 m until the whole city was done, which left most 12.2 m streets empty) and a bus still has its lane, otherwise nowhere; the empty curb stays empty. Of 1,599 measured km, 131 have both sides, 537 one, 930 none: those are under 11.6 m or need the room for lanes. On Potrero, before that change: free width at the narrowest spot of a street, cars and all, middle value: 11.2 m before, 12.6 m now; the Potrero run 11.1 m before, 13.0 m now. A 12.8 m street has 10.4 to 10.7 m beside a car, a little less than before. Traffic drives through parked cars less often than before (346 against 910 of 169,000 looks, all while turning in or out of driveways or corners).

**On beta.** The city `widths` in `site/v3/city/cities.js`, files in `city/sets.js`. The normal page keeps the laser city. Online play on beta is in this city since 2026-12-29 (`city/made.js`), on the normal page in the old one.

**What failed on the way.** With the curbs laid on the map instead of on the buildings, poles stood 1.2 m behind the north curbs and 0.1 m behind the east ones; that is how the second offset showed.

**Open.** Not looked at on a phone. 180 streets still have a wall within 3 m of the middle, many of them alleys (Jasper Place, Osage Alley, Varennes Street), where there is no room to go round. Streets of the Golden Gate Heights runs are too narrow for parked cars beside 11 m of free way, so those runs have none. 254 streets are over 12 m wider than their lanes need (Bayshore Boulevard 28.5 m, 13th Street 27.2 m); not checked against photos.

**Links.** Study that found the error: branch `claude/project-thread-rg8jn2`, `spikes/hidden-buildings/`.
