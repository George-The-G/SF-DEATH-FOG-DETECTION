/* Fit the only two things the recorded runs pin down: his tuck's drag area and the wheels' sliding friction.
   Drag comes straight from the energy lost on clean, straight riding. Sliding friction is set so that sim2, restarted
   from the recording just before each braking zone, makes the same total force there. The recorded slide angle is not
   a target. Each Metcalf run is left out in turn and predicted from the other two.
   Usage: node tools/calibration/fit_basics.mjs */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRESETS } from '../../site/v3/game/skater/hardware.js';
import { loadTrackCourse, alignRunToRoad, evalRollout, loadHistoricWind, envForRun } from './loss.mjs';
import { applyCalibrationParams, makeTrackingPilot } from './fit_run.mjs';
import { dragWindows, stretches } from './validity.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const MAIN_ROOT = ROOT.includes('_worktrees') ? resolve(ROOT, '..', '..') : ROOT;
const MASS = 94.5; // rider and board, kg

/** PR 276's fit, for comparison. */
export const PR276 = Object.freeze({ tuckCdA: 0.15, standCdA: 1.55, crr: 0.0009, muPeak: 0.98, muSlideBase: 0.8851, speedHalfV: 43.3742, gloveMaxFrac: 0.175, gloveMu: 0.18 });
/** Everything the runs can't judge stays at the game's own values. */
export const GAME = Object.freeze({ tuckCdA: 0.21, standCdA: 0.98, crr: 0.0022, muPeak: 1.26, muSlideBase: 0.89, speedHalfV: 43.3742, gloveMaxFrac: 0.24, gloveMu: 0.18 });

const quantile = (a, q) => {
  const b = [...a].sort((x, y) => x - y), i = q * (b.length - 1), lo = Math.floor(i);
  return b[lo] + (b[Math.min(b.length - 1, lo + 1)] - b[lo]) * (i - lo);
};
const median = (a) => quantile(a, 0.5);
const rms = (a) => Math.sqrt(a.reduce((sum, x) => sum + x * x, 0) / Math.max(1, a.length));

const optsOf = (p) => ({
  hardware: applyCalibrationParams(PRESETS.ryan_zm1, p),
  riderOpts: { mass: 90.7, gloveMaxFrac: p.gloveMaxFrac, gloveMu: p.gloveMu, tuckCdA: p.tuckCdA, standCdA: p.standCdA },
});

/** Speed the sim gains less what he gained (km/h) over a clean window, held in a full tuck with no feet or hands down. */
function tuckError(job, win, p) {
  const pilot = makeTrackingPilot(job.course, job.run, { gloveDownStyle: 0 });
  const { trace } = evalRollout(job.course, job.run, (t, sim, ref) => ({ ...pilot(t, sim, ref), heightTarget: 0.03, footBrake: 0, kickUrgency: 0, push: 0 }), {
    ...optsOf(p), envOpts: job.env, tStart: Math.max(0, win.t0 - 1.5), tScoreStart: win.t0, tEnd: win.t1, recordTrace: true,
  });
  const a = trace[0], b = trace[trace.length - 1];
  return (b.spdSim - a.spdSim) - (b.spdReal - a.spdReal);
}

/** Total force in a braking zone, real and sim (g, medians), and the speed lost there (km/h). */
function brakeZone(job, zone, p) {
  const { trace } = evalRollout(job.course, job.run, makeTrackingPilot(job.course, job.run), {
    ...optsOf(p), envOpts: job.env, tStart: Math.max(0, zone.t0 - 1.5), tScoreStart: zone.t0 - 0.2, tEnd: zone.t1 + 0.4, recordTrace: true,
  });
  const force = (fore, side) => trace.map((q) => Math.hypot(q[fore], q[side]));
  const real = force('lonGReal', 'latGReal'), sim = force('lonGSim', 'latGSim');
  const inSlide = trace.map((q) => Math.abs(q.slipSim) > 20);
  const a = trace[0], b = trace[trace.length - 1];
  return {
    real: median(real.filter((_, i) => trace[i].phase === 'brake')),
    sim: inSlide.some(Boolean) ? median(sim.filter((_, i) => inSlide[i])) : null,
    lostReal: a.spdReal - b.spdReal,
    lostSim: a.spdSim - b.spdSim,
    angle: Math.max(...trace.map((q) => Math.abs(q.slipSim))),
  };
}

/** Sliding friction whose sim force matches the recording over `jobs`, by the median difference. Scans the range, no optimizer. */
function fitSlide(jobs, base) {
  let best = null;
  for (let mu = 0.5; mu <= 0.981; mu += 0.04) {
    const p = { ...base, muSlideBase: mu };
    const d = jobs.flatMap((j) => j.zones.map((z) => brakeZone(j, z, p))).filter((z) => z.sim !== null).map((z) => z.sim - z.real);
    const off = Math.abs(median(d));
    if (!best || off < best.off) best = { mu: Number(mu.toFixed(2)), off, n: d.length };
  }
  return best;
}

const wind = loadHistoricWind();
const load = (track, file) => {
  const course = loadTrackCourse(track);
  return JSON.parse(readFileSync(resolve(MAIN_ROOT, 'data', 'calibration', file), 'utf8')).runs.map((raw) => {
    const run = alignRunToRoad(course, raw), env = envForRun(wind, raw.id), t = (i) => run.samples[i].t;
    const zones = stretches(run.samples, 'brake', 0.4).filter((e) => run.samples[e.i0].speed > 8).map((e) => ({ t0: t(e.i0), t1: t(e.i1), s: run.samples[e.i0].s }));
    return { course, run, env, id: raw.id, zones, drag: dragWindows(course, run, { env, mass: MASS, crr: GAME.crr }) };
  });
};
const metcalf = load('san-jose-r4w', 'metcalf_runs.json'), hwy = load('hwy35-skyline-r4w', 'hwy35_runs.json');

console.log('Drag area by run, m^2 (10 / 50 / 90 %)');
for (const j of [...metcalf, ...hwy]) console.log(' ', j.id, [0.1, 0.5, 0.9].map((q) => quantile(j.drag.map((w) => w.cda), q).toFixed(2)).join(' / '), 'windows', j.drag.length);

for (const held of metcalf) {
  const train = metcalf.filter((j) => j !== held);
  const tuckCdA = Number(median(train.flatMap((j) => j.drag.map((w) => w.cda))).toFixed(3));
  const slide = fitSlide(train, { ...GAME, tuckCdA });
  const fit = { ...GAME, tuckCdA, muSlideBase: slide.mu };
  console.log(`\nHeld out ${held.id}: fitted tuck ${tuckCdA} m^2, sliding friction ${slide.mu} (${slide.n} zones)`);
  for (const [name, p] of [['PR 276', PR276], ['game', GAME], ['new fit', fit]]) {
    const z = held.zones.map((q) => brakeZone(held, q, p)), ok = z.filter((q) => q.sim !== null);
    const tuck = held.drag.map((w) => tuckError(held, w, p));
    console.log(`  ${name.padEnd(8)} tuck speed error rms ${rms(tuck).toFixed(2)} km/h over 3 s | slide force sim ${median(ok.map((q) => q.sim)).toFixed(2)} v real ${median(z.map((q) => q.real)).toFixed(2)} g, error rms ${rms(ok.map((q) => q.sim - q.real)).toFixed(2)} | speed lost sim ${median(z.map((q) => q.lostSim)).toFixed(1)} v real ${median(z.map((q) => q.lostReal)).toFixed(1)} km/h, error rms ${rms(z.map((q) => q.lostSim - q.lostReal)).toFixed(1)} | zones that slid ${ok.length}/${z.length}`);
  }
}
const all = metcalf.flatMap((j) => j.drag.map((w) => w.cda));
const final = { ...GAME, tuckCdA: Number(median(all).toFixed(3)), muSlideBase: fitSlide(metcalf, { ...GAME, tuckCdA: median(all) }).mu };
console.log('\nAll three Metcalf runs:', { tuckCdA: final.tuckCdA, muSlideBase: final.muSlideBase });
console.log('HWY 35 tuck speed error rms, km/h over 3 s (never fitted):');
for (const j of hwy) console.log(' ', j.id, [['PR 276', PR276], ['game', GAME], ['new fit', final]].map(([n, p]) => `${n} ${rms(j.drag.map((w) => tuckError(j, w, p))).toFixed(2)} (bias ${median(j.drag.map((w) => tuckError(j, w, p))).toFixed(2)})`).join(' | '));
