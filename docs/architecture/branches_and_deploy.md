# Branches and Deployment Architecture

Purpose: Document how GitHub Actions builds and deploys both the public site and the beta v3 viewer across branches.
Status: current
Last verified: 2026-12-26

---

## 1. The Two-Branch Deploy Model (`main` + `v3-dev`)

Scheduled GitHub Actions workflows always execute the workflow file on the default branch (`main`). Death Fog uses a deliberate split between `main` and `v3-dev`:

| Branch | Role | What Lives Here |
|---|---|---|
| `main` | **Deploy Controller & v2 Host** | `.github/workflows/collect.yml` (two crons: `*/10 * * * *` for v2 station status, `7,37 * * * *` for the v3 live build), v2 `deathfog/` collector, and `run.py`. |
| `v3-dev` | **Active Production & Beta Code Trunk** | `site/v3/` (the 3D viewer and `pipeline.html`), `microclimate/` (wind/fog simulation and live pipeline), `live_ci/` (`refresh.sh`), `edge/`, and `docs/`. |
| `data` | **v2 State Service Branch** | Single force-pushed commit holding SQLite station state and the 30-day baseline (`scripts/state_restore.sh`, `scripts/state_save.sh`). Never touch manually. |
| `live-archive` | **v3 Run Archive Branch** | Historical live build snapshots and verification records. Never reorganize. |

### How Every Deploy Works
1. Every 10 minutes (`*/10 * * * *`), `collect.yml` runs on `main`:
   - Restores v2 state from `origin/data`.
   - Runs `python3 run.py collect` and `python3 run.py site` (writes v2 HTML into `site/`).
   - Saves v2 state back to `origin/data`.
2. Next, in the same job, `collect.yml` fetches `origin/v3-dev` and overlays `site/v3`, `live_ci`, and `microclimate`:
   ```bash
   git fetch --depth=1 origin v3-dev
   git archive FETCH_HEAD site/v3 | tar -x
   git archive FETCH_HEAD live_ci microclimate | tar -x
   ```
3. On the `7,37 * * * *` cron (or manual `workflow_dispatch`), it downloads/caches the static tables from GitHub Release `live-static-v1` and runs `bash live_ci/refresh.sh build`. On the intermediate 10-minute ticks, it runs `bash live_ci/refresh.sh reuse` to carry forward the latest live output.
4. Finally, `actions/upload-pages-artifact` uploads `site/` (which contains both v2 at `/` and v3 at `/v3/`) and deploys to GitHub Pages. Additionally, Cloudflare R2 (`deathfog-live`) and Cloudflare Workers (`edge/`) host 5-minute GOES/fog5 and bus proxy assets.

---

## 2. Public vs. Beta (`?beta=1`)

- **Public (`/v3/`)**: Runs `live_ci/refresh.sh build` with `--promoted` (controlled by repo variable `DEATHFOG_LIVE_PROMOTE`, default `true`), writing to `site/v3/live/`.
- **Beta page ([own address](../../edge/beta/README.md))**: the side branch `claude/project-thread-3tee9c`, published by `.github/workflows/beta.yml` to Cloudflare after every merge. `/v3/?beta=1` forwards to it.
- **Beta weather**: Built alongside public using `microclimate.live.config.BETA` switches (`fog3d`, `fog_base`, `fog_travel`, `top_fusion`, `fog_lid`, `fog_base_2d`, `tile_from_3d`, `goes5`, `wind_east`), writing to `site/v3/live_beta/`.

---

## 3. Emergency Rollback Switches (No Code Change Needed)

In GitHub **Settings > Secrets and variables > Actions > Variables**:
- `DEATHFOG_LIVE_PROMOTE = false` — Rolls the public `/v3/` build back to pre-promoted layer settings.
- `DEATHFOG_LIVE = false` — Disables the v3 live Python build step completely while keeping the static viewer and v2 status page deploying.

---

## 4. Releasing and Rolling Back the Game

The game (`site/v3/city/`, `site/v3/game/`) is built on the side branch `claude/project-thread-3tee9c` and goes live when that branch is merged into `v3-dev`. How to publish, check and undo: [`../runbooks/RELEASE.md`](../runbooks/RELEASE.md).

- `.github/workflows/release.yml` lives on `v3-dev`, not `main`. It tests pull requests into `v3-dev`, and after a merge into `v3-dev` it starts `collect` and checks the live page. It never merges anything.
- `live_ci/stamp_version.py` gives every script, style and game data file one shared `?v=`, so a visitor never mixes two releases, and writes `version.json`, which the (i) pop-up shows.
- `site/v3/fresh.js` compares `version.json` with a page's own `?v=` when somebody comes back to it: the Overworld loads the newer version at once, a level after 10 minutes away and never out of a run or an event.
- `main`, `data` and `live-archive` are not touched by a release or an undo, and the weather data keeps updating.
- GitHub Pages sends `max-age=600`, so a phone can show the old page for up to 10 minutes after a deploy.
- Online play: off until a player turns on "Online" under Pause. Its server is on Cloudflare and is published by the same merge into `v3-dev` ([server/cloud/README.md](../../server/cloud/README.md)).
