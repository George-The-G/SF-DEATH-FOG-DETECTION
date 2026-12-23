/* Copies the map files both Workers need into .files/, and nothing else of the site. wrangler runs it before every build. */
import { cp, readFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { NIGHT } from '../../site/v3/game/net/night.js';

const site = new URL('../../site/v3/', import.meta.url), out = new URL('.files/', import.meta.url), roads = JSON.parse(await readFile(new URL('game/data/roads.json', site), 'utf8'));
const list = ['game/data/roads.json', 'game/data/roads.bin', 'game/data/routes.json', 'game/data/terrain_city.bin', 'data/buildings.bin', NIGHT.file, ...Object.values(roads.districts).map((d) => 'game/data/' + d.terrain)];
await rm(out, { recursive: true, force: true }); for (const f of list) await cp(new URL(f, site), new URL(f, out)); console.log(`${list.length} map files in ${fileURLToPath(out)}`);
