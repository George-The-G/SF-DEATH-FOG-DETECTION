/* What there is to do in the open world and where: plain data, the same on every device. The map and the street both draw this list.
   Gravity first (docs/game/DESIGN.md): everything ridden or driven starts at the top of a run, and the bus is at the bottom. No DOM, no three.js. */
import { atan2 } from '../core/dmath.js';
import { makeRoute } from '../core/routes.js';
import { freeHalf } from './parking.js';

const HERE = 30;                                   // runs that start this close together share a hilltop (m)
const STOP_REACH = 45, TOP_REACH = 12, CAR_REACH = 9; // how near you have to be to join in (m)
const FILM_AT = 48, BUMPER_AT = 62;                // the two cars are parked this far down the run (m)
const HILL = [['run', 'Hill run'], ['race', 'Race'], ['group', 'Group run']], DRIVE = [['bus_line', 'Bus line'], ['bus_crazy', 'Crazy bus']];

/// The line number on the front of the bus that serves a run.
export const busNumber = (route) => (String(route.zone || route.id).startsWith('potrero') ? '19' : '66');
/// A run's name as people say it: "Potrero Hill", "10th Ave".
export const shortName = (name) => (String(name).startsWith('Potrero Hill') ? 'Potrero Hill' : String(name).replace(/^[^:]*: (?=\S)/, ''));

/** routes = loadWorld().routes or the results of makeRoute. traffic may be left out: then there are no bus stops.
    level: a generated level (tracks/): no bus lines, and the two cars are offered at the top with everything else, as a mountain road has no kerb to park them at.
    Returns [{ id, modeId, name, kind, x, y, z, h, reach, near, route, level, place, line }].
      kind: 'hill' | 'bus' | 'film' | 'bumper' | 'ride' | 'up'. up = the car at the end of a run or at a checkpoint that you drive back up. ride = take the bus up as a passenger, with line = index in traffic.lines and modeId ''.
      place: activities with the same place stand on the same spot, so draw one marker for them. near: more spots that count as being there.
      level: the run's id. route: ready for the game's start(). */
export function createActivities({ world, routes, traffic = null, level = false }) {
  const out = [], runs = routes.map((r) => (r.at ? r : makeRoute(r))), spot = {}, sf = {};
  const add = (o) => { o.y = world.surface(o.x, o.z, 0, 0, sf).y; out.push(o); };
  const d2 = (a, b) => (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z);
  const tops = [], cars = [], stops = [], lines = (!level && traffic && traffic.lines) || [];
  for (const r of runs) {
    let top = tops.find((q) => d2(q, r.start) < HERE * HERE); if (!top) tops.push(top = { ...r.start, place: `top:${r.id}` });
    for (const [modeId, name] of HILL) add({ id: `${modeId}:${r.id}`, modeId, name, kind: 'hill', x: top.x, z: top.z, h: top.h, reach: TOP_REACH, near: [], route: r, level: r.id, place: top.place, line: -1 });
    if (level) add({ id: `film_friend:${r.id}`, modeId: 'film_friend', name: 'Film a friend', kind: 'film', x: top.x, z: top.z, h: top.h, reach: TOP_REACH, near: [], route: r, level: r.id, place: top.place, line: -1 });
    if (!level && r.of) continue; // the two cars wait at the top of a whole road
    for (const [modeId, name, at] of [['film', 'Film car', FILM_AT], ['car', 'Bumper car', BUMPER_AT]]) {
      if (modeId === 'car' && traffic?.closed) continue; // nothing to hit on a road closed to traffic
      if (level) { add({ id: `${modeId}:${r.id}`, modeId, name, kind: modeId === 'film' ? 'film' : 'bumper', x: top.x, z: top.z, h: top.h, reach: TOP_REACH, near: [], route: r, level: r.id, place: top.place, line: -1 }); continue; }
      r.at(at, spot); world.surface(spot.x, spot.z, spot.tx, spot.tz, sf);
      const side = Math.max(0, freeHalf(world, sf) - (sf.lat || 0) - 1.2), x = spot.x - spot.tz * side, z = spot.z + spot.tx * side; // by the right-hand kerb
      if (cars.some((q) => q.modeId === modeId && d2(q, { x, z }) < HERE * HERE)) continue;
      const kind = modeId === 'film' ? 'film' : 'bumper', c = { id: `${modeId}:${r.id}`, modeId, name, kind, x, z, h: atan2(spot.tz, spot.tx), reach: CAR_REACH, near: [], route: r, level: r.id, place: `${kind}:${r.id}`, line: -1 };
      cars.push(c); add(c);
    }
  }
  for (const q of world.endZones || []) for (const r of runs) if (q.runs.includes(r.id)) add({ id: `drive_up:${r.id}`, modeId: 'drive_up', name: 'Drive back up', kind: 'up', x: q.x, z: q.z, h: q.h, reach: CAR_REACH, near: q.cars, route: r, level: r.id, place: `up:${q.route}`, line: -1 }); // the parked cars (endzone.js)
  lines.forEach((l, i) => {
    const r = runs.find((q) => q.id === l.id), low = l.stops.find((q) => q.end === 'low'); if (!r || !low) return;
    // runs that end at the same corner share one bus place, so the bottom is where you choose the next hill
    let stop = stops.find((q) => d2(q.end, r.end) < HERE * HERE); if (!stop) stops.push(stop = { x: low.x, z: low.z, h: low.h, end: r.end, place: `stop:${l.id}`, near: [{ x: r.end.x, z: r.end.z }], drives: false });
    if (d2(low, stop) > HERE * HERE && !stop.near.some((q) => d2(q, low) < HERE * HERE)) stop.near.push({ x: low.x, z: low.z });
    const base = { x: stop.x, z: stop.z, h: stop.h, reach: STOP_REACH, near: stop.near, route: r, level: r.id, place: stop.place };
    add({ ...base, id: `ride:${r.id}`, modeId: '', name: `${busNumber(r)} up to ${shortName(r.name)}`, kind: 'ride', line: i });
    if (!stop.drives) { stop.drives = true; for (const [modeId, name] of DRIVE) add({ ...base, id: `${modeId}:${r.id}`, modeId, name, kind: 'bus', line: -1 }); }
  });
  return out;
}

/// The activities you can join from (x, z): those of the nearest place in reach, or an empty list.
export function activitiesAt(list, x, z) {
  let best = '', bd = Infinity;
  for (const a of list) { let q = Math.sqrt((a.x - x) * (a.x - x) + (a.z - z) * (a.z - z)); for (const n of a.near) q = Math.min(q, Math.sqrt((n.x - x) * (n.x - x) + (n.z - z) * (n.z - z))); if (q <= a.reach && q / a.reach < bd) { bd = q / a.reach; best = a.place; } }
  return best ? list.filter((a) => a.place === best) : [];
}

/** Checkpoints where the parked cars stand: the place one rides on from and the place one drives up from are one, and the cars are what one sees of it. -> Map from either `place` to { hill, up }, the activities of both. */
export function pairs(list) {
  const out = new Map(), of = (kind) => [...new Set(list.filter((a) => a.kind === kind).map((a) => a.place))].map((id) => list.filter((a) => a.place === id));
  const hills = of('hill').map((q) => list.filter((a) => a.place === q[0].place)); // with what else is offered there
  for (const up of of('up')) { const e = up[0].route.end, hill = hills.find((q) => (q[0].x - e.x) * (q[0].x - e.x) + (q[0].z - e.z) * (q[0].z - e.z) < HERE * HERE); if (hill) { const both = { hill, up }; out.set(hill[0].place, both); out.set(up[0].place, both); } }
  return out;
}
/** Does a place go without a ring and a column? The cars of a checkpoint that nobody chose by hand (`found`, tools/tracks/stops.py), and all of San Francisco's: there the bus stop is the mark at the bottom. */
export const quiet = (q, level) => (q[0].kind === 'up' ? !level || q.every((a) => a.route.to?.found) : q[0].kind === 'hill' && q.every((a) => a.route.from?.found));
