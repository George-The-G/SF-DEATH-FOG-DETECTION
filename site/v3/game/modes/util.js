/* Shared parts of every player mode: the body, its score, nearby cars, and save, load and hash. */
import { hashInt, hashNum } from '../core/hash.js';
import { wetMinute } from '../core/clock.js';
import { SLOW_EVERY, STATE, EV } from '../core/const.js';
import { TRICKS } from '../sim/tricks.js';

const HALF_L = [2.3, 2.4, 6, 2.8], HALF_W = [0.95, 1, 1.3, 1.05]; // by traffic kind: car, Waymo, bus, van

export function createPlayer(ctx, kind) {
  const { world, traffic, net, session } = ctx;
  const body = ctx.createBody(world, kind), ids = [], v = {};
  const cars = { n: 0, id: [], x: [], z: [], h: [], speed: [], halfL: [], halfW: [] };
  const stats = { tricks: 0, drifts: 0, best: 0, last: 0 };
  const score = ctx.createScore((type, a = 0, b = 0) => { if (type === EV.COMBO_BANK && a > stats.best) stats.best = a; ctx.emit(type, a, b); });
  const env = { tick: 0, wetMinute: 0, cars };
  const isDrift = (id) => !!TRICKS[id] && TRICKS[id].kind === 'drift';
  const emit = (type, a = 0, b = 0) => { if (type === EV.TRICK) { stats.last = a; if (isDrift(a)) stats.drifts++; else stats.tricks++; } score.on(type, a, b); ctx.emit(type, a, b); };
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
      body.step(input, env, emit); score.step(s, tick); net.pose(s);
    },
    save: () => ({ body: Array.from(body.save()), score: Array.from(score.save()), stats: { ...stats } }),
    load(o) { body.load(Float64Array.from(o.body)); score.load(Float64Array.from(o.score)); Object.assign(stats, o.stats); },
    hash: () => hashFields(hashInt(body.hash(), score.hash()), stats.tricks, stats.drifts, stats.best, stats.last),
  };
}
/// The HUD fields every skating mode shows. Reuses its drift object.
export function fillStatus(status, p) {
  const s = p.body.s, c = p.score, t = TRICKS[p.stats.last];
  const d = status.driftBox || (status.driftBox = {}); d.angle = s.slide || 0; d.pts = s.driftPts || 0; d.charge = s.charge || 0; d.level = s.chargeLvl || 0;
  status.speed = s.speed; status.score = c.total; status.combo = c.multiplier; status.pot = c.pending; status.trick = c.pending > 0 && t ? t.name : ''; status.boost = s.boost; status.wobble = s.wobble; status.drift = s.state === STATE.SLIDE ? d : null;
}
/// Mix a mode's own numbers into a hash.
export function hashFields(h, ...v) { for (const x of v) h = hashNum(h, x); return h; }
