/* San Francisco's roads with a top or bottom that was moved after the city was built (world/ends.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { endsId, listWithEnds, withEnds } from '../../site/v3/game/world/ends.js';
import { parseRoads } from '../../site/v3/game/world/roads.js';
import { cutRoute } from '../../site/v3/game/world/runs.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';

const at = (f) => new URL(`../../site/v3/${f}`, import.meta.url), json = (f) => JSON.parse(readFileSync(at(f))), b = readFileSync(at('game/data/roads.bin')), graph = parseRoads(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), { routes } = json('game/data/routes.json');
const red = routes.find((r) => r.id === 'ggh-red'), cut = cutRoute(graph, red, 200, red.length), ends = { city: 'here', edges: graph.nEdges, roads: { 'ggh-red': { start: 'Start: New top', ...cut, length: red.length - 200, drop: 90, drop_m: 90, climb_m: 0, st: cut.poly.map(() => 0), streets: ['9th Avenue'] } } }, runs = [{ id: 'a', of: 'ggh-red' }, { id: 'b', of: 'potrero' }];

test('a moved road lies on the streets it says, the others are untouched, and its weather is that of its streets', () => {
  const now = withEnds(graph, routes, runs, ends), r = now.routes.find((q) => q.id === 'ggh-red'); assert.equal(now.runs, runs); assert.equal(r.start, 'Start: New top'); assert.equal(r.name, red.name); assert.ok(Math.abs(makeRoute(r).length - (red.length - 200)) < 1);
  for (const q of routes) if (q !== red) assert.ok(now.routes.includes(q));
  assert.ok(Math.abs(r.wetCols.length - r.length / 20) <= 2, `${r.wetCols.length}`); assert.ok(r.wetCols.filter((c) => c.length).length > r.wetCols.length * 0.7);
  const had = new Set(red.wetCols.flat()); const all = r.wetCols.flat(); assert.ok(all.filter((c) => had.has(c)).length > all.length * 0.5, 'the columns of the built road');
});
test('on other streets the roads stay as they were built, without runs that belong to the moved one', () => {
  const now = withEnds(graph, routes, runs, { ...ends, edges: 1 }); assert.equal(now.routes, routes); assert.deepEqual(now.runs, [runs[1]]);
});
test('the list of the weather app tells the same', () => {
  const doc = json('data/routes.json'), now = listWithEnds(doc, 'here', ends), r = now.routes.find((q) => q.id === 'ggh-red'); assert.equal(listWithEnds(doc, 'today', ends), doc);
  assert.equal(r.s.length, r.poly.length); assert.equal(r.st.length, r.poly.length); assert.ok(Math.abs(r.s.at(-1) - r.length_m) < 1); assert.deepEqual(r.start, { label: 'Start: New top', p: r.poly[0] }); assert.equal(now.routes.filter((q, i) => q !== doc.routes[i]).length, 1);
});
test('nobody meets on roads that differ', () => { assert.equal(endsId({ roads: {} }), null); assert.ok(endsId(ends)); });
