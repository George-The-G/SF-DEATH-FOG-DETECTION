# Beta on its own address

Beta is the staging area: everything merged into the side branch, on at once, at https://deathfog-beta.dgcnpbvrvf.workers.dev/v3/. How to put work there: [docs/runbooks/RELEASE.md](../../docs/runbooks/RELEASE.md#beta).

- The Cloudflare Worker `deathfog-beta` holds only the page's files. It cannot reach the live page, which GitHub serves from `v3-dev`. Of the account it touches nothing else, and `publish.mjs` stops when its settings ask for more.
- The page opens as beta without `?beta=1`. With `?beta=0` it shows what the normal page would look like if everything on beta went live.
- `worker.js` reads the weather (`live/`, `live_beta/`) from the live site, at most a minute old. So a change in `microclimate/` or `live_ci/` is not on beta until it is released (RELEASE.md).
- Online play has a server of its own here (`server/cloud/relay.beta.jsonc`), so beta and the live page never meet. The bus feed lets beta in through `ALLOWED_ORIGINS` of the Worker `bus-proxy`.
- Free plan: files cost nothing; each weather file counts as one of the account's 100,000 requests a day, which online play and the bus feed share.
- `.github/workflows/beta.yml` publishes, with the token described in [server/cloud/README.md](../../server/cloud/README.md). To remove beta, delete that file, then the Worker in the Cloudflare dashboard, and the forwarding line at the top of `site/v3/index.html`.
