import test from 'node:test';
import assert from 'node:assert/strict';
import { landMap } from '../../site/v3/city/land.js';

// 600 x 600 m: buildings west of x = 300; one low street along z = 450 and one high one (a bridge) along z = 150
const roofAt = (x) => (x < 300 ? 10 : -Infinity);
const graph = { nEdges: 2, polyOff: [0, 2, 4], px: [300, 600, 300, 600], pz: [450, 450, 150, 150], py: [0.3, 0.3, 6, 6], edgeHalfW: [5, 5] };
const m = landMap({ graph, roofAt, x0: 0, z0: 0, width: 600, depth: 600 });
const at = (x, z, c) => m.data[(Math.floor(z / 30) * m.nx + Math.floor(x / 30)) * 2 + c];

test('open ground is where no building is near', () => {
  assert.equal(at(100, 300, 0), 0);
  assert.equal(at(500, 300, 0), 255);
});
test('a street at sea level is marked as land, a bridge over it is not', () => {
  assert.equal(at(450, 450, 1), 255);
  assert.equal(at(450, 150, 1), 0);
  assert.equal(at(450, 300, 1), 0);
});
