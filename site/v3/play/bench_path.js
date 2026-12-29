/* The skater of the ride benchmark: where he is at every moment of a run (bench_ride.js). Worked out from the road alone, by the slope and the bends, so every road has him without a file of its own, he rides
   the same way on every visit, and new skating physics do not change where the pictures are taken. No DOM, no three.js. */
const G = 9.81, STEP = 2 /* m between two points */;
export const RIDE = { grip: 6.5 /* m/s2 he holds in a bend */, brake: 3 /* m/s2 a slide takes off */, roll: .12 /* m/s2 the wheels cost */, air: .0021 /* 1/m, drag for his weight, half tucked */, least: 5, most: 21 /* m/s */ };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** route: { length, at(m, out) -> x, z } (game/core/routes.js), ground(x, z) -> height in true metres. -> { length, seconds, at(t, out) }: out = m x z h speed bend (rad a metre, + to the right), and time(m): when he is there */
export function createRidePath(route, ground, R = RIDE) {
  const n = Math.max(3, Math.floor(route.length / STEP) + 1), d = route.length / (n - 1), P = [], q = {};
  for (let i = 0; i < n; i++) { route.at(i * d, q); P.push([q.x, q.z, ground(q.x, q.z)]); }
  const mean = (r, f) => P.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) { s += f(k); c++; } return s / c; }), span = (i, r) => [Math.max(0, i - r), Math.min(n - 1, i + r)];
  const Y = mean(5, (k) => P[k][2]), head = P.map((_, i) => { const [a, b] = span(i, 2); return Math.atan2(P[b][1] - P[a][1], P[b][0] - P[a][0]); }), turn = P.map((_, i) => { const [a, b] = span(i, 3); return wrap(head[b] - head[a]) / ((b - a) * d); }), bend = mean(3, (k) => turn[k]);
  const v = bend.map((k) => clamp(Math.sqrt(R.grip / Math.max(1e-6, Math.abs(k))), R.least, R.most)); v[0] = Math.min(v[0], R.least);
  for (let i = 1; i < n; i++) { const a = G * (Y[i - 1] - Y[i]) / d - R.roll - R.air * v[i - 1] ** 2; v[i] = clamp(Math.sqrt(Math.max(0, v[i - 1] ** 2 + 2 * a * d)), R.least, v[i]); } // as fast as the hill makes him
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * R.brake * d)); // and slow enough in time for the bend
  const T = [0]; for (let i = 1; i < n; i++) T.push(T[i - 1] + 2 * d / (v[i] + v[i - 1]));
  const find = (list, x) => { let lo = 0, hi = n - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (list[m] <= x) lo = m; else hi = m - 1; } return lo; };
  return {
    length: route.length, seconds: T[n - 1],
    time(m) { const f = clamp(m / d, 0, n - 1), i = Math.min(n - 2, Math.floor(f)); return T[i] + (T[i + 1] - T[i]) * (f - i); },
    at(t, out = {}) {
      const x = clamp(t, 0, T[n - 1]), i = find(T, x), f = (x - T[i]) / (T[i + 1] - T[i]), mix = (a, b) => a + (b - a) * f; out.m = (i + f) * d; route.at(out.m, q); out.x = q.x; out.z = q.z;
      out.h = wrap(head[i] + wrap(head[i + 1] - head[i]) * f); out.speed = mix(v[i], v[i + 1]); out.bend = mix(bend[i], bend[i + 1]); return out;
    },
  };
}
