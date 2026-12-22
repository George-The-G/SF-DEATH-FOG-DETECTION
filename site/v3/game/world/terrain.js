/* Ground heights away from the streets, true metres. Files are written by tools/game/build_roads.py, already pressed below the pavement. No DOM, no three.js. */

/// Parse a terrain_*.bin into { x0, z0, cell, nx, nz, h, at }. Cells split along (i+1, j) to (i, j+1). at() is NaN outside.
export function parseTerrain(buffer) {
  const dv = new DataView(buffer);
  if (dv.getUint32(0, true) !== 0x31544644) throw new Error('bad terrain file');
  const nx = dv.getUint32(4, true), nz = dv.getUint32(8, true), x0 = dv.getFloat32(12, true), z0 = dv.getFloat32(16, true), cell = dv.getFloat32(20, true);
  const d = new Int16Array(buffer, 24, nx * nz), h = new Float32Array(nx * nz);
  for (let j = 0, first = 0; j < nz; j++) {
    first += d[j * nx]; let v = first; h[j * nx] = v / 100;
    for (let i = 1; i < nx; i++) { v += d[j * nx + i]; h[j * nx + i] = v / 100; }
  }
  return makeTerrain({ x0, z0, cell, nx, nz, h });
}

/// Wrap a height grid with its lookup. `outside` answers beyond the edge.
export function makeTerrain(t, outside = null) {
  const { x0, z0, cell, nx, nz, h } = t;
  const at = (x, z) => {
    const fx = (x - x0) / cell, fz = (z - z0) / cell;
    if (!(fx >= 0 && fz >= 0 && fx <= nx - 1 && fz <= nz - 1)) return outside ? outside(x, z) : NaN;
    const i = Math.min(nx - 2, Math.floor(fx)), j = Math.min(nz - 2, Math.floor(fz)), u = fx - i, v = fz - j, k = j * nx + i;
    const b = h[k + 1], c = h[k + nx];
    if (u + v <= 1) { const a = h[k]; return a + u * (b - a) + v * (c - a); }
    const d = h[k + nx + 1]; return d + (1 - u) * (c - d) + (1 - v) * (b - d);
  };
  return { ...t, at };
}
