# Aerial photos for the ground, and four more roads

2026-12-29. Follows [true ground](2026-12-28-true-ground.md).

**Question.** Can the color of the ground come from a photo of the road itself, so that it no longer takes street photos and works in every kind of land?

**Method.** `tools/tracks/near_color.py` reads USGS NAIP Plus (public domain) at half a metre a pixel for the 30 m beside the road. The haze is taken out and the color cast is measured on sunlit asphalt (asphalt in shadow is lit by blue sky and turned Jamison Creek pink). Gentle open ground takes the photo's color. A bank is hardly seen from above, so it keeps the colors measured in street photos of Tuna Canyon, turned toward this road's own. Trees come from the survey: what they hide is filled in from round it, and under closed trees it is the color of fallen leaves. No setting per road.

**Checked.** Bare ground of Tuna Canyon: 0.23 0.18 0.12 (linear) from above, 0.24 to 0.26, 0.18 to 0.20, 0.11 to 0.13 in the street photos, without tuning.

| Road | ground seen from above | low walls | lane lines |
|---|---|---|---|
| Metcalf | 63 % | 0 | double and edge lines, 1.2 km |
| HWY 35 | 58 % | 8 | double and edge lines, 2.9 km |
| Old San Marcos | 41 % | as before | as before |
| Tuna Canyon | 34 % | as before | as before |
| Mount Hamilton | 33 % | as before | as before |
| Montevina | 30 % | 1 | edge lines only |
| Jamison Creek | 2 % | 1 | double 3.7 km, dashed 0.5 km, edge lines |

**What did not work.**
- Filling in Jamison Creek from the 2 % that is seen: pale green ground, where street photos (networklanman on Mapillary, CC BY-SA 4.0) show red-brown leaves. Hence the leaf color. Its hue is from five places in those photos, which are wet and give no measure of brightness; the brightness is an estimate.
- A bend tighter than the road is wide (Montevina, 7 m radius): the two arms of the road cover the same ground at different heights, and the ground followed the nearer one, up to 1 m above the asphalt of the other. Now it stays under the lowest (`folds()` in `near.py`). No place on the asphalt of the seven roads has ground above it.
- No room for the pickup cars: on true ground two of Montevina's three ends had no level place beside the road, and the cars stood up to 316 m back. `turnouts()` in `near.py` now cuts a strip 34 m long and 3.4 m wide beside the road, within 130 m of an end that has no room, where it takes the least digging. This ground is made up, not measured. Two on Montevina (cars about 100 m before the end), none on the other three new roads. A checkpoint moved later gets its strip when the level is built again.

**Open.** The brush of dry hills (`brush.py`) still runs only there; redwood and coast keep the generated plants. Speed on a phone: not measured. Tuna Canyon, Old San Marcos and Mount Hamilton have the new colors, but their ground was not built again with `folds()`.
