/* A wheel over the groove beside a rail (world/rails.js). It drops in only as far as its footprint finds room at the angle it meets the groove: nearly along it, a wheel narrower than the groove goes right in
   and is held by its walls; a wider one lies on both edges and never does; across it every wheel dips a little, a big one less. Nothing happens in the air, so an ollie clears it.
   The cable's slot is left out: 3/4 to 7/8 in (cablecarmuseum.org/wire-rope.html, cable-car-guy.com/html/cccrc.html) is less than any skateboard wheel is wide. No DOM, deterministic. */
import { clamp } from '../core/dmath.js';
import { GROOVE } from '../world/rails.js';

const DEEP = 0.03, AXLE = 0.012;   // m: the most a wheel can drop, and what stays above the street of it at least, where the hanger lies on the rail [ASSUMED]
const DROP = 300;                  // m/s2 with which a loaded wheel is pressed down into a gap: about 225 N on 0.75 kg of wheel and half a hanger [ASSUMED]
const STEEP = 2, RUB = 0.3;        // the wall pushes back with up to so many times the wheel's load; share of that which drags on the wheel's side [ASSUMED]
/// When he is thrown: he leans at least `lean` of the way into a wall that holds the wheels with at least `pull` of what they carry, faster than `speed` (m/s), for `ticks`. The warning grows meanwhile; a thumb that comes back takes `back` ticks off it each tick [ASSUMED]
export const CAUGHT = { lean: 0.25, pull: 0.12, speed: 3, ticks: 45, back: 4 };
const KNOCK = [0.04, 0.15];        // of the speed across it, what a crossing gives his knees, and at most (m/s) [ASSUMED]

/** m a wheel (radius R, `wide` on the road) drops in. sn, cs: sine and cosine, both positive, of the angle between the wheel's way of rolling and the groove; across: m/s over it. */
export function sinkOf(R, wide, sn, cs, across) {
  const room = GROOVE - wide * cs; if (room <= 0) return 0; const half = room / (2 * Math.max(sn, 1e-3)), t = GROOVE / Math.max(Math.abs(across), 1e-3);
  return Math.min(DEEP, R - AXLE, half * half / (2 * R), DROP * t * t / 2);
}

/** What the walls of the grooves around do to one wheel, as if it lay in a trough as deep as it can drop: it costs a wheel that much climbing to get out again. list: rails.near(). x, z: the wheel; vx, vz: its speed; c, n: the board's heading. Fills out with the force (N), in the world. */
export function wallOn(list, x, z, vx, vz, c, n, R, wide, N, out) {
  let most = 0; out[0] = out[1] = 0;
  for (let i = 0; i < list.length; i += 5) {
    const ux = list[i + 2], uz = list[i + 3], dx = x - list[i], dz = z - list[i + 1], s = dx * ux + dz * uz; if (s < 0 || s > list[i + 4]) continue;
    const o = dz * ux - dx * uz, off = Math.abs(o); if (off > GROOVE) continue; // to the right of its middle
    const sn = Math.abs(ux * n - uz * c), cs = Math.sqrt(Math.max(0, 1 - sn * sn)), v = vz * ux - vx * uz, d = sinkOf(R, wide, sn, cs, v); if (d < 1e-4) continue;
    const in_ = off - Math.max(0, (GROOVE - wide * cs) / 2 - Math.sqrt(2 * R * d) * sn); if (in_ <= 0 || in_ >= d) continue; // how far it has climbed the wall
    const f = N * clamp((o < 0 ? 1 : -1) * STEEP * in_ / d - 0.27 * v / Math.sqrt(d), -STEEP, STEEP), a = Math.abs(f); if (a <= most) continue; most = a; // the damping keeps it from rattling between the walls
    const along = vx * ux + vz * uz, r = -RUB * a * clamp(along / 0.3, -1, 1); out[0] = -uz * f + ux * r; out[1] = ux * f + uz * r;
  }
  return most;
}

/** The next count of ticks he has leaned into a wall. steer: -1 to 1, to the right of his way; push: what the walls push the board to that side with, of its load. Rattling between the walls keeps the count, as long as he leans. */
export const leaning = (count, steer, push, v) => (Math.abs(steer) < CAUGHT.lean || v < CAUGHT.speed ? Math.max(0, count - CAUGHT.back) : push * (steer < 0 ? -1 : 1) < -CAUGHT.pull ? count + 1 : push ? count : Math.max(0, count - 1));

/** An axle went from (x0, z0) to (x1, z1) in this tick. How deep its wheels dipped into the grooves it went over, m, all together; what that knocks his knees in goes to out.knock. c, n: the board's heading; v: m/s. */
export function crossed(list, x0, z0, x1, z1, c, n, v, R, wide, out) {
  let sum = 0;
  for (let i = 0; i < list.length; i += 5) {
    const ax = list[i], az = list[i + 1], ux = list[i + 2], uz = list[i + 3], o0 = (z0 - az) * ux - (x0 - ax) * uz, o1 = (z1 - az) * ux - (x1 - ax) * uz; if (o0 < 0 === o1 < 0) continue;
    const s = (x1 - ax) * ux + (z1 - az) * uz; if (s < 0 || s >= list[i + 4]) continue; const L = Math.sqrt((x1 - x0) * (x1 - x0) + (z1 - z0) * (z1 - z0)); if (L < 1e-6) continue;
    const over = Math.abs(o1 - o0) / L; if (over < 0.3) continue; // so nearly along it, the walls do it (wallOn)
    const sn = Math.abs(ux * n - uz * c), d = sinkOf(R, wide, sn, Math.sqrt(Math.max(0, 1 - sn * sn)), v * over); sum += d; out.knock += Math.min(KNOCK[1], KNOCK[0] * v * over * Math.sqrt(2 * d / R));
  }
  return sum;
}
