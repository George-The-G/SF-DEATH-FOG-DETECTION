/* Plays online on the live page in real browsers, together: node online.mjs [--url <page>] [--browsers chromium,webkit] [--relay ws://...] [--three <folder of three.js>] [--shots <folder>] [--skater new].
   Each one turns "Online" on under Pause as a player would, rides a hill run to its end, and must see the others, have the same city as the server and get the run confirmed.
   The page runs unchanged. Only drawing is switched off after a first picture, because machines without a graphics card draw too slowly to keep up. Needs playwright. */
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';

const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
const pw = createRequire(process.cwd() + '/x.js')('playwright'), url = opt('url', 'https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/game.html'), names = opt('browsers', 'chromium,webkit').split(','), shots = opt('shots', 'artifacts/online');
const bots = await readFile(new URL('bots.mjs', import.meta.url), 'utf8'), ARGS = { chromium: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
await mkdir(shots, { recursive: true });

async function open(name, i) {
  const b = await pw[name].launch({ args: ARGS[name] || [] }), page = await (await b.newContext({ viewport: { width: 375, height: 700 }, hasTouch: true })).newPage(), me = { name, page, b, errors: [], bad: [] };
  page.on('console', (m) => { if (m.type() === 'error') me.errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => me.errors.push(e.message.slice(0, 200)));
  await page.route('**/__bots.mjs', (r) => r.fulfill({ contentType: 'text/javascript', body: bots }));
  if (opt('three')) await page.route(/cdn\.jsdelivr\.net\/npm\/three@/, (r) => r.fulfill({ path: opt('three') + new URL(r.request().url()).pathname.replace(/^\/npm\/three@[^/]+/, ''), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
  if (opt('relay')) await page.route('**/net/server.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: `export const SERVER = '${opt('relay')}';` }));
  await page.goto(`${url}?test=1&q=low&mode=roam&route=potrero${opt('skater') === 'new' ? '&newskater=1' : ''}`); await page.waitForFunction(() => window.__game && __game.state() === 'run', null, { timeout: 120000 });
  await page.evaluate(() => __game.pause()); await page.waitForSelector('[data-custom="crew"]', { timeout: 20000 }); await page.screenshot({ path: `${shots}/${name}-pause.png` }); await page.click('[data-custom="crew"]'); await page.waitForSelector('[data-a="online"]', { timeout: 5000 });
  await page.evaluate(() => { __game.renderer.render = () => {}; window.__said = []; new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.textContent) __said.push(n.textContent.slice(0, 90)); }).observe(document.body, { childList: true, subtree: true }); });
  await page.click('[data-a="online"]'); await page.waitForFunction(() => document.querySelector('[data-a="online"]')?.getAttribute('aria-checked') === 'true' && !/Connecting|Joining/i.test(document.querySelector('[data-a="online"]').textContent), null, { timeout: 40000 }).catch(() => {});
  me.label = await page.evaluate(() => document.querySelector('[data-a="online"]')?.textContent); if (!(await page.evaluate(() => document.querySelector('[data-a="online"]')?.getAttribute('aria-checked') === 'true'))) me.bad.push(`the button says "${me.label}"`);
  me.rides = ['drifter', 'casual', 'grip'][i % 3]; return me;
}
/// A run from its start to its end, steered by one of the scripted riders inside the page.
const ride = (me) => me.page.evaluate(async ([style, seed, base]) => {
  const { createPath, createRider, onNewSkater } = await import(new URL('__bots.mjs', base).href), G = __game; G.resume(); const r = G.routes.find((x) => x.id === 'potrero') || G.routes[0];
  G.start({ modeId: 'run', routeId: r.id }); const old = createRider(style, createPath(Array.from(r.px, (x, i) => ({ x, z: r.pz[i] }))), seed), pilot = G.game.mode.body.s.figure ? onNewSkater(old) : old, out = [], g = G.game, step = g.step;
  g.step = (i) => step(Object.assign(i, pilot.next(g.mode.body.s)));
  const own = `Skater ${G.game.parts.net.player}: `, mine = (s) => s.includes(own) || /^Run not confirmed/.test(s), me_fail = () => __said.some((s) => /could not start/.test(s)), t0 = performance.now(), see = { online: !!G.game.parts.net.online, peers: 0, frames: 0 };
  while (performance.now() - t0 < 200000 && !me_fail() && !__said.some(mine)) { await new Promise(requestAnimationFrame); see.frames++; see.peers = Math.max(see.peers, G.game.parts.net.peers(G.tick, out).length); if (!G.game.parts.net.online) { see.left = true; break; } }
  return { ...see, confirmed: __said.some((s) => s.includes(own)), seconds: Math.round((performance.now() - t0) / 1000), said: [...new Set(__said)].filter((s) => /online|confirmed| on |reload|lost|joined|left/i.test(s)).slice(0, 14) };
}, [me.rides, 1 + names.indexOf(me.name), url]);

const all = []; let failed = 0; for (const [i, n] of names.entries()) all.push(await open(n, i));
await Promise.all(all.map(async (me) => { try { me.saw = await ride(me); } catch (e) { me.bad.push(e.message.slice(0, 300)); } }));
for (const { name, b, label, saw, errors, bad } of all) {
  if (saw) { const said = saw.said.join(' | '); if (!saw.online || saw.left) bad.push('it did not stay online'); if (names.length > 1 && !saw.peers) bad.push('it saw nobody'); if (/reload/i.test(said)) bad.push('it was told to reload'); if (/not confirmed/i.test(said)) bad.push('its run was not confirmed'); else if (!saw.confirmed) bad.push('no confirmed run'); }
  bad.push(...errors); failed += bad.length > 0; console.log(JSON.stringify({ browser: name, version: b.version(), good: !bad.length, bad, label, ...saw }, null, 1)); await b.close();
}
process.exit(failed ? 1 : 0);
