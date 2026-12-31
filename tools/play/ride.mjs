/* Collect one level into a folder that can be hosted as it is: a private page to ride it with what is being tried on beta, and a button for the view before.
     node tools/play/ride.mjs <out dir> <level id>
   Prints { files, bytes } as JSON. A published page cannot ask for the forecast, so its sky is clear. */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const V3 = fileURLToPath(new URL('../../site/v3/', import.meta.url)), [out, id] = process.argv.slice(2), TRACKS = 'game/tracks', slash = (p) => p.replaceAll('\\', '/');
if (!out || !/^[a-z0-9-]+$/.test(id || '') || !existsSync(join(V3, TRACKS, id, 'meta.json'))) { console.error('usage: node tools/play/ride.mjs <out dir> <level id>'); process.exit(2); }
if (existsSync(out) && readdirSync(out).length && !existsSync(join(out, 'ride.txt'))) { console.error(`${out} is not empty and is not an earlier build`); process.exit(2); }
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); writeFileSync(join(out, 'ride.txt'), `${id}\n`);
const skip = /\/(game\/tracks\/[^/]+|game\/data\/[^/]+|data\/[^/]+|lasercity)$/; // the city's own files are not needed on a level, nor are the map's pages; a page is published with 256 files at most
for (const f of readdirSync(V3)) if (/\.(js|css)$|^(stars|nightsky)\.bin$/.test(f) && !/^(bus|overworld|skate|macro)/.test(f)) cpSync(join(V3, f), join(out, f));
for (const d of ['game', 'city', 'ui', 'clouds', 'data', 'gpu']) if (existsSync(join(V3, d))) cpSync(join(V3, d), join(out, d), { recursive: true, filter: (p) => !skip.test(slash(p)) || /registry\.js$/.test(p) });
cpSync(join(V3, TRACKS, id), join(out, TRACKS, id), { recursive: true });

const meta = JSON.parse(readFileSync(join(V3, TRACKS, id, 'meta.json'))), route = JSON.parse(readFileSync(join(V3, TRACKS, id, 'routes.json'))), first = (route.routes || route)[0].id;
const html = readFileSync(join(V3, 'game.html'), 'utf8'), mark = '<script type="importmap">', title = /<title>[^<]*<\/title>/; if (!html.includes(mark) || !title.test(html)) throw new Error('game.html has changed: no import map or title');
const boot = `<script>{ // a published page has no address of its own: what the game reads from it comes from here
  const S = URLSearchParams, q = 'track=${id}&route=${first}&mode=roam&beta=1&newskater=1&crowds=1&clipcam=1&poses=1&tidy=1&test=1&tod=960'; window.URLSearchParams = class extends S { constructor(a) { super(a === location.search ? q : a); } };
  addEventListener('DOMContentLoaded', () => { const b = document.createElement('button'); let on = true; const say = () => { b.textContent = on ? 'View: new' : 'View: before'; };
    b.style.cssText = 'position:fixed;right:8px;top:calc(150px + env(safe-area-inset-top));z-index:29;min-height:44px;padding:0 14px;border:0;border-radius:22px;background:rgba(11,16,32,.6);color:#fff;font:600 15px "Barlow Semi Condensed",system-ui,sans-serif'; say();
    b.onclick = () => { const G = window.__game; if (!G) return; on = !on; G.app.cam.setFeel(on ? G.app.me.feel : null); say(); b.blur(); }; document.body.append(b);
    const c = b.cloneNode(); c.textContent = 'My settings'; c.style.top = 'calc(202px + env(safe-area-inset-top))'; document.body.append(c); // the sliders of Settings in one line, to send to whoever sets the defaults
    c.onclick = () => { const M = window.__game?.app.me, p = (v) => Math.round(v * 100); if (!M) return; const was = document.getElementById('mine'); if (was) { was.remove(); return; }
      const names = { tilt: 'angle', lens: 'field of view', reach: 'distance', turnTime: 'turn timing', headTime: 'height timing', ahead: 'look ahead', bank: 'lean', slide: 'slide zoom' }, line = 'My camera: ' + [...Object.entries(M.view), ...Object.entries(M.feel)].map(([k, v]) => (names[k] || k) + ' ' + p(v)).join(', ');
      const box = document.createElement('textarea'); box.id = 'mine'; box.readOnly = true; box.value = line; box.style.cssText = 'position:fixed;left:12px;right:12px;top:calc(256px + env(safe-area-inset-top));height:96px;z-index:60;padding:12px;border:0;border-radius:12px;background:rgba(11,16,32,.92);color:#fff;font:500 16px system-ui,sans-serif;user-select:text;-webkit-user-select:text';
      document.body.append(box); box.focus(); box.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* it can still be copied by hand */ } const said = (y) => { c.textContent = y ? 'Copied' : 'Copy the text'; setTimeout(() => { c.textContent = 'My settings'; }, 2500); };
      if (ok) said(true); else (navigator.clipboard?.writeText(line) || Promise.reject()).then(() => said(true), () => said(false)); c.blur(); }; });
}</script>
`;
writeFileSync(join(out, 'index.html'), html.replace(/(<meta name="claude:search" content=")[^"]*/, '$1A downhill skateboarding game in 3D: ride one mountain road with a low, wide camera that gets faster with speed. A button switches between the new view and the one before, and Settings has sliders for the camera and the speed effects.').replace(title, `<title>Speed camera test</title>`).replace(mark, boot + mark));
const files = readdirSync(out, { recursive: true }).map(String).filter((f) => statSync(join(out, f)).isFile()).map(slash).sort();
console.log(JSON.stringify({ level: meta.name, bytes: files.reduce((n, f) => n + statSync(join(out, f)).size, 0), files }));
