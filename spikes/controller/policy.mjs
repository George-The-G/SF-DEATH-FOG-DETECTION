/* The practice side of site/v3/game/skater/slide_sense.js: the same controller, with weights that are still being trained. */
import { IN, HID, OUT, BASE, SIZE, KICK, freshWish, readWish, sense } from '../../site/v3/game/skater/slide_sense.js';
export { IN, HID, OUT, BASE, SIZE, KICK };
export function createWish() { let w = freshWish(); return { get w() { return w; }, reset() { w = freshWish(); }, read: (intent, speed) => readWish(w, intent, speed) }; }
/** weights -> (intent, wish, body state, board state) -> intent for the body. Without weights: the ones in the game. */
export const createPolicy = (p) => (intent, wish, r, b) => { wish.last ??= 1; return sense(intent, wish, r, b, p); };
