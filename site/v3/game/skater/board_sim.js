/* Unified 4-wheel, dual-truck, progressive-bushing skateboard rigid-body physics (240 Hz deterministic substeps).
   No DOM, no three.js, deterministic (only + - * / sqrt and core/dmath.js).

   High-fidelity physical features:
     - 4-wheel 3D ground contact (FL, FR, RL, RR sampled at exact world contact positions -> real 3D plane + uneven-pavement load warp)
     - Dynamic urethane tire model per wheel:
         * 1st-order carcass relaxation length (L_relax ~ 0.055 m) — eliminates unphysical instant force spikes
         * Per-wheel thin hot skin over a slow core, starting at the day's air temperature; a workshop board's wheels warm in three layers (warm_wheels.js)
         * Load spread over three strips of each wheel (inner edge, middle, outer edge), which only push, never pull
         * On a workshop board each wheel wears by itself: smaller, sharper, coned, flat spotted, down to the core (wheel_wear.js)
         * Breakaway-to-hookup stick-slip hysteresis memory (sheared urethane boundary layer)
         * Load sensitivity (N / N_ref)^(-loadExp) + speed-dependent viscoelastic softening
     - Independent front & rear foot roll torques (exact linear superposition into phiF/phiR across split-duro bushings + torsional deck!)
     - Exact Newton's 3rd-law lateral leg push-out kinematics (yOutVel shifts wheel slip angle directly without fake external forces!)
     - 3D vector relative wind aerodynamics (v_rel = v_board - v_wind) with real historical air density rhoAir! */
import { PI, sin, cos, atan, atan2, exp, clamp, wrap } from '../core/dmath.js';
import { wallOn } from './groove.js';
import { persistence } from '../sim/body.js';
import { gritUnder } from './grit.js';
import { useWheel, skinGrip, freshUsed, WORN_AT } from './warm_wheels.js';
import { HOLDS, THANE, holdsTo, slidShare, wearWheel, loadOn, lowered, flatsOf, deepOf, placeOf, EACH, FLATS, IN, OUT, TURN, STOPPED, COARSE, STRIP, MORE } from './wheel_wear.js';
import { thumps, missing } from './wheel_round.js';
import { mountBoard, wornWheel, bushingTorque, bushingSlope, bushingDamp, truckSteer, PRESETS } from './hardware.js';

// @sec: constants & deterministic scalar state
export const G = 9.81;
export const RHO_AIR = 1.225;
const SUB = 4;
const H = 1 / 60 / SUB; // 240 Hz deterministic integration substep
export const LOAD = [0.16, 0.84]; // share of the weight the front wheels carry, least and most
const RAD_TO_DEG = 180 / PI;
const GRIP_AIR_C = 20;       // air temperature the grip numbers stand for (deg C) [ASSUMED]
const SKIN_J = 1240;         // heat to warm 1 m^2 of the 0.6 mm of urethane that a slide reaches by 1 deg C (J)
const SKIN_SHARE = 0.20;     // share of the sliding heat that stays in the wheel; the road takes the rest [ASSUMED]
const SKIN_TO_CORE = 0.35;   // 1/s, heat soaking in from the skin; the core holds about ten times as much
const TIP = 0.12; // rad, the most that bumps can tip an axle
const K_VERT_WARP = 18000; // N/m combined 4-wheel urethane+deck diagonal vertical warp stiffness [ASSUMED]

const fresh = () => ({
  // World position & velocity (metres, m/s; x=east, z=-north, y=up)
  x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0, h: 0,
  // Board yaw (rad, + right from +x), yaw rate (rad/s), riding switch flag
  psi: 0, r: 0, fakie: false,
  // Independent front & rear deck roll angles & rates (rad, + leaning right of board nose)
  phiF: 0, phiFV: 0, phiR: 0, phiRV: 0,
  // Instantaneous IMU-style observables (in board/travel frames, matching r4wrun telemetry!)
  slide: 0,          // slip angle wrap(psi - h - fakie*PI), rad (+ nose right)
  tilt: 0,           // mean deck roll angle (rad, + right of board nose)
  deltaF: 0, deltaR: 0, // front & rear axle steer angles (rad)
  latA: 0, lonA: 0,  // board-path lateral & longitudinal acceleration (m/s^2, + right / + forward)
  bears: 1,          // effective normal load multiplier from road grade, bank & vertical curvature
  bank: 0,           // road cross-slope right of travel (rad)
  grade: 0,          // road grade along travel (+ uphill)
  // Per-wheel diagnostics & dynamic states [FL, FR, RL, RR] (all scalar for bit-exact save/load!)
  nFL: 225, nFR: 225, nRL: 225, nRR: 225,
  uFL: 0, uFR: 0, uRL: 0, uRR: 0,       // traction utilization (|alphaEff| / alphaPeak, >1 = sliding)
  aFL: 0, aFR: 0, aRL: 0, aRR: 0,       // geometric wheel slip angles (rad)
  eFL: 0, eFR: 0, eRL: 0, eRR: 0,       // 1st-order relaxed effective slip angles (rad)
  tFL: 0, tFR: 0, tRL: 0, tRR: 0,       // wheel skin temperature rise above ambient (deg C)
  mFL: 0, mFR: 0, mRL: 0, mRR: 0,       // breakaway/hookup stick-slip hysteresis memory (0..1)
  fxBoard: 0, fyBoard: 0, tauYaw: 0,    // net road+glove forces in board frame (N, Nm)
  fyFront: 0, fyRear: 0,                // per-truck lateral tire forces from last substep (N)
  gloveFx: 0, gloveFy: 0,               // glove puck drag force in board frame (N)
  round: 0,                             // rad, how far round a slide in his hands is, set by ride2.js from slide_sense.js
  turned: 0,                            // cumulative signed half-turns since last straight tracking
  cFL: 0, cFR: 0, cRL: 0, cRR: 0,       // urethane under each wheel's skin, rise above ambient (deg C)
});

/** Deterministic smooth hyperbolic tangent using dmath exp(). */
function dtanh(x) {
  if (x > 6) return 1;
  if (x < -6) return -1;
  const e2 = exp(2 * x);
  return (e2 - 1) / (e2 + 1);
}

/** Deterministic power a^p for a > 0 via exp(p * ln(a)) using rational Newton-ln (no native Math.log/pow). */
function dln(x) {
  let y = x, k = 0;
  while (y > 1.5) { y *= 0.5; k++; }
  while (y < 0.75) { y *= 2.0; k--; }
  const t = (y - 1) / (y + 1), t2 = t * t;
  return k * 0.6931471805599453 + 2 * t * (1 + t2 * (1 / 3 + t2 * (0.2 + t2 * (1 / 7 + t2 / 9))));
}
function dpow(a, p) {
  if (a <= 1e-9) return 0;
  return exp(clamp(p * dln(a), -20, 20));
}

/** Share a truck's load `N` (N) and roll moment `M` (Nm, + presses the right wheel) over the three strips of both wheels.
    Pressure runs in a straight line across the truck and is never negative, so a wheel lifts only when the moment asks for it.
    Fills `out`: [left N, right N, left load factor, right load factor, left centre shift, right centre shift]. */
export function spreadLoad(wheel, track, N, M, refLoad, out, right = wheel) {
  const sh = wheel.spread, step = wheel.patch / 3, half = track * 0.5, shR = right.spread, stepR = right.patch / 3; // the right wheel may be worn otherwise
  const yAt = (i) => (i < 3 ? -half + (1 - i) * step : half + (i - 4) * stepR); // strips 0..2 left wheel, inner edge first; 3..5 right
  const m = clamp(M, -N * half * 0.98, N * half * 0.98);
  let on = 63, a = 0, b = 0;
  for (let pass = 0; pass < 4; pass++) {
    let s0 = 0, s1 = 0, s2 = 0;
    for (let i = 0; i < 6; i++) if (on & (1 << i)) { const w = i < 3 ? sh[i] : shR[i - 3], y = yAt(i); s0 += w; s1 += w * y; s2 += w * y * y; }
    const det = s0 * s2 - s1 * s1;
    if (det < 1e-9) break;
    a = (N * s2 - m * s1) / det; b = (m * s0 - N * s1) / det;
    let next = on;
    for (let i = 0; i < 6; i++) if ((on & (1 << i)) && a + b * yAt(i) < 0) next &= ~(1 << i);
    if (next === on) break;
    on = next;
  }
  for (let side = 0; side < 2; side++) {
    const sh1 = side ? shR : sh, loadExp = (side ? right : wheel).loadExp; let n = 0, grip = 0, arm = 0;
    for (let k = 0; k < 3; k++) {
      const i = side * 3 + k;
      const p = on & (1 << i) ? Math.max(0, sh1[k] * (a + b * yAt(i))) : 0;
      n += p;
      grip += p * dpow(clamp(p / (sh1[k] * Math.max(20, refLoad)), 0.12, 4.0), -loadExp);
      arm += p * (yAt(i) - (side ? half : -half));
    }
    out[side] = Math.max(1, n);
    out[2 + side] = n > 1 ? grip / n : 1;
    out[4 + side] = n > 1 ? arm / n : 0;
  }
  return out;
}

/** Dynamic urethane lateral friction coefficient mu(alphaEff, speed, normalN, refLoad, tempRiseC, slipMem) for one wheel.
    `tempRiseC` is counted from GRIP_AIR_C; `spreadMult` is the load factor from spreadLoad, 0 to take the wheel as one piece. `fade`: what warmth costs an own board's wheel (warm_wheels.js).
    Includes load sensitivity, viscoelastic speed softening, mid-run thermal softening, and breakaway/hookup hysteresis. */
export function urethaneMu(wheel, alpha, speed, normalN, refLoad, tempRiseC = 0, slipMem = 0, spreadMult = 0, fade = null) {
  const aAbs = Math.abs(alpha);
  if (aAbs < 1e-6 || normalN <= 0.5) return 0;

  // Tire load sensitivity: overloaded outer wheel loses friction coefficient slightly
  const loadRatio = clamp(normalN / Math.max(20, refLoad), 0.12, 4.0);
  const loadMult = spreadMult || dpow(loadRatio, -wheel.loadExp);

  // Mid-run urethane thermal softening (warm wheels slide noticeably smoother/easier than cold corner-1 wheels!)
  const tempFrac = clamp(tempRiseC / 40.0, -0.75, 2.5);
  const thermPeak = fade ? 1 - fade.limit * 40 * tempFrac : 1 - (wheel.thermalSoft ?? 0.16) * 0.45 * tempFrac;
  const thermSlide = fade ? 1 - fade.slide * 40 * tempFrac : 1 - (wheel.thermalSoft ?? 0.16) * tempFrac;

  // Breakaway-to-hookup stick-slip hysteresis: active sheared boundary layer lowers static re-grip peak until slip subsides
  const hystMult = 1 - (wheel.hystDrop ?? 0.14) * clamp(slipMem, 0, 1);

  const vLow = Math.min(1, 0.45 + 0.55 * speed / 2.2);
  const held = fade && THANE.holds, far = held ? 1 - HOLDS.across * Math.max(0, aAbs - 0.785) : 1;
  const muSlide = wheel.muSlideBase * far * loadMult * thermSlide * vLow / (1 + speed / wheel.speedHalfV);
  const muPeak = Math.max(muSlide * 1.05, wheel.muPeak * loadMult * thermPeak * hystMult);

  const rise = dtanh((wheel.cornerStiff * aAbs) / Math.max(0.1, wheel.muPeak));
  let env = muPeak;
  if (aAbs > wheel.alphaPeakRad) {
    let decay;
    if (held) { // as the gear bench solves it: half of what it loses is gone at `half`, later the slower it slides and the more it carries (wheel_wear.js)
      const x = (aAbs / wheel.alphaPeakRad - 1) / (holdsTo(normalN, speed) - 1); decay = exp(-0.6931 * x * x * x);
    } else decay = exp(-dpow((aAbs - wheel.alphaPeakRad) / Math.max(0.06, wheel.alphaPeakRad * 1.45), wheel.falloffExp));
    env = muSlide + (muPeak - muSlide) * decay;
  }
  const mag = env * rise;
  return alpha < 0 ? -mag : mag;
}

/** Default rider wrench when testing board_sim standalone. */
export const ZERO_WRENCH = Object.freeze({
  riderMass: 90.7,         // kg
  comHeight: 0.82,         // m above deck
  footRollTorque: 0,       // Nm total roll torque (fallback when footRollTorqueF/R omitted)
  footRollTorqueF: null,   // Nm independent front-foot rail torque (+ right of nose)
  footRollTorqueR: null,   // Nm independent rear-foot rail torque (+ right of nose)
  kick: 0,                 // 0 to 1, how hard he kicks for a slide: his ankles go loose for it
  footRollDamp: 14,        // Nm/(rad/s) passive ankle/leg roll damping coupled to deck
  frontRollShare: 0.55,    // fallback split when footRollTorqueF/R are null
  footYawTorque: 0,        // Nm reaction torque from rider legs (back-foot kick + waist angular momentum) into board yaw
  yOutVel: 0,              // m/s lateral velocity of board pushed out relative to rider COM (+ right of board nose)
  xCop: 0.04,              // m fore-aft rider weight center along board (+ toward nose)
  yCop: 0.0,               // m lateral COP offset on deck (+ right of nose)
  legForceN: 90.7 * G,     // N total vertical downward load from rider legs onto deck
  gloveLoadN: 0,           // N normal force carried by slide glove puck on asphalt
  gloveX: 0,               // m longitudinal puck contact in board frame
  gloveY: 0,               // m lateral puck contact in board frame (+ right)
  gloveMu: 0.18,           // UHMW slide puck friction coefficient on asphalt
  cda: 0.42,               // m^2 rider+board aerodynamic drag area (Cd * A)
  rhoAir: RHO_AIR,         // kg/m^3 air density (from real elevation/temp/pressure)
  windX: 0,                // m/s ambient wind vector east (+x)
  windZ: 0,                // m/s ambient wind vector south (+z)
  wet: 0,                  // 0..1 road wetness
  grip: 1,                 // times the road's usual grip (a surface that holds less, or practice on one that holds more or less than he expects)
  drag: 0,                 // added to the wheels' rolling resistance by a rough surface (world/pave.js)
  fine: 0,                 // how much of the short bumps there is that each wheel meets by itself (grit.js)
  uneven: false,           // the surface is rough all over: each axle is tipped by what lies under its own two wheels, and so steers a little by itself
  offRoad: false,          // extra rolling drag off paved asphalt
  airC: 20,                // deg C, air temperature; wheels start the run at it
  pushAx: 0,               // m/s^2 external push/footbrake accel along travel
  grooves: null,           // the rail grooves near the board (world/rails.js near): a small wheel is held in one
});

/** createBoardSim(course, spec): high-fidelity 4-wheel board physics engine. */
/* m/s where the ankles begin to firm up and where they are done, and how much (Nm s/rad per metre of lever arm, for 200 lb; more with his weight) [ASSUMED: the least that ends the swinging after slides at 20 m/s].
   `own`: on a workshop board that rolls about half of that, all there from `ownFull` m/s on: without that a second, slower swing starts at 25 mph on steep trucks. From `slides` rad of slide on it is at least as firm as on the others (firmer below 18 m/s), or hard slides end far off balance more often. With the square of his weight, so that a heavy rider's board does not swing at everyday speeds [ASSUMED]. The start boards stay calm after slides at 19 m/s; a double kick with trucks 8 degrees steeper swings by itself from about 44 mph, as it comes from 56. That is how gear counts at speed.
   A short board turns more for the same lean, so it swings sooner: below `long` m from axle to axle his ankles firm up by `short` times the share that is missing [ASSUMED: enough that slides are at least as calm as they were with the axles 1.8 in further apart; the shortest boards come out calmer than that, and still wobble sooner than long ones; checked from 15 in] */
export const CALM = { from: 6, full: 18, ankles: 1000, own: 600, ownFull: 11, slides: 0.2, long: 0.765, short: 1.5 };

export function createBoardSim(course, spec0 = PRESETS.ryan_zm1) {
  let hw = mountBoard(spec0);
  const s = fresh(), KEYS = Object.keys(s);
  const persist = persistence(s, KEYS), wall = [0, 0], used = freshUsed(); let held = 0;
  /* the wheels as they are worn, one by one: made anew when one has lost another 0.05 mm, so that what they are follows from what is saved and from nothing else */
  const own4 = [null, null, null, null], shed = [0, 0, 0, 0], low = [0, 0, 0, 0], CUT = 5e-5, N12 = MORE - STRIP, flats = [[], [], [], []], bounce = [0, 1, 2, 3].map(() => ({ load: 0, off: 0, drag: 0, holds: 1, jumps: 0, follow: 1 })), hops = [null, null, null, null], ROLLED = [null, null, null, null], cutTo = new Float64Array(4 * EACH), shares = [0, 1, 2, 3].map(() => new Float64Array(N12)), told = [false, false, false, false];
  function wheels() {
    if (!hw.wheel.left) { for (let i = 0; i < 4; i++) own4[i] = hw.wheel; return own4; }
    for (let i = 0; i < 4; i++) {
      const o = WORN_AT + i * EACH, to = i * EACH; let same = own4[i] !== null, any = false;
      for (let k = 0; k < MORE; k++) { if (k > OUT && k < STRIP) continue; const v = Math.round(used[o + k] / CUT) * CUT; if (v !== cutTo[to + k]) { cutTo[to + k] = v; same = false; } if (v > 0) any = true; }
      if (!same) own4[i] = any ? wornWheel(hw.spec, cutTo[to + IN], cutTo[to + OUT], cutTo, to + STRIP) : hw.wheel;
    }
    return own4;
  }
  /** The wheels the board came with: worn as far as its owner has ridden them, and cold. */
  function putOn() { used.fill(0); own4.fill(null); shed.fill(0); low.fill(0); const w = hw.spec.wheels.worn; if (w) for (let i = 0; i < 4; i++) { const o = WORN_AT + i * EACH; used[o + IN] = w[i][0]; used[o + OUT] = w[i][1]; used[o + deepOf(0)] = w[i][2]; for (let k = 1; k < FLATS; k++) { used[o + deepOf(k)] = w[i][15 + 2 * k] ?? 0; used[o + placeOf(k)] = w[i][16 + 2 * k] ?? 0; } used[4 + i] = w[i][3]; used[o + COARSE] = w[i][4] ?? 0; for (let k = 0; k < N12; k++) used[o + STRIP + k] = w[i][5 + k] ?? 0; } }

  function setHardware(newSpec) {
    hw = mountBoard(newSpec); putOn(); hw.holds = holds;
    return hw;
  }
  /** The most the four hold on average, which he feels and leans by (biomech.js). */
  const holds = () => { const w = wheels(); return 0.25 * (w[0].muPeak + w[1].muPeak + w[2].muPeak + w[3].muPeak); };
  putOn(); hw.holds = holds;

  function place(x, z, h, speed = 0) {
    Object.assign(s, fresh()); for (let i = 0; i < 4; i++) { used[i] = 0; used[WORN_AT + i * EACH + STOPPED] = 0; } used[8] = 0; // cold again, as worn as they were
    s.x = x; s.z = z; s.h = wrap(h); s.psi = wrap(h);
    s.vx = cos(s.h) * speed; s.vz = sin(s.h) * speed; s.speed = speed;
    s.y = course.y(x, z);
    const nom = ((hw.riderMassRef + hw.mass) * G) * 0.25;
    s.nFL = s.nFR = s.nRL = s.nRR = nom;
  }

  /** Step one 60 Hz tick (4 x 240 Hz substeps) given rider mechanical wrench `wrench`. */
  function step(wrench = ZERO_WRENCH) {
    const rMass = wrench.riderMass ?? hw.riderMassRef ?? 75;
    const totalMass = rMass + hw.mass;
    const legForceN = Math.max(0, wrench.legForceN ?? (rMass * G));
    // Lower-body yaw inertia coupled through grip tape scales physically with leg normal load
    // (heavy planted stance stabilizes high speed; aggressive unweighting frees the board for slide kicks!)
    const loadFrac = clamp(legForceN / Math.max(100, rMass * G), 0.18, 1.35);
    const Iz = hw.Iz + rMass * 0.013 * loadFrac;

    const footRollT = wrench.footRollTorque ?? 0;
    const fShare = clamp(wrench.frontRollShare ?? 0.55, 0.15, 0.85);
    // Exact linear superposition: accept independent front & rear foot rail torques when provided!
    const tauFootF = wrench.footRollTorqueF != null ? wrench.footRollTorqueF : footRollT * fShare;
    const tauFootR = wrench.footRollTorqueR != null ? wrench.footRollTorqueR : footRollT * (1 - fShare);
    // On trucks that stand the deck up over a long arm he holds his ankles firmer the faster he goes, or the board starts to swing by itself after a slide (speed wobble) and he never gets it calm.
    const heavy = (wrench.riderMass ?? 90.7) / 90.7, calm = (hw.ride ? Math.max(CALM.own * heavy, CALM.ankles * Math.min(1, Math.abs(s.slide) / CALM.slides)) : CALM.ankles) * (1 + CALM.short * Math.max(0, CALM.long / hw.wheelbaseAxle - 1)) * 0.5 * (hw.front.leverArm + hw.rear.leverArm) * heavy * clamp((Math.sqrt(s.vx * s.vx + s.vz * s.vz) - CALM.from) / ((hw.ride ? CALM.ownFull : CALM.full) - CALM.from), 0, 1);
    const footRollDamp = Math.max(0, wrench.footRollDamp ?? 14) + calm * (1 - (wrench.kick ?? 0));
    const footYawT = wrench.footYawTorque ?? 0;
    const yOutVel = clamp(wrench.yOutVel ?? 0, -3.5, 3.5);
    const xCop = clamp(wrench.xCop ?? 0.04, -hw.lr * 0.92, hw.lf * 0.95);
    const gloveN = Math.max(0, wrench.gloveLoadN ?? 0);
    const gloveMu = wrench.gloveMu ?? 0.18;
    const cda = clamp(wrench.cda ?? 0.42, 0.13, 1.55);
    const rhoAir = clamp(wrench.rhoAir ?? RHO_AIR, 0.90, 1.40);
    const windX = wrench.windX ?? 0;
    const windZ = wrench.windZ ?? 0;
    const wetMult = (1 - 0.35 * clamp(wrench.wet ?? 0, 0, 1)) * (wrench.grip ?? 1);
    const offRoad = !!wrench.offRoad, uneven = !!wrench.uneven, fine = wrench.fine ?? 0;
    const pushAx = wrench.pushAx ?? 0, grooves = wrench.grooves; held = 0;

    const lf = hw.lf, lr = hw.lr, wb = hw.wheelbaseAxle;
    const hf = hw.front.trackWidth * 0.5, hr = hw.rear.trackWidth * 0.5;
    const highF = hw.front.deckHeightAtTruck, highR = hw.rear.deckHeightAtTruck;
    const IrollHalf = hw.Iroll * 0.5 + 0.035;
    const kTors = hw.deck.torsionStiff;
    const cTors = Math.sqrt(kTors * IrollHalf) * 1.1;
    // The arm over which the turn stands the deck up and his weight tips it over, worked out from the whole truck (leverArm in hardware.js), on every board
    const own = hw.ride ? hw.ride.tick(legForceN, xCop, s.bears) : null, tF = own ? own.front : hw.front, tR = own ? own.rear : hw.rear; // a workshop board's deck and the weights under it (deck_ride.js)
    const casterArmF = hw.front.leverArm + (own ? own.armF : 0);
    const casterArmR = hw.rear.leverArm + (own ? own.armR : 0);
    const airC = clamp(wrench.airC ?? GRIP_AIR_C, -20, 50);
    const warms = !!hw.wheel.layers, W = wheels(); // a workshop board's wheels (warm_wheels.js, wheel_wear.js)
    if (warms) used[8] = (used[8] + s.speed * cos(s.slide) / 60 / hw.wheel.radius) % (2 * PI);
    const patchLen = 0.022, around = PI * hw.wheel.diameter; // m, contact length and tread length
    let lame = false; if (warms) for (let i = 0; i < 4; i++) { const o = WORN_AT + i * EACH; shed[i] = 0; told[i] = false; flats[i] = flatsOf(used, o); if (ROLLED[i] !== W[i]) { ROLLED[i] = W[i]; hops[i] = thumps(W[i], hw.refWheelLoad); } hops[i](used[o + STOPPED] ? [] : flats[i], Math.abs(s.speed * cos(s.slide)), bounce[i]); if (flats[i].length || used[o + IN] + used[o + OUT] > 0 || W[i] !== hw.wheel) lame = true; }
    const lessF = lame ? hw.wheel.radius - 0.5 * (W[0].radius + W[1].radius) : 0, lessR = lame ? hw.wheel.radius - 0.5 * (W[2].radius + W[3].radius) : 0; // small wheels stand lower

    let lastLatA = 0, lastLonA = 0;
    const eSlip = [s.eFL, s.eFR, s.eRL, s.eRR];
    const tWheel = [s.tFL, s.tFR, s.tRL, s.tRR];
    const mHyst = [s.mFL, s.mFR, s.mRL, s.mRR];
    const tCore = [s.cFL, s.cFR, s.cRL, s.cRR];
    const front = [0, 0, 1, 1, 0, 0], rear = [0, 0, 1, 1, 0, 0];

    for (let sub = 0; sub < SUB; sub++) {
      // 1. Board axes: +x along nose (c, n), +y right of nose (-n, c)
      const c = cos(s.psi), n = sin(s.psi);
      if (lame) for (let i = 0, roll = s.speed * cos(s.slide) * (s.fakie ? -1 : 1) * H; i < 4; i++) { const o = WORN_AT + i * EACH, r = W[i].radius; low[i] = lowered(flats[i], r, used[o + TURN], used[o + STOPPED] ? 0 : roll / r) * bounce[i].follow; }

      // 2. True 4-wheel 3D ground contact sampling (FL, FR, RL, RR world contact patches!)
      let gx = 0, gz = 0, lift = 0, yMean = s.y, warpN = 0, axF = 0, axR = 0; // ax: rad, how far bumps roll an axle to the right against the road's own bank
      if (course.at) {
        const qC = course.at(s.x, s.z, s.vx, s.vz);
        lift = qC.lift || 0;
        // Sample all 4 wheel ground heights for real 3D contact plane & uneven-pavement diagonal warp
        const yFL = course.at(s.x + lf * c + hf * n, s.z + lf * n - hf * c, s.vx, s.vz).y;
        const yFR = course.at(s.x + lf * c - hf * n, s.z + lf * n + hf * c, s.vx, s.vz).y;
        const yRL = course.at(s.x - lr * c + hr * n, s.z - lr * n - hr * c, s.vx, s.vz).y;
        const yRR = course.at(s.x - lr * c - hr * n, s.z - lr * n + hr * c, s.vx, s.vz).y;
        yMean = 0.25 * (yFL + yFR + yRL + yRR);
        // Plane slope along board nose (+x) and right (+y), rotated back to world (gx, gz)
        const gBoardX = (0.5 * (yFL + yFR) - 0.5 * (yRL + yRR)) / wb;
        const gBoardY = (0.5 * (yFR + yRR) - 0.5 * (yFL + yRL)) / (hf + hr);
        // Blend 4-wheel finite-difference plane with analytic center surface gradient (suppresses grid-seam spikes)
        const gx4 = gBoardX * c - gBoardY * n;
        const gz4 = gBoardX * n + gBoardY * c;
        gx = 0.65 * qC.gx + 0.35 * clamp(gx4, -0.45, 0.45);
        gz = 0.65 * qC.gz + 0.35 * clamp(gz4, -0.45, 0.45);
        // Diagonal road warp: positive when (FL+RR) sit higher than (FR+RL) -> shifts normal load onto FL+RR!
        let dF = yFR - yFL, dR = yRR - yRL; // how much higher the right wheel of an axle stands
        if (fine > 0) { // what the wheels meet while they roll on for this substep
          const v = Math.sqrt(s.vx * s.vx + s.vz * s.vz), ux = v > 0.1 ? s.vx / v : c, uz = v > 0.1 ? s.vz / v : n, go = Math.max(0.002, v * H), y = (l, w, N, wheel) => gritUnder(s.x + l * c - w * n, s.z + l * n + w * c, ux, uz, go, wheel, N);
          dF += fine * (y(lf, hf, s.nFR, W[1]) - y(lf, -hf, s.nFL, W[0])); dR += fine * (y(-lr, hr, s.nRR, W[3]) - y(-lr, -hr, s.nRL, W[2]));
        }
        const outF = lame ? W[1].radius - low[1] - W[0].radius + low[0] : 0, outR = lame ? W[3].radius - low[3] - W[2].radius + low[2] : 0; dF += outF; dR += outR; // a flat under a wheel, or one wheel smaller than the other, lets that end of the axle down
        const warpM = clamp(dR - dF, -0.025, 0.025);
        warpN = warpM * K_VERT_WARP * 0.25;
        if (uneven) { const own = -qC.gx * n + qC.gz * c; axF = clamp(own - dF / (2 * hf), -TIP, TIP); axR = clamp(own - dR / (2 * hr), -TIP, TIP); } else if (lame) { axF = clamp(-outF / (2 * hf), -TIP, TIP); axR = clamp(-outR / (2 * hr), -TIP, TIP); }
      } else {
        const sl = course.slope ? course.slope(s.x, s) : 0;
        gx = sl * cos(s.h); gz = sl * sin(s.h);
        yMean = course.y(s.x, s.z);
      }
      const l2 = 1 + gx * gx + gz * gz;
      const up = Math.max(0, (G + lift) / l2);
      s.bears = Math.max(0.05, (up * Math.sqrt(l2)) / G);
      const ch = cos(s.h), sh = sin(s.h);
      s.bank = atan(-gx * sh + gz * ch);
      s.grade = gx * ch + gz * sh;

      const gravX = -gx * up * totalMass;
      const gravZ = -gz * up * totalMass;

      // Board-frame velocity of COM, plus exact relative lateral push-out velocity yOutVel of the board underneath COM!
      const vBx = s.vx * c + s.vz * n;
      const vBy = -s.vx * n + s.vz * c + yOutVel;
      const sp = Math.sqrt(s.vx * s.vx + s.vz * s.vz);

      // 3. Truck steer kinematics from independent front & rear deck roll angles
      const stF = truckSteer(tF, s.phiF - axF, s.fyFront);
      const stR = truckSteer(tR, s.phiR - axR, s.fyRear);
      const dF = stF.delta;
      const dR = -stR.delta;
      s.deltaF = dF; s.deltaR = dR;

      // 4. Normal force on deck & 4-wheel distribution (fore/aft COP + TRUE board-axis pitch transfer + lateral transfer + warp!)
      // Use board-nose longitudinal force `s.fxBoard` (NOT travel-axis `s.lonA`!): during a sideways drift, braking force
      // is lateral `fyBoard` (handled by dNlatF/R), NOT nose-to-tail pitch transfer!
      const totalDeckN = Math.max(10, legForceN + hw.mass * G * s.bears); // his legs already push against what the road adds (gEff in biomech.js)
      const dNlon = clamp((s.fxBoard * hw.deck.deckHeight) / wb, -totalDeckN * 0.18, totalDeckN * 0.18);
      // Allow authentic front-foot weighting up to 84% (critical for keeping front wheels planted while kicking rear out!)
      const frontFrac = clamp((lr + xCop + (wrench.lift || 0)) / wb, LOAD[0], LOAD[1]); // lift: a hand that pulls one end up moves the load, not the place where he pushes the board sideways
      const Nf = clamp(totalDeckN * frontFrac - dNlon + (own ? own.onFront : 0), 5, totalDeckN - 5);
      const Nr = totalDeckN - Nf;

      const tauBushF = bushingTorque(hw.front.bush, s.phiF - axF, s.phiFV);
      const tauBushR = bushingTorque(hw.rear.bush, s.phiR - axR, s.phiRV);
      const prevCasterF = -s.fyFront * casterArmF;
      const prevCasterR = -s.fyRear * casterArmR;
      const tauHangerF = tauBushF - prevCasterF;
      const tauHangerR = tauBushR - prevCasterR;
      const dWarp = clamp(warpN, -totalDeckN * 0.15, totalDeckN * 0.15);
      spreadLoad(W[0], hw.front.trackWidth, Nf, tauHangerF - s.fyFront * (highF - lessF) - dWarp * hw.front.trackWidth, hw.refWheelLoad, front, W[1]);
      spreadLoad(W[2], hw.rear.trackWidth, Nr, tauHangerR - s.fyRear * (highR - lessR) + dWarp * hw.rear.trackWidth, hw.refWheelLoad, rear, W[3]);
      const nFL = front[0], nFR = front[1], nRL = rear[0], nRR = rear[1];
      s.nFL = nFL; s.nFR = nFR; s.nRL = nRL; s.nRR = nRR;

      // 5. Evaluate all 4 wheel contact patches with relaxation length, thermal heating, & breakaway/hookup hysteresis!
      const cF = cos(dF), sF = sin(dF), cR = cos(dR), sR = sin(dR);
      let fxSum = 0, fySum = 0, tauSum = 0;
      let fyFrontTruck = 0, fyRearTruck = 0;

      const evalWheel = (wx, wy, cw, sw, Nw, idx, spreadMult, arm) => {
        const wheel = W[idx], wear = warms ? wheel.layers : null, crr = wheel.crr + (wrench.drag ?? 0) * wheel.onRough + (offRoad ? 0.14 : 0) + (lame ? bounce[idx].drag : 0), relaxLen = wheel.relaxLen ?? 0.055;
        const rx = wx - xCop;
        const vwx = vBx - s.r * wy;
        const vwy = vBy + s.r * rx;
        const vRoll = vwx * cw + vwy * sw;
        const vLat = -vwx * sw + vwy * cw;
        const vWheel = Math.sqrt(vwx * vwx + vwy * vwy);
        const vDen = Math.abs(vRoll) + 0.35;
        const alphaGeom = atan2(vLat, vDen);

        // 1st-order tire carcass relaxation: alphaEff tracks alphaGeom over rolling distance L_relax
        const rateRelax = Math.min(200, Math.max(Math.abs(vRoll), 1.4) / relaxLen);
        const kRelax = 1 - exp(-rateRelax * H);
        const was = Math.abs(eSlip[idx]), alphaEff = eSlip[idx] + (alphaGeom - eSlip[idx]) * kRelax;
        eSlip[idx] = alphaEff;

        // Breakaway-to-hookup stick-slip hysteresis memory
        const aAbs = Math.abs(alphaEff);
        const peakA = wheel.alphaPeakRad;
        if (wear && THANE.fresh && aAbs < was) { // he comes back: every turn of the wheel brings fresh urethane, and only what still slides is sheared
          const left = clamp((aAbs / peakA - 1) / 2, 0, 1); if (left < mHyst[idx]) mHyst[idx] += (left - mHyst[idx]) * (1 - exp(-Math.max(Math.abs(vRoll), 0.3) * H / around));
        } else if (aAbs > peakA) {
          mHyst[idx] = Math.min(1, mHyst[idx] + (1 - mHyst[idx]) * (1 - exp(-24 * H)));
        } else if (aAbs < peakA * 0.72) {
          mHyst[idx] = Math.max(0, mHyst[idx] * exp(-9 * H));
        }

        const muLat = urethaneMu(wheel, alphaEff, vWheel, Nw, hw.refWheelLoad, tWheel[idx] + airC - GRIP_AIR_C, mHyst[idx], spreadMult, wear) * wetMult * (wear && wheel.skin ? skinGrip(used, idx, aAbs / peakA) : 1) * (lame ? 1 - (1 - bounce[idx].holds) * missing(aAbs / peakA) : 1);
        const fLat = -muLat * Nw;
        const at5 = WORN_AT + idx * EACH, stuck = wear && used[at5 + STOPPED] === 1; // a wheel that doesn't turn drags along its rolling way as well
        const fRoll = vWheel > 0.02 ? (stuck ? -Math.abs(muLat) * Nw * vRoll / vWheel : -crr * Nw * clamp(vRoll / 0.3, -1, 1)) : 0;

        if (wear) {
          const util = aAbs / peakA, rub = useWheel(wear, used, tWheel, tCore, idx, { power: Math.abs(fLat * vLat) + (stuck ? Math.abs(fRoll * vRoll) : 0), util, roll: stuck ? 0 : vRoll, v: vWheel, n: Nw, h: H, fine, skin: wheel.skin });
          if (rub > 0 && !told[idx]) { told[idx] = true; const way = idx & 1 ? 1 : -1; loadOn(hw.spec.wheels.section, used, at5, wheel.duroA, Nw, -way * fLat / Math.max(1, Nw), way * arm, shares[idx]); } // which lip leads, once a tick
          shed[idx] += wearWheel(used, at5, hw.spec.wheels.section, wheel.left, { rub: THANE.scrub ? rub * (1 - THANE.scrub * (1 - slidShare(THANE.holds ? util * HOLDS.at / holdsTo(Nw, vWheel) : util))) : rub, share: shares[idx], slides: util > 1, mu: Math.abs(muLat), roll: vRoll, v: vWheel, n: Nw, mass: wheel.massEach, warm: tWheel[idx], duro: wheel.duroA, fine, h: H });
        }
        else {
        // Sliding heats a thin skin. A rolling wheel spreads that around its tread; one held square to its path burns a single spot.
        const pSlide = aAbs > peakA * 0.65 ? Math.abs(fLat * vLat) : 0;
        const heated = hw.wheel.patch * (patchLen + Math.min(around - patchLen, Math.abs(vRoll) * 0.25));
        const soak = SKIN_TO_CORE * (tWheel[idx] - tCore[idx]);
        const cool = (0.08 + 0.032 * vWheel) * tWheel[idx];
        tWheel[idx] = clamp(tWheel[idx] + (SKIN_SHARE * pSlide / (heated * SKIN_J) - soak - cool) * H, 0, 130);
        tCore[idx] = clamp(tCore[idx] + (0.1 * soak - 0.004 * tCore[idx]) * H, 0, 80);
        }

        let fx = fRoll * cw - fLat * sw;
        let fy = fRoll * sw + fLat * cw;
        if (grooves) { const a = wallOn(grooves, s.x + wx * c - wy * n, s.z + wx * n + wy * c, vwx * c - vwy * n, vwx * n + vwy * c, c, n, wheel.diameter * 0.5, wheel.patch, Nw, wall); if (a) { fx += wall[0] * c + wall[1] * n; fy += wall[1] * c - wall[0] * n; held += (wall[1] * c - wall[0] * n) / (totalDeckN * SUB); } }
        fxSum += fx;
        fySum += fy;
        tauSum += rx * fy - wy * fx;

        const util = aAbs / peakA;
        if (idx === 0) { s.aFL = alphaGeom; s.uFL = util; fyFrontTruck += fy; }
        else if (idx === 1) { s.aFR = alphaGeom; s.uFR = util; fyFrontTruck += fy; }
        else if (idx === 2) { s.aRL = alphaGeom; s.uRL = util; fyRearTruck += fy; }
        else { s.aRR = alphaGeom; s.uRR = util; fyRearTruck += fy; }
      };

      evalWheel(lf, -hf + front[4], cF, sF, nFL, 0, front[2], front[4]);
      evalWheel(lf, +hf + front[5], cF, sF, nFR, 1, front[3], front[5]);
      evalWheel(-lr, -hr + rear[4], cR, sR, nRL, 2, rear[2], rear[4]);
      evalWheel(-lr, +hr + rear[5], cR, sR, nRR, 3, rear[3], rear[5]);

      // 6. Optional slide glove puck contact on asphalt
      let gFx = 0, gFy = 0;
      if (gloveN > 0.5 && sp > 0.1) {
        const gxP = (wrench.gloveX ?? 0) - xCop, gyP = wrench.gloveY ?? 0;
        const vgx = vBx - s.r * gyP;
        const vgy = (-s.vx * n + s.vz * c) + s.r * gxP; // glove moves with rider body, not board push-out!
        const vg = Math.sqrt(vgx * vgx + vgy * vgy) + 0.15;
        const fGlove = gloveMu * wetMult * gloveN;
        gFx = -fGlove * (vgx / vg);
        gFy = -fGlove * (vgy / vg);
        fxSum += gFx; fySum += gFy; // its turning force goes into his shoulders (biomech.js) and reaches the board through his feet
      }
      s.gloveFx = gFx; s.gloveFy = gFy;
      s.fxBoard = fxSum; s.fyBoard = fySum; s.tauYaw = tauSum;
      s.fyFront = fyFrontTruck; s.fyRear = fyRearTruck;

      // 7. Independent front & rear deck roll dynamics via exact 2x2 implicit Euler (preserves split-duro feel!)
      // Pacejka pneumatic-trail collapse: full contact-patch self-aligning caster while gripping (u <= 0.9),
      // tapering smoothly down to pure geometric hanger rake once the wheel breaks into kinetic slide (u > 1)!
      const uF = 0.5 * (s.uFL + s.uFR), uR = 0.5 * (s.uRL + s.uRR);
      const exF = Math.max(0, uF - 0.9), exR = Math.max(0, uR - 0.9);
      const geoCasterF = Math.abs(hw.front.rake) / Math.max(0.35, hw.front.cosTheta);
      const geoCasterR = Math.abs(hw.rear.rake) / Math.max(0.35, hw.rear.cosTheta);
      const effCasterF = geoCasterF + (casterArmF - geoCasterF) / (1 + 1.2 * exF * exF);
      const effCasterR = geoCasterR + (casterArmR - geoCasterR) / (1 + 1.2 * exR * exR);
      const tipF = (Nf * casterArmF) / (1 + 1.2 * exF * exF), tipR = (Nr * casterArmR) / (1 + 1.2 * exR * exR); // Nm per rad of lean. In a slide both fade [ASSUMED]: his balance was learned that way
      const tauCasterF = -fyFrontTruck * effCasterF + tipF * s.phiF;
      const tauCasterR = -fyRearTruck * effCasterR + tipR * s.phiR;
      const tauTwist = kTors * (s.phiF - s.phiR) + cTors * (s.phiFV - s.phiRV);

      let ownF = 0, ownR = 0; if (own) { const g = G * s.bears, a = fySum / totalMass; ownF = (own.tipF - own.shareF * casterArmF) * (g * s.phiF - a); ownR = (own.tipR - own.shareR * casterArmR) * (g * s.phiR - a); } // weights hang lower than the soles, where all of the load is taken to be
      const resF = tauFootF - footRollDamp * fShare * s.phiFV - tauBushF + tauCasterF - tauTwist + ownF;
      const resR = tauFootR - footRollDamp * (1 - fShare) * s.phiRV - tauBushR + tauCasterR + tauTwist + ownR;

      const bF = hw.front.bush, bR = hw.rear.bush;
      const kBF = bushingSlope(bF, s.phiF);
      const kBR = bushingSlope(bR, s.phiR);
      const kCasF = effCasterF * Nf * 0.5 * (W[0].cornerStiff + W[1].cornerStiff) * hw.front.tanTheta / (1 + 2 * uF * uF) - tipF;
      const kCasR = effCasterR * Nr * 0.5 * (W[2].cornerStiff + W[3].cornerStiff) * hw.rear.tanTheta / (1 + 2 * uR * uR) - tipR;
      const cBF = bushingDamp(bF, s.phiF, s.phiFV) + footRollDamp * fShare;
      const cBR = bushingDamp(bR, s.phiR, s.phiRV) + footRollDamp * (1 - fShare);
      const a11 = IrollHalf + H * (cBF + cTors) + H * H * (kBF + kCasF + kTors);
      const a22 = IrollHalf + H * (cBR + cTors) + H * H * (kBR + kCasR + kTors);
      const a12 = -H * cTors - H * H * kTors;
      const det = Math.max(1e-9, a11 * a22 - a12 * a12);

      const limF = bF.maxLeanRad * 1.12, limR = bR.maxLeanRad * 1.12;
      s.phiFV = clamp(s.phiFV + ((a22 * resF - a12 * resR) * H) / det, -18, 18);
      s.phiRV = clamp(s.phiRV + ((-a12 * resF + a11 * resR) * H) / det, -18, 18);
      s.phiF = clamp(s.phiF + s.phiFV * H, -limF, limF);
      s.phiR = clamp(s.phiR + s.phiRV * H, -limR, limR);
      s.tilt = 0.5 * (s.phiF + s.phiR);

      // 8. 3D Vector Relative-Wind Aerodynamic Drag (headwind, tailwind, AND crosswind!)
      const vRelX = s.vx - windX;
      const vRelZ = s.vz - windZ;
      const vRelMag = Math.sqrt(vRelX * vRelX + vRelZ * vRelZ);
      const aeroCoeff = 0.5 * rhoAir * cda * vRelMag;
      const aeroX = -aeroCoeff * vRelX;
      const aeroZ = -aeroCoeff * vRelZ;
      const pushX = pushAx * totalMass * ch;
      const pushZ = pushAx * totalMass * sh;

      const worldFx = fxSum * c - fySum * n + gravX + aeroX + pushX;
      const worldFz = fxSum * n + fySum * c + gravZ + aeroZ + pushZ;

      const ax = worldFx / totalMass;
      const az = worldFz / totalMass;

      // Proper acceleration (excluding gravity, matching real strapped-on board accelerometer!)
      const propFx = (fxSum * c - fySum * n + aeroX + pushX) / totalMass;
      const propFz = (fxSum * n + fySum * c + aeroZ + pushZ) / totalMass;
      lastLonA = propFx * ch + propFz * sh;
      lastLatA = -propFx * sh + propFz * ch;

      // 9. Integrate translational velocity, position, and board yaw
      s.vx += ax * H;
      s.vz += az * H;
      const spNew = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
      if (spNew < 0.05 && Math.abs(pushAx) < 0.05 && Math.abs(s.grade) < 0.01) { s.vx = 0; s.vz = 0; }

      const patchSpinDamp = -s.r * (0.045 * totalDeckN * 0.25 * (W[0].patch + W[1].patch + W[2].patch + W[3].patch)) / (sp + 0.6);
      const rDot = (tauSum + footYawT + patchSpinDamp - (own ? own.pull * fySum / totalMass : 0)) / Iz;
      s.r = clamp(s.r + rDot * H, -16, 16);
      s.psi = wrap(s.psi + s.r * H);

      s.x += s.vx * H;
      s.z += s.vz * H;
      if (course.keep) course.keep(s);
      else if (course.halfW && Math.abs(s.z) > course.halfW) { s.z = clamp(s.z, -course.halfW, course.halfW); s.vz *= -0.2; }

      s.y = yMean;
      s.speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
      if (s.speed > 0.25) s.h = atan2(s.vz, s.vx);

      let e = wrap(s.psi - s.h - (s.fakie ? PI : 0));
      if (Math.abs(e) > 1.85) {
        const side = e < 0 ? -1 : 1;
        e -= side * PI;
        s.fakie = !s.fakie;
        s.turned += side;
      }
      s.slide = e;
    }

    s.eFL = eSlip[0]; s.eFR = eSlip[1]; s.eRL = eSlip[2]; s.eRR = eSlip[3];
    s.tFL = tWheel[0]; s.tFR = tWheel[1]; s.tRL = tWheel[2]; s.tRR = tWheel[3];
    s.mFL = mHyst[0]; s.mFR = mHyst[1]; s.mRL = mHyst[2]; s.mRR = mHyst[3];
    s.cFL = tCore[0]; s.cFR = tCore[1]; s.cRL = tCore[2]; s.cRR = tCore[3];
    s.latA = lastLatA;
    s.lonA = lastLonA;
  }

  /** Telemetry snapshot matching r4wrun units/conventions. */
  function telemetry() {
    return {
      x: s.x, y: s.y, z: s.z,
      speedMs: s.speed,
      speedKmh: s.speed * 3.6,
      h: s.h, psi: s.psi,
      slipDeg: s.slide * RAD_TO_DEG,
      tiltDeg: s.tilt * RAD_TO_DEG,
      tiltWorldDeg: (s.tilt - s.bank) * RAD_TO_DEG,
      latG: s.latA / G,
      lonG: s.lonA / G,
      bankDeg: s.bank * RAD_TO_DEG,
      gradePct: s.grade * 100,
      wheelLoads: [s.nFL, s.nFR, s.nRL, s.nRR],
      wheelUtil: [s.uFL, s.uFR, s.uRL, s.uRR],
      wheelTemps: [s.tFL, s.tFR, s.tRL, s.tRR],
      deltaFDeg: s.deltaF * RAD_TO_DEG,
      deltaRDeg: s.deltaR * RAD_TO_DEG,
    };
  }

  return {
    s,
    get hw() { return hw; },
    /** How hard the walls of rail grooves pushed the wheels to the right of the nose in the last tick, of what they carry. */
    get held() { return held; },
    /** What the ride has done to an own board's wheels (warm_wheels.js). player2.js saves it. */
    used,
    /** Its four wheels as they are now (front left, front right, rear left, rear right), and the urethane each left on the road in the last tick, m3. */
    get wheels() { return wheels(); }, shed,
    /** The same as mm gone, for the board's owner to keep (WORN in workshop.js), or null on a ready-made board. */
    /** Where a sliding wheel carries its load right now, strip by strip from the board's side out, or null while it doesn't slide. For pages. */
    leans: (i) => (told[i] ? shares[i] : null),
    /** What each wheel's flats do to it right now (wheel_round.js), and the flats: [[deep m, place rad], ...]. */
    bounce, get flats() { return hw.wheel.left ? [0, 1, 2, 3].map((i) => flatsOf(used, WORN_AT + i * EACH)) : null; },
    get worn() { return hw.wheel.left ? [0, 1, 2, 3].map((i) => { const o = WORN_AT + i * EACH; return { in: used[o + IN] * 1000, out: used[o + OUT] * 1000, flat: used[o + deepOf(0)] * 1000, ...Object.fromEntries(Array.from({ length: FLATS - 1 }, (_, k) => [[`flat${k + 2}`, used[o + deepOf(k + 1)] * 1000], [`at${k + 2}`, wrap(used[o + placeOf(k + 1)] - used[o + placeOf(0)]) * 180 / PI]]).flat()), skin: used[4 + i], grit: used[o + COARSE], ...Object.fromEntries(Array.from({ length: N12 }, (_, k) => [`s${k}`, used[o + STRIP + k] * 1000])) }; }) : null; },
    setHardware,
    place,
    step,
    telemetry,
    ...persist,
  };
}
