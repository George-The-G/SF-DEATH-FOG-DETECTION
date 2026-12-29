/* A level's measured ground beside its road (terrain_near.bin, written by tools/tracks/near.py): 10 m cells of the level's ground, each divided into 1, 2, 4 or 8 parts to a side.
   Two cells that meet share the coarser one's points along that side, so there is no crack, and at() is exactly what is drawn. No DOM, no three.js. */

const MAGIC = 0x314e4644, OWN = 0x324e4644; // "DFN1"; "DFN2": its cells also bring their own first corner, so the level's ground needs no other points (a whole city)
const unzip = async (b) => (new DataView(b).getUint16(0, true) === 0x8b1f ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b);

/// Height in a cell split from (1, 0) to (0, 1).
const tri = (a, b, c, d, u, v) => (u + v <= 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d));

/// The level's ground with the measured one laid over it. Adds near: { parts(x, z), cells, triangles } to it.
export async function withNear(ground, buffer) {
  const raw = await unzip(buffer), dv = new DataView(raw); const own = dv.getUint32(0, true) === OWN; if (!own && dv.getUint32(0, true) !== MAGIC) throw new Error('bad near ground file');
  const nx = dv.getUint32(4, true), nz = dv.getUint32(8, true), x0 = dv.getFloat32(12, true), z0 = dv.getFloat32(16, true), cell = dv.getFloat32(20, true), q = dv.getFloat32(24, true);
  const parts = new Uint8Array(raw, 28, nx * nz).slice(), first = new Uint32Array(nx * nz); let all = 0, stored = 0, triangles = 0; // parts: a copy, so that the whole file is not kept for it
  for (let k = 0; k < parts.length; k++) { const n = parts[k]; if (n < 2) continue; first[k] = all; all += (n + 1) * (n + 1); stored += n * n - (own ? 0 : 1); triangles += 2 * n * n; }
  const lo = new Uint8Array(raw, 28 + nx * nz, stored), hi = new Uint8Array(raw, 28 + nx * nz + stored, stored), H = new Float32Array(all), N = (i, j) => (i < 0 || j < 0 || i >= nx || j >= nz ? 0 : parts[j * nx + i]);
  const corner = (i, j) => ground.at(x0 + i * cell, z0 + j * cell);

  // the heights a cell brings: all but its right and lower side, which are the next cells' first ones
  let at = 0;
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const n = parts[k]; if (n < 2) continue;
    const a = corner(i, j), b = corner(i + 1, j), c = corner(i, j + 1), d = corner(i + 1, j + 1), o = first[k], w = n + 1; let line = 0;
    H[o] = a; H[o + n] = b; H[o + n * w] = c; H[o + n * w + n] = d;
    for (let r = 0; r < n; r++) for (let s = 0, v = line; s < n; s++) {
      if (own || r || s) { let e = lo[at] | hi[at] << 8; at++; if (e > 32767) e -= 65536; v += e; H[o + r * w + s] = tri(a, b, c, d, s / n, r / n) + v * q; }
      if (!s) line = v;
    }
  }
  /// One side of a cell of n parts, whose stored points are at o with a stride, brought to m parts: the points between are on straight lines.
  const straight = (o, stride, n, m) => { const s = n / m; for (let p = 0; p < n; p++) { const f = p % s; if (!f) continue; const a = p - f, A = H[o + a * stride], B = H[o + (a + s) * stride]; H[o + p * stride] = A + (B - A) * f / s; } };
  // with corners of their own: every cell round a moved corner is divided (the writer sees to it), so the next cell's first point is this one's corner too
  if (own) for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const n = parts[k]; if (n < 2) continue; const o = first[k], w = n + 1;
    if (N(i + 1, j) > 1) H[o + n] = H[first[k + 1]]; if (N(i, j + 1) > 1) H[o + n * w] = H[first[k + nx]]; if (N(i + 1, j + 1) > 1) H[o + n * w + n] = H[first[k + nx + 1]];
  }
  // right and lower sides: the points of the next cell where it has them, else straight between the corners
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const n = parts[k]; if (n < 2) continue; const o = first[k], w = n + 1;
    for (const down of [false, true]) {
      const m = Math.max(1, N(i + (down ? 0 : 1), j + (down ? 1 : 0))), t = Math.min(n, m), own = down ? o + n * w : o + n, step = down ? 1 : w;
      if (t > 1) { const O = first[k + (down ? nx : 1)], S = down ? 1 : m + 1; for (let p = 1; p < t; p++) H[own + p * (n / t) * step] = H[O + p * (m / t) * S]; }
      straight(own, step, n, t);
    }
  }
  // left and upper sides last, once nobody copies from them any more
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const n = parts[k]; if (n < 2) continue; const o = first[k], l = Math.max(1, N(i - 1, j)), u = Math.max(1, N(i, j - 1));
    if (l < n) straight(o, n + 1, n, l); if (u < n) straight(o, 1, n, u);
  }

  return {
    ...ground,
    at(x, z) {
      const fx = (x - x0) / cell, fz = (z - z0) / cell, i = Math.floor(fx), j = Math.floor(fz), n = N(i, j); if (!(n > 1)) return ground.at(x, z);
      const u = (fx - i) * n, v = (fz - j) * n, a = Math.min(n - 1, Math.floor(u)), b = Math.min(n - 1, Math.floor(v)), o = first[j * nx + i] + b * (n + 1) + a;
      return tri(H[o], H[o + 1], H[o + n + 1], H[o + n + 2], u - a, v - b);
    },
    near: { triangles, step: cell / 8, parts: (x, z) => N(Math.floor((x - x0) / cell), Math.floor((z - z0) / cell)) },
  };
}
