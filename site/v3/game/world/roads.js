/* Street graph and street surface. No DOM, no three.js, and only maths that every device rounds the same way.
   Reads data/roads.bin (written by tools/game/build_roads.py). Heights are true metres.

   Surface model: each street is a ribbon of quads between kerb lines that meet exactly at bends; each junction is a flat, tilted
   pad (a disc of radius nodeR) that its streets already lie on, so street and pad agree wherever both cover a point. Where two
   ribbons overlap away from a pad (sharp forks, twin roadways) their heights are mixed by how far inside each one the point is. */

import { cutRuns, fitRuns, runsId } from './runs.js';
import { endsId, withEnds } from './ends.js';
import { RUNS } from '../data/runs.js';

const CELL = 16, SIDE = 3, FADE = 2, REACH = SIDE + FADE; // sidewalk width, then the blend down to the ground (m)
export const SIDEWALK_M = SIDE, KERB_M = 0.11;               // and how much higher than the street the sidewalk is (m)
export const MOST_W = 5.9;                                // the widest sidewalk that beside() takes (m): the look-up squares reach no farther
const LEVEL = 1.6;                                        // surfaces further apart than this in height are different levels
const TYPES = { i4: Int32Array, u4: Uint32Array, u2: Uint16Array, i2: Int16Array, u1: Uint8Array, i1: Int8Array };

// @sec: file
/// Parse roads.bin into the graph of CONTRACTS.md section 4, plus pads, banks, arms and wetness columns.
export function parseRoads(buffer) {
  const dv = new DataView(buffer);
  if (dv.getUint32(0, true) !== 0x31524644) throw new Error('bad roads.bin');
  const hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, hl))), base = 8 + hl;
  if (head.v !== 1) throw new Error(`roads.bin version ${head.v}`);
  const R = {};
  for (const [name, t, off, n] of head.arrays) R[name] = new TYPES[t](buffer, base + off, n);
  const own = (a) => a && a.slice(); // what the graph keeps is copied, or the whole file (3.6 MB) would stay in memory for it
  const nNodes = R.nodeX.length, nEdges = R.edgeA.length, { xzQ, yQ, bankQ } = head;
  const f32 = (src, q) => { const o = new Float32Array(src.length); for (let i = 0; i < o.length; i++) o[i] = src[i] * q; return o; };
  const csr = (cnt) => { const o = new Uint32Array(cnt.length + 1); for (let i = 0; i < cnt.length; i++) o[i + 1] = o[i] + cnt[i]; return o; };
  const polyOff = csr(R.edgePts), nP = polyOff[nEdges];
  const px = new Float32Array(nP), py = new Float32Array(nP), pz = new Float32Array(nP), ps = new Float32Array(nP), edgeLen = new Float32Array(nEdges);
  for (let e = 0, d = 0; e < nEdges; e++) {
    const a = R.edgeA[e]; let x = R.nodeX[a], y = R.nodeY[a], z = R.nodeZ[a], s = 0, p = polyOff[e];
    px[p] = x * xzQ; py[p] = y * yQ; pz[p] = z * xzQ;
    for (p++; p < polyOff[e + 1]; p++, d++) {
      const dx = R.dx[d], dz = R.dz[d]; x += dx; z += dz; y += R.dy[d]; s += Math.sqrt(dx * dx + dz * dz) * xzQ;
      px[p] = x * xzQ; py[p] = y * yQ; pz[p] = z * xzQ; ps[p] = s;
    }
    edgeLen[e] = s;
  }
  const homeOff = csr(R.homeN), nH = homeOff[nEdges], homeS = new Float32Array(nH), homeSide = new Int8Array(nH), homeKind = new Uint8Array(nH);
  for (let e = 0; e < nEdges; e++) for (let h = homeOff[e]; h < homeOff[e + 1]; h++) {
    homeS[h] = R.homeS[h] * edgeLen[e] / 255; homeSide[h] = R.homeBits[h] & 1 ? 1 : -1; homeKind[h] = R.homeBits[h] >> 1;
  }
  const lanesF = new Uint8Array(nEdges), lanesB = new Uint8Array(nEdges), speed = new Float32Array(nEdges);
  for (let e = 0; e < nEdges; e++) { lanesF[e] = R.edgeLanes[e] & 15; lanesB[e] = R.edgeLanes[e] >> 4; speed[e] = R.edgeMph[e] * 0.44704; }
  const wetOff = csr(R.wetN), wetCol = new Uint32Array(wetOff[nEdges]);
  for (let i = 0; i < wetCol.length; i++) wetCol[i] = R.wet0[i] | R.wet1[i] << 8 | R.wet2[i] << 16;
  return {
    nNodes, nEdges, nodeX: f32(R.nodeX, xzQ), nodeY: f32(R.nodeY, yQ), nodeZ: f32(R.nodeZ, xzQ), nodeR: f32(R.nodeR, 0.01),
    nodeGx: f32(R.nodeGx, 1e-5), nodeGz: f32(R.nodeGz, 1e-5), nodeGroup: own(R.nodeGroup), nodeCtl: own(R.nodeCtl),
    nodeOff: csr(R.nodeDeg), nodeEdge: own(R.nodeEdge), nodeArm: own(R.nodeArm),
    edgeA: own(R.edgeA), edgeB: own(R.edgeB), edgeLen, edgeHalfW: f32(R.edgeHalfW, 0.01), edgeClass: own(R.edgeClass), edgeLanesF: lanesF, edgeLanesB: lanesB,
    edgeSpeed: speed, edgeStreet: own(R.edgeStreet), edgeFlags: own(R.edgeFlags),
    polyOff, px, py, pz, ps, pbank: f32(R.bank, bankQ),
    homeOff, homeS, homeSide, homeKind, wetOff, wetCol, nWet: head.nWet, passages: own(R.passages),
  };
}

const loaded = new Map();
/// The streets of the city (or a custom track at dataDir): graph, metadata, and runs. Read once per URL, unless keep is false. base is the URL of site/v3/.
export function loadStreets({ base = './', dataDir = 'game/data/', read = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.arrayBuffer(); }, keep = true } = {}) {
  const dir = dataDir.endsWith('/') ? dataDir : `${dataDir}/`;
  const key = (typeof location === 'object' ? new URL(base || './', location.href).href : String(base)) + '|' + dir;
  if (keep && loaded.has(key)) return loaded.get(key);
  const get = (f) => read(typeof base === 'string' ? base + f : new URL(f, base).href), json = (f) => get(f).then((b) => JSON.parse(new TextDecoder().decode(b)));
  const names = dir === 'game/data/' ? ['game/data/roads.bin', 'game/data/roads.json', 'game/data/routes.json'] : [`${dir}roads.bin`, `${dir}roads.json`, `${dir}routes.json`]; // the city's in full, so that a release gives them their version (live_ci/stamp_version.py)
  const p = Promise.all([get(names[0]), json(names[1]), json(names[2])]).then(([bin, meta, runs]) => {
    const graph = parseRoads(bin); graph.streets = meta.streets; graph.tiles = meta.tiles; const moved = dir === 'game/data/' ? endsId() : null; if (dir === 'game/data/') { const now = withEnds(graph, runs.routes, RUNS); runs = { routes: now.routes, runs: fitRuns(now.routes, now.runs) }; } // the city's, on whichever of its streets are played
    if (!runs.runs) return { graph, meta, routes: runs.routes };
    return { graph, meta: { ...meta, worldId: meta.worldId + runsId(moved ? [runs.runs, moved] : runs.runs) }, routes: [...runs.routes, ...cutRuns(graph, runs)] }; // a level with checkpoints
  });
  if (keep) { loaded.set(key, p); p.catch(() => loaded.delete(key)); } return p;
}

/// Sideways vectors at every centre-line point: to the right of A to B, stretched at bends. Same rule as miters() in roadshape.py.
export function miters(graph) {
  const { nEdges, polyOff, px, pz } = graph, n = polyOff[nEdges], mx = new Float32Array(n), mz = new Float32Array(n);
  for (let e = 0; e < nEdges; e++) {
    let ux = 0, uz = 0;
    for (let p = polyOff[e], q = polyOff[e + 1] - 1; p <= q; p++) {
      let vx = ux, vz = uz;
      if (p < q) { const dx = px[p + 1] - px[p], dz = pz[p + 1] - pz[p], l = Math.sqrt(dx * dx + dz * dz) || 1; vx = -dz / l; vz = dx / l; }
      if (p === polyOff[e] || p === q) { mx[p] = vx; mz[p] = vz; } else {
        const sx = ux + vx, sz = uz + vz, k = 2 / Math.max(0.5, sx * sx + sz * sz); mx[p] = sx * k; mz[p] = sz * k;
      }
      ux = vx; uz = vz;
    }
  }
  return { mx, mz };
}

// @sec: grid
/// Lists of segments and pads that can matter to a point, by 16 m cell. A street's points lie as little as 1.5 m apart, so a cell has many segments in a row: they are kept as runs, the first in the lower
/// 21 bits and how many more in the upper 11. Read one after the other they are the same list in the same order (3 MB for the whole city instead of 13). Cell c has the runs from start(c) to start(c + 1).
const ID = 21, IDS = (1 << ID) - 1, RUN = (1 << 32 - ID) - 1;
function buildGrid(g) {
  const { nEdges, nNodes, polyOff, px, pz, edgeHalfW, nodeX, nodeZ, nodeR } = g, nP = polyOff[nEdges];
  let x0 = 1e18, x1 = -1e18, z0 = 1e18, z1 = -1e18;
  for (let i = 0; i < nP; i++) { x0 = Math.min(x0, px[i]); x1 = Math.max(x1, px[i]); z0 = Math.min(z0, pz[i]); z1 = Math.max(z1, pz[i]); }
  x0 = Math.floor(x0) - 40; z0 = Math.floor(z0) - 40;
  const nx = Math.ceil((x1 + 40 - x0) / CELL), nz = Math.ceil((z1 + 40 - z0) / CELL), segEdge = new Uint16Array(nP);
  for (let e = 0; e < nEdges; e++) for (let p = polyOff[e]; p < polyOff[e + 1]; p++) segEdge[p] = e;
  const walk = (add) => {
    for (let e = 0; e < nEdges; e++) {
      const w = (edgeHalfW[e] + REACH) * 1.45;
      for (let p = polyOff[e]; p < polyOff[e + 1] - 1; p++) {
        const ax = px[p], az = pz[p], dx = px[p + 1] - ax, dz = pz[p + 1] - az, L2 = dx * dx + dz * dz || 1e-9;
        const i0 = Math.floor((Math.min(ax, ax + dx) - w - x0) / CELL), i1 = Math.floor((Math.max(ax, ax + dx) + w - x0) / CELL);
        const j0 = Math.floor((Math.min(az, az + dz) - w - z0) / CELL), j1 = Math.floor((Math.max(az, az + dz) + w - z0) / CELL), lim = w + CELL * 0.71;
        for (let j = Math.max(0, j0); j <= j1 && j < nz; j++) for (let i = Math.max(0, i0); i <= i1 && i < nx; i++) {
          const cx = x0 + (i + 0.5) * CELL - ax, cz = z0 + (j + 0.5) * CELL - az, t = Math.min(1, Math.max(0, (cx * dx + cz * dz) / L2)), ex = cx - t * dx, ez = cz - t * dz;
          if (ex * ex + ez * ez <= lim * lim) add(j * nx + i, p);
        }
      }
    }
    for (let n = 0; n < nNodes; n++) {
      const w = nodeR[n] + MOST_W + FADE;
      for (let j = Math.max(0, Math.floor((nodeZ[n] - w - z0) / CELL)); j <= Math.floor((nodeZ[n] + w - z0) / CELL) && j < nz; j++)
        for (let i = Math.max(0, Math.floor((nodeX[n] - w - x0) / CELL)); i <= Math.floor((nodeX[n] + w - x0) / CELL) && i < nx; i++) add(j * nx + i, nP + n);
    }
  };
  if (nP + nNodes > IDS) throw new Error('too many street points');
  const off = new Uint32Array(nx * nz + 1), last = new Uint32Array(nx * nz).fill(0xffffffff), more = (c, id) => { const on = last[c] === id - 1 && (id & RUN) !== 0; last[c] = id; return on; }; // the next one of the run before
  walk((c, id) => { if (!more(c, id)) off[c + 1]++; });
  for (let c = 0; c < nx * nz; c++) off[c + 1] += off[c];
  const items = new Uint32Array(off[nx * nz]), fill = off.slice(); last.fill(0xffffffff);
  walk((c, id) => { if (more(c, id)) items[fill[c] - 1] += IDS + 1; else items[fill[c]++] = id; });
  const base = new Uint32Array((nx * nz >> 6) + 1), rest = new Uint16Array(nx * nz + 1); for (let c = 0; c <= nx * nz; c++) { if (!(c & 63)) base[c >> 6] = off[c]; rest[c] = off[c] - base[c >> 6]; if (off[c] - base[c >> 6] > 65535) throw new Error('too many streets in one place'); }
  return { x0, z0, nx, nz, base, rest, items, nP, segEdge };
}
/* apart from buildGrid, so that nothing which that needed only for a while stays with it */
function readGrid({ base, rest, ...grid }, ps) {
  const { items, nP, segEdge } = grid, start = (c) => base[c >> 6] + rest[c];
  return { ...grid, lists: [base, rest, ps], start, /** How many metres of street e are in cell c, Infinity if there is anything else. */ only(c, e) {
    const a = start(c), b = start(c + 1); if (a === b) return 0; for (let k = a; k < b; k++) { const p = items[k] & IDS; if (p >= nP || segEdge[p] !== e) return Infinity; } // a run is never of two streets
    const r = items[b - 1]; return ps[(r & IDS) + (r >>> ID) + 1] - ps[items[a] & IDS];
  }, /** fn(p, e) for every segment p to p + 1 of a street e in cell c. */ each(c, fn) { for (let k = start(c), k1 = start(c + 1); k < k1; k++) { const r = items[k]; for (let p = r & IDS, end = p + (r >>> ID); p <= end && p < nP; p++) fn(p, segEdge[p]); } } };
}

// @sec: junction outline
/// Test of how far a point is inside a junction. The pad is a disc, cut back to the kerb on sides where no street joins (the flat side of a T).
export function createPads(g) {
  const { nNodes, nodeOff, nodeEdge, nodeX, nodeZ, nodeR, edgeA, edgeHalfW, polyOff, px, pz, ps } = g, first = new Int32Array(nNodes + 1), cuts = [];
  for (let n = 0; n < nNodes; n++) {
    first[n] = cuts.length / 6; const k0 = nodeOff[n], m = nodeOff[n + 1] - k0, D = [];
    for (let k = 0; k < m; k++) { // direction of each arm about 9 m out
      const e = nodeEdge[k0 + k], a = edgeA[e] === n, s = Math.min(9, g.edgeLen[e]); let i = a ? polyOff[e] : polyOff[e + 1] - 1; const d = a ? 1 : -1, o = i;
      while (Math.abs(ps[i] - ps[o]) < s && i + d >= polyOff[e] && i + d < polyOff[e + 1]) i += d;
      const x = px[i] - nodeX[n], z = pz[i] - nodeZ[n], l = Math.sqrt(x * x + z * z) || 1; D.push([x / l, z / l, edgeHalfW[e]]);
    }
    if (m < 2) continue;
    for (let k = 0; k < m; k++) { // arms run counter-clockwise from above, which is falling angle in (x, z)
      const a = D[k], b = D[(k + 1) % m], cr = a[0] * b[1] - a[1] * b[0], dt = a[0] * b[0] + a[1] * b[1];
      if (dt < -0.87 || cr > 0) cuts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    }
  }
  first[nNodes] = cuts.length / 6; const C = Float32Array.from(cuts);
  /// Metres inside the pad's edge (negative outside) for an offset from node n.
  const inside = (n, dx, dz) => {
    const r = Math.sqrt(dx * dx + dz * dz); let q = nodeR[n] - r;
    for (let c = first[n] * 6; c < first[n + 1] * 6; c += 6) {
      const ax = C[c], az = C[c + 1], bx = C[c + 3], bz = C[c + 4], ca = ax * dz - az * dx, cb = bx * dz - bz * dx, ab = ax * bz - az * bx;
      const within = ab <= 0 ? ca <= 0 && cb >= 0 : ca <= 0 || cb >= 0; if (!within) continue; // between arm a and arm b
      const da = ax * dx + az * dz > 0 ? Math.abs(ca) : r, db = bx * dx + bz * dz > 0 ? Math.abs(cb) : r;
      q = Math.min(q, Math.max(C[c + 2] - da, C[c + 5] - db));
    }
    return q;
  };
  return { inside, open: (n, dx, dz) => inside(n, dx, dz) >= nodeR[n] - Math.sqrt(dx * dx + dz * dz) - 1e-6 };
}

// @sec: surface
const MAXC = 64;
/// Street queries over a parsed graph. side: width at the street's height beside it, fade: the blend down to the ground after that (at most SIDE and FADE).
export function createRoadSurface(graph, { side = SIDE, fade = FADE } = {}) {
  let reach = side + fade, wide = null; // wide: each street's own width of sidewalk, 2 a street (left, right), once beside() gave it
  const g = graph, { polyOff, px, py, pz, ps, pbank, edgeHalfW, edgeLen, edgeA, edgeB, nodeX, nodeY, nodeZ, nodeR, nodeGx, nodeGz } = g;
  const { mx, mz } = miters(g), grid = readGrid(buildGrid(g), ps), pads = createPads(g), { x0, z0, nx, nz, start, items, nP, segEdge } = grid;
  // candidates of the current query: edge or -1 - node, position, height, its slope, distance inside the kerb, end taper
  const cE = new Int32Array(MAXC), cS = new Float64Array(MAXC), cL = new Float64Array(MAXC), cY = new Float64Array(MAXC), cGx = new Float64Array(MAXC), cGz = new Float64Array(MAXC);
  const cQ = new Float64Array(MAXC), cT = new Float64Array(MAXC), cTx = new Float64Array(MAXC), cTz = new Float64Array(MAXC);
  let n = 0;

  function collect(x, z) {
    n = 0;
    const ci = Math.floor((x - x0) / CELL), cj = Math.floor((z - z0) / CELL);
    if (ci < 0 || cj < 0 || ci >= nx || cj >= nz) return;
    const c = cj * nx + ci;
    let lastE = -1, lastAt = -1, lastLoose = false;
    for (let k = start(c), k1 = start(c + 1), p = 0, end = 0; ; p++) {
      if (p >= end) { if (!(k < k1)) break; const r = items[k++]; p = r & IDS; end = p + (r >>> ID) + 1; } // written like this it also ends for a place that is not a number
      if (p >= nP) {
        const v = p - nP, dx = x - nodeX[v], dz = z - nodeZ[v], q = pads.inside(v, dx, dz);
        if (q <= -reach || n >= MAXC) continue;
        cE[n] = -1 - v; cY[n] = nodeY[v] + nodeGx[v] * dx + nodeGz[v] * dz; cGx[n] = nodeGx[v]; cGz[n] = nodeGz[v]; cQ[n] = q; cT[n] = 1; n++;
        continue;
      }
      const e = segEdge[p], lim = edgeHalfW[e] + reach, ax = px[p], az = pz[p], dx = px[p + 1] - ax, dz = pz[p + 1] - az, wx = x - ax, wz = z - az;
      const ex = mx[p + 1] - mx[p], ez = mz[p + 1] - mz[p];
      // the point lies on the kerb-to-kerb line at u: cross(w - u d, m + u e) = 0
      const A = dz * ex - dx * ez, B = wx * ez - wz * ex - (dx * mz[p] - dz * mx[p]), C = wx * mz[p] - wz * mx[p];
      let u = -1;
      if (Math.abs(A) < 1e-9 * Math.abs(B)) u = -C / B;
      else { const D = B * B - 4 * A * C; if (D >= 0) { const r = Math.sqrt(D), h = B < 0 ? B - r : B + r; u = -2 * C / h; } }
      let lat, al, loose = false;
      if (u >= -1e-7 && u <= 1 + 1e-7) {
        u = Math.min(1, Math.max(0, u));
        const kx = mx[p] + u * ex, kz = mz[p] + u * ez; lat = ((wx - u * dx) * kx + (wz - u * dz) * kz) / (kx * kx + kz * kz); al = Math.abs(lat);
        if (al >= lim) continue;
      } else { // inside of a tight bend, where the kerb line folds over itself: plain closest point, used only if no ribbon quad of this street covers us
        const L2 = dx * dx + dz * dz; u = Math.min(1, Math.max(0, (wx * dx + wz * dz) / L2));
        const qx = wx - u * dx, qz = wz - u * dz; al = Math.sqrt(qx * qx + qz * qz); if (al >= edgeHalfW[e]) continue;
        lat = dx * wz - dz * wx < 0 ? -al : al; loose = true;
      }
      let at = n;
      if (e === lastE) { if (loose !== lastLoose ? loose : al >= Math.abs(cL[lastAt])) continue; at = lastAt; } else if (n >= MAXC) continue; else n++;
      lastE = e; lastAt = at; lastLoose = loose;
      const s0 = ps[p], L = ps[p + 1] - s0 || 1e-6, s = s0 + u * L, bank = pbank[p] + u * (pbank[p + 1] - pbank[p]);
      const tx = dx / L, tz = dz / L, gr = (py[p + 1] - py[p] + lat * (pbank[p + 1] - pbank[p])) / L;
      cE[at] = e; cS[at] = s; cL[at] = lat; cY[at] = py[p] + u * (py[p + 1] - py[p]) + lat * bank;
      cTx[at] = tx; cTz[at] = tz; cGx[at] = tx * gr - tz * bank; cGz[at] = tz * gr + tx * bank;
      cQ[at] = edgeHalfW[e] - al;
      // an arm fades out toward its node, where the pad takes over
      const ra = Math.min(2, nodeR[edgeA[e]]), rb = Math.min(2, nodeR[edgeB[e]]);
      cT[at] = Math.min(1, s / ra, (edgeLen[e] - s) / rb);
    }
  }

  const O = { found: false, past: 0, side: 0, w: 0, y: 0, gx: 0, gz: 0, edge: -1, node: -1, s: 0, lat: 0, tx: 1, tz: 0, grade: 0, onRoad: false };
  /// Mixed street height at a point. w is 1 on the street and its sidewalk and falls to 0 over the next metres (fade).
  function at(x, z, hx, hz, yHint) {
    collect(x, z);
    O.found = false; O.past = Infinity; O.side = 0; O.w = 0; O.edge = -1; O.node = -1; O.onRoad = false; O.y = 0; O.gx = 0; O.gz = 0; O.s = 0; O.lat = 0; O.tx = 1; O.tz = 0; O.grade = 0;
    if (!n) return O;
    // which street is meant: nearest the middle, along the heading, on the level we are on
    const hl = Math.sqrt(hx * hx + hz * hz), have = hl > 1e-6, hint = yHint === yHint && yHint !== undefined && yHint !== null;
    let best = -1, bs = 1e18, lead = -1, ls = 1e18;
    for (let i = 0; i < n; i++) {
      const away = cQ[i] < 0 ? -cQ[i] : 0, lev = hint ? Math.max(0, Math.abs(cY[i] - yHint) - 0.8) * 20 : 0;
      if (cE[i] < 0) { const sc = away * 3 + lev + 2; if (sc < ls) { ls = sc; lead = i; } continue; }
      const turn = have ? 8 * (1 - Math.abs(cTx[i] * hx + cTz[i] * hz) / hl) : 0;
      const sc = away * 3 + Math.abs(cL[i]) * 0.5 + lev + turn;
      if (sc < bs) { bs = sc; best = i; }
      if (sc < ls) { ls = sc; lead = i; }
    }
    const y0 = cY[lead];
    let cw = 0, cy = 0, cgx = 0, cgz = 0, cover = 0, sw = 0, sy = 0, sgx = 0, sgz = 0, w = 0, node = -1, nq = 0;
    for (let i = 0; i < n; i++) {
      const lv = Math.abs(cY[i] - y0); if (lv >= LEVEL) continue;
      const lf = Math.min(1, (LEVEL - lv) * 2), t = Math.max(0, cT[i]), q = cQ[i], k = Math.min(1, Math.max(0, q)) * t * lf, far = !wide ? reach : (cE[i] < 0 ? nodes[-1 - cE[i]] : wide[cE[i] * 2 + (cL[i] > 0 ? 1 : 0)]) + fade;
      if (k > 0) { cw += k; cy += k * cY[i]; cgx += k * cGx[i]; cgz += k * cGz[i]; if (k > cover) cover = k; }
      const o = Math.min(1, Math.max(0, (q + far) / fade)), m = Math.min(1, Math.max(0, (q + far) / far)) * t * lf;
      if (m > 0) { sw += m; sy += m * cY[i]; sgx += m * cGx[i]; sgz += m * cGz[i]; }
      if (o * lf * t > w) w = o * lf * t;
      if (q > 0 && cE[i] < 0 && (node < 0 || q > nq)) { node = -1 - cE[i]; nq = q; }
      if (q >= 0) O.onRoad = true; if (-q < O.past) O.past = Math.max(0, -q); // past: how far beside the nearest street or junction (m)
    }
    if (sw <= 0) return O;
    O.found = true; O.w = w; O.node = node;
    const a = cw > 0 ? cover : 0, ia = cw > 0 ? a / cw : 0, ib = (1 - a) / sw;
    O.y = cy * ia + sy * ib; O.gx = cgx * ia + sgx * ib; O.gz = cgz * ia + sgz * ib;
    if (best >= 0) {
      let sg = 1; if (have && cTx[best] * hx + cTz[best] * hz < 0) sg = -1;
      const l = Math.sqrt(cTx[best] * cTx[best] + cTz[best] * cTz[best]) || 1;
      O.edge = cE[best]; O.s = cS[best]; O.lat = cL[best] * sg; O.side = -cQ[best] <= O.past + 0.01 ? (cL[best] < 0 ? -1 : 1) : 0; /* which side of A to B; 0: beside a junction, not a street */ O.tx = cTx[best] * sg / l; O.tz = cTz[best] * sg / l;
    } else { // beyond the end of a dead-end street: the pad only
      const v = -1 - cE[lead], e = g.nodeEdge[g.nodeOff[v]], atA = edgeA[e] === v, p = atA ? polyOff[e] : polyOff[e + 1] - 2;
      let tx = px[p + 1] - px[p], tz = pz[p + 1] - pz[p]; const l = Math.sqrt(tx * tx + tz * tz) || 1; tx /= l; tz /= l;
      if (have && tx * hx + tz * hz < 0) { tx = -tx; tz = -tz; }
      O.edge = e; O.s = atA ? 0 : edgeLen[e]; O.tx = tx; O.tz = tz; O.lat = (z - nodeZ[v]) * tx - (x - nodeX[v]) * tz;
    }
    O.grade = O.gx * O.tx + O.gz * O.tz;
    return O;
  }

  /// Does another roadway lie here on another level (1 higher, -1 lower, 0 none), going about the same way as (tx, tz): the upper or lower one of two on a slope? What crosses, a bridge or a tunnel is none.
  function twin(x, z, tx, tz, y) {
    collect(x, z); for (let i = 0; i < n; i++) if (cE[i] >= 0 && cQ[i] >= 0 && !(g.edgeFlags[cE[i]] & 3) && Math.abs(cY[i] - y) >= LEVEL && Math.abs(cTx[i] * tx + cTz[i] * tz) > 0.7 * Math.sqrt(cTx[i] * cTx[i] + cTz[i] * cTz[i])) return cY[i] > y ? 1 : -1;
    return 0;
  }

  /// The streets that a point at height y lies beside, no farther than their sidewalk may reach: out gets [street, s, side, metres past its kerb] of each, one after the other.
  function flanks(x, z, y, out) {
    out.length = 0; collect(x, z); for (let i = 0; i < n; i++) if (cE[i] >= 0 && cQ[i] < 0 && Math.abs(cY[i] - y) < LEVEL) { const o = cL[i] < 0 ? -1 : 1; if (-cQ[i] <= (wide ? wide[cE[i] * 2 + (o > 0 ? 1 : 0)] : side)) out.push(cE[i], cS[i], o, -cQ[i]); }
    return out;
  }

  /// Closest centre-line point within maxR.
  function nearest(x, z, maxR) {
    const ci = Math.floor((x - x0) / CELL), cj = Math.floor((z - z0) / CELL), rings = Math.ceil(maxR / CELL) + 1;
    let b2 = maxR * maxR, bp = -1, bt = 0;
    for (let r = 0; r <= rings; r++) {
      const near = (r - 1) * CELL; if (bp >= 0 && near > 0 && near * near > b2) break;
      for (let j = cj - r; j <= cj + r; j++) { if (j < 0 || j >= nz) continue;
        const step = j === cj - r || j === cj + r || r === 0 ? 1 : 2 * r;
        for (let i = ci - r; i <= ci + r; i += step) { if (i < 0 || i >= nx) continue;
          const c = j * nx + i;
          for (let k = start(c), k1 = start(c + 1), p = 0, end = 0; ; p++) {
            if (p >= end) { if (!(k < k1)) break; const r = items[k++]; p = r & IDS; end = p + (r >>> ID) + 1; } if (p >= nP) continue;
            const dx = px[p + 1] - px[p], dz = pz[p + 1] - pz[p], t = Math.min(1, Math.max(0, ((x - px[p]) * dx + (z - pz[p]) * dz) / (dx * dx + dz * dz || 1e-9)));
            const ex = px[p] + t * dx - x, ez = pz[p] + t * dz - z, d2 = ex * ex + ez * ez;
            if (d2 < b2) { b2 = d2; bp = p; bt = t; }
          }
        }
      }
    }
    if (bp < 0) return null;
    const dx = px[bp + 1] - px[bp], dz = pz[bp + 1] - pz[bp], l = Math.sqrt(dx * dx + dz * dz) || 1;
    return { x: px[bp] + bt * dx, z: pz[bp] + bt * dz, y: py[bp] + bt * (py[bp + 1] - py[bp]), tx: dx / l, tz: dz / l, edge: segEdge[bp], s: ps[bp] + bt * (ps[bp + 1] - ps[bp]) };
  }

  /// Point on an edge at distance s and offset lat (right of A to B). out: { x, y, z, tx, tz, grade }.
  function along(e, s, lat, out) {
    let a = polyOff[e], b = polyOff[e + 1] - 1; s = Math.min(edgeLen[e], Math.max(0, s));
    while (b - a > 1) { const m = (a + b) >> 1; if (ps[m] <= s) a = m; else b = m; }
    const L = ps[b] - ps[a] || 1e-6, u = (s - ps[a]) / L, dx = px[b] - px[a], dz = pz[b] - pz[a], l = Math.sqrt(dx * dx + dz * dz) || 1;
    out.x = px[a] + u * dx + lat * (mx[a] + u * (mx[b] - mx[a])); out.z = pz[a] + u * dz + lat * (mz[a] + u * (mz[b] - mz[a]));
    out.y = py[a] + u * (py[b] - py[a]) + lat * (pbank[a] + u * (pbank[b] - pbank[a])); out.tx = dx / l; out.tz = dz / l; out.grade = (py[b] - py[a]) / L;
    return out;
  }
  let nodes = null; // and each junction's, the widest that meets there
  /// Sidewalks as wide as they are: own, 2 a street, left and right of its way (m, at most MOST_W; 0 none, then as before). The ground beside it keeps its height so far.
  function beside(own) {
    let most = side; wide = Float32Array.from(own, (w) => { w = Math.min(MOST_W, w || side); most = Math.max(most, w); return w; }); nodes = new Float32Array(g.nNodes).fill(side); reach = most + fade;
    for (let v = 0; v < g.nNodes; v++) for (let k = g.nodeOff[v]; k < g.nodeOff[v + 1]; k++) { const e = g.nodeEdge[k]; nodes[v] = Math.max(nodes[v], wide[e * 2], wide[e * 2 + 1]); }
  }
  return { side, beside, last: O, at, twin, flanks, nearest, along, mx, mz, grid: { x0, z0, nx, nz, only: grid.only, each: grid.each, lists: [grid.items, grid.segEdge, ...grid.lists] }, pads };
}
