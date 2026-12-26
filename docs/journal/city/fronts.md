---
id: fronts
name: Building fronts
where: Only in the playground
status: waiting
how: The laser city, with a front for every building. The city's own records (year built, use, wall material) pick one of 22 styles by rule, and the wall shader draws that style, fitted to the width and height of the wall. No pictures are loaded.
good: Glass towers, brick apartments, Victorians, garages and shops can be told apart; the front faces the street; 125 KB for the whole city.
bad: The styles are typical of the year and use, not copies of the real front. Bays are painted on, not built.
score: 125 KB, no extra triangles. Without a graphics card, drawing the buildings of one downtown view took 245 ms instead of 173. Not tried on a real phone.
looks: 2026-12-25: looks better, but slower on his side, from 35 to about 30 frames a second.
decision: 2026-12-25: parked by George, to be picked up later. First bring the drawing cost down.
date: 2026-12-26
---

# Building fronts

**Question.** George, 2026-12-26: today's texture vocabulary is limited, so Salesforce Tower and other special buildings get the same lit windows as a house. Can fronts be decorated by rule, cheaply?

**Method.** `spikes/pointcloud/fronts.py` finds the parcel under each building (footprints, data.sf.gov `ynuv-fyni`), its year and use (assessor's roll 2025, `wv5m-vpq2`), and for towers the wall material (Tall Building Inventory, `5kya-mfst`). A short rule turns these and the measured height into a style. The side that faces the street comes from the street lines. Two bytes a building. `site/v3/city/fronts.js` puts the styles in the place of the one wall look. Windows are fitted to the wall, so none is cut off at a corner. Houses get one front with a bay, a garage or a shop, plain sides and simple backs; other buildings a grid of windows. Roofs become grey, some tiled.

By name, not by rule: Salesforce Tower (white fins, glowing crown) and the Transamerica Pyramid (white panels, bare spire). It is a table of two lines, `NAMED`.

**Measured.** 98.1 % of 172,729 buildings stand on a known footprint, 94.4 % have a year, 94.9 % have a street in front. The file is 125 KB (345 KB unpacked). Same triangles as before (418,154 in the downtown view). Buildings alone, 960 x 600, drawn without a graphics card, median of 7, twice: 254 and 240 ms, against 175 and 172 with the one wall look. No agent tried a real phone; George's own reading is below. Nobody has checked how often the style fits the real building.

**Considered, not built.** Street photos (no source we may use has been looked for yet), texture atlases (more to download, and one set of pictures repeats), learned patterns as in ShapeCoder and wave function collapse (need photos to learn from), rooms behind windows (interior mapping; could be added for shops), real geometry for bays (more triangles; the next step if painted bays look flat up close).

**Reaction and decision.** George, 2026-12-25, 10:35 PM Pacific: "It does look better but the performance penalty was felt on my end as well. From 35fps down to ~30ish with the new buildings. Let's park it here for now and someone else will pick it up later." His device was not named.

**Where the cost probably is** (from reading the code, not profiled). Triangles are the same, so it is work per pixel in the wall shader: it is long, computes the house and the grid layouts with many smoothsteps, hashes and a mirrored sky, and does so also for walls far away and for walls that are drawn and then covered.

**To try first, cheapest first.**
1. Profile on a real device: benchmark with `?beta=1&city=laser` and `city=fronts`; and find out whether side by side was on, which draws both cities.
2. A short way out for far walls: where a window is smaller than a pixel, only the style's average colour (`far` is worked out today, but everything else still runs).
3. Work out the style's settings (colours, sizes) in the vertex shader instead of for every pixel.
4. On phones leave out the mirrored sky, frames, bars and brackets.
5. Two materials, houses and others, so that each shader is shorter; costs more drawing steps.
6. Draw the styles once into a small texture atlas at the start and only look them up.

**Links.** Playground (private): https://claude.ai/artifact/8zem4HVJMtRVdqYmpAAS4Q `site/v3/city/fronts.js`, `spikes/pointcloud/fronts.py`, `spikes/pointcloud/fronts.mjs`.
