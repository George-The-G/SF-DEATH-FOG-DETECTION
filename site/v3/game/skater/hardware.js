/* Full physical skateboard hardware specification & mounted 3D truck/bushing/urethane model.
   No DOM, no three.js, deterministic (only + - * / sqrt and core/dmath.js).

   Captures r4wrun / Riot Truck Database level geometry under the hood:
     - Deck: length, tapered widths, INNER-BOLT wheelbase, mounting bias, drop, mass, torsional stiffness, concave
     - Front & Rear Trucks (independent): type (RKP/TKP), baseplate angle + wedge, spacer-configured hanger width,
       rake, pivot/kingpin CAD offsets (Riot DB), support type (dual-spherical / standard), bushing seat, height,
       independent boardside (BS) & roadside (RS) bushing durometer/shape/washer/rebound + kingpin preload
     - Wheels: diameter, contact patch, Shore A durometer, core offset %, lip profile, rebound, mass
     - Simple UI sliders (trucks 0..1, rebound 0..1, slick 0..1) cleanly map onto full physical parameters. */
import { costOf } from './grit.js';
import { pow, PI, sin, tan, cos, atan, log, clamp } from '../core/dmath.js';
import { BENCH, benchUrethane } from './bench_wheels.js';
import { benchTruck, along, USUAL } from './bench_trucks.js';
import { deckRide } from './deck_ride.js';
import { layersOf } from './warm_wheels.js';
import { profileOf, CORE, WEAR } from './wheel_wear.js';

const DEG = PI / 180;
const IN = 0.0254;
const MM = 0.001;

// @sec: mechanical lookup factors (Riot Truck Database controls + urethane Shore A physics)
const SUPPORT_MULT = { standard: 1.0, kingpin_guided: 1.05, dual_axis: 1.15, dual_pivot: 1.2, dual_spherical: 1.25 };
const SEAT_FACTOR = { cb: 1.0, chamfer: 1.15, flat: 1.3 }; // flatter/tighter seats constrain bushing deflection less -> higher free-lean or crispness; scaled cleanly
const BUSHING_SHAPE = {
  // [linear stiffness mult k1, cubic progressive mult k3, lean limit deg]
  cone: [0.68, 0.45, 24],
  barrel: [1.0, 1.0, 21],
  fatcone: [1.18, 1.35, 19],
  chubby: [1.32, 1.75, 18],
  eliminator: [1.48, 2.2, 16.5],
};
const WASHER_MULT = {
  // [k1 mult, k3 progressive confinement mult]
  small_flat: [0.95, 0.85],
  large_flat: [1.02, 1.05],
  cup: [1.12, 1.45],
  large_cup: [1.18, 1.65],
};
const LIP_PROFILES = {
  // [peak grip mult, peak slip deg, post-peak falloff exp (higher = sharper snap), slide friction mult]
  square: [1.08, 7.2, 2.15, 0.96],
  thin_square: [1.05, 7.8, 1.75, 0.99], // thin square race/freeride lip (e.g. La Paulade Polymere): high grip with cleaner breakaway than thick race bricks
  beveled: [0.96, 8.6, 1.35, 0.92],
  round: [0.89, 9.5, 1.12, 0.84],
};

/** mm round each of them is as sold (workshop.js ROUND). An edge radius of its own (`lipR`, mm) moves a wheel along the line through them, so sharper grips more and lets go quicker, on a ready-made board [ASSUMED: straight between the four]. */
const LIP_AT = [['square', 1.5], ['beveled', 5], ['round', 9]], LIP_MM = { square: 1.5, thin_square: 2.5, beveled: 5, round: 9 };
/** The same for a board of his own, from the gear bench (George, 2026-12-31: "if the model confirms your numbers, just go with that"). The table above was set by hand and says a square lip holds 21 % more than a round one; solved as whole wheels
    (tools/gear-lab/lips_lab.mjs) they are within 4 %, let go at the same angle and slide alike, so a lip is worth what it adds to the wheel's width and little else. As for hardness and size (bench_wheels.js) only how a lip DIFFERS from the
    beveled one is taken, which rides as it always did. The bench can't show a lip that folds over or an edge that bites the road. Ready-made boards keep the hand-set table until the next training of the body, which learned on it. */
const SOLVED = { square: { grip: 0.97, slide: 1.01, middle: 0.99 }, thin_square: { grip: 1.005, slide: 0.99, middle: 1.045 }, beveled: { grip: 1, slide: 1, middle: 1 }, round: { grip: 1.01, slide: 1, middle: 0.93 } }; // against beveled lips on the same contact patch: the most it holds, what it holds sliding, load on the middle third
const [HOLDS, LETS_GO, FALLS, SLIDES] = LIP_PROFILES.beveled, OWN_LIPS = Object.fromEntries(Object.entries(SOLVED).map(([k, q]) => [k, [HOLDS * q.grip, LETS_GO * q.grip, FALLS, SLIDES * q.slide / q.grip]])); // no lip is stiffer near straight than another, so one that holds more lets go that much later
function lipOf(table, name, mm, thin = 0) {
  const lip = lipBy(table, name, mm); return thin ? lip.map((v, k) => v + thin * (table.thin_square[k] - table.square[k])) : lip; // a worn wheel's edge, undercut by its side wall (wheel_wear.js), is a square one on its way to a thin one
}
function lipBy(table, name, mm) {
  const own = table[name] || table.beveled, at = LIP_MM[name] ?? 5; if (mm == null || mm === at) return own;
  const line = (r, k) => { const i = r < LIP_AT[1][1] ? 0 : 1, [a, x] = LIP_AT[i], [b, y] = LIP_AT[i + 1]; return table[a][k] + (table[b][k] - table[a][k]) * (r - x) / (y - x); };
  return own.map((v, k) => v + line(mm, k) - line(at, k));
}

/** Approximate Gent / ASTM D2240 Shore A durometer (60..100A) -> relative elastic shear modulus normalized so 85A = 1.0.
    Uses a smooth deterministic rational fit to exp(0.058 * (A - 85)) so dmath.js stays exact across engines. */
export function duroModulus(duroA) {
  const x = clamp((duroA - 85) * 0.058, -2.0, 1.5);
  // 5th-order Taylor approximation of exp(x) accurate to <0.5% on [-1.5, 1.2]
  const x2 = x * x;
  return 1 + x + x2 * 0.5 + x2 * x / 6 + x2 * x2 / 24 + x2 * x2 * x / 120;
}

const PACE = 4.5; // rad/s

/** How much stiffer a bushing of this outer diameter (m) is than one of BUSHING_D: a ring bent about a line across it, (D^4 - bore^4). 1 where no diameter is given. */
export const BUSHING_D = 0.024;
const BORE = 0.0095;
const ring = (d) => d * d * d * d - BORE * BORE * BORE * BORE;
const wideMult = (b) => (b.diameter ? ring(clamp(b.diameter, 0.016, 0.034)) / ring(BUSHING_D) : 1);
/** A wider one touches down at a smaller lean: its edge has the same height to give, further out. */
const reach = (b, s) => s[2] * (b.diameter ? BUSHING_D / clamp(b.diameter, 0.016, 0.034) : 1);

/** Compile one bushing stack (BS + RS + preload + truck support) into nonlinear roll-torque parameters.
    Returns { k1, k3, dampComp, dampRet, preloadNm, maxLeanRad } in Nm/rad and Nm/rad^3. */
export function compileBushings(truck) {
  const bs = truck.bs || { duroA: 85, shape: 'barrel', washer: 'large_flat', rebound: 0.65 };
  const rs = truck.rs || { duroA: 83, shape: 'barrel', washer: 'small_flat', rebound: 0.65 };
  const sBs = BUSHING_SHAPE[bs.shape] || BUSHING_SHAPE.barrel;
  const sRs = BUSHING_SHAPE[rs.shape] || BUSHING_SHAPE.barrel;
  const wBs = WASHER_MULT[bs.washer] || WASHER_MULT.large_flat;
  const wRs = WASHER_MULT[rs.washer] || WASHER_MULT.small_flat;

  const hMult = truck.bushingHeight === 'tall' ? 1.15 : 1.0; // tall bushings deform more smoothly with higher energy capacity
  const sup = SUPPORT_MULT[truck.support] || 1.0;
  const seat = SEAT_FACTOR[truck.seat] || 1.1;
  // Geometric leverage: taller bushing seat spacing & lower pivot-to-kp slightly alter angular compression per rad of lean
  const seatGain = (0.01 + (truck.distBetweenBushings || 0.008)) / 0.018;
  // Boardside bushing carries ~62% of roll load, roadside ~38% (asymmetric in compression/rebound)
  const modBs = duroModulus(bs.duroA) * sBs[0] * wBs[0] * wideMult(bs);
  const modRs = duroModulus(rs.duroA) * sRs[0] * wRs[0] * wideMult(rs);
  const progBs = duroModulus(bs.duroA) * sBs[1] * wBs[1] * wideMult(bs);
  const progRs = duroModulus(rs.duroA) * sRs[1] * wRs[1] * wideMult(rs);

  const preload = clamp(truck.preload ?? 0.08, 0, 0.5);
  // Base scale calibrated so an 85A/85A standard RKP pair yields ~110 Nm/rad linear roll stiffness (~8.8 deg/g at 75 kg, h=0.85m!)
  const baseK1 = 56.0 * sup * (0.85 + 0.15 * seatGain) * (1 + 0.9 * preload) / (0.85 + 0.15 * seat);
  const k1 = baseK1 * (0.62 * modBs + 0.38 * modRs) * (hMult > 1 ? 0.92 : 1.0);
  const k3 = 420.0 * sup * (0.62 * progBs + 0.38 * progRs) * (1 + 1.2 * preload) / hMult;

  const reb = clamp(0.6 * (bs.rebound ?? 0.65) + 0.4 * (rs.rebound ?? 0.65), 0.1, 0.98);
  // High rebound = lower hysteresis energy loss on return (lively snap back); dead urethane = high damping both ways
  // A board from the workshop loses what its urethane really loses: a share of the stiffness, spread over the pace of a turn (a lean over and back in about 1.4 s) [ASSUMED pace].
  const lost = truck.lossy ? 1 + k1 * lossOf(reb) / PACE : 0;
  const dampComp = lost || (2.2 + 0.022 * k1) * (1.25 - 0.55 * reb);
  const dampRet = lost || (1.8 + 0.018 * k1) * (1.45 - 1.05 * reb);
  const maxLeanDeg = Math.min(truck.maxLeanDeg ?? 22, reach(bs, sBs), reach(rs, sRs));
  return { k1, k3, dampComp, dampRet, rebound: reb, maxLeanRad: maxLeanDeg * DEG };
}

/** Nonlinear progressive roll restoring torque (Nm) for one truck at deck roll angle phi (rad) and roll rate phiV (rad/s). */
export function bushingTorque(bush, phi, phiV) {
  const lim = bush.maxLeanRad;
  if (bush.K) { const g = bushingSlope(bush, phi), out = Math.abs(phi) > lim ? (Math.abs(phi) - lim) * (phi < 0 ? -1 : 1) : 0; return READ[0] * phi + out * (bush.k1 * 6.0) + bushingDamp(bush, phi, phiV, g) * phiV; }
  // Soft bump-stop beyond physical bushing compression limit
  const over = Math.abs(phi) > lim ? (Math.abs(phi) - lim) * (phi < 0 ? -1 : 1) : 0;
  const elastic = bush.k1 * phi + bush.k3 * phi * phi * phi + over * (bush.k1 * 6.0);
  const returning = phi * phiV < 0;
  const damp = (returning ? bush.dampRet : bush.dampComp) * phiV;
  return elastic + damp;
}

/** Nm per rad the bushings push back harder for a little more lean, at lean phi. A workshop board's come as a curve over the lean (bench_trucks.js), the others' as k1 and k3. */
const READ = [0, 0];
export function bushingSlope(bush, phi) {
  if (!bush.K) return bush.k1 + 3 * bush.k3 * phi * phi + (Math.abs(phi) > bush.maxLeanRad ? bush.k1 * 6 : 0);
  along(bush.K, phi, READ); return Math.max(0.2 * READ[0], READ[0] + Math.abs(phi) * READ[1]) + (Math.abs(phi) > bush.maxLeanRad ? bush.k1 * 6 : 0);
}
/** Nm s per rad they take out of a lean on the move. On a workshop board the urethane loses its share of the stiffness it has at that very lean. */
export const bushingDamp = (bush, phi, phiV, slope = bush.K ? bushingSlope(bush, phi) : 0) => (bush.K ? 1 + Math.min(slope, 4 * bush.k1) * bush.lost : phi * phiV < 0 ? bush.dampRet : bush.dampComp);
/** The rules' own numbers for the bench's usual truck, which every other truck's push-back is counted from. */
let usualRule = null;
const ruleOfUsual = () => { const side = (b) => ({ duroA: b.duro, shape: b.shape, washer: b.washer, rebound: b.reb / 100, diameter: b.dia * MM }); return (usualRule ||= compileBushings({ support: 'standard', seat: USUAL.seat, bushingHeight: 'standard', distBetweenBushings: USUAL.gap * MM, preload: USUAL.nut * 0.02, bs: side(USUAL.bs), rs: side(USUAL.rs) })); };
/** A mounted truck of a workshop board gets what the gear bench knows of its bushings, pivot and cup. t: `bench` of its spec, in the workshop's fields; N: what stands on it. */
function benchMount(m, t, N) {
  const most = (b) => (BUSHING_SHAPE[b.shape] || BUSHING_SHAPE.barrel)[2], q = benchTruck(t, N, m.bush, ruleOfUsual(), [most(t.bs), most(t.rs)], (t.maxLean ?? 23) * DEG);
  m.sag = q.sag; m.give = q.give; Object.assign(m.bush, { K: q.K, k1: q.K[0], k3: 0, maxLeanRad: q.reach, lost: lossOf(m.bush.rebound) / PACE });
}

/** Compute exact 3D mounted truck geometry relative to its inner mounting bolts and the deck underside.
    Axes (per truck): +x outward from board center toward tip, +y downward from bottom of deck toward road.
    Returns { theta, tanTheta, sinTheta, cosTheta, dxAxle, rideHeight, trackWidth, rake, wheelRadius, casterArm, bush }. */
export function mountTruck(truck, wheel) {
  const effDeg = clamp((truck.angleDeg ?? 45) + (truck.wedgeDeg ?? 0), 5, 70);
  const theta = effDeg * DEG;
  const st = sin(theta), ct = cos(theta), tt = st / Math.max(0.05, ct);
  const kpToBp = truck.kpToBp ?? 0.036;
  const bpToPa = truck.bpToPa ?? 0.019;
  const axOff = truck.axleOffset ?? 0.015;
  const rake = truck.rake ?? 0.0;
  const innerToKp = truck.innerBoltToKp ?? 0.026;
  const riser = truck.riser ?? 0.0;

  // Kingpin-to-pivot intersection from inner mounting bolt along (+x outward, +y downward)
  const xInt = innerToKp + kpToBp * st;
  const yInt = riser + bpToPa + kpToBp * ct;
  // Axle center: offset along pivot axis (positive moves inward & downward toward road) + rake perpendicular toward road/tip
  const dxAxle = xInt - axOff * ct + rake * st;
  const rideHeight = yInt + axOff * st + rake * ct;

  const wheelRadius = (wheel.diameter ?? 0.072) * 0.5;
  const patch = wheel.contactPatch ?? 0.052;
  const offsetFrac = clamp((wheel.coreOffsetPct ?? 0) / 100, 0, 1); // 0 centerset, 1 sideset
  // The core sits against the hanger, so the nearer the wheel's inner lip it is, the further out the wheel stands: `centerOut`, from the hanger's end to the middle of the wheel.
  // Ready-made boards have no such number and keep the place their skater was trained on, which has it the other way round [until the next training]
  const patchCenterOut = wheel.centerOut ?? patch * (0.5 - 0.28 * offsetFrac);
  const trackWidth = (truck.hangerWidth ?? 0.165) + 2 * patchCenterOut;

  // Perpendicular distance from pivot axis to tire contact patch (lever arm for lateral force caster torque about pivot!)
  const casterArm = rake + wheelRadius * ct;
  const bush = compileBushings(truck);

  return {
    type: truck.type || 'RKP',
    angleDeg: effDeg,
    theta,
    sinTheta: st,
    cosTheta: ct,
    tanTheta: tt,
    dxAxle,
    rideHeight,
    axleToGround: wheelRadius,
    deckHeightAtTruck: rideHeight + wheelRadius,
    hangerWidth: truck.hangerWidth ?? 0.165,
    trackWidth,
    rake,
    wheelRadius,
    casterArm,
    mass: truck.mass ?? 0.4,
    bush,
  };
}

/** What the road's push turns the deck with about its own long axis (m, per newton at the wheels), for a truck whose axle hangs on one pivot.
    The deck stands over the wheels by H (axle to soles). As it leans by phi it goes H phi to the side, less what the hanger takes back by steering: an axle set off the pivot
    line by `rake` (+ toward the road) swings the other way by rake / cos(theta) phi. So a load N tips the deck over with N phi A and a side force F stands it up with F A, A = H - rake / cos(theta).
    Follows from the geometry of truckSteer by virtual work; checked against the full three-dimensional positions in tests_js/game/workshop.test.mjs. */
export const SOLES = 0.011; // m, bolts to soles: the deck's thickness
export const leverArm = (mTruck, deck = {}) => mTruck.rideHeight + SOLES - (deck.dropHeight ?? 0) - mTruck.rake / Math.max(0.25, mTruck.cosTheta);

/** Exact single-pivot truck axle steer angle (rad) + vertical ride-height shift (m) for deck roll phi (rad).
    Single-pivot kinematic constraint: tan(delta) = sin(phi) * tan(theta), modified slightly by rake geometry at large angles. */
export function truckSteer(mTruck, phi, push = 0) {
  const sPhi = sin(phi), cPhi = cos(phi);
  // Exact single-pivot yaw steer about deck-vertical axis:
  // a workshop board's hanger sits a little lower on squeezed bushings, which flattens the line it turns about (`sag`), and a side force `push` (N, + to the right) turns it a little out of the turn (`give`): bench_trucks.js
  const delta = mTruck.sag ? atan(sPhi * tan(mTruck.theta + along(mTruck.sag, phi, READ)[0])) - mTruck.give * push : atan(sPhi * mTruck.tanTheta);
  // Hanger rotation gamma about pivot axis (~phi / cos(theta) for small angles; exact sin(gamma) = sin(phi) / cos(theta) clamped)
  const sinG = clamp(sPhi / Math.max(0.25, mTruck.cosTheta), -0.95, 0.95);
  const cosG = Math.sqrt(Math.max(0.05, 1 - sinG * sinG));
  // Positive rake shifts axle laterally (dive-in) and drops deck slightly as hanger rotates away from center
  const diveY = mTruck.rake * (1 - cosG) * mTruck.cosTheta;
  const latShift = mTruck.rake * sinG;
  return { delta, diveY, latShift, sinG, cosG };
}

/** How load sits across a wheel's width on a flat road: inner edge, middle, outer edge [ASSUMED]. Thin lips flex and carry less. */
const LIP_SPREAD = {
  square: [0.333, 0.334, 0.333],
  thin_square: [0.30, 0.40, 0.30],
  beveled: [0.27, 0.46, 0.27],
  round: [0.22, 0.56, 0.22],
};
const OWN_SPREAD = Object.fromEntries(Object.entries(SOLVED).map(([k, q]) => { const m = LIP_SPREAD.beveled[1] * q.middle; return [k, [(1 - m) / 2, m, (1 - m) / 2]]; })); // and as solved: a round lip still carries load outside the contact patch
/** Share of energy urethane loses each cycle (tan delta), from its rebound: a ball gives back exp(-pi tan delta). */
export const lossOf = (rebound) => -log(clamp(rebound, 0.2, 0.98)) / PI;
const LOSS_REF = lossOf(0.80); // the rebound the grip table was written for
const GRIP_PER_LOSS = 0.8;     // sliding friction per unit of loss on rough pavement, about pi/4 (rubber friction theory) [ASSUMED]

/** What the rules allow a wheel on pavement: the most side force over load, the same sliding at walking pace, and the slip angle at the limit. The bench's word stays inside it too. */
export const WHEEL_RANGE = { muPeak: [0.65, 1.48], muSlideBase: [0.35, 0.98], alphaPeakRad: [5.5 * DEG, 12.5 * DEG] };

/** How much a wheel gives, but for a factor: straight `down` and to the `side`, for a ring of urethane r mm deep on a core w mm wide, (r - from)^a / w^b. Fitted to 44 whole wheels solved in 3D with rings of 7.5 to 23 mm (workshop.js wheelShape). Under THIN mm nothing was solved: from there it goes straight to nothing [ASSUMED]. */
export const GIVES = { down: { from: 5.68, a: 0.457, b: 0.469 }, side: { from: 1.9, a: 0.617, b: 0.27 } }, THIN = 7.5;
export const gives = (g, r, w) => pow(Math.max(r, THIN) - g.from, g.a) * Math.min(1, r / THIN) / pow(w, g.b);

/** The wheel the game rides on: the rules of wheelByRule, with the gear bench's word on what hardness, rebound, contact width and size do mixed in at its share (bench_wheels.js).
    A wheel that brings its own `urethane` numbers keeps them. Ready-made boards, built boards and the simple sliders all come through here, so the same wheel rides the same on any of them. */
export function compileWheel(wheel, bearings) {
  if (wheel.urethane || !(BENCH.share > 0)) return wheelByRule(wheel, bearings);
  return wheelByRule({ ...wheel, urethane: benchUrethane(wheel, (w) => wheelByRule(w, bearings), BENCH.share, WHEEL_RANGE) }, bearings);
}

/** Derive full physical urethane tire parameters from wheel dimensions + durometer + lip profile (or explicit overrides): the game's own rules.
    Returns { muPeak, muSlideBase, alphaPeakRad, cornerStiff, falloffExp, loadExp, speedHalfV, crr, loss, spread, patch, diameter, massEach }. */
export function wheelByRule(wheel, bearings = { crrBase: 0.0012, spacerAlignment: 1.0 }) {
  const D = wheel.diameter ?? 0.072;
  const patch = wheel.contactPatch ?? 0.052;
  const duroA = clamp(wheel.duroA ?? 78, 65, 101);
  const reb = clamp(wheel.rebound ?? 0.72, 0.2, 0.98);
  const lip = lipOf(wheel.section ? OWN_LIPS : LIP_PROFILES, wheel.lipProfile, wheel.lipR, wheel.thin);
  // How much the urethane between core and road gives sideways, and how deep it is there, and how far a load presses it down (`down`), times what is usual for a wheel of this size and contact (workshop.js wheelShape)
  const flex = wheel.flex ?? 1, deep = wheel.deep ?? 1, down = wheel.down ?? 1;
  const ov = wheel.urethane || {};

  // Softer durometer + wider contact patch + square lip increase peak lateral grip (realistic asphalt urethane ~0.95..1.45g at reference load)
  const duroGrip = clamp(1.18 - (duroA - 75) * 0.022, 0.72, 1.32);
  const patchGrip = clamp(0.88 + (patch / 0.065) * 0.16, 0.86, 1.10);
  // Livelier urethane loses less energy over the pavement's bumps, so that part of its grip is smaller
  const loss = lossOf(reb), lossGrip = GRIP_PER_LOSS * (loss - LOSS_REF);
  const muPeak = ov.muPeak ?? clamp(duroGrip * patchGrip * lip[0] + lossGrip, WHEEL_RANGE.muPeak[0], WHEEL_RANGE.muPeak[1]);

  // Sliding friction (kinetic urethane) is ~58-72% of peak at low speed and softens with speed/heating
  const muSlideBase = ov.muSlideBase ?? clamp((muPeak - lossGrip) * (0.64 + 0.08 * (1 - (duroA - 73) / 20)) * lip[3] + lossGrip, WHEEL_RANGE.muSlideBase[0], WHEEL_RANGE.muSlideBase[1]);
  // Peak slip angle (rad): softer/wider wheels deform more before breaking free (~7.5..10 deg)
  const alphaPeakRad = ov.alphaPeakRad ?? clamp((lip[1] + (78 - duroA) * 0.14) * (0.85 + 0.15 * flex) * DEG, WHEEL_RANGE.alphaPeakRad[0], WHEEL_RANGE.alphaPeakRad[1]);
  // Initial cornering stiffness slope (dimensionless d(mu)/d(alpha) at alpha=0)
  const cornerStiff = ov.cornerStiff ?? (muPeak / alphaPeakRad) * 1.42;
  // Post-peak transition exponent (square lips snap sharper; rounded lips roll out progressively)
  const falloffExp = ov.falloffExp ?? Math.max(1, lip[2]);
  // Load sensitivity exponent: real rubber/urethane loses mu slightly as normal load increases (N / N_ref)^(-loadExp)
  // Narrow hangers overload outer wheel -> noticeable grip loss on soft wheels!
  const loadExp = ov.loadExp ?? clamp(0.11 + (80 - duroA) * 0.003, 0.05, 0.18);
  // Characteristic speed (m/s) where sliding urethane friction drops appreciably from surface heating/viscoelasticity
  const speedHalfV = ov.speedHalfV ?? clamp(28 + (82 - duroA) * 0.9 + (patch - 0.05) * 120, 18, 46);
  // 1st-order tire carcass relaxation length (m): softer/larger urethane takes longer rolling distance to build full lateral force
  const relaxLen = ov.relaxLen ?? clamp((0.042 + (82 - duroA) * 0.0022 + (D - 0.070) * 0.6) * (0.6 + 0.4 * flex), 0.032, 0.095);
  // Breakaway-to-hookup stick-slip hysteresis drop (fraction of peak grip lost while boundary layer is actively sheared)
  const hystDrop = ov.hystDrop ?? clamp(0.10 + (82 - duroA) * 0.005 + (lip[2] - 1.2) * 0.04, 0.08, 0.24);
  // Thermal softening sensitivity: max friction drop at +40 C urethane surface heating mid-run
  // Only the loss part fades much with heat, so lively urethane fades less
  const thermalSoft = ov.thermalSoft ?? clamp((0.14 + (82 - duroA) * 0.004) * (0.6 + 0.4 * loss / LOSS_REF), 0.08, 0.34);
  // Rolling resistance coefficient: inversely proportional to wheel diameter + hysteresis loss (1 - rebound)
  const hyst = (1 - reb) * (0.0045 + Math.max(0, 82 - duroA) * 0.00025);
  const crr = ov.crr ?? (bearings.crrBase ?? 0.0012) + hyst * (0.072 / D) * (0.85 + 0.15 * (patch / 0.06)) * pow(down, 1 / 2); // one that sinks in less touches a shorter piece of road, about as the root of it, and loses less on each turn

  return {
    muPeak,
    muSlideBase,
    alphaPeakRad,
    cornerStiff,
    falloffExp,
    loadExp,
    speedHalfV,
    relaxLen,
    hystDrop,
    thermalSoft,
    crr,
    patch,
    diameter: D,
    radius: D * 0.5,
    duroA,
    rebound: reb,
    loss,
    spread: lipOf(wheel.section ? OWN_SPREAD : LIP_SPREAD, wheel.lipProfile, wheel.lipR, wheel.thin),
    deep,
    down,
    lipProfile: wheel.lipProfile || 'beveled',
    massEach: wheel.massEach ?? 0.18,
    onRough: costOf({ radius: D * 0.5, patch, duroA, down }), // what a rough road takes from it, times what it takes from the usual wheel
  };
}

/** What a workshop board's wheel has become with din and dout m gone at its inner and outer edge and `strips` off each strip from `at` on (goneOf in wheel_wear.js): a wheel of the measures that are left, compiled by the same rules as any other, with as much of the plastic core's grip in it as the core carries. `left` tells what those measures are. */
export function wornWheel(spec, din = 0, dout = 0, strips = null, at = 0) {
  const w = spec.wheels, S = w.section, p = profileOf(S, din, dout, strips, at), was = profileOf(S, 0, 0), thin = p.ring / was.ring, less = (g) => Math.max(0.03, gives(g, (w.ring ?? was.ring) * thin / MM, 1) / gives(g, (w.ring ?? was.ring) / MM, 1)), gone = p.gone > 1e-6 || p.round < 1 && din + dout > 0 || !!strips;
  const now = compileWheel(gone ? { ...w, diameter: 2 * p.radius, contactPatch: p.wide, lipR: p.lipR, thin: p.thin, deep: Math.max(0.03, w.deep * thin), flex: w.flex * less(GIVES.side), down: (w.down ?? 1) * less(GIVES.down), massEach: Math.max(0.06, w.massEach * p.radius * p.radius * p.wide / (was.radius * was.radius * was.wide)) } : w, spec.bearings);
  if (p.icy > 0) { const c = p.core + (1 - p.core) * WEAR.ice * p.icy, mix = (k) => { now[k] += (CORE[k] - now[k]) * c; }; for (const k of ['muPeak', 'muSlideBase', 'alphaPeakRad', 'loadExp', 'hystDrop', 'thermalSoft']) mix(k); now.cornerStiff = now.muPeak / now.alphaPeakRad * 1.42; now.crr += CORE.crr * c; now.spread = now.spread.map((v, k) => v + (CORE.spread[k] - v) * c); }
  now.layers = layersOf(now, lossOf(0.72)); now.skin = !!w.skin; now.left = p; return now;
}

/** Compile a complete HardwareSpec into a ready-to-simulate physical board assembly with exact mounted axle-to-axle wheelbase. */
export function mountBoard(spec) {
  const wheel = spec.wheels.section ? wornWheel(spec) : compileWheel(spec.wheels, spec.bearings); // a workshop board's wheels warm and wear; this is one of them new
  const front = mountTruck(spec.front, spec.wheels);
  const rear = mountTruck(spec.rear, spec.wheels);
  const deck = spec.deck, ride = deckRide(spec, front, rear); // null on a ready-made board

  const wbInner = deck.wheelbaseInner ?? 0.508;
  // Exact mounted axle-to-axle wheelbase: inner mounting bolt span + front axle overhang + rear axle overhang!
  const wheelbaseAxle = wbInner + front.dxAxle + rear.dxAxle;
  // Reference deck center (midpoint of inner bolts + mountBias); front axle at +lf, rear axle at -lr
  const bias = deck.mountBias ?? 0;
  const lf = wbInner * 0.5 + front.dxAxle - bias;
  const lr = wbInner * 0.5 + rear.dxAxle + bias;
  // Standing deck surface height above ground (mean of front & rear mounted heights minus deck drop)
  const deckHeight = 0.5 * (front.deckHeightAtTruck + rear.deckHeightAtTruck) - (deck.dropHeight ?? 0);
  const deckPitchStatic = atan((front.deckHeightAtTruck - rear.deckHeightAtTruck) / Math.max(0.2, wheelbaseAxle));

  const boardMass = (deck.mass ?? 1.8) + front.mass + rear.mass + 4 * wheel.massEach;
  // Approximate yaw moment of inertia of the board alone (kg*m^2)
  const L = deck.length ?? 0.85;
  const boardIz = (deck.mass ?? 1.8) * (L * L) / 12 + (front.mass + 2 * wheel.massEach) * lf * lf + (rear.mass + 2 * wheel.massEach) * lr * lr;
  const boardIroll = boardMass * 0.012; // roll inertia of deck+trucks about longitudinal roll axis

  // Reference nominal single-wheel load (N) for rider + board (uses preset's measured riderMass if present)
  const riderMassRef = spec.riderMass ?? 75;
  // (a board built in the workshop says for whom its wheels' grip table holds, so that a heavier rider presses them past it)
  const refWheelLoad = (((spec.gripMass ?? riderMassRef) + boardMass) * 9.81) * 0.25;
  for (const t of [front, rear]) t.leverArm = leverArm(t, deck);
  if (spec.front.bench) { const all = (riderMassRef + boardMass) * 9.81, share = clamp((lr + 0.04) / wheelbaseAxle, 0.16, 0.84); benchMount(front, spec.front.bench, all * share); benchMount(rear, spec.rear.bench, all * (1 - share)); } // standing where he usually does

  return {
    id: spec.id || 'custom',
    name: spec.name || 'Custom Board',
    riderMassRef,
    feet: spec.feet || null, // where he stands: { half, mid }, see workshop.js; null: in the usual place
    spec,
    deck: { ...deck, deckHeight, deckPitchStatic, torsionStiff: deck.torsionStiff ?? 800 },
    front,
    rear,
    wheel,
    wheelbaseInner: wbInner,
    wheelbaseAxle,
    lf,
    lr,
    ride,
    mass: boardMass + (ride ? ride.kg : 0),
    Iz: boardIz + (ride ? ride.spin : 0),
    Iroll: boardIroll + (ride ? ride.roll : 0),
    refWheelLoad,
    // Small-angle kinematic turning curvature per radian of uniform deck lean (1/m/rad)
    turnGain: (front.tanTheta + rear.tanTheta) / wheelbaseAxle,
    frontSteerShare: front.tanTheta / Math.max(1e-6, front.tanTheta + rear.tanTheta),
  };
}

/** Map simple game UI sliders (trucks 0..1 loose..tight, rebound 0..1 dead..lively, slick 0..1 grippy..slidy)
    cleanly onto a copy of any base HardwareSpec without losing truck geometry. */
export function applySliders(baseSpec, { trucks = null, rebound = null, slick = null } = {}) {
  const s = structuredClone(baseSpec);
  if (trucks != null) {
    const t = clamp(trucks, 0, 1);
    // Shift BS/RS bushing durometers around preset baseline (-11A at 0 loose, +11A at 1 tight) and preload
    const dDuro = (t - 0.5) * 22;
    for (const end of [s.front, s.rear]) {
      end.bs.duroA = clamp(end.bs.duroA + dDuro, 68, 100);
      end.rs.duroA = clamp(end.rs.duroA + dDuro, 68, 100);
      end.preload = clamp(0.02 + t * 0.22, 0, 0.35);
    }
  }
  if (rebound != null) {
    const r = clamp(rebound, 0, 1);
    for (const end of [s.front, s.rear]) {
      end.bs.rebound = 0.25 + 0.7 * r;
      end.rs.rebound = 0.25 + 0.7 * r;
    }
  }
  if (slick != null) {
    const k = clamp(slick, 0, 1);
    // Map 0 (grippy race brick) .. 1 (icy freeride puck) cleanly onto physical durometer, lip & patch!
    s.wheels.duroA = 73 + k * 15; // 73a .. 88a
    s.wheels.contactPatch = 0.068 - k * 0.032; // 68mm .. 36mm
    s.wheels.lipProfile = k < 0.25 ? 'square' : k < 0.5 ? 'thin_square' : k < 0.75 ? 'beveled' : 'round';
    s.wheels.urethane = null; // derive cleanly from physical wheel properties
  }
  return s;
}

// @sec: explicit [ASSUMED] vs [MEASURED] parameter registry for transparent real-world calibration
export const ASSUMED_PARAMS = Object.freeze({
  venomHpfReboundFront: { value: 0.52, status: 'ASSUMED', note: 'Venom HPF lower-rebound urethane formula (vs SHR ~0.78); exact lab rebound unmeasured' },
  venomHpfReboundRear:  { value: 0.48, status: 'ASSUMED', note: 'Venom HPF 93a/97a dead-rebound damping for high-speed rear stability' },
  ryanWashersPreload:   { value: 'small_flat F / small_flat+large_cup R, preload 0.08/0.10', status: 'ASSUMED', note: 'Standard downhill washer stack; exact kingpin turns unmeasured' },
  ryanGlovePuckMu:      { value: 0.18, status: 'ASSUMED', note: 'Oil-infused / plain UHMW-PE slide puck on dry asphalt (~0.14-0.22)' },
  tireRelaxLenM:        { value: 0.055, status: 'ASSUMED', note: '1st-order urethane carcass relaxation length (~4-8 cm)' },
  tireThermalSoftMax:   { value: 0.17, status: 'ASSUMED', note: 'Max kinetic softening when wheel warms +40 C mid-run' },
  tireHysteresisDrop:   { value: 0.14, status: 'ASSUMED', note: 'Breakaway-to-hookup stick-slip boundary-layer hysteresis' },
  deckVerticalStiffNm:  { value: 18000, status: 'ASSUMED', note: '4-wheel combined tire+deck vertical compliance for uneven-pavement load warp' },
});

// @sec: named real-world & game hardware presets
/** Where the kingpin meets the baseplate, from the closest bolts: 3 mm fits trucks measured whole (-3 to 7, tools/gear-lab/TRUCK.md). It was 26, a guess that put the axles 1.8 in too far apart. */
const AT = 3 * MM;
export const PRESETS = {
  /** A downhill race setup, the one the recorded runs were ridden on:
      [MEASURED] Rider: 90.7 kg, Shangang Project 254 Bro Model (~20" / 500 mm inner WB),
                 Rogue ZM-1 55/20 (100mm F / 110mm R, Riot DB h018/h019/b017/b018),
                 Venom HPF bushings: Front 78a Barrel BS / 78a Cone RS; Rear 97a Barrel BS / 93a Barrel RS,
                 La Paulade PolYmers Freeride 76mm 76a (SP1 formula), 65mm patch, 860 g a set, centerset, thin flexible lips.
      [ASSUMED]  Venom HPF rebound (~0.52 F / 0.48 R), washer shapes, preload (0.08 / 0.10), oil-infused UHMW puck (mu=0.18). */
  ryan_zm1: {
    id: 'ryan_zm1',
    name: 'Shangang 254 / ZM-1 55-20 / La Paulade 76mm',
    riderMass: 90.7, // [MEASURED]
    deck: {
      length: 0.783, widthFront: 0.214, widthMid: 0.220, widthRear: 0.200,
      wheelbaseInner: 19.69 * IN, // 500 mm (Project 254's ~20" inner mounting hole option)
      mountBias: 0.0, dropHeight: 0.005, mass: 1.55, torsionStiff: 1850, concaveDepth: 0.012, kickTail: 0.0,
    },
    front: {
      type: 'RKP', angleDeg: 55, wedgeDeg: 0, hangerWidth: 100 * MM, rake: 12.0 * MM,
      kpToPivot: 0.913 * IN, axleOffset: 0.577 * IN, kpToBp: 0.986 * IN, bpToPa: 0.740 * IN,
      innerBoltToKp: AT, riser: 0, support: 'dual_spherical', seat: 'flat', bushingHeight: 'tall',
      distBetweenBushings: 0.404 * IN, mass: 0.39, maxLeanDeg: 22,
      bs: { duroA: 78, shape: 'barrel', washer: 'small_flat', rebound: 0.52 },
      rs: { duroA: 78, shape: 'cone',   washer: 'small_flat', rebound: 0.52 },
      preload: 0.08,
    },
    rear: {
      type: 'RKP', angleDeg: 20, wedgeDeg: 0, hangerWidth: 110 * MM, rake: 0.471 * MM,
      kpToPivot: 0.913 * IN, axleOffset: -0.075 * IN, kpToBp: 0.992 * IN, bpToPa: 0.783 * IN,
      innerBoltToKp: AT, riser: 8.5 * MM, support: 'dual_spherical', seat: 'flat', bushingHeight: 'tall',
      distBetweenBushings: 0.406 * IN, mass: 0.40, maxLeanDeg: 22,
      bs: { duroA: 97, shape: 'barrel', washer: 'small_flat', rebound: 0.48 },
      rs: { duroA: 93, shape: 'barrel', washer: 'large_cup',  rebound: 0.48 },
      preload: 0.10,
    },
    wheels: {
      name: 'La Paulade PolYmers Freeride 76mm 76a',
      diameter: 76 * MM, contactPatch: 65 * MM, duroA: 76, coreOffsetPct: 0,
      lipProfile: 'thin_square', rebound: 0.90, massEach: 0.215, urethane: null,
    },
    bearings: { crrBase: 0.0011, spacerAlignment: 1.0 },
  },

  /** A World Cup race setup:
      Madrid 34"x9" 21.75" WB (4/1), AP1 110mm 55 deg F (Venom HPF 78a Barrel/Cone, Small Flat),
      AP1 110mm 20 deg R (Venom HPF 97a/93a Barrel/Barrel, Small Flat / Large Cup), Seismic Delta 78.5mm 73.5a 68.5mm. */
  adrien_ap1: {
    id: 'adrien_ap1',
    name: 'Madrid 34x9 / AP1 110mm / Seismic Delta 78.5mm',
    deck: {
      length: 34 * IN, widthFront: 9 * IN, widthMid: 9 * IN, widthRear: 8.5 * IN,
      wheelbaseInner: 21.75 * IN, mountBias: 0.015, dropHeight: 0.004, mass: 1.75, torsionStiff: 1700, concaveDepth: 0.014, kickTail: 0.0,
    },
    front: {
      type: 'RKP', angleDeg: 55, wedgeDeg: 0, hangerWidth: 110 * MM, rake: 6.0 * MM,
      kpToPivot: 1.15 * IN, axleOffset: 0.55 * IN, kpToBp: 1.18 * IN, bpToPa: 0.76 * IN,
      innerBoltToKp: AT, riser: 0, support: 'dual_spherical', seat: 'flat', bushingHeight: 'tall',
      distBetweenBushings: 0.39 * IN, mass: 0.41, maxLeanDeg: 22,
      bs: { duroA: 78, shape: 'barrel', washer: 'small_flat', rebound: 0.76 },
      rs: { duroA: 78, shape: 'cone', washer: 'small_flat', rebound: 0.76 },
      preload: 0.06,
    },
    rear: {
      type: 'RKP', angleDeg: 20, wedgeDeg: 0, hangerWidth: 110 * MM, rake: 0.5 * MM,
      kpToPivot: 1.15 * IN, axleOffset: -0.06 * IN, kpToBp: 1.18 * IN, bpToPa: 0.78 * IN,
      innerBoltToKp: AT, riser: 6.0 * MM, support: 'dual_spherical', seat: 'flat', bushingHeight: 'tall',
      distBetweenBushings: 0.39 * IN, mass: 0.41, maxLeanDeg: 22,
      bs: { duroA: 97, shape: 'barrel', washer: 'small_flat', rebound: 0.72 },
      rs: { duroA: 93, shape: 'barrel', washer: 'large_cup', rebound: 0.72 },
      preload: 0.10,
    },
    wheels: {
      name: 'Seismic Delta 78.5mm 73.5a',
      diameter: 78.5 * MM, contactPatch: 68.5 * MM, duroA: 73.5, coreOffsetPct: 35,
      lipProfile: 'square', rebound: 0.84, massEach: 0.25, urethane: null,
    },
    bearings: { crrBase: 0.0010, spacerAlignment: 1.0 },
  },

  /** Freeride single-kick (maps to game's 'kick' board preset: 44/44 Caliber II 168mm (Riot h002, b002), 24" inner WB, 72mm freeride wheels). */
  freeride: {
    id: 'freeride',
    name: 'Single-Kick Freeride 44/44',
    deck: {
      length: 36 * IN, widthFront: 0.24, widthMid: 0.245, widthRear: 0.23,
      wheelbaseInner: 24 * IN, mountBias: 0, dropHeight: 0, mass: 2.0, torsionStiff: 780, concaveDepth: 0.013, kickTail: 0.14,
    },
    front: {
      type: 'RKP', angleDeg: 44, wedgeDeg: 0, hangerWidth: 168 * MM, rake: 0,
      kpToPivot: 1.52 * IN, axleOffset: 0.712 * IN, kpToBp: 1.562 * IN, bpToPa: 0.725 * IN,
      innerBoltToKp: AT, riser: 0, support: 'standard', seat: 'chamfer', bushingHeight: 'standard',
      distBetweenBushings: 0.195 * IN, mass: 0.46, maxLeanDeg: 22,
      bs: { duroA: 87, shape: 'barrel', washer: 'large_flat', rebound: 0.65 },
      rs: { duroA: 85, shape: 'barrel', washer: 'small_flat', rebound: 0.65 },
      preload: 0.08,
    },
    rear: {
      type: 'RKP', angleDeg: 44, wedgeDeg: 0, hangerWidth: 168 * MM, rake: 0,
      kpToPivot: 1.52 * IN, axleOffset: 0.712 * IN, kpToBp: 1.562 * IN, bpToPa: 0.725 * IN,
      innerBoltToKp: AT, riser: 0, support: 'standard', seat: 'chamfer', bushingHeight: 'standard',
      distBetweenBushings: 0.195 * IN, mass: 0.46, maxLeanDeg: 22,
      bs: { duroA: 89, shape: 'barrel', washer: 'large_flat', rebound: 0.65 },
      rs: { duroA: 87, shape: 'barrel', washer: 'small_flat', rebound: 0.65 },
      preload: 0.08,
    },
    wheels: {
      name: 'Freeride 72mm 78a',
      diameter: 72 * MM, contactPatch: 44 * MM, duroA: 78, coreOffsetPct: 25,
      lipProfile: 'round', rebound: 0.70, massEach: 0.17, urethane: null,
    },
    bearings: { crrBase: 0.0014, spacerAlignment: 1.0 },
  },

  /** Cruiser / plain longboard (maps to game's 'plain' board preset: 50/50 Paris V3 165mm, 25.25" inner WB, 70mm). */
  cruiser: {
    id: 'cruiser',
    name: 'Longboard Cruiser 50/50',
    deck: {
      length: 39 * IN, widthFront: 0.235, widthMid: 0.24, widthRear: 0.235,
      wheelbaseInner: 25.25 * IN, mountBias: 0, dropHeight: 0, mass: 2.1, torsionStiff: 520, concaveDepth: 0.009, kickTail: 0.12,
    },
    front: {
      type: 'RKP', angleDeg: 50, wedgeDeg: 0, hangerWidth: 165 * MM, rake: 3.4 * MM,
      kpToPivot: 1.557 * IN, axleOffset: 0.719 * IN, kpToBp: 1.60 * IN, bpToPa: 0.755 * IN,
      innerBoltToKp: AT, riser: 0, support: 'standard', seat: 'chamfer', bushingHeight: 'standard',
      distBetweenBushings: 0.15 * IN, mass: 0.45, maxLeanDeg: 23,
      bs: { duroA: 85, shape: 'barrel', washer: 'large_flat', rebound: 0.65 },
      rs: { duroA: 82, shape: 'cone', washer: 'small_flat', rebound: 0.65 },
      preload: 0.06,
    },
    rear: {
      type: 'RKP', angleDeg: 50, wedgeDeg: 0, hangerWidth: 165 * MM, rake: 3.4 * MM,
      kpToPivot: 1.557 * IN, axleOffset: 0.719 * IN, kpToBp: 1.60 * IN, bpToPa: 0.755 * IN,
      innerBoltToKp: AT, riser: 0, support: 'standard', seat: 'chamfer', bushingHeight: 'standard',
      distBetweenBushings: 0.15 * IN, mass: 0.45, maxLeanDeg: 23,
      bs: { duroA: 85, shape: 'barrel', washer: 'large_flat', rebound: 0.65 },
      rs: { duroA: 82, shape: 'cone', washer: 'small_flat', rebound: 0.65 },
      preload: 0.06,
    },
    wheels: {
      name: 'Cruiser 70mm 78a',
      diameter: 70 * MM, contactPatch: 48 * MM, duroA: 78, coreOffsetPct: 30,
      lipProfile: 'beveled', rebound: 0.68, massEach: 0.16, urethane: null,
    },
    bearings: { crrBase: 0.0015, spacerAlignment: 1.0 },
  },
};
