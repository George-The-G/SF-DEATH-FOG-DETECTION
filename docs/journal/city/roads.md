---
id: roads
name: Joined freeways
where: In beta's city from the next beta release
date: 2026-12-23
status: keep
how: The laser city with new freeways and wires. Every spot on a freeway tells its neighbors which heights it can live with, over all connected freeways of the city at once, until all agree. So a road runs on where an upper deck hides it from the laser. A "wire" that lies on a road is a railing and is left out. Where a street crosses on a bridge, the freeway passes below it, and the ground gives way to a freeway in a cut.
good: No freeway breaks off where it should go on. Double decks and ramps under other ramps are there on both levels.
bad: At 7 places a freeway still touches a street bridge a little. Under an upper deck the height is worked out, not measured. Edges are still uneven where ramps split, and roads look like flat ribbons.
score: Freeways drawn up onto a street bridge: 32 places on beta, 7 here (at most 2.2 m). Pushed up by coarse ground: 248 on beta, 14 here. Jumps of more than 1 m where freeways connect: 27 before, none now. 97.0 % of bridge points within 0.35 m of a deck. 364 railings no longer drawn as wires. The roads file stays at 0.05 MB.
looks: 2026-12-23, before the rule for crossings: a lot better than before, but freeways still cross through roads.
decision: 2026-12-24: George chose to prepare it for beta, with "More shapes".
---

# Joined freeways

**Question.** Why does a lower freeway break off or jump up where another crosses over it, and which rule stops that for the whole city? Why do wires lie on freeways? (George, 2026-12-23, on a picture of the 101/280 interchange.)

**Cause.** Not the set of shapes. Where roads cross, the laser sees only the upper deck: on one ramp the ground reads 16 m, then for 20 m only the deck above at 22 m, then 16 m again. Each road piece chose its height alone, inside one 500 m square, so a short piece under a deck jumped onto it. An older rule ("this may be a bridge the map does not know") made it worse by lifting whole pieces.

**Method.** `spikes/pointcloud/network.py`, for 713 freeway pieces at once:
1. Every station (5 m) holds all heights at which there are points. Neighbors, also across map nodes, pass on which heights they can live with (at most 10 % grade) until nothing changes: max-sum message passing, George's idea of local rules in a form that settles on one best answer for each chain.
2. Two roads on different layers of the map that cross, or lie closer side by side than their lanes allow, cannot share a height: the lower one gives way, and all is settled again.
3. A thin beam through the measured heights bridges the gaps and makes joined ends meet.
4. Wires: `wires.py` counts heights from the ground, so a railing on a bridge counts as high up. 36.8 km of "wire" lay within 1 m of a road deck and only about 0.3 km between 1 and 5 m above one. So a wire less than 4 m above a road is none.

**Measured** (whole city, `decks.json` and `freeways.json` before and after):

| | before | after |
|---|---|---|
| Jumps over 1 m where ends connect | 27, up to 19 m | 0 (8 pairs remain: the two decks of the Bay Bridge ending one above the other) |
| Jumps over 0.3 m | 73 | 22, without those 8 |
| 10 m pieces steeper than 10 % | 36, up to 101 % | 26, up to 13 % |
| Deck points within 0.35 m of a deck | 96 % (measured another way) | 97.0 % (every 50th point) |
| Freeways | 107.5 km | 115.8 km |
| Wires | 10,497 | 10,133 |

Hidden from the laser and bridged: 2,047 of 28,196 stations. Browser on the PC: ready in 3.2 s, at phone size 9.5 s; triangles as before. Not tried on a real phone.

**What failed on the way.** A search radius of 3.6 m missed the double deck of 280, whose lines lie 3.7 m apart on the map; the limit now follows the width of the roads. Smoothing alone let the lower deck of the Bay Bridge drift 49 m off over a kilometer without points; the solved level now counts a little there. Edges looked for from heights in half-meter steps came out jagged on tilted ramps (94.2 % of points on a deck); refining the height first gave 97.0 %.

## Crossings with streets

**Cause.** The solved heights were right: a freeway in a cut runs 5 to 9 m below the street bridge. The app then lifts a freeway wherever the game's ground stands higher, and it took the street bridge for the ground. The same happened beside cuts, where the game's ground (a point every 10 to 20 m) is too coarse for a retaining wall.

**Rules.**
1. A freeway passes below a street that lies over 2 m higher (`lay` in `site/v3/city/laser_roads.js`). A mark in the freeway file switches this on, so beta's own file is drawn as before.
2. The ground gives way to a freeway in a cut, as it does to streets, but no point goes deeper than the freeway beside it. Under more than 12 m of ground it is a tunnel: the hill stays and the freeway is not drawn (`dig` in `ground.py`).
3. A street under a freeway bridge is lowered until 5 m are free, as far as the street builder's grade limit allows.
4. The laser does not see the ground below a freeway, and the ground model carries the freeway's bank across the gap: Blanken Avenue climbed from 9 to 17 m and down again. So a street runs on straight from one side of the freeway to the other (`t_fn` in `ground.py`). Rules 3 and 4 change 50 streets.
5. Where the deck of a ramp lies less than 1 m above a street, the street is the road: the deck dips just below it, easing down at 8 %, and has no edge wall there (`meet` in `to_game.mjs`). Found by the review of PR 173: on 18th Street a skater rode beside a slab with lane marks.

**Measured** in the whole city with `node spikes/pointcloud/crossings.mjs [variant]`, which counts what the app draws:

| Places | laser city on beta | joined freeways |
|---|---|---|
| Freeway drawn over 1 m up onto a street bridge | 32, up to 16.4 m | 7, up to 2.2 m |
| Freeway pushed up over 1 m by the ground | 248, up to 10.6 m | 14, up to 2.9 m |
| Street with 1 to 4.3 m of room under a freeway bridge | 8, least 1.2 m | 3, least 1.8 m (6 with rules 1 to 3 only) |
| Freeway bridge lying 5 cm to 1 m on top of a street | 5, up to 0.5 m | 1, 0.1 m (5, up to 0.6 m, with rules 1 to 3 only) |

Browser on the PC: ready in 3.4 s, at phone size 10.9 s (9.5 s before the new ground, in another run; such runs differ by over a second). Not tried on a real phone.

**What failed.** Pressing the ground under freeways with the streets' own tool dug pits up to 39 m deep beside retaining walls. Lowering a street's measured heights once was smoothed away again by the street builder; it now asks again until the street lies low enough. That alone still left Blanken Avenue at 3.4 m, because it fought the false hill instead of removing it.

**Price.** The ground is another one than on beta, so this city could not stand beside the laser city of that time with a line between them. Since the laser city took over this ground, it can.

**Reaction and decision.**
- George, 2026-12-23 9:50 PM Pacific, on the version before the rules for crossings: "Joined freeways is looking a lot better than before. There are still instances of freeways crossing through roads even with the new algorithm."
- George, 2026-12-24, 12:30 AM Pacific, on a card in the project chat: "Merge, prepare More shapes". "More shapes" stands on these freeways, so they are prepared together as beta's city; its release to beta is a decision of its own.

**Links.** `spikes/pointcloud/network.py`, `freeways.py`, `decks.py`, `to_game.py` (`railings`), `ground.py`, `crossings.mjs`.
