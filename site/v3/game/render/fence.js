/* Draws the fences beside a level's road (world/fence.js): one mesh for what stands, one for its wires, one for the netting. Each goes at a distance at which it is thinner than a pixel, so nobody sees it go. Scenery only. */
import { VIEW_EX } from './scale.js';
import { partsMesh } from './parts.js';
import { createFences } from '../world/fence.js';

const SHOW = { wire: 420, gate: 500, chain: 700, boards: 1100 }, THIN = 160, MESH = 0.5; // m; wires; and how much fence one tile of the netting picture covers

/// Chain link: wires crossing at 45 degrees, eight diamonds to a tile. Seen from far its small sizes even out to a thin veil.
function netting(THREE, N = 128) {
  const d = new Uint8Array(N * N * 4), c = N / 8;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = (x + y) % c, b = (x - y + N) % c, o = (y * N + x) * 4; d[o] = d[o + 1] = d[o + 2] = 160; d[o + 3] = a < 1.6 || b < 1.6 ? 255 : 0; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}

const TOP = { wire: 1.12, boards: 1.8, chain: 1.8, gate: 1.15 }; // m, how high each is (world/fence.js)

export function createFenceView({ THREE, scene, world, file }) {
  const group = new THREE.Group(), own = []; group.name = 'fences'; scene.add(group); let net = null, ax = Infinity, az = Infinity;
  const list = createFences(world, file).map(({ kind, line, objects, links, sheets }, i) => {
    world.solids?.add(`fence${i}`, line.map((p) => [p.x, p.z, p.y]), TOP[kind]);
    const solid = partsMesh(THREE, objects, `fence-${kind}`), thin = []; group.add(solid); own.push(solid);
    const spans = links.map(({ from, to, w, c }) => ({ parts: [{ a: objects[from[0]].holds[from[1]], b: objects[to[0]].holds[to[1]], w, c }] }));
    if (spans.length) { const m = partsMesh(THREE, spans, `fence-${kind}-lines`); group.add(m); own.push(m); thin.push([m, kind === 'wire' ? THIN : SHOW[kind]]); }
    if (sheets.length) {
      const pos = [], uv = [], idx = []; let s = 0;
      for (const q of sheets) { const l = Math.hypot(q[1][0] - q[0][0], q[1][2] - q[0][2]), n = pos.length / 3; q.forEach(([x, y, z], k) => { pos.push(x, y * VIEW_EX, z); uv.push((s + (k === 1 || k === 2 ? l : 0)) / MESH, (k < 2 ? q[k][1] - q[3 - k][1] : 0) / MESH); }); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); s += l; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      net ||= netting(THREE); const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: net, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.name = 'fence-netting'; group.add(m); own.push(m); thin.push([m, SHOW.chain]);
    }
    return { line, solid, thin, far: SHOW[kind] };
  });
  return {
    group,
    /// Draw what is near the camera.
    update(focus) {
      if (Math.hypot(focus.x - ax, focus.z - az) < 10) return; ax = focus.x; az = focus.z;
      for (const f of list) { let d = Infinity; for (const p of f.line) d = Math.min(d, Math.hypot(p.x - ax, p.z - az)); f.solid.visible = d < f.far; for (const [m, far] of f.thin) m.visible = d < far; }
    },
    dispose() { scene.remove(group); for (const m of own) { m.geometry.dispose(); m.material.dispose(); } if (net) net.dispose(); },
  };
}
