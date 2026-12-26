/* The benchmark without a person, and two of its files side by side.
     node tools/play/bench.cjs run <out.json> [query] [--size 390x844] [--pictures 40] [--shots dir]     e.g. query beta=1&clouds=column-next, costs=0 for the flight alone, or rounds=1 for quick, rough costs. --shots keeps 8 pictures of each weather
     node tools/play/bench.cjs compare <a.json> <b.json>
   "run" needs Playwright, and THREE_DIR = an unpacked three@0.160.0 where the CDN is blocked. A machine without a graphics card gives times that say nothing about a phone:
   use them only against each other, and the counts of draw calls and triangles as they are. Real numbers come from real devices (Settings > Performance > Run benchmark). */
const fs = require('fs'), http = require('http'), path = require('path');
const [, , what, ...args] = process.argv, opt = (k) => { const i = args.indexOf('--' + k); return i < 0 ? null : args.splice(i, 2)[1]; };

function compare(a, b) {
  const [A, B] = [a, b].map((f) => JSON.parse(fs.readFileSync(f))), pct = (x, y) => (x && y ? `${y >= x ? '+' : ''}${Math.round((y / x - 1) * 100)}%` : ''), line = (...c) => console.log(c.map((t, i) => String(t ?? '-').padEnd(i ? 12 : 34)).join(''));
  if (A.bench !== B.bench) { console.error(`cannot be compared: benchmark ${A.bench} and ${B.bench} are different flights`); process.exit(1); }
  for (const [n, R] of [['A', A], ['B', B]]) console.log(`${n}: ${R.channel}, clouds ${R.clouds}, city ${R.city}, ${R.device.browser} on ${R.device.system}, ${R.device.gpu}, ${R.legs[0].sizes ? Object.entries(R.legs[0].sizes.all).map(([s, n]) => `${s} (${n})`).join(' ') : R.legs[0].renderSizes.join(' ')}${R.interrupted ? ', INTERRUPTED' : ''}`);
  line('', 'A', 'B', 'change');
  for (const l of A.legs) { const m = B.legs.find((x) => x.id === l.id); for (const [k, f] of [['ms, median', (x) => x.ms?.median], ['ms, slowest 1%', (x) => x.ms?.p99], ['cpu ms, median', (x) => x.cpu?.median], ['gpu ms, median', (x) => x.gpu?.median], ['draw calls, median', (x) => x.calls.median], ['triangles, median', (x) => x.triangles.median], ['clouds drawn', (x) => x.cloudsDrawn]]) line(`${l.id}: ${k}`, f(l.all), f(m.all), pct(f(l.all), f(m.all))); }
  console.log('\nms to draw one picture, without the screen\'s floor' + ((A.timing || 1) === (B.timing || 1) ? '' : ' (timed in different ways: do not compare these)'));
  for (const c of A.costs) { const d = B.costs.find((x) => x.weather === c.weather && x.spot === c.spot && x.without === c.without); line(`${c.weather}, ${c.spot}, without ${c.without}`, c.ms, d && d.ms, d && pct(c.ms, d.ms)); }
}

async function run(out, query = 'beta=1') {
  const { chromium } = require('playwright'), root = path.resolve(__dirname, '../../site/v3'), three = process.env.THREE_DIR || path.resolve(__dirname, '../../node_modules/three'), [width, height] = (opt('size') || '390x844').split('x').map(Number), few = opt('pictures') || 40, shots = opt('shots');
  const types = { '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' };
  const srv = http.createServer((q, r) => { const p = decodeURIComponent(q.url.split('?')[0]); fs.readFile(path.join(root, p === '/' ? 'index.html' : path.normalize(p)), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(p === '/' ? '.html' : p)] || (p === '/' ? 'text/html' : 'application/octet-stream') }); r.end(d); }); });
  await new Promise((ok) => srv.listen(0, ok)); const b = await chromium.launch(); let bad = 0;
  try {
    const touch = width < 800, pg = await (await b.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch })).newPage();
    pg.on('pageerror', (e) => { bad = 1; console.error('PAGE ERROR', e.stack.slice(0, 500)); }); pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) console.error(m.text().slice(0, 500)); });
    await pg.route((u) => u.hostname !== 'localhost', (r) => { const m = /three@[\d.]+\/(.*)/.exec(r.request().url()), f = m && path.join(three, m[1].split('?')[0]); return f && fs.existsSync(f) ? r.fulfill({ contentType: 'text/javascript', path: f }) : m ? r.continue() : r.abort(); });
    await pg.goto(`http://localhost:${srv.address().port}/?bench=1&pictures=${few}${shots ? '&keep=8' : ''}&${query}`);
    let last = ''; for (;;) {
      const s = await pg.evaluate(() => [window.__bench || window.__spike || window.__phone ? 'done' : document.querySelector('.bench.card')?.innerText || '', document.querySelector('.bench.now span')?.textContent || '']); if (s[1] !== last) { last = s[1]; console.error(last); }
      if (s[0] === 'done') break; if (s[0]) throw new Error(s[0]); await new Promise((r) => setTimeout(r, 1500));
    }
    fs.writeFileSync(out, JSON.stringify(await pg.evaluate(() => window.__bench))); fs.writeFileSync(out + '.hide', JSON.stringify(await pg.evaluate(() => window.__phone || window.__spike || window.__hide || []))); if (shots) { fs.mkdirSync(shots, { recursive: true }); for (const [k, d] of await pg.evaluate(() => window.__benchKept)) fs.writeFileSync(path.join(shots, k + '.jpg'), Buffer.from(d.split(',')[1], 'base64')); await pg.screenshot({ path: path.join(shots, 'result.png') }); }
  } finally { await b.close(); srv.close(); }
  process.exit(bad);
}
if (what === 'compare' && args.length === 2) compare(...args); else if (what === 'run' && args[0]) { const o = args.shift(); const q = args[0] && !args[0].startsWith('--') ? args.shift() : undefined; run(o, q).catch((e) => { console.error(e.message); process.exit(1); }); } else { console.error('usage: node tools/play/bench.cjs run <out.json> [query] [--size WxH] [--pictures n] [--shots dir] | compare <a.json> <b.json>'); process.exit(2); }
