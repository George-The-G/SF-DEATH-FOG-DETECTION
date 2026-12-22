/* Skater physics at life size: 60 Hz, true metres and m/s. No DOM, no three.js, deterministic (docs/game/CONTRACTS.md sections 3 and 6).
   createBody(world, kind) is the entry point for every controllable body; 'bus' and 'car' come from vehicle.js.

   How it plays
     SLIDE     hold and steer: drift, the main way to corner, score and gain speed (drift.js)
     forward   kick pushes up to about 9 m/s, above that a tuck: less air drag and steadier at speed
     back      foot brake
     steer     carve; turning is limited by tyre grip, so fast means wide. From a standstill it pivots.
     JUMP      hold to crouch, let go to ollie; a longer hold pops higher. Fast crossings launch you without it.
     TRICK     in the air (or while crouched): a flip picked by the stick. On the ground, held: a manual, balanced with forward and back.
     GRAB      in the air, held: a grab picked by the stick
     steer in the air spins; let go of the stick and the board settles onto the nearest half turn
     BOOST     spends the boost meter, which drifts and tricks fill */
import { PI, cos, sin, atan, atan2, clamp, wrap } from '../core/dmath.js';
import { DT, STATE, BTN, EV } from '../core/const.js';
import {
  G, BAIL, approach, persistence, announce, newSurface, readSurface, soak, groundVy, groundStep, airStep, nearestCar,
} from './body.js';
import { DRIFT, driftState, clearDrift, wantsDrift, startDrift, holdDrift, recoverDrift, burstPush, endDrift } from './drift.js';
import { T, TRICKS, pickFlip, pickGrab, spinTrick, heldPoints, speedPoints } from './tricks.js';
import { createVehicle } from './vehicle.js';

export { STATE, BTN, EV };
export { BAIL };

export const TUNE = {
  r: 0.35,                                           // collision radius
  kickEvery: 42, kickLen: 16, kickAcc: 5.2, kickTop: 9.5, // ticks between kicks, ticks a kick lasts, m/s2 at a standstill, speed where kicking stops helping
  roll: 0.12, drag: 0.0038, dragTuck: 0.0019,        // rolling resistance m/s2; air drag per metre, upright and tucked
  offRoll: 1.6,                                      // extra resistance off the street (m/s2)
  vMax: 33,                                          // hard cap (m/s), about 74 mph
  brake: 4.2, brakeWet: 2.4,
  carve: 11, carveWet: 7.5, turnMax: 2.8, leanRate: 0.14, // sideways grip (m/s2), top turn rate (rad/s), how fast lean follows the stick per tick
  assist: 1.3,                                       // how firmly a centred stick lines you up with the street (1/s)
  popMin: 2.6, popMax: 4.3, popTicks: 28,            // take-off speed for a tap and a full crouch, ticks to full
  spinRate: 8, spinAcc: 0.12,                        // air spin (rad/s) and how fast it follows the stick
  wob: 19, wobWet: 12, wobTuck: 5,                   // speed where wobble starts, dry and soaked, and what a tuck adds
  boostAcc: 4.5, boostUse: 0.4, boostRegen: 0.012,   // m/s2, meter per second
  bailWall: 7.5, bailCar: 4, bailDrop: 9.5,          // closing speed (m/s) that knocks you down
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
  ...driftState(), // slide = drift angle (radians, + right), charge, chargeLvl, burst, driftPts
  flip: 0,       // 0..1 progress of the current flip
  grab: 0,       // grab id while one is held
  kick: 0,       // 0..1 through a push stroke, 0 when not pushing
  tuck: 0,       // 0..1
  crouch: 0,     // 0..1 ollie charge
  bal: 0,        // manual balance, -1 (too far back) .. 1 (nose down)
  wobble: 0,     // 0..1, falls at 1
  fakie: false,  // riding backwards after an odd half turn
  gesture: 0,    // while blocking: 1 palm, 2 finger
  boosting: false, meter: false, // boost of any kind; from the meter
  carve: 0,      // the stick after smoothing, -1..1
  wetness: 0, gvy: 0, btn: 0, toldState: STATE.STOPPED, toldBoost: false, kickT: 0, held: 0, spinV: 0, airT: 0, flipT: 0, grabT: 0, doneFlip: 0, doneGrab: 0, grabPts: 0,
  popped: false, balV: 0, manT: 0, wobPh: 0, downT: 0, popBuf: 0, missT: 0, carT: 0,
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
    s.air = s.vAir = s.gvy = 0; s.lean = s.carve = 0; s.spin = s.spinV = 0; clearDrift(s); s.trick = 0; s.flip = s.flipT = 0; s.grab = s.grabT = 0;
    s.doneFlip = s.doneGrab = s.grabPts = 0; s.kick = s.kickT = s.tuck = s.crouch = s.held = 0; s.bal = s.balV = 0; s.manT = 0; s.wobble = 0;
    s.airT = s.downT = s.popBuf = 0; s.popped = false; s.gesture = 0; s.boosting = s.meter = false; s.fakie = false;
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

  function trick(id, pts) {
    if (pts <= 0) return;
    emit(EV.TRICK, id, pts);
    s.boost = Math.min(1, s.boost + pts / 2500);
  }

  // @sec: air and landing
  function leaveGround(popped) {
    endHeld();
    s.state = STATE.AIR; s.airT = 0; s.spin = s.slide; s.spinV = 0; s.popped = popped; s.slide = 0; // a drift angle carries into the air
    s.kick = 0; s.boosting = s.meter = false;
    s.trick = 0; s.flip = s.flipT = 0; s.doneFlip = 0; s.doneGrab = 0; s.grabPts = 0;
  }

  function pop(steer) {
    const c = clamp(s.held / TUNE.popTicks, 0, 1);
    if (s.state !== STATE.AIR) leaveGround(true); else s.popped = true;
    const up = TUNE.popMin + (TUNE.popMax - TUNE.popMin) * c;
    s.vAir = Math.max(s.vAir, s.gvy) + up;
    s.spinV = steer * TUNE.spinRate * 0.45; // a stick held at take-off is wind-up
    s.held = 0; s.crouch = 0;
    emit(EV.JUMP, up, 0);
  }

  function startFlip(steer, thr) { s.trick = pickFlip(steer, thr); s.flipT = 0; s.flip = 0; }

  /** Close a grab: its points wait for the landing. */
  function endGrab() {
    if (!s.grab) return;
    if (s.grabT >= 8) { s.doneGrab = s.grab; s.grabPts += TRICKS[s.grab].pts + s.grabT * 6; }
    s.grab = 0; s.grabT = 0;
  }

  function land(impact) {
    const halves = Math.round(s.spin / PI), rest = s.spin - halves * PI, off = Math.abs(rest), drifting = (s.btn & BTN.SLIDE) !== 0 && off > 0.12;
    const flipping = s.trick !== 0, grabbing = s.grab !== 0, v = s.speed;
    if (impact > TUNE.bailDrop || off > 0.95 || (flipping && s.flip < 0.8)) { bail(BAIL.LANDING); return; }
    const sketchy = (off > 0.4 && !drifting) || flipping || grabbing || impact > 7;
    if (flipping) s.doneFlip = s.trick;
    endGrab();
    if (halves & 1) s.fakie = !s.fakie;
    s.state = STATE.RIDE; s.slide = rest; s.spin = 0; s.spinV = 0; s.trick = 0; s.flip = 0; s.flipT = 0;
    emit(EV.LAND, impact, sketchy ? 0 : 1);
    const k = sketchy ? 0.5 : 1;
    if (sketchy) { s.wobble = Math.min(0.9, s.wobble + 0.35); s.vx *= 0.88; s.vz *= 0.88; }
    let any = false;
    if (s.doneFlip) { trick(s.doneFlip, speedPoints(TRICKS[s.doneFlip].pts * k, v)); any = true; }
    if (s.doneGrab) { trick(s.doneGrab, speedPoints(s.grabPts * k, v)); any = true; }
    const sp = spinTrick(halves);
    if (sp) { trick(sp, speedPoints(TRICKS[sp].pts * k, v)); any = true; }
    if (!s.popped && s.airT >= 24) trick(T.BIG_AIR, speedPoints((TRICKS[T.BIG_AIR].pts + s.airT * 4) * k, v));
    else if (s.popped && !any) trick(T.OLLIE, speedPoints(TRICKS[T.OLLIE].pts * k, v));
    s.doneFlip = s.doneGrab = s.grabPts = 0;
    if (drifting && v > DRIFT.vMin) landInDrift();
  }

  /** Touch down still holding SLIDE at an angle: carry on drifting. */
  function landInDrift() { startDrift(s, s.slide < 0 ? -1 : 1); s.state = STATE.SLIDE; }

  function airControls(input, steer, pressed) {
    s.airT++;
    // spin: follow the stick, or settle onto the nearest half turn when it is let go
    // it also settles for the landing, and a street that throws you off a crest does not spin you
    const halves = Math.round(s.spin / PI), left = (s.vAir - s.gvy + Math.sqrt(Math.max(0, (s.vAir - s.gvy) * (s.vAir - s.gvy) + 2 * G * s.air))) / G;
    const free = steer !== 0 && s.popped && left > 0.22;
    const want = free ? steer * TUNE.spinRate : clamp((halves * PI - s.spin) * 9, -TUNE.spinRate, TUNE.spinRate);
    s.spinV += (want - s.spinV) * (free ? TUNE.spinAcc : 0.3);
    s.spin += s.spinV * DT;
    if (s.airT < 7 && !s.popped && s.held > 0 && !(input.btn & BTN.JUMP)) pop(steer); // a pop just after the lip still counts
    if ((pressed & BTN.TRICK) && !s.trick && !s.doneFlip && !s.grab) startFlip(input.steer, input.thr);
    if (s.trick) {
      s.flipT++; s.flip = Math.min(1, s.flipT / TRICKS[s.trick].ticks);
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
    s.manT = 0; s.bal = s.balV = 0; s.state = STATE.RIDE;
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
  function ride(input, steer, thr, pressed) {
    const btn = input.btn, wet = s.wetness, slideHeld = (btn & BTN.SLIDE) !== 0;
    let dx = cos(s.h), dz = sin(s.h), along = s.vx * dx + s.vz * dz;

    // standing still: a foot is down, so hills do not roll you away until you push
    if (s.state === STATE.STOPPED || s.state === STATE.BLOCKING) {
      s.vx = s.vz = 0; along = 0; s.wobble = 0; s.tuck = approach(s.tuck, 0, 0.1);
      if (thr > 0.05 || (btn & BTN.BOOST && s.boost > 0.05)) { s.state = STATE.RIDE; s.gesture = 0; s.kickT = 0; }
      else {
        if (steer) { s.gesture = 0; s.state = STATE.STOPPED; }
        s.h = wrap(s.h + steer * 2.4 * DT); s.lean = s.carve = 0; s.kick = 0; s.slide = 0; s.boosting = s.meter = false; s.held = 0; s.crouch = 0;
        return;
      }
    }

    // start or end a slide or manual
    if (s.state === STATE.SLIDE) { if (!slideHeld || along < DRIFT.vEnd) endHeld(!slideHeld); } else {
      const dir = wantsDrift(input, steer, thr, along, s.carve);
      if (dir) { endHeld(); startDrift(s, dir); s.state = STATE.SLIDE; }
    }
    if (s.state === STATE.RIDE && (btn & BTN.TRICK) && !(btn & BTN.JUMP) && along > 2) {
      s.state = STATE.MANUAL; s.manT = 0; s.bal = s.fakie ? 0.12 : -0.12; s.balV = 0;
    } else if (s.state === STATE.MANUAL) { if (!(btn & BTN.TRICK) || along < 1) { endHeld(); } else balance(thr); }
    const sliding = s.state === STATE.SLIDE, manual = s.state === STATE.MANUAL;

    // carve: the lean follows the stick, the turn follows the lean, and grip caps it
    const grip = (TUNE.carve + (TUNE.carveWet - TUNE.carve) * wet) * (s.onRoad ? 1 : 0.6) * (manual ? 0.5 : 1);
    const curve = steer * (0.45 + 0.55 * Math.abs(steer));
    s.carve += ((sliding ? 0 : curve) - s.carve) * TUNE.leanRate;
    const sp = Math.max(along, 0.1);
    let turn = s.carve * Math.min(TUNE.turnMax, grip / sp);
    let scrub = 0;
    if (sliding) { const d = holdDrift(s, steer, thr, along, wet); turn = d.turn; scrub = d.scrub; } else turn += recoverDrift(s, along) / DT;
    if (s.onRoad && s.node < 0 && along > 1) { // stick near centre: ease onto the street's direction. In a drift this works while you countersteer, so a held drift follows the street
      const free = sliding ? clamp(-steer * s.slideDir, 0, 1) : 1 - Math.min(1, Math.abs(steer) * 3), side = dx * u.tx + dz * u.tz < 0 ? -1 : 1, cross = (dx * u.tz - dz * u.tx) * side;
      turn += clamp(cross, -0.5, 0.5) * TUNE.assist * free;
      const edgeIn = clamp(Math.abs(u.lat) - (u.halfW - 1.2), 0, 1.2) * free; // and away from the kerb
      if (edgeIn > 0) { // u.lat is to the right of travel along (tx, tz); side turns that into the rider's own right
        const rider = u.lat * side > 0 ? 1 : -1;
        turn -= rider * edgeIn * 0.5 * Math.min(1, 8 / sp);
      }
    }

    // speed wobble
    const vw = TUNE.wob + (TUNE.wobWet - TUNE.wob) * wet + TUNE.wobTuck * s.tuck;
    if (along > vw && !sliding) s.wobble += (along - vw) * 0.05 * (1 + Math.abs(s.carve)) * DT;
    else s.wobble = Math.max(0, s.wobble - (sliding ? 2 : 0.6) * DT);
    s.wobPh = wrap(s.wobPh + 38 * DT);
    if (s.wobble > 0.15) turn += sin(s.wobPh) * s.wobble * 0.9;
    if (s.wobble >= 1) { bail(BAIL.WOBBLE); return; }

    s.lean = atan(turn * along / G);
    s.h = wrap(s.h + turn * DT);
    // the wheels carry most of the speed round with the board; the rest is left as sideways slip (more of it in the wet), which then fades
    const slip = sliding ? 0 : s.onRoad ? 0.15 + 0.3 * wet : 0.5, keep = s.onRoad ? 0.84 + 0.06 * wet : 0.9;
    const side = (-s.vx * dz + s.vz * dx - along * turn * DT * slip) * keep; // + to the right
    dx = cos(s.h); dz = sin(s.h);

    // forces along the board
    const down = u.ny * (u.nx * dx + u.nz * dz) * G; // gravity along the heading, + downhill
    const wantTuck = thr > 0.2 && along > TUNE.kickTop * 0.8 && !manual && (sliding || Math.abs(s.carve) < 0.7) ? 1 : 0;
    s.tuck = approach(s.tuck, wantTuck, 0.05);
    let a = down;
    const canKick = thr > 0.05 && along < TUNE.kickTop && !sliding && !manual && !(btn & BTN.JUMP);
    if (canKick || s.kickT > 0) {
      if (s.kickT === 0) emit(EV.PUSH, along, 0);
      s.kickT++;
      if (s.kickT <= TUNE.kickLen && canKick) { a += TUNE.kickAcc * thr * (1 - Math.max(along, 0) / TUNE.kickTop); s.kick = s.kickT / TUNE.kickLen; } else s.kick = 0;
      if (s.kickT >= TUNE.kickEvery) s.kickT = 0;
    } else s.kick = 0;
    s.boosting = (btn & BTN.BOOST) !== 0 && s.boost > 0 && !sliding && (s.meter || s.boost > 0.05);
    s.meter = s.boosting;
    if (s.burst > 0 && !sliding) { s.burst--; s.boosting = true; a += burstPush(along); }
    if (s.meter) { a += TUNE.boostAcc; s.boost = Math.max(0, s.boost - TUNE.boostUse * DT); } else s.boost = Math.min(1, s.boost + TUNE.boostRegen * DT);
    let resist = TUNE.roll + (s.onRoad ? 0 : TUNE.offRoll) + (TUNE.drag + (TUNE.dragTuck - TUNE.drag) * s.tuck) * along * along + (sliding ? 0 : 0.1 * grip * Math.abs(s.carve) * Math.min(1, sp / 8));
    if (thr < 0 && !manual && !sliding) resist -= thr * (TUNE.brake + (TUNE.brakeWet - TUNE.brake) * wet);
    resist += scrub;
    along += a * DT;
    along = along > 0 ? Math.max(0, along - resist * DT) : 0; // no rolling backwards: a foot goes down
    if (along > TUNE.vMax) along = TUNE.vMax;
    if (thr > 0.3 && canKick && along < 1.2) along = Math.min(1.2, along + 3 * DT); // too steep to skate: walk it up
    s.vx = along * dx - side * dz; s.vz = along * dz + side * dx;
    if (along < 0.3 && !canKick && !s.boosting && down < 0.3 + (thr < 0 ? 9 : 0)) { endHeld(); s.state = STATE.STOPPED; s.vx = s.vz = 0; s.slide = 0; s.kick = 0; s.kickT = 0; }

    // crouch and pop
    if (s.state === STATE.STOPPED) return;
    if (btn & BTN.JUMP) {
      s.held++; s.crouch = Math.min(1, s.held / TUNE.popTicks);
      if (pressed & BTN.TRICK) { pop(steer); startFlip(input.steer, input.thr); }
    } else if (s.held > 0 || s.popBuf > 0) { s.popBuf = 0; pop(steer); }
  }

  // @sec: crashes
  function lyingDown(pressed) {
    const v = Math.sqrt(s.vx * s.vx + s.vz * s.vz), k = v > 0 ? Math.max(0, v - 7 * DT) / v : 0;
    if (s.air <= 0) { s.vx *= k; s.vz *= k; }
    s.downT++;
    if (s.air > 0) return;
    if (s.downT >= TUNE.bailTicks || (s.downT >= TUNE.bailSkip && (pressed & BTN.JUMP))) {
      if (!s.onRoad) { respawn(); return; }
      const f = cos(s.h) * u.tx + sin(s.h) * u.tz < 0 ? -1 : 1;
      resetMotion(); s.safeT = TUNE.safeTicks; s.h = atan2(u.tz * f, u.tx * f); s.vx = s.vz = 0; s.state = STATE.STOPPED;
    }
  }

  function walls(ox, oz) {
    world.collide(s.x, s.z, TUNE.r, hit);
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
    const steer = clamp(input.steer, -127, 127) / 127, thr = clamp(input.thr, -127, 127) / 127, pressed = input.btn & ~s.btn;
    s.btn = input.btn;
    if (pressed & BTN.HORN) emit(EV.HORN, -1, 0);
    if (pressed & BTN.RESPAWN) { respawn(); return; }

    if (env && env.wetMinute != null) world.minute = env.wetMinute;
    readSurface(world, s, u); soak(s, u);
    const flying = s.state === STATE.AIR;
    if (s.state === STATE.BAIL) lyingDown(pressed);
    else if (flying) airControls(input, steer, pressed);
    else ride(input, steer, thr, pressed);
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
