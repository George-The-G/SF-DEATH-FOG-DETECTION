/** What a person's joints can do, in degrees, and how to keep a drawn body inside it. No DOM, no three.js.
    Works on any seventeen joints numbered as J in rig.js, in any frame that is not mirrored: on the board, or in the world during a fall.

    Elbows and knees are hinges: they fold one way only. Which way is "one way" depends on how the upper bone is rolled in its socket, so the roll is what
    is limited. It is measured from the roll the limb has when it is swung straight there: an arm from hanging at the side, elbow folding forward; a thigh from pointing
    ahead, shin hanging down. */
export const LIMIT = {
  elbow: 145, knee: 150,                 // most fold
  armIn: 95, armOut: 90,                 // roll of the upper arm toward the belly (hand behind the back) and away from it (hand up as in a throw)
  armBack: 55, armAcross: 40,            // upper arm behind the back's plane, and across the chest
  legIn: 50, legOut: 60,                 // roll of the thigh
  legBack: 30, legWide: 60, legAcross: 35,
  waist: 50, neck: 78,                   // chest against hips, head against chest
};
const D = 180 / Math.PI, R = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const from = (o, j, a, b) => { a *= 3; b *= 3; o[0] = j[b] - j[a]; o[1] = j[b + 1] - j[a + 1]; o[2] = j[b + 2] - j[a + 2]; return o; };
const unit = (v) => { const l = Math.sqrt(dot(v, v)) || 1e-6; v[0] /= l; v[1] /= l; v[2] /= l; return l; };
const cross = (o, a, b, k = 1) => { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x * k; o[1] = y * k; o[2] = z * k; return o; };
const less = (v, a, k) => { v[0] -= a[0] * k; v[1] -= a[1] * k; v[2] -= a[2] * k; return v; };

/* joint numbers, as in rig.js: [root, middle, end, the same root on the other side] */
const ARMS = [[4, 13, 15, 5], [5, 14, 16, 4]], LEGS = [[1, 7, 9, 2], [2, 8, 10, 1]], HIPS = 0, CHEST = 3;
const S = [0, 0, 0], O = [0, 0, 0], F = [0, 0, 0], u = [0, 0, 0], w = [0, 0, 0], n0 = [0, 0, 0], n1 = [0, 0, 0], h = [0, 0, 0];

/* The limb's own frame: S up the back, O out to its side, F to the front. fold: 1 folds forward (elbow), -1 back (knee). Leaves u, w, n0, n1; returns [fold, roll toward the middle] in degrees */
const got = [0, 0];
function frame(j, limb, stance, near) {
  from(S, j, HIPS, CHEST); unit(S); from(O, j, limb[3], limb[0]); less(O, S, dot(O, S)); unit(O);
  cross(F, S, O, near ? stance : -stance); return F;
}
function measure(j, limb, fold) {
  from(u, j, limb[0], limb[1]); got[2] = unit(u); from(w, j, limb[1], limb[2]); got[3] = unit(w); return roll(fold);
}
function roll(fold) {
  // the way it folds, carried along as the limb swings to u: an arm from hanging at the side, a thigh from pointing ahead, so that neither passes the far pole
  const A = fold > 0 ? S : F, B = fold > 0 ? F : S, g = fold > 0 ? -1 : 1, k = dot(B, u) / Math.max(0.05, 1 + g * dot(A, u));
  for (let i = 0; i < 3; i++) n0[i] = (B[i] - k * (u[i] + g * A[i])) * fold; less(n0, u, dot(n0, u)); unit(n0); cross(n1, u, n0);
  const a = dot(w, n0), b = dot(w, n1); got[0] = Math.acos(clamp(dot(u, w), -1, 1)) * D; got[1] = Math.atan2(b, a) * D; return got;
}

/** Every limit that is passed, as { name: degrees over }. For the tests, and for looking at a new pose. stance: 1 goofy, -1 regular. */
export function strain(j, stance = 1) {
  const out = {}, over = (name, d) => { if (d > 0.5) out[name] = Math.round(d * 10) / 10; };
  for (const [limbs, fold, tag] of [[ARMS, 1, 'arm'], [LEGS, -1, 'leg']]) for (let s = 0; s < 2; s++) {
    const limb = limbs[s], t = tag + 'NT'[s]; frame(j, limb, stance, s === 0); const [bend, r] = measure(j, limb, fold), way = turnIn(stance, s), into = r * way, arm = tag === 'arm';
    over(`${t} fold`, bend - (arm ? LIMIT.elbow : LIMIT.knee));
    const loose = slackOf(bend);
    over(`${t} rolled in`, into - (arm ? LIMIT.armIn : LIMIT.legIn) - loose); over(`${t} rolled out`, -into - (arm ? LIMIT.armOut : LIMIT.legOut) - loose);
    const f = Math.asin(clamp(dot(u, F), -1, 1)) * D, o = Math.asin(clamp(dot(u, O), -1, 1)) * D;
    over(`${t} back`, -f - (arm ? LIMIT.armBack : LIMIT.legBack)); over(`${t} across`, -o - (arm ? LIMIT.armAcross : LIMIT.legAcross)); if (!arm) over(`${t} wide`, o - LIMIT.legWide);
  }
  over('waist', Math.abs(waist(j)) - LIMIT.waist);
  return out;
}
/* a nearly straight limb has no roll to speak of */
const slackOf = (bend) => 180 * (1 - Math.min(1, Math.sin(bend * R) / 0.35));
/* the sign of a roll that takes the hand to the belly, or turns the knee in */
const turnIn = (stance, s) => (s ? stance : -stance);

/** Turn of the chest against the hips, about the back, in degrees. */
export function waist(j) {
  from(S, j, HIPS, CHEST); unit(S); from(u, j, 2, 1); less(u, S, dot(u, S)); unit(u); from(w, j, 5, 4); less(w, S, dot(w, S)); unit(w); return Math.atan2(dot(cross(h, u, w), S), dot(u, w)) * D;
}

/** Bring one limb back inside its limits by moving its middle and end joints; both bones keep their length. Returns true when it had to. s: 0 the nose side, 1 the tail side. */
function tame(j, limb, stance, s, arm) {
  frame(j, limb, stance, s === 0); const fold = arm ? 1 : -1; let [bend, r, a, b] = measure(j, limb, fold), moved = false;
  // the upper bone in its socket
  const f = dot(u, F), o = dot(u, O), minF = -Math.sin((arm ? LIMIT.armBack : LIMIT.legBack) * R), minO = -Math.sin((arm ? LIMIT.armAcross : LIMIT.legAcross) * R), maxO = arm ? 1 : Math.sin(LIMIT.legWide * R);
  if (f < minF || o < minO || o > maxO) { const f1 = Math.max(f, minF), o1 = clamp(o, minO, maxO), up = dot(u, S), left = Math.sqrt(Math.max(0, 1 - f1 * f1 - o1 * o1)), k = up > 0 ? left : -left; for (let i = 0; i < 3; i++) u[i] = F[i] * f1 + O[i] * o1 + S[i] * k; unit(u); [bend, r] = roll(fold); moved = true; }
  // the hinge, and the roll that says which way it folds
  const most = arm ? LIMIT.elbow : LIMIT.knee, way = turnIn(stance, s), loose = slackOf(bend), into = clamp(r * way, -(arm ? LIMIT.armOut : LIMIT.legOut) - loose, (arm ? LIMIT.armIn : LIMIT.legIn) + loose);
  if (bend > most || Math.abs(into - r * way) > 1e-3) moved = true; if (!moved) return false;
  const c = Math.cos(Math.min(bend, most) * R), q = Math.sin(Math.min(bend, most) * R), rr = into * way * R, cr = Math.cos(rr) * q, sr = Math.sin(rr) * q, A = limb[0] * 3, M = limb[1] * 3, E = limb[2] * 3;
  for (let i = 0; i < 3; i++) { j[M + i] = j[A + i] + u[i] * a; j[E + i] = j[M + i] + (u[i] * c + n0[i] * cr + n1[i] * sr) * b; }
  return true;
}
/** Both arms. For a posed body: its legs stay as they are, because its feet are on the board. A second look settles what the first one moved. */
export function tameArms(j, stance) { for (let s = 0; s < 2; s++) if (tame(j, ARMS[s], stance, s, true)) tame(j, ARMS[s], stance, s, true); }
/** Arms and legs, for a body that is falling. free: nothing holds the limb's root, so the whole limb gives way about its own middle and a stiff leg cannot prop the body up. */
const was = new Float32Array(9);
export function tameLimbs(j, stance, free = false) {
  tameWaist(j);
  for (let g = 0; g < 2; g++) for (let s = 0; s < 2; s++) {
    const limb = (g ? LEGS : ARMS)[s]; for (let n = 0; n < 3; n++) for (let i = 0; i < 3; i++) was[n * 3 + i] = j[limb[n] * 3 + i];
    if (!tame(j, limb, stance, s, !g)) continue;
    for (let i = 0; i < 3; i++) { const d = free ? (j[limb[1] * 3 + i] - was[3 + i] + j[limb[2] * 3 + i] - was[6 + i]) / 3 : 0; for (let n = 0; n < 3; n++) j[limb[n] * 3 + i] -= d; if (g) j[(limb[2] + 2) * 3 + i] += j[limb[2] * 3 + i] - was[6 + i]; }
  }
}
/** How a thigh sits in its socket, degrees past the limits: [crossing in front of the other, rolled in, rolled out]; below 0 is room left. For a body that is searching for a pose (spikes/active_rider/pose.js). */
export function thigh(o, j, s, stance) { frame(j, LEGS[s], stance, s === 0); const [bend, r] = measure(j, LEGS[s], -1), into = r * turnIn(stance, s), loose = slackOf(bend); o[0] = -Math.asin(clamp(dot(u, O), -1, 1)) * D - LIMIT.legAcross; o[1] = into - LIMIT.legIn - loose; o[2] = -into - LIMIT.legOut - loose; return o; }
/** Is the knee of this leg (0 nose side, 1 tail side) turned further than the hip allows? 1 in, -1 out, 0 no. */
export function kneeStrained(j, s, stance) { frame(j, LEGS[s], stance, s === 0); const [bend, r] = measure(j, LEGS[s], -1), into = r * turnIn(stance, s), loose = slackOf(bend); return into > LIMIT.legIn + loose ? 1 : -into > LIMIT.legOut + loose ? -1 : 0; }
/** Bring shoulders that are turned too far against the hips back round the spine. Returns true when it had to. */
export function tameWaist(j) {
  const t = waist(j), past = (clamp(t, -LIMIT.waist, LIMIT.waist) - t) * R; if (Math.abs(past) < 1e-3) return false;
  from(S, j, HIPS, CHEST); unit(S); const c = Math.cos(past), n = Math.sin(past);
  for (const a of [4, 5]) { from(u, j, CHEST, a); cross(w, S, u); const d = dot(S, u) * (1 - c); for (let i = 0; i < 3; i++) j[a * 3 + i] = j[CHEST * 3 + i] + u[i] * c + w[i] * n + S[i] * d; }
  return true;
}
