/* The city for whatever keeps a session or checks a run. No Node here: world.mjs hands in the disk, server/cloud hands in its own files. */
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { NIGHT, weatherIdOf, wetOf } from '../../site/v3/game/net/night.js';
import { plantLevel, readyLevel } from '../../site/v3/game/world/level.js';
import { readStand } from '../../site/v3/game/render/trees.js';
import { isOnline } from '../../site/v3/game/tracks/registry.js';
import { fetcher, nearParts, parse, wallsOf } from '../../site/v3/city/laser_parts.js';
import { filesOf, loadLaserGround } from '../../site/v3/city/laser.js';
import { loadGround } from '../../site/v3/city/ground.js';
import { makeCity, partsOf } from '../../site/v3/city/made.js';
import { HOSTED } from '../../site/v3/city/cities.js';
import { baysOf } from '../../site/v3/game/npc/crowd.js';

/// { F, data, world, weatherId, routes }: the factories, the map, and the routes as modes get them. read(url) gives an ArrayBuffer, base is site/v3/. town = the small made-up map, for tests.
/// level = the id of a generated level (site/v3/game/tracks/) in place of San Francisco. city = the name of a measured San Francisco (site/v3/city/cities.js HOSTED); without one it is the old one.
/// walls: false saves 10 MB where nobody rides: traffic and NPC skaters never touch a wall.
export async function buildCity({ F, base, read, town = false, walls = true, level = '', city = '' }) {
  if (city) return buildMeasured({ F, base, read, walls, city });
  if (level) return buildLevel({ F, base, read, walls, level });
  const data = await F.loadWorld(town ? {} : { base, read, keep: false }); if (!walls) data.walls = null; const world = F.createWorld(data);
  let night = null; if (!town) { night = await read(base + NIGHT.file).catch(() => null); if (night) world.setWet(wetOf(night)); }
  return { F, data, world, weatherId: weatherIdOf(night), routes: new Map((town ? F.stubRoutes : data.routes).map((r) => [r.id, makeRoute(r)])) };
}
/* as app.js and city/join.js of the page make it, but nothing that is only drawn, and the walls just where somebody rides: all 500,000 of them take 50 MB */
async function buildMeasured({ F, base, read, walls, city }) {
  if (!HOSTED.includes(city)) throw new Error(`no city ${city}`);
  const mine = (f) => read(base + f), get = fetcher(mine), files = await filesOf(mine, city), land = await loadLaserGround(mine, city, { ridden: walls }), from = (f) => (land.has(f) ? Promise.resolve(land.get(f)) : mine(f));
  const ground = (await loadGround(from, land.get('near'), { lazy: true })).terrain; land.delete('near'); // the finer ground takes 53 MB when all of it is laid, 12 like this
  const data = await F.loadWorld({ base, read: (u) => from(u.slice(base.length)), buildings: null, keep: false, ground });
  const near = walls ? nearParts(await get(files.FILE, files.BYTES)) : null, { world, whole } = await makeCity({ F, data, measured: true, fine: land.fine, plain: land.plain, laser: { name: city, files, walls: () => near, passages: null, parts: () => partsOf(files, get, { ridden: walls }) }, parking: true });
  if (!whole) throw new Error(`the city ${city} is not complete`); return { F, data, world, city, weatherId: weatherIdOf(null), routes: new Map(data.routes.map((r) => [r.id, makeRoute(r)])) };
}
/* as app.js loads a level: the walls of its measured buildings, where it has them */
async function buildLevel({ F, base, read, walls, level }) {
  const dir = `game/tracks/${level}/`, data = await F.loadWorld({ base, read, keep: false, dataDir: dir, buildings: walls ? `${dir}buildings.bin` : null, ridden: walls }), json = async (f) => { const b = await read(`${base}${dir}${f}`).catch(() => null); if (!b) data.bare = true; return b ? JSON.parse(new TextDecoder().decode(b)) : {}; }, get = fetcher((f) => read(base + f)), [laser, meta] = [await json('laser.json'), await json('meta.json')], m = walls ? laser : {}; // read for a session too: a level without them has another name
  if (walls) { if (m.city) data.walls = wallsOf(parse(await get(dir + m.city.file, m.city.bytes)).squares); data.dressing = meta.dressing; }
  const L = readyLevel(F, data); if (m.stand) plantLevel(L.world, data, readStand(await get(dir + m.stand.file, m.stand.bytes))); return { F: L.F, data, world: L.world, level, weatherId: weatherIdOf(null), routes: new Map(data.routes.map((r) => [r.id, makeRoute(r)])) };
}
/// The levels a session can be held on: those in the catalog that are switched on, or all of them. Anything else a page asks for is not looked up as a file.
export async function levelIds({ base, read, all = false }) {
  return JSON.parse(new TextDecoder().decode(await read(`${base}game/tracks/catalog.json`))).tracks.filter((t) => all || isOnline(t)).map((t) => t.id);
}
/// The measured cities a session can be held in.
export const cityIds = () => HOSTED;
/// What a session on a level is like: the time of day, and that it ends 15 s after the last one has left, because every open session uses up the free hours of all.
export const LEVEL_ROOM = Object.freeze({ todStartMin: 960, limit: Object.freeze({ emptyMs: 15000 }) });
/// The moving parts of one session on this map.
export function makeParts({ F, data, world }, session, net) {
  const traffic = F.createTraffic({ graph: data.graph, session, world, routes: data.routes }), npc = F.createNpc({ graph: data.graph, session, world, traffic, routes: data.routes }); world.bays = baysOf(world, traffic);
  return { world, graph: data.graph, session, net, traffic, npc, createBody: F.createBody, createScore: F.createScore };
}
