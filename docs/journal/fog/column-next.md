---
id: column-next
name: Beta clouds, improved
where: On beta from 2026-12-24 to the release after 2026-12-25
date: 2026-12-23
status: keep
how: Beta's clouds with four changes. Near the street the clouds stay overhead and the haze is as thick as the humidity and the rain make it, pale by day, dark at night; the site now ends the view in the same gray haze in any weather and hides the clouds. Thin cloud over the city is drawn in full, where beta cuts holes into it. And the clouds move on every frame: each frame draws one pixel in 9 (phone) or 4 (computer) and carries the rest along with the wind and the camera. From below, thick parts of a cloud are darker and thin ones brighter. The high clouds are beta's sheet; a thin veil in its place is a setting, off.
good: From the street you see the real sky and, on a dry day, the hills. At night far buildings sink into the dark. An overcast afternoon is gray, not blue, and no longer brown. The clouds glide, where beta's stand still for a few frames and then jump. An overcast has a shape from the street, not one gray.
bad: Where the patches underneath are is made up, only the amount of cloud is measured or forecast. On a dry day a phone has more to draw from the street than behind the old haze. How strong the haze gets at night is a matter of taste, not measured.
score: At phone size one frame of clouds takes 47 ms, on every frame; beta takes 35 for a coarser picture, 10 to 15 times a second. From the street, city and clouds together take 1.6 to 2 times as long as now in dry air; in damp air the city takes no longer than now. All in a software renderer; a real phone is not measured.
looks: George, 2026-12-24: "look a lot better", but at night he liked how far buildings darken with the old haze, and he saw the speed dip a bit. The haze that follows the weather is the answer to that, and he likes it (2:11 AM). He did not like the veil for the high clouds: the old sheet was better.
decision: 2026-12-24: on beta, with the haze from the weather and the old high cloud sheet. The live site keeps the old clouds.
---

# Beta clouds, improved

**Question.** What is the haze George sees 10 to 50 ft above the street with every technique, and can beta's clouds be the base without it?

**Cause.** Two things, in the street part of the app and not in the clouds (`site/v3/city/oneworld.js`, `site/v3/game/render/sky.js`). They fade in below about 260 m (850 ft) above the ground and are complete at 18 m (60 ft).
- The street's fog ends the view at the game's draw distance in any weather: 5 % is left at 1.5 km on a computer and 0.9 km on a phone. A band of the same gray covers the lowest 5 degrees of the sky.
- The clouds are faded out unless there is fog on the ground within 5 km. A gray veil stands in for them, as strong as the forecast's low cloud. At 3 PM on 2026-12-24 that gave a blue sky with haze where the data has an overcast.

**Method.** `near: 'clear'` in the technique's entry: the fog of the street only draws fog that is there, one sees as far as the clouds are seen (about 45 km), nothing stands in for the clouds, and buildings beyond 2.6 km are drawn from the street too. Plus the setting `close` (holes, creases, brown afternoons) that beta has off.

**Measured** (software renderer, 900 x 560). Overcast afternoon at 30 and 150 ft: the haze is gone, the hills and the overcast show. Thick ground fog at 100 ft, 8 PM and 4 AM of the recorded night: no difference to be seen, since the fog itself is drawn as before. Phone and graphics card: not measured.

**Haze from the weather** (`near: 'weather'`, third choice of "Near the street"; `sightKm` and `airHaze` in `site/v3/city/weather.js`, `setAir` in `site/v3/fog2.js`). George's wish of 2026-12-24: keep the dark distance of the old haze at night, as a condition of the weather. How far one sees comes from what the page already gets for every hour: relative humidity out of temperature and dew point (particles swell as air gets damp) and the rain. 1 / (85 km x (1 - RH)^0.55) + 0.077 x rain^0.63 gives about 60 km at 50 %, 25 km at 90 % and 5 km in saturated air. A measured or forecast visibility would win if the page had one. One haze lies over land, sky and clouds, so none of them stands out in front of the other.
- By day it has the pale color of the sky at the horizon.
- At night it is dark, and warmer and brighter under low cloud, which sends the city's light back. It is also thicker than the visibility says, since unlit walls vanish sooner than lit haze would take them. That factor (2.5 times, plus a fixed part) was picked by eye.
- It fills the gap between clear air and real ground fog, which is still drawn by the fog itself.
- Looked at from the roofs at 8 hours of 2026-12-24 to 26: rain at night, dry night, sunset, overcast noon, damp morning. Tried and dropped: a blue night haze (glowed), one for the land only (a bright blue strip stayed between the city and the clouds).
- Beta, live and the view from above: the same pictures as before.

**How far buildings are drawn** follows the haze: on a phone nothing is drawn of which less than a tenth would show, on a computer less than a twenty-fifth. Phone page of 390 x 844, looking over the city from 25 m, city only, software renderer:

| | haze, 1 to 2 km | clear air | haze from the weather |
|---|---|---|---|
| Rain at night | 130 ms, 782,000 triangles | 237 ms, 1,233,000 | 109 ms, 699,000 (to 1.1 km) |
| Damp night | 130 ms, 782,000 | 233 ms, 1,233,000 | 126 ms, 776,000 (to 2.4 km) |
| Dry night | 106 ms, 754,000 | 237 ms, 1,231,000 | 194 ms, 1,081,000 (to 5 km) |
| Dry day | 129 ms, 782,000 | 237 ms, 1,233,000 | 238 ms, 1,233,000 (all) |

So damp and rainy hours cost no more than now, dry nights save a little and dry days nothing.

**High clouds as a veil: tried, not wanted** (`veil` in `site/v3/skydeck.js`, setting "High clouds as a thin veil", off). George prefers the old sheet (2026-12-24, 2:11 AM Pacific), so it is drawn as before, and so are the streets that shine through it. How it came about and what the veil did, for whoever takes this up again: George, 2026-12-24, asked with a picture of a clear evening seen from far above: "What is going on with the very top sheet of clouds being rendered? [...] is it physically representative of the world?" The height (about 9 km) and the amount come from the satellite or the forecast; for forecast hours that is one number for the whole region. What the veil changed:
- The forecast's opacity went through a second conversion and then counted for the slant of the view, so 34 % became 42 to 55 %. The veil turns it into a thickness once, and the streaks keep the average opacity (counted over 4000 km, for 5 to 80 %).
- Its grain was a few round scales, nearly the same in all directions, on a map of 540 m per pixel. Ice falls slowly out of high clouds and the wind draws it out: patches of tens of km, bands and fibres down to some 200 m, all long along the high wind and slowly bent, looked up where they are drawn.
- By day it is whiter than the sky, at night a little darker than before.
- The streets showed through at full strength while the land beside them was hidden. The effect that lets street lights burn through thin fog at night (`GLOW_THROUGH_FOG`) also worked through the high sheet; with the veil it fades out between 4 and 8 km above the ground.

First try: too much weight on large patches, then too much on the bands (from above it looked brushed). Below 3 to 5 km the sheet stays as it was, since that is a deck of drops, not ice. Speed at 900 x 560: no difference beyond the scatter (223 to 296 ms with and without). Still open: one forecast value for the whole region. A grid of 7 x 7 forecast points would be one more request per build (about 240 KB, estimated).

**Smooth motion** (`site/v3/clouds/steady.js`). Beta draws its clouds anew once they have moved about a pixel, so they stand still and then jump. Here each frame traces one pixel of every 3 x 3 (or 2 x 2) at its exact place, in turn, and the picture so far is carried along. Standing still it converges to the same picture as the full march in 9 frames; four rounds with shifted samples then take out fine lines. Tried on the way:
- Spreading the few new samples over their neighbors, as the film clouds do: blurred. The exact places keep it sharp, also in flight.
- The same sample positions in every round: hatching on the near puffs. Standing still, each round now starts at another depth. While things move all places start alike, since different starts drew fine lines across the clouds.
- Counting every frame without a reported change as standing still: a pulse every 9 frames while the clock runs, since the app reports a change once per pixel of motion. It now waits 24 frames.
- Taking every traced neighbor for a neighbor: bright, broken edges on roofs. Now only those count where the scene is about as far away.

**Thin things in front of the clouds** (2026-12-24, after the release of the same day). Overhead wires broke into dashes against the sky, cables of the Golden Gate too, and roofs and trees had a pale rim. Three causes, each with its fix:
- The clouds have half as many pixels each way as the screen on a phone, and the screen took them without looking at the distance, so a wire got the sky's cloud painted over it. Now a pixel takes clouds only from places about as far away; a wire that has none gets the part of the sky's cloud that lies in front of it (`fogUp` in `site/v3/fog2.js`).
- Carried along from frame to frame, a wire or the sky beside it could take over the other's cloud: between two traced pixels the texture mixes both, and what a tree had just uncovered kept the tree's empty air. Edges now use whole traced pixels, and a place where something else stood a moment ago starts from its neighbors (`steady.js`).
- On strong computers edges are smoothed: a pixel's color is part wire and part sky, but its depth is only one of them. Each part now gets its own cloud. How much of the pixel the wire covers is worked out from the colors, so for a thin thing as bright as the sky it is a guess.

Found in review (2026-12-25): thin far buildings shone through thick fog as light dashes, dark ones at night. For a thing that no ray had met, the distance was cut off at the mean distance of the cloud, so at most 63 % of the fog before it counted. It now counts the whole way. Checked with the benchmark flight in all four weathers against the version before the wire fix: the dashes are gone.

Checked still and in motion, phone and computer preset: wires, tree and roof edges, poles, the Golden Gate at 3 PM, 6 PM and in thick fog at midnight. A few single pale pixels stay in tiny gaps, as between a cable and its tower. Cost of a whole picture from the street, software renderer, 900 x 560: 4 % more on both presets (513 to 534 ms, 842 to 874 ms). The plain column march gives the same pictures as before. Picture: project files `clouds/wires-fixed-street.png`, `clouds/thin-things-before-after.png`.

Average change of the picture from one frame to the next with the clock running (0 to 255, 3.6 s of weather per frame, 900 x 560, from above): beta mostly 0, then 0.2 to 0.5; this one 0.07 to 0.08 on every frame.

**Undersides** (`belly` in `site/v3/skydeck.js`, setting "Patches underneath"). From the street the column march showed one even gray, because all its detail sits on the tops. The light under a cloud depends on how much cloud is above. So for a camera under the cloud base the water above each point varies in cells of 200 m to 1.5 km, from two turned scales of the existing noise that never line up. They drift with the wind. The fog that is drawn only ever gets thinner by it, so it hides no more of the city than was forecast. Overcast afternoon: clear thick and thin patches; night with low cloud: a slight change. Cost at 900 x 560 from the street: no difference beyond the scatter (646 to 729 ms with, 698 and 722 without). From above nothing changes.

**Cost at phone size** (screen 488 x 1055, clouds 244 x 528, phone preset, software renderer: only the ratios mean something).

| | beta now | improved |
|---|---|---|
| Clouds, moving | 35 ms at 171 x 370, 10 to 15 times a second | 47 ms at 244 x 528, every frame |
| Clouds, one finished picture | 94 ms | 46 ms a frame for about 60 frames, then nothing |
| Street, looking along it: city | 146 ms, 765,000 triangles, 152 draw calls | 189 ms, 897,000 triangles, 190 draw calls |
| Street, looking over the city | 161 ms, 864,000 triangles, 171 draw calls | 278 ms, 1,389,000 triangles, 466 draw calls |

Behind the haze beta draws no clouds at all from the street. With them the sums are 146 against 236 ms and 161 against 325 ms. If a real phone is too slow: buildings beyond 2.6 km from the street are the largest part of the difference.

**Reaction and decision.** George, 2026-12-24 (12:26 AM Pacific), after comparing in the playground: "The new clouds look a lot better, but at night I sort of liked the darkening of further away buildings." He also asked whether the world lacks a surface haze as a conditional setting, and noticed that "performance dipped a bit". No final pick yet. After trying the haze and the veil (2:11 AM): "I don't like the new cloud sheet changes. The old one was better but I do like the haze change." So the haze from the weather stays, and the veil is off.
- 2026-12-24, 2:58 AM: "Okay then land all of them to live and deploy." It goes to beta with that release; the live site's clouds stay as they are. On beta a phone draws 1 pixel in 9 each frame and a computer 1 in 4, as in the playground's presets.

- 2026-12-24, 7:27 PM: "The new clouds look a bit better from below but I like how the beta clouds have less noticeable vertical stacked layering to produce the effect". Cause and cure: [fewer layers](column-even.md). This entry stays as it is.
- George, 2026-12-25, 12:22 AM Pacific, on the card asking which clouds beta should use from the next release: "Weather haze and smooth motion". So [that entry](column-glide.md) replaces this one on beta.

**Links.** Setting "Near the street" in the cloud playground, for every technique. Pictures: project files `clouds/street-haze.jpg`, `clouds/undersides-before-after.jpg`, `clouds/haze-three-choices.jpg`, `clouds/high-veil-before-after.jpg`.
