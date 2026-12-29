# White lines on generated roads: the flat haze sheet, and cracks in the ground

## The flat sheet
What George meant (2026-12-28, with a video): "a transparent plane that visibly moves as you rotate the camera", with "a clear foreground/background cutoff".

- Cause: the haze band of the game's sky (`site/v3/game/render/sky.js`) is one flat sheet over the whole view, drawn at depth .999. With a level's near plane that is about 600 m ahead, so all land beyond got the same veil at once.
- Fix, levels only: the band lies behind all land, and is not drawn at all below a fog of 0.12. The scene fog, which grows with distance and was there already, is the haze on the land. One full-screen pass less in clear air.
- Also gone in clear air: the pale jagged strip on the farthest ridges, which was the same sheet tinting the sky but not matching the land. With thick fog set by hand (0.5) a pale edge on the far ridges is still there, as before.
- Looked at before and after: Montevina by day, at night and in fog 0.5, Mount Hamilton over a sea of fog, HWY 35 under broken clouds, Tuna Canyon at dusk. Not on a phone.
- San Francisco keeps its band.

## Cracks in the ground

Found first, while looking for the sheet. Fixed for every level by one number, `LAP` in `site/v3/game/render/city.js`.

- Cause: not fog. The fine ground is a square of chunks around the camera; the coarse ground is cut out below it. Along that border the two meshes have different corners, so rounding leaves cracks of one pixel, and the bright haze behind them shows as a dotted white line. The square follows the camera in steps of about 240 m, and the line with it.
- Fix: the coarse ground goes on 4 m under the fine one. Both have the same height and color there (`BAND`), so the overlap does not show.
- Measured: only the ground drawn, over magenta, 8 places along each road, 4 directions, 1350 x 777, software renderer. Crack pixels in 32 views, before and after: Montevina 2099 and 1, Mount Hamilton 1551 and 9, HWY 35 2131 and 46, Metcalf (san-jose-r4w) 2766 and 77, Jamison Creek 1074 and 9, Old San Marcos 62 and 0, Tuna Canyon 17 and 1.
- Not changed: San Francisco, where the pavement is painted on the fine ground only, so an overlap could flicker.
- Compare: the road playground (`play=world` over a level) has a switch for each of the two.
- Reaction and decision: waiting for George.
