/** Cameras that follow a body, in drawn space.
      cam = createChaseCamera({ THREE, camera, groundAt, roofAt });
      cam.setMode('chase' | 'film' | 'pack' | 'tail' | 'orbit'); cam.reset(s); cam.update(s, dt, { others });
    s: { x, y, z, h, vx, vz, speed, air } with y = ground height in true metres. groundAt(x, z) is true metres.
    roofAt(x, z), optional, is the drawn scene height of a roof at that point, or -Infinity.
    chase: low behind the rider. film: from the front quarter with a long lens (others[0], if given, is where the camera car is).
    pack: chase, pulled back to keep others in frame. orbit: slow circle for menus and finish screens.
    In chase and pack a drift swings the view a little away from the nose, so the angle shows, and the release burst
    (s.burst) kicks the lens wider and lets the body pull ahead for a moment.
    While a skater blocks a junction (s.state BLOCKING with s.aim, the heading to the held car), chase and pack swing round towards it. */
import { drawY } from './scale.js';
import { STATE } from '../core/const.js';

export const RIGS = {
  chase: { back: 6.2, up: 2.7, look: 5, lookUp: 1.1, fov: 62, follow: 3.6 },
  pack: { back: 8.5, up: 4.2, look: 4, lookUp: 0.9, fov: 62, follow: 2.5 },
  film: { back: 9, up: 1.5, look: 0, lookUp: 1.0, fov: 34, follow: 1.8, angle: 2.45 }, // angle from the heading: front quarter
  tail: { back: 8, up: 6, look: 7, lookUp: 0.6, fov: 62, follow: 3 }, // high behind a car, so a skater just ahead downhill stays in view
  orbit: { back: 8, up: 3, look: 0, lookUp: 1.0, fov: 50, follow: 1, rate: 0.22 },
};
export const SIZE = { bus: { back: 10, up: 3.8, lookUp: 1.6 }, car: { back: 2, up: 0.5, lookUp: 0.2 } }; // added for long bodies, by s.kind
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const CLEAR = 0.7; // the camera and its sight line stay this far above ground and roofs

export function createChaseCamera({ THREE, camera, groundAt = null, roofAt = null }) {
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3(), tgt = new THREE.Vector3();
  let mode = 'chase', hdg = 0, snap = true, yawOff = 0, upOff = 0, zoom = 1, idle = 99, pull = 1, spin = 0, blk = 0, turn = 0, swing = 0, low = 0, kick = 0, wasBurst = false, lens = 0;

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

  function place(s, dt, others) {
    const rig = RIGS[mode], size = mode === 'tail' ? null : SIZE[s.kind], want = travel(s);
    hdg = snap ? want : hdg + wrap(want - hdg) * (1 - Math.exp(-dt * rig.follow));
    tgt.set(s.x, drawY(s.y, s.air || 0) + rig.lookUp, s.z);
    /* blocking: turn towards the car, far enough to bring it into the picture, with the skater still in the middle */
    const blocking = s.state === STATE.BLOCKING && s.aim != null && (mode === 'chase' || mode === 'pack');
    if (blocking) {
      const off = wrap(s.aim - hdg), halfWide = Math.atan(Math.tan((rig.fov * Math.PI) / 360) * (camera.aspect || 1));
      const goal = Math.sign(off) * Math.max(Math.abs(off) * 0.5, Math.abs(off) - 0.75 * halfWide);
      turn = blk < 0.01 ? goal : turn + (goal - turn) * (1 - Math.exp(-dt * 3)); // not wrapped: a wrap while blk < 1 would snap the view
    }
    blk += ((blocking ? 1 : 0) - blk) * (1 - Math.exp(-dt * 2.5));
    const follows = mode === 'chase' || mode === 'pack', slide = follows ? Math.max(-1.3, Math.min(1.3, s.slide || 0)) : 0;
    swing += (-Math.sin(2 * slide) * 0.2 - swing) * (snap ? 1 : 1 - Math.exp(-dt * 4));
    const firing = follows && s.burst > 0;
    if (firing && !wasBurst && !snap) kick = 1;
    wasBurst = firing; kick *= Math.exp(-dt * 3.2);
    const ahead = hdg + turn * blk + swing, reach = rig.look * (1 - 0.6 * blk);
    let back = rig.back * zoom + blk, up = rig.up * zoom + 0.7 * blk, fov = rig.fov, yaw = ahead + Math.PI;
    if (size) { back += size.back * zoom; up += size.up * zoom; tgt.y += size.lookUp; }
    wantLook.set(tgt.x + Math.cos(ahead) * reach, tgt.y, tgt.z + Math.sin(ahead) * reach);
    if (mode === 'chase') { back += Math.min(3, (s.speed || 0) * 0.1); fov += Math.min(12, (s.speed || 0) * 0.45); }
    low += ((follows ? s.tuck || 0 : 0) - low) * (snap ? 1 : 1 - Math.exp(-dt * 5)); up -= 0.55 * low; back -= 0.5 * low; fov += 5 * low; // down with the rider in a tuck, and the street rushes by
    up -= Math.min(0.5, Math.abs(slide) * 0.6);      // a little lower while sliding
    back += kick * 1.4 - Math.min(1.8, Math.abs(slide) * 2.2); fov += Math.min(4, Math.abs(slide) * 6);
    if (mode === 'pack' && others && others.length) {
      let cx = s.x, cz = s.z, spread = 0;
      for (const o of others) { cx += o.x; cz += o.z; }
      cx /= others.length + 1; cz /= others.length + 1;
      for (const o of others) spread = Math.max(spread, Math.min(40, Math.hypot(o.x - s.x, o.z - s.z)));
      back += spread * 0.35; up += spread * 0.15;
      wantLook.x = (wantLook.x + cx) / 2; wantLook.z = (wantLook.z + cz) / 2;
    }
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

  return {
    get mode() { return mode; },
    setMode(m) { if (RIGS[m] && m !== mode) { mode = m; yawOff = 0; upOff = 0; zoom = 1; spin = 0; } },
    /** Jump straight to the body on the next update (spawn, respawn, mode change). */
    reset(s) { snap = true; yawOff = 0; upOff = 0; pull = 1; spin = 0; blk = 0; swing = 0; low = 0; kick = 0; wasBurst = false; if (s) hdg = travel(s); },
    nudge(dYaw, dUp) { yawOff = wrap(yawOff + dYaw); upOff = Math.min(25, Math.max(-2, upOff + dUp)); idle = 0; },
    zoomBy(f) { zoom = Math.min(3, Math.max(0.6, zoom * f)); },
    update(s, dt, { others } = {}) {
      dt = Math.min(0.1, Math.max(0, dt)); idle += dt;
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
      if (snap) { pos.copy(wantPos); look.copy(wantLook); lens = fov; snap = false; }
      else {
        const k = 1 - Math.exp(-dt * 9);
        // carry the camera along with the body first, so the spring does not stretch with speed
        pos.x += (s.vx || 0) * dt; pos.z += (s.vz || 0) * dt; look.x += (s.vx || 0) * dt; look.z += (s.vz || 0) * dt;
        pos.lerp(wantPos, k); look.lerp(wantLook, 1 - Math.exp(-dt * 12));
        lens += (fov - lens) * (1 - Math.exp(-dt * 4));
      }
      camera.fov = lens + 9 * kick; // the kick is added after the easing, or it would be smoothed away
      const floor = ground(pos.x, pos.z) + CLEAR * 0.6; if (pos.y < floor) pos.y = floor;
      keepOut(pos, tgt);
      camera.position.copy(pos); camera.lookAt(look); camera.updateProjectionMatrix();
    },
  };
}
