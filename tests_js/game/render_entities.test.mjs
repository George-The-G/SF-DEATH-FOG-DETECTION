/** People, vehicles and camera in Node, against three.js from THREE_PATH or node_modules. Tests that need it are skipped without it. */
import test from 'node:test';
import assert from 'node:assert/strict';

let THREE = null;
for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) {
  try { THREE = await import(p); break; } catch { /* not installed */ }
}
const skip = THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)';

const { createEntities, poseName, shownSlide, FLIPS } = await import('../../site/v3/game/render/entities.js');
const { createChaseCamera } = await import('../../site/v3/game/render/camera.js');
const { STATE, KIND } = await import('../../site/v3/game/core/const.js');
const { drawY } = await import('../../site/v3/game/render/scale.js');

const body = (o = {}) => ({ x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0, lean: 0, pitch: 0, state: STATE.RIDE, trick: 0, ...o });
const finite = (group) => group.children.filter((m) => m.isInstancedMesh).every((m) => m.instanceMatrix.array.slice(0, m.count * 16).every(Number.isFinite));

test('pose names follow the state', () => {
  assert.equal(poseName(body({ state: STATE.AIR }), 0), 'air');
  assert.equal(poseName(body({ state: STATE.BAIL }), 0), 'bail');
  assert.equal(poseName(body({ speed: 3 }), 2.9), 'push');
  assert.equal(poseName(body({ speed: 3 }), 3), 'ride');
  assert.equal(poseName(body({ speed: 15 }), 15), 'tuck');
  assert.equal(poseName(body({ state: STATE.STOPPED, gesture: 'palm' }), 0), 'block');
});

test('draw calls do not grow with the crowd, and capacity is respected', { skip }, () => {
  const scene = new THREE.Scene();
  const ents = createEntities({ THREE, scene, groundAt: () => 0, maxSkaters: 40, maxFar: 30, maxVehicles: 50 });
  const draw = (skaters, cars) => {
    ents.begin();
    for (let i = 0; i < skaters; i++) ents.skater(body({ id: i, x: i, state: i % 7, speed: i, gesture: i % 2 ? 'finger' : 'palm' }));
    for (let i = 0; i < cars; i++) ents.vehicle({ id: i, x: i * 8, y: 1, z: 4, h: 1, speed: 5, braking: i % 2, kind: i % 4, held: false });
    ents.end(1 / 60);
    return ents.stats();
  };
  const one = draw(48, 4), many = draw(70, 200);
  assert.equal(many.drawCalls, one.drawCalls);
  assert.ok(many.drawCalls <= 35, `draw calls ${many.drawCalls}`);
  assert.ok(finite(ents.group));
  for (const m of ents.group.children) if (m.isInstancedMesh) assert.ok(m.count <= m.instanceMatrix.count);
  draw(200, 0); assert.equal(ents.stats().skaters, 70); assert.equal(ents.stats().far, 30, 'past the limit they are drawn simply');
  draw(0, 0); assert.equal(ents.stats().drawCalls, 0);
  ents.dispose(); assert.equal(scene.children.length, 0);
});

test('a car drawn on a slope sits at its ground height and tips with the hill', { skip }, () => {
  const scene = new THREE.Scene(), ents = createEntities({ THREE, scene, groundAt: (x) => x * 0.2 });
  ents.begin(); ents.vehicle({ id: 0, x: 10, y: 2, z: 0, h: 0, kind: KIND.CAR, speed: 0 }); ents.end();
  const paint = ents.group.children.find((m) => m.count && m.geometry.attributes.color);
  const mx = new THREE.Matrix4(), p = new THREE.Vector3(), fwd = new THREE.Vector3(1, 0, 0);
  paint.getMatrixAt(0, mx); p.setFromMatrixPosition(mx); fwd.transformDirection(mx);
  assert.ok(Math.abs(p.y - drawY(2)) < 1e-5);
  assert.ok(Math.abs(fwd.y / Math.hypot(fwd.x, fwd.z) - 0.2 * 1.5) < 1e-3, 'nose follows the drawn slope');
});

test('on a sidewalk the board stands on the pavement, a kerb above the street, and comes off it again', { skip }, () => {
  const groundAt = (x) => { groundAt.o.kerb = x > 5 ? 0.11 : 0; return 2; }; groundAt.o = {};
  const ents = createEntities({ THREE, scene: new THREE.Scene(), groundAt }), mx = new THREE.Matrix4(), low = () => { let y = 1e9; for (const m of ents.group.children) if (m.isInstancedMesh && m.count && !m.material.transparent) for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, mx); y = Math.min(y, mx.elements[13]); } return y; };
  const at = (x, y = 2) => { for (let k = 0; k < 40; k++) { ents.begin(); ents.skater(body({ id: 1, x, y, state: STATE.STOPPED })); ents.end(1 / 60); } return low(); };
  const street = at(4.5), walk = at(5.5); assert.ok(Math.abs(walk - street - drawY(0.11)) < 0.005, `${walk - street}`); assert.ok(Math.abs(at(4.5) - street) < 0.005);
  assert.ok(Math.abs(at(5.5, 8) - street - drawY(6)) < 0.005, 'not on a bridge over it');
});

test('where sidewalks are ground, who rides up one and who is held at the height of the street both stand on it', { skip }, () => {
  const groundAt = (x) => { const up = x > 5 ? 0.11 : 0; groundAt.o.lift = up; return 2 + up; }; groundAt.o = { kerb: 0 };
  const ents = createEntities({ THREE, scene: new THREE.Scene(), groundAt }), mx = new THREE.Matrix4(), low = () => { let y = 1e9; for (const m of ents.group.children) if (m.isInstancedMesh && m.count && !m.material.transparent) for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, mx); y = Math.min(y, mx.elements[13]); } return y; };
  const at = (x, y) => { for (let k = 0; k < 40; k++) { ents.begin(); ents.skater(body({ id: 1, x, y, state: STATE.STOPPED })); ents.end(1 / 60); } return low(); };
  const street = at(4.5, 2), rides = at(5.5, 2.11), held = at(5.6, 2); for (const y of [rides, held]) assert.ok(Math.abs(y - street - drawY(0.11)) < 0.005, `${y - street}`);
});

test('someone who falls beside a kerb lies flat', { skip }, () => {
  const groundAt = (x, z) => { groundAt.o.kerb = z > 0.2 ? 0.11 : 0; return 0; }; groundAt.o = {}; const ents = createEntities({ THREE, scene: new THREE.Scene(), groundAt }), mx = new THREE.Matrix4(); let top = -9, low = 9;
  for (let k = 0; k <= 50; k++) { ents.begin(); ents.skater(body({ id: 1, x: k * 0.05 * (1 - k / 60), vx: 3, speed: 3, state: k > 5 ? STATE.BAIL : STATE.RIDE })); ents.end(1 / 60); }
  for (const m of ents.group.children) if (m.isInstancedMesh && !m.material.transparent) for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, mx); top = Math.max(top, mx.elements[13]); low = Math.min(low, mx.elements[13]); }
  assert.ok(top < 0.25 && low > 0, `${low.toFixed(2)} to ${top.toFixed(2)}`);
});

test('camera sits behind the direction of travel, above ground, and out of buildings', { skip }, () => {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1000);
  const open = createChaseCamera({ THREE, camera, groundAt: () => 0 });
  const s = body({ h: Math.PI / 2, vz: 8, speed: 8 });
  open.update(s, 1 / 60);
  assert.ok(camera.position.z < -5 && Math.abs(camera.position.x) < 0.01 && camera.position.y > 2);
  for (let i = 0; i < 600; i++) { s.z += s.vz / 60; open.update(s, 1 / 60); }
  assert.ok(s.z - camera.position.z > 5 && s.z - camera.position.z < 9, `lag ${s.z - camera.position.z}`);
  // a wall of buildings 3 m behind the rider
  const boxed = createChaseCamera({ THREE, camera, groundAt: () => 0, roofAt: (x, z) => (z < -3 ? 20 : -Infinity) });
  boxed.update(body({ h: Math.PI / 2 }), 1 / 60);
  assert.ok(camera.position.z >= -3.01, `z ${camera.position.z}`);
});

test('camera does not sink into a crest behind the rider, and every mode stays finite', { skip }, () => {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1000);
  const hill = (x) => (x < 0 ? -x * 0.3 : 0);
  const cam = createChaseCamera({ THREE, camera, groundAt: hill });
  const s = body({ vx: 10, speed: 10 });
  for (const mode of ['chase', 'pack', 'film', 'orbit']) {
    cam.setMode(mode); cam.reset(s);
    for (let i = 0; i < 120; i++) cam.update(s, 1 / 60, { others: mode === 'pack' || mode === 'film' ? [body({ x: -12, y: 4 })] : null });
    assert.ok(camera.position.toArray().every(Number.isFinite) && Number.isFinite(camera.fov), mode);
    assert.ok(camera.position.y > drawY(hill(camera.position.x)), mode);
  }
});

test('sim pose fields are used: push stroke, flip progress, numeric gesture', () => {
  assert.equal(poseName(body({ speed: 3, kick: 0.4 }), 2), 'push');
  assert.equal(poseName(body({ speed: 3, kick: 0 }), 2), 'ride');
  assert.equal(poseName(body({ speed: 15, kick: 0, tuck: 0 }), 15), 'ride');
  assert.equal(poseName(body({ state: STATE.STOPPED, gesture: 2 }), 0), 'block');
  assert.equal(FLIPS.length, 6);
});

test('half way through a kickflip the board is upside down', { skip }, () => {
  const scene = new THREE.Scene(), ents = createEntities({ THREE, scene });
  ents.begin(); ents.skater(body({ id: 1, state: STATE.AIR, air: 1, trick: 1, flip: 0.5, kick: 0 })); ents.end();
  const deck = ents.group.children.find((m) => m.count), mx = new THREE.Matrix4(), top = new THREE.Vector3(0, 1, 0);
  deck.getMatrixAt(0, mx); top.transformDirection(mx); assert.ok(top.y < -0.9, `deck faces ${top.y}`);
});

test('with morePoses the same skater is drawn from the key frames, in as many draw calls and triangles', { skip }, () => {
  const shot = (morePoses) => { const scene = new THREE.Scene(), ents = createEntities({ THREE, scene, morePoses }); for (let i = 0; i < 40; i++) { ents.begin(); ents.skater(body({ id: 1, state: STATE.AIR, air: 1, trick: 1, flip: 0.25, popped: true, vAir: 0 })); ents.end(); } assert.ok(finite(ents.group)); return { calls: ents.stats().drawCalls, n: ents.group.children.map((m) => m.count || 0), at: ents.group.children.filter((m) => m.isInstancedMesh && m.count).flatMap((m) => [...m.instanceMatrix.array.slice(0, m.count * 16)]) }; };
  const few = shot(false), all = shot(true); assert.equal(all.calls, few.calls); assert.deepEqual(all.n, few.n); assert.ok(all.at.some((v, i) => Math.abs(v - few.at[i]) > 0.05), 'a kickflip of its own');
});

test('the wheels stay on the road however far the rider leans', { skip }, () => {
  const scene = new THREE.Scene(), ents = createEntities({ THREE, scene }), mx = new THREE.Matrix4(), top = new THREE.Vector3();
  for (const o of [{ lean: 0.9 }, { lean: -0.9 }, { lean: 0.9, slide: 0.8, yaw: 0.8, state: STATE.SLIDE }]) {
    for (let i = 0; i < 60; i++) { ents.begin(); ents.skater(body({ id: 1, speed: 10, kick: 0, ...o })); ents.end(1 / 60); }
    ents.group.children.find((m) => m.count).getMatrixAt(0, mx); top.set(0, 1, 0).transformDirection(mx); assert.ok(top.y > 0.98, `deck tipped, ${top.y}`);
  }
});

test('the board points along s.yaw, not the direction of travel', { skip }, () => {
  const scene = new THREE.Scene(), ents = createEntities({ THREE, scene });
  ents.begin(); ents.skater(body({ id: 1, h: 0, yaw: Math.PI / 2, kick: 0 })); ents.end();
  const deck = ents.group.children.find((m) => m.count);
  const mx = new THREE.Matrix4(), fwd = new THREE.Vector3(1, 0, 0);
  deck.getMatrixAt(0, mx); fwd.transformDirection(mx);
  assert.ok(fwd.z > 0.99, `board axis ${fwd.toArray()}`);
});

test('a drifting car throws smoke and sparks that die away', { skip }, () => {
  const scene = new THREE.Scene(), ents = createEntities({ THREE, scene });
  const car = { id: 1, x: 0, y: 0, z: 0, h: 0, yaw: 0.6, slide: 0.6, chargeLvl: 2, speed: 15, kind: KIND.CAR };
  const frame = (p) => { ents.begin(); if (p) ents.vehicle(p); ents.end(1 / 60); return ents.stats().drawCalls; };
  for (let i = 0; i < 10; i++) frame(car);
  const busy = frame(car);
  for (let i = 0; i < 60; i++) frame(null);
  assert.ok(busy > frame({ ...car, slide: 0, chargeLvl: 0 }));
  assert.ok(finite(ents.group));
  assert.equal(poseName(body({ speed: 8, slide: -1 }), 8), 'slide');
});

test('a sliding skater raises far less smoke than a drifting car, but some', { skip }, () => {
  const smoke = (draw, p) => { // how much of the picture it can cover: the summed area of the puffs, averaged over a second
    const ents = createEntities({ THREE, scene: new THREE.Scene() }), mesh = ents.group.children.find((m) => m.isInstancedMesh && m.material.opacity === 0.17), at = new THREE.Matrix4(); let sum = 0;
    for (let i = 0; i < 120; i++) { ents.begin(); ents[draw](p); ents.end(1 / 60); if (i >= 60) for (let k = 0; k < mesh.count; k++) { mesh.getMatrixAt(k, at); sum += at.elements[0] ** 2 / 60; } }
    return sum;
  };
  const p = { id: 1, x: 0, y: 0, z: 0, h: 0, yaw: 0.8, slide: 0.8, speed: 12 }, car = smoke('vehicle', { ...p, kind: KIND.CAR }), skater = smoke('skater', body(p));
  assert.ok(skater > 0.05 && skater < car * 0.06, `${skater} against ${car}`);
});

test('a driven body names its kind with a string, and only the used buffer part is sent', { skip }, () => {
  const scene = new THREE.Scene(), ents = createEntities({ THREE, scene });
  const drawn = (kind) => {
    ents.begin(); ents.vehicle({ x: 0, y: 0, z: 0, h: 0, speed: 0, kind }); ents.end();
    return ents.group.children.filter((m) => m.count && m.geometry.attributes.color)[0];
  };
  const geo = (kind) => drawn(kind).geometry;
  assert.equal(geo('bus'), geo(KIND.BUS));
  assert.equal(geo('car'), geo(KIND.CAR));
  assert.notEqual(geo('bus'), geo('car'));
  const mesh = drawn('bus');
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 0, count: 16 }]);
  assert.deepEqual(mesh.instanceColor.updateRanges, [{ start: 0, count: 3 }]);
});

test('while blocking, the camera swings part way to the car, keeps the skater in frame, and swings back', { skip }, () => {
  for (const [aspect, aim] of [[16 / 9, Math.PI / 2], [16 / 9, -2.8], [0.5, 1.2]]) {
    const camera = new THREE.PerspectiveCamera(60, aspect, 0.5, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0 });
    const s = body({ state: STATE.STOPPED }), ahead = new THREE.Vector3();
    const run = (n) => { for (let i = 0; i < n; i++) cam.update(s, 1 / 60); camera.updateMatrixWorld(); camera.getWorldDirection(ahead); return Math.atan2(ahead.z, ahead.x); };
    assert.ok(Math.abs(run(60)) < 1e-3);
    s.aim = aim; assert.ok(Math.abs(run(60)) < 1e-3, 'aim alone does nothing');
    s.state = STATE.BLOCKING;
    const turned = run(240);
    assert.ok(turned * aim > 0 && Math.abs(turned) > 0.4 * Math.abs(aim) && Math.abs(turned) < Math.abs(aim), `turned ${turned} for ${aim}`);
    const skater = new THREE.Vector3(0, 1, 0).project(camera);
    assert.ok(Math.abs(skater.x) < 0.3 && Math.abs(skater.y) < 0.8, `skater at ${skater.x}, ${skater.y}`);
    if (Math.abs(aim) < 2) { // a car 15 m along the aim is on screen
      const car = new THREE.Vector3(Math.cos(aim) * 15, 1, Math.sin(aim) * 15).project(camera);
      assert.ok(Math.abs(car.x) < 1 && car.z < 1, `car at ${car.x}`);
    }
    s.state = STATE.STOPPED; s.aim = undefined;
    assert.ok(Math.abs(run(240)) < 0.02);
  }
});

test('the drawn drift angle is wider than the true one, and straight stays straight', () => {
  assert.equal(shownSlide(0), 0);
  assert.ok(Math.abs(shownSlide(0.44) - 0.79) < 0.01);
  assert.equal(shownSlide(-0.44), -shownSlide(0.44));
  assert.ok(Math.abs(shownSlide(1.5)) <= 1.6);
});

test('a drift leaves marks that stay after it ends; going straight or in the air leaves none', { skip }, () => {
  const scene = new THREE.Scene(), ents = createEntities({ THREE, scene });
  const drive = (n, o) => { for (let i = 0; i < n; i++) { ents.begin(); ents.skater(body({ x: (o.x0 || 0) + i * 0.2, yaw: o.slide, speed: 12, ...o })); ents.end(1 / 60); } };
  const marks = () => ents.group.children.find((m) => m.name === 'skids').geometry.drawRange.count;
  drive(30, { slide: 0 }); drive(30, { x0: 10, slide: 0.5, air: 1, state: STATE.SLIDE });
  drive(30, { x0: 10, slide: 0.6 }); drive(30, { x0: 10, slide: 0.15, state: STATE.SLIDE }); assert.equal(marks(), 0, 'rolling at an angle, or barely sliding');
  drive(30, { x0: 20, slide: 0.5, state: STATE.SLIDE }); const laid = marks(); assert.ok(laid > 100, `marks ${laid}`);
  drive(120, { x0: 30, slide: 0 }); assert.equal(marks(), laid);
  drive(2000, { x0: 60, slide: 0.5, state: STATE.SLIDE }); assert.ok(marks() <= 4800 * 6);
});

test('the camera swings away from the nose in a drift and the lens kicks when the burst fires', { skip }, () => {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0 }), dir = new THREE.Vector3();
  const s = body({ vx: 12, speed: 12, slide: 0, burst: 0 });
  const run = (n) => { for (let i = 0; i < n; i++) { s.x += s.vx / 60; cam.update(s, 1 / 60); } camera.getWorldDirection(dir); return Math.atan2(dir.z, dir.x); };
  run(200); const fov = camera.fov;
  s.slide = 0.8; const turned = run(200); assert.ok(turned < -0.12 && turned > -0.3, `turned ${turned}`);
  s.slide = 0; run(200); s.burst = 30; run(2); assert.ok(camera.fov > fov + 6, `fov ${camera.fov} from ${fov}`);
  run(200); assert.ok(Math.abs(camera.fov - fov) < 0.2);
});

test('the camera is never left inside a building, however the rider meets the wall', { skip }, () => {
  const roofAt = (x, z) => (z > 4 || z < -9 || x > 60 ? 15 : -Infinity);
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0, roofAt });
  const s = body({ speed: 14 });
  let worst = 0;
  for (let i = 0; i < 1500; i++) { // weave across the street, pinned against one wall or the other, sliding
    s.h = Math.sin(i / 90) * 1.5; s.slide = Math.sin(i / 37); s.vx = Math.cos(s.h) * 8; s.vz = Math.sin(s.h) * 8;
    s.x = Math.min(59.8, Math.max(0, s.x + s.vx / 60 * (i % 500 < 250 ? 1 : -1))); s.z = Math.min(3.8, Math.max(-8.8, s.z + s.vz / 60));
    cam.update(s, 1 / 60);
    const p = camera.position;
    if (p.y < roofAt(p.x, p.z)) worst++;
  }
  // hard against a wall and heading straight away from it: the whole way back is inside the building
  for (const [z, h] of [[3.8, -Math.PI / 2], [-8.8, Math.PI / 2], [3.95, -1.2]]) {
    const t = body({ x: 30, z, h }); cam.reset(t);
    for (let i = 0; i < 60; i++) { cam.update(t, 1 / 60); const p = camera.position; if (p.y < roofAt(p.x, p.z)) worst++; }
  }
  assert.equal(worst, 0);
});

test('skid marks of a long vehicle lie on the slope, and ignore a different deck', { skip }, () => {
  const grade = 0.2, run = (groundAt) => {
    const scene = new THREE.Scene(), ents = createEntities({ THREE, scene, groundAt });
    for (let i = 0; i < 20; i++) { const x = i * 0.3; ents.begin(); ents.vehicle({ id: 1, x, y: -grade * x, z: 0, h: 0, yaw: 0.5, slide: 0.5, speed: 12, kind: KIND.BUS }); ents.end(1 / 60); }
    const g = ents.group.children.find((m) => m.name === 'skids').geometry;
    return { at: g.attributes.position.array, n: g.drawRange.count };
  };
  const on = run((x) => -grade * x);
  assert.ok(on.n > 0);
  for (let i = 0; i < on.n; i++) assert.ok(Math.abs(on.at[i * 3 + 1] - drawY(-grade * on.at[i * 3]) - 0.06) < 0.15, 'mark on the road');
  const under = run(() => -40); // the answer is for a street far below the bridge
  for (let i = 0; i < under.n; i++) assert.ok(under.at[i * 3 + 1] > -3, 'mark stays near the vehicle');
});

test('skaters far from the camera are drawn from one mesh and still move every frame', { skip }, () => {
  const scene = new THREE.Scene(), ents = createEntities({ THREE, scene, groundAt: () => 0 }), camera = new THREE.PerspectiveCamera(); camera.updateMatrixWorld();
  const draw = (x) => { ents.begin(); ents.skater(body({ id: 1, x: x - 200, move: 'walk', speed: 1.4 })); ents.skater(body({ id: 2, x, move: 'walk', speed: 1.4 })); ents.end(1 / 60); for (const m of ents.group.children) if (m.count) m.onBeforeRender(null, scene, camera); return ents.stats(); };
  draw(200); let last = null; const far = ents.group.children.find((m) => m.isInstancedMesh && m.count === 0 && m.userData.cap === 320 * 11);
  for (let i = 1; i < 60; i++) { assert.equal(draw(200 + i * 1.4 / 60).far, 1); assert.equal(far.count, 11); const at = far.instanceMatrix.array[12]; if (last != null) assert.ok(at > last - 0.03 && at < last + 0.2, `${last} ${at}`); last = at; }
  assert.ok(finite(ents.group)); ents.play(1, 'wave'); draw(201.5); ents.play(1, 'no such move'); draw(201.6); assert.ok(finite(ents.group)); ents.dispose();
});

test('someone who walks off the street stands on the sidewalk as it is drawn, not inside it', { skip }, () => {
  // street for z < 0, then 3 m of sidewalk; the height under both is the same to the physics
  const o = {}, groundAt = (x, z) => { o.onRoad = z < 0; o.edge = 1; o.halfW = 4; o.lat = 4 + z; o.kerb = z >= 0 && z < 3 ? 0.11 : 0; return 0; }; groundAt.o = o;
  const lowest = (z) => {
    const scene = new THREE.Scene(), ents = createEntities({ THREE, scene, groundAt }), box = new THREE.Box3(); let y = 1e9;
    for (let i = 0; i < 90; i++) { ents.begin(1 / 60); ents.skater({ id: 3, x: i * 0.02, y: 0, z, h: 0, yaw: 0, speed: 1.2, state: 0, move: 'walk' }); ents.end(); }
    scene.updateMatrixWorld(true); const m = new THREE.Matrix4(), v = new THREE.Vector3();
    scene.traverse((k) => { if (!k.isInstancedMesh || !k.count || k.material.transparent) return; const a = k.geometry.attributes.position; for (let i = 0; i < k.count; i++) { k.getMatrixAt(i, m); for (let n = 0; n < a.count; n++) { v.fromBufferAttribute(a, n).applyMatrix4(m); if (v.y < y) y = v.y; } } });
    return y;
  };
  const street = lowest(-2), side = lowest(1.5), beyond = lowest(5);
  assert.ok(Math.abs(side - street - 0.165) < 0.01, `street ${street.toFixed(3)}, sidewalk ${side.toFixed(3)}`); assert.ok(Math.abs(beyond - street) < 0.01);
});

test('a walker is drawn the same whoever was drawn before', { skip }, () => {
  const draw = (before) => {
    const scene = new THREE.Scene(), ents = createEntities({ THREE, scene, groundAt: () => 0 }), walker = [];
    for (let i = 0; i < 80; i++) {
      const x = i * 0.02; ents.begin(1 / 60);
      if (before) ents.skater({ id: 90, x, y: 0, z: 9, h: 0, yaw: 0, speed: 1.2, state: 0, move: 'walk', stance: -1, slide: 1, lean: 0.5, tuck: 1, kick: 0.4, kickF: 1, low: 0.9 });
      ents.skater({ id: 3, x, y: 0, z: 0, h: 0, yaw: 0, speed: 1.2, state: 0, move: 'walk', npc: 0 }); ents.end();
    }
    const m = new THREE.Matrix4(); scene.traverse((k) => { if (k.isInstancedMesh) for (let i = 0; i < k.count; i++) { k.getMatrixAt(i, m); if (Math.abs(m.elements[14]) < 3) walker.push(...m.elements); } }); return walker;
  };
  const alone = draw(false), after = draw(true); assert.ok(alone.length > 100); assert.deepEqual(after, alone);
});

test('echoes in a cloth of their own put it on nothing but the figure: the lines on the road have no use for it', { skip }, () => {
  const cloth = new THREE.MeshBasicMaterial(), scene = new THREE.Scene(), ents = createEntities({ THREE, scene, groundAt: () => 0, maxSkaters: 4, maxFar: 1, maxVehicles: 1, cloth }); let skids = null; scene.traverse((o) => { if (o.name === 'skids') skids = o; });
  assert.ok(skids && skids.material !== cloth); ents.dispose?.();
});
