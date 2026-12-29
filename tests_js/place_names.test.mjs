// A place's name is drawn only when the spot can be seen: not through a building or over a hill.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inSight } from '../site/v3/game/render/places.js';
import { VIEW_EX } from '../site/v3/game/render/scale.js';

const eye = { x: 0, y: 4, z: 0 }, name = { x: 60, y: 5.5, z: 0 };
const block = (x0, x1, top) => ({ roofAt: (x) => (x > x0 && x < x1 ? top : -Infinity), terrain: { at: () => 0 } });

test('a house between hides the name, a low wall does not', () => {
  assert.equal(inSight(block(20, 28, 10), eye, name), false);
  assert.equal(inSight(block(20, 28, 2), eye, name), true);
});

test('a hill crest hides the name, flat ground does not', () => {
  assert.equal(inSight({ terrain: { at: (x) => (x > 20 && x < 40 ? 8 / VIEW_EX : 0) } }, eye, name), false);
  assert.equal(inSight({ terrain: { at: () => 0 } }, eye, name), true);
});

test('a place right against a wall keeps its name', () => {
  assert.equal(inSight(block(58, 70, 12), eye, name), true);
});
