/* Collect the weather app with street life into one folder that can be hosted as it is: node tools/game/publish/build_city.mjs <out dir>.
   For private test pages: it opens on a recorded fog night, because such a page has no live weather to fetch. Prints { files, bytes } as JSON. */
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const V3 = fileURLToPath(new URL('../../../site/v3/', import.meta.url)), out = process.argv[2], NIGHT = '2026-09-20', START = 62; // frame of the night to open on: 10 minutes each from 18:00
const ABOUT = 'A 3D map of San Francisco at night with fog, wet streets, traffic, buses and skaters. Zoom from the bird\'s-eye view down to a street and skate, race or drive a bus there, then go back up. A weather map joined with an arcade skateboarding game. Touch, keyboard or gamepad.';
if (!out) { console.error('usage: node tools/game/publish/build_city.mjs <out dir>'); process.exit(2); }
if (existsSync(out) && !existsSync(join(out, 'city', 'join.js')) && readdirSync(out).length) { console.error(`${out} is not empty and is not an earlier build`); process.exit(2); }
rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'replay'), { recursive: true });

for (const f of readdirSync(V3)) if (/\.(js|css|bin)$/.test(f)) cpSync(join(V3, f), join(out, f));
for (const d of ['game', 'city', 'ui', 'data', `replay/${NIGHT}`]) cpSync(join(V3, d), join(out, d), { recursive: true });
const replay = JSON.parse(readFileSync(join(V3, 'replay/index.json'))); replay.nights = replay.nights.filter((n) => n.id === NIGHT);
writeFileSync(join(out, 'replay/index.json'), JSON.stringify(replay));
const html = readFileSync(join(V3, 'index.html'), 'utf8'), mark = '<script type="importmap">'; if (!html.includes(mark)) throw new Error('index.html has changed: no import map');
writeFileSync(join(out, 'index.html'), html.replace('<title>Death Fog 3D</title>', `<title>Death Fog: City</title>\n<meta name="claude:search" content="${ABOUT}">`)
  .replace(mark, `<script>window.URLSearchParams = class extends URLSearchParams { constructor(q) { super(q || 'night=${NIGHT}&buses=0'); } }; addEventListener('load', function go() { if (window.__ready) { __dbg.tNow = ${START}; __dbg.setPlaying(true); const n = document.querySelector('#night option[value=live]'); if (n) n.remove(); } else setTimeout(go, 100); });</script>\n${mark}`));
const files = readdirSync(out, { recursive: true }).map(String).filter((f) => statSync(join(out, f)).isFile()).map((f) => f.replaceAll('\\', '/')).sort();
console.log(JSON.stringify({ bytes: files.reduce((n, f) => n + statSync(join(out, f)).size, 0), files }));
