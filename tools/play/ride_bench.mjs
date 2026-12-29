/* The ride benchmark (site/v3/play/bench_ride.js) without a person: what is drawn on every run, counted for several runs at once, and what that would mean in frames per second on a device that was measured before.
     node tools/play/ride_bench.mjs count <out.json> [--runs potrero,tuna-canyon] [--stops 12] [--size 390x844@3] [--jobs 3] [--site <another checkout's site/v3>]
     node tools/play/ride_bench.mjs estimate <device.json> [<counts.json> [<counts before.json>]]     device.json: a file saved from the benchmark on that device
     node tools/play/ride_bench.mjs compare <a.json> <b.json>                                          two files of one device, or two counts
   count needs Playwright, and THREE_DIR = an unpacked three@0.160.0 where the CDN is blocked. It counts, it times nothing: a machine without a graphics card is fine, and the same code always gives the same counts.
   estimate first says how far off it is on runs it was not told about. If that is more than the change you want to see, measure on the device instead. */
import { createServer } from 'node:http';
import { cpus } from 'node:os';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// @sec: the estimate
export const TERMS = ['always', 'per million triangles', 'per 100 draw calls', 'per million pixels', 'clouds, per million pixels'];
const pixels = (size) => size.split('x').reduce((a, b) => a * b, 1e-6);
const row = (e, px, clouds) => [1, e.triangles / 1e6, e.calls / 100, px, clouds ? px : 0];
/** Every picture that was timed at a stop of a run, whole and with parts left out: { x: what was drawn, ms, whole }. */
export function samplesOf(run) {
  return run.stops.flatMap((s) => { const px = pixels(s.size); return [{ x: row(s, px, true), ms: s.ms, whole: true }, ...Object.entries(s.without).map(([k, w]) => ({ x: row(w, k === 'half the pixels' ? px / 2 : px, k !== 'clouds'), ms: w.ms, whole: false }))]; }).filter((q) => q.ms > 0);
}
/** Least squares with no negative prices: more of something never makes a picture cheaper. */
export function fit(samples, rounds = 4000) {
  const n = samples[0].x.length, A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => samples.reduce((s, q) => s + q.x[i] * q.x[j], 0))), b = Array.from({ length: n }, (_, i) => samples.reduce((s, q) => s + q.x[i] * q.ms, 0)), w = new Array(n).fill(0);
  for (let r = 0; r < rounds; r++) for (let i = 0; i < n; i++) if (A[i][i] > 0) { let s = b[i]; for (let j = 0; j < n; j++) if (j !== i) s -= A[i][j] * w[j]; w[i] = Math.max(0, s / A[i][i]); }
  return w;
}
export const price = (w, x) => x.reduce((s, v, i) => s + v * w[i], 0);
const median = (l) => { const a = [...l].sort((x, y) => x - y), h = a.length >> 1; return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2; };
/** How good the estimate is: each run is estimated from all the others and held against what was measured there. plain: the error of simply saying the usual time of the others. */
export function check(runs) {
  const off = [], plain = [], per = [];
  for (const run of runs) {
    const rest = runs.filter((r) => r !== run).flatMap(samplesOf); if (!rest.length) continue; const w = fit(rest), usual = median(rest.filter((q) => q.whole).map((q) => q.ms)), mine = samplesOf(run).filter((q) => q.whole); if (!mine.length) continue;
    const e = mine.map((q) => Math.abs(price(w, q.x) / q.ms - 1)); off.push(...e); plain.push(...mine.map((q) => Math.abs(usual / q.ms - 1))); per.push({ name: run.name, measured: median(mine.map((q) => q.ms)), estimated: median(mine.map((q) => price(w, q.x))), off: median(e) });
  }
  return off.length ? { off: median(off), worst: Math.max(...off), plain: median(plain), per } : null;
}
/** The same for a gain: what leaving a part out saves on a run, estimated from the other runs. This is the question a change asks. ms, the middle over the run's places; only parts that are really there. */
export function gains(runs, parts = ['plants', 'buildings', 'road', 'people', 'ground']) {
  return runs.flatMap((run) => { const rest = runs.filter((r) => r !== run).flatMap(samplesOf); if (!rest.length) return []; const w = fit(rest);
    return parts.flatMap((part) => { const at = run.stops.filter((s) => s.ms > 0 && s.without[part]?.ms > 0 && s.triangles - s.without[part].triangles > 50000); if (!at.length) return [];
      return [{ name: run.name, part, measured: median(at.map((s) => s.ms - s.without[part].ms)), estimated: median(at.map((s) => w[1] * (s.triangles - s.without[part].triangles) / 1e6 + w[2] * (s.calls - s.without[part].calls) / 100)) }]; }); });
}

// @sec: tables
/** A file of the ride benchmark, or an error that says what is wrong with it. timed: it has to come from a device, not from `count`. */
export function valid(text, name, timed = false) {
  let R = null; try { R = JSON.parse(text); } catch { throw new Error(`${name} is ${text.trim() ? 'not a results file (no JSON in it; the copied text does not work, use the saved or shared file)' : 'empty'}`); }
  if (!Array.isArray(R?.runs)) throw new Error(R?.legs ? `${name} comes from the flyover benchmark: use tools/play/bench.cjs for it` : `${name} is not a file of the ride benchmark`);
  const runs = R.runs.filter((r) => r.stops?.length); if (!runs.length) throw new Error(`${name} has no measured run in it`);
  if (timed && !runs.some((r) => r.stops.some((s) => s.ms > 0))) throw new Error(`${name} holds counts, no times: the first file has to come from a device`); return { ...R, runs };
}
/** Runs that two files drew at different sizes: [{ name, a, b }]. City and levels each have their own size, so run by run. */
export const sizesApart = (A, B) => A.runs.flatMap((r) => { const o = B.runs.find((q) => q.id === r.id), a = r.stops[0].size, b = o?.stops[0].size; return o && Math.abs(pixels(a) / pixels(b) - 1) > .02 ? [{ name: r.name, a, b }] : []; });
const read = (f, timed) => valid(readFileSync(f, 'utf8'), f, timed), pc = (v) => `${Math.round(v * 100)}%`, line = (...c) => console.log(c.map((t, i) => String(t ?? '-').slice(0, i ? 60 : 38).padEnd(i ? 13 : 40)).join(''));
const usual = (run, f) => median(run.stops.map(f)), change = (a, b) => (a && b ? `${b >= a ? '+' : ''}${Math.round((b / a - 1) * 100)}%` : '');
function same(...R) { if (new Set(R.map((r) => r.bench)).size > 1) throw new Error('made by different versions of the benchmark: they cannot be compared'); }
function estimate(device, counts, before) {
  const D = read(device, true), w = fit(D.runs.flatMap(samplesOf)), c = check(D.runs); console.log(`Prices on ${D.device.browser}, ${D.device.system}, ${D.device.gpu} (ms):`); TERMS.forEach((t, i) => console.log(`  ${t}: ${w[i].toFixed(2)}`));
  if (c) { console.log(`\nChecked by estimating each run from the others: usually ${pc(c.off)} off, at worst ${pc(c.worst)}. Saying the usual time of the others would be ${pc(c.plain)} off.${c.off > .8 * c.plain ? ' So the counts tell next to nothing here: measure on the device.' : ''}`); line('run', 'measured ms', 'estimated ms', 'off'); for (const p of c.per) line(p.name, p.measured.toFixed(1), p.estimated.toFixed(1), pc(p.off)); }
  const g = gains(D.runs); if (g.length) { console.log('\nThe same for a gain: ms saved by leaving a part out.'); line('run, part', 'measured', 'estimated'); for (const e of g) line(`${e.name.slice(0, 26)}, ${e.part}`, e.measured.toFixed(1), e.estimated.toFixed(1)); console.log(`usually ${median(g.map((e) => Math.abs(e.measured - e.estimated))).toFixed(1)} ms off`); }
  if (!counts) return; const C = read(counts), B = before ? read(before) : null; same(D, C, ...(B ? [B] : [])); const ms = (run) => run.stops.map((s) => price(w, row(s, pixels(s.size), true)));
  for (const d of sizesApart(C, D)) console.log(`\n${d.name}: the counts are for ${d.a}, the device drew ${d.b}. Use --size so that they agree.`);
  console.log(''); line('estimate', ...(B ? ['before ms'] : []), 'ms', 'fps', 'slowest fps', ...(B ? ['change'] : []));
  for (const run of C.runs) { const m = ms(run), o = B?.runs.find((r) => r.id === run.id), was = o && median(ms(o)); line(run.name, ...(B ? [was?.toFixed(1)] : []), median(m).toFixed(1), Math.round(1000 / median(m)), Math.round(1000 / Math.max(...m)), ...(B ? [change(was, median(m))] : [])); }
}
function compare(a, b) {
  const [A, B] = [read(a), read(b)]; same(A, B); for (const [n, R] of [['A', A], ['B', B]]) console.log(`${n}: ${R.made}, ${R.app?.commit || '-'}, ${R.device.browser} on ${R.device.system}, ${R.device.gpu}, ${R.runs[0]?.stops[0]?.size}${R.interrupted ? ', INTERRUPTED' : ''}`);
  for (const run of A.runs) {
    const o = B.runs.find((r) => r.id === run.id); if (!o) continue; console.log(''); line(run.name, 'A', 'B', 'change'); const show = (name, f, digits = 1, noise = 0) => { const [x, y] = [f(run), f(o)]; if (x != null && y != null && Number.isFinite(x + y)) line(`  ${name}`, x.toFixed(digits), y.toFixed(digits), change(x, y) + (noise && Math.abs(x - y) <= noise ? ', within the swing' : '')); };
    if (run.stops[0].ms && o.stops[0].ms) { const sw = Math.max(...[run, o].map((r) => usual(r, (s) => s.swing || 0))), top = (r) => r.stops.reduce((a, s) => (s.ms > a.ms ? s : a)); show('ms, usual', (r) => usual(r, (s) => s.ms), 1, sw); show('ms, slowest place', (r) => top(r).ms, 1, Math.max(top(run).swing || 0, top(o).swing || 0)); show('cpu ms', (r) => usual(r, (s) => s.cpu)); show('swing ms', (r) => usual(r, (s) => s.swing)); }
    show('ride fps', (r) => r.ride?.all.fps); show('ride, slowest 1% ms', (r) => r.ride?.all.ms?.p99); show('draw calls', (r) => usual(r, (s) => s.calls), 0); show('triangles', (r) => usual(r, (s) => s.triangles), 0);
    show('ready ms', (r) => (run.stops[0].ms ? r.load.readyMs : null), 0); show('downloaded MB', (r) => r.load.network.MB); show('shapes MB', (r) => r.memory?.shapesMB); show('pictures MB', (r) => r.memory?.picturesMB);
  }
}

// @sec: counting
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
export async function count({ site, runs = [], stops = 0, size = '390x844@3', jobs = Math.max(1, Math.min(3, cpus().length - 1)), query = '&count=1', log = () => {} }) {
  const { chromium } = createRequire(import.meta.url)('playwright'), root = resolve(site), three = process.env.THREE_DIR || fileURLToPath(new URL('../../node_modules/three', import.meta.url)), [, width, height, ratio] = /^(\d+)x(\d+)(?:@([\d.]+))?$/.exec(size) || (() => { throw new Error('--size is like 390x844@3'); })();
  const { allRuns, pageOf } = await import(pathToFileURL(join(root, 'play/bench_ride.js')).href), all = await allRuns(async (u) => JSON.parse(readFileSync(join(root, u), 'utf8'))), ids = (e) => [e.city, e.track, e.route], want = all.filter((e) => !runs.length || ids(e).some((i) => runs.includes(i))), missing = runs.filter((r) => !all.some((e) => ids(e).includes(r)));
  if (missing.length) throw new Error(`no such run: ${missing.join(', ')}. There are: ${all.map((e) => e.city || e.track).join(', ')}`);
  const srv = createServer((q, r) => { const p = join(root, normalize(decodeURIComponent(q.url.split('?')[0]))); let d = null; try { if (p.startsWith(root)) d = readFileSync(p); } catch { /* 404 */ } r.writeHead(d ? 200 : 404, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(d); }); await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const inCity = want.filter((e) => e.city), share = Math.max(1, jobs - 1), city = Array.from({ length: Math.min(share, inCity.length) }, (_, k) => inCity.filter((_, i) => i % share === k)); // San Francisco takes half a minute to load, so its runs share a page or two; a level takes seconds
  const pages = [...city.map((l) => ({ name: l.map((e) => e.name).join(' + '), of: { city: l.map((e) => e.city).join() } })), ...want.filter((e) => e.track).map((e) => ({ name: e.name, of: e }))], list = pages.map((p) => pageOf(p.of) + query + (stops ? `&stops=${stops}` : '')), got = new Array(list.length); let at = 0;
  const worker = async () => {
    while (at < list.length) {
      const n = at++, name = pages[n].name, b = await chromium.launch(); // a browser of its own: the pages of one would share a process
      try {
        const touch = +width < 800, pg = await (await b.newContext({ viewport: { width: +width, height: +height }, deviceScaleFactor: +(ratio || 1), isMobile: touch, hasTouch: touch })).newPage(); let wrong = ''; pg.on('pageerror', (e) => { wrong ||= e.message; });
        await pg.route((u) => u.hostname !== 'localhost', (r) => { const m = /three@[\d.]+\/(.*)/.exec(r.request().url()), f = m && join(three, m[1].split('?')[0]); return f && existsSync(f) ? r.fulfill({ contentType: 'text/javascript', path: f }) : m ? r.continue() : r.abort(); });
        await pg.goto(`http://localhost:${srv.address().port}/${list[n]}`); await pg.waitForFunction(() => window.__bench || document.querySelector('#load.bad'), null, { timeout: 300000, polling: 500 }); const R = await pg.evaluate(() => window.__bench); if (!R) throw new Error(wrong || 'the page did not start');
        got[n] = R; log(`${name}: ${R.runs.length ? `${R.runs.reduce((k, r) => k + r.stops.length, 0)} stops` : R.lost.map((l) => l.why).join()}`);
      } catch (e) { got[n] = { runs: [], lost: [{ name, why: e.message.split('\n')[0] }] }; log(`${name}: ${e.message.split('\n')[0]}`); } finally { await b.close(); }
    }
  };
  try { await Promise.all(Array.from({ length: Math.min(jobs, list.length) }, worker)); } finally { srv.close(); }
  const first = got.find((r) => r.device); if (!first) throw new Error(`nothing was counted: ${got.flatMap((r) => r.lost).map((l) => l.why)[0]}`); return { ...first, way: 'count', runs: got.flatMap((r) => r.runs), lost: got.flatMap((r) => r.lost) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [what, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest.splice(i, 2)[1]; };
  const o = { runs: (opt('runs', '') || '').split(',').filter(Boolean), stops: +opt('stops', 0), size: opt('size', '390x844@3'), jobs: +opt('jobs', 0) || undefined, site: opt('site', fileURLToPath(new URL('../../site/v3', import.meta.url))), log: (t) => console.error(t) };
  try {
    if (what === 'count' && rest.length === 1) { const R = await count(o); writeFileSync(rest[0], JSON.stringify(R)); for (const r of R.runs) line(r.name, `${Math.round(usual(r, (s) => s.triangles) / 1000)}k tri`, `${Math.round(usual(r, (s) => s.calls))} calls`, `most ${Math.round(Math.max(...r.stops.map((s) => s.triangles)) / 1000)}k`, `${r.load.network.MB} MB`); process.exitCode = R.lost.length ? 1 : 0; }
    else if (what === 'estimate' && rest.length >= 1 && rest.length <= 3) estimate(...rest); else if (what === 'compare' && rest.length === 2) compare(...rest);
    else { console.error('usage: node tools/play/ride_bench.mjs count <out.json> [--runs a,b] [--stops n] [--size WxH@ratio] [--jobs n] [--site dir] | estimate <device.json> [counts.json [before.json]] | compare <a.json> <b.json>'); process.exitCode = 2; }
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
