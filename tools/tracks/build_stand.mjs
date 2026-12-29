/* Pre-compute standing trees (LTT4 parametric stand.bin) for a generalized track so the browser loads all 100k+ LiDAR trees instantaneously with measured crown base, taper, LANDFIRE species, and NAIP canopy RGB.
     node tools/tracks/build_stand.mjs <track-id> [traits-path] [the level's folder, when it is not the site's]
   Mirrors spikes/pointcloud/trees_stand.mjs for any track built by tools/tracks/lidar.py + biome.py + build_track.py. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { parse, parseTrees, plantTrees, wallsOf } from '../../site/v3/city/laser.js';
import { createWorld, loadWorld } from '../../site/v3/game/world/index.js';
import { packStand, readStand, standing } from '../../site/v3/game/render/trees.js';

const id = process.argv[2];
if (!id) { console.error('Usage: node tools/tracks/build_stand.mjs <track-id> [tree_traits.bin] [folder]'); process.exit(1); }

const site = new URL('../../site/v3/', import.meta.url);
const dir = process.argv[4] ? `${pathToFileURL(resolve(process.argv[4])).href}/` : `game/tracks/${id}/`;
const cut = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const readRaw = (p) => cut(readFileSync(new URL(p, site)));
const readMaybeGz = (p) => { const b = readFileSync(new URL(p, site)); return cut(b[0] === 0x1f ? gunzipSync(b) : b); };

const manifestUrl = new URL(`${dir}laser.json`, site);
const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'));
if (!manifest.trees) { console.error(`${dir}laser.json has no trees layer`); process.exit(1); }

const t0 = Date.now();
const data = await loadWorld({ base: '', dataDir: dir, buildings: `${dir}buildings.bin`, district: 'all', read: async (p) => readRaw(p) });
if (manifest.city) {
  const city = parse(readMaybeGz(`${dir}${manifest.city.file}`));
  data.walls = wallsOf(city.squares);
}
const world = createWorld(data);
const list = parseTrees(readMaybeGz(`${dir}${manifest.trees.file}`));

// Optional TRT1 sidecar from tools/tracks/lidar.py (LANDFIRE kind + LiDAR foot/taper + NAIP RGB)
const traitsPath = process.argv[3] || new URL(`../../../../data/raw/tracks/${id}_lidar/tree_traits.bin`, import.meta.url);
if (existsSync(traitsPath)) {
  const tb = readFileSync(traitsPath);
  const dv = new DataView(tb.buffer, tb.byteOffset, tb.byteLength);
  if (dv.getUint32(0, true) === 0x31545254 && dv.getUint32(4, true) === list.x.length) {
    const N = list.x.length;
    const kinds = new Uint8Array(N), foot = new Uint8Array(N), taper = new Uint8Array(N), rgb = new Uint8Array(N * 3);
    for (let i = 0; i < N; i++) {
      const o = 8 + i * 6;
      kinds[i] = tb[o];
      foot[i] = tb[o + 1];
      taper[i] = tb[o + 2];
      rgb[i * 3] = tb[o + 3];
      rgb[i * 3 + 1] = tb[o + 4];
      rgb[i * 3 + 2] = tb[o + 5];
    }
    list.kinds = kinds;
    list.foot = foot;
    list.taper = taper;
    list.rgb = rgb;
    console.log(`[${id}] loaded TRT1 traits for ${N.toLocaleString()} trees`);
  }
}

const job = standing(plantTrees(list, world));
let step;
do step = job.next(); while (!step.done);
const S = step.value;
const bytes = packStand(S);
const back = readStand(cut(bytes));
if (back.n !== S.n) throw new Error(`stand round-trip mismatch: ${back.n} != ${S.n}`);

const gz = gzipSync(bytes, { level: 9 });
writeFileSync(new URL(`${dir}stand.bin`, site), gz);
manifest.stand = {
  file: 'stand.bin',
  bytes: bytes.length,
  gz_bytes: gz.length,
  count: S.n,
  woods: S.wood.subarray(0, S.n).reduce((a, b) => a + b, 0),
  parametric: !!(S.rgb && S.foot && S.taper),
};
writeFileSync(manifestUrl, JSON.stringify(manifest, null, 1), 'utf8');
console.log(`[${id}] stand.bin: ${S.n.toLocaleString()} of ${list.x.length.toLocaleString()} trees (${manifest.stand.woods.toLocaleString()} in woods, parametric=${manifest.stand.parametric}), ${(gz.length / 1024).toFixed(1)} KB gz (${(bytes.length / 1024).toFixed(1)} KB raw) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
