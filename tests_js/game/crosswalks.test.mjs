/* Crosswalks at stop signs (render/dress.js): only where there is a sidewalk to walk from. Street photos of canyon roads show none, and the game painted one at every side road. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { dressEdge } from '../../site/v3/game/render/dress.js';

/// One straight street of 100 m with a stop at its far end. wide: the sidewalk's width (m) at (s, side), or none for a level without any.
function street({ wide = null, kerbs = true } = {}) {
  const graph = { edgeLen: [100], edgeHalfW: [4], edgeFlags: [0], edgeClass: [1], edgeA: [0], edgeB: [1], nodeR: [5, 5], nodeCtl: [0, 1] };
  const world = { graph, kerbs, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { onRoad: true, edge: 0, node: -1, y: 0 }), road: { along: (e, s, lat, o) => Object.assign(o, { x: s, y: 0, z: lat, tx: 1, tz: 0, grade: 0 }) } };
  if (wide) world.walks = { wide: (e, s, side) => wide(s, side) }; return world;
}
const stripes = (o) => dressEdge(street(o), 0, { parked_cars: false, trees: false, wires: false }).stripes.length;

test('a crosswalk where there is a sidewalk, on one side or both, or where the city has them everywhere', () => {
  assert.ok(stripes() > 3); assert.ok(stripes({ wide: () => 1.5 }) > 3); assert.ok(stripes({ wide: (s, side) => (side > 0 ? 1.5 : 0) }) > 3);
});
test('none on a road without sidewalks, also where another street of the level has them, or this one further off', () => {
  assert.equal(stripes({ kerbs: false }), 0); assert.equal(stripes({ wide: () => 0 }), 0); assert.equal(stripes({ wide: (s) => (s < 50 ? 1.5 : 0) }), 0);
});
