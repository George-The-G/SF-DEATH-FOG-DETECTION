/* The two bushings of a truck with their washers, seats and the kingpin nut: what the hanger feels when it leans, moves sideways or is pushed along the kingpin.
     stackOf(truck)   force and moment on the hanger for any pose, in N and Nm
     leanCurve(...)   moment over lean for a load, the hanger free to settle along the kingpin
   Frame, agreed with truck.mjs: x along the pivot line toward the pivot cup, y sideways, z along the kingpin toward the nut; origin on the kingpin's axis midway between the seats, nothing loaded. A moment is about the hanger's own origin where it now is.
   Settings carry the tuning page's names (site/v3/game/skater/workshop.js), lengths in mm. How a bushing itself is solved: bushing_solve.mjs. */
import { placed, reader, BORE_R } from './bushing_solve.mjs';
import { urethane, youngOf, modulus, T_REF } from './urethane.mjs';
import { quick } from './store.mjs';
const { PI, sin, cos, hypot } = Math, D = PI / 180;

export const TURN = 1.058;          // mm the nut moves in a turn, 3/8-24 thread [MEASURED, standard]

/** Both bushings of a truck. truck: { gap, seat, seatDepth, nut (eighths of a turn past finger tight), bs, rs } as on the tuning page. get(p): the table of a placed bushing: `quick` from the fast form, or `get` of store.mjs, which solves what is missing. temp: C. */
export function stackOf(truck, get = quick, temp = T_REF) {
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
