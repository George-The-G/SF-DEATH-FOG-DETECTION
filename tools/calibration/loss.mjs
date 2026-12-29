/* Multi-channel telemetry loss function & headless Node rollout evaluator for real r4wrun.com downhill runs.
   Loads any built Death Fog track (site/v3/game/tracks/<id>/roads.bin + routes.json) and evaluates sim2
   against projected 25 Hz GPS + board-IMU telemetry (data/calibration/metcalf_runs.json). */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { smoothCourse } from './smooth_road.mjs';
import { parseRoads, createRoadSurface } from '../../site/v3/game/world/roads.js';
import { createSim2 } from '../../site/v3/game/skater/sim2.js';
import { PRESETS } from '../../site/v3/game/skater/hardware.js';
import { wrap, clamp, atan2, cos, sin } from '../../site/v3/game/core/dmath.js';
import { addForces, labelPhases, canScore } from './validity.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const MAIN_ROOT = ROOT.includes('_worktrees') ? resolve(ROOT, '..', '..') : ROOT;

// @sec: historic weather & track road loader
/** Load Open-Meteo ERA5 historic wind & air-density conditions per run ID from data/calibration/historic_wind.json. */
export function loadHistoricWind() {
  const p = resolve(MAIN_ROOT, 'data', 'calibration', 'historic_wind.json');
  if (!existsSync(p)) return {};
  try {
    return JSON.parse(readFileSync(p, 'utf8')).runs || {};
  } catch {
    return {};
  }
}

/** Extract board_sim envOpts `{ windX, windZ, rhoAir, airC }` for a given run ID (falls back cleanly to still ISA air). */
export function envForRun(windMap, runId) {
  const w = windMap && windMap[runId];
  if (!w) return { windX: 0, windZ: 0, rhoAir: 1.225, airC: 20 };
  return { windX: w.windX ?? 0, windZ: w.windZ ?? 0, rhoAir: w.rhoAir ?? 1.225, airC: w.tempC ?? 20 };
}

/** Load a Death Fog track's road surface & route polyline for headless Node simulation. `smooth` is how many metres its
    joints are smoothed over (smooth_road.mjs); 0 leaves the flat pieces the game rides on. */
export function loadTrackCourse(trackId = 'san-jose-r4w', { smooth = 1.5, route = '' } = {}) {
  const tdir = resolve(ROOT, 'site', 'v3', 'game', 'tracks', trackId);
  const bin = readFileSync(resolve(tdir, 'roads.bin'));
  const ab = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
  const graph = parseRoads(ab);
  const surf = createRoadSurface(graph);
  const routes = JSON.parse(readFileSync(resolve(tdir, 'routes.json'), 'utf8')).routes;
  const poly = (routes.find((r) => r.id === route) || routes[0]).poly; // [[x, y, z], ...]
  const { x0, y0 } = JSON.parse(readFileSync(resolve(tdir, 'meta.json'), 'utf8')); // the level's zero point, UTM metres

  // Precompute arc lengths & unit tangents along route polyline for fast off-road fallback & projection
  const n = poly.length;
  const arc = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const dx = poly[i][0] - poly[i - 1][0];
    const dz = poly[i][2] - poly[i - 1][2];
    arc[i] = arc[i - 1] + Math.hypot(dx, dz);
  }

  /** Nearest point on route polyline (used as smooth fallback if a trial rollout drifts past the 3.7m shoulder). */
  function projectRoute(x, z) {
    let bestD2 = 1e18, bestS = 0, bestLat = 0, bestY = poly[0][1], bestGx = 0, bestGz = 0;
    for (let i = 0; i < n - 1; i++) {
      const ax = poly[i][0], ay = poly[i][1], az = poly[i][2];
      const dx = poly[i + 1][0] - ax, dy = poly[i + 1][1] - ay, dz = poly[i + 1][2] - az;
      const l2 = dx * dx + dz * dz || 1e-9;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
      const px = ax + t * dx, pz = az + t * dz;
      const ex = x - px, ez = z - pz;
      const d2 = ex * ex + ez * ez;
      if (d2 < bestD2) {
        bestD2 = d2;
        const L = Math.sqrt(l2);
        const tx = dx / L, tz = dz / L;
        bestS = arc[i] + t * L;
        bestLat = ex * (-tz) + ez * tx; // + right of travel
        bestY = ay + t * dy;
        const grade = dy / L;
        bestGx = grade * tx;
        bestGz = grade * tz;
      }
    }
    return { s: bestS, lat: bestLat, y: bestY, gx: bestGx, gz: bestGz, dist: Math.sqrt(bestD2) };
  }

  function at(x, z, vx = 0, vz = 0) {
    const hit = surf.at(x, z);
    if (hit && hit.found) {
      return { y: hit.y, gx: hit.gx, gz: hit.gz, lift: 0, onRoad: hit.onRoad, s: hit.s, lat: hit.lat };
    }
    const pr = projectRoute(x, z);
    return { y: pr.y, gx: pr.gx, gz: pr.gz, lift: 0, onRoad: false, s: pr.s, lat: pr.lat };
  }

  function y(x, z) {
    const hit = surf.at(x, z);
    if (hit && hit.found) return hit.y;
    return projectRoute(x, z).y;
  }

  const course = { trackId, zero: [x0, y0], graph, surf, poly, arc, lengthM: arc[n - 1], at, y, projectRoute };
  return smooth > 0 ? smoothCourse(course, smooth) : course;
}

/** The runs of a recordings file (import_r4w.py) with their positions in `course`'s metres. A level's zero point is the corner
    of its land, so it moves when a rebuild changes how much land it has; the file says which zero point it was made with. */
export function placeRuns(course, file) {
  const dx = file.origin[0] - course.zero[0], dz = course.zero[1] - file.origin[1];
  return file.runs.map((run) => ({ ...run, samples: run.samples.map((p) => ({ ...p, x: p.x + dx, z: p.z + dz })) }));
}

/** Load data/calibration/<name>, placed on `course` and aligned to its road. */
export function loadRuns(course, name) {
  return placeRuns(course, JSON.parse(readFileSync(resolve(MAIN_ROOT, 'data', 'calibration', name), 'utf8'))).map((r) => alignRunToRoad(course, r));
}

/** Prepare a real r4wrun activity for simulation on `course`:
    Removes constant consumer-GPS lateral bias (~2-3m vs OSM centerline) onto the paved asphalt corridor
    while preserving 100% of cornering trajectories, curvature, speeds, and IMU channels.
    How far a sample is from the road is measured here: the `s` and `lat` in the file belong to the road of the day it was made. */
export function alignRunToRoad(course, run, { maxHalfW = 3.3 } = {}) {
  const [i0, i1] = run.activeWindow;
  const raw = run.samples.slice(i0, i1 + 1).map((p) => {
    const pr = course.projectRoute(p.x, p.z);
    return { ...p, s: pr.s, lat: pr.lat, dist: pr.dist };
  });
  const away = raw.map((p) => p.dist).sort((a, b) => a - b)[raw.length >> 1];
  if (!(away < 15)) throw new Error(`run ${run.id} is not on ${course.trackId}: the middle sample is ${Math.round(away)} m from the road`);
  // Compute median lateral offset of active GPS samples vs OSM route centerline
  const lats = raw.map((p) => p.lat).sort((a, b) => a - b);
  const medLat = lats[lats.length >> 1] || 0;
  // Estimate typical CA right-lane bias ~1.0m, subtract excess constant GNSS datum offset so target stays on real asphalt
  const gpsLatBias = medLat - clamp(medLat, -1.2, 1.2);

  // Precompute aligned (x, z, s, lat, h, speed, lonG, latG, slipDeg, tiltDeg, bankDeg) samples
  const samples = raw.map((p) => {
    // Shift point perpendicular to road by -gpsLatBias (keeping arc s & true corner lines intact!)
    // Reconstruct right normal from heading or local route segment
    const ch = Math.cos(p.h), sh = Math.sin(p.h);
    const rx = -sh, rz = ch;
    const xAdj = p.x - rx * gpsLatBias;
    const zAdj = p.z - rz * gpsLatBias;
    const q = course.at(xAdj, zAdj);
    const bankDeg = Math.atan(-q.gx * sh + q.gz * ch) * (180 / Math.PI);
    return {
      t: p.t - raw[0].t,
      tOrig: p.t,
      x: xAdj,
      z: zAdj,
      y: q.y,
      s: p.s,
      lat: p.lat - gpsLatBias,
      h: p.h,
      speed: p.speed,
      // Convert r4wrun LEFT-positive IMU channels into sim2 RIGHT-positive frame for clean comparison!
      lonG: p.lonG,
      latG: -p.latG,       // + right (matching sim2.telemetry().latG!)
      slipDeg: -p.slipDeg, // + nose right (r4w.slide.slipLeftPositive === true!)
      tiltDeg: -p.tiltDeg, // + right edge down relative to gravity (matching sim2.telemetry().tiltWorldDeg!)
      bankDeg,
    };
  });

  // Smooth heading from aligned positions to eliminate 25 Hz GPS heading jitter
  for (let i = 0; i < samples.length; i++) {
    const a = samples[Math.max(0, i - 3)];
    const b = samples[Math.min(samples.length - 1, i + 3)];
    const dx = b.x - a.x, dz = b.z - a.z;
    if (dx * dx + dz * dz > 0.25) samples[i].h = atan2(dz, dx);
  }

  // Estimate constant static phone-on-deck IMU roll mount offset (`tiltBiasDeg`):
  // On straight low-G samples where true deck roll ~ 0, sim tiltWorldDeg = -bankDeg, so static phone bias = median(tiltDeg + bankDeg).
  const straightResiduals = [];
  for (const p of samples) {
    if (Math.abs(p.latG) < 0.12 && Math.abs(p.slipDeg) < 8 && p.speed > 5) {
      straightResiduals.push(p.tiltDeg + p.bankDeg);
    }
  }
  straightResiduals.sort((a, b) => a - b);
  const rawBias = straightResiduals.length >= 15 ? straightResiduals[straightResiduals.length >> 1] : 0;
  const tiltBiasDeg = clamp(rawBias, -4.5, 4.5);

  labelPhases(addForces(course, samples));

  return { id: run.id, gpsLatBias, tiltBiasDeg, durationS: samples[samples.length - 1].t, samples };
}

/** Linearly interpolate a target sample at arbitrary time t (s) in an aligned run. */
export function sampleAtTime(samples, t) {
  if (t <= samples[0].t) return samples[0];
  const last = samples[samples.length - 1];
  if (t >= last.t) return last;
  // Binary search
  let lo = 0, hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= t) lo = mid; else hi = mid;
  }
  const a = samples[lo], b = samples[hi];
  const f = (t - a.t) / Math.max(1e-6, b.t - a.t);
  return {
    t,
    x: a.x + (b.x - a.x) * f,
    z: a.z + (b.z - a.z) * f,
    y: a.y + (b.y - a.y) * f,
    s: a.s + (b.s - a.s) * f,
    lat: a.lat + (b.lat - a.lat) * f,
    h: wrap(a.h + wrap(b.h - a.h) * f),
    speed: a.speed + (b.speed - a.speed) * f,
    lonG: a.lonG + (b.lonG - a.lonG) * f,
    latG: a.latG + (b.latG - a.latG) * f,
    slipDeg: a.slipDeg + (b.slipDeg - a.slipDeg) * f,
    tiltDeg: a.tiltDeg + (b.tiltDeg - a.tiltDeg) * f,
    bankDeg: a.bankDeg + (b.bankDeg - a.bankDeg) * f,
    foreG: a.foreG + (b.foreG - a.foreG) * f,
    sideG: a.sideG + (b.sideG - a.sideG) * f,
    phase: f < 0.5 ? a.phase : b.phase,
  };
}

/** Default multi-channel loss weights matching physical units and telemetry reliability. */
export const DEFAULT_WEIGHTS = Object.freeze({
  pos: 1.0,       // (m / 3.0m)^2
  speed: 1.2,     // (m/s / 1.5 m/s)^2
  latG: 1.5,      // (g / 0.25g)^2
  lonG: 1.0,      // (g / 0.25g)^2
  slip: 1.2,      // (deg / 12 deg)^2
  tilt: 0.7,      // (deg / 5 deg)^2
  smooth: 0.08,   // control smoothness penalty on |du/dt|^2
});

/** Evaluate a scripted or policy-driven sim2 rollout against an aligned real run over [tStart, tEnd].
    Supports an optional warm-up pre-roll window [tStart, tScoreStart) during which ground contact, tire relaxation,
    deck roll, and rider crouch settle cleanly with ZERO loss/metrics/trace recorded (eliminates t=0 spawn impulse noise!).
    intentProvider(t, sim, targetNow, alignedRun) -> PoseIntent.
    Each channel is judged only where the recording is valid for it (validity.mjs), with forward and side g in sim2's terms.
    Returns { loss, endState, metrics, trace? }. */
export function evalRollout(course, alignedRun, intentProvider, {
  hardware = PRESETS.ryan_zm1,
  riderOpts = {},
  tStart = 0,
  tScoreStart = null,
  tEnd = null,
  weights = DEFAULT_WEIGHTS,
  recordTrace = false,
  removeTiltBias = true,
  initState = null,
  envOpts = {},
} = {}) {
  const samples = alignedRun.samples;
  const endT = Math.min(tEnd ?? alignedRun.durationS, alignedRun.durationS);
  const scoreStartT = tScoreStart != null ? Math.max(tStart, Math.min(tScoreStart, endT - 0.1)) : tStart;
  const tiltBias = removeTiltBias ? (alignedRun.tiltBiasDeg || 0) : 0;
  const sim = createSim2(course, { hardware, ...riderOpts });

  if (initState) {
    sim.load(initState);
  } else {
    const p0 = sampleAtTime(samples, tStart);
    sim.place(p0.x, p0.z, p0.h, Math.max(1.5, p0.speed), 0.72);
  }

  const DT = 1 / 60;
  const nTicks = Math.max(1, Math.round((endT - tStart) / DT));
  let sumPos2 = 0, sumLat2 = 0, sumS2 = 0, sumSpd2 = 0, sumLatG2 = 0, sumLonG2 = 0, sumSlip2 = 0, sumTilt2 = 0;
  let sumSlideSlip2 = 0, sumSlideAbsReal = 0, sumSlideAbsSim = 0, nSlide = 0;
  let sumSmooth2 = 0, nScoreTicks = 0, maxPowerW = 0, minEnergy = 1, offRoadTicks = 0;
  let maxAbsSlipSim = 0, maxAbsSlipReal = 0, maxGloveN = 0, maxWheelTempC = 0;
  let prevU = null;
  let nEval = 0;
  const nOf = { pos: 0, speed: 0, foreG: 0, sideG: 0, slip: 0, tilt: 0 }; // samples each channel was judged on
  const trace = recordTrace ? [] : null;

  for (let k = 0; k < nTicks; k++) {
    const t = tStart + k * DT;
    const scoring = t >= scoreStartT - 1e-6;
    const ref = sampleAtTime(samples, t);
    const u = intentProvider(t, sim, ref, alignedRun);
    if (prevU && scoring) {
      const dl = (u.leanTarget ?? 0) - (prevU.leanTarget ?? 0);
      const dh = (u.heightTarget ?? 0.65) - (prevU.heightTarget ?? 0.65);
      const dt = (u.twistTarget ?? 0) - (prevU.twistTarget ?? 0);
      const dk = (u.kickUrgency ?? 0) - (prevU.kickUrgency ?? 0);
      sumSmooth2 += (dl * dl + dh * dh + dt * dt + dk * dk) * 3600;
    }
    prevU = u;

    sim.stepIntent(u, envOpts);
    if (!scoring) continue;
    nScoreTicks++;
    const tel = sim.telemetry();
    maxPowerW = Math.max(maxPowerW, tel.powerW);
    minEnergy = Math.min(minEnergy, tel.energy);
    maxGloveN = Math.max(maxGloveN, tel.gloveLoad);
    const rearTemp = Math.max(tel.wheelTemps[2] || 0, tel.wheelTemps[3] || 0);
    maxWheelTempC = Math.max(maxWheelTempC, rearTemp, tel.wheelTemps[0] || 0, tel.wheelTemps[1] || 0);

    // Evaluate at 20 Hz (every 3 ticks) for fast & clean alignment with 25 Hz telemetry
    if (k % 3 === 0) {
      const dx = tel.x - ref.x, dz = tel.z - ref.z;
      const pos2 = dx * dx + dz * dz;
      const pr = course.projectRoute(tel.x, tel.z);
      if (Math.abs(pr.lat) > 4.2) offRoadTicks++;
      const dS = pr.s - ref.s;
      const dLat = pr.lat - ref.lat;
      const dSpd = tel.speedMs - ref.speed;
      const dLatG = tel.latG - ref.sideG;
      const dLonG = tel.lonG - ref.foreG;
      // Shortest signed slip angle difference in degrees
      let dSlip = tel.slipDeg - ref.slipDeg;
      while (dSlip > 180) dSlip -= 360;
      while (dSlip < -180) dSlip += 360;
      const refTiltAdj = ref.tiltDeg - tiltBias;
      const dTilt = tel.tiltWorldDeg - refTiltAdj;

      const ok = (channel) => canScore(ref.phase, channel) && ++nOf[channel] > 0;
      if (ok('pos')) {
        sumPos2 += pos2;
        sumS2 += dS * dS;
        sumLat2 += dLat * dLat;
      }
      if (ok('speed')) sumSpd2 += dSpd * dSpd;
      if (ok('sideG')) sumLatG2 += dLatG * dLatG;
      if (ok('foreG')) sumLonG2 += dLonG * dLonG;
      if (ok('slip')) sumSlip2 += dSlip * dSlip;
      if (ok('tilt')) sumTilt2 += dTilt * dTilt;
      maxAbsSlipSim = Math.max(maxAbsSlipSim, Math.abs(tel.slipDeg));
      maxAbsSlipReal = Math.max(maxAbsSlipReal, Math.abs(ref.slipDeg));
      if (Math.abs(ref.slipDeg) > 15) {
        sumSlideSlip2 += dSlip * dSlip;
        sumSlideAbsReal += Math.abs(ref.slipDeg);
        sumSlideAbsSim += Math.abs(tel.slipDeg);
        nSlide++;
      }
      nEval++;

      if (recordTrace) {
        trace.push({
          t: Number(t.toFixed(3)),
          x: Number(tel.x.toFixed(2)),
          y: Number(tel.y.toFixed(2)),
          z: Number(tel.z.toFixed(2)),
          h: Number(tel.h.toFixed(4)),
          psi: Number(tel.psi.toFixed(4)),
          rx: Number(ref.x.toFixed(2)),
          rz: Number(ref.z.toFixed(2)),
          spdSim: Number(tel.speedKmh.toFixed(2)),
          spdReal: Number((ref.speed * 3.6).toFixed(2)),
          latGSim: Number(tel.latG.toFixed(3)),
          latGReal: Number(ref.sideG.toFixed(3)),
          lonGSim: Number(tel.lonG.toFixed(3)),
          lonGReal: Number(ref.foreG.toFixed(3)),
          phase: ref.phase,
          slipSim: Number(tel.slipDeg.toFixed(2)),
          slipReal: Number(ref.slipDeg.toFixed(2)),
          tiltSim: Number(tel.tiltWorldDeg.toFixed(2)),
          tiltReal: Number(refTiltAdj.toFixed(2)),
          deckRoll: Number(tel.tiltDeg.toFixed(2)),
          bankDeg: Number(tel.bankDeg.toFixed(2)),
          hCom: Number(tel.hCom.toFixed(3)),
          yOut: Number((tel.yOut || 0).toFixed(3)),
          thetaLatDeg: Number(tel.thetaLatDeg.toFixed(1)),
          gloveN: Number(tel.gloveLoad.toFixed(0)),
          rearTempC: Number(rearTemp.toFixed(2)),
          cda: Number(tel.cda.toFixed(3)),
          u: [
            Number((u.leanTarget ?? 0).toFixed(3)),
            Number((u.heightTarget ?? 0.65).toFixed(3)),
            Number((u.foreAftTarget ?? 0.12).toFixed(3)),
            Number((u.twistTarget ?? 0).toFixed(3)),
            Number((u.gloveIntent ?? 0).toFixed(3)),
            Number((u.kickUrgency ?? 0).toFixed(3)),
          ],
        });
      }
    }
  }

  const rms = (sum, channel) => Math.sqrt(sum / Math.max(1, nOf[channel]));
  const posRmseM = rms(sumPos2, 'pos');
  const sRmseM = rms(sumS2, 'pos');
  const latRmseM = rms(sumLat2, 'pos');
  const speedRmseMs = rms(sumSpd2, 'speed');
  const latGRmse = rms(sumLatG2, 'sideG');
  const lonGRmse = rms(sumLonG2, 'foreG');
  const slipRmseDeg = rms(sumSlip2, 'slip');
  const tiltRmseDeg = rms(sumTilt2, 'tilt');
  const slideSlipRmseDeg = nSlide > 0 ? Math.sqrt(sumSlideSlip2 / nSlide) : 0;
  const smoothPen = (sumSmooth2 / Math.max(1, nScoreTicks)) * 0.01;

  const loss =
    weights.pos * (posRmseM / 3.0) * (posRmseM / 3.0) +
    weights.speed * (speedRmseMs / 1.5) * (speedRmseMs / 1.5) +
    weights.latG * (latGRmse / 0.25) * (latGRmse / 0.25) +
    weights.lonG * (lonGRmse / 0.25) * (lonGRmse / 0.25) +
    weights.slip * (slipRmseDeg / 12.0) * (slipRmseDeg / 12.0) +
    weights.tilt * (tiltRmseDeg / 5.0) * (tiltRmseDeg / 5.0) +
    weights.smooth * smoothPen;

  return {
    loss,
    endState: sim.save(),
    metrics: {
      posRmseM: Number(posRmseM.toFixed(2)),
      sRmseM: Number(sRmseM.toFixed(2)),
      latRmseM: Number(latRmseM.toFixed(2)),
      speedRmseKmh: Number((speedRmseMs * 3.6).toFixed(2)),
      latGRmse: Number(latGRmse.toFixed(3)),
      lonGRmse: Number(lonGRmse.toFixed(3)),
      slipRmseDeg: Number(slipRmseDeg.toFixed(2)),
      slideSlipRmseDeg: Number(slideSlipRmseDeg.toFixed(2)),
      meanAbsSlipReal: nSlide > 0 ? Number((sumSlideAbsReal / nSlide).toFixed(1)) : 0,
      meanAbsSlipSim: nSlide > 0 ? Number((sumSlideAbsSim / nSlide).toFixed(1)) : 0,
      maxAbsSlipReal: Number(maxAbsSlipReal.toFixed(1)),
      maxAbsSlipSim: Number(maxAbsSlipSim.toFixed(1)),
      tiltRmseDeg: Number(tiltRmseDeg.toFixed(2)),
      judgedPct: Math.round((100 * nOf.speed) / Math.max(1, nEval)),
      offRoadPct: Number(((100 * offRoadTicks) / Math.max(1, nEval)).toFixed(1)),
      maxGloveN: Math.round(maxGloveN),
      maxWheelTempC: Number(maxWheelTempC.toFixed(2)),
      maxPowerW: Math.round(maxPowerW),
      minEnergy: Number(minEnergy.toFixed(3)),
    },
    trace,
  };
}
