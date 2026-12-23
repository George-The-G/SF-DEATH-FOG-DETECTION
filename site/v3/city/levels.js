/* The levels of the city: each skate run the weather app lists, with the bus line people ride back up. Same ids as data/routes.json. No DOM. */
import { makeRoute } from '../game/core/routes.js';
import { cos, sin } from '../game/core/dmath.js';
import { shortName } from '../game/world/activities.js';

const FALLBACK = { potrero: '19 Polk', ggh: '66 Quintara' }; // by zone, when data/bus_config.json cannot be read

/** One level per run: { id, index, name, zone, color, bus, length, drop, route }. runs = the app's routes.json, routes = loadWorld().routes, buses = bus_config districts. */
export function makeLevels(runs, routes, buses = []) {
  return runs.map((r, index) => {
    const def = routes.find((q) => q.id === r.id); if (!def) return null;
    const zone = runs.filter((q) => q.zone === r.zone).map((q) => q.id), line = buses.find((b) => zone.includes(b.route));
    return { id: r.id, index, name: shortName(r.name), zone: r.zone_name || r.zone, color: r.color, bus: line ? line.name : FALLBACK[r.zone] || '', length: r.length_m, drop: r.drop_m, route: makeRoute(def) };
  }).filter(Boolean);
}

/** A place to stand that is not a run: a short line along the nearest street, facing downhill or the way `h` points. null when no street is near. */
export function spotRoute(world, x, z, h = null, name = 'Here') {
  const r = world.nearestRoad(x, z, 400) || world.nearestRoad(x, z, 1500); if (!r) return null; // the middle of a park: the street beside it
  const s = world.surface(r.x, r.z, r.tx, r.tz, {}); let { tx, tz } = r;
  if (h === null ? s.grade > 0 : cos(h) * tx + sin(h) * tz < 0) { tx = -tx; tz = -tz; }
  return makeRoute({ id: 'here', name, color: '#5ef2ff', poly: [0, 20, 40, 60].map((d) => [r.x + tx * d, s.y, r.z + tz * d]) });
}

/// Words for the state of the streets and the air.
export const wetWord = (v) => (v < 20 ? 'dry' : v < 50 ? 'damp' : v < 80 ? 'slick' : 'soaked');
export const fogWord = (v) => (v == null ? '' : v < 0.2 ? 'clear air' : v < 0.45 ? 'light fog' : v < 0.62 ? 'fog' : 'thick fog');
/// Mean wetness along a run at the world's current minute.
export function runWet(world, route) {
  let sum = 0, n = 0; const p = {}, o = {};
  for (let d = 0; d <= route.length; d += 40) { route.at(d, p); world.surface(p.x, p.z, p.tx, p.tz, o); if (o.edge >= 0) { sum += o.wet || 0; n++; } }
  return n ? sum / n : 0;
}
