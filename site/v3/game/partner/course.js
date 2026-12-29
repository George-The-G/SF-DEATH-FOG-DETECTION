/* A road as the ground for a simulated rider: height, slope and place along the way at any point, also a little beside the asphalt. No DOM, no files. */
import { createRoadSurface } from '../world/roads.js';
import { clamp } from '../core/dmath.js';
import { smoothCourse } from './smooth_road.js';

/** graph: the streets as parseRoads gives them. poly: the middle of the way down, [[x, y, z], ...]. smooth: m over which the joints of the road are evened out, 0 for none. */
export function courseOf(graph, poly, { smooth = 1.5 } = {}) {
  const surf = createRoadSurface(graph);

  // Precompute arc lengths & unit tangents along route polyline for fast off-road fallback & projection
  const n = poly.length;
  const arc = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const dx = poly[i][0] - poly[i - 1][0];
    const dz = poly[i][2] - poly[i - 1][2];
    arc[i] = arc[i - 1] + Math.hypot(dx, dz);
  }

  /** Nearest point on route polyline (used as smooth fallback if a trial rollout drifts past the 3.7m shoulder). */
  function projectRoute(x, z) {
    let bestD2 = 1e18, bestS = 0, bestLat = 0, bestY = poly[0][1], bestGx = 0, bestGz = 0;
    for (let i = 0; i < n - 1; i++) {
      const ax = poly[i][0], ay = poly[i][1], az = poly[i][2];
      const dx = poly[i + 1][0] - ax, dy = poly[i + 1][1] - ay, dz = poly[i + 1][2] - az;
      const l2 = dx * dx + dz * dz || 1e-9;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
      const px = ax + t * dx, pz = az + t * dz;
      const ex = x - px, ez = z - pz;
      const d2 = ex * ex + ez * ez;
      if (d2 < bestD2) {
        bestD2 = d2;
        const L = Math.sqrt(l2);
        const tx = dx / L, tz = dz / L;
        bestS = arc[i] + t * L;
        bestLat = ex * (-tz) + ez * tx; // + right of travel
        bestY = ay + t * dy;
        const grade = dy / L;
        bestGx = grade * tx;
        bestGz = grade * tz;
      }
    }
    return { s: bestS, lat: bestLat, y: bestY, gx: bestGx, gz: bestGz, dist: Math.sqrt(bestD2) };
  }

  function at(x, z, vx = 0, vz = 0) {
    const hit = surf.at(x, z);
    if (hit && hit.found) {
      return { y: hit.y, gx: hit.gx, gz: hit.gz, lift: 0, onRoad: hit.onRoad, s: hit.s, lat: hit.lat };
    }
    const pr = projectRoute(x, z);
    return { y: pr.y, gx: pr.gx, gz: pr.gz, lift: 0, onRoad: false, s: pr.s, lat: pr.lat };
  }

  function y(x, z) {
    const hit = surf.at(x, z);
    if (hit && hit.found) return hit.y;
    return projectRoute(x, z).y;
  }

  const course = { graph, surf, poly, arc, lengthM: arc[n - 1], at, y, projectRoute };
  return smooth > 0 ? smoothCourse(course, smooth) : course;
}
