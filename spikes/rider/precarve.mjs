/* The pre-carve: the short carve the other way that a rider does before he carves into a slide. For each recorded slide: is there one, how hard, how
   long, how early, did the road ask for it, which way he points when the board lets go, and whether it lets go more easily after one.
   Exam runs are left out. Prints no positions, names or dates.   Usage: node spikes/rider/precarve.mjs <runs.json...> */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { loadRuns, slidesOf } from '../../tools/calibration/riders.mjs';
import { lookAt } from './road_ahead.mjs';

const G = 9.81, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '-'), q = (a, p) => (a.length ? [...a].sort((x, y) => x - y)[Math.round(p * (a.length - 1))] : NaN);
const row = (n, a, d = 2) => console.log(`  ${n.padEnd(58)} n ${String(a.length).padStart(3)} ${[0.1, 0.25, 0.5, 0.75, 0.9].map((p) => f(q(a, p), d).padStart(6)).join(' ')}`), all = [];
process.argv.slice(2).forEach((file, k) => {
  const { course, runs } = loadRuns(file), road = lookAt(course), ex = resolve(dirname(file), 'exam.json'), exam = existsSync(ex) ? JSON.parse(readFileSync(ex, 'utf8')).runs : [], list = [];
  const curve = (s) => { let n = 0, t = 0; for (let i = Math.round(s) - 6; i <= s + 6; i++) if (road[i]) { t += road[i].curve; n++; } return t / Math.max(1, n); };
  for (const run of runs.filter((r) => !exam.includes(r.id))) {
    const S = run.samples, P = S.map((p, i) => { const a = S[Math.max(0, i - 3)], b = S[Math.min(S.length - 1, i + 3)]; return { ...p, dir: Math.atan2(b.z - a.z, b.x - a.x), need: p.speed ** 2 * curve(p.s) / G }; });
    let end = 0;
    for (const z of slidesOf(S)) {
      let i = Math.max(0, z.i0 - 5); while (i < z.i1 && Math.abs(P[i].slipDeg) < 15) i++; if (Math.abs(P[i].slipDeg) < 15) continue;
      const way = Math.sign(P[i].slipDeg), T = P[i].t, before = P.filter((p) => p.t > Math.max(T - 3, end) && p.t <= T), other = before.filter((p) => p.sideG * way < 0), low = other.reduce((m, p) => (p.sideG * way < m.sideG * way ? p : m), other[0] || P[i]);
      let a = P.indexOf(low), b = a; while (a > 0 && P[a - 1].sideG * way < -0.1) a--; while (b < i && P[b + 1].sideG * way < -0.1) b++;
      const cross = before.findLast((p) => p.sideG * way < 0), carve = before.filter((p) => p.t > (cross?.t ?? -Infinity)), h = road[Math.max(0, Math.min(road.length - 1, Math.round(P[i].s)))].h, now = P.slice(i), top = Math.max(...now.filter((p) => p.t < T + 1).map((p) => p.slipDeg * way));
      end = P[z.i1].t;
      list.push({ force: Math.max(0, -low.sideG * way), asked: Math.max(0, -low.need * way), early: T - low.t, long: P[b].t - P[a].t, carveFor: T - (cross?.t ?? T - 3), carveG: Math.max(...carve.map((p) => p.sideG * way), 0), swingV: (P[i].sideG - low.sideG) * way / Math.max(0.1, T - low.t),
        aim: wrap(P[i].dir - h) * way * 57.3, out: -low.lat * way, latAt: -P[i].lat * way, turnedOut: wrap(P[a].dir - P[b].dir) * way * 57.3, round: (now.find((p) => p.slipDeg * way > 0.9 * top)?.t ?? T) - T, top, v: P[i].speed * 3.6, need: P[i].need * way });
    }
  }
  all.push(...list); report(`road ${k + 1}`, list);
});
function report(name, l) {
  const yes = l.filter((x) => x.force >= 0.2), no = l.filter((x) => x.force < 0.2), own = yes.filter((x) => x.force - x.asked > 0.15);
  console.log(`${name}: ${l.length} slides, ${yes.length} with a carve the other way over 0.2 g in the 3 s before, ${own.length} of them clearly more than the road asked for`);
  row('pre-carve, strongest, g', yes.map((x) => x.force)); row('  what the road asked for there, g', yes.map((x) => x.asked)); row('  strongest so long before 15 deg, s', yes.map((x) => x.early)); row('  lasts (over 0.1 g), s', yes.map((x) => x.long)); row('  turns his path away by, deg', yes.map((x) => x.turnedOut), 1);
  row('from leaning the other way to 15 deg, s', yes.map((x) => x.carveFor)); row('side force swings over at, g per s', yes.map((x) => x.swingV));
  for (const [n, a] of [['with', yes], ['without', no]]) { row(`${n}: strongest carve into it before 15 deg, g`, a.map((x) => x.carveG)); row(`${n}: more than the road asked for there, g`, a.map((x) => x.carveG - Math.max(0, x.need))); row(`${n}: 15 deg to nearly widest, s`, a.map((x) => x.round)); row(`${n}: widest, deg`, a.map((x) => x.top), 0); row(`${n}: speed, km/h`, a.map((x) => x.v), 0); row(`${n}: he points into the corner by, deg from the road`, a.map((x) => x.aim), 1); row(`${n}: place at 15 deg, + outside of the corner, m`, a.map((x) => x.latAt), 1); }
}
if (process.argv.length > 3) report('all roads', all);
