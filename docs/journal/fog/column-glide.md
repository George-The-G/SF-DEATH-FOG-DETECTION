---
id: column-glide
name: Weather haze and smooth motion
where: Playground
date: 2026-12-25
status: open
how: The earlier beta clouds with the haze from the weather, and the clouds move on every frame. Each frame draws one pixel in 9 (phone) or 4 (computer) and carries the rest along.
good: The clouds glide, wires and edges stay clean, and the tops stay as smooth as in the earlier clouds.
bad: From below an overcast is flat and gray. Where the cloud is thin it has holes, and an overcast afternoon is brown.
score: Per frame about as much work as the improved beta clouds.
looks: Not judged yet.
decision: Open.
---

# Weather haze and smooth motion

**Question.** Can the earlier beta clouds get the smooth motion without showing layers?

**Answer.** Yes, once every frame starts its steps at another depth. The cause and the measurements are in [fewer layers](column-even.md).
