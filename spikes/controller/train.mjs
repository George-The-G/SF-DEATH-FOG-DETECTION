/* Practice by evolution strategies, a simple form of reinforcement learning: try small random changes of the weights on the same
   slides, move towards those that rode better. Usage: node spikes/controller/train.mjs <out.json> <seconds> [from.json or -] [start number] [angle|body]
   angle: the thumb asks for an angle. body: the thumb sets his body and kick (slide_sense.js). */
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SIZE, IN, HID, grown } from './policy.mjs';
import { makeSlide, ride, judge, rng } from './practice.mjs';

const noise = (seed) => { const r = rng(seed), n = new Float64Array(SIZE); for (let i = 0; i < SIZE; i++) n[i] = Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); return n; };
if (!isMainThread) {
  parentPort.on('message', ({ p, sigma, seeds, slides, bal, thumb }) => {
    const out = seeds.map((sd) => { const e = noise(sd), f = [1, -1].map((g) => { const w = p.map((x, i) => x + g * sigma * e[i]); let c = 0; for (const q of slides) c += ride(makeSlide(q), w, null, { bal, thumb }).cost; return c / slides.length; }); return [sd, f[0], f[1]]; });
    parentPort.postMessage(out);
  });
} else {
  const [out, secs, from, start = 1, thumb = 'angle'] = process.argv.slice(2), CORES = 4, PAIRS = 40, SLIDES = 24, SIGMA = 0.05;
  let p = new Float64Array(SIZE);
  if (from && from !== '-') p = grown(JSON.parse(readFileSync(from)).weights); else { const n = noise(+start); for (let i = 0; i < (IN + 1) * HID; i++) p[i] = 0.25 * n[i]; }
  const pool = Array.from({ length: CORES }, () => new Worker(fileURLToPath(import.meta.url))), m = new Float64Array(SIZE), v = new Float64Array(SIZE), t0 = Date.now();
  const ask = (w, msg) => new Promise((ok) => { w.once('message', ok); w.postMessage(msg); });
  let g = 0, slidesRidden = 0;
  while (Date.now() - t0 < secs * 1000) {
    g++; const bal = from && from !== '-' ? 3 : 0.3 + 2.7 * Math.max(0, (Date.now() - t0) / (secs * 1000) - 0.25) / 0.75; const slides = Array.from({ length: SLIDES }, (_, i) => (from ? 1e6 * start : 0) + g * SLIDES + i), seeds = Array.from({ length: PAIRS }, (_, i) => (from ? 5e5 * start : 0) + g * 1000 + i + 7);
    const res = (await Promise.all(pool.map((w, c) => ask(w, { p, sigma: SIGMA, slides, bal, thumb, seeds: seeds.filter((_, i) => i % CORES === c) })))).flat(); slidesRidden += PAIRS * 2 * SLIDES;
    const all = res.flatMap(([, a, b]) => [a, b]).sort((a, b) => a - b), rank = (c) => all.indexOf(c) / (all.length - 1) - 0.5, grad = new Float64Array(SIZE);
    for (const [sd, a, b] of res) { const e = noise(sd), k = rank(a) - rank(b); for (let i = 0; i < SIZE; i++) grad[i] += k * e[i]; }
    const lr = 0.03 * (1 - 0.7 * (Date.now() - t0) / (secs * 1000));
    for (let i = 0; i < SIZE; i++) { const gr = grad[i] / PAIRS / SIGMA * 0.1 + 0.0005 * p[i]; m[i] = 0.9 * m[i] + 0.1 * gr; v[i] = 0.99 * v[i] + 0.01 * gr * gr; p[i] -= lr * (m[i] / (1 - 0.9 ** g)) / (Math.sqrt(v[i] / (1 - 0.99 ** g)) + 1e-8); }
    if (g % 40 === 0) console.log(g, ((Date.now() - t0) / 1000).toFixed(0) + 's', 'balance weight', bal.toFixed(1), 'mean cost', (all.reduce((a, b) => a + b, 0) / all.length).toFixed(3));
  }
  const done = Array.from(p, (x) => +x.toFixed(5));
  writeFileSync(out, JSON.stringify({ weights: done }));
  // The same numbers as the game reads them. Copy the file over site/v3/game/skater/slide_weights.js to ride with them.
  const rows = []; for (let i = 0; i < SIZE; i += 20) rows.push(`  ${done.slice(i, i + 20).join(', ')},`);
  writeFileSync(`${out}.js`, `/* Written by spikes/controller/train.mjs, not by hand: the trained numbers of slide_sense.js. */\nexport const WEIGHTS = [\n${rows.join('\n')}\n];\n`);
  console.log('rides practised', slidesRidden, 'rounds', g);
  for (const [name, only] of [['one slide', (q) => !q.linked.length], ['linked', (q) => q.linked.length > 0], ['cruiser, one slide', (q) => q.board === 4 && !q.linked.length]]) console.log('learned,', name, judge(p, 5e6, 300, only, { thumb })); pool.forEach((w) => w.terminate());
}
