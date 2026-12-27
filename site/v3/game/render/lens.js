/** The camera of a clip (core/clip.js): in the filming skater's hand, or on the hood of the film car, aimed at the skater being filmed or as cam (CAM below) says.
      lens = createLens({ THREE, camera, entities, groundAt }); lens.update({ me, it, scene }, dt, cam, mount)   // after the filmer has been drawn, because the hand comes from the drawn body
    The hand moves with the body, so the picture does too; a light spring takes out the jolts, as an action camera does. The lens tightens with distance, so the skater keeps
    their size in the picture. A new scene, or a jump along the clip, is a cut: nothing is eased across it. */
import { drawY, ENTITY_SCALE } from './scale.js';
import { drawnPitch } from './models.js';

export const LENS = { half: 2.4, wide: 78, tall: 98, tight: 14, chest: 0.9, aim: 16, carry: 11, zoom: 3 }; // metres seen above and below the skater at any distance, the lens at its widest (on a screen on its side, and upright, where it sees little to the sides) and tightest (degrees), height looked at until the body has been drawn, and how quickly aim, hand and zoom follow (1/s)
/** How a clip is filmed, chosen by the player and kept with it (clip.cam). zoom auto: the lens keeps the skater `size` times as big as usual; fixed: a lens of mm millimetres. follow false: the camera keeps one angle to the filmer's
    way, the one that has the skater in the picture most (mountOf). free: degrees the skater may drift from the middle before the camera goes after them; within that it only comes back slowly */
/*  view: 'film' is the camera of whoever filmed, 'third' follows the skater in the picture as the game does. from: your own ride was filmed by nobody, so for it 'film' is a filmer who skates 'ahead' or 'behind' */
export const CAM = { zoom: 'auto', size: 1, mm: 24, follow: true, free: 0, view: 'film', from: 'ahead' }, SIZES = [0.4, 2.5], MMS = [10, 120], FREE = 45;
const HELD = { back: 0.3, turn: 6, up: 0.5 }; // how quickly it comes back to the middle and turns with the filmer (1/s), and how much of `free` counts up and down
const within = (v, [lo, hi], or) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), RAD = Math.PI / 180;
/** Choices with everything missing or odd made good. */
export const camOf = (c) => ({ zoom: c?.zoom === 'fixed' ? 'fixed' : 'auto', size: within(c?.size, SIZES, CAM.size), mm: within(c?.mm, MMS, CAM.mm), follow: c?.follow !== false, free: within(c?.free, [0, FREE], CAM.free), view: c?.view === 'third' ? 'third' : 'film', from: c?.from === 'behind' ? 'behind' : 'ahead' });
/** Millimetres, as printed on a lens (a 36 x 24 mm picture, turned with the screen), to degrees up and down, and back. */
export const fovOf = (mm, upright = false) => 2 * Math.atan((upright ? 18 : 12) / mm) / RAD;
export const mmOf = (fov, upright = false) => (upright ? 18 : 12) / Math.tan(fov * RAD / 2);
/* Cameras nobody holds. They go along the very line the skater takes, so they stay on the road and out of the houses: back = metres behind them (ahead when negative) and side of it, up = height over the road, fov = the lens before it is changed (without one, as in the hand), lift = how far over the skater's middle it looks */
const RIGS = { third: { back: 6.2, side: 0, up: 2.7, fov: 62, lift: 0.7 }, ahead: { back: -4.6, side: 0.7, up: 1.3, lift: 0 }, behind: { back: 3.6, side: 0.7, up: 1.3, lift: 0 } };
const SPREAD = 1.5, STRIDE = 4, FAR = 150; // the line is taken over this much to either side (m), which smooths out the carving; rows looked at in one go, and how many times
const p0 = {}, p1 = {}, e0 = {}, e1 = {};
/* the spot d metres on along the way of the skater of a film, ahead or (d < 0) behind; past a cut, the end, or a long rest, straight on from there */
function along(film, row, d, out) {
  const way = d < 0 ? -1 : 1, scene = film.scene(row); let left = Math.abs(d), a = film.where(row, p0), b = p1, r = row;
  for (let k = 0; k < FAR; k++) {
    const to = r + way * STRIDE; if (to < 0 || to > film.n - 1 || film.scene(to) !== scene) break; film.where(to, b); const step = Math.hypot(b.x - a.x, b.z - a.z);
    if (step >= left) { const f = left / step; out.x = a.x + (b.x - a.x) * f; out.y = a.y + (b.y - a.y) * f; out.z = a.z + (b.z - a.z) * f; return out; }
    left -= step; r = to; [a, b] = [b, a];
  }
  out.x = a.x + Math.cos(a.h) * way * left; out.z = a.z + Math.sin(a.h) * way * left; out.y = a.y; return out;
}
/** Who holds the camera at a row, for a cam (camOf) that nobody held: a body for lens.update and mountOf. null when somebody did. */
export function rigOf(film, row, cam, out) {
  const g = cam.view === 'third' ? RIGS.third : film.own ? RIGS[cam.from] : null; if (!g) return null;
  along(film, row, -g.back - SPREAD, e0); along(film, row, -g.back + SPREAD, e1); const h = Math.atan2(e1.z - e0.z, e1.x - e0.x), s = g.side;
  out.kind = 'rig'; out.id = 'rig'; out.x = (e0.x + e1.x) / 2 - Math.sin(h) * s; out.z = (e0.z + e1.z) / 2 + Math.cos(h) * s; out.y = (e0.y + e1.y) / 2; out.h = out.yaw = h; out.air = out.pitch = 0; out.up = g.up; out.fov = g.fov; out.lift = g.lift; return out;
}
/** Where the camera points when it does not follow: the average place of the skater as the filmer sees them, over rows a to b of a film (core/clip.js), or of anything else with such an at(). An angle to the filmer's way, and up. */
export function mountOf(film, a, b, looks = 48) {
  let c = 0, s = 0, up = 0, pitch = 0;
  for (let k = 0; k < looks; k++) {
    const { me, it } = film.at(a + (b - a) * k / (looks - 1)), dx = it.x - me.x, dz = it.z - me.z, t = Math.atan2(dz, dx) - me.h; c += Math.cos(t); s += Math.sin(t);
    up += Math.atan2(drawY(it.y, it.air || 0) - drawY(me.y, me.air || 0) + (me.up === undefined ? (LENS.chest - 1.2) * ENTITY_SCALE : LENS.chest * ENTITY_SCALE + me.lift - me.up), Math.max(1, Math.hypot(dx, dz))); pitch += drawnPitch(me.pitch || 0);
  }
  return { turn: Math.atan2(s, c), up: up / looks, pitch: pitch / looks };
}
const HOOD = { car: [1.55, 1.12], bus: [6.3, 2.6] }, CLEAR = 0.35; // forward and up from the middle of the body, life size; never nearer the ground than this

/** Where the hood camera of a driven body is, in drawn space. */
export function hoodOf(s, out = {}) {
  const [f, u] = HOOD[s.kind] || HOOD.car, yaw = s.yaw ?? s.h, p = drawnPitch(s.pitch || 0), c = Math.cos(p), n = Math.sin(p), ahead = (f * c - u * n) * ENTITY_SCALE;
  out.x = s.x + Math.cos(yaw) * ahead; out.z = s.z + Math.sin(yaw) * ahead; out.y = drawY(s.y, s.air || 0) + (f * n + u * c) * ENTITY_SCALE; return out;
}
/** The lens (degrees, up and down) that keeps a skater d metres off the same size. */
export const lensFor = (d, upright = false) => Math.min(upright ? LENS.tall : LENS.wide, Math.max(LENS.tight, (2 * Math.atan(LENS.half / Math.max(0.1, d)) * 180) / Math.PI));

export function createLens({ THREE, camera, entities, groundAt = null }) {
  const arm = new THREE.Vector3(), at = new THREE.Vector3(), look = new THREE.Vector3(), want = new THREE.Vector3(), base = new THREE.Vector3(), spot = {}; let scene = -1, fov = 50, snap = true, lx = 0, lz = 0;
  let held = false, way = 0, turn = 0, rise = 0; // while it is not simply locked on: the filmer's way, eased, and where the camera points from there
  return {
    /** The next picture starts afresh. */
    cut() { snap = true; },
    get mm() { return mmOf(camera.fov, camera.aspect < 1); },
    /** Where the hand has to hold the camera out to, when that is not simply at the skater: a spot as far off as they are. */
    toward(me, it, out) { if (!held || snap) return false; const d = Math.hypot(it.x - me.x, it.z - me.z); out.x = me.x + Math.cos(way + turn) * d; out.z = me.z + Math.sin(way + turn) * d; return true; },
    update({ me, it, scene: now }, dt, cam = CAM, mount = null) {
      const rig = me.kind === 'rig', board = !me.kind || me.kind === 'skater', from = rig ? null : board ? entities.lensOf(me.id) : hoodOf(me, spot);
      if (now !== scene || Math.hypot(me.x - lx, me.z - lz) > 12) snap = true; scene = now; lx = me.x; lz = me.z; base.set(me.x, drawY(me.y, me.air || 0), me.z);
      if (from) want.set(from.x, from.y, from.z).sub(base); else want.set(0, rig ? me.up : 1.4 * ENTITY_SCALE, 0);
      arm.lerp(want, snap ? 1 : 1 - Math.exp(-dt * LENS.carry)); at.copy(base).add(board ? arm : want); // bolted to the hood it does not give
      if (groundAt) at.y = Math.max(at.y, drawY(groundAt(at.x, at.z)) + CLEAR);
      const mid = entities.middleOf ? entities.middleOf(it.id) : NaN; want.set(it.x, mid === mid ? mid : drawY(it.y, it.air || 0) + LENS.chest * ENTITY_SCALE, it.z); if (rig) want.y += me.lift;
      const lock = cam.follow && !(cam.free > 0);
      if (!lock) {
        const dx = want.x - at.x, dz = want.z - at.z, by = Math.atan2(dz, dx), up = Math.atan2(want.y - at.y, Math.hypot(dx, dz)), first = snap || !held;
        way = first ? me.h : way + wrap(me.h - way) * (1 - Math.exp(-dt * HELD.turn));
        if (!cam.follow && mount) { const to = mount.up + drawnPitch(me.pitch || 0) - mount.pitch; turn = mount.turn; rise = first ? to : rise + (to - rise) * (1 - Math.exp(-dt * HELD.turn)); }
        else if (first) { turn = wrap(by - way); rise = up; }
        else {
          const go = (e, most) => (e - Math.max(-most, Math.min(most, e))) * (1 - Math.exp(-dt * LENS.aim)) + e * (1 - Math.exp(-dt * HELD.back)), free = cam.free * RAD;
          turn = wrap(turn + go(wrap(by - way - turn), free)); rise += go(up - rise, free * HELD.up);
        }
        const far = Math.max(1, at.distanceTo(want)), c = Math.cos(rise) * far; look.set(at.x + Math.cos(way + turn) * c, at.y + Math.sin(rise) * far, at.z + Math.sin(way + turn) * c);
      } else if (snap) look.copy(want); else { look.x += (it.vx || 0) * dt; look.z += (it.vz || 0) * dt; look.lerp(want, 1 - Math.exp(-dt * LENS.aim)); } // moves along with them first, so it does not lag at speed
      held = !lock; const upright = camera.aspect < 1, w = cam.zoom === 'fixed' ? fovOf(cam.mm, upright) : rig && me.fov ? 2 * Math.atan(Math.tan(me.fov * RAD / 2) / cam.size) / RAD : lensFor(at.distanceTo(want) * cam.size, upright); fov = snap ? w : fov + (w - fov) * (1 - Math.exp(-dt * LENS.zoom)); snap = false;
      camera.position.copy(at); camera.fov = fov; camera.lookAt(look); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); if (camera.userData.rush) camera.userData.rush.amount = 0; // no wind streaks across a film
    },
  };
}
