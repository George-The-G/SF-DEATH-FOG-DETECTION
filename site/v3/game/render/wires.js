/* Utility poles and overhead wires near the camera, from city/poles.js: wood and steel poles, their crossarms, and wires that hang. Four draws. Scenery only. */
import { VIEW_EX } from './scale.js';

const MAX_POLES = 400, MAX_ARMS = 450, MAX_CANS = 120, MAX_SEGS = 5000;
const WOOD = 0x4a3a2c, STEEL = 0x4d555c;

export function createWires({ THREE, parent, material }) {
  const lit = (color) => new THREE.MeshLambertMaterial({ color, emissive: 0x05070c }), shaft = new THREE.CylinderGeometry(0.1, 0.16, 1, 7, 1); shaft.translate(0, 0.5, 0);
  const arm = new THREE.BoxGeometry(0.1, 0.12, 1), can = new THREE.CylinderGeometry(0.27, 0.27, 0.95, 8);
  const M = { poles: new THREE.InstancedMesh(shaft, lit(0xffffff), MAX_POLES), arms: new THREE.InstancedMesh(arm, lit(WOOD), MAX_ARMS), cans: new THREE.InstancedMesh(can, lit(0x7b8288), MAX_CANS) };
  const pos = new THREE.BufferAttribute(new Float32Array(MAX_SEGS * 6), 3), geo = new THREE.BufferGeometry().setAttribute('position', pos), wires = new THREE.LineSegments(geo, material);
  M.poles.name = 'dress-poles'; M.arms.name = 'dress-arms'; M.cans.name = 'dress-cans'; // the city playground finds them by name (play/pair.js)
  wires.name = 'dress-wires-network'; const colour = new THREE.Color(), o = new THREE.Object3D(), all = [...Object.values(M), wires]; geo.setDrawRange(0, 0); M.poles.setColorAt(0, colour.setHex(WOOD));
  for (const m of all) { m.frustumCulled = false; if (m.count) m.count = 0; parent.add(m); }
  const put = (m, i, x, y, z, turn, sx, sy, sz) => { o.position.set(x, y, z); o.rotation.set(0, turn, 0); o.scale.set(sx, sy, sz); o.updateMatrix(); m.setMatrixAt(i, o.matrix); };
  return {
    /// Draw what is within reach of the focus. net = world.overhead.
    update(net, focus, reach) {
      const { poles, wires: W } = net.near(focus.x, focus.z, reach), far = (x, z) => (x - focus.x) ** 2 + (z - focus.z) ** 2; let p = 0, a = 0, c = 0, s = 0;
      poles.sort((u, v) => far(u[0], u[2]) - far(v[0], v[2])); // nearest first: if a buffer fills, the far end goes without
      for (const [x, foot, z, top, steel, turn, arms] of poles) {
        if (p >= MAX_POLES) break; const y = foot * VIEW_EX - 0.2, h = top * VIEW_EX - y;
        put(M.poles, p, x, y, z, 0, steel ? 0.8 : 1, h, steel ? 0.8 : 1); M.poles.setColorAt(p++, colour.setHex(steel ? STEEL : WOOD));
        for (const [at, half] of arms) if (a < MAX_ARMS) put(M.arms, a++, x, at * VIEW_EX, z, turn + Math.PI, 1, 1, half * 2);
        if (arms.length > 1 && Math.abs(Math.round(x * 7 + z * 3)) % 3 === 0 && c < MAX_CANS) put(M.cans, c++, x + Math.cos(turn) * 0.38, (arms[0][0] * VIEW_EX) - 1.1, z - Math.sin(turn) * 0.38, 0, 1, 1, 1); // a transformer on every third pole or so that carries two arms
      }
      W.sort((u, v) => far((u[0] + u[3]) / 2, (u[2] + u[5]) / 2) - far((v[0] + v[3]) / 2, (v[2] + v[5]) / 2));
      for (const [x, y, z, u, v, w, sag] of W) {
        const d = far((x + u) / 2, (z + w) / 2), n = sag < 0.05 ? 1 : d < 4900 ? 8 : d < 22500 ? 4 : 2; if (s + n > MAX_SEGS) break; let q = s * 6; const A = pos.array;
        for (let i = 0; i < n; i++) for (const t of [i / n, (i + 1) / n]) { A[q++] = x + (u - x) * t; A[q++] = (y + (v - y) * t - 4 * sag * t * (1 - t)) * VIEW_EX; A[q++] = z + (w - z) * t; }
        s += n;
      }
      M.poles.count = p; M.arms.count = a; M.cans.count = c; geo.setDrawRange(0, s * 2); pos.needsUpdate = M.poles.instanceColor.needsUpdate = true; for (const m of Object.values(M)) m.instanceMatrix.needsUpdate = true;
    },
    show(on) { for (const m of all) m.visible = on; },
    get counts() { return { poles: M.poles.count, arms: M.arms.count, segments: geo.drawRange.count / 2 }; }, objects: all, line: wires,
    dispose() { for (const m of all) parent.remove(m); for (const m of Object.values(M)) { m.dispose(); m.geometry.dispose(); m.material.dispose(); } geo.dispose(); },
  };
}
