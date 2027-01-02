/* What a fall does to him. Every knock is judged by where it lands and how hard (N, as the road pushes back in one tick), and it all adds up over the fall.
   0 is unhurt, 100 knocks him out: then he goes limp. It may go on past 100: how bad it was. */
import { SPOT, SPOTS } from './tumble.js';

export const OUT = 100;
/** By part: up to how many N it is nothing, and the one knock that would be enough on its own. Head: 4500 N is about 90 times gravity on a head in its helmet, where people pass out; the rest set beside it by what breaks there and what padding he wears. */
export const TAKES = { head: [700, 4500], chest: [1800, 9000], back: [2000, 10000], shoulder: [1800, 10000], seat: [3000, 16000], elbow: [900, 8000], glove: [2800, 15000], pad: [4500, 22000], ankle: [2000, 13000], shoe: [7000, 32000] };
const RASH = 1 / 500, BARE = new Set(['head', 'chest', 'back', 'shoulder', 'seat', 'elbow', 'ankle']); // for each watt of cloth and skin on the road, a second
const FREE = SPOT.map((s) => TAKES[s.name][0]), MOST = SPOT.map((s) => TAKES[s.name][1]), SKIN = SPOT.map((s) => (BARE.has(s.name) ? RASH : 0));

/** Damage of this tick. by (SPOTS), if given, collects it by part. */
export function harm(body, dt = 1 / 60, by = null) {
  let all = 0; for (let s = 0; s < SPOTS; s++) {
    let d = 0; const f = body.hit[s] - FREE[s]; if (f > 0) { const x = f / (MOST[s] - FREE[s]); d = OUT * x * Math.sqrt(x); }
    if (SKIN[s] && body.rub[s] > 20) { const p = SPOT[s].part * 3; d += body.rub[s] * Math.sqrt(body.V[p] * body.V[p] + body.V[p + 2] * body.V[p + 2]) * SKIN[s] * dt; }
    all += d; if (by) by[s] += d;
  } return all;
}
