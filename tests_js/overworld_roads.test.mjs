// The roads and names on the map for asking: reading a map tile, one line for each road, and names that lie on their road or beside it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inside, readTile } from '../site/v3/overworld_roads_read.js';
import { bestPlaces, joined, sampler } from '../site/v3/overworld_roads_names.js';
import { contoursOf } from '../site/v3/overworld_heights.js';

// @sec: a tile, written by hand
const num = (v) => { const out = []; do { out.push((v % 128) | (v > 127 ? 128 : 0)); v = Math.floor(v / 128); } while (v); return out; }, zig = (v) => (v < 0 ? -v * 2 - 1 : v * 2), field = (f, bytes) => [...num(f * 8 + 2), ...num(bytes.length), ...bytes], str = (t) => [...new TextEncoder().encode(t)];
function layer(name, feats) {
  const keys = [], values = [], at = (a, v) => { if (!a.includes(v)) a.push(v); return a.indexOf(v); };
  const body = feats.flatMap(([tags, pts]) => { let x = 0, y = 0; const geo = []; pts.forEach((p, i) => { if (i < 2) geo.push(...num(i ? (pts.length - 1) * 8 + 2 : 9)); geo.push(...num(zig(p[0] - x)), ...num(zig(p[1] - y))); [x, y] = p; }); return field(2, [...field(2, Object.entries(tags).flatMap(([k, v]) => [...num(at(keys, k)), ...num(at(values, v))])), ...field(4, geo)]); });
  return field(3, [...field(1, str(name)), ...body, ...keys.flatMap((k) => field(3, str(k))), ...values.flatMap((v) => field(4, typeof v === 'number' ? [5 * 8, ...num(v)] : field(1, str(v)))), 5 * 8, ...num(4096)]);
}

test('roads, names and places come out of a tile, other things do not', () => {
  const t = readTile(new Uint8Array([...layer('transportation', [[{ class: 'motorway' }, [[0, 0], [4096, 300]]], [{ class: 'motorway', ramp: 1 }, [[0, 0], [90, 90]]], [{ class: 'rail' }, [[0, 0], [9, 9]]], [{ class: 'minor' }, [[10, 20], [30, 10]]]]),
    ...layer('transportation_name', [[{ class: 'minor', name: 'Camino Peña', 'name:de': 'Nein' }, [[-64, 100], [2048, 100], [4160, 100]]]]), ...layer('place', [[{ class: 'town', name: 'Los Gatos', rank: 7 }, [[1024, 2048]]]]), ...layer('building', [[{ name: 'x' }, [[1, 1]]]])]));
  assert.deepEqual(t.roads.map((r) => r.length), [1, 0, 0, 2, 0]); assert.deepEqual(t.roads[3][1], [10, 20, 30, 10]);
  assert.equal(t.names.length, 1); assert.equal(t.names[0].name, 'Camino Peña'); assert.deepEqual([t.names[0].line[0], t.names[0].line.at(-2)], [0, 1]); // cut at the tile's edge
  assert.deepEqual(t.spots, [{ name: 'Los Gatos', kind: 'town', rank: 7, x: 0.25, y: 0.5 }]);
});
test('a line that leaves the tile and comes back is two', () => { assert.equal(inside([10, 10, 10, -50, 50, -50, 50, 10], 100).length, 2); assert.equal(inside([10, -5, 90, -5], 100).length, 0); });

// @sec: names
const wave = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n)).flat(), tile = (x, names) => ({ z: 4, x, y: 3, names: names.map(([name, line, rank = 3]) => ({ name, ref: '', rank, line })), spots: [] });
const W = 1000, H = 600, where = (x, y) => [(x * 16 - 2) * 400, (y * 16 - 3) * 400], all = (lines, more = {}) => bestPlaces({ lines, spots: [], was: [], w: W, h: H, zoom: 14, where, hidden: () => false, blocks: [], order: { 0: 2, 3: 10 }, size: { 0: 14, 3: 13 }, measure: (t) => ({ wide: t.length * 7 }), ...more });
test('a road through two tiles is one line, whichever way its parts run', () => {
  const l = joined([tile(2, [['Long Road', [0.2, 0.5, 1, 0.5]]]), tile(3, [['Long Road', [0.8, 0.5, 0, 0.5]], ['Other Road', [0, 0.5, 0.5, 0.9]]])], () => true);
  assert.equal(l.length, 2); assert.equal(l.find((q) => q.text === 'Long Road').xy.length, 6);
});
test('a straight road has its name on it, a winding one beside it with its foot on the road', () => {
  const l = joined([tile(2, [['Straight Road', wave(20, (t) => [0.1 + t * 0.8, 0.3])], ['Winding Road', wave(300, (t) => [0.1 + t * 0.8, 0.8 + 0.06 * Math.sin(t * 90)])]])], () => true), out = all(l), a = out.find((q) => q.text === 'Straight Road'), b = out.find((q) => q.text === 'Winding Road');
  assert.ok(a.along && a.straight); assert.ok(b && !b.along && Math.hypot(b.dx, b.dy) > 20); assert.ok(sampler(a.line, a.i, a.f, 40, where)(40)[0] - sampler(a.line, a.i, a.f, 40, where)(-40)[0] > 79);
  const [x, y] = where(b.x, b.y); let near = 1e9; for (let i = 0; i < b.line.xy.length; i += 2) near = Math.min(near, Math.hypot(...where(b.line.xy[i], b.line.xy[i + 1]).map((v, k) => v - [x, y][k]))); assert.ok(near < 8);
});
test('names keep off each other, off what lies on the map, and out of sight behind a hill', () => {
  const roads = Array.from({ length: 30 }, (_, i) => [`Street ${i}`, [0.1, 0.1 + i * 0.01, 0.9, 0.1 + i * 0.01]]), l = joined([tile(2, roads)], () => true), out = all(l), at = out.map((q) => where(q.x, q.y));
  assert.ok(out.length > 2 && out.length < 30); for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.abs(at[i][1] + out[i].dy - at[j][1] - out[j].dy) >= 11 || Math.abs(at[i][0] + out[i].dx - at[j][0] - out[j].dx) > 50);
  assert.equal(all(l, { blocks: [{ x0: 0, y0: 0, x1: W, y1: H }] }).length, 0); assert.equal(all(l, { hidden: () => true }).length, 0);
});
test('a name stays where it was while the map moves a little', () => {
  const l = joined([tile(2, [['Straight Road', wave(40, (t) => [0.05 + t * 0.9, 0.5])]])], () => true), one = all(l), two = all(l, { was: one, where: (x, y) => { const p = where(x, y); return [p[0] + 30, p[1]]; } });
  assert.ok(Math.abs(where(one[0].x, 0)[0] - where(two[0].x, 0)[0]) < 26);
});

// @sec: contour lines
test('contour lines lie where the height passes a step', () => {
  const px = new Uint8ClampedArray(256 * 256 * 4); for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const m = 32768 + 1 + i, k = (j * 256 + i) * 4; px[k] = m >> 8; px[k + 1] = m & 255; px[k + 3] = 255; } // 1 m higher with each point to the east
  const a = contoursOf(px, 256, 100), row = a.subarray(128 * 256, 129 * 256), at = [...row.keys()].filter((i) => row[i] > 30); assert.ok(at.length >= 7 && at.length <= 24); for (const i of at) assert.ok(Math.abs(((1 + i) / 30.48) % 1 - Math.round(((1 + i) / 30.48) % 1)) * 30.48 < 2.1);
});
