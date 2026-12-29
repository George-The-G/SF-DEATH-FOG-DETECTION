# Death Fog — Current Status & Engineering Backlog (`STATUS.md`)

Purpose: Single source of truth for current deployment state, recently completed work, and open engineering items.
Status: current
Last verified: 2026-12-23 (one sky, H2, H3); rest 2026-11-18

---

## 1. What Is Live Today

- **Public v2 Status Page (`/`):** Running on a 10-minute schedule from `main`, storing state on the `data` branch.
- **Public v3 3D Viewer (`/v3/`):** Rebuilt every 30 minutes (`7,37 * * * *`) using code copied from `v3-dev` with `--promoted` layers (`DEATHFOG_LIVE_PROMOTE=true`). Since 2026-12-23 (George's approval) `config.PROMOTED` contains `FOG_SET`: the clouds below (guides 01 to 09, 13 and One sky) are on the public page too. Undo: take `**FOG_SET` out of `PROMOTED`, nothing else.
- **Beta v3 3D Viewer (`/v3/?beta=1`):** Runs alongside the public build using the full `microclimate.live.config.BETA` stack:
  - **Guides 01–04:** 4-band 3D fog tracer (`live_tracer3d.npz`, `kd=20, kdv=8`, 20m walls wind library) and 3D GPU ray-marched voxel fog (`fog3d_<fff>.png`, `site/v3/fog2.js`, `fog3dview.js`).
  - **Guide 05:** Cloud base / floor height model (`fogbase.py`, `fog_lid`, `fog_base_2d`, `tile_from_3d`).
  - **Guide 06:** Multi-source fog top fusion (`topfusion.py`: RRFS profile + Oakland sounding + GOES-18 CTH + airport ceilings).
  - **Guide 07 & 09:** 5-minute GOES-18 low-cloud macro deck (`goes5.py`, `macro.js`) with surrounding terrain kept visible when zoomed in.
  - **Guide 08:** 5-minute fog advection & time-smoothed travel (`travel.py`, `fog5.py`, `SMOOTH_SIGMA=2.5`, `HOURLY_MIX=0.3`).
  - **One sky (2026-12-23):** wide clouds and city fog from one field of satellite cloud water, moved by the terrain-aware wind and shared out by the wind simulation, drawn in one pass without a repeating pattern ([`docs/fog/one-sky.md`](fog/one-sky.md)). Takes the place of guides 07 to 09 in the picture; they remain the fallback.
  - **Column march (live since 2026-12-25):** the same clouds drawn without random steps, with round puffs and a fog menu of two settings. `?beta=1&oldclouds=1` shows the old drawing. Since 2026-12-24 drawn on every frame, with a haze near the street that follows humidity and rain ; since 2026-12-25 "Weather haze and smooth motion" ([journal](journal/fog/column-glide.md)). To change it for everyone (needs George's approval), change `DEFAULT` in `site/v3/clouds/registry.js`. Speed on a real phone is not measured.
  - **Laser city (live since 2026-12-25):** buildings, streets, freeways, trees and wires fitted to laser points ([journal](journal/city.md)). Back to the old city: `DEFAULT` in `site/v3/city/cities.js`. On the normal page the Online button opens the page again in the old city with `?city=today`, and turning it off goes back; on beta one plays online in the city one sees (since 2026-12-29).
  - **Skater key frames (beta only):** 57 more riding poses and 11 more on foot, so that jumps, flips, grabs, landings and standing still have movements of their own ([`docs/game/ANIMATION.md`](game/ANIMATION.md), "Key frames"). The torso leans into every turn, too. `?beta=1&feat=-poses` leaves it all out. Speed on a real phone is not measured.
  - **New skater (beta only):** the player's slides, balance, pushing, flips and falls come from physics, and the body is posed by rules instead of key poses ([`REPLACE.md`](../spikes/active_rider/REPLACE.md)). Online play works with him, on a server of beta's own (`deathfog-relay-beta`, [`server/cloud`](../server/cloud/README.md)). `?beta=1&feat=-newskater` brings the other skater back. Not tried on a real phone.
  - **Real speeds for everyone** (George, 2026-12-27): the Physics switch is gone; every skater, online too, rides with real speeds. Scripted riders finish the hill runs; they go about half again as fast on open hills. Not tried on a real phone.
  - **Camera options for clips (beta only):** lens, fixed or auto zoom, following the skater or not, and how far they may drift, under Camera on the clip screen ([`docs/game/CONTRACTS.md`](game/CONTRACTS.md), "Clips"). `?beta=1&feat=-clipcam` leaves them out. Not tried on a real phone.
  - **Guide 10:** Cloudflare R2 (`deathfog-live`) & Workers (`edge/bus-proxy` with D1 GPS log binding, `edge/cron-trigger`).
  - **Guide 13:** Sky layers table & cloud-deck separation (`skylayers.py`, `site/v3/sky.js`, Fog Lab switch).
  - **Pipeline Explainer:** Interactive stage-by-stage technical atlas live at `/v3/pipeline.html` (linked from the `(i)` popup, source in `docs/fog_pipeline.html` and `docs/pipeline_doc/`).

---

## 2. Active Engineering Backlog

### A. Pipeline Discrepancies ([`docs/PIPELINE_DISCREPANCIES.md`](PIPELINE_DISCREPANCIES.md))
Audited while building `pipeline.html`:
- **H1 (FIXED on `v3-dev` 2026-11-18):** Merged `wind-cube-check` / `claude/project-thread-87g86t` solver fixes (`microclimate/wind.py` private Warp kernel cache, free-slip sea, fixed-pressure outlet) into `v3-dev`.
- **H2 (Open — Guide 12 5m Street Wind; beta only):** The public page keeps the first tables' street wind with its 5 m correction (`PROMOTED["street_wind_refined"]`); its street wetness stays within 1.3 points (mean) of what it was. With the walls table's own street wind a foggy August run had 21 % instead of 27 % of the street hours wet, with a local wind about a third as strong (median). Beta `live_static.npz` currently has `rel_wind = 1` everywhere because old `corr_bldg` was computed against the pre-walls 20m wind field. Full 5m refinement across directions was not run yet due to GPU cost and the need for inflow/nesting checks first (see [`docs/reports/REPORT-20261116T075144-8343.md`](reports/REPORT-20261116T075144-8343.md) and [`docs/sim/STREET5M_VALIDATION_2026-11-16.md`](sim/STREET5M_VALIDATION_2026-11-16.md)).
- **H3 (FIXED 2026-12-23):** on the walls tracer every street counted as fully fog-exposed (`TRACER_REF = 0.03`, median 0.27). `wetness.table_tracer_ref` now sets the reference per table so that the city's mean exposure stays 0.89 (0.312 on the walls table: 5th to 95th percentile of exposure 0.73 to 1.0 instead of 1.0 everywhere). The first table keeps 0.03, bit for bit.
- **H4 (FIXED on `v3-dev` 2026-11-18):** Updated `microclimate.toml` to specify `eddy_diffusivity_m2s = 20.0` and `eddy_diffusivity_v_m2s = 8.0`.
- **H5 (FIXED on `v3-dev` 2026-11-18):** `fog5` 2D tiles now apply the cloud floor/lid (`w3[0]` from `fogbase` + `lid_weight`), and `travel.smooth_blend` tapers into the hourly `amps` reference at window boundaries (`WINDOW_TAPER_FRAMES = 6`). Also fixed the macro cloud-top height decode (`GOES_TOP_MAX_M = 2040.0`) and downward ray intersection in `site/v3/macro.js` (see [`docs/fog/CLOUD_PIPELINE_FIX_PLAN.md`](fog/CLOUD_PIPELINE_FIX_PLAN.md)).

### B. Guide 14 — Fog Advection & Forecast Extension ([`docs/fog/guide-14-plan-v2.md`](fog/guide-14-plan-v2.md))
- Diagnose and fix "fog appearing from nowhere" when stepping across the observed-to-forecast boundary, and evaluate extending 5-minute `fog5/` tiles to 12–24h forecast windows.

### C. Voxel Ray-March Grid Artifact Fix ([`docs/fog/grid-artifact-diagnosis.md`](fog/grid-artifact-diagnosis.md))
- Option F2 shader fix in `site/v3/fog2.js`: clamp column-top ray skipping (`tE`) to the point where descending rays enter `colTop`, eliminating the 320m occupancy lattice pattern in steep/top-down views.
