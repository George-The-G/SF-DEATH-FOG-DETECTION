import test from 'node:test';
import assert from 'node:assert/strict';
import { pauseItems } from '../../site/v3/game/ui/pause.js';

const sf = { event: null, reset: true, teach: true, clips: true, save: true, map: false, exit: 'Map', crew: 'Friends', places: '', top: false }, level = { ...sf, map: true, exit: '', top: true, places: 'Start from' };
const all = { ...level, update: true, teleport: 'Teleport to Ann', screen: 'Screen: side by side', level: 'Change level', split: true }, run = { kind: 'skater', up: false, reset: true, skater: true, quit: 'Quit' };
const labels = (c) => pauseItems(c).map((b) => b.label), ids = (c) => pauseItems(c).map((b) => b.id), of = (c, at) => pauseItems(c).filter((b) => b.at === at).map((b) => b.label);

test('a level has the very parts of San Francisco, in the same order, and its own places first', () => {
  assert.deepEqual(of(sf, 'row'), ['Skater', 'Tricks', 'Friends', 'Clips', 'Map']); assert.deepEqual(of(sf, 'tile'), ['Reset', 'Save ride', 'Settings', 'Help']);
  assert.deepEqual(of(level, 'row'), ['Start from', ...of(sf, 'row')]); assert.deepEqual(of(level, 'tile'), ['To the top', ...of(sf, 'tile')]);
});
test('whatever is left out, the order stays, Resume is the one solid button and nothing comes twice', () => {
  const order = ids({ ...all, riding: false });
  for (const c of [sf, level, all, { ...all, event: run }, { ...all, riding: true }, { ...all, event: { ...run, kind: 'car', quit: 'Get out' } }]) {
    const got = ids(c); assert.deepEqual(of(c, 'main'), ['Resume']); assert.equal(new Set(got).size, got.length);
    const at = got.filter((i) => order.includes(i)).map((i) => order.indexOf(i)); assert.deepEqual(at, [...at].sort((a, b) => a - b));
  }
});
test('on a run: Restart and Quit, and friends stay in reach', () => {
  assert.deepEqual(labels({ ...level, event: run }), ['Resume', 'Skater', 'Tricks', 'Friends', 'Clips', 'Quit', 'Restart', 'Reset', 'Save ride', 'Settings', 'Help']);
  assert.ok(!labels({ ...level, event: { ...run, skater: false } }).includes('Skater')); // with others online his body is fixed for the run
});
test('in a vehicle nothing of the board is offered', () => {
  assert.deepEqual(labels({ ...level, event: { ...run, kind: 'car', quit: 'Get out' } }), ['Resume', 'Friends', 'Clips', 'Get out', 'Restart', 'Reset car', 'Settings', 'Help']);
  assert.deepEqual(labels({ ...level, event: { ...run, kind: 'car', up: true, reset: false, quit: 'Get out' } }), ['Resume', 'Friends', 'Clips', 'Get out', 'To the top', 'Settings', 'Help']);
  assert.deepEqual(labels({ ...sf, riding: true }), ['Resume', 'Get off', 'Skater', 'Friends', 'Clips', 'Map', 'Settings', 'Help']);
});
test('each says how it stands, at the right of its line', () => { assert.equal(pauseItems({ ...sf, now: { crew: 'Offline' } }).find((b) => b.id === 'crew').value, 'Offline'); assert.equal(pauseItems(sf)[1].value, ''); });
