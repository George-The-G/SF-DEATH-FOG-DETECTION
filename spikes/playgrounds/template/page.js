/* {{name}}: the variants to compare. Load the app's own code from ../../../site/v3/ in make(), so that nothing has to be moved over once one is picked. What stage() takes: site/v3/play/stage.js. */
import { stage } from '../../../site/v3/play/stage.js';

const floor = (THREE, group) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x7d8480 })); m.rotation.x = -Math.PI / 2; group.add(m); };
const box = (color) => ({ THREE, group, values }) => {
  floor(THREE, group); const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color })); group.add(m);
  const set = (v) => { m.scale.setScalar(v.size); m.position.y = v.size / 2; }; set(values);
  return { set, frame(t) { m.rotation.y = t * values.turn; } };
};
const controls = [['size', 'Size', 'range', .5, 4, .1], ['turn', 'Turning', 'range', 0, 3, .1]], values = { size: 2, turn: .5 };

stage({
  title: '{{name}}', intro: 'Two made-up variants. Replace them with what you want to compare.',
  variants: [
    { id: 'now', name: 'As it is now', how: 'What the app does today.', controls, values, make: box(0x3c6ea8) },
    { id: 'new', name: 'New', how: 'What would change.', controls, values: { ...values, size: 3 }, make: box(0xc2643a) },
  ],
  views: [{ id: 'front', name: 'Front', p: [6, 4, 8], t: [0, 1, 0] }, { id: 'above', name: 'From above', p: [0, 14, 5], t: [0, 0, 0] }],
});
