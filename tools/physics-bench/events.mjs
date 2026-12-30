/* Cuts a run into the pieces that can be judged: rolling in a tuck, gripped corners and braking slides, and rides each one on the rig. */
import { slidesOf } from '../calibration/riders.mjs';
import { rideRig } from './rig.mjs';

const KMH = 3.6;
export const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? NaN;
export const mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
export const rms = (a) => Math.sqrt(mean(a.map((x) => x * x)));
const MISS = 10; // degrees the gyro may be off after a slide before its angle is no longer used

/** The pieces of a run: { kind, t0, t1, from, s }. `from` is where the rig starts, a little earlier, so that it has settled; t0 to t1 is judged. */
export function pieces(run) {
  const S = run.samples, out = [], bad = (a, b) => run.holes.some(([h, k]) => h < b && k > a) || run.skip.some(([m, n]) => S.some((p) => p.t >= a && p.t <= b && p.s >= m && p.s <= n));
  const add = (kind, i, j, pre, post, more = {}) => {
    const t0 = S[i].t - (kind === 'slide' ? 0.2 : 0), t1 = S[j].t + post; if (t0 - pre < S[0].t || t1 > S[S.length - 1].t || bad(t0 - pre, t1)) return;
    if (kind !== 'slide' && S.some((p) => p.t >= t0 - pre && p.t < t0 && (p.phase === 'brake' || p.phase === 'push'))) return; // the rig would start in the middle of something else
    out.push({ kind, t0, t1, from: t0 - pre, s: S[i].s, v: S[i].speed, side: median(S.slice(i, j + 1).map((p) => Math.abs(p.sideG))), ...more });
  };
  for (const z of slidesOf(S)) {
    const w = S.slice(z.i0, z.i1 + 1), miss = Math.max(...w.map((p) => Math.abs(p.slipMiss)));
    add('slide', z.i0, z.i1, 1.0, 0.4, { miss, sure: miss <= MISS, angle: median(w.map((p) => Math.abs(p.slipDeg))), way: Math.sign(median(w.map((p) => p.slipDeg))) || 1 });
  }
  const straight = (p, most) => !run.gyro || Math.abs(p.slipDeg) < most; // without a gyro the angle can't be used to say he grips; the missing braking has to do
  const stretch = (kind, ok, least, most) => { let i = 0; while (i < S.length) { if (!ok(S[i])) { i++; continue; } let j = i; while (j < S.length - 1 && ok(S[j + 1]) && S[j + 1].t - S[i].t <= most) j++; if (S[j].t - S[i].t >= least) add(kind, i, j, kind === 'carve' ? 1.4 : 0.6, 0); i = j + 1; } };
  stretch('roll', (p) => p.phase === 'ride' && p.speed > 9 && straight(p, 10) && Math.abs(p.sideG) < 0.3, 2.9, 3);
  stretch('carve', (p) => (p.phase === 'ride' || p.phase === 'prep') && p.speed > 7 && straight(p, 12) && Math.abs(p.sideG) > 0.4, 0.8, 3);
  return out;
}

/** Air density at a height above the sea (m) and temperature (deg C). */
export const airAt = (alt, airC) => 1.225 * Math.exp(-alt / 8430) * 288.15 / (273.15 + airC);

/** How the rider stands in each kind of piece, as drag area: tucked, or what the game's own body model gives for his crouch in a corner or slide. */
function dragOf(physics, kind, tuck) {
  if (kind === 'roll') return tuck;
  const h = kind === 'slide' ? 0.62 : 0.56, arms = kind === 'slide' ? 0.6 : 0.3; // m of his middle over the deck, how far his arms are out [ASSUMED]
  return (s) => physics.bio.computeCdA(h, arms, s.slide, 0, tuck, 0.98);
}

/** The day's air temperature where it is known, 15 where not; `warmer` for trying others. */
export const warmth = (run, set = {}) => (run.airC ?? 15) + (set.warmer || 0);

/** Ride one piece. `set` changes what the rig is told: { mass, cda, hand, turn (deg added to the slide angle), press, tip, warmer, head, grip, tweak }. */
export function ride(physics, run, piece, spec, set) {
  const S = run.samples, slide = piece.kind === 'slide';
  let angle = null;
  if (slide) {
    if (piece.sure) { let i = 0; angle = (t) => { while (i > 0 && S[i].t > t) i--; while (i < S.length - 2 && S[i + 1].t <= t) i++; const q = S[i].slipDeg; return Math.max(-88, Math.min(88, q + (Math.abs(q) > 20 ? Math.sign(q) * (set.turn || 0) : 0))); }; }
    else { const a = piece.way * ((set.usual ?? 45) + (set.turn || 0)); angle = (t) => a * Math.max(0, Math.min(1, (t - piece.t0 + 0.05) / 0.35, (piece.t1 - 0.1 - t) / 0.35)); } // no angle to go by: the usual one, for as long as he braked
  }
  const rows = rideRig(physics, run.course, S, { t0: piece.from, t1: piece.t1, spec, mass: set.mass, cda: dragOf(physics, piece.kind, set.cda), rho: airAt(run.alt, warmth(run, set)), airC: warmth(run, set), press: set.press ?? 1.03, tip: set.tip ?? 0.15, hand: slide ? set.hand ?? 0.1 : 0, slide, angle, grip: set.grip ?? 1, head: set.head || 0, tweak: set.tweak });
  const on = rows.filter((r) => r.t >= piece.t0 - 1e-6), a = on[0], b = on[on.length - 1], mid = slide ? on.filter((r) => Math.abs(r.slip) > 20 && r.t > piece.t0 + 0.3 && r.t < piece.t1 - 0.4) : on;
  if (!Number.isFinite(b.v)) throw new Error('the simulation returned no speed: the physics under test is broken, or the rig is');
  const size = (f, q) => median(mid.map((r) => Math.hypot(r[f], r[q])));
  return { real: (b.real - a.real) * KMH, sim: (b.v - a.v) * KMH, off: ((b.v - a.v) - (b.real - a.real)) * KMH, force: mid.length ? size('fore', 'side') : null, forceReal: mid.length ? size('foreReal', 'sideReal') : null,
    // the way his path bends, over the piece: + means the simulation pulls harder into the corner than he did
    bend: mid.length ? mean(mid.map((r) => (r.side - r.sideReal) * Math.sign(r.sideReal || 1))) : null, slip: mid.length ? median(mid.map((r) => Math.abs(r.slip))) : 0, loose: Math.max(...on.map((r) => Math.abs(r.slip))) > 15, rows: on };
}
