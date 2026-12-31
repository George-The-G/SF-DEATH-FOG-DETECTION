/* Teaches him to fall: node spikes/playgrounds/falls/train.mjs out.json rounds [start.json or -] [seed].
   Proximal policy optimization on made-up falls (falls.js). Each round every core rides its own falls with some noise on what the network says; what hurt less than expected is said more often.
   Nothing is copied from recordings: what he is told is only what hurts (HURT), that standing is better than lying, and that small calm answers are better than wild ones. */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import { readFileSync, writeFileSync } from 'node:fs'; import { availableParallelism } from 'node:os';
import { createTumble, createReflex, makeFall, throwOff, hurts, rng } from './falls.js'; import { SAYS, SEES, SAY } from '../../../site/v3/game/skater/reflex.js'; import { SHAPE, sizeOf } from './net.js';
const SHAPE_V = [SEES, 48, 32, 1], NP = sizeOf(SHAPE), NV = sizeOf(SHAPE_V), T = 90, FALLS = 72, GAMMA = 0.985, LAM = 0.95, CLIP = 0.2, EPOCHS = 5, MINI = 6;
const layers = (shape) => { let k = 0; return shape.slice(1).map((n, l) => { const o = { k, n, m: shape[l] }; k += n * (shape[l] + 1); return o; }); }, LP = layers(SHAPE), LV = layers(SHAPE_V);
const forward = (w, L, x, xo, acts, last) => { let a = x, ao = xo; for (let l = 0; l < L.length; l++) { const { k, n, m } = L[l], o = acts[l]; let i0 = k; for (let i = 0; i < n; i++) { let s = w[i0]; for (let j = 0; j < m; j++) s += w[i0 + 1 + j] * a[ao + j]; i0 += m + 1; o[i] = l < L.length - 1 || last ? Math.tanh(s) : s; } a = o; ao = 0; } return a; };
const backward = (w, L, x, xo, acts, d, g, last) => { let dl = d; for (let l = L.length - 1; l >= 0; l--) { const { k, n, m } = L[l], o = acts[l], a = l ? acts[l - 1] : x, ao = l ? 0 : xo, dp = l ? new Float64Array(m) : null; let i0 = k; for (let i = 0; i < n; i++) { const e = dl[i] * (l < L.length - 1 || last ? 1 - o[i] * o[i] : 1); if (e) { g[i0] += e; for (let j = 0; j < m; j++) { g[i0 + 1 + j] += e * a[ao + j]; if (dp) dp[j] += e * w[i0 + 1 + j]; } } i0 += m + 1; } dl = dp; } };

if (!isMainThread) {
  const body = createTumble(), reflex = createReflex(body), N = FALLS * T, X = new Float32Array(N * SEES), A = new Float32Array(N * SAYS), LG = new Float64Array(N), ADV = new Float64Array(N), RET = new Float64Array(N), ok = new Uint8Array(N), ap = LP.map((l) => new Float64Array(l.n)), av = LV.map((l) => new Float64Array(l.n)), say = new Float64Array(SAYS), see = new Float64Array(SEES), was = new Float64Array(SAYS); let idx = [];
  parentPort.on('message', (q) => {
    if (q.what === 'ride') {
      const { p, v, std, seed } = q, r = rng(seed), gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(6.283185 * r()), out = { reward: 0, head: 0, feet: 0, cost: 0 }, o = {}; idx = [];
      for (let f = 0; f < FALLS; f++) {
        throwOff(body, reflex, makeFall(seed * 1000 + f)); was.fill(0); const rew = new Float64Array(T), val = new Float64Array(T + 1); let banged = 0, cost = 0;
        for (let t = 0; t < T; t++) {
          const n = f * T + t; reflex.sense(see); X.set(see, n * SEES); const mu = forward(p, LP, see, 0, ap, true); let lg = 0; for (let i = 0; i < SAYS; i++) { const e = gauss(); A[n * SAYS + i] = mu[i] + std[i] * e; const d = (A[n * SAYS + i] - mu[i]) / std[i]; lg -= 0.5 * d * d + Math.log(std[i]); say[i] = Math.max(-1.2, Math.min(1.2, A[n * SAYS + i])); } LG[n] = lg; val[t] = forward(v, LV, see, 0, av, false)[0];
          let c = 0, jerk = 0, big = 0; for (let k = 0; k < 2; k++) { reflex.act(say); body.step(); hurts(body, o); c += o.all; banged = Math.max(banged, body.hit[0]); } for (let i = 0; i < SAYS; i++) { jerk += (mu[i] - was[i]) ** 2; big += mu[i] * mu[i]; was[i] = mu[i]; } cost += c;
          const g = body.planes[0], h = body.P[1] + (g.nx * body.P[0] + g.nz * body.P[2]) / g.ny; rew[t] = -0.35 * Math.min(12, Math.sqrt(c)) + (h > 0.68 ? 0.06 : 0) - 0.012 * jerk - 0.0025 * big; out.reward += rew[t]; if (t === T - 1) out.feet += h > 0.68 ? 1 : 0;
        }
        out.head += banged > 1500 ? 1 : 0; out.cost += Math.log(1 + cost); reflex.sense(see); val[T] = forward(v, LV, see, 0, av, false)[0]; let g = 0; for (let t = T - 1; t >= 0; t--) { const n = f * T + t; g = rew[t] + GAMMA * val[t + 1] - val[t] + GAMMA * LAM * g; ADV[n] = g; RET[n] = g + val[t]; ok[n] = 1; idx.push(n); }
      }
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; } let m = 0, s = 0; for (const n of idx) m += ADV[n]; m /= N; for (const n of idx) s += (ADV[n] - m) ** 2; s = Math.sqrt(s / N) + 1e-6; for (const n of idx) ADV[n] = (ADV[n] - m) / s; parentPort.postMessage({ ...out, n: FALLS });
    } else {
      const { p, v, std, part } = q, gp = new Float64Array(NP), gv = new Float64Array(NV), gs = new Float64Array(SAYS), d = new Float64Array(SAYS), e = [0]; let kl = 0, cnt = 0; const a = Math.floor((part * N) / MINI), b = Math.floor(((part + 1) * N) / MINI);
      for (let q1 = a; q1 < b; q1++) { const n = idx[q1], mu = forward(p, LP, X, n * SEES, ap, true); let lg = 0; for (let i = 0; i < SAYS; i++) { const z = (A[n * SAYS + i] - mu[i]) / std[i]; lg -= 0.5 * z * z + Math.log(std[i]); } const ratio = Math.exp(Math.min(5, lg - LG[n])), ad = ADV[n]; kl += LG[n] - lg; cnt++;
        const cut = (ad > 0 && ratio > 1 + CLIP) || (ad < 0 && ratio < 1 - CLIP); if (!cut) { for (let i = 0; i < SAYS; i++) { const z = (A[n * SAYS + i] - mu[i]) / std[i]; d[i] = (ratio * ad * z) / std[i]; gs[i] += ratio * ad * (z * z - 1); } backward(p, LP, X, n * SEES, ap, d, gp, true); }
        const pv = forward(v, LV, X, n * SEES, av, false)[0]; e[0] = RET[n] - pv; e[0] = Math.max(-5, Math.min(5, e[0])); backward(v, LV, X, n * SEES, av, e, gv, false); }
      for (const g of [gp, gv, gs]) for (let i = 0; i < g.length; i++) g[i] /= cnt; parentPort.postMessage({ gp, gv, gs, kl: kl / cnt }, [gp.buffer, gv.buffer, gs.buffer]);
    }
  });
} else {
  const [out, rounds = 200, from = '-', seed = 1] = process.argv.slice(2), r = rng(+seed), C = Math.max(1, +process.env.CORES || availableParallelism()), W = Array.from({ length: C }, () => new Worker(new URL(import.meta.url))), ask = (w, q) => new Promise((k) => { w.once('message', k); w.postMessage(q); });
  let p = new Float64Array(NP), v = new Float64Array(NV), ls = new Float64Array(SAYS).fill(Math.log(0.3)); for (const [w, L] of [[p, LP], [v, LV]]) L.forEach(({ k, n, m }, l) => { const s = (l === L.length - 1 ? 0.02 : 1) / Math.sqrt(m); for (let i = 0; i < n * (m + 1); i++) w[k + i] = i % (m + 1) ? s * Math.sqrt(3) * (2 * r() - 1) : 0; });
  let done = 0; if (from !== '-') { const o = JSON.parse(readFileSync(from)); p = Float64Array.from(o.w); if (o.v) v = Float64Array.from(o.v); if (o.ls) ls = Float64Array.from(o.ls); done = o.rounds || 0; }
  const adam = (w, lr0) => { const m = new Float64Array(w.length), u = new Float64Array(w.length); let t = 0; return (g, lr = lr0) => { t++; let n = 0; for (const x of g) n += x * x; const c = Math.min(1, 0.7 / Math.sqrt(n + 1e-12)), a = lr * Math.sqrt(1 - 0.999 ** t) / (1 - 0.9 ** t); for (let i = 0; i < w.length; i++) { const x = g[i] * c; m[i] = 0.9 * m[i] + 0.1 * x; u[i] = 0.999 * u[i] + 0.001 * x * x; w[i] += (a * m[i]) / (Math.sqrt(u[i]) + 1e-8); } }; }, op = adam(p, 3e-4), ov = adam(v, 1e-3), os = adam(ls, 1e-3); const t0 = Date.now(); let lr = 3e-4;
  const keep = () => writeFileSync(out, JSON.stringify({ shape: SHAPE, says: SAY, rounds: done, seed: +seed, w: Array.from(p, (x) => +x.toFixed(5)), v: Array.from(v, (x) => +x.toFixed(5)), ls: Array.from(ls, (x) => +x.toFixed(4)) }));
  for (let n = 0; n < +rounds; n++) {
    const std = ls.map(Math.exp), a = await Promise.all(W.map((w, i) => ask(w, { what: 'ride', p, v, std, seed: +seed * 100000 + (done * C + i + 1) }))); let kl = 0;
    for (let e = 0; e < EPOCHS && kl < 0.03; e++) for (let part = 0; part < MINI; part++) { const g = await Promise.all(W.map((w) => ask(w, { what: 'learn', p, v, std: ls.map(Math.exp), part }))), sum = (k) => { const o = g[0][k]; for (let i = 1; i < g.length; i++) for (let j = 0; j < o.length; j++) o[j] += g[i][k][j]; for (let j = 0; j < o.length; j++) o[j] /= g.length; return o; }; op(sum('gp'), lr); ov(sum('gv')); os(sum('gs')); for (let i = 0; i < SAYS; i++) ls[i] = Math.max(Math.log(0.08), Math.min(Math.log(0.4), ls[i])); kl = g.reduce((x, y) => x + y.kl, 0) / g.length; }
    lr = Math.max(5e-5, Math.min(1e-3, kl > 0.02 ? lr / 1.3 : kl < 0.008 ? lr * 1.15 : lr)); done++; if (n % 10 === 0 || n === rounds - 1) { const s = (k) => a.reduce((x, y) => x + y[k], 0) / (C * FALLS); console.log(`${done} reward ${s('reward').toFixed(2)} hurt ${s('cost').toFixed(2)} head ${(100 * s('head')).toFixed(0)}% feet ${(100 * s('feet')).toFixed(0)}% kl ${kl.toFixed(4)} lr ${lr.toExponential(1)} std ${(ls.reduce((x, y) => x + Math.exp(y), 0) / SAYS).toFixed(2)} ${((Date.now() - t0) / 1000).toFixed(0)}s`); keep(); }
  }
  keep(); process.exit();
}
