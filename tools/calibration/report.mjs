/* Sim2.5 Warm-Up Segmented Multi-Track Calibration & Full-Run Validation (HWY 35 Skyline -> Metcalf Road).
   Architecture (Anti-Overfitting & Identifiable Physics):
     - LOCKED [MEASURED]: Ryan = 200 lbs (90.7 kg), Venom HPF 78a B/C F & 97a/93a B/B R, Shangang 254 / ZM-1 55-20 /
                          La Paulade 80mm 76a geometry, and Open-Meteo ERA5 historic wind & air density per run!
     - FIXED  [ASSUMED]:  Documented explicitly in hardware.js `ASSUMED_PARAMS` (oil-infused/plain UHMW gloveMu=0.18,
                          Venom HPF rebound 0.52/0.48, tire relaxLen/thermalSoft/hystDrop, vertical warp stiffness).
     - Stage 1 (Segmented CMA-ES, 1.5s warm-up pre-roll): Fit ONLY 3 identifiable aero/rolling params [tuckCdA, standCdA, crr]
       on clean HWY 35 straight coast-downs + high-G gripping sweepers (zero spawn-impulse noise, zero slide confounding!).
     - Stage 2 (Segmented CMA-ES, 1.5s warm-up pre-roll, Stage 1 locked): Fit ONLY 4 identifiable slide/urethane/glove params
       [muPeak, muSlideBase, speedHalfV, gloveMaxFrac] on isolated Metcalf Rd drift episodes from train runs [8630e531, 2a741e40].
     - Stage 3 (Full-Run + Blind Held-Out + 100% Open-Loop CEM): Validate across all 5 full descents (including blind held-out
       Metcalf 564e3f38) with historic ERA5 wind, generate 100% open-loop CEM replays, & verify every Metcalf slide episode!
   Usage: node tools/calibration/report.mjs */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRESETS, ASSUMED_PARAMS } from '../../site/v3/game/skater/hardware.js';
import {
  loadTrackCourse,
  alignRunToRoad,
  evalRollout,
  loadHistoricWind,
  envForRun,
  DEFAULT_WEIGHTS,
} from './loss.mjs';
import {
  extractCoastSegments,
  extractSweeperSegments,
  extractSlideEpisodes,
  summarizeEpisodes,
} from './segments.mjs';
import {
  makeTrackingPilot,
  seedKnotsFromPilot,
  fitHardwareCMAES,
  optimizeOpenLoopCEM,
} from './fit_run.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const MAIN_ROOT = ROOT.includes('_worktrees') ? resolve(ROOT, '..', '..') : ROOT;
const METCALF_PATH = resolve(MAIN_ROOT, 'data', 'calibration', 'metcalf_runs.json');
const HWY35_PATH = resolve(MAIN_ROOT, 'data', 'calibration', 'hwy35_runs.json');

const WARMUP_S = 1.5;
const t0 = Date.now();
const windMap = loadHistoricWind();

console.log('Loading 1m USGS LiDAR tracks, ERA5 historic wind, & Ryan Murata r4wrun telemetry...');
const metcalfCourse = loadTrackCourse('san-jose-r4w');
const metcalf = JSON.parse(readFileSync(METCALF_PATH, 'utf8')).runs.map((r) => alignRunToRoad(metcalfCourse, r));
for (const a of metcalf) {
  const w = windMap[a.id];
  const wStr = w ? `wind=${w.wind10mMs}m/s (tail=${w.avgTailwindMs}, cross=${w.avgCrosswindMs}), rho=${w.rhoAir}` : 'still air';
  console.log(`  [Metcalf] ${a.id}: ${a.samples.length} pts, ${a.durationS.toFixed(1)}s, gpsBias=${a.gpsLatBias.toFixed(2)}m, tiltBias=${a.tiltBiasDeg.toFixed(2)}deg, ${wStr}`);
}

const hwyCourse = loadTrackCourse('hwy35-skyline-r4w');
const hwy = existsSync(HWY35_PATH)
  ? JSON.parse(readFileSync(HWY35_PATH, 'utf8')).runs.map((r) => alignRunToRoad(hwyCourse, r))
  : [];
for (const a of hwy) {
  const w = windMap[a.id];
  const wStr = w ? `wind=${w.wind10mMs}m/s (tail=${w.avgTailwindMs}, cross=${w.avgCrosswindMs}), rho=${w.rhoAir}` : 'still air';
  console.log(`  [HWY 35]  ${a.id}: ${a.samples.length} pts, ${a.durationS.toFixed(1)}s, gpsBias=${a.gpsLatBias.toFixed(2)}m, tiltBias=${a.tiltBiasDeg.toFixed(2)}deg, ${wStr}`);
}

const fmtP = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Number(v.toFixed(4))]));
const riderOf = (p) => ({
  mass: p.riderMass,
  gloveMaxFrac: p.gloveMaxFrac,
  gloveMu: p.gloveMu,
  tuckCdA: p.tuckCdA,
  standCdA: p.standCdA,
});

// Locked [MEASURED] + fixed [ASSUMED] starting anchor (zero overfitting of 11 collinear knobs!)
const LOCKED_BASE = {
  riderMass: PRESETS.ryan_zm1.riderMass, // [MEASURED] 90.7 kg (200 lbs)
  frontDuroShift: 0,                     // [MEASURED] Venom HPF 78a B/C
  rearDuroShift: 0,                      // [MEASURED] Venom HPF 97a/93a B/B
  gloveMu: ASSUMED_PARAMS.ryanGlovePuckMu.value, // [ASSUMED] 0.18 oil-infused/plain UHMW
  tuckCdA: 0.21,
  standCdA: 1.02,
  crr: 0.0020,
  muPeak: 1.26,
  muSlideBase: 0.82,
  speedHalfV: 32,
  gloveMaxFrac: 0.24,
};

// 1. Mine clean warm-up segments (1.5s pre-roll, zero t=0 spawn-impulse noise!)
console.log(`\n[1/5] Extracting isolated warm-up segments (pre-roll = ${WARMUP_S}s)...`);
const stage1Tasks = [];
for (const run of hwy) {
  const envOpts = envForRun(windMap, run.id);
  const coasts = extractCoastSegments(run, { warmupS: WARMUP_S, durS: 5.0, maxSegments: 4 });
  const sweepers = extractSweeperSegments(run, { warmupS: WARMUP_S, durS: 5.0, maxSegments: 4 });
  console.log(`  [HWY 35 ${run.id}] ${coasts.length} straight coast-downs + ${sweepers.length} gripping sweepers`);
  for (const seg of coasts) {
    stage1Tasks.push({
      course: hwyCourse,
      run,
      envOpts,
      tStart: seg.tStart,
      tScoreStart: seg.tScoreStart,
      tEnd: seg.tEnd,
      weight: 1.4, // speed/aero most directly identifiable on straight coast-downs
      weights: { ...DEFAULT_WEIGHTS, speed: 2.4, lonG: 1.8, pos: 0.8, slip: 0.6 },
      pilotOpts: { gloveDownStyle: 0 },
      label: `coast:${run.id}@${seg.tScoreStart}s`,
    });
  }
  for (const seg of sweepers) {
    stage1Tasks.push({
      course: hwyCourse,
      run,
      envOpts,
      tStart: seg.tStart,
      tScoreStart: seg.tScoreStart,
      tEnd: seg.tEnd,
      weight: 1.0,
      weights: { ...DEFAULT_WEIGHTS, latG: 1.8, tilt: 1.0, speed: 1.4 },
      pilotOpts: { gloveDownStyle: 0 },
      label: `sweep:${run.id}@${seg.tScoreStart}s`,
    });
  }
}

const metcalfEpisodes = metcalf.map((run) => extractSlideEpisodes(run, { warmupS: WARMUP_S }));
const stage2Tasks = [];
for (let ri = 0; ri < 2; ri++) { // Train ONLY on 8630e531 & 2a741e40; hold 564e3f38 completely blind!
  const run = metcalf[ri];
  const envOpts = envForRun(windMap, run.id);
  const eps = metcalfEpisodes[ri];
  console.log(`  [Metcalf train ${run.id}] ${eps.length} slide episodes`);
  for (const ep of eps) {
    stage2Tasks.push({
      course: metcalfCourse,
      run,
      envOpts,
      tStart: ep.tStart,
      tScoreStart: ep.tScoreStart,
      tEnd: ep.tEnd,
      weight: Math.abs(ep.peakSlipDeg) > 60 ? 0.7 : 1.0, // avoid letting a single 112 deg pendy dominate all 25-36 deg checks
      weights: { ...DEFAULT_WEIGHTS, slip: 1.8, lonG: 1.4, speed: 1.6, latG: 1.2, pos: 0.9 },
      label: `slide:${run.id}#${ep.index}@${ep.tSlideStart}s`,
    });
  }
}
console.log(`  [Metcalf BLIND HELD-OUT ${metcalf[2].id}] ${metcalfEpisodes[2].length} slide episodes (untouched by CMA-ES!)`);

// 2. Baseline uncalibrated PRESETS.ryan_zm1 across all 5 full descents (with ERA5 wind!)
console.log('\n[2/5] Baseline uncalibrated PRESETS.ryan_zm1 (90.7 kg + Venom HPF + ERA5 wind)...');
const baseHwy = hwy.map((run) => {
  const res = evalRollout(hwyCourse, run, makeTrackingPilot(hwyCourse, run, { gloveDownStyle: 0 }), {
    hardware: PRESETS.ryan_zm1,
    envOpts: envForRun(windMap, run.id),
  });
  console.log(`  [HWY 35]  ${run.id}: loss=${res.loss.toFixed(3)} | pos=${res.metrics.posRmseM}m lat=${res.metrics.latRmseM}m spd=${res.metrics.speedRmseKmh}km/h slip=${res.metrics.slipRmseDeg}deg tilt=${res.metrics.tiltRmseDeg}deg`);
  return { track: 'hwy35-skyline-r4w', id: run.id, loss: res.loss, metrics: res.metrics };
});
const baseMetcalf = metcalf.map((run) => {
  const res = evalRollout(metcalfCourse, run, makeTrackingPilot(metcalfCourse, run), {
    hardware: PRESETS.ryan_zm1,
    envOpts: envForRun(windMap, run.id),
  });
  console.log(`  [Metcalf] ${run.id}: loss=${res.loss.toFixed(3)} | pos=${res.metrics.posRmseM}m lat=${res.metrics.latRmseM}m spd=${res.metrics.speedRmseKmh}km/h slip=${res.metrics.slipRmseDeg}deg meanSlide=${res.metrics.meanAbsSlipSim}/${res.metrics.meanAbsSlipReal}deg glv=${res.metrics.maxGloveN}N`);
  return { track: 'san-jose-r4w', id: run.id, loss: res.loss, metrics: res.metrics };
});

// 3. Stage 1 (Segmented Warm-Up CMA-ES on HWY 35): ONLY [tuckCdA, standCdA, crr] (3 identifiable params!)
console.log('\n[3/5] Stage 1 (Segmented Warm-Up CMA-ES on HWY 35): fitting ONLY [tuckCdA, standCdA, crr]...');
const stage1 = fitHardwareCMAES(stage1Tasks, {
  baseSpec: PRESETS.ryan_zm1,
  initParams: LOCKED_BASE,
  activeKeys: ['tuckCdA', 'standCdA', 'crr'],
  sigma0: 0.25,
  popSize: 10,
  maxGen: 14,
  seed: 20261227,
  onGen: ({ gen, bestLoss, sigma }) => {
    if (gen === 1 || gen === 7 || gen === 14) console.log(`    Stage 1 gen ${gen}: bestSegLoss=${bestLoss.toFixed(3)} sigma=${sigma.toFixed(3)}`);
  },
});
console.log(`  Stage 1 HWY 35 segment loss: ${stage1.baseline.loss.toFixed(3)} -> ${stage1.best.loss.toFixed(3)} (${stage1.evals} evals)`);
console.log('  Stage 1 fitted aero/crr:', {
  tuckCdA: Number(stage1.params.tuckCdA.toFixed(4)),
  standCdA: Number(stage1.params.standCdA.toFixed(4)),
  crr: Number(stage1.params.crr.toFixed(5)),
});

// 4. Stage 2 (Segmented Warm-Up CMA-ES on Metcalf Slide Episodes, Stage 1 LOCKED): ONLY [muPeak, muSlideBase, speedHalfV, gloveMaxFrac] (4 params!)
console.log('\n[4/5] Stage 2 (Segmented Warm-Up CMA-ES on Metcalf Slides, Stage 1 LOCKED): fitting ONLY [muPeak, muSlideBase, speedHalfV, gloveMaxFrac]...');
const stage2 = fitHardwareCMAES(stage2Tasks, {
  baseSpec: PRESETS.ryan_zm1,
  initParams: stage1.params,
  activeKeys: ['muPeak', 'muSlideBase', 'speedHalfV', 'gloveMaxFrac'],
  sigma0: 0.25,
  popSize: 10,
  maxGen: 14,
  seed: 20261228,
  onGen: ({ gen, bestLoss, sigma }) => {
    if (gen === 1 || gen === 7 || gen === 14) console.log(`    Stage 2 gen ${gen}: bestSegLoss=${bestLoss.toFixed(3)} sigma=${sigma.toFixed(3)}`);
  },
});
console.log(`  Stage 2 Metcalf slide-episode loss: ${stage2.baseline.loss.toFixed(3)} -> ${stage2.best.loss.toFixed(3)} (${stage2.evals} evals)`);
console.log('  Stage 2 fitted tire/glove:', {
  muPeak: Number(stage2.params.muPeak.toFixed(4)),
  muSlideBase: Number(stage2.params.muSlideBase.toFixed(4)),
  speedHalfV: Number(stage2.params.speedHalfV.toFixed(2)),
  gloveMaxFrac: Number(stage2.params.gloveMaxFrac.toFixed(4)),
});

const cal = stage2;
const riderCal = riderOf(cal.params);

// Evaluate calibrated isolated warm-up slide episodes on BOTH Metcalf 8630e531 AND blind held-out 564e3f38!
const calIsoEps0 = metcalfEpisodes[0].map((ep) => {
  const r = evalRollout(metcalfCourse, metcalf[0], makeTrackingPilot(metcalfCourse, metcalf[0]), {
    hardware: cal.hardware,
    riderOpts: riderCal,
    envOpts: envForRun(windMap, metcalf[0].id),
    tStart: ep.tStart,
    tScoreStart: ep.tScoreStart,
    tEnd: ep.tEnd,
    recordTrace: true,
  });
  return { ...summarizeEpisodes(r.trace, [ep])[0], loss: Number(r.loss.toFixed(2)), latRmseM: r.metrics.latRmseM };
});
const calIsoEpsHeld = metcalfEpisodes[2].map((ep) => {
  const r = evalRollout(metcalfCourse, metcalf[2], makeTrackingPilot(metcalfCourse, metcalf[2]), {
    hardware: cal.hardware,
    riderOpts: riderCal,
    envOpts: envForRun(windMap, metcalf[2].id),
    tStart: ep.tStart,
    tScoreStart: ep.tScoreStart,
    tEnd: ep.tEnd,
    recordTrace: true,
  });
  return { ...summarizeEpisodes(r.trace, [ep])[0], loss: Number(r.loss.toFixed(2)), latRmseM: r.metrics.latRmseM };
});

// 5. Full-Run Validation across all 5 runs + Blind Held-Out + 100% OPEN-LOOP CEM Replays
console.log('\n[5/5] Full-Run Validation (all 5 descents + blind held-out) & 100% OPEN-LOOP CEM replays...');
const calHwy = hwy.map((run) => {
  const res = evalRollout(hwyCourse, run, makeTrackingPilot(hwyCourse, run, { gloveDownStyle: 0 }), {
    hardware: cal.hardware,
    riderOpts: riderCal,
    envOpts: envForRun(windMap, run.id),
  });
  console.log(`  [Cal HWY 35]  ${run.id}: loss=${res.loss.toFixed(3)} | pos=${res.metrics.posRmseM}m lat=${res.metrics.latRmseM}m spd=${res.metrics.speedRmseKmh}km/h slip=${res.metrics.slipRmseDeg}deg tilt=${res.metrics.tiltRmseDeg}deg`);
  return { track: 'hwy35-skyline-r4w', id: run.id, loss: res.loss, metrics: res.metrics };
});
const calMetcalf = metcalf.map((run, idx) => {
  const res = evalRollout(metcalfCourse, run, makeTrackingPilot(metcalfCourse, run), {
    hardware: cal.hardware,
    riderOpts: riderCal,
    envOpts: envForRun(windMap, run.id),
  });
  const tag = idx === 2 ? 'BLIND HELD-OUT' : 'train';
  console.log(`  [Cal Metcalf ${tag}] ${run.id}: loss=${res.loss.toFixed(3)} | pos=${res.metrics.posRmseM}m lat=${res.metrics.latRmseM}m spd=${res.metrics.speedRmseKmh}km/h slip=${res.metrics.slipRmseDeg}deg meanSlide=${res.metrics.meanAbsSlipSim}/${res.metrics.meanAbsSlipReal}deg glv=${res.metrics.maxGloveN}N temp=+${res.metrics.maxWheelTempC}C`);
  return { track: 'san-jose-r4w', id: run.id, loss: res.loss, metrics: res.metrics };
});

// 100% OPEN-LOOP CEM replay on Metcalf 8630e531
const seedMetcalf = seedKnotsFromPilot(metcalfCourse, metcalf[0], {
  hardware: cal.hardware,
  riderOpts: riderCal,
  envOpts: envForRun(windMap, metcalf[0].id),
  dtKnot: 0.10,
});
const optMetcalf = optimizeOpenLoopCEM(metcalfCourse, metcalf[0], seedMetcalf, {
  hardware: cal.hardware,
  riderOpts: riderCal,
  envOpts: envForRun(windMap, metcalf[0].id),
  windowS: 5.0,
  strideS: 2.5,
  popSize: 16,
  maxIter: 4,
  seed: 20261230,
});
console.log(`  [Metcalf OPEN-LOOP CEM ${metcalf[0].durationS.toFixed(1)}s]: loss=${optMetcalf.result.loss.toFixed(3)} (seed=${optMetcalf.baseOpenLoss.toFixed(3)}) |`, optMetcalf.result.metrics);

const replayMetcalfPath = resolve(ROOT, 'site', 'v3', 'game', 'tracks', 'san-jose-r4w', 'replay_8630e531.json');
writeFileSync(replayMetcalfPath, JSON.stringify({
  track: 'san-jose-r4w',
  runId: metcalf[0].id,
  durationS: Number(metcalf[0].durationS.toFixed(2)),
  gpsLatBiasM: Number(metcalf[0].gpsLatBias.toFixed(2)),
  tiltBiasDeg: Number(metcalf[0].tiltBiasDeg.toFixed(2)),
  historicWind: windMap[metcalf[0].id] || null,
  calibratedParams: fmtP(cal.params),
  openLoopMetrics: optMetcalf.result.metrics,
  pilotMetrics: seedMetcalf.pilotResult.metrics,
  trace: optMetcalf.result.trace.filter((_, i) => i % 2 === 0),
}));

// 100% OPEN-LOOP CEM replay on HWY 35 dfaf23e0
let optHwy = null;
if (hwy.length > 0) {
  const seedHwy = seedKnotsFromPilot(hwyCourse, hwy[0], {
    hardware: cal.hardware,
    riderOpts: riderCal,
    envOpts: envForRun(windMap, hwy[0].id),
    pilotOpts: { gloveDownStyle: 0 },
    dtKnot: 0.10,
  });
  optHwy = optimizeOpenLoopCEM(hwyCourse, hwy[0], seedHwy, {
    hardware: cal.hardware,
    riderOpts: riderCal,
    envOpts: envForRun(windMap, hwy[0].id),
    windowS: 6.0,
    strideS: 3.0,
    popSize: 14,
    maxIter: 4,
    seed: 20261231,
  });
  console.log(`  [HWY 35  OPEN-LOOP CEM ${hwy[0].durationS.toFixed(1)}s]: loss=${optHwy.result.loss.toFixed(3)} (seed=${optHwy.baseOpenLoss.toFixed(3)}) |`, optHwy.result.metrics);

  const replayHwyPath = resolve(ROOT, 'site', 'v3', 'game', 'tracks', 'hwy35-skyline-r4w', 'replay_dfaf23e0.json');
  writeFileSync(replayHwyPath, JSON.stringify({
    track: 'hwy35-skyline-r4w',
    runId: hwy[0].id,
    durationS: Number(hwy[0].durationS.toFixed(2)),
    gpsLatBiasM: Number(hwy[0].gpsLatBias.toFixed(2)),
    tiltBiasDeg: Number(hwy[0].tiltBiasDeg.toFixed(2)),
    historicWind: windMap[hwy[0].id] || null,
    calibratedParams: fmtP(cal.params),
    openLoopMetrics: optHwy.result.metrics,
    pilotMetrics: seedHwy.pilotResult.metrics,
    trace: optHwy.result.trace.filter((_, i) => i % 2 === 0),
  }));
}

// Per-episode comparison on Metcalf 8630e531 Open-Loop CEM trace
const fullRunEps0 = summarizeEpisodes(optMetcalf.result.trace, metcalfEpisodes[0]);
console.log('\nMetcalf 8630e531 Isolated Warm-Up Slide Episodes (1.5s pre-roll):');
console.table(calIsoEps0);
console.log('Metcalf 564e3f38 BLIND HELD-OUT Isolated Warm-Up Slide Episodes (1.5s pre-roll):');
console.table(calIsoEpsHeld);

// Write empirical Sim2.5 report
const reportPath = resolve(ROOT, 'spikes', 'calibration', 'REPORT.md');
mkdirSync(dirname(reportPath), { recursive: true });
const row = (label, m, loss) =>
  `| ${label} | ${loss.toFixed(3)} | ${m.posRmseM} m | ${m.latRmseM} m | ${m.speedRmseKmh} km/h | ${m.latGRmse} g | ${m.lonGRmse} g | ${m.slipRmseDeg}° | ${m.meanAbsSlipSim}° / ${m.meanAbsSlipReal}° | ${m.tiltRmseDeg}° | ${m.maxGloveN} N | +${m.maxWheelTempC}°C | ${m.offRoadPct}% |`;

const epRow = (e) =>
  `| #${e.index} | ${e.tWindow} | ${e.peakReal}° | ${e.peakSim}° | ${e.meanAbsReal}° | ${e.meanAbsSim}° | ${e.maxGloveN} N | +${e.maxTempC}°C | ${e.spdDropReal} -> ${e.spdDropSim} km/h |${e.loss != null ? ` ${e.loss} |` : ''}`;

const windRows = [...hwy, ...metcalf].map((a) => {
  const w = windMap[a.id];
  if (!w) return `| ${a.id} | - | - | - | - | - | - |`;
  return `| ${a.id} | ${w.track} | ${w.startTime} | ${w.tempC}°C / ${w.pressureHpa} hPa | ${w.rhoAir} kg/m³ | ${w.wind10mMs} m/s (gust ${w.gust10mMs}) from ${w.windFromDeg}° | tail ${w.avgTailwindMs >= 0 ? '+' : ''}${w.avgTailwindMs} m/s, cross ${w.avgCrosswindMs} m/s |`;
}).join('\n');

const assumedRows = Object.entries(ASSUMED_PARAMS)
  .map(([k, v]) => `| \`${k}\` | \`${v.value}\` | **${v.status}** | ${v.note} |`)
  .join('\n');

const gloveSamples = optMetcalf.result.trace.filter((p) => p.gloveN > 10);
const maxGloveN = Math.max(0, ...optMetcalf.result.trace.map((p) => p.gloveN));
const meanGlovePct = gloveSamples.length
  ? (gloveSamples.reduce((a, p) => a + p.gloveN, 0) / gloveSamples.length) / (cal.params.riderMass * 9.81) * 100
  : 0;

const md = `# Sim2.5 High-Fidelity Segmented Calibration & Validation Report

- **Physics Stack:** Direct-physics 4-wheel dynamic tire model (relaxation length, Pacejka pneumatic-trail collapse, thermal heating/softening, stick-slip hysteresis, 4-wheel 3D uneven-pavement contact warp, true board-axis pitch transfer, 3D vector relative wind) + direct weight-distribution 11-DOF biomechanical rider (independent F/R foot rail torques, lateral board push-out \`yOut\`, back-foot shear kick, early variable 3-phase glove offload, two-stage S-curve + T-pose aero drag). Zero inverse-model \`tauFF/tauFB\` hacks.
- **Calibration Methodology:**
  1. **Locked \`[MEASURED]\` ground truth** (Ryan = **200 lbs / 90.7 kg**, Venom HPF Front **78a Barrel/Cone** & Rear **97a/93a Barrel/Barrel**, Shangang 254 / ZM-1 55-20 / La Paulade 80mm 76a geometry, and Open-Meteo ERA5 historic wind & air density).
  2. **Fixed \`[ASSUMED]\` defaults** (explicitly listed below — NOT overfit!).
  3. **Stage 1 (Segmented Warm-Up CMA-ES, \`${WARMUP_S}s\` pre-roll):** Fits ONLY 3 identifiable aero/rolling params (\`tuckCdA\`, \`standCdA\`, \`crr\`) across ${stage1Tasks.length} isolated HWY 35 straight coast-downs & gripping sweepers (zero \`t=0\` spawn-impulse noise).
  4. **Stage 2 (Segmented Warm-Up CMA-ES, \`${WARMUP_S}s\` pre-roll, Stage 1 locked):** Fits ONLY 4 identifiable tire/glove params (\`muPeak\`, \`muSlideBase\`, \`speedHalfV\`, \`gloveMaxFrac\`) across ${stage2Tasks.length} isolated Metcalf train slide episodes (\`8630e531\`, \`2a741e40\`).
  5. **Stage 3 (Full-Run + Blind Held-Out + 100% Open-Loop CEM):** Validated across all 5 full descents including blind held-out Metcalf \`564e3f38\`.
- **Runtime:** ${((Date.now() - t0) / 1000).toFixed(1)} s.

## 1. Historic Weather & Wind Conditions (Open-Meteo ERA5 Archive)

| Run ID | Track | UTC Start | Temp / Pressure | Air Density | 10 m Wind (Gusts) | Rider-Height Road Wind |
|---|---|---|---|---:|---|---|
${windRows}

## 2. Explicit \`[MEASURED]\` vs \`[ASSUMED]\` vs \`[FITTED]\` Parameter Registry

### Locked \`[MEASURED]\` Ground Truth
| Parameter | Value | Status | Source |
|---|---|---|---|
| \`riderMass\` | \`90.7 kg\` (200 lbs) | **MEASURED** | Rider spec (Ryan Murata) |
| \`frontBushings\` | Venom HPF \`78a Barrel BS / 78a Cone RS\` | **MEASURED** | Rider spec |
| \`rearBushings\` | Venom HPF \`97a Barrel BS / 93a Barrel RS\` | **MEASURED** | Rider spec |
| \`deck / trucks / wheels\` | Shangang 254 (20" inner WB), ZM-1 55°/20° (100/110 mm), La Paulade 80mm 76a 65mm | **MEASURED** | Riot Truck DB + Shangang + Rider spec |
| \`windX, windZ, rhoAir\` | Per-run ERA5 archive (Metcalf \`-1.43 m/s\` headwind; HWY 35 \`+0.30 m/s\` tailwind) | **MEASURED** | Open-Meteo ERA5 Archive API |

### Fixed \`[ASSUMED]\` Parameters (\`hardware.js ASSUMED_PARAMS\`)
| Parameter | Value | Status | Rationale |
|---|---|---|---|
${assumedRows}

### Fitted Parameters (Only 7 Identifiable Scalars Across 2 Orthogonal Stages!)
- **Stage 1 (HWY 35 Coast-Downs & Sweepers, ${stage1Tasks.length} segments, ${WARMUP_S}s warm-up):** loss \`${stage1.baseline.loss.toFixed(3)} -> ${stage1.best.loss.toFixed(3)}\` (${stage1.evals} evals)
  - \`tuckCdA = ${stage1.params.tuckCdA.toFixed(4)} m²\`, \`standCdA = ${stage1.params.standCdA.toFixed(4)} m²\`, \`crr = ${stage1.params.crr.toFixed(5)}\`
- **Stage 2 (Metcalf Train Slide Episodes, ${stage2Tasks.length} segments, ${WARMUP_S}s warm-up, Stage 1 locked):** loss \`${stage2.baseline.loss.toFixed(3)} -> ${stage2.best.loss.toFixed(3)}\` (${stage2.evals} evals)
  - \`muPeak = ${stage2.params.muPeak.toFixed(4)}\`, \`muSlideBase = ${stage2.params.muSlideBase.toFixed(4)}\`, \`speedHalfV = ${stage2.params.speedHalfV.toFixed(2)} m/s\`, \`gloveMaxFrac = ${(stage2.params.gloveMaxFrac * 100).toFixed(1)}% BW\`

## 3. Full-Descent & Blind Held-Out Cross-Validation (With Historic ERA5 Wind)

| Stage / Run | Loss | Pos RMSE | Lat RMSE | Speed RMSE | LatG RMSE | LonG RMSE | Slip RMSE | Slide Mean \`|Sim|/|Real|\` | Tilt RMSE | Peak Glove | Peak Wheel ΔT | Off-Road |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
${baseHwy.map((r) => row(`Baseline HWY 35 ${r.id}`, r.metrics, r.loss)).join('\n')}
${baseMetcalf.map((r) => row(`Baseline Metcalf ${r.id}`, r.metrics, r.loss)).join('\n')}
${calHwy.map((r) => row(`Calibrated HWY 35 ${r.id}`, r.metrics, r.loss)).join('\n')}
${calMetcalf.slice(0, 2).map((r) => row(`Calibrated Metcalf train ${r.id}`, r.metrics, r.loss)).join('\n')}
${row(`**BLIND HELD-OUT Metcalf ${metcalf[2].id}**`, calMetcalf[2].metrics, calMetcalf[2].loss)}
${optHwy ? row(`**OPEN-LOOP CEM HWY 35 ${hwy[0].id} (0 feedback, ${hwy[0].durationS.toFixed(0)}s)**`, optHwy.result.metrics, optHwy.result.loss) : ''}
${row(`**OPEN-LOOP CEM Metcalf ${metcalf[0].id} (0 feedback, ${metcalf[0].durationS.toFixed(0)}s)**`, optMetcalf.result.metrics, optMetcalf.result.loss)}

## 4. Per-Episode Metcalf Slide Verification (Proving Real Dynamic Drifting, Glove Offload & Wheel Heating!)

### A. Metcalf \`8630e531\` — Isolated Warm-Up Episodes (\`${WARMUP_S}s\` Pre-Roll, Calibrated)
| Ep | Real Window | Peak Slip Real | Peak Slip Sim | Mean \`|Slip|\` Real | Mean \`|Slip|\` Sim | Peak Glove | Peak Rear ΔT | Speed Scrub (Real -> Sim) | Seg Loss |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
${calIsoEps0.map(epRow).join('\n')}

### B. Metcalf \`564e3f38\` (**BLIND HELD-OUT**) — Isolated Warm-Up Episodes (\`${WARMUP_S}s\` Pre-Roll)
| Ep | Real Window | Peak Slip Real | Peak Slip Sim | Mean \`|Slip|\` Real | Mean \`|Slip|\` Sim | Peak Glove | Peak Rear ΔT | Speed Scrub (Real -> Sim) | Seg Loss |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
${calIsoEpsHeld.map(epRow).join('\n')}

### C. Metcalf \`8630e531\` — Full 114 s 100% Open-Loop CEM Trace
| Ep | Real Window | Peak Slip Real | Peak Slip Sim | Mean \`|Slip|\` Real | Mean \`|Slip|\` Sim | Peak Glove | Peak Rear ΔT | Speed Scrub (Real -> Sim) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
${fullRunEps0.map(epRow).join('\n')}

## 5. Glove-Down Tripod & Effort Bounds (Metcalf \`8630e531\` Open-Loop CEM)

- Fitted max glove weight share (\`gloveMaxFrac\`): **${(cal.params.gloveMaxFrac * 100).toFixed(1)}% BW** (fixed \`[ASSUMED]\` UHMW puck friction \`gloveMu = ${cal.params.gloveMu.toFixed(2)}\`)
- Active glove contact: **${gloveSamples.length}/${optMetcalf.result.trace.length} samples (${(100 * gloveSamples.length / Math.max(1, optMetcalf.result.trace.length)).toFixed(1)}%)**, mean when planted **${meanGlovePct.toFixed(1)}% BW**, peak **${maxGloveN.toFixed(0)} N (${(maxGloveN / (cal.params.riderMass * 9.81) * 100).toFixed(1)}% BW)**
- Peak wheel surface heating: **+${optMetcalf.result.metrics.maxWheelTempC}°C** · Peak leg/core power: **${optMetcalf.result.metrics.maxPowerW} W** · Min energy reserve: **${optMetcalf.result.metrics.minEnergy}**
`;
writeFileSync(reportPath, md, 'utf8');
console.log(`  Wrote empirical Sim2.5 report -> ${reportPath}`);
