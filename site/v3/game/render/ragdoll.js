/** A fall. The skater's joints become seventeen weights tied together by bones, in the drawn scene (metres as drawn, y up).
    For the first moments the muscles still work: the body tries to stay up and gets its hands out. Then it goes limp and tumbles, and near the
    end it gathers itself. No DOM, no three.js. Drawing only: the fall is pulled along by the simulated body and never moves it. */
import { J, JOINTS } from './rig.js';
import { tameLimbs } from './human.js';

export const FALL = { fight: 0.42, limp: 0.3, gravity: 11, r: 0.07, drag: 0.6, slide: 5, tether: 26, leash: 0.7, muscle: 150, curl: 16, up: 0.6 };
/* pairs of joints that keep their distance */
const BONES = [[J.HIPN, J.KNEEN], [J.KNEEN, J.ANKN], [J.HIPT, J.KNEET], [J.KNEET, J.ANKT], [J.ANKN, J.TOEN], [J.ANKT, J.TOET], [J.KNEEN, J.TOEN, 0.7], [J.KNEET, J.TOET, 0.7],
  [J.SHN, J.ELBN], [J.ELBN, J.HANDN], [J.SHT, J.ELBT], [J.ELBT, J.HANDT], [J.SHN, J.SHT], [J.HIPN, J.HIPT], [J.CHEST, J.SHN], [J.CHEST, J.SHT], [J.HIPS, J.HIPN], [J.HIPS, J.HIPT],
  [J.HIPS, J.CHEST], [J.SHN, J.HIPN], [J.SHT, J.HIPT], [J.SHN, J.HIPT], [J.SHT, J.HIPN], [J.HEAD, J.CHEST], [J.HEAD, J.SHN], [J.HEAD, J.SHT]];
/* and pairs that may not come nearer than this: a body does not fold through itself */
const APART = [[J.HIPN, J.ANKN, 0.34], [J.HIPT, J.ANKT, 0.34], [J.CHEST, J.KNEEN, 0.3], [J.CHEST, J.KNEET, 0.3], [J.KNEEN, J.KNEET, 0.16], [J.ANKN, J.ANKT, 0.14], [J.HEAD, J.HIPS, 0.52], [J.HEAD, J.KNEEN, 0.24], [J.HEAD, J.KNEET, 0.24], [J.HANDN, J.CHEST, 0.18], [J.HANDT, J.CHEST, 0.18], [J.HANDN, J.SHN, 0.2], [J.HANDT, J.SHT, 0.2]];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** How long the bones between these joints are, for tieBones. */
export const lengthsOf = (at) => BONES.map(([a, b]) => Math.hypot(at[a * 3] - at[b * 3], at[a * 3 + 1] - at[b * 3 + 1], at[a * 3 + 2] - at[b * 3 + 2]));

/** joints: world positions now. vel: { x, y, z } of the body. scale: drawn size of a metre of person. seed: any number, so two people do not fall alike. */
export function startFall(joints, vel, scale, seed = 0, stance = 1) {
  const at = Float32Array.from(joints), was = new Float32Array(at.length), len = lengthsOf(at);
  const foot = Math.min(at[J.ANKN * 3 + 1], at[J.ANKT * 3 + 1]), speed = Math.hypot(vel.x, vel.z), h = 1 / 120;
  const wob = (n) => { const x = Math.sin((seed + 1) * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x) - 0.5; }, roll = wob(1) * 1.6;
  const px = speed > 0.1 ? -vel.z / speed : 0, pz = speed > 0.1 ? vel.x / speed : 1; // across the way of travel
  for (let i = 0; i < JOINTS; i++) { // the feet stop with the board, the head keeps going: that is what turns the body over
    const up = (at[i * 3 + 1] - foot) / (1.6 * scale), k = clamp(0.55 + 0.6 * up, 0.5, 1.15), side = roll * up;
    was[i * 3] = at[i * 3] - (vel.x * k + px * side) * h; was[i * 3 + 1] = at[i * 3 + 1] - ((vel.y || 0) + 0.5) * h; was[i * 3 + 2] = at[i * 3 + 2] - (vel.z * k + pz * side) * h;
  }
  return { at, was, len, t: 0, left: 0, scale, seed, stance };
}

/** Pull the bones back to their lengths. Also used on a blend of two poses, which would otherwise shrink the limbs. */
export function tieBones(at, len, scale, times = 1) {
  for (let n = 0; n < times; n++) {
    for (let i = 0; i < BONES.length; i++) {
      const [a, b, soft] = BONES[i], A = a * 3, B = b * 3, dx = at[B] - at[A], dy = at[B + 1] - at[A + 1], dz = at[B + 2] - at[A + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5, k = ((d - len[i]) / d) * 0.5 * (soft || 1);
      at[A] += dx * k; at[A + 1] += dy * k; at[A + 2] += dz * k; at[B] -= dx * k; at[B + 1] -= dy * k; at[B + 2] -= dz * k;
    }
    for (const [a, b, min] of APART) {
      const A = a * 3, B = b * 3, dx = at[B] - at[A], dy = at[B + 1] - at[A + 1], dz = at[B + 2] - at[A + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5, m = min * scale; if (d >= m) continue;
      const k = ((d - m) / d) * 0.5; at[A] += dx * k; at[A + 1] += dy * k; at[A + 2] += dz * k; at[B] -= dx * k; at[B + 1] -= dy * k; at[B + 2] -= dz * k;
    }
  }
}

/** One frame. body: { x, z, vx, vz } of the simulated skater in the scene. pose: the joints the muscles would like (world). ground(x, z): height of the road as drawn. */
export function stepFall(f, body, pose, ground, dt) {
  const { at, was, scale } = f, n = Math.max(1, Math.min(8, Math.ceil(dt * 120))), h = dt / n, H = J.HIPS * 3; if (dt <= 0) return;
  // the road under the body as a plane, so each weight need not ask for its own height
  const ox = at[H], oz = at[H + 2], g0 = ground(ox, oz), e = 0.5, sx = clamp((ground(ox + e, oz) - g0) / e, -1, 1), sz = clamp((ground(ox, oz + e) - g0) / e, -1, 1);
  const last = f.h || h; f.h = h;
  for (let s = 0; s < n; s++) {
    f.t += h; const old = f.old || (f.old = new Float32Array(at.length));
    const fight = clamp(1 - f.t / FALL.fight, 0, 1), curl = f.t > FALL.fight + FALL.limp ? 1 : 0, r = s ? 1 : h / last, keep = Math.exp(-FALL.drag * h) * r;
    const dx = body.x - at[H], dz = body.z - at[H + 2], hvx = (at[H] - was[H]) / (s ? h : last), hvz = (at[H + 2] - was[H + 2]) / (s ? h : last);
    const pullX = clamp(dx * FALL.tether + (body.vx - hvx) * 4, -40, 40), pullZ = clamp(dz * FALL.tether + (body.vz - hvz) * 4, -40, 40);
    for (let i = 0; i < JOINTS; i++) {
      const k = i * 3, vx = (at[k] - was[k]) * keep, vy = (at[k + 1] - was[k + 1]) * keep, vz = (at[k + 2] - was[k + 2]) * keep; let ax = pullX, ay = -FALL.gravity, az = pullZ;
      if (fight > 0 && i !== J.HIPS) { // toward the pose, measured from the hips, and the hips try not to drop
        const m = FALL.muscle * fight * fight; ax += clamp((pose[k] - pose[H] - at[k] + at[H]) * m, -34, 34); ay += clamp((pose[k + 1] - pose[H + 1] - at[k + 1] + at[H + 1]) * m, -34, 34) + 1.5 * fight; az += clamp((pose[k + 2] - pose[H + 2] - at[k + 2] + at[H + 2]) * m, -34, 34);
      } else if (curl && (i === J.KNEEN || i === J.KNEET || i === J.HANDN || i === J.HANDT || i === J.HEAD)) { ax += (at[J.CHEST * 3] - at[k]) * FALL.curl; ay += (at[J.CHEST * 3 + 1] - at[k + 1]) * FALL.curl; az += (at[J.CHEST * 3 + 2] - at[k + 2]) * FALL.curl; }
      was[k] = at[k]; was[k + 1] = at[k + 1]; was[k + 2] = at[k + 2];
      at[k] += vx + ax * h * h; at[k + 1] += vy + ay * h * h; at[k + 2] += vz + az * h * h;
    }
    for (let c = 0; c < 3; c++) {
      tieBones(at, f.len, scale, 1);
      if (c === 1) { old.set(at); tameLimbs(at, f.stance, true); for (let i = 0; i < at.length; i++) was[i] += at[i] - old[i]; } // joints stop where a person's do, without adding any speed
      for (let i = 0; i < JOINTS; i++) {
        const k = i * 3, r1 = (i === J.HEAD ? 0.14 : i === J.HIPS || i === J.CHEST ? 0.12 : FALL.r) * scale, floor = g0 + (at[k] - ox) * sx + (at[k + 2] - oz) * sz + r1; if (at[k + 1] >= floor) continue;
        at[k + 1] = floor; const rub = c ? 0 : clamp(FALL.slide * h, 0, 1); // clothes on tarmac
        was[k] += (at[k] - was[k]) * rub; was[k + 2] += (at[k + 2] - was[k + 2]) * rub; was[k + 1] = Math.max(was[k + 1], floor - 0.002) ;
      }
    }
    // never far from where the simulation says the skater is
    const lx = at[H] - body.x, lz = at[H + 2] - body.z, d = Math.sqrt(lx * lx + lz * lz), max = FALL.leash * scale;
    if (d > max) { const mx = lx * (1 - max / d), mz = lz * (1 - max / d); for (let i = 0; i < at.length; i += 3) { at[i] -= mx; at[i + 2] -= mz; was[i] -= mx; was[i + 2] -= mz; } }
  }
}
