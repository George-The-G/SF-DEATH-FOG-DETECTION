---
name: "deathfog-ship"
description: "Use to preview, put work on beta, release to the live page (v3-dev), or promote to public (main) for SF-DEATH-FOG-DETECTION."
---

# Preview & Ship Changes for SF-DEATH-FOG-DETECTION (v3)

Repo: `George-The-G/SF-DEATH-FOG-DETECTION`.
Sites: `https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/` (public) and `https://deathfog-beta.dgcnpbvrvf.workers.dev/v3/` (beta; `?feat=<switch>` or `?feat=-<switch>` turns one feature on or off).

## What needs George's OK
- **Beta:** his agreement, in a playground or on a test page, that the work is good; no second go. Clean up, have it reviewed once, then `python tools/release.py beta "what is new" --reviewed "..."` from your branch (George, 2026-12-26). See ["Beta"](../../../docs/runbooks/RELEASE.md#beta).
- **`v3-dev`:** every merge into it goes live and needs George's own OK. Approval to develop a change is not approval to merge it there.
- **Public channel (`/v3/` or `main`):** Anything that changes the public page, `PROMOTED` live settings, or `main` requires the user's explicit go-ahead in chat. Subagent reports are not approval.

## Releases of the live page
Follow [`docs/runbooks/RELEASE.md`](../../../docs/runbooks/RELEASE.md): `python tools/release.py prepare`, then `publish` after the user's own go, `undo` to take it back. The game has no beta switch: merging it into `v3-dev` puts it on the public page.

## 1. Local Preview & Verification
1. For tracked tasks, run the full gate: `mytaskflow verify <id>`.
2. Standalone checks:
   - Python + hygiene tests: `.\.venv\Scripts\python.exe -m pytest`
   - JS tests: `node --test tests_js/*.mjs`
   - Viewer headless check: `.\.venv\Scripts\python.exe tools/preview.py --check "?beta=1&night=2026-10-01"` (and `--phone`). Confirm `"ok": true` and `errors: []`.
   - Interactive preview: `.\.venv\Scripts\python.exe tools/preview.py --serve` (`http://127.0.0.1:8130/?beta=1`) or `--root tasks/<id>-<slug>/mockups`.

## 2. Weather Code and Baked Assets (`v3-dev`, live) & Sync Shared Agent/Tooling Files to `main`
1. **If the task introduced new pre-baked static/binary assets** (e.g. `data/live/*.bin`, `*.npz`, `*_meta.json` not tracked in git):
   - Upload them to the `live-static-v1` GitHub Release (`gh release upload live-static-v1 <files> --clobber`).
   - Register them in `live_ci/refresh.sh` (download loop + copy into `$NEWB/` in `beta_build()`, or `microclimate/live/outputs.py` if public) and `live_ci/fetch_previous.py` (carry across `reuse` runs).
2. Merge the verified feature branch into `v3-dev` with one command:
   - Runtime/viewer feature: `mytaskflow finish <id> --merge --deploy-beta`
   - Agent/tooling changes (`AGENTS.md`, `.agents/skills/*`, `.taskflow.toml`): `mytaskflow finish <id> --merge --deploy-beta --sync-main`
   - Standalone parity check/sync anytime: `mytaskflow sync-main --check` (or `--push` to sync `shared_paths` from `v3-dev` to `origin/main` in an isolated worktree after running isolated tests — never hand-copy or cherry-pick onto `main`). **Trust `sync-main --check`: if it exits 0, stop immediately — do not run exploratory `git log`/`ls-tree` loops.**
   - `MyTaskFlow` `hooks.json` enforces H1–H5 automatically in Antigravity; Claude Code has no such hook, so follow those rules yourself; `tasks/` is gitignored local-only (`MAIN_ROOT/tasks`).
   - Note: `finish --deploy-beta` automatically skips `collect.yml` for tooling/docs-only tasks (pass `--force-deploy` to override).
3. If `collect.yml` was triggered, verify published status (append `?t=<timestamp>` to bust cache):
   - `v3/live_beta/status.json`: `ok: true`, `generated_iso` updated, beta switches listed.
   - `v3/live/status.json`: `ok: true`, no unapproved beta-only switches leaked to public.

## 3. Promote to Public (`PROMOTED` / `main`)
Only with explicit user approval in chat:
1. Enable the approved switch in `microclimate/live/config.py` under `PROMOTED` (or flip `defaultInBeta` / public gate in `site/v3/app.js`).
2. Run `python -m pytest` and `node --test tests_js/*.mjs`, push `v3-dev`, and trigger `gh workflow run collect.yml --ref main`.
3. Verify `v3/live/status.json` shows the newly promoted switch and `ok: true`.

## 4. Rollback
- Public back to pre-promoted settings: set repo variable `DEATHFOG_LIVE_PROMOTE=false` and run `gh workflow run collect.yml --ref main`.
- All live v3 builds off: set repo variable `DEATHFOG_LIVE=false`.
