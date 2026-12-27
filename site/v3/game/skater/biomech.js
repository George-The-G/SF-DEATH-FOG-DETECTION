/* Direct-Physics 11-DOF Biomechanical Rider Model (60 Hz deterministic, zero inverse-model controller hacks!).
   No DOM, no three.js, deterministic (only + - * / sqrt and core/dmath.js).

   Core Physics Philosophy (direct weight distribution, NOT an inverse controller cancelling out hardware!):
     - Independent front-foot & rear-foot rail roll torques (footRollTorqueF, footRollTorqueR):
       Leaning with front weight loads the soft front truck directly; shifting weight / pressing harder engages
       the stiff rear truck too — so every bushing durometer, washer, rake, and baseplate angle is directly felt!
     - Lateral Board Push-Out DOF (yOut, yOutV) + Back-Foot Shear Kick:
       To initiate a Coleman or stand-up check without spinning shoulders (unlike a 180), the rider aggressively
       unweights (F_leg drops briefly), shifts weight onto the front pivot (xCop forward), plants the glove early,
       and extends their legs to kick the board laterally out from under their COM (exact Newton 3rd-law relative
       velocity yOutV + back-foot yaw couple — zero fake external forces!).
     - Real Inverted-Pendulum Balance coupled directly to board latA, road bank, glove tripod load & push-out reaction.
     - 2-Segment Upper-Body Angular Momentum Conservation (waist/arms twist for 180/360 rotations & slide trimming).
     - Two-Stage S-Curve + T-Pose Aerodynamic Drag CdA(hCom, armSpread, slide, psiUpper, outfit). */
import { PI, sin, cos, atan, clamp } from '../core/dmath.js';
import { persistence } from '../sim/body.js';
import { G, RHO_AIR } from './board_sim.js';

const DT = 1 / 60;

// @sec: anthropometry, pose intent & aerodynamic drag
/** Default rider anthropometry & physiological capacity (strength = 1.0 matches trained downhill skater). */
export const RIDER_BODY = Object.freeze({
  mass: 90.7,          // kg default (Ryan Murata: 200 lbs [MEASURED]; overridden by opts.mass / preset.riderMass)
  hMin: 0.44,          // m deepest tuck / glove-down COM height above deck
  hMid: 0.78,          // m athletic stand-up riding COM height
  hMax: 0.98,          // m full upright T-pose airbrake COM height
  iUpperBase: 0.42,    // kg*m^2 upper torso yaw inertia (arms tucked)
  iUpperArms: 0.32,    // kg*m^2 additional yaw inertia when arms spread wide
  iPelvis: 0.16,       // kg*m^2 pelvis/hip yaw inertia
  fLegIso: 2750,       // N peak isometric two-leg extension force (~3.1x BW at 90 kg, strength=1)
  vLegMax: 2.5,        // m/s max unloaded vertical leg extension velocity (Hill curve)
  pLegMax: 1650,       // W peak lower-body mechanical power (strength=1)
  tauWaistMax: 58,     // Nm peak core/hip yaw torque on griptape (strength=1; unstrapped feet on deck)
  pWaistMax: 320,      // W peak torso rotational power
  tauAnkleMax: 38,     // Nm direct ankle inversion/eversion torque beyond foot COP leverage
  maxPelvisYaw: 0.54,  // rad anatomical pelvis-to-board twist limit (~31 deg)
  maxWaistYaw: 0.94,   // rad anatomical torso-to-pelvis twist limit (~54 deg)
  maxLeanNoGlove: 0.80,// rad (~46 deg) max stable lean without hand support
  maxLeanGlove: 1.06,  // rad (~61 deg) max lean when slide glove carries tripod load
  maxPushOut: 0.36,    // m max lateral board extension out from under rider COM during Coleman / check slides
});

/** Default continuous Pose Intent (from phone thumb.intent(), keyboard/gamepad, or calibration spline). */
export const ZERO_INTENT = Object.freeze({
  leanTarget: 0,       // -1..+1 lateral lean / rail weight shift (+ right of travel)
  heightTarget: 0.65,  // 0..1 stance height (0=deep tuck/glove squat, 0.65=athletic, 1=upright T-pose airbrake)
  foreAftTarget: 0.14, // -1..+1 fore/aft foot weight bias (-1 tail, +1 front truck)
  twistTarget: 0,      // -1..+1 active torso yaw rotation (used for 180/360 spins & slide trimming)
  gloveIntent: 0,      // 0..1 variable slide-glove hand pressure (0=off, 0.2=feather touch, 1=full tripod offload)
  grabIntent: 0,       // 0..1 rail grab intent during low slide
  kickUrgency: 0,      // 0..1 dynamic unweight + lateral board push-out kick intensity (zero shoulder spin needed!)
  push: 0,             // 0..1 foot push effort at low speed
  footBrake: 0,        // 0..1 trailing-shoe asphalt footbrake (upright & straight)
});

const fresh = () => ({
  // Vertical COM dynamics
  hCom: 0.78, hComV: 0,
  // Lateral inverted-pendulum body lean relative to road normal (+ right of travel)
  thetaLat: 0, thetaLatV: 0,
  // Lateral board push-out relative to COM (+ board pushed right of COM; in a right slide, board kicks LEFT -> yOut < 0!)
  yOut: 0, yOutV: 0,
  // Longitudinal foot Center of Pressure along board (+ toward nose)
  xCop: 0.06, xCopV: 0,
  // Pelvis & upper-torso yaw relative to board (+ clockwise / right)
  psiPelvis: 0, wPelvis: 0,
  psiUpper: 0, wUpper: 0,
  // Arm spread (0 tucked behind back, 1 wide balance pole / T-pose airbrake)
  armSpread: 0.22, armSpreadV: 0,
  // Slide glove variable normal support force (N) & board-frame puck position
  gloveLoad: 0, gloveSide: 0, gloveX: 0.12, gloveY: 0,
  // Short-term anaerobic muscle reserve (0..1) & mechanical power (W)
  energy: 1.0, powerW: 0,
  // Direct mechanical wrenches persisted for deterministic replay & telemetry
  legForceN: 90.7 * G,
  footRollTorque: 0,
  footRollTorqueF: 0,
  footRollTorqueR: 0,
  footYawTorque: 0,
  cda: 0.46,
  // Filtered neuromuscular intent & diagnostics
  leanFilt: 0,
  kickPulse: 0,
  balanceErr: 0,
  risk: 0,
  unweight: 0,
  latDes: 0,
});

/** Compute dynamic aerodynamic drag area Cd*A (m^2) from physical 3D pose geometry & outfit drag envelope.
    Two-stage monotonic physics curve (derived from occluded 3D skater silhouette + streamlined-to-bluff wake break):
      1. Tuck -> Stand (torso pitch & wake separation): flat deep-tuck floor (hNorm < 0.18), steep S-curve surge
         through hNorm 0.20..0.65 as chest lifts off front thigh & wake separates, flattening to casual standing plateau.
      2. Stand -> Full T-Pose Airbrake: arm abduction (armSpread -> 1.0) + chest squaring to relative wind adds
         a second steep ramp from casual sideways stand (~52% of span) up to full T-pose parachute (~100% standCdA). */
export function computeCdA(hCom, armSpread, slideRad, psiUpper, tuckCdA = 0.21, standCdA = 0.96) {
  const hNorm = clamp((hCom - RIDER_BODY.hMin) / (RIDER_BODY.hMax - RIDER_BODY.hMin), 0, 1);
  const span = Math.max(0.25, standCdA - tuckCdA);
  const s = clamp((hNorm - 0.12) / 0.56, 0, 1);
  const torsoBreak = 0.06 * hNorm + 0.94 * (s * s * (3 - 2 * s));
  const aSp = clamp(armSpread, 0, 1);
  const armCurve = aSp * aSp * (1.35 - 0.35 * aSp);
  const armFrac = (0.04 + 0.36 * (0.25 + 0.75 * hNorm)) * armCurve;
  const chestBroad = Math.abs(sin(slideRad + psiUpper * 0.7));
  const broadFrac = (0.02 + 0.12 * hNorm) * chestBroad;
  return clamp(tuckCdA + span * (0.50 * torsoBreak + armFrac + broadFrac), 0.14, 1.65);
}

/** Hill-type leg force cap: concentric extension loses force with speed; eccentric absorption handles up to 1.35x isometric. */
function hillLegForce(fCmd, vUp, strength, massScale) {
  const fIso = RIDER_BODY.fLegIso * strength * massScale;
  const pMax = RIDER_BODY.pLegMax * strength * massScale;
  let fLim = fIso;
  if (vUp > 0.02) {
    const hill = clamp((1 - vUp / RIDER_BODY.vLegMax) / (1 + 2.2 * vUp / RIDER_BODY.vLegMax), 0.08, 1);
    fLim = Math.min(fIso * hill, pMax / vUp);
  } else if (vUp < -0.02) {
    fLim = fIso * 1.35;
  }
  return clamp(fCmd, 0, fLim); // Unilateral: feet are unstrapped -> cannot pull down (F_leg >= 0)!
}

/** createBiomech(opts): direct weight-distribution 11-DOF biomechanical rider model. */
export function createBiomech(opts = {}) {
  const s = fresh(), KEYS = Object.keys(s);
  const persist = persistence(s, KEYS);
  const cfg = {
    mass: opts.mass ?? RIDER_BODY.mass,
    strength: opts.strength ?? 1.0,
    skill: opts.skill ?? 1.0,
    stance: opts.stance ?? 1,
    gloveMaxFrac: clamp(opts.gloveMaxFrac ?? 0.24, 0.06, 0.45), // max tripod weight share through slide glove
    gloveMu: clamp(opts.gloveMu ?? 0.18, 0.08, 0.42),           // oil-infused / plain UHMW puck kinetic friction [ASSUMED]
    tuckCdA: clamp(opts.tuckCdA ?? 0.21, 0.14, 0.38),           // deep curled tuck Cd*A (m^2)
    standCdA: clamp(opts.standCdA ?? 0.98, 0.62, 1.55),         // upright T-pose airbrake Cd*A (m^2)
  };
  const wrenchOut = {
    riderMass: cfg.mass,
    comHeight: s.hCom,
    footRollTorque: 0,
    footRollTorqueF: 0,
    footRollTorqueR: 0,
    footRollDamp: 16,
    frontRollShare: 0.60,
    footYawTorque: 0,
    yOutVel: 0,
    xCop: 0.06,
    yCop: 0,
    legForceN: cfg.mass * G,
    gloveLoadN: 0,
    gloveX: 0.12,
    gloveY: 0,
    gloveMu: cfg.gloveMu,
    cda: 0.46,
    rhoAir: RHO_AIR,
    windX: 0,
    windZ: 0,
    wet: 0,
    offRoad: false,
    pushAx: 0,
  };

  function reset(hCom = 0.78) {
    Object.assign(s, fresh());
    s.hCom = clamp(hCom, RIDER_BODY.hMin, RIDER_BODY.hMax);
    s.legForceN = cfg.mass * G;
  }

  /** Step one 60 Hz biomechanical tick from board state `bs`, mounted hardware `hw`, continuous `intent`, and `env`. */
  function step(bs, hw, intent = ZERO_INTENT, env = {}) {
    const m = cfg.mass;
    const massScale = clamp(m / 90.7, 0.65, 1.35);
    const str = clamp(cfg.strength * (0.65 + 0.35 * s.energy), 0.35, 2.2);
    const leanRaw = clamp(intent.leanTarget ?? 0, -1, 1);
    s.leanFilt += (leanRaw - s.leanFilt) * 0.18;
    const leanIn = s.leanFilt;
    const heightIn = clamp(intent.heightTarget ?? 0.65, 0, 1);
    const foreAftIn = clamp(intent.foreAftTarget ?? 0.14, -1, 1);
    const twistIn = clamp(intent.twistTarget ?? 0, -1, 1);
    const gloveIn = clamp(intent.gloveIntent ?? 0, 0, 1);
    const kickIn = clamp(intent.kickUrgency ?? 0, 0, 1);
    const pushIn = clamp(intent.push ?? 0, 0, 1);
    const footBrakeIn = clamp(intent.footBrake ?? 0, 0, 1);

    const sp = bs.speed;
    const fSign = bs.fakie ? -1 : 1;
    const slide = bs.slide;
    const absSlide = Math.abs(slide);
    const tiltTravel = bs.tilt * fSign;
    const phiVelTravel = 0.5 * (bs.phiFV + bs.phiRV) * fSign;
    const wheelUtilF = 0.5 * (bs.uFL + bs.uFR);
    const wheelUtilR = 0.5 * (bs.uRL + bs.uRR);
    const wheelUtil = 0.5 * (wheelUtilF + wheelUtilR);
    const sliding = clamp((Math.max(wheelUtilR, wheelUtil) - 0.85) / 0.55, 0, 1);
    const roadBank = bs.bank || 0;
    const gEff = G * clamp(bs.bears || 1, 0.2, 2.2);

    // Track rising kick transient (aggressive unweight dip lasts ~150 ms at slide entry, not forever!)
    const kickRise = Math.max(0, kickIn - s.kickPulse);
    s.kickPulse += (kickIn - s.kickPulse) * (kickIn > s.kickPulse ? 0.18 : 0.30);

    // 1. Vertical COM dynamics & REAL AGGRESSIVE UNWEIGHTING at slide entry!
    // Normal tucking/standing keeps wheels planted (>= 0.78 g); ONLY active kickIn drops normal load down to ~0.32-0.48 g!
    const hDesBase = RIDER_BODY.hMin + heightIn * (RIDER_BODY.hMax - RIDER_BODY.hMin);
    const unweightDip = clamp(kickIn * 0.20 + kickRise * 0.22, 0, 0.28) * (1 - 0.65 * sliding);
    const hDes = clamp(hDesBase - unweightDip, RIDER_BODY.hMin, RIDER_BODY.hMax);
    const wnV = 8.0 + 7.0 * kickIn;
    let azCmd = wnV * wnV * (hDes - s.hCom) - (2 * 0.88 * wnV) * s.hComV;
    // Active knee-tuck snap on kick entry: physically unweights board down to ~0.35-0.45 g for ~140 ms (feet stay planted!)
    if (kickIn > 0.18 && !sliding && s.hCom > RIDER_BODY.hMin + 0.04) {
      azCmd = Math.min(azCmd, -gEff * clamp(0.28 + 0.30 * kickIn, 0, 0.60));
    }
    const minLoadFrac = 0.78 - 0.50 * clamp(kickIn * 1.4, 0, 1);
    const fUpReq = Math.max(m * gEff * minLoadFrac, m * (gEff + azCmd));

    // 2. Slide glove contact & variable tripod load sharing (EARLY reach at corner entry — no artificial 22 deg lean lockout!)
    const lowEnough = clamp((0.76 - s.hCom * cos(s.thetaLat)) / 0.24, 0, 1);
    const leanMag = Math.abs(s.thetaLat);
    // Allow touching down early (~4 deg lean or active turn/slide intent) so Coleman / toeside skaters can lean INTO the puck!
    const entryGate = clamp((Math.max(leanMag, Math.abs(leanIn) * 0.65, absSlide * 0.85, kickIn * 0.55) - 0.05) / 0.15, 0, 1);
    const reachGate = lowEnough * entryGate * clamp((sp - 1.8) / 2.2, 0, 1);
    const gloveSide = (leanIn !== 0 && leanMag < 0.18) ? (leanIn > 0 ? 1 : -1) : (s.thetaLat >= 0 ? 1 : -1);
    const pressCurve = gloveIn * (0.28 + 0.72 * gloveIn);
    const gloveTargetN = reachGate * pressCurve * m * gEff * cfg.gloveMaxFrac;
    // Asymmetric human arm press: smooth press-in (+1200 N/s), crisp release back onto wheels (-1800 N/s)
    s.gloveLoad += clamp(gloveTargetN - s.gloveLoad, -1800 * DT, 1200 * DT);
    s.gloveLoad = Math.max(0, s.gloveLoad);
    s.gloveSide = s.gloveLoad > 5 ? gloveSide : 0;
    s.gloveX = 0.06 + 0.12 * clamp(absSlide, 0, 0.9);
    s.gloveY = s.gloveSide * (0.50 + 0.16 * clamp(leanMag, 0, 0.95));
    const gloveWanted = reachGate * gloveIn;

    const fLegCmd = Math.max(0, fUpReq - s.gloveLoad);
    const fLeg = hillLegForce(fLegCmd, s.hComV, str, massScale);
    s.legForceN = fLeg;
    const azActual = (fLeg + s.gloveLoad) / m - gEff;
    s.hComV = clamp(s.hComV + azActual * DT, -3.5, 3.5);
    s.hCom = clamp(s.hCom + s.hComV * DT, RIDER_BODY.hMin, RIDER_BODY.hMax);
    if ((s.hCom <= RIDER_BODY.hMin && s.hComV < 0) || (s.hCom >= RIDER_BODY.hMax && s.hComV > 0)) s.hComV = 0;
    s.unweight = clamp(1 - fLeg / Math.max(50, m * gEff), -0.6, 1.0);

    // 3. Fore-Aft Weight Distribution (xCop): authentic front-foot weighting on tuck & slide KICK entry,
    //    then centering slightly once drift angle exceeds ~22 deg so rear truck stabilizes the slide instead of 180 washout!
    const tuckFwd = (1 - heightIn) * 0.075;
    const holdBack = clamp((absSlide - 0.35) / 0.55, 0, 1) * (1 - 0.5 * Math.abs(twistIn));
    const slideFrontBias = (kickIn * 0.085 * (1 - 0.7 * holdBack) - holdBack * 0.045) * (1 - 0.4 * Math.max(0, -foreAftIn));
    const brakeBack = clamp((bs.lonA || 0) / G, -1.2, 0.2) * 0.035;
    const xMaxF = hw.lf * 0.66, xMaxR = -hw.lr * 0.65;
    const xCopDes = clamp(foreAftIn * 0.14 + tuckFwd + slideFrontBias + brakeBack, xMaxR, xMaxF);
    const xCopA = 72 * (xCopDes - s.xCop) - 15 * s.xCopV;
    s.xCopV = clamp(s.xCopV + xCopA * DT, -2.2, 2.2);
    s.xCop = clamp(s.xCop + s.xCopV * DT, xMaxR, xMaxF);

    // 4. Lateral Board Push-Out DOF (yOut, yOutV) — THE real Coleman / stand-up slide kick without spinning shoulders!
    // In a RIGHT turn/slide (steerDir = +1), rider's legs kick the board OUTSIDE LEFT (yOut < 0) underneath their COM.
    // Exact kinematics: board wheel velocity gets +yOutV -> immediately increases slip angle alpha past alphaPeak!
    const steerDir = Math.abs(leanIn) > 0.04 ? (leanIn > 0 ? 1 : -1) : (Math.abs(slide) > 0.05 ? (slide > 0 ? 1 : -1) : 0);
    const pushOutAmp = clamp(kickIn * 0.28 + sliding * Math.abs(leanIn) * 0.16 + gloveWanted * sliding * 0.08, 0, RIDER_BODY.maxPushOut);
    const yOutDes = -steerDir * pushOutAmp * clamp((sp - 2.2) / 3.0, 0, 1);
    const wnOut = 11.0 + 7.0 * kickIn;
    const yOutAcc = clamp(wnOut * wnOut * (yOutDes - s.yOut) - (2 * 0.85 * wnOut) * s.yOutV, -22, 22);
    s.yOutV = clamp(s.yOutV + yOutAcc * DT, -3.2, 3.2);
    s.yOut = clamp(s.yOut + s.yOutV * DT, -RIDER_BODY.maxPushOut, RIDER_BODY.maxPushOut);
    if (Math.abs(s.yOut) >= RIDER_BODY.maxPushOut - 1e-4) s.yOutV *= 0.25;

    // 5. Inverted-Pendulum Lateral Balance (coupled to ACTUAL board latA, road bank, glove tripod & push-out!)
    // Real skaters lean in step with the turn's true centrifugal support `thetaBalNow` plus a bounded lead-in lean
    // (you cannot lean 45 deg before the trucks actually build lateral G, or gravity instantly drops you!).
    const maxLatG = (1.05 + 0.35 * gloveWanted) * clamp(hw.wheel.muPeak / 1.25, 0.72, 1.25);
    const maxTurnLatG = clamp((sp * sp * hw.turnGain * 0.30) / G, 0.14, maxLatG);
    const targetLatA = leanIn * Math.min(maxLatG, maxTurnLatG) * G;
    s.latDes = targetLatA;

    const maxLeanLim = s.gloveLoad > 10 ? RIDER_BODY.maxLeanGlove : RIDER_BODY.maxLeanNoGlove;
    const hEff = Math.max(0.42, s.hCom);
    const gloveRestT = -s.gloveSide * s.gloveLoad * Math.abs(s.gloveY);
    const gloveTerm = -gloveRestT / (m * hEff);
    const eqA = G * cos(roadBank);
    const balB = (bs.latA || 0) + G * sin(roadBank);
    const balR = Math.sqrt(eqA * eqA + balB * balB);
    const balSin = clamp(gloveTerm / Math.max(1, balR), -0.82, 0.82);
    const thetaBalNow = atan(balB / Math.max(1, eqA)) + atan(balSin / Math.sqrt(Math.max(0.05, 1 - balSin * balSin)));
    s.balanceErr = s.thetaLat - thetaBalNow;

    // Lead-in lean target: rider's body dynamically tracks the true centrifugal+bank+glove equilibrium `thetaBalNow`
    // plus a small physical hip-initiation lean (never runs away ahead of the board's real bushing grip!)
    const leadInRad = clamp(leanIn * 0.10 + kickIn * steerDir * 0.14 + gloveWanted * steerDir * 0.16, -0.32, 0.32);
    const thetaDes = clamp(thetaBalNow + leadInRad, -maxLeanLim, maxLeanLim);

    const iPend = m * hEff * hEff * 1.08;
    const gravLeanT = m * G * hEff * sin(s.thetaLat - roadBank);
    const centripT = -m * (bs.latA || 0) * hEff * cos(s.thetaLat);
    // Reaction torque from kicking the board out: shoving board LEFT (-yOutAcc) tilts hips deeper RIGHT (+thetaLat)!
    const pushReactT = -m * yOutAcc * 0.12 * hEff;
    const deckHalfW = (hw.deck.widthMid || 0.22) * 0.48;
    const maxFootRollT = fLeg * deckHalfW + RIDER_BODY.tauAnkleMax * str;
    // Multi-segment human hip-hinge + arm-roll balance authority (tightrope reflex beyond pure ankle leverage,
    // bounded by rider strength so extreme slide/bump errors still create genuine balance risk!)
    const maxBodyBalT = maxFootRollT + m * G * hEff * 0.36 * str;

    const wnBal = 5.2 + 0.8 * cfg.skill;
    const zetaBal = 0.96;
    const thetaDDDes = clamp(wnBal * wnBal * (thetaDes - s.thetaLat) - 2 * zetaBal * wnBal * s.thetaLatV, -14, 14);
    const tauNeed = iPend * thetaDDDes - (gravLeanT + centripT + gloveRestT + pushReactT);
    const tauLeanCtrl = clamp(tauNeed, -maxBodyBalT, maxBodyBalT);

    const thetaDD = (gravLeanT + centripT + gloveRestT + pushReactT + tauLeanCtrl) / iPend;
    s.thetaLatV = clamp(s.thetaLatV + thetaDD * DT, -5.5, 5.5);
    s.thetaLat = clamp(s.thetaLat + s.thetaLatV * DT, -maxLeanLim, maxLeanLim);
    if (Math.abs(s.thetaLat) >= maxLeanLim - 1e-4) s.thetaLatV *= 0.5;

    // 6. DIRECT PHYSICAL WEIGHT-DISTRIBUTION RAIL TORQUES (front & rear independent! ZERO inverse kBush cancellation!)
    // Exact Newtonian statics: in steady balanced cornering (theta == thetaBalNow), gravity and centrifugal force cancel
    // along the body axis, so static theta applies ZERO runaway torque! Rail torque comes strictly from:
    //   - `footPress`: conscious foot COP rail pressure (gentle Newtonian taper: ~62 Nm @ 4.5 m/s -> ~44 Nm @ 15 m/s)
    //   - `balCatch`: pure negative-feedback stabilization on `balanceErr = theta - thetaBalNow` (prevents highside & lowside!)
    //   - NEVER divides by or cancels `hw.front.bush.k1` / `hw.turnGain` — bushing durometer & split geometry stay 100% real!
    const vSafe = Math.max(2.5, sp);
    const railLeverage = m * G * deckHalfW; // ~93 Nm for 90.7 kg rider
    const speedSens = clamp(11.8 / (vSafe + 10.2), 0.50, 0.80);
    const footPress = leanIn * (railLeverage * 0.94 * speedSens);
    const balCatch = s.balanceErr * (railLeverage * 0.38 * speedSens) * (1 - 0.65 * sliding);
    // During slide kick/entry or active glove/deep slide, dig the turning rail to hold breakaway;
    // when releasing lean after a slide, steer front truck toward travel vector to hook up crisply!
    const activeSlideIntent = clamp(Math.max(kickIn, gloveWanted, (absSlide - 0.22) / 0.30), 0, 1);
    const hookupSteer = (1 - clamp(Math.abs(leanIn) / 0.25, 0, 1)) * (1 - kickIn) * clamp((absSlide - 0.04) / 0.15, 0, 1);
    const railDigT = kickIn * (1 - 0.55 * sliding) * (railLeverage * 0.40) * steerDir
                   + sliding * activeSlideIntent * leanIn * (16.0 + 12.0 * gloveWanted) * massScale
                   - hookupSteer * clamp(slide * 46.0, -48, 48);
    // Passive human ankle roll damping (prevents high-frequency flutter without erasing bushing feel)
    const tauAnkleDamp = -12.0 * phiVelTravel;
    const footRollTot = clamp(footPress + balCatch + railDigT + tauAnkleDamp, -maxFootRollT, maxFootRollT);

    // Exact linear weight distribution split between FRONT foot and REAR foot!
    // Front weight share comes physically from xCop along wheelbase; pressing harder (|leanIn| > 0.55) engages rear rail too!
    const frontWeightShare = clamp((hw.lr + s.xCop * fSign) / hw.wheelbaseAxle, 0.22, 0.82);
    // Active rear engagement rises when rider presses deep into a carve or shifts weight back
    const rearEngage = clamp(1 - frontWeightShare + 0.14 * Math.max(0, Math.abs(leanIn) - 0.45), 0.18, 0.78);
    const frontEngage = 1 - rearEngage;
    const tauFootF = footRollTot * frontEngage;
    const tauFootR = footRollTot * rearEngage;
    s.footRollTorque = footRollTot;
    s.footRollTorqueF = tauFootF;
    s.footRollTorqueR = tauFootR;

    // 7. Linear Superposition of Board Yaw Torques:
    //    (A) Direct Back-Foot Lateral Kick Couple (NO shoulder spinning required for Coleman / checks!)
    //    (B) 2-Segment Upper-Body Angular Momentum Conservation (for explicit twistTarget / 180s / slide stabilization!)
    // (A) Back-foot lateral kick force on the unloaded tail: pushing tail outward (-steerDir) yields +steerDir yaw torque!
    //     Physically speed-limited by leg kick velocity (~4.0 rad/s) so board NEVER helicopters 540 deg under your feet!
    const kickSnap = clamp(kickIn * 1.15 + Math.max(0, -yOutAcc * steerDir) * 0.045, 0, 1.35);
    const kickSpeedCap = clamp(1 - (bs.r * steerDir) / 3.4, 0, 1);
    const slipAngleCap = clamp(1 - (slide * steerDir) / 1.05, 0, 1); // peaks into crisp 45-75 deg checks without washing out to 180!
    // Natural leg-brace ceiling past ~55 deg prevents accidental 180 washouts during checks/Colemans
    const antiWashout = -clamp((absSlide - 0.90) / 0.42, 0, 1) * (1 - 0.45 * Math.abs(twistIn)) * (slide >= 0 ? 1 : -1) * 58 * massScale;
    const kickShare = 1 - 0.55 * Math.abs(twistIn); // avoids double-counting when torso twist is already driving board yaw
    const tauBackFootKick = steerDir * kickSnap * kickSpeedCap * slipAngleCap * kickShare * (54.0 * massScale * str) * clamp((sp - 2.5) / 4.0, 0, 1) + antiWashout;
    // While holding a slide with glove/lean, gentle back-foot push trims the drift angle; releasing lean pulls tail back cleanly!
    const tauSlideTrim = sliding * activeSlideIntent * (
      steerDir * Math.abs(leanIn) * (18.0 + 16.0 * gloveWanted) * massScale * slipAngleCap * kickSpeedCap
    ) - hookupSteer * clamp(slide * 65.0 * massScale, -75 * massScale, 75 * massScale);

    // (B) Upper-body & pelvis yaw angular momentum conservation (explicit twistTarget for 180/360 + natural downhill chest facing!)
    // Notice: when twistIn === 0 during a check/Coleman, shoulders stay calm facing downhill (-slide * 0.55) instead of forced spinning!
    const holdCounter = sliding * Math.abs(leanIn) * clamp(-slide * 0.52, -0.62, 0.62) * (1 - 0.8 * Math.abs(twistIn));
    const psiUpperDes = clamp(twistIn * RIDER_BODY.maxWaistYaw + holdCounter, -RIDER_BODY.maxWaistYaw, RIDER_BODY.maxWaistYaw);
    const psiPelvisDes = clamp(psiUpperDes * 0.38, -RIDER_BODY.maxPelvisYaw, RIDER_BODY.maxPelvisYaw);

    // Arm spread: tight behind back in tuck, wide balance pole in slides/kicks, full T-pose upright airbrake!
    const airbrakeSpread = clamp((heightIn - 0.72) / 0.28, 0, 1) * clamp((sp - 5) / 8, 0, 1);
    const balSpread = clamp(Math.abs(s.balanceErr) / 0.28 + sliding * 0.72 + kickIn * 0.70, 0, 1);
    const tuckCalm = clamp((0.35 - heightIn) / 0.35, 0, 1) * (1 - balSpread);
    const armDes = clamp(Math.max(airbrakeSpread, balSpread * 0.85, 0.22 * heightIn) * (1 - 0.85 * tuckCalm), 0.04, 1.0);
    const armA = 42 * (armDes - s.armSpread) - 10 * s.armSpreadV;
    s.armSpreadV = clamp(s.armSpreadV + armA * DT, -5, 5);
    s.armSpread = clamp(s.armSpread + s.armSpreadV * DT, 0, 1);

    const iUpper = (RIDER_BODY.iUpperBase + RIDER_BODY.iUpperArms * s.armSpread) * massScale;
    const iPelvis = RIDER_BODY.iPelvis * massScale;
    const tauWaistMax = RIDER_BODY.tauWaistMax * str * massScale;
    const pWaistMax = RIDER_BODY.pWaistMax * str * massScale;

    const wRel = s.wUpper - s.wPelvis;
    const rawWaistT = (40 + 42 * Math.abs(twistIn)) * (psiUpperDes - s.psiUpper) - (8.5 + 2.5 * kickIn) * wRel;
    const pCapT = Math.abs(wRel) > 0.1 ? pWaistMax / Math.abs(wRel) : tauWaistMax;
    const tauWaist = clamp(rawWaistT, -Math.min(tauWaistMax, pCapT), Math.min(tauWaistMax, pCapT));

    const rawPelvisT = tauWaist + 46 * (psiPelvisDes - s.psiPelvis) - 10 * s.wPelvis;
    const tauHipBoard = clamp(rawPelvisT, -tauWaistMax * 1.1, tauWaistMax * 1.1);

    s.wUpper = clamp(s.wUpper + (tauWaist / iUpper) * DT, -14, 14);
    s.psiUpper = clamp(s.psiUpper + s.wUpper * DT, -RIDER_BODY.maxWaistYaw, RIDER_BODY.maxWaistYaw);
    if (Math.abs(s.psiUpper) >= RIDER_BODY.maxWaistYaw - 1e-4) s.wUpper *= 0.2;

    s.wPelvis = clamp(s.wPelvis + ((tauHipBoard - tauWaist) / iPelvis) * DT, -10, 10);
    s.psiPelvis = clamp(s.psiPelvis + s.wPelvis * DT, -RIDER_BODY.maxPelvisYaw, RIDER_BODY.maxPelvisYaw);
    if (Math.abs(s.psiPelvis) >= RIDER_BODY.maxPelvisYaw - 1e-4) s.wPelvis *= 0.2;

    const legYawDamp = -bs.r * (2.2 + 3.2 * (1 - kickIn) * (1 - 0.5 * sliding)) * clamp(fLeg / (m * G), 0.18, 1.4);
    const footYawT = clamp(-tauHipBoard + tauBackFootKick + tauSlideTrim + legYawDamp, -tauWaistMax * 1.18, tauWaistMax * 1.18);
    s.footYawTorque = footYawT;

    // 8. Two-Stage Pose Aerodynamic Drag & Metabolic Energy Accounting
    s.cda = computeCdA(s.hCom, s.armSpread, slide, s.psiUpper, cfg.tuckCdA, cfg.standCdA);
    const legWorkW = Math.abs(fLeg * s.hComV) + Math.abs(m * yOutAcc * 0.2 * s.yOutV);
    const squatHoldW = Math.max(0, 0.72 - s.hCom) * fLeg * 0.32;
    const waistWorkW = Math.abs(tauWaist * wRel);
    const pushWorkW = pushIn * 400;
    s.powerW = legWorkW + squatHoldW + waistWorkW + pushWorkW;
    const dEnergy = ((290 * cfg.strength * massScale - s.powerW) / (7200 * massScale)) * DT;
    s.energy = clamp(s.energy + dEnergy, 0.12, 1.0);
    s.risk = clamp(Math.abs(s.balanceErr) / 0.34 + Math.max(0, wheelUtil - 1.6) * 0.10, 0, 1.5);

    // 9. Low-speed foot push & upright asphalt footbrake
    const pushAx = pushIn > 0.05 && sp < 8.5 && absSlide < 0.25
      ? pushIn * (3.6 * str) * clamp(1 - sp / 8.5, 0, 1)
      : 0;
    const canBrake = footBrakeIn > 0.05 && sp > 0.15 && absSlide < 0.25 && s.hCom > 0.62;
    const brakeAx = canBrake ? -footBrakeIn * 0.38 * 0.78 * gEff * clamp(sp / 0.8, 0, 1) : 0;

    // Populate wrench for board_sim.step() (convert travel-frame roll/COP/push-out/glove to board-nose frame via fSign!)
    wrenchOut.riderMass = m;
    wrenchOut.comHeight = s.hCom;
    wrenchOut.footRollTorque = footRollTot * fSign;
    wrenchOut.footRollTorqueF = tauFootF * fSign;
    wrenchOut.footRollTorqueR = tauFootR * fSign;
    wrenchOut.footRollDamp = 11 + 14 * clamp(fLeg / (m * G), 0.2, 1.5);
    wrenchOut.frontRollShare = frontEngage;
    wrenchOut.footYawTorque = footYawT;
    wrenchOut.yOutVel = s.yOutV * fSign;
    wrenchOut.xCop = s.xCop * fSign;
    wrenchOut.yCop = clamp((footRollTot * fSign) / Math.max(120, fLeg), -deckHalfW, deckHalfW);
    wrenchOut.legForceN = canBrake ? fLeg * (1 - 0.35 * footBrakeIn) : fLeg;
    wrenchOut.gloveLoadN = s.gloveLoad;
    wrenchOut.gloveX = s.gloveX * fSign;
    wrenchOut.gloveY = s.gloveY * fSign;
    wrenchOut.gloveMu = env.gloveMu ?? cfg.gloveMu;
    wrenchOut.cda = s.cda;
    wrenchOut.rhoAir = env.rhoAir ?? RHO_AIR;
    wrenchOut.windX = env.windX ?? 0;
    wrenchOut.windZ = env.windZ ?? 0;
    wrenchOut.wet = env.wet ?? 0;
    wrenchOut.offRoad = !!env.offRoad;
    wrenchOut.pushAx = pushAx + brakeAx;
    return wrenchOut;
  }

  return {
    s,
    cfg,
    reset,
    step,
    ...persist,
  };
}
