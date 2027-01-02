/* The one Settings page: what stands on it, what is left out, and that a change reaches what it is about. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSettings } from '../../site/v3/game/ui/settings.js';
import { partsHtml, columnsOf } from '../../site/v3/ui/parts.js';

const ids = (s) => Object.fromEntries(s.tabs().map((t) => [t.id, s.parts(t.id).map((p) => p.id)])), bag = (v) => ({ get: () => v.v, set: (x) => { v.v = x; } });
test('with nothing to set there is one page with the units', () => assert.deepEqual(ids(createSettings()), { game: ['units'] }));
test('each thing that is there has its line, and the camera only where a rider stands behind the page', () => {
  let rides = true; const view = { tilt: 0, lens: 0, reach: 0 }, q = { v: 'auto' }, seen = [];
  const s = createSettings({ audio: { muted: () => false, setMuted: (m) => seen.push(['muted', m]), musicMuted: () => true, setMusicMuted() {} }, lessons: { hints: true, setHints: (on) => seen.push(['hints', on]) }, camera: { get: () => view, set: (k, v) => { view[k] = v; }, reset: () => { view.tilt = 0; } }, graphics: bag(q), rides: () => rides });
  assert.deepEqual(ids(s), { game: ['hints', 'sound', 'music', 'units'], camera: ['cam-tilt', 'cam-lens', 'cam-reach', 'cam-reset'], picture: ['picture'] });
  rides = false; assert.deepEqual(s.tabs().map((t) => t.id), ['game', 'picture']);
  s.set('sound', false); s.set('hints', false); assert.deepEqual(seen, [['muted', true], ['hints', false]]);
  assert.equal(s.set('picture', 'saver'), true); assert.equal(q.v, 'saver');
  assert.equal(s.slide('cam-tilt', 50), true); assert.equal(view.tilt, 0.5); assert.equal(s.act('cam-reset'), true); assert.equal(view.tilt, 0); assert.equal(s.slide('steer', 20), false);
  const html = partsHtml(s.parts('game')); assert.match(html, /role="switch" aria-checked="true" data-part="hints"/); assert.match(html, /aria-checked="false" data-part="music"/);
});
test('no line of choices has a single one left over', () => { for (let n = 2; n < 13; n++) for (const long of [false, true]) { const k = columnsOf(n, long); assert.ok(n <= k || n % k !== 1, `${n} in ${k}`); } });
test('what somebody wrote is never markup', () => assert.ok(!partsHtml([{ t: 'row', id: 'a', label: '<b>', value: '"<i>' }]).includes('<i>"')));
