# Round buildings and roofs of generated levels

**Question.** George, 2026-12-28: the shape matcher "did a bad job identifying the shapes of the telescope at the top of Mt Ham". Lick Observatory came out as stacks of boxes with little roofs. Why?

**Cause.** The laser shows the domes clearly. Five faults in the matcher:
1. Every building was first cut into boxes by straight cuts, and solids could only add to that. A dome fitted afterwards is hidden by the boxes round it.
2. `solids.py` read a picture only as far north as it is wide, so part of every long narrow footprint could not get a solid. This is in San Francisco's code too; San Francisco has not been fitted again.
3. The map's outlines lie 2 to 4 m beside the roofs. San Francisco's outlines are moved onto the points, those of the levels were not.
4. Most surveys do not label roofs (Old San Marcos 82 % of points, Tuna Canyon 79 % "unclassified"), and the levels read unlabelled points above the ground as leaves, which count a tenth.
5. A building whose outline misses its roof was dropped as "gone".

**Method.** `tools/tracks/shapes.py`, by rule for every building of every level. Outlines move up to 4 m onto the roof. Then domes, drums and round towers are found: steep steps vote for the middles of the circles they could be the rim of; the best circle is kept if at least 72 % of its cells lie within 0.4 m of a drum, cone or dome and it drops outside the rim. The straight cuts describe what is left. The result with round parts is used only if error and bytes together fall by 5 %. Leaves are told by split pulses and roughness, as in San Francisco, instead of by the label.

**Measured** against the laser points of the same survey (roof cells; the check shares its points with the fit).

| | within 0.5 m | off by over 3 m | building where there is none | buildings | city file |
|---|---|---|---|---|---|
| Mount Hamilton | 77.8 → 85.1 % | 9.4 → 2.3 % | 1.2 → 1.6 % | 37 → 42 | 1.2 → 1.3 KB |
| Tuna Canyon | 60.1 → 74.6 % | 27.9 → 19.4 % | 0.3 → 0.9 % | 445 → 494 | 7.2 → 9.9 KB |
| Old San Marcos | 38.4 → 48.5 % | 40.8 → 36.9 % | 2.1 → 3.3 % | 1,445 → 1,469 | 25.7 → 43.2 KB |

On Mount Hamilton seven domes come out round, from the main one (24 m wide, 22 m high) and the Shane telescope (30 m, 32 m) down to the small ones. Metcalf and HWY 35 ran without a fault but were not scored; Montevina and Jamison Creek were not run.

**Still wrong.** Old San Marcos gets lumps on roofs under leaning trees, and half its roof cells are still over 0.5 m off. Domes take the wall colour, not white. They are drawn with 16 sides.

**State.** Only Mount Hamilton's `city.bin` is replaced; its trees and roads are unchanged. The other levels get it at their next build. Playground (private), "On beta now" against "As rebuilt": https://claude.ai/artifact/1q5oo4ArXJe18r31A8JmeL

**Reaction and decision.** Waiting for George.

**Side result: power lines.** Points over 12 m above the ground, in rows, show the high-voltage lines without any label: one crosses the road of Old San Marcos and a second runs beside it for the whole ride; one passes west of Mount Hamilton Road, one north of the top of HWY 35, one southwest of Tuna Canyon. Lattice towers stand where they bend. Nothing draws them yet.
