/** The camera of a clip (core/clip.js): in the filming skater's hand, or on the hood of the film car, aimed at the skater being filmed or as cam (CAM below) says.
      lens = createLens({ THREE, camera, entities, groundAt }); lens.update({ me, it, scene }, dt, cam, mount)   // after the filmer has been drawn, because the hand comes from the drawn body
    The hand moves with the body, so the picture does too; a light spring takes out the jolts, as an action camera does. The lens tightens with distance, so the skater keeps
    their size in the picture. A new scene, or a jump along the clip, is a cut: nothing is eased across it. */
import { drawY, ENTITY_SCALE } from './scale.js';
import { drawnPitch } from './models.js';

export const LENS = { half: 2.4, wide: 78, tall: 98, tight: 14, chest: 0.9, aim: 16, carry: 11, zoom: 3 }; // metres seen above and below the skater at any distance, the lens at its widest (on a screen on its side, and upright, where it sees little to the sides) and tightest (degrees), height looked at until the body has been drawn, and how quickly aim, hand and zoom follow (1/s)
/** How a clip is filmed, chosen by the player and kept with it (clip.cam). zoom auto: the lens keeps the skater `size` times as big as usual; fixed: a lens of mm millimetres. follow false: the camera keeps one angle to the filmer's
    way, the one that has the skater in the picture most (mountOf). free: degrees the skater may drift from the middle before the camera goes after them; within that it only comes back slowly */
/*  view: 'film' is the camera of whoever filmed, 'third' follows the skater in the picture as the game does, 'orbit' goes along beside them, wherever the player turned it to: turn = rad round from straight ahead of them, rise = rad up, dist = metres away.
    from: your own ride was filmed by nobody, so for it 'film' is a filmer who skates 'ahead' or 'behind' */
export const CAM = { zoom: 'auto', size: 1, mm: 24, follow: true, free: 0, view: 'film', from: 'ahead', turn: 0.7, rise: 0.16, dist: 5 }, DISTS = [1.8, 26], RISES = [-0.12, 1.4], SIZES = [0.4, 2.5], MMS = [10, 120], FREE = 45;
const HELD = { back: 0.3, turn: 6, up: 0.5 }; // how quickly it comes back to the middle and turns with the filmer (1/s), and how much of `free` counts up and down
const within = (v, [lo, hi], or) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), RAD = Math.PI / 180;
/** Choices with everything missing or odd made good. */
export const camOf = (c) => ({ zoom: c?.zoom === 'fixed' ? 'fixed' : 'auto', size: within(c?.size, SIZES, CAM.size), mm: within(c?.mm, MMS, CAM.mm), follow: c?.follow !== false, free: within(c?.free, [0, FREE], CAM.free), view: c?.view === 'third' || c?.view === 'orbit' ? c.view : 'film', from: c?.from === 'behind' ? 'behind' : 'ahead', turn: Number.isFinite(c?.turn) ? wrap(c.turn) : CAM.turn, rise: within(c?.rise, RISES, CAM.rise), dist: within(c?.dist, DISTS, CAM.dist) });
/** Millimetres, as printed on a lens (a 36 x 24 mm picture, turned with the screen), to degrees up and down, and back. */
export const fovOf = (mm, upright = false) => 2 * Math.atan((upright ? 18 : 12) / mm) / RAD;
export const mmOf = (fov, upright = false) => (upright ? 18 : 12) / Math.tan(fov * RAD / 2);
/* Cameras nobody holds. They go along the very line the skater takes, so they stay on the road and out of the houses: back = metres behind them (ahead when negative) and side of it, up = height over the road, fov = the lens before it is changed (without one, as in the hand), lift = how far over the skater's middle it looks */
const RIGS = { third: { back: 6.2, side: 0, up: 2.7, fov: 62, lift: 0.7 }, ahead: { back: -4.6, side: 0.7, up: 1.3, lift: 0 }, behind: { back: 3.6, side: 0.7, up: 1.3, lift: 0 } };
const ORBIT = { fov: 50, sway: 6 }; // the lens before it is changed (degrees); their way is taken over this much to either side (m), so that carving does not swing the picture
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
  if (cam.view === 'orbit') {
    along(film, row, -ORBIT.sway, e0); along(film, row, ORBIT.sway, e1); const c = film.where(row, p0), way = Math.atan2(e1.z - e0.z, e1.x - e0.x), flat = Math.cos(cam.rise) * cam.dist, a = way + cam.turn;
    out.kind = 'rig'; out.id = 'rig'; out.orbit = true; out.x = c.x + Math.cos(a) * flat; out.z = c.z + Math.sin(a) * flat; out.y = c.y; out.up = Math.sin(cam.rise) * cam.dist; out.h = out.yaw = way; out.air = out.pitch = out.lift = 0; out.fov = ORBIT.fov; return out;
  }
  const g = cam.view === 'third' ? RIGS.third : film.own ? RIGS[cam.from] : null; if (!g) return null;
  along(film, row, -g.back - SPREAD, e0); along(film, row, -g.back + SPREAD, e1); const h = Math.atan2(e1.z - e0.z, e1.x - e0.x), s = g.side;
  out.kind = 'rig'; out.id = 'rig'; out.orbit = false; out.x = (e0.x + e1.x) / 2 - Math.sin(h) * s; out.z = (e0.z + e1.z) / 2 + Math.cos(h) * s; out.y = (e0.y + e1.y) / 2; out.h = out.yaw = h; out.air = out.pitch = 0; out.up = g.up; out.fov = g.fov; out.lift = g.lift; return out;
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

/** The turn, rise and distance that keep the picture as it is when the player takes the camera in hand: the skater stays as big, whatever lens it had. way: the heading of rigOf for 'orbit'; it: the skater. */
export function orbitFrom(camera, it, way, cam) {
  const { x, y, z } = camera.position, dx = x - it.x, dy = y - middle(it), dz = z - it.z, d = Math.max(0.1, Math.hypot(dx, dy, dz)), want = cam.zoom === 'fixed' ? fovOf(cam.mm, camera.aspect < 1) : sized(ORBIT.fov, cam.size), half = (f) => Math.tan(f * RAD / 2);
  return { turn: wrap(Math.atan2(dz, dx) - way), rise: Math.asin(dy / d), dist: d * half(camera.fov) / half(want) };
}
/** Does o stand in the picture between the camera and the skater, or right at the camera? All need x and z. */
export function hides(o, eye, it, wide = 0.9) { const dx = it.x - eye.x, dz = it.z - eye.z, f = ((o.x - eye.x) * dx + (o.z - eye.z) * dz) / Math.max(0.01, dx * dx + dz * dz), k = Math.max(0, Math.min(1, f)); return f < 0.92 && Math.hypot(o.x - eye.x - dx * k, o.z - eye.z - dz * k) < wide; }
const sized = (fov, size) => 2 * Math.atan(Math.tan(fov * RAD / 2) / size) / RAD, middle = (it) => drawY(it.y, (it.air || 0) * 0.5) + LENS.chest * ENTITY_SCALE; // half of a jump, so that one sees how high it is
const WALL = { step: 0.7, off: 0.5, out: 1.2, rise: 5 }; // m between two looks for a house on the way from the skater to the camera; m it stays in front of one; how quickly it goes out again behind it, and up over rough ground (1/s)

export function createLens({ THREE, camera, entities, groundAt = null, roofAt = null /* drawn height of a house there */ }) {
  const arm = new THREE.Vector3(), at = new THREE.Vector3(), look = new THREE.Vector3(), want = new THREE.Vector3(), base = new THREE.Vector3(), spot = {}; let scene = -1, fov = 50, snap = true, lx = 0, lz = 0;
  let free = 1, over = 0 /* m it is held up over rough ground */; // how much of its distance the camera around the skater has, this side of the houses
  let held = false, way = 0, turn = 0, rise = 0; // while it is not simply locked on: the filmer's way, eased, and where the camera points from there
  return {
    /** The next picture starts afresh. */
    cut() { snap = true; },
    get mm() { return mmOf(camera.fov, camera.aspect < 1); },
    /** Where the hand has to hold the camera out to, when that is not simply at the skater: a spot as far off as they are. */
    toward(me, it, out) { if (!held || snap) return false; const d = Math.hypot(it.x - me.x, it.z - me.z); out.x = me.x + Math.cos(way + turn) * d; out.z = me.z + Math.sin(way + turn) * d; return true; },
    /* around the skater: nothing is eased, the picture goes with the finger. low: the part of the screen that is covered from below, they stand in the middle of the rest */
    around(me, it, now, dt, cam, low) {
      const y = middle(it), dx = me.x - it.x, dz = me.z - it.z, far = Math.hypot(dx, me.up, dz); let k = 1;
      if (roofAt) for (let d = WALL.step; d < far; d += WALL.step) { const f = d / far; if (roofAt(it.x + dx * f, it.z + dz * f) > y + me.up * f) { k = Math.max(0.2, (d - WALL.step - WALL.off) / far); break; } }
      if (snap || !dt || now !== scene || k < free) free = k; else free += (k - free) * (1 - Math.exp(-dt * WALL.out));
      at.set(it.x + dx * free, y + me.up * free, it.z + dz * free); if (groundAt) { const g = drawY(groundAt(at.x, at.z)), need = Math.max(0, g + 2 * CLEAR - at.y); over = snap || !dt || now !== scene ? need : over + (need - over) * (1 - Math.exp(-dt * WALL.rise)); at.y = Math.max(at.y + over, g + 0.4 * CLEAR); } // softly, or every bump beside the road would shake the picture
      const want = cam.zoom === 'fixed' ? fovOf(cam.mm, camera.aspect < 1) : sized(me.fov, cam.size); fov = snap || now !== scene ? want : fov + (want - fov) * (1 - Math.exp(-dt * LENS.zoom)); snap = held = false; scene = now; lx = me.x; lz = me.z;
      camera.position.copy(at); camera.fov = fov; camera.lookAt(look.set(it.x, y, it.z)); if (low) camera.rotateX(-Math.atan(low * Math.tan(fov * RAD / 2)));
    },
    update({ me, it, scene: now }, dt, cam = CAM, mount = null, low = 0) {
      if (me.orbit) { this.around(me, it, now, dt, cam, low); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); if (camera.userData.rush) camera.userData.rush.amount = 0; return; }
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
