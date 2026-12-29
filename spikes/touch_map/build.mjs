/* node spikes/touch_map/build.mjs <out dir>: the page with the game files it needs. */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), v3 = path.join(here, '../../site/v3'), out = process.argv[2], seen = new Set(); if (!out) throw new Error('out dir?');
const take = (f) => { f = path.normalize(f); if (seen.has(f)) return; seen.add(f); const s = fs.readFileSync(path.join(v3, f), 'utf8'); for (const m of s.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) take(path.join(path.dirname(f), m[1])); };
take('game/skater/player2.js'); take('game/ui/hand.js'); fs.rmSync(out, { recursive: true, force: true });
for (const f of seen) { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.copyFileSync(path.join(v3, f), path.join(out, f)); }
for (const f of ['index.html', 'map.js']) fs.copyFileSync(path.join(here, f), path.join(out, f)); console.log(JSON.stringify([...seen, 'index.html', 'map.js']));
