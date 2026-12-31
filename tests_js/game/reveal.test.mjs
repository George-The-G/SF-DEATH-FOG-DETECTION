// What a ride needs later is drawn once behind the loading screen (site/v3/gpu/reveal.js), and nothing of that stays.
import test from 'node:test'; import assert from 'node:assert/strict'; import { pathToFileURL } from 'node:url';
import { createReveal } from '../../site/v3/gpu/reveal.js';
const path = process.env.THREE_PATH, THREE = path ? await import(/^file:/.test(path) ? path : pathToFileURL(path)) : null;

test('one hidden thing of each kind is shown, and all is as before afterwards', { skip: !THREE }, () => {
  const scene = new THREE.Scene(), box = () => new THREE.BoxGeometry(), a = new THREE.MeshBasicMaterial(), b = new THREE.MeshBasicMaterial(), c = new THREE.MeshBasicMaterial(), far = new THREE.Group(), inner = new THREE.Group();
  const road = new THREE.Mesh(box(), a), fence = new THREE.Mesh(box(), b), again = new THREE.Mesh(box(), b), pole = new THREE.Mesh(box(), c), knob = new THREE.Mesh(box(), a), empty = new THREE.InstancedMesh(box(), b, 0);
  far.visible = inner.visible = pole.visible = empty.visible = false; far.add(inner, again); inner.add(fence); road.add(pole); pole.add(knob); scene.add(road, far, empty);
  const all = []; scene.traverse((o) => all.push(o)); const state = () => all.map((o) => [o.visible, o.frustumCulled, o.layers.mask]), before = state(), R = createReveal();
  const seen = () => { const L = [], go = (o) => { if (!o.visible) return; if (o.isMesh && o.layers.mask) L.push(o); o.children.forEach(go); }; go(scene); return L; };
  const back = R.show(scene), now = seen(); assert.ok(now.includes(road) && now.includes(pole)); assert.equal(now.filter((o) => o.material === b).length, 1, 'the fence or the other one like it'); assert.ok(!now.includes(knob), 'its kind is there with the road'); assert.ok(!now.includes(empty)); assert.equal(road.frustumCulled, false);
  back(); assert.deepEqual(state(), before);
  const second = R.show(scene); assert.deepEqual(state(), before, 'each kind only once'); second(); empty.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(16), 16); const third = R.show(scene); assert.ok(seen().includes(empty), 'it has numbers now'); third(); assert.deepEqual(state(), before);
});
