/* node spikes/active_rider/build.mjs <new or empty folder>: the test page with the game files it uses, ready to host. */
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)), game = join(here, '../../site/v3/game'), out = process.argv[2];
if (!out || (existsSync(out) && readdirSync(out).length && !existsSync(join(out, 'page.js')))) { console.error('give a new or empty folder'); process.exit(2); }
mkdirSync(out, { recursive: true });
const USED = { core: ['const', 'dmath', 'hash'], sim: ['body', 'drift', 'rider', 'swing', 'tricks', 'vehicle'], render: ['entities', 'frames', 'human', 'lens', 'models', 'moves', 'ragdoll', 'rig', 'scale', 'walk'], ui: ['thumb'] };
for (const d in USED) { mkdirSync(join(out, 'game', d), { recursive: true }); for (const f of USED[d]) cpSync(join(game, d, `${f}.js`), join(out, 'game', d, `${f}.js`)); }
for (const f of ['index.html', 'page.js', 'body.js', 'slide.js', 'setups.js', 'pose.js', 'ahead.js', 'course.js']) writeFileSync(join(out, f), readFileSync(join(here, f), 'utf8').replaceAll('../../site/v3/game/', './game/'));
