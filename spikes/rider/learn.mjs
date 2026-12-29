/* Teaches the instinct (instinct.mjs). `copy`: from what watch.mjs wrote down. `ride`: by riding pieces of roads and keeping what rides better, scored
   like the thinking rider scores his plans. Usage:
   node spikes/rider/learn.mjs copy <weights.json> <watched.json...>
   node spikes/rider/learn.mjs ride <weights.json> <seconds> [road,road,...]
   node spikes/rider/learn.mjs game <weights.json>   puts them into the game (site/v3/game/partner/instinct_weights.js) */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { rng } from '../controller/practice.mjs';
import { H1, H2, IN, OUT, SIZE, STROKE, first, second } from './instinct.mjs';
import { score } from './rides.mjs';

const args = process.argv.slice(2), NAMES = Object.keys(STROKE);
if (isMainThread && args[0] === 'game') {
  const w = JSON.parse(readFileSync(args[1], 'utf8')), rows = []; for (let i = 0; i < w.length; i += 20) rows.push(`  ${w.slice(i, i + 20).join(', ')},`);
  writeFileSync(new URL('../../site/v3/game/partner/instinct_weights.js', import.meta.url), `/* What the computer rider's instinct has learned (instinct.js), from simulated rides only. Written by \`spikes/rider/learn.mjs game\`, not by hand. */\nexport const INSTINCT = [\n${rows.join('\n')}\n];\n`); process.exit(0);
}
if (!isMainThread) parentPort.on('message', ({ w, jobs }) => parentPort.postMessage(jobs.map((j) => score(w, j).cost)));
else if (args[0] === 'copy') copy(args[1], args.slice(2)); else await ride(args[1], +args[2], (args[3] || 'montevina-road,jamison-creek,mt-hamilton,hwy35-skyline-r4w,san-jose-r4w').split(','));

function copy(out, files) {
  const all = files.map((f) => JSON.parse(readFileSync(f, 'utf8'))), S = all.flatMap((a) => a.starts), H = all.flatMap((a) => a.holds), rand = rng(5), g = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(6.28318 * rand());
  const yes = S.filter((q) => q[1]), no = S.filter((q) => !q[1]), test = (i) => i % 10 === 0, w = Float64Array.from({ length: SIZE }, () => g() * 0.12), m = new Float64Array(SIZE), v = new Float64Array(SIZE), d = new Float64Array(SIZE), base = (IN + 1) * H1 + (H1 + 1) * OUT, sig = (x) => 1 / (1 + Math.exp(-x));
  const want = (p) => [1, p[0], p[1] > 0 ? 1 : 0, ...NAMES.map((n, i) => (p[2 + i] - STROKE[n][0]) / STROKE[n][1])];
  function back(f, e) { // e: how each answer should change
    let k = 0; const h = new Float64Array(H1); for (let j = 0; j < H1; j++) { let s = w[k++]; for (let i = 0; i < IN; i++) s += w[k++] * f[i]; h[j] = Math.tanh(s); }
    const dh = new Float64Array(H1); for (let j = 0; j < OUT; j++) { d[k++] += e[j]; for (let i = 0; i < H1; i++) { dh[i] += e[j] * w[k]; d[k++] += e[j] * h[i]; } }
    k = 0; for (let j = 0; j < H1; j++) { const q = dh[j] * (1 - h[j] * h[j]); d[k++] += q; for (let i = 0; i < IN; i++) d[k++] += q * f[i]; }
  }
  function back2(f, u, e) {
    let k = base; const h = new Float64Array(H2); for (let j = 0; j < H2; j++) { let s = w[k++]; for (let i = 0; i < IN; i++) s += w[k++] * f[i]; s += w[k++] * u; h[j] = Math.tanh(s); }
    const o = k; d[k++] += e; for (let j = 0; j < H2; j++) d[k++] += e * h[j];
    k = base; for (let j = 0; j < H2; j++) { const q = e * w[o + 1 + j] * (1 - h[j] * h[j]); d[k++] += q; for (let i = 0; i < IN; i++) d[k++] += q * f[i]; d[k++] += q * u; }
  }
  const from = (a) => { let i; do i = Math.floor(rand() * a.length); while (test(i)); return a[i]; }, B = 64, N = 14000, e = new Float64Array(OUT);
  for (let n = 1; n <= N; n++) {
    d.fill(0);
    for (let b = 0; b < B; b++) {
      const q = from(b % 3 ? no : yes), y = first(w, q[0]), t = q[1] ? want(q[1]) : null; e.fill(0); e[0] = sig(y[0]) - (t ? 1 : 0);
      if (t) { e[1] = sig(y[1]) - t[1]; e[2] = sig(y[2]) - t[2]; for (let j = 3; j < OUT; j++) if (!(t[1] && [8, 10, 11].includes(j))) e[j] = clamp1(y[j] - t[j]) * 0.5; }
      back(q[0], e); if (H.length) { const z = from(H); back2(z[0], z[1], clamp1(second(w, z[0], z[1]) - z[2]) * 3); }
    }
    const lr = 0.002 * (n < N * 0.6 ? 1 : 0.2); for (let i = 0; i < SIZE; i++) { const q = d[i] / B + 3e-5 * w[i]; m[i] = 0.9 * m[i] + 0.1 * q; v[i] = 0.999 * v[i] + 0.001 * q * q; w[i] -= lr * m[i] / (1 - 0.9 ** n) / (Math.sqrt(v[i] / (1 - 0.999 ** n)) + 1e-8); }
  }
  const T = (a) => a.filter((_, i) => test(i)), pc = (a, f) => `${Math.round(100 * a.filter(f).length / Math.max(1, a.length))} %`;
  console.log(`${yes.length} slides begun, ${no.length} looks without one, ${H.length} holds. On the tenth kept apart: starts where he did ${pc(T(yes), (q) => first(w, q[0])[0] > 0)}, starts where he didn't ${pc(T(no), (q) => first(w, q[0])[0] > 0)}, right side ${pc(T(yes), (q) => first(w, q[0])[2] > 0 === q[1][1] > 0)}, hold off by ${Math.sqrt(T(H).reduce((s, z) => s + (second(w, z[0], z[1]) - z[2]) ** 2, 0) / Math.max(1, T(H).length)).toFixed(2)} s`);
  writeFileSync(out, JSON.stringify([...w].map((x) => +x.toFixed(5))));
}
function clamp1(x) { return Math.max(-1.5, Math.min(1.5, x)); }

/* Evolution: try small changes in pairs, follow what rode better */
async function ride(file, secs, roads) {
  let w = Float64Array.from(JSON.parse(readFileSync(file, 'utf8'))); const state = `${file}.state`, old = existsSync(state) ? JSON.parse(readFileSync(state, 'utf8')) : { n: 0, m: new Array(SIZE).fill(0) }, m = Float64Array.from(old.m); let n = old.n; const rand = rng(1000 + n), g = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(6.28318 * rand());
  const W = Array.from({ length: 4 }, () => new Worker(new URL(import.meta.url), { workerData: 1 })), ask = (k, msg) => new Promise((ok) => { W[k].once('message', ok); W[k].postMessage(msg); });
  const PAIRS = 32, RIDES = 5, SIG = 0.03, LR = 0.02, t0 = Date.now(); let run = 0;
  const check = async () => { const jobs = Array.from({ length: 80 }, (_, i) => ({ road: roads[i % roads.length], seed: 900000 + i })), r = (await Promise.all(W.map((_, k) => ask(k, { w: [...w], jobs: jobs.filter((_, i) => i % 4 === k) })))).flat(); return r.reduce((a, b) => a + b, 0) / r.length; };
  console.log(`before: ${(await check()).toFixed(2)} (step ${n})`);
  while (Date.now() - t0 < secs * 1000) {
    const jobs = Array.from({ length: RIDES }, () => ({ road: roads[Math.floor(rand() * roads.length)], seed: Math.floor(rand() * 8e5) })), eps = Array.from({ length: PAIRS }, () => Float64Array.from({ length: SIZE }, g)), F = new Array(PAIRS * 2); let next = 0;
    await Promise.all(W.map(async (_, k) => { while (next < F.length) { const i = next++, e = eps[i >> 1], s = i % 2 ? -SIG : SIG; const r = await ask(k, { w: Array.from(w, (x, j) => x + s * e[j]), jobs }); F[i] = r.reduce((a, b) => a + b, 0) / r.length; } }));
    const rank = F.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]).reduce((o, [, i], r) => { o[i] = 0.5 - r / (F.length - 1); return o; }, []);
    const d = new Float64Array(SIZE); for (let p = 0; p < PAIRS; p++) { const a = rank[2 * p] - rank[2 * p + 1]; for (let j = 0; j < SIZE; j++) d[j] += a * eps[p][j]; }
    for (let j = 0; j < SIZE; j++) { m[j] = 0.9 * m[j] + 0.1 * d[j] / PAIRS / SIG; w[j] += LR * m[j] * 0.1; }
    n++; run++;
  }
  console.log(`after ${run} more steps: ${(await check()).toFixed(2)}`); writeFileSync(file, JSON.stringify([...w].map((x) => +x.toFixed(5)))); writeFileSync(state, JSON.stringify({ n, m: [...m].map((x) => +x.toFixed(6)) })); process.exit(0);
}
