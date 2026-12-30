// Plays the page once, phone-sized, for tools/release.py: the map loads, "Start skating" lands on the street, "Map" goes back.
// node release_play.cjs <folder that holds v3/, or the live address> <expected version> <folder for pictures>
// Prints one JSON line: { problems, readySeconds, files }. A folder is served with GitHub Pages' caching, and takes today's weather from the live site.
const { chromium, devices } = require('playwright-core');
const fs = require('fs'), http = require('http'), path = require('path');
const [target, version, shots] = process.argv.slice(2);
const LIVE = 'https://george-the-g.github.io/SF-DEATH-FOG-DETECTION';
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const SLOW = 120000;       // the flight down counts frames, not seconds: a runner that draws one frame a second needs a minute for it
const PACKED = Object.fromEntries(['three', 'three-gpu'].map((n) => path.dirname(path.dirname(require.resolve(n)))).map((d) => [JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')).version, d])); // version -> folder. Beta asks for the newer one first, finds no graphics chip here and starts again with 0.160 (site/v3/gpu/index.js), so both are loaded and the older one is played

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
  const b = await browser(), times = {}; let mark = 0;
  /** Seconds and frames drawn since the last call. */
  const lap = async (name) => { const f = await page.evaluate(() => window.__frames).catch(() => 0), now = Date.now(); times[name] = `${((now - mark) / 1000).toFixed(0)} s, ${f - (lap.f || 0)} frames`; mark = now; lap.f = f; };
  const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 }), page = await ctx.newPage();
  await ctx.addInitScript(() => { window.__frames = 0; const n = () => { window.__frames++; requestAnimationFrame(n); }; requestAnimationFrame(n); });
  const problems = [], addresses = new Map(); let files = 0; const said = [];
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@/, (r) => { const [, v, f] = /three@([^/]+)\/(.*)/.exec(new URL(r.request().url()).pathname), file = PACKED[v] && path.join(PACKED[v], f); if (!file || !fs.existsSync(file)) { problems.push(`three.js ${v} has no ${f} here`); return r.abort(); } return r.fulfill({ path: file, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }); });
  page.on('pageerror', (e) => problems.push('script error: ' + e.message.slice(0, 200)));
  page.on('console', (m) => { if (/map file not in the measured city|(laser city|laser ground|finer ground) left out/.test(m.text())) problems.push('part of the city is missing: ' + m.text().slice(0, 160)); if (/error|warning/.test(m.type()) && !/GL Driver|ReadPixels/.test(m.text())) said.push(m.text().slice(0, 160)); });
  page.on('response', (r) => {
    const u = new URL(r.url()); if (u.host !== host) return;       // the bus feed only answers the live page, so other hosts are not judged here
    files++;
    if (r.status() >= 400) problems.push(`${u.pathname} answers ${r.status()}`);
    if (/\.(js|css)$/.test(u.pathname)) addresses.set(u.pathname, (addresses.get(u.pathname) || new Set()).add(u.search));
  });
  const shot = (n) => page.screenshot({ path: path.join(shots, n + '.png') });
  const start = page.locator('button.cl-drop:visible').first(), map = page.locator('button.cl-back:visible').first();
  let readySeconds = null, drawn = null, step = 'opening the page';
  try {
    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    step = 'waiting for the start button'; await start.waitFor({ timeout: SLOW }); readySeconds = Math.round((Date.now() - t0) / 1000);
    await page.waitForTimeout(2000); await shot('1-map'); drawn = await page.evaluate(() => (window.__gpu ? 'WebGPU' : 'WebGL'));
    step = 'going from the map to the street'; mark = Date.now(); lap.f = await page.evaluate(() => window.__frames);
    await start.evaluate((e) => e.click()); await map.waitFor({ timeout: SLOW }); await lap('down');
    await page.waitForTimeout(4000); await shot('2-street'); await lap('street');
    step = 'going from the street back to the map'; await map.evaluate((e) => e.click()); await start.waitFor({ timeout: SLOW }); await lap('up');
    await page.waitForTimeout(1000); await shot('3-map-again');
  } catch (e) { 
    await lap('stuck');
    const seen = await page.evaluate(() => [...document.querySelectorAll('button')].filter((x) => x.offsetParent).map((x) => (x.innerText || x.ariaLabel || '').trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 12).join(' | ')).catch(() => '');
    problems.push(`the play-through stopped while ${step}: ${e.message.split('\n')[0]} Buttons on screen: ${seen}. Since the last step: ${times.stuck}. Said by the page: ${said.slice(-5).join(' / ') || 'nothing'}`); await shot('stopped').catch(() => {}); }
  const wrong = [];
  for (const [f, q] of addresses) {
    if (q.size > 1) problems.push(`${f} was loaded under two addresses: ${[...q].join(' and ')}`);
    else if (![...q][0].includes(version)) wrong.push(f + [...q][0]);
  }
  if (wrong.length) problems.push(`${wrong.length} files were not loaded as version ${version}: ${wrong.slice(0, 3).join(', ')}`);
  console.log(JSON.stringify({ problems: [...new Set(problems)], readySeconds, drawn, files, times }));
  await b.close(); srv?.close(); srv?.closeAllConnections?.();
})().catch((e) => { console.log(JSON.stringify({ problems: [e.message], readySeconds: null, files: 0 })); process.exit(0); });
