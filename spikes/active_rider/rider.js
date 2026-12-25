/* EXPERIMENT, not in the game: everything the new skater does that is not carving or sliding. Pushing, the ollie and its flips, manuals, falling and getting up. No DOM, deterministic.

   Wraps slide.js, which goes on doing the riding. What is added is what slide.js has no room for: a foot that leaves the board, a board that leaves the feet, and a body that leaves both.
     push    the back foot lands on the road and stays where it landed while the board rolls on, so the shove lasts as long as the leg can reach: long from a standstill, short at speed. That, and
             a leg being weaker the faster it has to go, is what limits pushing. No top speed is written down
     pop     the legs throw the body up: the deeper the crouch, the longer they push and the higher it goes. The tail hits the road, the nose comes up, the front foot levels it
     flip    a flick lets the board go. It turns freely at the speed it was given; the feet wait above it and stop it when it is the right way up. Too little height and it is not round in time
     manual  a weight balanced over the back wheels
     fall    no ragdoll: the body goes on and does what it can. Slow enough it steps off and runs it out; faster it goes down on its knee pads and gloves, or sits down into the hill
   What it is called is read from what the board and the body did, not from what was asked.
   show() adds for the drawing: free (where the feet, the weight and the hands are, for pose.js) and deckAt (where the board is, for render/entities.js). */
import { PI, TAU, sin, cos, atan2, clamp, wrap } from '../../site/v3/game/core/dmath.js';
import { persistence } from '../../site/v3/game/sim/body.js';
import { pickFlip, TRICKS } from '../../site/v3/game/sim/tricks.js';
import { STATE, BTN } from '../../site/v3/game/core/const.js';
import { createSlider } from './slide.js';

const FLIPS = TRICKS.slice(0, 6).map((k) => (k ? [k.rollTurns, k.yawTurns, k.pitchTurns] : [0, 0, 0]));
const G = 9.81, DT = 1 / 60, DECK = 0.115, FEET = 0.26, SIZE = 1.0625; // SIZE: the figure is drawn this much larger than life (SKATER_SCALE), and a foot on the road must stay where it is drawn
export const MOVE = { RIDE: 0, POP: 1, AIR: 2, MANUAL: 3, FALL: 4, UP: 5 };
export const FOOT = { ON: 0, REACH: 1, DOWN: 2, BEHIND: 3, BACK: 4, REST: 5 };
export const RIDER = {
  leg: [5, 13], tired: 9, reach: [0.3, 0.52], long: 0.55, land: 0.2, wide: 0.2, // m/s2 a soft and a hard shove give; m/s at which a leg can no longer push; m behind the middle of the board the foot leaves the road, soft and hard; most s it stays; where it lands, ahead and to the side
  swing: 0.15, behind: [0.1, 0.34], home: 0.24,        // s to bring the foot down, to follow through soft and hard, and to put it back on the board
  legs: [15, 25], dip: 0.14, top: 3.7, strike: 13, nose: [0.42, 0.68], // m/s2 the legs throw the body up with, flicked softly and hard; m he sinks first if he stands; most m/s; rad/s the tail strike turns the board, and how far (rad)
  tuck: 0.27, clear: 0.2, most: 0.4,                   // m the feet come up under the body in an ollie; how far above a turning board they wait; as far as knees go
  spin: [9, 27], catch: 0.42, settle: 0.14,            // rad/s a flick can turn the board at; rad before flat at which the feet can stop it; s kept for landing
  turn: 9, crooked: 0.95, primo: 0.6,                  // rad/s the body can turn in the air; rad off the way it goes that can still be ridden out, and rad off flat that can still be stood on
  runs: 6.5, run: 4.2, knees: 4, seat: 4.6, up: 0.95, on: 0.35, // m/s he can still run at; m/s2 lost running, on knee pads, sitting; s to get up, and to step back on
  lost: 2.1, lostFor: 8,                              // risk (see slide.js) at which he is past saving, and for how many ticks
  axle: 0.27, tip: 0.3,                                // m from the middle to the back wheels; rad the board is tipped in a manual when it is in balance
};
const mix = (a, b, k) => a + (b - a) * k, soft = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

const fresh = () => ({
  move: 0, t: 0, btn: 0, held: 0, snap: 0,
  foot: 0, ft: 0, kf: 0, next: 0, fx: -FEET, fu: 0, fz: 0, x0: 0, u0: 0, z0: 0, off: 0, tilt: 0, // the foot that pushes: what it is doing, for how long, how hard; where it is (from the middle of the board, forward, up from the deck, toward the toes) and where that stroke of it began
  A: 0, vA: 0, b: 0, vb: 0, th: 0, w: 0, ground: 0,     // height of the body above riding, height of the board above the road, m; nose up, rad
  roll: 0, wr: 0, yaw: 0, wy: 0, flipP: 0, wp: 0, ask: 0, free: false, caught: false, fly: 0, spun: 0, spinV: 0, tk: 0, want: 0, goR: 0, goY: 0, goP: 0,
  bal: 0, balV: 0, how: 0, down: 0, lost: 0, stride: 0, bx: 0, bz: 0, bh: 0, bv: 0, side: 1, why: 0, v0: 0, get: 0, stood: 0,
});
const WHY = ['', 'lost his balance', 'landed on the edge of the board', 'landed too far round', 'the wheels bit'];

export function createRider(course, opt0 = {}) {
  const sl = createSlider(course, opt0), s = sl.s, m = fresh(), keep = persistence(m, Object.keys(m)), opt = sl.opt, input1 = { steer: 0, thr: 0, btn: 0 }; opt.weigh = 1; opt.falls = 1; opt.stance = 1; // stance: 1 goofy, -1 regular, for which way a fall goes
  let split = 0;
  const place = (x, z, h, v) => { sl.place(x, z, h, v); Object.assign(m, fresh()); };
  const free = { off: 0, down: 0, hold: 1, at: [0, 0], trunk: 0, hip: null, feet: [[FEET, 0, 0, 0, 0, 0], [-FEET, 0, 0, 0, 0, 0]], hands: [[0, 0, 0], [0, 0, 0]] }, deckAt = new Float32Array(7);

  // @sec: pushing
  const stage = (n) => { m.foot = n; m.ft = 0; m.x0 = m.fx; m.u0 = m.fu; m.z0 = m.fz; };
  function push(asked, hard, held) {
    const R = RIDER, dt = DT, v = s.speed; if (asked) { if (m.foot === FOOT.ON || m.foot >= FOOT.BEHIND) { if (v < 7.6) { m.kf = hard; stage(FOOT.REACH); } } else m.next = hard; }
    if (held && m.foot !== FOOT.ON && m.foot < FOOT.BEHIND) m.kf = Math.max(m.kf, hard); // the swipe is still going
    if (m.foot === FOOT.ON) { m.off = Math.max(0, m.off - dt * 6); if (v < 0.25) stage(FOOT.REST); else return; }
    m.ft += dt; m.off = Math.min(1, m.off + dt * 9); const f = m.kf, T = m.ft;
    if (m.foot === FOOT.REACH) { // forward past the board and down, already going back as fast as the road by the time it lands
      const k = clamp(T / R.swing, 0, 1), q = soft(k); m.fx = mix(m.x0, R.land, q) + 0.05 * sin(PI * k); m.fz = mix(m.z0, R.wide, q); m.fu = mix(m.u0, -DECK, k * k) + 0.05 * sin(PI * k); m.tilt = 0; if (k >= 1) stage(FOOT.DOWN);
    } else if (m.foot === FOOT.DOWN) {
      m.fx -= (v * dt) / SIZE; m.fu = -DECK; m.tilt = 1.0 * soft((R.land - m.fx) / (R.land + mix(R.reach[0], R.reach[1], f)));
      const a = mix(R.leg[0], R.leg[1], f) * clamp(1 - v / R.tired, 0, 1) * Math.min(1, T / 0.05), c = cos(s.psi + (s.fakie ? PI : 0)), n = sin(s.psi + (s.fakie ? PI : 0)); s.vx += c * a * dt; s.vz += n * a * dt;
      if (m.fx < -mix(R.reach[0], R.reach[1], f) || T > R.long) stage(FOOT.BEHIND);
    } else if (m.foot === FOOT.BEHIND) {
      const n = mix(R.behind[0], R.behind[1], f), k = clamp(T / n, 0, 1), q = 1 - (1 - k) * (1 - k); m.fx = mix(m.x0, -0.42 - 0.34 * f, q); m.fu = mix(m.u0, 0.02 + 0.3 * f * f, q); m.fz = mix(m.z0, 0.13, q); m.tilt = 1.0 + 0.2 * q;
      if (m.next) { m.kf = m.next; m.next = 0; stage(FOOT.REACH); } else if (k >= 1) stage(FOOT.BACK);
    } else if (m.foot === FOOT.BACK) {
      const k = clamp(T / R.home, 0, 1), q = soft(k); m.fx = mix(m.x0, -FEET, q); m.fu = mix(m.u0, 0, q) + 0.09 * sin(PI * k); m.fz = mix(m.z0, 0, q); m.tilt = mix(m.tilt, 0, 0.2); if (k >= 1) { stage(FOOT.ON); m.fx = -FEET; m.fu = m.fz = m.tilt = 0; }
    } else { // standing still: one foot on the road holds the board, and turns it back the way it was going
      const q = soft(T / 0.3); m.fx = mix(m.x0, -0.12, q); m.fu = mix(m.u0, -DECK, q) + 0.04 * sin(PI * clamp(T / 0.3, 0, 1)); m.fz = mix(m.z0, 0.24, q); m.tilt = 0; s.vx = s.vz = 0;
    }
  }

  // @sec: in the air
  const start = (snap) => { m.move = MOVE.POP; m.t = 0; m.snap = snap; m.ask = 0; m.th = m.w = m.b = m.vb = m.roll = m.yaw = m.flipP = m.wr = m.wy = m.wp = 0; m.free = m.caught = false; m.fly = m.spun = m.spinV = m.tk = 0; m.want = 0; if (m.foot) { stage(FOOT.ON); } };
  /** Seconds until the body is back at riding height. */
  const left = () => (m.vA + Math.sqrt(Math.max(0, m.vA * m.vA + 2 * G * Math.max(0, m.A - 0.03)))) / G;
  function pop() {
    const R = RIDER; m.t++; if (m.t === 1 && s.up > -R.dip) m.want = -R.dip; // standing up there is nothing to push with: down first
    if (m.want < 0) { s.upV = -3.4; s.up += s.upV * DT; if (s.up <= m.want) { m.want = 0; s.upV = 0; } } else { s.upV = Math.min(R.top, s.upV + mix(R.legs[0], R.legs[1], m.snap) * DT); s.up += s.upV * DT; }
    s.low = -s.up / 0.42; if (s.upV > 0 && s.up > -0.03) { m.move = MOVE.AIR; m.fly = 0; m.A = s.up; m.vA = s.upV; m.w = R.strike; m.ground = s.y; }
  }
  function flick(steer, thr) { m.ask = pickFlip(steer, thr); }
  function release() { // the front foot slides off the side of the nose and the back one scoops: how fast depends on how long there is
    const f = FLIPS[m.ask], T = Math.max(0.12, left() - RIDER.settle), rate = (turns) => (turns ? Math.sign(turns) * clamp((Math.abs(turns) * TAU - RIDER.catch * 0.6) / T, RIDER.spin[0] * Math.abs(turns), RIDER.spin[1]) : 0);
    m.goR = f[0]; m.goY = f[1]; m.goP = f[2]; m.wr = rate(f[0]); m.wy = rate(f[1]); m.wp = rate(f[2]); m.free = true; m.caught = false; m.vb = Math.min(m.vb, m.vA + 0.25); m.w = 0; m.ask = 0;
  }
  function air(steer, thr, pressed) {
    const R = RIDER, dt = DT; m.fly++; if (pressed & BTN.TRICK && !m.free) flick(steer * 127, thr * 127);
    s.x += s.vx * dt; s.z += s.vz * dt; const y = course.y(s.x, s.z), fell = y - m.ground; m.ground = y; s.y = y; m.A -= fell; m.b -= fell; // heights are above the road, and the road may drop away
    m.vA -= G * dt; m.A += m.vA * dt; s.load = 0; s.light = Math.max(0, s.light - 0.05);
    const tail = () => Math.max(0, 0.43 * sin(Math.max(0, m.th)) - 0.13), T = left(), top = mix(R.nose[0], R.nose[1], m.snap);
    // the knees come up under the body and reach for the road again
    const reach = soft(1 - (T - 0.02) / 0.2), tuck = mix(R.tuck * soft(m.fly / 8), -0.05, reach); m.tk += (tuck - m.tk) * 0.4;
    if (!m.free) {
      if (m.fly < 7 && m.w > 0) { m.th += m.w * dt; if (m.th >= top) { m.th = top; m.vb = m.vA + 0.9; m.w = 0; m.fly = Math.max(m.fly, 4); } m.b = Math.max(m.b, tail()); if (m.w > 0) { m.vb = m.vA; } }
      else { // the front foot drags it level, and shoes hold it under the feet
        const f = clamp((m.A + m.tk - m.b) * 260 + (m.vA - m.vb) * 26, -70, 45); m.vb += (f - G * (m.b > m.A + m.tk ? 1 : 0)) * dt; m.w += (-m.th * 170 - m.w * 22) * dt; m.th += m.w * dt; m.b += m.vb * dt; if (m.b < tail() && m.th > 0.05) { m.b = tail(); m.vb = Math.max(m.vb, 0); }
      }
      if (m.ask && m.fly > 7 && m.th < 0.45 && T > 0.12 && !m.caught) release();
    } else {
      m.vb -= G * dt; m.b += m.vb * dt; m.th *= 0.85; m.roll += m.wr * dt; m.yaw += m.wy * dt; m.flipP += m.wp * dt; if (m.b - m.A > 0.2) { m.b = m.A + 0.2; m.vb = Math.min(m.vb, m.vA); } // the soles are above it
      const to = (a, go) => (go ? Math.abs(go) * TAU - Math.abs(a) : 0), rest = Math.max(to(m.roll, m.goR), to(m.yaw, m.goY), to(m.flipP, m.goP)); if (rest < R.catch) { m.free = false; m.caught = true; m.w = 0; }
    }
    if (m.caught) { const near = (a, step) => Math.round(a / step) * step, hold = (a, w, step) => clamp((near(a, step) - a) * 26, -14, 14); m.wr = mix(m.wr, hold(m.roll, m.wr, TAU), 0.5); m.wy = mix(m.wy, hold(m.yaw, m.wy, PI), 0.5); m.wp = mix(m.wp, hold(m.flipP, m.wp, TAU), 0.5); m.roll += m.wr * dt; m.yaw += m.wy * dt; m.flipP += m.wp * dt; }
    // the body turns with the thumb, or squares up to the nearest half turn
    { const half = Math.round(m.spun / PI) * PI, w = Math.abs(steer) > 0.25 ? steer * R.turn : clamp((half - m.spun) * 9, -5, 5); m.spinV += (w - m.spinV) * 0.14; m.spun += m.spinV * dt; s.psi = wrap(s.psi + m.spinV * dt); s.r = m.spinV; }
    if (m.fly > 8 && m.vA < 0 && (m.b <= 0.004 || m.A < -0.05)) land();
  }
  let say = null;
  const off = (a, step) => Math.abs(a - Math.round(a / step) * step);
  function named() {
    const r = Math.round(m.roll / TAU), y = Math.round(m.yaw / PI), p = Math.round(m.flipP / TAU), b = Math.round(m.spun / PI), id = FLIPS.findIndex((f) => f[0] === r && f[1] * 2 === y && f[2] === p), flip = id > 0 ? TRICKS[id].name : id < 0 ? 'Flip' : '', turn = b ? `${Math.abs(b) * 180}` : '';
    return flip && turn ? `${flip} ${turn}` : flip || (turn ? `Ollie ${turn}` : 'Ollie');
  }
  function land() {
    const R = RIDER, name = named(), bad = off(m.roll, TAU) > R.primo || off(m.flipP, TAU) > R.primo, askew = off(m.yaw, PI), hit = -m.vA; s.up = clamp(m.A, -0.1, 0.12); s.upV = Math.max(-3.2, m.vA); s.low = -s.up / 0.42; s.load = 1.6; m.b = 0; m.move = MOVE.RIDE; m.th = m.roll = m.flipP = m.yaw = 0; s.lat = 0;
    let e = wrap(s.psi - s.h - (s.fakie ? PI : 0)); if (Math.abs(e) > PI / 2) { e -= e < 0 ? -PI : PI; s.fakie = !s.fakie; } s.slide = e; s.on = false; s.r = 0; s.coil = 0; s.push = s.pushV = s.astray = 0; s.hand = 0; m.A = 0;
    m.u0 = bad || askew > R.primo ? Math.min(R.most, R.clear + 0.02) : 0; const why = bad ? 2 : askew > R.primo || Math.abs(e) > R.crooked ? 3 : 0; if (why) { fall(why); return; }
    if (say) say({ name, tried: 'a pop', got: `${m.fly} ticks up, landed at ${hit.toFixed(1)} m/s`, air: m.fly / 60 });
    if (Math.abs(e) < 0.3) { s.psi = wrap(s.h + (s.fakie ? PI : 0)); s.slide = 0; }
  }

  // @sec: manual
  function manual(steer, thr) { // a weight on a stick: it falls whichever way it is going, faster the further it is, and the thumb moves the weight
    m.t++; m.balV += (m.bal * (6 + m.t * 0.03) + thr * 9 - m.balV * 1.4) * DT; m.bal += m.balV * DT; m.th = Math.max(0, mix(m.th, RIDER.tip - m.bal * 0.22, 0.25)); m.b = RIDER.axle * sin(m.th);
    if (m.bal > 1 || s.speed < 0.8) { m.move = MOVE.RIDE; if (say && m.t > 30) say({ name: 'Manual', tried: 'balancing on the back wheels', got: `${(m.t / 60).toFixed(1)} s` }); } else if (m.bal < -1) fall(1);
  }

  // @sec: falling
  function fall(why) {
    const v = s.speed; if (why !== 2 && why !== 3) m.u0 = 0; m.why = why; m.v0 = v; m.move = MOVE.FALL; m.t = 0; m.down = 0; m.lost = 0; m.get = 0; m.stride = 0;
    m.how = v < RIDER.runs ? 0 : s.on && s.dir * opt.stance > 0 && s.astray * s.dir > -0.1 ? 2 : 1; // 0 runs it out; 1 knees and gloves; 2 sliding on the heels and falling into the hill, he sits down
    m.side = s.dir || 1; const h = s.h; m.bx = 0.05; m.bz = 0; m.bh = wrap(s.psi - h); m.bv = 0; m.foot = 0; m.off = 0; m.fx = -FEET; m.fu = m.fz = m.tilt = m.kf = m.next = 0; s.on = s.edge = false; s.r = 0; s.lat = 0; s.push = s.pushV = 0; s.pop = 0; if (say) say({ name: null, tried: WHY[why], got: ['ran it out', 'knees and gloves', 'sat down into it'][m.how] });
  }
  function falling() {
    const R = RIDER; m.t += DT; const v = s.speed, a = [R.run, R.knees, R.seat][m.how], hill = -G * (course.slope ? course.slope(s.x) * cos(s.h) : 0), slow = Math.max(0, v - Math.max(0.5, m.how ? a : a + hill) * DT); m.down = m.how ? Math.min(1, m.down + DT / 0.3) : 0;
    s.vx = cos(s.h) * slow; s.vz = sin(s.h) * slow; s.speed = slow; s.x += s.vx * DT; s.z += s.vz * DT; s.y = course.y(s.x, s.z); if (course.halfW) s.z = clamp(s.z, -course.halfW, course.halfW); const nose = wrap(s.psi - s.h - (s.fakie ? PI : 0)); s.psi = wrap(s.psi - nose * 0.12); s.slide = 0; s.up *= 0.85; s.upV = 0; s.low = -s.up / 0.42; s.astray *= 0.9; s.back *= 0.9; s.risk *= 0.9; s.turn *= 0.9;
    m.stride += DT / Math.max(0.36, 0.62 - 0.035 * slow); // steps
    // the board rolls on ahead without him, then waits: it is slowed so that he ends up beside it. How far ahead, and to the side
    const stop = (slow * slow) / (2 * a), ahead = m.how ? 1.7 : 0.75; m.bv += ((Math.min(1, m.t / 0.5) * ahead - m.bx) * 9 - m.bv * 6) * DT; m.bx += m.bv * DT; m.bz += (0.3 * m.side * soft(m.t / 0.4) - m.bz) * 0.08; m.bh += (0 - wrap(m.bh)) * 0.04; m.b *= 0.8; if (stop < 0) m.bx = 0;
    if (slow < 0.35) { m.move = MOVE.UP; m.t = 0; s.vx = s.vz = 0; s.speed = 0; }
  }
  function rising() { // off the knees or the seat, on to his feet, and back on the board
    const R = RIDER; m.t += DT; s.vx = s.vz = s.speed = 0; const n = m.how ? R.up : 0.15; m.get = clamp(m.t / n, 0, 1); m.down = m.how ? 1 - soft((m.get - 0.15) / 0.75) : 0; const on = clamp((m.t - n * 0.6) / (n * 0.4 + 0.1), 0, 1); m.bx *= 1 - 0.14 * on; m.bz *= 1 - 0.14 * on; m.bh *= 1 - 0.14 * on;
    if (m.t >= n + R.on) { m.move = MOVE.RIDE; m.fx = -0.12; m.fu = -DECK; m.fz = 0.24; stage(FOOT.REST); m.ft = 1; m.off = 1; m.bx = m.bz = m.bh = 0; }
  }

  // @sec: tick
  function step(input, tell = null) {
    say = tell; const pressed = input.btn & ~m.btn, let1 = m.btn & ~input.btn, steer = clamp(input.steer, -127, 127) / 127, thr = clamp(input.thr, -127, 127) / 127; m.btn = input.btn;
    if (m.move === MOVE.POP) { if (pressed & BTN.TRICK) flick(input.steer, input.thr); glide(steer); pop(); return; }
    if (m.move === MOVE.AIR) { air(steer, thr, pressed); return; }
    if (m.move === MOVE.FALL) { falling(); return; } if (m.move === MOVE.UP) { rising(); return; }
    const kicking = (input.btn & BTN.GRAB) !== 0; m.held = input.btn & BTN.JUMP ? m.held + 1 : m.held;
    if (let1 & BTN.JUMP && !s.on && s.speed > 0.2) { const snap = clamp(Math.max((thr - 0.45) / 0.55, m.held / 30), 0, 1); m.held = 0; m.move = MOVE.RIDE; start(snap); if (pressed & BTN.TRICK) flick(input.steer, input.thr); glide(steer); return; } if (!(input.btn & BTN.JUMP)) m.held = 0;
    if (!s.on && Math.abs(s.slide) < 0.3 && m.move === MOVE.RIDE) push(pressed & BTN.GRAB, clamp(kicking ? thr / 0.79 : 0.6, 0.05, 1), kicking); else if (m.foot) { stage(FOOT.ON); m.off = 0; }
    if (m.foot === FOOT.REST) { s.speed = 0; const e = wrap(s.psi - s.h - (s.fakie ? PI : 0)); s.psi = wrap(s.psi - clamp(e, -0.04, 0.04) + steer * 0.03); s.h = wrap(s.h + steer * 0.03); s.slide = e; s.r = 0; s.on = false; s.up *= 0.9; s.upV = 0; s.low = -s.up / 0.42; for (const k of ['push', 'back', 'lat', 'astray', 'risk', 'turn', 'near']) if (k in s) s[k] *= 0.85; return; }
    if (m.move === MOVE.RIDE && !s.on && m.foot === FOOT.ON && pressed & BTN.TRICK && s.speed > 1.5 && Math.abs(s.slide) < 0.2 && thr < -0.2) { m.move = MOVE.MANUAL; m.t = 0; m.bal = -0.15; m.balV = 0; }
    const busy = m.foot !== FOOT.ON || m.move === MOVE.MANUAL; input1.steer = busy ? clamp(input.steer * 0.45, -55, 55) : input.steer; input1.thr = kicking ? 0 : m.move === MOVE.MANUAL ? 0 : input.thr; input1.btn = busy ? 0 : input.btn & ~(BTN.GRAB | BTN.JUMP);
    const was = s.on; sl.step(input1, tell); if (m.move === MOVE.MANUAL) { manual(steer, thr); return; } m.th *= 0.7; m.b *= 0.7;
    if (!m.foot && s.speed < 1.2 && was) s.vx = s.vz = s.speed = 0;
    m.lost = opt.falls && s.risk > RIDER.lost && s.speed > 3 ? m.lost + 1 : 0; if (m.lost > RIDER.lostFor) fall(s.on ? 1 : 4);
  }
  const glide = (steer) => { input1.steer = clamp(steer * 40, -40, 40); input1.thr = 0; input1.btn = 0; const up = s.up, upV = s.upV, low = s.low; sl.step(input1, null); s.up = up; s.upV = upV; s.low = low; };

  // @sec: show
  const put = (f, x, u, t, yaw, tilt, w) => { f[0] = x; f[1] = u; f[2] = t; f[3] = yaw; f[4] = tilt; f[5] = w; };
  /** Where a running foot is: on the road it stays put, then it swings through. ph 0..1 of a stride. */
  const stride = (ph, v, out) => { const on = Math.min(0.45, 0.8 / Math.max(0.1, v) / Math.max(0.36, 0.62 - 0.035 * v)), S = Math.min(0.4, v * on * Math.max(0.36, 0.62 - 0.035 * v) / 2); const p = ph - Math.floor(ph); if (p < on) { out[0] = S - (2 * S * p) / on; out[1] = 0; out[2] = 0.5 * soft(p / on * 2 - 1); } else { const k = (p - on) / (1 - on); out[0] = mix(-S, S, soft(k)); out[1] = (0.06 + 0.035 * Math.min(v, 6)) * sin(PI * k); out[2] = mix(0.5, 0, k) + 0.7 * sin(PI * k) * Math.min(1, v / 4); } return out; };
  const g0 = [0, 0, 0], g1 = [0, 0, 0];
  function show(out) {
    sl.show(out); out.stance = opt.stance; const F = free.feet, H = free.hands, rad = PI / 180, lead = s.fakie ? -1 : 1, st = opt.stance; out.free = free; out.deckAt = deckAt; out.trick = 0; free.hip = null; free.trunk = 0; free.down = 0; free.hold = 1; free.off = 0; free.at[0] = free.at[1] = 0; H[0][2] = H[1][2] = 0; for (const f of F) f[5] = 0;
    deckAt.fill(0); deckAt[5] = 0.1; out.next = null; out.feetOff = m.foot !== FOOT.ON || m.move >= MOVE.POP;
    if (m.move === MOVE.RIDE && (m.foot || m.off > 0)) {
      // all the weight goes over the front foot, which turns to point ahead. The other pushes, reaches out behind and comes back
      const w = soft(m.off) * (m.foot === FOOT.BACK ? 1 - soft(m.ft / RIDER.home) : m.foot === FOOT.ON ? 0 : 1), rest = m.foot === FOOT.REST ? 1 : 0, back = clamp((-m.fx - 0.2) / 0.5, 0, 1) * (1 - rest), f = m.kf * (1 - rest);
      put(F[0], FEET - 0.05, 0, 0, 16 * rad, 0, w); put(F[1], m.fx, m.fu, m.fz, (rest ? 40 : 12) * rad, m.tilt, m.foot === FOOT.ON ? 0 : m.foot === FOOT.BACK ? 1 : 1); if (m.foot === FOOT.BACK) F[1][3] = mix(12, 75, soft(m.ft / RIDER.home)) * rad;
      const on = m.foot === FOOT.DOWN ? 0.3 : rest ? 0.55 : 0; free.off = w; free.at[0] = mix(FEET - 0.05, m.fx, on) + (m.foot === FOOT.DOWN ? 0.1 : 0); free.at[1] = mix(0, m.fz, on); free.trunk = (rest ? 2 : 16 + 16 * f + 34 * f * back) * rad; free.hip = rest ? 0.93 : 0.85 - 0.05 * f - (m.foot === FOOT.DOWN ? 0.05 + 0.04 * f : 0) + 0.04 * back; out.state = rest ? STATE.STOPPED : STATE.RIDE; if (rest) { out.lean = 0; }
    } else if (m.move === MOVE.POP || m.move === MOVE.AIR) {
      const up = m.move === MOVE.AIR, A = up ? m.A : 0, d = m.b - A, T = up ? left() : 1, c = cos(m.th), n = sin(m.th), clear = m.free ? 1 : 0; split += (clear - split) * 0.4; out.air = A; out.slide = 0; out.state = STATE.AIR; out.lean = 0; out.back = 0; out.off = 0; out.push = 0; out.speed = s.speed;
      const wait = Math.min(RIDER.most, Math.max(d + RIDER.clear, 0.3)), u = (x) => mix(d + x * n, wait, split); put(F[0], FEET * c + (up && m.fly < 14 ? 0.05 * soft(m.fly / 6) : 0), Math.min(RIDER.most, u(FEET)), -0.05 * split, 42 * rad, 0, up ? 1 : 0); put(F[1], -FEET * c - 0.06 * (up && m.fly < 5 ? 1 : 0), Math.min(RIDER.most, u(-FEET)), 0.02 * split, 78 * rad, up && m.fly < 10 ? 0.35 * soft(m.th / 0.4) : 0, up ? 1 : 0);
      free.hold = up ? 0.35 : 1; free.off = up ? 0.35 * Math.min(1, m.fly / 5) : 0; free.trunk = 14 * rad; out.deep = up ? 0.1 * (1 - soft(1 - T / 0.15)) : m.want < 0 ? Math.max(out.deep, 0.5) : Math.min(out.deep, 0.15); out.light = up ? 0.7 : 0;
      const zs = -st; deckAt[1] = (m.th + m.flipP) * lead; deckAt[2] = zs * lead * m.yaw; deckAt[3] = st * m.roll; deckAt[5] = 0.1 + d;
    } else if (m.move === MOVE.MANUAL) {
      const c = cos(m.th), n = sin(m.th); put(F[0], FEET * c, m.b + FEET * n, 0, 45 * rad, 0, 1); put(F[1], -FEET * c - 0.05, m.b - FEET * n, 0, 80 * rad, 0, 1); const w = soft(m.t / 14); free.off = w; free.at[0] = -RIDER.axle * w + 0.03; free.trunk = (6 + m.bal * 16) * rad; free.hip = 0.84; out.light = 0.8 * w; deckAt[1] = m.th * lead; deckAt[5] = 0.1 + m.b;
    } else if (m.move === MOVE.FALL || m.move === MOVE.UP) {
      const v = s.speed, k = soft(m.move === MOVE.UP ? 1 : m.t / 0.22), D = soft(m.down), up = m.move === MOVE.UP, on = up ? soft((m.t - (m.how ? RIDER.up : 0.15)) / RIDER.on) : 0; stride(m.stride, v, g0); stride(m.stride + 0.5, v, g1); out.state = STATE.STOPPED; out.slide = 0; out.lean = 0; out.push = 0; out.off = 0; out.deep = 0; out.near = 0; out.light = up ? 0 : 0.8 * k;
      // knees and gloves, or sitting; and on the way up the front foot comes under first
      const low = m.how === 1 ? [[-0.36, -0.1, -0.13, 1.35], [-0.36, -0.1, 0.13, 1.35]] : [[0.62, -0.1, -0.12, -0.3], [0.5, -0.1, 0.12, -0.2]], step1 = up ? soft((m.get - 0.05) / 0.35) : 0, step2 = up ? soft((m.get - 0.4) / 0.45) : 0;
      for (let i = 0; i < 2; i++) { const r = i ? g1 : g0, L = low[i], z = i ? 0.09 : -0.09, s1 = i ? step2 : step1, lift = up && m.how ? 0.08 * sin(PI * s1) : 0, side = i ? 0.24 : 0; let x = mix(r[0], mix(L[0], i ? -0.05 : 0.14, s1), D), u = mix(-DECK + r[1], mix(L[1], -DECK, s1) + lift, D), t = mix(z, L[2], D), a = mix(r[2], mix(L[3], 0, s1), D); // running, blended into down
        const x1 = i ? -0.12 : FEET - 0.05, u1 = i ? -DECK : 0; x = mix(x, x1, on); u = mix(u, u1, on) + (i ? 0.03 : 0.12) * sin(PI * on); t = mix(t, side, on); put(F[i], mix(i ? -FEET : FEET, x, k), mix(m.u0, u, k), mix(0, t, k), mix(i ? 75 : 45, i ? mix(8, 40, on) : mix(4, 16, on), k) * rad, a * k, 1); }
      free.off = k; free.down = D; const lean1 = m.how ? 0 : mix(0.3, -0.1, soft(m.t / 0.6)) * Math.min(1, v / 3); free.at[0] = mix(lean1, m.how === 1 ? -0.12 : 0.02, D) + on * 0.04; free.at[1] = 0.1 * on; free.hold = 1 - 0.95 * D; free.hip = mix(mix(0.93, 0.82, Math.min(1, v / 4)) * (1 - on) + 0.93 * on, m.how === 1 ? 0.46 : 0.17, D); free.trunk = mix(m.how ? 20 : 12 * Math.min(1, v / 4), m.how === 1 ? 48 : -26, D) * rad;
      const hands = D * (up ? 1 - soft((m.get - 0.35) / 0.3) : 1); if (m.how === 1) { H[0][0] = 0.42; H[0][1] = -0.24; H[1][0] = 0.42; H[1][1] = 0.24; H[0][2] = H[1][2] = hands; } else if (m.how === 2) { const q = H[1]; q[0] = -0.34; q[1] = 0.3; q[2] = hands; }
      deckAt[0] = 0; deckAt[2] = m.bh * (1 - on); deckAt[4] = m.bx * lead / SIZE; deckAt[6] = m.bz / SIZE; deckAt[5] = 0.1 + m.b;
    }
    return out;
  }
  return { s, m, opt, slider: sl, place, step, show, get riding() { return m.move === MOVE.RIDE && m.foot === FOOT.ON; }, save: () => [sl.save(), keep.save()], load: (a) => { sl.load(a[0]); keep.load(a[1]); }, hash: () => `${sl.hash()}${keep.hash()}` };
}
