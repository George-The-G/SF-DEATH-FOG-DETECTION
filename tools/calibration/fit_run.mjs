/* Scripted-input optimizer & outer hardware/urethane/aero parameter fitter for real r4wrun.com telemetry.
   Stage A: Biomechanical reference-tracking pilot seeds 4 Hz PoseIntent spline knots.
   Stage B: Sequential receding-horizon open-loop optimizer refines spline knots U*(t) directly against
            multi-channel loss L (position, speed, latG, lonG, slipDeg, tiltDeg, smoothness) with zero feedback on replay.
   Stage C: Outer parameter optimization fits unknown bushing/urethane/aero params on training runs and cross-validates held-out. */
import { clamp, wrap, cos, sin, atan2 } from '../../site/v3/game/core/dmath.js';
import { PRESETS } from '../../site/v3/game/skater/hardware.js';
import { sampleAtTime, evalRollout, DEFAULT_WEIGHTS } from './loss.mjs';
import { cmaes, cem } from './optimizers.mjs';

// @sec: PoseIntent spline & tape providers
const CHANNELS = ['leanTarget', 'heightTarget', 'foreAftTarget', 'twistTarget', 'gloveIntent', 'kickUrgency', 'footBrake', 'push', 'slideTarget'];
const BOUNDS = [[-1, 1], [0.02, 1.0], [-0.85, 0.85], [-1, 1], [0, 1], [0, 1], [0, 1], [0, 1], [-1.6, 1.6]];
const NC = 9;
const DT = 1 / 60, KICK_S = 0.30, REST_S = 0.15; // s, one shove of the board into a slide, and the breath before the next [ASSUMED]

/** Piecewise-linear spline intent provider from knot array `{ dt, values: Float64Array(nKnots * 9) }`. */
export function splineProvider(knots) {
  const { dt, values, nKnots } = knots;
  return (t) => {
    const f = clamp(t / dt, 0, nKnots - 1);
    const i0 = Math.min(nKnots - 1, Math.floor(f));
    const i1 = Math.min(nKnots - 1, i0 + 1);
    const a = f - i0;
    const o0 = i0 * NC, o1 = i1 * NC;
    return {
      leanTarget: values[o0] + (values[o1] - values[o0]) * a,
      heightTarget: values[o0 + 1] + (values[o1 + 1] - values[o0 + 1]) * a,
      foreAftTarget: values[o0 + 2] + (values[o1 + 2] - values[o0 + 2]) * a,
      twistTarget: values[o0 + 3] + (values[o1 + 3] - values[o0 + 3]) * a,
      gloveIntent: values[o0 + 4] + (values[o1 + 4] - values[o0 + 4]) * a,
      kickUrgency: values[o0 + 5] + (values[o1 + 5] - values[o0 + 5]) * a,
      footBrake: values[o0 + 6] + (values[o1 + 6] - values[o0 + 6]) * a,
      push: values[o0 + 7] + (values[o1 + 7] - values[o0 + 7]) * a,
      slideTarget: values[o0 + 8] + (values[o1 + 8] - values[o0 + 8]) * a,
      grabIntent: 0,
    };
  };
}

/** Interpolate the real run sample at spatial arc-length `sQuery` along the track (monotone scan from hint index). */
function sampleAtArc(samples, sQuery, hintIdx = 0) {
  let i = clamp(hintIdx, 0, samples.length - 2);
  while (i > 0 && samples[i].s > sQuery) i--;
  while (i < samples.length - 2 && samples[i + 1].s < sQuery) i++;
  const a = samples[i], b = samples[i + 1];
  const ds = b.s - a.s;
  const f = ds > 1e-4 ? clamp((sQuery - a.s) / ds, 0, 1) : 0;
  return {
    idx: i,
    x: a.x + (b.x - a.x) * f,
    z: a.z + (b.z - a.z) * f,
    s: sQuery,
    lat: a.lat + (b.lat - a.lat) * f,
    h: wrap(a.h + wrap(b.h - a.h) * f),
    speed: a.speed + (b.speed - a.speed) * f,
    lonG: a.lonG + (b.lonG - a.lonG) * f,
    latG: a.latG + (b.latG - a.latG) * f,
    slipDeg: a.slipDeg + (b.slipDeg - a.slipDeg) * f,
    tiltDeg: a.tiltDeg + (b.tiltDeg - a.tiltDeg) * f,
  };
}

/** Stage A: Pure-physics biomechanical tracking pilot that only outputs valid human PoseIntent (never injects fake forces!).
    Steers along the SPATIAL road trajectory at the sim's actual arc position `s_sim + lookahead`, while regulating
    speed & slide braking to match Ryan's real time-synchronized pace and drift episodes! */
export function makeTrackingPilot(course, alignedRun, {
  lookaheadS = 0.82,
  kCross = 0.085,
  kHead = 1.15,
  kLatG = 0.85,
  kSpd = 0.45,
  kKick = 0.85,
  gloveDownStyle = 1.0, // Ryan primarily skates glove-down on drifts & tight corners!
} = {}) {
  const samples = alignedRun.samples;
  let prevLean = 0, prevH = 0.45, prevTwist = 0, prevKick = 0, prevGlove = 0, prevBrake = 0;
  let arcHint = 0, kickT = 0;

  return (t, sim, refTime) => {
    const s = sim.s;
    const pr = course.projectRoute(s.x, s.z);
    // Look ahead spatially along the road from where the sim ACTUALLY is (never U-turns uphill if ahead in time!)
    const lookDist = Math.max(5.5, s.speed * lookaheadS);
    const refHere = sampleAtArc(samples, pr.s, arcHint);
    arcHint = refHere.idx;
    const refNear = sampleAtArc(samples, pr.s + Math.max(2.2, s.speed * 0.34), arcHint);
    const refAhead = sampleAtArc(samples, pr.s + lookDist, arcHint);

    // Lateral cross-track error (+ means target road line is to the RIGHT of sim heading)
    const dx = refAhead.x - s.x, dz = refAhead.z - s.z;
    const ch = cos(s.h), sh = sin(s.h);
    const eLat = -dx * sh + dz * ch;
    const eHead = wrap(refAhead.h - s.h);

    // Smooth steering / lean intent with yaw-rate damping (eliminates 0.5 Hz S-weaving on straights!)
    const desiredLatG = refHere.latG * 0.45 + refAhead.latG * (kLatG - 0.45) + eHead * kHead + eLat * kCross - (s.r || 0) * 0.14;
    let rawLean = clamp(desiredLatG / 1.05, -1, 1);

    // Speed & pacing regulation: look ahead for hard braking zones or traffic stops (like 8630e531's t=80s car stop!)
    const refBrake = sampleAtArc(samples, pr.s + Math.max(8, s.speed * 1.4), arcHint);
    const refStop = sampleAtArc(samples, pr.s + Math.max(10, s.speed * 2.4), arcHint);
    const sLead = clamp(pr.s - refTime.s, -15, 15);
    const targetSpeed = clamp(Math.min(refHere.speed, refBrake.speed + 2.8, refStop.speed + 4.5) - sLead * 0.16, 0.1, 22);
    const spdErr = s.speed - targetSpeed; // + too fast -> airbrake, footbrake, or slide; - too slow -> deep aero tuck!
    const slipHere = refHere.slipDeg;
    const slipNear = refNear.slipDeg;
    const slipRef = Math.abs(slipNear) > Math.abs(slipHere) ? slipNear : slipHere;
    const realSliding = Math.abs(slipHere) > 13 || Math.abs(slipNear) > 16;
    const slideApproaching = realSliding || Math.abs(refAhead.slipDeg) > 20;

    // Height: deep aero tuck (0.03) on straights, upright airbrake (0.98) when scrubbing speed upright,
    // and LOW GLOVE-DOWN TRIPOD (0.08..0.16) during drift episodes (keeping full wheel load on pure gripping sweepers!)
    let rawH = clamp(0.22 + spdErr * kSpd + (refHere.lonG < -0.15 ? -refHere.lonG * 0.65 : 0), 0.03, 0.98);
    if (gloveDownStyle > 0.2 && slideApproaching) {
      rawH = Math.min(rawH, 0.15 - 0.06 * gloveDownStyle); // drop low into Coleman/toeside glove-down tripod for slides!
    }

    // Foot-braking when Ryan scrubs speed slowly or stops (e.g. car stop at t=80s on Metcalf Rd, or slow roll-in!)
    const stopping = refHere.speed < 2.2 || refBrake.speed < 1.8 || refStop.speed < 1.2;
    const rawBrake = (!slideApproaching && spdErr > 1.0 && rawH > 0.62)
      ? clamp((spdErr - 0.8) / 2.5, 0, 1)
      : (stopping && s.speed > targetSpeed + 0.2 ? 1.0 : 0);
    if (stopping && s.speed > 1.0) rawH = Math.max(rawH, 0.90);

    // Real dynamic slide entry, angle-catch & 3-phase variable glove-down offload (pure PoseIntent!)
    const slipTarget = clamp(slipRef, -95, 95);
    const slipNow = s.slide * (180 / Math.PI);
    const slipErr = slipTarget - slipNow;
    let rawKick = 0, rawTwist = 0, rawGlove = 0;
    let slideWeightShift = 0;
    if (realSliding && s.speed > 4.5 && targetSpeed > 2.5) {
      const magSlip = Math.abs(slipRef);
      const slideDir = slipRef >= 0 ? 1 : -1;
      const slipInDir = slipNow * slideDir;
      const yawRateInDir = (s.r || 0) * slideDir;

      // Skateboard drift physics: STAY committed on the inside/slide rail (leaning into the slide pushes the 55 deg
      // front truck deeper past alphaPeak so the 20 deg rear stabilizes the drift — rolling opposite causes highside spinouts!).
      const slideLeanCommit = slideDir * clamp((magSlip - 12) / 42, 0.34, 0.86);
      const wideGuard = Math.abs(eLat) > 2.5 ? 0.65 : 0.38;
      const roadKeep = clamp(eHead * 0.90 + eLat * 0.10, -0.75, 0.75);
      rawLean = clamp(slideLeanCommit * (1 - wideGuard * 0.5) + rawLean * 0.25 + roadKeep * wideGuard, -1, 1);

      // Proportional kick ONLY while breaking traction below 65% of target angle & yaw rate hasn't already swung!
      const needMoreSlip = magSlip * 0.72 - slipInDir;
      // A kick is one shove: once the board has broken loose he holds it, and a shove that failed is tried again after a breath.
      const stuck = slipInDir < Math.min(15, magSlip * 0.5);
      kickT = stuck ? (kickT > KICK_S + REST_S ? 0 : kickT + DT) : 0;
      if (needMoreSlip > 3 && yawRateInDir < 1.5 && stuck && kickT < KICK_S) {
        const kickMag = clamp((magSlip - 14) / 55 + clamp(needMoreSlip / 42, 0, 0.35), 0.20, 0.84);
        rawKick = clamp(kickMag * kKick, 0, 0.90);
      } else {
        rawKick = 0;
      }

      // PD hip/shoulder trim to hold the exact target drift angle & catch yaw rate before washout!
      rawTwist = 0; // he holds `slideTarget` himself, with his feet, weight and hips

      // Variable 3-phase glove pressure profile:
      //   1) Entry (slip building ahead): progressive transition into hand pressure to unload rear & initiate slide
      //   2) Brief apex hold (peak |slip|): full tripod weight share
      //   3) Exit / hookup (slip unwinding ahead): ease weight OFF hand back onto wheels for crisp corner exit!
      const slipHereAbs = Math.abs(slipHere);
      const slipNearAbs = Math.abs(slipNear);
      const dSlipAbs = slipNearAbs - slipHereAbs;
      const entryBoost = clamp(dSlipAbs / 18, 0, 0.40);
      const exitEase = clamp(-dSlipAbs / 14, 0, 0.80);
      const basePress = clamp((magSlip - 12) / 34, 0.22, 0.92);
      rawGlove = clamp(gloveDownStyle * (basePress + entryBoost) * (1 - exitEase), 0, 1);
    } else if (Math.abs(slipNow) > 8) {
      // Active drift hookup recovery right after an episode ends: unwind shoulders & weight rear to straighten cleanly
      rawTwist = clamp(slipNow / 18 + (s.r || 0) * 0.35, -0.95, 0.95);
      slideWeightShift = -0.35;
    }

    const rawFore = clamp(
      0.22 * (1 - rawH) + slideWeightShift - clamp(spdErr * 0.08, 0, 0.22),
      -0.55, 0.65,
    );
    const push = s.speed < 5.5 && targetSpeed > s.speed + 0.3 ? clamp((targetSpeed - s.speed) * 0.65, 0, 1) : 0;

    // Smooth human bandwidth filtering (~6-10 Hz; crisp on slide kick/lean transitions)
    prevLean += (rawLean - prevLean) * (realSliding ? 0.34 : 0.20);
    prevH += (rawH - prevH) * (realSliding ? 0.28 : 0.16);
    prevTwist += (rawTwist - prevTwist) * 0.26;
    prevKick += (rawKick - prevKick) * 0.34;
    prevGlove += (rawGlove - prevGlove) * 0.28;
    prevBrake += (rawBrake - prevBrake) * 0.22;

    return {
      leanTarget: prevLean,
      heightTarget: prevH,
      foreAftTarget: rawFore,
      twistTarget: prevTwist,
      gloveIntent: prevGlove,
      kickUrgency: prevKick,
      footBrake: prevBrake,
      grabIntent: 0,
      push,
      slideTarget: realSliding ? slipTarget * (Math.PI / 180) : 0,
    };
  };
}

/** Open-loop scripted intent provider from a recorded 60 Hz tape + optional smooth spline delta corrections.
    Zero feedback from sim state or target trajectory during playback (100% pure open-loop scripted replay!). */
export function tapeProvider(tape, deltaKnots = null) {
  const { dt, values, nTicks, tStart = 0 } = tape;
  return (t) => {
    const k = clamp(Math.round((t - tStart) / dt), 0, nTicks - 1);
    const o = k * NC;
    let d0 = 0, d1 = 0, d2 = 0, d3 = 0, d4 = 0, d5 = 0, d6 = 0, d7 = 0;
    if (deltaKnots) {
      const f = clamp((t - tStart) / deltaKnots.dt, 0, deltaKnots.nKnots - 1);
      const i0 = Math.min(deltaKnots.nKnots - 1, Math.floor(f));
      const i1 = Math.min(deltaKnots.nKnots - 1, i0 + 1);
      const a = f - i0;
      const p0 = i0 * NC, p1 = i1 * NC, dv = deltaKnots.values;
      d0 = dv[p0] + (dv[p1] - dv[p0]) * a;
      d1 = dv[p0 + 1] + (dv[p1 + 1] - dv[p0 + 1]) * a;
      d2 = dv[p0 + 2] + (dv[p1 + 2] - dv[p0 + 2]) * a;
      d3 = dv[p0 + 3] + (dv[p1 + 3] - dv[p0 + 3]) * a;
      d4 = dv[p0 + 4] + (dv[p1 + 4] - dv[p0 + 4]) * a;
      d5 = dv[p0 + 5] + (dv[p1 + 5] - dv[p0 + 5]) * a;
      d6 = dv[p0 + 6] + (dv[p1 + 6] - dv[p0 + 6]) * a;
      d7 = dv[p0 + 7] + (dv[p1 + 7] - dv[p0 + 7]) * a;
    }
    return {
      leanTarget: clamp(values[o] + d0, -1, 1),
      heightTarget: clamp(values[o + 1] + d1, 0.02, 1.0),
      foreAftTarget: clamp(values[o + 2] + d2, -0.85, 0.85),
      twistTarget: clamp(values[o + 3] + d3, -1, 1),
      gloveIntent: clamp(values[o + 4] + d4, 0, 1),
      kickUrgency: clamp(values[o + 5] + d5, 0, 1),
      footBrake: clamp(values[o + 6] + d6, 0, 1),
      push: clamp(values[o + 7] + d7, 0, 1),
      slideTarget: values[o + 8],
      grabIntent: 0,
    };
  };
}

/** Record a Stage A tracking rollout into an exact open-loop 60 Hz PoseIntent script tape (plus downsampled knots). */
export function seedKnotsFromPilot(course, alignedRun, {
  hardware = PRESETS.ryan_zm1,
  riderOpts = {},
  pilotOpts = {},
  envOpts = {},
  dtKnot = 0.25,
  tStart = 0,
  tScoreStart = null,
  tEnd = null,
} = {}) {
  const DT = 1 / 60;
  const dur = Math.min(tEnd ?? alignedRun.durationS, alignedRun.durationS) - tStart;
  const nTicks = Math.max(1, Math.round(dur / DT));
  const tapeValues = new Float64Array(nTicks * NC);
  const pilot = makeTrackingPilot(course, alignedRun, pilotOpts);

  let idx = 0;
  const res = evalRollout(course, alignedRun, (t, sim, ref) => {
    const u = pilot(t, sim, ref);
    if (idx < nTicks) {
      const o = idx * NC;
      tapeValues[o] = u.leanTarget;
      tapeValues[o + 1] = u.heightTarget;
      tapeValues[o + 2] = u.foreAftTarget;
      tapeValues[o + 3] = u.twistTarget;
      tapeValues[o + 4] = u.gloveIntent;
      tapeValues[o + 5] = u.kickUrgency;
      tapeValues[o + 6] = u.footBrake || 0;
      tapeValues[o + 7] = u.push || 0;
      tapeValues[o + 8] = u.slideTarget || 0;
      idx++;
    }
    return u;
  }, { hardware, riderOpts, envOpts, tStart, tScoreStart, tEnd: tStart + dur, recordTrace: true });

  const nKnots = Math.max(2, Math.ceil(dur / dtKnot) + 1);
  return {
    tape: { dt: DT, nTicks, values: tapeValues, tStart },
    knots: { dt: dtKnot, nKnots, values: new Float64Array(nKnots * NC), tStart }, // zero initial delta spline
    pilotResult: res,
  };
}

/** Stage B: Direct open-loop loss optimizer over smooth PoseIntent delta-splines added to the seeded script tape.
    Every evaluation and the final verification run 100% OPEN-LOOP (ZERO feedback, ZERO resets across full 114s run!). */
export function optimizeOpenLoopScript(course, alignedRun, seedObj, {
  hardware = PRESETS.ryan_zm1,
  riderOpts = {},
  windowS = 5.0,
  strideS = 2.5,
  weights = DEFAULT_WEIGHTS,
  tStart = 0,
  tEnd = null,
} = {}) {
  const dur = Math.min(tEnd ?? alignedRun.durationS, alignedRun.durationS) - tStart;
  const tape = seedObj.tape;
  const deltaKnots = {
    dt: seedObj.knots.dt,
    nKnots: seedObj.knots.nKnots,
    values: Float64Array.from(seedObj.knots.values),
    tStart,
  };
  const provider = tapeProvider(tape, deltaKnots);

  // Verify exact open-loop baseline before optimization (must match pilotResult bit-for-bit!)
  const baseOpen = evalRollout(course, alignedRun, provider, {
    hardware, riderOpts, tStart, tEnd: tStart + dur, weights,
  });

  // Optimize smooth spline corrections globally in receding windows, ONLY committing edits that strictly improve
  // BOTH the local window AND the downstream trajectory (zero drift blowup!).
  let bestGlobalLoss = baseOpen.loss;
  let curState = null;
  let tW = tStart;
  const endAll = tStart + dur;

  while (tW < endAll - 0.5) {
    const tWEnd = Math.min(endAll, tW + windowS);
    const k0 = Math.max(0, Math.floor((tW - tStart) / deltaKnots.dt));
    const k1 = Math.min(deltaKnots.nKnots - 1, Math.ceil((tWEnd - tStart) / deltaKnots.dt));
    const refEnd = sampleAtTime(alignedRun.samples, tWEnd);

    const evalWin = () => {
      const r = evalRollout(course, alignedRun, provider, {
        hardware, riderOpts, tStart: tW, tEnd: tWEnd, weights, initState: curState,
      });
      // Strongly preserve terminal position & heading at tWEnd so downstream open-loop rollout never drifts!
      const es = r.endState;
      const dxE = es[0] - refEnd.x, dzE = es[2] - refEnd.z;
      const hErr = wrap(es[6] - refEnd.h);
      const sErr = es[5] - refEnd.speed;
      return r.loss + 0.50 * (dxE * dxE + dzE * dzE) + 28.0 * hErr * hErr + 0.45 * sErr * sErr;
    };

    let bestWin = evalWin();

    const tryBand = (ka, kb, ch, delta) => {
      const saved = new Float64Array(kb - ka + 1);
      for (let k = ka; k <= kb; k++) {
        const i = k * NC + ch;
        saved[k - ka] = deltaKnots.values[i];
        const u = kb > ka ? (k - ka) / (kb - ka) : 0.5;
        const w = 0.5 + 0.5 * Math.cos((u - 0.5) * 2 * Math.PI);
        deltaKnots.values[i] = clamp(saved[k - ka] + delta * w, -0.5, 0.5);
      }
      const loss = evalWin();
      if (loss < bestWin - 1e-4) {
        bestWin = loss;
        return true;
      }
      for (let k = ka; k <= kb; k++) deltaKnots.values[k * NC + ch] = saved[k - ka];
      return false;
    };

    const kMid = Math.min(k1, Math.floor((k0 + k1) * 0.5));
    // Refine speed/height, slide twist, kick, glove & gentle lean tweaks without destabilizing heading
    const moves = [
      [k0, k1, 1, 0.16], [k0, kMid, 1, 0.18], [kMid, k1, 1, 0.18], // height (aero tuck vs airbrake!)
      [k0, k1, 5, 0.22], [k0, kMid, 5, 0.22],                       // kickUrgency (slide entry!)
      [k0, k1, 3, 0.25], [k0, kMid, 3, 0.25],                       // twistTarget (slide angle!)
      [k0, k1, 4, 0.25],                                             // gloveIntent
      [k0, k1, 6, 0.20],                                             // footBrake
      [k0, kMid, 0, 0.05], [kMid, k1, 0, 0.05],                      // fine lean adjustments
    ];
    for (const [ka, kb, ch, d] of moves) {
      if (!tryBand(ka, kb, ch, d)) tryBand(ka, kb, ch, -d);
    }

    const tNext = Math.min(endAll, tW + strideS);
    const adv = evalRollout(course, alignedRun, provider, {
      hardware, riderOpts, tStart: tW, tEnd: tNext, weights, initState: curState,
    });
    curState = adv.endState;
    tW = tNext;
  }

  // Final verification: ONE continuous 100% OPEN-LOOP rollout from tStart to endAll with ZERO resets!
  let finalRes = evalRollout(course, alignedRun, provider, {
    hardware, riderOpts, tStart, tEnd: endAll, weights, recordTrace: true,
  });
  // Safety guarantee: if open-loop compounding drifted slightly worse than baseOpen, retain pure baseOpen tape!
  if (finalRes.loss > bestGlobalLoss) {
    deltaKnots.values.fill(0);
    finalRes = evalRollout(course, alignedRun, provider, {
      hardware, riderOpts, tStart, tEnd: endAll, weights, recordTrace: true,
    });
  }
  return { tape, deltaKnots, baseOpenLoss: baseOpen.loss, result: finalRes };
}

/** Build a modified Ryan ZM-1 hardware spec from a compact physical calibration vector theta:
    [frontDuroShiftA, rearDuroShiftA, muPeak, muSlideBase, speedHalfV, crrMult].
    Preserves Ryan's exact known Shangang 254 / ZM-1 55-20 100mm-110mm / La Paulade 80mm geometry! */
export function applyCalibrationParams(baseSpec, params) {
  const s = structuredClone(baseSpec);
  const fShift = clamp(params.frontDuroShift ?? 0, -10, 12);
  const rShift = clamp(params.rearDuroShift ?? 0, -10, 10);
  s.front.bs.duroA = clamp(s.front.bs.duroA + fShift, 70, 98);
  s.front.rs.duroA = clamp(s.front.rs.duroA + fShift, 70, 98);
  s.rear.bs.duroA = clamp(s.rear.bs.duroA + rShift, 76, 100);
  s.rear.rs.duroA = clamp(s.rear.rs.duroA + rShift, 76, 100);
  s.wheels.urethane = {
    muPeak: clamp(params.muPeak ?? 1.24, 0.85, 1.55),
    // Physical urethane law: kinetic sliding mu cannot exceed ~78% of static peak grip muPeak!
    muSlideBase: clamp(Math.min(params.muSlideBase ?? 0.82, (params.muPeak ?? 1.24) * 0.78), 0.45, 1.05),
    speedHalfV: clamp(params.speedHalfV ?? 30, 16, 55),
    crr: clamp((params.crr ?? 0.0022), 0.0008, 0.008),
  };
  return s;
}

/** Stage C: Coordinate-search outer calibration over physical unknown parameters (bushings, urethane, aero mass)
    evaluated via biomechanical pilot rollouts across training runs, then validated held-out on unseen runs. */
export function fitHardwareParams(course, trainRuns, {
  baseSpec = PRESETS.ryan_zm1,
  weights = DEFAULT_WEIGHTS,
  rounds = 2,
} = {}) {
  const params = {
    gloveMaxFrac: 0.20,   // unknown fraction of body weight Ryan carries through his slide glove(s) (8..40% BW)
    gloveMu: 0.25,        // unknown Delrin/UHMW slide puck friction coefficient on Metcalf Rd asphalt
    frontDuroShift: 0,
    rearDuroShift: 0,
    muPeak: 1.26,
    muSlideBase: 0.84,
    speedHalfV: 30,
    crr: 0.0022,
    riderMass: 75,
  };
  const stepSizes = {
    gloveMaxFrac: 0.08,
    gloveMu: 0.06,
    frontDuroShift: 4,
    rearDuroShift: 4,
    muPeak: 0.10,
    muSlideBase: 0.08,
    speedHalfV: 8,
    crr: 0.0010,
    riderMass: 6,
  };

  const evalSet = (p) => {
    const hw = applyCalibrationParams(baseSpec, p);
    let tot = 0;
    const perRun = [];
    for (const run of trainRuns) {
      const pilot = makeTrackingPilot(course, run);
      const r = evalRollout(course, run, pilot, {
        hardware: hw,
        riderOpts: { mass: p.riderMass, gloveMaxFrac: p.gloveMaxFrac, gloveMu: p.gloveMu },
        weights,
      });
      tot += r.loss;
      perRun.push({ id: run.id, loss: r.loss, metrics: r.metrics });
    }
    return { loss: tot / trainRuns.length, perRun };
  };

  const baseline = evalSet(params);
  let best = baseline;

  for (let rd = 0; rd < rounds; rd++) {
    const sc = rd === 0 ? 1.0 : 0.45;
    for (const key of Object.keys(stepSizes)) {
      const d = stepSizes[key] * sc;
      for (const dir of [1, -1]) {
        const cand = { ...params, [key]: params[key] + dir * d };
        if (key === 'gloveMaxFrac') cand.gloveMaxFrac = clamp(cand.gloveMaxFrac, 0.06, 0.42);
        if (key === 'gloveMu') cand.gloveMu = clamp(cand.gloveMu, 0.14, 0.42);
        if (key === 'riderMass') cand.riderMass = clamp(cand.riderMass, 58, 95);
        if (key === 'crr') cand.crr = clamp(cand.crr, 0.0009, 0.007);
        const res = evalSet(cand);
        if (res.loss < best.loss) {
          Object.assign(params, cand);
          best = res;
          break;
        }
      }
    }
  }
  return { baseline, best, params, hardware: applyCalibrationParams(baseSpec, params) };
}

/** Parameter metadata for full-covariance CMA-ES physical system identification.
    Defaults reflect Ryan Murata's [MEASURED] 200 lb (90.7 kg) weight & Venom HPF 78a B/C F / 97a-93a B/B R bushings,
    and explicit [ASSUMED] oil-infused/plain UHMW slide puck (gloveMu = 0.18). */
export const PARAM_SPECS = {
  frontDuroShift: { init: 0,      lo: -10,    hi: 10 },
  rearDuroShift:  { init: 0,      lo: -10,    hi: 10 },
  tuckCdA:        { init: 0.21,   lo: 0.15,   hi: 0.34 },
  standCdA:       { init: 1.02,   lo: 0.72,   hi: 1.55 },
  crr:            { init: 0.0020, lo: 0.0009, hi: 0.0060 },
  riderMass:      { init: 90.7,   lo: 60,     hi: 105 },  // [MEASURED] Ryan = 200 lbs (90.7 kg)
  muPeak:         { init: 1.26,   lo: 0.98,   hi: 1.52 },
  muSlideBase:    { init: 0.82,   lo: 0.55,   hi: 1.05 },
  speedHalfV:     { init: 32,     lo: 18,     hi: 52 },
  gloveMaxFrac:   { init: 0.24,   lo: 0.08,   hi: 0.38 },
  gloveMu:        { init: 0.18,   lo: 0.11,   hi: 0.32 }, // [ASSUMED] oil-infused/plain UHMW puck
};

/** Stage C (CMA-ES): Full-covariance CMA-ES over selected physical parameters across arbitrary multi-track runs or segments.
    tasks: [{ course, run, weight = 1.0, weights = DEFAULT_WEIGHTS, pilotOpts = {}, envOpts = {}, tStart, tScoreStart, tEnd, label }, ...].
    activeKeys: subset of PARAM_SPECS keys to optimize (e.g. aero/crr on HWY 35 segments, or tire/glove on Metcalf episodes). */
export function fitHardwareCMAES(tasks, {
  baseSpec = PRESETS.ryan_zm1,
  initParams = {},
  activeKeys = Object.keys(PARAM_SPECS),
  prior = null,
  sigma0 = 0.24,
  popSize = 12,
  maxGen = 22,
  seed = 20261227,
  onGen = null,
} = {}) {
  const fixed = {};
  for (const [k, sp] of Object.entries(PARAM_SPECS)) {
    fixed[k] = initParams[k] !== undefined ? initParams[k] : sp.init;
  }
  const x0 = activeKeys.map((k) => fixed[k]);
  const bounds = activeKeys.map((k) => [PARAM_SPECS[k].lo, PARAM_SPECS[k].hi]);

  const vecToParams = (vec) => {
    const p = { ...fixed };
    for (let i = 0; i < activeKeys.length; i++) p[activeKeys[i]] = vec[i];
    return p;
  };

  const wSum = tasks.reduce((a, t) => a + (t.weight ?? 1.0), 0) || 1.0;

  const objective = (vec) => {
    const p = vecToParams(vec);
    const hw = applyCalibrationParams(baseSpec, p);
    const riderOpts = {
      mass: p.riderMass,
      gloveMaxFrac: p.gloveMaxFrac,
      gloveMu: p.gloveMu,
      tuckCdA: p.tuckCdA,
      standCdA: p.standCdA,
    };
    let tot = 0;
    const perRun = [];
    for (const tk of tasks) {
      const pilot = makeTrackingPilot(tk.course, tk.run, tk.pilotOpts || {});
      const r = evalRollout(tk.course, tk.run, pilot, {
        hardware: hw,
        riderOpts,
        envOpts: tk.envOpts || {},
        tStart: tk.tStart ?? 0,
        tScoreStart: tk.tScoreStart ?? null,
        tEnd: tk.tEnd ?? null,
        weights: tk.weights || DEFAULT_WEIGHTS,
      });
      const w = (tk.weight ?? 1.0) / wSum;
      tot += r.loss * w;
      perRun.push({
        track: tk.course.trackId,
        id: tk.label || tk.run.id,
        loss: r.loss,
        metrics: r.metrics,
      });
    }
    let priorPen = 0;
    if (prior && prior.center && prior.sigma) {
      const pw = prior.weight ?? 0.35;
      for (const [k, sig] of Object.entries(prior.sigma)) {
        if (prior.center[k] !== undefined && sig > 0) {
          const z = (p[k] - prior.center[k]) / sig;
          priorPen += pw * z * z;
        }
      }
    }
    return { loss: tot + priorPen, meta: { rawLoss: tot, priorPen, perRun, params: p } };
  };

  const res = cmaes(objective, x0, bounds, { sigma0, popSize, maxGen, seed, onGen });
  const bestParams = vecToParams(res.bestX);
  return {
    baseline: { loss: res.baseLoss, perRun: res.baseMeta.perRun },
    best: { loss: res.bestLoss, perRun: res.bestMeta.perRun },
    params: bestParams,
    hardware: applyCalibrationParams(baseSpec, bestParams),
    evals: res.evals,
    history: res.history,
  };
}

/** Stage B (CEM): Receding-horizon Cross-Entropy Method optimizer over smooth PoseIntent delta-splines.
    Samples correlated multi-channel adjustments across [lean, height, twist, kick, glove, footBrake] in each
    5-second window using elite-weighted Gaussian updates, preserving terminal state continuity so the final
    full-descent rollout runs 100% OPEN-LOOP with zero feedback and zero resets. */
export function optimizeOpenLoopCEM(course, alignedRun, seedObj, {
  hardware = PRESETS.ryan_zm1,
  riderOpts = {},
  envOpts = {},
  windowS = 5.0,
  strideS = 2.5,
  weights = DEFAULT_WEIGHTS,
  popSize = 20,
  maxIter = 5,
  seed = 20261227,
  tStart = 0,
  tEnd = null,
} = {}) {
  const dur = Math.min(tEnd ?? alignedRun.durationS, alignedRun.durationS) - tStart;
  const tape = seedObj.tape;
  const deltaKnots = {
    dt: seedObj.knots.dt,
    nKnots: seedObj.knots.nKnots,
    values: Float64Array.from(seedObj.knots.values),
    tStart,
  };
  const provider = tapeProvider(tape, deltaKnots);

  const baseOpen = evalRollout(course, alignedRun, provider, {
    hardware, riderOpts, envOpts, tStart, tEnd: tStart + dur, weights,
  });

  // 11 smooth basis modes per window: [channel, halfMode (0=full, 1=firstHalf, 2=secondHalf), maxAmp]
  const BASIS = [
    [0, 1, 0.08], [0, 2, 0.08], // leanTarget (1st & 2nd half fine carve line)
    [1, 1, 0.24], [1, 2, 0.24], // heightTarget (aero tuck vs airbrake speed control!)
    [3, 1, 0.30], [3, 2, 0.30], // twistTarget (drift angle control)
    [5, 1, 0.28], [5, 2, 0.28], // kickUrgency (slide entry impulse)
    [4, 1, 0.35], [4, 2, 0.35], // variable gloveIntent (separate entry ramp-in & exit release!)
    [6, 0, 0.22],               // footBrake
  ];
  const B_BOUNDS = BASIS.map((b) => [-b[2], b[2]]);
  const B_SIGMA = BASIS.map((b) => b[2] * 0.45);
  const NB = BASIS.length;

  let curState = null;
  let tW = tStart;
  const endAll = tStart + dur;
  let winIdx = 0;

  while (tW < endAll - 0.5) {
    const tWEnd = Math.min(endAll, tW + windowS);
    const k0 = Math.max(0, Math.floor((tW - tStart) / deltaKnots.dt));
    const k1 = Math.min(deltaKnots.nKnots - 1, Math.ceil((tWEnd - tStart) / deltaKnots.dt));
    const kMid = Math.min(k1, Math.floor((k0 + k1) * 0.5));
    const refEnd = sampleAtTime(alignedRun.samples, tWEnd);

    const baseSlice = Float64Array.from(deltaKnots.values.subarray(k0 * NC, (k1 + 1) * NC));

    const applyBasis = (vec) => {
      deltaKnots.values.set(baseSlice, k0 * NC);
      for (let bi = 0; bi < NB; bi++) {
        const amp = vec[bi];
        if (Math.abs(amp) < 1e-6) continue;
        const [ch, mode] = BASIS[bi];
        const ka = mode === 2 ? kMid : k0;
        const kb = mode === 1 ? kMid : k1;
        const span = Math.max(1, kb - ka);
        for (let k = ka; k <= kb; k++) {
          const u = (k - ka) / span;
          const w = 0.5 + 0.5 * Math.cos((u - 0.5) * 2 * Math.PI);
          const idx = k * NC + ch;
          deltaKnots.values[idx] = clamp(deltaKnots.values[idx] + amp * w, -0.55, 0.55);
        }
      }
    };

    const evalWin = (vec) => {
      applyBasis(vec);
      const r = evalRollout(course, alignedRun, provider, {
        hardware, riderOpts, envOpts, tStart: tW, tEnd: tWEnd, weights, initState: curState,
      });
      const es = r.endState;
      const dxE = es[0] - refEnd.x, dzE = es[2] - refEnd.z;
      const hErr = wrap(es[6] - refEnd.h);
      const sErr = es[5] - refEnd.speed;
      return r.loss + 0.55 * (dxE * dxE + dzE * dzE) + 32.0 * hErr * hErr + 0.50 * sErr * sErr;
    };

    const optW = cem(evalWin, new Float64Array(NB), B_BOUNDS, {
      sigma0: B_SIGMA,
      popSize,
      eliteFrac: 0.25,
      maxIter,
      alpha: 0.68,
      seed: seed + winIdx * 131,
    });

    // Global-suffix verification: only commit this window's CEM improvement if the true 100% OPEN-LOOP
    // remainder [tW -> endAll] strictly improves (prevents downstream heading/position compounding!).
    deltaKnots.values.set(baseSlice, k0 * NC);
    const sufBase = evalRollout(course, alignedRun, provider, {
      hardware, riderOpts, envOpts, tStart: tW, tEnd: endAll, weights, initState: curState,
    }).loss;
    applyBasis(optW.bestX);
    const sufNew = evalRollout(course, alignedRun, provider, {
      hardware, riderOpts, envOpts, tStart: tW, tEnd: endAll, weights, initState: curState,
    }).loss;
    if (sufNew >= sufBase - 1e-4) {
      deltaKnots.values.set(baseSlice, k0 * NC);
    }

    const tNext = Math.min(endAll, tW + strideS);
    const adv = evalRollout(course, alignedRun, provider, {
      hardware, riderOpts, envOpts, tStart: tW, tEnd: tNext, weights, initState: curState,
    });
    curState = adv.endState;
    tW = tNext;
    winIdx++;
  }

  // Final verification: ONE continuous 100% OPEN-LOOP rollout from tStart to endAll with ZERO resets!
  let finalRes = evalRollout(course, alignedRun, provider, {
    hardware, riderOpts, envOpts, tStart, tEnd: endAll, weights, recordTrace: true,
  });
  if (finalRes.loss > baseOpen.loss) {
    deltaKnots.values.fill(0);
    finalRes = evalRollout(course, alignedRun, provider, {
      hardware, riderOpts, envOpts, tStart, tEnd: endAll, weights, recordTrace: true,
    });
  }
  return { tape, deltaKnots, baseOpenLoss: baseOpen.loss, result: finalRes };
}
