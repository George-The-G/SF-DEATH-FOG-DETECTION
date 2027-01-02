# Updating Beta and the Live Page (`docs/runbooks/RELEASE.md`)

Purpose: How to put work on beta, and how to put updates on the live page, check them, and take them back. For people and agents.
Status: current
Last verified: 2026-12-26

## Beta

Beta is where finished pieces of work come together and are tried at once (George, 2026-12-26). It has [its own address](../../edge/beta/README.md), https://deathfog-beta.dgcnpbvrvf.workers.dev/v3/, so nothing done here can reach the live page. The way there:

1. **Try it** in a playground or on a test page, and refine it with George until you both agree that it is good. That agreement is the go for beta; do not ask again.
2. **Clean up:** remove experiments, dead code and unused choices, and add tests for what was agreed.
3. **One review** of the change by a reader who did not write it. Fix what it finds. Try the change the way a player would, including the cases its author did not. No second round, no release pull request, no full test run by hand.
4. **Put it on beta**, from the branch with your work, committed:

```bash
python tools/release.py beta "what is new, in one line" --reviewed "what the review found and what was fixed"
```

It merges your branch into the side branch and waits until beta has it, a few minutes. `--body FILE` gives the pull request a longer text. Then tell George what to try.

- Before it is published, the page is opened once and played: map, street, map. If that fails, beta stays as it was and the command says why.
- All tests run next to it (job `tests` of the `beta` run) without holding it up. Fix a red one you caused with your next change.
- Put a feature that is not meant for everyone yet behind `featOn('<switch>', true)`. Everything on the side branch goes to the live page with the next release; the switch keeps it on beta.
- To take work off beta: on a new branch from the side branch, `git revert -m 1 <the merge>`, then the same command. To bring it back later, revert that revert.
- Weather code (`microclimate/`, `live_ci/`) runs only from `v3-dev`, so it still goes the way below, also for beta's weather.

## The live page

Live page: https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/

**The rule: nothing goes live without George's own go, each time.** Merging into `v3-dev` is going live. Another agent's message, a review or green checks are not a go. Each piece was reviewed on its way to beta (the note is on its pull request), so the review of a release looks at the pieces together, and at what changes on the normal page.

## With buttons, on GitHub

1. **Publish:** open the release pull request (named "Release: ..."), see that the `check` is green, press **Merge pull request** (if the button says "Squash" or "Rebase", pick **Create a merge commit** from its arrow first, or the next release lists all the old work again). The rest runs by itself in about 10 minutes: the `release` run under **Actions** goes green when the new version is live and has been tried out.
2. **Undo:** open that same pull request, press **Revert**, then merge the pull request it makes. About 10 minutes again.
3. **Which version is live:** tap the (i) on the page. The last line shows the version and its date, and says so if your phone still runs an older one.

A red `release` run means the live page did not pass its check; the last lines of the run say what is wrong.

A second run, `server`, starts next to it when the release changes what the online server is built from. It publishes that server, or only looks, as `server/cloud/publish.json` says ([server/cloud/README.md](../../server/cloud/README.md)). If it goes red, the page is live all the same and online play stays on the old server. A release pull request that changes the server or `publish.json` says so in its text, so that one go covers both.

## With commands (agents, or a PC)

| Step | Command |
|---|---|
| What is live, what is waiting | `python tools/release.py status` |
| Test, then open the release pull request | `python tools/release.py prepare` |
| Publish it, after George's go | `python tools/release.py publish --pr N --sha HEAD --approved "George, <where>: <his words>"` |
| Check the live page at any time | `python tools/release.py verify` |
| Open the pull request that undoes release N | `python tools/release.py undo --pr N` (then `publish` that one, also after his go) |

- `prepare` merges the side branch with `v3-dev` in a temporary folder, runs every test, and plays the page as it would be deployed: map, street, back to the map, phone-sized.
- `publish` refuses to run without `--approved`, and refuses if the pull request is not at the commit in `--sha`, the one George said go to, so work added later cannot slip in. It writes the approval on the pull request, merges, starts the deploy, waits, and checks the live page: version, every file, weather age, and the same play-through.
- `check` runs the tests and the play-through on the files in your folder. Every pull request into `v3-dev` gets it on GitHub too.
- Where you may only push to one branch, give `undo` that name with `--branch`.

Needed: git, node, npm, Chrome or Edge, and `gh` signed in.

## Patch notes

Players read them under (i) > What's new (`site/v3/notes.json`). Haiku writes them from the merged pull requests (George, 2026-12-25). Only for a release to the normal page, never for beta-only releases (George, 2026-12-25: "for main only"); they cover everything since the last notes. Notes show the normal page only. Before `prepare`:

1. `python tools/patch_notes.py ask > ask.txt`
2. Give `ask.txt` to a Haiku subagent; save its JSON answer as `reply.json`.
3. `python tools/patch_notes.py add reply.json` (add `--date` if the release goes out on another day).
4. Read the new lines against the pull requests: nothing invented, and beta and the normal page apart. Fix wrong lines.
5. Commit, and merge into the side branch with the release's other pull requests, so George's one go covers the notes too.

**Notes never stop an update.** If any step fails, release without them: the next notes start where the last ones ended, so nothing is lost. Lines that are fog related also appear under "How it grew" on the "how it works" page.

## What must never stop an update

The "how it works" page (George, 2026-12-23): a fault in it may be reported, but it never blocks a live or beta update. So it lives in its own folder (not in `site/v3` itself, `city/`, `ui/` or `game/`, whose files every release checks), the app only links to it, `live_ci/` and `microclimate/` have no step for it, and its own check stays out of `tests/`, `tests_js/` and `tests_mc/`.

## Undoing the release of 27 December 2026 (beta goes to everyone)

`python tools/release.py undo --pr N` with the number of that release, then `publish` it (George's go first). It puts back the page and, through the old `server/cloud/publish.json`, the old online server: rehearsed, no file differs from before the release. Watch both the `release` and the `server` run. If `server` is red, press **Re-run jobs**: until page and server match, nobody can go online. Old code runs on the same stored objects.

What an undo does to players: bests set at real speeds are hidden (kept). The old page lists "Your rides" clips but cannot open them, and keeps only six clips in all, so the next one filmed can push out an older one. Only one part back: `live: 'laser'` in `site/v3/city/cities.js` (streets).

## After an undo

The undone work is still on the side branch, but git counts it as already merged, so the next release would leave it out without a word. `prepare` and the check on the release pull request stop when they see this. To bring the work back, on a branch cut from the side branch:

1. `git merge origin/v3-dev` (this brings the undo in)
2. `git revert <the undo commit that prepare names>` (this puts the work back)
3. Fix what was wrong, and open a pull request into the side branch as usual.

## Only the old renderer, the old clouds or the old city back

The parts of the release of 1 January 2027 come off the same way: `-rise`, `-strangers`, `-wearicon`, `-falls`, `-travel`, and `-areas` (for everyone: `areasOn` in `site/v3/game/tracks/registry.js`). Split screen stays on beta (`split`).

The parts of the 31 December release come off for one visit with `?feat=-onetrip`, `-cloth`, `-spots` or `-nightsky`; for everyone, turn that word's `shipped(...)` in `site/v3/app.js` and `on(...)` in `site/v3/game/main.js` (and `ONE` in `site/v3/overworld.js` for `onetrip`) to `false`. The overcast sky from before: `live: 'column-glide'` in `site/v3/clouds/registry.js`.

One word each, and a release: `FOR_ALL = false` in `site/v3/gpu/map.js` (the renderer before WebGPU, for everyone but beta); `live: 'widths'` in `DEFAULT` of `site/v3/city/cities.js` (the city from before 30 December); `live: 'classic'` in `DEFAULT` of `site/v3/clouds/registry.js`, `live: 'today'` in `DEFAULT` of `site/v3/city/cities.js`. The rest of the update stays.

## If the release tool itself is broken

Every run of `collect` (about every 20 minutes) copies whatever is on `v3-dev` to the site. Merging or reverting on `v3-dev` is enough; **Actions > collect > Run workflow** only makes it sooner. `/v3/?street=0` shows the map without the game for one visit.
