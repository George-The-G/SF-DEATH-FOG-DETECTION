/* Roads and world queries: graph shape, continuity across junctions, bridges, walls, routes, determinism. Reads the shipped data files. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';

const base = new URL('../../site/v3/', import.meta.url);
const read = async (u) => { const b = await readFile(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const data = await loadWorld({ base, read });
const world = createWorld(data), g = data.graph;
const P = {}, Q = {};
/// Small repeatable random numbers for picking test points.
const seeded = (s) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const end = (e, atB) => (atB ? g.polyOff[e + 1] - 1 : g.polyOff[e]);

test('centre lines run node centre to node centre in all three axes', () => {
  for (let e = 0; e < g.nEdges; e++) for (const b of [0, 1]) {
    const n = b ? g.edgeB[e] : g.edgeA[e], p = end(e, b);
    assert.ok(g.px[p] === g.nodeX[n] && g.py[p] === g.nodeY[n] && g.pz[p] === g.nodeZ[n], `edge ${e} end ${b}`);
  }
});

test('one connected city, every node lists its arms counter-clockwise, no stubs or empty lanes', () => {
  const home = data.routes[0].edges[0][0], seen = new Uint8Array(g.nNodes), q = [g.edgeA[home]]; seen[q[0]] = 1;
  while (q.length) { const n = q.pop(); for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) { const e = g.nodeEdge[k], m = g.edgeA[e] === n ? g.edgeB[e] : g.edgeA[e]; assert.ok(g.edgeA[e] === n || g.edgeB[e] === n); if (!seen[m]) { seen[m] = 1; q.push(m); } } }
  // the only other piece is Treasure Island and Yerba Buena Island, in the bay and closed to traffic: the bridge there is a motorway
  const rest = []; for (let n = 0; n < g.nNodes; n++) if (!seen[n]) rest.push(n);
  assert.ok(rest.length > 100 && rest.every((n) => g.nodeX[n] > 14000 && g.nodeZ[n] < -12000), `${rest.length} nodes cut off`);
  for (const n of rest) for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) assert.ok(g.edgeFlags[g.nodeEdge[k]] & 4);
  let short = 0;
  for (let e = 0; e < g.nEdges; e++) { assert.ok(g.edgeLanesF[e] >= 1, `edge ${e} has no forward lane`); assert.ok(g.edgeA[e] !== g.edgeB[e]); if (g.edgeLen[e] < 5) short++; }
  assert.equal(short, 0);
  let bad = 0;
  for (let n = 0; n < g.nNodes; n++) { // angles seen from above with north up, one full turn at most
    const a = []; for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) { const e = g.nodeEdge[k]; world.along(e, g.edgeA[e] === n ? 9 : g.edgeLen[e] - 9, 0, P); a.push(Math.atan2(-(P.z - g.nodeZ[n]), P.x - g.nodeX[n])); }
    let wraps = 0; for (let i = 0; i < a.length; i++) if (a[(i + 1) % a.length] < a[i] - 1e-3) wraps++;
    if (a.length > 2 && wraps > 1) bad++;
  }
  assert.ok(bad <= g.nNodes * 0.002, `${bad} nodes out of order`);
});

test('cars can get from anywhere to anywhere on streets open to traffic', () => {
  const reach = (fwd) => {
    const seen = new Uint8Array(g.nNodes); let s = 0; while (g.edgeFlags[s] & 4 || g.edgeClass[s] < 3) s++;
    const q = [g.edgeA[s]]; seen[q[0]] = 1;
    while (q.length) { const n = q.pop(); for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) { const e = g.nodeEdge[k]; if (g.edgeFlags[e] & 4) continue; const out = g.edgeA[e] === n, lanes = out === fwd ? g.edgeLanesF[e] : g.edgeLanesB[e]; const m = out ? g.edgeB[e] : g.edgeA[e]; if (lanes && !seen[m]) { seen[m] = 1; q.push(m); } } }
    return seen;
  };
  const a = reach(true), b = reach(false); let bad = 0;
  for (let e = 0; e < g.nEdges; e++) if (!(g.edgeFlags[e] & 4) && !(a[g.edgeA[e]] && a[g.edgeB[e]] && b[g.edgeA[e]] && b[g.edgeB[e]])) bad++;
  assert.equal(bad, 0);
});

/// Largest height step between points 0.25 m apart, beyond what the street's own slope explains.
function ride(e, lat, from = 0, to = g.edgeLen[e]) {
  let worst = 0, at = 0, off = 0, py = NaN, pg = 0, hint;
  for (let s = from; s <= to; s += 0.25) {
    world.along(e, s, lat, P); world.surface(P.x, P.z, P.tx, P.tz, Q, hint); hint = Q.y;
    if (!Q.onRoad) off++;
    if (py === py) { const d = Math.abs(Q.y - py - 0.25 * (pg + Q.grade) / 2); if (d > worst) { worst = d; at = s; } }
    py = Q.y; pg = Q.grade;
  }
  return { worst, at, off };
}

test('all six runs: every junction is crossed on the road with no height step over 0.05 m', () => {
  const roads = data.routes.filter((r) => !r.of); assert.equal(roads.length, 6);
  for (const r of roads) {
    let raw = 0, off = 0, py = NaN, hint, ticks = 0, px = 0, pz = 0;
    const line = [];
    r.edges.forEach(([e, d], i) => {
      const L = g.edgeLen[e]; let a = d > 0 ? 0 : L, b = d > 0 ? L : 0; if (i === 0) a = r.s0; if (i === r.edges.length - 1) b = r.s1;
      if (i) { const [pe, pd] = r.edges[i - 1]; assert.equal(pd > 0 ? g.edgeB[pe] : g.edgeA[pe], d > 0 ? g.edgeA[e] : g.edgeB[e], `${r.id}: edges ${i - 1} and ${i} do not meet`); }
      for (let s = a; d > 0 ? s <= b : s >= b; s += d * 0.25) line.push([e, s, 0, d]);
    });
    for (const [e, s, lat, d] of line) {
      world.along(e, s, lat, P); world.surface(P.x, P.z, P.tx * d, P.tz * d, Q, hint); hint = Q.y; ticks++;
      if (!Q.onRoad) off++;
      const step = Math.sqrt((P.x - px) ** 2 + (P.z - pz) ** 2);
      if (py === py) raw = Math.max(raw, Math.abs(Q.y - py - Q.grade * Math.min(step, 0.3)));
      py = Q.y; px = P.x; pz = P.z;
    }
    assert.equal(off, 0, `${r.id}: ${off} of ${ticks} points off the road`);
    assert.ok(raw < 0.05, `${r.id}: height step ${raw.toFixed(3)} m`);
    assert.ok(r.drop > 50 && Math.abs(r.length - ticks * 0.25) < 5, `${r.id}: drop ${r.drop}, length ${r.length}`);
  }
});

test('city-wide: centre and both lanes of a sample of streets are smooth and on the road', () => {
  const rnd = seeded(7); let n = 0, bad = 0, off = 0, top = 0;
  for (let k = 0; k < 2500; k++) {
    const e = Math.floor(rnd() * g.nEdges), h = g.edgeHalfW[e] * 0.6;
    for (const lat of [0, h, -h]) { const r = ride(e, lat); n++; if (r.worst > 0.05) bad++; if (r.off) off++; top = Math.max(top, r.worst); }
  }
  assert.ok(bad / n < 0.004, `${bad} of ${n} lines have a step over 0.05 m, worst ${top.toFixed(2)}`);
  assert.ok(off <= 2, `${off} of ${n} lines leave the road`); // known: twin roadways at different heights drawn on top of each other in the map (5 of 28,614 lines city-wide)
});

test('all six runs are smooth across the whole width, even without a height hint', () => {
  for (const r of data.routes) for (const [e] of r.edges) for (const f of [-0.9, -0.6, 0.6, 0.9]) {
    let py = NaN, pg = 0;
    for (let s = 0; s <= g.edgeLen[e]; s += 0.25) { world.along(e, s, f * g.edgeHalfW[e], P); world.surface(P.x, P.z, P.tx, P.tz, Q); if (py === py) assert.ok(Math.abs(Q.y - py - 0.125 * (pg + Q.grade)) < 0.05, `${r.id} edge ${e} at ${s}, ${f} of the half width`); py = Q.y; pg = Q.grade; }
  }
});

test('slopes stay rideable: almost nothing over 35 percent', () => {
  let n = 0; for (let e = 0; e < g.nEdges; e++) for (let p = g.polyOff[e]; p < g.polyOff[e + 1] - 1; p++) if (Math.abs(g.py[p + 1] - g.py[p]) > 0.35 * (g.ps[p + 1] - g.ps[p])) n++;
  assert.ok(n < 60, `${n} segments`);
});

test('surface: normal, heading, side and off-road answers', () => {
  const rnd = seeded(3);
  for (let k = 0; k < 400; k++) {
    const e = Math.floor(rnd() * g.nEdges); if (g.edgeLen[e] < 60 || g.edgeFlags[e] & 3) continue;
    const s = g.edgeLen[e] / 2; world.along(e, s, 2, P);
    const a = { ...world.surface(P.x, P.z, P.tx, P.tz, {}, P.y) }, b = { ...world.surface(P.x, P.z, -P.tx, -P.tz, {}, P.y) };
    assert.ok(Math.abs(a.nx * a.nx + a.ny * a.ny + a.nz * a.nz - 1) < 1e-9 && a.ny > 0.9);
    if (a.edge !== e) continue;
    assert.ok(Math.abs(a.lat - 2) < 0.02 && Math.abs(b.lat + 2) < 0.02, `lat ${a.lat} ${b.lat}`);
    assert.ok(Math.abs(a.s - s) < 0.05 && Math.abs(a.s - b.s) < 1e-9 && Math.abs(a.grade + b.grade) < 1e-9 && a.y === b.y);
  }
  const far = world.surface(12000, -30000, 0, 0, {}); assert.equal(far.edge, -1); assert.equal(far.onRoad, false); assert.ok(Number.isFinite(far.y));
});

test('bridges: the height hint picks the level', () => {
  let n = 0;
  for (let e = 0; e < g.nEdges && n < 8; e++) if (g.edgeFlags[e] & 1) for (let s = 0; s < g.edgeLen[e]; s += 2) {
    world.along(e, s, 0, P); const lo = world.surface(P.x, P.z, 0, 0, {}, P.y - 6);
    if (lo.onRoad && P.y - lo.y > 4.5) { const hi = world.surface(P.x, P.z, 0, 0, {}, P.y); assert.ok(Math.abs(hi.y - P.y) < 0.3); assert.notEqual(hi.edge, lo.edge); n++; break; }
  }
  assert.ok(n >= 5, `${n} two-level spots found`);
});

test('walls: streets are clear, buildings are solid, roofAt sees them', () => {
  let hit = 0, n = 0; const rnd = seeded(5);
  for (const r of data.routes) for (const [e] of r.edges) for (let s = 0; s < g.edgeLen[e]; s += 2) { world.along(e, s, 0, P); assert.equal(world.collide(P.x, P.z, 0.5, {}, P.y).hits, 0, `${r.id} edge ${e} at ${s}`); }
  for (let k = 0; k < 4000; k++) { const e = Math.floor(rnd() * g.nEdges), h = g.edgeHalfW[e] - 0.4; world.along(e, rnd() * g.edgeLen[e], rnd() < 0.5 ? h : -h, P); n++; if (world.collide(P.x, P.z, 0.3, {}, P.y).hits) hit++; }
  assert.ok(hit / n < 0.02, `${hit} of ${n} kerb points inside a building`);
  const W = data.walls; let solid = 0;
  for (let i = 0; i < 500; i++) { const b = i * 300, o = world.collide(W.x[b], W.z[b], 0.4, {}); if (o.hits && (o.x !== W.x[b] || o.z !== W.z[b])) solid++; assert.ok(world.roofAt(W.x[b], W.z[b]) > 0 || !o.hits); }
  assert.ok(solid > 490);
});

test('buildings stand on the ground that is drawn, roofs moved with them', () => {
  const W = data.walls, T = data.terrain, own = new Float32Array(W.base), across = new Set(g.passages); let n = 0;
  for (let i = 0; i < W.nb; i += 97) {
    if (across.has(i)) continue; // stands across a street, so it is not solid
    let sum = 0; for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) sum += T.at(W.x[i] + u * W.hw[i] * W.co[i] + v * W.hd[i] * W.si[i], W.z[i] - u * W.hw[i] * W.si[i] + v * W.hd[i] * W.co[i]);
    if (!Number.isFinite(sum)) continue;
    const roof = world.roofAt(W.x[i], W.z[i]), want = sum / 4 + W.top[i] - W.base[i]; n++;
    assert.ok(roof > want - 0.01, `building ${i}: roof ${roof}, drawn ${want}`); // another building may stand over it, never lower
  }
  assert.ok(n > 1000, `${n} buildings`); assert.deepEqual(W.base, own); // the loaded data is left alone
});

for (const id of ['potrero', 'ggh']) test(`ground stays under the pavement: ${id}`, () => {
  let bad = 0, n = 0; const d = data.districts[id], T = data.terrain;
  for (let e = 0; e < g.nEdges; e++) { if (g.edgeFlags[e] & 3) continue;
    for (let s = 1; s < g.edgeLen[e]; s += 4) for (const f of [-1, 0, 1]) { world.along(e, s, f * g.edgeHalfW[e], P); if (P.x < d.x0 || P.z < d.z0 || P.x > d.x0 + d.size || P.z > d.z0 + d.size) continue; n++; world.surface(P.x, P.z, P.tx, P.tz, Q, P.y); if (T.at(P.x, P.z) > Q.y - 0.02) bad++; } }
  assert.ok(n > 10000 && bad / n < 0.002, `${bad} of ${n} points poke through`);
});

test('signals, stops, homes and wetness are filled in', () => {
  let sig = 0, stop = 0; for (let n = 0; n < g.nNodes; n++) { if (g.nodeCtl[n] === 2) sig++; if (g.nodeCtl[n] === 1) stop++; }
  assert.ok(sig > 1000 && stop > 5000, `${sig} signals, ${stop} stops`);
  assert.ok(g.homeS.length > 50000);
  for (let e = 0; e < g.nEdges; e++) for (let h = g.homeOff[e]; h < g.homeOff[e + 1]; h++) assert.ok(g.homeS[h] >= 0 && g.homeS[h] <= g.edgeLen[e]);
  const cols = g.nWet, u = new Uint8Array(cols * 2); u.fill(20, 0, cols); u.fill(60, cols);
  world.setWet({ data: u, frames: 2, cols, stepMin: 60 });
  assert.ok(Math.abs(world.wetAt(5, 10, 30) - 40) < 1e-9); world.minute = 60; world.along(5, 10, 0, P); assert.ok(Math.abs(world.surface(P.x, P.z, 0, 0, {}).wet - 60) < 1e-9); world.minute = 0;
  let far = 0; while (g.wetCol[g.wetOff[far]] < 19444 || g.wetCol[g.wetOff[far] + 1] < 19444) far++;
  world.setWet({ data: new Uint8Array(19444 * 2).fill(50), frames: 2, cols: 19444, stepMin: 10 }); assert.equal(world.wetAt(far, 0, 0), 0); // a file for the two districts only
  const [r] = data.routes[0].edges[1]; assert.equal(world.wetAt(r, 5, 5), 50); world.setWet(null);
});

test('nearestRoad snaps back and gives up beyond its radius', () => {
  const r = data.routes[0], [e] = r.edges[2]; world.along(e, 20, 25, P); const n = world.nearestRoad(P.x, P.z, 60); assert.ok(n && Math.sqrt((n.x - P.x) ** 2 + (n.z - P.z) ** 2) <= 25.01);
  assert.equal(world.nearestRoad(-9000, 9000, 50), null);
});

test('beside a street the sidewalk is a kerb higher, on the road and where there are no sidewalks it is not', () => {
  let n = 0; for (let e = 5; e < g.nEdges; e += 97) {
    if (g.edgeFlags[e] & 3 || g.edgeLen[e] < 60) continue; world.road.along(e, g.edgeLen[e] / 2, g.edgeHalfW[e] + 1, P); const u = world.surface(P.x, P.z, P.tx, P.tz, Q); if (u.onRoad) continue; n++;
    assert.equal(u.kerb, 0.11); world.kerbs = false; assert.equal(world.surface(P.x, P.z, P.tx, P.tz, Q).kerb, 0); world.kerbs = true; world.road.along(e, g.edgeLen[e] / 2, 0, P); assert.equal(world.surface(P.x, P.z, P.tx, P.tz, Q).kerb, 0);
  }
  assert.ok(n > 50, `${n} places`);
});
