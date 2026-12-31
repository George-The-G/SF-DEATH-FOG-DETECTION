/* Metric or imperial (game/core/units.js): imperial unless metric was chosen, and what is said in each. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../../site/v3/game/core/units.js';
import { said } from '../../site/v3/game/open/bench.js';
import { BUSHING, WHEELS, TRUCK } from '../../site/v3/game/skater/workshop.js';

const all = () => [U.speed(11.176), U.away(20), U.away(400), U.away(5000), U.long(3218.688), U.height(100), U.short(10), `${Math.round(U.tempNum(20))}${U.tempUnit()}`, U.rain(2.54), U.bodyHeight(70), U.weightNum(200)];
const gear = () => [said(BUSHING.find((f) => f.key === 'dia'), 22), said(BUSHING.find((f) => f.key === 'high'), 15), said(WHEELS.find((f) => f.key === 'dia'), 70), said(TRUCK.find((f) => f.key === 'hanger'), 180)];

test('imperial until metric is chosen, and both ways round', () => {
  assert.equal(U.isMetric(), false);
  assert.deepEqual(all(), ['25 mph', '70 ft', '0.2 mi', '3.1 mi', '2.0 mi', '328 ft', '33 ft', '68°F', '0.10 in', "5'10\"", 200]);
  const g = gear(); assert.deepEqual(g, ['0.87 in', '0.59 in', '70 mm', '180 mm']);
  let told = 0; const off = U.onUnits(() => told++);
  U.setUnits('metric'); assert.equal(told, 1);
  assert.deepEqual(all(), ['40 km/h', '20 m', '400 m', '5.0 km', '3.2 km', '100 m', '10 m', '20°C', '2.5 mm', '178 cm', 91]);
  assert.deepEqual(gear(), g, 'gear keeps its own units');
  off(); U.setUnits('imperial'); assert.equal(told, 1);
});

test('a written effect is read in the chosen units; mm and in stay', () => {
  const t = 'Begun at 18 mph, 12 m on an 8 in deck with 10 mm drop, at 140 lb.';
  assert.equal(U.prose(t), 'Begun at 18 mph, 39 ft on an 8 in deck with 10 mm drop, at 140 lb.');
  U.setUnits('metric'); assert.equal(U.prose(t), 'Begun at 29 km/h, 12 m on an 8 in deck with 10 mm drop, at 64 kg.'); U.setUnits('imperial');
});

test('a place name is read in the chosen units', () => {
  assert.deepEqual([U.placeName('Road: Pull off at 1.2 km to Bottom'), U.placeName('Tuna Canyon Park (1,580 ft)'), U.placeName(undefined)], ['Road: Pull off at 0.7 mi to Bottom', 'Tuna Canyon Park (1,580 ft)', undefined]);
  U.setUnits('metric'); assert.deepEqual([U.placeName('Pull off at 1.2 km'), U.placeName('Tuna Canyon Park (1,580 ft)')], ['Pull off at 1.2 km', 'Tuna Canyon Park (482 m)']); U.setUnits('imperial');
});

test('the scores page says its speeds and lengths in the chosen units', async () => {
  const { rows } = await import('../../site/v3/scores.js'), all = () => rows().flatMap((t) => t.rows.map((r) => r.join(': '))).join('\n');
  assert.match(all(), / mph/); assert.doesNotMatch(all(), /m\/s|metre/);
  U.setUnits('metric'); assert.match(all(), / km\/h/); assert.doesNotMatch(all(), /m\/s|mph|foot/); U.setUnits('imperial');
  U.setUnits('metric'); assert.match(all(), /Rank S: 129 a metre/); U.setUnits('imperial'); // points.js's own number, not a rounded one
});
