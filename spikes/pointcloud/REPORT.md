# Spike: city geometry from the USGS point cloud

Purpose: Can laser points plus open map footprints become small, game-ready buildings by algorithm?
Status: spike, disposable. Nothing on the site uses it.
Last verified: 2026-12-23

This is the first spike only. Later experiments, `city.py` and the whole-city numbers are in [RESEARCH.md](RESEARCH.md).

Source: USGS `CA_SanFrancisco_1_B23` (public EPT on AWS, 13.1 billion points). Only ground is labelled; buildings and trees are not, so the DataSF footprints say what is a building.

Each building is fitted as a tree of straight cuts whose leaves are flat, gable, hip or sloped roof pieces. Loss = height error (cut off at 2 m) + price x bytes. The pruned tree is the file format; stopping higher in the tree is the coarser level of detail.

| 500 m square | Way | Bytes per building | Roof area within 0.5 m |
|---|---|---:|---:|
| Alamo Square | today (`buildings.bin`) | 7.8 | 13% |
| | program, price 1 | 18.2 | 88% |
| | simplified mesh, 150 triangles | 263 | 88% |
| Downtown | today | 7.8 | 34% |
| | program, price 1 | 40.5 | 78% |
| Sunset | today | 7.8 | 30% |
| | program, price 1 | 9.9 | 92% |
| | simplified mesh, 50 triangles | 93 | 93% |

Sizes are after brotli. Accuracy leaves out cells under leaves and says nothing about walls. Downtown has no fair mesh row: the simplifier stalled there. Octree depth 8 (45 MB per square, 16 points per m2) gives 86% at Alamo Square against 88% for all points.

Run, for one square (needs numpy, scipy, numba, laspy, lazrs, shapely, pyproj, brotli, pillow, fast-simplification; `measure.py` also needs node with `meshoptimizer` beside a copy of `enc.mjs`):

```
python fetch.py --lat 37.7764 --lon -122.4335 --maxdepth 8 --out <data>/spikes/pointcloud/alamo
python grids.py <dir> && python fit.py <dir> && python measure.py <dir> <folder with enc.mjs> && python export.py <dir> "Alamo Square" alamo.json
```

Then serve `compare.html` as `index.html` beside the JSON files.

## Photos, curbs and freeways (quick checks)

- Roof color: one middle color for 283 roofs at Alamo Square from the 0.6 m USGS aerial photo, with no hand work. Only 12% are clearly colored; most roofs are grey.
- Curbs: along 2.7 km of the city's curb lines (DataSF `emxt-b6yg`), 86% of the length shows a step of 7 to 25 cm in the ground points, middle value 11 cm. Rough check, one square.
- Freeways: decks are labelled (class 17). The 101/280 interchange has 155,000 deck points at depth 8, and each ramp reads as its own ribbon with its height. What is under a deck is not seen.
