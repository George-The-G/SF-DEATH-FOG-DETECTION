/* The whole board in time: how it answers a lean, how it is twisted out into a slide, held there and let back.
   board.mjs finds steady turns. Here the board has its own weight and turning weight (mass.mjs), and each step asks the same parts: trucks steer by lean and side force, each wheel gives side force by its slip angle, load and speed.
     const b = boardOf(build, { grid: SLIDE }), r = rider(b)          the board, and what turns with it
     ride(b, r, (t, s) => ({ lean, twist, aim }), { secs, V })         rows through time
   What moves. Seen from above the board is one stiff body: it runs along (u) and across (v) its own length and turns (r, clockwise). The rider's weight goes where the board's point under him goes, but his body does not turn with the board unless told (`bodySpin`): the board swings under him, and what he twists it with (`twist`, Nm) he takes from his own body.
   Wheels. Side force follows the slip angle at once: a wheel's side force builds up over about its contact's length of rolling, a few milliseconds here, far quicker than the board turns [the brush model's relaxation length; not modelled]. Along its rolling direction a wheel only has its rolling resistance, so a board slows in a slide by the side forces alone, as in warm.mjs. Wheels stay at the road's temperature: a slide here does not ease as it lasts (warm.mjs does that for one wheel).
   Trucks. Their steer, the moment they put on the axle and what the feet hold come from a grid of truck.mjs answers over lean and side force, worked out once per board (truckTables), because a ride asks many thousands of times. Trucks answer at once too: no bushing damping, no hanger weight.
   Left out: the rider's balance (the lean is given, not found), the deck's flex and twist, air, warmth, the snap and grab of slow slides, anything up and down.
   SI units; angles in rad; y to the right, turning clockwise seen from above. */
import { GRID } from './board.mjs';
import { sweep } from './truck.mjs';
import { partsOf, whole } from './mass.mjs';
import { rolling } from './wheel.mjs';
const { PI, sin, cos, atan2, asin, abs, max, min, sign, hypot, exp } = Math, G = 9.81, LB = 0.45359237, DEG = PI / 180;

/** The wheel grid a slide needs: board.mjs's and on to square across the road. */
/** kg m2 of a standing rider about his own long axis [LIT: Santschi et al. 1963, about 1.3 at 75 kg]: what his twist on the board turns the other way. */
export const BODY_SPIN = 1.3;
export const SLIDE = { angles: [...GRID.angles, 75 * DEG, 90 * DEG], loads: GRID.loads };

/** Each truck's answer on a grid of lean and side force. leans: degrees from 0; pull: the largest side force, times the truck's load; n: steps of side force each way.
    Returns [front, rear], each (lean, side) => { steer, roll, hold } for the truck seen in its own frame (truck.mjs: side > 0 pushes the wheels to the right); leans to the left are the mirror image. */
export function truckTables(b, { leans = Array.from({ length: 17 }, (_, i) => i), pull = 1.3, n = 6 } = {}) {
  return b.ends.map((e) => {
    const sides = Array.from({ length: 2 * n + 1 }, (_, i) => (i - n) / n * pull * e.N), rows = sides.map((side) => sweep(e.t, { load: e.N, side, leans: leans.map((d) => d * DEG), bushings: e.bush }).map((s) => [s.steer, s.roll, s.hold]));
    const read = (lean, side) => {
      const l = min(max(lean / DEG, leans[0]), leans.at(-1)), s = min(max(side, sides[0]), sides.at(-1)); let i = 1; while (i < leans.length - 1 && leans[i] < l) i++; let j = 1; while (j < sides.length - 1 && sides[j] < s) j++;
      const p = (l - leans[i - 1]) / (leans[i] - leans[i - 1]), q = (s - sides[j - 1]) / (sides[j] - sides[j - 1]), at = (k) => (1 - q) * ((1 - p) * rows[j - 1][i - 1][k] + p * rows[j - 1][i][k]) + q * ((1 - p) * rows[j][i - 1][k] + p * rows[j][i][k]);
      return { steer: at(0), roll: at(1), hold: at(2) };
    };
    return (lean, side) => { if (lean >= 0) return read(lean, side); const m = read(-lean, -side); return { steer: -m.steer, roll: -m.roll, hold: -m.hold }; };
  });
}

/** What moves with the board. bodySpin: kg m2 of the rider's own turning weight that turns with the board [GUESS 0: the board swings under him; a standing person is about 1.3 about his long axis]. high: m from the road to the middle of his and the board's weight (the board's own `high`), for the load that drag and braking move to the front. The point their weight is over is where the wheels' loads say it is (b.front); the rest of him is put where that comes out.
    Returns { kg, spin (kg m2 about the point their weight is over), a, c (m from that point to the front and rear axle), high }. */
export function rider(b, { bodySpin = 0, high = b.high, legs = 1 } = {}) {
  const made = partsOf(b.build, { weights: b.build.weights ?? [], feet: b.lb, legs }), B = whole(made.parts), rest = b.kg - B.kg, [f, r] = made.trucks, x = r.axle[0] + b.front * b.base, xc = (b.kg * x - B.kg * B.at[0]) / rest;
  return { kg: b.kg, spin: B.spin + B.kg * (B.at[0] - x) ** 2 + rest * (xc - x) ** 2 + bodySpin, a: f.axle[0] - x, c: x - r.axle[0], high, board: B.kg, boardSpin: B.spin };
}

/** The wheel's grid at any speed: read between the two nearest of `speeds`, each worked out once (a quarter of a minute apiece). */
export function wheelsOver(b, speeds = [2, 4, 6, 8, 10, 12, 14]) {
  const grids = speeds.map((V) => b.wheelAt(V));
  return (alpha, N, way, V) => { const v = min(max(V, speeds[0]), speeds.at(-1)); let i = 1; while (i < speeds.length - 1 && speeds[i] < v) i++; const p = (v - speeds[i - 1]) / (speeds[i] - speeds[i - 1]); return (1 - p) * grids[i - 1](alpha, N, way) + p * grids[i](alpha, N, way); };
}

/** The forces on the board in one state. s: { u, v, r, F: [front, rear] side forces as the trucks feel them, ax: m/s2 along the board }. lean: of the deck. Returns per end its steer, slip, side force, loads, and the sums. */
export function forces(b, who, trucks, wheel, s, lean) {
  const m = who.kg, L = who.a + who.c, shift = -m * (s.ax ?? 0) * who.high / L, ends = [], crr = b.crr ??= rolling(b.built.w, b.built.st, b.built.m, m * G / 4, 8);
  let X = 0, Y = 0, M = 0;
  b.ends.forEach((e, i) => {
    const x = i ? -who.c : who.a, N = max(0, e.N + (i ? -shift : shift)), tr = trucks[i](lean, s.F[i]), steer = (i ? -1 : 1) * tr.steer, vy = s.v + x * s.r, V = hypot(s.u, vy);
    const raw = steer - atan2(vy, s.u), slip = asin(sin(raw)), right = min(N, max(0, N / 2 - tr.roll / e.track - s.F[i] * b.R / e.track)), left = N - right, way = slip >= 0 ? 1 : -1;
    const F = V > 0.05 ? left * wheel(slip, left, way, V) + right * wheel(slip, right, -way, V) : 0, roll = V > 0.05 ? -crr * N * sign(cos(raw)) : 0, fx = -F * sin(steer) + roll * cos(steer), fy = F * cos(steer) + roll * sin(steer);
    X += fx; Y += fy; M += x * fy; ends.push({ steer, slip, F, N, left, right, hold: tr.hold, takes: V > 0.05 ? F * V * sin(raw) + crr * N * V * abs(cos(raw)) : 0 }); // takes: W this end's wheels take out of the ride, by sliding sideways and by rolling
  });
  return { X, Y, M, ends };
}

/** A ride through time. input(t, state) gives { lean (rad), twist (Nm on the board, clockwise), aim (rad: the angle between board and path the rider wants; he then twists toward it with `hand`) }.
    opt: V (m/s at the start, straight), secs, dt (1 ms), every (s between rows), grade (rad of slope along the path, pulling it on), keep (true: the slope gives whatever keeps the speed), settle (s over which the trucks feel a change of side force: 5 ms [GUESS for the solver: side force and steer feed each other at once otherwise; results must not hang on it]), hand: { stiff: Nm per rad, damp: Nm s per rad, most: Nm } the rider's twist toward `aim` [GUESS], trucks, wheel (from truckTables, wheelsOver; made here if not given).
    Rows: { t, x, y, V, head (rad, where the board points), course (rad, where it goes), angle (head - course: the slide angle), turn (rad/s), across (g, toward the turn's inside), along (g), twist (Nm he puts in), taken (J the wheels have taken out so far, sliding sideways and rolling), given (J his twist and the slope have put in), moving (J of motion: along, across and turning), slip [f, r], used [f, r] (side force over load), steer [f, r], hold (Nm at the feet about the deck's length), body (rad his own body, BODY_SPIN kg m2 and free, has been turned by what he twists the board with: the other way, so below nought for a twist above it. No rider lets that happen; it measures how much of the twist must really come from somewhere else) }. */
export function ride(b, who, input, { V = 8, secs = 3, dt = 1e-3, every = 0.01, grade = 0, keep = false, settle = 5e-3, hand = { stiff: 400, damp: 25, most: 120 }, trucks = truckTables(b), wheel = wheelsOver(b) } = {}) {
  const s = { x: 0, y: 0, head: 0, u: V, v: 0, r: 0, F: [0, 0], ax: 0 }, rows = [], wrap = (a) => atan2(sin(a), cos(a)), m = who.kg; let next = 0, taken = 0, given = 0, body = 0, bodyTurn = 0;
  for (let k = 0; k * dt <= secs + 1e-9; k++) {
    const t = k * dt, speed = hypot(s.u, s.v), course = s.head + atan2(s.v, s.u), angle = wrap(s.head - course), q = input(t, { ...s, V: speed, angle, course }) ?? {};
    const twist = (q.twist ?? 0) + (q.aim != null ? max(-hand.most, min(hand.most, hand.stiff * wrap(q.aim - angle) - hand.damp * s.r)) : 0), f = forces(b, who, trucks, wheel, s, q.lean ?? 0);
    const pull = speed > 0.05 ? m * G * sin(grade) / speed : 0, du = (f.X + pull * s.u) / m + s.v * s.r, dv = (f.Y + pull * s.v) / m - s.u * s.r, dr = (f.M + twist) / who.spin;
    if (t >= next - 1e-9) { rows.push({ t, x: s.x, y: s.y, V: speed, head: s.head, course, angle, turn: s.r, across: (f.X * sin(angle) + f.Y * cos(angle)) / m / G, along: (f.X * cos(angle) - f.Y * sin(angle)) / m / G, twist, taken, given, moving: m * speed * speed / 2 + who.spin * s.r * s.r / 2, slip: f.ends.map((e) => e.slip), used: f.ends.map((e) => (e.N > 0 ? e.F / e.N : 0)), steer: f.ends.map((e) => e.steer), body, loads: f.ends.map((e) => [e.left, e.right]), hold: f.ends.reduce((n, e) => n + e.hold, 0) }); next += every; }
    taken += f.ends.reduce((n, e) => n + e.takes, 0) * dt; given += (twist * s.r + pull * speed * speed) * dt; bodyTurn -= twist / BODY_SPIN * dt; body += bodyTurn * dt;
    const mix = 1 - exp(-dt / settle); s.F = s.F.map((v, i) => v + mix * (f.ends[i].F - v)); s.ax = f.X / m;
    s.u += du * dt; s.v += dv * dt; s.r += dr * dt; s.head += s.r * dt; s.x += (s.u * cos(s.head) - s.v * sin(s.head)) * dt; s.y += (s.u * sin(s.head) + s.v * cos(s.head)) * dt;
    if (keep) { const k2 = V / hypot(s.u, s.v); s.u *= k2; s.v *= k2; }
    if (hypot(s.u, s.v) < 0.3) break;
  }
  return rows;
}

/** How the board answers a lean: the deck goes to `lean` in `over` seconds at a kept speed. Returns { g (the turn it settles on, or null when it does not settle), rise (s from the start of the lean until 90 % of that turn), over (the most it turns, over what it settles on), spins (it went sideways instead), rows }. */
export function answer(b, who, { V = 8, lean = 1 * DEG, over = 0.1, secs = 2.5, ...opt } = {}) {
  const rows = ride(b, who, (t) => ({ lean: lean * min(1, t / over) }), { V, secs, keep: true, ...opt }), last = rows.at(-1), spins = rows.some((r) => abs(r.angle) > 45 * DEG), tail = rows.filter((r) => r.t > secs - 0.3), settled = !spins && max(...tail.map((r) => r.across)) - min(...tail.map((r) => r.across)) < 0.01;
  if (!settled) return { g: null, rise: null, over: null, spins, rows };
  return { g: last.across, rise: rows.find((r) => r.across >= 0.9 * last.across).t, over: max(...rows.map((r) => r.across)) / last.across, spins, rows };
}

/** One slide: the rider twists the board out to `top` (rad between board and path) in `into` seconds, holds it for `hold`, lets it back in `out`, on level ground from speed V with a level deck.
    Returns { breaks (Nm: the most twist it takes to get it out; twists are counted in the slide's own direction), catches (Nm, below nought: the most he holds it back with once it swings out by itself), holds (Nm: mean size of his twist through the second half of the hold), brake: [g at the start of the hold, g at its end], slides: [side force over load at the start of the hold, at its end], lost (m/s through into and hold), hooks (g: the most sideways pull while it comes back), snap (g per s: how fast that pull builds), back (s from the start of letting it back until board and path are within 2 degrees), turned: [rad his own body would have been turned back by his twist when the board is out, and at the end of the hold; see `body` in ride's rows], rows }. */
export function slide(b, who, { V = 10, top = 60 * DEG, into = 0.3, hold = 1, out = 0.4, lead = 0.2, lean = 0, ...opt } = {}) {
  const t1 = lead + into, t2 = t1 + hold, t3 = t2 + out, aim = (t) => top * (t < lead ? 0 : t < t1 ? (t - lead) / into : t < t2 ? 1 : t < t3 ? 1 - (t - t2) / out : 0);
  const rows = ride(b, who, (t) => ({ aim: aim(t), lean }), { V, secs: t3 + 1, every: 0.01, ...opt }), part = (a, c) => rows.filter((r) => r.t >= a - 1e-9 && r.t < c - 1e-9), goingIn = part(lead, t1 + 0.2), held = part(t1 + hold / 2, t2), back = part(t2, t3 + 1);
  const grip = (r) => (r.used[0] * abs(r.loads[0][0] + r.loads[0][1]) + r.used[1] * abs(r.loads[1][0] + r.loads[1][1])) / (who.kg * G), at = (t) => rows.find((r) => r.t >= t - 1e-9) ?? rows.at(-1), start = at(t1 + 0.15), end = at(t2 - 0.01); let snap = 0;
  for (let i = 5; i < back.length; i++) snap = max(snap, (abs(back[i].across) - abs(back[i - 5].across)) / (back[i].t - back[i - 5].t));
  const home = back.find((r, i) => back.slice(i).every((q) => abs(q.angle) < 2 * DEG));
  const way = top < 0 ? -1 : 1;
  return { breaks: max(...goingIn.map((r) => way * r.twist)), catches: min(0, ...goingIn.map((r) => way * r.twist)), holds: held.reduce((n, r) => n + abs(r.twist), 0) / max(1, held.length), brake: [-start.along, -end.along], slides: [abs(grip(start)), abs(grip(end))], lost: V - end.V, hooks: max(...back.map((r) => abs(r.across))), snap, back: home ? home.t - t2 : null, turned: [-way * at(t1).body, -way * end.body], reached: max(...rows.map((r) => abs(r.angle))), rows };
}
