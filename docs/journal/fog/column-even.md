---
id: column-even
name: Improved, fewer layers
where: Playground
date: 2026-12-25
status: open
how: The improved beta clouds with two changes against visible layers. Seen from above, the depth at which the steps through the cloud start changes from frame to frame, so the steps average out. Seen from below, the thick and thin patches lie at one height and fade toward the horizon.
good: No thin slices on the tops, no long dark bands above the horizon, and still smooth motion and an overcast with a shape.
bad: Far away the underside is plainer. Where the patches are is still made up.
score: As fast as the improved beta clouds (software renderer, 842 against 852 ms a picture from above, 798 against 800 from the street). On George's iPhone those run at 56 to 60 frames a second.
looks: Not picked. George chose "Weather haze and smooth motion" for beta (2026-12-25).
decision: 2026-12-25: stays in the playground.
---

# Improved, fewer layers

**Question.** George, 2026-12-24, 7:27 PM Pacific: "The new clouds look a bit better from below but I like how the beta clouds have less noticeable vertical stacked layering to produce the effect." Where do the layers come from?

**Cause.** Two things, both new in [improved beta](column-next.md).
- From above: the march takes few steps, and the light is worked out once per step. The smooth motion let all lines of sight start at the same depth while things move, so the steps showed as slices, like terraces. The earlier clouds average four starts when they stand still, and are coarse and blurred while they move.
- From below: the patches underneath reached up through the whole cloud. At a low angle a line of sight crosses many of them, and they add up to long dark bands.

**Method.**
- `starts` in `site/v3/clouds/steady.js`: while things move, every frame starts at another depth, the same one for all pixels of that frame, so no lines appear between neighbors. A new sample gets a quarter of the weight instead of three quarters.
- `under` in `site/v3/skydeck.js`: the patches are looked up once, at the cloud base, and fade out below about 17 degrees above the horizon.

**Measured** (software renderer, 900 x 560, phone level, one new pixel in 4, slowly moving camera, 3 PM overcast). Average change of the upper 45 % of the picture from one frame to the next, 0 to 255:

| | improved beta | other start for every ray | only for rays that look down on the cloud |
|---|---|---|---|
| Looking up from 260 m | 0.08 | 8.6 (the sky flickers) | 0.11 |
| From above | 0.19 | | 0.07 |

From below the steps are long, so another start changes the brightness of the whole sky. That is why only rays that come down onto the cloud from above get it.

Time per picture, phone level, one new pixel in 9: from the street 798 ms against 800, from above 842 against 852, so no difference. Seen at one hour only (3 PM overcast), not yet at night or on a phone.

**Tried on the way.** Another start for every pixel: fine lines (see improved beta).

**Links.** PR 182. Picture: project files `clouds/fewer-layers-above.png`, `clouds/fewer-layers-below.png`.
