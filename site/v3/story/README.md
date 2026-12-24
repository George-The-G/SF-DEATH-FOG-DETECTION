# How the fog is made (3D story page)

Purpose: a visitor's walk through the fog pipeline on a 3D model of the city. Opened from the picture card at the top of the (i) window and from the game menus, address `/v3/story/`. `img/cover.webp` is that card: a screenshot of the fog step with the text hidden; retake it by hand if the look changes.
It stands on its own: nothing in the live build, the release or the tests uses this folder, so a fault here cannot stop an update. If the model or a file is missing, the page shows its text.

| To change | Edit | Then |
| --- | --- | --- |
| Words, order, camera, what is shown | `content.json` only | `python site/v3/story/tools/build_facts.py` |
| A constant in the pipeline code | nothing here | the same command; it rewrites `facts.json`, or names the sentence whose constant is gone |
| The simulation tables or the example nights | nothing here | `python site/v3/story/tools/make_data.py` (its first lines list the runs; needs the PC's library files) |

`build_facts.py --check` says whether the page is out of date. The commands are run by hand, never by a workflow.

- `story.js` page, controls, labels. `charts.js` drawings beside the text. `model.js` the 3D scene. They hold no pipeline numbers.
- A step's `show`: `build vox wind speed dir cell lattice pins fog (night, low, bands, steer, amount, base) hour play reach sky scan top base cut streets`. Its `view`: bearing, height angle, distance, x, z, y in km.
- Terrain, buildings, fonts and colours come from the app (`../data/`, `../ui/`). Latest-run lines are read from `../live/` in the browser and stay hidden when missing.
- `?no3d` shows the page without the model.
