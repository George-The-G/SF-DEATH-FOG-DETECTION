/* The streets as the map draws them (city/streets.js): one surface, the one the skater rides on. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadStreets, createRoadSurface } from '../../site/v3/game/world/roads.js';
import { streetArrays, runStreets } from '../../site/v3/city/streets.js';
import { weatherSpots, blendHour, createStreetWeather } from '../../site/v3/game/render/streetweather.js';

const base = new URL('../../site/v3/', import.meta.url), EX = 1.5;
const read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const { graph: g, routes: all } = await loadStreets({ base, read }), routes = all.filter((r) => !r.of), W = createStreetWeather({ THREE: { DataTexture: class {} }, graph: g }), A = streetArrays(g, all, EX, W.at), road = createRoadSurface(g);

test('loadStreets reads the files once', async () => { assert.equal((await loadStreets({ base, read })).graph, g); });

test('every street is drawn, end to end, at the height it is ridden on', () => {
  const nV = A.pos.length / 3, used = new Uint8Array(nV); for (const b of A.blocks) for (const i of b) { assert.ok(i < nV); used[i] = 1; }
  assert.ok(used.every((v) => v) && A.pos.every(Number.isFinite));
  let v = 0, far = 0, n = 0;
  for (let e = 0; e < g.nEdges; e++) {
    if (g.edgeFlags[e] & 2) continue;
    const a = g.polyOff[e], b = g.polyOff[e + 1] - 1; assert.ok(Math.abs(A.pos[v * 3] - g.px[a]) < 1e-3 && Math.abs(A.pos[v * 3 + 2] - g.pz[a]) < 1e-3);
    let p = a;
    for (;; v += 2) { // both kerbs of each kept point
      while (Math.abs(g.px[p] - A.pos[v * 3]) + Math.abs(g.pz[p] - A.pos[v * 3 + 2]) > 1e-3) { p++; assert.ok(p <= b, `street ${e}`); }
      const y = (A.pos[v * 3 + 1] + A.pos[v * 3 + 4]) / 2 / EX, r = road.at(g.px[p], g.pz[p], 0, 0, g.py[p]); n++; if (Math.abs(r.y - y) > 0.3) far++;
      if (p === b) { v += 2; break; }
    }
  }
  assert.ok(n > 80000 && far / n < 0.002, `${far} of ${n} points off the ridden surface`);
});

test('the weather of a street comes from the columns around it, and never from far away', () => {
  const S = weatherSpots(g); assert.equal(S.T, S.off[g.nEdges]);
  for (let t = 0; t < S.T; t++) { let sum = 0; for (let k = S.from[t]; k < S.from[t + 1]; k++) { assert.ok(S.cols[k] < g.nWet); sum += S.part[k]; } assert.ok(sum > 62000 && sum < 65700, `spot ${t}: ${sum}`); }
  for (let i = 0; i < A.col.length; i += 3) assert.ok(A.col[i] < S.T && A.col[i + 1] < S.T && A.col[i + 2] >= 0 && A.col[i + 2] <= 1);
  const even = new Uint8Array(g.nWet).fill(40), out = new Uint8Array(S.T); blendHour(S, even, 0, g.nWet, out); assert.ok(out.every((v) => v === 40));
  even.fill(255); blendHour(S, even, 0, g.nWet, out); assert.ok(out.every((v) => v === 255), 'no data stays no data');
  blendHour(S, even.fill(7, 0, 19444), 0, 19444, out); assert.ok(out.includes(7) && out.includes(255), 'a past night covers the two districts only');
});

test('streets that meet have one colour there, and a junction has that of its streets', () => {
  const S = weatherSpots(g), raw = new Uint8Array(g.nWet), out = new Uint8Array(S.T); let r = 1; for (let i = 0; i < raw.length; i++) raw[i] = (r = r * 48271 % 2147483647) % 101; // the worst weather there is: every column on its own
  blendHour(S, raw, 0, g.nWet, out); const see = ([a, b, u]) => out[a] + (out[b] - out[a]) * u; let n = 0, off = 0;
  for (let v = 0; v < g.nNodes; v++) {
    const mid = see(W.atNode(v, 0, 0));
    for (let k = g.nodeOff[v]; k < g.nodeOff[v + 1]; k++) {
      const e = g.nodeEdge[k], a = g.edgeA[e] === v, end = see(W.at(e, a ? 0 : g.edgeLen[e])); n++; if (Math.abs(end - mid) > 1.01) off++;
      const p = a ? g.polyOff[e] : g.polyOff[e + 1] - 1, q = a ? p + 1 : p - 1, l = Math.hypot(g.px[q] - g.px[p], g.pz[q] - g.pz[p]), d = Math.min(g.nodeR[v], g.edgeLen[e]);
      if (l > 0.01) assert.ok(Math.abs(see(W.atNode(v, (g.px[q] - g.px[p]) / l * d, (g.pz[q] - g.pz[p]) / l * d)) - see(W.at(e, a ? d : g.edgeLen[e] - d))) < 25);
    }
  }
  assert.ok(off / n < 0.01, `${off} of ${n} street ends differ from their junction`);
});

test('the clock moves the colours of the near and far streets alike, an hour is worked out once', { skip: !process.env.THREE_PATH && 'THREE_PATH' }, async () => {
  const THREE = await import(process.env.THREE_PATH), X = createStreetWeather({ THREE, graph: g }), U = X.uniforms, data = new Uint8Array(g.nWet * 4); for (let f = 0; f < 4; f++) data.fill(f * 10, f * g.nWet, (f + 1) * g.nWet);
  const seen = () => { const d = U.uWet.value.image.data, half = U.uRows.value * 4096; return d[U.uFa.value * half] * (1 - U.uU.value) + d[U.uFb.value * half] * U.uU.value; };
  X.setFile(0, data, 4, g.nWet); for (const f of [0, 0.5, 1, 1.25, 2.5, 3, 0.75]) { X.setFrame(f); assert.ok(Math.abs(seen() - f * 10) < 1e-6, `${f}: ${seen()}`); }
  const v = U.uWet.value.version; X.setFrame(0.8); X.setFrame(0.9); assert.equal(U.uWet.value.version, v, 'nothing is sent to the card within an hour');
  X.setFile(1, data.map((q) => q * 2), 4, g.nWet); X.setMode(1); assert.equal(U.uAlt.value.image.data[U.uFb.value * U.uRows.value * 4096], 20); X.dispose();
});

test('a street with several runs has one line strip that carries them all', () => {
  const { mask, list } = runStreets(g, all); assert.equal(new Set(list.map((q) => q.e)).size, list.length); assert.equal(list.length, mask.size);
  routes.forEach((r, i) => r.edges.forEach(([e]) => assert.ok(mask.get(e) >> i & 1)));
  assert.ok([...mask.values()].some((m) => m & (m - 1)), 'some streets are shared');
  const at = new Map(), dir = new Map(); // shared streets are ridden the same way by all their runs, so the lines keep their side
  for (const r of routes) for (const [e, d] of r.edges) { if (dir.has(e)) assert.equal(dir.get(e), d); dir.set(e, d); }
  for (let k = 0; k < A.line.run.length; k += 4) at.set(A.line.run[k + 1], (at.get(A.line.run[k + 1]) || 0) + 1);
  assert.deepEqual([...at.keys()].sort((a, b) => a - b), [...new Set(mask.values())].sort((a, b) => a - b));
});

test('the wetness figures of a run read every column of the run in ribbons.bin, both sides, as they always have', async () => {
  const b = await read(new URL('data/ribbons.bin', base)), dv = new DataView(b), S = dv.getUint32(4, true), pad = (n) => Math.ceil(n / 4) * 4, mask = 24 + S * 24 + pad(S * 2), cls = mask + pad(S * 2) + pad(S);
  routes.forEach((r, i) => {
    const want = []; for (let k = 0; k < S; k++) if (dv.getUint16(mask + k * 2, true) >> i & 1 && !dv.getUint8(cls + k)) want.push(k);
    assert.deepEqual(r.wetCols.flat().sort((p, q) => p - q), want, r.id); assert.ok(want.length > 200);
  });
});

test('the street lists by cell: in order, every segment in the cells it passes, and an end for a place that is not a number', () => {
  const { x0, z0, nx, nz, each, only } = road.grid, cell = (x, z) => Math.floor((z - z0) / 16) * nx + Math.floor((x - x0) / 16), lists = new Map(), of = (c) => { let l = lists.get(c); if (!l) { lists.set(c, l = []); each(c, (p, e) => { assert.ok(p >= g.polyOff[e] && p < g.polyOff[e + 1] - 1); l.push(p); }); } return l; };
  for (let e = 0; e < g.nEdges; e += 7) for (let p = g.polyOff[e]; p < g.polyOff[e + 1] - 1; p++) assert.ok(of(cell((g.px[p] + g.px[p + 1]) / 2, (g.pz[p] + g.pz[p + 1]) / 2)).includes(p), `segment ${p}`);
  for (const [c, l] of lists) { assert.ok(l.every((p, i) => !i || p > l[i - 1])); const m = only(c, 0); assert.ok(m === Infinity || m >= 0); }
  assert.equal(only(0, 0), 0); assert.ok(nx * nz > lists.size); assert.equal(road.at(NaN, 0).found, false); assert.equal(road.nearest(NaN, NaN, 50), null);
});
