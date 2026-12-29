/* How long the fast rider's single steps take: the longest is what would make a game stutter.
   Usage: node spikes/rider/pause.mjs <road>   Three rides of up to 150 s. */
import { SIM, roadOf } from './rides.mjs';
import { createRider } from './rider.mjs';
import { fast } from './fast.mjs';

process.argv.push('--fast');
const road = process.argv[2], course = roadOf(road);
function ride(seed, n) {
  const r = createRider(course, { seed, sim: SIM, ...fast() }), T = []; r.start(50, 6);
  for (let k = 0; k < n; k++) { const t = performance.now(), m = r.step(); T.push(performance.now() - t); if (Math.abs(m.lat) > 6 || m.s > course.lengthM - 12) break; }
  return T;
}
ride(99, 1200); // warm up
const T = [21, 22, 23].flatMap((s) => ride(s, 9000)).sort((a, b) => a - b), q = (p) => T[Math.floor((T.length - 1) * p)].toFixed(2);
console.log(`${road}: ${T.length} steps, ms: mean ${(T.reduce((a, b) => a + b) / T.length).toFixed(2)}, median ${q(0.5)}, 99 % ${q(0.99)}, 99.9 % ${q(0.999)}, longest ${q(1)}; over 16.7 ms: ${T.filter((t) => t > 16.7).length}`);
