---
id: heights
name: Street heights from closer laser points
where: Playground only, one part of the city: Golden Gate Heights, 1.3 by 1.9 km
date: 2026-12-29
status: open
how: The city with real street widths, and streets that take their height straight from the laser survey every 1.5 m, eased over 3 m. Before, they took it from a ground grid with one point every 10 m, eased over 9 m. Junctions may tilt as much as they do in reality, up to 18 %. Along the edge of the area it fades into the streets of today.
good: Flat turns steep as suddenly as in reality, crests and blocks have their true shape, and two roadways side by side have their true difference in height with a wall between them. 14th Avenue loses a steep stretch that was never there.
bad: Only this part of the city so far; the rest needs a pass over the laser survey for every street. The ground beside the streets is still the 10 m grid.
score: Streets lie 1 cm off the survey (middle value), 10 cm before; 95 % within 11 cm, 75 cm before. Where flat turns steep, the slope changes by 9.4 points, 5.7 before, 9.7 in reality. No bigger street file.
looks: George has not seen it yet.
decision: George, 2026-12-29, asked whether closer laser points can bring out San Francisco's sudden changes from flat to steep. Playground first.
---

# Street heights from closer laser points

**Question.** George, 2026-12-29: can the city's streets use the laser data as the open roads do, at closer intervals, for its rapid changes from flat to steep?

**Cause.** The open roads fit a plane to the laser points every 2 m (`tools/tracks/pavement.py`). The city's streets read a grid of 10 m (`spikes/pointcloud/ground.py`) and ease it over 9 m.

**Closer points alone are not enough.** Real streets of the area, sampled and eased in different ways; "steep change" is where the slope changes by over 8 points within 16 m (1.4 % of the streets, 9.8 points in the middle):

| laser point every | eased over | slope change kept | slope off, 95 % of places |
|---|---|---|---|
| 10 m | 9 m (today's way) | 4.6 points | 2.4 points |
| 2 m | 9 m | 5.1 | 2.1 |
| 10 m | 4 m | 6.8 | 1.3 |
| 2 m | 4 m | 7.8 | 0.9 |
| 2 m | 3 m | 8.6 | 0.7 |

So both change. Easing over 2 m keeps more, but also starts to copy small unevenness.

**Method.** `street_heights.py` makes the middle height of the ground points within 1.25 m, every half meter, from the points `photo.py` has downloaded (about 250 points a place). `widths.mjs heights --heights <file>` builds the streets on it. A height over 5 m from today's belongs to another level and is not used.

**Result**, 294 streets, 35 km, against the same survey (so it shows that the streets follow the survey, not that the survey is right):

| | before | now |
|---|---|---|
| Height off, middle / 95 % / 99 % | 0.10 / 0.75 / 1.19 m | 0.01 / 0.11 / 0.29 m |
| Slope off, middle / 95 % | 0.7 / 3.9 points | 0.2 / 2.1 points |
| Slope change where flat turns steep (9.7 in reality) | 5.7 points | 9.4 points |
| Steepest 6 m of the 14th Ave run (17.1 % in reality) | 24.8 % | 19.1 % |

**Checked.** Runs keep their streets, length, drop and width; nothing stands in the way. Two computer riders finish all six hills with about the same falls as before (6 and 6 in total). The tests for traffic, walkers, parked cars, widths and ride playback pass on it. The street weather is unchanged. No ground stands above the pavement.

**A wall between two levels.** On 15th Avenue two roadways lie 4 m apart in height; the old grid made it 2 m. The upper one's edge then hung in the air, because the skirt under a sidewalk was always 2.2 m deep in the city. It now goes down to the ground, by the rule the levels already had (`hem` in `game/render/roads.js`), so one special case is gone.

**What it changes.** The streets' number (`worldId`) changes as with every new street file: exact replays of older rides are refused. The online server has the old city only and is not touched.
