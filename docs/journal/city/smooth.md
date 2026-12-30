---
id: smooth
name: Round bends
where: Playground only, the whole city
date: 2026-12-29
status: open
how: The city with real street widths, and every bend of a street made as wide as it can be without moving more than 0.4 m from its corner, in fine steps. Before, a slight bend was a corner in the street. One general rule, no street is edited by hand.
good: Slight bends, as on Pacheco and Ortega Street, are curves and no longer corners. Curbs lie as near to the real ones as before, and hill runs keep their length, drop and width.
bad: Sharp bends look the same as before. On the hill runs it is a small change to see. Streets have 6 % more points and 1 to 5 % more triangles.
score: Corners over 8 degrees along the streets: 9,220 before, 544 now. Real curb within 1 m at bends: 67 % both. No more drawing steps. Not timed on a phone.
looks: George has not seen it yet.
decision: Playground first; nothing goes to beta before George has judged it.
---

# Round bends in the city

**Question.** The mountain roads have smooth bends, the city's streets have corners. Can the city take the same step, and does everything beside the streets still fit?

**Tried first: the mountain roads' own step** (`smooth_plan_spline`). It is not right for a city. Mountain roads are drawn from a rough line of the map, which it evens out; the city's streets already lie midway between their real curbs, and it pulls their bends off them:

| whole city | today | mountain roads' step | round bends |
|---|---|---|---|
| Real curb within 1 m of ours, at bends | 67 % | 46 % | 67 % |
| The same everywhere | 84 % | 81 % | 84 % |
| Corners along the streets over 8 degrees, over 12 | 9,220, 1,442 | 346, 99 | 544, 68 |
| Streets with a wall within 3 m of the middle (test limit 194) | 180 | 233 | 187 |
| Parts of buildings one can pass through | 166 | 205 | 167 |

"Today" built again from the same files gives the same 166 parts, so the rise comes from the step itself. Its setting for measured roads (`true_line`) keeps the curbs better (66 %) but leaves corners.

**Method.** `node spikes/pointcloud/widths.mjs smooth --smooth`, six minutes. In `tools/game/roadshape.py`:
1. `round_bends(..., off=0.4)`: an arc of radius R cuts its corner by R (1 / cos(half the angle) - 1). The slighter the bend, the wider the arc that stays within 0.4 m. Sharp corners keep the radius they had, half the width and 3.5 m.
2. Steps of 3 degrees, not 9, and they stay in the file (`thin(max_deg)`). Points closer than 0.4 m are left out (`apart`): rounded to centimeters, such short pieces point anywhere, and the first try had 244 false corners from them.

Without `--smooth` nothing changes, and the levels never use it.

**Does everything still fit?** Compared with "Real street widths", street by street:

| | |
|---|---|
| Middle line of the streets | moved 0.04 m or less for 90 % of it, 0.19 m for 99 %, 1.02 m at most |
| Widths | the same on all 19,267 streets |
| Six hill runs | same streets, drop, climbs and steepest slope; lengths within 1 m; no wall in the way; none narrower, gates and starts free |
| Parked cars | 70,900 before, 70,694 now; 1 and 2 of them stand wrongly on a road |
| Poles | set again by the same rule: 0.48 m behind the curb, 39 left out, both as before |
| Traffic, pedestrians, clips, parked cars | their tests pass on these streets (traffic 11, walkers 9, filming 12, widths 7 of 8; the eighth pairs streets by length and finds one wrong partner) |
| Saved rides | recorded on these streets they play back exactly, on a hill and in the open city |
| Street weather | the same weather column at both ends for 19,110 of 19,173 streets, a neighbor one for the rest |
| Drawing | same number of meshes; street triangles near the heavy spots of 14th Ave (1.6 and 2.2 km) and 12th Ave (2.0 km) up 5, 4 and 4 % |

One crowd test (a parade shows up) fails on both this city and "Real street widths", since it was written for the old streets.

**For playing online.** Nothing changes today: the server knows only the old city, and the laser cities are ridden alone (`data.solo`). To ride online on these streets, the server needs the same street, ground and building files as the phone, all at once, as for "Real street widths". A phone with other streets is refused, because the streets' number (`worldId`) is part of the session.

**Saved rides.** That number changes with the street file, so a ride saved on today's streets is refused in the playback check, and a filmed clip is set down on the new ground. This happens at every new street file.
