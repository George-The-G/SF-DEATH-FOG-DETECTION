// Plays the page once, phone-sized, for tools/release.py: the map loads, "Start skating" lands on the street, "Map" goes back.
// node release_play.cjs <folder that holds v3/, or the live address> <expected version> <folder for pictures>
// Prints one JSON line: { problems, readySeconds, files }. A folder is served with GitHub Pages' caching, and takes today's weather from the live site.
const { chromium, devices } = require('playwright-core');
const fs = require('fs'), http = require('http'), path = require('path');
const [target, version, shots] = process.argv.slice(2);
const LIVE = 'https://george-the-g.github.io/SF-DEATH-FOG-DETECTION';
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const THREE = path.dirname(path.dirname(require.resolve('three')));

/** Serve a site folder; files of the live weather that it does not hold come from the live site. */
function serve(root) {
  const srv = http.createServer(async (req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'), file = path.join(root, name);
    let body = null;
    if (file.startsWith(path.resolve(root)) && fs.existsSync(file)) body = fs.readFileSync(file);
    else if (/^\/v3\/live(_beta)?\//.test(name)) body = await fetch(LIVE + name).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => b && Buffer.from(b)).catch(() => null);
    res.writeHead(body ? 200 : 404, { 'content-type': TYPES[path.extname(name)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
    res.end(body || undefined);
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv)));
}

/** The first browser that starts: $CHROME_PATH, the cloud container's Chromium, installed Chrome, installed Edge. */
async function browser() {
  const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const ways = [process.env.CHROME_PATH, '/opt/pw-browsers/chromium'].filter((f) => f && fs.existsSync(f)).map((executablePath) => ({ executablePath })).concat({ channel: 'chrome' }, { channel: 'msedge' });
  for (const way of ways) { try { return await chromium.launch({ ...way, args }); } catch (e) { /* the next one */ } }
  throw new Error('No Chrome, Edge or Chromium found. Set CHROME_PATH.');
}

(async () => {
  const web = /^https?:/.test(target), srv = web ? null : await serve(path.resolve(target));
  const url = web ? target : `http://127.0.0.1:${srv.address().port}/v3/`, host = new URL(url).host;
  const b = await browser(), ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 }), page = await ctx.newPage();
  const problems = [], addresses = new Map(); let files = 0;
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@/, (r) => r.fulfill({ path: path.join(THREE, new URL(r.request().url()).pathname.replace(/^\/npm\/three@[^/]+\//, '')), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
  page.on('pageerror', (e) => problems.push('script error: ' + e.message.slice(0, 200)));
  page.on('response', (r) => {
    const u = new URL(r.url()); if (u.host !== host) return;       // the bus feed only answers the live page, so other hosts are not judged here
    files++;
    if (r.status() >= 400) problems.push(`${u.pathname} answers ${r.status()}`);
    if (/\.(js|css)$/.test(u.pathname)) addresses.set(u.pathname, (addresses.get(u.pathname) || new Set()).add(u.search));
  });
  const shot = (n) => page.screenshot({ path: path.join(shots, n + '.png') });
  const start = page.locator('button.cl-drop:visible').first(), map = page.getByText('Map', { exact: true }).last();
  let readySeconds = null;
  try {
    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await start.waitFor({ timeout: 90000 }); readySeconds = Math.round((Date.now() - t0) / 1000);
    await page.waitForTimeout(2000); await shot('1-map');
    await start.evaluate((e) => e.click()); await map.waitFor({ timeout: 45000 });
    await page.waitForTimeout(4000); await shot('2-street');
    await map.evaluate((e) => e.click()); await start.waitFor({ timeout: 45000 });
    await page.waitForTimeout(1000); await shot('3-map-again');
  } catch (e) { problems.push('the play-through stopped: ' + e.message.split('\n')[0]); await shot('stopped').catch(() => {}); }
  const wrong = [];
  for (const [f, q] of addresses) {
    if (q.size > 1) problems.push(`${f} was loaded under two addresses: ${[...q].join(' and ')}`);
    else if (![...q][0].includes(version)) wrong.push(f + [...q][0]);
  }
  if (wrong.length) problems.push(`${wrong.length} files were not loaded as version ${version}: ${wrong.slice(0, 3).join(', ')}`);
  console.log(JSON.stringify({ problems: [...new Set(problems)], readySeconds, files }));
  await b.close(); srv?.close(); srv?.closeAllConnections?.();
})().catch((e) => { console.log(JSON.stringify({ problems: [e.message], readySeconds: null, files: 0 })); process.exit(0); });
