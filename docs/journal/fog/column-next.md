---
id: column-next
name: Beta clouds, improved
where: Only in the playground
date: 2026-12-23
status: waiting
how: Beta's clouds with four changes. Near the street the air is as clear as measured and the clouds stay overhead, where the site now ends the view in gray haze and hides the clouds. Thin cloud over the city is drawn in full, where beta cuts holes into it. And the clouds move on every frame: each frame draws one pixel in 9 (phone) or 4 (computer) and carries the rest along with the wind and the camera. From below, thick parts of a cloud are darker and thin ones brighter.
good: From the street you see the real sky and the hills. An overcast afternoon is gray, not blue, and no longer brown. The clouds glide, where beta's stand still for a few frames and then jump. An overcast has a shape from the street, not one gray.
bad: Where the patches underneath are is made up, only the amount of cloud is measured. While the camera moves, roofs have a thin bright edge against the clouds. From the street a phone has more to draw than behind the haze.
score: At phone size one frame of clouds takes 47 ms, on every frame; beta takes 35 for a coarser picture, 10 to 15 times a second. From the street, city and clouds together take 1.6 to 2 times as long as now. All in a software renderer; a real phone is not measured.
looks: None recorded.
decision: Waiting for George.
---

# Beta clouds, improved

**Question.** What is the haze George sees 10 to 50 ft above the street with every technique, and can beta's clouds be the base without it?

**Cause.** Two things, in the street part of the app and not in the clouds (`site/v3/city/oneworld.js`, `site/v3/game/render/sky.js`). They fade in below about 260 m (850 ft) above the ground and are complete at 18 m (60 ft).
- The street's fog ends the view at the game's draw distance in any weather: 5 % is left at 1.5 km on a computer and 0.9 km on a phone. A band of the same gray covers the lowest 5 degrees of the sky.
- The clouds are faded out unless there is fog on the ground within 5 km. A gray veil stands in for them, as strong as the forecast's low cloud. At 3 PM on 2026-12-24 that gave a blue sky with haze where the data has an overcast.

**Method.** `near: 'clear'` in the technique's entry: the fog of the street only draws fog that is there, one sees as far as the clouds are seen (about 45 km), nothing stands in for the clouds, and buildings beyond 2.6 km are drawn from the street too. Plus the setting `close` (holes, creases, brown afternoons) that beta has off.

**Measured** (software renderer, 900 x 560). Overcast afternoon at 30 and 150 ft: the haze is gone, the hills and the overcast show. Thick ground fog at 100 ft, 8 PM and 4 AM of the recorded night: no difference to be seen, since the fog itself is drawn as before. Phone and graphics card: not measured.

**Smooth motion** (`site/v3/clouds/steady.js`). Beta draws its clouds anew once they have moved about a pixel, so they stand still and then jump. Here each frame traces one pixel of every 3 x 3 (or 2 x 2) at its exact place, in turn, and the picture so far is carried along. Standing still it converges to the same picture as the full march in 9 frames; four rounds with shifted samples then take out fine lines. Tried on the way:
- Spreading the few new samples over their neighbors, as the film clouds do: blurred. The exact places keep it sharp, also in flight.
- The same sample positions in every round: hatching on the near puffs. Standing still, each round now starts at another depth. While things move all places start alike, since different starts drew fine lines across the clouds.
- Counting every frame without a reported change as standing still: a pulse every 9 frames while the clock runs, since the app reports a change once per pixel of motion. It now waits 24 frames.
- Taking every traced neighbor for a neighbor: bright, broken edges on roofs. Now only those count where the scene is about as far away.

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

**Reaction and decision.** None from George recorded yet.

**Links.** Setting "Near the street" in the cloud playground, for every technique. Pictures: project files `clouds/street-haze.jpg`, `clouds/undersides-before-after.jpg`.
