/* Ground heights away from the streets, true metres. Files are written by tools/game/build_roads.py, already pressed below the pavement. No DOM, no three.js. */

/// Parse a terrain_*.bin (DFT1 or DFT2) into { x0, z0, cell, nx, nz, h, at }. Cells split along (i+1, j) to (i, j+1). at() is NaN outside.
export function parseTerrain(buffer) {
  const dv = new DataView(buffer);
  const magic = dv.getUint32(0, true);
  if (magic !== 0x31544644 && magic !== 0x32544644) throw new Error('bad terrain file');
  const nx = dv.getUint32(4, true), nz = dv.getUint32(8, true), x0 = dv.getFloat32(12, true), z0 = dv.getFloat32(16, true), cell = dv.getFloat32(20, true);
  const v2 = magic === 0x32544644, yBase = v2 ? dv.getFloat32(24, true) : 0, yScale = v2 ? dv.getFloat32(28, true) : 0, off = v2 ? 32 : 24, y = (v) => (v2 ? yBase + v * yScale : v / 100);
  const d = new Int16Array(buffer, off, nx * nz), h = new Float32Array(nx * nz);
  for (let j = 0, first = 0; j < nz; j++) {
    first += d[j * nx]; let v = first; h[j * nx] = y(v);
    for (let i = 1; i < nx; i++) { v += d[j * nx + i]; h[j * nx + i] = y(v); }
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

/// One ground for the whole city: fine patches where there are any, the city grid elsewhere. Described as a grid of the fine cell size.
/// Heights come from at() only (no h array: a 10 m array of the city would be 11 MB). Grids line up, so at() at the grid's points is exact.
export function patchwork(city, patches) {
  const cell = patches[0].cell, k = city.cell / cell;
  const at = (x, z) => { for (let i = 0; i < patches.length; i++) { const y = patches[i].at(x, z); if (y === y) return y; } return city.at(x, z); };
  return { x0: city.x0, z0: city.z0, cell, nx: (city.nx - 1) * k + 1, nz: (city.nz - 1) * k + 1, h: null, patches, at };
}
