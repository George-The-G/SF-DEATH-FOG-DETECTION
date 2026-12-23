/* How far a rider has got down a route. */
const LOOK_BACK = 25, LOOK_AHEAD = 90, NEAR = 30; // progress only counts within 30 m of the route line
const JOIN = 8;                                   // after a wrong turn the run goes on from wherever you ride onto it again, this near its line (m)
const again = {};

/// Progress from s for a body state b, never less than s. pr takes the nearest point of the route: { s, d, tx, tz }.
export function along(route, b, s, pr) {
  route.project(b.x, b.z, Math.max(0, s - LOOK_BACK), Math.min(route.length, s + LOOK_AHEAD), pr);
  if (pr.d < NEAR) return pr.s > s ? pr.s : s;
  route.project(b.x, b.z, s, route.length, again); if (again.d > JOIN || b.vx * again.tx + b.vz * again.tz < 1) return s; // riding down it, not across
  pr.s = again.s; pr.d = again.d; pr.tx = again.tx; pr.tz = again.tz; return again.s;
}
