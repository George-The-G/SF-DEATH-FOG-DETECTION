/* The city's page while it is still loading: what may run by then must not touch anything app.js defines further down. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../site/v3/app.js', import.meta.url), 'utf8');
const at = (text) => { const i = src.indexOf(text); assert.ok(i > 0 && src.indexOf(text, i + 1) < 0, `once in app.js: ${text}`); return i; };
const decl = (name) => { const m = [...src.matchAll(new RegExp(`^let ${name} = null`, 'gm'))]; assert.equal(m.length, 1, `one top level "let ${name}"`); return { i: m[0].index, code: `let ${name} = null;` }; };
/* app.js in small: its real lines in their real order, held up where the page waits for its files, right after `call` */
const held = (i, call) => {
  const parts = [...['CL', 'led', 'flight'].map(decl), { i, code: call }].sort((a, b) => a.i - b.i).map((p) => p.code);
  return new Function('window', 'document', 'asking', 'lift', 'camera', 'controls', `let out; ${parts.join('\n')}\nreturn out;`)(
    {}, { hidden: false }, false, null, { position: { distanceTo: () => 1 } }, { target: null, maxDistance: 1 });
};

test('the timer that gets the Overworld ready early waits for the page', () => {
  const i = at('if (document.hidden || '), line = src.slice(i, src.indexOf('\n', i));
  assert.doesNotThrow(() => held(i, `(() => { ${line} })();`));
});

test('zooming out while the page still loads throws nothing', () => {
  const i = at('onOutward(canvas, '), from = i + 'onOutward(canvas, '.length, check = src.slice(from, src.indexOf(', go, ', from));
  assert.equal(held(i, `out = (${check})();`), true);
});
