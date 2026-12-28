/* How well sim2 loses speed in Ryan's braking slides on Metcalf. The recorded slide angle reads too small, so the pilot is
   told to hold at least `aim` degrees wherever he brakes. The aim is picked on two runs and judged on the third.
   This copy of tools/calibration/fit_slides.mjs lets the learned controller hold the slides.
   Usage: node spikes/controller/ryan.mjs [weights.json] [body]
   body: the thumb sets his body (slide_sense.js). There is no angle to ask for then, so what is picked is how far he leans, in percent. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRESETS } from '../../site/v3/game/skater/hardware.js';
import { loadTrackCourse, alignRunToRoad, evalRollout, loadHistoricWind, envForRun } from '../../tools/calibration/loss.mjs';
import { applyCalibrationParams, makeTrackingPilot } from '../../tools/calibration/fit_run.mjs';
import { stretches } from '../../tools/calibration/validity.mjs';

import { createPolicy, KICK } from './policy.mjs';const WT=JSON.parse(readFileSync(process.argv[2] || new URL('weights.json', import.meta.url), 'utf8')).weights;
const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const FIT = { crr: 0.0022, muPeak: 1.26, muSlideBase: 0.82, speedHalfV: 43.3742 }; // fit_basics.mjs
const RIDER = { mass: 90.7, tuckCdA: 0.33, standCdA: 0.98, gloveMaxFrac: 0.24, gloveMu: 0.18 };
const BODY = process.argv[3] === 'body', AIMS = BODY ? [40, 50, 60, 70, 80, 100] : [30, 35, 40, 45, 50, 60];
const LIGHT_N = 10; // a wheel carrying less than this counts as nearly off the ground

const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const rms = (a) => Math.sqrt(a.reduce((sum, x) => sum + x * x, 0) / Math.max(1, a.length));

/** The run with its slide angle raised to at least `aim` degrees in every braking zone, to the side he slid. */
function firmSlides(run, zones, aim) {
  const samples = run.samples.map((p) => ({ ...p }));
  for (const z of zones) {
    const side = Math.sign(run.samples[Math.round((z.i0 + z.i1) / 2)].slipDeg) || 1;
    for (let i = Math.max(0, z.i0 - 5); i <= z.i1; i++) samples[i].slipDeg = side * Math.max(aim, Math.abs(samples[i].slipDeg));
  }
  return { ...run, samples };
}

/** Every braking slide of a run ridden once: speed lost against the recording (km/h), angles, force and light wheels. */
function rideSlides(course, run, wind, aim) {
  const zones = stretches(run.samples, 'brake', 0.4).filter((z) => run.samples[z.i0].speed > 8);
  const asked = firmSlides(run, zones, BODY ? 40 : aim);
  return zones.map((z) => {
    const t0 = run.samples[z.i0].t, t1 = run.samples[z.i1].t, pilot0 = makeTrackingPilot(course, asked), act = createPolicy(WT, BODY ? 'body' : 'angle'), w = { side: 0, angle: 0, since: 0, kick: 0, left: 0 }; const pilot = (t, sim, ref) => { const i = pilot0(t, sim, ref), side = Math.sign(i.slideTarget || 0); if (side !== w.side) { w.side = side; w.since = 0; w.kick = side ? 0.9 : 0; w.left = side ? KICK : 0; } else w.since++; if (BODY) return act(side ? { ...i, leanTarget: side * aim / 100, slideTarget: 0, kickUrgency: 0, twistTarget: 0 } : i, w, sim.bio.s, sim.s); w.angle = Math.abs(i.slideTarget || 0); return act(i, w, sim.bio.s, sim.s); };
    let light = 0, sliding = 0, tip = 0;
    const { trace } = evalRollout(course, run, (t, sim, ref) => {
      const s = sim.s;
      tip = Math.max(tip, Math.abs(sim.bio.s.balanceErr) * 57.3); if (Math.abs(s.slide) > 0.35) { sliding++; if (Math.min(s.nFL, s.nFR, s.nRL, s.nRR) < LIGHT_N) light++; }
      return pilot(t, sim, ref);
    }, {
      hardware: applyCalibrationParams(PRESETS.ryan_zm1, FIT), riderOpts: RIDER, envOpts: envForRun(wind, run.id),
      tStart: Math.max(0, t0 - 1.5), tScoreStart: t0 - 0.2, tEnd: t1 + 0.4, recordTrace: true,
    });
    const a = trace[0], b = trace[trace.length - 1], slid = trace.filter((q) => Math.abs(q.slipSim) > 20);
    return {
      off: (a.spdSim - b.spdSim) - (a.spdReal - b.spdReal), lost: a.spdReal - b.spdReal,
      mid: slid.length ? median(slid.map((q) => Math.abs(q.slipSim))) : null, peak: Math.max(...trace.map((q) => Math.abs(q.slipSim))),
      force: slid.length ? median(slid.map((q) => Math.hypot(q.latGSim, q.lonGSim))) : null, light, sliding, tip,
    };
  });
}

const wind = loadHistoricWind();
const course = loadTrackCourse('san-jose-r4w');
const runs = JSON.parse(readFileSync(resolve(ROOT, 'data/calibration/metcalf_runs.json'), 'utf8')).runs.map((r) => alignRunToRoad(course, r));
const table = new Map(AIMS.map((aim) => [aim, runs.map((r) => rideSlides(course, r, wind, aim))]));

console.log('aim  error  bias  held  peak(mid/85%)  force  a wheel under 10 N');
for (const [aim, byRun] of table) {
  const z = byRun.flat(), have = (f) => z.map((q) => q[f]).filter((x) => x !== null), peaks = have('peak').sort((x, y) => x - y);
  const n = z.reduce((sum, q) => sum + q.sliding, 0), light = z.reduce((sum, q) => sum + q.light, 0);
  console.log(`${aim}   ${rms(have('off')).toFixed(1)}   ${median(have('off')).toFixed(1)}   ${median(have('mid')).toFixed(0)}    ${median(peaks).toFixed(0)}/${peaks[Math.floor(0.85 * peaks.length)].toFixed(0)}   ${median(have('force')).toFixed(3)} g   ${(100 * light / n).toFixed(0)} %`);
}
console.log('balance error over 45 deg, slides at aim 45:', table.get(AIMS[3]).flat().filter(q=>q.tip>45).length);
const heldOut = [];
runs.forEach((run, k) => {
  let best = null;
  for (const [aim, byRun] of table) {
    const e = rms(byRun.filter((_, i) => i !== k).flat().map((q) => q.off));
    if (!best || e < best.e) best = { aim, e };
  }
  const off = table.get(best.aim)[k].map((q) => q.off);
  heldOut.push(...off);
  console.log(`left out ${run.id}: aim ${best.aim} from the other two, error there ${rms(off).toFixed(1)} km/h over ${off.length} slides`);
});
const lost = table.get(AIMS[0]).flat().map((q) => q.lost), mean = lost.reduce((x, y) => x + y, 0) / lost.length;
console.log(`all left out: ${rms(heldOut).toFixed(1)} km/h; he lost ${median(lost).toFixed(1)} km/h a slide, and guessing the mean every time is off by ${rms(lost.map((x) => x - mean)).toFixed(1)}`);
