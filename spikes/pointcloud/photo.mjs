/* The game's side of photo.py: what a city has in a box, and the files of the variant.
     node spikes/pointcloud/photo.mjs read <city> <folder> <x0,z0,x1,z1>
     node spikes/pointcloud/photo.mjs write <variant> <city it is laid over> <folder with roofs, near, patch, bushes, photo.webp, about.json> */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { COLS, parse, parseGround } from '../../site/v3/city/laser.js';
import { SETS } from '../../site/v3/city/sets.js';
import { readStand } from '../../site/v3/game/render/trees.js';

const site = new URL('../../site/v3/', import.meta.url), [what, name, ...rest] = process.argv.slice(2);
const city = (id) => SETS[id] || JSON.parse(readFileSync(new URL(`lasercity/try/${id}.json`, site))); // one of the app's, or a variant
const open = (p) => { const b = gunzipSync(readFileSync(new URL(p, site))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
if (what === 'read') {
  const [to, area] = rest, [x0, z0, x1, z1] = area.split(',').map(Number), S = city(name), parts = [], squares = [], trees = [];
  for (const [f, b] of parseGround(open(S.GROUND))) { mkdirSync(dirname(join(to, f)), { recursive: true }); writeFileSync(join(to, f), Buffer.from(b)); }
  parse(open(S.FILE)).squares.forEach((q, i) => { if (q.x0 + 500 < x0 || q.x0 > x1 || -q.y0 < z0 || -q.y0 - 500 > z1) return; squares.push([i, q.foot.length]); for (let k = 0; k < q.parts.length; k += COLS) parts.push([i, ...q.parts.subarray(k, k + COLS)]); });
  const T = readStand(open(S.STAND)); for (let i = 0; i < T.n; i++) if (T.x[i] > x0 && T.x[i] < x1 && T.z[i] > z0 && T.z[i] < z1) trees.push([T.x[i], T.z[i], T.r[i]]);
  if (S.WALKS) writeFileSync(join(to, 'walks.bin'), Buffer.from(open(S.WALKS))); // how wide its sidewalks are
  writeFileSync(join(to, 'now.json'), JSON.stringify({ parts, squares, trees }));
} else if (what === 'write') {
  const [over, from] = rest, dir = new URL('lasercity/try/', site), about = JSON.parse(readFileSync(join(from, 'about.json'))), out = { ...JSON.parse(readFileSync(new URL('lasercity/about.json', site))), ...city(over), over, squares: about.squares, patch: about.patch, photoBox: about.photoBox }; mkdirSync(dir, { recursive: true });
  for (const f of ['roofs', 'near', 'patch', 'bushes', 'photo.webp']) {
    const raw = readFileSync(join(from, f)), [kind, end = 'bin'] = f.split('.'), file = `lasercity/try/${kind}.${createHash('sha1').update(raw).digest('hex').slice(0, 10)}.${end}`, z = end === 'bin' ? gzipSync(raw, { level: 9 }) : raw;
    writeFileSync(new URL(file, site), z); out[kind.toUpperCase()] = file; out[`${kind.toUpperCase()}_BYTES`] = raw.length; console.log(`${file} ${(z.length / 1024).toFixed(0)} KB`);
  }
  writeFileSync(new URL(`${name}.json`, dir), JSON.stringify(out)); writeFileSync(new URL('index.json', dir), JSON.stringify(readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.slice(0, -5))));
} else { console.error('usage: photo.mjs read|write ...'); process.exit(2); }
