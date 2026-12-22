import test from 'node:test';
import assert from 'node:assert/strict';
import { landmarkParts } from '../../site/v3/city/landmarks.js';

const { struts, dots } = landmarkParts();

test('every strut and light has finite numbers inside the map, and no strut has zero length', () => {
  for (const s of struts) {
    assert.ok(s.every(Number.isFinite));
    assert.ok(Math.hypot(s[3] - s[0], s[4] - s[1], s[5] - s[2]) > 0.1);
    for (const [x, z] of [[s[0], s[2]], [s[3], s[5]]]) assert.ok(x > 0 && x < 17100 && z < 0 && z > -16220);
  }
  for (const d of dots) assert.ok(d.every(Number.isFinite));
});

test('the Golden Gate towers reach 227 m above the sea', () => {
  const legs = struts.filter((s) => s[4] === 227 && s[1] === 0);
  assert.equal(legs.length, 4);
});
