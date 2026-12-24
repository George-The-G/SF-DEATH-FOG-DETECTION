/* Save the published weather of one moment, for a playground that cannot fetch live data: node tools/play/snapshot.mjs <out dir> [address of live_beta/]
   Follows the file names in index.json and the indexes it names. Files that are listed but not published are skipped, as the app does. */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

const out = process.argv[2], from = process.argv[3] || 'https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/live_beta/';
if (!out) { console.error('usage: node tools/play/snapshot.mjs <out dir> [address]'); process.exit(2); }
const NAME = /^[\w-]+(\/[\w.-]+)*\.(json|png|webp|u8|bin)$/, seen = new Set(); let bytes = 0, missing = 0;
const names = (v, into) => { if (typeof v === 'string') { if (NAME.test(v)) into.add(v); } else if (v && typeof v === 'object') for (const x of Object.values(v)) names(x, into); return into; };
async function get(path) {
  if (seen.has(path)) return; seen.add(path);
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(from + path); if (r.status === 404) { missing++; return; } if (!r.ok) throw new Error(`${path}: ${r.status}`);
      const b = Buffer.from(await r.arrayBuffer()), f = join(out, path); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, b); bytes += b.length;
      if (path.endsWith('index.json')) { const dir = path.includes('/') ? path.replace(/[^/]*$/, '') : '', list = [...names(JSON.parse(b), new Set())].map((n) => (dir && !n.startsWith(dir) ? dir + n : n)); for (let i = 0; i < list.length; i += 8) await Promise.all(list.slice(i, i + 8).map(get)); }
      return;
    } catch (e) { if (k >= 3) throw e; await new Promise((r) => setTimeout(r, 1000 << k)); }
  }
}
await get('index.json'); if (!existsSync(join(out, 'index.json'))) throw new Error('no index.json there'); await get('status.json');
console.log(JSON.stringify({ files: seen.size - missing, missing, bytes }));
