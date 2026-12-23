import test from 'node:test';
import assert from 'node:assert/strict';
import { lampDots } from '../../site/v3/city/lights.js';
import { lampPosts } from '../../site/v3/game/render/city.js';

// one straight 200 m street, climbing 10 m
const graph = { nEdges: 1, polyOff: [0, 2], ps: [0, 200], px: [0, 200], py: [0, 10], pz: [0, 0], edgeA: [0], edgeB: [1], edgeHalfW: [5] };

test('a dot above every lamp post, with a rank that thins them from far off', () => {
  const posts = lampPosts(graph), dots = lampDots(graph, 1.5);
  assert.ok(posts.length > 2);
  assert.equal(dots.length, posts.length * 4);
  posts.forEach((p, i) => {
    assert.ok(Math.abs(dots[i * 4] - p.x) < 1e-3 && Math.abs(dots[i * 4 + 2] - p.z) < 1e-3);
    assert.ok(Math.abs(dots[i * 4 + 1] - (p.y + 7.5) * 1.5) < 1e-3);
    assert.ok(dots[i * 4 + 3] >= 0 && dots[i * 4 + 3] < 1);
  });
});
