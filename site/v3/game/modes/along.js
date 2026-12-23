/* How far a rider has got down a route, and what a stretch they never rode costs them. */
import { TICK_HZ } from '../core/const.js';
import { hashFields } from './util.js';

const LOOK_BACK = 25, LOOK_AHEAD = 90, NEAR = 30; // progress only counts within 30 m of the route line
const JOIN = 8;                                   // after a wrong turn the run goes on from wherever you ride onto it again, this near its line (m)
const SLOW = 3;                                   // street cut off goes on the clock at this speed (m/s): slower than anyone rides, so no shortcut beats the run
const TELL = 4 * TICK_HZ;                         // how long the cost is shown

/** const way = createAlong(route); every tick: way.step(b, pr), b = body.s; pr takes the nearest point of the route: { s, d, tx, tz }.
    s: progress (m), never less than before. made: metres ridden toward the finish, on the run or off it, which a shortcut does not raise. cut: metres of street left out.
    late: ticks on the clock for street left out. cue: what to tell the rider, or ''. */
export function createAlong(route) {
  const again = {}; let s = 0, out = 0, cut = 0, tell = 0, last = 0; // out: metres ridden since leaving the run, last: ticks added by the last cut
  const ticks = (m) => Math.round(m / SLOW * TICK_HZ);
  return {
    get s() { return s; }, get cut() { return cut; }, get made() { return s + out - cut; }, get late() { return ticks(cut); }, get cue() { return tell > 0 ? `+${Math.round(last / TICK_HZ)} s for the part you skipped` : ''; },
    step(b, pr) {
      if (tell > 0) tell--;
      route.project(b.x, b.z, Math.max(0, s - LOOK_BACK), Math.min(route.length, s + LOOK_AHEAD), pr);
      if (pr.d < NEAR) { out = 0; if (pr.s > s) s = pr.s; return; }
      out += Math.sqrt(b.vx * b.vx + b.vz * b.vz) / TICK_HZ;
      route.project(b.x, b.z, s, route.length, again); if (again.d > JOIN || b.vx * again.tx + b.vz * again.tz < 1) return; // riding down it, not across
      const was = ticks(cut); cut += Math.max(0, again.s - s - out); last = ticks(cut) - was; if (last >= TICK_HZ) tell = TELL;
      s = pr.s = again.s; out = 0; pr.d = again.d; pr.tx = again.tx; pr.tz = again.tz;
    },
    /// Over the line.
    end() { s = route.length; tell = 0; },
    save: () => [s, out, cut, tell, last], load(o) { [s, out, cut, tell, last] = o; },
    hash: (h) => hashFields(h, out, cut, tell, last),
  };
}
