/* Rides a piece of a road with the fast rider and says how good it was: lower is better. The same wishes as in the thinking rider's plans. */
import { loadTrackCourse } from '../../tools/calibration/loss.mjs';
import { mach1Gear } from '../../tools/calibration/riders.mjs';
import { rng } from '../controller/practice.mjs';
import { createInstinct } from './instinct.mjs';
import { STYLE, createRider } from './rider.mjs';

const courses = new Map(), { spec, grip } = mach1Gear(); spec.wheels.urethane = grip;
export const SIM = { hardware: spec, mass: 91, tuckCdA: 0.34, standCdA: 0.98, gloveMaxFrac: 0.24, gloveMu: 0.18 };
export const roadOf = (n) => { if (!courses.has(n)) courses.set(n, loadTrackCourse(n)); return courses.get(n); };

export function score(w, { road, seed, secs = 40, whole = false, checks = 0 }) {
  const course = roadOf(road), rand = rng(seed), r = createRider(course, { seed, sim: SIM, instinct: w && createInstinct(w), checks }), s0 = whole ? 50 : 20 + rand() * (course.lengthM - 500);
  r.start(s0, whole ? 6 : r.vRef[Math.floor(s0)] * (0.75 + 0.25 * rand()));
  const N = whole ? 60 * 900 : secs * 60, out = { cost: 0, off: 0, fell: 0, slides: 0, pre: 0, stops: 0, end: 0, time: 0 }; let away = 0, plan = null, peak = 0, k = 0, kicked = false, slow = 0;
  const done = () => { if (!plan) return; if (!kicked) { plan = null; return; } out.slides++; out.cost += 240 * 0.6 * Math.min(4, Math.max(0, Math.abs(peak - STYLE.peak[0]) / STYLE.peak[1] - 1)) ** 2 * 0.25 + 240 * STYLE.bother; if (!plan.quick) { out.cost += 240 * 0.5 * STYLE.minSwing * Math.max(0, STYLE.swingAt - (plan.away || 0)); if ((plan.away || 0) > 0.2) out.pre++; } else if (!plan.linked) out.cost += 240 * 0.25 * STYLE.hurry; plan = null; };
  for (; k < N; k++) {
    const m = r.step(), b = m.sim.s, i = Math.round(m.s), v = b.speed - r.vRef[Math.min(r.road.length - 1, i)], far = Math.abs(m.lat);
    if (m.plan && !(plan && m.plan.t0 === plan.t0)) { done(); plan = m.plan; plan.linked = m.k - m.slid < 150; peak = 0; kicked = false; } else if (m.plan) { m.plan.linked = plan.linked; plan = m.plan; }
    if (plan) { const u = m.k / 60 - plan.t0 - plan.lead; if (u > 0) { peak = Math.max(peak, Math.abs(b.slide) * 57.3); if (!kicked) { kicked = true; out.cost += 240 * 0.5 * STYLE.minCarve * Math.max(0, STYLE.kickAt - m.force * plan.side); } } else if (-b.slide * plan.side > 0.2) out.cost += 30; }
    if (!m.plan && Math.abs(b.slide) < 0.2) done();
    out.cost += (v > 0 ? 1.6 * v * v : STYLE.slow * Math.min(9, v * v) * 0.25) + 0.25 * Math.min(16, (m.lat - r.line[Math.min(r.line.length - 1, i)]) ** 2) + (far > STYLE.edge ? STYLE.fear * (far - STYLE.edge) : 0);
    if (far > 3.4) out.off++; if (m.lost === 13) { out.fell++; out.cost += 240 * 15; }
    slow = b.speed < 1.5 ? slow + 1 : 0; if (slow === 1 && whole) out.stops++; if (far > 6 || slow > (whole ? 480 : 0)) { out.lost = true; out.cost += whole ? 0 : 60 * (N - k); break; } if (m.s > course.lengthM - 12) break;
  }
  out.cost /= Math.max(600, whole ? k : Math.max(k, N * 0.5)); out.end = r.me.s; out.time = k / 60; out.length = course.lengthM; return out;
}
