# Agent brief: skate code

Skate mode was removed on 2026-12-23. [README.md](README.md) says what is left: `site/v3/skate.js` and `skate.css` still drive the buses you follow.

- Never change wetness, fog, sky, bus or data-build code from a skate task. This code only reads shared state (`G`, `wetNow`, `terrainH`, building data).
- Test: `node site/v3/tools/skate_test.mjs` (needs only Node).
- UI changes (buttons, layout) need George's confirmation first. Keep wording plain: George is not a web developer.
- Releases follow [the release guide](../runbooks/RELEASE.md), with George's go.
