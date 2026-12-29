/* Rides a whole road with the computer rider and compares it with a rider's recordings of that road, and those with each other.
   Exam runs are left out unless --exam. Prints numbers along the road only.
   With --fast the one that can ride live.
   Usage: node spikes/rider/compare.mjs <runs.json> [--rides n] [--style corner=0.9,brake=0.4] [--mass kg] [--exam] [--places] */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { loadRuns, mach1Gear, slidesOf } from '../../tools/calibration/riders.mjs';
import { fast } from './instinct.mjs';
import { createRider, STYLE } from './rider.mjs';

const args = process.argv.slice(2), opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d), STEP = 5, NEAR = 25;
const { course, runs: all } = loadRuns(args[0]), ex = resolve(dirname(args[0]), 'exam.json'), exam = existsSync(ex) ? JSON.parse(readFileSync(ex, 'utf8')).runs : [];
const runs = all.filter((r) => args.includes('--exam') === exam.includes(r.id)), style = { ...STYLE };
for (const p of opt('style', '').split(',').filter(Boolean)) { const [k, v] = p.split('='); style[k] = Array.isArray(style[k]) ? [+v, style[k][1]] : +v; }
const { spec, grip } = mach1Gear(); spec.wheels.urethane = grip;
const rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / Math.max(1, a.length)), n = Math.floor(course.lengthM / STEP), mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

/** Speed (km/h), side place and slides of a ride, every STEP metres. */
const table = (pts) => { const t = { v: new Array(n).fill(null), lat: new Array(n).fill(null) }; for (const p of pts) { const i = Math.floor(p.s / STEP); if (i >= 0 && i < n && t.v[i] === null) { t.v[i] = p.speed * 3.6; t.lat[i] = p.lat; } } return t; };
const real = runs.map((r) => { const from = r.samples.findIndex((p) => p.speed > 6 && p.s > 12); return { ...table(r.samples.slice(from)), s0: r.samples[from].s, v0: r.samples[from].speed, s1: r.samples.at(-1).s, time: r.samples.at(-1).t - r.samples[from].t,
  slides: slidesOf(r.samples).map((z) => ({ s: r.samples[z.i0].s, side: Math.sign(r.samples[(z.i0 + z.i1) >> 1].slipDeg), lost: (r.samples[z.i0].speed - r.samples[z.i1].speed) * 3.6, peak: Math.max(...r.samples.slice(z.i0, z.i1).map((p) => Math.abs(p.slipDeg))) })) }; });

const rides = [];
for (let k = 0; k < +opt('rides', 2); k++) {
  const from = real[k % real.length], rider = createRider(course, { ...fast(), style, seed: k + 1, sim: { hardware: spec, mass: +opt('mass', 91), tuckCdA: 0.34, standCdA: 0.98, gloveMaxFrac: 0.24, gloveMu: 0.18 } }), pts = [], slides = []; let now = null, off = 0, falls = 0, was = 0, ticks = 0;
  rider.start(from.s0, from.v0);
  for (; ticks < 60 * 900; ticks++) {
    const m = rider.step(), b = m.sim.s, a = Math.abs(b.slide) * 57.3; pts.push({ s: m.s, speed: b.speed, lat: m.lat });
    if (Math.abs(m.lat) > 3.4) off++; if (m.lost === 13) falls++; was = m.lost;
    if (a > 20 && b.speed > 3) { now ||= { s: m.s, side: Math.sign(b.slide), v: b.speed, peak: 0, t: 0 }; now.peak = Math.max(now.peak, a); now.t++; } else if (now) { if (now.t > 15) slides.push({ ...now, lost: (now.v - b.speed) * 3.6 }); now = null; }
    if (m.s > Math.min(from.s1, course.lengthM - 8) - 2 || Math.abs(m.lat) > 15) break;
  }
  rides.push({ ...table(pts), slides, time: ticks / 60, off: off / 60, falls, end: rider.me.s, s0: from.s0, thoughts: rider.stats.thoughts });
}

const apart = (a, b, key) => rms(a[key].map((x, i) => (x === null || b[key][i] === null ? null : x - b[key][i])).filter((x) => x !== null));
/** Share of the slides of `a` that `b` has too, starting within NEAR metres and to the same side. */
const shared = (a, b) => { const hit = a.slides.filter((x) => b.slides.some((y) => Math.abs(x.s - y.s) < NEAR && x.side === y.side)).length; return [hit, a.slides.length]; };
const add = (l) => { const [h, m] = l.reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]); return `${h} of ${m} (${Math.round(100 * h / Math.max(1, m))} %)`; };
const pairs = (A, B) => A.flatMap((a, i) => B.map((b, j) => [a, b, i, j])).filter(([a, b]) => a !== b), RR = pairs(real, real), SR = pairs(rides, real), RS = pairs(real, rides), f = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '-');
console.log(`${course.lengthM.toFixed(0)} m, ${real.length} recordings, ${rides.length} rides`);
console.log(`speed at the same place, km/h apart: rider against him ${f(mean(SR.map(([a, b]) => apart(a, b, 'v'))))}, he against himself ${f(mean(RR.map(([a, b]) => apart(a, b, 'v'))))}`);
console.log(`place across the road, m apart: rider against him ${f(mean(SR.map(([a, b]) => apart(a, b, 'lat'))))}, he against himself ${f(mean(RR.map(([a, b]) => apart(a, b, 'lat'))))}`);
console.log(`his slides that the rider does too: ${add(RS.map(([a, b]) => shared(a, b)))}; the rider's slides that he does too: ${add(SR.map(([a, b]) => shared(a, b)))}; he against himself: ${add(RR.map(([a, b]) => shared(a, b)))}`);
const one = (r) => `${f(r.time, 0)} s, ${r.slides.length} slides, ${f(mean(r.slides.map((x) => x.lost)))} km/h off each, peak ${f(mean(r.slides.map((x) => x.peak)), 0)} deg`;
real.forEach((r, i) => console.log(`  recording ${i + 1}: ${one(r)}`)); rides.forEach((r, i) => console.log(`  ride ${i + 1}: ${one(r)}, ${r.falls} times past his balance, ${f(r.off)} s off the road, to ${f(r.end, 0)} m, ${r.thoughts} thoughts`));
if (args.includes('--places')) {
  console.log('  m: his speeds | rider speeds');
  for (let i = 0; i < n; i += 5) console.log(`  ${String(i * STEP).padStart(5)}: ${real.map((r) => f(r.v[i], 0).padStart(3)).join(' ')} | ${rides.map((r) => f(r.v[i], 0).padStart(3)).join(' ')}`);
  console.log('  slides at m (side):'); for (const [n, l] of [['his', real], ['rider', rides]]) l.forEach((r) => console.log(`   ${n}: ${r.slides.map((x) => `${x.s.toFixed(0)}${x.side > 0 ? 'R' : 'L'}`).join(' ')}`));
}
