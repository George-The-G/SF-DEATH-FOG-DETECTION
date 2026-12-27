# Overworld Track Builder Worker (`edge/track-builder`)

Serves the R2 track catalog (`GET /api/catalog`), checks track build readiness (`GET /api/status?id=<slug>`), and dispatches `.github/workflows/build-track.yml` (`POST /api/build`) when a player picks a new road on the Overworld map.

## Why this architecture?
- Raw USGS 3DEP LiDAR corridors are **110 MB – 1.2 GB**, while compiled playable tracks are **1.3 – 4.9 MB** (or **~1 MB** with Tier 1 Global DEM + Satellite + OSM).
- GitHub Actions runs the Python road/terrain/biome compiler in an ephemeral runner, uploads only the tiny compiled bundle to Cloudflare R2 (`tracks/<id>/`), and discards raw point clouds immediately.
- Once built, any player clicking that hill reuses the cached R2 track instantly (`HEAD /tracks/<id>/meta.json`).

## Deploy
1. Set `R2_PUBLIC_URL` in `wrangler.toml` to your public R2 bucket domain.
2. Add the fine-grained GitHub dispatch token: `npx wrangler secret put GH_DISPATCH_TOKEN`.
3. `npx wrangler deploy` and pass `?builder=https://deathfog-track-builder.<account>.workers.dev` (or set `DEFAULT_CONFIG` in `site/v3/game/tracks/registry.js`).
