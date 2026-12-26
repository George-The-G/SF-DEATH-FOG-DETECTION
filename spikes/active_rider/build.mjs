/* node spikes/active_rider/build.mjs <new or empty folder>: the test page with the game files it uses, ready to host. */
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)), game = join(here, '../../site/v3/game'), out = process.argv[2];
if (!out || (existsSync(out) && readdirSync(out).length && !existsSync(join(out, 'page.js')))) { console.error('give a new or empty folder'); process.exit(2); }
mkdirSync(out, { recursive: true });
const USED = { core: ['const', 'dmath', 'hash'], sim: ['body', 'drift', 'rider', 'swing', 'tricks', 'vehicle'], render: ['entities', 'frames', 'human', 'kit', 'lens', 'models', 'moves', 'ragdoll', 'rig', 'scale', 'walk', 'onfoot', 'pose'], skater: ['rider', 'slide', 'setups', 'ahead'], ui: ['thumb', 'hand', 'lessons', 'grabs', 'coach'] };
for (const d in USED) { mkdirSync(join(out, 'game', d), { recursive: true }); for (const f of USED[d]) cpSync(join(game, d, `${f}.js`), join(out, 'game', d, `${f}.js`)); }
for (const f of ['index.html', 'page.js', 'body.js', 'attempts.js', 'bed.js', 'poses.js', 'tutor.js', 'course.js', 'track.js']) writeFileSync(join(out, f), readFileSync(join(here, f), 'utf8').replaceAll('../../site/v3/game/', './game/'));
/* which build an attempt was ridden on */
const print = createHash('sha256'), walk = (d) => readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).forEach((e) => (e.isDirectory() ? walk(join(d, e.name)) : print.update(e.name).update(readFileSync(join(d, e.name))))); walk(out);
const page = join(out, 'page.js'); writeFileSync(page, readFileSync(page, 'utf8').replace("const BUILD = 'dev'", `const BUILD = '${print.digest('hex').slice(0, 8)}'`));
