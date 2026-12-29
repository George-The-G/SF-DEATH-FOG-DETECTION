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

**Second version, same day.** George on the first one: "the wires don't make sense and are not connecting to the tower. Have procedural rules that require lines to have start and end points to realistic points on towers." Cause: every wire kept its own fitted end, a little different on the two sides of a tower, and the tower was drawn round those loose ends. Now each line gets one design of tower (two circuits on three arms, three wires side by side, or three on one pole), the one that explains the wires seen in all its spans best. Tower and height are moved to fit them, and wires run from attachment point to attachment point (`tools/tracks/frames.py`). `power.json` version 2 has no coordinates for wire ends. Wires that the laser missed are filled in, so a line is always complete. Two spans that overran each other now share one tower (39 became 36). The rules for all made objects: [BUILD_RULES.md](../../BUILD_RULES.md). As built (towers, wires), without a fault: Old San Marcos 38 and 166, Metcalf 20 and 67, HWY 35 13 and 45, Mount Hamilton 9 and 32, Tuna Canyon 4 and 9. The review found two towers outside the ground of their level, with legs hundreds of metres long; a line now ends at its last tower on the ground, and the check reports such towers.

**Weak spot.** The design comes from the wires that were seen, not from photos of each tower. Lines that show few wires may get the wrong one.

**State.** Only Old San Marcos has the file (`power.json`). Not in `build_all.py`. Drawn only, nothing collides.

**Reaction and decision.** In the road playground, waiting for George.
