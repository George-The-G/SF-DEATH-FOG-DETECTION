/* A player on a skateboard: the shared player plus intersection blocking. Every skating mode starts from this. */
import { createPlayer } from './util.js';
import { createBlock } from './block.js';

/// Like createPlayer, with block: a mode calls block.fill(status) last, so the goal line shows what is being held.
export function createSkater(ctx) {
  const p = createPlayer(ctx, 'skater'), block = createBlock(ctx, p);
  return {
    ...p, block,
    /// While cars pass through (ghost) there is nothing to hold, so the hand stays down.
    step(tick, input, ghost = false) { p.step(tick, input, ghost); if (!ghost) block.step(tick, input); },
    save: () => ({ ...p.save(), block: block.save() }),
    load(o) { p.load(o); block.load(o.block); },
    hash: () => block.hash(p.hash()),
  };
}
