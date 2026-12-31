/* Collects the phone's test page and the game, as this folder has it, into one folder to publish:  node tools/phone/build.mjs <out dir> [level,level,...]
   The game's files are copied as they are. Changed: a script ahead of all others in both pages, the ride's script behind them, and play/bench.js, which hands San Francisco to it. Prints { files, bytes } as JSON. README.md has the rest. */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('./', import.meta.url)), V3 = fileURLToPath(new URL('../../site/v3/', import.meta.url)), [out, some] = process.argv.slice(2), slash = (p) => p.replaceAll('\\', '/');
export const LEVELS = ['old-san-marcos', 'tuna-canyon', 'montevina-road', 'cowtown-024520'];
if (!out) { console.error('usage: node tools/phone/build.mjs <out dir> [levels]'); process.exit(2); }
if (existsSync(out) && readdirSync(out).length && !existsSync(join(out, 'bench.js'))) { console.error(`${out} is not empty and is not an earlier build`); process.exit(2); }
const levels = some ? some.split(',') : LEVELS, site = join(out, 'site'); rmSync(out, { recursive: true, force: true }); mkdirSync(site, { recursive: true });
for (const f of ['index.html', 'bench.js']) cpSync(join(HERE, f), join(out, f)); mkdirSync(join(site, 'phone')); for (const f of ['probe.js', 'ride.js']) cpSync(join(HERE, f), join(site, 'phone', f));

for (const f of readdirSync(V3)) if (/\.(js|css|bin)$/.test(f) && !/^(overworld|macro_)/.test(f)) cpSync(join(V3, f), join(site, f));
const skip = (p) => { const s = slash(p), t = /\/game\/tracks\/([^/]+)/.exec(s); return (t && !/\.(js|json)$/.test(t[1]) && !levels.includes(t[1])) || /\/tracks\/[^/]+\/(replay_|preview)/.test(s) || /\/play\/(rides|notes\.json)/.test(s); };
for (const d of ['game', 'city', 'ui', 'data', 'lasercity', 'clouds', 'gpu', 'play']) cpSync(join(V3, d), join(site, d), { recursive: true, filter: (p) => !skip(p) });
renameSync(join(site, 'play/bench.js'), join(site, 'play/bench_own.js')); writeFileSync(join(site, 'play/bench.js'), "export * from './bench_own.js';\nexport { city as start } from '../phone/ride.js';\n");
for (const [f, after] of [['game.html', '<script type="module">import "./phone/ride.js";</script>\n'], ['index.html', '']]) {
  const html = readFileSync(join(V3, f), 'utf8').replace(/<script type="module" src="([^"]+)"><\/script>/g, '<script type="module">import "./$1";</script>') /* an address in src= does not go through the import map */, a = '<meta charset="utf-8">'; if (!html.includes(a) || !html.includes('</body>')) throw new Error(`${f} has changed`);
  writeFileSync(join(site, f), html.replace(a, `${a}\n<script src="phone/probe.js"></script>`).replace('</body>', `${after}</body>`));
}
/* what the game fetches and its scripts travel in a few big files; bench.js loads them once and probe.js hands them out. What the browser asks for by itself (pictures, fonts, styles, what gpu/map.js names) stays a file of its own */
const all = (d) => readdirSync(d, { recursive: true }).map(String).filter((f) => statSync(join(d, f)).isFile()).map(slash).sort(), list = {}, parts = []; let at = 0;
for (const f of all(site)) {
  const kind = f.split('.').pop(); if (/^(toml|txt|md)$/.test(kind)) { rmSync(join(site, f)); continue; } if (!/^(js|bin|json|u8|glb|geojson)$/.test(kind) || f === 'phone/probe.js') continue;
  const b = readFileSync(join(site, f)); list[f] = [at, b.length]; at += b.length; parts.push(b); if (!f.startsWith('gpu/')) rmSync(join(site, f));
}
const PIECE = 24 << 20, whole = Buffer.concat(parts), pieces = Math.ceil(at / PIECE); for (let k = 0; k < pieces; k++) writeFileSync(join(out, `pack${k}.bin`), whole.subarray(k * PIECE, (k + 1) * PIECE)); // a file may be 32 MB at most
writeFileSync(join(out, 'pack.json'), JSON.stringify({ made: new Date().toISOString(), piece: PIECE, pieces, bytes: at, list }));
const files = all(out);
console.log(JSON.stringify({ bytes: files.reduce((n, f) => n + statSync(join(out, f)).size, 0), count: files.length, files }));
