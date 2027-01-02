/* Where the parked cars at the bottom of each road stand in the game, as the roads are now: the game itself is asked. For the level tool, which says so when they are far from the finish (tools/tracks/level_api.py).
     node tools/tracks/cars.mjs <folder of a level | sf>   -> {road id: metres from the cars to the end of the road, or null without any} */
import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadCity } from '../../server/relay/world.mjs';
import { DEFAULT } from '../../site/v3/city/cities.js';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { endZones } from '../../site/v3/game/world/endzone.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';

const at = process.argv[2], read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
async function level(folder) { const dir = resolve(folder), data = await loadWorld({ base: pathToFileURL(`${resolve(dir, '..')}/`).href, dataDir: `${basename(dir)}/`, buildings: `${basename(dir)}/buildings.bin`, read }); return { world: createWorld(data), routes: data.routes.map(makeRoute) }; }
const { world, routes } = at === 'sf' ? await loadCity({ city: DEFAULT.beta }).then((c) => ({ world: c.world, routes: [...c.routes.values()] })) : await level(at), zones = endZones(world, routes), out = {};
for (const r of routes) if (!r.of) { const z = zones.find((q) => q.runs.includes(r.id)); out[r.id] = z ? Math.round(z.back) : null; }
process.stdout.write(JSON.stringify(out));
