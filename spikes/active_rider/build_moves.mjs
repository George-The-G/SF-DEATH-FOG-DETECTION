/* node spikes/active_rider/build_moves.mjs <new or empty folder>: the page for pushing, tricks and falls (moves.html) with the game files it uses, ready to host. Separate from build.mjs, which makes the slide test page. */
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)), game = join(here, '../../site/v3/game'), out = process.argv[2];
if (!out || (existsSync(out) && readdirSync(out).length && !existsSync(join(out, 'moves.js')))) { console.error('give a new or empty folder'); process.exit(2); }
mkdirSync(out, { recursive: true });
const site = join(here, '../../site/v3'), files = new Set();
/** A file of the site and everything it imports. */
function take(f) { if (files.has(f)) return; files.add(f); for (const [, g] of readFileSync(join(site, f), 'utf8').matchAll(/(?:from|import\()\s*'(\.[^']+\.js)'/g)) take(join(dirname(f), g)); }
const own = ['moves.js', 'rider.js', 'slide.js', 'setups.js', 'pose.js', 'ahead.js', 'course.js', 'street.js', 'town.js'];
for (const f of ['moves.html', ...own]) { const t = readFileSync(join(here, f), 'utf8'); for (const [, g] of t.matchAll(/'\.\.\/\.\.\/site\/v3\/([^']+\.js)'/g)) take(g); writeFileSync(join(out, f === 'moves.html' ? 'index.html' : f), t.replaceAll('../../site/v3/', './')); }
const roads = JSON.parse(readFileSync(join(game, 'data/roads.json'), 'utf8')), data = ['game/data/roads.bin', 'game/data/roads.json', 'game/data/routes.json', 'game/data/terrain_city.bin', ...Object.values(roads.districts || {}).map((d) => `game/data/${d.terrain}`), 'data/buildings.bin', 'stars.bin'];
for (const f of [...files, ...data]) { mkdirSync(join(out, dirname(f)), { recursive: true }); cpSync(join(site, f), join(out, f)); }
