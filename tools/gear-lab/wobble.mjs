/* Speed wobble: does a board rolling straight calm a small shake or feed it, at which speed does that turn, and how fast does it shake. Guide: README.md beside this file, "Wobble".
     const b = boardOf(build, { lb: 200 }), p = wobbleOf(b);      what shakes: weights, springs, how the trucks steer and are held, all taken at small swings about straight
     modes(p, 12)                                                 every way it can move at 12 m/s: how fast it swings (hz) and how fast that grows (1/s; below 0 it dies out)
     onset(p)                                                     the lowest speed at which a shake grows by itself, and its swings a second
     grows(p, 15, { P, D, tau }), habit(p, 0.2), best(p, 15, 0.2)   the same under a rider who rights himself with his ankles, tau seconds late: how fast the worst grows; the gains that hold him at walking pace; the best gains found at a speed
   The board is seen from above as in board_time.mjs (sideways, turning), and now the deck leans on its trucks and the rider leans above the deck on his ankles:
   four things move (sideways, heading, the deck's lean, the rider's lean), each wheel pair gives its side force for its slip with a short lag. Everything is taken as straight lines about rolling
   straight (truck.mjs asked at small swings, wheel.mjs at a small slip angle), so this says whether a SMALL shake grows, not how large it gets.
   The rider is a stiff body on a spring and damper at the ankles. By himself he does not react; `react` adds ankles that push on his lean some time late. [LIT: Hubbard, Lateral dynamics and stability of the skateboard, J. Appl. Mech. 46 (1979): the rider stiff on the board,
   wheels that do not slip, which is this model's check; Varszegi, Takacs, Stepan, Hogan, Stabilizing skateboard speed-wobble with reflex delay, J. R. Soc. Interface 13 (2016): the rider's late reaction, there on wheels that do not slip and with no spring at the ankles; Stepan, Delay effects in the human sensory system during balancing, Phil. Trans. R. Soc. A 367 (2009): an upside-down pendulum held by late reactions, which is the check of the delay here.] */
import { sweep, SOLES } from './truck.mjs';
import { partsOf, whole } from './mass.mjs';
import { sideForce } from './wheel.mjs';
import { urethane, tanDelta } from './urethane.mjs';
import { rider as riderOf } from './board_time.mjs';
const { PI, abs, hypot, sqrt, max, min } = Math, G = 9.81, DEG = PI / 180;

export const BODY = { turn: 0.39, stiff: 0.9, damp: 8 }; // m: a standing body's radius of turning about the line through his hips, side to side [LIT: Santschi et al. 1963, 11.6 kg m2 at 75 kg]; his ankles' own spring as a share of what his weight asks of them, kg g h [LIT: Loram and Lakie, J. Physiol. 545 (2002): 0.91 +- 0.23 standing still, both ankles, at swings of 0.06 degrees]; Nm s per rad of both ankles' damping [LIT: the same, 3.4 to 5.2 a leg, some of it their apparatus]. A skater with tensed, bent legs is not a person standing still: these are a start, and the results are given over a range of them.
export const RELAX = 0.01;  // m a wheel rolls until its side force has followed a change of slip [GUESS: about the length of its contact]

// @sec: eigenvalues
const cx = { mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], add: (a, b) => [a[0] + b[0], a[1] + b[1]], sub: (a, b) => [a[0] - b[0], a[1] - b[1]], conj: (a) => [a[0], -a[1]], abs: (a) => hypot(a[0], a[1]), div: (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; }, sqrt: (a) => { const r = hypot(a[0], a[1]), x = sqrt((r + a[0]) / 2), y = sqrt(max(0, (r - a[0]) / 2)); return [x, a[1] < 0 ? -y : y]; } };
/** Eigenvalues [re, im] of a real square matrix: balanced, to Hessenberg form by elimination, then shifted QR steps in complex numbers. */
export function eig(A) {
  const n = A.length, R = A.map((r) => r.slice());
  for (let again = true; again;) { again = false; // balance: rows and columns scaled by powers of two until they are of like size, which leaves the eigenvalues alone and lets stiff and slow parts be found together
    for (let i = 0; i < n; i++) { let c = 0, r = 0; for (let j = 0; j < n; j++) if (j !== i) { c += abs(R[j][i]); r += abs(R[i][j]); } if (!c || !r) continue; const sum = c + r; let f = 1; while (c < r / 2) { f *= 2; c *= 4; } while (c > r * 2) { f /= 2; c /= 4; } if ((c + r) / f < 0.95 * sum) { again = true; for (let j = 0; j < n; j++) R[i][j] /= f; for (let j = 0; j < n; j++) R[j][i] *= f; } } }
  for (let m = 1; m < n - 1; m++) {
    let p = m; for (let i = m + 1; i < n; i++) if (abs(R[i][m - 1]) > abs(R[p][m - 1])) p = i;
    if (R[p][m - 1] === 0) continue;
    if (p !== m) { [R[p], R[m]] = [R[m], R[p]]; for (const r of R) [r[p], r[m]] = [r[m], r[p]]; }
    for (let i = m + 1; i < n; i++) { const f = R[i][m - 1] / R[m][m - 1]; if (!f) continue; for (let j = 0; j < n; j++) R[i][j] -= f * R[m][j]; for (let j = 0; j < n; j++) R[j][m] += f * R[j][i]; }
  }
  const H = R.map((r, i) => r.map((v, j) => [j >= i - 1 ? v : 0, 0])), out = []; let m = n - 1, it = 0;
  while (m >= 0) {
    if (m === 0) { out.push(H[0][0]); break; }
    if (cx.abs(H[m][m - 1]) <= 1e-14 * (cx.abs(H[m][m]) + cx.abs(H[m - 1][m - 1]) || 1)) { out.push(H[m][m]); m--; it = 0; continue; }
    if (++it > 500) throw new Error('eig: no convergence');
    const a = H[m - 1][m - 1], b = H[m - 1][m], c = H[m][m - 1], d = H[m][m], half = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2], disc = cx.sqrt(cx.sub(cx.mul(half, half), cx.sub(cx.mul(a, d), cx.mul(b, c)))), e1 = cx.add(half, disc), e2 = cx.sub(half, disc);
    const mu = it % 13 === 0 ? [cx.abs(c) + cx.abs(H[m - 1][max(0, m - 2)]), 0] : cx.abs(cx.sub(e1, d)) < cx.abs(cx.sub(e2, d)) ? e1 : e2, rot = [];
    for (let i = 0; i <= m; i++) H[i][i] = cx.sub(H[i][i], mu);
    for (let k = 0; k < m; k++) {
      const p = H[k][k], q = H[k + 1][k], r = hypot(p[0], p[1], q[0], q[1]), cc = r ? [p[0] / r, p[1] / r] : [1, 0], ss = r ? [q[0] / r, q[1] / r] : [0, 0]; rot.push([cc, ss]);
      for (let j = k; j <= m; j++) { const x = H[k][j], y = H[k + 1][j]; H[k][j] = cx.add(cx.mul(cx.conj(cc), x), cx.mul(cx.conj(ss), y)); H[k + 1][j] = cx.sub(cx.mul(cc, y), cx.mul(ss, x)); }
    }
    for (let k = 0; k < m; k++) { const [cc, ss] = rot[k]; for (let i = 0; i <= min(k + 1, m); i++) { const x = H[i][k], y = H[i][k + 1]; H[i][k] = cx.add(cx.mul(x, cc), cx.mul(y, ss)); H[i][k + 1] = cx.sub(cx.mul(y, cx.conj(cc)), cx.mul(x, cx.conj(ss))); } }
    for (let i = 0; i <= m; i++) H[i][i] = cx.add(H[i][i], mu);
  }
  return out;
}
/** x of A x = r for a small real matrix (rows), by elimination. */
function solve(A, r) {
  const n = r.length, M = A.map((row, i) => [...row, r[i]]);
  for (let i = 0; i < n; i++) { let p = i; for (let k = i + 1; k < n; k++) if (abs(M[k][i]) > abs(M[p][i])) p = k; [M[i], M[p]] = [M[p], M[i]]; for (let k = i + 1; k < n; k++) { const f = M[k][i] / M[i][i]; for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j]; } }
  const x = new Array(n); for (let i = n - 1; i >= 0; i--) { x[i] = M[i][n]; for (let j = i + 1; j < n; j++) x[i] -= M[i][j] * x[j]; x[i] /= M[i][i]; } return x;
}

// @sec: the board about rolling straight
/** One truck at small swings about level and straight. swing: rad of lean each way; pull: side force each way, as a share of its load.
    Returns { turn (rad of steer per rad of lean), give (rad of steer per N of side force), spring (Nm per rad the feet must hold, weight's part included), bush (Nm per rad of that which is the bushings' and cup's own), tips (Nm at the feet per N of side force), arm (m the axle moves sideways under the soles per rad of lean), load }. */
export function truckSlopes(e, { swing = 0.5 * DEG, pull = 0.05 } = {}) {
  const o = { load: e.N, bushings: e.bush }, [lo, mid, hi] = sweep(e.t, { ...o, leans: [-swing, 0, swing] }), side = pull * e.N, [neg] = sweep(e.t, { ...o, side: -side }), [pos] = sweep(e.t, { ...o, side });
  const wide = 2 * DEG, [a, , c] = sweep(e.t, { ...o, leans: [-wide, 0, wide] }), up = SOLES - (e.t.around.micro ?? 0) * 1e-3, under = (s) => s.across - up * Math.sin(s.lean), weight = e.N * (a.height + c.height - 2 * mid.height) / wide ** 2, spring = (hi.hold - lo.hold) / (2 * swing);
  return { turn: (hi.steer - lo.steer) / (2 * swing), give: (pos.steer - neg.steer) / (2 * side), spring, bush: spring - weight, tips: (pos.hold - neg.hold) / (2 * side), arm: (under(hi) - under(lo)) / (2 * swing), load: e.N };
}

/** What wobbles, as plain numbers, from a board of board.mjs. opt: ankle { stiff: Nm/rad, damp: Nm s/rad } (BODY's if not given), bodyTurn (kg m2 of his body about the line through its middle along the board), relax (m), swing, pull (truckSlopes), hz (swings a second at which the bushings' loss is taken; `onset` and `modes` find it themselves when it is not given), wheelAngle (rad of slip at which the wheels' stiffness is read).
    Returns the numbers `linear` reads: kg, yaw (kg m2), a, c (m from the weight's point to each axle), rider { kg, high (m above the soles), x (m ahead of the weight's point), turn }, deck { sum (kg m: weight times height above the soles of all that leans with the deck), cross (kg m2: the same times its place along the board), turn (kg m2 about the line along the soles) }, hang [{ kg, x }] (what does not lean: hangers, axles, wheels), ends [truckSlopes + { loss, x }], ankle, relax, stiffAt(V) => [front, rear] N per rad of the two wheels' side force. */
export function wobbleOf(b, { ankle, bodyTurn, relax = RELAX, swing, pull, wheelAngle = 0.25 * DEG, legs = 1 } = {}) {
  const made = partsOf(b.build, { weights: b.build.weights ?? [], feet: b.lb, legs }), who = riderOf(b, { legs }), B = whole(made.parts), [f, r] = made.trucks, x0 = r.axle[0] + b.front * b.base, soles = made.under(0) + made.d.t;
  const leans = made.parts.filter((p) => p.leans !== false), rest = made.parts.filter((p) => p.leans === false), kgR = b.kg - B.kg, xR = (b.kg * x0 - B.kg * B.at[0]) / kgR - x0, highR = (b.kg * b.high - B.kg * (B.at[2] - made.road)) / kgR - (soles - made.road);
  const deck = { sum: 0, cross: 0, turn: 0 }; for (const p of leans) { const z = p.at[2] - soles; deck.sum += p.kg * z; deck.cross += p.kg * z * (p.at[0] - x0); deck.turn += p.own[0] + p.kg * (p.at[1] ** 2 + z * z); }
  const ends = b.ends.map((e, i) => { const s = truckSlopes(e, { swing, pull }), sp = e.t.spec, loss = (hz) => ['bs', 'rs'].reduce((n, k) => n + tanDelta(urethane({ duroA: sp[k].duro, rebound: (sp[k].reb ?? 75) / 100 }), 2 * PI * hz) / 2, 0); return { ...s, loss, x: (i ? r : f).axle[0] - x0, kg: rest.filter((p) => (p.at[0] > x0) === !i).reduce((n, p) => n + p.kg, 0) }; });
  const stiff = new Map(), stiffAt = (V) => { const k = Math.round(V * 100); if (!stiff.has(k)) stiff.set(k, b.ends.map((e) => [1, -1].reduce((n, way) => n + e.N / 2 * sideForce(b.built.w, b.built.st, b.built.mu, e.N / 2, wheelAngle, V, way).muY / wheelAngle, 0))); return stiff.get(k); };
  const turn = bodyTurn ?? kgR * (BODY.turn * highR / 0.87) ** 2; // 0.87 m: his middle above the soles when he stands; a body riding lower is taken as shorter all over [GUESS]
  return { kg: b.kg, yaw: who.spin, a: ends[0].x, c: -ends[1].x, rider: { kg: kgR, high: highR, x: xR, turn }, deck, ends, ankle: ankle ?? { stiff: BODY.stiff * kgR * G * highR, damp: BODY.damp }, relax, stiffAt, soles: soles - made.road };
}

/** The equations at speed V before they are solved for the accelerations: { M (4 by 4: what resists the speeding up of sideways y, heading, deck lean, rider lean), f (4 rows over the state: the forces on those four), wheels (2 rows over the state: d/dt of the front and rear side force) }.
    The state is [heading, deck lean, rider lean, y', heading', deck lean', rider lean', front side force, rear side force], in the road's own frame: y is sideways from the line it rolled along. Leaning, turning and pushing to the same side all count above nought. */
export function terms(p, V, { hz = 5, stiff = p.stiffAt(V) } = {}) {
  const [F, Rr] = p.ends, w = 2 * PI * hz, r = p.rider, d = p.deck, dampOf = (e) => (e.loss ? e.loss(hz) * e.bush / w : 0) + (e.damp ?? 0), cb = dampOf(F) + dampOf(Rr), K = F.spring + Rr.spring, ka = p.ankle.stiff, ca = p.ankle.damp;
  // What does not lean (hangers, wheels) goes sideways with its axle, which moves `arm` per rad of lean under the soles.
  const hs = F.kg * F.arm + Rr.kg * Rr.arm, hx = F.kg * F.arm * F.x + Rr.kg * Rr.arm * Rr.x, hh = F.kg * F.arm ** 2 + Rr.kg * Rr.arm ** 2;
  const M = [[p.kg, 0, d.sum + hs, r.kg * r.high], [0, p.yaw, d.cross + hx, r.kg * r.high * r.x], [d.sum + hs, d.cross + hx, d.turn + hh, 0], [r.kg * r.high, r.kg * r.high * r.x, 0, r.turn + r.kg * r.high ** 2]];
  // The deck is held by its trucks (spring, the bushings' loss, and the side force tipping it: truck.mjs's `hold`), by his ankles, and tipped by the weight of what leans with it; the rider by his ankles and his own weight.
  const f = [[0, 0, 0, 0, 0, 0, 0, 1, 1], [0, 0, 0, 0, 0, 0, 0, F.x, Rr.x], [0, -K - ka + G * d.sum, ka, 0, 0, -cb - ca, ca, -F.tips, -Rr.tips], [0, ka, -ka + r.kg * G * r.high, 0, 0, ca, -ca, 0, 0]];
  // Each end's side force follows stiffness times slip within `relax` of rolling. Slip: where the axle points (heading, steer by lean and by side force; the rear truck is the front's mirror image) less where it goes.
  const wheels = [F, Rr].map((e, i) => { const s = i ? -1 : 1, C = stiff[i], k = V / p.relax, row = new Array(9).fill(0); row[0] = k * C; row[1] = k * C * s * e.turn; row[3] = -k * C / V; row[4] = -k * C * e.x / V; row[5] = -k * C * e.arm / V; row[7 + i] = k * (C * s * e.give - 1); return row; });
  return { M, f, wheels };
}
/** A signal that arrives `tau` seconds late, as three more things that move (Pade's form, third order: good while the swing's rate times tau stays under about 3 rad; `linear` puts `LATE` of them in a row, each late by its share, which is good to about 9 rad: 3.5 swings a second seen 0.4 s late).
    For an input u, with z and its first, second and third rates z1, z2, z3: z3 = (u - z - a[0] z1 - a[1] z2) / a[2], and the late signal is -u + 2 z + 2 a[1] z2. */
export const lateBy = (tau) => [tau / 2, tau * tau / 10, tau ** 3 / 120];
export const LATE = 3;
/** The motion's matrix at speed V: d/dt of the state of `terms`. hz: where the bushings' loss is taken. stiff: [front, rear] N/rad if not p.stiffAt(V).
    react: { P (Nm per rad), D (Nm s per rad), tau (s) }: the rider rights himself. He feels his own lean off upright and how fast it changes, and `tau` later his ankles push with P times the one and D times the other: on himself toward upright, on the deck the other way, which leans it into his fall and steers the board under him [LIT: Varszegi et al. 2016]. Then 3 times `parts` (LATE) more things move (see `lateBy`), after the nine. */
export function linear(p, V, opt = {}) {
  const { M, f, wheels } = terms(p, V, opt), r = opt.react, parts = r ? (r.parts ?? LATE) : 0, n = 9 + 3 * parts, wide = (row) => [...row, ...new Array(n - 9).fill(0)], F = f.map(wide), A = Array.from({ length: n }, () => new Array(n).fill(0));
  A[0][4] = 1; A[1][5] = 1; A[2][6] = 1;
  if (r) { const a = lateBy(Math.max(r.tau, 1e-4) / parts); let sig = new Array(n).fill(0); sig[2] = r.P; sig[6] = r.D; // what his ankles are to do, over the state; then late by one share after another
    for (let k = 0; k < parts; k++) { const z = 9 + 3 * k; A[z][z + 1] = 1; A[z + 1][z + 2] = 1; for (let j = 0; j < n; j++) A[z + 2][j] = sig[j] / a[2]; A[z + 2][z] -= 1 / a[2]; A[z + 2][z + 1] -= a[0] / a[2]; A[z + 2][z + 2] -= a[1] / a[2]; sig = sig.map((v) => -v); sig[z] += 2; sig[z + 2] += 2 * a[1]; }
    for (let j = 0; j < n; j++) { F[3][j] -= sig[j]; F[2][j] += sig[j]; } }
  for (let j = 0; j < n; j++) { const col = solve(M, F.map((row) => row[j])); for (let i = 0; i < 4; i++) A[3 + i][j] = col[i]; }
  A[7] = wide(wheels[0]); A[8] = wide(wheels[1]); return A;
}

/** Every way the board moves at speed V: [{ re, im, hz, grows (1/s; above 0 it grows), per (how much it grows in one swing, as a power of e: ln 2 = 0.69 doubles it every swing; null if it does not swing) }], swinging ones once each, sorted by `grows` falling. The bushings' loss is taken at each swinging mode's own rate. */
export function modes(p, V, opt = {}) {
  const at = (hz) => eig(linear(p, V, { ...opt, hz })).filter((e) => hypot(e[0], e[1]) > 1e-6 && e[1] >= -1e-9).map((e) => ({ re: e[0], im: e[1], hz: abs(e[1]) / (2 * PI), grows: e[0], per: abs(e[1]) > 1e-9 ? e[0] * 2 * PI / abs(e[1]) : null }));
  if (opt.hz != null) return at(opt.hz).sort((a, b) => b.grows - a.grows);
  const first = at(5), out = first.filter((m) => m.hz < 0.05); // what does not swing does not ask at which rate
  for (const m of first.filter((q) => q.hz >= 0.05)) { let got = m; for (let k = 0; k < 8; k++) { const next = at(got.hz).filter((q) => q.hz >= 0.05).sort((a, b) => hypot(a.re - got.re, a.im - got.im) - hypot(b.re - got.re, b.im - got.im))[0]; if (!next) break; const moved = hypot(next.re - got.re, next.im - got.im); got = next; if (moved < 1e-4 * hypot(got.re, got.im)) break; } if (!out.some((q) => hypot(q.re - got.re, q.im - got.im) < 1e-3 * hypot(got.re, got.im))) out.push(got); }
  return out.sort((a, b) => b.grows - a.grows);
}
/** The swinging mode that grows fastest (or dies slowest) at V. A wobble swings; the slow falling over of a rider on a board too slow to hold him up does not, and is in `modes` as one that grows without swinging. */
export const worst = (p, V, opt = {}) => modes(p, V, opt).filter((m) => m.per != null)[0] ?? null;
/** The lowest speed from `from` to `to` (m/s) at which a shake grows by itself: { V, hz, from (true when it already grows at `from`) } or null when none does; found to 0.05 m/s. per: how much it must grow in one swing to count (0: at all; Math.LN2: it doubles within a swing, faster than anyone steadies a board). */
export function onset(p, { from = 2, to = 40, step = 1, per = 0, ...opt } = {}) {
  const bad = (V) => { const m = worst(p, V, opt); return m && m.grows > 0 && m.per >= per ? m : null; }; let last = null;
  for (let V = from; V <= to + 1e-9; V += step) { const m = bad(V); if (m) { if (last == null) return { V, hz: m.hz, from: true }; let lo = last, hi = V, got = m; while (hi - lo > 0.05) { const mid = (lo + hi) / 2, q = bad(mid); if (q) { hi = mid; got = q; } else lo = mid; } return { V: hi, hz: got.hz, from: false }; } last = V; }
  return null;
}
/** The speed below which the board cannot hold a rider up who does nothing (something grows without swinging): m/s, 0 when it holds him at any speed down to `from`. */
export function holdsUpFrom(p, { from = 0.5, to = 10, ...opt } = {}) {
  const falls = (V) => modes(p, V, opt).some((m) => m.per == null && m.grows > 1e-6); if (!falls(from)) return 0; if (falls(to)) return null; let lo = from, hi = to; while (hi - lo > 0.02) { const mid = (lo + hi) / 2; if (falls(mid)) lo = mid; else hi = mid; } return hi;
}
/** How the board moves in one mode (an eigenvalue [re, im] of linear(p, V, o)): each thing's swing as [size, lead in degrees] against the deck's lean: { heading, rider, sideways (m per rad of deck lean, of the point under his weight), front, rear (rad of steer per rad of deck lean) }. */
export function shape(p, V, mode, opt = {}) {
  const A = linear(p, V, { hz: mode.hz || 5, ...opt }), n = A.length, lam = [mode.re + 1e-7 * (1 + abs(mode.re)), mode.im], M = A.map((r, i) => r.map((v, j) => (i === j ? cx.sub([v, 0], lam) : [v, 0]))); let v = Array.from({ length: n }, (_, i) => [1 + i * 0.1, 0]);
  const csolve = (rhs) => { const W = M.map((r, i) => [...r.map((z) => z.slice()), rhs[i].slice()]); for (let i = 0; i < n; i++) { let q = i; for (let k = i + 1; k < n; k++) if (cx.abs(W[k][i]) > cx.abs(W[q][i])) q = k; [W[i], W[q]] = [W[q], W[i]]; for (let k = i + 1; k < n; k++) { const f = cx.div(W[k][i], W[i][i]); for (let j = i; j <= n; j++) W[k][j] = cx.sub(W[k][j], cx.mul(f, W[i][j])); } } const x = new Array(n); for (let i = n - 1; i >= 0; i--) { let t = W[i][n]; for (let j = i + 1; j < n; j++) t = cx.sub(t, cx.mul(W[i][j], x[j])); x[i] = cx.div(t, W[i][i]); } return x; };
  for (let k = 0; k < 4; k++) { v = csolve(v); const big = max(...v.map(cx.abs)); v = v.map((z) => [z[0] / big, z[1] / big]); }
  const deck = v[1], rel = (z) => { const q = cx.div(z, deck); return [cx.abs(q), Math.atan2(q[1], q[0]) / DEG]; }, l = [mode.re, mode.im], [F, Rr] = p.ends;
  const steer = (e, s, Fi) => cx.add(cx.mul([s * e.turn, 0], deck), [s * e.give * Fi[0], s * e.give * Fi[1]]);
  return { heading: rel(v[0]), rider: rel(v[2]), sideways: rel(cx.div(v[3], l)), front: rel(steer(F, 1, v[7])), rear: rel(steer(Rr, -1, v[8])) };
}
/** The same board ridden the other way round (switch): the ends change places. */
export const backwards = (p) => ({ ...p, a: p.c, c: p.a, rider: { ...p.rider, x: -p.rider.x }, deck: { ...p.deck, cross: -p.deck.cross }, ends: [p.ends[1], p.ends[0]].map((e) => ({ ...e, x: -e.x })), stiffAt: (V) => p.stiffAt(V).slice().reverse() });

// @sec: a rider who reacts
/** The fastest-growing thing at V, swinging or not, with the rider reacting: 1/s (below 0: all dies out, he holds it). */
export const grows = (p, V, react, opt = {}) => Math.max(...eig(linear(p, V, { hz: 3, ...opt, react })).filter((e) => hypot(e[0], e[1]) > 1e-6).map((e) => e[0]));
/** The best a rider who reacts `tau` late can do at V: the P and D (within `most` either way: late enough, pushing the other way is what helps) at which the worst of all motions grows least. Returns { P, D, grows (1/s, below 0: he holds the board steady), holds }.
    most: { P: Nm per rad as a multiple of what his weight asks (kg g h), D: Nm s per rad }: a rider is only so strong and so quick [GUESS: 4 and 400]. */
export function best(p, V, tau, { most = { P: 4, D: 400 }, n = 12, starts = 5, levels = 6, ...opt } = {}) {
  const top = most.P * p.rider.kg * G * p.rider.high, f = (P, D) => (Math.abs(P) > top || Math.abs(D) > most.D ? Infinity : grows(p, V, { P, D, tau }, opt));
  const seen = []; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const P = top * Math.sign(i) * (i / n) ** 2, D = most.D * Math.sign(j) * (j / n) ** 2; seen.push({ P, D, g: f(P, D) }); }
  // What holds can be a narrow strip between two kinds of shake, where going downhill from one point stalls. So: the best few of the grid, a finer grid about each, the best few of those, and so on; then downhill from the best.
  const few = (list) => { list.sort((a, b) => a.g - b.g); const out = []; for (const q of list) { if (out.length >= starts) break; if (!out.some((o) => o.P === q.P && o.D === q.D)) out.push(q); } return out; };
  let pool = few(seen), sP = top / n, sD = most.D / n;
  for (let level = 0; level < levels; level++) { const more = [...pool]; for (const q of pool) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (a || b) { const P = q.P + a * sP / 2, D = q.D + b * sD / 2; more.push({ P, D, g: f(P, D) }); } pool = few(more); sP /= 2; sD /= 2; }
  let at = pool[0]; for (let k = 0; k < 200 && (sP > top * 1e-5 || sD > most.D * 1e-5); k++) { let moved = false; for (const [dP, dD] of [[sP, 0], [-sP, 0], [0, sD], [0, -sD], [sP, sD], [-sP, -sD], [sP, -sD], [-sP, sD]]) { const g = f(at.P + dP, at.D + dD); if (g < at.g - 1e-9) { at = { P: at.P + dP, D: at.D + dD, g }; moved = true; } } if (!moved) { sP /= 2; sD /= 2; } }
  return { P: at.P, D: at.D, grows: at.g, holds: at.g < 0 };
}
/** A rider's habits: the P and D that hold him best where a board does not yet hold him up by itself, at walking pace (`at`, m/s), with his reaction time. Returns { P, D, tau, grows (there) }. */
export const habit = (p, tau, { at = 2, ...opt } = {}) => { const h = best(p, at, tau, opt); return { P: h.P, D: h.D, tau, grows: h.grows }; };
/** The speed (m/s) from which a shake grows under a rider who keeps reacting with `react`: { V, from: true when it grows at the first speed tried }, or null when it never does up to `to`. */
export function onsetWith(p, react, { from = 2, to = 40, step = 0.5, ...opt } = {}) {
  const g = (V) => grows(p, V, react, opt); if (g(from) > 0) return { V: from, from: true };
  for (let V = from + step; V <= to + 1e-9; V += step) if (g(V) > 0) { let lo = V - step, hi = V; while (hi - lo > 0.05) { const mid = (lo + hi) / 2; if (g(mid) > 0) hi = mid; else lo = mid; } return { V: hi }; }
  return null;
}
/** The slowest reaction (s) with which a rider can still hold the board steady at V, whatever he does with P and D: 0 when even the quickest tried (`from`) cannot, `to` when the slowest tried still can. */
export function slowest(p, V, { from = 0.02, to = 0.8, ...opt } = {}) {
  const ok = (tau) => best(p, V, tau, opt).holds; if (!ok(from)) return 0; if (ok(to)) return to; let lo = from, hi = to; while (hi - lo > 0.004) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; } return lo;
}
/** The speed (m/s, to 0.25) above which a rider who reacts `tau` late can no longer hold the board steady, whatever he does with P and D: null when he can at every speed tried, `from` when he cannot even there. */
export function tooFast(p, tau, { from = 3, to = 40, step = 1, ...opt } = {}) {
  const ok = (V) => best(p, V, tau, opt).holds; if (!ok(from)) return from; let last = from; for (let V = from + step; V <= to + 1e-9; V += step) { if (!ok(V)) { let lo = last, hi = V; while (hi - lo > 0.25) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; } return lo; } last = V; } return null;
}
