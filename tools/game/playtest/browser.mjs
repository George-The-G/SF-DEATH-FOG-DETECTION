/* Plays the real game page in headless Chromium: real keys or real touches first, then a scripted player through whole games of one mode or all of them.
     node tools/game/playtest/browser.mjs [--site site/v3] [--size desktop|phone|both] [--route id|all] [--rider gater] [--mode id,id|all] [--secs 420] [--out dir] [--shots 6] [--clip start:secs] [--query "stub=city"]
   Needs game.html?test=1 (window.__game). Prints a short report and writes report.json, a contact sheet per ride, and clips when asked.
   Drawing here is done by the processor, so nothing this prints says how fast a phone will run it. */
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { missingModes } from './players.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const site = resolve(arg('site', 'site/v3')), out = resolve(arg('out', join(tmpdir(), 'deathfog-playtest'))), here = fileURLToPath(new URL('.', import.meta.url));
const riderName = arg('rider', 'gater'), nShots = Number(arg('shots', 6)), clip = arg('clip') ? arg('clip').split(':').map(Number) : null, extra = arg('query', '');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary' };
const SIZES = {
  desktop: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true },
};
mkdirSync(out, { recursive: true });

// @sec: serving
/** three.js comes from a CDN on the page; tests take the same version from npm, once per machine. */
function threeDir() {
  const dir = join(tmpdir(), 'deathfog-three-0.160.0');
  if (!existsSync(join(dir, 'package/build/three.module.js'))) {
    mkdirSync(dir, { recursive: true }); execFileSync('npm', ['pack', 'three@0.160.0', '--pack-destination', dir], { stdio: 'pipe' });
    execFileSync('tar', ['xzf', join(dir, 'three-0.160.0.tgz'), '-C', dir]);
  }
  return join(dir, 'package');
}
function serve() {
  const srv = createServer((req, res) => {
    const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)), f = p.startsWith('/__playtest/') ? join(here, p.slice(12)) : join(site, p);
    if (!existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(readFileSync(f));
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv)));
}
function playwright() { const req = createRequire(import.meta.url); try { return req('playwright'); } catch { return createRequire(join(execFileSync('npm', ['root', '-g']).toString().trim(), 'x.js'))('playwright'); } }

// @sec: in the page
/** Installed in the page: rides with a scripted rider through the same tick as normal play. */
async function installRider({ rider }) {
  const { createPath } = await import('/__playtest/bots.mjs'), { playerFor } = await import('/__playtest/players.mjs'), M = await import('/__playtest/metrics.mjs'), G = window.__game;
  const r = G.route, path = createPath(r.px.map((x, i) => ({ x, z: r.pz[i] }))), bot = playerFor({ modeId: window.__modeId, mode: G.game.mode, route: r, graph: G.game.parts.graph, world: G.game.parts.world, traffic: G.game.parts.traffic, rider }), T = [], goals = new Map(), prog = [], real = G.renderer.render;
  const one = () => { G.setInput(bot.next(G.body.s)); G.stepTicks(1); T.push(M.sample(G.body.s)); prog.push(bot.progress); const g = G.status.goal; if (g && !goals.has(g.replace(/[0-9]+/g, '#'))) goals.set(g.replace(/[0-9]+/g, '#'), g); };
  window.__ride = {
    path, T,
    advance(n) { const t0 = performance.now(); let k = 0; for (; k < n && !G.result; k++) one(); return { ticks: k, ms: performance.now() - t0, done: !!G.result, progress: window.__modeId === 'run' || window.__modeId === 'race' || window.__modeId === 'group' ? bot.progress / path.length : G.tick / 60 / 120 }; },
    /* ride n ticks moving the camera but not drawing, then draw once */
    view(n) { G.renderer.render = () => {}; try { for (let i = 0; i < n && !G.result; i++) { one(); G.render(); } } finally { G.renderer.render = real; } G.render(); const i = G.renderer.info; return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures }; },
    /* is the skater on screen, or behind the street, a wall or a hill? Draw with and without people and compare the pixels around the skater. */
    seen() {
      const c = G.renderer.domElement, s = G.body.s, p = G.camera.position.clone().set(s.x, s.y * 1.5 + (s.air || 0) * 1.25 + 0.6, s.z).project(G.camera), W = 160, people = G.scene.getObjectByName('entities');
      if (!people) return null; // 1.5, 1.25: render/scale.js; 160 pixels because a deep slide lays the skater almost flat
      const cv = Object.assign(document.createElement('canvas'), { width: W, height: W }), g = cv.getContext('2d', { willReadFrequently: true });
      const grab = () => { G.render(); g.drawImage(c, (p.x + 1) / 2 * c.width - W / 2, (1 - p.y) / 2 * c.height - W / 2, W, W, 0, 0, W, W); return g.getImageData(0, 0, W, W).data; };
      const a = grab(); people.visible = false; const b = grab(); people.visible = true; G.render();
      let d = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) d++;
      return d;
    },
    report() {
      const s = M.summarize(T, { events: G.events, score: G.result ? G.result.score : G.status.score, finished: !!G.result });
      return { ...s, routeLength: path.length, progress: bot.progress / path.length, result: G.result, goals: [...goals.values()], seamList: M.seams(T).slice(0, 12), driftList: M.drifts(T).slice(0, 40), hash: G.log().hash, falls3: T.map((p, i) => (p.state === 4 && T[i - 1]?.state !== 4 ? [Math.round(p.x), Math.round(p.z), +(i / 60).toFixed(1)] : null)).filter(Boolean).slice(0, 20) };
    },
  };
}

// @sec: real controls
const inputs = (page) => page.evaluate(() => { const r = window.__game.log().runs.flat(), o = { steer: 0, thr: 0, btn: 0 }; for (let i = 0; i + 3 < r.length; i += 4) { o.steer = Math.max(o.steer, Math.abs(r[i + 1])); o.thr = Math.max(o.thr, r[i + 2]); o.btn |= r[i + 3]; } return { ...o, tick: window.__game.tick, topSpeed: window.__game.body.s.speed, state: window.__game.state() }; });
const untilTick = (page, t) => page.waitForFunction((n) => window.__game.tick >= n, t, { timeout: 90000 });

/** Press the actual controls and check that they reach the game. */
async function tryControls(page, phone) {
  const cdp = phone ? await page.context().newCDPSession(page) : null, t0 = Date.now();
  await untilTick(page, 185); // after the count-in
  const from = await page.evaluate(() => window.__game.tick);
  if (phone) {
    const box = async (sel) => { const b = await page.locator(sel).first().boundingBox({ timeout: 3000 }).catch(() => null); return b && { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const z = await box('.df-stickzone'), d = await box('.df-pad button:text-matches("drift|slide", "i")'); if (!z || !d) return { ok: false, why: `no ${z ? 'drift button' : 'stick'} on screen` };
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, id) => ({ ...p, id })) });
    await touch('touchStart', [z]); await touch('touchMove', [{ x: z.x, y: z.y - 55 }]); await untilTick(page, from + 90);
    await touch('touchStart', [{ x: z.x, y: z.y - 55 }, d]); await touch('touchMove', [{ x: z.x + 50, y: z.y - 20 }, d]); await untilTick(page, from + 140);
    await page.screenshot({ path: join(out, 'phone-touch.jpg'), quality: 70, type: 'jpeg' }); await touch('touchEnd', []);
  } else {
    await page.keyboard.down('KeyW'); await untilTick(page, from + 90); await page.keyboard.down('KeyD'); await page.keyboard.down('Space'); await untilTick(page, from + 140);
    for (const k of ['KeyW', 'KeyD', 'Space']) await page.keyboard.up(k);
  }
  const got = await inputs(page); return { ok: got.thr > 60 && got.steer > 60 && !!(got.btn & 4), ...got, wallSecs: (Date.now() - t0) / 1000 };
}

// @sec: one session
async function session(browser, origin, size) {
  const ctx = await browser.newContext(SIZES[size]), page = await ctx.newPage(), three = threeDir(), errors = [], bytes = {};
  await page.route('https://cdn.jsdelivr.net/npm/three@0.160.0/**', (r) => { const f = join(three, new URL(r.request().url()).pathname.replace('/npm/three@0.160.0/', '')); return existsSync(f) ? r.fulfill({ path: f, contentType: 'text/javascript' }) : r.abort(); });
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /^game:/.test(m.text()))) errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('page: ' + String(e.stack || e).slice(0, 400)));
  page.on('response', async (r) => { const u = new URL(r.url()); if (r.status() >= 400) errors.push(`${r.status()} ${u.pathname}`); else if (u.origin === origin && !u.pathname.startsWith('/__')) bytes[u.pathname] = (await r.body().catch(() => '')).length; });
  const t0 = Date.now(); await page.goto(`${origin}/game.html?test=1&menu=modes&seed=7${extra ? '&' + extra : ''}`);
  const S = { size, errors, rides: [] };
  try { await page.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 }); }
  catch { S.fail = await page.locator('#loaderr').textContent({ timeout: 1000 }).catch(() => 'no test hook'); await page.screenshot({ path: join(out, `${size}-fail.png`) }); await ctx.close(); return S; }
  S.bootSecs = (Date.now() - t0) / 1000; S.parts = await page.evaluate(() => window.__game.from);
  await page.screenshot({ path: join(out, `${size}-title.jpg`), type: 'jpeg', quality: 70 });
  S.modes = await page.locator('[data-mode]').evaluateAll((els) => els.map((e) => e.dataset.mode));
  const start = page.getByRole('button', { name: /^start$/i }).first();
  if (await start.count()) { await (size === 'phone' ? start.tap() : start.click()); S.menuStarts = await page.waitForFunction(() => window.__game.state() === 'run', null, { timeout: 5000 }).then(() => true, () => false); } else S.menuStarts = false;
  if (!S.menuStarts) await page.evaluate(() => window.__game.start({ modeId: 'run' }));
  S.controls = await tryControls(page, size === 'phone').catch((e) => ({ ok: false, why: e.message.split('\n')[0] }));
  S.loadMB = Object.values(bytes).reduce((a, b) => a + b, 0) / 1e6; S.biggest = Object.entries(bytes).sort((a, b) => b[1] - a[1]).slice(0, 5);

  const all = await page.evaluate(() => window.__game.routes.map((r) => r.id)), want = arg('route'), ids = want === 'all' ? all : [want || all[0]];
  await page.evaluate(() => window.__game.autoLoop(false));
  const modes = arg('mode', 'run') === 'all' ? ['run', 'race', 'group', 'bus_crazy', 'bus_line', 'film'] : arg('mode', 'run').split(','); // free skate has no finish
  S.missing = missingModes(modes, S.modes); // the page plays its first mode when it does not know the one asked for
  for (const mode of modes.filter((m) => !S.missing.includes(m))) for (const id of ids) {
    await page.evaluate(([modeId, routeId]) => { window.__modeId = modeId; window.__game.start({ modeId, routeId, seed: 7 }); }, [mode, id]);
    await page.evaluate(installRider, { rider: riderName });
    const files = [], draws = [], lost = [], seenAt = []; let ms = 0, ticks = 0, done = false, next = 0; const shots = join(out, `${size}-${mode}-${id}`); rmSync(shots, { recursive: true, force: true }); mkdirSync(shots, { recursive: true });
    const shoot = async () => { draws.push(await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => ok(window.__ride.view(45)))))); const f = join(shots, `${String(files.length).padStart(2, '0')}.jpg`); await page.screenshot({ path: f, type: 'jpeg', quality: 75 }); files.push(f); const seen = await page.evaluate(() => window.__ride.seen()); seenAt.push(seen); if (seen !== null && seen < 190) /* pixels */ lost.push(files.length); };
    while (!done && ticks < 60 * Number(arg('secs', 420))) {
      const a = await page.evaluate((n) => window.__ride.advance(n), 60); ms += a.ms; ticks += a.ticks; done = a.done;
      if (!done && files.length < nShots && a.progress >= next && ticks > 200) { await shoot(); next = files.length / nShots; }
      if (clip && !clip.done && ticks / 60 >= clip[0]) { clip.done = true; await film(page, `${mode}-${id}`, size, clip[1]); }
    }
    /* the finish panel opens a second after the line; it has thrown before, so require it */
    const panel = await page.evaluate(() => { try { window.__game.stepTicks(90); } catch (e) { return String(e); } const el = document.querySelector('.df-menu'); return el && !el.hidden && el.dataset.screen === 'finish' ? 'ok' : 'did not open'; });
    if (done) await page.screenshot({ path: join(out, `${size}-${mode}-finish.jpg`), type: 'jpeg', quality: 70 });
    const rep = await page.evaluate(() => window.__ride.report());
    if (files.length) sheet(files, join(out, `${size}-${mode}-${id}-sheet.jpg`));
    S.rides.push({ mode, route: id, rider: riderName, panel, lost, seenAt, ...rep, tickMs: ms / Math.max(1, ticks), maxCalls: Math.max(0, ...draws.map((d) => d.calls)), maxTriangles: Math.max(0, ...draws.map((d) => d.triangles)), draws });
  }
  await ctx.close(); return S;
}
/** Contact sheet, three across, each picture 640 wide. */
function sheet(files, to) { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(files[0], '..', '%02d.jpg'), '-vf', `scale=640:-2,tile=3x${Math.ceil(files.length / 3)}`, '-frames:v', '1', '-q:v', '4', to]); }
/** secs of play at 20 pictures a second, true game speed. */
async function film(page, id, size, secs) {
  const dir = join(out, `${size}-${id}-frames`); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  await page.evaluate(() => window.__ride.view(30));
  for (let i = 0; i < secs * 20; i++) { await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => { window.__ride.view(3); ok(); }))); await page.screenshot({ path: join(dir, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 80 }); }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '20', '-i', join(dir, '%04d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-movflags', '+faststart', join(out, `${size}-${id}.mp4`)]);
}

// @sec: report
const srv = await serve(), origin = `http://127.0.0.1:${srv.address().port}`, browser = await playwright().chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const f = (v, n = 1) => (v == null ? '-' : v.toFixed(n)), report = []; let bad = false;
try {
  for (const size of arg('size', 'both') === 'both' ? ['desktop', 'phone'] : [arg('size')]) {
    const S = await session(browser, origin, size); report.push(S);
    if (S.fail !== undefined) { console.log(`${size}: DID NOT START: ${S.fail}`); bad = true; } else {
      const c = S.controls; console.log(`${size}: started in ${f(S.bootSecs)} s, ${f(S.loadMB)} MB, menu start ${S.menuStarts ? 'ok' : 'FAILED'}, controls ${c.ok ? 'ok' : 'FAILED ' + JSON.stringify(c)}; stand-ins: ${Object.entries(S.parts).filter((p) => p[1] !== 'real').map((p) => p[0]).join(' ') || 'none'}`);
      bad ||= !S.menuStarts || !c.ok || S.missing.length > 0;
      for (const m of S.missing) console.log(`  ${m}: NOT IN THIS BUILD, not played; the menu has ${S.modes.join(', ') || 'no modes'}`);
      for (const r of S.rides) { console.log(`  ${r.mode} ${r.route} (${r.rider}): ${r.finished ? 'finished' : `STOPPED at ${f(r.progress * 100, 0)}%`} ${f(r.secs)} s, mean ${f(r.meanSpeed)} top ${f(r.topSpeed)} m/s, falls ${r.falls}, drifts ${r.drifts} (${f(r.driftSecs)} s, peak ${f(r.driftPeak, 0)} deg, kept ${f(r.driftKept, 2)}), walls ${r.wallHits}, off road ${f(r.offRoad * 100, 0)}%, seams ${r.seams}, score ${f(r.score, 0)}; tick ${f(r.tickMs, 2)} ms, up to ${r.maxCalls} draws, ${f(r.maxTriangles / 1000, 0)}k triangles; finish panel ${r.panel}${r.lost.length ? `; SKATER HIDDEN in picture ${r.lost.join(', ')}` : ''}${r.result ? `; rank ${r.result.rank}` : ''}`); console.log(`    goal line said: ${r.goals.join(' | ').slice(0, 600)}`); bad ||= !r.finished || r.panel !== 'ok' || r.lost.length > 0; }
    }
    for (const e of [...new Set(S.errors)].slice(0, 10)) console.log('  error:', e); bad ||= S.errors.length > 0;
  }
} finally { await browser.close(); srv.close(); }
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1)); console.log('pictures and report.json in', out); process.exitCode = bad ? 1 : 0;
