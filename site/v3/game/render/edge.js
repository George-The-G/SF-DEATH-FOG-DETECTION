/* Draws what edges a level's road (world/edge.js): curbs and turnouts as one mesh each for a stretch of the level, marker posts as copies of one. Scenery only. */
import { VIEW_EX } from './scale.js';
import { partsMesh } from './parts.js';
import { CURB_W, curbBack, post, postFoot } from '../world/edge.js';
import { standing } from './farground.js';

const TILE = 400, SHOW = 700, POSTS = 260; // m: stretches drawn together, how far they are drawn, and posts at once
const ASPHALT = [0.1, 0.1, 0.105], WORN = [0.2, 0.19, 0.18], GRAVEL = [0.26, 0.21, 0.145];
const noise = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };

export function createEdgeView({ THREE, scene, world }) {
  const E = world.edge, g = world.graph, group = new THREE.Group(); group.name = 'edge'; scene.add(group);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), flat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), ground = world.farGround || null, low = (x, z) => (ground ? ground.low(x, z) : 0), tiles = new Map(), P = {}, sf = {};
  const tile = (kind, x, z) => { const k = `${kind}|${Math.floor(x / TILE)}|${Math.floor(z / TILE)}`; if (!tiles.has(k)) tiles.set(k, { kind, x: 0, z: 0, n: 0, pos: [], col: [], idx: [], low: [] }); return tiles.get(k); };
  const vert = (T, x, y, z, c, k) => { T.pos.push(x, y * VIEW_EX, z); T.col.push(c[0] * k, c[1] * k, c[2] * k); T.x += x; T.z += z; return T.n++; };

  if (ground) standing(flat, ground);

  // a curb: up from the road, a rounded top, down to the ground behind
  const shape = [[-0.02, -0.06, WORN], [0.07, 0.85, ASPHALT], [0.13, 1, ASPHALT], [0.21, 1, WORN], [CURB_W, 0.6, ASPHALT], [CURB_W + 0.08, null, ASPHALT]];
  for (const line of E.curbs) {
    const T = tile('curb', line[0].x, line[0].z), rows = line.map((p, i) => {
      const end = i === 0 || i === line.length - 1 ? 0.15 : 1, ox = -p.tz * p.side, oz = p.tx * p.side; // its ends run down to the road
      return shape.map(([out, up, c]) => vert(T, p.x + ox * out, up === null ? curbBack(p, world) : p.y + (up > 0 ? up * p.h * end : up * p.h), p.z + oz * out, c, 0.86 + 0.28 * noise(p.x, p.z + out)));
    });
    for (let i = 1; i < rows.length; i++) for (let k = 1; k < shape.length; k++) { const a = rows[i - 1][k - 1], b = rows[i - 1][k], c = rows[i][k - 1], d = rows[i][k]; if (line[0].side < 0) T.idx.push(a, c, b, b, c, d); else T.idx.push(a, b, c, b, d, c); }
  }
  // a turnout: gravel laid on the ground that is there, worn in an uneven line at its outer side
  for (const [e, side, from, wide, step] of E.turnouts) {
    world.along(e, from, 0, P); const T = tile('gravel', P.x, P.z), hw = g.edgeHalfW[e]; let last = null;
    for (let i = 0; i < wide.length * 2 - 1; i++) {
      const u = i / 2, s = Math.min(g.edgeLen[e], from + u * step), end = Math.min(1, Math.min(u, wide.length - 1 - u) / 3 + 0.05), W = (wide[Math.floor(u)] + wide[Math.ceil(u)]) / 20 * end, row = [];
      for (let k = 0; k <= 10; k++) {
        const out = W * k / 10 + (k === 10 ? (noise(s, side) - 0.5) * 0.5 * end : 0); world.along(e, s, side * (hw - 0.02 + out), P); const y = world.surface(P.x, P.z, 0, 0, sf, P.y).y;
        T.low.push(low(P.x, P.z), 0); row.push(vert(T, P.x, y + (k === 0 ? 0.005 : 0.08), P.z, GRAVEL, 0.72 + 0.56 * noise(P.x, P.z)));
      }
      if (last) for (let k = 1; k <= 10; k++) { const a = last[k - 1], b = last[k], c = row[k - 1], d = row[k]; if (side < 0) T.idx.push(a, c, b, b, c, d); else T.idx.push(a, b, c, b, d, c); }
      last = row;
    }
  }
  const meshes = [...tiles.values()].map((T) => {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(T.pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(T.col, 3)); geo.setIndex(T.idx); geo.computeVertexNormals(); if (T.low.length) geo.setAttribute('aStand', new THREE.Float32BufferAttribute(T.low, 2));
    const m = new THREE.Mesh(geo, T.kind === 'curb' ? mat : flat); m.name = `edge-${T.kind}`; m.receiveShadow = true; group.add(m); return { m, x: T.x / T.n, z: T.z / T.n };
  });

  const { geometry, material } = partsMesh(THREE, [post({ x: 0, y: 0, z: 0 })]), B = new THREE.InstancedMesh(geometry, material, POSTS), o = new THREE.Object3D(), stand = new THREE.InstancedBufferAttribute(new Float32Array(POSTS * 2), 2);
  if (ground) { geometry.setAttribute('aStand', stand); standing(material, ground); }
  B.name = 'edge-posts'; B.count = 0; B.frustumCulled = false; group.add(B);
  let ax = Infinity, az = Infinity;
  return {
    group,
    /// Draw what is near the camera.
    update(focus) {
      if (Math.hypot(focus.x - ax, focus.z - az) < 20) return; ax = focus.x; az = focus.z;
      for (const t of meshes) t.m.visible = Math.hypot(t.x - ax, t.z - az) < SHOW + TILE;
      const near = E.posts.map((p) => [Math.hypot(p.x - ax, p.z - az), p]).filter(([d]) => d < SHOW).sort((a, b) => a[0] - b[0]).slice(0, POSTS);
      // a post stays at the height of the road's shoulder, which far ground does not change; its foot goes down as deep as any ground drawn there
      near.forEach(([, p], i) => { o.position.set(p.x, p.y * VIEW_EX, p.z); o.rotation.set(0, Math.atan2(p.tx, p.tz), 0); o.updateMatrix(); B.setMatrixAt(i, o.matrix); stand.setXY(i, 0, (p.y - postFoot(p, world)) * VIEW_EX); });
      B.count = near.length; B.instanceMatrix.needsUpdate = stand.needsUpdate = true;
    },
    dispose() { scene.remove(group); for (const { m } of meshes) m.geometry.dispose(); B.dispose(); geometry.dispose(); material.dispose(); mat.dispose(); flat.dispose(); },
  };
}
