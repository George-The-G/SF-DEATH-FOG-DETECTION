# Research journal: fog and city algorithms

Purpose: What has been tried, what runs where, and why, so that the best version of the surveyed solutions is the one running.
Status: current
Last verified: 2026-12-23

- [`fog.md`](fog.md): fog and clouds. Current best and map of the solution space.
- [`city.md`](city.md): world geometry. Current best and map of the solution space.
- [`animation.md`](animation.md): skater animation. Current best, full move audit, expected-move coverage, and roadmap.
- `fog/`, `city/`, `animation/`: one file per experiment.

**Read** the topic file before you start, so that you do not repeat a dropped idea without a new reason. Open an entry only when its row matters to you.

## Playground variants
The journal and the playgrounds go hand in hand (George, 2026-12-23). Every variant in a playground has one entry with the same id: `fog/<id>.md` or `city/<id>.md`. The block at its top is one `key: value` per line, and the playground takes its explanation from it, so the text exists once. After editing a block, run `node tools/play/journal.mjs`: it checks every block and writes `site/v3/play/notes.json`, which is committed (the check on a pull request fails if it is stale; release pull requests and local test runs skip that test). A missing or broken entry may stop a playground build, never a live or beta update. To open the cloud playground on a variant: `?beta=1&play=clouds&a=<id>` (once PR 165, merged into the side branch, is released).

`score` is what was measured and `looks` is how it looks to George. Neither outranks the other by itself: a variant he prefers is not dropped on its score without telling him.

## Add an experiment
1. A new playground variant: copy [`TEMPLATE.md`](TEMPLATE.md) to `fog/<id>.md` or `city/<id>.md`. Anything else: `fog/YYYY-MM-DD-short-name.md` or `city/...`, without the block. One file each, so two branches never edit the same lines.
2. Write it up whether it worked or not. Commit it with the work it describes; a failed experiment with no code still gets its entry in a PR.
3. In the topic file, add or change **your row** in the map, and change "Current best" only when what runs somewhere has changed. These are the only shared lines.
4. When George reacts, or the decision changes later, add a dated line under "Reaction and decision" and bring `looks`, `status` and `decision` up to date. Do not rewrite what was measured.

## Rules
- Write "not measured" rather than filling in a number. Say how a number was measured (which data, which machine). A software renderer compares techniques with each other; it does not give device speeds.
- Label George's words as his, and your own judgment as judgment.
- "Dropped" needs a reason. "Dropped without a test" says so.
- Try fog and geometry changes in the playground first ([`../PLAYGROUNDS.md`](../PLAYGROUNDS.md)).
