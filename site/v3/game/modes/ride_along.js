/* In a friend's car on the way back up a level: they drive (modes/drive_up.js), you sit beside them. The page says each frame where their car is (show); without word of it the car
   stands still. Over when they are at the top (wrap), or when you skip() there yourself. Started from open/match.js, never from a menu. Nothing here is scored or checked. */
import { TICK_HZ } from '../core/const.js';
import { MEASURED } from '../world/parking.js';
import { createPlayer, fillStatus, hashFields } from './util.js';
import { toStart, wayUp } from './drive_up.js';

export const meta = { id: 'ride_along', name: 'Drive back up', blurb: 'A friend is at the wheel. Skip when you like.', kind: 'car', needsRoute: true, order: 61, hidden: true };

export function create(ctx) {
  const p = createPlayer(ctx, 'car'), { route, world } = ctx, status = {}, at = {}, pr = {}; let car = null, t = 0, s = Math.max(0, route.length - 30);
  const m = {
    body: p.body, score: p.score, actors: [], done: false, result: null, status,
    /// The driver's car is drawn, not one of our own.
    aboard: true,
    /// The friend's car as it is drawn, or null when nothing is known of it.
    show(v) { car = v ? Object.assign(at, { x: v.x, y: v.y, z: v.z, h: v.h, speed: v.speed }) : null; },
    skip() { if (m.done) return false; m.done = true; fill(); return true; },
    wrap() { m.skip(); },
    start() { const q = (world.endZones || []).find((z) => z.runs.includes(route.id)), a = q || route.at(s, pr); p.body.place(a.x, a.z, q ? q.h : 0, 0); fill(); },
    step() {
      if (m.done) return; t++; if (!car) return fill();
      p.body.place(car.x, car.z, car.h, car.speed); p.body.s.y = car.y; p.body.s.safeT = 0; if (t % (TICK_HZ / 4) === 0) { route.project(car.x, car.z, 0, route.length, pr); const o = p.body.s; if (pr.d < 40 || (o.onRoad && world.graph.edgeFlags[o.edge] & MEASURED)) s = pr.s; } fill();
    },
    save: () => ({ ...p.save(), own: [t, s, m.done ? 1 : 0] }), load(o) { p.load(o); let d; [t, s, d] = o.own; m.done = d === 1; fill(); }, hash: () => hashFields(p.hash(), t, s, m.done ? 1 : 0),
  };
  function fill() { fillStatus(status, p); status.score = null; const left = m.done ? 0 : toStart(route, s, p.body.s); status.progress = Math.max(0, 1 - left / route.length); status.goal = m.done ? '' : wayUp(route, left); }
  return m;
}
