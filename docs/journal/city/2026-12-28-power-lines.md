# High-voltage lines round the generated levels

**Question.** George, 2026-12-28, asked for "larger power towers" among the assets the generator lacks. Can they be found on any road without a map of them?

**Method.** `tools/tracks/towers.py`, on the full laser survey up to 1.5 km from the run. No labels and nothing set for one road.
1. Points over 12 m above the ground with 5 m of open air under them.
2. In squares of 120 m, strips in every direction that hold points along half their length, and in each the curve of a hanging wire.
3. A wire keeps within 13 cm of its curve. Real ones scatter 2 to 12 cm, chance rows of leaves 15 cm or more; this one number separates them.
4. Wires side by side with the same slope hang in one span. At a tower the slope jumps, so that is where the span ends.
5. Two bundles with stacked wires and 8 m between them have a tower each. Wires at one height, however wide, share one.

**Tried and dropped.** Finding towers as tall columns of points (trees are too), matching wires by their ends alone (partly seen wires made towers in mid air), and the share of clean points round a wire (stacked wires count each other as dirt).

**Found.**

| | towers and tall poles | wires |
|---|---|---|
| Old San Marcos | 39 | 105 |
| HWY 35 | 11 | 26 |
| Mount Hamilton | 10 | 27 |
| Tuna Canyon | 5 | 10 |

The longest span is 906 m, over the canyon west of Old San Marcos. Checked by eye on Mapillary photos at that road's crossing only: both lattice towers on the ridge and a two-legged wooden frame stand where the photos show them. Not run on Metcalf, Montevina and Jamison Creek.

**Side effect.** The tree finder had taken towers and wires for treetops. `clearLines` (`world/power.js`) removes trees that reach into a wire or stand in a tower. Some tall trees remain near the crossing where the photos show only brush.

**Still wrong.** Tower shape is by rule from the height and the wires, not measured. Lines with spans under 90 m (street poles) are not looked for. A line ends where the laser tiles end.

**State.** Only Old San Marcos has the file (`power.json`, 6 KB). Not in `build_all.py`. Drawn only, nothing collides.

**Reaction and decision.** In the road playground, waiting for George.
