# Research journal: fog and city algorithms

Purpose: What has been tried, what runs where, and why, so that the best version of the surveyed solutions is the one running.
Status: current
Last verified: 2026-12-23

- [`fog.md`](fog.md): fog and clouds. Current best and map of the solution space.
- [`city.md`](city.md): world geometry. Current best and map of the solution space.
- `fog/`, `city/`: one file per experiment.

**Read** the topic file before you start, so that you do not repeat a dropped idea without a new reason. Open an entry only when its row matters to you.

## Add an experiment
1. Copy [`TEMPLATE.md`](TEMPLATE.md) to `fog/YYYY-MM-DD-short-name.md` or `city/...`. A new file per experiment, so two branches never edit the same lines.
2. Write it up whether it worked or not. Commit it with the work it describes; a failed experiment with no code still gets its entry in a PR.
3. In the topic file, add or change **your row** in the map, and change "Current best" only when what runs somewhere has changed. These are the only shared lines.
4. When George reacts, or the decision changes later, add a dated line under "Reaction and decision" in the same entry. Do not rewrite what was measured.

## Rules
- Write "not measured" rather than filling in a number. Say how a number was measured (which data, which machine). A software renderer compares techniques with each other; it does not give device speeds.
- Label George's words as his, and your own judgment as judgment.
- "Dropped" needs a reason. "Dropped without a test" says so.
- Try fog and geometry changes in the playground first (`docs/PLAYGROUNDS.md`, which arrives with PR 165).
