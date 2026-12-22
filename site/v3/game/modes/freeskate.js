/* Free skate: no clock, no finish. Start at the top of the chosen route and go anywhere. */
import { createPlayer } from './util.js';

export const meta = { id: 'freeskate', name: 'Free skate', blurb: 'No clock, no finish line. Go anywhere.', kind: 'skater', needsRoute: true, order: 20 };

export function create(ctx) {
  const p = createPlayer(ctx, 'skater'), { route } = ctx, status = {};
  return {
    body: p.body, score: p.score, actors: [], done: false, result: null, status,
    start() { p.body.place(route.start.x, route.start.z, route.start.h, 0); },
    step(tick, input) {
      p.step(tick, input); const s = p.body.s, c = p.score;
      status.speed = s.speed; status.score = c.total; status.combo = c.multiplier; status.pot = c.pending; status.trick = c.label; status.wobble = s.wobble; status.boost = s.boost;
    },
    save: p.save, load: p.load, hash: p.hash,
  };
}
