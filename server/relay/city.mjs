/* The city for whatever keeps a session or checks a run. No Node here: world.mjs hands in the disk, server/cloud hands in its own files. */
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { NIGHT, weatherIdOf, wetOf } from '../../site/v3/game/net/night.js';

/// { F, data, world, weatherId, routes }: the factories, the map, and the routes as modes get them. read(url) gives an ArrayBuffer, base is site/v3/. town = the small made-up map, for tests.
/// walls: false saves 10 MB where nobody rides: traffic and NPC skaters never touch a wall.
export async function buildCity({ F, base, read, town = false, walls = true }) {
  const data = await F.loadWorld(town ? {} : { base, read }); if (!walls) data.walls = null; const world = F.createWorld(data);
  let night = null; if (!town) { night = await read(base + NIGHT.file).catch(() => null); if (night) world.setWet(wetOf(night)); }
  return { F, data, world, weatherId: weatherIdOf(night), routes: new Map((town ? F.stubRoutes : data.routes).map((r) => [r.id, makeRoute(r)])) };
}
/// The moving parts of one session on this map.
export function makeParts({ F, data, world }, session, net) {
  const traffic = F.createTraffic({ graph: data.graph, session, world, routes: data.routes }), npc = F.createNpc({ graph: data.graph, session, world, traffic, routes: data.routes });
  return { world, graph: data.graph, session, net, traffic, npc, createBody: F.createBody, createScore: F.createScore };
}
