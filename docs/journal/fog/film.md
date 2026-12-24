---
id: film
name: Film clouds
where: Only in the playground
date: 2026-12-23
status: waiting
how: The way big games draw clouds. The measured cloud gets round bulges above and below and frayed edges from finer noise. From each sample a few more are taken toward the sun, so every bulge gets a lit and a dark side. Each frame takes few samples, and the last frames are averaged while following the wind.
good: The most detail from every side, also when you look up. It moves on every frame.
bad: The heaviest of all. While you turn quickly, edges can be soft or leave a faint trail for a moment.
score: Software renderer, looking up from the street: 0.78 s a picture on every frame, about six times beta while moving. Device speed not measured.
looks: 2026-12-23: beta's clouds look better than these.
decision: Not a final pick. Beta's clouds are the base to improve; these stay in the playground to compare with.
---

# Film clouds

**Question.** Does the method big games use give detail from below and above on our measured field?

**Method.** Bulges above and below, frayed edges from finer noise, a few samples toward the sun from each sample, and a history that follows camera and wind (`site/v3/clouds/film.js`, PR 165).

**Measured** (software renderer, 900 x 560, looking up from the street). 0.78 s a picture, paid on every frame: about six times the column march while moving. Real devices: not measured.

**Seen** (agent's test pictures, judgment): the most detail both looking up and from above; no clear holes where beta has them.

**Reaction and decision.** 2026-12-23 (George, after comparing in the playground): "The beta clouds look better than the film clouds." So work goes on from the column march. Not a final pick.

**Links.** Cloud playground: https://claude.ai/artifact/3b18yJ9Y1xta9PrMyCLNwA (private). Merged with PR 165 (2026-12-24).
