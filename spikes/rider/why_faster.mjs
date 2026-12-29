/* Why is the computer rider faster than the recorded one? Splits the time between them by place, and looks at both the same way: what holds them back
   while rolling (as a drag area over weight), what their slides take off, and how hard they corner. Exam runs are left out. No positions, names or dates.
   With --fast the one that can ride live.
   Usage: node spikes/rider/why_faster.mjs <runs.json> [--rides n] [--style k=v,...] */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { loadRuns, mach1Gear, slidesOf } from '../../tools/calibration/riders.mjs';
import { fast } from './instinct.mjs';
import { createRider, STYLE } from './rider.mjs';
import { cornersOf, lookAt } from './road_ahead.mjs';

const args = process.argv.slice(2), opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d), G = 9.81, RHO = 1.17, STEP = 5;
const { course, runs: all } = loadRuns(args[0]), ex = resolve(dirname(args[0]), 'exam.json'), exam = existsSync(ex) ? JSON.parse(readFileSync(ex, 'utf8')).runs : [], runs = all.filter((r) => !exam.includes(r.id));
const style = { ...STYLE }; for (const p of opt('style', '').split(',').filter(Boolean)) { const [k, v] = p.split('='); style[k] = Array.isArray(style[k]) ? [+v, style[k][1]] : +v; }
const road = lookAt(course), corners = cornersOf(road), n = Math.floor(road.length / STEP), { spec, grip } = mach1Gear(); spec.wheels.urethane = grip;
const f = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '-'), q = (a, p) => (a.length ? [...a].sort((x, y) => x - y)[Math.round(p * (a.length - 1))] : NaN), mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
const row = (name, a, d = 2) => console.log(`  ${name.padEnd(50)} n ${String(a.length).padStart(4)} ${[0.1, 0.25, 0.5, 0.75, 0.9].map((p) => f(q(a, p), d).padStart(6)).join(' ')}`);
const y = (s) => { const i = Math.max(0, Math.min(road.length - 2, Math.floor(s))); return road[i].y + (road[i + 1].y - road[i].y) * (s - i); };

/** What a ride did, from points every 0.04 s or so with s, t, speed, side (g), loose (in a slide). */
function read(P) {
  const o = { v: new Array(n).fill(null), dt: new Array(n).fill(null), loose: new Array(n).fill(false), roll: [], fast: [], slow: [], cornerG: [], need: [], topG: [], slides: 0, slideH: 0, rollH: 0, len: P.at(-1).s - P[0].s, stopped: 0 };
  let a = 0; for (let i = 0; i < n; i++) { while (a < P.length - 1 && P[a].s < i * STEP) a++; let b = a; while (b < P.length - 1 && P[b].s < (i + 1) * STEP) b++; if (P[0].s <= i * STEP && P[b].s >= (i + 1) * STEP) { o.dt[i] = P[b].t - P[a].t; o.v[i] = P[a].speed; o.loose[i] = P.slice(a, b + 1).some((p) => p.loose); } }
  for (let i = 0; i < P.length - 1;) { // pieces of 2 s, or whole slides
    let j = i; const loose = P[i].loose; while (j < P.length - 1 && P[j].loose === loose && (loose || P[j].t < P[i].t + 2)) j++;
    const A = P[i], B = P[j], ds = B.s - A.s, lost = y(A.s) - y(B.s) - (B.speed ** 2 - A.speed ** 2) / 2 / G; // m of height
    if (loose) { o.slides++; o.slideH += lost; } else {
      o.rollH += lost; const M = P.slice(i, j + 1), v2 = mean(M.map((p) => p.speed ** 2)), side = mean(M.map((p) => Math.abs(p.side)));
      if (B.t - A.t > 1.7 && A.speed > 8 && ds > 10) { const area = (lost / ds * G - 0.0022 * G) / (0.5 * RHO * v2) * 1e4; (side < 0.25 ? o.roll : []).push(area); if (side < 0.25) (v2 > 14 ** 2 ? o.fast : o.slow).push(area); else o.cornerG.push(area); }
    }
    if (A.speed < 2) o.stopped += B.t - A.t; i = Math.max(j, i + 1);
  }
  for (const c of corners) { const M = P.filter((p) => p.s >= c.s0 && p.s <= c.s1); if (!M.length || M.some((p) => p.loose)) continue; o.topG.push(q(M.map((p) => Math.abs(p.side)), 0.8)); o.need.push(q(M.map((p) => p.speed), 0.5) * 3.6); }
  return o;
}
const real = runs.map((r) => { const S = r.samples, i0 = S.findIndex((p) => p.speed > 6 && p.s > 12), z = slidesOf(S), P = S.map((p, i) => ({ s: p.s, t: p.t, speed: p.speed, side: p.sideG, lon: p.lonG, loose: z.some((k) => i >= k.i0 && i <= k.i1) })).slice(i0); return { ...read(P), s0: P[0].s, v0: P[0].speed, s1: P.at(-1).s, P }; });
const rides = Array.from({ length: +opt('rides', 4) }, (_, k) => {
  const from = real[k % real.length], r = createRider(course, { ...fast(), style, seed: k + 1, sim: { hardware: spec, mass: 91, tuckCdA: 0.34, standCdA: 0.98, gloveMaxFrac: 0.24, gloveMu: 0.18 } }), P = []; r.start(from.s0, from.v0);
  for (let i = 0; i < 60 * 900; i++) { const m = r.step(), b = m.sim.s; if (i % 2 === 0) P.push({ s: m.s, t: i / 60, speed: b.speed, side: m.force, loose: Math.abs(b.slide) > 0.26 }); if (m.s > Math.min(from.s1, road.length - 10) - 2 || Math.abs(m.lat) > 15) break; }
  return { ...read(P), P };
}).filter((r) => r.P.at(-1).s > 0.9 * (road.length - 10));

console.log(`${road.length} m, down ${f(road[0].y - road.at(-1).y, 0)} m, ${real.length} recordings, ${rides.length} finished rides`);
const kind = new Array(n).fill('open'); for (const c of corners) { for (let s = c.s0 - 40; s < c.s0; s++) if (s >= 0 && kind[Math.floor(s / STEP)] === 'open') kind[Math.floor(s / STEP)] = 'before a corner'; } for (const c of corners) for (let s = c.s0; s <= c.s1; s++) kind[Math.min(n - 1, Math.floor(s / STEP))] = 'corner';
const sum = {}; for (let i = 0; i < n; i++) { const A = real.map((r) => r.dt[i]).filter((x) => x !== null), B = rides.map((r) => r.dt[i]).filter((x) => x !== null); if (!A.length || !B.length) continue; const key = kind[i], z = (sum[key] ||= { m: 0, he: 0, it: 0 }); z.m += STEP; z.he += mean(A); z.it += mean(B); }
console.log('time by place: metres, his s, rider s, his km/h, rider km/h'); for (const k in sum) { const z = sum[k]; console.log(`  ${k.padEnd(16)} ${String(z.m).padStart(5)} ${f(z.he).padStart(6)} ${f(z.it).padStart(6)} ${f(z.m / z.he * 3.6).padStart(6)} ${f(z.m / z.it * 3.6).padStart(6)}`); }
for (const [name, l] of [['he', real], ['rider', rides]]) {
  const km = l.reduce((s, r) => s + r.len, 0) / 1000, get = (k) => l.flatMap((r) => r[k]);
  console.log(`${name}: ${f(l.reduce((s, r) => s + r.slides, 0) / km)} slides per km; height used up per km: ${f(l.reduce((s, r) => s + r.slideH, 0) / km)} m in slides, ${f(l.reduce((s, r) => s + r.rollH, 0) / km)} m rolling; ${f(mean(l.map((r) => r.stopped)))} s standing still`);
  row('rolling nearly straight, held back by, cm2/kg', get('roll'), 0); row('  the same above 50 km/h', get('fast'), 0); row('  the same below 50 km/h', get('slow'), 0); row('carving (over 0.25 g), held back by, cm2/kg', get('cornerG'), 0); row('gripped corners, side force, g', get('topG')); row('gripped corners, speed, km/h', get('need'), 0);
  row('speed, km/h', l.flatMap((r) => r.v.filter((x) => x !== null).map((x) => x * 3.6)), 0);
}
console.log('for comparison, the simulated rider: 37 cm2/kg in a full tuck, 108 standing up');
console.log('how the gap opens: metres, his km/h, rider km/h, seconds he is behind'); let gap = 0; for (let i = 0; i < n; i++) { const A = real.map((r) => r.dt[i]).filter((x) => x !== null), B = rides.map((r) => r.dt[i]).filter((x) => x !== null); if (A.length && B.length) gap += mean(A) - mean(B); if (i % 40 === 39) { const w = (l) => mean(l.flatMap((r) => r.v.slice(i - 39, i + 1).filter((x) => x !== null))) * 3.6; console.log(`  ${(i + 1) * STEP}: ${f(w(real), 0)} ${f(w(rides), 0)} ${f(gap)}`); } }
