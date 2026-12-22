/* Shared parts of every player mode: the body, its score, nearby cars, and save, load and hash. */
import { hashInt, hashNum } from '../core/hash.js';
import { minuteAt } from '../core/clock.js';
import { SLOW_EVERY, STATE } from '../core/const.js';

const HALF_L = [2.3, 2.4, 6, 2.8], HALF_W = [0.95, 1, 1.3, 1.05]; // by traffic kind: car, Waymo, bus, van

export function createPlayer(ctx, kind) {
  const { world, traffic, net, session } = ctx;
  const body = ctx.createBody(world, kind), ids = [], v = {};
  const cars = { n: 0, id: [], x: [], z: [], h: [], speed: [], halfL: [], halfW: [] };
  const score = ctx.createScore((type, a = 0, b = 0) => ctx.emit(type, a, b));
  const env = { tick: 0, wetMinute: 0, cars };
  const emit = (type, a = 0, b = 0) => { score.on(type, a, b); ctx.emit(type, a, b); };
  return {
    body, score, emit, env,
    /// Step the body and score one tick. env.cars lists the cars within 40 m, in the order traffic.near gives.
    step(tick, input) {
      const s = body.s; env.tick = tick; env.wetMinute = minuteAt(session, tick); cars.n = 0;
      traffic.near(s.x, s.z, 40, ids);
      for (let k = 0; k < ids.length; k++) {
        traffic.view(ids[k], (tick % SLOW_EVERY) / SLOW_EVERY, v); const n = cars.n++;
        cars.id[n] = ids[k]; cars.x[n] = v.x; cars.z[n] = v.z; cars.h[n] = v.h; cars.speed[n] = v.speed; cars.halfL[n] = HALF_L[v.kind]; cars.halfW[n] = HALF_W[v.kind];
      }
      body.step(input, env, emit); score.step(s, tick); net.pose(s);
    },
    save: () => ({ body: Array.from(body.save()), score: Array.from(score.save()) }),
    load(o) { body.load(Float64Array.from(o.body)); score.load(Float64Array.from(o.score)); },
    hash: () => hashInt(body.hash(), score.hash()),
  };
}
/// The HUD fields every skating mode shows. Reuses its drift object.
export function fillStatus(status, s, c) {
  const d = status.driftBox || (status.driftBox = {}); d.angle = s.slide || 0; d.pts = s.driftPts || 0; d.charge = s.charge || 0; d.level = s.chargeLvl || 0;
  status.speed = s.speed; status.score = c.total; status.combo = c.multiplier; status.pot = c.pending; status.trick = c.label; status.boost = s.boost; status.wobble = s.wobble; status.drift = s.state === STATE.SLIDE ? d : null;
}
/// Mix a mode's own numbers into a hash.
export function hashFields(h, ...v) { for (const x of v) h = hashNum(h, x); return h; }
