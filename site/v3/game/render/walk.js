/** Feet on the street. Each foot stays exactly where it was put down until it is lifted, on whatever slope or step it was put, and the steps come from the distance the body has
    moved, so nothing slides at any speed. Drawing only: it reads x, z, h, move and rise of a body and writes none of them. No DOM, no three.js.

      const w = createWalk();
      stepWalk(w, p, dt, { road, scale, start });   // road(x, z): height of the ground as drawn; start(i): where foot i is on the board, as [ahead, right, up, turn], for stepping off
      quick: how much sooner than the others he turns, for the player on foot
      w.on 0..1    how much of the body is walking and not riding          w.phase 0..1  two steps, from foot a landing
      w.carry 0..1 how far the board has come up from the road to the hand  w.y, w.h      ground height and heading of the body
      pop: he pops the board up into his hand (carry.js): 1 with both feet on it, 2 with one on the road already. w.q 0..1 is how far he has come before it leaves the road; w.sx, w.sz: how far
           beside p he is drawn meanwhile; w.end, w.k0: see carry.js and `held` in entities.js
      w.foot[i]    { x, z, y, h, heel } in the scene; 0 is foot a (front on the board), 1 foot b */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), frac = (v) => v - Math.floor(v), smooth = (t) => t * t * (3 - 2 * t);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), mix = (a, b, t) => a + (b - a) * t;
const HALF = 0.095, OUT = 0.13; // half the width between the feet, and how far the toes turn out (rad)
const STEP_OFF = 0.3, STEP_ON = 0.45, PICK_UP = 0.5, PUT_DOWN = 0.35, POP_UP = 0.62, STEP_UP = 0.2, TURN = 6; // seconds; rad/s

export function createWalk() {
  const foot = () => ({ x: 0, z: 0, y: 0, h: 0, heel: 0, down: true, ride: false, fx: 0, fz: 0, fy: 0, fh: 0, tx: 0, tz: 0, ty: 0, gy: NaN, th: 0, was: 0 });
  return { active: false, on: 0, carry: 0, phase: 0, x: 0, z: 0, y: 0, h: 0, vx: 0, vz: 0, v: 0, run: 0, ahead: 0, half: HALF, goAhead: 0, goHalf: HALF, foot: [foot(), foot()], pop: 0, q: 0, t0: 0, wait: 0, k0: 1, end: 1, sx: 0, sz: 0, was: 0, s0: null };
}
/** Forget where the feet were: the body has been put somewhere else. */
export const resetWalk = (w) => { w.active = false; w.on = 0; w.carry = 0; w.pop = 0; w.q = 0; w.k0 = 1; w.end = 1; w.sx = w.sz = w.was = 0; w.s0 = null; };

const spot = { x: 0, z: 0 };
/* where foot i belongs when standing still, with the body at x, z */
function under(w, i, side, x, z, scale) { const o = (i ? -side : side) * w.half * scale, a = w.ahead * scale, c = Math.cos(w.h), n = Math.sin(w.h); spot.x = x + w.sx + c * a - n * o; spot.z = z + w.sz + n * a + c * o; return spot; }

export function stepWalk(w, p, dt, { road, scale, start, stance = 1, stride = 1, fresh = false, quick = 1, pop = 0 }) {
  const want = !!p.move, up = (p.rise || 0) * scale;
  if (!w.active) {
    if (!want) return w;
    w.active = true; w.x = p.x; w.z = p.z; w.h = p.h; w.y = road(p.x, p.z) + up; w.vx = w.vz = w.v = w.run = 0; w.on = w.carry = 0; w.phase = 0.12;
    for (let i = 0; i < 2; i++) {
      const f = w.foot[i]; f.heel = 0; f.down = true; f.ride = !fresh; f.was = frac(w.phase + i * 0.5);
      if (fresh) { under(w, i, stance, p.x, p.z, scale); f.x = spot.x; f.z = spot.z; f.y = w.y; f.h = p.h; } f.gy = NaN;
    }
    if (fresh) { w.on = w.carry = 1; }
    else if (pop) { // the front foot goes first, at once, and the other half a round later: that is the time there is to press the end of the board, so it is short at a run
      const v0 = (p.speed || 0) / scale; w.vx = p.vx || 0; w.vz = p.vz || 0; w.run = smooth(clamp((v0 - 1.9) / 0.8, 0, 1)); w.pop = pop; w.wait = pop > 1 ? STEP_UP : 0; w.t0 = Math.max(0.02, mix(0.62, 0.40, w.run) - 0.5); w.phase = w.t0 + 0.5;
    }
  }
  const creep = 2.5 * dt, slide = 1.5 * dt; w.ahead += clamp((w.goAhead || 0) - w.ahead, -slide, slide); w.half += clamp((w.goHalf || HALF) - w.half, -slide, slide); // where the feet should be changes gently: a kerb or a bus step seen late, a rider who sits down
  const mx = p.x - w.x, mz = p.z - w.z, gone = Math.sqrt(mx * mx + mz * mz), k = 1 - Math.exp(-dt * 9 * quick); w.x = p.x; w.z = p.z;
  if (dt > 0) { w.vx += (mx / dt - w.vx) * k; w.vz += (mz / dt - w.vz) * k; } w.v = Math.sqrt(w.vx * w.vx + w.vz * w.vz);
  const turn = wrap(p.h - w.h), most = TURN * quick * dt; w.h = wrap(w.h + clamp(turn * Math.min(1, dt * 8 * quick), -most, most));

  const v = w.v / scale; w.run = smooth(clamp((v - 1.9) / 0.8, 0, 1));
  const len = clamp((0.55 + 0.48 * v) * stride, 0.55, 2.1) * scale, stand = mix(0.62, 0.40, w.run); // two steps, and the share of them a foot is on the ground
  // standing still, a foot that is in the air or out of place still finishes its step
  let due = false; if (v < 0.3) for (let i = 0; i < 2; i++) { const f = w.foot[i]; if (!f.down || f.ride) { due = true; break; } under(w, i, stance, p.x, p.z, scale); if ((f.x - spot.x) ** 2 + (f.z - spot.z) ** 2 > 0.012 || Math.abs(wrap(f.h - w.h)) > 0.6) { due = true; break; } }
  if (w.wait > 0) w.wait = Math.max(0, w.wait - dt); else w.phase = frac(w.phase + Math.min(0.3, Math.max(gone / len, due ? dt * 1.15 : 0)));
  const dirX = v > 0.05 ? w.vx / w.v : 0, dirZ = v > 0.05 ? w.vz / w.v : 0, go = smooth(clamp((v - 0.1) / 0.4, 0, 1)), half = go * len * stand / 2, time = w.v > 0.1 ? len / w.v : 1, moving = v >= 0.3;
  for (let i = 0; i < 2; i++) {
    const f = w.foot[i], t = frac(w.phase + i * 0.5), side = i ? -stance : stance, out = side * OUT;
    if (f.ride) { const s = start(i), c = Math.cos(p.yaw ?? p.h), n = Math.sin(p.yaw ?? p.h); f.x = p.x + (c * s[0] - n * s[1]) * scale; f.z = p.z + (n * s[0] + c * s[1]) * scale; f.y = w.y + s[2] * scale; f.h = (p.yaw ?? p.h) + s[3]; }
    if (f.down && t >= stand && !(w.wait > 0) && (moving || due)) { f.down = false; f.ride = false; f.fx = f.x; f.fz = f.z; f.fy = f.y; f.fh = f.h; f.ty = NaN; }
    else if (!f.down && t < f.was) { f.down = true; f.x = f.tx; f.z = f.tz; f.h = f.th; f.gy = road(f.x, f.z) + up; f.y = f.ty; } // put down where it was going
    f.was = t;
    if (f.down) { if (!f.ride && f.gy === f.gy) f.y += clamp(f.gy - f.y, -creep, creep); const late = clamp((t / stand - 0.62) / 0.38, 0, 1); const heel = moving && !f.ride ? 0.10 * late * late : 0; f.heel += (heel - f.heel) * (1 - Math.exp(-dt * 40)); continue; } // the heel comes up before the toes leave
    const u = clamp((t - stand) / (1 - stand), 0, 1), left = go * (1 - u) * (1 - stand) * time; under(w, i, stance, p.x + w.vx * left + dirX * half, p.z + w.vz * left + dirZ * half, scale);
    f.tx = spot.x; f.tz = spot.z; f.th = w.h + out; if (!(f.ty === f.ty) || (u > 0.6 && !f.seen)) { f.gy = road(f.tx, f.tz) + up; if (!(f.ty === f.ty)) f.ty = f.gy; f.seen = u > 0.6; } f.ty += clamp(f.gy - f.ty, -creep, creep); if (u <= 0.6) f.seen = false;
    const s = smooth(u), lift = (0.075 + 0.10 * w.run) * scale; f.x = mix(f.fx, f.tx, s); f.z = mix(f.fz, f.tz, s); f.h = f.fh + wrap(f.th - f.fh) * s;
    f.y = mix(f.fy, f.ty, f.ty > f.fy ? smooth(clamp(u * 1.7, 0, 1)) : smooth(clamp(u * 1.7 - 0.7, 0, 1))) + Math.sin(Math.PI * Math.sqrt(u)) * lift; // onto a step it goes up first, off one it comes down last
    const heel = u < 0.5 ? (0.10 + 0.12 * w.run) * (1 - u * 2) : moving ? -0.05 * smooth(clamp((u - 0.6) / 0.4, 0, 1)) : 0; f.heel += (heel - f.heel) * (1 - Math.exp(-dt * 24)); // toes up to land on the heel
  }
  const a = w.foot[0], b = w.foot[1], ground = (f) => (f.ride ? w.y : f.down ? f.y : f.ty === f.ty ? f.ty : f.fy), g = Math.min(ground(a), ground(b)) * 0.6 + Math.max(ground(a), ground(b)) * 0.4;
  w.y += (g - w.y) * (1 - Math.exp(-dt * 8));

  // the board comes up once both feet are off it, and goes down before a foot is back on
  const off = !a.ride && !b.ride; if (want) { if (w.pop) w.q = off ? 1 : clamp((frac(w.phase + 0.5) - w.t0) / (stand - w.t0), w.q, 1); if (w.k0 < 1 && w.carry >= w.k0) w.k0 = 1; w.on = Math.min(1, w.on + dt / STEP_OFF); if (off) w.carry = Math.min(1, w.carry + dt / (w.pop ? POP_UP - 0.12 * w.run : PICK_UP)); w.was = w.carry; }
  else { if (w.was) { w.k0 = w.was; w.was = 0; } if (w.carry <= 0) w.q = Math.max(0, w.q - dt / 0.2); else if ((w.carry = Math.max(0, w.carry - (w.k0 * dt) / Math.max(0.18, w.k0 * PUT_DOWN))) === 0) w.pop = w.q = 0; // changed his mind with the end down, it comes up again; put down, it lies there
    if (w.carry < 0.35) w.on = Math.max(0, w.on - dt / STEP_ON); if (w.on === 0) resetWalk(w); }
  return w;
}
