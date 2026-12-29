/** How tall somebody is, for the drawing: the skeleton that the pose is worked out for, made larger or smaller. Everything about him grows alike, so he bends just as before and the ride is the same for everybody.
    The board and the road do not grow with him, so there are two things that stay where they are: what is lower than his feet on the deck (a hand on the road), and a foot that is on the road, pushing. */
import { J, BONE } from './rig.js';

const SOLE = 0.075, LEG = (BONE.thigh + BONE.shin) * 0.985; // the ankle above what the foot stands on; as far as a leg reaches
const LEGS = [[J.HIPN, J.KNEEN, J.ANKN, J.TOEN], [J.HIPT, J.KNEET, J.ANKT, J.TOET]];
const soft = (v) => { const x = v < 0 ? 0 : v > 1 ? 1 : v; return x * x * (3 - 2 * x); };

/** The joints j (board frame: ahead, up, right) of somebody `tall` times the usual size, into out. x, y, z: the top of the deck, which he grows away from; y = 0 is somebody on foot, who grows from the ground. pushes: a foot may be on the road beside the board. */
export function grow(j, tall, x, y, z, pushes, out) {
  if (tall === 1) { out.set(j); return out; }
  for (let i = 0; i < j.length; i += 3) { const u = j[i + 1]; out[i] = x + (j[i] - x) * tall; out[i + 1] = u < y ? u : y + (u - y) * tall; out[i + 2] = z + (j[i + 2] - z) * tall; }
  if (pushes) for (const [h, k, a, t] of LEGS) {
    const w = 1 - soft((j[a * 3 + 1] - SOLE - 0.02) / 0.08); if (w <= 0) continue; // up on the deck, or on its way there
    const H = h * 3, K = k * 3, A = a * 3, T = t * 3, lx = j[A] - j[H], ly = j[A + 1] - j[H + 1], lz = j[A + 2] - j[H + 2], bx = j[K] - j[H], by = j[K + 1] - j[H + 1], bz = j[K + 2] - j[H + 2], c = (lx * bx + ly * by + lz * bz) / (lx * lx + ly * ly + lz * lz || 1);
    let ax = out[A] + (j[A] - out[A]) * w, az = out[A + 2] + (j[A + 2] - out[A + 2]) * w; const thick = SOLE * (tall - 1) * w, ay = out[A + 1] += thick; out[T + 1] += thick; // a larger shoe is a thicker one
    let dx = ax - out[H], dy = ay - out[H + 1], dz = az - out[H + 2]; const flat = Math.hypot(dx, dz), far = Math.sqrt(Math.max(0, (LEG * tall) ** 2 - dy * dy)); if (flat > far) { const s = far / flat; dx *= s; dz *= s; ax = out[H] + dx; az = out[H + 2] + dz; } // a short leg lets go sooner
    for (const [i, to] of [[0, ax], [2, az]]) { out[T + i] += to - out[A + i]; out[A + i] = to; }
    // the knee again, bent the way it was
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, L1 = BONE.thigh * tall, L2 = BONE.shin * tall, s = Math.min(L1, (L1 * L1 - L2 * L2 + d * d) / (2 * d)), off = Math.sqrt(Math.max(0, L1 * L1 - s * s)); dx /= d; dy /= d; dz /= d;
    let kx = bx - lx * c, ky = by - ly * c, kz = bz - lz * c; const q = kx * dx + ky * dy + kz * dz; kx -= q * dx; ky -= q * dy; kz -= q * dz; const l = Math.hypot(kx, ky, kz); if (l < 1e-5) continue;
    out[K] = out[H] + dx * s + (kx / l) * off; out[K + 1] = out[H + 1] + dy * s + (ky / l) * off; out[K + 2] = out[H + 2] + dz * s + (kz / l) * off;
  }
  return out;
}
