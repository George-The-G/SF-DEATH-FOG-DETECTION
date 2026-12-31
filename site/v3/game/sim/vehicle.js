/* Drivable bus and car: arcade handling, 60 Hz, true metres and m/s. No DOM, no three.js, deterministic (docs/game/CONTRACTS.md section 3).
   Same interface and state names as the skater (rider.js). forward = gas, back = brake then reverse, SLIDE + steer = drift (drift.js, as on the board), JUMP = hop,
   BOOST = nitro. A crash never ends the run: it costs speed and spins the vehicle. */
import { cos, sin, atan, atan2, clamp, wrap } from '../core/dmath.js';
import { DT, STATE, BTN, EV } from '../core/const.js';
import { G, approach, persistence, announce, newSurface, readSurface, soak, groundVy, groundStep, airStep, nearestCar, KNEES } from './body.js';
import { KERB_M } from '../world/roads.js';
import { DRIFT, driftState, clearDrift, wantsDrift, startDrift, holdDrift, recoverDrift, burstPush, endDrift } from './drift.js';
import { T, TRICKS, speedPoints } from './tricks.js';
import { HELD } from './points.js';

export const VEHICLES = {
  car: {
    halfL: 2.25, halfW: 0.9, circles: [-1.35, 0, 1.35],  // body size, and centres of the collision circles along it
    acc: 6.5, vMax: 36, vRev: 7, brake: 11, drag: 0.0022, roll: 0.25, offRoll: 2.2,
    turnR: 5, grip: 10, gripWet: 6, drift: { ...DRIFT, vMin: 5, turn: 15, turnWet: 11, spring: 80, damp: 14, burstAcc: 7 }, hop: 3.4, boostAcc: 7, bounce: 0.45, spin: 0.5, rollK: 0.012, shove: 0.5, lose: 0.55, plow: 0,
  },
  bus: {
    halfL: 6, halfW: 1.3, circles: [-4.7, -2.35, 0, 2.35, 4.7],
    acc: 2.6, vMax: 21, vRev: 4, brake: 6, drag: 0.002, roll: 0.2, offRoll: 1.8,
    turnR: 9, grip: 5, gripWet: 3.6, drift: { ...DRIFT, vMin: 5, mid: 0.35, into: 0.3, counter: 0.12, check: 0.9, turn: 9, turnWet: 7, spring: 36, damp: 10, burstAcc: 3.5 }, hop: 2.4, boostAcc: 3.2, bounce: 0.15, spin: 0.06, rollK: 0.018, shove: 0.35, lose: 0.6, plow: 9, // shove: share of the impact a parked car gets, lose: what the driver loses of it; plow: m/s from which, on the boost, cars are knocked out of the way (0: never)
  },
};

const newState = () => ({
  x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0, vAir: 0, lean: 0, pitch: 0, onRoad: false, node: -1, edge: -1,
  state: STATE.STOPPED, trick: 0, boost: 0.5,
  yaw: 0, along: 0,         // along: signed speed the way it points (negative = reversing)
  steer: 0, braking: false, boosting: false, meter: false,
  ...driftState(),          // slide, charge, chargeLvl, burst, driftPts: same meaning as on the skater
  wetness: 0, gvy: 0, btn: 0, hasDoors: 0, toldState: STATE.STOPPED, toldBoost: false, yawV: 0, airT: 0, missT: 0, carT: 0,
});

/** createVehicle(world, 'bus' | 'car'): called through createBody. */
export function createVehicle(world, kind) {
  const P = VEHICLES[kind];
  if (!P) throw new Error('createBody: unknown kind ' + kind);
  const s = newState(), KEYS = Object.keys(s), u = newSurface(), hit = { x: 0, z: 0, nx: 0, nz: 0, hits: 0, wedged: false }, near = {};
  const none = () => {};
  const none1 = {}; let emit = none, env1 = none1;

  /** Put the vehicle down at (x, z) facing h, rolling at `speed`. */
  function place(x, z, h, speed = 0) {
    s.x = x; s.z = z; s.h = wrap(h); s.yaw = s.h; s.vx = cos(s.h) * speed; s.vz = sin(s.h) * speed; s.speed = Math.abs(speed); s.along = speed;
    s.air = 0; s.lean = s.pitch = s.steer = s.yawV = 0; s.airT = 0; s.boosting = s.meter = s.braking = false; clearDrift(s);
    world.surface(x, z, cos(s.h), sin(s.h), u);
    s.y = u.y; s.onRoad = !!u.onRoad; s.edge = u.edge; s.node = u.node;
    s.gvy = s.vAir = groundVy(u, s.vx, s.vz);
    s.state = s.speed > 0.3 ? STATE.RIDE : STATE.STOPPED;
  }

  function respawn() {
    const r = world.nearestRoad(s.x, s.z, 400);
    if (r) { const f = cos(s.h) * r.tx + sin(s.h) * r.tz < 0 ? -1 : 1; place(r.x, r.z, atan2(r.tz * f, r.tx * f), 0); } else place(s.x, s.z, s.h, 0);
    emit(EV.RESPAWN, 0, 0);
  }

  function trick(id, pts) {
    if (pts <= 0) return;
    emit(EV.TRICK, id, pts);
    s.boost = Math.min(1, s.boost + pts / 2500);
  }

  function stopDrift(released) {
    if (s.state !== STATE.SLIDE) return;
    endDrift(s, released, trick, P.drift); s.state = STATE.RIDE;
  }

  // @sec: driving
  function drive(steer, thr, btn, pressed) {
    const wet = s.wetness;
    let dx = cos(s.h), dz = sin(s.h), along = s.vx * dx + s.vz * dz, side = -s.vx * dz + s.vz * dx;
    s.steer += (steer - s.steer) * 0.16;
    const grip = (P.grip + (P.gripWet - P.grip) * wet) * (s.onRoad ? 1 : 0.65), v = Math.abs(along);

    if (s.state === STATE.SLIDE) { if (!(btn & BTN.SLIDE) || along < P.drift.vEnd) stopDrift(!(btn & BTN.SLIDE)); } else {
      const dir = wantsDrift({ btn }, steer, thr, along, s.steer, P.drift);
      if (dir) { startDrift(s, dir); s.state = STATE.SLIDE; }
    }
    const sliding = s.state === STATE.SLIDE;

    // turning: a fixed circle when slow, limited by grip when fast; a drift sets its own arc
    let turn = s.steer * Math.min(v / P.turnR, grip / Math.max(v, 1)) * (along < 0 ? -1 : 1), scrub = 0;
    if (sliding) { const d = holdDrift(s, steer, thr, along, wet, P.drift); turn = d.turn; scrub = d.scrub; } else turn += recoverDrift(s, along, P.drift) / DT;
    turn += s.yawV;
    s.yawV *= 0.95; if (Math.abs(s.yawV) < 1e-4) s.yawV = 0;
    s.h = wrap(s.h + turn * DT);
    side = (side - along * turn * DT * (sliding ? 0 : 0.25 + 0.5 * wet) - along * s.yawV * DT * 0.4) * (0.88 + 0.06 * wet);
    dx = cos(s.h); dz = sin(s.h);

    let a = u.ny * (u.nx * dx + u.nz * dz) * G;
    s.braking = thr < 0 && along > 0.5 && !sliding;
    s.boosting = (btn & BTN.BOOST) !== 0 && s.boost > 0 && (s.meter || s.boost > 0.05);
    s.meter = s.boosting;
    if (s.burst > 0 && !sliding) { s.burst--; s.boosting = true; }
    const top = P.vMax * (s.boosting ? 1.3 : 1);
    if (thr > 0) a += along < -0.3 ? P.brake * thr : P.acc * thr * Math.max(0, 1 - along / top);
    else if (thr < 0 && along <= 0.5 && !sliding) a += P.acc * 0.7 * thr * Math.max(0, 1 + along / P.vRev);
    if (s.boosting && !s.meter) a += burstPush(along, P.drift);
    if (s.meter) { a += P.boostAcc * Math.max(0, 1 - along / top); s.boost = Math.max(0, s.boost - 0.4 * DT); } else s.boost = Math.min(1, s.boost + 0.03 * DT);
    let resist = P.roll + (s.onRoad ? 0 : P.offRoll) + P.drag * along * along + scrub;
    if (s.braking) resist -= thr * P.brake * (1 - 0.4 * wet);
    const idle = thr === 0 && !s.boosting;
    if (idle && v < 0.5) { along = 0; side = 0; } // held on the brake when nobody is on the pedals
    else { along += a * DT; along = approach(along, 0, resist * DT); }
    along = clamp(along, -P.vRev * 1.5, P.vMax * 1.35);
    s.vx = along * dx - side * dz; s.vz = along * dz + side * dx;
    if (along === 0 && idle) { stopDrift(false); s.state = STATE.STOPPED; } else if (s.state === STATE.STOPPED) s.state = STATE.RIDE;
    s.lean += (-turn * along * P.rollK - s.lean) * 0.12; // the body rolls out of the turn

    if ((pressed & BTN.JUMP) && P.hop) { takeOff(); s.vAir = Math.max(s.vAir, s.gvy) + P.hop; emit(EV.JUMP, P.hop, 0); }
  }

  function takeOff() { stopDrift(false); s.state = STATE.AIR; s.airT = 0; s.boosting = s.meter = false; s.braking = false; }

  function land(impact) {
    s.state = STATE.RIDE;
    emit(EV.LAND, impact, impact < 7 ? 1 : 0);
    if (impact >= 7) { s.vx *= 0.85; s.vz *= 0.85; }
    if (s.airT >= 48) trick(T.CAR_AIR, speedPoints(TRICKS[T.CAR_AIR].pts + s.airT * HELD.air, s.speed));
  }

  // @sec: crashes
  /** Push off something at body offset `off` with normal (nx, nz) and closing speed vn: bounce and spin. */
  function shove(off, nx, nz, vn) {
    s.vx += nx * vn * (1 + P.bounce); s.vz += nz * vn * (1 + P.bounce);
    const right = -nx * sin(s.h + s.slide) + nz * cos(s.h + s.slide);
    s.yawV = clamp(s.yawV + right * off / P.halfL * Math.min(vn, 12) * P.spin, -4, 4);
  }

  function walls(ox, oz) {
    let worst = 0;
    for (let i = 0; i < P.circles.length; i++) {
      const off = P.circles[i]; let cx = s.x + cos(s.h + s.slide) * off, cz = s.z + sin(s.h + s.slide) * off;
      if (world.hard) { // barriers and trees; a bus rolls along a rail, it does not go through it
        world.hard.push(cx - (s.x - ox), cz - (s.z - oz), cx, cz, P.halfW, hit, s.y, s.air);
        if (hit.hits) { s.x += hit.x - cx; s.z += hit.z - cz; cx = hit.x; cz = hit.z; const vn = -(s.vx * hit.nx + s.vz * hit.nz); if (vn > 0) { shove(off, hit.nx, hit.nz, vn); if (vn > worst) worst = vn; } }
      }
      world.collide(cx, cz, P.halfW, hit, world.walks ? s.y : undefined);
      if (hit.wedged) { s.x = ox; s.z = oz; s.vx *= -0.2; s.vz *= -0.2; return; }
      if (!hit.hits) continue;
      s.x += hit.x - cx; s.z += hit.z - cz;
      const vn = -(s.vx * hit.nx + s.vz * hit.nz);
      if (vn <= 0) continue;
      shove(off, hit.nx, hit.nz, vn);
      if (vn > worst) worst = vn;
    }
    if (worst > 0.8) emit(EV.WALL_HIT, worst, 0);
  }

  /** Fast enough and on the boost, a bus goes through cars (world/parking.js); otherwise it is stopped by them and only shoves. */
  const plowing = (least = P.plow) => !!world.parking && P.plow > 0 && s.speed >= least && (s.boosting || (s.state === STATE.AIR && (s.btn & BTN.BOOST) !== 0 && s.boost > 0));
  function parked() {
    const K = world.parking; if (!K || s.air > 1.5) return; const fast = plowing(), pushing = plowing(1); let worst = 0; // cars that are loose already give way sooner
    for (let i = 0; i < P.circles.length; i++) {
      const off = P.circles[i];
      for (let k = 0; k < 3; k++) { // up to three cars at one spot
        K.closest(s.x + cos(s.h + s.slide) * off, s.z + sin(s.h + s.slide) * off, P.halfW, s.y, near); const c = near.car; if (!c || near.gap >= 0) break;
        const rel = ((c.vx || 0) - s.vx) * near.nx + ((c.vz || 0) - s.vz) * near.nz, nx = near.nx, nz = near.nz, d = -near.gap;
        if (fast || (pushing && c.awake !== undefined)) { let q = c; if (rel > 1.5) { const first = !c.side; q = K.hit(c, s, nx, nz, rel, true, 0); if (first) { s.vx *= 0.97; s.vz *= 0.97; } if (rel > worst) worst = rel; } K.shift(q, -nx, -nz, d); continue; }
        s.x += nx * d; s.z += nz * d; if (rel <= 0) continue;
        if (rel > 0.6) K.hit(c, s, nx, nz, rel, false, P.shove); shove(off, nx, nz, rel * P.lose); if (rel > worst) worst = rel;
      }
    }
    if (worst > 0.8 && s.carT === 0) { emit(EV.WALL_HIT, worst, 0); s.carT = 20; }
  }

  function traffic(cars) {
    if (s.carT > 0) s.carT--;
    if (s.missT > 0) s.missT--;
    if (!cars || !cars.n || s.air > 1.6) return;
    let gap = 1e9, rel2 = 0;
    for (let i = 0; i < P.circles.length; i++) {
      const off = P.circles[i];
      nearestCar(cars, s.x + cos(s.h + s.slide) * off, s.z + sin(s.h + s.slide) * off, P.halfW, s.vx, s.vz, near);
      if (near.i < 0) continue;
      if (near.gap < gap) {
        gap = near.gap; const c = near.i, ax = s.vx - cars.speed[c] * cos(cars.h[c]), az = s.vz - cars.speed[c] * sin(cars.h[c]); rel2 = ax * ax + az * az;
      }
      if (near.gap >= 0) continue;
      if (near.rel > 1.5 && plowing()) { const q = env1.take && env1.take(cars.id[near.i]); if (q) { world.parking.hit(world.parking.adopt(q), s, near.nx, near.nz, near.rel, true, 0); s.vx *= 0.97; s.vz *= 0.97; cars.speed[near.i] = 0; cars.x[near.i] = 1e9; if (s.carT === 0) emit(EV.CAR_HIT, near.rel, q.id); s.carT = 30; s.missT = 90; continue; } }
      s.x -= near.nx * near.gap; s.z -= near.nz * near.gap;
      if (near.rel <= 0) continue;
      shove(off, near.nx, near.nz, near.rel * 0.6);
      if (s.carT === 0) emit(EV.CAR_HIT, near.rel, cars.id[near.i]);
      s.carT = 30; s.missT = 90;
    }
    if (gap > 0 && gap < 0.7 && s.missT === 0 && s.speed > 9 && rel2 > 81) { s.missT = 90; trick(T.NEAR_MISS, speedPoints(TRICKS[T.NEAR_MISS].pts, s.speed)); }
  }

  // @sec: tick
  /** One 60 Hz tick, same arguments as the skater's. */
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

    if (s.state === STATE.AIR) { s.airT++; s.h = wrap(s.h + (s.yawV + steer * 0.8) * DT); } else drive(steer, thr, input.btn, pressed);

    const ox = s.x, oz = s.z;
    s.x += s.vx * DT; s.z += s.vz * DT;
    if (s.vx !== 0 || s.vz !== 0) walls(ox, oz);
    env1 = env || none1; traffic(env1.cars); parked();

    readSurface(world, s, u);
    s.speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
    if (s.state === STATE.AIR) { const v = airStep(s, u); if (v >= 0) land(v); } else if (groundStep(s, u, world.walks ? KNEES + KERB_M : KNEES)) { takeOff(); /* rolling off a kerb is no jump, where the city has them */ emit(EV.JUMP, s.vAir - s.gvy, 1); }
    if (!s.onRoad && u.y < 0.2 && s.state !== STATE.AIR) { respawn(); return; } // the bay

    const dx = cos(s.h), dz = sin(s.h);
    s.speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz); s.along = s.vx * dx + s.vz * dz; s.yaw = wrap(s.h + s.slide);
    const slope = s.state === STATE.AIR ? s.pitch * 0.98 : atan(groundVy(u, dx, dz));
    s.pitch += (slope - s.pitch) * 0.2;
  }

  /** Same extras as the skater so modes can treat every body alike. A vehicle cannot block. */
  function block() { return false; }
  function addBoost(v) { s.boost = clamp(s.boost + v, 0, 1); }

  return { kind, s, place, step, block, addBoost, ...persistence(s, KEYS) };
}
