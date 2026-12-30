---
id: column-hills
name: Fog that runs over the hills
where: In the clouds playground, not on beta
date: 2026-12-30
status: open
how: Low cloud is treated as heavy air on the real ground. It climbs the canyons, pours through the low gaps and dries up behind the crest. It only shows fog the weather has. In San Francisco the wind simulation says where fog is, and this adds what runs out of it.
good: From the road, fog slides over the next crest. In San Francisco it pours past both sides of Twin Peaks. It moves with the wind.
bad: Seen from above, fog in a canyon can look like one round blob. Power lines in front of it get a jagged edge.
score: Not timed on a phone yet. The clouds are drawn on every frame, as with smooth motion.
looks: Not judged by George yet. He asked for it on 2026-12-30 (finger wisps over the next crest, also in San Francisco).
decision: 2026-12-30: George chose to see it in the clouds playground before beta.
---

# Fog that runs over the hills

**Question.** Can low clouds behave as they do at a real crest: come over it in fingers and fall down the far side, on every level and in San Francisco? (George, 2026-12-30)

**Answer so far.** Yes, with a shallow layer of heavy air on the ground (`site/v3/clouds/spill.js`). How it works, and the traps: [one sky](../../fog/one-sky.md).

**Tried.** Strong threads cut the fog in a canyon to pieces and left hard gaps. Without billows it looked like dough. What is there now has gentle threads, billows that the light sees, and a thin rim.

**Checked** in a software renderer: Old San Marcos Road from above and from the road, San Francisco from above the Mission, with made-up foggy weather. WebGPU gives the same picture there. Not checked: a real phone, night, riding fast.
