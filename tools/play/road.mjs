/* Collect one generated level with other builds of its road into a folder that can be hosted as it is: a private page to compare the roads and ride them, without a release.
     node tools/play/road.mjs <out dir> <level id> [<name>=<folder of a built level> ...] [--also <level id> [<name>=<folder> ...]] [--ride <file> ...] [--cam x,y,z,tx,ty,tz] [--clouds sea]
   No other build: the page just shows the road. --also: another road on the same page, which has a button for each. --ride: a ride to watch on it, made with tools/play/watch.mjs.
   --cam x,y,z,tx,ty,tz: where the page starts, and what it looks at (metres of the first level).
   --clouds <day>: the clouds playground over the level instead of the roads', with that made-up day of clouds/madeup.js.
   The level as it is in this checkout is the last one, "As rebuilt" (or "True ground"); the others come from the folders. site/v3/play/road.js is the playground; the clouds are a made-up fair day, since a published
   page cannot ask for the forecast. Prints { files, bytes } as JSON. */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listRide } from './watch.mjs';

const V3 = fileURLToPath(new URL('../../site/v3/', import.meta.url)), argv = process.argv.slice(2), sky = argv.includes('--clouds') ? argv.splice(argv.indexOf('--clouds'), 2)[1] : '', [out, ...given] = argv, rides = [], args = given.filter((a, i) => { if (given[i - 1] === '--ride') rides.push(a); return a !== '--ride' && given[i - 1] !== '--ride'; }), cut = args.indexOf('--cam'), cam = cut < 0 ? '' : args[cut + 1], rest = cut < 0 ? args : args.toSpliced(cut, 2), TRACKS = 'game/tracks';
const groups = [[]]; for (const a of rest) if (a === '--also') groups.push([]); else groups.at(-1).push(a);
const [[id]] = groups, wrong = ([i, ...others]) => !/^[a-z0-9-]+$/.test(i || '') || others.some((o) => !o.includes('=')) || !existsSync(join(V3, TRACKS, i, 'meta.json'));
if (!out || groups.some(wrong) || !rides.every((f) => existsSync(f))) { console.error('usage: node tools/play/road.mjs <out dir> <level id> [<name>=<folder> ...] [--ride <file>]'); process.exit(2); }
if (existsSync(out) && readdirSync(out).length && !existsSync(join(out, 'play', 'roads.json'))) { console.error(`${out} is not empty and is not an earlier build`); process.exit(2); }
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });

const skip = /\/(play\/rides|play\/weather|game\/tracks\/[^/]+|game\/data\/[^/]+|data\/[^/]+|lasercity)$/, slash = (p) => p.replaceAll('\\', '/'); // the city's own files are not needed on a level
for (const f of readdirSync(V3)) if (/\.(js|css)$|^stars\.bin$/.test(f)) cpSync(join(V3, f), join(out, f));
for (const d of ['game', 'city', 'ui', 'clouds', 'play', 'data', 'gpu']) if (existsSync(join(V3, d))) cpSync(join(V3, d), join(out, d), { recursive: true, filter: (p) => !skip.test(slash(p)) || /registry\.js$/.test(p) });
const named = {}, far = (i) => JSON.parse(readFileSync(join(out, TRACKS, i, 'meta.json'))).far === 'grid'; // render/city.js
for (const [id, ...others] of groups) {
  const list = others.map((o, k) => { const at = o.indexOf('='); return { id: `${id}-v${k + 1}`, name: o.slice(0, at), from: o.slice(at + 1) }; });
  for (const v of list) cpSync(v.from, join(out, TRACKS, v.id), { recursive: true });
  cpSync(join(V3, TRACKS, id), join(out, TRACKS, id), { recursive: true, filter: (p) => !/[\\/]source$/.test(p) }); // not how it was made
  if (!list.length) { named[id] = [{ id, name: 'As it is now', how: 'The road as it is in the game.' }]; continue; }
  const built = JSON.parse(readFileSync(join(V3, TRACKS, id, 'roads.json'))), near = !!built.near, edge = !!built.edge, power = !!built.power; // the measured ground beside the road, if this level has it
  named[id] = [...list.map(({ id: i, name }) => ({ id: i, name, how: far(i) ? 'The same road with the far ground of before: an even grid of 60 m that cuts ridges off, so plants on far hills hang in the air. How plants thin out with distance is new on both sides.' : 'An earlier build of this road.' })),
    { id, name: power ? 'With power lines' : edge ? 'With road edge' : near ? 'True ground' : 'As rebuilt', how: power ? 'The same road with the high-voltage lines round it, from the laser survey: each line gets one design of tower, and every wire runs between attachment points of two towers, with its real sag (tools/tracks/towers.py, frames.py).'
      : edge ? 'The same road with what stands at its edge: curbs where street photos show them, marker posts along the outside of tight bends, and gravel turnouts where the laser survey shows flat ground (tools/tracks/edge.py).'
      : near ? 'The same road, with the ground up to 30 m beside it measured in the laser survey, down to 1.25 m, its color from street photos, brush, poles, wires and lane paint from the laser, and the low walls that stand there (tools/tracks/near.py, near_color.py, barriers.py, brush.py, paint.py, overhead.py).'
      : 'Follows the middle of the asphalt in the laser survey; height and camber are measured on it every 2 m (tools/tracks/pavement.py). Buildings: outlines moved onto the laser points, domes and tanks found first, the rest cut into boxes (tools/tracks/shapes.py).' }];
}
writeFileSync(join(out, 'play', 'roads.json'), JSON.stringify(named));
for (const f of rides) { mkdirSync(join(out, 'play', 'rides'), { recursive: true }); cpSync(f, join(out, 'play', 'rides', basename(f))); listRide(join(out, 'play', 'rides'), basename(f), JSON.parse(readFileSync(f))); }

const name = JSON.parse(readFileSync(join(V3, TRACKS, id, 'meta.json'))).name, html = readFileSync(join(V3, 'game.html'), 'utf8'), mark = '<script type="importmap">', title = /<title>[^<]*<\/title>/;
if (!html.includes(mark) || !title.test(html)) throw new Error('game.html has changed: no import map or title');
const play = `track=${cam ? id : named[id][0].id}&beta=1&play=${sky ? 'clouds' : 'world'}&day=${sky || 'fair'}&at=12${cam && `&side=B&cam=${cam}`}`;
const boot = `<script>{ // a published page has no address of its own: what the game reads from it comes from here, or from the playground when it starts the page again
  let q = null; try { q = sessionStorage.getItem('deathfog.play'); } catch (e) { q = null; }
  window.__playq = q || '${play}'; const S = URLSearchParams; window.URLSearchParams = class extends S { constructor(a) { super(a === location.search ? window.__playq : a); } };
  if (!/(^|&)(play|ride)=/.test(window.__playq)) addEventListener('DOMContentLoaded', () => { const b = document.createElement('button'); b.textContent = '${groups.some(([, ...o]) => o.length) ? 'Compare the roads' : 'Look around'}'; b.style.cssText = 'position:fixed;right:8px;top:calc(64px + env(safe-area-inset-top));z-index:99;min-height:44px;padding:0 16px;border:0;border-radius:10px;background:rgba(9,15,30,.75);color:#fff;font:600 14px system-ui';
    b.onclick = () => { const t = new S(window.__playq).get('track'); const roads = ${JSON.stringify(Object.fromEntries(Object.entries(named).map(([k, l]) => [k, l.length])))}; try { sessionStorage.setItem('deathfog.play', '${play.replace(/&side=.*/, '')}'.replace(/track=[^&]+/, 'track=' + t + (roads[t.replace(/-v[0-9]+$/, '')] > 1 ? '&side=' + (/-v[0-9]+$/.test(t) ? 'A' : 'B') : ''))); } catch (e) { /* storage blocked */ } location.reload(); }; document.body.append(b); });
}</script>
`;
writeFileSync(join(out, 'index.html'), html.replace(/(<meta name="claude:search" content=")[^"]*/, sky ? '$1Clouds playground of a downhill skating game over one of its roads: ways of drawing the clouds side by side, with a line to drag, made-up weather and settings.' : '$1Road playground of a downhill skating game: two builds of each road in 3D, compared by slope and camber along the way, with views at the places that differ most. Either build can be ridden.').replace(title, `<title>${sky ? 'Cloud' : 'Road'} playground${groups.length > 1 ? '' : `: ${name.replace(/[<&]/g, '')}`}</title>`).replace(mark, boot + mark));
const files = readdirSync(out, { recursive: true }).map(String).filter((f) => statSync(join(out, f)).isFile()).map(slash).sort();
console.log(JSON.stringify({ bytes: files.reduce((n, f) => n + statSync(join(out, f)).size, 0), files }));
