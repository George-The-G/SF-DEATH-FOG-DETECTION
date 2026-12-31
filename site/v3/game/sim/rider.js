/* Skater physics at life size: 60 Hz, true metres and m/s. No DOM, no three.js, deterministic (docs/game/CONTRACTS.md sections 3 and 6).
   createBody(world, kind) is the entry point for every controllable body; 'bus' and 'car' come from vehicle.js.

   How it plays
     SLIDE     hold and steer: drift, the main way to corner, score and gain speed (drift.js)
     forward   a push: a quick shove that cannot take you past about 7 m/s (16 mph), so speed comes from the hill. Above that a tuck: less air drag
     GRAB      on the ground, a tap is one push too
     back      foot brake
     steer     carve; turning is limited by tyre grip, so fast means wide. From a standstill it pivots.
     JUMP      hold to crouch, let go to ollie; a longer hold pops higher. Fast crossings launch you without it.
     TRICK     in the air (or while crouched): a flip picked by the stick. On the ground, held: a manual, balanced with forward and back.
     GRAB      in the air, held: a grab picked by the stick
     the stick also swings the shoulders (swing.js): wind them one way and flick to the other as you slide or pop, and the board is thrown round
     BOOST     spends the boost meter, which drifts and tricks fill */
import { PI, cos, sin, atan, atan2, clamp, wrap } from '../core/dmath.js';
import { DT, STATE, BTN, EV } from '../core/const.js';
import {
  G, REAL, BAIL, approach, persistence, announce, newSurface, readSurface, soak, groundVy, groundStep, airStep, nearestCar,
} from './body.js';
import { DRIFT, driftState, clearDrift, wantsDrift, startDrift, holdDrift, edgeDrift, recoverDrift, burstPush, endDrift } from './drift.js';
import { SWING, swingState, windUp, noteSwing, catchSpin, pulledBack, swungBack, throwBack, stored, spinAir, lateFlick, inSwing, letGo, stick, throwBoard } from './swing.js';
import { T, TRICKS, pickFlip, pickGrab, spinTrick, heldPoints, speedPoints, slidePoints } from './tricks.js';
import { HELD } from './points.js';
import { createVehicle } from './vehicle.js';
import { bump } from '../world/hard.js';

export { STATE, BTN, EV };
export { BAIL };

export const TUNE = {
  r: 0.35,                                           // collision radius
  kickEvery: 40, kickPow: 2.6, kickNear: 0.8, kickTop: 7.2, // ticks between kicks while held, m/s an ordinary one adds, less near the top, speed (m/s, 16 mph) no kick goes past
  kickFull: 0.79, kickMid: 0.6, kickSoft: 0.35, kickHard: 1.4,       // thr of the hardest swipe; how hard a tap or a key kicks (0..1); what the softest and the hardest swipe give, as a share of an ordinary kick
  kickShort: 20, kickBend: 0.4, kickLong: 51, kickHeld: 45, plant: 0.14, leave: 0.5, // ticks the whole stroke takes, soft and hard, and how evenly it goes from one to the other; the longest a push still held keeps the foot down; the share of it at which the foot lands on the street and the shove begins, and at which the shove is over. render/rig.js draws the leg to the same two
  lightFrom: 11, lightKeep: 0.94,                     // weight off the wheels for each bit of rising per tick, and how much of it is left a tick later
  kickThr: 0.9, crouchRate: 0.12,                    // how far forward the stick must be to push (short of that is only a crouch), and how fast the body gets down or up per tick
  tuckFrom: 7.6,                                     // speed from which leaning forward is a tuck
  roll: 0.12, drag: 0.0038, dragTuck: 0.0019,        // rolling resistance m/s2; air drag per metre, upright and tucked
  offRoll: 1.6,                                      // extra resistance off the street (m/s2)
  vMax: 33,                                          // hard cap (m/s), about 74 mph
  dragTee: 0.0145, teeRate: 0.09, teeDrop: 0.2,     // air drag per metre standing tall with the arms out, how fast the arms go out, and how fast they drop as a slide begins
  tuckLow: 0.6, tuckFull: 0.95,                      // how far down (s.low) a crouch starts to be a speed tuck, and where it is all of one
  tall: 0.55, teeFrom: 0.6, teeFull: 0.95,            // stick back this far is only standing tall: past it the foot brake, and past the next the arms go out
  brake: 4.2, brakeWet: 2.4, brakeSlow: 5, brakeFast: 9, brakeLeft: 0.25, // foot brake: full below brakeSlow m/s, this share of it left from brakeFast on, where the air and slides do the work
  edge: 13.2,                                        // sideways force a full lean asks for (m/s2), more than the wheels hold: that is where a carve breaks loose
  carve: 11, carveWet: 7.5, turnMax: 2.8, leanRate: 0.14, // sideways grip (m/s2), top turn rate (rad/s), how fast lean follows the stick per tick
  assist: 1.3,                                       // how firmly a centred stick lines you up with the street (1/s)
  popMin: 2.6, popMax: 4.3, popTicks: 28,            // take-off speed for a tap and a full crouch, ticks to full
  wob: 19, wobWet: 12, wobTuck: 5, wobSquat: 7, wobSlide: 0.07,                   // speed where wobble starts, dry and soaked, what a tuck adds, and a squat in a slide; how fast a slide above that loses balance
  boostAcc: 4.5, boostUse: 0.4, boostRegen: 0.012,   // m/s2, meter per second
  bailWall: 7.5, bailCar: 4, bailDrop: 9.5,          // closing speed (m/s) that knocks you down
  dabLow: 0.5, dabMax: 30, dabTicks: 45, dabRest: 150, dabKeep: 0.9, dabDrag: 3.5, dabOff: 1.25, // a hand on the street saves a rider crouched at least this low, below this speed (m/s), for this long, and not again for this long; speed kept at the touch, braking while it is down (m/s2), and how crooked a landing it can still save (rad)
  safeTicks: 150,                                    // after getting up or a respawn, time in which cars pass through you
  bailTicks: 100, bailSkip: 45,                      // time on the ground, and the soonest JUMP gets you up
};

// @sec: rider state
/** Every number that makes up a rider, in save() order. Public ones are described in the contracts; the rest are for replays. */
const newState = () => ({
  x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0, vAir: 0, lean: 0, pitch: 0, onRoad: false, node: -1, edge: -1,
  state: STATE.STOPPED, trick: 0, boost: 0.4,
  yaw: 0,        // where the board points: heading + slide angle + spin
  spin: 0,       // spin in this air (radians, + right)
  ...swingState(), // the shoulders and the throw, see swing.js
  ...driftState(), // slide = drift angle (radians, + right), charge, chargeLvl, burst, driftPts
  flip: 0,       // 0..1 progress of the current flip
  grab: 0,       // grab id while one is held
  kick: 0,       // 0..1 through a push stroke, 0 when not pushing: the foot is on the street from TUNE.plant
  kickF: 0,      // 0..1 how hard this push is, held for the whole stroke
  tuck: 0,       // 0..1
  crouch: 0,     // 0..1 ollie charge
  bal: 0,        // manual balance, -1 (too far back) .. 1 (nose down)
  wobble: 0,     // 0..1, falls at 1
  fakie: false,  // riding backwards after an odd half turn
  gesture: 0,    // while blocking: 1 palm, 2 finger
  boosting: false, meter: false, // boost of any kind; from the meter
  carve: 0,      // the stick after smoothing, -1..1
  wetness: 0, gvy: 0, btn: 0, toldState: STATE.STOPPED, toldBoost: false, kickT: 0, held: 0, spinV: 0, airT: 0, flipT: 0, grabT: 0, doneFlip: 0, doneGrab: 0, grabPts: 0,
  popped: false, balV: 0, manT: 0, wobPh: 0, downT: 0, popBuf: 0, missT: 0, carT: 0, kickV: 0, kickN: 0, leaning: false,
  low: 0,        // posture: 1 crouched, 0 riding, -1 stood tall
  light: 0,      // 0..1 how much weight is off the wheels: rising out of a crouch does it, for a moment
  style: 0,      // this slide: 0 stand-up, 1 squat, 2 glove-down
  sit: 0, sitV: 0, // where the weight is in a slide, smoothly: 0 standing, 1 squatting, 2 inside with a hand down. Leaned in on the hand the board can go wider and turn harder
  press: 0,      // 0..1 the weight landing hard after dropping fast in a slide: the wheels bite and brake
  wt: 0,         // -1..1 which side of the board the weight hangs, + right; it goes first and the board follows
  airbrake: 0,        // 0..1 arms out to catch the air: only rolling with the stick pulled right back. Height (low) has no drag of its own
  dab: 0,        // 1 while a hand on the street catches a rider who was falling, easing to 0 as they come back up
  dabT: 0,       // ticks left of that and of the rest after it, in which nothing saves them
  slick: 0.4,    // the wheels, 0 grippy to 1 slidy: slidy ones let go in a gentler carve. The player's choice, like the stance
  load: 0,       // sideways force over what the wheels can hold: from 0.8 they start to complain, at 1 they let go
  edging: false, // this slide is a carve pushed past the grip, not one that was thrown
  stance: 1,     // 1 goofy, right foot forward; -1 regular. Set once, by whoever makes the body
  foot: -1,      // which foot pushes: 1 right, -1 left. Always the one at the back
  safeT: 0,      // ticks left in which cars pass through you
});

// @sec: createBody
/** createBody(world, 'skater' | 'bus' | 'car'): see CONTRACTS section 6. */
export function createBody(world, kind = 'skater') {
  if (kind !== 'skater') return createVehicle(world, kind);
  const s = newState(), KEYS = Object.keys(s), u = newSurface(), hit = { x: 0, z: 0, nx: 0, nz: 0, hits: 0, wedged: false }, near = {};
  const none = () => {};
  let emit = none;

  function resetMotion() {
    s.air = s.vAir = s.gvy = 0; s.lean = s.carve = 0; s.spin = s.spinV = 0; clearDrift(s); s.sh = s.shV = s.pow = s.wound = s.thrown = 0; s.legs = SWING.legs; s.turned = s.snap = s.brace = 0; s.peak = 0; s.letGo = s.pulled = s.hung = s.late = s.spun = s.more = false; s.spent = s.creep = s.hand = s.over = s.pace = s.quick = s.wasted = s.lent = 0; s.st = 0; s.kickV = s.kickF = s.kickN = 0; s.trick = 0; s.flip = s.flipT = 0; s.grab = s.grabT = 0;
    s.doneFlip = s.doneGrab = s.grabPts = 0; s.kick = s.kickT = s.tuck = s.crouch = s.held = 0; s.bal = s.balV = 0; s.manT = 0; s.wobble = 0;
    s.load = 0; s.edging = false; s.light = s.style = s.sit = s.sitV = s.press = s.wt = s.airbrake = s.dab = s.dabT = 0; s.airT = s.downT = s.popBuf = 0; s.popped = false; s.gesture = 0; s.boosting = s.meter = false; s.fakie = false;
  }

  /** Put the rider down at (x, z) facing h, rolling at `speed`. */
  function place(x, z, h, speed = 0) {
    resetMotion(); s.safeT = speed > 0 ? 0 : TUNE.safeTicks;
    s.x = x; s.z = z; s.h = wrap(h); s.vx = cos(s.h) * speed; s.vz = sin(s.h) * speed; s.speed = speed;
    world.surface(x, z, cos(s.h), sin(s.h), u);
    s.y = u.y; s.onRoad = !!u.onRoad; s.edge = u.edge; s.node = u.node;
    s.gvy = s.vAir = groundVy(u, s.vx, s.vz); s.pitch = 0; s.yaw = s.h;
    s.state = speed > 0.3 ? STATE.RIDE : STATE.STOPPED;
  }

  /** Back to the nearest street, facing the way that is closest to the current heading. */
  function respawn() {
    const r = world.nearestRoad(s.x, s.z, 400);
    if (r) { const f = cos(s.h) * r.tx + sin(s.h) * r.tz < 0 ? -1 : 1; place(r.x, r.z, atan2(r.tz * f, r.tx * f), 0); } else place(s.x, s.z, s.h, 0);
    emit(EV.RESPAWN, 0, 0);
  }

  function bail(cause) {
    if (s.state === STATE.BAIL) return;
    emit(EV.BAIL, s.speed, cause);
    const fakie = s.fakie; const air = s.air, vAir = s.vAir, gvy = s.gvy;
    resetMotion(); s.fakie = fakie; s.air = air; s.vAir = vAir; s.gvy = gvy;
    s.state = STATE.BAIL; s.downT = 0;
  }

  /** Losing it to `side` (1 right, -1 left): low enough, the hand is already near the street and turns the fall into a glove-down slide. False when it can't. */
  function dab(side) {
    if (s.low < TUNE.dabLow || s.dabT > 0 || s.speed > TUNE.dabMax || s.speed < DRIFT.vMin || !s.onRoad) return false;
    endHeld(); s.sh = s.shV = s.pow = s.snap = 0; startDrift(s, side); s.wound = 0; s.state = STATE.SLIDE; s.edging = false; s.spent = 0;
    if (s.slide * side < 0.1) { s.slide = side * 0.1; s.slideV = 0; }
    s.vx *= TUNE.dabKeep; s.vz *= TUNE.dabKeep; s.wobble = 0; s.held = s.crouch = 0; s.popBuf = 0;
    s.dab = 1; s.dabT = TUNE.dabTicks + TUNE.dabRest; s.style = 2; s.sit = 2; s.sitV = 0;
    return true;
  }
  const handDown = () => s.dabT > TUNE.dabRest;

  function trick(id, pts) {
    if (pts <= 0) return;
    emit(EV.TRICK, id, pts);
    s.boost = Math.min(1, s.boost + pts / 2500);
  }

  // @sec: air and landing
  function leaveGround(popped) {
    endHeld();
    s.state = STATE.AIR; s.airT = 0; s.spin = s.slide; s.spinV = 0; s.popped = popped; s.slide = 0; // a drift angle carries into the air
    s.kick = s.kickT = s.kickV = s.kickN = 0; s.boosting = s.meter = false;
    s.trick = 0; s.flip = s.flipT = 0; s.doneFlip = 0; s.doneGrab = 0; s.grabPts = 0;
  }

  function pop(steer, snap = 0) {
    const c = Math.max(clamp(s.held / TUNE.popTicks, 0, 1), clamp(0.5 * snap + 0.5 * Math.max(0, s.low), 0, 1)); // a longer hold, or a hard flick out of a crouch, goes higher
    if (s.state !== STATE.AIR) leaveGround(true); else s.popped = true;
    const up = TUNE.popMin + (TUNE.popMax - TUNE.popMin) * c;
    s.vAir = Math.max(s.vAir, s.gvy) + up;
    if (steer !== 0) s.spinV = (steer < 0 ? -1 : 1) * stored(s, steer < 0 ? -1 : 1) * SWING.air; // the swing in the shoulders leaves the ground with you
    s.held = 0; s.crouch = 0;
    emit(EV.JUMP, up, 0);
  }

  function startFlip(steer, thr) { s.trick = pickFlip(steer, thr); s.flipT = 0; s.flip = 0; }

  /** Close a grab: its points wait for the landing. */
  function endGrab() {
    if (!s.grab) return;
    if (s.grabT >= 8) { s.doneGrab = s.grab; s.grabPts += TRICKS[s.grab].pts + s.grabT * HELD.grab; }
    s.grab = 0; s.grabT = 0;
  }

  function land(impact) {
    const halves = Math.round(s.spin / PI), rest = s.spin - halves * PI, off = Math.abs(rest), drifting = (s.btn & BTN.SLIDE) !== 0 && off > 0.12;
    const flipping = s.trick !== 0, grabbing = s.grab !== 0, v = s.speed;
    if (impact > TUNE.bailDrop || (flipping && s.flip < 0.8)) { bail(BAIL.LANDING); return; }
    const crooked = off > 0.95;
    if (crooked && (off > TUNE.dabOff || s.low < TUNE.dabLow || s.dabT > 0 || v > TUNE.dabMax || v < DRIFT.vMin || !s.onRoad)) { bail(BAIL.LANDING); return; }
    const sketchy = crooked || (off > 0.4 && !drifting) || flipping || grabbing || impact > 7;
    if (flipping) s.doneFlip = s.trick;
    endGrab();
    if (halves & 1) s.fakie = !s.fakie;
    s.state = STATE.RIDE; s.slide = rest; s.sh = rest; s.slideV = s.spinV; s.spin = 0; s.spinV = 0; s.trick = 0; s.flip = 0; s.flipT = 0;
    emit(EV.LAND, impact, sketchy ? 0 : 1);
    const k = sketchy ? 0.5 : 1;
    if (sketchy) { s.wobble = Math.min(0.9, s.wobble + 0.35); s.vx *= 0.88; s.vz *= 0.88; }
    let any = false;
    if (s.doneFlip) { trick(s.doneFlip, speedPoints(TRICKS[s.doneFlip].pts * k, v)); any = true; }
    if (s.doneGrab) { trick(s.doneGrab, speedPoints(s.grabPts * k, v)); any = true; }
    const sp = spinTrick(halves);
    if (sp) { trick(sp, speedPoints(TRICKS[sp].pts * k, v)); any = true; }
    if (!s.popped && s.airT >= 24) trick(T.BIG_AIR, speedPoints((TRICKS[T.BIG_AIR].pts + s.airT * HELD.air) * k, v));
    else if (s.popped && !any) trick(T.OLLIE, speedPoints(TRICKS[T.OLLIE].pts * k, v));
    s.doneFlip = s.doneGrab = s.grabPts = 0;
    if (crooked) dab(s.slide < 0 ? -1 : 1); else if (drifting && v > DRIFT.vMin) landInDrift();
  }

  /** Touch down still holding SLIDE at an angle: carry on drifting. */
  function landInDrift() { startDrift(s, s.slide < 0 ? -1 : 1); s.state = STATE.SLIDE; }

  function airControls(input, steer, pressed) {
    s.airT++;
    // spin: follow the stick, or settle onto the nearest half turn when it is let go
    // it also settles for the landing, and a street that throws you off a crest does not spin you
    const left = (s.vAir - s.gvy + Math.sqrt(Math.max(0, (s.vAir - s.gvy) * (s.vAir - s.gvy) + 2 * G * s.air))) / G;
    spinAir(s, s.popped ? steer : 0, left, s.airT);
    if (s.airT < 7 && !s.popped && s.held > 0 && !(input.btn & BTN.JUMP)) pop(steer, Math.max(0, input.thr / 127)); // a pop just after the lip still counts
    if ((pressed & BTN.TRICK) && !s.trick && !s.doneFlip && !s.grab) startFlip(input.steer, input.thr);
    if (s.trick) {
      const need = TRICKS[s.trick].ticks * (1 - s.flip), have = Math.max(1, left / DT - 4); // a little short of time, the feet hurry
      s.flipT++; s.flip = Math.min(1, s.flip + clamp(need / have, 1, 1.5) / TRICKS[s.trick].ticks);
      if (s.flip >= 1) { s.doneFlip = s.trick; s.trick = 0; s.flip = 0; s.flipT = 0; }
    }
    if ((input.btn & BTN.GRAB) && !s.trick) {
      if (!s.grab && !s.doneGrab) { s.grab = pickGrab(input.steer, input.thr); s.grabT = 0; }
      if (s.grab) s.grabT++;
    } else endGrab();
  }

  // @sec: slide and manual
  /** Finish a drift or manual and pay for it. */
  function endHeld(released = false) {
    if (s.state === STATE.SLIDE) endDrift(s, released, trick);
    else if (s.state === STATE.MANUAL) trick(T.MANUAL, heldPoints(T.MANUAL, s.manT, s.speed));
    else return;
    s.manT = 0; s.bal = s.balV = 0; s.edging = false; s.state = STATE.RIDE;
  }

  function balance(thr) {
    s.manT++;
    // an upside-down pendulum that gets livelier the longer you hold it
    const live = 4 + s.manT * 0.02;
    s.balV += (s.bal * live + thr * 7 - s.balV * 1.2) * DT;
    s.bal += s.balV * DT;
    if (Math.abs(s.bal) < 1) return;
    s.manT = 0; endHeld(); // zero ticks: a lost manual pays nothing
    s.held = 0;
    s.wobble = Math.min(0.9, s.wobble + 0.4); s.vx *= 0.9; s.vz *= 0.9;
  }

  // @sec: riding
  /* a push as hard as f, 0..1: the speed it gives, and how long the stroke takes */
  const shove = (f) => TUNE.kickPow * (f < TUNE.kickMid ? TUNE.kickSoft + (1 - TUNE.kickSoft) * f / TUNE.kickMid : 1 + (TUNE.kickHard - 1) * (f - TUNE.kickMid) / (1 - TUNE.kickMid));
  const strokeTicks = (f) => TUNE.kickShort + (TUNE.kickLong - TUNE.kickShort) * f * (TUNE.kickBend + (1 - TUNE.kickBend) * f);
  function ride(input, steer, thr, pressed, force) { // force: how hard a push button or swipe was, -1..1
    const saved = handDown(), btn = saved ? input.btn & ~BTN.JUMP : input.btn, wet = s.wetness, slideHeld = saved || (btn & BTN.SLIDE) !== 0; // the hand holds the slide, and nobody pops off one hand
    if (!slideHeld) s.spent = 0; else if (s.spent > 1) { s.spent--; steer = 0; } // a spin just came round with the slide still held: roll straight a moment, and no new slide until it is let go
    let dx = cos(s.h), dz = sin(s.h), along = s.vx * dx + s.vz * dz;

    // standing still: a foot is down, so hills do not roll you away until you push
    if (s.state === STATE.STOPPED || s.state === STATE.BLOCKING) {
      s.vx = s.vz = 0; along = 0; s.wobble = 0; s.tuck = approach(s.tuck, 0, 0.1);
      if (thr > 0.05 || (pressed & BTN.GRAB) || (btn & BTN.BOOST && s.boost > 0.05)) { s.state = STATE.RIDE; s.gesture = 0; s.kickT = 0; }
      else {
        if (steer) { s.gesture = 0; s.state = STATE.STOPPED; }
        s.h = wrap(s.h + steer * 2.4 * DT); s.lean = s.carve = 0; s.kick = 0; s.slide = 0; s.boosting = s.meter = false; s.held = 0; s.crouch = 0;
        return;
      }
    }

    // start or end a slide or manual
    if (s.state !== STATE.SLIDE) s.edging = false;
    if (s.edging) { // it grips again as you ease off; SLIDE throws it into a real one from here
      const dir = s.spent ? 0 : wantsDrift(input, steer, thr, along, s.carve);
      if (dir) { noteSwing(s, steer); s.edging = false; if (dir === s.slideDir) throwBoard(s, dir); else { endHeld(); startDrift(s, dir); s.state = STATE.SLIDE; } } // the same slide, thrown on, or another
      else if (along < DRIFT.vEnd || (s.load < 1 && Math.abs(s.slide) < 0.05) || s.carve * s.slideDir <= 0) { endHeld(s.chargeLvl > 0); s.edging = false; }
    } else if (s.state === STATE.SLIDE) {
      lateFlick(s, steer);
      if ((s.letGo && (pressed & BTN.SLIDE)) || (slideHeld && pulledBack(s, steer))) { if (!catchSpin(s, steer)) s.spun = false; }
      const back = slideHeld ? swungBack(s, steer) : 0;
      if (back) { // a pendulum: the held board is thrown back the way it came
        if (Math.abs(s.slide) > 0.5) trick(T.PENDULUM, slidePoints(TRICKS[T.PENDULUM].pts, s.speed));
        if (s.hung && back === s.slideDir) throwBack(s, back); else { endHeld(); s.snap = back * SWING.back; startDrift(s, back); s.state = STATE.SLIDE; }
      }
      if (!slideHeld && !s.letGo && inSwing(s)) letGo(s); // still swinging: the board comes round first
      const caught = Math.abs(s.slide) < 0.35 && s.slideV * s.slide <= 0 && !(s.letGo && steer * s.slideDir > 0.5 && s.slideV * s.slideDir > 2.5 && Math.abs(s.turned) < 2); // kept over, it goes round once more
      if (along < DRIFT.vEnd || (s.letGo ? caught : !slideHeld) || (s.turned !== 0 && caught && !s.more && !s.hung)) { s.spent = slideHeld ? 30 : 0; endHeld(!slideHeld); }
    } else {
      const dir = s.spent ? 0 : wantsDrift(input, steer, thr, along, s.carve);
      if (dir) { noteSwing(s, steer); endHeld(); startDrift(s, dir); s.state = STATE.SLIDE; }
    }
    if (s.state === STATE.RIDE && (btn & BTN.TRICK) && !(btn & BTN.JUMP) && along > 2) {
      s.state = STATE.MANUAL; s.manT = 0; s.bal = s.fakie ? 0.12 : -0.12; s.balV = 0;
    } else if (s.state === STATE.MANUAL) { if (!(btn & BTN.TRICK) || along < 1) { endHeld(); } else balance(thr); }
    if (s.state !== STATE.SLIDE || s.edging) windUp(s, steer);
    const manual = s.state === STATE.MANUAL;

    // carve: the lean follows the stick, the turn follows the lean, and grip caps it
    const grip = (1 - 0.35 * s.light) * (TUNE.carve + (TUNE.carveWet - TUNE.carve) * wet) * (s.onRoad ? 1 : 0.6) * (manual ? 0.5 : 1) * stick(s);
    const curve = steer * (0.45 + 0.55 * Math.abs(steer));
    s.carve += ((s.state === STATE.SLIDE && !s.edging ? 0 : curve) - s.carve) * TUNE.leanRate;
    const sp = Math.max(along, 0.1), ask = Math.abs(s.carve) * Math.min(TUNE.turnMax * sp, TUNE.edge); // the sideways force this lean needs at this speed
    s.load = s.state === STATE.SLIDE && !s.edging ? 0 : ask / grip;
    if (s.load > 1 && s.state === STATE.RIDE && along > DRIFT.vMin && s.onRoad) { startDrift(s, s.carve < 0 ? -1 : 1, true); s.edging = true; s.state = STATE.SLIDE; }
    const sliding = s.state === STATE.SLIDE;
    let turn = (s.carve < 0 ? -1 : 1) * Math.min(ask, grip) / sp;
    let scrub = 0;
    if (s.edging) scrub = edgeDrift(s, s.load, along, turn); else if (sliding) { const d = holdDrift(s, steer, saved ? 1 : thr, along, wet); turn = d.turn; scrub = d.scrub; if (saved) { scrub += TUNE.dabDrag; s.holdT = Math.min(s.holdT, 8); s.driftPts = s.charge = s.chargeLvl = s.peak = 0; s.style = 2; } } else turn += recoverDrift(s, along) / DT;
    s.wt += ((sliding && !s.edging ? s.slideDir * clamp(0.6 + 0.4 * steer * s.slideDir, 0, 1) * (s.letGo ? 0 : 1) : 0.6 * steer) - s.wt) * 0.25;
    if (s.onRoad && s.node < 0 && along > 1) { // stick near centre: ease onto the street's direction. In a drift this works while you countersteer, so a held drift follows the street
      const free = sliding && !s.edging ? clamp(-steer * s.slideDir, 0, 1) : 1 - Math.min(1, Math.abs(steer) * 3), side = dx * u.tx + dz * u.tz < 0 ? -1 : 1, cross = (dx * u.tz - dz * u.tx) * side;
      turn += clamp(cross, -0.5, 0.5) * TUNE.assist * free;
      const edgeIn = clamp(Math.abs(u.lat) - (u.halfW - 1.2), 0, 1.2) * free; // and away from the kerb
      if (edgeIn > 0) { // u.lat is to the right of travel along (tx, tz); side turns that into the rider's own right
        const rider = u.lat * side > 0 ? 1 : -1;
        turn -= rider * edgeIn * 0.5 * Math.min(1, 8 / sp);
      }
    }

    if (s.wasted > 0 && !(sliding && s.holdT <= SWING.wait)) { // thrown harder than planted wheels let through
      const k = 1 - SWING.waste * Math.max(0, s.wasted - 2); s.vx *= k; s.vz *= k; along *= k; if (s.sit < 0.5) s.wobble = Math.min(0.9, s.wobble + SWING.wasteWob * Math.max(0, s.wasted - 2) * clamp((along - 12) / 10, 0, 1)); s.wasted = 0;
    }

    // speed wobble
    const vw = TUNE.wob + (TUNE.wobWet - TUNE.wob) * wet + TUNE.wobTuck * s.tuck;
    const loose = !sliding || s.edging ? 0 : s.sit > 1.5 ? 1e9 : (TUNE.wob + (TUNE.wobWet - TUNE.wob) * wet) + TUNE.wobSquat * Math.min(s.sit, 1); // standing up it is all balance; a squat holds much faster; with a hand down nothing shakes it
    if (loose && along > loose) s.wobble += (along - loose) * TUNE.wobSlide * (1 + 2 * s.light) * DT; // and rising fast is the shakiest moment
    else if (along > vw && !sliding) s.wobble += (along - vw) * 0.05 * (1 + Math.abs(s.carve)) * DT;
    else s.wobble = Math.max(0, s.wobble - (sliding ? 2 : 0.6) * DT);
    s.wobPh = wrap(s.wobPh + 38 * DT);
    if (s.wobble > 0.15) turn += sin(s.wobPh) * s.wobble * 0.9;
    if (s.wobble >= 1) { if (dab(Math.abs(s.carve) > 0.05 ? (s.carve < 0 ? -1 : 1) : sin(s.wobPh) < 0 ? -1 : 1)) { along = s.vx * dx + s.vz * dz; turn = 0; } else { bail(BAIL.WOBBLE); return; } }

    s.lean = atan(turn * along / G);
    s.h = wrap(s.h + turn * DT);
    // the wheels carry most of the speed round with the board; the rest is left as sideways slip (more of it in the wet), which then fades
    const slip = sliding ? 0 : s.onRoad ? 0.15 + 0.3 * wet : 0.5, keep = s.onRoad ? 0.84 + 0.06 * wet : 0.9;
    const side = (-s.vx * dz + s.vz * dx - along * turn * DT * slip) * keep; // + to the right
    dx = cos(s.h); dz = sin(s.h);

    // forces along the board
    const down = u.ny * (u.nx * dx + u.nz * dz) * G; // gravity along the heading, + downhill
    const crouched = thr > 0.2 && thr <= TUNE.kickThr; // short of a push it can only mean getting low, so that works at any speed and through a carve
    const wantTuck = !manual && (crouched ? along > 1.5 : thr > 0.2 && along > TUNE.tuckFrom && (sliding || Math.abs(s.carve) < 0.7)) ? clamp((s.low - TUNE.tuckLow) / (TUNE.tuckFull - TUNE.tuckLow), 0, 1) : 0; // leaning forward, then a crouch, then the tuck: any height can be held
    s.tuck = approach(s.tuck, wantTuck, 0.08);
    let a = down;
    const canPush = along < TUNE.kickTop && !sliding && !manual && !(btn & BTN.JUMP), canKick = canPush && thr > TUNE.kickThr;
    // a push is one shove, all of it in a tenth of a second: at once on a tap of the stick or the button, then again and again while the stick is held
    const button = (pressed & BTN.GRAB) !== 0, tap = button || (thr > TUNE.kickThr && !s.leaning); s.leaning = thr > TUNE.kickThr;
    const hard = button || (s.kickT > 0 && (btn & BTN.GRAB)) ? (force > 0 ? clamp(force / TUNE.kickFull, 0.01, 1) : TUNE.kickMid) : 0;
    if (tap && canPush) s.kickN = hard || TUNE.kickMid; // one asked for in mid-stroke waits for the foot to come off the street
    if ((canKick || s.kickN > 0) && canPush && (s.kickT === 0 || (s.kickN > 0 && s.kick === 0) || (s.kickN > 0 && s.kick >= TUNE.leave))) {
      s.kickT = 0; s.foot = s.fakie ? s.stance : -s.stance; s.kickF = s.kickN || TUNE.kickMid; s.kickN = s.kickV = s.kick = 0;
    }
    if (s.kickT > 0 || s.kickF > 0) {
      const grew = s.kickT > 0 && s.kick > 0 && s.kick < TUNE.leave && hard > s.kickF, had = grew ? shove(s.kickF) : 0; if (grew) s.kickF = hard; // the swipe is still going, so the foot stays on the street and pushes on
      const was = s.kick, len = strokeTicks(s.kickF); s.kickT++;
      s.kick = s.kickT === 1 ? 1 / len : s.kick > 0 && s.kick + 1 / len < 1 ? s.kick + 1 / len : 0; // only ever forward, slower the longer the stroke is
      if ((btn & BTN.GRAB) && was < TUNE.leave && s.kickT < TUNE.kickHeld) s.kick = Math.min(s.kick, TUNE.leave - 0.02); // and does not lift before the thumb does
      const room = () => Math.max(0, (TUNE.kickTop - along) * TUNE.kickNear);
      if (sliding || manual) s.kickV = 0;
      else if (was < TUNE.plant && s.kick >= TUNE.plant) { s.kickV = Math.min(shove(s.kickF), room()); emit(EV.PUSH, along, s.kickF); } // the foot lands: the shove is strongest at first and gone by the time it leaves the street
      else if (grew && was >= TUNE.plant) s.kickV = Math.min(s.kickV + shove(s.kickF) - had, room());
      if (s.kickV > 0) { const left = s.kick > 0 ? Math.max(1, (TUNE.leave - s.kick) * len) : 1, dv = left <= 1.5 ? s.kickV : s.kickV * 2 / (left + 1); a += dv / DT; s.kickV -= dv; }
      if (s.kick === 0 && (!canKick || s.kickT >= TUNE.kickEvery)) { s.kickT = 0; s.kick = s.kickF = 0; }
    } else s.kick = 0;
    s.boosting = (btn & BTN.BOOST) !== 0 && s.boost > 0 && !sliding && (s.meter || s.boost > 0.05);
    s.meter = s.boosting;
    if (s.burst > 0 && (!sliding || s.edging)) { s.burst--; s.boosting = true; a += burstPush(along); }
    if (s.meter) { a += TUNE.boostAcc; s.boost = Math.max(0, s.boost - TUNE.boostUse * DT); } else s.boost = Math.min(1, s.boost + TUNE.boostRegen * DT);
    s.airbrake = approach(s.airbrake, sliding || manual ? 0 : clamp((-thr - TUNE.teeFrom) / (TUNE.teeFull - TUNE.teeFrom), 0, 1), sliding ? TUNE.teeDrop : TUNE.teeRate); // a slide is slowed by its wheels alone
    let resist = (world.real ? REAL.roll : TUNE.roll) + (s.onRoad ? 0 : TUNE.offRoll) + (TUNE.drag + ((world.real ? REAL.tuck : TUNE.dragTuck) - TUNE.drag) * s.tuck + (TUNE.dragTee - TUNE.drag) * s.airbrake) * along * along + (sliding ? 0 : 0.1 * grip * Math.abs(s.carve) * Math.min(1, sp / 8));
    if (thr < -TUNE.tall && !manual && !sliding) resist += (-thr - TUNE.tall) / (1 - TUNE.tall) * (TUNE.brake + (TUNE.brakeWet - TUNE.brake) * wet) * (1 - (1 - TUNE.brakeLeft) * clamp((along - TUNE.brakeSlow) / (TUNE.brakeFast - TUNE.brakeSlow), 0, 1));
    resist += scrub;
    along += a * DT;
    along = along > 0 ? Math.max(0, along - resist * DT) : 0; // no rolling backwards: a foot goes down
    if (along > TUNE.vMax) along = TUNE.vMax;
    if (thr > 0.3 && canKick && along < 1.2) along = Math.min(1.2, along + 3 * DT); // too steep to skate: walk it up
    s.vx = along * dx - side * dz; s.vz = along * dz + side * dx;
    if (along < 0.3 && !canKick && s.kickT === 0 && !s.boosting && down < 0.3 + (thr < 0 ? 9 : 0)) { endHeld(); s.state = STATE.STOPPED; s.vx = s.vz = 0; s.slide = 0; s.kick = 0; s.kickT = 0; }

    // crouch and pop
    if (s.state === STATE.STOPPED) return;
    if (btn & BTN.JUMP) {
      s.held++; s.crouch = Math.min(1, s.held / TUNE.popTicks);
      if (pressed & BTN.TRICK) { pop(steer); startFlip(input.steer, input.thr); }
    } else if (s.held > 0 || s.popBuf > 0) { s.popBuf = 0; pop(steer, Math.max(0, thr)); }
  }

  // @sec: crashes
  function lyingDown(pressed) {
    const v = Math.sqrt(s.vx * s.vx + s.vz * s.vz), k = v > 0 ? Math.max(0, v - 7 * DT) / v : 0;
    if (s.air <= 0) { s.vx *= k; s.vz *= k; }
    s.downT++;
    if (s.air > 0) return;
    if (s.downT >= TUNE.bailTicks || (s.downT >= TUNE.bailSkip && (pressed & BTN.JUMP))) {
      meet(); if (hit.wedged) { respawn(); return; } // only out of a wall is anybody moved; everywhere else they get up where they lie
      const f = cos(s.h) * u.tx + sin(s.h) * u.tz < 0 ? -1 : 1;
      resetMotion(); s.safeT = TUNE.safeTicks; if (s.onRoad) s.h = atan2(u.tz * f, u.tx * f); s.vx = s.vz = 0; s.state = STATE.STOPPED;
    }
  }

  /** Houses, parked cars, barriers and trees where they are solid (world/hard.js). */
  function meet(ox = s.x, oz = s.z) { bump(world, ox, oz, s.x, s.z, TUNE.r, hit, s.y, s.air); }
  function walls(ox, oz) {
    meet(ox, oz);
    if (hit.wedged) { s.x = ox; s.z = oz; s.vx = s.vz = 0; return; }
    if (!hit.hits) return;
    s.x = hit.x; s.z = hit.z;
    const vn = s.vx * hit.nx + s.vz * hit.nz;
    if (vn >= 0) return;
    s.vx -= vn * hit.nx * 1.15; s.vz -= vn * hit.nz * 1.15;
    if (-vn > 0.5) emit(EV.WALL_HIT, -vn, 0);
    if (-vn > TUNE.bailWall) { bail(BAIL.WALL); return; }
    // turn along the wall so the board does not keep grinding into it
    const dx = cos(s.h), dz = sin(s.h); let tx = -hit.nz, tz = hit.nx;
    if (tx * dx + tz * dz < 0) { tx = -tx; tz = -tz; }
    if (s.state !== STATE.AIR) s.h = wrap(s.h + (dx * tz - dz * tx) * 0.25);
  }

  function traffic(cars) {
    if (s.carT > 0) s.carT--;
    if (s.missT > 0) s.missT--;
    if (s.safeT > 1) s.safeT--;
    if (s.state === STATE.BAIL) return; // cars pass over a rider who is down, so one crash does not become a chain of them
    if (!cars || !cars.n) { s.safeT = s.safeT > 1 ? s.safeT : 0; return; }
    if (s.air > 1.5) return;
    nearestCar(cars, s.x, s.z, TUNE.r, s.vx, s.vz, near);
    if (s.safeT > 0) { if (s.safeT === 1 && (near.i < 0 || near.gap > 0.3)) s.safeT = 0; return; } // never ends inside a car
    if (near.i < 0) return;
    if (near.gap < 0) {
      s.x -= near.nx * near.gap; s.z -= near.nz * near.gap;
      if (near.rel <= 0) return;
      s.vx += near.nx * near.rel * 1.1; s.vz += near.nz * near.rel * 1.1;
      if (s.carT === 0) emit(EV.CAR_HIT, near.rel, cars.id[near.i]);
      s.carT = 30; s.missT = 90;
      if (near.rel > TUNE.bailCar) bail(BAIL.CAR);
      else if (s.state === STATE.STOPPED || s.state === STATE.BLOCKING) { s.state = STATE.RIDE; s.gesture = 0; }
    } else if (near.gap < 0.9 && s.missT === 0 && s.speed > 6) {
      const i = near.i, rvx = s.vx - cars.speed[i] * cos(cars.h[i]), rvz = s.vz - cars.speed[i] * sin(cars.h[i]);
      if (rvx * rvx + rvz * rvz > 36) { s.missT = 90; trick(T.NEAR_MISS, speedPoints(TRICKS[T.NEAR_MISS].pts, s.speed)); }
    }
  }

  // @sec: tick
  /** One 60 Hz tick. input and env as in CONTRACTS sections 5 and 6; emitFn(type, a, b) gets the events. */
  function step(input, env, emitFn = none) {
    emit = emitFn;
    tick(input, env);
    announce(emit, s);
    emit = none;
  }

  function tick(input, env) {
    const steer = clamp(input.steer, -127, 127) / 127, force = clamp(input.thr, -127, 127) / 127, thr = (input.btn & BTN.GRAB) && s.kickF + (input.btn & ~s.btn & BTN.GRAB) > 0 && s.state !== STATE.AIR ? Math.min(0, force) : force, pressed = input.btn & ~s.btn; // on a push thr is its strength, not a crouch
    s.btn = input.btn;
    if (pressed & BTN.HORN) emit(EV.HORN, -1, 0);
    if (pressed & BTN.RESPAWN) { respawn(); return; }

    if (env && env.wetMinute != null) world.minute = env.wetMinute;
    readSurface(world, s, u); soak(s, u);
    const flying = s.state === STATE.AIR, was = s.low; if (s.dabT > 0) s.dabT--; if (s.dab > 0 && !handDown()) s.dab = approach(s.dab, 0, 0.08);
    s.low += ((handDown() ? 1 : clamp(thr * 1.25, -1, 1)) - s.low) * TUNE.crouchRate;
    s.press = Math.max(s.press * TUNE.lightKeep, s.state === STATE.SLIDE && s.holdT > 20 ? clamp((s.low - was) * TUNE.lightFrom, 0, 1) : 0);
    s.light = Math.max(s.light * TUNE.lightKeep, clamp((Math.max(was, 0) - Math.max(s.low, 0)) * TUNE.lightFrom, 0, 1));
    if (s.state === STATE.BAIL) lyingDown(pressed);
    else if (flying) airControls(input, steer, pressed);
    else ride(input, steer, thr, pressed, force);
    if (s.state === STATE.AIR && s.airT > 6) { // JUMP in the air: crouch for the landing; let go just before it and the pop waits for the ground
      if (input.btn & BTN.JUMP) s.held = 1; else if (s.held > 0) { s.held = 0; s.popBuf = 8; }
    }
    if (s.popBuf > 0 && s.state === STATE.AIR) s.popBuf--;

    const ox = s.x, oz = s.z;
    s.x += s.vx * DT; s.z += s.vz * DT;
    if (s.state !== STATE.STOPPED && s.state !== STATE.BLOCKING) walls(ox, oz);
    traffic(env && env.cars);

    readSurface(world, s, u);
    s.speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
    if (s.state === STATE.AIR) { const hitV = airStep(s, u); if (hitV >= 0) land(hitV); }
    else if (s.state === STATE.BAIL && s.air > 0) airStep(s, u);
    else if (groundStep(s, u) && s.state !== STATE.BAIL) { leaveGround(false); emit(EV.JUMP, s.vAir - s.gvy, 1); }
    if (!s.onRoad && u.y < 0.2 && s.state !== STATE.AIR) { respawn(); return; } // the bay

    s.speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
    const dx = cos(s.h), dz = sin(s.h), slope = s.state === STATE.AIR ? s.pitch * 0.97 : atan(groundVy(u, dx, dz));
    s.pitch += (slope - s.pitch) * 0.25;
    s.yaw = wrap(s.h + s.slide + s.spin + (s.fakie ? PI : 0));
  }

  /** Called by the blocking mode: 1 palm, 2 finger, 0 stop. Only works while standing still; pushing off or turning ends it. */
  function block(gesture) {
    if (gesture && (s.state === STATE.STOPPED || s.state === STATE.BLOCKING)) { s.state = STATE.BLOCKING; s.gesture = gesture; return true; }
    if (!gesture && s.state === STATE.BLOCKING) { s.state = STATE.STOPPED; s.gesture = 0; }
    return false;
  }

  /** Fill the boost meter by v (modes hand it out). */
  function addBoost(v) { s.boost = clamp(s.boost + v, 0, 1); }

  return { kind, s, place, step, block, addBoost, ...persistence(s, KEYS) };
}
