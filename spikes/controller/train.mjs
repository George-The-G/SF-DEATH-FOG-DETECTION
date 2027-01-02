/* Practice by evolution strategies, a simple form of reinforcement learning: try small random changes of the weights on the same
   slides, move towards those that rode better. The same rounds, start, seed, mix and code give the same weights, to the last digit, on any number of cores.
   Usage: node spikes/controller/train.mjs <out.json> <rounds> [from.json or -] [seed] [straight or corners]   (a round takes about two seconds on four cores; CORES=n to use n)
   PART=60 stops after that many rounds and leaves <out>.part.json; the same command again goes on from there, to the same result. Not after the code or the corners changed.
   Beside the weights it writes <out>.record.json: all it takes to train them again. score.mjs adds how they ride. docs/game/TRAINING.md */
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BASE, SIZE as ALL, IN, HID } from './policy.mjs';
import { practiceSlide, ride, rng } from './practice.mjs';
import { thumbPractice } from './thumbs.mjs';
import { BODY } from './body.mjs';
import { ensureCorners, cornersPrint } from './corners.mjs';
import { newRecord, fingerprint, codeOf } from './record.mjs';
import { availableParallelism } from 'node:os';

const SIZE = process.env.TENSE === '0' ? BASE : ALL; // TENSE=0: he can't tense or loosen himself, for comparing
const noise = (seed) => { const r = rng(seed), n = new Float64Array(SIZE); for (let i = 0; i < SIZE; i++) n[i] = Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); return n; };
const BOLD = 3, step = (i) => (i < BASE ? 1 : BOLD); // his tension matters less than where he puts his weight, so he tries bigger changes of it
if (!isMainThread) {
  parentPort.on('message', ({ p, sigma, seeds, slides, bal, mix }) => {
    const out = seeds.map((sd) => { const e = noise(sd), f = [1, -1].map((g) => { const w = p.map((x, i) => x + g * sigma * step(i) * e[i]); let c = 0; for (const q of slides) c += mix === 'thumb' && q % 2 ? thumbPractice(q, w).cost : ride(practiceSlide(q, mix), w, null, { bal }).cost; return c / slides.length; }); return [sd, f[0], f[1]]; });
    parentPort.postMessage(out);
  });
} else {
  const [out, howMany, from = '-', start = 1, mix = 'straight'] = process.argv.slice(2), ROUNDS = +howMany, CORES = +process.env.CORES || availableParallelism(), PAIRS = 40, SLIDES = 24, SIGMA = 0.05;
  if (!(ROUNDS > 0) || !['straight', 'corners', 'whole', 'thumb'].includes(mix)) throw new Error('train.mjs <out.json> <rounds> [from.json or -] [seed] [straight, corners, whole or thumb]');
  if (mix !== 'straight') await ensureCorners();
  let p = new Float64Array(SIZE);
  const learned = from !== '-'; if (learned) p.set(JSON.parse(readFileSync(from)).weights.slice(0, SIZE)); else { const n = noise(+start); for (let i = 0; i < (IN + 1) * HID; i++) p[i] = 0.25 * n[i]; }
  const pool = Array.from({ length: CORES }, () => new Worker(fileURLToPath(import.meta.url))), m = new Float64Array(SIZE), v = new Float64Array(SIZE), t0 = Date.now();
  const ask = (w, msg) => new Promise((ok) => { w.once('message', ok); w.postMessage(msg); });
  let g = 0, slidesRidden = 0;
  const code = codeOf(import.meta.url), corners = mix !== 'straight' ? cornersPrint('practice') : '-';
  const HALF = `${out}.part.json`, what = [ROUNDS, learned ? fingerprint(from) : '-', start, mix, SIZE, `code ${code}`, `corners ${corners}`, ...(BODY ? [BODY] : [])].join(), stop = Math.min(ROUNDS, existsSync(HALF) ? resume() : +process.env.PART || ROUNDS);
  function resume() { const a = JSON.parse(readFileSync(HALF)); if (a.what !== what) throw new Error(`${HALF} belongs to another training, or the code or the corners changed since. Delete it to start over.\n  then ${a.what}\n  now  ${what}`); p = Float64Array.from(a.p); m.set(a.m); v.set(a.v); g = a.g; return g + (+process.env.PART || ROUNDS); }
  while (g < stop) {
    g++; const bal = learned ? 3 : 0.3 + 2.7 * Math.max(0, g / ROUNDS - 0.25) / 0.75; const slides = Array.from({ length: SLIDES }, (_, i) => 1e6 * start + g * SLIDES + i), seeds = Array.from({ length: PAIRS }, (_, i) => 5e5 * start + g * 1000 + i + 7);
    // added up in the order of the seeds, not of the cores: sums of rounded numbers depend on it
    const res = (await Promise.all(pool.map((w, c) => ask(w, { p, sigma: SIGMA, slides, bal, mix, seeds: seeds.filter((_, i) => i % CORES === c) })))).flat().sort((a, b) => a[0] - b[0]); slidesRidden += PAIRS * 2 * SLIDES;
    const all = res.flatMap(([, a, b]) => [a, b]).sort((a, b) => a - b), rank = (c) => all.indexOf(c) / (all.length - 1) - 0.5, grad = new Float64Array(SIZE);
    for (const [sd, a, b] of res) { const e = noise(sd), k = rank(a) - rank(b); for (let i = 0; i < SIZE; i++) grad[i] += k * e[i]; }
    const lr = 0.03 * (1 - 0.7 * g / ROUNDS);
    for (let i = 0; i < SIZE; i++) { const gr = grad[i] / PAIRS / SIGMA * 0.1 + 0.0005 * p[i]; m[i] = 0.9 * m[i] + 0.1 * gr; v[i] = 0.99 * v[i] + 0.01 * gr * gr; p[i] -= lr * step(i) * (m[i] / (1 - 0.9 ** g)) / (Math.sqrt(v[i] / (1 - 0.99 ** g)) + 1e-8); }
    if (g % 40 === 0) console.log(g, ((Date.now() - t0) / 1000).toFixed(0) + 's', 'balance weight', bal.toFixed(1), 'mean cost', (all.reduce((a, b) => a + b, 0) / all.length).toFixed(3));
  }
  if (g < ROUNDS) { writeFileSync(HALF, JSON.stringify({ what, g, p: [...p], m: [...m], v: [...v] })); console.log('stopped at round', g); process.exit(0); }
  rmSync(HALF, { force: true });
  const done = Array.from(p, (x) => +x.toFixed(5));
  writeFileSync(out, JSON.stringify({ weights: done }));
  writeFileSync(out.replace(/\.json$/, '') + '.record.json', JSON.stringify(newRecord('body', { seed: +start,
    settings: { rounds: ROUNDS, from: learned ? fingerprint(from) : 'nothing', mix, ...(BODY ? { body: BODY } : null), tense: SIZE === ALL, code, pairs: PAIRS, slides: SLIDES, sigma: SIGMA, weights: fingerprint(out) },
    data: mix !== 'straight' ? [{ name: 'corners of our roads', hash: corners }] : [] }), null, 1) + '\n');
  // The same numbers as the game reads them. Copy the file over site/v3/game/skater/slide_weights.js to ride with them.
  const rows = []; for (let i = 0; i < SIZE; i += 20) rows.push(`  ${done.slice(i, i + 20).join(', ')},`);
  writeFileSync(`${out}.js`, `/* Written by spikes/controller/train.mjs, not by hand: the trained numbers of slide_sense.js. */\nexport const WEIGHTS = [\n${rows.join('\n')}\n];\n`);
  console.log('rides practised', slidesRidden, 'rounds', g);
  await Promise.all(pool.map((w) => w.terminate()));
}
