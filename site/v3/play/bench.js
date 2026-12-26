/* The benchmark: one flight over a hill, the same on every visit, through four kinds of recorded weather, and a file with what each picture cost. Settings > Performance > Run benchmark;
   in the address ?bench=1, on beta together with ?clouds=<id> and ?city=<id>. How to read the file: docs/perf/README.md.
   Two runs draw the same pictures: the weather is recorded (play/weather/, made by tools/play/bench_weather.py), the traffic and skaters start from one seed (cityHost in app.js), and the page's clock is replaced by
   one that goes on by STEP with every picture. A slow device therefore shows the flight slower, it does not skip any of it. Only the stopwatch reads the real time.
   Change anything that is drawn here (route, weather, STEP) and BENCH has to go up: numbers of different BENCH cannot be compared. */
import { createFlyover } from '../city/flyover.js';
import { createFileSaver } from '../game/ui/savefile.js';

export const BENCH = 1, STEP = 1000 / 60 /* ms of the scene for each picture */, PICTURES = 1200 /* for each weather */;
const ROUTE = 'potrero', FROM = 60, RUN = 320 /* metres of the hill flown along */, GLIDE = 60, SETTLE = 30, WARM = 2, TIMED = 4, ROUNDS = 4, TIMING = 2 /* how the parts are timed; up when that changes: only the costs of two files stop being comparable then */;
export const LEGS = [ // hour: of play/weather/
  { id: 'clear', name: 'Clear day', hour: .5 }, { id: 'overcast', name: 'Overcast', hour: 2.5 }, { id: 'fog', name: 'Fog on the ground', hour: 4.5 }, { id: 'night', name: 'Night, low clouds', hour: 8.5 },
];
export const PARTS = [['above', 0, .22], ['roofs', .22, .36], ['street', .36, .82], ['sky', .82, 1]]; // shares of the flight: down through the clouds, over the roofs, along the hill with the skaters, looking up
const SPOTS = [['above', .08], ['roofs', .26], ['street', .55], ['sky', .97]]; // where the parts of the picture are timed one by one
const WITHOUT = ['nothing', 'clouds', 'buildings', 'half the pixels'];
const CREW = Array.from({ length: 12 }, (_, i) => [-8 + i * 5.5, (i % 2 ? -1 : 1) * (1 + (i * 7 % 5) * .6), .8 + (i % 3) * .3, [0xff7a2f, 0x39c6ff, 0xffc93c, 0x8cf07a][i % 4]]);

// @sec: the flight
const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bezier = (a, b, c, d, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };

/** at(m, out), len, ground, roof: as for createFlyover. -> pose(u, out): u = 0..1 of the flight; out = camera x y z, looked at lx ly lz, crew. Scene metres, heights stretched. */
export function createPath({ at, len, ground, roof }) {
  const air = createFlyover({ at, len, ground, roof, crew: CREW }), [, , DOWN] = PARTS[1], [, , LAST] = PARTS[2], a = air.pose(FROM), b = air.pose(FROM + 5), L = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / L, dz = (b.z - a.z) / L;
  const speed = RUN / (LAST - DOWN), back = speed * DOWN / 3, over = (x, y, z) => Math.max(y, ground(x, z) + 12, roof ? roof(x, z) + 12 : -1e9); // back: so that the way down ends as fast as the run begins
  const P = [[a.x - 900, 2250, a.z + 1900], [a.x - 300, a.y + 190, a.z + 700], [a.x - dx * back, a.y + 8, a.z - dz * back], [a.x, a.y, a.z]], far = [a.x, 100, a.z - 2500], secs = PICTURES * STEP / 1000;
  return function pose(u, out = {}) {
    let s = FROM, v = 0;
    if (u < DOWN) {
      const t = u / DOWN, k = ease(.1, 1, t); out.x = bezier(P[0][0], P[1][0], P[2][0], P[3][0], t); out.y = bezier(P[0][1], P[1][1], P[2][1], P[3][1], t); out.z = bezier(P[0][2], P[1][2], P[2][2], P[3][2], t);
      out.y = mix(over(out.x, out.y, out.z), out.y, ease(.8, 1, t)); out.lx = mix(far[0], a.lx, k); out.ly = mix(far[1], a.ly, k); out.lz = mix(far[2], a.lz, k); v = speed / secs * ease(.6, 1, t);
    } else {
      const t = clamp((u - LAST) / (1 - LAST), 0, 1), up = ease(0, .7, t); s = FROM + speed * (Math.min(u, LAST) - DOWN) + GLIDE * (1 - (1 - t) ** 2); v = u < LAST ? speed / secs : 2 * GLIDE / (1 - LAST) * (1 - t) / secs;
      air.pose(s, out); out.y = mix(out.y, ground(out.x, out.z) + 9, up); out.lx = mix(out.lx, out.x - 180, up); out.lz = mix(out.lz, out.z - 195, up); out.ly = mix(out.ly, out.y + 225, up);
    }
    out.crew = air.crew(s, v, u * secs, out.crew || []); return out;
  };
}

// @sec: numbers
const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
export function spread(list) {
  const a = list.filter((v) => v != null && Number.isFinite(v)).sort((x, y) => x - y); if (!a.length) return null; const q = (p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
  return { mean: r1(a.reduce((s, v) => s + v, 0) / a.length), median: r1(q(.5)), p95: r1(q(.95)), p99: r1(q(.99)), worst: r1(a[a.length - 1]) };
}
/// rows: one a picture, { ms, cpu, gpu, calls, triangles, clouds }.
export function sum(rows) {
  const of = (k) => rows.map((r) => r[k]), ms = spread(of('ms')), n = of('ms').filter((v) => v != null), top = (k) => Math.max(...of(k));
  return { pictures: rows.length, fps: ms && r1(1000 / ms.mean), ms, cpu: spread(of('cpu')), gpu: spread(of('gpu')), over20ms: n.filter((v) => v > 20).length, over50ms: n.filter((v) => v > 50).length,
    calls: { median: spread(of('calls')).median, most: top('calls') }, triangles: { median: spread(of('triangles')).median, most: top('triangles') }, cloudsDrawn: rows.reduce((s, r) => s + r.clouds, 0) };
}
/// How many pictures were drawn at each size: for the flight and for each part of it. rows: { size, part }.
export function sizesOf(rows) { const n = {}; for (const r of rows) for (const k of ['all', r.part]) { n[k] ||= {}; n[k][r.size] = (n[k][r.size] || 0) + 1; } return n; }
/// ms: what one picture took, once a round. The middle of them, and how far apart they were.
export function settle(ms) { const a = [...ms].sort((x, y) => x - y), h = a.length >> 1; return { ms: r1(a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2), swing: r1(a[a.length - 1] - a[0]) }; }
/* time on the graphics chip, where the browser tells it (Chrome, not Safari). Answers come a few pictures later */
function gpuTimer(gl) {
  const X = gl.getExtension('EXT_disjoint_timer_query_webgl2'), open = []; let q = null;
  return {
    there: !!X, begin() { if (!X || open.length > 40) return; q = gl.createQuery(); gl.beginQuery(X.TIME_ELAPSED_EXT, q); }, end(row) { if (q) { gl.endQuery(X.TIME_ELAPSED_EXT); open.push([q, row]); q = null; } },
    read() {
      if (!X) return; const bad = gl.getParameter(X.GPU_DISJOINT_EXT);
      while (open.length && gl.getQueryParameter(open[0][0], gl.QUERY_RESULT_AVAILABLE)) { const [k, row] = open.shift(); if (!bad) row.gpu = r1(gl.getQueryParameter(k, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(k); }
    }, get waiting() { return open.length; },
  };
}
function still(gl) { // the picture as a JPEG. Read back pixel by pixel: the fog leaves an alpha in the canvas that spoils a direct copy
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, a = new Uint8Array(w * h * 4), c = el('canvas', { width: w, height: h }), x = c.getContext('2d'), m = x.createImageData(w, h); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a);
  for (let y = 0; y < h; y++) m.data.set(a.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); for (let i = 3; i < m.data.length; i += 4) m.data[i] = 255; x.putImageData(m, 0, 0); return c.toDataURL('image/jpeg', .85);
}
function browser() { // name and version only
  const u = navigator.userAgent, m = [['Edge', /Edg\w*\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/([\d.]+).*Safari/]].map(([n, r]) => [n, r.exec(u)]).find(([, r]) => r);
  const os = [['iOS', /iPhone|iPad/], ['Android', /Android/], ['Windows', /Windows/], ['Mac', /Mac OS/], ['Linux', /Linux/]].find(([, r]) => r.test(u)); return { browser: m ? `${m[0]} ${m[1][1]}` : 'unknown', system: os ? os[0] : 'unknown' };
}

// @sec: panel
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const CSS = `
body.benching>:not(#mid):not(#overlay):not(.bench){display:none!important}
body.benching #stage>:not(#gl){display:none!important}
.bench{position:fixed;z-index:95;color:var(--ui-ink);font:400 var(--ui-t2)/1.4 var(--ui-font);font-variant-numeric:tabular-nums}
.bench *{box-sizing:border-box}
.bench.now{left:var(--ui-edge);right:var(--ui-edge);top:calc(var(--ui-edge) + env(safe-area-inset-top));display:flex;gap:12px;align-items:center;justify-content:space-between;text-shadow:var(--ui-halo)}
.bench.card{left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,calc(100vw - 2*var(--ui-edge)));max-height:calc(100dvh - 2*var(--ui-edge));overflow:auto;padding:20px;background:var(--ui-panel);border-radius:var(--ui-round)}
.bench h2{margin:0 0 8px;font:600 var(--ui-t4)/1.2 var(--ui-font)}
.bench p{margin:0 0 12px;color:var(--ui-soft)}
.bench label{display:grid;grid-template-columns:80px 1fr;gap:8px;align-items:center;margin:0 0 8px}
.bench select,.bench button{font:600 var(--ui-t3)/1.2 var(--ui-font);color:inherit;min-height:var(--ui-tap);padding:8px 16px;border:0;border-radius:var(--ui-round);background:none;box-shadow:var(--ui-ring);cursor:pointer}
.bench textarea{width:100%;font:400 16px/1.3 monospace;color:inherit;background:rgb(var(--ui-deep));border:0;border-radius:var(--ui-round);padding:8px}
.bench select{background:rgb(var(--ui-deep));font-weight:400;width:100%}
.bench button.main{min-height:48px;background:#fff;color:rgb(var(--ui-deep));box-shadow:none}
.bench :is(button,select):focus-visible{outline:2px solid var(--ui-warn);outline-offset:2px}
.bench .row{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
.bench table{width:100%;border-collapse:collapse}
.bench :is(th,td){padding:6px 0;text-align:right;font-weight:400;border-bottom:1px solid var(--ui-hush)}
.bench :is(th,td)+:is(th,td){padding-left:12px}
.bench th{vertical-align:bottom;color:var(--ui-soft)}.bench tr>:first-child{text-align:left}`;
const style = () => { if (!document.getElementById('benchcss')) document.head.append(el('style', { id: 'benchcss', textContent: CSS })); };
const button = (text, onclick, main) => el('button', { type: 'button', textContent: text, onclick, className: main ? 'main' : '' });
const card = (title, ...kids) => { style(); const c = el('section', { className: 'bench card' }, el('h2', { textContent: title }), ...kids); c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', title); document.body.append(c); return c; };

/** The address of the benchmark, from the page's own: what would change the flight goes, the choices come in, and `back` holds the page's own address. */
export function there(q, picks = {}) {
  const was = new URLSearchParams(q), p = new URLSearchParams(q); for (const k of ['play', 'route', 'fly', 'night', 'src', 'live', 'oldclouds', 'back']) p.delete(k);
  for (const [k, v] of Object.entries({ bench: 1, ...picks })) p.set(k, v); p.set('back', was.toString()); return p.toString();
}
/** The address the benchmark was started from. */
export function back(q) { const p = new URLSearchParams(q), was = p.get('back'); if (was != null) return was; p.delete('bench'); return p.toString(); }
/* the page again at another address; a private page has none of its own (tools/play/build.mjs) */
const here = () => window.__playq || location.search;
function go(q) { if (window.__playq) { sessionStorage.setItem('deathfog.play', q); location.reload(); } else location.search = q; }

// @sec: the result, kept and sent
const KEPT = 'deathfog.bench', keepLast = (R) => { try { localStorage.setItem(KEPT, JSON.stringify(R)); } catch (e) { /* no storage */ } }; // the last run stays in this browser: closing the page must not lose it
export const lastRun = () => { try { const R = JSON.parse(localStorage.getItem(KEPT)); return R && R.legs ? R : null; } catch (e) { return null; } };
/** The report as text short enough to paste into a chat. */
export function brief(R) {
  const d = R.device, n = (v) => (v == null ? '-' : Math.round(v * 10) / 10), k = (v) => Math.round(v / 1000) + 'k', out = [
    `Death Fog benchmark ${R.bench}, ${R.made}, version ${R.app ? `${R.app.version} ${R.app.commit}` : '-'}, ${R.channel}, clouds ${R.clouds}, city ${R.city}`,
    `${d.browser}, ${d.system}, ${d.gpu}, cores ${d.cores || '-'}, screen ${d.window.join('x')} at ${d.pixelRatio}, ${d.screenHz} Hz, ${R.flight.picturesPerWeather} pictures, interrupted ${R.interrupted}, loaded ${n(R.loadedAfterMs / 1000)} s`,
    `settings ${JSON.stringify(R.quality)}`, 'weather/part: fps | ms median, p95, p99, worst | cpu median, p99 | gpu median | over 50 ms | calls | triangles | clouds drawn'];
  for (const l of R.legs) {
    out.push(`${l.id}: drawn at ${l.sizes ? Object.entries(l.sizes.all).map(([s, c]) => `${s} (${c})`).join(' ') : l.renderSizes.join(' ')}, hidden beyond ${l.hiddenBeyond.join(' ') || '-'}, new ${l.newDuringFlight.geometries} shapes ${l.newDuringFlight.textures} textures`);
    for (const [id, a] of [['all', l.all], ...Object.entries(l.parts)]) { const m = a.ms || {}, c = a.cpu || {}; out.push(` ${id}: ${n(a.fps)} | ${n(m.median)} ${n(m.p95)} ${n(m.p99)} ${n(m.worst)} | ${n(c.median)} ${n(c.p99)} | ${n(a.gpu && a.gpu.median)} | ${a.over50ms} | ${a.calls.median} | ${k(a.triangles.median)} | ${a.cloudsDrawn}`); }
    out.push(` slowest: ${l.slowest.slice(0, 3).map((x) => `${n(x.ms)} at ${x.picture}`).join(', ')}`);
  }
  if (R.costs.length) { out.push(`ms for one picture without ${WITHOUT.join(' / ')}, ~ largest swing between rounds`); for (const l of R.legs) out.push(`${l.id}: ` + SPOTS.map(([s]) => `${s} ${WITHOUT.map((w) => n(R.costs.find((c) => c.weather === l.id && c.spot === s && c.without === w)?.ms)).join('/')}~${n(Math.max(...R.costs.filter((c) => c.weather === l.id && c.spot === s).map((c) => c.swing || 0)))}`).join(', ')); }
  return out.join('\n');
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* not allowed here: the old way */ }
  const t = el('textarea', { value: text, readOnly: true }); t.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px'; document.body.append(t); t.focus(); t.setSelectionRange(0, text.length); let ok = false; try { ok = document.execCommand('copy'); } catch (e) { /* no */ } t.remove(); return ok;
}

/** What the button in the settings opens. beta: clouds and city can be chosen. now = { clouds, city }: what this page shows. */
export async function offer({ beta, now }) {
  if (document.querySelector('.bench.card')) return; const picks = {}, last = lastRun();
  const c = card('Benchmark', el('p', { textContent: 'The camera flies over Potrero Hill four times: on a clear day, under clouds, in fog and at night. Then it times a few pictures one by one. This takes about two minutes, longer on a slow device.' }),
    el('p', { textContent: 'Leave the page open and don\'t touch it. On a phone, turn off low power mode. Afterwards you can share or copy the results.' }));
  if (beta) {
    const [{ CLOUDS }, { CITIES }, own] = await Promise.all([import('../clouds/registry.js'), import('../city/cities.js'), fetch('lasercity/try/index.json').then((r) => (r.ok ? r.json() : [])).catch(() => [])]);
    const cities = [...CITIES, ...own.map((id) => ({ id, name: id }))]; if (!cities.some((x) => x.id === now.city)) cities.push({ id: now.city, name: now.city });
    for (const [key, label, list] of [['clouds', 'Clouds', CLOUDS], ['city', 'City', cities]]) { const s = el('select'); for (const x of list) s.append(el('option', { value: x.id, textContent: x.name, selected: x.id === now[key] })); picks[key] = s; c.append(el('label', {}, el('span', { textContent: label }), s)); }
  }
  const start = button('Start', () => go(there(here(), Object.fromEntries(Object.entries(picks).map(([k, s]) => [k, s.value])))), true);
  c.append(el('div', { className: 'row' }, start, ...(last ? [button('Last results', () => { c.remove(); show(last, true); })] : []), button('Cancel', () => c.remove()))); start.focus();
}

// @sec: the run
/** host: benchHost() in app.js. Resolves to the report once all of it is drawn. */
export async function run(host) {
  style(); document.body.classList.add('benching'); const q = host.q, N = clamp(Math.round(+q.get('pictures')) || PICTURES, 20, PICTURES), keep = +q.get('keep') || 0, kept = []; // ?pictures=: fewer, over the same flight, for a try on a slow machine; ?keep=: so many of each weather are kept as JPEG (window.__benchKept; spoils the times); ?costs=0: without the last part; ?rounds=: how often the parts are timed there
  const say = el('span', { textContent: 'Loading the benchmark…' }), top = el('div', { className: 'bench now' }, say, button('Stop', () => go(back(here())))); say.setAttribute('role', 'status'); document.body.append(top);
  const real = performance.now.bind(performance), { renderer, fog } = host, gl = renderer.getContext(), info = renderer.info; let scene = 1000, want = null, draw = null, hidden = 0;
  host.drive((ts, d) => { draw = d; const w = want; want = null; if (w) w(ts); else d(scene); }); // until the flight starts the scene stands still, so that loading time does not move the traffic
  const picture = () => new Promise((ok) => { want = ok; }), away = () => { if (document.hidden) hidden++; }; document.addEventListener('visibilitychange', away);
  let lock = null; try { lock = await navigator.wakeLock.request('screen'); } catch (e) { /* the screen may go dark on this browser */ }

  while (!window.__ready || !window.__liveFull) await new Promise((r) => setTimeout(r, 100));
  const city = await host.view(); if (!city) throw new Error('the city did not load'); await city.laid; const loaded = Math.round(real());
  const route = host.route(q.get('run') || ROUTE), path = createPath({ ...route, ground: host.heightAt, roof: (x, z) => city.world.roofAt(x, z) * host.EX }), aim = {}; path(0, aim); host.aim = aim;
  const quality = { ...host.settings(), fogTier: fog.tier, fog: fog.info().split('\n')[0] }, timer = gpuTimer(gl), legs = [];
  scene = Math.max(600000, Math.ceil(real() + 1000)); performance.now = () => scene; // later than any time the page has seen, or things that ease along would run backwards; and the same on every visit, for the waves
  info.autoReset = false; host.setPlaying(true);
  const ready = async (leg, poses) => { // everything the flight will need is there and has been drawn once
    host.hour = leg.hour; const t0 = real();
    for (let i = 0; i < poses; i++) { path(i / (poses - 1), aim); for (let k = 0; ; k++) { await picture(); host.invalidate(2); draw(scene); if (k > 0 && (!/waiting for data/.test(fog.info()) || real() - t0 > 20000)) break; } }
    path(0, aim); while (real() - t0 < 1000) { await picture(); host.invalidate(2); draw(scene); }
    scene += 1000; // clouds and light that waited for their turn now all get it at once, however long the loading took
  };
  const step = (row) => { // the next picture of the scene
    scene += STEP; host.invalidate(2); info.reset(); const p0 = fog.passes || 0, t0 = real(); draw(scene); row.cpu = r1(real() - t0); row.calls = info.render.calls; row.triangles = info.render.triangles; row.clouds = (fog.passes || 0) - p0; if (window.__city?.userData.hider) (window.__hide ||= []).push({ ...window.__city.userData.hider.stats, part: row.part }); return row;
  };
  if (q.get('spike') === 'phone') { const m = await import('./hidetest.js'); await m.default({ host, say, real, aim, gl, renderer, picture, browser, quality, draw: () => { scene += STEP; host.invalidate(2); info.reset(); draw(scene); return { calls: info.render.calls, tri: info.render.triangles }; } }); return new Promise(() => {}); }
  if (q.get('spike')) { const m = await import('./spike.js'); window.__spike = await m.default({ host, q, draw: () => { host.invalidate(2); info.reset(); draw(scene); return { calls: info.render.calls, tri: info.render.triangles }; }, step: () => { scene += STEP; }, picture, path, aim, real, gl, renderer }); return { legs: [], costs: [], made: '', device: {}, flight: {} }; }
  try {
    for (const leg of LEGS) await ready(leg, leg === LEGS[0] && N > 200 ? 40 : 12); // fetched and drawn once before anything is timed
    for (const [n, leg] of LEGS.entries()) {
      say.textContent = `${leg.name}, ${n + 1} of ${LEGS.length}`; await ready(leg, 4); for (let i = 0; i < SETTLE; i++) { await picture(); step({}); }
      const rows = [], size = host.vec2(), cuts = new Set(), memory = { ...info.memory }; let last = null, seen = hidden;
      for (let i = 0; i <= N; i++) {
        const ts = await picture(); timer.read(); if (last !== null) rows[i - 1].ms = hidden === seen ? r1(ts - last) : null; last = ts; seen = hidden; if (i === N) { draw(scene); break; }
        const u = i / N, row = { ms: null, cpu: 0, gpu: null, part: PARTS.find(([, a, b]) => u >= a && u < b)[0] }; path(u, aim); timer.begin(); step(row); timer.end(row); rows.push(row); if (keep && i % Math.ceil(N / keep) === 0) kept.push([`${leg.id}-${i}`, still(gl)]);
        renderer.getDrawingBufferSize(size); row.size = `${size.x}x${size.y}`; const cut = host.settings().cut; if (cut) cuts.add(Math.round(cut));
      }
      for (let i = 0; i < 60 && timer.waiting; i++) { await picture(); timer.read(); draw(scene); }
      legs.push({ id: leg.id, name: leg.name, all: sum(rows), parts: Object.fromEntries(PARTS.map(([id]) => [id, sum(rows.filter((r) => r.part === id))])), sizes: sizesOf(rows), hiddenBeyond: [...cuts].slice(0, 12), newDuringFlight: { geometries: info.memory.geometries - memory.geometries, textures: info.memory.textures - memory.textures },
        slowest: rows.map((r, i) => ({ picture: i, ...r })).filter((r) => r.ms).sort((x, y) => y.ms - x.ms).slice(0, 10), pictures: { ms: rows.map((r) => r.ms), cpu: rows.map((r) => r.cpu), gpu: timer.there ? rows.map((r) => r.gpu) : null, clouds: rows.map((r) => r.clouds).join('') } });
    }
    const seenBuildings = host.buildings.visible, px = new Uint8Array(4), costs = [], rounds = clamp(Math.round(+q.get('rounds')) || ROUNDS, 1, ROUNDS); // the same pictures as fast as they go, the screen's own rhythm left out; reading one pixel back waits for the graphics chip
    const without = (w) => { fog.setVisible(w !== 'clouds'); host.buildings.visible = w === 'buildings' ? false : seenBuildings; host.scale = w === 'half the pixels' ? Math.SQRT1_2 : 1; };
    if (q.get('costs') !== '0') for (const [n, leg] of LEGS.entries()) {
      say.textContent = `Timing the parts, ${n + 1} of ${LEGS.length}`; await ready(leg, 4);
      for (const [spot, u] of SPOTS) {
        const got = WITHOUT.map((w) => ({ w, times: [], row: {} }));
        for (let k = 0; k < rounds; k++) for (const g of k % 2 ? [...got].reverse() : got) { // there and back again: a chip that speeds up or slows down meanwhile then does so for all of them alike
          await picture(); without(g.w); let t0 = 0; const shot = (i) => { path(u + i / PICTURES, aim); g.row = step({}); renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
          for (let i = 0; i < WARM; i++) shot(i); t0 = real(); for (let i = WARM; i < WARM + TIMED; i++) shot(i); g.times.push((real() - t0) / TIMED); // all at once: Safari's clock only knows whole ms
        }
        for (const g of got) costs.push({ weather: leg.id, spot, without: g.w, ...settle(g.times), calls: g.row.calls, triangles: g.row.triangles });
      }
      without('nothing');
    }
    window.__benchKept = kept; return await report();
    async function report() {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info'), version = await fetch('version.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null), every = legs.flatMap((l) => l.pictures.ms).filter(Boolean).sort((a, b) => a - b);
      return {
        what: 'Death Fog benchmark', bench: BENCH, timing: TIMING, made: new Date().toISOString().slice(0, 16) + 'Z', app: version ? { version: version.version, commit: version.commit } : null, channel: host.beta ? 'beta' : 'live', clouds: host.clouds, city: host.city,
        read: {
          ms: 'time from one picture to the next. The screen sets a floor: a 60 Hz screen never shows less than 16.7', cpu: 'time of the page\'s own code for a picture (ms)', gpu: 'time on the graphics chip (ms); null where the browser does not tell',
          costs: 'pictures drawn as fast as they go, without the screen\'s floor. Compare "without: nothing" with the others: the difference is what that part costs. swing: how far the rounds were apart; a smaller difference than that means nothing', sizes: 'how many pictures were drawn at which size, in pixels', clouds: 'one digit a picture: how often the clouds were drawn anew', hiddenBeyond: 'metres; buildings farther off were not drawn', newDuringFlight: 'things built during the flight; a reason for single slow pictures',
        },
        device: { ...browser(), gpu: dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'not told', cores: navigator.hardwareConcurrency || null, memoryGB: navigator.deviceMemory || null, touch: host.isTouch, window: [innerWidth, innerHeight], pixelRatio: r1(devicePixelRatio), screenHz: every.length ? Math.round(1000 / every[Math.floor(every.length * .1)]) : null },
        quality, flight: { route: ROUTE, picturesPerWeather: N, stepMs: r1(STEP) }, loadedAfterMs: loaded, interrupted: hidden, programs: info.programs ? info.programs.length : null, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, costs, legs,
      };
    }
  } finally {
    delete performance.now; info.autoReset = true; host.scale = 1; host.setPlaying(false); document.removeEventListener('visibilitychange', away); if (lock) lock.release().catch(() => {}); top.remove(); host.drive(() => {}); // the last picture stays, and the device can rest
  }
}

// @sec: the result
/** old: a run from before, shown on the map and not on the benchmark's own page. */
export function show(R, old = false) {
  const save = createFileSaver({ what: 'Results' }), note = el('p', { textContent: R.interrupted ? 'The page was in the background for a while, so run it again for good numbers.' : '' }), cost = (id) => { const of = (w) => R.costs.filter((c) => c.weather === id && c.without === w).reduce((s, c) => s + c.ms, 0) / SPOTS.length; return R.costs.length ? `${of('nothing').toFixed(1)} ms` : '–'; }; note.setAttribute('role', 'status');
  const table = el('table', {}, el('tr', {}, ...['', 'Frames per second', 'Slowest 1%', 'Time to draw one'].map((t) => el('th', { textContent: t, scope: 'col' }))), ...R.legs.map((l) => el('tr', {}, ...[l.name, l.all.fps === null ? '–' : Math.round(l.all.fps), l.all.ms ? `${Math.round(l.all.ms.p99)} ms` : '–', cost(l.id)].map((t) => el('td', { textContent: t })))));
  const name = `deathfog-benchmark-${R.made.replace(/[-:Z]/g, '').replace('T', '-')}-${R.clouds}-${R.city}`, text = JSON.stringify(R), say = (t) => { note.textContent = t; }, row = [];
  // An iPhone may open a download as a page of text whose address works nowhere else, so where files can be shared the share sheet comes first. As .txt: every browser shares that, and every chat takes it
  let file = null; try { const f = new File([text], name + '.txt', { type: 'text/plain' }); if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) file = f; } catch (e) { /* no sharing here */ }
  if (file) row.push(button('Share results', () => navigator.share({ files: [file] }).then(() => say('Results shared'), (e) => { if (e.name !== 'AbortError') say('Sharing did not work here. Use Copy results.'); }), true));
  else row.push(button('Save results', async () => say(await save(name + '.json', text)), true));
  row.push(button('Copy results', async () => { const t = brief(R); if (await copy(t)) return say('Copied. Paste it into the chat.'); say('Copying did not work here. Select this text instead:'); if (!c.querySelector('textarea')) note.after(el('textarea', { value: t, readOnly: true, rows: 6 })); }));
  row.push(...(old ? [button('Close', () => c.remove())] : [button('Run again', () => location.reload()), button('Back to the map', () => go(back(here())))]));
  const c = card(old ? `Benchmark results, ${new Date(R.made).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'Benchmark results', table, note, el('div', { className: 'row' }, ...row));
}
export async function start(host) {
  try { const R = await run(host); keepLast(R); window.__bench = R; show(R); } catch (e) { console.error(e); card('The benchmark did not finish', el('p', { textContent: e.message || 'Something went wrong.' }), el('div', { className: 'row' }, button('Try again', () => location.reload(), true), button('Back to the map', () => go(back(here()))))); }
}
