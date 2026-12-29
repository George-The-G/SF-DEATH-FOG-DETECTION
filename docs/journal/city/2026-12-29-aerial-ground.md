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

**Open.** Speed on a phone: not measured. Tuna Canyon, Old San Marcos and Mount Hamilton have the new colors, but their ground was not built again with `folds()`.

**Bushes on every kind of land (same day).** `brush.py` ran only on dry hills. Under tall trees it also found almost nothing (1,738 bushes on Jamison Creek), because any crown above a place ruled it out. Now only boughs between 4.5 and 8 m do: under a higher crown there is air, and the points below it are real undergrowth. Bushes: Jamison Creek 14,975, HWY 35 38,667, Montevina 30,297, Tuna Canyon 71,872 (68,957 before).

- Colors: 42 street photos of Jamison Creek and HWY 35 (Mapillary, networklanman and others, CC BY-SA 4.0), with the asphalt of each as its grey card, show darker, greener plants than Tuna Canyon and hardly any dry twigs, so moist land uses another mix of the same four leaf colors. The hue is then turned by half of what the aerial photo says about the road (`leaf_tint()`).
- The made-up ferns stood up to 1.8 m high between the real bushes, also on Montevina's bare banks. Where the survey looked, they may now be 0.35 m high: what is higher it would have seen.
- No bush stands in a parked car or in a turnout (`makeRoom()` in `brush.js`).
- Not checked: how many real plants the survey misses under dense trees.

**Riders stuck under a bank (same day).** The review counted 45 of 182 riders over Montevina's edge who needed the Reset. The number stays, because the banks are real; the wait was the problem. 19 of them were slipping about first, up to 58 s in all, which did not count as standing still. Now it does when the road is over them and they come no nearer (`stranded()` in `world/endzone.js`). Longest wait on Montevina 35 s, 90 % within 13 s (18 before); no longer than that on the other six roads.

- More than 4 m under the road he is also put back after 12 s in which he came no nearer. The first version counted 12 s flat, and the longest wait was 18 s, but it took riders who were climbing back by themselves (found in the review). Starting the count anew while he still falls left one rider of 296 on Tuna Canyon out for more than 60 s, so that is not done.
