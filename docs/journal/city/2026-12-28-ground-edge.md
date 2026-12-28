# White line that moves with the camera on generated roads

Seen by George on Montevina, 2026-12-28 ("this white line that shows up, presumably from fog"). Fixed for every level by one number, `LAP` in `site/v3/game/render/city.js`.

- Cause: not fog. The fine ground is a square of chunks around the camera; the coarse ground is cut out below it. Along that border the two meshes have different corners, so rounding leaves cracks of one pixel, and the bright haze behind them shows as a dotted white line. The square follows the camera in steps of about 240 m, and the line with it.
- Fix: the coarse ground goes on 4 m under the fine one. Both have the same height and color there (`BAND`), so the overlap does not show.
- Measured: only the ground drawn, over magenta, 8 places along each road, 4 directions, 1350 x 777, software renderer. Crack pixels in 32 views, before and after: Montevina 2099 and 1, Mount Hamilton 1551 and 9, HWY 35 2131 and 46, Metcalf (san-jose-r4w) 2766 and 77, Jamison Creek 1074 and 9, Old San Marcos 62 and 0, Tuna Canyon 17 and 1.
- Not changed: San Francisco, where the pavement is painted on the fine ground only, so an overlap could flicker.
- Compare: the road playground (`play=world` over a level) has the switch "Close the cracks".
- Open: a second pale strip, on the farthest ridges under a cloudy sky. That one is the haze: far land fades to the color of a clear horizon while the clouds behind it are grayer. Not touched.
- Reaction and decision: waiting for George.
