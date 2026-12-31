/* Collect the game into one folder that can be hosted as it is: node tools/game/publish/build.mjs <out dir>. Prints { files, bytes } as JSON. */
import { cpSync, mkdirSync, readdirSync, rmSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const V3 = fileURLToPath(new URL('../../../site/v3/', import.meta.url)), out = process.argv[2];
if (!out) { console.error('usage: node tools/game/publish/build.mjs <out dir>'); process.exit(2); }
if (existsSync(out) && !existsSync(join(out, 'game', 'main.js')) && readdirSync(out).length) { console.error(`${out} is not empty and is not an earlier build`); process.exit(2); }
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const SHARED = ['sky.js', 'city/land.js', 'stars.bin', 'nightsky.js', 'nightsky.bin', 'data/buildings.bin', 'data/meta.json', 'data/routes.json', 'replay/2026-09-20/streets_r.u8']; // viewer files the game reads
cpSync(join(V3, 'game.html'), join(out, 'index.html')); for (const d of ['game', 'ui']) cpSync(join(V3, d), join(out, d), { recursive: true });
for (const f of SHARED) { mkdirSync(join(out, f, '..'), { recursive: true }); cpSync(join(V3, f), join(out, f)); }
const files = readdirSync(out, { recursive: true }).map(String).filter((f) => statSync(join(out, f)).isFile()).map((f) => relative('.', f).split(sep).join('/')).sort();
console.log(JSON.stringify({ bytes: files.reduce((n, f) => n + statSync(join(out, f)).size, 0), files }));
