import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRESETS } from '../../site/v3/game/skater/hardware.js';
import { loadTrackCourse, loadRuns, evalRollout, loadHistoricWind, envForRun } from '../../tools/calibration/loss.mjs';
import { extractSlideEpisodes } from '../../tools/calibration/segments.mjs';
import { makeTrackingPilot, seedKnotsFromPilot, tapeProvider } from '../../tools/calibration/fit_run.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const MAIN_ROOT = ROOT.includes('_worktrees') ? resolve(ROOT, '..', '..') : ROOT;
const DATA_PATH = resolve(MAIN_ROOT, 'data', 'calibration', 'metcalf_runs.json');

test('Metcalf Road calibration pipeline loads 1m LiDAR track and reproduces real 20s segment bit-exactly open-loop', (t) => {
  if (!existsSync(DATA_PATH)) {
    t.skip('local gitignored data/calibration/metcalf_runs.json not present');
    return;
  }
  const course = loadTrackCourse('san-jose-r4w');
  assert.ok(course.lengthM > 1100 && course.lengthM < 1200, `Metcalf Rd length ${course.lengthM}`);
  const aligned = loadRuns(course, 'metcalf_runs.json')[0];
  const envOpts = envForRun(loadHistoricWind(), aligned.id);

  // Seed a 20s high-speed section (t=15..35s, hitting 56 km/h + first major corner drift!)
  const seed = seedKnotsFromPilot(course, aligned, { hardware: PRESETS.ryan_zm1, envOpts, tStart: 15, tEnd: 35 });
  // Replay 100% OPEN-LOOP (ZERO feedback!) via recorded PoseIntent tape
  const openLoop = evalRollout(course, aligned, tapeProvider(seed.tape), {
    hardware: PRESETS.ryan_zm1, envOpts, tStart: 15, tEnd: 35,
  });

  // Bit-exact match between seeded rollout and zero-feedback open-loop tape playback!
  assert.equal(openLoop.loss, seed.pilotResult.loss);
  assert.ok(openLoop.metrics.posRmseM < 12, `expected <12m pos RMSE on 15..35s Metcalf Rd, got ${openLoop.metrics.posRmseM}m`);
  assert.ok(openLoop.metrics.offRoadPct < 10, `expected the ride on the road, got ${openLoop.metrics.offRoadPct}% off it`);
  assert.ok(openLoop.metrics.latRmseM < 4.5, `expected <4.5m lateral RMSE, got ${openLoop.metrics.latRmseM}m`);
  assert.ok(openLoop.metrics.speedRmseKmh < 8.5, `expected <8.5 km/h speed RMSE, got ${openLoop.metrics.speedRmseKmh}`);

  // Warm-up pre-roll slide episode verification: [tStart, tScoreStart) settles contact cleanly before scoring!
  const eps = extractSlideEpisodes(aligned, { warmupS: 1.5 });
  assert.ok(eps.length >= 6, `expected >=6 Metcalf slide episodes, got ${eps.length}`);
  const ep = eps[1]; // t=28.0..28.4s pre-drift
  const segRes = evalRollout(course, aligned, makeTrackingPilot(course, aligned), {
    hardware: PRESETS.ryan_zm1, envOpts, tStart: ep.tStart, tScoreStart: ep.tScoreStart, tEnd: ep.tEnd, recordTrace: true,
  });
  assert.ok(segRes.trace[0].t >= ep.tScoreStart - 0.05, 'trace must exclude warm-up pre-roll ticks');
  assert.ok(segRes.metrics.maxAbsSlipSim > 13, `expected real drift >13 deg on Metcalf Ep2 (recorded: 27; 16.8 before the axles and measures of real boards), got ${segRes.metrics.maxAbsSlipSim}`);
  assert.ok(segRes.metrics.maxGloveN > 50, `expected real glove offload >50 N on Metcalf Ep2, got ${segRes.metrics.maxGloveN}`);
});
