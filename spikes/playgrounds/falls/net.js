/* The small network: two hidden layers, tanh. A mind for ride() in falls.js. */
import { SAYS, SEES } from '../../../site/v3/game/skater/reflex.js';
export const SHAPE = [SEES, 48, 32, SAYS];
export function forward(w, shape, x, acts) { let k = 0, a = x; for (let l = 1; l < shape.length; l++) { const n = shape[l], m = shape[l - 1], o = acts[l]; for (let i = 0; i < n; i++) { let s = w[k++]; for (let j = 0; j < m; j++) s += w[k++] * a[j]; o[i] = Math.tanh(s); } a = o; } return a; }
export const sizeOf = (shape) => { let n = 0; for (let l = 1; l < shape.length; l++) n += shape[l] * (shape[l - 1] + 1); return n; };
export function mindOf({ shape = SHAPE, w }) { const acts = shape.map((n) => new Float64Array(n)); return (see, say) => { say.set(forward(w, shape, see, acts)); }; }
