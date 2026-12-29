/* Finds, for every braking slide in a rider's recording, the one-thumb stroke that recreates it best in sim2. Nothing is trained: each stroke is
   played through the game's own thumb (createThumb) and body swipes, starting from the recording 1.6 s before he brakes.
   It answers whether the player's controls can reach what a real rider does, and how exact the thumb has to be.
   Runs in `exam.json` beside the files are left out. Strokes come from private recordings: keep the output in data/calibration (git ignores it).
   Usage: node spikes/calibration/thumb_strokes.mjs <out.json> <runs.json...> [--mass kg] [--cda m2] [--iter n] [--seconds n]
   A run that hits --seconds is continued by the same command. */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRuns, slidesOf, mach1Gear } from '../../tools/calibration/riders.mjs';
import { createSim2 } from '../../site/v3/game/skater/sim2.js';
import { createThumb } from '../../site/v3/game/ui/thumb.js';
import { freshWish, readWish, sense } from '../../site/v3/game/skater/slide_sense.js';
import { WEIGHTS } from '../../site/v3/game/skater/slide_weights.js';
import { rng } from '../controller/practice.mjs';

const LEAD = 1.6, TAIL = 1.9, REACH = 100, DEG = 180 / Math.PI;
/* A stroke. Sideways in units of REACH pixels toward the slide, heights in pixels below where the thumb came down, times in seconds from his braking.
   Each row: name, lowest, highest, first guess, first spread. */
const STROKE = [
  ['set-up out', -0.9, 0.5, -0.2, 0.35], ['swipe at', -0.7, 0.25, -0.25, 0.2], ['swipe out', 0.35, 1.1, 0.8, 0.2], ['swipe ms', 60, 280, 120, 50], ['height', -70, 110, 0, 50],
  ['held s', 0.25, 1.9, 0.8, 0.35], ['end out', -0.9, 0.6, 0, 0.35], ['end height', -70, 110, 0, 50], ['creep per s', -0.4, 0.4, 0, 0.2],
];

/** The slides worth recreating: not in the exam, a trustworthy angle (the gyro closes within 12 degrees), and long enough. */
export function slidesToRide(files) {
  const out = [];
  for (const file of files) {
    const { course, runs } = loadRuns(file), ex = resolve(dirname(file), 'exam.json'), exam = existsSync(ex) ? JSON.parse(readFileSync(ex, 'utf8')).runs : [];
    for (const run of runs) {
      if (exam.includes(run.id)) continue;
      const S = run.samples;
      for (const z of slidesOf(S)) {
        const miss = Math.max(...S.slice(z.i0, z.i1).map((p) => Math.abs(p.slipMiss)));
        if (miss > 12 || S[z.i1].t - S[z.i0].t < 0.5 || S[z.i0].t < LEAD) continue;
        out.push({ course, run, t0: S[z.i0].t, s: S[z.i0].s, side: Math.sign(S[(z.i0 + z.i1) >> 1].slipDeg) || 1 });
      }
    }
  }
  return out;
}

const ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));

/** Peak angle, when the board passes 15 degrees going out, and when it is back under 10. */
function shape(rows, key) {
  const top = Math.max(...rows.map((r) => r[key])), at = rows.findIndex((r) => r[key] === top), out = rows.find((r) => r[key] > 15), back = rows.find((r, i) => i > at && r[key] < 10);
  return { top, out: out ? out.t : null, back: (back || rows[rows.length - 1]).t };
}

/** Ride slide `q` with stroke `u`; the cost puts end speed first, then the time he is back straight, then the peak angle. */
export function rideStroke(q, u, { mass = 91, cda = 0.34, grip = 1 } = {}) {
  const gear = mach1Gear(), hardware = structuredClone(gear.spec);
  hardware.wheels.urethane = { ...gear.grip, muPeak: gear.grip.muPeak * grip, muSlideBase: gear.grip.muSlideBase * grip };
  const sim = createSim2(q.course, { hardware, mass, tuckCdA: cda, standCdA: 0.98, gloveMaxFrac: 0.24, gloveMu: 0.18 }), S = q.run.samples, env = { windX: 0, windZ: 0, rhoAir: 1.15, airC: 18 };
  let j = S.findIndex((p) => p.t >= q.t0 - LEAD), lost = 0, fell = 0;
  sim.place(S[j].x, S[j].z, S[j].h, S[j].speed, 0.72);
  const thumb = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }), X = 196, Y = 640, wish = freshWish(), rows = [];
  thumb.size(393, 760, 560, 1); thumb.down(1, X, Y, 0);
  const [setUp, at, reach, ms, height, held, endOut, endHeight, creep] = u;
  for (let k = 1; k <= Math.round((LEAD + TAIL) * 60); k++) {
    const t = k / 60 - LEAD, now = (k * 1000) / 60, begin = ease((t + LEAD) / 0.3), swipe = ease((t - at) / (ms / 1000)), end = ease((t - at - held) / 0.15);
    let x = setUp * begin, y = height * begin;
    x += (reach - x) * swipe; if (t > at) x += creep * Math.min(1, t - at) * swipe;
    x += (endOut - x) * end; y += (endHeight - y) * end;
    thumb.feel(false, Math.abs(sim.s.slide) > 0.22); thumb.move(1, X + q.side * REACH * x, Y - y, now); thumb.read(now);
    const intent = thumb.intent(now, sim.s.speed);
    readWish(wish, intent, sim.s.speed);
    sim.stepIntent(sense(intent, wish, sim.bio.s, sim.s, WEIGHTS), env);
    const b = sim.bio.s;
    lost = sim.s.speed > 2.8 && Math.max(Math.abs(b.tipLat), Math.abs(b.tipLon)) > 1 ? lost + 1 : 0;
    if (lost > 12) fell = 1;
    while (j < S.length - 1 && S[j].t < q.t0 + t) j++;
    if (k % 3 === 0) rows.push({ t, sim: q.side * sim.s.slide * DEG, real: q.side * S[j].slipDeg, off: (sim.s.speed - S[j].speed) * 3.6, line: q.course.projectRoute(sim.s.x, sim.s.z).lat - S[j].lat });
  }
  const sim_ = shape(rows, 'sim'), real = shape(rows, 'real'), off = rows[rows.length - 1].off, rms = (f) => Math.sqrt(rows.reduce((a, r) => a + f(r) ** 2, 0) / rows.length);
  const angle = rms((r) => r.sim - r.real), line = rms((r) => r.line);
  const cost = (off / 2) ** 2 + ((sim_.back - real.back) / 0.15) ** 2 + ((sim_.top - real.top) / 8) ** 2 + 0.5 * (((sim_.out ?? 1.5) - (real.out ?? 0)) / 0.15) ** 2 + (angle / 15) ** 2 + 0.3 * line ** 2 + 30 * fell;
  return { cost, off, sim: sim_, real, angle, line, fell };
}

/** Three searches from different first guesses (as listed, tall and short, low and long); the best stroke of all. */
function search(q, rider, iter, seed) {
  const rand = rng(seed), gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand()), KEEP = 7;
  let best = null;
  for (const change of [{}, { 4: 60, 5: 0.5 }, { 4: -40, 2: 1, 5: 1.1 }]) {
    let mean = STROKE.map((r, i) => change[i] ?? r[3]), spread = STROKE.map((r) => r[4]);
    for (let it = 0; it < iter; it++) {
      const pool = Array.from({ length: 28 }, () => {
        const u = mean.map((m, i) => Math.max(STROKE[i][1], Math.min(STROKE[i][2], m + spread[i] * gauss())));
        return { u, cost: rideStroke(q, u, rider).cost };
      }).sort((a, b) => a.cost - b.cost);
      if (!best || pool[0].cost < best.cost) best = pool[0];
      const top = pool.slice(0, KEEP);
      mean = mean.map((_, i) => top.reduce((s, p) => s + p.u[i], 0) / KEEP);
      spread = spread.map((s, i) => Math.max(STROKE[i][4] * 0.06, 0.3 * s + 0.7 * Math.sqrt(top.reduce((a, p) => a + (p.u[i] - mean[i]) ** 2, 0) / KEEP)));
    }
  }
  return best.u;
}

// @sec: command line
/** How far off all the slides are when every stroke is changed the same way. */
function judge(slides, done, rider, change = () => {}, more = {}) {
  const r = done.map((d) => { const u = [...d.u]; change(u); return rideStroke(slides[d.k], u, { ...rider, ...more }); }), rms = (f) => Math.sqrt(r.reduce((a, x) => a + f(x) ** 2, 0) / r.length);
  return `end speed ${rms((x) => x.off).toFixed(1)} km/h, back straight ${rms((x) => x.sim.back - x.real.back).toFixed(2)} s, peak ${rms((x) => x.sim.top - x.real.top).toFixed(0)} deg, fell ${r.filter((x) => x.fell).length}, no slide ${r.filter((x) => x.sim.top < 25).length}`;
}

if (!isMainThread && workerData?.strokes) {
  const slides = slidesToRide(workerData.files);
  parentPort.on('message', (k) => { const u = search(slides[k], workerData.rider, workerData.iter, k + 1); parentPort.postMessage({ k, s: slides[k].s, u, ...rideStroke(slides[k], u, workerData.rider) }); });
} else if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), opt = {}, plain = [];
  for (let i = 0; i < args.length; i++) args[i].startsWith('--') ? (opt[args[i].slice(2)] = +args[++i]) : plain.push(args[i]);
  const [outFile, ...files] = plain, rider = { mass: opt.mass ?? 91, cda: opt.cda ?? 0.34 }, iter = opt.iter ?? 13, until = Date.now() + (opt.seconds ?? 150) * 1000;
  const slides = slidesToRide(files), done = existsSync(outFile) ? JSON.parse(readFileSync(outFile, 'utf8')).slides : [], todo = slides.map((_, k) => k).filter((k) => !done.some((d) => d.k === k));
  await Promise.all(Array.from({ length: Math.min(4, todo.length) }, () => new Promise((ok, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { strokes: true, files, rider, iter } });
    const next = () => { if (!todo.length || Date.now() > until) { w.terminate(); ok(); } else w.postMessage(todo.shift()); };
    w.on('message', (d) => { done.push(d); next(); }); w.on('error', fail); next();
  })));
  writeFileSync(outFile, JSON.stringify({ rider, stroke: STROKE.map((r) => r[0]), slides: done.sort((a, b) => a.k - b.k) }));
  console.log(`${done.length} of ${slides.length} slides`);
  for (const d of done) console.log(`${d.s.toFixed(0).padStart(5)} m  end speed ${d.off.toFixed(1)} km/h  peak ${d.real.top.toFixed(0)} sim ${d.sim.top.toFixed(0)}  back ${d.real.back.toFixed(1)} sim ${d.sim.back.toFixed(1)} s${d.fell ? '  FELL' : ''}`);
  if (done.length === slides.length) {
    const say = (name, change, more) => console.log(name.padEnd(20), judge(slides, done, rider, change, more));
    say('as found'); say('0.1 s later', (u) => { u[1] += 0.1; }); say('0.1 s earlier', (u) => { u[1] -= 0.1; });
    say('swipe 10 % shorter', (u) => { u[2] *= 0.9; }); say('swipe 10 % longer', (u) => { u[2] *= 1.1; }); say('swipe 40 ms slower', (u) => { u[3] += 40; });
    const wide = done.filter((d) => d.u[0] < -0.1), some = (name, change) => console.log(name.padEnd(20), judge(slides, wide, rider, change)); // the strokes that first go out the other way
    console.log(`${wide.length} strokes with a pre-carve of the thumb:`); some('as found', () => {}); some('without it', (u) => { u[0] = 0; }); some('same swipe length', (u) => { u[2] -= u[0]; u[0] = 0; });
    say('86 kg', () => {}, { mass: 86 }); say('104 kg', () => {}, { mass: 104 }); say('grip 7 % less', () => {}, { grip: 0.93 }); say('grip 7 % more', () => {}, { grip: 1.07 });
  }
}
