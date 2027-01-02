/* Building walls for collision, from site/v3/data/buildings.bin (format: microclimate/meshes.py). No DOM, no three.js, deterministic.
   The push-out rule is the viewer's (site/v3/skate.js), with angles from core/dmath.js and a height test so a street can pass under a building. */
import { sin, cos } from '../core/dmath.js';

const CELL = 32, REACH = 6; // REACH: largest radius a caller may use (m)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/// Parse buildings.bin into boxes (centre, half sizes, cos, sin) and outlines, scene metres.
export function parseWalls(buffer) {
  const dv = new DataView(buffer);
  if (dv.getUint32(0, true) !== 0x31444c42) throw new Error('bad buildings.bin');
  const nb = dv.getUint32(4, true), np = dv.getUint32(8, true), nv = dv.getUint32(12, true), xq = dv.getFloat32(16, true), hq = dv.getFloat32(20, true), wq = dv.getFloat32(24, true);
  let o = 28; const take = (T, n) => { const a = new T(buffer, o, n); o += Math.ceil(n * T.BYTES_PER_ELEMENT / 4) * 4; return a; };
  const cx = take(Uint16Array, nb), cn = take(Uint16Array, nb), bb = take(Uint16Array, nb), bh = take(Uint16Array, nb), bw = take(Uint8Array, nb), bd = take(Uint8Array, nb), ba = take(Uint8Array, nb);
  const pn = take(Uint8Array, np), pb = take(Uint16Array, np), ph = take(Uint16Array, np), pv = take(Uint16Array, nv * 2);
  const C = new Float64Array(256), S = new Float64Array(256); for (let a = 0; a < 256; a++) { C[a] = cos(a * 3.141592653589793 / 256); S[a] = sin(a * 3.141592653589793 / 256); }
  const n = nb + np, x = new Float32Array(nb), z = new Float32Array(nb), hw = new Float32Array(nb), hd = new Float32Array(nb), co = new Float32Array(nb), si = new Float32Array(nb), base = new Float32Array(n), top = new Float32Array(n);
  for (let i = 0; i < nb; i++) { x[i] = cx[i] * xq; z[i] = -cn[i] * xq; hw[i] = bw[i] * wq / 2; hd[i] = bd[i] * wq / 2; co[i] = C[ba[i]]; si[i] = S[ba[i]]; base[i] = bb[i] * hq; top[i] = (bb[i] + bh[i]) * hq; }
  const off = new Uint32Array(np + 1), vx = new Float32Array(nv), vz = new Float32Array(nv);
  for (let k = 0; k < np; k++) { off[k + 1] = off[k] + pn[k]; base[nb + k] = pb[k] * hq; top[nb + k] = (pb[k] + ph[k]) * hq; }
  for (let i = 0; i < nv; i++) { vx[i] = pv[i * 2] * xq; vz[i] = -pv[i * 2 + 1] * xq; }
  return { nb, np, x, z, hw, hd, co, si, off, vx, vz, base, top };
}

/// Stand every building on the ground that is drawn: base = mean ground under its corners, roof moved with it. Same rule as render/city.js.
export function groundWalls(W, ground) {
  const { nb, np, x, z, hw, hd, co, si, off, vx, vz } = W, base = new Float32Array(nb + np), top = new Float32Array(nb + np);
  for (let i = 0; i < nb + np; i++) {
    let sum = 0, n = 0;
    if (i < nb) for (let k = 0; k < 4; k++) { const u = k & 1 ? hw[i] : -hw[i], v = k & 2 ? hd[i] : -hd[i]; sum += ground(x[i] + u * co[i] + v * si[i], z[i] - u * si[i] + v * co[i]); n++; }
    else for (let k = off[i - nb]; k < off[i - nb + 1]; k++) { sum += ground(vx[k], vz[k]); n++; }
    base[i] = sum / n; top[i] = base[i] + W.top[i] - W.base[i];
  }
  return { ...W, base, top };
}

/// Collision over parsed walls. passages: indices of buildings that stand across a street's middle and must not block it.
/// piece: only some squares of the grid that all the walls would have, for createNearWalls(): { x0, z0, i0, j0, nx, nz }.
export function createWalls(W, passages = null, piece = null) {
  const { nb, np, x, z, hw, hd, co, si, off, vx, vz, base, top } = W, n = nb + np, box = new Float32Array(n * 4);
  const skip = new Uint8Array(n); if (passages) for (let i = 0; i < passages.length; i++) skip[passages[i]] = 1;
  let x0 = 1e18, x1 = -1e18, z0 = 1e18, z1 = -1e18;
  for (let i = 0; i < n; i++) {
    let a, b, c, d;
    if (i < nb) { const ex = Math.abs(hw[i] * co[i]) + Math.abs(hd[i] * si[i]), ez = Math.abs(hw[i] * si[i]) + Math.abs(hd[i] * co[i]); a = x[i] - ex; b = x[i] + ex; c = z[i] - ez; d = z[i] + ez; }
    else { a = c = 1e18; b = d = -1e18; for (let k = off[i - nb]; k < off[i - nb + 1]; k++) { a = Math.min(a, vx[k]); b = Math.max(b, vx[k]); c = Math.min(c, vz[k]); d = Math.max(d, vz[k]); } }
    box[i * 4] = a; box[i * 4 + 1] = b; box[i * 4 + 2] = c; box[i * 4 + 3] = d; x0 = Math.min(x0, a); x1 = Math.max(x1, b); z0 = Math.min(z0, c); z1 = Math.max(z1, d);
  }
  x0 -= REACH; z0 -= REACH; if (piece) ({ x0, z0 } = piece); const { i0, j0, nx, nz } = piece || { i0: 0, j0: 0, nx: n ? Math.ceil((x1 + REACH - x0) / CELL) + 1 : 0, nz: n ? Math.ceil((z1 + REACH - z0) / CELL) + 1 : 0 };
  const walk = (add) => { for (let i = 0; i < n; i++) { if (skip[i]) continue;
    const l = piece ? 0 : -Infinity, right = piece ? nx - 1 : Infinity, low = piece ? nz - 1 : Infinity;
    for (let j = Math.max(l, Math.floor((box[i * 4 + 2] - REACH - z0) / CELL) - j0); j <= Math.min(low, Math.floor((box[i * 4 + 3] + REACH - z0) / CELL) - j0); j++) for (let k = Math.max(l, Math.floor((box[i * 4] - REACH - x0) / CELL) - i0); k <= Math.min(right, Math.floor((box[i * 4 + 1] + REACH - x0) / CELL) - i0); k++) add(j * nx + k, i); } };
  const go = new Uint32Array(nx * nz + 1); walk((c) => { go[c + 1]++; }); for (let c = 0; c < nx * nz; c++) go[c + 1] += go[c];
  const items = new Uint32Array(go[nx * nz]), fill = go.slice(); walk((c, i) => { items[fill[c]++] = i; });
  const cell = (px, pz) => { const i = Math.floor((px - x0) / CELL) - i0, j = Math.floor((pz - z0) / CELL) - j0; return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i; };

  /// Way out of outline k for a point: true if inside. Leaves the nearest wall point offset in ex, ez.
  let ex = 0, ez = 0;
  function outline(k, px, pz) {
    let best = 1e18, inside = false; const a = off[k], b = off[k + 1];
    for (let i = a, j = b - 1; i < b; j = i++) {
      const ax = vx[j], az = vz[j], bx = vx[i], bz = vz[i];
      if ((az > pz) !== (bz > pz) && px < (bx - ax) * (pz - az) / (bz - az) + ax) inside = !inside;
      const ux = bx - ax, uz = bz - az, t = clamp(((px - ax) * ux + (pz - az) * uz) / (ux * ux + uz * uz || 1), 0, 1), qx = px - ax - t * ux, qz = pz - az - t * uz, d2 = qx * qx + qz * qz;
      if (d2 < best) { best = d2; ex = qx; ez = qz; }
    }
    return inside;
  }

  /// Push a circle out of the buildings at its place, once each. Returns whether it moved.
  function push(out, r, y) {
    const c = cell(out.x, out.z); if (c < 0) return false;
    let moved = false;
    for (let q = go[c]; q < go[c + 1]; q++) {
      const i = items[q];
      if (out.x < box[i * 4] - r || out.x > box[i * 4 + 1] + r || out.z < box[i * 4 + 2] - r || out.z > box[i * 4 + 3] + r) continue;
      if (y !== undefined && base[i] > y + 3) continue;
      let ax, az, pen;
      if (i < nb) {
        const dx = out.x - x[i], dz = out.z - z[i], lx = dx * co[i] - dz * si[i], lz = dx * si[i] + dz * co[i];
        const kx = lx - clamp(lx, -hw[i], hw[i]), kz = lz - clamp(lz, -hd[i], hd[i]), d2 = kx * kx + kz * kz;
        if (d2 >= r * r) continue;
        let ux, uz;
        if (d2 > 1e-9) { const d = Math.sqrt(d2); ux = kx / d; uz = kz / d; pen = r - d; }
        else { const ox = hw[i] - Math.abs(lx), oz = hd[i] - Math.abs(lz); if (ox < oz) { ux = lx < 0 ? -1 : 1; uz = 0; pen = ox + r; } else { ux = 0; uz = lz < 0 ? -1 : 1; pen = oz + r; } }
        ax = ux * co[i] + uz * si[i]; az = -ux * si[i] + uz * co[i];
      } else {
        const inside = outline(i - nb, out.x, out.z), d = Math.sqrt(ex * ex + ez * ez);
        if (!inside && d >= r) continue;
        if (d > 1e-6) { ax = ex / d; az = ez / d; } else { ax = 1; az = 0; }
        if (inside) { ax = -ax; az = -az; pen = d + r; } else pen = r - d;
      }
      if (pen < 1e-7) continue;
      out.x += ax * pen; out.z += az * pen; out.nx += ax; out.nz += az; out.hits++; moved = true;
    }
    return moved;
  }

  /// Height of the tallest roof over a point (true metres), or -Infinity.
  function roof(px, pz) {
    const c = cell(px, pz); let t = -Infinity; if (c < 0) return t;
    for (let q = go[c]; q < go[c + 1]; q++) {
      const i = items[q]; if (top[i] <= t || px < box[i * 4] || px > box[i * 4 + 1] || pz < box[i * 4 + 2] || pz > box[i * 4 + 3]) continue;
      if (i < nb) { const dx = px - x[i], dz = pz - z[i]; if (Math.abs(dx * co[i] - dz * si[i]) <= hw[i] && Math.abs(dx * si[i] + dz * co[i]) <= hd[i]) t = top[i]; } else if (outline(i - nb, px, pz)) t = top[i];
    }
    return t;
  }
  const own = { push, roof, n, lists: [box, go, items] }, here = () => own; own.collide = (px, pz, r, out, y) => pushOut(here, px, pz, r, out, y); return own;
}

/// Push a circle out of buildings. at(x, z): the walls of that place. y is optional: with it, buildings that start more than 3 m above y are passed under.
function pushOut(at, px, pz, r, out, y) {
  out.x = px; out.z = pz; out.nx = 0; out.nz = 0; out.hits = 0; out.wedged = false; r = Math.min(r, REACH);
  for (let it = 0; it < 4; it++) { if (!at(out.x, out.z).push(out, r, y)) break; if (it === 3) out.wedged = true; }
  const l = Math.sqrt(out.nx * out.nx + out.nz * out.nz); if (l > 1e-9) { out.nx /= l; out.nz /= l; }
  return out;
}

const PIECE = 8, KEPT = 24; // squares of the grid (CELL) along the side of a piece; and how many pieces are kept, the ones used last
/** The same walls, made only where somebody asks: for a server, which has little memory. find(x0, x1, z0, z1) -> every building that reaches into that box, in the order of the file,
    without the passages, in the form of parseWalls(). x0, z0: the least x and z that any building has, passages too: the grid begins there, and which walls push first depends on it. Answers exactly as createWalls() over all of them does: tests_js/game/online_city.test.mjs. */
export function createNearWalls({ find, x0: left, z0: top }, ground = null) {
  const x0 = left - REACH, z0 = top - REACH, kept = new Map(); let last = null, lastKey = NaN;
  function at(x, z) {
    const i = Math.floor(Math.floor((x - x0) / CELL) / PIECE), j = Math.floor(Math.floor((z - z0) / CELL) / PIECE), key = i * 65536 + j; if (key === lastKey) return last;
    let w = kept.get(key); if (w) kept.delete(key); else { const s = PIECE * CELL, m = REACH + 1, W = find(x0 + i * s - m, x0 + (i + 1) * s + m, z0 + j * s - m, z0 + (j + 1) * s + m); w = createWalls(ground ? groundWalls(W, ground) : W, null, { x0, z0, i0: i * PIECE, j0: j * PIECE, nx: PIECE, nz: PIECE }); if (kept.size >= KEPT) kept.delete(kept.keys().next().value); }
    kept.set(key, w); lastKey = key; return (last = w);
  }
  return { collide: (px, pz, r, out, y) => pushOut(at, px, pz, r, out, y), roof: (px, pz) => at(px, pz).roof(px, pz) };
}
