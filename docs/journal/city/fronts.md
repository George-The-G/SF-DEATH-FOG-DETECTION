---
id: fronts
name: Building fronts
where: Only in the playground
status: open
how: The laser city, with a front for every building. The city's own records (year built, use, wall material) pick one of 22 styles by rule, and the wall shader draws that style, fitted to the width and height of the wall. No pictures are loaded.
good: Glass towers, brick apartments, Victorians, garages and shops can be told apart; the front faces the street; 125 KB for the whole city.
bad: The styles are typical of the year and use, not copies of the real front. Bays are painted on, not built.
score: 125 KB, no extra triangles. Without a graphics card, drawing the buildings of one downtown view took 245 ms instead of 173. Not tried on a real phone.
looks: None recorded.
decision: Waiting for George's look.
date: 2026-12-26
---

# Building fronts

**Question.** George, 2026-12-26: today's texture vocabulary is limited, so Salesforce Tower and other special buildings get the same lit windows as a house. Can fronts be decorated by rule, cheaply?

**Method.** `spikes/pointcloud/fronts.py` finds the parcel under each building (footprints, data.sf.gov `ynuv-fyni`), its year and use (assessor's roll 2025, `wv5m-vpq2`), and for towers the wall material (Tall Building Inventory, `5kya-mfst`). A short rule turns these and the measured height into a style. The side that faces the street comes from the street lines. Two bytes a building. `site/v3/city/fronts.js` puts the styles in the place of the one wall look. Windows are fitted to the wall, so none is cut off at a corner. Houses get one front with a bay, a garage or a shop, plain sides and simple backs; other buildings a grid of windows. Roofs become grey, some tiled.

By name, not by rule: Salesforce Tower (white fins, glowing crown) and the Transamerica Pyramid (white panels, bare spire). It is a table of two lines, `NAMED`.

**Measured.** 98.1 % of 172,729 buildings stand on a known footprint, 94.4 % have a year, 94.9 % have a street in front. The file is 125 KB (345 KB unpacked). Same triangles as before (418,154 in the downtown view). Buildings alone, 960 x 600, drawn without a graphics card, median of 7, twice: 254 and 240 ms, against 175 and 172 with the one wall look. No real phone was tried. Nobody has checked how often the style fits the real building.

**Considered, not built.** Street photos (no source we may use has been looked for yet), texture atlases (more to download, and one set of pictures repeats), learned patterns as in ShapeCoder and wave function collapse (need photos to learn from), rooms behind windows (interior mapping; could be added for shops), real geometry for bays (more triangles; the next step if painted bays look flat up close).

**Reaction and decision.** None yet.

**Links.** Playground (private): https://claude.ai/artifact/8zem4HVJMtRVdqYmpAAS4Q `site/v3/city/fronts.js`, `spikes/pointcloud/fronts.py`, `spikes/pointcloud/fronts.mjs`.
