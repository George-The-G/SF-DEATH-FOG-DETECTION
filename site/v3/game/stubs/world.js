/* Made-up hill town in the shape of the real world API: a street grid on a smooth slope with solid blocks between streets.
   For building and testing before the San Francisco roads load. Everything is computed from a formula, so it is exact and tiny. */
import { sin, clamp, atan2 } from '../core/dmath.js';
import { hashStr, HASH0 } from '../core/hash.js';

const NX = 9, NZ = 13, BX = 100, BZ = 80, HALF = 5, WALL = 9.5; // streets each way, block size, half road width, wall distance from the centre line

/// Ground height of the made-up town: 80 m drop from north to south with rolling benches.
export function gridHeight(x, z) { const u = clamp(z, -200, (NZ - 1) * BZ + 200); return 90 - 0.085 * u + 2.2 * sin(u * 0.0393) + 1.5 * sin(x * 0.012); }

/// The town's street graph, in the contract's layout. lights = every second crossing has a signal, the rest are stops.
export function gridGraph() {
  const nNodes = NX * NZ, E = [], id = (i, j) => j * NX + i;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX - 1; i++) E.push([id(i, j), id(i + 1, j)]);
  for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX; i++) E.push([id(i, j), id(i, j + 1)]);
  const nEdges = E.length, STEP = 10;
  const g = { nNodes, nEdges, nodeX: new Float32Array(nNodes), nodeY: new Float32Array(nNodes), nodeZ: new Float32Array(nNodes), nodeR: new Float32Array(nNodes).fill(7.5), nodeCtl: new Uint8Array(nNodes),
    nodeOff: new Uint32Array(nNodes + 1), nodeEdge: new Uint32Array(nEdges * 2), edgeA: new Uint32Array(nEdges), edgeB: new Uint32Array(nEdges), edgeLen: new Float32Array(nEdges), edgeHalfW: new Float32Array(nEdges).fill(HALF),
    edgeClass: new Uint8Array(nEdges), edgeLanesF: new Uint8Array(nEdges).fill(1), edgeLanesB: new Uint8Array(nEdges).fill(1), edgeSpeed: new Float32Array(nEdges).fill(11.2), edgeStreet: new Uint16Array(nEdges), edgeFlags: new Uint8Array(nEdges) };
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const n = id(i, j); g.nodeX[n] = i * BX; g.nodeZ[n] = j * BZ; g.nodeY[n] = gridHeight(i * BX, j * BZ); g.nodeCtl[n] = (i + j) % 2 ? 1 : 2; }
  const po = [0], px = [], py = [], pz = [], ps = [], ho = [0], hs = [], hd = [], hk = [], inc = Array.from({ length: nNodes }, () => []);
  E.forEach(([a, b], e) => {
    g.edgeA[e] = a; g.edgeB[e] = b; inc[a].push(e); inc[b].push(e);
    const ax = g.nodeX[a], az = g.nodeZ[a], L = a + 1 === b ? BX : BZ, tx = a + 1 === b ? 1 : 0, tz = 1 - tx;
    g.edgeLen[e] = L; g.edgeStreet[e] = tx ? Math.floor(a / NX) : NZ + (a % NX);
    for (let s = 0; s <= L; s += STEP) { px.push(ax + tx * s); pz.push(az + tz * s); py.push(gridHeight(ax + tx * s, az + tz * s)); ps.push(s); }
    po.push(px.length);
    for (let s = 20; s <= L - 20; s += 15) for (const side of [-1, 1]) { hs.push(s); hd.push(side); hk.push(e % 7 === 0 ? 1 : 0); }
    ho.push(hs.length);
  });
  let o = 0;
  inc.forEach((list, n) => { // counter-clockwise seen from above (x east, z south): by angle of (dx, -dz)
    const ang = (e) => { const m = g.edgeA[e] === n ? g.edgeB[e] : g.edgeA[e]; return atan2(-(g.nodeZ[m] - g.nodeZ[n]), g.nodeX[m] - g.nodeX[n]); };
    list.sort((p, q) => ang(p) - ang(q)); for (const e of list) g.nodeEdge[o++] = e; g.nodeOff[n + 1] = o;
  });
  return Object.assign(g, { polyOff: Uint32Array.from(po), px: Float32Array.from(px), py: Float32Array.from(py), pz: Float32Array.from(pz), ps: Float32Array.from(ps),
    homeOff: Uint32Array.from(ho), homeS: Float32Array.from(hs), homeSide: Int8Array.from(hd), homeKind: Uint8Array.from(hk) });
}

/// Same shape as world/index.js loadWorld.
export async function loadWorld() { return { graph: gridGraph(), terrain: { at: gridHeight }, walls: null, wet: null, worldId: 'grid-' + hashStr(HASH0, 'grid1').toString(16) }; }

/// Same shape as world/index.js createWorld.
export function createWorld({ graph }) {
  const W = (NX - 1) * BX, H = (NZ - 1) * BZ, nE = (NX - 1) * NZ;
  /* nearest street line: horizontal streets run along x at z = j*BZ, vertical ones along z at x = i*BX */
  function line(x, z, hx, hz, o) {
    const j = clamp(Math.round(z / BZ), 0, NZ - 1), i = clamp(Math.round(x / BX), 0, NX - 1);
    const cx = clamp(x, 0, W), cz = clamp(z, 0, H), dxh = x - cx, dzh = z - j * BZ, dxv = x - i * BX, dzv = z - cz;
    const dh = Math.sqrt(dxh * dxh + dzh * dzh), dv = Math.sqrt(dxv * dxv + dzv * dzv);
    const horiz = dh + 7 * Math.abs(hz) < dv + 7 * Math.abs(hx) || (dh < dv && !hx && !hz);
    if (horiz) { const c = Math.min(NX - 2, Math.floor(cx / BX)); o.edge = j * (NX - 1) + c; o.s = cx - c * BX; o.x = cx; o.z = j * BZ; o.tx = hx < 0 ? -1 : 1; o.tz = 0; o.d = dh; o.lat = dzh * o.tx; }
    else { const c = Math.min(NZ - 2, Math.floor(cz / BZ)); o.edge = nE + c * NX + i; o.s = cz - c * BZ; o.x = i * BX; o.z = cz; o.tx = 0; o.tz = hz < 0 ? -1 : 1; o.d = dv; o.lat = -dxv * o.tz; }
    return o;
  }
  const q = {};
  return {
    graph, terrain: { at: gridHeight },
    surface(x, z, hx, hz, out) {
      line(x, z, hx || 0, hz || 0, q);
      const e = 0.5, gx = (gridHeight(x + e, z) - gridHeight(x - e, z)) / (2 * e), gz = (gridHeight(x, z + e) - gridHeight(x, z - e)) / (2 * e), l = Math.sqrt(gx * gx + 1 + gz * gz);
      const ni = Math.round(x / BX), nj = Math.round(z / BZ), dx = x - ni * BX, dz = z - nj * BZ;
      out.y = gridHeight(x, z); out.nx = -gx / l; out.ny = 1 / l; out.nz = -gz / l;
      out.onRoad = q.d <= HALF; out.edge = q.edge; out.s = q.s; out.lat = q.lat; out.halfW = HALF; out.tx = q.tx; out.tz = q.tz; out.grade = gx * q.tx + gz * q.tz;
      out.node = ni >= 0 && nj >= 0 && ni < NX && nj < NZ && dx * dx + dz * dz <= 56.25 ? nj * NX + ni : -1; out.wet = 0; return out;
    },
    collide(x, z, r, out) { // blocks are boxes set back WALL from every street; outside the town is a fence
      out.x = clamp(x, -WALL + r, W + WALL - r); out.z = clamp(z, -WALL + r, H + WALL - r); out.nx = out.x < x ? -1 : out.x > x ? 1 : 0; out.nz = out.z < z ? -1 : out.z > z ? 1 : 0;
      out.hits = out.nx || out.nz ? 1 : 0; out.wedged = false;
      const lx = out.x - BX * Math.floor(out.x / BX), lz = out.z - BZ * Math.floor(out.z / BZ), m = WALL - r;
      if (out.x > 0 && out.x < W && out.z > 0 && out.z < H && lx > m && lx < BX - m && lz > m && lz < BZ - m) {
        const a = lx - m, b = BX - m - lx, c = lz - m, d = BZ - m - lz, k = Math.min(a, b, c, d); out.hits++; out.nx = 0; out.nz = 0;
        if (k === a) { out.x -= a; out.nx = -1; } else if (k === b) { out.x += b; out.nx = 1; } else if (k === c) { out.z -= c; out.nz = -1; } else { out.z += d; out.nz = 1; }
      }
      return out;
    },
    nearestRoad(x, z, maxR = 400) { line(x, z, 0, 0, q); return q.d <= maxR ? { x: q.x, z: q.z, tx: q.tx, tz: q.tz, edge: q.edge, s: q.s } : null; },
    wetAt() { return 0; },
  };
}

/// A downhill run through the town with two turns.
export const gridRoutes = [{ id: 'grid-hill', name: 'Test hill', zone: 'grid', color: '#5ef2ff', drop_m: 75, poly: [[400, 0, 0], [400, 0, 400], [500, 0, 400], [500, 0, 880]] }];
