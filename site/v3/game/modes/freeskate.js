/* Free skate: no clock, no finish. Start at the top of the chosen route and go anywhere. */
import { fillStatus } from './util.js';
import { createSkater } from './skater.js';

export const meta = { id: 'freeskate', name: 'Free skate', blurb: 'No clock, no finish line. Go anywhere.', kind: 'skater', needsRoute: true, order: 20 };

export function create(ctx) {
  const p = createSkater(ctx), { route } = ctx, status = {};
  return {
    body: p.body, score: p.score, actors: [], done: false, result: null, status,
    start() { p.body.place(route.start.x, route.start.z, route.start.h, 0); },
    step(tick, input) {
      p.step(tick, input, tick < 300); fillStatus(status, p); p.block.fill(status);
    },
    save: p.save, load: p.load, hash: p.hash,
  };
}
