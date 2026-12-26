# Street weather: smooth colours, no flicker

George, 2026-12-25 7:33 PM Pacific: the weather data does not blend smoothly and the texture flickers; fix it, ideally at no extra cost. 7:35 PM: park paths clip through trees, depending on the zoom.

**Found**
- The colours of the near streets (`game/render/roads.js`) were sent to the graphics card once, when a tile was built. The line that sends them again had slipped into a comment, so near streets kept the hour they were built in while the far ones moved on.
- A junction had one flat colour, its streets changed colour inside it, and the two lie at the same height: a hard circle, with shards that swapped as the camera moved. Twin roadways took different columns: a hard line down the middle.
- Paint, sidewalk joints and asphalt grain smaller than a pixel sparkled.
- Streets near many trees, also city streets beside gardens, were drawn in front of trees and even houses (`above`, PR 200).

**Now**
- One texture for near and far streets (`game/render/streetweather.js`), two hours of it, mixed on the card. Every 25 m spot is the mean of the columns within 55 m on its level. A junction takes the colour of the street it lies in, point by point. Where streets overlap the same one always wins.
- Detail smaller than a pixel fades to its mean, and the grain is then not computed.
- `above` is gone: a tree or house in front of a street hides it.

**Measured** (software renderer, streets only, 780 x 1120; camera moved 1 cm a frame; no real device)
| View | Pixels that jump, before | after | Time of a picture, before | after |
|---|---|---|---|---|
| Dolores and Market, 100 m up | 3,907 | 802 | 29 ms | 30 ms |
| Street grid, 110 m up | 902 | 655 | 31 ms | 30 ms |
| Two more places | 132, 615 | 132, 604 | 20, 25 ms | 21, 25 ms |

What still jumps is the edges of the streets. Same triangles and draw calls. One hour takes about 4 ms to work out, once, when the clock passes into it; the table of neighbours about 90 ms, once, while the page loads. The texture is 0.2 MB in place of 7.5 MB for three days.

**Price:** a single wet or dry spot shorter than about 50 m looks paler than its figure. The figures themselves (a tap, a run's profile) are not smoothed. From a flat angle, park roads are partly hidden by the trees in front of them.
