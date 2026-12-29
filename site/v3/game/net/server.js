/* Where online play lives (server/cloud). Without an address there is no server, and the "Online" switch is not shown.
   Only the pages that a server lets in show it (ORIGINS in server/cloud/relay.jsonc and relay.beta.jsonc): the private test pages cannot open connections.
   Beta has a server of its own, built from the same files as its page, so the two always know the same rules. */
export const ADDRESS = 'wss://deathfog-relay.dgcnpbvrvf.workers.dev/relay', BETA_ADDRESS = 'wss://deathfog-relay-beta.dgcnpbvrvf.workers.dev/relay';
const PAGES = { 'george-the-g.github.io': ADDRESS, 'deathfog-beta.dgcnpbvrvf.workers.dev': BETA_ADDRESS, localhost: BETA_ADDRESS, '127.0.0.1': BETA_ADDRESS };
export const serverFor = (host) => (Object.hasOwn(PAGES, host) ? PAGES[host] : '');
/// The city measured by laser has a session of its own too, by its name in city/cities.js; without one it is the old city.
export const cityUrl = (url, id) => (url && id ? `${url}${url.includes('?') ? '&' : '?'}city=${encodeURIComponent(id)}` : url);
/// A level has sessions of its own, by its id in tracks/catalog.json.
export const levelUrl = (url, id) => (url ? `${url}${url.includes('?') ? '&' : '?'}level=${encodeURIComponent(id)}` : '');
export const SERVER = serverFor(globalThis.location?.hostname);
