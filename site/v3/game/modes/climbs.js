/* Flat and uphill stretches of a route, and the cue that warns the rider to carry speed over them.
   Worked out once from the route and the ground, so every device gets the same list and nothing needs saving. */
import { atan2 } from '../core/dmath.js';

const STEP = 5, WINDOW = 10, FLAT = -0.015;     // sample spacing and slope window either side (m); falling less than this counts as flat
const JOIN = 25, MIN_LEN = 40, MIN_RISE = 1.5;  // stretches closer than this are one; shorter ones only matter when they climb this much (m)
const LEAD = 45, LEAD_S = 4;                    // the cue starts this far before a stretch, or this many seconds at speed
export const MARKS = [40, 30, 20];              // arrows on the street, m before a stretch

/// { n, s, e, rise, up, marks }: start and end along the route (m), climb (m), whether it climbs, and arrows on the street { x, z, h, up } for drawing.
export function layClimbs(route, world) {
  const c = { n: 0, s: [], e: [], rise: [], up: [], marks: [] }, a = {}, sf = {}, y = [], n = Math.floor(route.length / STEP) + 1, w = WINDOW / STEP;
  for (let i = 0; i < n; i++) { route.at(i * STEP, a); world.surface(a.x, a.z, a.tx, a.tz, sf); y.push(sf.y); }
  const found = [];
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - w), hi = Math.min(n - 1, i + w);
    if (hi === lo || (y[hi] - y[lo]) / ((hi - lo) * STEP) < FLAT) continue;
    const last = found[found.length - 1];
    if (last && (i - last[1]) * STEP <= JOIN) last[1] = i; else found.push([i, i]);
  }
  for (const [i, j] of found) {
    let low = y[i], rise = 0; for (let k = i; k <= j; k++) { low = Math.min(low, y[k]); rise = Math.max(rise, y[k] - low); }
    if ((j - i) * STEP < MIN_LEN && rise < MIN_RISE) continue;
    const s = i * STEP, up = rise >= MIN_RISE;
    c.s.push(s); c.e.push(j * STEP); c.rise.push(rise); c.up.push(up); c.n++;
    for (const d of MARKS) if (s >= d) { route.at(s - d, a); c.marks.push({ x: a.x, z: a.z, h: atan2(a.tz, a.tx), up }); }
  }
  return c;
}

/// The line for the HUD at distance s along the route, '' when there is nothing to say. b = body.s.
export function climbCue(c, s, b) {
  for (let i = 0; i < c.n; i++) {
    if (s > c.e[i]) continue;
    if (s >= c.s[i]) return b.speed >= 10 || c.e[i] - s <= 15 ? '' : b.boost > 0.2 ? 'Use your boost' : b.speed < 5 ? 'Push over the top' : '';
    return c.s[i] - s <= Math.max(LEAD, b.speed * LEAD_S) ? (c.up[i] ? 'Uphill ahead: carry your speed' : 'Flat ahead: carry your speed') : '';
  }
  return '';
}
