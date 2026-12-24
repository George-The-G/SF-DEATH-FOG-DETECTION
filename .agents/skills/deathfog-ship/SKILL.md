---
name: "deathfog-ship"
description: "Use to preview, release to beta or public, or roll back SF-DEATH-FOG-DETECTION."
---

# Preview and release (v3)

Public page: https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/. Beta: the same with `?beta=1`, or `?beta=1&feat=<switch>` for one feature.

## The rule

Every merge into `v3-dev` needs George's own go, each time, beta-only changes included. [docs/runbooks/RELEASE.md](../../../docs/runbooks/RELEASE.md) has the commands: `python tools/release.py status`, `prepare`, `publish` (only after his go), `verify`, `undo`.

## Before asking for a go

1. Run the tests in [AGENTS.md](../../../AGENTS.md), including `tests_mc/`.
2. Check the page: `python tools/preview.py --check "?beta=1&night=2026-10-01"`, then again with `--phone`. Expect `"ok": true` and `errors: []`.
3. New pre-built files that git doesn't track (`data/live/*.bin`, `*.npz`, `*_meta.json`):
   - Upload them to the `live-static-v1` GitHub release (`gh release upload live-static-v1 <files> --clobber`). This changes what the next weather run downloads, so say so when you ask for the go.
   - Register them in `live_ci/refresh.sh` (the download loop, and copy into `$NEWB/` in `beta_build()`, or `microclimate/live/outputs.py` if public) and in `live_ci/fetch_previous.py`.

## After publishing

If the weather build ran, check the published status, adding `?t=<timestamp>` to skip the cache:

- `v3/live_beta/status.json`: `ok: true`, `generated_iso` updated, beta switches listed.
- `v3/live/status.json`: `ok: true`, no beta-only switch leaked to public.

## Promoting a beta feature to public

Only with George's explicit go. Enable the switch under `PROMOTED` in `microclimate/live/config.py` (or set `defaultInBeta` or the public gate in `site/v3/app.js`), release it as above, then check `v3/live/status.json` shows it.

## Rolling back

- A whole release: `python tools/release.py undo --pr N`, then `publish` that pull request after his go.
- Public back to the settings before promotion: repo variable `DEATHFOG_LIVE_PROMOTE=false`, then `gh workflow run collect.yml --ref main`.
- All live v3 builds off: repo variable `DEATHFOG_LIVE=false`.

These repo variables change the live page, so they need George's go too.
