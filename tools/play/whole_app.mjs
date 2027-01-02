/* Collect the whole app, the Overworld, San Francisco and every level, into one folder that can be published as a private page, so that a change to all of it can be tried before it goes to beta.
     node tools/play/whole_app.mjs <out dir> [--title "..."]
   Such a page has one address, no live weather and no server to play online. So index.html is a shell with the page one is on in a frame, every page finds an address of its own in window.__loc (written in place of `location`), San Francisco plays a recorded night,
   and the Overworld's map pictures come along in a few files (tiles/; fetched once into playground_pages/.tiles). Prints { files, bytes } as JSON. */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const V3 = fileURLToPath(new URL('../../site/v3/', import.meta.url)), CACHE = fileURLToPath(new URL('../../playground_pages/.tiles/', import.meta.url)), args = process.argv.slice(2), at = args.indexOf('--title'), title = at >= 0 ? args.splice(at, 2)[1] : 'Preview of the game', out = args[0];
const NIGHT = '2026-09-20', START = 62, PAGES = ['index.html', 'overworld.html', 'game.html']; // frame of the night to open on: 10 minutes each from 18:00
if (!out) { console.error('usage: node tools/play/whole_app.mjs <out dir> [--title "..."]'); process.exit(2); }
if (existsSync(out) && readdirSync(out).length && !existsSync(join(out, 'whole_app.txt'))) { console.error(`${out} is not empty and is not an earlier build`); process.exit(2); }
rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'replay'), { recursive: true }); writeFileSync(join(out, 'whole_app.txt'), `${title}\n`);

// @sec: the files
for (const f of readdirSync(V3)) if (/\.(js|css|bin)$/.test(f) && !/^(party|macro)/.test(f) || f === 'macro.js' || f === 'macrocalc.js') cpSync(join(V3, f), join(out, f));
for (const d of ['game', 'city', 'ui', 'clouds', 'gpu', 'data', `replay/${NIGHT}`]) cpSync(join(V3, d), join(out, d), { recursive: true, filter: (p) => !/\.(md|txt|py)$/.test(p) });
const code = readdirSync(V3, { recursive: true }).map(String).filter((f) => /\.(js|json)$/.test(f) && !/^(lasercity|story|animations)/.test(f)).map((f) => readFileSync(join(V3, f), 'utf8')).join('\n'); mkdirSync(join(out, 'lasercity')); mkdirSync(join(out, 'play')); cpSync(join(V3, 'play/camera.js'), join(out, 'play/camera.js'));
for (const f of readdirSync(join(V3, 'lasercity'))) if (f.split('.').length === 3 && code.includes(f.split('.')[1])) cpSync(join(V3, 'lasercity', f), join(out, 'lasercity', f)); // only the versions in use
const replay = JSON.parse(readFileSync(join(V3, 'replay/index.json'))); replay.nights = replay.nights.filter((n) => n.id === NIGHT); writeFileSync(join(out, 'replay/index.json'), JSON.stringify(replay));

/* `location` cannot be replaced in a page, so its name is */
const own = (s) => s.replace(/(?<![\w$.'"-])top(?=\.(location|history)\b)/g, '__top').replace(/\b(win|window|globalThis|w|NAV|__top|contentWindow)(\??)\.location\b/g, '$1$2.__loc').replace(/(?<![\w$.'"/-])location(?=\??\.[a-z])/g, '__loc').replace('relayUrl(setup.online, location)', 'relayUrl(setup.online, __loc)')
  .replace('`https://basemap.nationalmap.gov/arcgis/rest/services/${name}/MapServer/tile/${z}/${y}/${x}`', '(window.top0 || window).__tile(name, z, y, x)').replace(/\bframe\.src = (url|href)\b/g, '__frame(frame, $1)');
for (const f of readdirSync(out, { recursive: true }).map(String)) if (f.endsWith('.js') && !/vendor|three/.test(f)) { const p = join(out, f), s = readFileSync(p, 'utf8'), t = own(s); if (t !== s) writeFileSync(p, t); }

// @sec: a level's numbers in one file, as a page is published file by file
function packed(base, keep) { // in every page and in the worker: fetch() takes them out of it again
  const real = self.fetch.bind(self), at = new URL('game/tracks/', base).href;
  const open = (id) => keep[id] ||= real(`${at}${id}.bin`).then(async (r) => { if (!r.ok) throw new TypeError(`${id}: ${r.status}`); const b = await r.arrayBuffer(), n = new DataView(b).getUint32(0, true); return { b, from: 4 + n, files: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) }; }).catch((e) => { delete keep[id]; throw e; });
  self.fetch = async (what, how) => {
    const u = typeof what === 'string' ? new URL(what, base).href : what.href || what.url, [, id, name] = (u.startsWith(at) && /^([^/?]+)\/([^?]+\.(?:bin|json))(?:\?|$)/.exec(u.slice(at.length))) || []; if (!id) return real(what, how);
    const p = await open(id), f = p.files[name]; if (!f) return new Response('', { status: 404 }); return new Response(p.b.slice(p.from + f[0], p.from + f[0] + f[1]), { headers: { 'content-type': name.endsWith('.json') ? 'application/json' : 'application/octet-stream', 'content-length': String(f[1]) } });
  };
}
for (const id of readdirSync(join(out, 'game/tracks'))) {
  const dir = join(out, 'game/tracks', id); if (!statSync(dir).isDirectory()) continue; rmSync(join(dir, 'source'), { recursive: true, force: true });
  const files = {}, all = []; let size = 0; for (const n of readdirSync(dir, { recursive: true }).map((q) => String(q).replaceAll('\\', '/'))) if (/\.(bin|json)$/.test(n)) { const b = readFileSync(join(dir, n)); files[n] = [size, b.length]; size += b.length; all.push(b); rmSync(join(dir, n)); }
  const head = Buffer.from(JSON.stringify(files)), long = Buffer.alloc(4); long.writeUInt32LE(head.length); writeFileSync(join(out, `game/tracks/${id}.bin`), Buffer.concat([long, head, ...all]));
}
rmSync(join(out, 'game/data/source'), { recursive: true, force: true });
{ const w = join(out, 'overworld_prepare.js'); writeFileSync(w, `if (typeof window === 'undefined') (${packed})(new URL('.', import.meta.url).href, {});\n${readFileSync(w, 'utf8')}`); }

// @sec: the map pictures of the Overworld
const tracks = JSON.parse(readFileSync(join(V3, 'game/tracks/catalog.json'))).tracks, spots = tracks.map((t) => t.origin || t.center || t.location || t).map((o) => [o.lat ?? o[0], o.lon ?? o.lng ?? o[1]]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
const xy = (z, lat, lon) => { const n = 2 ** z, r = lat * Math.PI / 180; return [Math.floor((lon + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)]; }, want = new Map();
const add = (name, z, x, y) => want.set(`${name}/${z}/${y}/${x}`, 1), box = (name, z, a, b) => { const [x0, y0] = xy(z, a[0], a[1]), [x1, y1] = xy(z, b[0], b[1]); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) add(name, z, x, y); };
for (const name of ['USGSShadedReliefOnly', 'USGSHydroCached', 'USGSImageryOnly']) { for (let z = 3; z <= 7; z++) box(name, z, [43, -131], [31, -109]); box(name, 8, [39.5, -124.5], [33, -117]); if (name === 'USGSImageryOnly') continue; for (let z = 9; z <= 12; z++) for (const [lat, lon] of spots) { const [x, y] = xy(z, lat, lon); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) add(name, z, x + i, y + j); } }
mkdirSync(CACHE, { recursive: true }); const keys = [...want.keys()], file = (k) => join(CACHE, k.replaceAll('/', '_')), missing = keys.filter((k) => !existsSync(file(k)));
if (missing.length) { writeFileSync(join(CACHE, 'list.txt'), missing.map((k) => { const [name, z, y, x] = k.split('/'); return `url = "https://basemap.nationalmap.gov/arcgis/rest/services/${name}/MapServer/tile/${z}/${y}/${x}"\noutput = "${file(k)}"`; }).join('\n')); try { execFileSync('curl', ['-sS', '-f', '--parallel', '--parallel-max', '12', '-m', '400', '-K', join(CACHE, 'list.txt')], { stdio: ['ignore', 'ignore', 'ignore'] }); } catch { /* the sea has none */ } }
const packs = {}; let tiles = 0; for (const k of keys) { if (!existsSync(file(k))) continue; const b = readFileSync(file(k)); if (b.length < 200) continue; const [name, z] = k.split('/'), p = `${name}-${z < 9 ? 'far' : 'near'}`; (packs[p] ||= []).push(`${JSON.stringify(k)}:"${b.toString('base64')}"`); tiles++; }
mkdirSync(join(out, 'tiles')); for (const p in packs) writeFileSync(join(out, `tiles/${p}.json`), `{${packs[p].join(',\n')}}`);

// @sec: the shell, and what every page in it starts with
function start() { // runs in each page, before anything of its own
  let shell = window; while (!shell.__shell) { window.__top = shell; shell = shell.parent; } window.top0 = shell; /* the page on claude.ai around the shell may not be touched */ const frame = window.frameElement, base = shell.__base; window.__base = base; window.__pages = shell.__pages;
  let cur = new URL(frame.__at, base); const list = [{ state: null, url: cur.href }]; let i = 0;
  const go = (v) => { const u = new URL(v, cur.href); if (u.origin !== cur.origin) { open(u.href, '_blank'); return; } if (u.href !== cur.href && u.href.split('#')[0] === cur.href.split('#')[0]) { cur = u; list.splice(++i, 9, { state: null, url: u.href }); dispatchEvent(new Event('hashchange')); return; } shell.__frame(frame, u.href); };
  const loc = { assign: go, replace: go, reload: () => shell.__frame(frame, cur.href), toString: () => cur.href }; for (const k of ['href', 'search', 'hash', 'pathname']) Object.defineProperty(loc, k, { get: () => cur[k], set: (v) => { if (k === 'href') { go(v); return; } const u = new URL(cur.href); u[k] = v; go(u.href); } }); for (const k of ['origin', 'hostname', 'host', 'protocol', 'port']) Object.defineProperty(loc, k, { get: () => (k === 'hostname' ? 'preview' : cur[k]) }); window.__loc = loc;
  const put = (push) => (state, _, url) => { if (url !== undefined && url !== null) cur = new URL(url, cur.href); if (push) list.splice(++i, 99, null); list[i] = { state, url: cur.href }; }, step = (d) => { const e = list[i + d]; if (!e) { if (d < 0) shell.__back(frame); return; } i += d; cur = new URL(e.url); setTimeout(() => dispatchEvent(new PopStateEvent('popstate', { state: e.state })), 0); };
  Object.defineProperty(window, 'history', { value: { get state() { return list[i].state; }, get length() { return i + 1; }, scrollRestoration: 'auto', pushState: put(true), replaceState: put(false), back: () => step(-1), forward: () => step(1), go: (d) => (d ? step(d) : loc.reload()) } });
  window.__frame = shell.__frame; window.addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (!a || e.defaultPrevented || a.target === '_blank' || a.hasAttribute('download')) return; const h = a.getAttribute('href'); if (/^(blob|data|mailto):/.test(h)) return; e.preventDefault(); go(h); });
}
const html = Object.fromEntries(PAGES.map((f) => [f, own(readFileSync(join(V3, f), 'utf8')).replace('<head>', `<head><script>(${start})(); (${packed})(window.__base, window.top0.__kept);</script>`)]));
html['index.html'] = html['index.html'].replace('<script type="importmap">', `<script>addEventListener('load', function go() { if (window.__ready) { if (window.__dbg && !/[?&]run=/.test(__loc.search)) { __dbg.tNow = ${START}; } } else setTimeout(go, 200); });</script>\n<script type="importmap">`);
function run() {
  window.__shell = true; window.__kept = {}; const base = window.__base = new URL('.', document.baseURI).href, past = []; let first = null;
  const text = (at) => { const u = new URL(at, base), f = u.pathname.split('/').pop().replace(/\.html$/, '') || 'index'; return window.__pages[`${f}.html`] || window.__pages['index.html']; };
  const whole = (at) => { const u = new URL(at, base); if (/\/(index(\.html)?)?$/.test(u.pathname)) { if (!u.searchParams.has('beta')) u.searchParams.set('beta', '1'); u.searchParams.set('night', window.__night); u.searchParams.set('buses', '0'); u.searchParams.set('feat', '-split'); } return u.href; };
  window.__frame = (frame, at) => { const old = frame.__at; at = whole(at); if (frame === first && old) { past.push(old); const f = make(); f.__at = at; f.srcdoc = text(at); first.replaceWith(f); first = f; return; } frame.__at = at; frame.srcdoc = text(at); };
  window.__back = (frame) => { if (frame === first && past.length) { const to = past.pop(); first.__at = ''; window.__frame(first, to); } };
  const make = () => { const f = document.createElement('iframe'); f.allow = 'autoplay; fullscreen; gamepad; accelerometer; gyroscope; clipboard-write; screen-wake-lock'; f.title = 'Game'; return f; };
  const pack = {}; window.__tile = (name, z, y, x) => { const b = pack[`${name}/${z}/${y}/${x}`]; return b ? `data:${b[0] === 'i' ? 'image/png' : 'image/jpeg'};base64,${b}` : 'data:,'; };
  const open = () => { first = make(); document.body.append(first); window.__frame(first, 'index.html'); first.focus(); }; (async () => { for (const p of window.__tiles) try { Object.assign(pack, await (await fetch(`tiles/${p}.json`)).json()); } catch { /* the map stays dark there */ } })(); open();
}
const json = (v) => JSON.stringify(v).replaceAll('<', '\\u003c');
writeFileSync(join(out, 'index.html'), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><meta name="claude:search" content="A private preview of a 3D weather map of San Francisco with a skateboarding game in it: the map, the Overworld with runs in other places, the street, and every menu. Dark, minimal lettering over the 3D scene. It plays a recorded night of fog."><style>html,body{margin:0;height:100%;overflow:hidden;background:#090f1e}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head><body><script>window.__night = ${json(NIGHT)}; window.__tiles = ${json(Object.keys(packs).sort((a, b) => a.includes('Imagery') - b.includes('Imagery') || b.includes('far') - a.includes('far')))}; window.__pages = ${json(html)}; (${run})();</script></body></html>\n`);
const files = readdirSync(out, { recursive: true }).map(String).filter((f) => statSync(join(out, f)).isFile()).map((f) => f.replaceAll('\\', '/')).sort();
console.log(JSON.stringify({ bytes: files.reduce((n, f) => n + statSync(join(out, f)).size, 0), tiles, files }));
