/* Stand-ins for the drawing packages: flat colours and boxes, enough to see where you are. */
import { VIEW_EX, ENTITY_SCALE, drawY } from '../render/scale.js';
import { STATE, KIND } from '../core/const.js';

const mat = (THREE, color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o });

/// Ground sheet from the terrain, 1.2 km round the focus, rebuilt as you move.
export function createCity({ THREE, scene, world }) {
  const N = 96, W = 1200, geo = new THREE.PlaneGeometry(W, W, N, N).rotateX(-Math.PI / 2), p = geo.attributes.position, base = p.array.slice();
  const m = new THREE.Mesh(geo, mat(THREE, 0x27324a)); m.frustumCulled = false; scene.add(m); let cx = 1e9, cz = 1e9;
  return {
    update(f) {
      if (Math.abs(f.x - cx) < 100 && Math.abs(f.z - cz) < 100) return;
      const g = W / N; cx = Math.round(f.x / g) * g; cz = Math.round(f.z / g) * g;
      for (let i = 0; i < p.count; i++) { const x = base[i * 3] + cx, z = base[i * 3 + 2] + cz; p.setXYZ(i, x, world.terrain.at(x, z) * VIEW_EX - 0.6, z); }
      p.needsUpdate = true; geo.computeVertexNormals();
    },
    setQuality() {}, dispose() { scene.remove(m); geo.dispose(); m.material.dispose(); }, stats: () => ({}),
  };
}

/// Every street as a flat ribbon.
export function createRoads({ THREE, scene, graph: g }) {
  const pos = [], idx = [];
  for (let e = 0; e < g.nEdges; e++) for (let k = g.polyOff[e]; k < g.polyOff[e + 1]; k++) {
    const a = Math.max(g.polyOff[e], k - 1), b = Math.min(g.polyOff[e + 1] - 1, k + 1), dx = g.px[b] - g.px[a], dz = g.pz[b] - g.pz[a], l = Math.sqrt(dx * dx + dz * dz) || 1, w = g.edgeHalfW[e], n = pos.length / 3;
    pos.push(g.px[k] + dz / l * w, g.py[k] * VIEW_EX, g.pz[k] - dx / l * w, g.px[k] - dz / l * w, g.py[k] * VIEW_EX, g.pz[k] + dx / l * w);
    if (k > g.polyOff[e]) idx.push(n - 2, n - 1, n, n - 1, n + 1, n);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat(THREE, 0x55617a, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); scene.add(m);
  return { update() {}, setQuality() {}, dispose() { scene.remove(m); geo.dispose(); m.material.dispose(); }, stats: () => ({}) };
}

export function createSky({ THREE, scene }) {
  const light = new THREE.DirectionalLight(0xbfd0ff, 1.6), amb = new THREE.HemisphereLight(0x8fa8d8, 0x20242c, 1.4);
  light.position.set(0.4, 1, 0.3); scene.add(light, amb); scene.background = new THREE.Color(0x0b1020); scene.fog = new THREE.Fog(0x0b1020, 150, 900);
  return { light, setTime() {}, update() {}, setQuality() {}, dispose() { scene.remove(light, amb); scene.fog = null; } };
}

export function createFx() { return { update() {}, setFog() {}, event() {}, setQuality() {}, dispose() {} }; }

/// Boxes: a tall one for a skater, a long one for a vehicle.
export function createEntities({ THREE, scene }) {
  const pool = { s: [], v: [] }, used = { s: 0, v: 0 }, geo = new THREE.BoxGeometry(1, 1, 1), mats = [0xffc857, 0xd8dee9, 0xffffff, 0xd1495b, 0x8fa3bf].map((c) => mat(THREE, c));
  const put = (k, p, w, h, l, m) => { const o = pool[k][used[k]] || (pool[k].push(new THREE.Mesh(geo, m)), scene.add(pool[k].at(-1)), pool[k].at(-1)); used[k]++; o.visible = true; o.material = m; const S = ENTITY_SCALE; o.scale.set(l * S, h * S, w * S); o.position.set(p.x, drawY(p.y, p.air || 0) + h * S / 2, p.z); o.rotation.set(p.lean || 0, -p.h, 0, 'YXZ'); };
  return {
    begin() { used.s = used.v = 0; },
    skater(p) { put('s', p, 0.5, p.state === STATE.BAIL ? 0.5 : 1.8, 0.7, mats[0]); },
    vehicle(p) { const bus = p.kind === KIND.BUS || p.kind === 'bus'; put('v', p, bus ? 2.6 : 1.9, bus ? 3.2 : 1.5, bus ? 12 : 4.6, mats[1 + (typeof p.kind === 'number' ? p.kind : 0)]); },
    end() { for (const k of ['s', 'v']) for (let i = used[k]; i < pool[k].length; i++) pool[k][i].visible = false; },
    dispose() { for (const k of ['s', 'v']) for (const o of pool[k]) scene.remove(o); geo.dispose(); },
  };
}

export function createTrafficView({ traffic, entities }) {
  const o = {}, ids = [];
  return { update(f, alpha) { traffic.near(f.x, f.z, 300, ids); for (const i of ids) { traffic.view(i, alpha, o); o.id = i; entities.vehicle(o); } }, setQuality() {}, dispose() {} };
}

export function createChaseCamera({ THREE, camera, groundAt }) {
  let h = 0, yaw = 0, up = 0, zoom = 1; const want = new THREE.Vector3(), look = new THREE.Vector3();
  const aim = (s) => { const a = h + yaw, b = 7 * zoom; want.set(s.x - Math.cos(a) * b, drawY(s.y, s.air) + 3.2 * zoom + up, s.z - Math.sin(a) * b); want.y = Math.max(want.y, groundAt(want.x, want.z) * VIEW_EX + 1.5); look.set(s.x + Math.cos(h) * 4, drawY(s.y, s.air) + 1.4, s.z + Math.sin(h) * 4); };
  return {
    setMode() {}, reset(s) { h = s.h; aim(s); camera.position.copy(want); camera.lookAt(look); }, nudge(a, b) { yaw += a; up += b; }, zoomBy(f) { zoom = Math.min(4, Math.max(0.5, zoom * f)); },
    update(s, dt) { let d = s.h - h; d -= Math.PI * 2 * Math.round(d / (Math.PI * 2)); h += d * (1 - Math.exp(-dt * 4)); yaw *= Math.exp(-dt); up *= Math.exp(-dt); aim(s); camera.position.lerp(want, 1 - Math.exp(-dt * 10)); camera.lookAt(look); },
  };
}
