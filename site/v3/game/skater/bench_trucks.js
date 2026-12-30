/* What a truck's bushings, washers, seats, nut, pivot and pivot cup do to the ride of a board built in the workshop, taken from the gear bench (tools/gear-lab) in place of the simple rules in hardware.js.
     benchTruck(t, N)   a truck in the workshop's own fields (mm, degrees; the nut in eighths of a turn) carrying N newtons: { K, sag, reach, give }
   Three things come out of it:
     K      how hard the truck pushes back at each lean of the deck. The bench solved bushings in 3D; bench_trucks_table.js holds them and this file puts any other bushing together from them, as tools/gear-lab/bushing_fast.mjs does,
            then finds where the hanger comes to rest between its two bushings under the rider. Only how a truck DIFFERS from the usual one (USUAL) is taken, never the bench's own level: the usual truck pushes back exactly as the rules say.
     sag    the rider's weight squeezes the boardside bushing, so the hanger sits closer to the baseplate and the line it turns about gets flatter: soft bushings, a tight nut, a heavy rider or a short pivot turn a little less for the same lean.
            The same for every make, cast or on bearings, because it follows from the geometry. Counted from the usual truck, which keeps its full angle.
     give   the pivot sits in urethane, and the road's side force presses it aside: the axle steers a little out of the turn, more the harder one corners. A new truck with the usual cup counts as one on bearings (George, 2026-12-29: cast and precision trucks of the
            same geometry lean and turn the same), so only the difference to the usual cup is taken; a truck on bearings has no cup and gives nothing.
   Nothing here has been measured on real gear. No DOM, deterministic (only + - * / sqrt and core/dmath.js): the online server rides the same file. Guide: tools/gear-lab/README.md, "The truck table the game rides on". */
import { PI, sin, cos, tan, atan, clamp, pow, exp } from '../core/dmath.js';
import TABLE from './bench_trucks_table.js';

const DEG = PI / 180;
/** How much of the bench's difference in push-back the game takes: 0 none (the rules alone), 1 all of it. One number for every truck and rider. Tools may set it to try another share; the game never changes it. */
export const BENCH_T = { share: 1 };
/** Leans of the deck (deg) at which a truck is worked out; between them its stiffness runs straight. */
export const LEANS = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24];
/** The usual truck: the single kick's own, at 44 degrees, with bushings that carry a 200 lb rider, and what that rider puts on it (N). */
const side = (duro, washer) => ({ duro, washer, shape: 'barrel', dia: 24, high: 14, cupH: 4, wall: 12, reb: 65 });
export const USUAL = { angle: 44, rake: 0, offset: 18.08, gap: 4.95, seat: 'chamfer', seatDepth: 2, nut: 4, piv: 52, cupDepth: 12.5, cupDia: 17.8, cupDuro: 90, bs: side(90, 'large_flat'), rs: side(88, 'small_flat') }, USUAL_N = 460;

// @sec: one bushing, put together from the solved ones
const { steps: S, squeeze: SQ, half: HALF, tilt: TILT } = TABLE, NH = HALF.length, NT = TILT.length, n = SQ.length * NH * NT, KEYS = ['Fy', 'Fz', 'M'], BORE = 9.9;
const WASHER_R = { small_flat: 9.5, large_flat: 13, cup: 10, large_cup: 13 }, CUPPED = { cup: true, large_cup: true }, NARROW = { cone: 0.77, barrel: 1, fatcone: 0.88, chubby: 1, eliminator: 0.88 }; // the washer's radius (mm); a shape's width at the washer over its width at the hanger
const less = (a, b) => { const out = {}; for (const q of KEYS) out[q] = S[a][q].map((v, i) => v - S[b][q][i]); return out; };
const D = {}; for (const k in S) D[k] = less(k, 'base');
const STEEP = less('steep', 'cup4'), OPEN = less('open', 'cup4'), LOOSE = less('loose', 'dia23'), CONE_CUP = less('coneInCup', 'cone'), BIG = { Fz: 0.02 * Math.max(...S.base.Fz), M: 0.02 * Math.max(...S.base.M.map(Math.abs)) }, SLACK = TABLE.slack; // above BIG a cell counts as pressing. SLACK: how much of a cup's effect is left with 1.2 mm more room round the bushing
const PAIRS = { flatSmall: ['flat', 'small_flat'], flatCup: ['flat', 'cup4'], coneFlat: ['cone', 'flat'], coneSmall: ['cone', 'base'] }; // settings that act on each other
/** Shares of the steps between solved values: [[step or null for the usual one, share], ...] */
const between = (v, list) => { let i = 0; while (i < list.length - 2 && v > list[i + 1][0]) i++; const f = clamp((v - list[i][0]) / (list[i + 1][0] - list[i][0]), -0.6, 1.6); return [[list[i][1], 1 - f], [list[i + 1][1], f]]; };
const kept = new Map(); // hardness, nut and rider leave the cells alone, so trying them out costs little
/** The cells of one bushing b in truck t, forces in mm2 and moments in mm3 of its urethane's own stiffness. */
function cells(b, t) {
  const key = `${b.shape} ${b.dia} ${b.high} ${b.washer} ${b.cupH} ${b.wall} ${t.seat} ${t.seatDepth}`; if (!kept.has(key)) { if (kept.size > 60) kept.clear(); kept.set(key, solved(b, t)); } return kept.get(key);
}
function solved(b, t) {
  const add = [], both = [], put = (d, k) => { if (d && k) add.push([d, k]); }, some = (list, k = 1) => { for (const [d, f] of list) put(d, f * k); };
  const r = WASHER_R[b.washer], end = b.dia / 2 * NARROW[b.shape] - 0.6, cup = !!CUPPED[b.washer] && !(b.cupH > 0.9 && end - r > 0.5), cone = b.shape === 'cone'; // a bushing wider than its cup sits on the rim
  if (b.shape !== 'barrel') put(D[b.shape], 1);
  some(between(b.dia, [[20, D.dia20], [23, D.dia23], [25.4, null], [28, D.dia28]])); some(between(b.high, [[11, D.high11], [15, null], [19, D.high19]]));
  if (!cup) put(r < end ? D.small_flat : null, clamp((end - r) / 2.6, 0, 1));
  else { const held = clamp(1 + ((r - end - 0.9) / 1.2) * (SLACK - 1), 0, 1.4); if (cone) put(CONE_CUP, held * clamp((b.cupH - 0.9) / 3.1, 0, 1.2)); else some(between(b.cupH, [[0.9, null], [2, D.cup2], [4, D.cup4], [7, D.cup7]]), held); some(between(b.wall, [[0, STEEP], [12, null], [35, OPEN]]), held * Math.min(1.5, b.cupH / 4)); }
  if (t.seat === 'flat') put(D.flat, 1); else if (t.seat === 'chamfer') some(between(t.seatDepth, [[0, D.flat], [2, D.chamfer]])); else some(between(t.seatDepth, [[0, D.flat], [2, null], [4, D.deep4], [6, D.deep6]]));
  const bare = t.seat === 'flat' ? 1 : clamp(1 - t.seatDepth / 2, 0, 1), meet = (k, f) => { if (f > 0) both.push([S[k], S[PAIRS[k][0]], S[PAIRS[k][1]], f]); };
  if (!cup && r < end) meet('flatSmall', bare * clamp((end - r) / 2.6, 0, 1)); if (cup && !cone) meet('flatCup', bare * clamp(b.cupH / 4, 0, 1)); if (cone) { meet('coneFlat', bare); if (b.washer === 'small_flat') meet('coneSmall', 1); }
  /* where the usual bushing presses at all, settings multiply; where it hardly does, they add */
  const a = (b.dia * b.dia - BORE * BORE) / b.high, size = { Fy: a, Fz: a, M: (b.dia * b.dia * b.dia * b.dia - BORE * BORE * BORE * BORE) / b.high }, out = {};
  for (const k of KEYS) { const data = new Array(n); for (let i = 0; i < n; i++) { const v0 = S.base[k][i]; let sum = v0, times = v0; for (const [d, f] of add) { const x = f * d[k][i]; sum += x; if (v0) times *= clamp(1 + x / v0, 0.3, 3); }
    for (const [ab, p, q, f] of both) { const A = p[k][i], B = q[k][i], AB = ab[k][i]; sum += f * (AB - A - B + v0); if (v0 && A && B) times *= 1 + f * (clamp((AB * v0) / (A * B), 0.3, 3) - 1); } const u = k === 'Fy' ? 0 : Math.min(1, Math.abs(v0) / BIG[k]); data[i] = ((1 - u) * sum + u * times) * size[k]; } out[k] = data; }
  for (let i = 0; i < n; i++) { out.Fz[i] = Math.max(0, out.Fz[i]); if (!out.Fz[i]) out.Fy[i] = out.M[i] = 0; } // it can only push
  return out;
}
/** Young's modulus in N/mm2 from Shore A: Gent's 13.2 at 85A, and from there the rules' own 1.8 times for ten points (duroModulus in hardware.js). The bench itself follows Gent all the way, which runs off above 90A: it squeezes a maker's 95A pad about twice as hard as the maker prints
    (tools/gear-lab/BUSHINGS.md), and four points more on a kick board's bushings would make a truck 1.6 times stiffer. Makers' 100 % moduli grow about 2.3 times from 80 to 95A, the rules' law 2.4 times, Gent's 4.7 times. */
export const stiffOf = (duroA) => 13.2 * exp(0.058 * (clamp(duroA, 60, 100) - 85));

// @sec: both bushings of a truck
const LET_GO = 3; // mm past the table's loosest squeeze over which a leaned bushing lets go. The bench drops it at once there, which makes a deep lean on odd pairs of bushings flip between two answers [GUESS]
const seat = (v, list) => { let i = 0; while (i < list.length - 2 && v > list[i + 1]) i++; return [i, clamp((v - list[i]) / (list[i + 1] - list[i]), 0, 1)]; };
/** The hanger of truck t leaned by `tilt` (rad) on its bushings and pushed toward the baseplate by F (N): where it rests along the kingpin (mm, minus is nearer the baseplate) and the moment that rights it (Nm). */
function stackOf(t) {
  const half = t.gap / 2, nut = (t.nut / 8) * 1.058, A = cells(t.bs, t), B = cells(t.rs, t), Ea = stiffOf(t.bs.duro), Eb = stiffOf(t.rs.duro), [h, hf] = seat(half, HALF);
  return (tilt, F) => {
    const [j, jf] = seat(tilt, TILT), s = sin(tilt), c = cos(tilt), drop = half * (1 - c), top = SQ[SQ.length - 1];
    const flat = (data) => SQ.map((_, i) => { const at = (a, b) => data[(i * NH + a) * NT + b]; return (1 - hf) * ((1 - jf) * at(h, j) + jf * at(h, j + 1)) + hf * ((1 - jf) * at(h + 1, j) + jf * at(h + 1, j + 1)); });
    const of = (q, E) => ({ Fz: flat(q.Fz).map((v) => v * E), M: (() => { const y = flat(q.Fy), z = flat(q.Fz), m = flat(q.M); return m.map((v, i) => (v + half * s * z[i] + half * c * y[i]) * E); })() }), a = of(A, Ea), b = of(B, Eb);
    const read = (list, v) => { if (v < SQ[0]) return list[0] * Math.max(0, 1 - (SQ[0] - v) / LET_GO); const [i, f] = seat(v, SQ), out = list[i] + f * (list[i + 1] - list[i]), l = SQ.length - 1; return v > top ? list[l] + (list[l] - list[l - 1]) / (top - SQ[l - 1]) * (v - top) : out; };
    let lo = -11, hi = 9; for (let k = 0; k < 26; k++) { const z = (lo + hi) / 2; if (read(a.Fz, -z - drop) - read(b.Fz, nut + z - drop) > F) lo = z; else hi = z; }
    const z = (lo + hi) / 2; return { z, M: -(read(a.M, -z - drop) + read(b.M, nut + z - drop)) / 1e3 };
  };
}
/** What presses the hanger onto its bushings when the wheels carry N: the axle hangs out beyond them, so it is more than N's part along the kingpin. */
const pressed = (t, N) => N * Math.max(0.05, (cos(t.angle * DEG) * (t.piv + t.offset) - sin(t.angle * DEG) * t.rake) / t.piv);
/** Nm per rad of deck lean at each of LEANS, and how far the hanger has sunk there (mm). The hanger leans by g about the pivot line, tan(g) = tan(lean) / cos(angle), so a steeper truck works its bushings harder for the same lean of the deck. */
export function curve(t, N) {
  const rest = stackOf(t), F = pressed(t, N), c = cos(t.angle * DEG);
  const at = LEANS.map((deg) => { const lean = Math.max(1, deg) * DEG, q = tan(lean) / c, g = atan(q), { z, M } = rest(Math.min(g, TILT[NT - 1]), F), ct = cos(lean); return { K: Math.max(0.05, M) / (ct * ct * c * (1 + q * q)) / lean, z }; });
  return { K: at.map((q) => q.K), z: at.map((q) => q.z) };
}

// @sec: the pivot in its cup
const HOLD = 5e6, WALL = 2.5e-3; // N/m, how firmly seated bushings hold a new hanger sideways (tools/gear-lab/truck.mjs) [GUESS]; m of urethane round the pivot, as there
/** Rad the axle steers for each newton of side force on it, by the cup and the hold: the hanger as a beam on two springs. The cup is a thin confined layer (Gent and Lindley 1959), round half the pivot and its end. Within 10 % of the bench's truck in 3D on its usual cup (tests_js/game/bench_trucks.test.mjs). */
export function cupGive(t) {
  const th = t.angle * DEG, r = Math.max(1e-3, t.cupDia / 2e3 - WALL), S1 = r / (2 * WALL), area = (4 / 3) * stiffOf(t.cupDuro) * 1e6 * (1 + S1 * S1) / WALL, k = area * (PI / 2) * r * (Math.max(0, t.cupDepth / 1e3 - r) + (2 / 3) * r);
  const long = Math.max(0.012, t.piv / 1e3 - 0.6 * r), off = (t.offset - t.rake * tan(th)) / 1e3; return ((1 + off / long) / HOLD + off / long / k) / (long * cos(th));
}

// @sec: a truck for the ride
/** How far (rad) a barrel of this height and width lets the deck lean before its edge is squeezed as flat as the usual truck's is at the rules' 21 degrees; `most` (deg) is what the rules allow its shape. */
const flatAt = (b) => b.dia / b.high, ROOM = (() => { const q = tan(21 * DEG) / cos(USUAL.angle * DEG); return flatAt(USUAL.bs) * q / Math.sqrt(1 + q * q); })();
const reachOf = (b, t, most) => { const s = clamp(ROOM / flatAt(b), 0.1, 0.8), q = s / Math.sqrt(1 - s * s); return atan(q * cos(t.angle * DEG)) * (most / 21); };
const REF = curve(USUAL, USUAL_N), REF_SAG = REF.z.map((z) => atan(z / USUAL.piv));
/** rule: the rules' own { k1, k3 } for this truck; usual: the same for the usual truck; most: [deg, deg] the leans they allow the two bushings' shapes, cap: and any truck (rad). */
export function benchTruck(t, N, rule, usual, most, cap) {
  const { K, z } = curve(t, N), sh = BENCH_T.share, at = (r, deg) => r.k1 + r.k3 * (deg * DEG) * (deg * DEG);
  return {
    K: K.map((k, i) => { const own = at(rule, LEANS[i]), bench = at(usual, LEANS[i]) * k / REF.K[i]; return own * pow(clamp(bench / own, 0.15, 6), sh); }),
    sag: z.map((v, i) => clamp(atan(v / Math.max(12, t.piv)) - REF_SAG[i], -12 * DEG, 6 * DEG)), // further down the hanger lies on its baseplate [GUESS]
    reach: clamp(Math.min(reachOf(t.bs, t, most[0]), reachOf(t.rs, t, most[1])), 10 * DEG, cap),
    give: t.ball ? 0 : cupGive(t) - cupGive({ ...t, piv: USUAL.piv, cupDepth: USUAL.cupDepth, cupDia: USUAL.cupDia, cupDuro: USUAL.cupDuro }),
  };
}
const STEP = 2 * DEG, LAST = LEANS.length - 1;
/** A list over LEANS read at a lean (rad, either side), and its slope there. */
export function along(list, lean, out) { const x = Math.min(Math.abs(lean) / STEP, LAST - 1e-9), i = Math.floor(x); out[0] = list[i] + (x - i) * (list[i + 1] - list[i]); out[1] = Math.abs(lean) < LAST * STEP ? (list[i + 1] - list[i]) / STEP : 0; return out; }
