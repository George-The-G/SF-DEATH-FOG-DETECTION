/* High-voltage lines of a level (world/power.js): towers, tall poles, and wires with their real sag. Scenery only: nothing hits them.
   They are few and seen from far away, so all of them are drawn at once: one mesh and one set of lines. */
import { VIEW_EX } from './scale.js';
import { partsMesh } from './parts.js';
import { lines, strands } from '../world/power.js';

const WIRE = 0x23282c, lower = (a, b) => (b < a ? b : a);

export function createPowerView({ THREE, scene, world, file }) {
  const group = new THREE.Group(), sf = {}, all = lines(file, (x, z, y) => lower(world.surface(x, z, 0, 0, sf, y).y, world.foot ? world.foot(x, z) : NaN)), towers = partsMesh(THREE, all.objects, 'power-towers'); group.name = 'power'; scene.add(group); group.add(towers);
  const seg = []; for (const s of strands(file, all)) for (let i = 1; i < s.length; i++) for (const [x, y, z] of [s[i - 1], s[i]]) seg.push(x, y * VIEW_EX, z);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
  const mat = new THREE.LineBasicMaterial({ color: WIRE, transparent: true, opacity: 0.8 }), wires = new THREE.LineSegments(geo, mat); wires.name = 'power-wires'; group.add(wires);
  return { group, triangles: towers.geometry.index.count / 3, dispose() { scene.remove(group); for (const m of [towers, wires]) { m.geometry.dispose(); m.material.dispose(); } } };
}
