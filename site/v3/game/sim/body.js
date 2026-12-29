/* Pieces shared by riders and vehicles: tick length, state names, save/load/hash, ground contact, crash tests against traffic.
   No DOM, no three.js, deterministic (docs/game/CONTRACTS.md section 3). */
import { cos, sin, clamp } from '../core/dmath.js';
import { DT, STATE, EV, RULES } from '../core/const.js';
import { HASH0, hashNum } from '../core/hash.js';

export const G = 9.81;
/** Real speeds (world.real, on in every world; off only to replay a ride saved before 2026-12-27): what a skater loses. roll: rolling resistance, m/s2; tuck: air drag per metre in a full tuck. Upright the air is the same. */
export const REAL = Object.freeze({ roll: 0.045, tuck: 0.00075 });
/** Second argument of the 'bail' event. */
export const BAIL = { LANDING: 1, WOBBLE: 2, WALL: 3, CAR: 4 };

/** Move v toward target by at most step. */
export const approach = (v, target, step) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));

/** save(), load() and hash() over a fixed field list. Booleans are stored as 0/1 and come back as booleans. */
export function persistence(s, keys) {
  const isBool = keys.map((k) => typeof s[k] === 'boolean');
  return {
    save(out = new Float64Array(keys.length)) { for (let i = 0; i < keys.length; i++) out[i] = +s[keys[i]]; return out; },
    load(a) {
      if (a.length !== keys.length) throw new Error('body.load: expected ' + keys.length + ' numbers, got ' + a.length);
      for (let i = 0; i < keys.length; i++) s[keys[i]] = isBool[i] ? a[i] !== 0 : a[i];
    },
    hash() { let h = HASH0; for (let i = 0; i < keys.length; i++) h = hashNum(h, +s[keys[i]]); return h; },
  };
}

/** On and off events for slide, manual and boost, from what changed since they were last sent, so a crash, a respawn or place() also ends them. */
export function announce(emit, s) {
  const was = s.toldState;
  if (s.state !== was) {
    if (was === STATE.SLIDE) emit(EV.SLIDE_OFF, s.speed, 0); else if (was === STATE.MANUAL) emit(EV.MANUAL_OFF, s.speed, 0);
    if (s.state === STATE.SLIDE) emit(EV.SLIDE_ON, s.speed, 0); else if (s.state === STATE.MANUAL) emit(EV.MANUAL_ON, s.speed, 0);
  }
  if (s.boosting !== s.toldBoost) emit(s.boosting ? EV.BOOST_ON : EV.BOOST_OFF, s.speed, 0);
  s.toldState = s.state; s.toldBoost = s.boosting;
}

export const newSurface = () => ({ y: 0, nx: 0, ny: 1, nz: 0, onRoad: false, edge: -1, s: 0, lat: 0, halfW: 0, tx: 1, tz: 0, grade: 0, node: -1, wet: 0 });

/** Look up the ground under s into u and copy what other code reads. */
export function readSurface(world, s, u) {
  world.surface(s.x, s.z, cos(s.h), sin(s.h), u, s.y);
  s.onRoad = !!u.onRoad; s.edge = u.edge; s.node = u.node;
}

/** Ease s.wetness (0 dry .. 1 soaked) toward the street's wetness, so a puddle edge is not a step in grip. */
export function soak(s, u) { s.wetness += ((RULES.weather ? clamp(((u.wet || 0) - 20) / 80, 0, 1) : 0) - s.wetness) * 0.05; }

/* Ground contact. The body follows its own free-fall path, and the ground pushes it up whenever that path would go under. So a street that
   drops away faster than the body can fall leaves it airborne by itself: that is how SF crossings launch you.
   s.y is the ground under the body, s.air the height above it, s.vAir the vertical speed (true m/s, not relative to the ground).
   s.gvy is the ground's own vertical speed under a moving body, taken from the surface normal and smoothed over about 50 ms so that kinks
   and centimetre steps in the road data do not kick the body. */
export const KNEES = 0.08; // m of drop the legs or springs soak up before it counts as air

/** Slope of the surface in direction (vx, vz): vertical speed of a point sliding along it. */
export const groundVy = (u, vx, vz) => (u.ny > 0.2 ? -(u.nx * vx + u.nz * vz) / u.ny : 0);

/** Vertical step for a body on the ground. Returns true when it has just left the ground. give: m of drop that legs or springs soak up. */
export function groundStep(s, u, give = KNEES) {
  const prevTop = s.y + s.air;
  s.gvy += (groundVy(u, s.vx, s.vz) - s.gvy) * 0.3;
  s.vAir -= G * DT;
  const top = prevTop + s.vAir * DT;
  s.y = u.y;
  if (top <= u.y) { s.air = 0; s.vAir = s.gvy; return false; }
  s.air = top - u.y;
  return s.air > give;
}

/** Vertical step for a body in the air. Returns the touch-down speed into the slope (> 0), or -1 while still flying. */
export function airStep(s, u) {
  s.vAir -= G * DT;
  const top = s.y + s.air + s.vAir * DT;
  s.y = u.y;
  if (top > u.y) { s.air = top - u.y; return -1; }
  const gv = groundVy(u, s.vx, s.vz), hit = Math.max(0, gv - s.vAir);
  s.air = 0; s.vAir = gv; s.gvy = gv;
  return hit;
}

/* Traffic near the body. env.cars is null or { n, id, x, z, h, speed, halfL, halfW } (arrays, n cars, in a fixed order), filled by the caller
   from traffic.near + traffic.view. Finds the car whose box is closest to the circle (x, z, r).
   out: { i, gap, nx, nz, rel }: gap < 0 is an overlap, n points from the car to the body, rel is the closing speed. */
export function nearestCar(cars, x, z, r, vx, vz, out) {
  out.i = -1; out.gap = 1e9; out.nx = 1; out.nz = 0; out.rel = 0;
  if (!cars) return out;
  for (let i = 0; i < cars.n; i++) {
    const dx = x - cars.x[i], dz = z - cars.z[i], hl = cars.halfL[i], hw = cars.halfW[i], reach = hl + hw + r + 2;
    if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
    const c = cos(cars.h[i]), n = sin(cars.h[i]), a = dx * c + dz * n, b = -dx * n + dz * c; // a along the car, b to its right
    const ex = a - clamp(a, -hl, hl), ez = b - clamp(b, -hw, hw), d = Math.sqrt(ex * ex + ez * ez);
    let la, lb, gap;
    if (d > 1e-6) { la = ex / d; lb = ez / d; gap = d - r; }
    else { // centre inside the box: leave by the nearest side
      const pa = hl - Math.abs(a), pb = hw - Math.abs(b);
      if (pa < pb) { la = a < 0 ? -1 : 1; lb = 0; gap = -pa - r; } else { la = 0; lb = b < 0 ? -1 : 1; gap = -pb - r; }
    }
    if (gap >= out.gap) continue;
    out.i = i; out.gap = gap; out.nx = la * c - lb * n; out.nz = la * n + lb * c;
    out.rel = (cars.speed[i] * c - vx) * out.nx + (cars.speed[i] * n - vz) * out.nz;
  }
  return out;
}
