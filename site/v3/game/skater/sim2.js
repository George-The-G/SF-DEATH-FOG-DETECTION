/* Unified realistic skateboard + biomechanical rider simulation (sim2).
   Wraps hardware.js + board_sim.js (240 Hz 4-wheel rigid body) + biomech.js (60 Hz 10-DOF rider + optimal controller).
   No DOM, no three.js, bit-exact deterministic (core/dmath.js only).

   Accepts either:
     - Continuous Pose Intent (`stepIntent(intent, env)`): { leanTarget, heightTarget, foreAftTarget, twistTarget, gloveIntent, grabIntent, kickUrgency, push }
     - Standard game input (`step(input, env)`): { steer (-127..127), thr (-127..127), btn } mapped smoothly to Pose Intent
   Outputs both r4wrun-matching board telemetry (`telemetry()`) and `render/pose.js` + `render/entities.js` compatible state (`show(out)`). */
import { PI, clamp, wrap, sin, cos } from '../core/dmath.js';
import { BTN, STATE } from '../core/const.js';
import { HASH0, hashNum } from '../core/hash.js';
import { PRESETS, applySliders } from './hardware.js';
import { createBoardSim } from './board_sim.js';
import { ARMS } from './arms.js';
import { createBiomech, RIDER_BODY, ZERO_INTENT, CHEST, KNEES } from './biomech.js';

const RAD_TO_DEG = 180 / PI;

/** Map standard one-thumb / keyboard input { steer, thr, btn } + previous steer into continuous Pose Intent.
    Notice: zero binary SLIDE switch! Fast steer snap raises kickUrgency naturally; thumb forward lowers into tuck/glove;
    thumb back rises into upright airbrake; holding GRAB at low speed pushes. */
export function inputToIntent(input, prevSteer = 0, speed = 0) {
  const steer = clamp((input.steer || 0) / 127, -1, 1);
  const thr = clamp((input.thr || 0) / 127, -1, 1); // +1 forward (crouch/tuck), -1 back (stand/airbrake)
  const btn = input.btn || 0;
  const dSteer = Math.abs(steer - prevSteer);

  // Height: thr=+1 -> deep tuck/glove (0.04); thr=0 -> athletic (0.64); thr=-1 -> full upright airbrake (1.0)
  const heightTarget = clamp(0.64 - thr * 0.58, 0.04, 1.0);
  // Glove intent rises continuously when crouched low & leaning hard (or holding HOLD/SLIDE while crouched)
  const lowCrouch = clamp((0.42 - heightTarget) / 0.34, 0, 1);
  const gloveIntent = clamp(lowCrouch * (0.45 + 0.55 * Math.abs(steer)) + ((btn & BTN.SLIDE) ? lowCrouch * 0.5 : 0), 0, 1);
  // Dynamic kick urgency: emerges from a true setup-carve counter-flick or explicit BTN.SLIDE emphasis (never normal A/D carves!)
  const counterFlick = steer * prevSteer < -0.05 && dSteer > 0.55;
  const snapKick = (counterFlick ? clamp((dSteer - 0.55) / 0.45, 0, 1) : 0) * clamp((speed - 5.0) / 5.0, 0, 1);
  const btnKick = (btn & BTN.SLIDE) ? 0.55 * Math.abs(steer) : 0;
  const kickUrgency = clamp(Math.max(snapKick, btnKick), 0, 1);
  // Fore-aft weight: forward in tuck, slightly back when standing/airbraking
  const foreAftTarget = clamp(0.18 + thr * 0.25, -0.45, 0.65);
  // Subtle counter-twist on hard carve/kick (full explicit twist available via intent.twistTarget or thumb flick)
  const twistTarget = clamp(-steer * kickUrgency * 0.45, -1, 1);
  const push = (btn & BTN.GRAB) && speed < 8.5 ? clamp(0.55 + 0.45 * Math.max(0, thr), 0.2, 1) : 0;
  const grabIntent = (btn & BTN.HOLD) ? 1 : 0;

  return { leanTarget: steer, heightTarget, foreAftTarget, twistTarget, gloveIntent, grabIntent, kickUrgency, push };
}

/** Is this a slide, for the score, the sound and the thumb? The board has to point well off its way: the wheels of a hard carve creep up to 10 degrees too. */
export const isSlide = (board, already) => Math.abs(board.slide) > (already ? 0.14 : 0.22);

/** createSim2(course, opts): unified deterministic simulation of board + biomechanical rider. */
export function createSim2(course, opts = {}) {
  const baseSpec = opts.hardware || PRESETS.ryan_zm1;
  const board = createBoardSim(course, baseSpec);
  const bio = createBiomech({
    mass: opts.mass ?? baseSpec.riderMass ?? RIDER_BODY.mass,
    strength: opts.strength ?? 1.0,
    skill: opts.skill ?? 1.0,
    arms: opts.arms ?? 0.5,
    stance: opts.stance ?? 1,
    gloveMaxFrac: opts.gloveMaxFrac,
    gloveMu: opts.gloveMu,
    tuckCdA: opts.tuckCdA,
    standCdA: opts.standCdA,
  });

  // Extra lightweight wrapper state (persisted in save/load)
  let prevSteer = 0;
  let lastKick = 0;
  let lastGrab = 0;

  function setHardware(spec) {
    return board.setHardware(spec);
  }

  function applySimpleSliders(sliders) {
    return board.setHardware(applySliders(baseSpec, sliders));
  }

  function place(x, z, h, speed = 0, hCom = 0.78) {
    board.place(x, z, h, speed);
    bio.reset(hCom);
    prevSteer = 0;
    lastKick = 0;
    lastGrab = 0;
  }

  /** Advance 1 tick (1/60 s) using continuous Pose Intent. */
  function stepIntent(intent = ZERO_INTENT, env = {}) {
    lastKick = intent.kickUrgency ?? 0;
    lastGrab = intent.grabIntent ?? 0;
    const wrench = bio.step(board.s, board.hw, intent, env);
    const led = board.s.fakie; board.step(wrench);
    if (board.s.fakie !== led && Math.abs(board.s.slide) > 0.5) { const r = bio.s; r.gloveSide = -r.gloveSide; r.gloveX = -r.gloveX; r.gloveY = -r.gloveY; } // the other end leads now, and his hand is still where it was
    return wrench;
  }

  /** Advance 1 tick (1/60 s) using standard game input { steer, thr, btn }. */
  function step(input, env = {}) {
    const steerNorm = clamp((input.steer || 0) / 127, -1, 1);
    const intent = inputToIntent(input, prevSteer, board.s.speed);
    prevSteer = prevSteer + (steerNorm - prevSteer) * 0.35;
    return stepIntent(intent, env);
  }

  /** Fill a game/render state object compatible with render/pose.js, render/entities.js, and animations/studio.js. */
  function show(out = {}) {
    const bs = board.s;
    const r = bio.s;
    const sliding = isSlide(bs, out.on);
    const hNorm = clamp((r.hCom - RIDER_BODY.hMin) / (RIDER_BODY.hMax - RIDER_BODY.hMin), 0, 1);

    // Core world & board kinematics
    out.x = bs.x;
    out.y = bs.y;
    out.z = bs.z;
    out.vx = bs.vx;
    out.vz = bs.vz;
    out.speed = bs.speed;
    out.h = bs.h;
    out.yaw = bs.psi;
    out.psi = bs.psi;
    out.r = bs.r;
    out.fakie = bs.fakie;
    out.stance = bio.cfg.stance;
    out.slide = bs.slide;
    out.on = sliding;
    out.dir = bs.slide >= 0 ? 1 : -1;
    out.state = bs.speed < 0.2 ? STATE.STOPPED : sliding ? STATE.SLIDE : STATE.RIDE;

    // Continuous physical pose observables consumed by render/pose.js (zero fake multipliers!)
    out.lean = r.thetaLat;
    out.tilt = bs.tilt;
    out.bank = bs.bank;
    out.pitch = bs.grade;
    out.low = clamp(1 - hNorm * 1.45, -0.45, 1); // +1 deepest tuck, 0 riding, -0.45 upright airbrake
    out.deep = clamp(1 - hNorm, 0, 1);
    // How near a carve is to letting go, 0..1: the thumb's dot trembles with it, the wheels chirp, and he gets ready.
    out.near = sliding ? 0 : clamp((Math.max(bs.uFL + bs.uFR, bs.uRL + bs.uRR) / 2 - 0.65) / 0.3, 0, 1) * clamp((bs.speed - 4) / 3, 0, 1);
    out.push = bs.latA / 9.81;
    out.turn = (CHEST.on ? r.chestSeen : r.psiUpper) / RIDER_BODY.maxWaistYaw; // + to the right of the board, as skater/slide.js has it
    out.hand = r.gloveLoad > 5 ? r.gloveSide * clamp(r.gloveLoad / (bio.cfg.mass * 9.81 * 0.22), 0.1, 1) : 0;
    out.risk = r.risk;
    out.astray = r.balanceErr;
    out.pop = Math.max(0, r.unweight);
    out.grab = lastGrab > 0.5 && sliding ? 10 : 0;
    out.heels = ((bs.slide >= 0 ? 1 : -1) * (bs.fakie ? -1 : 1) * bio.cfg.stance) > 0; // as onHeels in sim/tricks.js: a goofy rider faces left, so nose right is a heelside
    out.rawSlide = true; // signal render/entities.js to draw true physical yaw without legacy +32 deg boost!

    // Rich biomechanical & 4-wheel hardware packet for upgraded pose.js & studio telemetry inspector
    out.bio = {
      hCom: r.hCom,
      hComV: r.hComV,
      thetaLat: r.thetaLat,
      thetaLatV: r.thetaLatV,
      thetaLon: r.thetaLon,
      lonErr: r.lonErr,
      tipLon: r.tipLon,
      yOut: r.yOut,
      yOutV: r.yOutV,
      xCop: r.xCop,
      swingA: r.swingA, swingS: r.swingS - (KNEES.on ? r.hipX * r.end / KNEES.high : 0), // his trunk thrown along the board and across it, or his hips the other way under it
      knees: KNEES.on ? [r.kneeF, r.kneeR] : null, // rad his knees lean off their feet at nose and tail, + right of the nose
      legF0: r.legF0, legF1: r.legF1, // N on his leading and on his trailing leg
      psiPelvis: r.psiPelvis, hipsAt: r.hipsAt,
      psiUpper: r.psiUpper,
      arms: ARMS.on ? [r.el0, r.f0, r.b0, r.el1, r.f1, r.b1] : null, // the joints of his arms, the leading one first (arms.js)
      wUpper: r.wUpper, damp: bio.cfg.damp, skill: bio.cfg.skill, strength: bio.cfg.strength,
      tense: CHEST.on ? [r.tenseLegs, r.tenseWaist, r.tenseArms] : null, pushUp: (r.legForceN + r.gloveLoad) / bio.cfg.mass, pushLat: bs.latA, pushLon: (bs.fxBoard * cos(bs.psi - bs.h) - bs.fyBoard * sin(bs.psi - bs.h)) / bio.cfg.mass, // m/s2, what holds him up and turns and brakes him: up, across his path, along it
      armSpread: r.armSpread,
      gloveLoad: r.gloveLoad,
      gloveSide: r.gloveSide,
      gloveX: r.gloveX,
      gloveY: r.gloveY,
      legForceN: r.legForceN,
      footRollTorque: r.footRollTorque,
      footRollTorqueF: r.footRollTorqueF,
      footRollTorqueR: r.footRollTorqueR,
      footYawTorque: r.footYawTorque,
      cda: r.cda,
      energy: r.energy,
      powerW: r.powerW,
      kick: lastKick,
      wheelLoads: [bs.nFL, bs.nFR, bs.nRL, bs.nRR],
      wheelUtil: [bs.uFL, bs.uFR, bs.uRL, bs.uRR],
      wheelTemps: [bs.tFL, bs.tFR, bs.tRL, bs.tRR],
      deltaF: bs.deltaF,
      deltaR: bs.deltaR,
      phiF: bs.phiF,
      phiR: bs.phiR,
      latG: bs.latA / 9.81,
      lonG: bs.lonA / 9.81,
      tiltWorldDeg: (bs.tilt - bs.bank) * RAD_TO_DEG,
    };
    return out;
  }

  /** Compact telemetry snapshot aligned with r4wrun calibration format. */
  function telemetry() {
    const bt = board.telemetry();
    const r = bio.s;
    return {
      ...bt,
      hCom: r.hCom,
      yOut: r.yOut,
      thetaLatDeg: r.thetaLat * RAD_TO_DEG,
      psiUpperDeg: r.psiUpper * RAD_TO_DEG,
      armSpread: r.armSpread,
      gloveLoad: r.gloveLoad,
      legForceN: r.legForceN,
      cda: r.cda,
      energy: r.energy,
      powerW: r.powerW,
    };
  }

  // Deterministic persistence across board + biomech + wrapper scalars
  const bLen = board.save().length;
  const rLen = bio.save().length;
  const LEN = bLen + rLen + 3;

  function save(out = new Float64Array(LEN)) {
    board.save(out.subarray(0, bLen));
    bio.save(out.subarray(bLen, bLen + rLen));
    out[bLen + rLen] = prevSteer;
    out[bLen + rLen + 1] = lastKick;
    out[bLen + rLen + 2] = lastGrab;
    return out;
  }

  function load(arr) {
    if (arr.length !== LEN) throw new Error(`sim2.load: expected ${LEN}, got ${arr.length}`);
    board.load(arr.subarray(0, bLen));
    bio.load(arr.subarray(bLen, bLen + rLen));
    prevSteer = arr[bLen + rLen];
    lastKick = arr[bLen + rLen + 1];
    lastGrab = arr[bLen + rLen + 2];
  }

  function hash() {
    let h = HASH0;
    for (const v of save()) h = hashNum(h, v);
    return h;
  }

  return {
    board,
    bio,
    get s() { return board.s; },
    get hw() { return board.hw; },
    setHardware,
    applySimpleSliders,
    place,
    stepIntent,
    step,
    show,
    telemetry,
    save,
    load,
    hash,
  };
}
