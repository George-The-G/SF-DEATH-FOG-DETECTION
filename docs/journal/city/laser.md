---
id: laser
name: Laser city
where: On the live site and beta since 2026-12-25, with "More shapes" and "Joined freeways"
date: 2026-12-23
status: keep
how: A program fits every building to laser points measured from an airplane: it cuts the outline into boxes with fitted roofs, and adds tapered and rounded shapes where boxes miss. Streets, bridges, freeways, trees and wires come from the same points.
good: Real heights, setbacks and roof shapes for the whole city, and nothing made by hand.
bad: Windows and paint are invented. Some flat roofs have small bumps, and City Hall has a pointed roof for a dome.
score: 92.5 % of roof area within 0.5 m citywide; buildings file 3.44 MB, all files 7.4 MB. Ready to skate in 10.5 s at phone size. George's iPhone, 2026-12-24: 59 to 60 frames a second, 56 to 57 from above in overcast, fog and night.
looks: 2026-12-23, before "Joined freeways": freeways and telephone poles still need work.
decision: 2026-12-25, George: "let's push beta to live", world geometry is "in a much better spot". Online play stays in the old city until its server has this one.
---

# Laser city

Beta's city is one set of files. Since 2026-12-24 that set is [more shapes](shapes.md) on the ground and freeways of [joined freeways](roads.md) (`variant.mjs --adopt shapes`); beta shows it after its next release.

**Before and after that change** (browser on the PC at phone size, processor slowed four times, five visits each in turn; middle value, lowest to highest):

| | before | after |
|---|---|---|
| Roof area within 0.5 m | 92.1 % | 92.5 % |
| All files of the city | 6.9 MB | 7.4 MB |
| Map ready | 5.5 s (4.2 to 5.5) | 5.5 s (4.3 to 5.7) |
| Ready to skate | 10.5 s (8.2 to 10.6) | 10.5 s (8.5 to 10.8) |
| Most memory while loading, page | 515 MB (492 to 518) | 505 MB (466 to 519) |
| Most memory while loading, graphics | 399 MB (395 to 411) | 404 MB (399 to 410) |
| Triangles, three places on the street | not measured in the same run | 772,000 / 856,000 / 665,000 |

The game's own tests for runs, bus shifts, cars, traffic and skating with others were also run on both cities instead of on the ground of the normal page: 147 of 147 pass on each. In a browser on the new city a hill run, a race, both bus modes and the film car start and ride. Not tried on a real phone.

**Links.** PR 149, 155, 164. Experiments 1 to 21 in [`../../../spikes/pointcloud/RESEARCH.md`](../../../spikes/pointcloud/RESEARCH.md).
