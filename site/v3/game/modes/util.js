/* Shared parts of every player mode: the body, its score, nearby cars, and save, load and hash. */
import { hashInt, hashNum } from '../core/hash.js';
import { minuteAt } from '../core/clock.js';
import { SLOW_EVERY, EV } from '../core/const.js';

export function createPlayer(ctx, kind) {
  const { world, traffic, net, session } = ctx;
  const body = ctx.createBody(world, kind), score = ctx.createScore(), ids = [], pool = [], cars = [];
  const env = { tick: 0, wetMinute: 0, cars };
  const emit = (type, a = 0, b = 0) => { score.on(type, a, b); ctx.emit(type, a, b); };
  return {
    body, score, emit, env,
    /// Step the body and score one tick. env.cars holds { id, x, y, z, h, speed, kind } for cars within 40 m.
    step(tick, input) {
      const s = body.s; env.tick = tick; env.wetMinute = minuteAt(session, tick); cars.length = 0;
      traffic.near(s.x, s.z, 40, ids);
      for (let k = 0; k < ids.length; k++) { const c = pool[k] || (pool[k] = {}); traffic.view(ids[k], (tick % SLOW_EVERY) / SLOW_EVERY, c); c.id = ids[k]; cars.push(c); }
      body.step(input, env, emit); score.step(s, tick); net.pose(s);
    },
    save: () => ({ body: Array.from(body.save()), score: Array.from(score.save()) }),
    load(o) { body.load(Float64Array.from(o.body)); score.load(Float64Array.from(o.score)); },
    hash: () => hashInt(body.hash(), score.hash()),
  };
}
/// Mix a mode's own numbers into a hash.
export function hashFields(h, ...v) { for (const x of v) h = hashNum(h, x); return h; }
export { EV };
