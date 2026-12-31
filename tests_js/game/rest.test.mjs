import test from 'node:test'; import assert from 'node:assert/strict';
import { watchRest } from '../../site/v3/city/rest.js';

const page = () => { const on = {}, win = { addEventListener: (t, f, o) => { assert.ok(o.capture && o.passive); (on[t] ||= []).push(f); }, removeEventListener: (t, f) => { on[t] = on[t].filter((q) => q !== f); } }; return { win, on, say: (type, e = {}) => { for (const f of on[type] || []) f({ type, target: null, ...e }); } }; };

test('a page is at rest only when nothing was touched for a while and nothing is held', () => {
  let t = 0; const { win, on, say } = page(), went = [], rest = watchRest(win, (o) => went.push(o), () => t);
  assert.equal(rest.for(1500), false); t = 1500; assert.equal(rest.for(1500), true); assert.equal(rest.for(10000), false);
  say('touchstart', { touches: [1] }); say('pointerdown', { pointerType: 'touch', buttons: 1, target: 'slider' }); say('pointercancel', { pointerType: 'touch' }); t += 9000; assert.equal(rest.for(1500), false, 'a finger lies still on the slider');
  say('touchend', { touches: [] }); assert.equal(rest.for(1500), false); t += 1500; assert.equal(rest.for(1500), true); assert.deepEqual(went, ['slider']);
  say('pointerdown', { pointerType: 'mouse', buttons: 1 }); t += 9000; assert.equal(rest.for(1500), false); say('pointerup', { pointerType: 'mouse', buttons: 0 }); t += 1500; assert.equal(rest.for(1500), true);
  say('keydown', { code: 'ArrowRight', target: 'run' }); t += 9000; assert.equal(rest.for(1500), false); say('keyup', { code: 'ArrowRight' }); t += 1500; assert.equal(rest.for(1500), true); assert.equal(went.at(-1), 'run');
  say('keydown', { code: 'Tab' }); say('blur', { target: win }); t += 1500; assert.equal(rest.for(1500), true, 'a key let go in another window');
  for (const q of ['wheel', 'input', 'scroll']) { say(q); assert.equal(rest.for(1500), false, q); t += 1500; } rest.touch(); assert.equal(rest.for(1), false); rest.dispose(); assert.ok(Object.values(on).every((l) => !l.length));
});
