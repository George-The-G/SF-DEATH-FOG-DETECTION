---
id: shapes
name: More shapes
where: In beta's city from the next beta release
date: 2026-12-23
status: keep
how: The laser city, but a building already gets extra tapered shapes at a quarter of the usual error. It stands on the streets and freeways of "Joined freeways".
good: Roofs follow the laser points a little closer.
bad: About a fifth more triangles, for half a percent more roof area within half a meter.
score: 92.5 % of roof area within 0.5 m citywide (laser city 92.1 %). Buildings file 3.44 MB instead of 2.96. As fast to load as before. Not tried on a real phone.
looks: 2026-12-23, on two neighborhoods: has the best looks.
decision: 2026-12-24: George chose to prepare it for beta.
---

# More shapes

**Question.** Is it worth giving tapered solids to many more buildings (recipe loss over 100 instead of 400)?

**Method.** `city_solids.py --over 100 --to trial` on two neighborhoods.

**Measured.** Roof area within 0.5 m: 92.5 to 93.0 % and 92.9 to 93.5 %, with 6 and 13 times as many solids.

Whole city (`beta.py shapes --ground-of roads`; 61,844 buildings tried, 46,942 changed, 123,810 solids; fitting took about 42 minutes on the PC), against joined freeways, which has the same ground, freeways and trees:

| | joined freeways | more shapes |
|---|---|---|
| Roof area within 0.5 m | 92.1 % | 92.5 % |
| Error the fit minimizes | 22.98 M | 21.13 M (8 % less) |
| Buildings file | 2.96 MB | 3.44 MB |
| Triangles, three views on the street, PC | 998,000 / 1,040,000 / 823,000 | 1,177,000 / 1,233,000 / 894,000 |
| Triangles, same views, phone size | 640,000 / 701,000 / 603,000 | 776,000 / 856,000 / 663,000 |
| Memory, phone size | 294 to 369 MB | 324 to 344 MB |
| Ready to skate, PC / phone size | 3.4 / 10.8 s | 3.5 / 11.1 s |

One run each, in a browser on the PC; not tried on a real phone. Five runs in turn against beta's city are in [laser city](laser.md): no difference in loading time or memory beyond the spread.

**Reaction and decision.**
- At first dropped (RESEARCH.md #22): about as many bytes as error saved.
- George, 2026-12-23 8:50 PM Pacific, after trying the playground: "More shapes" has the best looks. Freeways and telephone poles still need work; wire sometimes lies on the freeway, and a lower freeway jumps up where it should go on. He suggests neighborhood rules like cellular automata where the data is noisy. He wonders whether the set of shapes is too small to describe these objects, or the data too noisy.
- Reopened: the yardstick of bytes against error did not capture how it looks. 
- Does the reason for dropping it still hold? On bytes alone it is still close: 0.48 MB more for 8 % less error. But the cost citywide is small, and it looks better to George.
- George, 2026-12-24, 12:30 AM Pacific, on a card in the project chat: "Merge, prepare More shapes". So it is prepared as beta's city; its release to beta is a decision of its own.

**Links.** RESEARCH.md #21 and #22; the city geometry playground, variant "More shapes".
