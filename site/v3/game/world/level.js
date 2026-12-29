/* A generated level (tracks/) made ready to ride. The page, the relay and whoever checks a run (server/relay/city.mjs) all do it here, so that they have the same road, the same cars
   at the bottom and the same traffic coming up. No DOM, no three.js. */
import { createClimb } from '../traffic/climb.js';
import { createParking, PARKED_ID } from './parking.js';
import { endZones, parkedAt } from './endzone.js';
import { createEdge } from './edge.js';
import { createPave } from './pave.js';
import { createHumps, levelHumps, HUMPS_ID } from './humps.js';

/// The longest run of a level: it covers the shorter ones on its road, so traffic and crowd go by it.
export const runOf = (data) => data.routes.reduce((a, r) => (r.length > a.length ? r : a));

/** data = loadWorld() of the level, with the walls it is to have. Returns { F, world }: the factories with the level's own traffic, and the world with the cars parked at the bottom. */
export function readyLevel(F, data) {
  data.run = runOf(data); const world = F.createWorld(data);
  if (data.humps) { createHumps(world, levelHumps(data.humps)); data.worldId += `${HUMPS_ID}.${data.humps.id}`; } // before the cars, which stand on them
  world.endZones = endZones(world, data.routes); createParking(world, data.routes, parkedAt(world.endZones)); data.worldId += PARKED_ID; // one of these cars takes you back up
  data.worldId += createEdge(world, data.edge || null) + createPave(world, data.surface || null);
  return { F: { ...F, createTraffic: (o) => createClimb({ ...o, run: data.run, closed: data.closed }) }, world };
}
