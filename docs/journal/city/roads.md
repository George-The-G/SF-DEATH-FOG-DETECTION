---
id: roads
name: Joined freeways
where: Only in the playground
date: 2026-12-23
status: waiting
how: The laser city with new freeways and wires. Every spot on a freeway tells its neighbors which heights it can live with, over all connected freeways of the city at once, until all agree. So a road runs on where an upper deck hides it from the laser. A "wire" that lies on a road is a railing and is left out.
good: No freeway breaks off where it should go on. Double decks and ramps under other ramps are there on both levels.
bad: Under an upper deck the height is worked out, not measured. Edges are still uneven where ramps split, and roads look like flat ribbons.
score: Jumps of more than 1 m where freeways connect: 27 before, none now. 97.0 % of bridge points within 0.35 m of a deck. 364 railings no longer drawn as wires. The roads file stays at 0.05 MB.
looks: None recorded.
decision: Waiting for George.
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

**Reaction and decision.** Waiting for George.

**Links.** `spikes/pointcloud/network.py`, `freeways.py`, `decks.py`, `to_game.py` (`railings`).
