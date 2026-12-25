/** The camera of a clip (core/clip.js): in the filming skater's hand, or on the hood of the film car, and always aimed at the skater being filmed.
      lens = createLens({ THREE, camera, entities, groundAt }); lens.update({ me, it, scene }, dt)   // after the filmer has been drawn, because the hand comes from the drawn body
    The hand moves with the body, so the picture does too; a light spring takes out the jolts, as an action camera does. The lens tightens with distance, so the skater keeps
    their size in the picture. A new scene, or a jump along the clip, is a cut: nothing is eased across it. */
import { drawY, ENTITY_SCALE } from './scale.js';
import { drawnPitch } from './models.js';

export const LENS = { half: 2.4, wide: 78, tall: 98, tight: 14, chest: 0.9, aim: 16, carry: 11, zoom: 3 }; // metres seen above and below the skater at any distance, the lens at its widest (on a screen on its side, and upright, where it sees little to the sides) and tightest (degrees), height looked at until the body has been drawn, and how quickly aim, hand and zoom follow (1/s)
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
  return {
    /** The next picture starts afresh. */
    cut() { snap = true; },
    update({ me, it, scene: now }, dt) {
      const board = !me.kind || me.kind === 'skater', from = board ? entities.lensOf(me.id) : hoodOf(me, spot);
      if (now !== scene || Math.hypot(me.x - lx, me.z - lz) > 12) snap = true; scene = now; lx = me.x; lz = me.z; base.set(me.x, drawY(me.y, me.air || 0), me.z);
      if (from) want.set(from.x, from.y, from.z).sub(base); else want.set(0, 1.4 * ENTITY_SCALE, 0);
      arm.lerp(want, snap ? 1 : 1 - Math.exp(-dt * LENS.carry)); at.copy(base).add(board ? arm : want); // bolted to the hood it does not give
      if (groundAt) at.y = Math.max(at.y, drawY(groundAt(at.x, at.z)) + CLEAR);
      const mid = entities.middleOf ? entities.middleOf(it.id) : NaN; want.set(it.x, mid === mid ? mid : drawY(it.y, it.air || 0) + LENS.chest * ENTITY_SCALE, it.z);
      if (snap) look.copy(want); else { look.x += (it.vx || 0) * dt; look.z += (it.vz || 0) * dt; look.lerp(want, 1 - Math.exp(-dt * LENS.aim)); } // moves along with them first, so it does not lag at speed
      const w = lensFor(at.distanceTo(want), camera.aspect < 1); fov = snap ? w : fov + (w - fov) * (1 - Math.exp(-dt * LENS.zoom)); snap = false;
      camera.position.copy(at); camera.fov = fov; camera.lookAt(look); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); if (camera.userData.rush) camera.userData.rush.amount = 0; // no wind streaks across a film
    },
  };
}
