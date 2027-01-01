/* The game as a program on the computer: what the page adds then (site/v3/desk.js), and which addresses the program takes for the game (tools/desktop/app/places.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { deskActs, deskButtons } from '../site/v3/desk.js';
const { GAME, channelOf, isWeb, startAt, allowed, plainAgent } = createRequire(import.meta.url)('../tools/desktop/app/places.js');

const program = (channel) => { const did = []; return { did, deathFogApp: { channel, play: (c) => did.push(c), quit: () => did.push('quit'), ready() {} }, document: { createElement: () => ({ dataset: {} }) } }; };
test('a browser gets nothing more', () => { assert.deepEqual(deskActs({}), []); assert.deepEqual(deskActs({ deathFogApp: {} }), []); assert.deepEqual(deskButtons('x', [{ id: 'split', label: 'Split screen', go() {} }], {}), []); });
test('the program gets the other version and Quit', () => {
  for (const [here, other, word] of [['live', 'beta', 'Play beta'], ['beta', 'live', 'Play live']]) { const w = program(here), l = deskActs(w); assert.deepEqual(l.map((d) => d.label), [word, 'Quit game']); l.forEach((d) => d.go()); assert.deepEqual(w.did, [other, 'quit']); }
});
test('a page in a frame asks the pages around it, but a view of a split screen shows nothing', () => {
  const top = program('beta'); top.parent = top; const world = { parent: top }, level = { parent: world }; assert.equal(deskActs(world).length, 2); deskActs(level)[1].go(); assert.deepEqual(top.did, ['quit']);
  const seat = { parent: top, __seat: {} }; assert.deepEqual(deskActs(seat), []); assert.deepEqual(deskActs({ parent: { parent: seat } }), []);
  const alone = {}; alone.parent = alone; assert.deepEqual(deskActs(alone), []); assert.deepEqual(deskActs({ parent: { get deathFogApp() { throw new Error('another site'); } } }), []);
});
test('as buttons, with others before them', () => { const w = program('beta'), l = deskButtons('tm-row', [{ id: 'split', label: 'Split screen', go() {} }], w); assert.deepEqual(l.map((b) => b.dataset.desk), ['split', 'desk-other', 'desk-quit']); l[2].onclick(); assert.deepEqual(w.did, ['quit']); });
test('only the two addresses are the game', () => {
  assert.equal(channelOf(GAME.live + 'game.html?track=x'), 'live'); assert.equal(channelOf(GAME.beta + 'party.html'), 'beta');
  for (const u of [new URL('/other/', GAME.live).href, GAME.beta.replace('https://', 'https://x.'), GAME.beta.replace('https:', 'http:'), 'https://example.org/v3/', 'file:///c:/x.html', 'nonsense']) assert.equal(channelOf(u), null, u);
  assert.equal(isWeb('https://example.org'), true); assert.equal(isWeb('file:///c:/x'), false); assert.equal(isWeb('steam://run/1'), false);
});
test('it starts with the version chosen last', () => { assert.equal(startAt('live'), 'live'); assert.equal(startAt('beta'), 'beta'); assert.equal(startAt(null), GAME.first); assert.equal(startAt('x'), GAME.first); });
test('the page may not start other programs or look through the camera', () => {
  assert.equal(allowed('fullscreen', GAME.beta), true); for (const what of ['openExternal', 'media', 'geolocation', 'notifications']) assert.equal(allowed(what, GAME.beta), false, what); assert.equal(allowed('fullscreen', 'https://example.org/'), false);
});
test('the browser goes by its own name, whatever the game is called', () => {
  const plain = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';
  for (const name of ['DeathFog', 'BigHill', 'skate-desktop']) assert.equal(plainAgent(plain.replace(' Chrome/', ` ${name}/1.0.0 Chrome/`).replace(' Safari/', ' Electron/45.8.3 Safari/')), plain);
});
