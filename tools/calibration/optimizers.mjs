/* Dependency-free, deterministic CMA-ES (Covariance Matrix Adaptation Evolution Strategy) and
   CEM (Cross-Entropy Method) optimizers for sim2 physical parameter calibration and open-loop trajectory shooting.

   - cmaes(): Full-covariance Hansen (2016) CMA-ES with exact Jacobi symmetric eigendecomposition.
     Ideal for outer physical system identification (8-12 strongly coupled parameters like aero/crr/mass,
     front/rear bushing duros, urethane grip/slide, and glove-down load share / puck mu).
   - cem(): Elite-weighted Cross-Entropy Method with smoothed mean/std updates and elitism.
     Ideal for fast receding-horizon open-loop PoseIntent trajectory optimization U*(t) over non-smooth slide transitions. */

// @sec: deterministic PRNG & Jacobi eigendecomposition
/** Seeded Mulberry32 PRNG + Box-Muller standard normal generator (100% deterministic across Node runs). */
export function makeRng(seed = 20261227) {
  let a = seed >>> 0;
  let spare = null;
  const uniform = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => {
    if (spare !== null) {
      const v = spare;
      spare = null;
      return v;
    }
    let u = 0, v = 0;
    while (u <= 1e-12) u = uniform();
    v = uniform();
    const mag = Math.sqrt(-2.0 * Math.log(u));
    const ang = 2.0 * Math.PI * v;
    spare = mag * Math.sin(ang);
    return mag * Math.cos(ang);
  };
  return { uniform, normal };
}

/** Exact cyclic Jacobi eigendecomposition for small symmetric positive-definite matrices A (n x n flat Float64Array).
    Returns { values: Float64Array(n), vectors: Float64Array(n*n) } where column j of vectors is eigenvector j. */
export function jacobiEigenSymmetric(A, n, maxSweeps = 40) {
  const M = Float64Array.from(A);
  const V = new Float64Array(n * n);
  for (let i = 0; i < n; i++) V[i * n + i] = 1.0;

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let maxOff = 0;
    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = M[p * n + q];
        const absApq = Math.abs(apq);
        if (absApq > maxOff) maxOff = absApq;
        if (absApq < 1e-13) continue;

        const app = M[p * n + p];
        const aqq = M[q * n + q];
        const tau = (aqq - app) / (2.0 * apq);
        const t = tau >= 0
          ? 1.0 / (tau + Math.sqrt(1.0 + tau * tau))
          : -1.0 / (-tau + Math.sqrt(1.0 + tau * tau));
        const c = 1.0 / Math.sqrt(1.0 + t * t);
        const s = t * c;

        M[p * n + p] = app - t * apq;
        M[q * n + q] = aqq + t * apq;
        M[p * n + q] = 0.0;
        M[q * n + p] = 0.0;

        for (let r = 0; r < n; r++) {
          if (r === p || r === q) continue;
          const mrp = M[r * n + p];
          const mrq = M[r * n + q];
          const nrp = c * mrp - s * mrq;
          const nrq = s * mrp + c * mrq;
          M[r * n + p] = M[p * n + r] = nrp;
          M[r * n + q] = M[q * n + r] = nrq;
        }
        for (let r = 0; r < n; r++) {
          const vrp = V[r * n + p];
          const vrq = V[r * n + q];
          V[r * n + p] = c * vrp - s * vrq;
          V[r * n + q] = s * vrp + c * vrq;
        }
      }
    }
    if (maxOff < 1e-12) break;
  }

  const values = new Float64Array(n);
  for (let i = 0; i < n; i++) values[i] = Math.max(1e-12, M[i * n + i]);
  return { values, vectors: V };
}

/** Full-covariance CMA-ES (Hansen 2016) over box-bounded continuous parameters `bounds = [[lo, hi], ...]`.
    Operates in normalized [0, 1]^D coordinates so all physical units share isotropic initial scaling.
    objective(xPhysical) -> number | { loss: number, meta?: any }. */
export function cmaes(objective, x0, bounds, {
  sigma0 = 0.22,
  popSize = null,
  maxGen = 28,
  seed = 20261227,
  tolFun = 1e-5,
  onGen = null,
} = {}) {
  const n = x0.length;
  const rng = makeRng(seed);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  // Normalize initial guess x0 into [0, 1]^n
  const mean = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const span = Math.max(1e-9, bounds[i][1] - bounds[i][0]);
    mean[i] = clamp01((x0[i] - bounds[i][0]) / span);
  }
  const toPhys = (u) => {
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const c = clamp01(u[i]);
      out[i] = bounds[i][0] + c * (bounds[i][1] - bounds[i][0]);
    }
    return out;
  };
  const boundPenalty = (u) => {
    let pen = 0;
    for (let i = 0; i < n; i++) {
      if (u[i] < 0) pen += u[i] * u[i];
      else if (u[i] > 1) pen += (u[i] - 1) * (u[i] - 1);
    }
    return pen;
  };

  // Strategy constants (Hansen 2016)
  const lambda = popSize || Math.max(8, 4 + Math.floor(3 * Math.log(n)));
  const mu = Math.floor(lambda / 2);
  const weights = new Float64Array(mu);
  let wSum = 0;
  for (let i = 0; i < mu; i++) {
    weights[i] = Math.log(mu + 0.5) - Math.log(i + 1);
    wSum += weights[i];
  }
  let wSqSum = 0;
  for (let i = 0; i < mu; i++) {
    weights[i] /= wSum;
    wSqSum += weights[i] * weights[i];
  }
  const muEff = 1.0 / wSqSum;

  const cc = (4.0 + muEff / n) / (n + 4.0 + (2.0 * muEff) / n);
  const cs = (muEff + 2.0) / (n + muEff + 5.0);
  const c1 = 2.0 / ((n + 1.3) * (n + 1.3) + muEff);
  const cmu = Math.min(1.0 - c1, (2.0 * (muEff - 2.0 + 1.0 / muEff)) / ((n + 2.0) * (n + 2.0) + muEff));
  const damps = 1.0 + 2.0 * Math.max(0.0, Math.sqrt((muEff - 1.0) / (n + 1.0)) - 1.0) + cs;
  const chiN = Math.sqrt(n) * (1.0 - 1.0 / (4.0 * n) + 1.0 / (21.0 * n * n));

  const pc = new Float64Array(n);
  const ps = new Float64Array(n);
  const C = new Float64Array(n * n);
  for (let i = 0; i < n; i++) C[i * n + i] = 1.0;

  let B = new Float64Array(n * n);
  const D = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    B[i * n + i] = 1.0;
    D[i] = 1.0;
  }

  let sigma = sigma0;

  // Evaluate initial baseline x0 directly
  const evalOne = (u) => {
    const xp = toPhys(u);
    const raw = objective(xp);
    const loss = typeof raw === 'number' ? raw : raw.loss;
    const meta = typeof raw === 'number' ? null : raw.meta;
    const pen = boundPenalty(u);
    return { u, xp, loss, fitness: loss + pen * Math.max(10.0, Math.abs(loss) * 2.0), meta };
  };

  const baseEval = evalOne(Float64Array.from(mean));
  let best = baseEval;
  const history = [{ gen: 0, bestLoss: best.loss, genBest: best.loss, sigma }];
  let evals = 1;

  for (let gen = 1; gen <= maxGen; gen++) {
    // Sample lambda candidates: u_k = mean + sigma * B * (D .* z_k)
    const pop = new Array(lambda);
    for (let k = 0; k < lambda; k++) {
      const z = new Float64Array(n);
      const y = new Float64Array(n);
      const u = new Float64Array(n);
      for (let i = 0; i < n; i++) z[i] = rng.normal();
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let j = 0; j < n; j++) s += B[i * n + j] * (D[j] * z[j]);
        y[i] = s;
        u[i] = mean[i] + sigma * s;
      }
      const ev = evalOne(u);
      evals++;
      pop[k] = { ...ev, z, y };
      if (ev.loss < best.loss) best = ev;
    }

    pop.sort((a, b) => a.fitness - b.fitness);

    // Weighted recombination of top mu elites
    const oldMean = Float64Array.from(mean);
    mean.fill(0);
    const yw = new Float64Array(n);
    for (let k = 0; k < mu; k++) {
      const w = weights[k];
      const uk = pop[k].u;
      for (let i = 0; i < n; i++) mean[i] += w * uk[i];
    }
    for (let i = 0; i < n; i++) {
      mean[i] = clamp01(mean[i]);
      yw[i] = (mean[i] - oldMean[i]) / Math.max(1e-12, sigma);
    }

    // C^(-1/2) * yw = B * D^(-1) * B^T * yw
    const btYw = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += B[i * n + j] * yw[i];
      btYw[j] = s / Math.max(1e-10, D[j]);
    }
    const cInvHalfYw = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < n; j++) s += B[i * n + j] * btYw[j];
      cInvHalfYw[i] = s;
    }

    // Update evolution path ps & step size sigma
    const psScale = Math.sqrt(cs * (2.0 - cs) * muEff);
    let psNorm2 = 0;
    for (let i = 0; i < n; i++) {
      ps[i] = (1.0 - cs) * ps[i] + psScale * cInvHalfYw[i];
      psNorm2 += ps[i] * ps[i];
    }
    const psNorm = Math.sqrt(psNorm2);
    const hsig = psNorm / Math.sqrt(1.0 - Math.pow(1.0 - cs, 2 * gen)) < (1.4 + 2.0 / (n + 1.0)) * chiN ? 1.0 : 0.0;

    // Update evolution path pc
    const pcScale = hsig * Math.sqrt(cc * (2.0 - cc) * muEff);
    for (let i = 0; i < n; i++) {
      pc[i] = (1.0 - cc) * pc[i] + pcScale * yw[i];
    }

    // Rank-one + rank-mu covariance matrix adaptation
    const c1a = c1 * (1.0 - (1.0 - hsig * hsig) * cc * (2.0 - cc));
    const decay = 1.0 - c1a - cmu;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let rankMu = 0;
        for (let k = 0; k < mu; k++) rankMu += weights[k] * pop[k].y[i] * pop[k].y[j];
        const v = decay * C[i * n + j] + c1 * pc[i] * pc[j] + cmu * rankMu;
        C[i * n + j] = C[j * n + i] = v;
      }
    }

    // Step-size adaptation (bounded to prevent collapse or explosion)
    sigma = Math.min(0.65, Math.max(1e-4, sigma * Math.exp((cs / damps) * (psNorm / chiN - 1.0))));

    // Recompute eigendecomposition C = B * D^2 * B^T
    const eig = jacobiEigenSymmetric(C, n);
    B = eig.vectors;
    for (let i = 0; i < n; i++) D[i] = Math.sqrt(Math.max(1e-10, eig.values[i]));

    const genBest = pop[0].loss;
    history.push({ gen, bestLoss: best.loss, genBest, sigma });
    if (onGen) onGen({ gen, bestLoss: best.loss, genBest, sigma, bestX: best.xp, evals });

    const spread = pop[lambda - 1].loss - pop[0].loss;
    if (sigma < 5e-4 || (gen > 5 && spread < tolFun)) break;
  }

  return {
    bestX: best.xp,
    bestLoss: best.loss,
    bestMeta: best.meta,
    baseLoss: baseEval.loss,
    baseMeta: baseEval.meta,
    evals,
    history,
    cov: C,
  };
}

/** Cross-Entropy Method (CEM) with elitism & smoothed Gaussian updates over bounded variables `bounds = [[lo, hi], ...]`.
    Fast, sample-efficient, and resilient to discontinuous slide-breakaway cliffs in receding-horizon trajectory shooting. */
export function cem(objective, x0, bounds, {
  sigma0 = null,
  popSize = 24,
  eliteFrac = 0.25,
  maxIter = 6,
  alpha = 0.70,
  sigmaMin = 0.004,
  seed = 20261227,
} = {}) {
  const n = x0.length;
  const rng = makeRng(seed);
  const mean = Float64Array.from(x0);
  const std = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const span = bounds[i][1] - bounds[i][0];
    std[i] = sigma0 ? (typeof sigma0 === 'number' ? sigma0 : sigma0[i]) : span * 0.22;
  }

  const clampVec = (v) => {
    for (let i = 0; i < n; i++) {
      if (v[i] < bounds[i][0]) v[i] = bounds[i][0];
      else if (v[i] > bounds[i][1]) v[i] = bounds[i][1];
    }
    return v;
  };

  let bestX = clampVec(Float64Array.from(mean));
  let bestLoss = objective(bestX);
  const baseLoss = bestLoss;
  const nElite = Math.max(2, Math.round(popSize * eliteFrac));

  for (let it = 0; it < maxIter; it++) {
    const pop = new Array(popSize);
    // Slot 0 always preserves current global best (strict elitism -> monotonic non-increasing loss!)
    pop[0] = { x: Float64Array.from(bestX), loss: bestLoss };
    for (let k = 1; k < popSize; k++) {
      const x = new Float64Array(n);
      for (let i = 0; i < n; i++) x[i] = mean[i] + std[i] * rng.normal();
      clampVec(x);
      const loss = objective(x);
      pop[k] = { x, loss };
      if (loss < bestLoss) {
        bestLoss = loss;
        bestX = Float64Array.from(x);
      }
    }
    pop.sort((a, b) => a.loss - b.loss);

    // Elite-weighted mean and variance update (higher weight on better elites)
    const eMean = new Float64Array(n);
    const eVar = new Float64Array(n);
    let wTot = 0;
    const ew = new Float64Array(nElite);
    for (let k = 0; k < nElite; k++) {
      ew[k] = Math.log(nElite + 0.5) - Math.log(k + 1);
      wTot += ew[k];
    }
    for (let k = 0; k < nElite; k++) ew[k] /= wTot;

    for (let k = 0; k < nElite; k++) {
      const x = pop[k].x;
      const w = ew[k];
      for (let i = 0; i < n; i++) eMean[i] += w * x[i];
    }
    for (let k = 0; k < nElite; k++) {
      const x = pop[k].x;
      const w = ew[k];
      for (let i = 0; i < n; i++) {
        const d = x[i] - eMean[i];
        eVar[i] += w * d * d;
      }
    }
    for (let i = 0; i < n; i++) {
      mean[i] = alpha * eMean[i] + (1 - alpha) * mean[i];
      std[i] = Math.max(sigmaMin, alpha * Math.sqrt(eVar[i] + 1e-12) + (1 - alpha) * std[i]);
    }
  }

  return { bestX, bestLoss, baseLoss };
}
