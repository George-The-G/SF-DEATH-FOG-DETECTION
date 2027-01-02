# City geometry: research journal

Purpose: Current best version and the map of what has been tried. How to add an entry: [README.md](README.md).
Status: current
Last verified: 2026-12-24

The idea: the PC is the compressor, searching for the shortest recipe that still matches the laser points (USGS `CA_SanFrancisco_1_B23`); the phone is the decompressor.

Experiments 1 to 22, with their numbers, are in [`../../spikes/pointcloud/RESEARCH.md`](../../spikes/pointcloud/RESEARCH.md), which also has the rules of the experiments (one yardstick, a method covers the whole city or is not a method, check a too-good gain twice). **From now on new experiments are entries in `city/`.**

## Current best
| Where | City |
|---|---|
| Live | the laser city, as on beta, since 2026-12-25 |
| Online play | on beta the page's own city, on the normal page the old one (`?city=today`): DataSF footprints, about 8 bytes a building, 13 to 34 % of roof area within 0.5 m on three test squares |
| Beta | laser city: fitted recipes plus tapered solids, laser heights for streets and bridges, freeways, trees, wires and poles (PR 149, 155, 164); since 2026-12-24 with "More shapes" (solids at a quarter of the error threshold, 92.5 %) and "Joined freeways" (heights solved together, freeways pass below street bridges) (PR 175). Loading time and memory as before |

PR 168 (merged into the side branch) makes an experiment into a named city in one command and builds freeways with less memory.
Playground (private): https://claude.ai/artifact/PQBB2hKTNpiwbAg1ZdK3u6

**George, 2026-12-23 8:50 PM Pacific:** "More shapes" has the best looks in the playground. Freeways and poles still need work. See [more shapes](city/shapes.md). **9:50 PM:** "Joined freeways" looks a lot better than before, but freeways still cross through roads. See [joined freeways](city/roads.md). **2026-12-24, 12:30 AM:** "Merge, prepare More shapes".

On George's iPhone (2026-12-24) the laser city runs at 59 to 60 frames a second, 56 to 57 from above in overcast, fog and night.

How the streets show the weather: [street weather](city/2026-12-26-street-weather.md).

Playground variants: [today](city/today.md), [laser](city/laser.md), [boxes](city/boxes.md), [shapes (More shapes)](city/shapes.md), [roads (Joined freeways)](city/roads.md), [widths (Real street widths)](city/widths.md), [photo (Level generator's steps)](city/photo.md), [smooth (Round bends)](city/smooth.md), [heights (Street heights from closer laser points)](city/heights.md), [ground (Finer ground beside the streets)](city/ground.md), [walks (Sidewalks to skate on)](city/walks.md), [rails (Muni rails and cable car slots)](city/rails.md).

## Buildings and landmarks
| Method | State (numbers: RESEARCH.md #) |
|---|---|
| Recipes: straight cuts and simple roofs | on beta (1, 17) |
| Tapered and rounded solids | on beta above a loss of 400 (21); at 100 for the whole city since 2026-12-24 (22, [more shapes](city/shapes.md)) |
| Generated levels: outlines moved onto the points; domes, drums and round towers found before the straight cuts | in the playground since 2026-12-28, waiting for George: roof cells within 0.5 m 78 → 85 % on Mount Hamilton, 60 → 75 % on Tuna Canyon ([round buildings](city/2026-12-28-round-buildings.md)) |
| Simplified triangle meshes | dropped: 263 bytes a building against 18 (2) |
| Wavelets on roof heights; 3D wavelets on landmarks; sparse voxels | dropped: many times the bytes (3, 4, Landmarks) |
| Dictionary of whole houses | dropped: saves at most 0.03 of 2.44 MB (18) |
| More bytes for the same recipes | levels off (19) |
| Bred formulas as extra roof parts | promising, not tried citywide (5, 6) |
| Building or tree, learned from the map | on beta (11 dropped, 12 kept) |
| ShapeCoder-style second pass | estimate only: about 0.1 MB; first worth it on house fronts |
| FlexiCubes; Nanite-style rendering | not run; judged a poor fit for small recipes |
| House fronts by rules (wave function collapse, split grammars), street photos | not tried; needs photos we may use |
| Photo roof colors; curbs and sidewalks from the points | quick checks only ([REPORT.md](../../spikes/pointcloud/REPORT.md)) |

## Freeways, streets, wires
| Method | State |
|---|---|
| Decks as ribbons along map lines | on beta: 96 % of deck points within 0.35 m (7) |
| Trim whatever stands in a deck; edge walls only where a deck ends | on beta (13, 14); ramp splits still rough |
| Wires and poles from the points | on beta; no yardstick, faint wires missed (20) |
| Real poles in rows, connected by rules on the full laser survey; Muni wires from their hangers | for beta since 2026-12-25 ([poles and wires](city/poles.md)): no made-up wires, 10,036 utility poles |
| All 295,000 trees at every height, detail by size on the screen, woods keep their density when thinned out; nine kinds, street trees from the city's list, undergrowth | beta, 2026-12-26 ([trees](city/2026-12-25-trees.md)) |
| Join touching ribbons into one road surface | sidewalks, medians and junction edges since 2026-12-29, one rule for the city and all levels ([seams](city/2026-12-29-street-seams.md)); not judged yet |
| Sidewalks one can ride on, driveways and corner ramps from the city's curb list, one shape for riding and drawing | in the playground since 2026-12-29, the whole city; not judged yet ([sidewalks](city/walks.md)) |
| Muni rails and cable car slots from route lines and the brightness of laser points | in the playground since 2026-12-29, the whole city; not judged yet ([rails](city/rails.md)) |
| Every wire held at both ends, by the build rules; streetcar wire over the tracks | in the playground with the rails since 2026-12-29: loose ends from 20,620 to 3; not judged yet ([wires held](city/2026-12-29-wires-held.md)) |
| Real widths from the city's curb lines | for beta since 2026-12-27, Potrero Hill only, with cars parked on the road: 54 % of its measured streets were over 2 m off ([real street widths](city/widths.md)) |
| The level generator's steps in the city: roof and ground color from the aerial photo, true cliffs, measured bushes | in the playground since 2026-12-29, Golden Gate Heights only; not judged yet ([level generator's steps](city/photo.md)) |
| Every street and the ground beside it from the full laser survey, whole city | for beta since 2026-12-29, his yes; George on the hills of Golden Gate Heights: "Looks good, proceed" ([whole city](city/whole.md)) |
| Generated levels: line, height and camber of the road measured on its asphalt in the full laser survey | HWY 35 and Metcalf rebuilt 2026-12-28, HWY 35 liked by George; Mount Hamilton, Jamison Creek, Old San Marcos and Tuna Canyon rebuilt the same way, waiting for George ([measured roads](city/2026-12-28-measured-roads.md)) |
| Generated levels: curbs from recognized street photos, marker posts by rule in bends, gravel turnouts from the laser ([road edge](city/2026-12-28-road-edge.md)) | Tuna Canyon only, in the road playground 2026-12-28; on beta for George to judge (his yes, 2026-12-28) |
| Generated levels: ranch wire, boards, chain link and gates, from recognized street photos, or by a rule on roads without any ([fences](city/2026-12-29-fences.md)) | On Cowtown and Tuna Canyon; not judged by George yet |
| Generated levels: where a skate event needs hay bales and water walls, found by letting a rider lose it in every corner ([skate event](city/2027-01-02-skate-event.md)) | for beta since 2027-01-02, all ten roads, only for the eye; not judged by George yet |
| Generated levels: high-voltage towers and wires with their real sag, from the laser alone ([power lines](city/2026-12-28-power-lines.md)) | part of every build; George on Old San Marcos, 2026-12-28: "Powerlines look significantly better now" |
| Generated levels: the ground up to 30 m beside the road from the full laser survey, as fine as 1.25 m ([true ground](city/2026-12-28-true-ground.md)) | part of every build; Tuna Canyon, Old San Marcos and Mount Hamilton in the road playground 2026-12-28, George on Tuna and Mount Hamilton: better, on the right track; the final state not judged |
| Generated levels: colors of the ground from aerial photos at half a metre a pixel, on every kind of land; true ground on all seven roads ([aerial ground](city/2026-12-29-aerial-ground.md)) | part of every build; not judged |
| Generated levels: no flat haze sheet 600 m ahead (haze grows with distance), and coarse ground 4 m under the edge of the fine ground against dotted cracks | works on all seven roads, waiting for George ([ground edge](city/2026-12-28-ground-edge.md)) |
| Generated levels: far ground that keeps its ridges, plants fixed to it, bushes and undergrowth thinned out by size on the screen | works on all levels, waiting for George ([far ground](city/2026-12-28-far-ground.md)) |
| Rules for crossings: freeways pass below street bridges, the ground gives way, streets get room | on beta since 2026-12-24: 32 → 7, 248 → 14 and 8 → 3 places, slabs on a street 5 → 1 ([joined freeways](city/roads.md)) |
| Neighborhood rules (cellular automata) where the points are noisy or missing | freeway heights: on beta since 2026-12-24 ([joined freeways](city/roads.md)). Roofs: not tried |

## Open problems
- Until 2026-12-24 a lower freeway on beta broke off where another crosses over it, and railings were drawn as wires. Solved in [joined freeways](city/roads.md), on beta since then.
- Seven places where a freeway still touches a street bridge, and three streets with under 4.3 m of room under a freeway bridge (`node spikes/pointcloud/crossings.mjs roads`).
- A city on other ground cannot stand beside beta's with a line between them.
- Small bumps on some flat roofs; City Hall's dome comes out pointed.
- Over half of the misses sit on steps in height (walls, roof edges).
