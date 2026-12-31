/** Pumping: quick weaves keep him rolling on a flat road, by where his weight goes and nothing else (PUMP in skater/biomech.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
const { createCompare } = await import('../../site/v3/animations/compare.js');

// Good pavement goes down by 2 %, so -0.02 is flat
const speeds = ({ every, wide = 80, mph = 12, steep = -0.02, secs = 20, set = { 'deck.flex': 35 } }) => {
  const C = createCompare({ alone: true }); C.load({ id: 'x', ride: 'carves', wide, every, mph, steep, sides: [{ name: 'before', set, tune: { 'biomech.PUMP.on': 0 } }, { name: 'now', set }] });
  for (let i = 0; i < secs * 60; i++) C.step(1 / 60); return C.riders.map((q) => q.body.s.speed);
};

test('quick, hard weaves keep him rolling where they used to stop him', () => {
  const [before, now] = speeds({ every: 0.85, wide: 100, secs: 30 }); assert.ok(before < 1.5, `before ${before}`); assert.ok(now > 3.6 && now < 5, `now ${now} m/s, a beginner pumps at 4, the best at 5.5 to 7`);
});

test('slow, wide turns give next to nothing, and still slow him on a hill', () => {
  const [before, now] = speeds({ every: 5, wide: 60 }); assert.ok(Math.abs(now - before) < 0.6, `${before} to ${now}`);
  const straight = speeds({ every: 5, wide: 0, mph: 18, steep: 0.04 })[1], turning = speeds({ every: 3.5, mph: 18, steep: 0.04 })[1]; assert.ok(turning < straight - 1, `${turning} in turns, ${straight} straight on`);
});

test('rolling straight on it does nothing, and it never makes him faster and faster', () => {
  const [a, b] = speeds({ every: 2, wide: 0 }); assert.ok(Math.abs(a - b) < 1e-6);
  for (const every of [0.8, 1.2, 1.6]) { const v = speeds({ every, mph: 25, secs: 30 })[1]; assert.ok(v < 8, `${v} m/s after 30 s at ${every}`); }
});


test('in weaves that only just keep him going, a flexy deck holds its speed better than a stiff one, a cambered one best', () => {
  const C = createCompare({ alone: true }), flex = { 'deck.flex': 35 }; C.load({ id: 'x', ride: 'carves', wide: 80, every: 1, mph: 12, steep: -0.02, sides: [{ name: 'stiff' }, { name: 'flexy', set: flex }, { name: 'camber', set: { ...flex, 'deck.rocker': -12 } }] });
  for (let i = 0; i < 1200; i++) C.step(1 / 60); const [stiff, flexy, camber] = C.riders.map((q) => q.body.s.speed); assert.ok(flexy > stiff && camber > flexy && camber < 1.35 * stiff, `${stiff} ${flexy} ${camber}`);
});
