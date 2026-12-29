/* A recorded rider's habits, as numbers that hold on any road: how hard he corners, where before a corner he slides, to which side, how much
   speed he takes off, which line he rides. Runs in exam.json beside the files are left out. Prints no positions, names or dates.
   Usage: node spikes/rider/habits.mjs <runs.json...> */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { loadRuns, slidesOf } from '../../tools/calibration/riders.mjs';
import { cornersOf, lookAt } from './road_ahead.mjs';

const G = 9.81, sort = (a) => [...a].sort((x, y) => x - y), q = (a, p) => (a.length ? sort(a)[Math.round(p * (a.length - 1))] : NaN), f = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '-');
const five = (name, a, d = 2) => console.log(`  ${name.padEnd(44)} n ${String(a.length).padStart(3)}  ${[0.1, 0.25, 0.5, 0.75, 0.9].map((p) => f(q(a, p), d).padStart(6)).join(' ')}`);

process.argv.slice(2).forEach((file, k) => {
  const { course, runs } = loadRuns(file), road = lookAt(course), corners = cornersOf(road), ex = resolve(dirname(file), 'exam.json'), exam = existsSync(ex) ? JSON.parse(readFileSync(ex, 'utf8')).runs : [];
  const mine = runs.filter((r) => !exam.includes(r.id)), slides = [], free = [], line = { in: [], apex: [], out: [] }, tops = [];
  for (const run of mine) {
    const S = run.samples, at = (s) => S.reduce((b, p) => (Math.abs(p.s - s) < Math.abs(b.s - s) ? p : b), S[0]), zones = slidesOf(S);
    tops.push(q(S.map((p) => p.speed * 3.6), 0.95));
    for (const z of zones) {
      const a = S[z.i0], b = S[z.i1], mid = S.slice(z.i0, z.i1 + 1), next = corners.find((c) => c.s1 > a.s + 2), peak = mid.reduce((m, p) => (Math.abs(p.slipDeg) > Math.abs(m.slipDeg) ? p : m), a), side = Math.sign(S[(z.i0 + z.i1) >> 1].slipDeg) || 1;
      slides.push({ v0: a.speed * 3.6, v1: b.speed * 3.6, dur: b.t - a.t, peak: Math.abs(peak.slipDeg), sure: Math.max(...mid.map((p) => Math.abs(p.slipMiss ?? 0))) < 12, len: b.s - a.s, lat0: a.lat, side,
        ...(next ? { toApex: next.apex - a.s, endToApex: next.apex - b.s, into: next.side === side, turn: next.side, R: 1 / next.curve, deg: next.turn * 57.3, apexG: at(next.apex).speed ** 2 * next.curve / G, wantG: a.speed ** 2 * next.curve / G } : {}) });
    }
    for (const c of corners) {
      const p = at(c.apex); if (Math.abs(p.s - c.apex) > 3) continue;
      const slid = zones.some((z) => S[z.i1].s > c.s0 - 45 && S[z.i0].s < c.s1);
      free.push({ slid, v: p.speed * 3.6, g: p.speed ** 2 * c.curve / G, sideG: q(S.filter((x) => x.s >= c.s0 && x.s <= c.s1).map((x) => Math.abs(x.sideG)), 0.8), R: 1 / c.curve });
      line.in.push(at(c.s0 - 12).lat * c.side); line.apex.push(p.lat * c.side); line.out.push(at(c.s1 + 12).lat * c.side);
    }
  }
  console.log(`road ${k + 1}: ${road.length} m, ${corners.length} corners, ${mine.length} runs, ${slides.length} slides, fast (95th percentile) ${f(q(tops, 0.5))} km/h`);
  console.log(`  ${''.padEnd(44)}         10 %   25 %   half   75 %   90 %`);
  const s = slides.filter((x) => x.R);
  five('gripped corner, v2/R at the apex, g', free.filter((c) => !c.slid).map((c) => c.g)); five('gripped corner, side force 80th pct, g', free.filter((c) => !c.slid).map((c) => c.sideG));
  five('slid corner, v2/R at the apex, g', free.filter((c) => c.slid).map((c) => c.g)); five('slid corner, v2/R had he not slid, g', s.map((x) => x.wantG));
  five('slide start before the apex, m', s.map((x) => x.toApex), 0); five('slide end before the apex, m', s.map((x) => x.endToApex), 0);
  five('speed at the start, km/h', slides.map((x) => x.v0), 0); five('speed at the end, km/h', slides.map((x) => x.v1), 0); five('speed taken off, km/h', slides.map((x) => x.v0 - x.v1), 1); five('time braking, s', slides.map((x) => x.dur)); five('peak angle (trusted), deg', slides.filter((x) => x.sure).map((x) => x.peak), 0);
  five('braking, g along the road', slides.map((x) => (x.v0 - x.v1) / 3.6 / x.dur / G));
  five('place before a corner, + inside, m', line.in, 1); five('place at the apex, + inside, m', line.apex, 1); five('place after a corner, + inside, m', line.out, 1);
  const say = (n, a) => console.log(`  ${n}: ${a.filter((x) => x.into).length} of ${a.length} with the nose turned into the corner`);
  say('right corners', s.filter((x) => x.turn > 0)); say('left corners', s.filter((x) => x.turn < 0));
  console.log('  each slide: speed in, out, seconds, peak | start to apex, end to apex, radius, turn | side with the corner? | v2/R in, at apex');
  for (const x of slides) console.log(`   ${f(x.v0, 0)} ${f(x.v1, 0)} ${f(x.dur)} ${f(x.peak, 0)}${x.sure ? '' : '?'} | ${f(x.toApex, 0)} ${f(x.endToApex, 0)} R${f(x.R, 0)} ${f((x.turn || 0) * (x.deg || 0), 0)} | ${x.into === undefined ? '-' : x.into ? 'into' : 'away'} | ${f(x.wantG)} ${f(x.apexG)}`);
  console.log(`  corners he gripped faster than 0.45 g: ${free.filter((c) => !c.slid && c.g > 0.45).length}; corners by run both slid and gripped: ${corners.length * mine.length - free.length} missing`);
});
