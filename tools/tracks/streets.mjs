/* San Francisco's streets as they are played, out of the packed file of the measured city: roads.bin, roads.json and routes.json into a folder, so that tools/tracks/city.py reads them like a level's.
     node tools/tracks/streets.mjs <folder>   -> the name of the city and of its file */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT } from '../../site/v3/city/cities.js';
import { filesOf, parseGround } from '../../site/v3/city/laser.js';
import { fetcher } from '../../site/v3/city/laser_parts.js';

const SITE = new URL('../../site/v3/', import.meta.url), to = process.argv[2], name = DEFAULT.beta;
const read = async (f) => { const b = await readFile(new URL(f, SITE)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const F = await filesOf(read, name), files = parseGround(await fetcher(read)(F.GROUND, F.GROUND_BYTES));
for (const f of ['roads.bin', 'roads.json', 'routes.json']) { const k = `game/data/${f}`; await writeFile(join(to, f), new Uint8Array(files.has(k) ? files.get(k) : await read(k))); }
process.stdout.write(JSON.stringify({ city: name, file: F.GROUND }));
