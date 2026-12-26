/* For fronts.py: the shapes of the laser city and the middle lines of the streets, as plain numbers. node spikes/pointcloud/fronts.mjs <out dir>
   Also packs its result: node spikes/pointcloud/fronts.mjs <dir> --pack writes site/v3/lasercity/fronts.<hash>.bin and city/fronts_file.js */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { parse, parseGround } from '../../site/v3/city/laser.js';
import { FILE, GROUND } from '../../site/v3/city/laser_files.js';
import { parseRoads } from '../../site/v3/game/world/roads.js';

const V3 = fileURLToPath(new URL('../../site/v3/', import.meta.url)), [dir, pack] = process.argv.slice(2);
if (!dir) { console.error('usage: node spikes/pointcloud/fronts.mjs <dir> [--pack]'); process.exit(2); }
const plain = (f) => { let b = readFileSync(join(V3, f)); if (b[0] === 0x1f) b = gunzipSync(b); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const save = (name, rows) => writeFileSync(join(dir, name), Buffer.from(new Float64Array(rows).buffer));

if (pack) {
  const raw = readFileSync(join(dir, 'fronts.bin')), zip = gzipSync(raw, { level: 9 }), name = `lasercity/fronts.${createHash('sha256').update(raw).digest('hex').slice(0, 10)}.bin`;
  for (const f of readdirSync(join(V3, 'lasercity'))) if (/^fronts\./.test(f)) rmSync(join(V3, 'lasercity', f));
  writeFileSync(join(V3, name), zip);
  writeFileSync(join(V3, 'city/fronts_file.js'), `/* Written by spikes/pointcloud/fronts.mjs --pack. FRONTS_FOR: the buildings it belongs to; with others the fronts are left out. */\nexport const FRONTS = '${name}', FRONTS_BYTES = ${raw.length}, FRONTS_FOR = '${FILE}';\n`);
  console.log(name, raw.length, '->', zip.length);
} else {
  const rows = []; let first = 0;
  for (const q of parse(plain(FILE)).squares) { for (let i = 0; i < q.parts.length; i += 9) { for (let k = 0; k < 8; k++) rows.push(q.parts[i + k]); rows.push(first + q.parts[i + 8]); } first += q.foot.length; }
  const g = parseRoads(parseGround(plain(GROUND)).get('game/data/roads.bin')), streets = [];
  for (let e = 0; e < g.nEdges; e++) for (let p = g.polyOff[e]; p < g.polyOff[e + 1] - 1; p++) streets.push(g.px[p], g.pz[p], g.px[p + 1], g.pz[p + 1], g.edgeHalfW[e]);
  save('parts.f64', rows); save('streets.f64', streets); console.log(first, 'buildings,', rows.length / 9, 'parts,', streets.length / 5, 'pieces of street');
}
