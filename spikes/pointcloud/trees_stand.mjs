/* Spike: where every tree of the laser city stands, worked out ahead of time, so that the page has them all at once (site/v3/game/render/trees.js).
     node spikes/pointcloud/trees_stand.mjs [variant]      a variant's file goes beside it and is named in its .json (variant.mjs)
   Run it again when the buildings, the ground or the trees of the city change (a test says so), after tree_kinds.py when it was the trees. Writes site/v3/lasercity/stand.<hash>.bin and site/v3/city/stand_files.js. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { filesOf, loadLaserGround, parse, parseTrees, plantTrees, wallsOf } from '../../site/v3/city/laser.js';
import { SETS } from '../../site/v3/city/sets.js';
import { createWorld, loadWorld } from '../../site/v3/game/world/index.js';
import { packStand, readStand, standing } from '../../site/v3/game/render/trees.js';

const site = new URL('../../site/v3/', import.meta.url), cut = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), raw = (p) => cut(readFileSync(new URL(p, site))), open = (p) => cut(gunzipSync(readFileSync(new URL(p, site))));
const name = process.argv[2] || '', own = await filesOf(async (p) => raw(p), name), land = await loadLaserGround(async (p) => raw(p), name), city = parse(open(own.FILE)), data = await loadWorld({ base: '', read: async (p) => land.get(p) || raw(p) });
data.walls = wallsOf(city.squares); data.graph = Object.assign(Object.create(Object.getPrototypeOf(data.graph)), data.graph, { passages: city.passages });
const list = parseTrees(open(own.TREES)), named = JSON.parse(readFileSync(new URL('tree_kinds.json', import.meta.url), 'utf8')); if (named.trees !== own.TREES) throw new Error('the trees file is new: run tree_kinds.py first');
list.kinds = new Uint8Array(gunzipSync(Buffer.from(named.kinds, 'base64')));
const job = standing(plantTrees(list, createWorld(data))); let step; do step = job.next(); while (!step.done); const S = step.value, bytes = packStand(S), back = readStand(cut(bytes)); if (back.n !== S.n) throw new Error('packed wrong');
const file = `stand.${createHash('sha1').update(bytes).digest('hex').slice(0, 10)}.bin`, z = gzipSync(bytes, { level: 9 });
const say = () => console.log(`${S.n} of ${list.x.length} trees stand, ${S.wood.subarray(0, S.n).reduce((a, b) => a + b, 0)} in woods; ${(z.length / 1e6).toFixed(2)} MB`);
if (name) { const at = new URL(`lasercity/try/${name}.json`, site), v = JSON.parse(readFileSync(at)); writeFileSync(new URL(`lasercity/try/${file}`, site), z); writeFileSync(at, JSON.stringify({ ...v, STAND: `lasercity/try/${file}`, STAND_BYTES: bytes.length })); say(); process.exit(); }
for (const f of readdirSync(new URL('lasercity/', site))) if (/^stand\..*\.bin$/.test(f) && !Object.values(SETS).some((s) => s.STAND === `lasercity/${f}`)) unlinkSync(new URL(`lasercity/${f}`, site)); writeFileSync(new URL(`lasercity/${file}`, site), z);
writeFileSync(new URL('city/stand_files.js', site), `/* Written by spikes/pointcloud/trees_stand.mjs. STAND_FOR: the buildings, ground and trees it was made from; with others the page works it out itself. */\nexport const STAND = 'lasercity/${file}', STAND_BYTES = ${bytes.length}, STAND_FOR = ${JSON.stringify([own.FILE, own.GROUND, own.TREES]).replaceAll('"', "'")};\n`);
say();
