import test from 'node:test';
import assert from 'node:assert/strict';
import { faults } from '../../site/v3/game/world/build.js';
import { signObject, stopFace, parseSigns } from '../../site/v3/game/world/signs.js';

const posts = [
  { kind: 'stop', tx: 1, tz: 0, rx: 0, rz: 1 },
  { kind: 'light', tx: 0, tz: -1, rx: 1, rz: 0, arm: 0 },
  { kind: 'light', tx: 0, tz: -1, rx: 1, rz: 0, arm: 9 },
];

test('every sign and signal follows the build rules, on level ground and on a slope', () => {
  for (const ground of [() => 0, (x, z) => 0.3 * x + 0.2 * z]) for (const o of posts) {
    const y = ground(10, 10), foot = y - 0.5;
    assert.deepEqual(faults(signObject({ ...o, x: 10, z: 10, y, foot }), ground), []);
  }
});

test('the face of a stop sign stays inside its plate', () => {
  for (const { pts } of stopFace()) for (const [u, v] of pts) assert.ok(Math.hypot(u, v) <= 0.45 / Math.cos(Math.PI / 8) + 1e-9);
});

test('a file that is not the signs file is refused', () => {
  assert.throws(() => parseSigns(new Uint8Array(16).buffer), /bad signs file/);
});
