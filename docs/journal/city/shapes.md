---
id: trial100
name: More shapes
where: Only in the playground, on two neighborhoods
date: 2026-12-23
status: open
how: The laser city, but a building already gets extra tapered shapes at a quarter of the usual error. Tried on two neighborhoods.
good: Roofs follow the laser points a little closer.
bad: Six to thirteen times as many shapes, for about half a percent more roof area within half a meter.
score: 92.5 to 93.0 % and 92.9 to 93.5 % of roof area within 0.5 m on two neighborhoods. Citywide cost not measured.
looks: 2026-12-23: has the best looks.
decision: Reopened after first being dropped; its citywide cost is being measured.
---

# More shapes

**Question.** Is it worth giving tapered solids to many more buildings (recipe loss over 100 instead of 400)?

**Method.** `city_solids.py --over 100 --to trial` on two neighborhoods.

**Measured.** Roof area within 0.5 m: 92.5 to 93.0 % and 92.9 to 93.5 %, with 6 and 13 times as many solids. Triangles, memory and loading time citywide: not measured.

**Reaction and decision.**
- At first dropped (RESEARCH.md #22): about as many bytes as error saved.
- George, 2026-12-23 8:50 PM Pacific, after trying the playground: "More shapes" has the best looks. Freeways and telephone poles still need work; wire sometimes lies on the freeway, and a lower freeway jumps up where it should go on. He suggests neighborhood rules like cellular automata where the data is noisy. He wonders whether the set of shapes is too small to describe these objects, or the data too noisy.
- Reopened: the yardstick of bytes against error did not capture how it looks. The city research thread is finding its cost over the whole city.

**Links.** RESEARCH.md #21 and #22; the city geometry playground, variant "More shapes".
