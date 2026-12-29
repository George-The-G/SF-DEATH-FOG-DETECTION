/* The same slides with the game's rider on the board, steered by one thumb. For each slide it looks for the stroke that turns the board as he did and
   keeps his line. His speed is not part of that search. So the speed that comes out, whether the rider keeps his balance, and how near the
   board can be brought to the real movement at all are the simulation's own answers. Slower than the rig: a sample of slides, spread over the runs. */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadPhysics } from './physics.mjs';
import { loadRider } from './library.mjs';
import { pieces, airAt, warmth, rms } from './events.mjs';
import { dice } from './synth.mjs';

const LEAD = 1.6, TAIL = 0.6, REACH = 100, DEG = 180 / Math.PI, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));
/* A stroke: name, lowest, highest, first guess, first spread. Sideways in units of REACH pixels toward the slide, heights in pixels, times in s from his braking. */
const STROKE = [['set-up out', -0.9, 0.5, -0.2, 0.35], ['swipe at', -0.7, 0.25, -0.25, 0.2], ['swipe out', 0.35, 1.1, 0.8, 0.2], ['swipe ms', 60, 280, 110, 45], ['height', -70, 110, 0, 50], ['held s', 0.25, 2.4, 0.8, 0.35], ['end out', -0.9, 0.6, 0, 0.35], ['creep per s', -0.4, 0.4, 0, 0.2]];

/** One slide with stroke `u`. `cost` knows the angle, the timing and the line, never the speed. */
export function stroke(P, run, piece, spec, u, { mass, cda, weights, warmer = 0 }) {
  const S = run.samples, z0 = piece.t0 + 0.2, end = piece.t1 - 0.4 + TAIL, sim = P.sim2.createSim2(run.course, { hardware: spec, mass, tuckCdA: clamp(cda, 0.14, 0.38), standCdA: 0.98 }), airC = warmth(run, { warmer }), env = { rhoAir: airAt(run.alt, airC), airC };
  let j = S.findIndex((p) => p.t >= z0 - LEAD); const a = S[j]; sim.place(a.x, a.z, a.h, a.speed, 0.72);
  const thumb = Object.assign(P.thumb.createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }), X = 196, Y = 640, wish = P.sense.freshWish(), rows = [], [setUp, at, reach, ms, height, held, endOut, creep] = u;
  thumb.size(393, 760, 560, 1); thumb.down(1, X, Y, 0); let lost = 0, fell = 0;
  for (let k = 1; k <= Math.round((end - z0 + LEAD) * 60); k++) {
    const t = k / 60 - LEAD, now = (k * 1000) / 60, swipe = ease((t - at) / (ms / 1000)), back = ease((t - at - held) / 0.15); let x = setUp * ease((t + LEAD) / 0.3), y = height * ease((t + LEAD) / 0.3);
    x += (reach - x) * swipe; if (t > at) x += creep * Math.min(1, t - at) * swipe; x += (endOut - x) * back; y += (0 - y) * back;
    thumb.feel(false, Math.abs(sim.s.slide) > 0.22); thumb.move(1, X + piece.way * REACH * x, Y - y, now); thumb.read(now);
    const intent = thumb.intent(now, sim.s.speed); P.sense.readWish(wish, intent, sim.s.speed); sim.stepIntent(P.sense.sense(intent, wish, sim.bio.s, sim.s, weights), env);
    const b = sim.bio.s; lost = sim.s.speed > 2.8 && Math.max(Math.abs(b.tipLat || 0), Math.abs(b.tipLon || 0)) > 1 ? lost + 1 : 0; if (lost > 12) fell = 1;
    while (j < S.length - 1 && S[j].t < z0 + t) j++;
    if (k % 3 === 0) rows.push({ t, sim: piece.way * sim.s.slide * DEG, real: piece.way * S[j].slipDeg, v: sim.s.speed, vReal: S[j].speed, line: run.course.projectRoute(sim.s.x, sim.s.z).lat - S[j].lat });
  }
  const angle = rms(rows.map((r) => r.sim - r.real)), side = rms(rows.map((r) => r.line)), on = rows.filter((r) => r.t >= -0.2), first = on[0], last = on[on.length - 1];
  return { cost: (angle / 8) ** 2 + 0.5 * side ** 2 + 30 * fell, angle, line: side, fell, off: ((last.v - first.v) - (last.vReal - first.vReal)) * 3.6, real: (last.vReal - first.vReal) * 3.6, dur: last.t - first.t, top: Math.max(...rows.map((r) => r.sim)), topReal: Math.max(...rows.map((r) => r.real)) };
}

/** The best stroke for one slide: two first guesses, narrowed down round by round. The same seed gives the same answer. */
function search(P, run, piece, spec, o, seed) {
  const rnd = dice(seed), bell = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd()), KEEP = 6; let best = null;
  for (const change of [{ 5: Math.max(0.4, piece.dur ?? piece.t1 - piece.t0 - 0.6) }, { 0: -0.6, 2: 1, 4: 50 }]) {
    let mid = STROKE.map((r, i) => change[i] ?? r[3]), wide = STROKE.map((r) => r[4]);
    for (let round = 0; round < 10; round++) {
      const pool = Array.from({ length: 24 }, () => { const u = mid.map((m, i) => clamp(m + wide[i] * bell(), STROKE[i][1], STROKE[i][2])); return { u, ...stroke(P, run, piece, spec, u, o) }; }).sort((a, b) => a.cost - b.cost); if (!best || pool[0].cost < best.cost) best = pool[0];
      const top = pool.slice(0, KEEP); mid = mid.map((_, i) => top.reduce((s, p) => s + p.u[i], 0) / KEEP); wide = wide.map((s, i) => Math.max(STROKE[i][4] * 0.06, 0.3 * s + 0.7 * Math.sqrt(top.reduce((q, p) => q + (p.u[i] - mid[i]) ** 2, 0) / KEEP)));
    }
  }
  return best;
}

/** Slides with a trustworthy angle, at most `most`, taken evenly over the runs. */
const choose = (lib, most) => { const all = lib.runs.flatMap((run) => pieces(run).filter((p) => p.kind === 'slide' && p.sure && p.t0 + 0.2 > LEAD).map((p) => ({ run, p }))); return all.length <= most ? all : Array.from({ length: most }, (_, i) => all[Math.floor((i + 0.5) * all.length / most)]); };

if (!isMainThread && workerData?.riderTest) {
  const { root, ids, drags, prints, weightsFile, most, part, parts } = workerData, P = await loadPhysics(root), weights = weightsFile ? JSON.parse(readFileSync(weightsFile, 'utf8')).weights : P.weights.WEIGHTS, out = [];
  let k = 0; for (const id of ids) {
    const lib = loadRider(id, P.hardware.PRESETS); lib.runs = lib.runs.filter((r) => prints.includes(r.print));
    for (const { run, p } of choose(lib, most)) { const n = k++; if (n % parts !== part) continue; const o = { mass: lib.rider.mass, cda: drags[run.name] ?? lib.rider.cda ?? 0.33, weights }, { u, ...r } = search(P, run, p, lib.spec, o, n + 1);
      // the same stroke on a colder and a warmer day, and with a lighter and a heavier rider: what isn't known about the ride
      const [light, heavy] = lib.rider.massRange || [o.mass * 0.92, o.mass * 1.08], off = (more) => stroke(P, run, p, lib.spec, u, { ...o, ...more }).off, w = run.airC === null ? 10 : 4;
      const moved = { temperature: [(off({ warmer: -w }) - off({ warmer: w })) / 2, 0], weight: [(off({ mass: light }) - off({ mass: heavy })) / 2, 0] };
     
      out.push({ key: `${run.print}:thumb:${Math.round(p.t0 * 10)}`, rider: lib.rider.code, run: run.name, place: `${lib.rider.code}|${run.road.name}|${Math.round(p.s / 60)}`, road: run.road.name, s: p.s, kind: 'thumb', dur: r.dur, real: r.real, off: r.off, angle: r.angle, line: r.line, top: r.top - r.topReal, fell: r.fell, moved, stroke: u }); }
  }
  parentPort.postMessage(out);
}

/** The rider test over all riders, on several cores. */
export async function rideThumbs({ root, ids, drags, prints, weightsFile = '', most = 24, cores = 4 }) {
  const got = await Promise.all(Array.from({ length: cores }, (_, part) => new Promise((ok, no) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { riderTest: true, root, ids, drags, prints, weightsFile, most, part, parts: cores } }); w.once('message', ok); w.once('error', no); })));
  return got.flat().sort((a, b) => (a.key < b.key ? -1 : 1));
}
