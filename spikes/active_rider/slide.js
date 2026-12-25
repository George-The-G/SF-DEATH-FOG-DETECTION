/* EXPERIMENT, not in the game: a longboard on wheels that slide, beside the game's drift (sim/drift.js, sim/swing.js). No DOM, deterministic.

   The board has its own direction and the skater's weight has another; the angle between them is the slide. Each truck pushes only across its own wheels:
     rolling      up to the grip of the wheels, so a carve holds until the thumb asks for more than that
     sliding      less than the grip, and less again the faster you go and the slidier the wheels are. Side on, all of it brakes; at a small angle most of it turns
   So a slide never turns harder than a carve at the same speed: it tightens a corner by killing speed, and fast or on slidey wheels it runs wide (ices out).
   The thumb is the push of the hips on the board, not an angle:
     held out     keeps pushing the board round, slowly, against the wheels: lean on it and it comes all the way to a 180
     in between   holds the angle it has
     eased back   brings it home
     swept        a throw, once, on top. Light wheels (rising out of a crouch) take more of it and hold it back less. Nothing speeds a spin up afterwards */
import { PI, atan, atan2, sin, cos, clamp, wrap } from '../../site/v3/game/core/dmath.js';
import { persistence } from '../../site/v3/game/sim/body.js';
import { sitDown, sitAsk } from '../../site/v3/game/sim/swing.js';
import { STATE, BTN } from '../../site/v3/game/core/const.js';

const G = 9.81, SUB = 2, H = 1 / 60 / SUB;
export const BOARD = {
  base: 0.7, front: 0.55,                 // metres between the trucks, share of the weight on the leading one
  grip: 1.12, slips: 0.14,                // sideways grip of ordinary wheels (g), and the angle (rad) at which they have all of it
  slide: 0.8, fast: 34,                  // the same once they slide, ordinary wheels at a crawl; speed (m/s) at which half of that is left
  ask: 12.4,                              // sideways m/s2 a full thumb asks for in a carve
  biteFrom: 0.10, biteTo: 0.30,           // slide angle (rad) up to which the wheels steer the board, and from which only the rider does
  carve: 14, home: 26,                    // how firmly rolling wheels turn the board to the carve (1/s) and back in line (1/s2)
  hold: 0.55, lean: 1.5, back: 1.5,       // thumb that just holds an angle; rad/s a full thumb pushes the board round, and brings it back
  drag: 3.4,                              // how quickly the wheels take a spin away (1/s): a throw of r rad/s carries r / drag rad on its own
  kick: 2.3, sweep: 1.5, wound: 6, max: 12,         // rad/s from letting the wheels go, for each whole thumb swept, and as much more for one swept from a wind-up on light wheels; the most
  light: 0.55, from: 11, keep: 0.94,      // what a full rise takes off the wheels, and how it comes and goes (as TUNE.lightFrom in rider.js)
  vMin: 2.2, air: 0.0038, roll: 0.12,
};

const fresh = () => ({
  x: 0, y: 0, z: 0, vx: 0, vz: 0, h: 0, speed: 0, psi: 0, r: 0, slide: 0, slideV: 0, fakie: false, btn: 0, was: 0, hand: 0, low: 0, light: 0, on: false, edge: false, dir: 1, spent: false, lat: 0, sit: 0, sitV: 0, style: 0, turned: 0, holdT: 0, wt: 0, sh: 0, shV: 0, press: 0, path: 0,
  top: 0, v0: 0, h0: 0, peak: 0, held: 0, coil: 0, coilT: 0,
});

/** createSlider(course, { slick }): slick 0 grippy to 1 slidy, 0.4 ordinary, as the Wheels slider in the game. */
export function createSlider(course, { slick = 0.4 } = {}) {
  const s = fresh(), KEYS = Object.keys(s), opt = { slick };
  const place = (x, z, h, v) => { Object.assign(s, fresh()); s.x = x; s.z = z; s.h = s.psi = h; s.vx = cos(h) * v; s.vz = sin(h) * v; s.speed = v; s.y = course.y(x); };

  /** Sideways push of one truck, in g, for a slip angle a (rad) at speed v: climbs to the grip, then falls to what sliding wheels give. */
  function tyre(a, v) {
    const k = BOARD.grip * (1.2 - 0.5 * opt.slick), low = (BOARD.slide * (1.3 - 0.75 * opt.slick)) / (1 + v / (BOARD.fast * (1.4 - opt.slick))), u = Math.abs(a) / BOARD.slips, top = u < 1 ? k * u : low + (k - low) / (1 + (u - 1) * (u - 1) * 4);
    return a < 0 ? -top : top;
  }

  function step(input, say = null) {
    const steer = clamp(input.steer, -127, 127) / 127, thr = clamp(input.thr, -127, 127) / 127, pushed = input.btn & ~s.btn & BTN.GRAB; s.btn = input.btn;
    const low0 = s.low; s.low += ((input.btn & BTN.GRAB ? 0 : clamp(thr * 1.25, -1, 1)) - s.low) * 0.12; s.light = Math.max(s.light * BOARD.keep, clamp((Math.max(low0, 0) - Math.max(s.low, 0)) * BOARD.from, 0, 1));
    if (pushed && !s.on && s.speed < 7.2) { s.vx += cos(s.h) * 1.5; s.vz += sin(s.h) * 1.5; }
    let slideBtn = (input.btn & BTN.SLIDE) !== 0; if (!slideBtn && Math.abs(steer) < 0.6) s.spent = false;
    if (s.on && s.edge) { if (slideBtn) s.edge = false; else slideBtn = steer * s.dir > 0.5; } // a carve that broke loose is held by leaning on it, with no swipe
    if (!s.on && !slideBtn && !s.spent && Math.abs(steer) > 0.9 && Math.abs(s.slide) > BOARD.slips * 0.8 && s.slide * steer > 0 && s.speed > 5) { begin(steer < 0 ? -1 : 1); s.r -= s.dir * BOARD.kick * 0.5; s.edge = slideBtn = true; }
    if (!s.on) s.coil = Math.abs(steer) > Math.abs(s.coil) || steer * s.coil < 0 && Math.abs(steer) > 0.3 && s.coilT++ > 12 ? (s.coilT = 0, steer) : s.coil * 0.985;
    if (!s.on && slideBtn && !s.spent && Math.abs(steer) > 0.15 && s.speed > BOARD.vMin) begin(steer < 0 ? -1 : 1);
    if (s.on) { const swept = steer - s.hand; s.r = clamp(s.r + swept * (BOARD.sweep + BOARD.wound * Math.max(s.light, 0.25) * clamp(-s.coil * s.dir, 0, 1)) * (Math.abs(swept) > 0.05 ? 1 : 0), -BOARD.max, BOARD.max); } // a slow lean is not a throw
    s.hand = steer; const curve = steer * (0.45 + 0.55 * Math.abs(steer));
    for (let i = 0; i < SUB; i++) sub(curve, steer, slideBtn);
    if (s.on) { s.holdT++; sitDown(s, sitAsk(thr)); s.peak = Math.max(s.peak, Math.abs(s.r)); s.held += steer * s.dir > 0.75 ? 1 : 0; finish(slideBtn, say); } else { s.sit += (0 - s.sit) * 0.1; }
  }

  function begin(dir) {
    s.on = true; s.edge = false; s.dir = dir; s.turned = 0; s.holdT = 0; s.v0 = s.speed; s.h0 = s.h; s.peak = 0; s.held = 0; s.top = 0; s.sit = clamp(s.low / 0.6, 0, 1); s.sitV = 0;
    s.r += dir * (BOARD.kick + Math.max(0, -s.coil * dir) * 2 * s.light); // the shoulders were wound the other way
  }

  function sub(curve, steer, held) {
    const B = BOARD, v = Math.max(0.3, s.speed), ends = s.fakie ? PI : 0, off = wrap(s.psi - s.h - ends), a = Math.abs(off); // off: the slide angle, 0 rolling
    const into = steer * s.dir, weight = 1 - B.light * s.light, t = clamp((a - B.biteFrom) / (B.biteTo - B.biteFrom), 0, 1), loose = s.on ? Math.max(t * t * (3 - 2 * t), s.holdT < 14 ? 0.95 : held && s.turned === 0 && into > 0.3 ? 0.8 : 0) : t * t * (3 - 2 * t);
    // the turn of the board: rolling wheels steer it, a sliding one is pushed round by the hips
    const goal = Math.min(Math.abs(curve) * B.ask, B.ask) / v * (curve < 0 ? -1 : 1), push = !s.on ? 0 : into > B.hold ? ((into - B.hold) / (1 - B.hold)) * B.lean : ((into - B.hold) / (1 - B.hold)) * B.back;
    const free = held && s.on ? s.path + s.dir * push * (0.75 + 0.6 * opt.slick) : -clamp(off * 7, -5, 5), keep = B.drag * weight * (1.2 - 0.5 * opt.slick);
    s.r += ((1 - loose) * ((Math.min(2.8, Math.abs(goal)) * (goal < 0 ? -1 : 1) - s.r) * B.carve - off * B.home * (1 - 0.9 * Math.min(1, Math.abs(curve) * 1.3))) + loose * (free - s.r) * keep) * H;
    s.psi = wrap(s.psi + s.r * H);
    // the push of each truck, square to the board
    const c = cos(s.psi), n = sin(s.psi), along = s.vx * c + s.vz * n, across = -s.vx * n + s.vz * c, spin = (s.r * B.base) / 2, lead = s.fakie ? 1 - B.front : B.front, turnIn = clamp(goal * (1 - loose), -2.8, 2.8) * B.base / 2 / Math.max(1, Math.abs(along)) * Math.abs(along);
    const A = Math.abs(along) + 0.4, f = G * weight * (lead * tyre(atan2(across + spin - turnIn, A), v) + (1 - lead) * tyre(atan2(across - spin + turnIn, A), v));
    const most = Math.abs(across) / H, F = clamp(f, -most, most); s.lat = -F;
    const dv = -F * H; s.path = clamp((dv * (c * s.vx + n * s.vz)) / (H * v * v), -3, 3) * loose; s.vx += -n * dv; s.vz += c * dv; // path: how fast the way of travel turns. The rider turns with it, so an angle held is held against the road
    const hill = -G * course.slope(s.x), sp = Math.sqrt(s.vx * s.vx + s.vz * s.vz) || 1, slow = B.roll + B.air * sp * sp, k = Math.max(0, 1 - slow * H / sp); s.vx = s.vx * k + hill * H * c * c; s.vz = s.vz * k + hill * H * c * n; // the hill pulls along the wheels; across them they hold
    s.x += s.vx * H; s.z += s.vz * H; s.y = course.y(s.x); s.speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz); if (s.speed > 0.4) s.h = atan2(s.vz, s.vx);
    let e = wrap(s.psi - s.h - (s.fakie ? PI : 0)); if (Math.abs(e) > 1.75) { const side = e < 0 ? -1 : 1; e -= side * PI; s.fakie = !s.fakie; s.turned += side; }
    s.slide = e; s.slideV = s.r; s.top = Math.max(s.top, Math.abs(e) + Math.abs(s.turned) * PI);
    if (Math.abs(s.z) > course.halfW) { s.z = clamp(s.z, -course.halfW, course.halfW); s.vz *= -0.2; }
  }

  function finish(held, say) {
    const home = Math.abs(s.slide) < 0.16 && s.holdT > 12, stopped = s.speed < 1.2; if (!(home && (!held || s.turned !== 0 || s.hand * s.dir < 0.3 || s.holdT > 40) && Math.abs(s.r) < 5) && !stopped) return;
    s.on = false; s.spent = held; const half = Math.abs(s.turned), lost = (s.v0 - s.speed) * 2.237, turned = Math.abs(wrap(s.h - s.h0)) * 57.3, secs = s.holdT / 60; s.wt = 0;
    if (!say || s.holdT < 14) return; const thrown = s.peak > 4.6, tried = thrown ? (s.peak > 7.5 ? 'a hard throw' : 'a throw') : s.held > 25 ? 'leaning on it' : 'a check';
    say({ name: stopped ? 'Stopped' : half >= 2 ? '360' : half === 1 ? (secs > 1.1 ? 'Slow 180' : '180') : s.top > 0.9 ? 'Check' : 'Drift', tried, got: `${secs.toFixed(1)} s, ${Math.max(0, lost).toFixed(0)} mph lost, ${turned.toFixed(0)}° of turn`, secs, lost, turned, half });
  }

  /** The fields the game's drawing reads. */
  function show(out) {
    const slid = s.on || Math.abs(s.slide) > 0.2; out.x = s.x; out.y = s.y; out.z = s.z; out.air = 0; out.vx = s.vx; out.vz = s.vz; out.h = s.h; out.slide = s.slide; out.yaw = s.psi; out.speed = s.speed; out.fakie = s.fakie; out.state = slid ? STATE.SLIDE : STATE.RIDE;
    const side = s.slide < 0 ? -1 : 1; out.lean = slid ? 0 : atan(s.lat / G); out.pitch = atan(course.slope(s.x) * cos(s.h)); out.low = s.low; out.light = s.light; out.sit = s.sit; out.style = s.sit > 1.5 ? 2 : s.sit > 0.5 ? 1 : 0; out.slideV = s.r; out.holdT = s.on ? s.holdT : 0; out.turned = s.on ? s.turned : 0; out.more = false; out.hung = false; out.creep = 0; out.press = 0; out.tuck = clamp((s.low - 0.6) / 0.35, 0, 1) * (slid ? 0 : 1); out.kick = 0; out.stance = 1;
    out.wt = slid ? 0.7 * side : 0.6 * s.hand; out.brace = Math.abs(s.r) < 2.5 ? 1 : 0; out.sh = slid ? s.slide * (Math.abs(s.r) < 2.5 ? 0.5 : 1) + clamp(s.r * 0.07, -0.6, 0.6) : s.hand * 0.5; out.shV = slid ? s.r : 0; out.hips = null; return out;
  }
  return { s, opt, place, step, show, tyre, ...persistence(s, KEYS) };
}
