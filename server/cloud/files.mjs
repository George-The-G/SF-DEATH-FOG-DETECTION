/* Copies the map files both Workers need into .files/, and nothing else of the site. wrangler runs it before every build. */
import { access, cp, readFile, rm } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isOnline } from '../../site/v3/game/tracks/registry.js';
import { HOSTED } from '../../site/v3/city/cities.js';
import { filesOf } from '../../site/v3/city/laser.js';
import { riddenFiles } from '../../site/v3/city/made.js';
import { NIGHT } from '../../site/v3/game/net/night.js';

const site = new URL('../../site/v3/', import.meta.url), out = new URL('.files/', import.meta.url);
/* every level that is switched on for it (tracks/registry.js): what the road is made of, the walls and all else that stops a rider, nothing of the picture */
async function tracks() {
  const json = async (f) => JSON.parse(await readFile(new URL(f, site), 'utf8')), dir = 'game/tracks/', out = [`${dir}catalog.json`];
  for (const t of (await json(out[0])).tracks) { if (!isOnline(t)) continue; const { id } = t; const at = `${dir}${id}/`, m = await json(`${at}roads.json`), laser = await json(`${at}laser.json`).catch(() => ({})); out.push(...['roads.json', 'roads.bin', 'routes.json', 'terrain_city.bin', ...Object.values(m.districts || {}).map((d) => d.terrain), ...[m.near, m.edge, m.surface, m.humps, m.sidewalks, m.driveways, m.barriers, m.fences, m.power].filter(Boolean)].map((f) => at + f)); for (const f of ['buildings.bin', 'laser.json', 'meta.json', laser.city && laser.city.file, laser.stand && laser.stand.file]) if (f && await access(new URL(at + f, site)).then(() => true, () => false)) out.push(at + f); }
  return out;
}
/// Every file of site/v3/ that the Workers get.
export async function mapFiles() {
  const roads = JSON.parse(await readFile(new URL('game/data/roads.json', site), 'utf8'));
  return ['game/data/roads.json', 'game/data/roads.bin', 'game/data/routes.json', 'game/data/terrain_city.bin', 'data/buildings.bin', NIGHT.file, ...(await Promise.all(HOSTED.map((id) => filesOf(null, id)))).flatMap(riddenFiles), ...await tracks(), ...Object.values(roads.districts).map((d) => 'game/data/' + d.terrain)];
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const list = await mapFiles();
  await rm(out, { recursive: true, force: true }); for (const f of list) await cp(new URL(f, site), new URL(f, out)); console.log(`${list.length} map files in ${fileURLToPath(out)}`);
}
