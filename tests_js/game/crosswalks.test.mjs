/* Crosswalks at stop signs (render/dress.js): only where there is a sidewalk to walk from. Street photos of canyon roads show none, and the game painted one at every side road. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { dressEdge } from '../../site/v3/game/render/dress.js';

/// One straight street of 100 m with a stop at its far end. full: how wide the sidewalk of each side is (m), or none for a level without any; here: what is left of it at a place.
function street({ full = null, here = full, kerbs = true } = {}) {
  const graph = { edgeLen: [100], edgeHalfW: [4], edgeFlags: [0], edgeClass: [1], edgeA: [0], edgeB: [1], nodeR: [5, 5], nodeCtl: [0, 1] };
  const world = { graph, kerbs, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { onRoad: true, edge: 0, node: -1, y: 0 }), road: { along: (e, s, lat, o) => Object.assign(o, { x: s, y: 0, z: lat, tx: 1, tz: 0, grade: 0 }) } };
  if (full) world.walks = { wide: (e, s, side) => here(side), fullAt: (e, side) => full(side) }; return world;
}
const stripes = (o) => dressEdge(street(o), 0, { parked_cars: false, trees: false, wires: false }).stripes.length;

test('a crosswalk where there is a sidewalk, on one side or both, or where the city has them everywhere', () => {
  assert.ok(stripes() > 3); assert.ok(stripes({ full: () => 1.5 }) > 3); assert.ok(stripes({ full: (side) => (side > 0 ? 1.5 : 0) }) > 3);
});
test('none on a road without sidewalks, also where another street of the level has them', () => {
  assert.equal(stripes({ kerbs: false }), 0); assert.equal(stripes({ full: () => 0 }), 0);
});
test('a crosswalk also where another roadway leaves the sidewalk no room, as on Taraval and Market Street', () => {
  assert.ok(stripes({ full: () => 3, here: () => 0 }) > 3);
});
