import test from 'node:test';
import assert from 'node:assert/strict';
import { pauseItems } from '../../site/v3/game/ui/pause.js';

const sf = { event: null, reset: true, teach: true, clips: true, save: true, map: false, exit: 'Map', crew: 'Friends', places: '', top: false }, level = { ...sf, map: true, exit: '', top: true, places: 'Drop in' };
const all = { ...level, update: true, teleport: 'Teleport to Ann', screen: 'Screen: side by side', level: 'Change level', split: true }, run = { kind: 'skater', up: false, reset: true, skater: true, quit: 'Quit' };
const labels = (c) => pauseItems(c).map((b) => b.label), ids = (c) => pauseItems(c).map((b) => b.id);

test('a level has the very buttons of San Francisco, in the same order, and its own places after Resume', () => {
  assert.deepEqual(labels(sf), ['Resume', 'Reset', 'Skater', 'Friends', 'Tricks', 'Clips', 'Save', 'Online', 'Map']);
  assert.deepEqual(labels(level).filter((l) => !['To the top', 'Drop in'].includes(l)), labels(sf));
  assert.deepEqual(labels(level).slice(0, 3), ['Resume', 'To the top', 'Drop in']);
});
test('whatever is left out, the order stays, Resume is first and no button comes twice', () => {
  const order = ids({ ...all, riding: false });
  for (const c of [sf, level, all, { ...all, event: run }, { ...all, riding: true }, { ...all, event: { ...run, kind: 'car', quit: 'Get out' } }]) {
    const got = ids(c); assert.equal(got[0], 'resume'); assert.equal(new Set(got).size, got.length); assert.ok(pauseItems(c)[0].primary);
    const at = got.filter((i) => order.includes(i)).map((i) => order.indexOf(i)); assert.deepEqual(at, [...at].sort((a, b) => a - b));
  }
});
test('on a run: Restart and Quit, and friends stay in reach', () => {
  assert.deepEqual(labels({ ...level, event: run }), ['Resume', 'Restart', 'Reset', 'Skater', 'Friends', 'Tricks', 'Clips', 'Save', 'Online', 'Quit']);
  assert.ok(!labels({ ...level, event: { ...run, skater: false } }).includes('Skater')); // with others online his body is fixed for the run
});
test('in a vehicle nothing of the board is offered', () => {
  assert.deepEqual(labels({ ...level, event: { ...run, kind: 'car', quit: 'Get out' } }), ['Resume', 'Restart', 'Reset car', 'Friends', 'Clips', 'Online', 'Get out']);
  assert.deepEqual(labels({ ...level, event: { ...run, kind: 'car', up: true, reset: false, quit: 'Get out' } }), ['Resume', 'To the top', 'Friends', 'Clips', 'Online', 'Get out']);
  assert.deepEqual(labels({ ...sf, riding: true }), ['Resume', 'Get off', 'Skater', 'Friends', 'Clips', 'Online', 'Map']);
});
