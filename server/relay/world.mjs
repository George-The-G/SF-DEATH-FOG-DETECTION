/* The city for the relay and the run checker, loaded from site/v3 exactly as the page loads it, so both compute the same worldId and weatherId. */
import { readFile } from 'node:fs/promises';
import { loadParts } from '../../site/v3/game/wire.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { NIGHT, weatherIdOf, wetOf } from '../../site/v3/game/net/night.js';

export const SITE = new URL('../../site/v3/', import.meta.url);
const DRAWING = ['city', 'roads', 'sky', 'fx', 'entities', 'trafficView', 'camera', 'input', 'menu', 'hud', 'audio']; // stand-ins: nothing here draws
const read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

/// { F, data, world, weatherId, routes }: the factories, the map, and the routes as modes get them. town = the small made-up map, for tests.
export async function loadCity({ town = false } = {}) {
  const F = await loadParts({ stub: town ? ['world', ...DRAWING] : DRAWING }), data = await F.loadWorld(town ? {} : { base: SITE.href, read }), world = F.createWorld(data);
  let night = null; if (!town) { night = await read(new URL(NIGHT.file, SITE)).catch(() => null); if (night) world.setWet(wetOf(night)); }
  return { F, data, world, weatherId: weatherIdOf(night), routes: new Map((town ? F.stubRoutes : data.routes).map((r) => [r.id, makeRoute(r)])) };
}
/// The moving parts of one session on this map.
export function makeParts({ F, data, world }, session, net) {
  const traffic = F.createTraffic({ graph: data.graph, session, world, routes: data.routes }), npc = F.createNpc({ graph: data.graph, session, world, traffic, routes: data.routes });
  return { world, graph: data.graph, session, net, traffic, npc, createBody: F.createBody, createScore: F.createScore };
}
