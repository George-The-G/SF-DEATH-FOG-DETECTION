/** Traffic drawing with a made-up traffic object. Needs three.js from THREE_PATH or node_modules, else skipped. */
import test from 'node:test';
import assert from 'node:assert/strict';

let THREE = null;
for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) {
  try { THREE = await import(p); break; } catch { /* not installed */ }
}
const skip = THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)';
const { createTrafficView, LEVELS } = await import('../../site/v3/game/render/traffic.js');

/* cars in a line going east, `gap` metres apart, listed far end first so order cannot stand in for distance */
const fake = (n, gap) => ({
  n,
  view(i, alpha, o) { o.x = (n - i) * gap; o.y = 0; o.z = 0; o.h = 0; o.speed = 8; o.braking = false; o.kind = i % 4; o.held = false; return o; },
});
const collect = () => { const got = []; return { got, vehicle: (p) => got.push({ ...p }) }; };

test('near cars are models, far cars are lights, the rest are left out', { skip }, () => {
  const scene = new THREE.Scene(), ents = collect();
  const view = createTrafficView({ THREE, scene, traffic: fake(100, 20), entities: ents, quality: 'low' });
  view.update({ x: 0, z: 0 }, 0.5);
  const { near, far } = LEVELS.low;
  assert.equal(ents.got.length, Math.floor(near / 20));
  assert.equal(view.stats().points, Math.floor(far / 20) - Math.floor(near / 20));
  view.dispose(); assert.equal(scene.children.length, 0);
});

test('when there are too many, the nearest get the models and each car is drawn once', { skip }, () => {
  const ents = collect();
  const view = createTrafficView({ THREE, scene: new THREE.Scene(), traffic: fake(300, 0.5), entities: ents, quality: 'low' });
  for (let frame = 0; frame < 3; frame++) {
    ents.got.length = 0; view.update({ x: 0, z: 0 }, 0);
    assert.equal(ents.got.length, LEVELS.low.models);
    assert.ok(ents.got.every((c) => c.x <= LEVELS.low.models * 0.5));
    assert.equal(new Set(ents.got.map((c) => c.id)).size, LEVELS.low.models);
    assert.equal(view.stats().points, 300 - LEVELS.low.models);
  }
});

test('lights are white coming and red going, and caps hold at 1800 cars', { skip }, () => {
  const scene = new THREE.Scene(), view = createTrafficView({ THREE, scene, traffic: fake(1800, 1), entities: collect(), quality: 'low' });
  const colour = () => scene.children[0].geometry.attributes.color.array.slice(0, 3);
  view.update({ x: 5000, z: 0 }, 0); assert.equal(view.stats().points, 0); // all out of range
  view.update({ x: 2000, z: 0 }, 0); assert.ok(colour()[1] > 0.8, 'eastbound car west of the player is coming');
  view.update({ x: -200, z: 0 }, 0); assert.ok(colour()[1] < 0.3, 'eastbound car east of the player is leaving');
  view.update({ x: 900, z: 0 }, 0); assert.ok(view.stats().points <= LEVELS.low.points);
});

test('lights fade to black in fog, and near cars keep their light when lights run out', { skip }, () => {
  const scene = new THREE.Scene();
  // 600 far cars listed first, then 100 near ones: more than the low level can draw
  const traffic = { n: 700, view(i, a, o) { o.x = i < 600 ? 300 + (i % 50) : 1 + (i - 600) * 0.5; o.y = 0; o.z = 0; o.h = 0; o.kind = 0; return o; } };
  const view = createTrafficView({ THREE, scene, traffic, entities: collect(), quality: 'low' });
  view.update({ x: 0, z: 0 }, 0);
  const at = scene.children[0].geometry.attributes.position.array;
  let near = 0; for (let j = 0; j < view.stats().points; j++) if (at[j * 3] < 100) near++;
  assert.equal(near, 100 - LEVELS.low.models);
  assert.equal(view.stats().points, LEVELS.low.points);
  const sh = { fragmentShader: THREE.ShaderLib.points.fragmentShader };
  scene.children[0].material.onBeforeCompile(sh);
  assert.ok(sh.fragmentShader.includes('gl_FragColor.rgb *= exp(') && !sh.fragmentShader.includes('#include <fog_fragment>'));
});

test('a car parked indoors is not drawn, near or far', { skip }, () => {
  const ents = collect(), xs = [10, 20, 400, 500];
  const traffic = { n: 4, view(i, a, o) { o.x = xs[i]; o.y = 0; o.z = 0; o.h = 0; o.kind = 0; o.parked = i % 2 === 1; return o; } };
  const view = createTrafficView({ THREE, scene: new THREE.Scene(), traffic, entities: ents, quality: 'low' });
  view.update({ x: 0, z: 0 }, 0);
  assert.deepEqual(ents.got.map((c) => c.id), [0]);
  assert.equal(view.stats().points, 1);
});
