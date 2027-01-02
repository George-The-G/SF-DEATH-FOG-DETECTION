/* A trial, nothing of it is in the game (George, 2027-01-02: "try full skeleton beside it"): the whole body of a fall (skater/tumble.js: thirteen parts, twelve joints with muscles) stands on the board of today's rider, with nothing but his shoes on the deck to hold him.
   Today's rider rides; the deck goes where his goes. Every tick the whole body is told the pose today's rider is drawn in and has to get there and stay up by himself:
     calmest()  plans the next second: where he pushes on the deck and how he turns his trunk, so that the middle of his weight stays near the pose
     spread()   how every part has to speed up for that while his shoes stay on the deck
     think()    what the road then has to push with, what his shoes can take of it, and from the feet up what each joint has to do
   No push on him from outside, except gravity and the wind. What he gets that a person doesn't: he knows a second ahead what today's rider does, ankles and hips bend further than in a fall, his parts go through each other (WHOLE: ahead, hip, ankle, thin). What a person has and he doesn't: he can't steer the board back under himself.
   Result: of 1,200 made-up slides he was lost in 554, today's rider in none (tools/play/whole.mjs; a shoe 16 cm off its place counts, even if he still stands: without that 483). He follows a pose that has its weight more than 10 cm past the edge of what his shoes can hold 30 % of the time. He would need a training of his own, in which he steers. */
import { J } from '../game/render/rig.js';
import { createTumble, quat, BODY, SIZE, SPOTS, PARTS, PELVIS, CHEST, HEAD, UPPER, FORE, THIGH, SHIN, FOOT, HIP, KNEE, ANKLE, HEELS, GLOVES } from '../game/skater/tumble.js';
import { limb } from '../game/skater/reflex.js';

const S = SIZE, G = 9.81, TICK = 1 / 60;
/* deck: m from the street to where his shoes stand. rub: how much more the grip tape holds than a road. firm: of each joint, 1 as people hold themselves. foot: how hard a shoe is kept still on the deck, 1/s. ahead: ticks he knows before. light: least share of his weight on a foot. across, sturdy: Nm of his hips sideways and his ankles. knees: m between them at least. thin: his parts go through each other. hip, ankle: rad they bend further than in a fall. back: folded more than this he rounds his back, by how much of it, at most. trunk, arm, leg: how each goes after its place in the pose, 1/s2 and 1/s. quick: rad/s2 at most of a part. throws: Nm at most he throws his trunk and arms round with. holds: share of what the tape holds that he uses. pair: of his weight, each way, to turn against the board. sole: m from the heel's middle where a shoe starts and ends. heel: rad his heels stay lower than drawn. help: [Nm, N] of a hand of a god, only to measure. follow: height of his weight, 1/s2 and 1/s. room, costs: see calmest(). turns: kg m2 of what he turns to balance, for 80 kg. lunge: m outside his shoes that he makes up for with his trunk at most. most: m/s2 up or down. feel: s over which he notices. air: drag, kg/m. off: m a shoe may be from its place before he is off the board. stand: where his weight may come down when nothing disturbs him, from his heels (0) to his toes (1), and the least share on a foot */
export const WHOLE = { deck: 0.115, rub: 1.35, firm: 0.1, foot: 44, ahead: 60, light: 0.0948, across: 130, sturdy: [70, 55, 130], knees: 0.15, thin: true, hip: [0.45, 0.2, 0.1], ankle: [0.25, 0.35, 0.2], back: [0.9, 0.5, 0.7], trunk: [17, 42.2], arm: [9.79, 10.3], leg: [64.2, 43], quick: 60, throws: 193, holds: 0.9, pair: 0.0674, sole: [-0.045, 0.15], heel: 0.2, help: [0, 0], follow: [16.4, 0.549], room: [0.0384, 0.0819], costs: [0.0257, 2.63, 1.3, 0.501, 0.307], turns: 12.8, lunge: 0.0934, most: 9, feel: 0.0118, air: 0.27, off: 0.16, stand: [0.3, 0.75, 0.2] };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v) => { const l = Math.hypot(...v) || 1e-9; return v.map((x) => x / l); }, plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], less = (v, n) => plus(v, n, -dot(v, n));

/** lb: his weight. rider: one of createCompare().riders, ridden with `alone`. */
export function createWhole(rider, { strength = 1 } = {}) {
  const kg = rider.body.sim.bio.cfg.mass, body = createTumble({ mass: kg, strength }), { P, Q, V, want, firm, planes, hit } = body, q = new Float64Array(PARTS * 4), t = new Float64Array(16), ref = createTumble({ mass: kg }), mid = [0, 0, 0], midV = [0, 0, 0], goalV = [0, 0, 0], goalA = [0, 0, 0], deck = { x: 0, y: 0, z: 0, yaw: 0, n: [0, 1, 0], v: [0, 0, 0], turns: [0, 0, 0] };
  const W = { body, q, dv: [], t: 0, down: 0, why: '', off: 0, force: [0, 0, 0], hips: [0, 0, 0], deck, ref, kg }; W.error = 0; const goal = [0, 0, 0]; let shoes = null;
  for (let s = 0; s < 2; s++) for (const [j, more] of [[HIP, WHOLE.hip], [ANKLE, WHOLE.ankle]]) for (let m = 0; m < 3; m++) { const k = (j + s) * 3 + m; body.lo[k] -= more[m]; body.hi[k] += more[m]; } for (let s = 0; s < 2; s++) { body.most[(HIP + s) * 3 + 1] = WHOLE.across; for (let m = 0; m < 3; m++) body.most[(ANKLE + s) * 3 + m] = WHOLE.sturdy[m]; } // see WHOLE
  body.thin = WHOLE.thin;
  planes.length = 0; planes.push({ x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, vx: 0, vz: 0, rub: 1, to: HEELS }, { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, vx: 0, vy: 0, vz: 0, rub: WHOLE.rub, turns: deck.turns, from: HEELS, to: SPOTS });

  /** What today's rider does this tick, kept until the whole body gets there: the deck, and his joints as drawn. */
  function look() {
    const b = rider.body, bs = b.sim.s, way = b.s.stance, psi = b.s.yaw, lean = (bs.phiF + bs.phiR) / 2, j = Float64Array.from(rider.pose.ownBody.joints), c = Math.cos(psi), s = Math.sin(psi), g = rider.grade ?? 0, o = [b.s.x, b.s.y, b.s.z];
    const fore = [c, -g * c, s], right = [-s, g * s, c], n0 = unit(cross(right, fore)), up = unit(plus(n0, right, Math.sin(lean))); // leaning to the right the deck's upper side looks to the right
    const at = (k) => { const x = j[k * 3], y = j[k * 3 + 1], z = -way * j[k * 3 + 2], wx = x * c - z * s, wz = x * s + z * c; return [o[0] + wx, o[1] - g * wx + y, o[2] + wz]; };
    return { at, o, psi, lean, n0, up, fore, right, v: [0, 0, 0], turns: [0, 0, 0], side: (k, s2) => at(k + ((s2 ? 1 : -1) * way > 0 ? 0 : 1)), feet: [{}, {}] };
  }
  const axes = (k, Y, Zish) => { const Z = unit(less(Zish, Y)); quat.axes(q, k * 4, cross(Y, Z), Y, Z); };
  /** The turn of every part in the pose of r; real: his legs as they have to be between the hips and the shoes he has now. */
  function pose(r, real, over = [0, 0, 0]) {
    const hips = r.at(J.HIPS), chest = r.at(J.CHEST), stick = unit(plus(chest, hips, -1)), hipZ = plus(r.side(J.HIPN, 1), r.side(J.HIPN, 0), -1), shZ = plus(r.side(J.SHN, 1), r.side(J.SHN, 0), -1); 
    // drawn, his back is a stick. Folded deep, a person bends about half of it in the back: his hips alone don't go that far
    const thighs = unit(plus(plus(r.side(J.KNEEN, 0), r.side(J.KNEEN, 1)), hips, -2)), fold = Math.acos(clamp(-dot(stick, thighs), -1, 1)), round = clamp((fold - WHOLE.back[0]) * WHOLE.back[1], 0, WHOLE.back[2]), Zh = unit(less(hipZ, stick)), low = plus(stick.map((x) => x * Math.cos(round)), cross(Zh, stick), Math.sin(round)), spine = unit(plus(chest, plus(hips, low, S.waist), -1));
    axes(PELVIS, low, hipZ); axes(CHEST, spine, shZ);
    const head = unit(plus(r.at(J.HEAD), chest, -1)); axes(HEAD, head, shZ); 
    for (let s = 0; s < 2; s++) {
      const z = s ? 1 : -1; quat.turn(t, 0, q, CHEST * 4, 0, 0, z * S.shoulder); const sh = plus(plus(hips, low, S.waist), plus([t[0], t[1], t[2]], spine, S.spine - S.waist)), a0 = r.side(J.SHN, s), el = plus(r.side(J.ELBN, s), a0, -1), ha = plus(r.side(J.HANDN, s), a0, -1), d = unit(ha); let fr = less(el, d).map((v) => -v); if (Math.hypot(...fr) < 0.02) { quat.turn(t, 0, q, CHEST * 4, 1, 0, 0); fr = [t[0], t[1], t[2]]; }
      limb(sh, plus(sh, ha), unit(fr), S.upper, S.fore, 1, q, (UPPER + s) * 4, q, (FORE + s) * 4);
      // his feet: where they stand on the deck, flat on it
      const o = r.o, an = plus(r.side(J.ANKN, s), o, -1), to = plus(r.side(J.TOEN, s), o, -1), flat = unit(less(plus(to, an, -1), r.up)), lift = Math.max(0, Math.asin(clamp(dot(plus(an, to, -1), r.up) / Math.hypot(...plus(an, to, -1)), -1, 1)) - 0.27 - WHOLE.heel); // how far his heel is off the deck, rad
      const toe = plus(plus(o, less(to, r.up)), r.up, WHOLE.deck), ahead = plus(flat.map((x) => x * Math.cos(lift)), r.up, -Math.sin(lift)), upF = unit(less(r.up, ahead)), f = r.feet[s]; f.lift = lift; f.at = plus(plus(toe, ahead, -0.16), upF, S.ankle); f.toe = toe; quat.axes(q, (FOOT + s) * 4, ahead, upF, cross(ahead, upF));
      quat.turn(t, 0, q, 0, 0, 0, z * S.hip); const drawn = plus(hips, [t[0], t[1], t[2]]), root = real ? body.at([0, 0, 0], 0, PELVIS, 0, 0, z * S.hip) : plus(drawn, over), ank = real ? body.at([0, 0, 0], 0, FOOT + s, 0, -S.thigh - S.shin, z * S.hip) : f.at, out = plus(r.side(J.KNEEN, s), plus(drawn, f.at).map((v) => v / 2), -1);
      const two = plus(r.side(J.KNEEN, 1), r.side(J.KNEEN, 0), -1), gap = WHOLE.knees - Math.hypot(...two), knee = gap > 0 ? plus(out, unit(two), z * gap / 2) : out; // his knees don't go through each other
      limb(root, ank, unit(knee), S.thigh, S.shin, -1, q, (THIGH + s) * 4, q, (SHIN + s) * 4);
    }
    return hips;
  }
  /* What every joint has to push with, worked out from the feet up: how each part should speed up to get to its place, what the road has to push with for that, whether his shoes can take it, and what is then left for each joint. */
  const drive = body.drive = new Float64Array(body.JOINT.length * 3), aa = Array.from({ length: PARTS }, () => [0, 0, 0]), al = Array.from({ length: PARTS }, () => [0, 0, 0]), pj = body.JOINT.map(() => [0, 0, 0]), before = new Float64Array(PARTS * 4), wr = new Float64Array(PARTS * 3); let seen = false;
  const turnOf = (i, v) => { const { il } = body; quat.back(t, 0, Q, i * 4, ...v); quat.turn(t, 4, Q, i * 4, t[0] / il[i * 3], t[1] / il[i * 3 + 1], t[2] / il[i * 3 + 2]); return [t[4], t[5], t[6]]; }; // inertia times v
  /** The spot under each shoe (u: from his heels, 0, to his toes, 1; on a shoe whose heel is up only the toes) and the share his right foot carries, that come nearest to pushing through p. lo, hi, few: how far he would go with each. */
  function press(p, sole, toes, n, lo = 0, hi = 1, few = WHOLE.light) {
    const O = WHOLE.sole, from = [0, 1].map((s) => (shoes[s].lift > 0.04 && !(hi === 1 && hit[HEELS + s] > 15) ? 0.16 : O[0])), ends = from.map((f) => Math.max(f, O[1])); let u = 0.5, share = 0.5, got, spots;
    for (let k = 0; k < 6; k++) { spots = [0, 1].map((s) => plus(sole[s], toes[s], from[s] + (ends[s] - from[s]) * u)); const l = plus(spots[1], spots[0], -1); share = clamp(dot(plus(p, spots[0], -1), l) / dot(l, l), few, 1 - few); got = plus(plus([0, 0, 0], spots[0], 1 - share), spots[1], share); const d = less(plus(p, got, -1), n), g = plus(toes[0].map((x) => x * (1 - share) * (ends[0] - from[0])), toes[1], share * (ends[1] - from[1])); if (k < 5) u = clamp(u + dot(d, g) / (dot(g, g) + 1e-5), lo, hi); }
    return { u, share, got, spots };
  }
  /** x nearest to x0 with A x = b (rows of A: at most 5, of 6). */
  function nearest(A, b, x0) {
    const n = A.length, M = A.map((r, i) => [...A.map((q, j) => r.reduce((s, v, m) => s + v * q[m], 0) + (i === j ? 1e-5 : 0)), b[i] - r.reduce((s, v, m) => s + v * x0[m], 0)]);
    for (let i = 0; i < n; i++) { for (let j = i + 1; j < n; j++) { const f = M[j][i] / M[i][i]; for (let m = i; m <= n; m++) M[j][m] -= f * M[i][m]; } } const y = new Array(n); for (let i = n - 1; i >= 0; i--) { let v = M[i][n]; for (let j = i + 1; j < n; j++) v -= M[i][j] * y[j]; y[i] = v / M[i][i]; }
    return x0.map((v, m) => v + A.reduce((s, r, i) => s + r[m] * y[i], 0));
  }
  const arm = (i, j) => plus(pj[j], [body.P[i * 3], body.P[i * 3 + 1], body.P[i * 3 + 2]], -1), goes = (i, r, a = al[i]) => { const w = [body.W[i * 3], body.W[i * 3 + 1], body.W[i * 3 + 2]]; return plus(cross(a, r), cross(w, cross(w, r))); }; // how a point of a part, r from its middle, speeds up besides what its middle does
  /** How every part speeds up when the middle of his weight is to do so by `go` and his shoes stay where they stand on the deck: the legs bend as they must for that. */
  function spread(go, al0, pivot) {
    const { im } = body, hip = [0, 0, 0]; let top = [...go];
    for (let k = 0; k < 5; k++) {
      aa[0] = top; for (let j = 0; j < HIP; j++) { const [a, b] = body.JOINT[j]; aa[b] = plus(plus(aa[a], goes(a, arm(a, j))), goes(b, arm(b, j)), -1); }
      for (let s = 0; s < 2; s++) {
        const th = THIGH + s, sh = SHIN + s, fo = FOOT + s, h = plus(aa[0], goes(0, arm(0, HIP + s))), part = [body.P[fo * 3], body.P[fo * 3 + 1], body.P[fo * 3 + 2]]; aa[fo] = plus(footA[s], goes(fo, plus(pivot[s], part, -1)), -1); const ank = plus(aa[fo], goes(fo, arm(fo, ANKLE + s)));
        // ankle = hip + thigh turned + shin turned; the knee only folds
        const r1 = plus(pj[KNEE + s], pj[HIP + s], -1), r2 = plus(pj[ANKLE + s], pj[KNEE + s], -1), no = [0, 0, 0], still = plus(plus(h, goes(th, r1, no)), goes(sh, r2, no)), b = plus(ank, still, -1), A = [[0, r1[2], -r1[1], 0, r2[2], -r2[1]], [-r1[2], 0, r1[0], -r2[2], 0, r2[0]], [r1[1], -r1[0], 0, r2[1], -r2[0], 0]];
        for (const ax of [[1, 0, 0], [0, 1, 0]]) { quat.turn(t, 0, Q, th * 4, ...ax); A.push([-t[0], -t[1], -t[2], t[0], t[1], t[2]]); b.push(0); }
        const x = nearest(A, b, [...al0[th], ...al0[sh]]); al[th] = x.slice(0, 3); al[sh] = x.slice(3); aa[th] = plus(h, goes(th, arm(th, HIP + s)), -1); aa[sh] = plus(ank, goes(sh, arm(sh, ANKLE + s)), -1);
      }
      const mean = [0, 0, 0]; for (let i = 0; i < PARTS; i++) for (let m = 0; m < 3; m++) mean[m] += aa[i][m] / im[i] / body.mass; const d = plus(go, mean, -1); if (Math.hypot(...d) < 0.01) break; top = plus(top, d, 1.15);
    }
  }
  const footA = [[0, 0, 0], [0, 0, 0]], deckA = [[0, 0, 0], [0, 0, 0]];
  function think(r) {
    const O = WHOLE, n = r.up, { im } = body, c = body.middle([0, 0, 0]), v = body.middle([0, 0, 0], V), part = (i, a = P) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];
    body.JOINT.forEach(([a, , at], j) => body.at(pj[j], 0, a, ...at));
    // how fast each part turns in the pose he follows
    if (seen) for (let i = 0; i < PARTS; i++) { quat.from(t, 0, before, i * 4, q, i * 4); quat.log(t, 4, t, 0); quat.turn(t, 8, before, i * 4, t[4], t[5], t[6]); for (let m = 0; m < 3; m++) wr[i * 3 + m] += (clamp(t[8 + m] / TICK, -12, 12) - wr[i * 3 + m]) * TICK / (O.feel + TICK); } before.set(q); seen = true;
    for (let i = 0; i < PARTS; i++) { const leg = i >= THIGH, [k, d] = leg ? O.leg : i >= UPPER ? O.arm : O.trunk; quat.from(t, 0, Q, i * 4, q, i * 4); quat.log(t, 4, t, 0); quat.turn(t, 8, Q, i * 4, t[4], t[5], t[6]); let l = 0; for (let m = 0; m < 3; m++) { al[i][m] = k * t[8 + m] + d * (wr[i * 3 + m] - body.W[i * 3 + m]); l += al[i][m] ** 2; } l = Math.sqrt(l); if (l > O.quick) for (let m = 0; m < 3; m++) al[i][m] *= O.quick / l; }
    const toes = [0, 1].map((s) => { quat.turn(t, 0, Q, (FOOT + s) * 4, 1, 0, 0); return unit(less([t[0], t[1], t[2]], n)); }), sole = [0, 1].map((s) => plus(plus(body.at([0, 0, 0], 0, FOOT + s, 0.16, -S.thigh - S.shin - 0.035, (s ? 1 : -1) * S.hip), n, -0.04), toes[s], -0.16)), along = plus(sole[1], sole[0], -1), span = dot(along, along);
    /* Where he pushes on the deck is what moves the middle of his weight, and that place can't be outside his shoes. Falling to one side, he pushes further out on that side than he falls (far: by how much; 1 would only stop the fall getting worse) */
    const want_ = [0, 0, 0]; let target; {
      const e = plus(c, goal, -1), de = plus(v, goalV, -1), up = clamp(-O.follow[0] * dot(e, n) - O.follow[1] * dot(de, n), -O.most, O.most), tilt = [0, 0, 0], tiltV = [0, 0, 0];
      for (const [i, much] of [[PELVIS, 0.35], [CHEST, 0.65]]) { quat.from(t, 0, q, i * 4, Q, i * 4); quat.log(t, 4, t, 0); quat.turn(t, 8, q, i * 4, t[4], t[5], t[6]); for (let m = 0; m < 3; m++) { tilt[m] += t[8 + m] * much; tiltV[m] += (body.W[i * 3 + m] - wr[i * 3 + m]) * much; } }
      const x = [less(e, n), less(de, n), cross(n, tilt), cross(n, tiltV)], [onTo, spin] = r.plan(x), to = plus(plus(r.at0, r.mid0), onTo), g = press(to, sole, toes, n), over = less(plus(to, g.got, -1), n), l = Math.hypot(...over), help = plus(spin, over, l > 1e-6 ? -Math.min(1, O.lunge / l) : 0);
      target = g; W.over = l; W.xi = x[0]; for (let i = 0; i < 3; i++) want_[i] = goalA[i] + r.w * r.w * (x[0][i] - (g.got[i] - r.at0[i]) + help[i]) + n[i] * up; const k = dot(want_, n) - dot(goalA, n) - up; for (let i = 0; i < 3; i++) want_[i] -= n[i] * k;
    }
    let force, p, twist, share1, spots; const al0 = al.map((x) => [...x]), pivot = [0, 1].map((s) => plus(sole[s], toes[s], shoes[s].lift > 0.04 && hit[HEELS + s] <= 15 ? 0.16 : 0.05));
    for (let s = 0; s < 2; s++) { const fo = FOOT + s, here = plus(pivot[s], [deck.x, deck.y, deck.z], -1), dv = plus(deck.v, cross(deck.turns, here)), rr = plus(pivot[s], part(fo), -1), vf = plus(part(fo, V), cross(part(fo, body.W), rr)); for (let m = 0; m < 3; m++) { const a = clamp((dv[m] - (W.dv[s] ? W.dv[s][m] : dv[m])) / TICK, -25, 25); deckA[s][m] += (a - deckA[s][m]) * 0.6; footA[s][m] = deckA[s][m] + clamp(O.foot * (dv[m] - vf[m]), -15, 15); } W.dv[s] = dv; }
    for (let go = 0; go < 5; go++) { const end = go === 4;
      spread(want_, al0, pivot);
      const L = [0, 0, 0]; for (let i = 0; i < PARTS; i++) { const x = cross(plus(part(i), c, -1), aa[i]), y = turnOf(i, al[i]); for (let m = 0; m < 3; m++) L[m] += x[m] / im[i] + y[m]; }
      { const x = cross(plus(part(CHEST), c, -1), wind); for (let m = 0; m < 3; m++) L[m] -= x[m]; } force = plus([want_[0], want_[1] + G, want_[2]].map((x) => x * body.mass), wind, -1); let N = dot(force, n); if (N < 30) { force = plus(force, n, 30 - N); N = 30; }
      const side = less(force, n), ls = Math.hypot(...side), hold = O.holds * N; if (ls > hold) force = plus(plus([0, 0, 0], n, N), side, hold / ls);
      // (p - c) x force = L: where on the deck that push has to go through
      const high = dot(plus(c, sole[0], -1), n), base = plus(c, n, -high), m0 = plus(L, cross(plus(base, c, -1), force), -1), off = cross(n, m0).map((x) => x / N); p = plus(base, off); twist = dot(plus(L, cross(plus(p, c, -1), force), -1), n);
      const g = target, lack = less(plus(p, g.got, -1), n), got = g.got; share1 = g.share; spots = g.spots;
      W.lack = Math.hypot(...lack);
      const spare = O.pair * 2 * Math.min(share1, 1 - share1) * N * Math.sqrt(span), wrung = clamp(twist, -spare, spare) - twist; W.wrung = wrung;
      if (end && W.lack > 1e-3) { const d = less(plus(got, base, -1), n), M = plus(cross(d, n).map((x) => x * N), L, -1), side = cross(M, n).map((x) => x / high); force = plus(n.map((x) => x * N), less(side, n)); { const sd = less(force, n), l = Math.hypot(...sd); if (l > O.holds * N) force = plus(n.map((x) => x * N), sd, O.holds * N / l); } twist = dot(plus(L, cross(plus(got, c, -1), force), -1), n); spread(plus(plus(force, wind).map((x) => x / body.mass), [0, G, 0], -1), al0, pivot); } // what is still missing he can't have: his weight goes another way than he wants
      if (end || (W.lack < 1e-3 && Math.abs(wrung) < 1)) break; // his shoes can't push from there: he throws his trunk and arms round instead
      const more = plus(cross(lack.map((x) => -x), force), n, wrung), lm = Math.hypot(...more), cut = Math.min(1, O.throws / (lm || 1)); let I = 0; const ax = unit(more); for (const i of [PELVIS, CHEST, HEAD, UPPER, UPPER + 1, FORE, FORE + 1]) { const d = less(plus(part(i), c, -1), ax); I += dot(d, d) / im[i] + dot(turnOf(i, ax), ax); } for (const i of [PELVIS, CHEST, HEAD, UPPER, UPPER + 1, FORE, FORE + 1]) al[i] = plus(al[i], more, cut / I);
    }
    W.force = force; const between = less(plus(spots[1], spots[0], -1), n), across = unit(cross(n, between)), pair = clamp(-twist / Math.hypot(...between), -O.pair * 2 * Math.min(share1, 1 - share1) * dot(force, n), O.pair * 2 * Math.min(share1, 1 - share1) * dot(force, n)), f = [plus(force.map((x) => x * (1 - share1)), across, pair), plus(force.map((x) => x * share1), across, -pair)];
    { const line = unit(between); let apart = 0; for (let s = 0; s < 2; s++) { const h = body.at([0, 0, 0], 0, PELVIS, 0, 0, (s ? 1 : -1) * S.hip), d = plus(spots[s], h, -1); apart += 0.5 * dot(f[s], n) * (s ? 1 : -1) * dot(d, line) / Math.max(0.3, -dot(d, n)); } apart = Math.max(0, apart); const slips = (k) => f.some((x, s) => Math.hypot(...less(plus(x, line, s ? -k : k), n)) > O.holds * dot(x, n)); for (let k = 0; k < 8 && apart && slips(apart); k++) apart *= k < 7 ? 0.7 : 0; f[0] = plus(f[0], line, apart); f[1] = plus(f[1], line, -apart); } // his feet push outward against the grip tape, so that each leg pushes toward its own hip
    // from the ends of his limbs inward
    const Fo = Array.from({ length: PARTS }, () => null), To = []; for (let i = 0; i < PARTS; i++) { const a = plus(aa[i], [0, G, 0]); Fo[i] = a.map((x) => x / im[i]); if (i === CHEST) Fo[i] = plus(Fo[i], wind, -1); To[i] = turnOf(i, al[i]); if (i >= FOOT) { const s = i - FOOT; Fo[i] = plus(Fo[i], f[s], -1); To[i] = plus(To[i], cross(plus(spots[s], part(i), -1), f[s]), -1); } } // each about its own middle
    for (let j = body.JOINT.length - 1; j >= 0; j--) {
      const [a, b] = body.JOINT[j], tq = plus(To[b], cross(plus(part(b), pj[j], -1), Fo[b])), kp = body.JOINT[j][7], firmness = O.firm; // on part b, about the joint
      Fo[a] = plus(Fo[a], Fo[b]); To[a] = plus(plus(To[a], tq), cross(plus(pj[j], part(a), -1), Fo[b]));
      const rel = plus(plus(part(b, body.W), part(a, body.W), -1), plus(al[b], al[a], -1), 0.583 * TICK), d = plus(tq, rel, kp * firmness * BODY.damp + BODY.own * (j === 1 ? 0.4 : 1)); quat.back(t, 0, Q, a * 4, ...d); for (let m = 0; m < 3; m++) drive[j * 3 + m] = t[m]; quat.from(want, j * 4, Q, a * 4, Q, b * 4); firm[j] = firmness;
    }
  }
  /** The calmest way on from here, half a second and more ahead, worked out from the end back (linear, so quick). Two things he can do: move where he pushes on the deck, and turn his trunk. Four that count: how far the middle of his weight is from the drawn pose, how fast, how far his trunk is from it, how fast. COSTS: how much of each is as bad as the next (room: m from the middle of his shoes along and across the deck; m of trunk turning, m, m/s, rad, rad/s). */
  function calmest(onTo) {
    const [cp, cd, cx, cv, ca, cs] = [onTo, ...WHOLE.costs].map((x) => 1 / (x * x)), Qd = [cx, cv, ca, cs], h = TICK; let P = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => (i === j ? Qd[i] * 10 : 0))), S = [0, 1, 2, 3].map(() => [0, 0, 0]), K, F;
    for (let k = queue.length - 4; k >= 3; k--) {
      const w2 = queue[k].w ** 2, turn = w2 * (queue[k].hi * kg) / (WHOLE.turns * kg / 80), m0 = queue[k].mid0;
      // next = A now + B do + g, each row for one of the four
      const A = [[1 + w2 * h * h, h, 0, 0], [w2 * h, 1, 0, 0], [0, 0, 1, h], [0, 0, 0, 1]], B = [[-w2 * h * h, w2 * h * h], [-w2 * h, w2 * h], [0, turn * h * h], [0, turn * h]], g = [m0.map((x) => -x * w2 * h * h), m0.map((x) => -x * w2 * h), [0, 0, 0], [0, 0, 0]];
      const PA = P.map((r) => [0, 1, 2, 3].map((j) => r[0] * A[0][j] + r[1] * A[1][j] + r[2] * A[2][j] + r[3] * A[3][j])), PB = P.map((r) => [0, 1].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j] + r[3] * B[3][j])), Pg = P.map((r, i) => [0, 1, 2].map((m) => r[0] * g[0][m] + r[1] * g[1][m] + S[i][m]));
      const M = [0, 1].map((i) => [0, 1].map((j) => B.reduce((a, r, q) => a + r[i] * PB[q][j], i === j ? [cp, cd][i] : 0))), det = M[0][0] * M[1][1] - M[0][1] * M[1][0], V = [[M[1][1] / det, -M[0][1] / det], [-M[1][0] / det, M[0][0] / det]];
      const BA = [0, 1].map((i) => [0, 1, 2, 3].map((j) => B.reduce((a, r, q) => a + r[i] * PA[q][j], 0))), Bg = [0, 1].map((i) => [0, 1, 2].map((m) => B.reduce((a, r, q) => a + r[i] * Pg[q][m], 0)));
      K = [0, 1].map((i) => [0, 1, 2, 3].map((j) => -V[i][0] * BA[0][j] - V[i][1] * BA[1][j])); F = [0, 1].map((i) => [0, 1, 2].map((m) => -V[i][0] * Bg[0][m] - V[i][1] * Bg[1][m]));
      const AP = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => A.reduce((a, r, q) => a + r[i] * PA[q][j], i === j ? Qd[i] : 0))); P = AP.map((r, i) => r.map((x, j) => x + BA[0][i] * K[0][j] + BA[1][i] * K[1][j])); S = [0, 1, 2, 3].map((i) => [0, 1, 2].map((m) => A.reduce((a, r, q) => a + r[i] * Pg[q][m], 0) + BA[0][i] * F[0][m] + BA[1][i] * F[1][m]));
    }
    return { F, K, best: [0, 1, 2].map((m) => -S[0][m] / P[0][0]) }; // best: where he best begins
  }
  const moved = [[0, 0], [0, 0]]; // m each shoe has crept along and across the deck from where it is drawn
  const queue = []; let wind = [0, 0, 0]; W.queue = queue; W.moved = moved;
  const drag = (v) => { const f = -Math.hypot(...v) * WHOLE.air; return v.map((x) => x * f); }; // N, on his chest
  /** How the deck and the drawn pose move at r, from the ticks on both sides of it, and where the push from the road has to go through the deck for that: at0. lands: how far that is from where his shoes can push comfortably (WHOLE.stand), past: from where they can push at all. */
  function plan(k) {
    const r = queue[k], w = Math.min(3, k, queue.length - 1 - k), a = queue[k - w], b = queue[k + w], T = w * TICK; const known = r.w && r.wide >= w; r.wide = w;
    if (known); else if (w) { r.v = plus(b.o, a.o, -1).map((x) => x / 2 / T); r.goalV = plus(b.mid, a.mid, -1).map((x) => x / 2 / T); r.goalA = [0, 1, 2].map((i) => clamp((b.mid[i] + a.mid[i] - 2 * r.mid[i]) / T / T, -12, 12)); } else { r.v ??= [0, 0, 0]; r.goalV ??= [0, 0, 0]; r.goalA ??= [0, 0, 0]; }
    const n = r.up, need = plus(plus(r.goalA, [0, G, 0]), drag(r.goalV), -1 / kg), hi = Math.max(0.3, dot(plus(r.mid, r.feet[0].toe, -1), n)), N = Math.max(4, dot(need, n)); r.w = Math.sqrt(N / hi); r.hi = hi; r.at0 = plus(r.mid, need, -hi / N);
    shoes = r.feet; const toes = r.feet.map((f) => unit(less(plus(f.toe, f.at, -1), n))), soles = r.feet.map((f, s) => plus(plus(plus(f.toe, toes[s], -0.16), r.fore, moved[s][0]), r.right, moved[s][1])), g = press(r.at0, soles, toes, n, ...WHOLE.stand); r.lands = less(plus(g.got, r.at0, -1), n); r.past = less(plus(press(r.at0, soles, toes, n).got, r.at0, -1), n); const under = r.feet.map((f, s) => plus(plus(plus(f.toe, toes[s], -0.16 + (WHOLE.sole[1] + (f.lift > 0.04 ? 0.16 : WHOLE.sole[0])) / 2), r.fore, moved[s][0]), r.right, moved[s][1])); r.mid0 = less(plus(under[0].map((x, m) => (x + under[1][m]) / 2), r.at0, -1), n);
  }
  /** A hand of a god, only to measure how much he lacks: help[0] Nm at most that hold his hips and chest to the pose, help[1] N at most that hold the middle of his weight. */
  function helped() {
    const cut = (x, l) => { const k = Math.hypot(...x); return k > l ? x.map((a) => (a * l) / k) : x; }, c = body.middle([0, 0, 0]), v = body.middle([0, 0, 0], V), push = cut([0, 1, 2].map((m) => kg * (60 * (goal[m] - c[m]) + 12 * (goalV[m] - v[m]))), WHOLE.help[1]);
    for (let i = 0; i < PARTS; i++) for (let m = 0; m < 3; m++) V[i * 3 + m] += (push[m] / kg) * TICK;
    for (const [i, part] of [[PELVIS, 0.4], [CHEST, 0.6]]) { quat.from(t, 0, Q, i * 4, q, i * 4); quat.log(t, 4, t, 0); quat.turn(t, 8, Q, i * 4, t[4], t[5], t[6]); const tq = cut([0, 1, 2].map((m) => 400 * t[8 + m] + 40 * (wr[i * 3 + m] - body.W[i * 3 + m])), WHOLE.help[0] * part); quat.back(t, 0, Q, i * 4, ...tq); for (let m = 0; m < 3; m++) t[m] *= body.il[i * 3 + m] * TICK; quat.turn(t, 4, Q, i * 4, t[0], t[1], t[2]); for (let m = 0; m < 3; m++) body.W[i * 3 + m] += t[4 + m]; }
  }
  /** One tick, after the rider's own. He rides WHOLE.ahead ticks behind today's rider, so that he knows that much of what he is going to do. */
  W.look = look;
  /** He is off the board: nothing holds him to the pose any more, he falls as he is. */
  function falls() { if (planes.length > 1) { planes.length = 1; body.drive = null; for (let j = 0; j < firm.length; j++) firm[j] = 0.25; } body.step(TICK); return true; }
  W.step = (r1 = look()) => {
    if (W.down) return falls();
    { const r = r1, hips = pose(r, false); ref.place(q, ...hips); ref.middle(mid); r.mid = [...mid]; r.hips = hips; queue.push(r); } if (queue.length < WHOLE.ahead + 4) return false;
    if (queue.length > WHOLE.ahead + 4) queue.shift(); for (let k = 0; k < queue.length; k++) plan(k);
    const r = queue[3], b = queue[4]; // along the deck he has far more room to push than across it: one plan for each
    const ways = [[r.fore, calmest(WHOLE.room[0])], [less(cross(r.fore, r.up), r.up), calmest(WHOLE.room[1])]]; r.plan = (x) => { const o = [[0, 0, 0], [0, 0, 0]]; for (const [way, { F, K }] of ways) for (let i = 0; i < 2; i++) { const k = dot(F[i], way) + K[i].reduce((a, g, j) => a + g * dot(x[j], way), 0); o[i] = plus(o[i], way, k); } return o; }; r.ahead = [0, 0, 0]; for (const [way, { best }] of ways) r.ahead = plus(r.ahead, way, dot(best, way));

    const turn = (x, y) => (x - y + 9.42477796) % 6.28318531 - 3.14159265, yawing = turn(b.psi, r.psi) / TICK, roll = (b.lean - r.lean) / TICK; r.turns = r.fore.map((x, i) => x * roll - r.n0[i] * yawing);
    [deck.x, deck.y, deck.z] = r.o; deck.yaw = r.psi; for (let i = 0; i < 3; i++) { deck.v[i] = (b.o[i] - r.o[i]) / TICK; deck.turns[i] = r.turns[i]; deck.n[i] = r.up[i]; goal[i] = r.mid[i]; goalV[i] = r.goalV[i]; goalA[i] = r.goalA[i]; }
    shoes = r.feet; if (W.t === 0) { pose(r, false, r.ahead); body.place(q, ...plus(r.hips, r.ahead), ...r.goalV); } pose(r, true); W.lands = r.lands; W.past = r.past;
    W.t++; const [g0, g1] = planes; for (const g of planes) { g.x = deck.x; g.y = deck.y; g.z = deck.z; } [g0.nx, g0.ny, g0.nz] = r.n0; [g1.nx, g1.ny, g1.nz] = r.up; g1.x += r.up[0] * WHOLE.deck; g1.y += r.up[1] * WHOLE.deck; g1.z += r.up[2] * WHOLE.deck; [g1.vx, g1.vy, g1.vz] = plus(deck.v, cross(deck.turns, r.up), WHOLE.deck);
    const c = body.middle([0, 0, 0]); wind = drag([V[CHEST * 3], V[CHEST * 3 + 1], V[CHEST * 3 + 2]]); think(r); body.knock(CHEST, ...wind.map((x) => x * TICK)); if (WHOLE.help[0] || WHOLE.help[1]) helped(); body.step(TICK);
    // is he still on it?
    for (let s = 0; s < 2; s++) { const d = less(plus(plus(body.at([0, 0, 0], 0, FOOT + s, 0.16, -S.thigh - S.shin - 0.075, (s ? 1 : -1) * S.hip), deck.v, -TICK), plus(r.feet[s].toe, cross(deck.turns, plus(r.feet[s].toe, r.o, -1)), TICK), -1), r.up); moved[s][0] = dot(d, r.fore); moved[s][1] = dot(d, r.right); } W.off = Math.max(Math.hypot(...moved[0]), Math.hypot(...moved[1]));
    quat.from(t, 0, Q, CHEST * 4, q, CHEST * 4); W.tilt = 114.6 * Math.acos(Math.min(1, Math.abs(t[0]))); // degrees his chest is from the pose
    W.error = Math.hypot(...plus(plus(c, goal, -1), [0, 0, 0]));
    if (!W.down) { let body0 = 0; for (let s = 0; s < HEELS; s++) if (s < GLOVES || s > GLOVES + 1) body0 += hit[s]; W.why = W.off > WHOLE.off ? 'off the board' : body0 > 20 ? 'on the road' : ''; if (W.why) W.down = W.t; }
    return true;
  };
  return W;
}
/** Him as a rider of the Compare tab. scout(): today's rider alone, the same ride from its start, one tick further with every call; he goes ahead, since the whole body has to know what is coming. Each tick of the page: step(x, z, stance), then `now` is { j, k } for the drawing (render/entities.js, fallen), or null while he isn't there yet. */
export function wholeRider(scout) {
  let w = null, n = 0; const out = { j: new Float32Array(51), k: 0 }, ahead = () => { const q = scout(); if (++n > 10) { w ??= createWhole(q); return w.step(); } return false; };
  for (let k = 0; k < WHOLE.ahead; k++) ahead();
  const R = { now: null, step(x, z, stance) { if (!ahead()) return; w.body.joints(out.j, x, z, stance); out.k = 1; R.now = out; }, get down() { return w ? w.down : 0; }, get off() { return w ? w.error * 100 : 0; } }; return R;
}
