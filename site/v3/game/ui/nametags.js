/* A name over each human player who is not in your crew (those: mates.js; online only; skaters run by the game get none). Lettering straight on the city, as the rest of the game is (docs/DESIGN_LANGUAGE.md).
   Plain elements placed over the picture, so they stay sharp; a name is only ever set as text, never as markup. */
import * as THREE from 'three';
import { drawY, ENTITY_SCALE, SKATER_SCALE } from '../render/scale.js';

const NEAR = 40, FADE = 110, FAR = 150; // metres from the camera: smaller beyond, fading beyond, gone beyond
/* how far above the ground the name stands, in scene metres */
export const HEAD = { skater: 2.12 * SKATER_SCALE, bus: 3.6 * ENTITY_SCALE, car: 2 * ENTITY_SCALE };

export function createNameTags({ doc = document, root = doc.body, camera, canvas }) {
  const el = doc.createElement('div'); el.className = 'df-names'; el.setAttribute('aria-hidden', 'true'); root.appendChild(el);
  const tags = new Map(), at = new THREE.Vector3(), eye = new THREE.Vector3(); let frame = 0, w = 1, h = 1;
  return {
    /// Call after the frame is drawn, then add() for every player, then end().
    begin() { frame++; w = canvas.clientWidth || innerWidth; h = canvas.clientHeight || innerHeight; camera.getWorldPosition(eye); },
    /// p: a player as net.peers() gives it, { id, name, x, y, z, air, kind }.
    add(p) {
      if (!p.name) return;
      at.set(p.x, drawY(p.y, p.air || 0) + (HEAD[p.kind] || HEAD.skater * (p.tall || 1)), p.z); const d = at.distanceTo(eye); if (d > FAR) return;
      if (at.applyMatrix4(camera.matrixWorldInverse).z > -0.1) return; at.applyMatrix4(camera.projectionMatrix); if ( Math.abs(at.x) > 1.1 || Math.abs(at.y) > 1.1) return;
      let t = tags.get(p.id);
      if (!t) { t = { node: doc.createElement('span'), name: '', seen: 0 }; t.node.className = 'df-name-tag'; t.node.dir = 'auto'; el.appendChild(t.node); tags.set(p.id, t); }
      if (t.name !== p.name) t.node.textContent = t.name = p.name;
      t.seen = frame; t.node.classList.toggle('far', d > NEAR); t.node.style.opacity = d > FADE ? ((FAR - d) / (FAR - FADE)).toFixed(2) : '';
      t.node.style.transform = `translate(${((at.x + 1) * w / 2).toFixed(1)}px, ${((1 - at.y) * h / 2).toFixed(1)}px) translate(-50%, -100%)`;
    },
    end() { for (const [id, t] of tags) if (t.seen !== frame) { t.node.remove(); tags.delete(id); } },
    destroy() { el.remove(); },
  };
}
