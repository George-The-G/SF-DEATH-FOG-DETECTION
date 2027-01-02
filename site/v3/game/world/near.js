/* A level's measured ground beside its road (terrain_near.bin, written by tools/tracks/near.py): 10 m cells of the level's ground, each divided into 1, 2, 4 or 8 parts to a side.
   Two cells that meet share the coarser one's points along that side, so there is no crack, and at() is exactly what is drawn. No DOM, no three.js. */

const MAGIC = 0x314e4644, OWN = 0x334e4644; // "DFN1"; "DFN3": its cells also bring their own first corner, so the level's ground needs no other points (a whole city), and a height takes one byte, or three where 128 stands before it
const unzip = async (b) => (new DataView(b).getUint16(0, true) === 0x8b1f ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b);

/// Height in a cell split from (1, 0) to (0, 1).
const tri = (a, b, c, d, u, v) => (u + v <= 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d));

const SQUARE = 16, KEPT = 48; // lazy: so many cells to a side are laid at once, and so many squares stay

/// The level's ground with the measured one laid over it. Adds near: { parts(x, z), step, triangles } to it.
/// lazy: only the squares somebody asks for are laid, for a server with little memory (whole city: 12 MB instead of 55). The heights are the same to the last digit; "DFN3" only.
export async function withNear(ground, buffer, { lazy = false } = {}) {
  const raw = await unzip(buffer), dv = new DataView(raw); const own = dv.getUint32(0, true) === OWN; if (!own && dv.getUint32(0, true) !== MAGIC) throw new Error('bad near ground file'); if (lazy && !own) throw new Error('near ground: this file is read as a whole');
  const nx = dv.getUint32(4, true), nz = dv.getUint32(8, true), x0 = dv.getFloat32(12, true), z0 = dv.getFloat32(16, true), cell = dv.getFloat32(20, true), q = dv.getFloat32(24, true);
  const parts = lazy ? new Uint8Array(raw, 28, nx * nz) : new Uint8Array(raw, 28, nx * nz).slice(); let stored = 0, triangles = 0; // a copy, so that the whole file is not kept for it
  for (let k = 0; k < parts.length; k++) { const n = parts[k]; if (n < 2) continue; stored += n * n - (own ? 0 : 1); triangles += 2 * n * n; }
  let lo = new Uint8Array(raw, 28 + nx * nz, own ? undefined : stored), hi = own ? null : new Uint8Array(raw, 28 + nx * nz + stored, stored), N = (i, j) => (i < 0 || j < 0 || i >= nx || j >= nz ? 0 : parts[j * nx + i]);
  const corner = (i, j) => ground.at(x0 + i * cell, z0 + j * cell);
  let at = 0; const next = own ? () => { const e = lo[at++]; if (e !== 128) return e > 128 ? e - 256 : e; const l = lo[at] | lo[at + 1] << 8; at += 2; return l > 32767 ? l - 65536 : l; } : () => { const e = lo[at] | hi[at] << 8; at++; return e > 32767 ? e - 65536 : e; };
  const skip = (n) => { for (n *= n; n > 0; n--) if (lo[at++] === 128) at += 2; };

  /// Lays the cells i0 to i1 and j0 to j1 (without the last), with one more to the right and below, whose points theirs share. start(j): where row j begins in the file. -> what is where in H
  function lay(i0, j0, i1, j1, start) {
    const w1 = Math.min(nx, i1 + 1) - i0, h1 = Math.min(nz, j1 + 1) - j0, first = new Uint32Array(w1 * h1); let all = 0;
    for (let j = 0, k = 0; j < h1; j++) for (let i = 0; i < w1; i++, k++) { const n = parts[(j + j0) * nx + i + i0]; if (n > 1) { first[k] = all; all += (n + 1) * (n + 1); } }
    const H = new Float32Array(all), M = (i, j) => N(i + i0, j + j0);
    // the heights a cell brings: all but its right and lower side, which are the next cells' first ones
    for (let j = 0, k = 0; j < h1; j++) { start(j + j0); for (let i = 0; i < w1; i++, k++) {
      const n = M(i, j); if (n < 2) continue;
      const a = corner(i + i0, j + j0), b = corner(i + i0 + 1, j + j0), c = corner(i + i0, j + j0 + 1), d = corner(i + i0 + 1, j + j0 + 1), o = first[k], w = n + 1; let line = 0;
      H[o] = a; H[o + n] = b; H[o + n * w] = c; H[o + n * w + n] = d;
      for (let r = 0; r < n; r++) for (let s = 0, v = line; s < n; s++) {
        if (own || r || s) { v += next(); H[o + r * w + s] = tri(a, b, c, d, s / n, r / n) + v * q; }
        if (!s) line = v;
      }
    } }
    const wide = i1 - i0, high = j1 - j0;
    /// One side of a cell of n parts, whose stored points are at o with a stride, brought to m parts: the points between are on straight lines.
    const straight = (o, stride, n, m) => { const s = n / m; for (let p = 0; p < n; p++) { const f = p % s; if (!f) continue; const a = p - f, A = H[o + a * stride], B = H[o + (a + s) * stride]; H[o + p * stride] = A + (B - A) * f / s; } };
    // with corners of their own: every cell round a moved corner is divided (the writer sees to it), so the next cell's first point is this one's corner too
    if (own) for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
      const k = j * w1 + i, n = M(i, j); if (n < 2) continue; const o = first[k], w = n + 1;
      if (M(i + 1, j) > 1) H[o + n] = H[first[k + 1]]; if (M(i, j + 1) > 1) H[o + n * w] = H[first[k + w1]]; if (M(i + 1, j + 1) > 1) H[o + n * w + n] = H[first[k + w1 + 1]];
    }
    // right and lower sides: the points of the next cell where it has them, else straight between the corners
    for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
      const k = j * w1 + i, n = M(i, j); if (n < 2) continue; const o = first[k], w = n + 1;
      for (const down of [false, true]) {
        const m = Math.max(1, M(i + (down ? 0 : 1), j + (down ? 1 : 0))), t = Math.min(n, m), side = down ? o + n * w : o + n, step = down ? 1 : w;
        if (t > 1) { const O = first[k + (down ? w1 : 1)], S = down ? 1 : m + 1; for (let p = 1; p < t; p++) H[side + p * (n / t) * step] = H[O + p * (m / t) * S]; }
        straight(side, step, n, t);
      }
    }
    // left and upper sides last, once nobody copies from them any more
    for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
      const n = M(i, j); if (n < 2) continue; const o = first[j * w1 + i], l = Math.max(1, M(i - 1, j)), u = Math.max(1, M(i, j - 1));
      if (l < n) straight(o, n + 1, n, l); if (u < n) straight(o, 1, n, u);
    }
    return { H, first, i0, j0, wide: w1 };
  }

  let of, lists;
  if (!lazy) { const all = lay(0, 0, nx, nz, () => {}); lists = [all.H, all.first, parts]; of = () => all; lo = hi = null; } // one row after the other, as in the file
  else {
    const cols = Math.ceil(nx / SQUARE), from = new Uint32Array(cols * nz), kept = new Map(); let last = null, lastKey = -1;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { if (i % SQUARE === 0) from[j * cols + i / SQUARE] = at; if (parts[j * nx + i] > 1) skip(parts[j * nx + i]); }
    of = (i, j) => {
      const a = Math.floor(i / SQUARE), b = Math.floor(j / SQUARE), key = b * cols + a; if (key === lastKey) return last;
      let S = kept.get(key); if (S) kept.delete(key); else { S = lay(a * SQUARE, b * SQUARE, Math.min(nx, (a + 1) * SQUARE), Math.min(nz, (b + 1) * SQUARE), (row) => { at = from[row * cols + a]; }); if (kept.size >= KEPT) kept.delete(kept.keys().next().value); }
      kept.set(key, S); lastKey = key; return (last = S);
    };
  }

  return {
    ...ground, lists,
    at(x, z) {
      const fx = (x - x0) / cell, fz = (z - z0) / cell, i = Math.floor(fx), j = Math.floor(fz), n = N(i, j); if (!(n > 1)) return ground.at(x, z);
      const { H, first, i0, j0, wide } = of(i, j), u = (fx - i) * n, v = (fz - j) * n, a = Math.min(n - 1, Math.floor(u)), b = Math.min(n - 1, Math.floor(v)), o = first[(j - j0) * wide + i - i0] + b * (n + 1) + a;
      return tri(H[o], H[o + 1], H[o + n + 1], H[o + n + 2], u - a, v - b);
    },
    near: { triangles, step: cell / 8, parts: (x, z) => N(Math.floor((x - x0) / cell), Math.floor((z - z0) / cell)) },
  };
}
