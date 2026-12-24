---
id: column-next
name: Beta clouds, improved
where: Only in the playground
date: 2026-12-23
status: waiting
how: Beta's clouds with two changes so far. Near the street the air is as clear as measured and the clouds stay overhead, where the site now ends the view in gray haze and hides the clouds. Thin cloud over the city is drawn in full, where beta cuts holes into it.
good: From the street you see the real sky and the hills. An overcast afternoon is gray, not blue, and no longer brown.
bad: From below the clouds are still flat, and they still move in small jumps. Drawing them and the whole city from the street costs more than the haze did.
score: Same picture as now in thick ground fog (two hours of a recorded night). Speed on a real phone not measured.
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

**Reaction and decision.** None from George recorded yet.

**Links.** Setting "Near the street" in the cloud playground, for every technique. Pictures: project files `clouds/street-haze.jpg`.
