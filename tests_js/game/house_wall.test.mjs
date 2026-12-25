/* The new skater against the houses: ridden straight into one, he gets away again by pushing, however the player goes about it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { createBody } from '../../site/v3/game/skater/player.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';

const read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const D = await loadWorld({ base: new URL('../../site/v3/', import.meta.url).href, read }), W = createWorld(D), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const SPOTS = [['potrero', 60, 1], ['ggh-yellow', 1124, 1], ['ggh-orange', 60, -1], ['ggh-orange', 527, -1], ['ggh-green', 60, 1], ['ggh-green', 1258, -1]];

test('he gets away from a house he rode into: steering while pushing, turning first, or only pushing', () => {
  const bad = []; let met = 0;
  for (const [id, at, side] of SPOTS) for (const angle of [1, 1.3, 1.57]) for (const way of ['steer and push', 'turn first', 'only push']) {
    const p = {}, b = createBody(W, 'skater'), touch = {}, env = { tick: 0, wetMinute: 0, cars: null }, go = (steer, push) => b.step({ steer, thr: push ? 76 : 0, btn: push ? 16 : 0 }, env, () => {}); makeRoute(D.routes.find((r) => r.id === id)).at(at, p);
    b.place(p.x, p.z, Math.atan2(p.tz, p.tx) + side * angle, 4.5); let t = 0; for (; t < 900; t++) { go(0, t % 70 < 18 && b.s.speed < 4); if (t > 30 && b.s.speed < 1.2 && W.collide(b.s.x, b.s.z, 0.6, touch).hits) break; }
    if (t === 900) continue; met++; const { x, z } = b.s; let k = 0;
    for (; k < 1200 && Math.hypot(b.s.x - x, b.s.z - z) < 4; k++) { const off = wrap(Math.atan2(p.z - b.s.z, p.x - b.s.x) - b.s.h); go(way === 'only push' ? 0 : Math.round(110 * Math.max(-1, Math.min(1, off * 2))), (way !== 'turn first' || Math.abs(off) < 0.5) && k % 66 < 18); assert.ok(Number.isFinite(b.s.x + b.s.z + b.s.h)); }
    if (k === 1200) bad.push(`${id} ${at} ${angle} ${way}`);
  }
  assert.ok(met >= 12, `he met only ${met} houses`); assert.deepEqual(bad, []);
});
