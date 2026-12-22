/* Marks the places where something can be joined: a ring on the ground, a column of light to find it by, and a name when you are near.
   list = [{ x, y, z, reach, color, text }], y in true metres. Drawn only while update() is given show = true. */
import { drawY } from './scale.js';

const FAR = 700, NEAR = 150, RING = 5, TALL = 60, AT = 14; // column and name draw distance (m), ring radius, column height, and the column is gone once you are this near

export function createPlaceView({ THREE, scene }) {
  const ringGeo = new THREE.RingGeometry(RING - 0.5, RING, 40).rotateX(-Math.PI / 2), beamGeo = new THREE.CylinderGeometry(0.5, 0.5, TALL, 8, 1, true).translate(0, TALL / 2, 0);
  const fade = beamGeo.attributes.position, shade = new Float32Array(fade.count * 3); for (let i = 0; i < fade.count; i++) shade.fill(fade.getY(i) > 1 ? 0 : 1, i * 3, i * 3 + 3); // bright at the foot, gone at the top
  beamGeo.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  const look = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false };
  const ringMat = new THREE.MeshBasicMaterial({ ...look, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), beamMat = new THREE.MeshBasicMaterial({ ...look, opacity: 0.4, side: THREE.DoubleSide, vertexColors: true });
  const group = new THREE.Group(), o = new THREE.Object3D(), c = new THREE.Color(); let rings = null, beams = null, labels = [], places = [];
  group.visible = false; group.name = 'places'; scene.add(group);

  function label(text, color) {
    const cv = document.createElement('canvas'), g = cv.getContext('2d'), font = '800 44px system-ui, sans-serif'; g.font = font;
    cv.width = Math.min(1024, Math.ceil(g.measureText(text).width) + 56); cv.height = 76;
    g.font = font; g.fillStyle = 'rgba(5,10,22,.82)'; g.beginPath(); g.roundRect(0, 0, cv.width, cv.height, 34); g.fill();
    g.fillStyle = `#${c.setHex(color).getHexString()}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, cv.width / 2, cv.height / 2 + 2, cv.width - 40);
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, fog: false })); s.userData.w = cv.width / cv.height; return s;
  }
  function clear() { for (const m of [rings, beams]) if (m) { group.remove(m); m.dispose(); } for (const s of labels) { group.remove(s); s.material.map.dispose(); s.material.dispose(); } rings = beams = null; labels = []; }
  return {
    set(list) {
      clear(); places = list; if (!list.length) return;
      rings = new THREE.InstancedMesh(ringGeo, ringMat, list.length); beams = new THREE.InstancedMesh(beamGeo, beamMat, list.length);
      for (const m of [rings, beams]) { m.frustumCulled = false; group.add(m); for (let i = 0; i < list.length; i++) m.setColorAt(i, c.setHex(list[i].color)); }
      labels = list.map((p) => { const s = label(p.text, p.color); s.position.set(p.x, drawY(p.y, 4.4), p.z); group.add(s); return s; });
    },
    /// focus is in drawn space, t in seconds.
    update(show, focus, t) {
      group.visible = show && places.length > 0; if (!group.visible) return;
      places.forEach((p, i) => {
        const d = Math.hypot(p.x - focus.x, p.z - focus.z), pulse = 1 + 0.06 * Math.sin(t * 3 + i);
        o.position.set(p.x, drawY(p.y, 0.12), p.z); o.scale.setScalar(d < NEAR ? pulse : 0.0001); o.updateMatrix(); rings.setMatrixAt(i, o.matrix);
        o.scale.set(1, 1, 1).multiplyScalar(d < FAR && d > AT ? 1 : 0.0001); const w = Math.max(1, d / 60); if (d < FAR && d > AT) o.scale.set(w, 1, w); o.updateMatrix(); beams.setMatrixAt(i, o.matrix); // wider with distance, so it stays a line on a phone
        const h = Math.max(0.7, d * 0.035); labels[i].visible = d < NEAR; labels[i].scale.set(h * labels[i].userData.w, h, 1);
      });
      rings.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
    },
    dispose() { clear(); scene.remove(group); for (const m of [ringGeo, beamGeo, ringMat, beamMat]) m.dispose(); },
  };
}
