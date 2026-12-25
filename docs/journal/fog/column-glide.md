---
id: column-glide
name: Weather haze and smooth motion
where: On the live site and beta since 2026-12-25
date: 2026-12-25
status: keep
how: The earlier beta clouds with the haze from the weather, and the clouds move on every frame. Each frame draws one pixel in 9 (phone) or 4 (computer) and carries the rest along.
good: The clouds glide, wires and edges stay clean, and the tops stay as smooth as in the earlier clouds.
bad: From below an overcast is flat and gray. Where the cloud is thin it has holes, and an overcast afternoon is brown.
score: Per frame about as much work as the improved beta clouds.
looks: George picked it over the improved clouds with fewer layers, the haze alone and what beta had (2026-12-25).
decision: 2026-12-25: for beta and the live site (George: "Have that go on beta and let's push beta to live").
---

# Weather haze and smooth motion

**Question.** Can the earlier beta clouds get the smooth motion without showing layers?

**Answer.** Yes, once every frame starts its steps at another depth. The cause and the measurements are in [fewer layers](column-even.md).

**Checked** (2026-12-25, software renderer, phone size): the benchmark flight in clear, overcast, foggy and night weather. No far buildings shine through the fog, street wires stay whole. Thick fog by day has a brown tint.

**Reaction and decision.** George, 2026-12-25, 12:22 AM Pacific, on the card asking which clouds beta should use from the next release: "Weather haze and smooth motion". The other choices were [fewer layers](column-even.md), which was recommended, [the haze alone](column-haze.md) and [what beta had](column-next.md).
