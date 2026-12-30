/** Cameras that follow a body, in drawn space.
      cam = createChaseCamera({ THREE, camera, groundAt, roofAt });
      cam.setMode('chase' | 'film' | 'pack' | 'tail' | 'orbit'); cam.reset(s); cam.update(s, dt, { others });
    s: { x, y, z, h, vx, vz, speed, air } with y = ground height in true metres. groundAt(x, z) is true metres.
    roofAt(x, z), optional, is the drawn scene height of a roof at that point, or -Infinity.
    chase: low behind the rider. film: from the front quarter with a long lens (others[0], if given, is where the camera car is).
    pack: chase, pulled back to keep others in frame. orbit: slow circle for menus and finish screens.
    In chase and pack a drift swings the view a little away from the nose, so the angle shows, and the release burst
    (s.burst) kicks the lens wider and lets the body pull ahead for a moment.
    Riding a skateboard there, speed is felt through rushAt(speed): from 1 mph up the lens widens, the camera drops and closes in and
    the picture trembles, first noticeable near 15 mph, strong at 30, extreme at 50. Gaining speed lets the body pull ahead, losing it brings
    it closer. The result is left in camera.userData.rush for the wind streaks in fx.js. Vehicles keep the plain chase view.
    bendAt(s), optional, is render/bend.js: what the road does ahead.
    setFeel(sliders) turns on the follow cam of feel.js instead: lower, closer and wider with speed, looking ahead into a turn and leaning with it.
    setFollow(on), a preview chosen in Settings, has it go by the skater instead: it looks into their own turn (never before they turn, the road is not asked) and goes down and up
    with their head: s.head is its height over their feet as drawn (entities.headOf).
    Without setFeel nothing changes.
    While a skater blocks a junction (s.state BLOCKING with s.aim, the heading to the held car), chase and pack swing round towards it. */
import { drawY } from './scale.js';
import { STATE } from '../core/const.js';
import { FAST, LIKED, SHAKE, feelOf, nearing, paceAt, steepAt, trouble, timeOf } from './feel.js';

export const RIGS = {
  chase: { back: 6.2, up: 2.7, look: 5, lookUp: 1.1, fov: 62, follow: 3.6 },
  pack: { back: 8.5, up: 4.2, look: 4, lookUp: 0.9, fov: 62, follow: 2.5 },
  film: { back: 9, up: 1.5, look: 0, lookUp: 1.0, fov: 34, follow: 1.8, angle: 2.45 }, // angle from the heading: front quarter
  tail: { back: 8, up: 6, look: 7, lookUp: 0.6, fov: 62, follow: 3 }, // high behind a car, so a skater just ahead downhill stays in view
  orbit: { back: 8, up: 3, look: 0, lookUp: 1.0, fov: 50, follow: 1, rate: 0.22 },
};
export const SIZE = { bus: { back: 10, up: 3.8, lookUp: 1.6 }, car: { back: 2, up: 0.5, lookUp: 0.2 } }; // added for long bodies, by s.kind
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/* What speed adds at full rush, 50 mph. Lens in degrees up and down; the shake is the turn of the picture in radians. */
export const RUSH = { from: 0.45, full: 22.35, bend: 1.4, most: 1.25, lens: 36, tall: 102, wide: 120, trail: 0.9, close: 2.6, drop: 0.6, shake: 0.009, surgeBack: 0.8, surgeLens: 4 };
/* One push with the foot, `full` = m/s gained for the whole effect, `from` = m/s2 a hill alone never reaches: the body jumps ahead, the lens opens, the view nods, and the camera comes after it. A spring that is still again before the next push. */
export const SHOVE = { full: 2.6, from: 2.4, stiff: 10, damp: 0.55, most: 1.4, back: 0.9, lens: 5, nod: 0.012 };
/** How fast it feels at this speed (m/s): 0 up to 1 mph, about 0.17 at 15 mph, 0.48 at 30, 1 at 50, and a little more beyond. */
export const rushAt = (v) => Math.min(RUSH.most, Math.max(0, ((v || 0) - RUSH.from) / (RUSH.full - RUSH.from)) ** RUSH.bend);
/** Adds degrees to a lens without letting the picture get wider or taller than the eye accepts: a screen on its side starts out wide already. */
const widest = (aspect, cap = RUSH) => Math.min(cap.tall, (2 * Math.atan(Math.tan((cap.wide * Math.PI) / 360) / aspect) * 180) / Math.PI);
export function widen(fov, add, aspect = 1, cap = RUSH) {
  const most = widest(aspect, cap), room = Math.max(1, most - fov);
  return add <= 0 ? fov + add : fov + add / Math.cbrt(1 + (add / room) ** 3);
}
/* The player's own camera (Settings), each -1 to 1 with 0 as above: tilt = how far down it looks, lens = field of view, reach = how far it follows.
   It changes the riding views (chase, pack and tail) only, on top of what speed does to them. Drawing only. */
export const VIEW = { down: 10, up: 30, lens: 18, near: 0.4, far: 1 };
const CLEAR = 0.7; // the camera and its sight line stay this far above ground and roofs

export function createChaseCamera({ THREE, camera, groundAt = null, roofAt = null, bendAt = null }) {
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3(), tgt = new THREE.Vector3();
  let mode = 'chase', hdg = 0, snap = true, yawOff = 0, upOff = 0, zoom = 1, idle = 99, pull = 1, spin = 0, blk = 0, turn = 0, swing = 0, low = 0, kick = 0, wasBurst = false, lens = 0, rush = 0, lately = 0, surge = 0, clock = 0, shove = 0, shoveV = 0, before = 0, fresh = false;
  const view = { tilt: 0, lens: 0, reach: 0 };
  /* the fast follow cam: the sliders (null = off), how fast it looks now, the slope of the street, the turn (rad/s), what follows from it, and the rush of a very steep street: speed gained lately (m/s2), and what it does */
  let feel = null, quick = false, pace = 0, slope = 0, omega = 0, was = null, see = 0, bank = 0, gains = 0, warp = 0, closer = 0, sharp = 0, long = 0, held = 0, duck = 0, stride = 0, follow = false, round = 0, way = 0, show = null;

  const asked = { tilt: 0, lens: 0, reach: 0 }, ails = {}, felt4 = { grip: 0, slide: 0, balance: 0, rough: 0 };
  const calm = globalThis.matchMedia ? globalThis.matchMedia('(prefers-reduced-motion: reduce)') : null; // no shake for people who ask for less motion
  const felt = camera.userData.rush = { amount: 0, vx: 0, vz: 0 };

  const ground = (x, z) => (groundAt ? drawY(groundAt(x, z)) : -Infinity);
  const roof = (x, z) => (roofAt ? roofAt(x, z) : -Infinity);

  /* heading to sit behind: the way the body travels, unless it is nearly stopped, rolling backwards or lying in a bail */
  function travel(s) {
    const vx = s.vx || 0, vz = s.vz || 0, v = Math.hypot(vx, vz);
    if (v > 1.5 && vx * Math.cos(s.h) + vz * Math.sin(s.h) > -0.3 * v) return Math.atan2(vz, vx);
    return s.h;
  }

  /* largest share of the way from the target to the wanted spot that has no building in it */
  function clearShare(from, to) {
    if (!roofAt) return 1;
    const N = 12;
    for (let i = 1; i <= N; i++) {
      const f = i / N, x = from.x + (to.x - from.x) * f, z = from.z + (to.z - from.z) * f, y = from.y + (to.y - from.y) * f;
      if (roof(x, z) + CLEAR * 0.5 > y) return Math.max(0.18, (i - 1) / N);
    }
    return 1;
  }

  /* is a camera here in, or about to clip into, a building? The four side points stand for the near plane. */
  const SKIN = 0.45;
  const inBuilding = (x, y, z) => Math.max(roof(x, z), roof(x + SKIN, z), roof(x - SKIN, z), roof(x, z + SKIN), roof(x, z - SKIN)) + 0.3 > y;

  /* the last word, after all the easing: walk the camera in along its sight line until it is outside; if the rider is
     hard against the wall and nowhere on the line is free, go over the roof */
  function keepOut(p, from) {
    if (!roofAt || !inBuilding(p.x, p.y, p.z)) return;
    for (let i = 23; i >= 4; i--) {
      const f = i / 24, x = from.x + (p.x - from.x) * f, y = from.y + (p.y - from.y) * f, z = from.z + (p.z - from.z) * f;
      if (!inBuilding(x, y, z)) { p.set(x, y, z); return; }
    }
    p.y = Math.max(roof(p.x, p.z), roof(p.x + SKIN, p.z), roof(p.x - SKIN, p.z), roof(p.x, p.z + SKIN), roof(p.x, p.z - SKIN)) + 0.6;
  }

  /* lowest camera height that sees the target over the ground between them (crests on steep streets) */
  function floorFor(from, to) {
    let need = ground(to.x, to.z) + CLEAR;
    for (let i = 1; i < 6; i++) {
      const f = i / 6, g = ground(from.x + (to.x - from.x) * f, from.z + (to.z - from.z) * f);
      need = Math.max(need, from.y + (g + CLEAR * 0.6 - from.y) / f);
    }
    return need;
  }

  /* the shove of a push. A harder push gives more speed, so it is felt more */
  function feelPush(gained, dt) {
    if (snap) { shove = shoveV = 0; return; }
    shoveV += (gained / SHOVE.full) * SHOVE.stiff * 2.1; // 2.1: a full push peaks at about 1
    for (let left = dt; left > 1e-6; left -= 1 / 120) { const h = Math.min(left, 1 / 120); shoveV -= (SHOVE.stiff * SHOVE.stiff * shove + 2 * SHOVE.damp * SHOVE.stiff * shoveV) * h; shove += shoveV * h; }
    if (shove > SHOVE.most) { shove = SHOVE.most; shoveV = Math.min(0, shoveV); }
  }

  function place(s, dt, others) {
    /* the view everybody starts with is for a skater: in a bus or a car a slider still standing there counts as untouched, and one the player moved counts as it is */
    const other = feel && s.kind && s.kind !== 'skater'; for (const k in view) view[k] = other && asked[k] === LIKED[k] ? 0 : asked[k];
    const rig = RIGS[mode], size = mode === 'tail' ? null : SIZE[s.kind], want = travel(s);
    if (snap || !s.afoot || mode !== 'chase') hdg = snap ? want : hdg + wrap(want - hdg) * (1 - Math.exp(-dt * rig.follow));
    else { const off = wrap(want - hdg), a = Math.abs(off); hdg += Math.sign(off) * Math.min(a, (a > 2 ? Math.max(0.5, Math.sin(a)) : Math.sin(Math.min(a, 1.57))) * (2.2 - 0.9 * Math.min(1, (s.speed || 0) / 3)) * dt); } // on foot the thumb points where to go as seen from here (aimOnFoot in ui/input.js), so the view comes round behind him unhurried
    tgt.set(s.x, drawY(s.y, s.air || 0) + rig.lookUp, s.z);
    /* blocking: turn towards the car, far enough to bring it into the picture, with the skater still in the middle */
    const blocking = s.state === STATE.BLOCKING && s.aim != null && (mode === 'chase' || mode === 'pack');
    if (blocking) {
      const off = wrap(s.aim - hdg), halfWide = Math.atan(Math.tan((rig.fov * Math.PI) / 360) * (camera.aspect || 1));
      const goal = Math.sign(off) * Math.max(Math.abs(off) * 0.5, Math.abs(off) - 0.75 * halfWide);
      turn = blk < 0.01 ? goal : turn + (goal - turn) * (1 - Math.exp(-dt * 3)); // not wrapped: a wrap while blk < 1 would snap the view
    }
    blk += ((blocking ? 1 : 0) - blk) * (1 - Math.exp(-dt * 2.5));
    const follows = mode === 'chase' || mode === 'pack', slide = follows ? Math.max(-1.3, Math.min(1.3, (show && show.slide) || s.slide || 0)) : 0;
    swing += (-Math.sin(2 * slide) * 0.2 - swing) * (snap ? 1 : 1 - Math.exp(-dt * 4));
    const firing = follows && s.burst > 0;
    if (firing && !wasBurst && !snap) kick = 1;
    wasBurst = firing; kick *= Math.exp(-dt * 3.2);
    if (!feel || (s.kind && s.kind !== 'skater')) round = 0; const ahead = hdg + turn * blk + swing + round, reach = rig.look * (1 - 0.6 * blk);
    const own = mode === 'chase' || mode === 'pack' || mode === 'tail', added = own ? Math.min(view.lens * VIEW.lens, Math.max(0, widest(camera.aspect || 1) - rig.fov) / 2) : 0; // a screen on its side starts wide: leave speed its half
    let back = rig.back * zoom + blk, up = rig.up * zoom + 0.7 * blk, fov = rig.fov + added, yaw = ahead + Math.PI;
    if (size) { back += size.back * zoom; up += size.up * zoom; tgt.y += size.lookUp; }
    wantLook.set(tgt.x + Math.cos(ahead) * reach, tgt.y, tgt.z + Math.sin(ahead) * reach);
    const v = Math.max(s.speed || 0, show ? show.v : 0), skating = follows && (!s.kind || s.kind === 'skater'); let wider = 0;
    const gain = v - before; before = v; let pushed = 0; // speed the foot has just given: more than a hill can in this time
    if (!snap && skating && dt > 0 && s.kick > 0 && gain > SHOVE.from * dt && gain < 6) pushed = gain;
    feelPush(pushed, dt); lately += pushed; // a push is felt as a shove, not also as the slower surge
    lately = snap ? v : lately + (v - lately) * (1 - Math.exp(-dt * 1.2)); // the speed of a moment ago
    closer += ((feel ? Math.min(1, Math.abs(slide) / 0.7) * FAST.inSlide * feel.slide : 0) - closer) * (snap || fresh ? 1 : 1 - Math.exp(-dt * 6));
    surge = skating && !show ? Math.max(-1, Math.min(1, (v - lately) / 4)) : 0; rush = skating ? rushAt(v) : 0; quick = !!feel && skating && !s.afoot;
    if (!quick) settle(dt, !!feel && skating);
    if (quick) { const at = fast(s, v, dt, want, back, up, gain - pushed); back = at.back; up = at.up; wider = at.wider; }
    else if (skating) {
      wider = RUSH.lens * rush + RUSH.surgeLens * surge; up -= RUSH.drop * rush; back += RUSH.surgeBack * surge;
      if (mode === 'chase') back += RUSH.trail * Math.min(1, v / 6.7) - RUSH.close * rush * (camera.aspect > 1 ? 0.5 : 1); // the wide lens makes the rider small, so come closer; less on a screen on its side, where the lens has little room to widen
    } else if (mode === 'chase') { back += Math.min(3, v * 0.1); fov += Math.min(12, v * 0.45); }
    /* his head: the fast follow cam goes down with him into a tuck or a slide and up as he stands or brakes. A push is not followed (the height holds while a foot is off the board and a moment after, or the camera would bob with every stride), nor is a fall, and the small bob of each moment is smoothed out */
    const known = follow && quick && Number.isFinite(s.head);
    stride = s.feetOff && v > 0.5 ? FAST.head.hold : Math.max(0, stride - dt);
    if (quick && (!stride || snap || fresh)) { const off = known && !stride && s.state !== STATE.BAIL ? Math.max(FAST.head.down, Math.min(FAST.head.up, s.head - FAST.head.usual)) : 0; duck += (off - duck) * (snap || fresh ? 1 : 1 - Math.exp(-dt * FAST.head.rate / timeOf(feel.headTime))); }
    low += ((follows ? s.tuck || 0 : 0) - low) * (snap ? 1 : 1 - Math.exp(-dt * 5)); const lower = known ? 0 : quick ? 1 - Math.min(1, pace * feel.rush) : 1; up -= 0.55 * low * lower; back -= 0.5 * low * lower; wider += 5 * low; // down with the rider in a tuck, and the street rushes by (with his head to go by, that says how low)
    up -= Math.min(0.5, Math.abs(slide) * 0.6) * lower;      // a little lower while sliding
    back += kick * 1.4 - (quick ? Math.min(back * 0.6, Math.min(1.8, Math.abs(slide) * 2.2) * feel.slide) : Math.min(1.8, Math.abs(slide) * 2.2)); wider += Math.min(4, Math.abs(slide) * 6); fov = widen(fov, wider, camera.aspect || 1, quick ? FAST : RUSH);
    if (mode === 'pack' && others && others.length) {
      let cx = s.x, cz = s.z, spread = 0;
      for (const o of others) { cx += o.x; cz += o.z; }
      cx /= others.length + 1; cz /= others.length + 1;
      for (const o of others) spread = Math.max(spread, Math.min(40, Math.hypot(o.x - s.x, o.z - s.z)));
      back += spread * 0.35; up += spread * 0.15;
      wantLook.x = (wantLook.x + cx) / 2; wantLook.z = (wantLook.z + cz) / 2;
    }
    if (own && (view.tilt || view.reach || quick)) { // swung up or down and drawn in or out about the point it was above
      const over = up - rig.lookUp - (size ? size.lookUp : 0); let far = Math.hypot(back, over) * (1 + view.reach * (view.reach < 0 ? VIEW.near : VIEW.far));
      if (quick) { const room = FAST.room - closer, d = far - room; far = room + (d + Math.sqrt(d * d + 0.12)) / 2; } // never into him, and slowing down softly before it
      const a = Math.min(1.25, Math.atan2(over, back) + view.tilt * (view.tilt < 0 ? VIEW.down : VIEW.up) * Math.PI / 180);
      back = far * Math.cos(a); up = far * Math.sin(a) + rig.lookUp + (size ? size.lookUp : 0);
    }
    if (quick) up += back * slope * 0.6; // over the street behind him, which on a hill is higher; not all of it, so that a steep one is seen from lower still
    if (quick) { up += duck * FAST.head.cam; wantLook.y += duck * FAST.head.look; }
    if (mode === 'film') yaw = hdg + rig.angle;
    if (mode === 'orbit') { spin += dt * rig.rate; yaw = hdg + Math.PI + spin; }
    yaw += yawOff;
    wantPos.set(tgt.x + Math.cos(yaw) * back, tgt.y - rig.lookUp - (size ? size.lookUp : 0) + up + upOff, tgt.z + Math.sin(yaw) * back);
    const filmer = mode === 'film' && others && others[0];
    if (filmer) { // shot from the camera car's roof; the lens tightens with distance so the skater stays the same size
      wantPos.set(filmer.x, drawY(filmer.y, filmer.air || 0) + 2.4 + upOff, filmer.z);
      const d = Math.max(3, wantPos.distanceTo(tgt));
      fov = Math.min(60, Math.max(14, (2 * Math.atan(3.2 / d) * 180) / Math.PI)) * zoom;
    }
    return fov;
  }

  /* off the board: what the fast follow cam had turned comes back softly, or at once where there is nobody to follow; the way he went is forgotten, so that it begins anew when he steps on */
  function settle(dt, softly) {
    const k = softly && !snap && !fresh ? Math.exp(-dt * 4) : 0; see *= k; bank *= k; round *= k; sharp *= k; closer *= k; omega = long = held = gains = warp = stride = 0; duck *= k; was = null;
  }

  /* the follow cam of feel.js: from the ordinary place behind him (back, up) towards the film's, by how fast he goes */
  function fast(s, v, dt, want, back, up, gain) {
    const ease = (rate) => (snap || fresh ? 1 : 1 - Math.exp(-dt * rate)), n = nearing(paceAt(v) * FAST.soon * feel.rush), aspect = camera.aspect || 1, tall = aspect < 1 ? FAST.upright : 0;
    pace = paceAt(v);
    const c = Math.cos(want), z = Math.sin(want), rise = groundAt ? (ground(s.x + c * 3, s.z + z * 3) - ground(s.x - c * 3, s.z - z * 3)) / 6 : 0; slope += (Math.max(-0.7, Math.min(0.7, -rise)) - slope) * ease(5); // down is positive
    if (dt > 0) { const turned = was === null || snap || v < 1.5 ? 0 : Math.max(-2, Math.min(2, wrap(want - was) / dt)); omega += (turned - omega) * ease(4); was = want; way += v * dt; }
    const bend = show && show.turn ? (Math.abs(omega) < 0.2 ? show.turn : omega) : omega;
    /* into the turn: a slow measure of it (long) and either what the road does ahead or, following them, a lean they hold while the board comes round, wider the harder they lean. Weaving cancels itself out, and a turn not begun moves nothing. The slider says how far the view goes */
    const road = !follow && bendAt && !s.air ? bendAt(s) : null, slow = follow ? timeOf(feel.turnTime) : 1; /* following them, how long it all takes is the player's to set */ long += (omega - long) * ease(1.2); const over01 = (x, [from, full]) => { const k = Math.min(1, Math.max(0, (x - from) / (full - from))); return k * k * (3 - 2 * k); }, own = Math.min(1, Math.max(0, (Math.abs(long) - FAST.corner[0]) / (FAST.corner[1] - FAST.corner[0])));
    let much = show && show.turn ? 1 : Math.max(road ? looking(s, road) : 0, own);
    if (follow && !(show && show.turn)) { held += (((s.slide && Math.abs(s.slide) > 0.3) || s.fakie || s.carve == null ? omega * 1.2 : s.carve) - held) * ease(FAST.settle / slow); much = Math.max(own, held * omega > 0 ? Math.min(1, Math.abs(omega) / FAST.turns) * over01(Math.abs(held), FAST.held) : 0); }
    sharp += (much - sharp) * ease((much > sharp ? 3.5 : 1.8) / slow); // in quickly, out slowly: the end of a hairpin is still one
    const edge = Math.tan((camera.fov * Math.PI) / 360) * aspect, most = Math.min(0.5, Math.atan((FAST.seeMost[0] + (FAST.seeMost[1] - FAST.seeMost[0]) * sharp) * edge)), turning = bend * FAST.see * 0.5 + wrap(want - hdg), part = (1.3 * feel.ahead) / (feel.ahead + 0.3);
    const bear = follow ? Math.max(-FAST.bearMost, Math.min(FAST.bearMost, omega * FAST.lead)) : road ? wrap(road.bear - want) : 0, to = show && show.turn ? 0.9 : wrap(want + bear - hdg - round); // bear: where they are about to be going
    /* in a sharp bend the camera also comes round on his outside: it catches up with his turn and points on into it, which leaves him nearer the middle than turning the lens alone */
    round += (Math.max(-FAST.round, Math.min(FAST.round, wrap(want - hdg) * 0.6 + bear * 0.5)) * sharp * part - round) * ease(3 / slow);
    const goal = part * most * Math.tanh((turning * (FAST.straight + (1 - FAST.straight) * sharp) + to * FAST.bear * sharp) / most);
    see += (goal - see) * ease(4 / slow);
    bank += (Math.max(-FAST.bankMost, Math.min(FAST.bankMost, Math.atan((bend * v) / 9.81) * FAST.bank)) * feel.bank - bank) * ease(4 / slow);
    if (dt > 0) { gains += ((snap ? 0 : Math.max(-6, Math.min(6, gain / dt))) - gains) * (1 - Math.exp(-dt * 2.5)); warp += (steepAt(gains) * Math.min(1, pace * 2) - warp) * (1 - Math.exp(-dt * 2)); } // a steep street is felt for as long as it speeds him up
    const more = Math.max(0, pace - 1) * feel.rush; // beyond 50 mph the lens still opens
    wantLook.y += (FAST.look - RIGS[mode].lookUp) * n - slope * RIGS[mode].look * n;
    return { back: back + (FAST.back + tall - back) * n + RUSH.surgeBack * surge * Math.min(1, feel.rush), up: up + (FAST.up + tall * 0.6 - up) * n, wider: FAST.lens * Math.max(0, pace) * feel.rush + more * 6 };
  }

  /* never inside the rider: nearer than this the lens goes up over him, which a wall behind him always leaves room for */
  function offBody(p, s) {
    const mid = drawY(s.y, s.air || 0) + 0.8, x = p.x - s.x, z = p.z - s.z, need = (FAST.touch - closer) ** 2 - x * x - z * z;
    if (need > 0) p.y = Math.max(p.y, mid + Math.sqrt(need));
  }

  /* how much he looks ahead, 0 to 1: the road begins it, and leaning into the bend brings the rest. Leaning where there is no bend, or away from it, does nothing */
  function looking(s, road) {
    const lean = s.slide && Math.abs(s.slide) > 0.3 ? omega : s.fakie || s.carve == null ? omega * 1.2 : s.carve, into = Math.min(1, Math.max(0, (lean * Math.sign(road.turn)) / FAST.lean)), any = Math.min(1, Math.max(0, (Math.abs(road.turn) - 0.1) / 0.5));
    return road.sharp * FAST.road + into * (road.sharp * (1 - FAST.road) + FAST.gentle * any * (1 - road.sharp));
  }

  /* what the lens is aimed at, swung into the turn about the lens itself */
  const aim = new THREE.Vector3();
  function turned(at) {
    if (Math.abs(see) < 1e-4) return at;
    const x = at.x - pos.x, z = at.z - pos.z, c = Math.cos(see), n = Math.sin(see); return aim.set(pos.x + x * c - z * n, at.y, pos.z + x * n + z * c);
  }

  /* the fast follow cam shakes only when something happens to him: a fine buzz as the wheels near the edge of their grip, a rougher one while they slide, a sway as he loses his balance, a rumble on rough road */
  function jolt(s, dt) {
    const shown = show && show.shake; clock += shown ? 1 / 60 : dt; trouble(s, ails); if (shown) ails.grip = ails.balance = 0.8;
    for (const k in felt4) felt4[k] += (ails[k] - felt4[k]) * (snap || shown ? 1 : 1 - Math.exp(-dt * (ails[k] > felt4[k] ? 9 : 5)));
    if (calm && calm.matches) return; const t = clock, n = feel.shake, fine = n * (SHAKE.grip * felt4.grip * felt4.grip + SHAKE.slide * felt4.slide), sway = n * SHAKE.balance * felt4.balance, road = n * SHAKE.rough * felt4.rough;
    if (fine + sway + road < 1e-5) return;
    camera.rotateX(fine * (0.6 * Math.sin(t * 113) + 0.4 * Math.sin(t * 151 + 1.3)) + road * (0.6 * Math.sin(t * 61) + 0.4 * Math.sin(t * 97 + 2)) + sway * 0.3 * Math.sin(t * 17 + 1));
    camera.rotateY(fine * 0.6 * Math.sin(t * 127 + 2.1) + sway * 0.4 * Math.sin(t * 13 + 0.4));
    camera.rotateZ(fine * 0.5 * Math.sin(t * 101 + 0.7) + road * 0.5 * Math.sin(t * 53 + 4) + sway * (0.7 * Math.sin(t * 21) + 0.3 * Math.sin(t * 34 + 2)));
  }

  /* the board's rumble reaching the lens: a small uneven turn, never fed back into the view it follows. Quiet while the wheels are off the street */
  function shake(s, dt) {
    if (quick) { jolt(s, dt); return; }
    clock += dt * (0.7 + 0.5 * rush); if (calm && calm.matches) return;
    const a = RUSH.shake * rush * rush * (s.air > 0.05 ? 0.25 : 1), t = clock; if (a < 1e-5) return;
    camera.rotateX(a * (0.6 * Math.sin(t * 47) + 0.4 * Math.sin(t * 71 + 1.3)));
    camera.rotateY(a * 0.6 * (0.6 * Math.sin(t * 39 + 2.1) + 0.4 * Math.sin(t * 63)));
    camera.rotateZ(a * 0.8 * (0.7 * Math.sin(t * 29 + 0.7) + 0.3 * Math.sin(t * 53 + 4)));
  }

  return {
    get mode() { return mode; },
    /** Which way the picture looks, rad, as a heading. */
    get eye() { const e = camera.matrixWorld.elements; return Math.atan2(-e[10], -e[8]); },
    setMode(m) { if (RIGS[m] && m !== mode) { mode = m; yawOff = 0; upOff = 0; zoom = 1; spin = 0; } },
    /** Jump straight to the body on the next update (spawn, respawn, mode change). */
    reset(s) { snap = true; see = bank = omega = warp = gains = sharp = long = held = round = duck = stride = 0; for (const k in felt4) felt4[k] = 0; was = null; show = null; yawOff = 0; upOff = 0; pull = 1; spin = 0; blk = 0; swing = 0; low = 0; kick = 0; rush = 0; surge = 0; wasBurst = false; if (s) hdg = travel(s); },
    nudge(dYaw, dUp) { yawOff = wrap(yawOff + dYaw); upOff = Math.min(25, Math.max(-2, upOff + dUp)); idle = 0; },
    /** { tilt, lens, reach }, see VIEW. Seen at once, also while the game is paused. */
    setView(v) { for (const k in asked) asked[k] = Math.max(-1, Math.min(1, +v?.[k] || 0)); fresh = true; },
    /** true: go by the skater (their turn, their head) instead of the road ahead, see above. */
    setFollow(on) { follow = !!on; held = duck = 0; },
    /** The sliders of feel.js, or null for the view without them. shown: { v, turn } to show them at (m/s, rad/s) although he is slower, until time moves on. */
    setFeel(f, shown = null) { feel = f ? feelOf(f) : null; show = shown; fresh = true; },
    zoomBy(f) { zoom = Math.min(3, Math.max(0.6, zoom * f)); },
    update(s, dt, { others } = {}) {
      dt = Math.min(0.1, Math.max(0, dt)); idle += dt; if (dt > 0) show = null;
      if (idle > 2) { const d = Math.exp(-dt * 1.2); yawOff *= d; upOff *= d; } // a dragged view drifts back
      if (!snap && Math.hypot(s.x - look.x, s.z - look.z) > 40) snap = true;     // teleport
      const fov = place(s, dt, others);
      // buildings: come in quickly, ease back out slowly
      const share = clearShare(tgt, wantPos);
      pull = snap || share < pull ? share : pull + (share - pull) * (1 - Math.exp(-dt * 1.6));
      if (pull < 1) { // keep some height while pulling in, so the view goes over the rider instead of into their back
        wantPos.x = tgt.x + (wantPos.x - tgt.x) * pull; wantPos.z = tgt.z + (wantPos.z - tgt.z) * pull;
        wantPos.y = tgt.y + (wantPos.y - tgt.y) * Math.max(pull, 0.75);
      }
      wantPos.y = Math.max(wantPos.y, floorFor(tgt, wantPos));
      if (snap || fresh) { pos.copy(wantPos); look.copy(wantLook); lens = fov; snap = fresh = false; }
      else {
        const k = 1 - Math.exp(-dt * 9);
        // carry the camera along with the body first, so the spring does not stretch with speed
        pos.x += (s.vx || 0) * dt; pos.z += (s.vz || 0) * dt; look.x += (s.vx || 0) * dt; look.z += (s.vz || 0) * dt;
        pos.lerp(wantPos, k); look.lerp(wantLook, 1 - Math.exp(-dt * 12));
        lens += (fov - lens) * (1 - Math.exp(-dt * 4));
      }
      camera.fov = widen(lens, 9 * kick + SHOVE.lens * shove + (quick ? FAST.warp * warp * Math.min(1, feel.rush) : 0), camera.aspect || 1, quick ? FAST : RUSH); // the kick is added after the easing, or it would be smoothed away
      const trail = SHOVE.back * shove; pos.x -= Math.cos(hdg) * trail; pos.z -= Math.sin(hdg) * trail; // after the easing, which would swallow it, and taken off again below
      const floor = ground(pos.x, pos.z) + CLEAR * 0.6; if (pos.y < floor) pos.y = floor;
      keepOut(pos, tgt);
      camera.position.copy(pos); if (quick) offBody(camera.position, s); camera.lookAt(turned(look)); pos.x += Math.cos(hdg) * trail; pos.z += Math.sin(hdg) * trail; if (!(calm && calm.matches)) { camera.rotateX(-SHOVE.nod * shove); if (bank) camera.rotateZ(-bank); } shake(s, dt); camera.updateProjectionMatrix();
      felt.amount = quick ? Math.min(1, pace) * feel.wind : rush; felt.vx = s.vx || 0; felt.vz = s.vz || 0;
      if (quick && show && show.v > (s.speed || 0)) { felt.vx = Math.cos(s.h) * show.v; felt.vz = Math.sin(s.h) * show.v; }
      felt.blur = quick ? feel.blur : 0; felt.pace = quick ? pace + 0.35 * warp : 0; felt.slope = -slope; felt.way = way; felt.high = groundAt ? pos.y - ground(pos.x, pos.z) : FAST.up;
    },
  };
}
