/* Bushings with their washers, the seats in the hanger and the kingpin nut: what the hanger feels when it leans, moves sideways or is pushed along the kingpin.
     tableOf(b)       one bushing solved in 3D (solid.mjs) over squeeze, shift and tilt, in units of its own stiffness, so durometer needs no new solution
     stackOf(truck)   both bushings of a truck: force and moment on the hanger for any pose, in N and Nm
     leanCurve(...)   turning moment over lean for a load, the hanger free to settle along the kingpin
   Frame of a truck, agreed with truck.mjs: x along the pivot line toward the pivot cup, y sideways, z along the kingpin toward the nut; origin on the kingpin's axis midway between the seats, nothing loaded. A moment is about the hanger's own origin where it now is.
   Settings carry the tuning page's names (site/v3/game/skater/workshop.js), lengths in mm. [MEASURED] [LIT] [RIDER] [GUESS] say where a number is from. */
import { ring, solid, floor, wall, pin } from './solid.mjs';
import { urethane, youngOf, modulus, T_REF } from './urethane.mjs';
import { tabulate, read } from './table.mjs';
const { PI, sin, cos, hypot, abs, max, min, sqrt } = Math, D = PI / 180;

export const TURN = 1.058;          // mm the nut moves in a turn, 3/8-24 thread [MEASURED, standard]
export const PIN_R = 4.76;          // mm, 3/8 in kingpin [MEASURED]
const BORE_R = 4.95;                // mm, the hole in a bushing [GUESS]
export const FRICTION = 0.5;        // urethane on steel or painted metal, dry [GUESS; 0.3 to 0.8 changes the moment by about a tenth]
export const MOONEY = 0.6;          // [LIT: Boedeker's 100% modulus against Gent's stiffness gives 0.5 at 80A, 0.8 at 90A]
/** Radius over the page's half diameter at height s: 0 at the washer, 1 at the hanger. [GUESS], but a cone's narrow end is about as wide as the cups sold for cones are inside [from the MEASURED cups below]; the page draws it narrower. */
export const SHAPES = {
  cone: (s) => 0.77 + 0.23 * s, barrel: () => 1, fatcone: (s) => 0.88 + 0.12 * min(1, 2 * s), chubby: (s) => 1 + 0.08 * sin(PI * s),
  eliminator: (s) => (s < 0.45 ? 0.88 : s > 0.55 ? 1.06 : 0.88 + 1.8 * (s - 0.45)), // stepped: wide where it fills the seat
};
/** Washers: r the floor's radius. Outer sizes of cups: 23 mm for cones, 29 mm for barrels [MEASURED, vandemlongboardshop.co.uk], less two walls of 1.5 mm; flat ones as the page draws them [GUESS]. */
export const WASHERS = { small_flat: { r: 9.5 }, large_flat: { r: 13 }, cup: { r: 10, cup: true }, large_cup: { r: 13, cup: true } };
export const SEATS = { flat: () => null, chamfer: (depth) => ({ h: depth, angle: 45 }), cb: (depth) => ({ h: depth, angle: 8 }) };
const ROOM = 0.5;                   // mm between a bushing and the wall of its seat [GUESS]
/** Bushings with a hard insert bonded inside, "somewhat like an internal cup washer" [LIT, the makers' pages; size and hardness GUESS]. */
export const INSERT = { r: 7.5, from: 0, to: 0.5, times: 10 };

/** Everything the solver needs to know about a bushing in its place; what is left out gets the page's usual value. */
export function placed(b = {}, truck = {}) { return { shape: b.shape ?? 'barrel', dia: b.dia ?? 25.4, high: b.high ?? 15, washer: b.washer ?? 'large_flat', cupH: b.cupH ?? 4, wall: b.wall ?? 12, seat: truck.seat ?? 'cb', seatDepth: truck.seatDepth ?? 2, insert: !!b.insert, mu: b.mu ?? FRICTION }; }
/** The solver's ring and the metal around it. perched: the end is wider than the cup, so it sits on the rim; how high. end: radius of the flat at the washer. */
export function assemble(p, size = {}) {
  const R = p.dia / 2, prof = SHAPES[p.shape], outer = (s) => R * prof(s), w = WASHERS[p.washer], parts = [{ surface: floor(w.r + (w.cup ? 1.5 : 0)), seat: false }], cupped = w.cup && p.cupH > 0.9; let tight = 0, perched = 0;
  if (cupped) { const over = outer(0) - 0.6 - w.r; if (over > 0.5) { perched = p.cupH; parts[0] = { surface: floor(w.r + 1.6, 0.8), seat: false, hollow: w.r }; } else { parts.push({ surface: wall(w.r, p.cupH, p.wall * D), seat: false }); tight = max(0, over); } }
  const s = SEATS[p.seat](p.seatDepth), seatR = outer(1) + ROOM; parts.push({ surface: floor(s ? seatR + 1.5 : 16), seat: true }); if (s && s.h > 0.9) parts.push({ surface: wall(seatR, s.h, s.angle * D), seat: true });
  parts.push({ surface: pin(PIN_R), seat: false });
  const hard = p.insert ? (r, q) => (r < INSERT.r + 0.3 && q >= INSERT.from && q <= INSERT.to ? INSERT.times : 1) : null;
  return { mesh: ring({ H: p.high, outer, inner: BORE_R, hard, ...size }), parts, tight, perched, end: outer(0) - 0.6 };
}

const C = 5; // mm: the table's shift is counted from where a seat this far from the lean's axis goes by itself
export const GRID = { squeeze: [-4, -2, -1, 0, 0.7, 1.5, 2.5, 4, 6], shift: [-3, -1, 0, 1, 3], tilt: [0, 2, 4, 6, 8, 10, 13, 16, 20, 24, 28, 32, 36, 40] };
/** One row of a bushing's table: squeezed, shifted, then tilted step by step. [[Fy, Fz, M] or null where the solver can't reach, ...] in E mm2 and E mm3. */
export function row(p, squeeze, q, size) {
  const a = assemble(p, size), s = solid(a.mesh, { parts: a.parts, mooney: MOONEY, mu: p.mu, tight: a.tight }), opt = { biggest: 0.5 }; let ok = true;
  if (!s.go({ squeeze: max(0, squeeze), shift: 0, tilt: 0 }, opt) || !s.go({ squeeze, shift: q, tilt: 0 }, opt)) ok = false;
  return GRID.tilt.map((deg) => { const t = deg * D, g = ok ? s.go({ squeeze, shift: q + C * sin(t), tilt: t }, opt) : null; if (!g) ok = false; return g && [g.Fy, g.Fz, g.M]; });
}
const plus = (a, b, k) => a.map((v, i) => v + k * b[i]), less = (a, b) => a.map((v, i) => v - b[i]);
/** rows[i][j] of row(p, GRID.squeeze[i], GRID.shift[j]) made one table in the shared form. What the solver could not reach is carried on, reached 0:
    unshifted, the slope over the last two steps of tilt goes on; shifted, the row nearer the middle leads and the last known distance to it stays. */
export function gather(p, solved) {
  const S = GRID.shift, T = GRID.tilt, Q = GRID.squeeze, mid = S.indexOf(0), rows = solved.map((r) => r.map((c) => c.map((v) => v && [...v, 1]))), n = T.length;
  for (let i = 0; i < Q.length; i++) for (const j of S.map((_, j) => j).sort((a, b) => abs(a - mid) - abs(b - mid))) { const c = rows[i][j], got = c.filter(Boolean).length; if (got === n) continue;
    if (j === mid) { if (got < 3) { if (i < 2) throw new Error('the solver can not even start on this bushing'); const k = (Q[i] - Q[i - 1]) / (Q[i - 1] - Q[i - 2]); for (let t = got; t < n; t++) c[t] = [...plus(rows[i - 1][j][t], less(rows[i - 1][j][t], rows[i - 2][j][t]), k).slice(0, 3), 0]; } else { const slope = less(c[got - 1], c[got - 3]).slice(0, 3).map((v) => v / (T[got - 1] - T[got - 3])); for (let t = got; t < n; t++) c[t] = [...plus(c[got - 1].slice(0, 3), slope, T[t] - T[got - 1]), 0]; } }
    else { const step = j < mid ? 1 : -1, near = rows[i][j + step], far = rows[i][j + 2 * step], k = (S[j] - S[j + step]) / (S[j + step] - S[j + 2 * step] || 1), off = got ? less(c[got - 1], near[got - 1]).slice(0, 3) : null; for (let t = got; t < n; t++) c[t] = [...(off ? plus(near[t].slice(0, 3), off, 1) : far?.[t] ? plus(near[t].slice(0, 3), less(near[t], far[t]), k) : near[t].slice(0, 3)), 0]; } }
  return tabulate({ model: 'bushing', made: { ...p, mooney: MOONEY }, axes: [{ name: 'squeeze', unit: 'mm', values: GRID.squeeze }, { name: 'shift', unit: `mm, beyond ${C} sin(tilt)`, values: GRID.shift }, { name: 'tilt', unit: 'rad', values: GRID.tilt.map((d) => d * D) }], units: { Fy: 'E mm2', Fz: 'E mm2', M: 'E mm3', reached: '1 solved, 0 carried on' } }, (a, b, c) => { const v = rows[GRID.squeeze.indexOf(a)][GRID.shift.indexOf(b)][GRID.tilt.findIndex((d) => d * D === c)]; const round = (x, k) => Math.round(x * k) / k; return { Fy: round(v[0], 100), Fz: round(max(0, v[1]), 100), M: round(v[2], 10), reached: v[3] }; });
}
export const tableOf = (p, size) => gather(p, GRID.squeeze.map((a) => GRID.shift.map((b) => row(p, a, b, size))));

/** Force and moment of one bushing on its seat, from its table: (squeeze, shift, tilt) in mm and rad. */
export function reader(table) {
  const g = ['Fy', 'Fz', 'M'].map((k) => read(table, k)), sq = GRID.squeeze, st = GRID.shift, last = (v, u) => max(u[0], min(u[u.length - 1], v));
  return (squeeze, shift, tilt) => { const m = tilt < 0 ? -1 : 1, t = m * tilt, q = m * shift - C * sin(t); if (squeeze < sq[0]) return [0, 0, 0];
    const at = (a, b) => g.map((f) => f(a, b, t)), top = sq[sq.length - 1], a = min(top, squeeze), b = last(q, st), v = at(a, b); // beyond the grid the last slope goes on
    if (squeeze > top) { const w = at(top - 1, b); for (let i = 0; i < 3; i++) v[i] += (v[i] - w[i]) * (squeeze - top); } if (q !== b) { const e = q > b ? 0.5 : -0.5, w = at(a, b - e); for (let i = 0; i < 3; i++) v[i] += (v[i] - w[i]) * ((q - b) / e); }
    v[0] *= m; v[2] *= m; return v; };
}

/** Both bushings of a truck. truck: { gap, seat, seatDepth, nut (eighths of a turn past finger tight), bs, rs } as on the tuning page. get(p): the solved table of a placed bushing (store.mjs keeps them). temp: C. */
export function stackOf(truck, get = tableOf, temp = T_REF) {
  const half = (truck.gap ?? 8) / 2, nut = ((truck.nut ?? 0) / 8) * TURN, sides = ['bs', 'rs'].map((k) => { const p = placed(truck[k], truck), m = urethane({ duroA: truck[k].duro, rebound: (truck[k].reb ?? 75) / 100 }), area = PI * ((p.dia / 2) ** 2 - BORE_R ** 2); return { p, m, E: youngOf(truck[k].duro) / 1e6, read: reader(get(p)), twist: (youngOf(truck[k].duro) / 3e6) * (PI / 2) * ((p.dia / 2) ** 4 - BORE_R ** 4) / p.high, side: (youngOf(truck[k].duro) / 3e6) * area / p.high }; });
  const warm = (m) => modulus(m, 0.1, temp, [0, 0])[0] / modulus(m, 0.1, T_REF, [0, 0])[0]; for (const s of sides) s.N = s.E * warm(s.m); // N/mm2
  /** Each bushing: how it is squeezed (mm) and what it gives in a lean `tilt` in one plane. y: move in that plane. */
  const each = (y, z, tilt) => { const drop = half * (1 - cos(tilt)), off = half * sin(tilt), A = sides[0].read(-z - drop, y + off, tilt), B = sides[1].read(nut + z - drop, y - off, -tilt); // the roadside one is the same thing upside down
    return [{ squeeze: -z - drop, F: A.map((v) => v * sides[0].N) }, { squeeze: nut + z - drop, F: B.map((v) => v * sides[1].N) }]; };
  const plane = (y, z, tilt) => { const [a, b] = each(y, z, tilt).map((e) => e.F), s = half * sin(tilt), c = half * cos(tilt); return { Fy: a[0] + b[0], Fz: a[1] - b[1], Mx: (a[2] + s * a[1] + c * a[0] - b[2] + s * b[1] - c * b[0]) / 1e3 }; };
  /** { y, z } in m, tilt in rad: { Fy, Fz } in N, Mx in Nm. */
  const wrench = ({ y = 0, z = 0, tilt = 0 }) => plane(y * 1e3, z * 1e3, tilt);
  const kTwist = (sides[0].twist + sides[1].twist) / 1e3, kSide = sides[0].side + sides[1].side; // Nm/rad, N/mm: as if stuck to the metal, the most they can be
  /** pose [d1, d2, d3, r1, r2, r3] (m, rad): [F1, F2, F3, M1, M2, M3]. The stack is round, so lean and pitch are one lean about a slanted line; what moves across that line's plane is a plain shear. */
  const force = ([d1, d2, d3, r1, r2, r3]) => { const t = hypot(r1, r2), n1 = t > 1e-9 ? r1 / t : 1, n2 = t > 1e-9 ? r2 / t : 0, g = plane((-n2 * d1 + n1 * d2) * 1e3, d3 * 1e3, t), across = -kSide * (n1 * d1 + n2 * d2) * 1e3; return [-n2 * g.Fy + n1 * across, n1 * g.Fy + n2 * across, g.Fz, n1 * g.Mx, n2 * g.Mx, -kTwist * r3]; };
  /** Worked at w rad/s and T C: { k: times stiffer than when leaned slowly, tan: loss angle's tangent }, the two bushings weighed by their stiffness. */
  const dynamic = (w, T = temp) => { let a = 0, b = 0, c = 0; for (const s of sides) { const e = modulus(s.m, w, T, [0, 0]), k = s.E; a += k * e[0] / (s.m.E0 * warm(s.m)); b += k * e[1] / s.m.E0 / warm(s.m); c += k; } return { k: a / c, tan: b / a }; };
  return { wrench, force, dynamic, each: (y, z, t) => each(y * 1e3, z * 1e3, t), kTwist, kSide: kSide * 1e3, sides, nut, half };
}
/** Where the hanger settles along the kingpin (m) under a push `load` (N) toward the baseplate, leaning by tilt, held sideways at y = 0 by its pivot. */
export function settle(stack, load, tilt = 0) { let lo = -0.011, hi = 0.009; for (let i = 0; i < 44; i++) { const z = (lo + hi) / 2; if (stack.wrench({ z, tilt }).Fz > load) lo = z; else hi = z; } return (lo + hi) / 2; }
/** Moment that rights the hanger (Nm) and where it sits, for each lean in degrees of the hanger about the pivot line. */
export const leanCurve = (stack, load, degs) => degs.map((d) => { const tilt = d * D, z = settle(stack, load, tilt); return { deg: d, z, M: -stack.wrench({ z, tilt }).Mx, squeeze: stack.each(0, z, tilt).map((e) => e.squeeze) }; });
