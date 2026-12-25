/* node spikes/active_rider/build_game.mjs <new or empty folder>: the whole game (game.html) with the new skater as the player, ready to host as a test page. The game itself is not changed: this copy's main.js hands him over. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)), out = process.argv[2]; if (!out) { console.error('give a new or empty folder'); process.exit(2); }
execFileSync(process.execPath, [join(here, '../../tools/game/publish/build.mjs'), out]);
/** One change that must fit exactly once, or the game has moved on and this file has to follow. */
const change = (f, from, to) => { const t = readFileSync(join(out, f), 'utf8'); if (t.split(from).length !== 2) throw new Error(`${f} has changed: ${from}`); writeFileSync(join(out, f), t.replace(from, to)); };
const done = new Set(); mkdirSync(join(out, 'new'));
(function take(f) { if (done.has(f)) return; done.add(f); const t = readFileSync(join(here, f), 'utf8'); writeFileSync(join(out, 'new', f), t.replaceAll('../../site/v3/', '../')); for (const [, g] of t.matchAll(/(?:from|import\()\s*'\.\/([^']+\.js)'/g)) take(join(dirname(f), g)); })('player.js');
change('game/main.js', "import { createGameApp } from './app.js';", "import { createGameApp } from './app.js';\nimport { createBody, dress } from '../new/player.js';");
change('game/main.js', 'setup: { real:', 'setup: { skater: { createPlayerBody: createBody, dress }, real:');
change('index.html', '<title>Death Fog: The Game</title>', '<title>New skater in the game</title>');
const ABOUT = 'The downhill skateboarding game on the streets of San Francisco, played with a new skater whose body is posed by rules: push, carve, slide, ollie, flip and fall for points, with sound, races and clips. Test page, prototype, longboard, physics animation.';
writeFileSync(join(out, 'index.html'), readFileSync(join(out, 'index.html'), 'utf8').replace(/(<meta name="claude:search" content=")[^"]*/, (_, a) => a + ABOUT));
console.log([...done].join(' '));
