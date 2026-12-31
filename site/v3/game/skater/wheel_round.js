/* What a wheel that is no longer round does as it turns: it falls into each flat, or flies over it, and lands.
     dentAt(R, flats, a)       m the running surface stands back at the angle a of the wheel. flats: [[deep m, place rad], ...]
     thumpAt(wheel, flats, N, v)   what that comes to at v m/s
     thumps(wheel, N)          the same for a wheel in use: works a shape out once, then reads it
   Slowly, the axle goes down and up with each flat. From a brisk walk on the wheel can't fall fast enough: it leaves the road at the flat's first edge and lands on the other side, and near the speed at which its urethane likes to bounce it hops. Faster still
   it hardly has time to fall and the thump gets milder. While it is light or in the air it holds nothing, and a side force needs some way to build up again, so on average it holds less at its limit. Each landing takes some speed.
   It is worked out as a mass on a strip of springs, the urethane, over whole turns in steps of half a millimetre or less: at 25 mph a flat goes by in 1 or 2 ms, shorter than a step of the ride (board_sim.js), so the ride takes from here what it comes to on average.
   Nothing here is measured on a real wheel [ASSUMED]: the springs come from the urethane's hardness (grit.js), the damping from its rebound, the mass from the parts. No DOM, deterministic. */
import { PI, clamp } from '../core/dmath.js';
import { sinks } from './grit.js';

/** m/s that are worked out; between them it is read off a line. */
export const SPEEDS = [1, 2, 3.5, 5, 7, 10, 14, 19, 25, 33];
/** moves: kg besides the wheel itself that jump with it: a third of a 0.5 kg hanger, and a quarter of the 1.6 kg of deck, plate and shoe over that truck. bite: at the limit, the way a side force needs to build up is this much of what it is in a straight line. soak: Ns/m, what bushings and shoes take out of the jumping. */
export const ROUND = { moves: 0.57, n: 192, wait: 3, turns: 7, calm: 5, half: 0.016, parts: 13, bite: 0.4, soak: 60, step: 0.1 * 0.001, turn: 0.1 };
const TWO = 2 * PI, turnOf = (a) => a - TWO * Math.floor((a + PI) / TWO);

export function dentAt(R, flats, a) { let d = 0; for (const [f, place] of flats) if (f > 0) { const x = turnOf(a - place), q = f - R * x * x / 2; if (q > d) d = q; } return d; }
const dentsOf = (R, flats) => Float64Array.from({ length: ROUND.n }, (_, i) => dentAt(R, flats, i / ROUND.n * TWO));

/** wheel: { radius, patch, duroA, deep, loss, massEach, relaxLen }. load: how much what it carries goes up and down, as a share (root mean square). off: the share of the time it is off the road.
    drag: the force that costs, of the load. holds: what is left of the grip at its limit, 0 to 1. jumps: m the axle goes up and down (root mean square); falls: the same if it could follow its shape. */
export function thumpAt(wheel, flats, N, v, dent = dentsOf(wheel.radius, flats)) {
  const R = wheel.radius, n = ROUND.n, d0 = Math.max(5e-5, sinks(wheel.duroA, N, wheel.patch, wheel.deep ?? 1)), k = 3 * N / (4 * d0 * Math.sqrt(2 * R * d0)), m = wheel.massEach + ROUND.moves, stiff = 1.5 * N / d0, damp = (wheel.loss ?? 0.3) * Math.sqrt(stiff * m), L = (wheel.relaxLen ?? 0.05) * ROUND.bite;
  const parts = ROUND.parts, dx = 2 * ROUND.half / parts, da = new Float64Array(parts), cup = new Float64Array(parts); for (let j = 0; j < parts; j++) { const x = (j - (parts - 1) / 2) * dx; da[j] = x / R / TWO * n; cup[j] = x * x / (2 * R); }
  const fresh = (y) => { let F = 0; for (let j = 0; j < parts; j++) if (y > cup[j]) F += y - cup[j]; return F * k * dx; }; let still = d0; for (let q = 0; q < 30; q++) still -= (fresh(still) - N) / stiff; // where it stands when round
  const calm = v < ROUND.calm, wait = calm ? 1 : ROUND.wait, turns = calm ? 1 : ROUND.turns; // slowly every turn is like the last one, and takes far more steps
  const steps = Math.ceil(TWO * R / v / Math.min(1e-4, 5e-4 / v)), h = TWO * R / v / steps; let y = still, u = 0, lat = N, sum = 0, sq = 0, off = 0, lost = 0, held = 0, ys = 0, yy = 0, count = 0, ds = 0, dd = 0;
  for (let t = 0; t < wait + turns; t++) for (let i = 0; i < steps; i++) {
    const a = i / steps * n; let F = 0; for (let j = 0; j < parts; j++) { let p = a + da[j]; p -= n * Math.floor(p / n); const i0 = Math.floor(p), w = p - i0, g = y - cup[j] - dent[i0 % n] * (1 - w) - dent[(i0 + 1) % n] * w; if (g > 0) F += g; }
    F *= k * dx; const D = F > 0 ? damp * u * Math.min(1, F / N) : 0, all = Math.max(0, F + D); u += (N - all - ROUND.soak * u) / m * h; y += u * h; // y: how deep the axle is
    lat += (all - lat) * Math.min(1, v * h / L);
    if (t >= wait) { count++; sum += all; sq += all * all; if (all < 0.02 * N) off++; lost += (D + ROUND.soak * u) * u * h; held += Math.min(lat, all); ys += y; yy += y * y; }
  }
  for (const d of dent) { ds += d / n; dd += d * d / n; } const my = ys / count, mean = sum / count;
  return { load: Math.sqrt(Math.max(0, sq / count - mean * mean)) / N, off: off / count, drag: Math.max(0, lost) / (turns * TWO * R * N), holds: Math.min(1, held / count / N), jumps: Math.sqrt(Math.max(0, yy / count - my * my)), falls: Math.sqrt(Math.max(0, dd - ds * ds)) };
}

/** How much of what a hopping wheel loses at its limit it loses at this share of the limit's slip angle: little while it is barely leaned on, and little once it slides, since a sliding wheel needs no way to build its force up again. */
export const missing = (util) => (util < 1 ? util : clamp(1 - (util - 1) / 1.5, 0, 1));
/** What wheel does with the load N on it. read(flats, v, out) fills out with thumpAt's numbers at v; a shape's speed is worked out when it is first asked for (1 to 3 ms) and kept. The shape is rounded, so that a flat that wears by a hair is no new one: the same numbers come out wherever a ride is picked up. */
const MADE = new Map(), near = (v, step) => Math.round(v / step) * step;
export function thumps(wheel, N) {
  wheel = { radius: near(wheel.radius, 5e-4), patch: near(wheel.patch, 2e-3), duroA: near(wheel.duroA, 1), deep: Math.max(0.1, near(wheel.deep ?? 1, 0.1)), loss: near(wheel.loss ?? 0.3, 0.02), massEach: near(wheel.massEach, 0.01), relaxLen: near(wheel.relaxLen ?? 0.05, 2e-3) }; N = near(N, 5);
  const name = [...Object.values(wheel), N].join(); let read = MADE.get(name); if (!read) { if (MADE.size > 60) MADE.clear(); MADE.set(name, read = reader(wheel, N)); } return read; // rounded, so that a wheel that wears by a hair is no new one
}
function reader(wheel, N) {
  const kept = new Map(), KEYS = ['load', 'off', 'drag', 'holds', 'jumps'];
  return function read(flats, v, out) {
    let shape = flats.filter(([f]) => f >= ROUND.step).map(([f, a]) => [Math.round(f / ROUND.step), Math.round(turnOf(a - flats[0][1]) / ROUND.turn)]); out.load = out.off = out.drag = out.jumps = 0; out.holds = out.follow = 1; if (!shape.length) return out;
    const key = shape.join(); let t = kept.get(key); if (!t) { if (kept.size > 40) kept.clear(); shape = shape.map(([f, a]) => [f * ROUND.step, a * ROUND.turn]); kept.set(key, t = { shape, dent: dentsOf(wheel.radius, shape), at: [] }); }
    let i = 0; while (i < SPEEDS.length - 2 && v > SPEEDS[i + 1]) i++; const a = (t.at[i] ||= thumpAt(wheel, t.shape, N, SPEEDS[i], t.dent)), b = v > SPEEDS[i] ? (t.at[i + 1] ||= thumpAt(wheel, t.shape, N, SPEEDS[i + 1], t.dent)) : a, w = clamp((v - SPEEDS[i]) / (SPEEDS[i + 1] - SPEEDS[i]), 0, 1), s = clamp(v / SPEEDS[0], 0, 1);
    for (const q of KEYS) out[q] = a[q] + (b[q] - a[q]) * w; out.follow = 1 + (out.jumps / Math.max(1e-6, a.falls) - 1) * s; out.load *= s; out.off *= s; out.drag *= s; out.holds = 1 - (1 - out.holds) * s; return out; // slower than a walk it follows its shape
  };
}
