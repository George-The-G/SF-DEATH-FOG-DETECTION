---
id: column-bright
name: Bright overcast
where: Beta; the live page keeps column-glide
date: 2026-12-30
status: keep
how: The beta clouds, with the underside lit as bright next to the street as in real photos by day, and thicker and thinner parts showing from below. It also turns the brown afternoon overcast gray.
good: The difference shows at a glance. On the street the sky is about 8 times as bright as the ground, 4 times before; most real photos have 5 to 10. From above the clouds look nearly the same.
bad: Under very low cloud, as in rain, the sky is bright but still plain, with hardly any patches.
score: Not timed. A few more sums for each step through the cloud, seen from below.
looks: George saw before and after pictures beside real photos.
decision: 2026-12-30, by George after the pictures: put it on beta.
---

# Bright overcast

**Question.** Why does an overcast day look dull from the street, and can it look like a real one without changing the clouds from above? (George, 2026-12-30: "If you can show me pictures with things noticeably better or different")

**Measured** on 11 overcast street photos of San Francisco (Mapillary): the sky's level is 162 to 233 of 255, mostly 5 to 10 times as bright as the ground, with a range of 9 to 51 between dark and bright parts. Camera exposure limits how exact that is.

| | Level | Range | Sky to ground |
|---|---|---|---|
| Beta, over the houses | 137 | 8 | 2.1 |
| New, over the houses | 179 | 29 | 3.8 |
| Beta, on the street in rain | 158 | 3 | 3.8 |
| New, on the street in rain | 225 | 3 | 7.8 |

**How.** `bright` in `site/v3/skydeck.js` (`lightIn`) raises the light by day in the lower half of a cloud. `belly` and `under` make the patches, `close` takes the brown out.

The brightening fades out as the sun gets low; at sunset it only made the red stronger.

**Checked** in a software renderer: one recorded winter day in San Francisco (day, sunset, night), and Old San Marcos Road with broken clouds and rain, with WebGPU too. Not checked: a real phone, summer fog, speed.
