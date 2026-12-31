/** What he does about a fall: every tick, where each joint of the body in tumble.js should go and how firmly. No DOM, deterministic.

    There is no list of falls and nothing is played back. The same few habits always run, each as strongly as the moment asks for it:
      foresee   where his chest will be, and which side of it faces the road, by the time it gets there
      step      as long as a leg can still reach the place under his weight, a foot goes there. Too fast, it comes late, and he trips
      catch     hands go to the road ahead of the shoulders, elbows bent to give; knees go down first
      turn      falling on his side he turns the front of him to the road, where the gloves and knee pads are
      roll      falling on his back he rounds it, chin to the chest, knees up, arms in
      spare     his head goes away from the road
      stun      a hard knock takes his muscles away for a while, a very hard one for good
    On top of that a small trained network (reflex_weights.js, trained by spikes/ragdoll) shifts all of it: where hands and feet go, how firm he is, when he tucks. It is scored by what gets hurt.
    say (SAYS numbers, -1 to 1) is what it says; all 0 is the habits alone. */
import { sin, cos, atan2, exp } from '../core/dmath.js';
import { quat, SIZE, PELVIS, CHEST, HEAD, UPPER, FORE, THIGH, SHIN, FOOT, WAIST, NECK, SHOULDER, ELBOW, HIP, KNEE, ANKLE, SPOT, SPOTS, GLOVES, PADS, HEADS, HEELS, TOES, ELBOWS, ANKLES } from './tumble.js'; import { harm, OUT } from './harm.js';

const G = 9.81, S = SIZE, SEATS = 5; // (and the back three before it)
export const REFLEX = {
  see: 0.28, up0: 0.42, // s he looks ahead at most; m his chest is over the road when it has arrived
  react: 0.08, // s until his muscles do anything about it
  legs: [5, 9], tall: 0.93, stance: 0.2, swing: 0.2, most: 0.5, lift: 0.22, hold: [1.93, 0.01, 0.38], lean: [-0.187, -0.029], firm: [2, 2.2, 1.47], aid: [470, 80, 70], brake: -0.1, wide: 0.1, // running it out: m/s his legs can still keep up with, and at which he doesn't try; m his hips are up; s a foot stays down, and is in the air; m it can reach; m it is lifted; s further ahead he puts it to slow down; m to the side
  reach: 0.55, ahead: 0.75, out: 0.13, brace: [1, 2], // m from shoulder to glove; m the glove lands ahead of the shoulder and out to the side; firmness of the arms before and when they carry
  push: 0.28, down: [-0.2, -1.2, 0.45, -0.6], curl: [0, -0.1, -1.05, -0.8], sit: [0.25, -0.27, 0.55, 0.1, 0.59], arm: [1.55, -2.54, 1.42], trunk: [0.4, 1.9], nod: 0.9, turnIn: 0.2, // m he pushes into the road once a glove is on it; on his pads: thighs, knees (rad), how firm, toes; rolled up: thighs, knees, back, neck; falling over backwards, before he touches: thighs and knees (he sits down into it), how firm the legs are then and rolled up, and from how much back to the road he does it; his arms then: out, up, bent; back when falling to the front, and how firm; how far he lifts his head; how far he twists to get his front down
  shoe: 0.12, weak: 0.4, faint: 8, // how much his shins point up from the road when he slides on his front; how much of his strength is gone just before he is knocked out; how fast he goes limp then (1/s)
  steer: [3.5, 1, 45], // your say in it: m/s2 on the road, in the air, and Nm that turn him over that way
};
/** What the network can say. */
export const SAY = ['handL ahead', 'handL up', 'handL out', 'handR ahead', 'handR up', 'handR out', 'armL firm', 'armR firm', 'hipL', 'hipR', 'kneeL', 'kneeR', 'spread', 'fold', 'side', 'twist', 'nod', 'tilt', 'legs firm', 'trunk firm', 'tuck', 'step ahead', 'step side', 'step quick'], SAYS = SAY.length;
/* the same seen in a mirror: [which one it comes from, sign] */
export const SAY_MIRROR = [[3, 1], [4, 1], [5, 1], [0, 1], [1, 1], [2, 1], [7, 1], [6, 1], [9, 1], [8, 1], [11, 1], [10, 1], [12, 1], [13, 1], [14, -1], [15, -1], [16, 1], [17, -1], [18, 1], [19, 1], [20, 1], [21, 1], [22, -1], [23, 1]];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v) => { const l = Math.sqrt(dot(v, v)) || 1e-9; return [v[0] / l, v[1] / l, v[2] / l]; }, plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], less = (v, n) => plus(v, n, -dot(v, n));

/** A limb of two bones from `root` to `end`: the turns of both, in the world. front: which way its front faces; fold: 1 the lower bone folds to the front (arm), -1 to the back (leg). */
export function limb(root, end, front, l1, l2, fold, o1, k1, o2, k2) {
  let d = plus(end, root, -1), l = Math.sqrt(dot(d, d)) || 1e-6; d = [d[0] / l, d[1] / l, d[2] / l]; l = clamp(l, Math.abs(l1 - l2) + 0.12, (l1 + l2) * 0.995);
  let x = less(front, d); if (dot(x, x) < 1e-4) x = less([0.3, 1, 0.2], d); x = unit(x);
  const ca = clamp((l1 * l1 + l * l - l2 * l2) / (2 * l1 * l), -1, 1), sa = Math.sqrt(1 - ca * ca) * -fold, u = plus([d[0] * ca, d[1] * ca, d[2] * ca], x, sa), knee = plus([0, 0, 0], u, l1), w = unit(plus([d[0] * l, d[1] * l, d[2] * l], knee, -1));
  const Y = [-u[0], -u[1], -u[2]], Z = unit(cross(x, d.map((v) => -v))), Y2 = [-w[0], -w[1], -w[2]]; quat.axes(o1, k1, cross(Y, Z), Y, Z); quat.axes(o2, k2, cross(Y2, Z), Y2, Z);
}

/** He stands, crouches or leans on his board: every part's turn, and where his hips are. yaw: where his chest faces (0 is +x, turning toward +z); feet: two ankles (left, right); hips: where; pitch: bent forward, side: to his right, rad. */
export function standing({ yaw = 0, feet, hips, pitch = 0.3, side = 0, twist = 0, arms = null }) {
  const q = new Float64Array(52), f = [cos(yaw), 0, sin(yaw)], r = [-sin(yaw), 0, cos(yaw)], base = new Float64Array(4), t = new Float64Array(12); quat.exp(base, 0, 0, -yaw, 0);
  quat.exp(t, 0, side * 0.4, 0, -pitch * 0.45); quat.mul(q, 0, base, 0, t, 0); quat.exp(t, 0, side * 0.6, -twist, -pitch * 0.55); quat.mul(q, CHEST * 4, q, 0, t, 0); quat.exp(t, 0, -side * 0.7, 0, pitch * 0.8); quat.mul(q, HEAD * 4, q, CHEST * 4, t, 0);
  for (let s = 0; s < 2; s++) {
    const z = s ? 1 : -1, h = [0, 0, 0]; quat.turn(h, 0, q, 0, 0, 0, z * S.hip); const root = plus(hips, h), knee = plus(f, r, z * 0.45); limb(root, feet[s], unit(knee), S.thigh, S.shin, -1, q, (THIGH + s) * 4, q, (SHIN + s) * 4); quat.exp(q, (FOOT + s) * 4, 0, -yaw - z * 0.35, 0);
    quat.exp(t, 0, z * -(arms ? arms[s][0] : 0.5), 0, arms ? arms[s][1] : 0.5); quat.mul(q, (UPPER + s) * 4, q, CHEST * 4, t, 0); quat.exp(t, 0, 0, 0, arms ? arms[s][2] : 0.8); quat.mul(q, (FORE + s) * 4, q, (UPPER + s) * 4, t, 0);
  }
  return { q, hips };
}

/** What the network gets to know: SEES numbers, all of them as he feels them, from his own hips. */
export const SEES = 3 + 3 + 3 + 3 + 1 + 10 * 4 + 9 + 4 + 2 + 3;
const LOOK = [[HEAD, HEADS], [CHEST, 1], [FORE, GLOVES], [FORE + 1, GLOVES + 1], [THIGH, PADS], [THIGH + 1, PADS + 1], [FOOT, TOES], [FOOT + 1, TOES + 1], [UPPER, ELBOWS], [UPPER + 1, ELBOWS + 1]];

export function createReflex(body) {
  const { P, Q, V, W, want, firm, hit, spots } = body, t = new Float64Array(16), q1 = new Float64Array(8), m = { t: 0, stun: 0, phase: 0, foot: 0, stepping: 0, out: 0, down: 0, sat: 0, hurt: 0, gone: 0 }, by = new Float64Array(SPOTS);
  const see = { up: 0, front: 0, side: 0, soon: 0, land: [0, 0, 0], tuck: 0, catch: 0, step: 0, high: 0, speed: 0 };
  const dir = (part, x, y, z) => { quat.turn(t, 0, Q, part * 4, x, y, z); return [t[0], t[1], t[2]]; }, spotAt = (s) => [spots[s * 3], spots[s * 3 + 1], spots[s * 3 + 2]];
  const joint = (part, x, y, z) => { body.at(t, 0, part, x, y, z); return [t[0], t[1], t[2]]; };
  const goal = (j, x, y, z, f) => { quat.exp(want, j * 4, x, y, z); firm[j] = f; };
  /** Joint j so that the part it holds comes to turn q (world), counted from the part it hangs from as that is (or as that should be: base). */
  const toward = (j, base, i, q, k, f) => { quat.from(want, j * 4, base, i, q, k); firm[j] = f; };

  function sense(o) { // what he feels
    const g = body.planes[0], n = [g.nx, g.ny, g.nz], c = body.middle([0, 0, 0]), v = body.middle([0, 0, 0], V); let k = 0; const inHips = (a, f) => { quat.back(o, k, Q, 0, a[0], a[1], a[2]); o[k] *= f; o[k + 1] *= f; o[k + 2] *= f; k += 3; };
    inHips(n, 1); inHips(v, 0.15); inHips([W[0], W[1], W[2]], 0.15); inHips(dir(CHEST, 0, 1, 0), 1); const high = (a) => (a[0] - g.x) * g.nx + (a[1] - g.y) * g.ny + (a[2] - g.z) * g.nz; o[k++] = high(c);
    const h0 = [P[0], P[1], P[2]]; for (const [, s] of LOOK) { const a = spotAt(s); inHips(plus(a, h0, -1), 1.2); o[k++] = Math.min(2, high(a)); } for (const s of [HEADS, 1, 2, GLOVES, GLOVES + 1, PADS, PADS + 1, HEELS, HEELS + 1]) o[k++] = Math.min(1.5, hit[s] / 800);
    o[k++] = see.tuck; o[k++] = see.catch; o[k++] = see.step; o[k++] = see.soon * 2; o[k++] = m.stun; o[k++] = Math.min(1, m.t); o[k++] = sin(m.phase * 6.2832); o[k++] = cos(m.phase * 6.2832); o[k++] = m.foot ? 1 : -1; return o;
  }

  /** What the last tick did to him. */
  function feel(dt = 1 / 60) { m.hurt += harm(body, dt, by); m.stun = Math.min(1, m.hurt / OUT); if (m.hurt >= OUT) m.gone = Math.min(1, m.gone + dt * REFLEX.faint); }

  /** You lean him that way: x, z in the world, at most 1 long. Sliding he puts his weight there, in the air he turns over toward it. Knocked out it is half as much. */
  function steer(x, z, dt = 1 / 60) {
    const R = REFLEX.steer, l = Math.sqrt(x * x + z * z); if (l < 0.05) return; const f = (l > 1 ? 1 / l : 1) * (1 - 0.5 * m.gone); x *= f; z *= f; let on = 0; for (let s = 0; s < hit.length; s++) on += hit[s]; const down = ease(50, 400, on), v = body.middle([0, 0, 0], V), speed = Math.sqrt(v[0] * v[0] + v[2] * v[2]), a = (R[1] + (R[0] - R[1]) * down) * ease(0.2, 3, speed) * dt;
    const g = body.planes[0], up = -(g.nx * x + g.nz * z) / g.ny; for (let i = 0; i < V.length; i += 3) { V[i] += x * a; V[i + 1] += up * a; V[i + 2] += z * a; }
    const t = R[2] * (1 - 0.6 * down) * dt; body.twist(PELVIS, z * t * 0.5, 0, -x * t * 0.5); body.twist(CHEST, z * t * 0.5, 0, -x * t * 0.5);
  }

  function act(say, dt = 1 / 60) {
    const R = REFLEX, g = body.planes[0], n = [g.nx, g.ny, g.nz], high = (a) => (a[0] - g.x) * g.nx + (a[1] - g.y) * g.ny + (a[2] - g.z) * g.nz, A = say; m.t += dt;
    // hurt he fights on, weaker toward the end; knocked out he goes limp for good
    feel(dt); const awake = (1 - R.weak * ease(0.5, 1, m.stun)) * (1 - m.gone), ready = ease(0, 1, m.t / R.react) * awake;
    // foresee
    const c = body.middle([0, 0, 0]), v = body.middle([0, 0, 0], V), chest = joint(CHEST, 0, 0.4, 0), vn = dot(v, n), along = less(v, n), speed = Math.sqrt(dot(along, along)), up = dir(CHEST, 0, 1, 0), front = dir(CHEST, 1, 0, 0), right = dir(CHEST, 0, 0, 1), vc = [V[3], V[4], V[5]], vcn = dot(vc, n), hc = high(chest);
    const fall = (vcn + Math.sqrt(Math.max(0, vcn * vcn + 2 * G * Math.max(0, hc - R.up0)))) / G, soon = clamp(fall, 0, R.see); // s until his chest is down
    const w = [W[3], W[4], W[5]], turned = (a, s) => unit(plus(a, cross(w, a), s)), later = turned(front, soon * 0.7), upL = turned(up, soon * 0.7), sideL = turned(right, soon * 0.7);
    const faces = -dot(later, n), lies = 1 - Math.abs(dot(upL, n)); // 1 the front of him comes to the road, -1 his back
    see.up = dot(up, n); see.front = faces; see.side = dot(sideL, n); see.soon = soon; see.high = hc; see.speed = speed;
    // can a foot still get under him? Only upright, and only as fast as legs go
    const cp = Math.sqrt(Math.max(0.2, high(c)) / G), over = less(plus(c, joint(PELVIS, 0, -0.95, 0), -1), n), upright = ease(0.55, 0.85, see.up) * ease(0.5, 0.72, high([P[0], P[1], P[2]])), step = upright * ready * ease(R.legs[1], R.legs[0], speed); see.step = m.stepping = m.stepping > 0.02 || m.t < 0.3 ? Math.min(step, m.stepping + dt * 12) : 0;
    const back = ease(0.05, R.sit[4], -faces) * (1 - step * 0.8), tuck = clamp(back + 0.9 * A[20] * (1 - step), 0, 1), fore = 1 - tuck; see.tuck = tuck; see.catch = fore * (1 - step);

    // back and neck
    const sideways = clamp(see.side, -1, 1), roll = sideways * (1 - ease(0.5, 0.9, Math.abs(faces))) * (1 - step), trunk = clamp((R.trunk[1] + 0.5 * A[19]) * ready, 0, 2);
    const fold = mix(mix(R.trunk[0], 0.05, step), R.curl[2], tuck) - 0.45 * A[13], twist = -R.turnIn * roll * fore + 0.5 * A[15], lean = 0.35 * A[14]; goal(WAIST, lean, twist, clamp(fold, -1.05, 0.4), trunk);
    const headUp = high(spotAt(HEADS)), near = ease(1.0, 0.35, headUp), nod = mix(R.nod * near, R.curl[3], tuck) * (1 - step) + 0.4 * A[16]; goal(NECK, clamp(-0.45 * sideways * near * (1 - tuck * 0.5) + 0.4 * A[17], -0.6, 0.6), clamp(-0.5 * roll, -0.9, 0.9), clamp(nod, -0.8, 0.9), (0.6 + 0.8 * near) * ready);

    // arms
    const way = speed > 0.6 ? unit(along) : less(front, n), run = Math.min(1, speed / 4);
    for (let s = 0; s < 2; s++) {
      const z = s ? 1 : -1, a = s * 3, sh = joint(CHEST, 0, S.spine, z * S.shoulder), hs = high(sh), carries = hit[GLOVES + s] > 40 ? 1 : 0, out = unit(plus(less(right, n), [0, 0, 0]));
      let to = plus(plus(sh, n, -hs), way, (R.ahead + 0.3 * A[a]) * run); to = plus(to, less(front, n), 0.12 * (1 - run)); to = plus(to, out, z * (R.out + 0.25 * A[a + 2])); to = plus(to, n, 0.05 - R.push * carries + 0.25 * A[a + 1]);
      let d = plus(to, sh, -1); const l = Math.sqrt(dot(d, d)) || 1e-6, reach = clamp(Math.min(l, R.reach), 0.2, 0.55); d = [d[0] / l, d[1] / l, d[2] / l]; const hand = plus(sh, d, reach), fr = unit(plus(plus(front, up, 0.6), out, -z * 0.35));
      limb(sh, hand, fr, S.upper, S.fore, 1, q1, 0, q1, 4); // the elbow points back and out
      const j = SHOULDER + s, e = ELBOW + s, f = clamp(mix(R.brace[0], R.brace[1], carries) * (1 + 0.8 * A[6 + s]) * ready, 0, 2); toward(j, Q, CHEST * 4, q1, 0, f); toward(e, q1, 0, q1, 4, f);
      // tucked they come in to the chest; running they swing against the legs
      const swing = step * sin(m.phase * 6.2832) * (s === m.foot ? -1 : 1), wT = tuck, wS = step; const blend = (jj, x, y, zz, k) => { if (k <= 0) return; quat.exp(q1, 0, x, y, zz); let sg = 0; for (let i = 0; i < 4; i++) sg += want[jj * 4 + i] * q1[i]; sg = sg < 0 ? -1 : 1; let l2 = 0; for (let i = 0; i < 4; i++) { want[jj * 4 + i] = want[jj * 4 + i] * (1 - k) + q1[i] * sg * k; l2 += want[jj * 4 + i] * want[jj * 4 + i]; } l2 = Math.sqrt(l2); for (let i = 0; i < 4; i++) want[jj * 4 + i] /= l2; };
      blend(j, -z * (R.arm[0] + 0.3 * A[a + 2]), z * 0.5, R.arm[1] + 0.5 * A[a], wT); blend(e, 0, 0, R.arm[2] + 0.5 * A[a + 1], wT); blend(j, -z * 0.45, 0, 0.35 + 0.7 * swing, wS * 0.8); blend(e, 0, 0, 1.15, wS * 0.8);
    }

    // legs
    const sat = Math.max(hit[SEATS], hit[SEATS + 1], hit[SEATS - 3]) > 40 || m.sat ? 1 : 0; m.sat = tuck > 0.2 ? sat : 0; const legs = clamp((mix(R.down[2], sat ? R.sit[3] : R.sit[2], tuck) + 0.5 * A[18]) * ready, 0, 2), thigh = sat ? R.curl[0] : R.sit[0], knees = sat ? R.curl[1] : R.sit[1];
    for (let s = 0; s < 2; s++) {
      const z = s ? 1 : -1, lift = 0.7 * A[8 + s], bend = 0.8 * A[10 + s], hip = high(joint(PELVIS, 0, 0, z * S.hip)), pad = high(spotAt(PADS + s)), flat = ease(0.55, 0.3, hip), lay = -(clamp((hip - pad) / S.thigh, -0.2, 0.9) + R.shoe); // once he is low his shins lie back so that his toes slide along // down on his pads: thighs a little ahead of the trunk, shins folded behind. Tucked: knees to the chest
      goal(HIP + s, z * -(0.16 + 0.35 * Math.max(0, A[12]) - 0.1 * tuck), 0, clamp(mix(R.down[0], thigh, tuck) + lift, -0.4, 2.1), legs); goal(KNEE + s, 0, 0, clamp(mix(mix(R.down[1], lay, flat), knees, tuck) - bend * (1 - 0.6 * flat * (1 - tuck)), -2.5, -0.05), legs); goal(ANKLE + s, 0, 0, mix(R.down[3], -0.2, tuck), 0.5 * ready);
    }
    if (see.step > 0.02) running(A, see.step, n, high, c, along, speed, legs, dt);
    for (let j = 0; j < firm.length; j++) firm[j] = clamp(firm[j], 0, 2);
  }

  /** On his feet: one carries him, the other goes to where he will be. */
  function running(A, k, n, high, c, along, speed, legs, dt) {
    const R = REFLEX, quick = 1 + 0.35 * A[23]; let st = m.foot; const T = R.stance + R.swing; m.phase += (dt / (m.out ? T : T)) * 2 * quick * 0.5;
    const down = hit[TOES + 1 - st] + hit[HEELS + 1 - st] > 60; if (m.phase >= 0.5 || (down && m.phase > 0.28)) { m.phase = 0; m.foot = st = 1 - st; m.down = 0; }
    const q = clamp(m.phase / 0.5, 0, 1), ahead = speed > 0.5 ? unit(along) : less(dir(PELVIS, 1, 0, 0), n), fr = less(dir(PELVIS, 1, 0, 0), n), rt = less(dir(PELVIS, 0, 0, 1), n);
    // hips should be upright, turned toward the way he goes
    const face = unit(plus(unit(fr), ahead, 1.2 * Math.min(1, speed / 1.5))), lean = clamp(R.lean[0] + R.lean[1] * speed, -0.3, 0.3), Y = unit(plus(n, ahead, lean)), Z = unit(cross(face, Y)), X = cross(Y, Z); quat.axes(q1, 0, X, Y, Z); const pel = Float64Array.from(q1.subarray(0, 4)), hips = high([P[0], P[1], P[2]]), sink = V[0] * n[0] + V[1] * n[1] + V[2] * n[2];
    const limbQ = new Float64Array(8);
    for (let s = 0; s < 2; s++) {
      const z = s ? 1 : -1, root = joint(PELVIS, 0, 0, z * S.hip), stand = s === st; let end;
      if (stand) { const a = joint(FOOT + s, 0, -S.thigh - S.shin, z * S.hip); end = plus(plus(a, n, S.ankle - high(a)), n, -clamp((R.tall - hips) * R.hold[0] - R.hold[1] * sink, -0.03, R.hold[2])); } // pushes harder the lower he is
      else { const left = (1 - q) * T * 0.5, reach = clamp(speed * (left + R.stance * 0.5 + R.brake + 0.08 * A[21]), 0, R.most), foot = plus(plus(plus(c, n, -high(c) + S.ankle), ahead, reach), rt, z * R.wide + 0.12 * A[22]); const a = joint(FOOT + s, 0, -S.thigh - S.shin, z * S.hip); end = plus(foot, n, R.lift * sin(3.1416 * Math.min(1, q * 1.1)) + 0.02); void a; }
      limb(root, end, unit(plus(face, rt, z * 0.1)), S.thigh, S.shin, -1, limbQ, 0, limbQ, 4); const f = mix(legs, stand ? R.firm[0] : R.firm[1], k);
      toward(HIP + s, stand ? pel : Q, 0, limbQ, 0, f); toward(KNEE + s, limbQ, 0, limbQ, 4, f); quat.axes(q1, 0, face, n, cross(face, n)); toward(ANKLE + s, Q, (SHIN + s) * 4, q1, 0, stand ? R.firm[2] : 0.6);
    }
    goal(WAIST, 0, 0, 0, 1.3); firm[NECK] = 0.8;
    // ankles and toes balance him while a foot is down: more than two balls under a stiff foot can do, so that share is given to his hips straight, never more than aid[2] Nm
    if (hit[TOES + st] + hit[HEELS + st] > 60) { quat.from(q1, 0, Q, 0, pel, 0); quat.log(q1, 4, q1, 0); quat.turn(q1, 0, Q, 0, q1[4], q1[5], q1[6]); let l = 0; for (let i = 0; i < 3; i++) { q1[i] = q1[i] * R.aid[0] - W[i] * R.aid[1]; l += q1[i] * q1[i]; } l = k * Math.min(1, R.aid[2] / (Math.sqrt(l) || 1)) * dt; body.twist(PELVIS, q1[0] * l, q1[1] * l, q1[2] * l); }
  }

  return { sense, act, feel, steer, see, m, by, start(foot = 0) { m.t = m.stun = m.phase = m.stepping = m.out = m.down = m.sat = m.hurt = m.gone = 0; by.fill(0); m.foot = foot; see.tuck = see.catch = see.step = see.soon = 0; }, save: () => [m.t, m.stun, m.phase, m.foot, m.stepping, m.out, m.down, m.sat, m.hurt, m.gone, see.tuck, see.catch, see.step, see.soon], load: (a) => { [m.t, m.stun, m.phase, m.foot, m.stepping, m.out, m.down, m.sat, m.hurt, m.gone, see.tuck, see.catch, see.step, see.soon] = a; } };
}
