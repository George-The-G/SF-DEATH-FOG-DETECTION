/* Free skate: no clock, no finish. Start at the top of the chosen route and go anywhere. */
import { createPlayer, fillStatus } from './util.js';

export const meta = { id: 'freeskate', name: 'Free skate', blurb: 'No clock, no finish line. Go anywhere.', kind: 'skater', needsRoute: true, order: 20 };

export function create(ctx) {
  const p = createPlayer(ctx, 'skater'), { route } = ctx, status = {};
  return {
    body: p.body, score: p.score, actors: [], done: false, result: null, status,
    start() { p.body.place(route.start.x, route.start.z, route.start.h, 0); },
    step(tick, input) {
      p.step(tick, input); fillStatus(status, p.body.s, p.score);
    },
    save: p.save, load: p.load, hash: p.hash,
  };
}
