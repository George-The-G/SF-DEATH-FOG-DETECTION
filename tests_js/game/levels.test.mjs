/* Gravity first (docs/game/DESIGN.md section 1): a level starts at its high point, ends at its low point, and momentum carries a rider over any flat or uphill stretch between. A new run in routes.json is checked here without any change to this file. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { TUNE } from '../../site/v3/game/sim/rider.js';

const SLACK = 4; // m: a run may crest just after its start and flatten or dip just before its finish
const G = 9.81, PUSH = 4, TOP = 25; // m/s2; m/s after one push at the start; m/s, as fast as a rider dares
/// Metres a rider has to push in the runs that came with the weather app. George chose to keep them. Not for new levels: move the line instead.
const PUSHED = { 'ggh-orange': 100, 'ggh-yellow': 80 };

const load = async (f) => JSON.parse(await readFile(new URL(`../../site/v3/${f}`, import.meta.url), 'utf8')).routes;
const lines = await load('data/routes.json'), roads = await load('game/data/routes.json');

/// Metres of a level where a tucked rider who never pushes again has stopped. poly is [[x, y, z], ...], start to finish.
function pushed(poly) {
  let v2 = PUSH * PUSH, m = 0;
  for (let i = 1; i < poly.length; i++) {
    const [x0, y0, z0] = poly[i - 1], [x1, y1, z1] = poly[i], L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L), d = L / n;
    for (let k = 0; k < n; k++) {
      v2 = Math.min(TOP * TOP, v2 - 2 * (G * (y1 - y0) / n + (TUNE.roll + TUNE.dragTuck * v2) * d));
      if (v2 <= 0) { v2 = 0; m += d; }
    }
  }
  return m;
}

/// What is wrong with a level. Empty when it is fine.
function faults(poly, allowed = 0) {
  const ys = poly.map((p) => p[1]), first = ys[0], last = ys[ys.length - 1], top = Math.max(...ys), low = Math.min(...ys), m = pushed(poly), out = [];
  if (!(last < first)) out.push(`ends at ${last.toFixed(1)} m, not below its start at ${first.toFixed(1)} m`);
  if (top - first > SLACK) out.push(`climbs to ${top.toFixed(1)} m, above its start at ${first.toFixed(1)} m`);
  if (last - low > SLACK) out.push(`ends at ${last.toFixed(1)} m, above its low point at ${low.toFixed(1)} m`);
  if (m > allowed) out.push(`momentum runs out for ${m.toFixed(0)} m`);
  return out;
}

test('every level starts high, ends low and rolls, on the map line and on the road the game builds', (t) => {
  assert.ok(lines.length > 0);
  for (const { id, poly } of lines) {
    const road = roads.find((r) => r.id === id); assert.ok(road, `${id} has no road in game/data/routes.json`);
    t.diagnostic(`${id}: pushed ${pushed(poly).toFixed(0)} m on the map line, ${pushed(road.poly).toFixed(0)} m on the road`);
    assert.deepEqual(faults(poly, PUSHED[id]), [], `${id} in data/routes.json`);
    assert.deepEqual(faults(road.poly, PUSHED[id]), [], `${id} in game/data/routes.json`);
  }
});

test('a short rise after a hill passes; backwards, flat, uphill and long-climb levels fail', () => {
  const line = (...pts) => pts.map(([s, y]) => [s, y, 0]);
  assert.deepEqual(faults(line([0, 50], [200, 30], [240, 33], [400, 10])), [], 'a 3 m rise after a 20 m drop');
  for (const { id, poly } of lines) assert.notDeepEqual(faults([...poly].reverse()), [], `${id} backwards`);
  for (const [why, poly] of [['flat', line([0, 50], [500, 50])], ['crests above the start', line([0, 50], [50, 56], [500, 10])], ['climbs to the finish', line([0, 50], [300, 10], [400, 20])],
    ['a climb too big for the hill before it', line([0, 50], [100, 40], [300, 48], [600, 10])]]) assert.notDeepEqual(faults(poly), [], why);
});
