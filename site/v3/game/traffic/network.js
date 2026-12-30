/* The street graph as cars see it: roads (one per edge and direction), lanes, junction boxes and the curves through them.
   A road id is 2 * edge, +1 when driving B to A. Nodes too close together to fit a car between them share one box.
   Built once from the graph alone, so it is the same on every device. No DOM, no three.js. */
import { sin, cos, atan2, wrap, hypot, clamp } from '../core/dmath.js';

const MIN_CLEAR = 8.5;      // shortest street between stop lines that can hold a car
const BOX_MAX = 48;         // widest group of nodes treated as one junction box
const LANE_W = 3.3, LANE_MIN = 2.6; // as painted by render/roads.js
const LANE_WIDE = 4.6, LANE_REAL = 4.4;      // plain two-way streets: cars keep right, just inside the parking line, which leaves the middle to skaters
const STEP = 1.5;           // spacing of points on a curve through a box
export const TURN = { STRAIGHT: 0, RIGHT: 1, LEFT: 2 };

/// Lanes of a street w metres wide with f and b painted ones each way: { f, b, w: of one lane }. real: its width was measured, and cars may park on it (world/parking.js).
export function lanesOn(w, f, b, real = false) {
  while (w / (f + b) < LANE_MIN && (f > 1 || b > 1)) { if (f >= b) f--; else b--; } // painted lanes too thin for a car
  return { f, b, w: Math.min(f === 1 && b === 1 ? (real ? LANE_REAL : LANE_WIDE) : LANE_W, w / Math.max(1, f + b)) };
}

export function createNetwork(g) {
  const { nNodes, nEdges, nodeX, nodeZ, nodeR, edgeA, edgeB, edgeLen, edgeHalfW, polyOff, px, py, pz, ps } = g, bank = g.pbank;
  const nRoads = nEdges * 2;

  // @sec: centre lines. Headings are blended at each vertex, so a car turns smoothly through bends.
  let vx = 0, vz = 0; /// Sets vx, vz: the heading at vertex i of the street with the vertices a to b. Worked out each time: a table for the whole city takes 6 MB.
  const heading = (i, a, b) => { const p = i > a ? i - 1 : a, q = i < b ? i + 1 : b, dx = px[q] - px[p], dz = pz[q] - pz[p], l = Math.sqrt(dx * dx + dz * dz) || 1; vx = dx / l; vz = dz / l; };
  /// Point at distance s along an edge (A to B), lat to the right. out: x, y, z, tx, tz.
  function along(e, s, lat, out) {
    const a0 = polyOff[e], b0 = polyOff[e + 1] - 1; let a = a0, b = b0; s = clamp(s, 0, edgeLen[e]);
    while (b - a > 1) { const m = (a + b) >> 1; if (ps[m] <= s) a = m; else b = m; }
    const u = clamp((s - ps[a]) / (ps[b] - ps[a] || 1e-6), 0, 1); heading(a, a0, b0); const ax = vx, az = vz; heading(b, a0, b0); const tx = ax + u * (vx - ax), tz = az + u * (vz - az), l = Math.sqrt(tx * tx + tz * tz) || 1;
    out.tx = tx / l; out.tz = tz / l;
    out.x = px[a] + u * (px[b] - px[a]) - out.tz * lat; out.z = pz[a] + u * (pz[b] - pz[a]) + out.tx * lat;
    out.y = py[a] + u * (py[b] - py[a]) + (bank ? lat * (bank[a] + u * (bank[b] - bank[a])) : 0);
    return out;
  }

  // @sec: lanes
  const lanesF = new Uint8Array(nEdges), lanesB = new Uint8Array(nEdges), laneW = new Float64Array(nEdges), closed = new Uint8Array(nEdges);
  for (let e = 0; e < nEdges; e++) {
    const l = lanesOn(2 * edgeHalfW[e], g.edgeLanesF[e], g.edgeLanesB[e], (g.edgeFlags[e] & 8) > 0); closed[e] = g.edgeFlags[e] & 4 ? 1 : 0; lanesF[e] = l.f; lanesB[e] = l.b; laneW[e] = l.w;
  }
  const lanesOf = (r) => (r & 1 ? lanesB[r >> 1] : lanesF[r >> 1]);
  /// Offset of a lane to the right of the centre line, looking along the road. Lane 0 is the leftmost.
  const laneLat = (r, k) => { const e = r >> 1, n = lanesOf(r), o = lanesF[e] + lanesB[e] - n; return (o + k + 0.5 - (n + o) / 2) * laneW[e]; };
  const halfUsed = (e) => (lanesF[e] + lanesB[e]) * laneW[e] / 2;

  // @sec: junction boxes
  const boxOf = new Int32Array(nNodes).map((_, i) => i), inner = new Uint8Array(nEdges);
  const find = (a) => { while (boxOf[a] !== a) { boxOf[a] = boxOf[boxOf[a]]; a = boxOf[a]; } return a; };
  const bx0 = Float64Array.from(nodeX), bx1 = Float64Array.from(nodeX), bz0 = Float64Array.from(nodeZ), bz1 = Float64Array.from(nodeZ);
  const join = (a, b) => {
    a = find(a); b = find(b); if (a === b) return true;
    const x0 = Math.min(bx0[a], bx0[b]), x1 = Math.max(bx1[a], bx1[b]), z0 = Math.min(bz0[a], bz0[b]), z1 = Math.max(bz1[a], bz1[b]);
    if (x1 - x0 > BOX_MAX || z1 - z0 > BOX_MAX) return false;
    const r = Math.min(a, b); boxOf[a] = boxOf[b] = r; bx0[r] = x0; bx1[r] = x1; bz0[r] = z0; bz1[r] = z1; return true;
  };
  if (g.nodeGroup) { const first = new Map(); for (let n = 0; n < nNodes; n++) { const k = g.nodeGroup[n]; if (first.has(k)) join(first.get(k), n); else first.set(k, n); } }
  const setA = new Float64Array(nEdges), setB = new Float64Array(nEdges); // stop line distance from each end
  for (let e = 0; e < nEdges; e++) { setA[e] = nodeR[edgeA[e]] + 1; setB[e] = nodeR[edgeB[e]] + 1; }
  const clear = (e) => edgeLen[e] - setA[e] - setB[e];
  const P = {}, Q = {};
  /// Move the stop lines of two streets that leave a box at a sharp angle back to where cars on them stand clear of each other.
  function spread(e, ea, f, fa) {
    const need = halfUsed(e) + halfUsed(f) + 0.3, at = (k, a, d, o) => along(k, a ? d : edgeLen[k] - d, 0, o), top = Math.min(45, edgeLen[e], edgeLen[f]);
    at(e, ea, Math.min(20, top), P); at(f, fa, Math.min(20, top), Q);
    const s0 = ea ? 1 : -1, s1 = fa ? 1 : -1; if ((P.tx * Q.tx + P.tz * Q.tz) * s0 * s1 < 0.45) return;
    let d = 4; for (; d < top; d += 2) { at(e, ea, d, P); at(f, fa, d, Q); if (hypot(P.x - Q.x, P.z - Q.z) >= need) break; }
    if (d >= top) { // side by side for good: if the map draws them on top of each other, only the bigger street takes cars
      if (hypot(P.x - Q.x, P.z - Q.z) < need - 0.6 && Math.abs(P.y - Q.y) < 3) closed[g.edgeClass[e] < g.edgeClass[f] || (g.edgeClass[e] === g.edgeClass[f] && edgeHalfW[e] <= edgeHalfW[f]) ? e : f] = 1;
      return;
    }
    if (ea) setA[e] = Math.max(setA[e], d); else setB[e] = Math.max(setB[e], d);
    if (fa) setA[f] = Math.max(setA[f], d); else setB[f] = Math.max(setB[f], d);
  }
  let arms = [];
  for (let pass = 0; pass < 4; pass++) {
    let more = 0;
    for (let e = 0; e < nEdges; e++) if (!closed[e] && !inner[e] && clear(e) < MIN_CLEAR) { if (join(edgeA[e], edgeB[e])) inner[e] = 1; else closed[e] = 1; more++; }
    if (pass && !more) break;
    arms = Array.from({ length: nNodes }, () => []);
    for (let e = 0; e < nEdges; e++) if (!closed[e] && !inner[e]) { arms[find(edgeA[e])].push(e * 2 + 1); arms[find(edgeB[e])].push(e * 2); } // road ids that arrive here
    for (const l of arms) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (l[i] >> 1 !== l[j] >> 1) spread(l[i] >> 1, l[i] & 1, l[j] >> 1, l[j] & 1);
  }
  for (let e = 0; e < nEdges; e++) if (!inner[e] && clear(e) < MIN_CLEAR) closed[e] = 1;
  for (let n = 0; n < nNodes; n++) boxOf[n] = find(n);

  // @sec: roads
  const open = (r) => !closed[r >> 1] && lanesOf(r) > 0, use = (r) => open(r) && !inner[r >> 1];
  const tail = (r) => (r & 1 ? edgeB[r >> 1] : edgeA[r >> 1]), head = (r) => (r & 1 ? edgeA[r >> 1] : edgeB[r >> 1]);
  const roadLen = new Float64Array(nRoads), roadS0 = new Float64Array(nRoads), roadV = new Float64Array(nRoads), roadArm = new Uint8Array(nRoads), laneOff = new Int32Array(nRoads + 1);
  const inBox = new Int32Array(nRoads), outBox = new Int32Array(nRoads);
  for (let r = 0; r < nRoads; r++) {
    const e = r >> 1; laneOff[r + 1] = laneOff[r] + lanesOf(r); inBox[r] = boxOf[head(r)]; outBox[r] = boxOf[tail(r)];
    roadS0[r] = r & 1 ? setB[e] : setA[e]; roadLen[r] = Math.max(0, clear(e));
    let v = g.edgeSpeed[e]; // slow for the tightest bend: about 0.3 g sideways, measured over 12 m
    for (let a = polyOff[e], i = a, b = polyOff[e + 1] - 1, j = i; i < b; i++) { while (j < b && ps[j] - ps[i] < 12) j++; heading(i, a, b); const ix = vx, iz = vz; heading(j, a, b); const t = Math.abs(ix * vz - iz * vx), l = ps[j] - ps[i]; if (t > 0.15 && l > 3) v = Math.min(v, Math.sqrt(3 * l / t)); }
    roadV[r] = Math.max(3, v);
  }
  if (g.nodeArm) for (let n = 0; n < nNodes; n++) for (let i = g.nodeOff[n]; i < g.nodeOff[n + 1]; i++) { const e = g.nodeEdge[i]; if (edgeB[e] === n) roadArm[2 * e] = g.nodeArm[i]; if (edgeA[e] === n) roadArm[2 * e + 1] = g.nodeArm[i]; }
  else for (let r = 0; r < nRoads; r++) { const c = g.nodeCtl[head(r)]; along(r >> 1, edgeLen[r >> 1] / 2, 0, P); roadArm[r] = c === 2 ? (Math.abs(P.tx) > 0.7 ? 2 : 3) : c; } // test town: no arm table
  /// Pose in a lane, s measured from the start of the clear part. out: x, y, z, h.
  function lanePose(r, k, s, out, lat = laneLat(r, k)) {
    const e = r >> 1, d = roadS0[r] + s;
    if (r & 1) { along(e, edgeLen[e] - d, -lat, out); out.tx = -out.tx; out.tz = -out.tz; } else along(e, d, lat, out);
    out.h = atan2(out.tz, out.tx); return out;
  }

  // @sec: movements. moveTo[moveOff[r] .. moveOff[r + 1]] = roads a car may take after road r. No U-turns.
  const starts = Array.from({ length: nNodes }, () => []), innerOut = Array.from({ length: nNodes }, () => []);
  for (let r = 0; r < nRoads; r++) if (open(r)) (inner[r >> 1] ? innerOut : starts)[tail(r)].push(r);
  const moveOff = new Int32Array(nRoads + 1), to = [], kind = [];
  const h0 = new Float64Array(nRoads), h1 = new Float64Array(nRoads);
  for (let r = 0; r < nRoads; r++) if (use(r)) { h0[r] = lanePose(r, 0, 0, P).h; h1[r] = lanePose(r, 0, roadLen[r], P).h; }
  for (let r = 0; r < nRoads; r++) {
    if (use(r)) {
      const seen = [head(r)];
      for (let i = 0; i < seen.length; i++) {
        for (const q of starts[seen[i]]) { if (q === (r ^ 1)) continue; const d = wrap(h0[q] - h1[r]); if (Math.abs(d) > 2.7) continue; to.push(q); kind.push(d > 0.6 ? TURN.RIGHT : d < -0.6 ? TURN.LEFT : TURN.STRAIGHT); }
        for (const q of innerOut[seen[i]]) if (!seen.includes(head(q))) seen.push(head(q));
      }
    }
    moveOff[r + 1] = to.length;
  }
  const moveTo = Int32Array.from(to), moveKind = Uint8Array.from(kind);

  // @sec: main network: the largest set of roads where every road can reach every other (Tarjan, without recursion)
  const main = new Uint8Array(nRoads);
  {
    const idx = new Int32Array(nRoads).fill(-1), low = new Int32Array(nRoads), on = new Uint8Array(nRoads), at = new Int32Array(nRoads), st = [], call = []; let n = 0, best = [];
    for (let r0 = 0; r0 < nRoads; r0++) {
      if (idx[r0] >= 0 || !use(r0)) continue;
      call.push(r0); idx[r0] = low[r0] = n++; at[r0] = moveOff[r0]; st.push(r0); on[r0] = 1;
      while (call.length) {
        const r = call[call.length - 1];
        if (at[r] < moveOff[r + 1]) { const q = moveTo[at[r]++]; if (idx[q] < 0) { idx[q] = low[q] = n++; at[q] = moveOff[q]; st.push(q); on[q] = 1; call.push(q); } else if (on[q]) low[r] = Math.min(low[r], idx[q]); continue; }
        call.pop(); if (call.length) { const p = call[call.length - 1]; low[p] = Math.min(low[p], low[r]); }
        if (low[r] === idx[r]) { const c = []; let q; do { q = st.pop(); on[q] = 0; c.push(q); } while (q !== r); if (c.length > best.length) best = c; }
      }
    }
    for (const r of best) main[r] = 1;
  }

  // @sec: curves through a box, made when first needed. The cache only saves time and never changes a result, so it starts anew when it is full: working out where cars wait asks for over 20,000 curves once, 25 MB that the online server does not have.
  const curves = new Map(), MOST = 3000, nLanes = laneOff[nRoads];
  const laneRoad = new Int32Array(nLanes); for (let r = 0; r < nRoads; r++) for (let l = laneOff[r]; l < laneOff[r + 1]; l++) laneRoad[l] = r;
  function bezier(a, ax, az, b, bx, bz, k0, k1) { // from a leaving along (ax, az) to b arriving along (bx, bz)
    const n = Math.max(4, Math.ceil(hypot(b.x - a.x, b.z - a.z) / STEP)), x = new Float64Array(n + 1), z = new Float64Array(n + 1), h = new Float64Array(n + 1), s = new Float64Array(n + 1);
    const cx = a.x + ax * k0, cz = a.z + az * k0, dx = b.x - bx * k1, dz = b.z - bz * k1;
    for (let i = 0; i <= n; i++) {
      const t = i / n, m = 1 - t, A = m * m * m, B = 3 * m * m * t, C = 3 * m * t * t, D = t * t * t; x[i] = A * a.x + B * cx + C * dx + D * b.x; z[i] = A * a.z + B * cz + C * dz + D * b.z;
      const ux = m * m * (cx - a.x) + 2 * m * t * (dx - cx) + t * t * (b.x - dx), uz = m * m * (cz - a.z) + 2 * m * t * (dz - cz) + t * t * (b.z - dz);
      h[i] = ux * ux + uz * uz > 1e-12 ? atan2(uz, ux) : atan2(az, ax); if (i) s[i] = s[i - 1] + hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
    }
    let v = 20; for (let i = 0; i < n; i++) { const t = Math.abs(wrap(h[i + 1] - h[i])) / (s[i + 1] - s[i] || 1); if (t > 1e-3) v = Math.min(v, Math.sqrt(2.6 / t)); }
    return { n, x, z, h, s, len: s[n], ya: a.y, yb: b.y, v: Math.max(2.6, v), hit: new Map() };
  }
  const curveAt = (c, d, out) => {
    d = clamp(d, 0, c.len); let i = Math.min(c.n - 1, Math.floor(d / c.len * c.n)); while (i > 0 && c.s[i] > d) i--; while (i < c.n - 1 && c.s[i + 1] < d) i++;
    const u = (d - c.s[i]) / (c.s[i + 1] - c.s[i] || 1); out.x = c.x[i] + u * (c.x[i + 1] - c.x[i]); out.z = c.z[i] + u * (c.z[i + 1] - c.z[i]); out.h = wrap(c.h[i] + u * wrap(c.h[i + 1] - c.h[i])); out.y = c.ya + (c.yb - c.ya) * d / c.len; return out;
  };
  /// The curve from the end of lane a to the start of lane b.
  function curve(a, b) {
    const key = a * nLanes + b; let c = curves.get(key); if (c) return c;
    const r = laneRoad[a], q = laneRoad[b], A = lanePose(r, a - laneOff[r], roadLen[r], {}), B = lanePose(q, b - laneOff[q], 0, {}), d = hypot(A.x - B.x, A.z - B.z), dot = A.tx * B.tx + A.tz * B.tz, k = d * (dot > 0 ? 0.36 : 0.36 - 0.3 * dot);
    c = bezier(A, A.tx, A.tz, B, B.tx, B.tz, k, k); c.id = key; if (curves.size >= MOST) curves.clear(); curves.set(key, c); return c;
  }
  /// Do two curves come close enough for cars on them to touch?
  function crosses(a, b, wide) {
    const key = b.id * 2 + (wide ? 1 : 0), m = a.hit.get(key); if (m !== undefined) return m;
    const lim = wide ? 4.8 : 2.7; let hit = false;
    for (let i = 0; i <= a.n && !hit; i++) for (let j = 0; j <= b.n; j++) { const dx = a.x[i] - b.x[j], dz = a.z[i] - b.z[j]; if (dx * dx + dz * dz < lim * lim) { hit = true; break; } }
    a.hit.set(key, hit); b.hit.set(a.id * 2 + (wide ? 1 : 0), hit); return hit;
  }
  // @sec: where to wait. A few lanes end inside the sweep of a turning car or bus, so cars there wait further back.
  const back = new Float64Array(nLanes).fill(-1), arrive = new Map(); for (let r = 0; r < nRoads; r++) if (main[r]) { const l = arrive.get(inBox[r]); if (l) l.push(r); else arrive.set(inBox[r], [r]); }
  const arrivals = (box) => arrive.get(box) || [];
  let wideMoves = new Set(), wideRoads = new Set(); // road pairs that buses take, as r * nRoads + q
  const W = {}, U = {};
  const touch = (x, z, h, L, B) => { // a body at (x, z, h), half size L by B, against whoever waits at W
    const c1 = cos(h), s1 = sin(h), dx = W.x - x, dz = W.z - z, c = c1 * W.c + s1 * W.s, s = c1 * W.s - s1 * W.c, ac = Math.abs(c), as = Math.abs(s);
    return Math.abs(dx * c1 + dz * s1) < L + W.L * ac + W.B * as && Math.abs(dz * c1 - dx * s1) < B + W.L * as + W.B * ac && Math.abs(dx * W.c + dz * W.s) < W.L + L * ac + B * as && Math.abs(dz * W.c - dx * W.s) < W.B + L * as + B * ac;
  };
  function clipped(l, d) {
    const r = laneRoad[l]; const long = l === laneOff[r + 1] - 1 && wideRoads.has(r); W.L = long ? 6.2 : 2.65; W.B = long ? 1.35 : 1.1; lanePose(r, l - laneOff[r], d - W.L, U); W.x = U.x; W.z = U.z; W.c = U.tx; W.s = U.tz;
    for (const a of arrivals(inBox[r])) if (a !== r) for (let i = moveOff[a]; i < moveOff[a + 1]; i++) {
      const q = moveTo[i]; if (!main[q]) continue; const bus = wideMoves.has(a * nRoads + q), reach = (bus ? 9.5 : 5.8) + (long ? 3.7 : 0);
      for (let p = laneOff[a]; p < laneOff[a + 1]; p++) for (let t = laneOff[q]; t < laneOff[q + 1]; t++) { const c = curve(p, t), big = bus && p === laneOff[a + 1] - 1 && t === laneOff[q + 1] - 1; for (let k = 0; k <= c.n; k++) if (Math.abs(c.x[k] - W.x) < reach && Math.abs(c.z[k] - W.z) < reach && touch(c.x[k], c.z[k], c.h[k], big ? 6.2 : 2.4, big ? 1.35 : 0.98)) return true;
        if (big) for (let d2 = 1.5; d2 < 10; d2 += 1.5) { lanePose(q, t - laneOff[q], d2, U); if (touch(U.x, U.z, U.h, 6.2, 1.35)) return true; } } // the tail still swings after a bus has turned
    }
    return false;
  }
  /// Distance along a lane where the front of a waiting car stops. Worked out when first asked, from the network alone.
  function lineAt(l) {
    if (back[l] < 0) { const L = roadLen[laneRoad[l]]; let b = 0; while (L - b >= MIN_CLEAR && clipped(l, L - b - 0.55)) b += 1.5; back[l] = L - b >= MIN_CLEAR ? b : 0; }
    return roadLen[laneRoad[l]] - back[l];
  }

  /// The way out of (or, reversed, into) a home base beside a lane: from a building front to the lane at s.
  function driveway(r, k, s, side, out) {
    const lane = lanePose(r, k, s, {}), lat = side * (edgeHalfW[r >> 1] + 6.5), g0 = lanePose(r, k, s + (out ? -4 : 4), {}, lat), nx = -g0.tz * -side, nz = g0.tx * -side; // (nx, nz) points at the street
    return out ? bezier(g0, nx, nz, lane, lane.tx, lane.tz, 6, 4.5) : bezier(lane, lane.tx, lane.tz, g0, -nx, -nz, 4.5, 6);
  }

  return { graph: g, nRoads, nLanes, laneOff, laneRoad, lanesOf, laneLat, roadLen, roadS0, roadV, roadArm, inBox, outBox, boxOf, moveOff, moveTo, moveKind, main, use, h0, h1, along, lanePose, curve, curveAt, crosses, lineAt, arrivals, setWide(list) { wideMoves = new Set(list); wideRoads = new Set(list.map((k) => Math.floor(k / nRoads))); back.fill(-1); }, driveway, inner, closed, MAXV: 20 };
}
