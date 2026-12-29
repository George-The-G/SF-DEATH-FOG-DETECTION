/* Watches the thinking rider ride pieces of roads and writes down what he saw and what he did, for learn.mjs.
   Usage: node spikes/rider/watch.mjs <out.json> <seed> <seconds to work> <road,road,...> */
import { writeFileSync } from 'node:fs';
import { loadTrackCourse } from '../../tools/calibration/loss.mjs';
import { mach1Gear } from '../../tools/calibration/riders.mjs';
import { rng } from '../controller/practice.mjs';
import { createRider } from './rider.mjs';

const [, , out, seed, secs, names] = process.argv, rand = rng(+seed * 7919 + 1), courses = names.split(',').map((n) => loadTrackCourse(n)), { spec, grip } = mach1Gear(); spec.wheels.urethane = grip;
const starts = [], holds = [], t0 = Date.now(); let k = 0, bad = 0;
while (Date.now() - t0 < +secs * 1000) {
  const course = courses[Math.floor(rand() * courses.length)], S = [], H = []; let open = null;
  const r = createRider(course, { seed: +seed * 1000 + k++, sim: { hardware: spec, mass: 91, tuckCdA: 0.34, standCdA: 0.98, gloveMaxFrac: 0.24, gloveMu: 0.18 }, tell: (kind, f, a) => {
    if (kind === 'hold') { H.push({ f, a, k: r.me.k }); return; }
    const row = { f, plan: a && { ...a }, k: r.me.k }; S.push(row); if (a) open = { row, side: a.side, plan: r.me.plan }; } });
  const s0 = 20 + rand() * (course.lengthM - 500); r.start(s0, r.vRef[Math.floor(s0)] * (0.75 + 0.25 * rand()));
  let wrong = 1e9;
  for (let i = 0; i < 60 * 45; i++) {
    r.step(); const p = r.me.plan;
    if (open) { if (!p) { if (r.me.k / 60 - open.plan.t0 < open.plan.lead) open.row.plan = null; open = null; } else { open.plan = p; if (r.me.k / 60 - p.t0 <= p.lead + 0.02) Object.assign(open.row.plan, p, { side: open.side }); } }
    if (Math.abs(r.me.lat) > 3.4 || r.me.fell) { wrong = r.me.k; bad++; break; } if (r.me.s > course.lengthM - 60) break;
  }
  const fine = (q) => q.k < wrong - 270; // what led him off the road is no example
  for (const q of S) if (fine(q)) starts.push([q.f.map((x) => +x.toFixed(4)), q.plan ? [q.plan.quick ? 1 : 0, ...['side', 'lead', 'reach', 'ms', 'height', 'held', 'swing', 'setUp', 'swingFor', 'carveFor', 'creep'].map((n) => +q.plan[n].toFixed(3))] : 0]);
  for (const q of H) if (fine(q)) holds.push([q.f.map((x) => +x.toFixed(4)), +q.a[0].toFixed(3), +q.a[1].toFixed(3)]);
}
writeFileSync(out, JSON.stringify({ starts, holds })); console.log(out, k, 'pieces', bad, 'went wrong', starts.length, 'looks', starts.filter((x) => x[1]).length, 'slides begun', holds.length, 'holds');
