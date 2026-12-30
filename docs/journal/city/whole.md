---
id: whole
name: Whole city on closer laser points
where: Beta after the review of PR 353, the whole city; the normal page keeps `widths`; roof and ground colors and bushes only in Golden Gate Heights
date: 2026-12-29
status: open
how: What George liked on the hills of 14th Avenue, for all of San Francisco. Every street takes its height from the laser survey every 1.5 m instead of every 10 m, and the ground beside every street and under every stairway follows the survey too, down to 1.25 m where it needs to. Speed humps are left out of the heights, because they get a shape of their own.
good: Steep blocks are as steep as in reality and flat crossings are flat. The rock faces on Twin Peaks Boulevard and O'Shaughnessy Boulevard stand where they stand on street photos. Stairs and sidewalks no longer end over a hole. Sidewalks are as wide as the city's own list says (`walks`).
bad: 5 MB more to load than the city of today, and 10 to 13 % more triangles in a picture. Behind the houses the ground is only roughly right. A few junctions beside tunnels are still 1 to 2 m off. Banks are plain gray outside Golden Gate Heights.
score: Streets 1 cm off the survey (middle value; 7 cm before), 95 % within 8 cm (38 before). Ground 9 to 18 m from the middle of a street 19 cm off (42 before), 95 % within 0.73 m (2.92 before). It stands above a street at none of 1,975,116 places. Not timed on a phone.
looks: George on the hills of Golden Gate Heights, 2026-12-29, "Looks good, proceed". The whole city he has seen on three before and after pictures.
decision: George, 2026-12-29: "Yes, beta after the review". The normal page needs a yes of its own.
---

# Whole city on closer laser points

**Question.** `heights` and `ground` cover 1.3 by 1.9 km. Can all 1,953 km of streets get the same, in a file that a phone can load?

**Survey.** `city_points.py` reads the survey down to depth 8 (1.9 billion points, 11 minutes) and keeps the ground beside streets in cells of half a meter. Against the full survey that is 1 cm off (middle), 4 cm (95 %). South of the city's border there is no survey; the ground of today counts there and only gives way to the streets.

**Streets** (`widths.mjs --heights <folder>`), 607,156 places:

| | Today | Here |
|---|---|---|
| Height off, middle / 95 % / 99 % | 0.07 / 0.38 / 0.79 m | 0.01 / 0.08 / 0.19 m |
| Places over 1 m off | 3,099 | 187 |
| Change of slope where the survey has a sharp one (10.7 points) | 9.4 | 11.4 |

What is left over 1 m: junctions beside tunnels (Broadway, Stockton), a point of Market Street at 12019,-10513, Palo Alto Avenue. A rule that kept today's height at junctions with a bridge made 16 kinks instead of 5 and was taken out.

**Steps at the ends of streets.** The first build put a junction without a measured curb back to today's height, so 41 streets jumped by over 25 points of slope within half a meter (Crown Court on Twin Peaks: 3.5 m down in 4 m). The review found it. Now every junction of a street follows the survey, only those of bridges and tunnels do not: 7 such streets, as many as today. Over 12 points it is 198 streets, 80 today; of these the survey has a break at least half as sharp at 84, against 6 of today's 80. New sharp ones without one in the survey: Bosworth Street 9911,-4863 and Taylor Street 11529,-11953.

**Ground** (`city_near.py`), against the survey, 154,709 places:

| From the middle of a street | Today | Here |
|---|---|---|
| 9 to 18 m, middle / 95 % / over 1 m | 0.42 m / 2.92 m / 21 % | 0.19 m / 0.73 m / 2.8 % |
| 18 to 30 m, middle / 95 % / over 1 m | 0.52 m / 3.69 m / 31 % | 0.35 m / 1.93 m / 16.7 % |

The drop behind a sidewalk is within 0.72 m in 95 % of places, 1.46 before. At 75 of 1,090,695 places on a sidewalk (31 by over 0.3 m) the ground is higher than the check expects; those I looked at are the wall up to a higher roadway, or a place that the check takes for a lower street.

**Size.** The first file had 28.8 million triangles in 8 MB. Three rules bring it to 16.1 million and 4.9 MB, and a height in one byte instead of two to 4.0 MB:
- Beyond 18 m from the middle of a street, behind the fronts, the ground may be 1.5 m off instead of 0.5.
- Under the pavement nobody sees it, so it lies lower there and its shape does not count.
- Up to five of the 81 points of a 10 m square may be further off, up to three times: a light well, a garage ramp, a car.

What counts as off is only what the survey saw: under a house nobody sees the ground. An error of 0.75 m instead of 0.5 would save another 1.2 MB.

**Drawn in one picture**, today against here, the same time and no fog; the crowd differs a little:

| Place | Triangles | Drawing steps |
|---|---|---|
| O'Shaughnessy Boulevard, Glen Park | 1.96 to 2.20 million | 495 to 495 |
| Burnett Avenue, Twin Peaks | 2.43 to 2.74 million | 529 to 589 |
| Moffitt Street, Glen Park | 2.47 to 2.72 million | 614 to 733 |
| 14th Avenue | 2.06 to 2.27 million | 480 to 515 |

The ground adds triangles but no drawing steps. On Moffitt Street I counted by layer: the extra steps are the bushes of Golden Gate Heights, over 2 km away and a handful in each square (`game/render/brush.js`). Reading the ground file takes 0.4 s in a container and keeps 53 MB in memory. The online server may lay only the squares it is asked for (`lazy`, 16 by 16 cells, 48 kept): 12 MB, the same heights to the last digit at 120,000 places.

**Against photos.** Mapillary photos of Twin Peaks Boulevard (8582,-7490) and O'Shaughnessy Boulevard (8960,-5579) show the steep bank right behind the road that now stands there.

**A file that does not load.** The city opens without the roof colors, the ground's picture or the bushes. Without the finer ground it stands on the plain one, and the world is named `-land-plain`, because one rides on other ground there, and online play in it is off.

**Online.** Phone, game server and run checker make the same city (`site/v3/city/made.js`, `tests_js/game/online_city.test.mjs`). The versions of the finer ground and of its corrections are in the world's name (`-land.<near>.<patch>`), so nobody meets a player who stands on other ground. The game server only names that ground, because cars, buses and city skaters stay on the streets. The run checker lays it square by square near the rider, which keeps 12 MB instead of 53, and gets the same heights to the last digit.

**Riding.** Two computer riders on the six hill runs: 11 of 12 finish. The drifter gets stuck in a yard at 6705,-8088 near the end of `ggh-orange`; in the city of today another rider gets stuck at the same spot, so the trap is older. Trees: 174 of 294,827 stand over 0.4 m too high.

**Build**, on top of each other:
1. `city_points.py <cells> --humps humps.json --depth 8 --over widths`
2. `widths.mjs hills --heights <cells>`, 4 minutes; `hills` is only a step and has no page
3. `city_near.py <near file> --over hills --points <cells> --stairs stairs-survey.json --error 0.5 --step 0.1`, 4 minutes; `hills` needs the line WALKS of `whole`, or the ground is fitted to sidewalks of 3 m
4. `photo.py whole --over hills --near <near file> --box=6080,-8240,7360,-6320 --cache <folder>`, 1.5 minutes
5. `variant.mjs --ship whole` puts its files in git
