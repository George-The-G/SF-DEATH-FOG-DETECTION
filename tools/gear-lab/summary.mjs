/* One wheel's numbers, as a rider would ask for them, and the same in the form the live game uses today. */
import { urethane, tanDelta } from './urethane.mjs';
import { frictionTable, ROADS } from './friction.mjs';
import { wheelOf, strips, press, sideForce, rolling, curve } from './wheel.mjs';
import { solvedOf } from './wheel3d_store.mjs';
const D = Math.PI / 180, mean = (a) => a.reduce((n, x) => n + x, 0) / a.length;

/** A wheel ready to be asked. Where its running surface was solved in 3D (wheel3d_store.mjs) the load across the running surface comes from that table; `solved: false` keeps the strips' own springs. */
export const MODE = { solved: true }; // false: no wheel reads a solved shape
export function build(spec, road = ROADS.asphalt, { solved = MODE.solved } = {}) { const m = urethane(spec), w = wheelOf(spec), st = strips(w, m); if (solved) st.solved = solvedOf(w); return { m, w, st, mu: frictionTable(m, road) }; }
/** peak: the most side force over the load; at: where (degrees); stiff: side force per radian near straight, over the load; slide: mean from 40 to 60 degrees of slide; ratio: peak over slide; sideways: at 90 degrees;
    lips: share of the load on the lips' rounding when rolling straight, at the limit and in a slide (on the outside wheels of a turn); crr: rolling resistance; spring: N/mm the wheel gives the road's bumps; lossy: how much of a bump's energy it swallows (loss tangent at 100 Hz). */
export function summary(spec, { load = 233, speed = 10, road = ROADS.asphalt, built = build(spec, road) } = {}) {
  const { m, w, st, mu } = built, at = (a, F = load, V = speed) => sideForce(w, st, mu, F, a * D, V).muY, fine = [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 21, 25], ys = fine.map((a) => at(a)), i = ys.indexOf(Math.max(...ys)), slide = mean([40, 50, 60].map((a) => at(a))), c = press(w, st, load);
  return { peak: ys[i], at: fine[i], stiff: at(0.5) / (0.5 * D), slide, ratio: ys[i] / slide, sideways: at(90), crr: rolling(w, st, m, load, speed), spring: 1.5 * load / c.delta / 1e3, lossy: tanDelta(m, 2 * Math.PI * 100), patchLong: c.long, patchWide: c.wide, pressure: load / c.area, lips: [c.lips, sideForce(w, st, mu, load, fine[i] * D, speed).patch.lips, sideForce(w, st, mu, load, 50 * D, speed).patch.lips], solved: !!st.solved };
}
/** The same wheel as the numbers compileWheel in site/v3/game/skater/hardware.js returns, read off the curves. */
export function liveForm(spec, { load = 233, road = ROADS.asphalt, built = build(spec, road) } = {}) {
  const { m, w, st, mu } = built, c = curve(w, st, mu, load, 8), pk = (F, V) => Math.max(...[5, 6, 7, 8, 10, 12, 15, 18, 22].map((a) => sideForce(w, st, mu, F, a * D, V).muY)), sl = (V) => mean([40, 50, 60].map((a) => sideForce(w, st, mu, load, a * D, V).muY));
  const [s4, s10, s18] = [4, 10, 18].map(sl), half = Math.max(4, (18 * s18 - 4 * s4) / Math.max(1e-3, s4 - s18)), base = s10 * (1 + 10 / half), slide = base / (1 + 8 / half);
  let best = [1e9, 1.3]; for (let n = 0.6; n <= 3; n += 0.1) { let e = 0; c.angles.forEach((a, k) => { if (a > c.peakAt && a <= 45 * D) e += (slide + (c.peak - slide) * Math.exp(-(((a - c.peakAt) / Math.max(0.06, c.peakAt * 1.45)) ** n)) - c.muY[k]) ** 2; }); if (e < best[0]) best = [e, n]; }
  return { muPeak: c.peak, alphaPeakRad: c.peakAt, cornerStiff: c.stiff, muSlideBase: base, speedHalfV: half, falloffExp: +best[1].toFixed(1), loadExp: -Math.log(pk(380, 8) / pk(140, 8)) / Math.log(380 / 140), crr: rolling(w, st, m, load, 8), patch: w.patch, diameter: w.dia };
}
