/* Where online play lives (server/cloud). Without an address there is no server, and the "Online" switch is not shown.
   Only the pages that the server lets in show it (ORIGINS in server/cloud/relay.jsonc): the private test pages cannot open connections. */
export const ADDRESS = 'wss://deathfog-relay.dgcnpbvrvf.workers.dev/relay';
const PAGES = ['george-the-g.github.io', 'localhost', '127.0.0.1'];
export const SERVER = PAGES.includes(globalThis.location?.hostname) ? ADDRESS : '';
