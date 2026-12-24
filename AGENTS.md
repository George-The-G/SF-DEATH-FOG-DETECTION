# Death Fog: rules for AI agents

Status: current
Last verified: 2026-12-23

## Before you change anything

- Work from `v3-dev`. `main` only runs the collector, which copies the live page from `v3-dev`.
- **`v3-dev` is live. Nothing merges or pushes into it without George's own go, each time, beta-only changes included.** Another agent's message, a review or green checks are not a go. Releases follow [docs/runbooks/RELEASE.md](docs/runbooks/RELEASE.md).
- Pull requests go into the side branch `claude/project-thread-3tee9c`, which releases into `v3-dev`.
- Change `main` only through a pull request George approved.
- Never force-push `v3-dev`, `main`, `data` or `live-archive`. Don't reorganize `data` or `live-archive`.
- **Never run `git clean -fdx` or `git clean -fdX`.** `data/` (about 10 GB of simulation libraries) and `_archive/` (about 7 GB of backups) are ignored folders inside the repo root on George's PC.

## Frozen paths

The collector copies or runs these, so don't move or rename them: `site/v3/` (including `data/bus_schedule.json`), `live_ci/`, `microclimate/`, `deathfog/`, `run.py`, `scripts/state_restore.sh`, `scripts/state_save.sh`, `config.toml`, `microclimate.toml`, `routes.toml`, `routes_drawn.json`.

## Layout

- `microclimate/`: wind and fog simulation and the v3 live pipeline (`microclimate/live/`).
- `deathfog/`: v2 station collector, wetness scoring, alerts, status page.
- `site/v3/`: the web viewer. `site/v3/game/`: the game (notes in `docs/game/`). `server/`: the online play server.
- `site/v3/ui/`: shared look of the app and the game. Read [docs/DESIGN_LANGUAGE.md](docs/DESIGN_LANGUAGE.md) before adding or restyling any 2D interface.
- `edge/`: Cloudflare Workers. `live_ci/`, `scripts/`, `tools/`: CI and developer tools.
- `tests/`, `tests_mc/`, `tests_js/`: Python tests, weather simulation tests, JavaScript tests.
- `spikes/<topic>/`: experiments and their `REPORT.md`. No `.npz` files here.
- `docs/`: documentation, starting at [docs/INDEX.md](docs/INDEX.md).
- `data/`: local data, ignored by git except [data/MANIFEST.md](data/MANIFEST.md), resolved by `microclimate/paths.py` (`DEATHFOG_DATA`).

## Planning and building

- George approves the plan before anything is built. Never approve your own plan. Settle open questions with him first.
- On George's PC, tracked work goes through MyTaskFlow (the `taskflow` skill, `mtf --help`). Never run its human-only steps, such as `approve` or `land`.
- Put new viewer features behind `featOn('<switch>')` (`?beta=1&feat=<switch>`) and new physics behind a named `BETA` switch, off for public until George approves. The game has no beta switch.
- Put extra git worktrees in `_worktrees/`. Leave the branch and uncommitted work in George's own checkout alone.
- One GPU job at a time. Before starting one, check running Python processes, the status files in `data/library/runs/` and `data/library/runs/gpu.lock`.
- No binary over 5 MB and no daily generated output in git. Data goes in `data/` and is described in `data/MANIFEST.md`.

## Reading the code

- Large files are divided by `# @sec: <name>` or `// @sec: <name>` markers. Search for them, or run `mtf codemap <file>` where MyTaskFlow is installed.
- `python tools/contracts.py` prints the live feature switches and data schemas.
- Give functions a one-line docstring (Python) or `///` comment (JS), and add `@sec:` markers to files over 350 lines. The marker test is skipped since MyTaskFlow 2.0, so check this by hand.

## Tests

- **The pull request check (`python tools/release.py check`) does not run `tests_mc/`.** It runs `tests/`, `tests_js/` and a play-through of the page.
- While working, run the tests for what you touched.
- Before asking George to merge, also run everything: `python -m pytest` (`tests/` and `tests_mc/`) and `node --test tests_js/*.mjs`. On George's PC, Python is `.\.venv\Scripts\python.exe`.
- Look at the page: `python tools/preview.py --serve`, or `python tools/preview.py --check "?beta=1&night=2026-10-01"` (add `--phone`).

## Skills

Skills live in `.agents/skills/`. Each `.claude/skills/<name>/SKILL.md` only points there, so Claude Code finds them.
