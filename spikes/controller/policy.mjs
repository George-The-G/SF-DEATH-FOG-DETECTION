/* The practice side of site/v3/game/skater/slide_sense.js: the same controller, with weights that are still being trained. */
import { IN, HID, OUT, SIZE, KICK, freshWish, readWish, sense } from '../../site/v3/game/skater/slide_sense.js';
export { IN, HID, OUT, SIZE, KICK };
export function createWish() { let w = freshWish(); return { get w() { return w; }, reset() { w = freshWish(); }, read: (intent, speed) => readWish(w, intent, speed) }; }
/** weights -> (intent, wish, body state, board state) -> intent for the body. Without weights: the ones in the game. */
export const createPolicy = (p, thumb) => (intent, wish, r, b) => { wish.last ??= 1; return sense(intent, wish, r, b, p, thumb); };
/** Weights from before the lean up and down the hill (24 in, 7 out), with nothing yet for the new inputs and the new output. */
export function grown(p) {
  if (p.length === SIZE) return Float64Array.from(p);
  const o = new Float64Array(SIZE); let k = 0, at = 0;
  for (let j = 0; j < HID; j++, at += IN + 1) for (let i = 0; i <= 24; i++) o[at + i] = p[k++];
  for (let i = 0; i < 7 * (HID + 1); i++) o[at + i] = p[k++];
  return o;
}
