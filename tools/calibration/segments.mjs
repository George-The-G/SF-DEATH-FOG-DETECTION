/* Clean physical maneuver segment extractor with warm-up pre-roll (eliminates t=0 spawn-impulse noise!).
   Slices real r4wrun.com downhill telemetry into isolated physical regimes:
     1. Straight high-speed coast-downs (pure aero CdA + rolling resistance Crr)
     2. High-G gripping sweepers (pure truck/bushing steer + cornering stiffness)
     3. Individual drift / Coleman episodes (pure tire breakaway, hysteresis, thermal heating & glove-down offload)
   Every segment includes `[tStart, tScoreStart)` warm-up pre-roll (~1.5 s) before scoring starts at `tScoreStart`. */

/** Mine clean straight high-speed coast-down windows (`|slip| < 7 deg`, `|latG| < 0.28 g`, `speed >= 10.5 m/s`). */
export function extractCoastSegments(alignedRun, {
  warmupS = 1.5,
  durS = 5.0,
  minSpeedMs = 10.5,
  maxSlipDeg = 7.0,
  maxLatG = 0.28,
  maxSegments = 5,
} = {}) {
  const samples = alignedRun.samples;
  const dur = alignedRun.durationS;
  const cands = [];
  for (let t0 = warmupS + 1.0; t0 <= dur - durS - 1.0; t0 += 1.0) {
    const t1 = t0 + durS;
    let maxSlip = 0, maxLat = 0, minSpd = 1e9, sumSpd = 0, n = 0;
    for (const p of samples) {
      if (p.t < t0 || p.t > t1) continue;
      maxSlip = Math.max(maxSlip, Math.abs(p.slipDeg));
      maxLat = Math.max(maxLat, Math.abs(p.latG));
      minSpd = Math.min(minSpd, p.speed);
      sumSpd += p.speed;
      n++;
    }
    if (n < 40) continue;
    if (maxSlip <= maxSlipDeg && maxLat <= maxLatG && minSpd >= minSpeedMs) {
      cands.push({
        type: 'coast',
        runId: alignedRun.id,
        tStart: Number(Math.max(0, t0 - warmupS).toFixed(2)),
        tScoreStart: Number(t0.toFixed(2)),
        tEnd: Number(t1.toFixed(2)),
        meanSpeedKmh: Number(((sumSpd / n) * 3.6).toFixed(1)),
        score: (sumSpd / n) - maxLat * 8,
      });
    }
  }
  cands.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const c of cands) {
    if (picked.some((p) => Math.abs(p.tScoreStart - c.tScoreStart) < durS + 1.0)) continue;
    picked.push(c);
    if (picked.length >= maxSegments) break;
  }
  return picked.sort((a, b) => a.tScoreStart - b.tScoreStart);
}

/** Mine clean high-G gripping sweeper corners (`|slip| < 11 deg`, peak `|latG| >= 0.42 g`, `speed >= 9.0 m/s`). */
export function extractSweeperSegments(alignedRun, {
  warmupS = 1.5,
  durS = 5.0,
  minSpeedMs = 9.0,
  minPeakLatG = 0.42,
  maxSlipDeg = 11.0,
  maxSegments = 5,
} = {}) {
  const samples = alignedRun.samples;
  const dur = alignedRun.durationS;
  const cands = [];
  for (let t0 = warmupS + 1.0; t0 <= dur - durS - 1.0; t0 += 1.0) {
    const t1 = t0 + durS;
    let maxSlip = 0, maxLat = 0, minSpd = 1e9, sumSpd = 0, n = 0;
    for (const p of samples) {
      if (p.t < t0 || p.t > t1) continue;
      maxSlip = Math.max(maxSlip, Math.abs(p.slipDeg));
      maxLat = Math.max(maxLat, Math.abs(p.latG));
      minSpd = Math.min(minSpd, p.speed);
      sumSpd += p.speed;
      n++;
    }
    if (n < 40) continue;
    if (maxSlip <= maxSlipDeg && maxLat >= minPeakLatG && minSpd >= minSpeedMs) {
      cands.push({
        type: 'sweeper',
        runId: alignedRun.id,
        tStart: Number(Math.max(0, t0 - warmupS).toFixed(2)),
        tScoreStart: Number(t0.toFixed(2)),
        tEnd: Number(t1.toFixed(2)),
        peakLatG: Number(maxLat.toFixed(2)),
        meanSpeedKmh: Number(((sumSpd / n) * 3.6).toFixed(1)),
        score: maxLat * 10 + (sumSpd / n) * 0.25,
      });
    }
  }
  cands.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const c of cands) {
    if (picked.some((p) => Math.abs(p.tScoreStart - c.tScoreStart) < durS + 1.0)) continue;
    picked.push(c);
    if (picked.length >= maxSegments) break;
  }
  return picked.sort((a, b) => a.tScoreStart - b.tScoreStart);
}

/** Detect every distinct real slide/drift episode (`|slipDeg| >= threshDeg`, `speed >= 5.0 m/s`) and wrap each
    with `[tStart = tScoreStart - warmupS, tScoreStart, tEnd]` so warm-up contact & lean settle cleanly before slide entry! */
export function extractSlideEpisodes(alignedRun, {
  warmupS = 1.5,
  threshDeg = 22.0,
  minSpeedMs = 5.5,
  mergeGapS = 1.3,
  padPreS = 1.2,
  padPostS = 1.3,
} = {}) {
  const samples = alignedRun.samples;
  const dur = alignedRun.durationS;
  const rawEps = [];
  let cur = null;

  for (const p of samples) {
    if (Math.abs(p.slipDeg) >= threshDeg && p.speed >= minSpeedMs) {
      if (!cur) {
        cur = { t0: p.t, t1: p.t, peakSlip: p.slipDeg, peakT: p.t, peakSpd: p.speed, n: 1 };
      } else {
        cur.t1 = p.t;
        cur.n++;
        if (Math.abs(p.slipDeg) > Math.abs(cur.peakSlip)) {
          cur.peakSlip = p.slipDeg;
          cur.peakT = p.t;
          cur.peakSpd = p.speed;
        }
      }
    } else if (cur && p.t - cur.t1 > mergeGapS) {
      rawEps.push(cur);
      cur = null;
    }
  }
  if (cur) rawEps.push(cur);

  // Filter out 1-sample GPS/IMU glitches (< 0.12 s duration) unless extreme slip
  const episodes = [];
  let idx = 1;
  for (const e of rawEps) {
    if (e.n < 3 && Math.abs(e.peakSlip) < 30) continue;
    if (e.t0 < warmupS + 0.5) continue; // skip start-line push jitter if too close to t=0
    const tScoreStart = Math.max(warmupS, e.t0 - padPreS);
    const tStart = Math.max(0, tScoreStart - warmupS);
    const tEnd = Math.min(dur, e.t1 + padPostS);
    episodes.push({
      type: 'slide',
      index: idx++,
      runId: alignedRun.id,
      tStart: Number(tStart.toFixed(2)),
      tScoreStart: Number(tScoreStart.toFixed(2)),
      tEnd: Number(tEnd.toFixed(2)),
      tPeak: Number(e.peakT.toFixed(2)),
      tSlideStart: Number(e.t0.toFixed(2)),
      tSlideEnd: Number(e.t1.toFixed(2)),
      peakSlipDeg: Number(e.peakSlip.toFixed(1)),
      peakSpeedKmh: Number((e.peakSpd * 3.6).toFixed(1)),
    });
  }
  return episodes;
}

/** Compare real vs simulated drift behavior across every detected slide episode from a recorded rollout trace. */
export function summarizeEpisodes(trace, episodes) {
  return episodes.map((ep) => {
    const win = trace.filter((p) => p.t >= ep.tScoreStart && p.t <= ep.tEnd);
    const core = trace.filter((p) => p.t >= ep.tSlideStart - 0.35 && p.t <= ep.tSlideEnd + 0.35);
    const use = core.length ? core : win;
    const peakReal = use.reduce((m, p) => (Math.abs(p.slipReal) > Math.abs(m) ? p.slipReal : m), 0);
    const peakSim = use.reduce((m, p) => (Math.abs(p.slipSim) > Math.abs(m) ? p.slipSim : m), 0);
    const meanAbsReal = use.reduce((a, p) => a + Math.abs(p.slipReal), 0) / Math.max(1, use.length);
    const meanAbsSim = use.reduce((a, p) => a + Math.abs(p.slipSim), 0) / Math.max(1, use.length);
    const maxGloveN = win.reduce((m, p) => Math.max(m, p.gloveN || 0), 0);
    const maxTempC = win.reduce((m, p) => Math.max(m, p.rearTempC || 0), 0);
    const spdDropReal = win.length ? win[0].spdReal - win[win.length - 1].spdReal : 0;
    const spdDropSim = win.length ? win[0].spdSim - win[win.length - 1].spdSim : 0;
    return {
      index: ep.index,
      tWindow: `${ep.tSlideStart.toFixed(1)}..${ep.tSlideEnd.toFixed(1)}s`,
      peakReal: Number(peakReal.toFixed(1)),
      peakSim: Number(peakSim.toFixed(1)),
      meanAbsReal: Number(meanAbsReal.toFixed(1)),
      meanAbsSim: Number(meanAbsSim.toFixed(1)),
      maxGloveN: Math.round(maxGloveN),
      maxTempC: Number(maxTempC.toFixed(2)),
      spdDropReal: Number(spdDropReal.toFixed(1)),
      spdDropSim: Number(spdDropSim.toFixed(1)),
    };
  });
}
