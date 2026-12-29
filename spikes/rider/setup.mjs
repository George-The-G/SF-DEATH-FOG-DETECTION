/* How a rider sets a slide up: the side force of the carve before the wheels let go, for how long, and how fast the board then comes round.
   A recorded rider beside the computer rider on the same road. Exam runs are left out. Prints no positions, names or dates.
   With --fast the one that can ride live.
   Usage: node spikes/rider/setup.mjs <runs.json> [--rides n] [--style k=v,...] */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { loadRuns, mach1Gear, slidesOf } from '../../tools/calibration/riders.mjs';
import { fast } from './instinct.mjs';
import { createRider, STYLE } from './rider.mjs';

const args = process.argv.slice(2), opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d), G = 9.81, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const q = (a, p) => [...a].sort((x, y) => x - y)[Math.round(p * (a.length - 1))], f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '-');
const { course, runs: all } = loadRuns(args[0]), ex = resolve(dirname(args[0]), 'exam.json'), exam = existsSync(ex) ? JSON.parse(readFileSync(ex, 'utf8')).runs : [], runs = all.filter((r) => !exam.includes(r.id));
const style = { ...STYLE }; for (const p of opt('style', '').split(',').filter(Boolean)) { const [k, v] = p.split('='); style[k] = Array.isArray(style[k]) ? [+v, style[k][1]] : +v; }

/** pts: { t, speed, slip (deg), side (g, + to the right) }, evenly in time or not. from: where each slide may begin. */
export function setUps(pts, from) {
  return from.map((i0) => {
    let i = i0; while (i < pts.length - 1 && Math.abs(pts[i].slip) < 15 && pts[i].t < pts[i0].t + 1.5) i++; if (Math.abs(pts[i].slip) < 15) return null;
    const way = Math.sign(pts[i].slip), t = pts[i].t, at = (d) => pts.reduce((b, p) => (Math.abs(p.t - t - d) < Math.abs(b.t - t - d) ? p : b), pts[i]).side * way, before = [-1.5, -1.2, -0.9, -0.6, -0.4, -0.2].map(at);
    let j = i; while (j > 0 && pts[j].t > t - 3 && (pts[j].t > t - 0.15 || pts[j].side * way > 0.15)) j--;
    const after = pts.filter((p) => p.t >= t && p.t < t + 1), top = Math.max(...after.map((p) => p.slip * way)), full = after.find((p) => p.slip * way > 0.9 * top);
    return { before, carve: t - pts[j].t, round: full.t - t, top };
  }).filter(Boolean);
}
const say = (name, l) => {
  console.log(`${name}: ${l.length} slides`); const row = (n, a) => console.log(`  ${n.padEnd(38)} ${[0.1, 0.25, 0.5, 0.75, 0.9].map((p) => f(q(a, p)).padStart(6)).join(' ')}`);
  [-1.5, -1.2, -0.9, -0.6, -0.4, -0.2].forEach((d, i) => row(`side force ${-d} s before, g, + into it`, l.map((x) => x.before[i]))); row('carving into it before (over 0.15 g), s', l.map((x) => x.carve)); row('from 15 deg to nearly its widest, s', l.map((x) => x.round));
};
const real = runs.flatMap((r) => { const S = r.samples, pts = S.map((p) => ({ t: p.t, speed: p.speed, slip: p.slipDeg, side: p.sideG })); return setUps(pts, slidesOf(S).map((z) => Math.max(0, z.i0 - 5))); });
console.log(`${''.padEnd(40)}   10 %   25 %   half   75 %   90 %`); say('recorded', real);
const { spec, grip } = mach1Gear(); spec.wheels.urethane = grip; const mine = [];
for (let k = 0; k < +opt('rides', 2); k++) {
  const r = createRider(course, { ...fast(), style, seed: k + 1, sim: { hardware: spec, mass: 91, tuckCdA: 0.34, standCdA: 0.98, gloveMaxFrac: 0.24, gloveMu: 0.18 } }), pts = [], dir = [], from = []; r.start(50, 6); let quiet = 99;
  for (let i = 0; i < 60 * 900; i++) {
    const m = r.step(), b = m.sim.s, slip = b.slide * 57.3; dir.push(Math.atan2(b.vz, b.vx)); const n = dir.length - 1, w = 9;
    pts.push({ t: i / 60, speed: b.speed, slip, side: 0 }); if (n >= 2 * w) pts[n - w].side = wrap(dir[n] - dir[n - 2 * w]) * 60 / (2 * w) * b.speed / G; // over 0.3 s, about what a recording resolves
    if (Math.abs(slip) > 15) { if (quiet > 30) from.push(i); quiet = 0; } else quiet++;
    if (m.s > course.lengthM - 15 || Math.abs(m.lat) > 15) break;
  }
  mine.push(...setUps(pts, from));
}
say('computer rider', mine.filter((x) => x.top > 30));
