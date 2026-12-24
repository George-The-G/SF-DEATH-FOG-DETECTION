# Fog and clouds: research journal

Purpose: Current best version and the map of what has been tried. How to add an entry: [README.md](README.md).
Status: current
Last verified: 2026-12-24

The picture has two parts: the **field** (where the cloud water is) and the **drawing** (how a screen shows it).

## Current best
| Where | Field | Drawing |
|---|---|---|
| Live | One sky (since 2026-12-23), with the older street wind for wetness | classic march ("Old clouds") |
| Beta (since 2026-12-24) | One sky | column march with haze from the weather, motion on every frame and patches underneath ("Beta clouds, improved") |
| Playground only | same data | film clouds; the plain column march ("Beta clouds", on beta until 2026-12-24) |

**On beta George picked the improved column march (2026-12-24); for the live site he has not picked.** After comparing in the playground (2026-12-23, 9:28 PM Pacific) he finds beta's clouds better than the film clouds, so the column march was the base to improve. Of the improved ones he says they "look a lot better" (2026-12-24), but he missed how far buildings darkened at night; the haze from the weather is the answer to that, and he likes it. What he said of the plain column march (2026-12-23 evening): better from above, detail lost from streets and low angles, where the old technique was notably better; motion choppy. His goal: indistinguishable from the view out of the window, no repeating pattern, light on phones, good-looking on stronger machines. The wind simulation keeps steering the clouds inside the city.

No technique has been timed on a real phone or graphics card.

## Drawing
| Technique | State | Good / bad | Entry |
|---|---|---|---|
| Classic march with random offsets | live | textured from below / grain, redraws all the time | [classic](fog/classic.md) |
| Column march (exact water per column, round puffs) | on beta until 2026-12-24 | no grain, soft tops / flat from below, choppy | [column march](fog/column.md) |
| Beta's clouds with haze from the weather near the street, no holes, motion on every frame and patches underneath | beta since 2026-12-24, George: "a lot better" | real sky from the street, clouds glide, an overcast has a shape / more work on phones in dry air | [improved beta](fog/column-next.md) |
| High clouds as a thin veil with streaks | tried, off: George prefers the old sheet | coast shows through / streaks are made up | [improved beta](fog/column-next.md) |
| Film clouds (3D bulges, sun samples, reprojection) | playground, George prefers beta's | most detail / heaviest | [film clouds](fog/film.md) |
| Pre-lit cloud block | being written, not drawing yet | expected cheap enough for every frame (judgment) | |
| Painted sky dome | not tried | expected cheapest from the street, wrong when flying through (judgment) | |
| Soft sprites | dropped without a test | overdraw on phones (judgment) | |
| Adaptive step length; 1 pixel in 16 with reuse; domes from 2x2 cells | dropped | edges; stripes and smear; grid shows | [column march](fog/column.md) |
| Low-res tracing with reprojection, empty-space skipping, baked lighting, far-field shortcut | partly used or not tried | see the November survey | [`../fog/cloud_tech_survey.md`](../fog/cloud_tech_survey.md) |

## Field (simulation and data)
| Approach | State | Entry |
|---|---|---|
| One field: satellite cloud water, moved by terrain-aware wind, shared out by the wind simulation | live and beta | [one sky](fog/2026-12-23-one-sky.md) |
| Separate products: city fog (hourly, 5-minute) and wide satellite deck | replaced by One sky; kept as fallback | [`../fog/CLOUD_PIPELINE_FIX_PLAN.md`](../fog/CLOUD_PIPELINE_FIX_PLAN.md) |
| Walls wind tables for street wetness | beta only: dried foggy nights (27 to 21 % wet street hours) | [one sky](fog/2026-12-23-one-sky.md) |
| 5 m street wind refinement | open (H2 in STATUS) | [`../STATUS.md`](../STATUS.md) |
| Marine-layer depth model (shallow water) | inconclusive: solver passes its tests, the real fog events were never scored | [`../../spikes/marine_layer/REPORT.md`](../../spikes/marine_layer/REPORT.md) |
| 5-minute forecast further ahead, sub-hourly fronts | planned in November; not rechecked against One sky | [`../fog/guide-14-plan-v2.md`](../fog/guide-14-plan-v2.md) |

## Open questions
- Which drawing technique? Needs George's look in the playground and frame rates from his phone and computer.
- Near the street: George likes the haze that follows humidity and rain (2026-12-24, [improved beta](fog/column-next.md)). How far one sees is worked out, not measured: the page gets no visibility; the weather build already downloads the forecast's.
- High clouds of forecast hours have one amount for the whole region. More forecast points would let them vary ([improved beta](fog/column-next.md)).
- How good the forecast hours are against what the sky then did: never measured.
