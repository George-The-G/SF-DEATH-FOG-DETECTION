/* What the ground is, for the ground shader: one small two-channel map of the city, worked out in the browser from data already loaded.
     R  open ground: no building within about 100 m. Parks and hillsides, painted green. A guess: there is no park data.
     G  a street at sea level runs here, so this is land however low the terrain says it is.
   No three.js, so it runs in Node tests. */
export const LAND_CELL = 30;       // m
const REACH = 3;                   // cells each side looked at for buildings
const LOW = [-1, 1.6];             // m: street heights that count as being at sea level (bridges over water sit higher)
const VERGE = 14;                  // m of land kept each side of such a street

export function landMap({ graph, roofAt, x0, z0, width, depth, cell = LAND_CELL }) {
  const nx = Math.ceil(width / cell), nz = Math.ceil(depth / cell), data = new Uint8Array(nx * nz * 2);
  // built[] is a summed-area table of the cells with a building over their middle or a quarter point
  const built = new Int32Array((nx + 1) * (nz + 1)), q = cell / 4;
  for (let j = 0; j < nz; j++) for (let i = 0, row = 0; i < nx; i++) {
    const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
    row += roofAt(x, z) > -Infinity || roofAt(x - q, z - q) > -Infinity || roofAt(x + q, z + q) > -Infinity ? 1 : 0;
    built[(j + 1) * (nx + 1) + i + 1] = built[j * (nx + 1) + i + 1] + row;
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = Math.max(0, i - REACH), b = Math.min(nx, i + REACH + 1), c = Math.max(0, j - REACH), d = Math.min(nz, j + REACH + 1);
    const n = built[d * (nx + 1) + b] - built[c * (nx + 1) + b] - built[d * (nx + 1) + a] + built[c * (nx + 1) + a];
    data[(j * nx + i) * 2] = Math.round(255 * Math.max(0, 1 - n / 3));
  }
  if (graph) for (let e = 0; e < graph.nEdges; e++) {
    const half = graph.edgeHalfW[e] + VERGE;
    for (let p = graph.polyOff[e]; p < graph.polyOff[e + 1] - 1; p++) {
      const ax = graph.px[p], az = graph.pz[p], dx = graph.px[p + 1] - ax, dz = graph.pz[p + 1] - az, n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (cell / 2)));
      for (let k = 0; k <= n; k++) {
        const t = k / n, y = graph.py[p] + (graph.py[p + 1] - graph.py[p]) * t; if (y < LOW[0] || y > LOW[1]) continue;
        const x = ax + dx * t - x0, z = az + dz * t - z0;
        for (let j = Math.max(0, Math.floor((z - half) / cell)); j <= Math.min(nz - 1, Math.floor((z + half) / cell)); j++)
          for (let i = Math.max(0, Math.floor((x - half) / cell)); i <= Math.min(nx - 1, Math.floor((x + half) / cell)); i++) data[(j * nx + i) * 2 + 1] = 255;
      }
    }
  }
  return { data, nx, nz };
}
