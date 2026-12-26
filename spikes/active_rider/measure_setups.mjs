/* node spikes/active_rider/measure_setups.mjs: which numbers of a real board would a rider feel? Not part of any page.
   1 geometry, 2 a rider with slow reflexes balancing on it (wobble), 3 the twist the wheels give a sliding board, 4 the load on each wheel.
   The rider is a point mass on a massless leg over the board, the usual model for this (https://pmc.ncbi.nlm.nih.gov/articles/PMC5014061); the wheels push as in slide.js. */
import { SETUPS, geometry } from '../../site/v3/game/skater/setups.js';
import { createSlider } from '../../site/v3/game/skater/slide.js';
import { createCourse } from './course.js';
const G = 9.81, MPH = 2.237, RAD = Math.PI / 180, K = SETUPS.kick, R = SETUPS.race, pad = (s, n = 12) => String(s).padEnd(n);
const ONE = { 'kick 42/42': { ...K, front: 42, rear: 42 }, 'kick 44/44': K, 'kick 46/46': { ...K, front: 46, rear: 46 }, 'race 55/30': { ...R, rear: 30 }, 'race 55/20': R, 'race 55/17': { ...R, rear: 17 },
  'race ridden switch': { ...R, front: 20, rear: 55 }, 'kick, 22 in base': { ...K, base: 22 * 0.0254 }, 'kick, 27 in base': { ...K, base: 27 * 0.0254 }, 'kick, race angles': { ...K, front: 55, rear: 20 }, 'race, kick angles': { ...R, front: 44, rear: 44 } };

console.log('1. deck lean in degrees for a tight turn, and to reach the grip of the wheels (1.1 g)');
for (const n in ONE) { const g = geometry(ONE[n]), lean = (rad) => Math.asin(Math.min(1, 1 / rad / g.turn)) / RAD; console.log(' ', pad(n, 20), `3 m radius ${lean(3).toFixed(1)}`, ...[10, 20, 30, 40].map((m) => `| ${m} mph ${lean((m / MPH) ** 2 / (1.1 * G)).toFixed(2)}`), `| front does ${(g.share * 100).toFixed(0)}%`); }

/* 2. lateral speed and yaw of the board, lean of the rider, small angles. The rider answers what he saw `late` s ago by leaning the deck; feet are never still (jitter).
   For each speed the best of many riders (gains) is taken, so that a board is not blamed for a rider tuned to another. */
function wobble(b, v, { late = 0.15, I = 0.9, m = 75, h = 0.95, secs = 14, stiff = 1, ahead = 0.5, back = 1 } = {}) {
  const g = geometry(back === 1 ? b : { ...b, rear: Math.atan(Math.tan(b.rear * RAD) * back) / RAD }), C = 8 * G, dt = 1 / 480, wait = Math.round(late / dt), N = Math.round(secs / dt); let best = { rms: 99 };
  for (const kp of [1.2, 1.6, 2, 2.6, 3.4, 4.4]) for (const kd of [0.15, 0.3, 0.45, 0.65, 0.9, 1.3]) {
    const gain = (G / (v * v)) / g.turn, buf = new Float64Array(wait + 1), rate = new Float64Array(wait + 1); let vy = 0, r = 0, p = 0, w = 0, deck = 0, seed = 5, noise = 0, sum = 0, n = 0;
    for (let i = 0; i < N; i++) {
      const at = i % (wait + 1), ask = gain * (kp * buf[at] + kd * rate[at]); buf[at] = p; rate[at] = w; // read what was put there `wait` ticks ago
      if (i % 24 === 0) { seed = (seed * 16807) % 2147483647; noise = (seed / 2147483647 - 0.5) * 2 * (0.05 / stiff) * RAD; } deck += (ask + noise - deck) * dt * 25;
      const lf = b.base * (1 - ahead), lr = b.base * ahead, af = deck * g.f - (vy + r * lf) / v, ar = -deck * g.r - (vy - r * lr) / v, cap = (x) => Math.max(-1.1 * G, Math.min(1.1 * G, x * C)), Ff = cap(af) * ahead, Fr = cap(ar) * (1 - ahead), a = Ff + Fr;
      vy += (a - v * r) * dt; r += ((Ff * lf - Fr * lr) * m / I) * dt; w += ((G * p - a) / h) * dt; p += w * dt; if (Math.abs(p) > 0.5) { sum = Infinity; break; } if (i > N / 3) { sum += p * p; n++; }
    }
    const rms = Math.sqrt(sum / n) / RAD; if (rms < best.rms) best = { rms, kp, kd };
  }
  return best.rms;
}
console.log('\n2. fastest speed (mph) at which the best rider for that board still sways less than 3 degrees, feet off by up to 0.05 degrees. Read it as a ranking: real feet and bushings differ');
const WOB = ['kick 42/42', 'kick 44/44', 'kick 46/46', 'race 55/30', 'race 55/20', 'race 55/17', 'kick, race angles', 'race, kick angles', 'race ridden switch', 'kick, 22 in base', 'kick, 27 in base'];
const fastest = (b, o) => { let top = 0; for (let m = 10; m <= 60; m += 1) { if (wobble(b, m / MPH, o) < 3) top = m; else break; } return top; };
console.log('  ', pad('', 20), 'reflexes 100, 130, 160 ms | 130 ms with the feet moving the deck half as much (stiffer bushings, calmer feet)'); for (const n of WOB) console.log('  ', pad(n, 20), [100, 130, 160].map((l) => String(fastest(ONE[n], { late: l / 1000 })).padStart(5)).join('  '), '  |', fastest(ONE[n], { late: 0.13, stiff: 2 }));
/* the same board answering a sudden lean of the deck: how long until it pulls the rider half as hard as it will */
function answer(b, v, I = 0.9) { const g = geometry(b), C = 8 * G, dt = 1 / 5000, L = b.base / 2, end = v * v * g.turn, m = 75; let vy = 0, w = 0, t = 0; for (; t < 2; t += dt) { const Ff = C * (g.f - (vy + w * L) / v) / 2, Fr = C * (-g.r - (vy - w * L) / v) / 2; if (Ff + Fr > end / 2 && t > dt * 2) break; vy += (Ff + Fr - v * w) * dt; w += ((Ff - Fr) * m * L / I) * dt; } return t * 1000; }
console.log('\n   ms from a sudden lean of the deck to half of its pull, 15 / 30 / 45 mph'); for (const n of WOB) console.log('  ', pad(n, 20), [15, 30, 45].map((q) => answer(ONE[n], q / MPH).toFixed(0)).join(' / '));

console.log('\n   the same with the weight moved and the feet leaning their own trucks (a deck that twists), 130 ms');
for (const n of ['kick 44/44', 'race 55/20']) console.log('  ', pad(n, 20), [0.4, 0.5, 0.6, 0.7].map((a) => `${a * 100}% on the front foot: ${fastest(ONE[n], { late: 0.13, ahead: a })}`).join('  '), ' | back foot leans half as far as the front:', fastest(ONE[n], { late: 0.13, back: 0.5 }), ' both:', fastest(ONE[n], { late: 0.13, back: 0.5, ahead: 0.65 }));
console.log('   push needed to break the back wheels loose, against 27.6 in and 45% on the back foot:', [['kick', K.base], ['race', R.base]].map(([n, b]) => `${n} ${[0.55, 0.45, 0.35].map((k) => `${Math.round(k * 100)}% back: ${((k * (1 - k) * b) / (0.45 * 0.55 * 0.7) * 100).toFixed(0)}%`).join(', ')}`).join(' | '));

/* 3. sliding: the axles are turned by the lean of the deck, so front and rear push in slightly different directions, and that twists the board */
const tyre = createSlider(createCourse({ bumps: [] })).tyre;
export function twist(b, slide, deck, v) { // rad/s2 on a 75 kg rider and board; + turns it further across. slide, deck in degrees; deck + leans into the slide, away from the way of travel
  const g = geometry(b), a = slide * RAD, sf = Math.atan(Math.sin(deck * RAD) * g.f), sr = -Math.atan(Math.sin(deck * RAD) * g.r), F = (s) => tyre(a + s, v) * Math.cos(s); return (75 * G * (b.base / 2) * (F(sf) - F(sr)) * 0.5) / 0.9;
}
console.log('\n3. twist on a sliding board (rad/s2, + further across), 30 mph, deck leant 0 / 5 / 10 degrees back off the street');
for (const n of ['kick 44/44', 'race 55/20', 'kick, race angles']) console.log('  ', pad(n, 20), [15, 25, 40, 60, 80].map((d) => `${d}°: ${[0, 5, 10].map((k) => twist(ONE[n], d, k, 13.4).toFixed(1)).join(' / ')}`).join('   '));

/* 4. the wheel on the far side carries more in a slide: the deck stands above the road, and the hanger is all that holds it. Rubber grips less per kilo the harder it is pressed (load^-0.1, an assumption) */
console.log('\n4. share of a truck\'s weight on its loaded wheel in a full slide (0.7 g), and grip against a 180 mm hanger');
{ const of = (w, d) => { const x = Math.min(1, 0.5 + (0.7 * (d / 2 + 0.02)) / (w + 0.05)); return [x, x ** 0.9 + (1 - x) ** 0.9]; }, ref = of(0.18, 0.072)[1]; for (const w of [0.11, 0.125, 0.14, 0.15, 0.165, 0.18]) console.log(`   ${w * 1000} mm: ${(of(w, 0.072)[0] * 100).toFixed(0)}% , grip ${((of(w, 0.072)[1] / ref - 1) * 100).toFixed(1)}%`); console.log('   wheel 65 / 72 / 80 mm on 125 mm:', [0.065, 0.072, 0.08].map((d) => `${(of(0.125, d)[0] * 100).toFixed(0)}%`).join(' ')); }
