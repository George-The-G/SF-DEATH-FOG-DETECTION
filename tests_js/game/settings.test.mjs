/* What Settings keeps on the device: the player's camera and the frame rate figure. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMe } from '../../site/v3/game/open/me.js';
import { createRate } from '../../site/v3/game/ui/rate.js';

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('the camera starts as the game has it, is kept within its ends, and can be reset', () => {
  const s = store(), me = createMe({ storage: s });
  assert.deepEqual(me.view, { tilt: 0, lens: 0, reach: 0 });
  me.setView('tilt', 0.5); me.setView('lens', 9); me.setView('reach', 'far'); me.setView('other', 1);
  assert.deepEqual(createMe({ storage: s }).view, { tilt: 0.5, lens: 1, reach: 0 });
  me.resetView();
  assert.deepEqual(createMe({ storage: s }).view, { tilt: 0, lens: 0, reach: 0 });
});

test('the frame rate figure is off until asked for, and counts frames', () => {
  const s = store(), el = { setAttribute() {}, remove() {} }, doc = { createElement: () => el }, root = { appendChild() {} };
  const rate = createRate({ doc, root, store: s });
  assert.equal(el.hidden, true);
  rate.set(true);
  for (let t = 1000; t <= 1600; t += 20) rate.frame(t);
  assert.equal(el.textContent, '50 fps');
  assert.equal(createRate({ doc, root, store: s }).on(), true);
});
