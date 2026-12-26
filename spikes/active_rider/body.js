/* EXPERIMENT, not in the game: a skater whose body carries the ride. No DOM, no three.js, deterministic (only + - * / sqrt and core/dmath.js).

   The body is a weight on two legs that can only push. The thumb never moves it: it sets what the rider is trying to do, and four controllers chase that:
     legs      height over the board. A spring toward the asked height, a damper that keeps the BODY level rather than the leg still, and a limit on strength
     balance   lean. The feet steer the board back under the weight; to turn right the weight must first be to the right
     feet      pressure across the deck, a few centimetres either way, for what the steering cannot do at low speed
     fore-aft  share of the weight on the front foot, from braking and slopes
   What comes out of the forces, with no rule written for it: bumps soaked up or not, speed from pumping, air off a crest, less grip while light, and an ollie as
   high as the legs had room to push.
   Sideways the rider is an upside-down pendulum on a board that turns when tilted, the usual model of a skateboarder (Varszegi and others, 2016). */
import { atan, sin, cos, clamp, wrap } from '../../site/v3/game/core/dmath.js';
import { persistence } from '../../site/v3/game/sim/body.js';
import { STATE, BTN } from '../../site/v3/game/core/const.js';

const G = 9.81, SUB = 2, H = 1 / 60 / SUB;
export const BODY = {
  m: 70, board: 4,                         // kg
  ride: 0.90, tall: 0.97, deep: 0.50,      // hips over the wheels (m): riding, thumb back, thumb forward
  min: 0.42, max: 1.00,                    // how far legs fold and reach
  legs: 4.5, sky: 0.85, push: 3.2,         // rad/s of the leg spring: soft, because it is not what follows the thumb; share of the damping that holds the body still in space rather than the leg; strongest push, in body weights
  hand: 13, sway: 8,                       // rad/s at which the planned height and lean follow the thumb. The muscles are told the plan's speed and push too, so soft legs still answer at once
  stop: 1600, stopDamp: 45,                // legs folded right up: hard (1/s2, 1/s)
  sense: 0.5,                              // seconds over which the rider feels the general slope of the hill
  look: [-0.25, -0.1, 0.05, 0.2, 0.35],    // where the eyes read the road, in seconds of travel (help)
  popTicks: 16, popTo: 1.04,               // a pop is the legs pushing flat out for this long
  bal: 6, balDamp: 0.95, lag: 0.05,        // balance: rad/s, damping, and seconds the feet and trucks take to answer
  foot: 0.09, tight: 0.45,                 // metres the pressure can move across the deck; tightest turn (1/m)
  mu: 1.12, ask: 12.4,                     // grip; sideways m/s2 a full thumb asks for, a little more than the wheels hold
  slipFor: 2.2, slipMost: 0.7, slipRate: 1.6, scrub: 4.6,
  drag: 0.0038, roll: 0.12,
  fallLean: 1.05, fallHit: 5,            // lean past saving (rad); speed into fully folded legs that throws you (m/s)
  downTicks: 100,
};

const fresh = () => ({
  x: 0, z: 0, h: 0, v: 0, b: 0, bv: 0, c: 0, cv: 0, lean: 0, leanV: 0, lat: 0, slide: 0, slideDir: 1,
  ask: 0, askV: 0, askA: 0, want: 0, plan: 0, planV: 0, planA: 0, air: false, airT: 0, pop: 0, held: 0, btn: 0, load: 1, front: 0.6, line: 0, hit: 0, down: 0, legF: 1, grip: 1,
  // the ride so far over this bump, for judge()
  bx: -1, bIn: 0, bTop: 0, bV: 0, bAir: 0, bDip: 0, bLow0: 0, bUp: 0, bDown: 0, bPop: 0, bHit: 0, cT: 0, cSlip: 0, cG: 0, said: 0,
});

/** createActive(course, { help }): help 0..1 is how much the rider does unasked: reading the road ahead, holding a turn inside the grip, lining up with the street. */
export function createActive(course, { help = 1 } = {}) {
  const s = fresh(), KEYS = Object.keys(s), opt = { help }; let tell = null;
  const place = (x, z, v) => { Object.assign(s, fresh()); s.x = x; s.z = z; s.v = v; s.b = course.y(x); s.bv = s.line = s.cv = course.slope(x) * v; s.c = s.b + BODY.ride; };

  // @sec: one tick
  function step(input, say = null) {
    tell = say; const thr = clamp(input.thr, -127, 127) / 127, st = clamp(input.steer, -127, 127) / 127, released = (s.btn & BTN.JUMP) && !(input.btn & BTN.JUMP), pushed = input.btn & ~s.btn & BTN.GRAB; s.btn = input.btn;
    if (s.down > 0) { lying(); return; }
    const low = input.btn & BTN.GRAB ? 0 : clamp(thr * 1.25, -1, 1); // what the thumb asks for: 1 low, 0 riding, -1 tall
    if (released && !s.air) s.pop = BODY.popTicks;
    if (pushed && !s.air && s.v < 7.2) s.v = Math.min(7.2, s.v + 1.4); // pushing has no body behind it yet
    const free = 1 - Math.min(1, Math.abs(st) * 3), home = -clamp(wrap(s.h) * 0.9 + s.z * 0.06, -0.4, 0.4) * free * (0.3 + 0.7 * opt.help); // hands off: line up with the street
    s.want = st * (0.45 + 0.55 * Math.abs(st)) + home;
    for (let i = 0; i < SUB && !s.down; i++) { s.askA = (low - s.ask) * BODY.hand * BODY.hand - 2 * BODY.hand * s.askV; s.askV += s.askA * H; s.ask += s.askV * H; sub(); }
    if (s.pop > 0) s.pop--;
    judge();
  }

  function sub() {
    const B = BODY, dirX = cos(s.h), vx = s.v * dirX;
    // legs
    const height = s.c - s.b, asked = s.pop > 0 ? B.popTo : s.ask > 0 ? B.ride - (B.ride - B.deep) * s.ask : B.ride + (B.ride - B.tall) * s.ask, w = s.pop > 0 ? 40 : B.legs, span = s.ask > 0 ? B.deep - B.ride : B.ride - B.tall, planV = s.pop > 0 ? 0 : span * s.askV, planA = s.pop > 0 ? 0 : span * s.askA;
    let F = 0; // push of the legs, per kg of rider
    if (!s.air) {
      let road = 0; for (const t of B.look) road += course.y(s.x + vx * t); road /= B.look.length;
      const base = s.b + (road - s.b) * opt.help, d = s.pop > 0 ? 80 : 2 * w + 5, still = s.pop > 0 ? 0 : B.sky;
      F = G + planA + w * w * (base + asked - s.c) - d * (still * (s.cv - s.line - planV) + (1 - still) * (s.cv - s.bv - planV));
      F = clamp(F, 0, B.push * G);
      if (height < B.min) { const into = Math.max(0, s.bv - s.cv); s.hit = Math.max(s.hit, into); F += Math.max(0, B.stop * (B.min - height) + B.stopDamp * into); if (into > B.fallHit) { fall(); return; } }
    }
    s.legF = F / G;
    // the board on the road, or both in the air
    const was = s.b, ground = course.y(s.x), rise = course.slope(s.x) * vx, bend = (rise - s.bv) / H;
    s.cv += (F - G) * H; s.c += s.cv * H; let N = 0;
    if (!s.air) {
      N = Math.max(0, (B.m * F + B.board * (G + bend)) / (B.m + B.board)); // how hard the wheels press, per kg of everything
      s.b = ground; s.bv = rise; s.line += (rise - s.line) * (H / B.sense);
      const reach = s.c - s.b;
      if (B.m * F + B.board * (G + bend) < 0 || reach > B.max) { // the road falls away, or the legs are out straight: the feet take the board along
        if (reach > B.max) { s.cv = Math.max(s.cv * B.m + s.bv * B.board, s.bv * (B.m + B.board)) / (B.m + B.board); s.b = s.c - B.max; }
        s.air = true; s.airT = 0; s.pop = 0;
      }
    } else {
      s.airT += H; const to = s.ask > 0.3 ? 0.66 : 0.84, h0 = height + (to - height) * 7 * H; s.b = s.c - h0; s.bv = (s.b - was) / H; s.line += (rise - s.line) * (H / B.sense);
      if (s.b <= ground) { s.b = ground; s.bv = rise; s.air = false; }
    }
    // along the road: the wheels push square to it, so pressing harder on the way down than on the way up gains speed
    const tilt = course.slope(s.x) * dirX, slow = s.air ? 0 : B.roll + B.scrub * Math.abs(sin(s.slide)) * 0.6, a = -N * tilt - B.drag * s.v * s.v - slow; s.v = Math.max(0.5, s.v + a * H);
    const nose = clamp(0.6 - (a * height / Math.max(G * 0.4, N)) / 0.5, 0.05, 0.95); s.front += (nose - s.front) * 0.08;
    // balance
    s.grip = s.air ? 0 : B.mu * N; const calm = opt.help * (Math.abs(s.want) < 0.85 ? 1 : 0); let ask = s.want * B.ask; ask = clamp(ask, -(1e3 + (0.93 * Math.max(3, s.grip) - 1e3) * calm), 1e3 + (0.93 * Math.max(3, s.grip) - 1e3) * calm);
    const most = Math.min(Math.abs(ask), s.v * s.v * B.tight, 0.93 * Math.max(3, s.grip)), goal = atan((ask < 0 ? -most : most) / G), hh = Math.max(0.5, height);
    s.planA = (goal - s.plan) * B.sway * B.sway - 2 * B.sway * s.planV; s.planV += s.planA * H; s.plan += s.planV * H;
    const err = B.bal * B.bal * (s.lean - s.plan) + 2 * B.balDamp * B.bal * (s.leanV - s.planV) - s.planA;
    const need = G * sin(s.lean) / cos(s.lean) + hh * err; s.load = s.air ? 0 : Math.min(Math.abs(ask), s.v * s.v * B.tight) / Math.max(1, s.grip);
    const can = Math.min(s.grip, s.v * s.v * B.tight); const way = Math.abs(s.lean) > 0.06 ? s.lean : goal; // the feet flick the board out from under the body to start a lean, but not hard
    s.lat += (clamp(need, way > 0 ? -0.35 * can : -can, way < 0 ? 0.35 * can : can) - s.lat) * Math.min(1, H / B.lag); if (s.air) s.lat = 0;
    const press = clamp(hh / Math.max(1, N) * err * 0.5, -B.foot, B.foot);
    s.leanV += ((N * sin(s.lean) - s.lat * cos(s.lean) - N * press) / hh) * H; s.lean += s.leanV * H;
    // wheels past their grip slip out and scrub
    const out = s.air ? 0 : clamp((s.load - 1) * B.slipFor, 0, B.slipMost) * (ask < 0 ? -1 : 1), step1 = B.slipRate * H; s.slide += clamp(out - s.slide, -step1, step1);
    s.h = wrap(s.h + (s.lat / Math.max(2, s.v)) * H); s.x += s.v * cos(s.h) * H; s.z += s.v * sin(s.h) * H;
    if (Math.abs(s.z) > course.halfW - 0.4) { s.z = clamp(s.z, -course.halfW + 0.4, course.halfW - 0.4); s.h *= 0.9; }
    if (!s.air) { s.b = course.y(s.x); }
    if (Math.abs(s.lean) > B.fallLean) fall();
  }

  function fall() { s.down = BODY.downTicks; s.pop = 0; if (tell) tell({ tried: 'Stay on', got: 'Fell' }); s.bx = -1; s.cT = 0; }
  function lying() { s.v *= 0.97; s.x += s.v * cos(s.h) / 60; s.b = course.y(s.x); s.c = s.b + 0.5; s.air = false; if (--s.down === 0) { const { x, z } = s; place(x, z, 4); } }

  // @sec: what was tried, and what happened
  /** Names a move from two things measured apart: what the thumb asked the body to do over the bump, and what the forces then did. */
  function judge() {
    const n = course.next(s.x - 0.8 * s.v), y0 = course.y(s.x);
    if (s.bx < 0) { if (n && s.x > n.x0 - 0.3 * s.v && s.x < n.x0) { s.bx = n.x0; s.bIn = s.c - (y0 - course.rise(s.x)); s.bTop = 0; s.bV = s.v; s.bAir = 0; s.bLow0 = s.ask; s.bUp = s.bDown = 0; s.bPop = 0; s.hit = 0; s.bDip = 0; } }
    else {
      const b = course.next(s.bx), line = s.c - (y0 - course.rise(s.x));
      if (s.x < b.x0 + b.len) s.bTop = Math.max(s.bTop, line - s.bIn); s.bV += -course.grade * -G / 60 - (BODY.drag * s.bV * s.bV + BODY.roll) / 60; // the speed the hill alone would give
      s.bDown = Math.max(s.bDown, s.ask - s.bLow0); s.bDip = Math.max(s.bDip, s.ask); s.bUp = Math.max(s.bUp, s.bDip - s.ask);
      if (s.pop > 0) s.bPop = 1; if (s.air) s.bAir++;
      if (s.x > b.x0 + b.len + 0.15 * s.v && !s.air) {
        const pump = s.bDown > 0.3 && s.bUp > 0.3, gain = s.v - s.bV, soaked = clamp(1 - Math.max(0, s.bTop) / b.h, 0, 1), air = s.bAir / 60, got = [];
        const tried = s.bPop ? 'pop' : pump ? 'pump' : s.bDown > 0.3 ? 'get low' : s.bDown < -0.3 ? 'stand up' : 'ride it out';
        if (air > 0.12) got.push(`${air.toFixed(2)} s of air`); if (s.hit > 1) got.push('legs bottomed out'); if (!s.bPop && air <= 0.12) got.push(`soaked up ${Math.round(soaked * 100)}%`); if (Math.abs(gain) > 0.05) got.push(`${gain > 0 ? '+' : '−'}${Math.abs(gain * 2.237).toFixed(1)} mph`);
        const name = s.bPop ? (air > 0.25 ? 'Ollie' : 'Weak pop') : air > 0.2 ? (pump ? 'Late pump' : 'Launched') : pump ? (gain > 0.03 ? 'Pump' : 'Mistimed pump') : soaked > 0.6 ? 'Absorbed' : 'Bumpy ride';
        if (tell) tell({ name, tried, got: got.join(', '), soaked, air, gain, hit: s.hit }); s.bx = -1;
      }
    }
    if (Math.abs(s.want) > 0.3 && !s.air) { s.cT++; s.cSlip = Math.max(s.cSlip, Math.abs(s.slide)); s.cG = Math.max(s.cG, Math.abs(s.lat)); }
    else if (s.cT > 0) { if (s.cT > 45 && tell) tell({ name: s.cSlip > 0.12 ? 'Washed out' : 'Carve', tried: 'carve', got: `${(s.cT / 60).toFixed(1)} s, ${(s.cG / G).toFixed(1)} g${s.cSlip > 0.12 ? ', wheels let go' : ', held'}`, slip: s.cSlip }); s.cT = 0; s.cSlip = s.cG = 0; }
  }

  /** The fields the game's drawing reads (contracts section 6), plus `hips`, which places them from the physics. */
  const view = {};
  function show(out = view) {
    out.x = s.x; out.z = s.z; out.y = course.y(s.x); out.air = Math.max(0, s.b - out.y); out.h = s.h; out.yaw = s.h + s.slide; out.slide = s.slide; out.speed = s.v; out.vx = s.v * cos(s.h); out.vz = s.v * sin(s.h); out.vAir = s.cv; out.gvy = s.bv;
    out.lean = atan(s.lat / G) * 0.5 + s.lean * 0.5; out.pitch = s.air ? 0 : atan(course.slope(s.x) * cos(s.h)); out.state = s.down ? STATE.BAIL : s.air ? STATE.AIR : STATE.RIDE; out.downT = s.down ? BODY.downTicks - s.down : 0; out.low = clamp((BODY.ride - (s.c - s.b)) / (BODY.ride - BODY.deep), -1, 1); out.stance = 1; out.kick = 0; out.tuck = 0; out.sh = 0; out.shV = 0; out.light = 0; out.holdT = 0;
    out.hips = s.down ? null : { up: s.c - s.b, along: (s.front - 0.6) * 0.25 }; return out;
  }
  return { s, opt, place, step, show, ...persistence(s, KEYS) };
}
