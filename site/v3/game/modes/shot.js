/* What a camera sees: is the subject in the shot, how far off, and is it beside us. Shared by the film car and filming from your own board. */
import { atan2, angDiff } from '../core/dmath.js';

/// How good a picture is, by the number of its shot (0 = the subject is not in it): used to find the best stretch of a clip (core/clip.js).
export const WORTH = Object.freeze([0, 5, 4, 3, 2, 1]);
/** True when no building stands between the camera at c and the subject at o (both { x, y, z }, true metres). */
export function inSight(world, c, o) {
  if (!world.roofAt) return true;
  for (let i = 1; i < 6; i++) { const f = i / 6; if (world.roofAt(c.x + (o.x - c.x) * f, c.z + (o.z - c.z) * f) > c.y + (o.y - c.y) * f + 1.5) return false; }
  return true;
}
/** heading: the way the camera is carried. lim = { far, ahead, side, sideFar }: metres, and radians off the heading. Fills out = { d, side, seen }. */
export function frameShot(world, b, v, heading, lim, out) {
  const dx = v.x - b.x, dz = v.z - b.z, d = Math.sqrt(dx * dx + dz * dz), off = Math.abs(angDiff(atan2(dz, dx), heading));
  out.d = d; out.side = off > lim.ahead && off <= lim.side && d < lim.sideFar;
  out.seen = d < lim.far && (off <= lim.ahead || out.side) && inSight(world, b, v);
  return out;
}
