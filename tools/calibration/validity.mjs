/* Which parts of a recorded run may be compared with the simulation, and in what terms.
   The recorder's forward and side g are the change of speed and direction from GPS, so gravity along the road
   is still in them. sim2 reports what the wheels, glove and air do, with gravity left out. `addForces` puts the
   recording in sim2's terms. `labelPhases` then names what the rider was doing, from the forces alone. */
const G = 9.81;

/** Channels that each phase can judge. `after` is just past a slide, where the recorder can hold a stale slide angle.
    `shuffle` is a jolt while rolling: he moves his feet, or the road's height is off. Its forward g means nothing. */
export const PHASE_CHANNELS = Object.freeze({
  ride: ['pos', 'speed', 'foreG', 'sideG', 'slip', 'tilt'],
  prep: ['pos', 'speed', 'foreG', 'sideG', 'slip', 'tilt'],
  brake: ['pos', 'speed', 'foreG', 'sideG'],
  after: ['pos', 'speed', 'foreG', 'sideG'],
  shuffle: ['pos', 'speed'],
  push: [],
  stop: [],
});

/** True when `channel` may be scored for a sample labelled `phase`. Unlabelled samples count, as before. */
export const canScore = (phase, channel) => phase === undefined || PHASE_CHANNELS[phase].includes(channel);

/** Centred moving average over 2w+1 samples, shorter at the ends. */
function smooth(q, w) {
  const sum = new Float64Array(q.length + 1);
  for (let i = 0; i < q.length; i++) sum[i + 1] = sum[i] + q[i];
  return q.map((_, i) => {
    const a = Math.max(0, i - w), b = Math.min(q.length, i + w + 1);
    return (sum[b] - sum[a]) / (b - a);
  });
}

/** Central difference of `q` over the samples' time. */
function rate(q, samples) {
  return q.map((_, i) => {
    const a = Math.max(0, i - 1), b = Math.min(q.length - 1, i + 1);
    return (q[b] - q[a]) / Math.max(1e-3, samples[b].t - samples[a].t);
  });
}

/** Route height at arc length `s`. */
export function routeHeight(course, s) {
  const { arc, poly } = course;
  let lo = 0, hi = arc.length - 1;
  if (s <= 0) return poly[0][1];
  if (s >= arc[hi]) return poly[hi][1];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (arc[mid] <= s) lo = mid; else hi = mid;
  }
  return poly[lo][1] + (poly[hi][1] - poly[lo][1]) * (s - arc[lo]) / Math.max(1e-6, arc[hi] - arc[lo]);
}

/** Add `foreG` and `sideG` (+ forward, + right, gravity left out) to every sample. Slope is taken over 8 m of road. */
export function addForces(course, samples) {
  const dv = smooth(rate(smooth(samples.map((p) => p.speed), 2), samples), 2);
  samples.forEach((p, i) => {
    const rise = (routeHeight(course, p.s + 4) - routeHeight(course, p.s - 4)) / 8;
    p.foreG = dv[i] / G + rise;
    p.sideG = p.latG + Math.tan((p.bankDeg * Math.PI) / 180);
  });
  return samples;
}

/** Name what the rider is doing at each sample (`phase`): stop, push, brake, prep (1.5 s before a brake),
    after, shuffle, ride. He only pushes from the start or after a near stop (George, 2026-12-27), never while rolling. */
export function labelPhases(samples, { brakeG = 0.3, pushG = 0.25, prepS = 1.5, afterS = 1.0, setOffS = 8 } = {}) {
  const n = samples.length;
  const fore = smooth(samples.map((p) => p.foreG), 3);
  const braking = fore.map((f, i) => f < -brakeG && samples[i].speed > 4);
  const phase = new Array(n).fill('ride');
  const near = (flags, i, before, after) => {
    for (let j = i; j >= 0 && samples[i].t - samples[j].t <= before; j--) if (flags[j]) return true;
    for (let j = i; j < n && samples[j].t - samples[i].t <= after; j++) if (flags[j]) return true;
    return false;
  };
  const thrust = fore.map((f) => f > pushG);
  const slow = samples.map((p) => p.speed < 2);
  const settingOff = (i) => samples[i].t - samples[0].t < setOffS || near(slow, i, setOffS, 0);
  for (let i = 0; i < n; i++) {
    if (near(slow, i, 0.5, 0.5)) phase[i] = 'stop';
    else if (settingOff(i) && near(thrust, i, 0.8, 0.8)) phase[i] = 'push';
    else if (braking[i]) phase[i] = 'brake';
    else if (near(braking, i, afterS, 0)) phase[i] = 'after';
    else if (near(thrust, i, 0.4, 0.4)) phase[i] = 'shuffle';
    else if (near(braking, i, 0, prepS)) phase[i] = 'prep';
  }
  samples.forEach((p, i) => { p.phase = phase[i]; });
  return samples;
}

/** Contiguous stretches of `phase` as { i0, i1 }, at least `minS` long. */
export function stretches(samples, phase, minS = 0.4) {
  const out = [];
  let i0 = -1;
  for (let i = 0; i <= samples.length; i++) {
    const on = i < samples.length && samples[i].phase === phase;
    if (on && i0 < 0) i0 = i;
    if (!on && i0 >= 0) {
      if (samples[i - 1].t - samples[i0].t >= minS) out.push({ i0, i1: i - 1 });
      i0 = -1;
    }
  }
  return out;
}

/** Drag area (m^2) needed to explain each straight, steady window of riding, from the energy lost along the road. */
export function dragWindows(course, run, { env, mass, crr = 0.0022, durS = 3, minSpeed = 9 } = {}) {
  const { windX, windZ, rhoAir } = env;
  const out = [];
  const p = run.samples;
  const near = (i) => p.slice(Math.max(0, i - 6), i + 7);
  const mean = (a, f) => a.reduce((sum, q) => sum + f(q), 0) / a.length;
  let i = 0;
  while (i < p.length) {
    let j = i;
    while (j < p.length && p[j].t - p[i].t < durS) j++;
    if (j >= p.length) break;
    const win = p.slice(i, j + 1);
    const clean = win.every((q) => q.phase === 'ride' && q.speed > minSpeed && Math.abs(q.slipDeg) < 10 && Math.abs(q.sideG) < 0.35);
    if (!clean) { i += 12; continue; }
    const energy = (k) => 0.5 * mean(near(k), (q) => q.speed) ** 2 + G * mean(near(k), (q) => routeHeight(course, q.s));
    const dist = mean(win, (q) => q.speed) * (p[j].t - p[i].t);
    const loss = (energy(i) - energy(j)) / dist - crr * G;
    const air = mean(win, (q) => {
      const u = q.speed - windX * Math.cos(q.h) - windZ * Math.sin(q.h);
      return u * Math.abs(u);
    });
    out.push({ runId: run.id, t0: p[i].t, t1: p[j].t, s: p[i].s, cda: (2 * mass * loss) / (rhoAir * air) });
    i = j;
  }
  return out;
}
