---
id: humps
name: Speed humps on the streets
where: Beta, the whole city
date: 2026-12-29
status: open
how: The city lists which blocks have speed humps, cushions and raised crossings, but not where on the block. The laser survey shows them as bumps a hand high, so a program finds each one there. Blocks where they were built after the survey get theirs evenly spread. You ride the same shape that is drawn, with the white arrowheads San Francisco paints on them.
good: 1,566 humps on 1,028 blocks, two thirds of them in their measured place. They look like the street photos. His knees take them up. Nobody falls from rolling straight over one, from walking speed to 49 mph, and it costs hardly any speed. A cushion has gaps that a board fits through.
bad: 511 humps are newer than the survey, so their place on the block is a guess. The yellow warning signs are missing, and so are raised crossings inside a junction. The finer street heights already hold a faint, smeared copy of some humps, until those heights are built again without them.
score: Of 703 blocks from before the survey, 584 show exactly as many as the city lists. About 200 to 320 triangles each, 540 at most, no extra drawing steps. Not timed on a phone yet.
looks: George has not seen it yet.
decision: George, 2026-12-29: yes to the missing San Francisco details, speed humps among them, without getting in the way of the other work there.
---

# Speed humps on the streets

**Question.** San Francisco has more than a thousand blocks with speed humps and the game had none. Can they be placed by rule from open data, and ridden?

**Data.** SFMTA traffic calming list (data.sf.gov `abhw-ffzx`, public domain): block, kind, count, date, not the spot. USGS laser survey CA_SanFrancisco_1_B23 (public domain), flown up to March 2023.

**Method.** `tools/game/humps.py` writes one file (12 kB) kept by place, never by street number.
1. Along each listed block it takes the laser points of the roadway, removes the street's own profile and each row's offset, and looks for bumps of the right length and height across the lanes.
2. Built before the survey: exactly the humps the survey shows, none if it shows none. Built later: the listed number, spread along the block where such humps usually lie.
3. `site/v3/game/world/humps.js` puts each on the nearest street within 8 m, leaves out junctions, bridges, tunnels and duplicates, and adds the shape to `world.surface`, so skaters, cars and the drawing agree. 1,517 of 1,566 are laid on the present streets.
4. `site/v3/game/render/humps.js` draws asphalt and arrowheads into the mesh of the sidewalks.

**Shape, measured.** Hump: 8.1 cm high, 3.7 m long (middle values), a parabola with soft ends. Cushion: the same in pieces every 2.4 m with half a metre between. Raised crossing: about 7.5 cm, flat on top, 1.8 m ramps.

**Checks.**
- A control: of 310 blocks whose humps were built later, only 15 showed anything like one in the survey.
- 1.3 m from our street's middle (middle value), the known shift between the map and the real curbs.
- Riding, both skaters, flat to 18 %, 3 to 22 m/s, straight, tucked, carving and sliding: no fall. Rolling costs at most 0.1 m/s, carving 0.3. The older skater leaves the ground for a moment at 22 m/s. A slide across a raised crossing can end earlier, up to 4.3 m/s faster than without it.
- Beside street photos: `python tools/game/photos.py 9661,-8901,9295,-12488 --city walks --n 1 --within 20`.

**His knees.** The realistic skater's body used to stay stiff over a hump: the push reached his legs but not his knees. Now `world.surface` says how much of a slope lies on top of the street (`bump`, `skater/street.js`), and his body goes on as it went while the board rises. His knees bend on the way up and stretch on the way down, 4 to 5 cm in all at 9 mph, 8 at 27 mph and faster. The slope is read at both axles, where the wheels were when the height was read; read under the middle of the board, it left a jerk of up to twice his weight. A kerb's knock now reaches them too. Rides on plain streets are the same to the last digit (114 rides compared).

**What failed.** Middle values per row of laser points missed about half of the humps, because gaps behind parked cars look like steps; fitting the profile and the row offsets in turns found them. Paint lying a few millimetres above the asphalt was cut up at flat viewing angles, for two reasons in the street material's depth offset: it grows with the slope of each triangle, and it is far too big for large triangles near the camera. Drawing the paint further ahead hid the wheels. Now the paint is cut along the asphalt's corners and lies in the same planes, and no asphalt triangle is wider than 2.5 m.

**Left as it is.** Across the side of a cushion a wheel can sink 3 cm into the drawing, 6 cm standing still, because the board tilts with the slope under its middle.

**Online play.** Humps are one line in `PARTS` of `site/v3/city/made.js`. Whoever checks a run lays them, the server of a session only names them, because cars and buses go the same way with or without them. The version of the file is part of the city's name, so players with and without humps never meet.
