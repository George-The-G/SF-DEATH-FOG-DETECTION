/* How a training rides: every measure that decides which one is kept, in one command. Everybody rides the same made-up slides, none of them ever practised on.
     node spikes/controller/score.mjs <weights.json ...>                      each one, and their average
     node spikes/controller/score.mjs <new ...> --against <old ...>           pair by pair (same seeds, same order): what got better in every pair
     --rides 6000   slides of each kind       --exam   also the two roads kept back (corners.mjs). Once, for the version already picked
   The numbers go into <weights>.record.json, with the code, the corners and --rides they come from (`scored`). Not in here: recorded slides (ryan.mjs, tools/physics-bench/) and the tests in tests_js/game. */
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { ride, makeSlide, makeCornerSlide } from './practice.mjs';
import { ensureCorners, cornersPrint } from './corners.mjs';
import { thumbRide, carve, wear, CARVES } from './thumbs.mjs';
import { recordOf, codeOf, rangeOf, versus, PAIRS } from './record.mjs';

const FROM = 5e8; // no training gets to these slides
/** One ride: [[measure, 0 or 1], ...] */
const RIDE = {
  straight: (i, w) => slide('straight', makeSlide(FROM + i), w), corner: (i, w) => slide('corner', makeCornerSlide(FROM + i, i % 2 ? 'made' : 'practice'), w), exam: (i, w) => slide('kept back road', makeCornerSlide(FROM + i, 'exam'), w),
  linked: (i) => { const r = thumbRide(i, 'linked'); return [['game, linked: would have fallen', r.fell], ['game, linked: past 95 degrees', r.past], ['game, linked: slides that come', r.came]]; },
  low: (i) => { const r = thumbRide(i, 'low'); return r.split ? [] : [['game, low slide: would have fallen', r.fell], ['game, low slide: past 95 degrees', r.past]]; },
  carve: (i) => { const r = carve(i); return [['game, plain carves: past his balance', r.lost], ['game, plain carves: the board lets go', r.slid]]; },
};
function slide(where, q, w) { const r = ride(q, w), k = `${where}, ${q.linked.length ? 'linked' : 'one slide'}: `; return [[k + 'would have fallen', r.fell], [k + 'past 95 degrees', r.over], [k + 'spirals after a knock', r.late > 0.5]]; }

if (!isMainThread) {
  const worn = new Map(); let on = null;
  parentPort.on('message', ({ file, kind, from, to }) => {
    if (!worn.has(file)) worn.set(file, JSON.parse(readFileSync(file, 'utf8')).weights); const w = worn.get(file); if (on !== file) { wear(w); on = file; }
    const sum = {}; for (let i = from; i < to; i++) for (const [k, x] of RIDE[kind](i, w)) { const s = (sum[k] ??= [0, 0]); s[0] += +x; s[1]++; }
    parentPort.postMessage(sum);
  });
} else {
  const args = process.argv.slice(2), take = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; }, rides = +(take('--rides') || 6000), exam = args.includes('--exam'), files = args.filter((a) => a !== '--exam'), cut = files.indexOf('--against');
  const news = cut < 0 ? files : files.slice(0, cut), olds = cut < 0 ? [] : files.slice(cut + 1); if (!news.length || (cut >= 0 && news.length !== olds.length)) throw new Error('score.mjs <weights.json ...> [--against <as many>] [--rides n] [--exam]');
  await ensureCorners();
  const all = [...news, ...olds], jobs = [], total = all.map(() => ({})), many = { straight: rides, corner: rides, linked: Math.round(rides * 0.6), low: Math.round(rides * 0.6), carve: CARVES, ...(exam ? { exam: rides } : null) };
  all.forEach((file, f) => { for (const [kind, n] of Object.entries(many)) for (let i = 0; i < n; i += 50) jobs.push({ f, file, kind, from: i, to: Math.min(n, i + 50) }); });
  let next = 0; await Promise.all(Array.from({ length: +process.env.CORES || availableParallelism() }, async () => {
    const w = new Worker(fileURLToPath(import.meta.url));
    while (next < jobs.length) { const job = jobs[next++], got = await new Promise((ok, no) => { w.once('message', ok); w.once('error', no); w.postMessage(job); w.removeListener('error', no); }); for (const [k, [a, n]] of Object.entries(got)) { const s = (total[job.f][k] ??= [0, 0]); s[0] += a; s[1] += n; } }
    await w.terminate();
  }));
  const names = Object.keys(total[0]).sort(), more = (k) => /slides that come/.test(k), value = (f, k) => 100 * total[f][k][0] / total[f][k][1], mean = (a) => a.reduce((p, q) => p + q, 0) / a.length, code = codeOf(import.meta.url);
  all.forEach((file, f) => { // spread: by luck of the draw of these rides alone; between trainings it is larger
    const { file: to, record } = recordOf(file); record.scores = record.scores.filter((s) => !names.includes(s.name)).concat(names.map((k) => { const [a, n] = total[f][k], q = a / n; return { name: k, value: +(100 * q).toFixed(3), spread: rangeOf(a, n), n, unit: '%', better: more(k) ? 'higher' : 'lower', set: k.startsWith('kept back') ? 'exam' : 'check' }; })); record.scored = { ...record.scored, check: { code, corners: cornersPrint('practice'), rides }, ...(exam ? { exam: { code, corners: cornersPrint('exam'), rides } } : null) }; writeFileSync(to, JSON.stringify(record, null, 1) + '\n');
  });
  const N = news.map((_, i) => i), O = olds.map((_, i) => news.length + i);
  for (const k of names) {
    const a = N.map((f) => value(f, k)), line = [k.padEnd(48), `${mean(a).toFixed(2)} %`.padStart(8), a.length > 1 ? `(${Math.min(...a).toFixed(2)} to ${Math.max(...a).toFixed(2)})` : ''];
    if (O.length) { const b = O.map((f) => value(f, k)), { wins, say } = versus(a, b, more(k)); line.push(`old ${mean(b).toFixed(2)} % (${Math.min(...b).toFixed(2)} to ${Math.max(...b).toFixed(2)})`, `better in ${wins} of ${a.length}`, say); }
    console.log(line.join('  '));
  }
  if (O.length && N.length < PAIRS) console.log(`Too few pairs to call anything better or worse: ${N.length}, it takes ${PAIRS}.`);
}
