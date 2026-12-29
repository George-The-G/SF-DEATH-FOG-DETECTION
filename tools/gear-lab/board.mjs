/* The whole board in a steady turn: both trucks in 3D on their bushings, four wheels with their own loads, the rider's weight where his feet put it.
   Each part has its own model (truck.mjs, bushing.mjs, wheel.mjs, mass.mjs, deck.mjs). This is where they meet: for a lean of the deck and a speed, how tight the board turns, how far each end's wheels slip, what the feet must hold, and which end lets go first.
     const b = boardOf(build, { lb, share })     a build as the tuning page keeps it
     turn(b, { lean, V })                        the steady turn at that lean (rad) and speed (m/s)
     limit(b, V)                                 the most it can turn before an end lets go, and which end
   How a steady turn is found. Both ends need the same sideways pull per load, the turn's acceleration over g (the board does not spin up, so the two side forces balance about its weight). Each end's wheels give that at some slip angle, read from that end's own curve: two wheels, the inner and the outer, each with its load and the way the road pushes it. Each truck steers by its lean, its load and that side force. The turn follows from where the two ends then point: curvature = (tan(front steer - front slip) + tan(rear steer + rear slip)) / wheelbase. The acceleration is searched until it agrees with itself.
   Loads on the wheels of one truck: half its load each, shifted by the moment the truck puts on the axle (`roll` of truck.mjs: the bushings press the inner wheel down) and by the side force, which acts at the road, a wheel's radius under the axle, and presses the outer one down.
   Left out, so far: the rider above his feet (the deck's lean is given; `hold` says what torque his feet must put in), the deck's flex and twist between the trucks, air, slope, warm wheels (warm.mjs), anything that changes in time. Lean to the right; to the left it is the mirror image.
   SI units; angles in rad. */
import { truckOf, sweep, fromStack } from './truck.mjs';
import { stackOf } from './bushing.mjs';
import { get, has } from './store.mjs';
import { placed } from './bushing_solve.mjs';
import { partsOf, whole } from './mass.mjs';
import { build as wheelBuilt } from './summary.mjs';
import { sideForce } from './wheel.mjs';
const { PI, tan, abs, max, min, log, exp, sign } = Math, G = 9.81, LB = 0.45359237, MM = 1e-3, DEG = PI / 180;

/** A wheel as the tuning page keeps it (mm, %, set in hundredths) as wheel.mjs wants it. */
export const wheelSpecOf = (w = {}) => ({ dia: (w.dia ?? 72) * MM, patch: (w.patch ?? 52) * MM, ...(w.width != null && { width: w.width * MM }), ...(w.lipR != null ? { lipR: w.lipR * MM } : { lip: w.lip ?? 'beveled' }), ...(w.coreDia != null && { coreDia: w.coreDia * MM }), ...(w.coreW != null && { coreW: w.coreW * MM }), set: (w.core ?? 0) / 100, duroA: w.duro ?? 78, rebound: (w.reb ?? 75) / 100, skin: w.skin === 'mold' ? 'all' : 'none' });

/** One wheel's side force over its load for any slip angle and load, read from a grid worked out once per speed: sideForce is too slow to ask thousands of times. way: 1 the road pushes the running surface toward the board (outer wheel of a turn), -1 away from it. */
export const GRID = { angles: [0, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 25, 30, 40, 50, 60].map((d) => d * DEG), loads: [15, 40, 90, 160, 233, 330, 460, 650, 900, 1300] };
function wheelCurves(built, V, T, { angles: ANGLES = GRID.angles, loads: LOADS = GRID.loads } = {}) {
  const grid = {}, same = !built.w.set, of = (way) => (grid[same ? 1 : way] ||= LOADS.map((N) => ANGLES.map((a) => (a ? sideForce(built.w, built.st, built.mu, N, a, V, way, T).muY : 0)))); // a wheel with its core in the middle is the same both ways
  return (alpha, N, way) => {
    if (!(N > 0)) return 0; const g = of(way), a = min(abs(alpha), ANGLES.at(-1)), n = min(max(N, LOADS[0]), LOADS.at(-1)); let i = 1; while (i < ANGLES.length - 1 && ANGLES[i] < a) i++; let j = 1; while (j < LOADS.length - 1 && LOADS[j] < n) j++;
    const u = (a - ANGLES[i - 1]) / (ANGLES[i] - ANGLES[i - 1]), v = log(n / LOADS[j - 1]) / log(LOADS[j] / LOADS[j - 1]), at = (jj) => g[jj][i - 1] + u * (g[jj][i] - g[jj][i - 1]);
    return sign(alpha) * (at(j - 1) + v * (at(j) - at(j - 1)));
  };
}

/** A build ready to be ridden. lb: the rider; share: of his weight on the front foot; bushings: 'solved' takes solved tables where they exist and the fast form where not (each end's `fast` then says so), 'fast' the fast form for both; firm: N per mm added to how firmly seat and bushings hold the hanger sideways on the kingpin (truck.mjs's least certain number, TRUCK.md), to see what hangs on it; wheel3d: false keeps the wheel from reading its solved shape (to compare wheels of which only some are solved); grid: { angles, loads } for a coarser wheel grid. */
const CURVES = new Map(); // one wheel's grid serves every board that rides it
export function boardOf(build = {}, { lb = 200, share = 0.6, road, bushings = 'solved', firm = 0, wheel3d = true, grid } = {}) {
  const made = partsOf(build, { weights: build.weights ?? [] }), own = whole(made.parts), [f, r] = made.trucks, base = f.axle[0] - r.axle[0], onFront = (x) => (x - r.axle[0]) / base, rider = lb * LB;
  const riderFront = share * onFront(made.feet[0]) + (1 - share) * onFront(made.feet[1]), kg = rider + own.kg, front = (rider * riderFront + own.kg * onFront(own.at[0])) / kg, w = build.wheels ?? {}, spec = wheelSpecOf(w), built = wheelBuilt(spec, road, { solved: wheel3d }), key = JSON.stringify([spec, built.mu.road, wheel3d, grid]);
  const ends = ['front', 'rear'].map((k, i) => {
    const spec = build[k] ?? {}, t = truckOf(spec, { width: build.width, concave: build.concave, flush: build.flush, micro: build.micro, wheelDia: w.dia, wheelWidth: w.width, coreW: w.coreW, set: (w.core ?? 0) / 100 }), all = bushings === 'solved' && ['bs', 'rs'].every((s) => has(placed(t.spec[s], t.spec)));
    return { name: k, t, bush: fromStack(stackOf(t.spec, all ? get : undefined).force, firm * 1e3), fast: !all, N: kg * G * (i ? 1 - front : front), track: 2 * made.trucks[i].out };
  });
  return { build, kg, own: own.kg, base, front, ends, built, R: made.R, lb, share, half: made.d.W, wheelAt: (V, T = built.mu.road.T) => { const k = `${key} ${V} ${T}`; if (!CURVES.has(k)) CURVES.set(k, wheelCurves(built, V, T, grid)); return CURVES.get(k); } };
}

/** One end at a lean, carrying the side force that goes with `acc` (m/s2 of turn). Returns its truck's state, the loads on its inner and outer wheel, and mu(slip): the side force over the end's load that its two wheels give at a slip angle. */
function endAt(b, e, lean, acc, wheel) {
  const F = e.N * acc / G, s = sweep(e.t, { load: e.N, side: F, leans: [lean], bushings: e.bush })[0], shift = -s.roll / e.track - F * b.R / e.track, raw = e.N / 2 + shift, inner = max(0, min(e.N, raw)), outer = e.N - inner;
  return { s, F, inner, outer, lifts: raw <= 0 ? 'inner' : raw >= e.N ? 'outer' : null, mu: (slip) => (outer * wheel(slip, outer, 1) + inner * wheel(slip, inner, -1)) / e.N };
}
/** The most an end's wheels hold, and the slip angle where; and the slip angle at which they hold `want` on the way up to that (null past it). */
function slipFor(mu, want) {
  let top = 0, at = 0; for (let a = 1; a <= 30; a += 0.5) { const m = mu(a * DEG); if (m > top) { top = m; at = a * DEG; } }
  if (want > top) return { top, at, slip: null }; let lo = 0, hi = at; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (mu(m) < want) lo = m; else hi = m; } return { top, at, slip: (lo + hi) / 2 };
}

/** The steady turn at a lean of the deck (rad, to the right) and a speed (m/s). T: C of the wheels' surface as it comes round (the road's own if not given).
    Returns { holds, g (the turn's acceleration over g), radius (m), ideal (m: the radius with wheels that do not slip, at no side force), steer [front, rear] (rad, each into the turn), slip [front, rear] (rad), used [front, rear] (how much of what each end's wheels can hold is in use), wheels [[inner, outer], [inner, outer]] (N), lifts [front, rear] ('inner' or 'outer' when that wheel's load has come down to nothing: past that the hanger tips and this model ends), hold (Nm the feet put into the deck to keep the lean), toRail (how far from the deck's middle his weight must press for that, 1 = at the rail; taken with the force he presses the deck with, his weight and the turn's pull along his lean), first ('front' or 'rear': the end nearer its limit) }.
    When no steady turn exists at that lean and speed, an end has let go: holds false, `first` says which, and the rest is the state at the most the board can turn. */
export function turn(b, { lean, V, T }) {
  const wheel = b.wheelAt(V, T), at = (acc) => {
    const e = b.ends.map((end) => endAt(b, end, lean, acc, wheel)), q = e.map((x) => slipFor(x.mu, acc / G)), ok = q.every((x) => x.slip != null), slip = q.map((x) => x.slip ?? x.at);
    return { e, q, ok, slip, acc, out: V * V * (tan(e[0].s.steer - slip[0]) + tan(e[1].s.steer + slip[1])) / b.base };
  };
  const free = at(0), ideal = b.base / (tan(free.e[0].s.steer) + tan(free.e[1].s.steer));
  if (!(free.out > 0)) return report(b, free, V, ideal, null);
  /* The turn's acceleration is where out(acc) = acc. Below it the ends point into a harder turn than acc, above it into a milder one, or an end has given up. First a ceiling, then the crossing between floor and ceiling, guessed along the straight line between them and kept away from the edges. */
  let lo = 0, glo = free.out, s = free, hi = min(free.out, 1.3 * G), x = at(hi), bad = (y) => !(y.ok && y.out >= y.acc), gap = (y) => (y.ok ? y.out - y.acc : min(y.out - y.acc, -1e-3));
  for (let k = 0; k < 30 && !bad(x); k++) { lo = hi; glo = x.out - x.acc; s = x; hi *= 1.5; x = at(hi); }
  let top = x, ghi = gap(x);
  for (let k = 0; k < 40 && hi - lo > 1e-3 * hi; k++) { const w = hi - lo, m = min(hi - 0.1 * w, max(lo + 0.1 * w, lo + w * glo / (glo - ghi))); x = at(m); if (bad(x)) { hi = m; top = x; ghi = gap(x); } else { lo = m; s = x; glo = x.out - x.acc; } }
  return report(b, s, V, ideal, top.ok || abs(s.out - s.acc) < 5e-3 * max(1, s.acc) ? null : top);
}
/* gone: the state just past the last steady one, when an end gave up there. */
function report(b, s, V, ideal, gone) {
  const used = s.q.map((x) => min(1, (s.acc / G) / x.top)), lean = s.e[0].s.lean, hold = s.e.reduce((n, x) => n + x.s.hold, 0), press = b.kg * G * (Math.cos(lean) + s.acc / G * Math.sin(lean));
  const over = gone && gone.q.map((x) => (gone.acc / G) / x.top), first = over ? (over[0] >= over[1] ? 'front' : 'rear') : used[0] >= used[1] ? 'front' : 'rear';
  return { holds: !gone, g: s.acc / G, radius: s.acc > 0 ? V * V / s.acc : Infinity, ideal, steer: s.e.map((x) => x.s.steer), slip: s.slip.slice(), used, wheels: s.e.map((x) => [x.inner, x.outer]), lifts: s.e.map((x) => x.lifts), hold, toRail: hold / press / b.half, bite: s.e.map((x) => x.s.bite), first };
}

/** The most the board can turn at a speed, whatever the lean: leans are tried from 1 degree up until an end lets go or a wheel meets the deck. Returns { g, lean (rad), first, radius, by ('grip': an end let go; 'bite': a wheel met the deck; 'lift': a wheel left the road; 'rail': the rider's weight would have to press outside the deck; 'lean': none of these up to `most` degrees), turns: every lean tried }. */
export function limit(b, V, { T, most = 30, step = 1 } = {}) {
  const turns = []; let best = null, by = 'lean';
  for (let d = step; d <= most + 1e-9; d += step) { const t = turn(b, { lean: d * DEG, V, T }); t.lean = d * DEG; turns.push(t); if (!best || t.g > best.g) best = t; if (!t.holds) { by = 'grip'; break; } if (min(...t.bite) <= 0) { by = 'bite'; break; } if (t.lifts.some(Boolean)) { by = 'lift'; break; } if (abs(t.toRail) > 1) { by = 'rail'; break; } }
  return { g: best.g, lean: best.lean, first: best.first, radius: best.radius, by, turns };
}

/** A board's handling at one speed in a few numbers.
    gain: g of turn per degree of lean, at 1 degree. at: the turn of `g` (0.4): lean (rad), wide (its radius over the radius with wheels that do not slip), slip [front, rear], push (front slip less rear slip, rad: above nought the front runs wide, below the rear steps out), hold, toRail, wheels; null if the board cannot turn that hard. most: limit(). */
export function character(b, V, { g = 0.4, T } = {}) {
  const one = turn(b, { lean: DEG, V, T }), most = limit(b, V, { T }); let at = null;
  if (most.g > g) { let lo = 0, hi = most.turns.find((t) => t.g >= g).lean; for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; if (turn(b, { lean: m, V, T }).g < g) lo = m; else hi = m; } const t = turn(b, { lean: hi, V, T }); at = { lean: hi, wide: t.radius / t.ideal, slip: t.slip, push: t.slip[0] - t.slip[1], hold: t.hold, toRail: t.toRail, wheels: t.wheels }; }
  return { V, gain: one.g, at, most };
}
