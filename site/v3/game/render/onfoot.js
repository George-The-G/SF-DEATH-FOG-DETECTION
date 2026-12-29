/* The new skater on foot (skater/player.js, beta): what his body, which is worked out by pose.js, has to do for the steps of walk.js. The other skaters in the city walk with drawn poses; he has none.
   The steps say where the feet are. From them come how high the hips can be, how far he leans into the way he goes, and arms that swing against the legs. pose.js finds the body that does it.
   While he steps off or on, his feet pass from where riding has them (p.free) to where the steps have them. Drawing only. No DOM, no three.js. */
import { DECK } from './rig.js';

const mix = (a, b, k) => a + (b - a) * k, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => (v < a ? a : v > b ? b : v), UPPER = 0.29, FORE = 0.28;
export const createOnFoot = () => ({ off: 0, down: 0, hold: 1, at: [0, 0], trunk: 0, hip: null, feet: [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]], hands: [[0, 0, 0], [0, 0, 0]], arms: [[0, 0, 0], [0, 0, 0]], lean: 0, v: 0 });

/** Has he a foot on the road already, as when he stands waiting? */
export const footDown = (p) => { const f = p.free && p.free.feet[1]; return !!f && f[5] > 0.5 && f[1] < -0.08; };

/** The `free` pose.js reads, for a body p on the steps w, whose foot 0 is the one in front as he goes, switch or not. K: how much larger than life he is drawn. hold: how the hand has the board (HOLDS in moves.js). */
export function onFootFree(o, p, w, K, hold, dt) {
  const r = p.free, on = w.on * w.on * (3 - 2 * w.on), zs = (p.stance === -1 ? 1 : -1) * (p.fakie ? -1 : 1), c = Math.cos(w.h), n = Math.sin(w.h), E = on + (1 - on) * (r ? r.off : 0);
  for (let i = 0; i < 2; i++) {
    const f = w.foot[i], F = o.feet[i], R = r ? r.feet[i] : null, dx = f.x - w.x - w.sx, dz = f.z - w.z - w.sz, wr = R ? R[5] * (1 - on) : 0, W = on + wr, k = W > 1e-6 ? on / W : 0, toes = Math.max(-0.05, f.heel);
    const s = [(c * dx + n * dz) / K, (f.y - w.y) / K - DECK + Math.max(0, -toes), ((c * dz - n * dx) / K) * zs, wrap(f.h - w.h) * zs, Math.asin(clamp(toes / 0.18, -0.4, 0.9))]; for (let q = 0; q < 5; q++) F[q] = R ? mix(R[q], s[q], k) : s[q]; F[5] = W;
  }
  const v = w.v / K, k = E > 1e-6 ? on / E : 0, gain = dt > 0 ? clamp((v - o.v) / dt, -6, 6) : 0, reach = Math.abs(o.feet[0][0] - o.feet[1][0]); o.v = v; o.lean += (clamp(0.01 * v + 0.15 * w.run + gain * 0.03, -0.12, 0.34) - o.lean) * (1 - Math.exp(-dt * 7));
  const hip = 0.955 - 0.075 * w.run - 0.03 * Math.min(1, reach / 0.8) - 0.08 * Math.sin(Math.PI * w.carry) * (1 - w.run), both = Math.cos(4 * Math.PI * w.phase); // lowest with the feet apart, highest passing over a leg; and a dip for the board
  o.off = E; o.hip = r && r.hip != null ? mix(r.hip, hip + 0.03 * w.run * both, k) : hip + 0.03 * w.run * both; o.trunk = mix(r ? r.trunk : 0, o.lean + 0.2 * Math.sin(Math.PI * w.carry) * (1 - w.run), k); o.hold = mix(r ? r.hold : 1, mix(1, 0.5, w.run), k); for (let i = 0; i < 2; i++) o.at[i] = mix(r ? r.at[i] : 0, i ? 0 : 0.05 * o.lean, k);
  const carry = !!p.fakie === w.end < 0 ? 1 : 0; // the hand on the side of the foot that pressed the board up carries it (carry.js), also when he has turned out of switch since
  for (let i = 0; i < 2; i++) { // each arm goes forward as its own leg goes back, the elbow more bent the faster he goes
    const A = o.arms[i], a = clamp(-o.feet[i][0] * mix(0.9, 1.7, w.run) + 0.06 - 0.1 * w.run, -0.8, 0.8), b = mix(0.3, 1.45, w.run) + 0.35 * Math.max(0, a); A[0] = 0.04; A[1] = -Math.cos(a) * UPPER - Math.cos(a + b) * FORE; A[2] = Math.sin(a) * UPPER + Math.sin(a + b) * FORE;
    if (i === carry) { const h = hold.hand; for (let q = 0; q < 3; q++) A[q] = mix(A[q], h[q] + (q === 2 ? A[2] * hold.swing * 0.5 : 0), w.carry); }
  }
  return o;
}
