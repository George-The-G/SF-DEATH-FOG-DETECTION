/* Draws objects described by the build rules (world/build.js): all their parts as one mesh. */
import { VIEW_EX } from './scale.js';

const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], unit = (p) => { const m = Math.hypot(...p) || 1; return p.map((v) => v / m); };

/// objects: [{ parts }]. -> a mesh in the level's drawn metres; the caller adds it and disposes of its geometry and material.
export function partsMesh(THREE, objects, name) {
  const pos = [], col = [], idx = [];
  for (const { parts } of objects) for (const { a, b, w, w2 = w, d: thick = w, way = null, c } of parts) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, s = way ? [way[0], 0, way[1]] : unit(cross(d, Math.abs(d[1]) / l > 0.9 ? [1, 0, 0] : [0, 1, 0])), t = unit(cross(s, d)), base = pos.length / 3;
    const f = thick / w; for (const [p, r] of [[a, w / 2], [b, w2 / 2]]) for (const [m, n] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const k = 0.9 + 0.14 * m * n; pos.push(p[0] + (s[0] * m + t[0] * n * f) * r, (p[1] + (s[1] * m + t[1] * n * f) * r) * VIEW_EX, p[2] + (s[2] * m + t[2] * n * f) * r); col.push(c[0] * k, c[1] * k, c[2] * k); }
    for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; idx.push(base + k, base + n, base + 4 + k, base + n, base + 4 + n, base + 4 + k); }
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2, base + 4, base + 5, base + 6, base + 4, base + 6, base + 7); // its two ends
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); mesh.name = name; return mesh;
}
