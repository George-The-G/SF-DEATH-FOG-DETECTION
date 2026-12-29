# Far ground of a level, and plants that neither float nor pop

**Question.** George, 2026-12-28, on Tuna Canyon: bushes float in the sky and shrubs visibly pop in and out. "As a general rule I want to avoid asset pop ins as much as possible. We had a reasonable solution for SF."

**Cause, floating.** Beyond 240 to 720 m a level's ground was an even grid of 60 m, each point at the lowest height around it. That cut ridges off, while trees kept their true height: over the ground that was drawn they hung 6 to 8 m high on average and up to 45 (Tuna Canyon, Mount Hamilton, Old San Marcos, Jamison Creek).

**Cause, popping.** Bushes (`render/brush.js`) changed their detail a square of 40 m at a time at 50 and 120 m and were gone at 280 m. The undergrowth of `render/trees.js` grew out of the ground all together, 45 to 150 m away. The band in which fine ground turns into coarse jumped along by 240 m at a time.

**Method.** The same for every generated road, worked out when the level loads; no level has to be built again.
- `render/farground.js`: one mesh with small triangles where the land bends (right triangles halved again and again, as in RTIN), at most 2, 3 or 4 m off by quality, 0.4 m beside streets, and pressed under them.
- Every plant knows how far the far ground is off at its place and moves with it (`SEAT`), so it stands on whatever ground is drawn. The band now moves with the camera.
- San Francisco's idea for its trees (what is drawn follows from size on the screen, each plant has its own distance, the ones left cover for the ones gone) now also for bushes, their single cards, and undergrowth, which reaches four times as far with the shrubs lasting longest. Trees in the open of a level are drawn 1.5 times as far as before.
- On a bank, bushes and other plants with leaves down to the ground go in toward its lower side, which hung in the air. Where the laser measured the bushes beside the road, no shrubs are made up any more: they looked like green stones stuck to the cut.
- Added after the release: at cliff edges the survey is finer than the ground the game draws, so some bushes hung over it (more than 1 m: 497 of 68,957 on Tuna Canyon, 150 on Old San Marcos, 187 on Mount Hamilton; at most 8.3 m). They are set down on the game's ground when the level loads.

**Crowns without a trunk (2026-12-29).** On Mount Hamilton some crowns hung in the sky. Where the laser measured that a crown starts high, the shader lifted the leaves but left trunk and boughs where they were. Worst on the slim round kind (`column`), whose trunk is short because its leaves usually hide it. On the seven roads about 79,000 of 437,000 trees had a lump of leaves that touched no wood, mostly by a little. Now wood and leaves go up by the same line (`CROWN_AT` in `render/trees.js`), and in levels that kind has a longer trunk (San Francisco keeps its own). 106 trees at cliff edges had their foot in the air (up to 8 m, Montevina); `clear_road.mjs --seat` now puts trees on the ground that is drawn, and the seven `stand.bin` are redone with it (238 trees moved or trimmed at the roadside, 1 left out). A test looks at every tree of every level: each part must touch a part that reaches the ground.

**Measured** (Tuna Canyon / Jamison Creek, 1.2 km of the first run, phone setting, Node on a cloud machine):

| | before | now |
|---|---|---|
| triangles of trees and undergrowth, average | 551,000 / 1,420,000 | 666,000 / 1,561,000 |
| triangles of bushes all round, average | 192,000 / none | 248,000 / none |
| triangles of the far ground | 21,000 / 12,000 | 99,000 / 51,000 |
| work on plants per frame, half / 99 % of frames | 0.3 / 2.5 ms, 0.6 / 6.5 ms | 0.6 / 3.7 ms, 1.4 / 7.4 ms |

Half of the far ground is within 0.7 m of the real one, 99 % within 3.5 m (setting for phones). Building it takes 0.1 to 0.2 s there. **Not measured:** the frame rate on a real phone.

**Reaction and decision.** For beta, where George judges it. It can also be compared in the road playground. "Before" there is the old far ground only (`"far": "grid"` in a level's `meta.json`); the old way of popping is not kept.
