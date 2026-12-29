/* The fast rider's instinct: two small networks that say, from what he sees (`view` in rider.mjs), when to start a slide, with which stroke, and how much
   longer to hold it. Learned by watching the thinking rider, then by riding (learn.mjs). A few multiplications per look, so it can ride live. */
import { readFileSync } from 'node:fs';

export const IN = 36, H1 = 24, OUT = 13, H2 = 12, SIZE = (IN + 1) * H1 + (H1 + 1) * OUT + (IN + 2) * H2 + H2 + 1;
/** The stroke's numbers: middle and spread, so that the network's answers stay near 0. */
export const STROKE = { lead: [1.4, 0.4], reach: [0.92, 0.1], ms: [96, 25], height: [36, 45], held: [0.9, 0.3], swing: [0.6, 0.4], setUp: [0.7, 0.2], swingFor: [0.5, 0.2], carveFor: [0.95, 0.25], creep: [-0.1, 0.2] };
const LIMIT = { lead: [0.12, 2.6], reach: [0.55, 1.1], ms: [60, 190], height: [-70, 100], held: [0.25, 1.9], swing: [-1, 1], setUp: [0.2, 1.1], swingFor: [0.25, 1], carveFor: [0.4, 1.3], creep: [-0.4, 0.3] }, NAMES = Object.keys(STROKE);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), h = new Float64Array(H1), g = new Float64Array(H2), y = new Float64Array(OUT);
/** Raw answers: y[0] start now, y[1] without a set-up, y[2] to the corner's side, then the stroke. */
export function first(w, f) {
  let k = 0;
  for (let j = 0; j < H1; j++) { let s = w[k++]; for (let i = 0; i < IN; i++) s += w[k++] * f[i]; h[j] = Math.tanh(s); }
  for (let j = 0; j < OUT; j++) { let s = w[k++]; for (let i = 0; i < H1; i++) s += w[k++] * h[i]; y[j] = s; }
  return y;
}
/** Seconds more to hold the slide, `u` seconds after the kick. */
export function second(w, f, u) {
  let k = (IN + 1) * H1 + (H1 + 1) * OUT, o;
  for (let j = 0; j < H2; j++) { let s = w[k++]; for (let i = 0; i < IN; i++) s += w[k++] * f[i]; s += w[k++] * u; g[j] = Math.tanh(s); }
  o = w[k++]; for (let j = 0; j < H2; j++) o += w[k++] * g[j]; return o;
}
export function createInstinct(w) {
  return {
    start(f, from = 0) { // from: how sure he has to be
      const o = first(w, f); if (o[0] < from) return null;
      const p = { side: o[2] >= 0 ? 1 : -1 }; NAMES.forEach((n, i) => { p[n] = clamp(STROKE[n][0] + STROKE[n][1] * o[3 + i], ...LIMIT[n]); });
      if (o[1] > 0) { p.quick = true; p.lead = Math.min(p.lead, 0.7); p.swing = -p.setUp; } else p.lead = Math.max(p.lead, p.carveFor + p.swingFor);
      return p;
    },
    hold: (f, u) => clamp(second(w, f, u), 0, 1.5),
  };
}
/** For the tools: the fast rider's settings if the command line has --fast, else none. */
export const fast = () => (process.argv.includes('--fast') ? { instinct: createInstinct(JSON.parse(readFileSync(new URL('./instinct.json', import.meta.url), 'utf8'))), checks: 6 } : {});
