/* Beta's own address (README.md). Cloudflare serves the page's files itself; this only runs for the weather, which it reads from the live site, and for addresses that have no file. */
const LIVE = 'https://george-the-g.github.io/SF-DEATH-FOG-DETECTION', WEATHER = /^\/v3\/live(_beta)?\/[\w./-]+$/;

export async function handle(request, get = fetch) {
  const { pathname, search } = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('only GET', { status: 405 });
  if (pathname === '/' || pathname === '/v3') return new Response(null, { status: 302, headers: { Location: '/v3/' + search } });
  if (!WEATHER.test(pathname) || pathname.includes('..')) return new Response('not found', { status: 404 });
  const r = await get(LIVE + pathname, { method: request.method, cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 60, '400-599': 0 } } }), headers = new Headers({ 'Cache-Control': 'max-age=60' });
  for (const k of ['Content-Type', 'ETag', 'Last-Modified']) if (r.headers.has(k)) headers.set(k, r.headers.get(k));
  return new Response(r.body, { status: r.status, headers });
}

export default { fetch: (request) => handle(request) };
