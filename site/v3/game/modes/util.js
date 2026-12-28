/* Shared parts of every player mode: the body, its score, nearby cars, and save, load and hash. */
import { hashInt, hashNum } from '../core/hash.js';
import { cos, sin } from '../core/dmath.js';
import { wetMinute } from '../core/clock.js';
import { SLOW_EVERY, STATE, EV } from '../core/const.js';
import { TRICKS } from '../sim/tricks.js';

const HALF_L = [2.3, 2.4, 6, 2.8], HALF_W = [0.95, 1, 1.3, 1.05]; // by traffic kind: car, Waymo, bus, van

const HORN_S = 2, HORN_AGAIN = 90, HORN_SAME = 240, HORN_BEND = 300; // a driver honks this many seconds before a crash; ticks between horns, between two from one car, and before one from behind a bend (traffic/climb.js)

export function createPlayer(ctx, kind) {
  const { world, traffic, net, session } = ctx;
  const body = (ctx.createPlayerBody || ctx.createBody)(world, kind), ids = [], v = {};
  const cars = { n: 0, id: [], x: [], z: [], h: [], speed: [], halfL: [], halfW: [] };
  const stats = { tricks: 0, drifts: 0, best: 0, last: 0 };
  const score = ctx.createScore((type, a = 0, b = 0) => { if (type === EV.COMBO_BANK && a > stats.best) stats.best = a; ctx.emit(type, a, b); });
  const env = { tick: 0, wetMinute: 0, cars, take: world.parking && traffic.take && !net.online ? (id) => traffic.take(id) : null }; // take: a car knocked off its lane (world/parking.js), never one of everybody's
  const isDrift = (id) => !!TRICKS[id] && TRICKS[id].kind === 'drift';
  const emit = (type, a = 0, b = 0) => { if (type === EV.TRICK) { stats.last = a; if (isDrift(a)) stats.drifts++; else stats.tricks++; } score.on(type, a, b); ctx.emit(type, a, b); };
  let hornAt = -HORN_SAME, hornId = -1; const horn = (id, tick) => { hornAt = tick; hornId = id; emit(EV.HORN, id, 0); };
  /// A moving car about to hit the skater honks, so a crash never comes without a warning.
  function warn(s, tick) {
    if (s.air > 1 || tick - hornAt < HORN_AGAIN) return;
    for (let k = 0; k < cars.n; k++) {
      if (cars.speed[k] < 2 || (cars.id[k] === hornId && tick - hornAt < HORN_SAME)) continue;
      const c = cos(cars.h[k]), n = sin(cars.h[k]), dx = s.x - cars.x[k], dz = s.z - cars.z[k], gap = dx * c + dz * n - cars.halfL[k];
      if (gap < 0 || Math.abs(dz * c - dx * n) > cars.halfW[k] + 0.6) continue;
      const closing = cars.speed[k] - (s.vx * c + s.vz * n);
      if (closing > 3 && gap < closing * HORN_S) { horn(cars.id[k], tick); return; }
    }
    if (traffic.unseen && tick - hornAt >= HORN_BEND) { const id = traffic.unseen(s.x, s.z, s.vx, s.vz); if (id >= 0) horn(id, tick); }
  }
  return {
    body, score, emit, env, stats,
    /// Step the body and score one tick. env.cars lists the cars within 40 m, in the order traffic.near gives. With ghost, cars pass through: for standing in the street before a run.
    step(tick, input, ghost = false) {
      const s = body.s; env.tick = tick; env.wetMinute = wetMinute(world, session, tick); cars.n = 0;
      if (ghost) ids.length = 0; else traffic.near(s.x, s.z, 40, ids);
      for (let k = 0; k < ids.length; k++) {
        traffic.view(ids[k], (tick % SLOW_EVERY) / SLOW_EVERY, v); const n = cars.n++;
        cars.id[n] = ids[k]; cars.x[n] = v.x; cars.z[n] = v.z; cars.h[n] = v.h; cars.speed[n] = v.speed; cars.halfL[n] = HALF_L[v.kind]; cars.halfW[n] = HALF_W[v.kind];
      }
      if (kind === 'skater') warn(s, tick);
      body.step(input, env, emit); score.step(s, tick); net.pose(s);
    },
    save: () => ({ body: Array.from(body.save()), score: Array.from(score.save()), stats: { ...stats }, horn: [hornAt, hornId] }),
    load(o) { body.load(Float64Array.from(o.body)); score.load(Float64Array.from(o.score)); Object.assign(stats, o.stats); [hornAt, hornId] = o.horn; },
    hash: () => hashFields(hashInt(body.hash(), score.hash()), stats.tricks, stats.drifts, stats.best, stats.last, hornAt, hornId),
  };
}
/// The result of somebody who got out early: the points count, the time does not. With others online nobody can play it again, for the way out is not in the controls.
export function gotOut(r) { r.title = 'Got out'; r.timeMs = 0; r.unchecked = true; delete r.next; }
/// The HUD fields every skating mode shows. Reuses its drift object.
export function fillStatus(status, p) {
  const s = p.body.s, c = p.score, t = TRICKS[p.stats.last];
  const d = status.driftBox || (status.driftBox = {}); d.angle = s.slide || 0; d.pts = s.driftPts || 0; d.charge = s.charge || 0; d.level = s.chargeLvl || 0;
  status.speed = s.speed; status.score = c.total; status.combo = c.multiplier; status.pot = c.pending; status.trick = c.pending > 0 && t ? t.name : ''; status.boost = s.boost; status.wobble = s.wobble; status.drift = s.state === STATE.SLIDE ? d : null;
}
/// Mix a mode's own numbers into a hash.
export function hashFields(h, ...v) { for (const x of v) h = hashNum(h, x); return h; }
