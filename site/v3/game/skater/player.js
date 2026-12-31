/* The new skater, beta's (`newSkater` in site/v3/app.js, off with ?beta=1&feat=-newskater), in the shape the game knows (docs/game/CONTRACTS.md section 6), so that score, screen, sound, modes and clips can use it in place of sim/rider.js. No DOM, deterministic.
   rider.js moves him. This file says what happened in the game's events, pays the game's points for it, and fills the fields others read.
     points   the same tables as the old skater (sim/tricks.js, endDrift in sim/drift.js), so a combo is worth the same. What a slide is worth comes from its angle, time and speed as before
     burst    the push from a drift gate or a slipstream works. The boost meter does not exist: boost is null, which hides it on the screen, and nothing fills it
     body.s   is what others may read. Written back into the ride are only the fields others write: vx, vz, burst, safeT, stance and slick */
import { PI, cos, sin, clamp, wrap } from '../core/dmath.js';
import { DT, STATE, BTN, EV } from '../core/const.js';
import { HASH0, hashNum } from '../core/hash.js';
import { announce, nearestCar, BAIL } from '../sim/body.js';
import { driftState, startDrift, endDrift, burstPush } from '../sim/drift.js';
import { T, TRICKS, spinTrick, heldPoints, speedPoints } from '../sim/tricks.js';
import { HELD as PAID, DRIFT } from '../sim/points.js';
import { createVehicle } from '../sim/vehicle.js';
import { createRider, MOVE, FOOT, RIDER } from './rider.js';
import { createStreet } from './street.js';
import { SETUPS } from './setups.js';
import { createPose, STYLE } from '../render/pose.js';
import { createAhead } from './ahead.js';
import { GRAZE } from './graze.js';
import { JOINT_NUMBERS } from './fallen.js';
import { SKATER_SCALE, ENTITY_SCALE } from '../render/scale.js';
const down = (move) => move === MOVE.FALL || move === MOVE.UP;

const RIDES = [null, SETUPS.kick, SETUPS.race]; // by s.ride; open/gear.js names them
const CAUSE = [0, BAIL.WOBBLE, BAIL.LANDING, BAIL.LANDING, BAIL.WOBBLE, BAIL.WALL, BAIL.CAR, BAIL.LANDING]; // by WHY in rider.js
const WIDE = 1.17; // these slides stop short of square (BOARD.side), where the old ones went past it: how much wider one counts, so that a check is a check

// @sec: what the drawing needs beyond the game's own fields, as plain numbers, for clips
const SOLO = ['bank', 'astray', 'deep', 'near', 'pop', 'push', 'risk', 'turn'], FREE = SOLO.length, BOARD_AT = FREE + 26, TILT = BOARD_AT + 7, HELD = TILT + 1; // clips are kept in the browser: whatever is new goes at the end, and one that lacks it reads as 0
// what the physics of the simulated skater (player2.js) says about his body, all pose.js reads of it: 1 before it when there is any. For every other skater these stay 0
const PHYS = ['hCom', 'thetaLat', 'thetaLon', 'xCop', 'yOut', 'psiPelvis', 'psiUpper', 'swingA', 'swingS', 'armSpread', 'gloveLoad', 'gloveSide', 'gloveX', 'gloveY'], PHYS_AT = HELD + 1, unit = (k) => (k === 'gloveLoad' ? 100 : 1); // N in hundreds: a number that travels is at most 16
// and where his body is one jointed whole (CHEST in skater/biomech.js; then the 1 is a 2): where his hips point, what holds, turns and brakes him (m/s2), the joints of his arms, what he tenses, his knees, and how he moves
const JOINTS = ['hipsAt', 'pushUp', 'pushLat', 'pushLon', 'damp', 'skill', 'strength'], LISTS = [['arms', 6], ['tense', 3], ['knees', 2]], JOINTS_AT = PHYS_AT + 1 + PHYS.length, tens = (k) => (k.startsWith('push') ? 10 : 1);
// and where he stands on his board: half the distance between his feet (m, 0: as his style has it), and how far he stands ahead of its middle
const STANDS_AT = JOINTS_AT + JOINTS.length + LISTS.reduce((n, l) => n + l[1], 0);
// and what his hand is about to glide along (graze.js)
const GRAZE_AT = STANDS_AT + 2;
// and a fall of a body with weight (fallen.js): how much of him it is, then his joints
export const FALL_AT = GRAZE_AT + 5;
export const MORE = FALL_AT + 1 + JOINT_NUMBERS;
/** What graze.js says, as it is. */
export function packGraze(q, o) { for (let i = 0; i < 5; i++) o[GRAZE_AT + i] = q[i]; }
/** feet: hw.feet ({ half, mid }, m) or null. */
export function packStand(feet, o) { o[STANDS_AT] = feet ? feet.half : 0; o[STANDS_AT + 1] = feet ? feet.mid : 0; }
/** The physics' numbers `b` into figure `o`. on: does he ride by them now? They are kept up to date when not, so that nothing is drawn half way to 0. */
export function packPhysics(b, on, o) {
  o[PHYS_AT] = on ? (b.arms ? 2 : 1) : 0; for (let i = 0; i < PHYS.length; i++) o[PHYS_AT + 1 + i] = (b[PHYS[i]] || 0) / unit(PHYS[i]); if (!b.arms) return;
  let k = JOINTS_AT; for (const j of JOINTS) o[k++] = (b[j] || 0) / tens(j); for (const [l, n] of LISTS) for (let i = 0; i < n; i++) o[k++] = b[l] ? b[l][i] : 0;
}
function unpackJoints(o, b) {
  if (o[PHYS_AT] < 1.5) { b.hipsAt = 0; for (const [l] of LISTS) b[l] = null; return; } // a clip from before
  let k = JOINTS_AT; for (const j of JOINTS) b[j] = o[k++] * tens(j); for (const [l, n] of LISTS) { const q = b[l] ||= new Array(n); for (let i = 0; i < n; i++) q[i] = o[k++]; }
}
function pack(p, o) {
  for (let i = 0; i < FREE; i++) o[i] = p[SOLO[i]] || 0; const f = p.free; let k = FREE; o[k++] = f.off; o[k++] = f.down; o[k++] = f.hold; o[k++] = f.at[0]; o[k++] = f.at[1]; o[k++] = f.trunk; o[k++] = f.hip === null ? 0 : 1; o[k++] = f.hip || 0;
  for (const q of f.feet) for (let i = 0; i < 6; i++) o[k++] = q[i]; for (const q of f.hands) for (let i = 0; i < 3; i++) o[k++] = q[i]; for (let i = 0; i < 7; i++) o[k++] = p.deckAt[i]; o[TILT] = p.tilt || 0; o[HELD] = p.grab || 0;
}
/** style: how this skater moves, see STYLE in render/pose.js; when it is another object he goes over to it from where he is. Gives a figure read from a clip (core/clip.js), or drawn between two ticks (app.js), its body back: p.figure to the fields pose.js and render/entities.js read. Never call it on body.s itself. */
export function dress(p, style = null) {
  const o = p.figure; if (!o) return p; if (p.state === STATE.BLOCKING) { p.free = p.deckAt = p.next = p.body = p.bio = p.fallen = null; return p; } /* stopping a car: the old figure has the raised hand */ for (let i = 0; i < FREE; i++) p[SOLO[i]] = o[i]; const f = p.ownFree || (p.ownFree = { at: [0, 0], feet: [[], []], hands: [[], []] }); p.free = f; let k = FREE; f.off = o[k++]; f.down = o[k++]; f.hold = o[k++]; f.at[0] = o[k++]; f.at[1] = o[k++]; f.trunk = o[k++]; const has = o[k++] > 0.5, hip = o[k++]; f.hip = has ? hip : null;
  for (const q of f.feet) for (let i = 0; i < 6; i++) q[i] = o[k++]; for (const q of f.hands) for (let i = 0; i < 3; i++) q[i] = o[k++]; p.deckAt = p.ownDeck || (p.ownDeck = new Float32Array(7)); for (let i = 0; i < 7; i++) p.deckAt[i] = o[k++]; p.tilt = o[TILT] || 0; p.grab = o[HELD] || 0; p.apart = o[STANDS_AT] || 0; p.ahead = o[STANDS_AT + 1] || 0; const g = p.graze ||= [0, 0, 0, 0, 0]; for (let i = 0; i < 5; i++) g[i] = (GRAZE.on && o[GRAZE_AT + i]) || 0; /* clips from the day it was on have it too */ p.fallen = null; if (o[FALL_AT] > 0) { const l = p.ownFall ||= { j: new Float32Array(JOINT_NUMBERS), k: 0 }; l.k = o[FALL_AT]; for (let i = 0; i < JOINT_NUMBERS; i++) l.j[i] = o[FALL_AT + 1 + i] - 4; p.fallen = l; } p.bio = null; if (o[PHYS_AT] > 0.5) { p.bio = p.ownBio ||= {}; for (let i = 0; i < PHYS.length; i++) p.bio[PHYS[i]] = o[PHYS_AT + 1 + i] * unit(PHYS[i]); unpackJoints(o, p.bio); } p.air = ((p.air || 0) * SKATER_SCALE) / ENTITY_SCALE; p.next = p.next || null; if (!p.ownBody) p.ownBody = createPose(); if (p.ownStyle !== style) { Object.assign(p.ownBody.style, STYLE, style); p.ownStyle = style; } p.body = p.ownBody; return p; // the drawing raises a body by more than a skater is enlarged
}

/** The figure of somebody else between two poses that came a tenth of a second apart (net/client.js), f of the way from a to b. out: the rest of him there, already mixed; its slide and fakie are set too. */
export function blend(a, b, f, out) {
  const p = a.figure, q = b.figure, o = out.mixed ||= new Float32Array(p.length), HIP = FREE + 7; for (let i = 0; i < p.length; i++) o[i] = p[i] + (q[i] - p[i]) * f;
  if (p[HIP - 1] !== q[HIP - 1]) { const r = p[HIP - 1] ? p : q; o[HIP] = r[HIP]; } // only one of them says how high his hips are
  for (let i = BOARD_AT; i < BOARD_AT + 4; i++) { const whole = i === BOARD_AT + 2 && b.state !== STATE.AIR ? PI : 2 * PI, d = q[i] - p[i]; o[i] = p[i] + (d - whole * Math.round(d / whole)) * f; } // a board that has landed counts from nothing again, and looks the same turned half round
  if (!p[STANDS_AT] !== !q[STANDS_AT]) o[STANDS_AT] = (f < 0.5 ? p : q)[STANDS_AT];
  { const r = p[GRAZE_AT] === q[GRAZE_AT] && Math.abs(p[GRAZE_AT + 4] - q[GRAZE_AT + 4]) < 1e-3 ? null : p[GRAZE_AT] > q[GRAZE_AT] ? p : p[GRAZE_AT] < q[GRAZE_AT] ? q : f < 0.5 ? p : q; if (r) for (let i = GRAZE_AT; i < FALL_AT; i++) o[i] = r[i]; } // another thing to glide along is not half way between the two
  if (!p[FALL_AT] !== !q[FALL_AT]) { const r = f < 0.5 ? p : q; for (let i = FALL_AT; i < MORE; i++) o[i] = r[i]; }
  o[HELD] = (f < 0.5 ? p : q)[HELD]; if (p[PHYS_AT] !== q[PHYS_AT]) o[PHYS_AT] = (f < 0.5 ? p : q)[PHYS_AT]; if (p[JOINTS_AT] * q[JOINTS_AT] < 0) { const r = f < 0.5 ? p : q; for (let i = PHYS_AT; i < FALL_AT; i++) o[i] = r[i]; } /* his other end leads now: all of it is counted from there */ const e = (back) => wrap(out.yaw - out.h - (back ? PI : 0)); out.fakie = a.fakie !== b.fakie && Math.abs(e(a.fakie)) > PI / 2 ? b.fakie : a.fakie; out.slide = e(out.fakie); return o;
}

/** createBody(world, 'skater' | 'bus' | 'car'), as in sim/rider.js. */
export function createBody(world, kind = 'skater') {
  if (kind !== 'skater') return createVehicle(world, kind);
  const course = createStreet(world), r = createRider(course), car = {}, input1 = { steer: 0, thr: 0, btn: 0 };
  /* what the points and events need to remember, all of it saved. The drift fields are the ones sim/drift.js works on */
  const d = { ...driftState(), turned: 0, peak: 0, thrown: 0, style: 0, sit: 0, sitV: 0, wasted: 0, press: 0, low: 0, spinDir: 0, sh: 0, letGo: false, hung: false, late: false, spun: false, more: false, speed: 0, fakie: false, stance: 1, node: -1, h: 0,
    on: false, manT: 0, missT: 0, gesture: 0, foot: 0, toldState: STATE.STOPPED, toldBoost: false, vx: 0, vz: 0 }, KEYS = Object.keys(d);
  const s = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0, vAir: 0, lean: 0, pitch: 0, onRoad: false, node: -1, edge: -1, state: STATE.STOPPED, trick: 0, get boost() { return null; }, set boost(v) {}, burst: 0, stance: 1, slick: 0.4, strength: 1, safeT: 0, btn: 0, // strength: how hard and fast he can throw himself and the board, 1 the most measured in people, 0.5 to 2 (opt.body in slide.js)
    trucks: 0.3, rebound: 0.5, ride: 0, // how his board is set up (opt in slide.js), and which it is, of RIDES
    // the old skater's, which the new one has no use for
    charge: 0, chargeLvl: 0, flip: 0, grab: 0, spin: 0, kick: 0, kickF: 0, crouch: 0, bal: 0, dab: 0, airbrake: 0, foot: -1, mongo: 0, move: undefined, afoot: false, body: createPose(), figure: new Float32Array(MORE) };
  let emit = () => {}; const see = createAhead();
  const trick = (id, pts) => { if (pts > 0) emit(EV.TRICK, id, pts); };

  function hear(what, a, b) {
    const v = r.s.speed;
    if (what === 'jump') emit(EV.JUMP, a, b);
    else if (what === 'fall') { d.on = false; d.holdT = d.driftPts = d.manT = 0; emit(EV.BAIL, v, CAUSE[a]); }
    else if (what === 'wall') emit(EV.WALL_HIT, a, 0); else if (what === 'car') { d.missT = 90; emit(EV.CAR_HIT, a, b); } else if (what === 'back') { d.on = false; d.holdT = d.driftPts = d.manT = 0; emit(EV.RESPAWN, 0, 0); }
    else if (what === 'land') {
      emit(EV.LAND, a, b); const k = b ? 1 : 0.5, sp = r.m.popped ? spinTrick(r.m.half) : 0; let any = false;
      if (r.m.did > 0) { trick(r.m.did, speedPoints(TRICKS[r.m.did].pts * k, v)); any = true; } if (sp) { trick(sp, speedPoints(TRICKS[sp].pts * k, v)); any = true; }
      if (!r.m.popped) { if (r.m.fly >= 24) trick(T.BIG_AIR, speedPoints((TRICKS[T.BIG_AIR].pts + r.m.fly * PAID.air) * k, v)); } else if (!any) trick(T.OLLIE, speedPoints(TRICKS[T.OLLIE].pts * k, v));
    }
  }

  /** A slide from its first tick to its last, paid when it ends however it ends, except in a fall. */
  function slides() {
    const q = r.s, on = q.on && r.m.move === MOVE.RIDE; d.speed = q.speed; d.node = s.node; if (!on && !d.on) { if (d.linkT > 0) d.linkT--; d.h = q.h; return; }
    if (on && !d.on) { d.low = q.low; d.stance = s.stance; d.fakie = q.fakie; startDrift(d, q.dir, true); d.on = true; d.h = q.h; }
    if (on) {
      const a = Math.abs(q.slide); d.holdT++; d.peak = Math.max(d.peak, a * WIDE); d.turned = q.turned; d.late = !!q.hung; d.fakie = q.fakie; d.style = s.style; d.driftTurn += wrap(q.h - d.h); if (d.node >= 0) { let paid = false; for (let i = 0; i < 8; i++) if (d['paid' + i] === d.node + 1) paid = true; if (!paid) d.driftNode = d.node + 1; }
      if (a > 0.2 && q.open <= Math.abs(q.turned)) d.driftPts += Math.min(a, 1) * q.speed * q.speed * DRIFT.rate;
    } else { if (r.m.move === MOVE.RIDE) d.turned = q.turned; endDrift(d, false, trick); d.on = false; }
    d.h = q.h;
  }

  function nearMiss(cars) { // cars that only just missed him
    if (d.missT > 0) { d.missT--; return; } if (!cars || !cars.n || r.s.speed <= 6 || r.m.safe || down(r.m.move) || (r.m.move === MOVE.AIR && r.m.A > 1.5)) return; nearestCar(cars, r.s.x, r.s.z, RIDER.wide0, r.s.vx, r.s.vz, car); if (car.i < 0 || car.gap < 0 || car.gap >= 0.9) return;
    const i = car.i, x = r.s.vx - cars.speed[i] * cos(cars.h[i]), z = r.s.vz - cars.speed[i] * sin(cars.h[i]); if (x * x + z * z > 36) { d.missT = 90; trick(T.NEAR_MISS, speedPoints(TRICKS[T.NEAR_MISS].pts, r.s.speed)); }
  }

  /** Fill body.s from the ride. */
  function show() {
    const q = r.s, m = r.m, u = course.look(q.x, q.z, q.h), air = m.move === MOVE.AIR; r.show(s); // the drawing's fields first
    s.onRoad = !!u.onRoad; s.edge = u.edge; s.node = u.node; s.vAir = air ? m.vA : m.vy; s.gvy = m.gvy; s.air = air || m.move === MOVE.FALL ? Math.max(0, m.A) : 0;
    s.state = m.move === MOVE.FALL || m.move === MOVE.UP ? STATE.BAIL : air ? STATE.AIR : m.move === MOVE.MANUAL ? STATE.MANUAL : m.foot === FOOT.REST ? (d.gesture ? STATE.BLOCKING : STATE.STOPPED) : s.state === STATE.SLIDE ? STATE.SLIDE : STATE.RIDE; s.gesture = s.state === STATE.BLOCKING ? d.gesture : 0;
    s.slideDir = d.slideDir; s.linkT = d.linkT; s.driftPts = d.on ? d.driftPts : 0; s.edging = q.on && q.edge; s.load = 0.8 + 0.2 * (s.near || 0); s.wobble = m.move === MOVE.RIDE ? clamp((q.risk - 1) / (RIDER.lost - 1), 0, 1) : 0; s.carve = s.sh = q.hand; s.bal = m.move === MOVE.MANUAL ? clamp(m.bal, -1, 1) : 0; s.popped = air && m.popped; s.letGo = q.on && q.open > Math.abs(q.turned); s.boosting = s.burst > 0; s.safeT = m.safe; s.downT = 0; s.next = null; s.btn = m.btn; s.mongo = m.foot ? m.mongo : 0;
    s.peak = d.on ? d.peak : 0; d.vx = s.vx = q.vx; d.vz = s.vz = q.vz; pack(s, s.figure);
  }

  function place(x, z, h, speed = 0) { const o = r.opt; o.stance = s.stance; r.place(x, z, wrap(h), speed); if (speed <= 0.3) { r.m.foot = FOOT.REST; r.m.ft = 1; r.m.off = 1; } d.on = false; d.holdT = d.driftPts = d.linkT = d.manT = d.gesture = d.foot = 0; s.burst = 0; show(); }

  /** What others may choose about him, handed to the ride. */
  const tune = () => { const o = r.opt; o.slick = s.slick; o.body = s.strength; o.trucks = s.trucks; o.rebound = s.rebound; o.board = RIDES[s.ride] || null; o.real = world.real ? 1 : 0; };

  function step(input, env, emitFn = () => {}) {
    emit = emitFn; const was = r.m.move, stood = r.m.foot === FOOT.REST; r.opt.stance = s.stance; tune(); r.m.safe = s.safeT;
    if (s.vx !== d.vx || s.vz !== d.vz) { r.s.vx = s.vx; r.s.vz = s.vz; } // a slipstream pulled at him
    if (env && env.wetMinute != null) world.minute = env.wetMinute; if (input.btn & ~r.m.btn & BTN.HORN && !(input.btn & BTN.HOLD)) emit(EV.HORN, -1, 0); // with HOLD it is AFOOT (rider.js)
    if (s.burst > 0) { s.burst--; if (was === MOVE.RIDE && !r.s.on) { const a = burstPush(r.s.speed) * DT, c = cos(r.s.h), n = sin(r.s.h); r.s.vx += c * a; r.s.vz += n * a; } }
    input1.steer = input.steer; input1.thr = input.thr; input1.btn = input.btn; if (d.gesture && (Math.abs(input.steer) > 2 || input.btn & BTN.GRAB)) d.gesture = 0;
    const cars = env && env.cars, manual = r.m.move === MOVE.MANUAL ? r.m.t : 0, grab = r.m.grab, grabT = r.m.grabT; r.step(input1, null, cars, hear);
    if (grab && r.m.grab !== grab && !down(r.m.move)) trick(grab, heldPoints(grab, grabT, r.s.speed));
    if (r.m.foot === FOOT.DOWN && d.foot !== FOOT.DOWN) emit(EV.PUSH, r.s.speed, r.m.kf); d.foot = r.m.foot; if (r.m.foot !== FOOT.REST) d.gesture = 0;
    if (was === MOVE.MANUAL && r.m.move !== MOVE.MANUAL && !down(r.m.move)) trick(T.MANUAL, heldPoints(T.MANUAL, manual, r.s.speed));
    nearMiss(cars); show(); s.next = r.riding ? see(r.slider, course, input1, 22) : null; slides(); s.driftPts = d.on ? d.driftPts : 0; s.slideDir = d.slideDir; s.linkT = d.linkT;
    s.toldState = d.toldState; s.toldBoost = d.toldBoost; announce(emit, s); d.toldState = s.toldState; d.toldBoost = s.toldBoost; emit = () => {};
  }

  /** 1 palm, 2 finger, 0 stop: only standing still. */
  function block(gesture) { if (gesture && r.m.foot === FOOT.REST) { d.gesture = gesture; s.state = STATE.BLOCKING; s.gesture = gesture; return true; } if (!gesture) { d.gesture = 0; if (s.state === STATE.BLOCKING) { s.state = STATE.STOPPED; s.gesture = 0; } } return false; }

  // @sec: saving: the ride, what is remembered here, and what others may have set
  const OWN = ['stance', 'slick', 'burst', 'vx', 'vz', 'safeT', 'strength', 'trucks', 'rebound', 'ride'], bools = KEYS.map((k) => typeof d[k] === 'boolean'), sizes = r.save().map((a) => a.length), LEN = sizes[0] + sizes[1] + KEYS.length + OWN.length;
  function save(out = new Float64Array(LEN)) { const [a, b] = r.save(); out.set(a, 0); out.set(b, sizes[0]); let k = sizes[0] + sizes[1]; for (const f of KEYS) out[k++] = +d[f]; for (const f of OWN) out[k++] = s[f]; return out; }
  function load(a) { if (a.length !== LEN) throw new Error('body.load: expected ' + LEN + ' numbers, got ' + a.length); r.load([a.slice(0, sizes[0]), a.slice(sizes[0], sizes[0] + sizes[1])]); let k = sizes[0] + sizes[1]; KEYS.forEach((f, i) => { d[f] = bools[i] ? a[k++] !== 0 : a[k++]; }); const own = () => OWN.forEach((f, i) => { s[f] = a[k + i]; }); own(); r.opt.stance = s.stance; tune(); course.tell(r.s.y, r.m.lift); show(); own(); }
  function hash() { let h = HASH0; for (const v of save()) h = hashNum(h, v); return h; }
  return { kind, s, place, step, block, addBoost() {}, save, load, hash, rider: r };
}
