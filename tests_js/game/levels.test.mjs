/* Gravity first (docs/game/DESIGN.md section 1): every level starts at its high point and ends at its low point. A new run in routes.json is checked here without any change to this file. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadWorld } from '../../site/v3/game/world/index.js';

const SLACK = 4; // m: a run may crest just after its start and flatten or dip just before its finish
const base = new URL('../../site/v3/', import.meta.url);
const read = async (u) => { const b = await readFile(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const { routes: lines } = JSON.parse(await readFile(new URL('data/routes.json', base), 'utf8'));
const { graph: g, routes: roads } = await loadWorld({ base, read });

/// What is wrong with a level whose ground heights, start to finish, are ys. Empty when it is fine.
function faults(ys) {
  const first = ys[0], last = ys[ys.length - 1], top = Math.max(...ys), low = Math.min(...ys), out = [];
  if (!(last < first)) out.push(`ends at ${last.toFixed(1)} m, not below its start at ${first.toFixed(1)} m`);
  if (top - first > SLACK) out.push(`climbs to ${top.toFixed(1)} m, above its start at ${first.toFixed(1)} m`);
  if (last - low > SLACK) out.push(`ends at ${last.toFixed(1)} m, above its low point at ${low.toFixed(1)} m`);
  return out;
}

test('every level starts high and ends low, on the map line and on the road the game builds', () => {
  assert.ok(lines.length > 0);
  for (const { id, poly } of lines) {
    assert.deepEqual(faults(poly.map((p) => p[1])), [], `${id} in data/routes.json`);
    const road = roads.find((r) => r.id === id); assert.ok(road, `${id} has no road in game/data/routes.json`);
    const ys = [];
    for (const [e, dir] of road.edges) { const y = Array.from(g.py.subarray(g.polyOff[e], g.polyOff[e + 1])); ys.push(...(dir > 0 ? y : y.reverse())); }
    assert.deepEqual(faults(ys), [], `${id} on the game's roads`);
  }
});

test('the check catches a level run backwards, a flat one, a hill in the middle and a climb to the finish', () => {
  for (const { id, poly } of lines) assert.notDeepEqual(faults(poly.map((p) => p[1]).reverse()), [], `${id} backwards`);
  for (const ys of [[50, 50], [50, 70, 10], [50, 10, 30]]) assert.equal(faults(ys).length, 1, String(ys));
});
