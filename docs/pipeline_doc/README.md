# Fog pipeline page

`docs/fog_pipeline.html` is one self-contained page (images inlined) that documents the cloud pipeline stage by stage.

- `gen.py`: makes the figures on the PC (needs the local wind/fog libraries and a beta snapshot).
- `shot.py`: headless viewer screenshots.
- `build.py`: assembles the page from `assets/*.webp`, `facts.json` and the beta snapshot JSON.
- `one_sky.py`: writes the section "The new cloud system" (`one_sky/section.html` and two pictures) into the finished page and its copy `site/v3/pipeline.html`. Needs nothing from the PC. Edit the section there, then run it; after `build.py`, run it again.
