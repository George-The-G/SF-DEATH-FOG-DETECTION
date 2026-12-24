# Death Fog: rules for AI agents

**`main` is not where work happens.** It runs the collector, which copies the live page from `v3-dev`. The files here are old.

Before doing anything else:

```
git fetch origin v3-dev
git show origin/v3-dev:AGENTS.md
```

Then work from `v3-dev`, following that file.

- Nothing merges or pushes into `v3-dev` or `main` without George's own go, each time.
- Never force-push.
- Never run `git clean -fdx` or `git clean -fdX`: `data/` and `_archive/` are ignored folders inside the repo root on George's PC.
