/* The way from the map into the street (overworld_drop.js) with a pretend browser: the frame opens under the map, the address changes only once the game is there, and every other ending leads to the game's page or back to the map. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDrop } from '../../site/v3/overworld_drop.js';

function browser() {
  const heard = {}, went = [], states = [{ url: 'http://x/v3/overworld.html', state: null }], loc = { get href() { return states.at(-1).url; }, set href(v) { went.push(v); }, replace(v) { went.push(`replace ${v}`); }, reload() { went.push('reload'); } }; let frame = null;
  Object.assign(globalThis, { window: globalThis, location: loc, addEventListener: (k, f) => { heard[k] = f; }, history: { get state() { return states.at(-1).state; }, pushState(state, _, url) { states.push({ url, state }); }, back() { states.pop(); heard.popstate(); } },
    document: { title: 'Map', createElement: () => (frame = { style: {}, contentDocument: { title: 'Game' }, contentWindow: { focus() {}, location: { href: '' } }, remove() { this.gone = true; } }) } });
  const back = [], wrap = { style: {}, classList: { add() {}, remove() {} }, append() {}, before() {} }, stage = { on: false, rest() { stage.rested = true; }, dive() { return stage.dove = { meet(...a) { this.met = a; }, up() { this.gone = true; } }; } }, drop = createDrop({ wrap, stage: () => stage, back: (id) => back.push(id) }); delete globalThis.__drop;
  return { drop, wrap, stage, back, went, heard, get frame() { return frame; }, url: () => loc.href, open: (calm = true) => { drop.open('game.html?track=a', 'a', calm); globalThis.__drop.here(); } };
}
const game = { eye: {}, fly() {}, land() {} };

test('down and up again', () => {
  const b = browser(); b.open(); assert.equal(b.url(), 'http://x/v3/overworld.html'); globalThis.__drop.ready(game);
  assert.equal(b.url(), 'http://x/v3/game.html?track=a'); assert.equal(b.wrap.style.visibility, 'hidden'); assert.ok(b.stage.rested);
  globalThis.__drop.leave(); assert.deepEqual([b.back, b.url(), b.frame.gone, b.drop.on, b.went], [['a'], 'http://x/v3/overworld.html', true, false, []]);
});
test('a game that does not start opens as a page of its own', () => { const b = browser(); b.open(); globalThis.__drop.failed(); assert.deepEqual([b.went, b.drop.on], [['http://x/v3/game.html?track=a'], false]); });
test('another place chosen meanwhile: the frame goes, a late answer changes nothing', () => {
  const b = browser(); b.open(); const late = globalThis.__drop; b.drop.cancel(); late.ready(game); assert.deepEqual([b.frame.gone, b.drop.on, b.went, b.url()], [true, false, [], 'http://x/v3/overworld.html']);
});
test('the game may start anew on its way, but another page in the frame is the browser\'s', () => {
  const b = browser(), at = (u) => { b.frame.contentWindow.location.href = u; b.frame.onload(); }; b.open(); at('http://x/v3/game.html?track=a'); at('http://x/v3/game.html?track=a&live=0'); assert.ok(b.drop.on);
  globalThis.__drop.ready(game); at('http://x/v3/scores.html'); assert.deepEqual(b.went, ['replace http://x/v3/scores.html']);
});
test('Forward to a game that was left opens its page', () => { const b = browser(); globalThis.history.pushState({ drop: 1 }, '', 'http://x/v3/game.html'); b.heard.popstate(); assert.deepEqual(b.went, ['reload']); });
test('a page whose script never came opens by itself at once, not after the long wait', () => {
  const b = browser(); b.drop.open('game.html?track=a', 'a', true); b.frame.onload(); assert.deepEqual([b.went, b.drop.on], [['http://x/v3/game.html?track=a'], false]);
});
test('the zoom sets off at the tap, hands the game its camera, and ends when it arrives; called off, it goes back up', () => {
  const b = browser(); b.stage.on = true; b.stage.id = 'a'; b.open(false); const { dove } = b.stage; assert.ok(dove && !dove.met); globalThis.__drop.ready(game); assert.equal(dove.met[0], game.eye); assert.ok(!b.stage.rested); dove.met[3](); assert.ok(b.stage.rested);
  const c = browser(); c.stage.on = true; c.stage.id = 'a'; c.open(false); c.drop.cancel(); assert.ok(c.stage.dove.gone); assert.equal(c.drop.on, false);
});
test('Back in the middle of the way ends the zoom before the map is there again', () => {
  const b = browser(); b.stage.on = true; b.stage.id = 'a'; b.open(false); globalThis.__drop.ready(game); b.back.push = function (id) { this[0] = [id, b.stage.dove.gone]; }; globalThis.__drop.leave(); assert.deepEqual([...b.back], [['a', true]]);
});
test('looked at, a game gets ready unseen and rests; the tap finds it there and the zoom knows its camera at once', async () => {
  const b = browser(), said = [], g = { ...game, rest: (v) => said.push(v), land: () => said.push('land') }; b.stage.on = true; b.stage.id = 'a'; b.drop.warm('game.html?track=a', 'a', 'dusk'); const { frame } = b; globalThis.__drop.here(); globalThis.__drop.ready(g);
  assert.deepEqual([b.drop.on, frame.inert, b.url()], [false, true, 'http://x/v3/overworld.html']); b.drop.open('game.html?track=a', 'a', false, null, 'dusk'); assert.equal(b.frame, frame); assert.ok(b.stage.dove.met); assert.deepEqual([frame.inert, b.url(), said], [false, 'http://x/v3/game.html?track=a', []]);
  b.stage.dove.met[2](0); b.stage.dove.met[3](); assert.deepEqual(said, [false, 'land']); globalThis.__drop.leave(); assert.ok(frame.gone);
});
test('another hour, another run or nobody looking: the game that waited goes; one that fails says nothing and is not tried again', () => {
  const b = browser(); b.drop.warm('game.html?track=a', 'a', 'dusk'); const first = b.frame; b.drop.warm('game.html?track=a', 'a', 'dusk'); assert.equal(b.frame, first); b.drop.warm('game.html?track=a', 'a', 'noon'); assert.ok(first.gone && b.frame !== first); const second = b.frame; b.drop.cool(); assert.ok(second.gone); assert.equal(b.drop.state, null);
  b.drop.warm('game.html?track=a', 'a', 'dawn'); const third = b.frame; b.drop.open('game.html?track=a', 'a', true, null, 'noon'); assert.ok(third.gone && b.drop.on);
  const c = browser(); c.drop.warm('game.html?track=a', 'a'); globalThis.__drop.here(); globalThis.__drop.failed(true); const bad = c.frame; assert.ok(bad.gone); c.drop.warm('game.html?track=a', 'a'); assert.equal(c.frame, bad); assert.deepEqual([c.went, c.drop.on], [[], false]);
});
