/* Where a run could end on each road of a place, because cars can really park there: along a kerb, or in a pull off that the laser survey found (site/v3/game/world/endzone.js).
     node tools/tracks/stops.mjs <level id | sf>   -> JSON: [{ road, length, def, spots: [{ s, x, z, cars, grade, on, cross }] }], from the top down; s: metres down the road,
   def: the road as in routes.json, on the streets that are played (San Francisco's are measured, and lie in a file of their own); on: the street it is on, cross: the nearest crossing with a named street, or ''. tools/tracks/stops.py picks checkpoints from these. */
import { loadCity } from '../../server/relay/world.mjs';
import { DEFAULT } from '../../site/v3/city/cities.js';
import { pullOffs } from '../../site/v3/game/world/endzone.js';

const CROSS = 110; // a crossing this near gives a place its name (m)

/** The places of one road. route: makeRoute() of it, def: the same in routes.json, names: roads.json streets. */
export function spotsOf(world, route, def, names) {
  const g = world.graph, name = (e) => { const n = names[g.edgeStreet[e]] || ''; return n.startsWith('(') ? '' : n; }, crossings = [];
  for (const [e] of def.edges) for (const v of [g.edgeA[e], g.edgeB[e]]) { // every named street that meets the road, and where
    const q = route.project(g.nodeX[v], g.nodeZ[v]); if (q.d > 25) continue;
    for (let k = g.nodeOff[v]; k < g.nodeOff[v + 1]; k++) { const o = name(g.nodeEdge[k]); if (o && o !== name(e)) crossings.push({ s: q.s, of: name(e), name: o }); }
  }
  return pullOffs(world, route).map(({ s, cars }) => {
    const p = route.at(s, {}), c = world.surface(p.x, p.z, p.tx, p.tz, {}), on = c.edge >= 0 ? name(c.edge) : '', near = crossings.filter((q) => q.of === on && Math.abs(q.s - s) < CROSS).sort((a, b) => Math.abs(a.s - s) - Math.abs(b.s - s))[0];
    return { s, x: p.x, z: p.z, cars, grade: -c.grade, on, cross: near ? near.name : '' };
  });
}

if (process.argv[1]?.endsWith('stops.mjs')) {
  const id = process.argv[2], { world, data, routes } = await loadCity(id === 'sf' ? { city: DEFAULT.beta } : { level: id });
  process.stdout.write(JSON.stringify(data.routes.filter((r) => !r.of).map((r) => ({ road: r.id, length: routes.get(r.id).length, def: r, spots: spotsOf(world, routes.get(r.id), r, data.graph.streets || []) }))));
}
