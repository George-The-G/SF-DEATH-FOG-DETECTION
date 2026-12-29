/* One truck in 3D under load: baseplate with kingpin, and hanger, as rigid parts. They touch through the pivot cup, the two bushings, the kingpin in its hole and the rim of the seats against washer and baseplate; seated bushings hold a new hanger on its kingpin sideways (`HOLD`), past whatever `play` it is given. All six ways the hanger can move are solved for; nothing is pinned to an ideal axis.
     const t = truckOf(spec)              the geometry, from a build's truck as the tuning page keeps it (mm, degrees) and the deck and wheels around it
     sweep(t, { load, side, leans })      the truck at each lean: steer, height, what holds it, how the hanger sits, what touches
     limits(t, { load, side })            the lean at which a wheel touches the deck, and at which metal touches metal
   Frames. Truck: x along the pivot line toward the pivot cup, y sideways to the right, z along the kingpin from baseplate to nut; origin on the kingpin midway between the bushing seats, nut finger tight, no load. The bushing model (bushing.mjs) shares it. Deck: X toward the board's tip, y to the right, Z down, origin at the closest bolts on the face of the baseplate. Described for the front truck; the rear one is its mirror image.
   Signs: lean > 0 is right rail down, steer > 0 is the axle turned clockwise from above, into the turn, side > 0 is the road pushing the wheels toward the inside of that turn.
   Each constant says where it is from: [MEASURED], [LIT], [RIDER], [GUESS]. SI units inside. */
import { urethane, youngOf } from './urethane.mjs';
import { truckPoints } from '../../site/v3/game/skater/truck_points.js'; // where the parts sit: shared with the page's picture
const { sin, cos, tan, sqrt, hypot, atan2, PI, max, min, abs } = Math, MM = 1e-3, DEG = PI / 180;

export const PITCH = 25.4e-3 / 24;     // m a turn, 3/8-24 thread of reverse kingpin trucks [LIT]
export const KINGPIN = 9.525e-3;       // m, 3/8 in [LIT]
export const SOLES = 0.011;            // m, thickness of the deck, as the live game has it
const HOLE = 15;                       // mm across the kingpin's hole in the hanger. Riot's measured trucks have 10.7 to 20.8 [MEASURED]
const RIM = 1.0e-3;                    // m, middle of the seat's rim outside the bushing [GUESS]
const METAL = 4e7;                     // N/m, how hard metal stops metal: a number for the solver, stiff against everything else [GUESS]
const BALL = 1.5e8;                    // N/m, a spherical bearing in its housing [GUESS; ten times more or less changes nothing]. The pivot's pin slides in its bearing where the kingpin has one too, or the hanger would jam between them
const HOLD = 5e6;                      // N/m, how firmly seated bushings hold a new hanger on its kingpin, sideways [RIDER: George, 2026-12-29: a new truck leans and turns as its geometry says, cast or precision, and one with identical tolerances behaves the same; the number itself is a GUESS, firm against everything a rider puts in: 200 N move it 0.04 mm]. Before that day the hanger was held by the bushings' own shear alone (130 to 160 N per mm), which let it shift 1 to 2 mm and lose a third of its turn: `play` brings that back
const FACE = { small_flat: -1.5e-3, large_flat: 2.5e-3, cup: 1.5e-3, large_cup: 3e-3 }; // washer's radius past the bushing's [GUESS]

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = hypot(...a); return a.map((v) => v / l); };
/** Rotation matrix (rows) of the rotation vector r. */
export function rotation(r) {
  const a = hypot(...r), s = a < 1e-9 ? 1 : sin(a) / a, c = a < 1e-9 ? 0.5 : (1 - cos(a)) / (a * a), [x, y, z] = r;
  return [[1 - c * (y * y + z * z), c * x * y - s * z, c * x * z + s * y], [c * x * y + s * z, 1 - c * (x * x + z * z), c * y * z - s * x], [c * x * z - s * y, c * y * z + s * x, 1 - c * (x * x + y * y)]];
}
const turn = (R, p) => [dot(R[0], p), dot(R[1], p), dot(R[2], p)];

// @sec: geometry
/** What a truck needs that the tuning page may not say. */
export const USUAL = { angle: 50, rake: 3, hanger: 165, riser: 0, offset: 17, kpb: 40, bpa: 19, gap: 5, seat: 'chamfer', kpo: 3, seatDepth: 2, piv: 52, pivot: 'cup', cupDepth: 12.5, cupDia: 17.8, cupWall: 2.5, cupDuro: 92, cupPlay: 0, play: 0, guide: 'hole', bias: 0, nut: 8 }; // play: mm the hanger can shift sideways on its kingpin before the seated bushings hold it firmly: 0 on a new truck, a little on a worn one or one made to looser tolerances; within it only the bushings' own shear holds
const STACK = { duro: 87, shape: 'barrel', dia: 24, reb: 65, high: 14, washer: 'large_flat', cupH: 4 };
const AROUND = { width: 9.5, concave: 12, flush: 0, micro: 0, wheelDia: 72, wheelWidth: 52, coreW: 30, set: 0 }; // in, then mm; set as in wheel.mjs: 1 core at the inner lip, 0 center, -1 core at the outer lip

/** Everything about one truck that does not change as it leans. around: the deck and wheels, for wheel bite. */
export function truckOf(spec = {}, around = {}) {
  const t = { ...USUAL, ...spec }, bs = { ...STACK, ...spec.bs }, rs = { ...STACK, ...spec.rs }, w = { ...AROUND, ...around }, th = t.angle * DEG, s = sin(th), c = cos(th), at = truckPoints({ ...t, bs, rs }), K = at.to(0, t.bias), axle = at.axle.map((v, i) => v - K[i]);
  const deep = t.seat === 'flat' ? 0 : t.seatDepth, gap = t.gap * MM, noseR = (t.cupDia / 2 - t.cupWall - t.cupPlay) * MM;
  return { spec: { ...t, bs, rs }, around: w, th, s, c, gap, bs, rs, seatDeep: deep * MM,
    X: [c, 0, -s], Y: [0, 1, 0], Z: [s, 0, c],                              // the truck's axes in the deck's frame
    K: [K[0] * MM, 0, K[1] * MM], // its origin there
    axle: [(c * axle[0] - s * axle[1]) * MM, 0, (s * axle[0] + c * axle[1]) * MM], half: t.hanger / 2 * MM,                       // the axle's middle, on the hanger
    low: -(gap / 2 + bs.high * MM), high: gap / 2 + rs.high * MM - t.nut / 8 * PITCH, // the faces the bushings stand against; the nut counts eighths of a turn
    nose: { z: -t.bias * MM, slides: t.guide === 'ball', r: noseR, tip: t.piv * MM, mouth: (t.piv - t.cupDepth) * MM, room: t.cupPlay * MM, ball: t.pivot === 'ball', hard: t.ballStiff ?? BALL, points: t.pivot === 'ball' ? [] : cupPoints(t, noseR) },
    hole: { r: t.guide === 'ball' ? 0 : max(0, (t.hole ?? HOLE) * MM - KINGPIN) / 2, ball: t.guide === 'ball', hard: t.ballStiff ?? BALL, play: max(0, t.play ?? 0) * MM, hold: (t.hold ?? HOLD / 1e3) * 1e3 }, rims: rimPoints(bs, rs, gap, deep * MM), wheel: { r: w.wheelDia / 2 * MM, wide: w.wheelWidth * MM, out: (w.coreW / 2 + w.set * (w.wheelWidth - w.coreW) / 2) * MM } };
}
/* The pivot's nose is a round-ended pin. Each bit of its skin squeezes the urethane behind it, which can only push. The urethane is a thin layer between metal faces and can bulge little, so it is stiffer than its durometer: 4/3 E (1 + S^2) for a long strip, S = its width over twice its thickness [LIT: Gent and Lindley 1959]. The strip's width: half the pin's diameter [GUESS]. */
function cupPoints(t, r) {
  const wall = t.cupWall * MM, deep = t.cupDepth * MM, long = max(0, deep - r), S = r / (2 * wall), E = urethane({ duroA: t.cupDuro }).E0, k = 4 / 3 * E * (1 + S * S) / wall, out = [], tip = t.piv * MM, z0 = -t.bias * MM, N = 16, M = 6;
  for (let j = 0; j < N; j++) { const a = 2 * PI * (j + 0.5) / N, y = cos(a), z = sin(a);
    for (let i = 0; i < M; i++) out.push({ p: [tip - r - long * (i + 0.5) / M, r * y, z0 + r * z], k: k * (long / M) * (2 * PI * r / N) });
    for (let i = 0; i < M; i++) { const b = PI / 2 * (i + 0.5) / M; out.push({ p: [tip - r + r * sin(b), r * cos(b) * y, z0 + r * cos(b) * z], k: k * (r * PI / 2 / M) * (2 * PI * r * cos(b) / N) }); } }
  return out;
}
/* The rim of each seat stands `seatDeep` past the seat's floor. It meets the washer or the baseplate when the bushing is tilted flat enough. */
function rimPoints(bs, rs, gap, deep) {
  const out = []; for (const [q, sign] of [[bs, -1], [rs, 1]]) { const R = q.dia / 2 * MM + RIM, reach = sign < 0 ? 1 : q.dia / 2 * MM + FACE[q.washer], cup = q.washer.includes('cup') ? q.cupH * MM : 0; if (reach < R) continue; for (let j = 0; j < 16; j++) { const a = 2 * PI * (j + 0.5) / 16; out.push({ p: [R * cos(a), R * sin(a), sign * (gap / 2 + deep)], sign, cup }); } }
  return out;
}

/** Where a truck's parts are with nobody on it, for drawing and for checking against photos: [out, up] in mm in the side plane, `out` outward from the closest bolts, `up` as a distance below the deck's underside. Outermost is the pivot, close under the deck; then the kingpin; innermost and furthest from the deck the axle. */
export function pointsOf(t) {
  const at = (x, z) => [0, 2].map((i) => (t.K[i] + t.X[i] * x + t.Z[i] * z) / MM), g = t.gap / 2, line = t.nose.z, k = -t.K[2] / t.Z[2];
  return { bushings: at(0, 0), axle: at(t.axle[0], t.axle[2]), pivotTip: at(t.nose.tip, line), pivotMouth: at(t.nose.mouth, line), pivotLine: [at(0, line), at(t.nose.tip, line)], kingpinWay: [t.s, t.c], kingpinAtDeck: at(0, k), seatBoard: at(0, -g), seatRoad: at(0, g), faceBoard: at(0, t.low), faceRoad: at(0, t.high) };
}

// @sec: what pushes on the hanger. Each force belongs to a point of the hanger and to a stored energy, so that nothing is made or lost over a lean and back
/** A stand-in for the bushings until bushing.mjs is used: upright columns that can be squeezed and sheared, not pulled, with the seat's wall holding them sideways. Same frame, returns the force and moment on the hanger and the energy. */
export function standIn(t) {
  const cols = []; let hold = 0;
  for (const [q, sign] of [[t.bs, -1], [t.rs, 1]]) {
    const R = q.dia / 2 * MM * (q.shape === 'cone' ? 0.86 : q.shape === 'fatcone' ? 0.95 : 1), b = KINGPIN / 2 + 0.25e-3, h = q.high * MM, S = (R - b) / (2 * h), E = youngOf(q.duro) * (1 + 2 * S * S), A = PI * (R * R - b * b), NR = 5, NA = 16;
    for (let i = 0; i < NR; i++) { const r0 = b + (R - b) * i / NR, r1 = b + (R - b) * (i + 1) / NR, r = sqrt((r0 * r0 + r1 * r1) / 2), a = PI * (r1 * r1 - r0 * r0) / NA; for (let j = 0; j < NA; j++) { const f = 2 * PI * (j + 0.5) / NA; cols.push({ p: [r * cos(f), r * sin(f), sign * t.gap / 2], sign, face: sign < 0 ? t.low : t.high, h, k: E * a / 3 }); } }
    hold += youngOf(q.duro) / 3 * A / h + 1.5 * youngOf(q.duro) * 2 * R * t.seatDeep / (R - b); // N/m sideways: shear, and the wall pushing urethane against the kingpin [GUESS on 1.5]
  }
  return (d, R) => {
    const F = [0, 0, 0], M = [0, 0, 0]; let U = 0;
    for (const q of cols) { const p = turn(R, q.p), x = [p[0] + d[0], p[1] + d[1], p[2] + d[2]], l = max(0.12, q.sign * (q.face - x[2]) / q.h); if (l >= 1) continue; const f = q.k * (1 / (l * l) - l) * -q.sign; F[2] += f; M[0] += x[1] * f; M[1] -= x[0] * f; U += q.k * q.h * (1 / l + l * l / 2 - 1.5); }
    const H = [-hold * d[0], -hold * d[1], 0], m = cross(d, H); for (let i = 0; i < 3; i++) { F[i] += H[i]; M[i] += m[i]; } U += hold * (d[0] * d[0] + d[1] * d[1]) / 2;
    return { F, M, U };
  };
}
/** The bushing model's stack in this solver's form. force: pose => [F1, F2, F3, M1, M2, M3], pose = [d1, d2, d3, r1, r2, r3], how far the hanger's origin moved (m) and its rotation vector (rad); the moment is about that origin where it now is. It gives no energy: U is NaN. firm: N/m by which seat and kingpin hold the hanger sideways more firmly than that model says, to see how much hangs on it. */
export const fromStack = (force, firm = 0) => (d, R, q) => { const w = force(q), F = [w[0] - firm * d[0], w[1] - firm * d[1], w[2]], m = cross(d, F); return { F, M: m.map((v, i) => v + w[i + 3]), U: NaN }; };
function contacts(t, d, R) {
  const F = [0, 0, 0], M = [0, 0, 0], touch = { cup: 0, waist: 0, rim: 0 }; let U = 0;
  const push = (x, f) => { const m = cross(x, f); for (let i = 0; i < 3; i++) { F[i] += f[i]; M[i] += m[i]; } }, place = (p) => { const q = turn(R, p); return [q[0] + d[0], q[1] + d[1], q[2] + d[2]]; };
  const end = t.nose.tip - t.nose.r, room = t.nose.r + t.nose.room;
  if (t.nose.ball) { let x = place([end, 0, t.nose.z]), e = [x[0] - end, x[1], x[2] - t.nose.z]; if (t.nose.slides) { const u = [R[0][0], R[1][0], R[2][0]], l = dot(e, u); e = e.map((v, i) => v - l * u[i]); x = x.map((v, i) => v - l * u[i]); } push(x, e.map((v) => -t.nose.hard * v)); U += t.nose.hard * dot(e, e) / 2; touch.cup = t.nose.hard * hypot(...e); }
  for (const q of t.nose.points) { const x = place(q.p), e = [x[0] - min(x[0], end), x[1], x[2] - t.nose.z], l = hypot(...e), g = l - room; if (g <= 0) continue; const f = q.k * g * (1 + 4 * (g / t.nose.r) ** 2); push(x, e.map((v) => -f * v / l)); U += q.k * (g * g / 2 + g ** 4 / t.nose.r ** 2); touch.cup += f; }
  if (t.hole.ball) { push(d, [-t.hole.hard * d[0], -t.hole.hard * d[1], 0]); U += t.hole.hard * (d[0] ** 2 + d[1] ** 2) / 2; }
  else { const l = hypot(d[0], d[1]), g = l - t.hole.play; if (g > 0 && l > 0) { const f = t.hole.hold * g; push(d, [-f * d[0] / l, -f * d[1] / l, 0]); U += t.hole.hold * g * g / 2; } } // seated bushings hold a hanger on its kingpin, past whatever play it has
  if (!t.hole.ball) for (const z of [-t.gap / 2, t.gap / 2]) { const x = place([0, 0, z]), l = hypot(x[0], x[1]), g = l - t.hole.r; if (g <= 0) continue; const f = METAL * g; push(x, [-f * x[0] / l, -f * x[1] / l, 0]); U += METAL * g * g / 2; touch.waist += f; }
  for (const q of t.rims) { const x = place(q.p), g = q.sign < 0 ? t.low - x[2] : x[2] - (t.high - q.cup); if (g <= 0) continue; const f = METAL / 8 * g; push(x, [0, 0, -q.sign * f]); U += METAL / 16 * g * g; touch.rim += f; }
  return { F, M, U, touch };
}

// @sec: balance
/** The hanger's rest at a lean. The axle lies level on two wheels, free to steer and to roll about itself; the wheels carry `load` between them and are pushed sideways by `side` (N), along the axle; yaw (Nm) twists the axle from above. */
function rest(t, bush, lean, load, side, yaw, q0, stuck = false) {
  const inTruck = (v) => [dot(v, t.X), dot(v, t.Y), dot(v, t.Z)], down = inTruck([0, sin(lean), cos(lean)]);
  const wrong = (q) => {
    const d = q.slice(0, 3), R = rotation(q.slice(3)), A = turn(R, [0, 1, 0]), h = unit(cross(A, down)), b = bush(d, R, q), k = contacts(t, d, R), at = turn(R, t.axle).map((v, i) => v + d[i]);
    const P = [0, 1, 2].map((i) => -load * down[i] + side * A[i]), Mp = cross(at, P), F = [0, 1, 2].map((i) => b.F[i] + k.F[i] + P[i]), M0 = [0, 1, 2].map((i) => b.M[i] + k.M[i] + Mp[i] + yaw * down[i]), M = M0.map((v, i) => v - cross(at, F)[i]);
    return { r: [F[0], F[1], F[2], dot(M, A) * 40, dot(M, down) * 40, dot(A, down) * 2e4], d, R, A, h, at, P, roll: -dot(M, h), U: b.U + k.U, touch: k.touch }; // roll: what the two wheels carry unevenly
  };
  let q = q0.slice(), e = wrong(q), n = hypot(...e.r);
  let wide = 1; // the bushings' tables have edges, where a slope taken over a hair leads nowhere; then it is taken over a wider stretch
  for (let it = 0; it < 120 && n > 1e-3; it++) {
    const J = q.map((_, j) => { const s = (j < 3 ? 1e-8 : 1e-6) * wide, a = q.slice(), b = q.slice(); a[j] += s; b[j] -= s; const ra = wrong(a).r, rb = wrong(b).r; return ra.map((v, i) => (v - rb[i]) / (2 * s)); });
    const step = solve6(J, e.r); let k = 1, done = false;
    if (step) for (let g = 0; g < 14; g++, k /= 2) { const p = q.map((v, i) => v - k * step[i]), f = wrong(p), m = hypot(...f.r); if (m < n * (1 - 1e-4 * k)) { q = p; e = f; n = m; done = true; break; } }
    if (done) wide = 1; else if ((wide *= 10) > 1e5) break;
  }
  if (n > 1e-3 && !stuck) for (const back of [1, 2, 4]) { const near = [-1, 1].map((s) => rest(t, bush, lean + s * back * 0.25 * DEG, load, side, yaw, q0, true)); for (const g of near) { const p = rest(t, bush, lean, load, side, yaw, g.q, true); if (p.off < 1e-3) return p; } } // on an edge it may come to rest from a lean just beside this one
  return { q, ...e, off: n };
}
/** x of J x = r, J given by columns. */
function solve6(J, r) {
  const n = 6, A = r.map((v, i) => [...J.map((c) => c[i]), v]);
  for (let i = 0; i < n; i++) { let p = i; for (let k = i + 1; k < n; k++) if (abs(A[k][i]) > abs(A[p][i])) p = k; if (abs(A[p][i]) < 1e-12) return null; [A[i], A[p]] = [A[p], A[i]]; for (let k = i + 1; k < n; k++) { const f = A[k][i] / A[i][i]; for (let j = i; j <= n; j++) A[k][j] -= f * A[i][j]; } }
  const x = new Array(n); for (let i = n - 1; i >= 0; i--) { x[i] = A[i][n]; for (let j = i + 1; j < n; j++) x[i] -= A[i][j] * x[j]; x[i] /= A[i][i]; } return x;
}
const inDeck = (t, v) => [0, 1, 2].map((i) => t.X[i] * v[0] + t.Y[i] * v[1] + t.Z[i] * v[2]);

/** How far the nearest wheel stands off the deck's underside (m), negative when it is in the wood. */
function wheelGap(t, s) {
  const A = inDeck(t, s.A), C = inDeck(t, s.at).map((v, i) => v + t.K[i]), u = unit(cross(A, [0, 0, 1])), v = cross(A, u), wide = t.around.width * 25.4e-3 / 2, lift = t.around.concave * MM, under = t.around.flush * MM; let least = Infinity;
  for (const side of [-1, 1]) for (let i = 0; i <= 26; i++) { const m = side * (t.half + t.wheel.out + (i / 26 - 0.5) * t.wheel.wide); for (let j = 0; j < 72; j++) { const a = 2 * PI * j / 72, p = [0, 1, 2].map((k) => C[k] + A[k] * m + t.wheel.r * (u[k] * cos(a) + v[k] * sin(a))); if (abs(p[1]) > wide || p[0] < -0.2) continue; least = min(least, p[2] - under + lift * (p[1] / wide) ** 2); } }
  return least;
}
/** The state as a rider and the game ask for it. */
function report(t, s, lean, load) {
  const A = inDeck(t, s.A), down = [0, sin(lean), cos(lean)], lat = [0, cos(lean), -sin(lean)], C = inDeck(t, s.at).map((v, i) => v + t.K[i]), low = t.around.flush * MM, S = [t.K[0], 0, low + t.around.micro * MM - SOLES], arm = C.map((v, i) => v - S[i]), P = inDeck(t, s.P), h = inDeck(t, s.h);
  const steer = atan2(-A[0], dot(A, lat)), hold = -(s.roll * h[0] + cross(arm, P)[0]), tilt = s.q.slice(3), z = (sign, y) => { const p = turn(s.R, [0, y, sign * t.gap / 2]); return p[2] + s.d[2]; };
  return { lean, steer, ideal: atan2(sin(lean) * tan(t.th), 1), height: dot(C, down) - low * cos(lean), across: dot(C, lat) + low * sin(lean), along: C[0], hold, stored: s.U, pose: s.q.slice(), tilt: tilt[0], squeezeBs: t.bs.high * MM - (z(-1, 0) - t.low), squeezeRs: t.rs.high * MM - (t.high - z(1, 0)), slideBs: turn(s.R, [0, 0, -t.gap / 2])[1] + s.d[1], slideRs: turn(s.R, [0, 0, t.gap / 2])[1] + s.d[1], bite: wheelGap(t, s), ...s.touch, roll: s.roll, off: s.off, load };
}
/** The truck at each lean (rad, rising from 0 or falling from it). height: axle to the deck's underside, straight down, riser included. hold: Nm the rider must put into the deck to keep it there, against bushings, cup and side force, less what his own weight does; negative when the weight wants to go further. */
export function sweep(t, { load = 490, side = 0, yaw = 0, leans = [0], bushings = standIn(t) } = {}) {
  const out = new Array(leans.length), order = leans.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), run = (list) => { let q = start.slice(), at = 0; for (const [v, i] of list) { let s; const n = max(1, Math.ceil(abs(v - at) / (1.5 * DEG))); for (let k = 1; k <= n; k++) { s = rest(t, bushings, at + (v - at) * k / n, load, side, yaw, q); q = s.q; } at = v; out[i] = report(t, s, v, load); } };
  let start = [0, 0, 0, 0, 0, 0]; for (let k = 0; k <= 4; k++) start = rest(t, bushings, 0, load * max(0.05, k / 4), side * k / 4, yaw * k / 4, start).q;
  run(order.filter((v) => v[0] >= 0)); run(order.filter((v) => v[0] < 0).reverse()); return out;
}

// @sec: summaries
/** Lean (deg) at which a wheel touches the deck, and at which metal first touches metal and what. 40 means not before 40. */
export function limits(t, opt = {}) {
  const leans = Array.from({ length: 81 }, (_, i) => i / 2 * DEG), s = sweep(t, { ...opt, leans }), first = (ok) => { const i = s.findIndex(ok); return i < 0 ? 40 : i / 2; };
  const bite = first((q) => q.bite <= 0), waist = first((q) => q.waist > 0), rim = first((q) => q.rim > 0); return { bite, waist, rim, metal: min(waist, rim), lean: min(bite, waist, rim), by: min(waist, rim) < bite ? (waist < rim ? 'kingpin in its hole' : 'seat on washer') : bite < 40 ? 'wheel on deck' : 'nothing' };
}
/** The numbers of a truck side by side with others. play: degrees the axle steers either way, deck level, for a twist of 2 Nm. give: the same for a side force of a tenth of the load. */
export function summary(t, { load = 490, bushings = standIn(t) } = {}) {
  const o = { load, bushings }, a = sweep(t, { ...o, leans: [0, 1, 10, 11].map((v) => v * DEG) }), y = (f) => sweep(t, { ...o, ...f })[0].steer, l = limits(t, o), up = a[0];
  return { turn: a[2].steer / DEG / 10, ideal: a[2].ideal / DEG / 10, height: up.height / MM, drop: (up.height - a[2].height) / MM, play: abs(y({ yaw: 2 }) - y({ yaw: -2 })) / 2 / DEG, give: (y({ side: load / 10 }) - y({ side: -load / 10 })) / 2 / DEG, spring: a[1].hold / DEG, hold10: a[2].hold, squeezeBs: up.squeezeBs / MM, squeezeRs: up.squeezeRs / MM, ...l };
}
