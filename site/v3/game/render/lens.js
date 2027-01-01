/** The camera of a clip (core/clip.js): in the filming skater's hand, or on the hood of the film car, aimed at the skater being filmed or as cam (CAM below) says.
      lens = createLens({ THREE, camera, entities, groundAt }); lens.update({ me, it, scene }, dt, cam, mount)   // after the filmer has been drawn, because the hand comes from the drawn body
    The hand moves with the body, so the picture does too; a light spring takes out the jolts, as an action camera does. The lens tightens with distance, so the skater keeps
    their size in the picture. A new scene, or a jump along the clip, is a cut: nothing is eased across it. */
import { drawY, ENTITY_SCALE } from './scale.js';
import { drawnPitch } from './models.js';
import { KIND } from '../core/const.js';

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
function along(film, row, d, out, on = true /* false: it stops there */) {
  const way = d < 0 ? -1 : 1, scene = film.scene(row); let left = Math.abs(d), a = film.where(row, p0), b = p1, r = row;
  for (let k = 0; k < FAR; k++) {
    const to = r + way * STRIDE; if (to < 0 || to > film.n - 1 || film.scene(to) !== scene) break; film.where(to, b); const step = Math.hypot(b.x - a.x, b.z - a.z);
    if (step >= left) { const f = left / step; out.x = a.x + (b.x - a.x) * f; out.y = a.y + (b.y - a.y) * f; out.z = a.z + (b.z - a.z) * f; return out; }
    left -= step; r = to; [a, b] = [b, a];
  }
  if (!on) left = 0; out.x = a.x + Math.cos(a.h) * way * left; out.z = a.z + Math.sin(a.h) * way * left; out.y = a.y; return out;
}
const WAYS = new WeakMap(), EVEN = 5, LEAST = 1; // of each film the skater's way every STRIDE rows; it is evened out over this many of them to either side; m of line there have to be to tell a way from
/* Their way at a row, for the camera beside them. Where they turn back on their own line (a rewind in "every try", up a bank and down again) it stays as it was, or the picture would swing right round; a bend they ride it follows. The whole film is gone through once, so that a row has one way from wherever one comes to it */
function wayAt(film, row) {
  let w = WAYS.get(film);
  if (!w) {
    const n = Math.floor((film.n - 1) / STRIDE) + 1, raw = new Float64Array(n); w = { a: new Float32Array(n), s: new Int32Array(n) }; WAYS.set(film, w);
    for (let i = 0; i < n; i++) w.s[i] = film.scene(i * STRIDE);
    for (let i = 0, end; i < n; i = end) {
      end = i + 1; while (end < n && w.s[end] === w.s[i]) end++; let was = NaN, from = i;
      for (let k = i; k < end; k++) {
        along(film, k * STRIDE, -ORBIT.sway, e0, false); along(film, k * STRIDE, ORBIT.sway, e1, false); const dx = e1.x - e0.x, dz = e1.z - e0.z;
        if (Math.hypot(dx, dz) >= LEAST) { let t = Math.atan2(dz, dx); if (was === was) { t = was + wrap(t - was); if (Math.abs(t - was) > Math.PI / 2) t -= Math.sign(t - was) * Math.PI; } else for (; from < k; from++) raw[from] = t; was = t; }
        raw[k] = was;
      }
      if (was !== was) raw.fill(film.where(i * STRIDE, p0).h, i, end);
      for (let k = i; k < end; k++) { let sum = 0, all = 0; for (let j = Math.max(i, k - EVEN); j <= Math.min(end - 1, k + EVEN); j++) { const f = EVEN + 1 - Math.abs(j - k); sum += raw[j] * f; all += f; } w.a[k] = sum / all; }
    }
  }
  const s = film.scene(row), k = Math.min(w.a.length - 1, Math.floor(row / STRIDE)), m = Math.min(w.a.length - 1, k + 1); if (w.s[k] !== s) return w.s[m] === s ? w.a[m] : film.where(row, p0).h;
  return w.s[m] === s ? w.a[k] + (w.a[m] - w.a[k]) * (row / STRIDE - k) : w.a[k];
}
/** Who holds the camera at a row, for a cam (camOf) that nobody held: a body for lens.update and mountOf. null when somebody did. */
export function rigOf(film, row, cam, out) {
  if (cam.view === 'orbit') {
    const way = wayAt(film, row), c = film.where(row, p0), flat = Math.cos(cam.rise) * cam.dist, a = way + cam.turn;
    out.kind = 'rig'; out.id = 'rig'; out.orbit = true; out.film = film; out.row = row; out.cam = cam; out.x = c.x + Math.cos(a) * flat; out.z = c.z + Math.sin(a) * flat; out.y = c.y; out.up = Math.sin(cam.rise) * cam.dist; out.h = out.yaw = way; out.air = out.pitch = out.lift = 0; out.fov = ORBIT.fov; return out;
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
const SIZE = { [KIND.CAR]: [4.5, 1.85, 1.5], [KIND.WAYMO]: [4.7, 1.95, 2.1], [KIND.BUS]: [12.2, 2.6, 3.4], [KIND.VAN]: [5.3, 2, 2.3] }, ROUND = 0.5; // long, wide and high, life size (models.js); m that the view keeps clear of them
/** The same for a car or a bus v, which one may look over: by is who holds the camera (rigOf). */
export function blocks(v, by, it) {
  const [l, w, h] = SIZE[v.kind === 'bus' ? KIND.BUS : v.kind] || SIZE[KIND.CAR], yaw = v.yaw ?? v.h, c = Math.cos(yaw), s = Math.sin(yaw), x = by.x - v.x, z = by.z - v.z, dx = it.x - by.x, dz = it.z - by.z; let t0 = 0, t1 = 0.92;
  for (const [p, d, half] of [[x * c + z * s, dx * c + dz * s, l / 2], [z * c - x * s, dz * c - dx * s, w / 2]]) { // where the line from the camera to them goes in, and out again
    const r = half * ENTITY_SCALE + ROUND; if (Math.abs(d) < 1e-6) { if (Math.abs(p) > r) return false; continue; } const a = (-r - p) / d, b = (r - p) / d; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); if (t0 > t1) return false;
  }
  const to = middle(it), from = by.orbit ? to + by.up : drawY(by.y) + by.up, top = drawY(v.y, v.air || 0) + h * ENTITY_SCALE + ROUND; return Math.min(from + (to - from) * t0, from + (to - from) * t1) < top;
}
const sized = (fov, size) => 2 * Math.atan(Math.tan(fov * RAD / 2) / size) / RAD, middle = (it) => drawY(it.y, (it.air || 0) * 0.5) + LENS.chest * ENTITY_SCALE; // half of a jump, so that one sees how high it is
const WALL = { step: 0.7, off: 0.5, near: 0.2, every: 6, ease: 75, out: 3, rise: 5 }; // m between two looks for a house on the way from the skater to the camera; m it stays in front of one; the least part of its distance it keeps; rows between two places along the film that are looked at, and rows it would take over its whole distance, before a house and after it; how quickly it comes out when the player turned it past one, and up over rough ground (1/s)

export function createLens({ THREE, camera, entities, groundAt = null, roofAt = null /* drawn height of a house there */ }) {
  const arm = new THREE.Vector3(), at = new THREE.Vector3(), look = new THREE.Vector3(), want = new THREE.Vector3(), base = new THREE.Vector3(), spot = {}; let scene = -1, fov = 50, snap = true, lx = 0, lz = 0;
  let free = 1, over = 0 /* m it is held up over rough ground */; // how much of its distance the camera around the skater has, this side of the houses
  const walls = new Map(); let wallsOf = null, wallsIn = null; const still = { x: 0, z: 0, up: 0 }, w0 = {}, w1 = {};
  /* how much of its way out from the skater the camera has before a house */
  const room = (it, x, z, up) => { const y = middle(it), dx = x - it.x, dz = z - it.z, far = Math.hypot(dx, up, dz), n = Math.ceil(far / WALL.step); for (let i = 1; i <= n; i++) { const f = i / n; if (roofAt(it.x + dx * f, it.z + dz * f) > y + up * f) return Math.max(WALL.near, ((i - 1) * far / n - WALL.off) / far); } return 1; };
  /* the same with what comes and what was: the film knows, so the camera is in before the house is there. It depends on the row alone, not on how one came to it */
  function roomAt(me, it) {
    const now = room(it, me.x, me.z, me.up); if (!me.film) return now; if (wallsOf !== me.cam || wallsIn !== me.film) { walls.clear(); wallsOf = me.cam; wallsIn = me.film; }
    const { film, row, cam } = me, scene = film.scene(row), reach = WALL.ease * (1 - WALL.near) + WALL.every; let k = now;
    for (let i = Math.ceil(Math.max(0, row - reach) / WALL.every); i * WALL.every <= Math.min(film.n - 1, row + reach); i++) {
      const r = i * WALL.every; if (film.scene(r) !== scene) continue; let v = walls.get(i); if (v === undefined) { rigOf(film, r, cam, w0); walls.set(i, v = room(film.where(r, w1), w0.x, w0.z, w0.up)); } k = Math.min(k, v + Math.max(0, Math.abs(r - row) - WALL.every) / WALL.ease);
    }
    return k;
  }
  let held = false, way = 0, turn = 0, rise = 0; // while it is not simply locked on: the filmer's way, eased, and where the camera points from there
  return {
    /** The next picture starts afresh. */
    cut() { snap = true; },
    get mm() { return mmOf(camera.fov, camera.aspect < 1); },
    /** Where the hand has to hold the camera out to, when that is not simply at the skater: a spot as far off as they are. */
    toward(me, it, out) { if (!held || snap) return false; const d = Math.hypot(it.x - me.x, it.z - me.z); out.x = me.x + Math.cos(way + turn) * d; out.z = me.z + Math.sin(way + turn) * d; return true; },
    /* around the skater: nothing is eased, the picture goes with the finger. low: the part of the screen that is covered from below, they stand in the middle of the rest */
    around(me, it, now, dt, cam, low) {
      const y = middle(it), dx = me.x - it.x, dz = me.z - it.z, same = !dt && !snap && now === scene && still.x === me.x && still.z === me.z && still.up === me.up; // it stands still: then so does the camera
      if (!same) { const k = roofAt ? roomAt(me, it) : 1; if (snap || !dt || now !== scene || k < free) free = k; else free = Math.min(k, free + dt * WALL.out); still.x = me.x; still.z = me.z; still.up = me.up; }
      at.set(it.x + dx * free, y + me.up * free, it.z + dz * free); if (groundAt) { const g = drawY(groundAt(at.x, at.z)), need = Math.max(0, g + 2 * CLEAR - at.y); if (!same) over = snap || !dt || now !== scene ? need : over + (need - over) * (1 - Math.exp(-dt * WALL.rise)); at.y = Math.max(at.y + over, g + 0.4 * CLEAR); } // softly, or every bump beside the road would shake the picture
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
