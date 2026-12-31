/* Back up the hill: at the end of a run, or at a checkpoint on it, you get into a parked car (world/endzone.js) and drive to where the run begins. In San Francisco the bus goes up too; here
   you are at the wheel. No clock, no score; the page may skip() to the top at any time, because some of these roads are 10 km long.
   It is a mode like any other, started from the street with the run as its route, so friends can do it together the way they do every event (open/match.js): each in a car of their own. */
import { atan2 } from '../core/dmath.js';
import { TICK_HZ, BTN } from '../core/const.js';
import { endZone, MY_CAR } from '../world/endzone.js';
import { MEASURED } from '../world/parking.js';
import { createPlayer, fillStatus, hashFields } from './util.js';
import { wedged } from './bus_crazy.js';

export const meta = { id: 'drive_up', name: 'Drive back up', blurb: 'Take a car back up. Skip when you like.', kind: 'car', needsRoute: true, order: 60, hidden: true };

const GHOST = 4 * TICK_HZ, TOP = 14, BACK = 60, AHEAD = 120, ON = 40, HERE = 8, BY = 14; // ticks cars pass through at first; this near the start of the run is there; how far down and up the run progress is looked for, how near its line it counts, and how near after a short cut over the slope between two bends; a car this near the run stands beside it (m)

/** How far it still is, s metres from where a drive up the route ends: a checkpoint further down has its name, the top of the road is the top. */
export const wayUp = (route, s) => `${s > 950 ? `${(s / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(s / 10) * 10)} m`} to ${route.from && route.from.id !== 'top' ? route.from.name : 'the top'}`;

/** Metres still to go for a car at b, s metres down the run: on a street beside the run it can never be less than the straight line to the start. */
export const toStart = (route, s, b) => { const dx = b.x - route.start.x, dz = b.z - route.start.z; return Math.max(s, Math.sqrt(dx * dx + dz * dz)); };

export function create(ctx) {
  const p = createPlayer(ctx, 'car'), { route, world } = ctx, status = {}, inp = { steer: 0, thr: 0, btn: 0 }, pr = {}, jam = { t: 0, x: 0, z: 0 };
  const from = (world.endZones || []).find((q) => q.runs.includes(route.id)) || endZone(world, route); // where the car stood
  let t = 0, s = Math.max(0, route.length - (from ? from.back : 30)); const s0 = s; // s: metres of the run still above the car's place, falling to 0
  p.body.s.color = MY_CAR; // for drawing: the car you got into
  const m = {
    body: p.body, score: p.score, actors: [], done: false, result: null, status,
    /// Straight to the top. Called by the page between ticks, like roam's.
    skip() { if (m.done) return false; s = 0; finish(); fill(); return true; },
    start() {
      const a = route.at(s, pr); if (from && (a.x - from.x) * (a.x - from.x) + (a.z - from.z) * (a.z - from.z) > BY * BY) { // the cars that several runs share stand round the corner: from there, towards the start where the street goes both ways
        const e = from.cars[from.mine].edge, q = world.surface(from.x, from.z, 0, 0, {}), r = world.along(e, q.s, 0, {}), two = world.graph.edgeLanesB[e] > 0, up = two && r.tx * (route.start.x - r.x) + r.tz * (route.start.z - r.z) < 0 ? -1 : 1;
        world.along(e, q.s, two ? up * q.halfW / 2 : 0, r); p.body.place(r.x, r.z, atan2(r.tz * up, r.tx * up), 0); fill(); return;
      }
      const f = world.surface(a.x, a.z, -a.tx, -a.tz, {}), lane = f.edge >= 0 && world.graph.edgeLanesB[f.edge] ? f.halfW / 2 : 0, to = lane - (f.lat || 0); // off the shoulder and into the lane that goes up
      p.body.place(a.x + a.tz * to, a.z - a.tx * to, atan2(-a.tz, -a.tx), 0); fill();
    },
    step(tick, input) {
      if (m.done) return;
      t++; inp.steer = input.steer; inp.thr = input.thr; inp.btn = input.btn | (wedged(jam, p.body.s, input) ? BTN.RESPAWN : 0); p.step(tick, inp, t < GHOST);
      const b = p.body.s; route.project(b.x, b.z, Math.max(0, s - AHEAD), Math.min(route.length, s + BACK), pr); const town = b.onRoad && world.graph.edgeFlags[b.edge] & MEASURED;
      if (pr.d < ON) s = pr.s; else if (b.onRoad) { route.project(b.x, b.z, 0, route.length, pr); if (pr.d < HERE || town) s = pr.s; } // on another part of the run than the one looked at; in a town one drives up by other streets, beside the run
      if ((s < TOP && pr.d < (town ? HERE : ON)) || (b.x - route.start.x) * (b.x - route.start.x) + (b.z - route.start.z) * (b.z - route.start.z) < TOP * TOP) finish(); fill();
    },
    save: () => ({ ...p.save(), own: [t, s, m.done ? 1 : 0], jam: { ...jam } }),
    load(o) { p.load(o); let d; [t, s, d] = o.own; m.done = d === 1; Object.assign(jam, o.jam); fill(); },
    hash: () => hashFields(p.hash(), t, s, m.done ? 1 : 0),
  };
  function finish() { m.done = true; }
  function fill() {
    const left = m.done ? 0 : toStart(route, s, p.body.s);
    fillStatus(status, p); status.score = null; status.progress = s0 > 0 ? Math.max(0, 1 - left / s0) : 1; status.goal = m.done ? '' : wayUp(route, left);
  }
  return m;
}
