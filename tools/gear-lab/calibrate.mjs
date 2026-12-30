/* Three numbers nobody has measured for skate urethane on a road (SHEAR in friction.mjs: base, perLoss, spot) are set from what is known:
     1. the game's usual wheel should hold about what the live game gives it at the limit (a guess there too),
     2. and resist about as much while sliding at 10 m/s (the live value was tuned on recorded runs, so it counts double),
     3. an 82A wheel of lower rebound grips a good tenth more than 75A Snakes of the same shape (George: "notably grippy"; the amount is our reading).
   It finds the nearest and says how far off each is (2026-12-29: 1.09, 0.53 and 1.15 on the strips' own springs, which the numbers were set on; 1.10, 0.53 and 1.17 with the wheels solved in 3D, left as it is).
   Most of the grip comes from these numbers, and so does all of what rebound does to the limit. What follows from shape, hardness and heat alone is marked `predicted` in reference.mjs.
     node tools/gear-lab/calibrate.mjs            where the numbers in friction.mjs stand
     node tools/gear-lab/calibrate.mjs --search   try steps around them, a few minutes; write what it prints into friction.mjs
   A measurement at home, or recorded runs through tools/physics-bench, should replace 1 and 2. */
import { SHEAR } from './friction.mjs';
import { WHEELS, LIVE } from './reference.mjs';
import { summary } from './summary.mjs';

const KEYS = ['base', 'perLoss', 'spot'], WANT = [['limit of the usual wheel', LIVE.peak, 1], ['its slide', LIVE.slide, 2], ['82A lower rebound over 75A Snakes', 1.15, 1]];
function miss(x) { KEYS.forEach((k, i) => { SHEAR[k] = x[i]; }); const u = summary(WHEELS.usual, LIVE), a = summary(WHEELS.grippy82, LIVE), b = summary(WHEELS.snakes75, LIVE), got = [u.peak, u.slide, a.peak / b.peak]; return { got, cost: got.reduce((n, v, i) => n + WANT[i][2] * Math.log(v / WANT[i][1]) ** 2, 0) }; }
const say = (r) => r.got.map((v, i) => `${WANT[i][0]} ${v.toFixed(2)} (wanted ${WANT[i][1]})`).join(', ');
let x = KEYS.map((k) => SHEAR[k]), best = miss(x); console.log(say(best));
if (process.argv.includes('--search')) {
  for (let step = 1.3, round = 0; round < 3; round++, step = Math.sqrt(step)) for (let j = 0; j < 3; j++) for (const f of [step, 1 / step]) { const y = x.slice(); y[j] *= f; const r = miss(y); if (r.cost < best.cost) { best = r; x = y; console.log(`${KEYS[j]} -> ${y[j].toExponential(2)}: ${say(r)}`); } }
  console.log(`export const SHEAR = { base: ${x[0].toExponential(2)}, perLoss: ${x[1].toFixed(2)}, reach: 6e-9, spot: ${x[2].toExponential(2)} };`);
}
