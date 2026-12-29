/* The whole board in a steady turn: both trucks in 3D on their bushings, four wheels with their own loads, the rider's weight where his feet put it.
   Each part has its own model (truck.mjs, bushing.mjs, wheel.mjs, mass.mjs, deck.mjs). This is where they meet: for a lean of the deck and a speed, how tight the board turns, how far each end's wheels slip, what the feet must hold, and which end lets go first.
     const b = boardOf(build, { lb, share })     a build as the tuning page keeps it; share: of the rider's weight over the front foot with the board rolling straight
     turn(b, { lean, V })                        the steady turn at that lean (rad) and speed (m/s)
     limit(b, V)                                 the most it can turn before an end lets go, and which end
   How a steady turn is found. Both ends need the same sideways pull per load, the turn's acceleration over g (the board does not spin up, so the two side forces balance about its weight). Each end's wheels give that at some slip angle, read from that end's own curve: two wheels, the inner and the outer, each with its load and the way the road pushes it. Each truck steers by its lean, its load and that side force. The turn follows from where the two ends then point: curvature = (tan(front steer - front slip) + tan(rear steer + rear slip)) / wheelbase. The acceleration is searched until it agrees with itself.
   Loads on the wheels of one truck: half its load each, shifted by the moment the truck puts on the axle (`roll` of truck.mjs: the bushings press the inner wheel down) and by the side force, which acts at the road, a wheel's radius under the axle, and presses the outer one down.
   The turn's own drag moves load forward: steered wheels' side forces point partly backwards, and the rider's weight is high over a short wheelbase (`high`). The share of side force each end must give stays where the weight stands, so the rear then needs more grip per load than the front. Which of the two stays put is the rider's doing and a guess here: his body stays where it is and his feet press further forward. He could as well keep the press of his feet and move back; certain is only that the two come apart by drag times height over weight.
   Left out, so far: the rider above his feet (the deck's lean is given; `hold` says what torque his feet must put in; he does not move his weight as the turn builds), the deck's flex and twist between the trucks, air, slope, warm wheels (warm.mjs), anything that changes in time. Lean to the right; to the left it is the mirror image.
   SI units; angles in rad. */
import { truckOf, sweep, fromStack } from './truck.mjs';
import { stackOf } from './bushing.mjs';
import { get, has } from './store.mjs';
import { placed } from './bushing_solve.mjs';
import { partsOf, whole } from './mass.mjs';
import { build as wheelBuilt } from './summary.mjs';
import { sideForce, rolling } from './wheel.mjs';
const { PI, tan, sin, abs, max, min, log, exp, sign } = Math, G = 9.81, LB = 0.45359237, MM = 1e-3, DEG = PI / 180;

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

/** A build ready to be ridden. lb: the rider; share: of his weight on the front foot; bushings: 'solved' takes solved tables where they exist and the fast form where not (each end's `fast` then says so), 'fast' the fast form for both; high: m from the road to the middle of his and the board's weight (0.9 standing [GUESS]; 0 leaves out the load that the turn's own drag moves to the front wheels); firm: N per mm added to how firmly seat and bushings hold the hanger sideways on the kingpin (truck.mjs's least certain number, TRUCK.md), to see what hangs on it; wheel3d: false keeps the wheel from reading its solved shape (to compare wheels of which only some are solved); grid: { angles, loads } for a coarser wheel grid. */
const CURVES = new Map(); // one wheel's grid serves every board that rides it
export function boardOf(build = {}, { lb = 200, share = 0.6, road, bushings = 'solved', firm = 0, high = 0.9, wheel3d = true, grid } = {}) {
  const made = partsOf(build, { weights: build.weights ?? [] }), own = whole(made.parts), [f, r] = made.trucks, base = f.axle[0] - r.axle[0], onFront = (x) => (x - r.axle[0]) / base, rider = lb * LB;
  const riderFront = share * onFront(made.feet[0]) + (1 - share) * onFront(made.feet[1]), kg = rider + own.kg, front = (rider * riderFront + own.kg * onFront(own.at[0])) / kg, w = build.wheels ?? {}, spec = wheelSpecOf(w), built = wheelBuilt(spec, road, { solved: wheel3d }), key = JSON.stringify([spec, built.mu.road, wheel3d, grid]);
  const ends = ['front', 'rear'].map((k, i) => {
    const spec = build[k] ?? {}, t = truckOf(spec, { width: build.width, concave: build.concave, flush: build.flush, micro: build.micro, wheelDia: w.dia, wheelWidth: w.width, coreW: w.coreW, set: (w.core ?? 0) / 100 }), all = bushings === 'solved' && ['bs', 'rs'].every((s) => has(placed(t.spec[s], t.spec)));
    return { name: k, t, bush: fromStack(stackOf(t.spec, all ? get : undefined).force, firm * 1e3), fast: !all, N: kg * G * (i ? 1 - front : front), track: 2 * made.trucks[i].out };
  });
  return { build, kg, own: own.kg, base, front, ends, built, R: made.R, lb, share, high, half: made.d.W, drag: (V) => rolling(built.w, built.st, built.m, kg * G / 4, V), wheelAt: (V, T = built.mu.road.T) => { const k = `${key} ${V} ${T}`; if (!CURVES.has(k)) CURVES.set(k, wheelCurves(built, V, T, grid)); return CURVES.get(k); } };
}

/** One end with its truck's state s (truck.mjs's report), carrying load N and side force F. Returns the loads on its inner and outer wheel, and mu(slip): the side force over the end's load that its two wheels give at a slip angle. */
function endAt(b, e, s, F, N, wheel) {
  const shift = -s.roll / e.track - F * b.R / e.track, raw = N / 2 + shift, inner = max(0, min(N, raw)), outer = N - inner;
  return { s, F, N, inner, outer, lifts: raw <= 0 ? 'inner' : raw >= N ? 'outer' : null, mu: (slip) => (outer * wheel(slip, outer, 1) + inner * wheel(slip, inner, -1)) / N };
}
/** The most an end's wheels hold, and the slip angle where; and the slip angle at which they hold `want` on the way up to that (null past it). */
function slipFor(mu, want) {
  let top = 0, at = 0; for (let a = 1; a <= 30; a += 0.5) { const m = mu(a * DEG); if (m > top) { top = m; at = a * DEG; } }
  if (want > top) return { top, at, slip: null }; let lo = 0, hi = at; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (mu(m) < want) lo = m; else hi = m; } return { top, at, slip: (lo + hi) / 2 };
}

/** The steady turn at a lean of the deck (rad, to the right) and a speed (m/s). T: C of the wheels' surface as it comes round (the road's own if not given).
    Returns { holds, g (the turn's acceleration over g), radius (m), ideal (m: the radius with wheels that do not slip, at no side force), steer [front, rear] (rad, each into the turn), slip [front, rear] (rad), used [front, rear] (how much of what each end's wheels can hold is in use), wheels [[inner, outer], [inner, outer]] (N), lifts [front, rear] ('inner' or 'outer' when that wheel's load has come down to nothing: past that the hanger tips and this model ends), hold (Nm the feet put into the deck to keep the lean), toFront (N the turn's drag has moved from the rear axle to the front), toRail (how far from the deck's middle his weight must press for that, 1 = at the rail; taken with the force he presses the deck with, his weight and the turn's pull along his lean), first ('front' or 'rear': the end nearer its limit) }.
    When no steady turn exists at that lean and speed, an end has let go: holds false, and `first` says which. The front: it runs wide, and the rest is the state at the most the board turns. The rear: `spins` is true, the board turns ever tighter at this held lean until it is sideways, and the rest is the state as the rear gives up, not a turn the board stays in. A rider can steer against a spin; a held lean cannot. A board that carries more behind than in front does this above some speed at any lean, however small.
    A lean to the left gives the mirror image: g, radius, ideal, steer, slip, hold and toRail change sign. trucks: truck.mjs's own report for each end (height, across, bite, ...). */
export function turn(b, { lean, V, T }) {
  if (lean < 0) { const t = turn(b, { lean: -lean, V, T }), flip = (v) => -v; return { ...t, g: -t.g, radius: -t.radius, ideal: -t.ideal, steer: t.steer.map(flip), slip: t.slip.map(flip), hold: -t.hold, toRail: -t.toRail }; }
  const wheel = b.wheelAt(V, T), roll = b.high > 0 ? b.drag(V) : 0, at = (acc) => {
    /* Each end gives the side force that goes with the weight standing over it. The load it does that with is shifted: steered wheels' side forces point partly backwards and the wheels roll with some loss, the rider's weight is `high` above the road, so that drag moves load from the rear axle to the front. The trucks are asked once, at the loads of rolling straight: their steer hardly depends on a few percent of load. */
    const F = b.ends.map((end) => end.N * acc / G), tr = b.ends.map((end, i) => sweep(end.t, { load: end.N, side: F[i], leans: [lean], bushings: end.bush })[0]);
    const shift = b.high > 0 ? (F[0] * sin(tr[0].steer) - F[1] * sin(tr[1].steer) + roll * b.kg * G) * b.high / b.base : 0, N = [b.ends[0].N + shift, max(1, b.ends[1].N - shift)];
    const e = b.ends.map((end, i) => endAt(b, end, tr[i], F[i], N[i], wheel)), want = F.map((f, i) => f / N[i]), q = e.map((x, i) => slipFor(x.mu, want[i])), ok = q.every((x) => x.slip != null), slip = q.map((x) => x.slip ?? x.at);
    return { e, q, want, ok, slip, acc, shift, out: V * V * (tan(tr[0].steer - slip[0]) + tan(tr[1].steer + slip[1])) / b.base };
  };
  const free = at(0), ideal = b.base / (tan(free.e[0].s.steer) + tan(free.e[1].s.steer));
  if (!(free.out > 0)) return report(b, free, V, ideal, null);
  /* The turn's acceleration is where out(acc) = acc: below it the ends point into a harder turn than acc. The first such place counted from nought is the turn the board settles into; there can be a second one above it, which it does not stay in. So: upward in steps of a tenth of g until out falls below acc or an end gives up, then the crossing inside that step. Where no step shows a crossing but out comes close to acc, that place is looked at more closely: just before a board spins the two crossings lie close together. */
  const bad = (y) => !(y.ok && y.out >= y.acc), gap = (y) => (y.ok ? y.out - y.acc : min(y.out - y.acc, -1e-3)), scan = [free]; let x = free, lo = free, top = null;
  for (let k = 1; k <= 14 && !top; k++) { x = at(k * 0.1 * G); if (bad(x)) top = x; else { scan.push(x); lo = x; } }
  if (top && !top.ok && scan.length > 2) { /* an end gave up with no crossing seen: was one stepped over? */
    let k = 1; for (let i = 2; i < scan.length; i++) if (gap(scan[i]) < gap(scan[k])) k = i;
    if (gap(scan[k]) < 0.06 * G) { let a = scan[k - 1], m = scan[k], c = scan[k + 1] ?? top; for (let n = 0; n < 4 && !bad(m); n++) { const l = at((a.acc + m.acc) / 2), r = c.ok ? at((m.acc + c.acc) / 2) : null; if (bad(l)) { c = l; m = l; } else if (r && bad(r)) { a = m; c = r; m = r; } else if (gap(l) < gap(m)) { c = m; m = l; } else if (r && gap(r) < gap(m)) { a = m; m = r; } else { a = l; if (r) c = r; } } if (bad(m) && m.ok) { top = m; lo = a; } }
  }
  if (!top) return report(b, lo, V, ideal, null);
  let s = lo, hi = top.acc, glo = gap(lo), ghi = gap(top), low = lo.acc;
  for (let k = 0; k < 40 && hi - low > 1e-3 * hi; k++) { const w = hi - low, m = min(hi - 0.1 * w, max(low + 0.1 * w, low + w * glo / (glo - ghi))); x = at(m); if (bad(x)) { hi = m; top = x; ghi = gap(x); } else { low = m; s = x; glo = gap(x); } }
  return report(b, s, V, ideal, top.ok || abs(s.out - s.acc) < 5e-3 * max(1, s.acc) ? null : top);
}
/* gone: the state just past the last steady one, when an end gave up there. */
function report(b, s, V, ideal, gone) {
  const used = s.q.map((x, i) => min(1, s.want[i] / x.top)), lean = s.e[0].s.lean, hold = s.e.reduce((n, x) => n + x.s.hold, 0), press = (b.kg - b.own) * G * (Math.cos(lean) + s.acc / G * Math.sin(lean)); // only the rider presses on the deck
  const over = gone && gone.q.map((x, i) => gone.want[i] / x.top), first = over ? (over[0] >= over[1] ? 'front' : 'rear') : used[0] >= used[1] ? 'front' : 'rear';
  return { holds: !gone, spins: !!gone && first === 'rear', g: s.acc / G, radius: s.acc > 0 ? V * V / s.acc : Infinity, ideal, steer: s.e.map((x) => x.s.steer), slip: s.slip.slice(), used, wheels: s.e.map((x) => [x.inner, x.outer]), lifts: s.e.map((x) => x.lifts), hold, toRail: hold / press / b.half, bite: s.e.map((x) => x.s.bite), toFront: s.shift, trucks: s.e.map((x) => x.s), first };
}

/** The most the board can turn at a speed, whatever the lean: leans are tried from 1 degree up until an end lets go or a wheel meets the deck, then the lean where that happens is found to a hundredth of a degree. Returns { g (the most: with the front running wide, the state at its limit; before a spin, the last steady turn), held (the g of the last lean that gave a steady turn), lean (rad, where it ends), first, radius, by ('grip': the front let go and runs wide; 'spin': the rear let go, and g is then the last steady turn's; 'bite': a wheel met the deck; 'lift': a wheel left the road; 'rail': the rider's weight would have to press outside the deck; 'lean': none of these up to `most` degrees), turns: every lean tried }. */
export function limit(b, V, { T, most = 30, step = 1 } = {}) {
  const turns = [], at = (lean) => { const t = turn(b, { lean, V, T }); t.lean = lean; return t; }, ends = (t) => (t.spins ? 'spin' : !t.holds ? 'grip' : min(...t.bite) <= 0 ? 'bite' : t.lifts.some(Boolean) ? 'lift' : abs(t.toRail) > 1 ? 'rail' : null); let last = null, by = 'lean', gone = null;
  for (let d = step; d <= most + 1e-9; d += step) { const t = at(d * DEG), why = ends(t); if (why) { by = why; gone = t; break; } turns.push(t); last = t; }
  /* between the last lean that held and the first that did not, in seven halvings: just before a spin the turn grows steeply with the lean */
  if (gone) { let lo = last ? last.lean : 0, hi = gone.lean; for (let k = 0; k < 7; k++) { const t = at((lo + hi) / 2), why = ends(t); if (why) { hi = t.lean; gone = t; by = why; } else { lo = t.lean; turns.push(t); last = t; } } turns.push(gone); }
  const best = turns.reduce((p, q) => (q.g > p.g ? q : p), turns[0]), edge = gone ?? last;
  const held = last ? last.g : 0, g = by === 'spin' ? held : best.g; // a spin is no turn: the last steady one counts
  return { g, lean: edge.lean, held, first: edge.first, radius: g > 0 ? V * V / (g * G) : Infinity, by, turns };
}

/** A board's handling at one speed in a few numbers.
    gain: g of turn per degree of lean, at 1 degree. at: the turn of `g` (0.4): lean (rad), wide (its radius over the radius with wheels that do not slip), slip [front, rear], push (front slip less rear slip, rad: above nought the front runs wide, below the rear steps out), hold, toRail, wheels; null if the board cannot turn that hard. most: limit(). */
export function character(b, V, { g = 0.4, T } = {}) {
  const one = turn(b, { lean: DEG, V, T }), most = limit(b, V, { T }); let at = null;
  if (most.g > g) { let lo = 0, hi = most.turns.filter((t) => t.g >= g).reduce((p, q) => (q.lean < p.lean ? q : p)).lean; for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; if (turn(b, { lean: m, V, T }).g < g) lo = m; else hi = m; } const t = turn(b, { lean: hi, V, T }); at = { lean: hi, wide: t.radius / t.ideal, slip: t.slip, push: t.slip[0] - t.slip[1], hold: t.hold, toRail: t.toRail, wheels: t.wheels }; }
  return { V, gain: one.g, at, most };
}
