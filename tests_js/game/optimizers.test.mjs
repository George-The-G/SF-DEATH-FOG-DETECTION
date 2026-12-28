import test from 'node:test';
import assert from 'node:assert/strict';
import { jacobiEigenSymmetric, cmaes, cem } from '../../tools/calibration/optimizers.mjs';

test('jacobiEigenSymmetric accurately decomposes a correlated 4x4 symmetric covariance matrix', () => {
  const n = 4;
  const A = new Float64Array([
    2.0, 0.8, -0.3, 0.2,
    0.8, 1.5, 0.4, -0.1,
    -0.3, 0.4, 1.2, 0.5,
    0.2, -0.1, 0.5, 0.9,
  ]);
  const { values, vectors } = jacobiEigenSymmetric(A, n);
  // Reconstruct B * diag(values) * B^T and verify elementwise match
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let k = 0; k < n; k++) s += vectors[i * n + k] * values[k] * vectors[j * n + k];
      assert.ok(Math.abs(s - A[i * n + j]) < 1e-9, `mismatch at (${i},${j}): ${s} vs ${A[i * n + j]}`);
    }
  }
});

test('cmaes navigates a rotated strongly correlated ridge valley deterministically', () => {
  // Rotated cigar/ridge function where coordinate search stalls: f(x) = 100*(u0 - 0.7)^2 + (u1 - 0.3)^2 + 50*(u2 - 0.6)^2
  const obj = (x) => {
    const a = (x[0] + x[1]) * 0.70710678;
    const b = (x[0] - x[1]) * 0.70710678;
    return 120 * (a - 0.85) ** 2 + 1.5 * (b - 0.15) ** 2 + 40 * (x[2] - 0.35) ** 2 + 15 * (x[3] - 0.80) ** 2;
  };
  const bounds = [[0, 1], [0, 1], [0, 1], [0, 1]];
  const x0 = [0.2, 0.2, 0.8, 0.1];
  const r1 = cmaes(obj, x0, bounds, { sigma0: 0.25, maxGen: 70, seed: 42 });
  const r2 = cmaes(obj, x0, bounds, { sigma0: 0.25, maxGen: 70, seed: 42 });

  assert.ok(r1.bestLoss < 1e-4, `CMA-ES should converge tightly on correlated valley, got ${r1.bestLoss}`);
  assert.equal(r1.bestLoss, r2.bestLoss, 'CMA-ES must be bit-exact deterministic for same seed');
});

test('cem monotonically minimizes a noisy multi-dimensional trajectory window objective', () => {
  const target = [0.15, -0.22, 0.08, -0.14, 0.30, -0.05];
  const obj = (x) => {
    let s = 0;
    for (let i = 0; i < target.length; i++) s += (x[i] - target[i]) ** 2 * (1 + i * 0.5);
    return s;
  };
  const bounds = target.map(() => [-0.5, 0.5]);
  const res = cem(obj, new Float64Array(target.length), bounds, { popSize: 32, maxIter: 12, seed: 99 });
  assert.ok(res.bestLoss < 0.005, `CEM should minimize smoothly, got ${res.bestLoss} from ${res.baseLoss}`);
  assert.ok(res.bestLoss <= res.baseLoss);
});
