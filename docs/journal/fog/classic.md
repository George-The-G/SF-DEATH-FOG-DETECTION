---
id: classic
name: Old clouds
where: On the live site until 2026-12-25; on beta with ?oldclouds
date: 2026-12-23
status: keep
how: Walks along each line of sight in even steps and adds up the cloud it meets. Small random offsets hide the gaps between steps, and several frames are averaged when nothing moves.
good: Lumpy, textured undersides when you look up. The detail drifts with the wind simulation.
bad: The random offsets show as grain, most of all in thin cloud. It redraws the clouds all the time, so it uses the most power while you watch.
score: Software renderer, 900 x 560, looking up from the street: 0.86 s a picture still, 0.07 s moving. Device speed not measured.
looks: 2026-12-23: notably better than the beta clouds from the streets and low angles. Before that, on beta: noisy, worst where thin.
decision: Replaced by "Weather haze and smooth motion" on 2026-12-25. Stays as the fallback when a technique does not load.
---

# Old clouds

**Links.** Compared in [column](column.md). Design: [`../../fog/one-sky.md`](../../fog/one-sky.md). `?beta=1&oldclouds=1` shows it on beta.
