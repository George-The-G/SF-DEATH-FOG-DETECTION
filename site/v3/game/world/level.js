/* A generated level (tracks/) made ready to ride. The page, the relay and whoever checks a run (server/relay/city.mjs) all do it here, so that they have the same road, the same cars
   at the bottom and the same traffic coming up. No DOM, no three.js. */
import { createClimb } from '../traffic/climb.js';
import { createParking, PARKED_ID } from './parking.js';
import { endZones, parkedAt } from './endzone.js';
import { createEdge } from './edge.js';
import { hardLevel, HARD_ID } from './hard.js';
import { levelTrees } from './woods.js';
import { createHumps, levelHumps, HUMPS_ID } from './humps.js';
import { createPave } from './pave.js';
import { createWalks, drivesOf, listWidths, widthsOf } from './walks.js';

const WALKS_ID = '-walks'; // in a level's worldId: a kerb is something to ride against and up

/// The longest run of a level: it covers the shorter ones on its road, so traffic and crowd go by it. route: only of the runs that share a stretch with this one, as a level may have roads that lie apart. Rooms online have one traffic for all, so they keep to the longest of all.
export const runOf = (data, route = null) => {
  const own = route && data.routes.find((r) => r.id === route.id), on = new Set((own ? own.edges : []).map(([e]) => e)), mine = own ? data.routes.filter((r) => r === own || r.edges.some(([e]) => on.has(e))) : [];
  return (mine.length ? mine : data.routes).reduce((a, r) => (r.length > a.length ? r : a));
};

/// The same for where somebody begins: route as the game has it, one of `routes` or a spot on the map, which counts as the road it is nearest to.
export const roadFor = (data, routes, route) => {
  if (routes.includes(route)) return runOf(data, route); const { x, z } = route.start; let best = null, d = Infinity;
  for (const r of routes) { const q = r.project(x, z).d; if (q < d) { d = q; best = r; } } return runOf(data, best);
};

/** The trees of a level that readyLevel() made: S = readStand() of its file, null if it has none or it did not load (missing: true). They are solid from now on; gives back those that stand. */
export function plantLevel(world, data, S, missing = false) {
  if (missing && !data.bare) { data.bare = true; data.worldId += '-bare'; } if (!S) return S; const trees = levelTrees(S, world, data.power); world.hard.trunks(trees); return trees;
}

/** data = loadWorld() of the level, with the walls it is to have, and data.dressing of its meta.json. Returns { F, world }: the factories with the level's own traffic, and the world with the cars parked at the bottom. */
export function readyLevel(F, data) {
  data.run = runOf(data); const world = F.createWorld(data);
  if (data.sidewalks) { listWidths(world, widthsOf(data.sidewalks)); createWalks(world, data.driveways ? drivesOf(data.driveways) : null); data.worldId += `${WALKS_ID}.${data.sidewalks.id}${data.driveways ? `.${data.driveways.id}` : ''}`; } // before all that stands beside the road
  if (data.humps) { createHumps(world, levelHumps(data.humps)); data.worldId += `${HUMPS_ID}.${data.humps.id}`; } // before the cars, which stand on them
  world.pulloffs = data.edge ? data.edge.turnouts : null; world.endZones = endZones(world, data.routes); createParking(world, data.routes, parkedAt(world.endZones)); data.worldId += PARKED_ID; // one of these cars takes you back up
  data.worldId += createEdge(world, data.edge || null) + createPave(world, data.surface || null);
  hardLevel(world, data); data.worldId += data.bare ? `${HARD_ID}-bare` : HARD_ID; // last: it goes by all that is there. Its trees come with plantLevel()
  return { F: { ...F, createTraffic: (o) => createClimb({ ...o, run: o.run || data.run, closed: data.closed }) }, world };
}
