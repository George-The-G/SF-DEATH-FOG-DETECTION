# Fog and clouds: research journal

Purpose: Current best version and the map of what has been tried. How to add an entry: [README.md](README.md).
Status: current
Last verified: 2026-12-24

The picture has two parts: the **field** (where the cloud water is) and the **drawing** (how a screen shows it).

## Current best
| Where | Field | Drawing |
|---|---|---|
| Live | One sky (since 2026-12-23), with the older street wind for wetness | the same as beta since 2026-12-25; before that the classic march ("Old clouds") |
| Beta (since 2026-12-25) | One sky | column march with haze from the weather and motion on every frame ("Weather haze and smooth motion"); before that, since 2026-12-24, "Beta clouds, improved" |
| Playground only | same data | film clouds; the plain column march ("Earlier beta clouds, gray haze", on beta until 2026-12-24); the same with the haze from the weather but without smooth motion; the improved one, also with fewer layers |

**George picked the earlier column march with the haze from the weather and smooth motion for beta and the live site (2026-12-25), before that the improved one for beta (2026-12-24).** After comparing in the playground (2026-12-23, 9:28 PM Pacific) he finds beta's clouds better than the film clouds, so the column march was the base to improve. Of the improved ones he says they "look a lot better" (2026-12-24), but he missed how far buildings darkened at night; the haze from the weather is the answer to that, and he likes it. What he said of the plain column march (2026-12-23 evening): better from above, detail lost from streets and low angles, where the old technique was notably better; motion choppy. His goal: indistinguishable from the view out of the window, no repeating pattern, light on phones, good-looking on stronger machines. The wind simulation keeps steering the clouds inside the city.

Timed on a real phone once: the improved column march on George's iPhone, 2026-12-24, runs at 59 to 60 frames a second, 56 to 57 from above in overcast, fog and night. No other technique has been, and none on a graphics card.

Every later change to clouds that run on a page or that George has judged is an entry of its own (George, 2026-12-24).

## Drawing
| Technique | State | Good / bad | Entry |
|---|---|---|---|
| Classic march with random offsets | live until 2026-12-25 | textured from below / grain, redraws all the time | [classic](fog/classic.md) |
| Column march (exact water per column, round puffs) | on beta until 2026-12-24 | no grain, soft tops / flat from below, choppy | [column march](fog/column.md) |
| Beta's clouds with haze from the weather near the street, no holes, motion on every frame and patches underneath | on beta from 2026-12-24 to the release after 2026-12-25, George: "a lot better" | real sky from the street, clouds glide, an overcast has a shape / more work on phones in dry air | [improved beta](fog/column-next.md) |
| The earlier column march with only the haze from the weather | playground, not picked | smooth tops / choppy, wires break up in motion | [weather haze](fog/column-haze.md) |
| The same with smooth motion, steps starting elsewhere every frame | live since 2026-12-25, George's pick; on beta until 2026-12-30 | glides without slices / flat from below | [haze and smooth motion](fog/column-glide.md) |
| The same, brighter from below by day, with soft patches | on beta since 2026-12-30, George's pick from pictures | close to real overcast photos / plain under very low cloud | [bright overcast](fog/column-bright.md) |
| Improved beta without slices on the tops and bands near the horizon | playground, not picked | fewer layers, same speed / plainer far away | [fewer layers](fog/column-even.md) |
| Another start of the steps on every frame for every ray | dropped | the sky flickers from below | [fewer layers](fog/column-even.md) |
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
- Frame rates of the technique now live on George's phone and computer: not measured.
- Near the street: George likes the haze that follows humidity and rain (2026-12-24, [improved beta](fog/column-next.md)). How far one sees is worked out, not measured: the page gets no visibility; the weather build already downloads the forecast's.
- High clouds of forecast hours have one amount for the whole region. More forecast points would let them vary ([improved beta](fog/column-next.md)).
- How good the forecast hours are against what the sky then did: never measured.
