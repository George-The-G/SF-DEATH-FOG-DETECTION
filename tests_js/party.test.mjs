/* The split screen: seats, the shape of the screen, settings of one's own, and the QR code. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSeats, layoutOf, layoutName, nextLayout, shelf, aloneFor, furnish, cellar, KEYS } from '../site/v3/party_seats.js';
import { qrOf } from '../site/v3/party_qr.js';

const box = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, m }; };

test('each controller gets one seat, four at most', () => {
  const s = createSeats(); assert.equal(s.press(2).seat.n, 1); assert.equal(s.press(2), null); assert.equal(s.press(KEYS).seat.n, 2); s.press(0); s.press(1); assert.equal(s.press(3), null); assert.deepEqual(s.list.map((q) => q.n), [1, 2, 3, 4]);
});
test('a seat waits for its controller, and any free one can take it', () => {
  const s = createSeats(), a = s.press(0).seat; s.press(1); s.lost(0); assert.equal(a.who, null); const r = s.press(5); assert.equal(r.back, true); assert.equal(r.seat, a); assert.equal(s.of(5).n, 1);
});
test('the lowest free number is given again', () => { const s = createSeats(), a = s.press(0).seat; s.press(1); s.leave(a); assert.equal(s.press(3).seat.n, 1); assert.deepEqual(s.list.map((q) => q.n), [1, 2]); });
test('the shape of the screen', () => {
  assert.deepEqual([1, 2, 3, 4].map((n) => layoutOf('side', n)), [{ cols: 1, rows: 1 }, { cols: 2, rows: 1 }, { cols: 3, rows: 1 }, { cols: 4, rows: 1 }]);
  assert.deepEqual([1, 2, 3, 4].map((n) => layoutOf('grid', n)), [{ cols: 1, rows: 1 }, { cols: 1, rows: 2 }, { cols: 2, rows: 2 }, { cols: 2, rows: 2 }]);
});
test('the layouts by name, and round again', () => {
  assert.deepEqual([2, 3, 4].map((n) => layoutName('grid', n)), ['Top and bottom', '2\u00a0×\u00a02', '2\u00a0×\u00a02']); assert.equal(layoutName('side', 2), 'Side by side'); assert.equal(nextLayout('grid'), 'side'); assert.equal(nextLayout('side'), 'grid');
});
test('settings of one\'s own: the usual ones shine through and are never written', () => {
  const real = box({ 'df3.perf': 'x', 'deathfog.me': '{"look":{"jacket":"teal"}}', 'deathfog.trail': 'old', 'deathfog.name': 'George' }), one = shelf(real, 'party1.', aloneFor(1)), two = shelf(real, 'party2.', aloneFor(2));
  furnish(one, 1, 'teal'); furnish(two, 2, 'teal');
  assert.equal(two.getItem('df3.perf'), 'x'); two.setItem('df3.perf', 'y'); assert.equal(one.getItem('df3.perf'), 'x'); assert.equal(real.getItem('df3.perf'), 'x');
  assert.equal(one.getItem('deathfog.name'), 'George'); assert.equal(two.getItem('deathfog.name'), 'Player 2'); assert.equal(JSON.parse(two.getItem('deathfog.me')).look.jacket, 'orange');
  assert.equal(one.getItem('deathfog.trail'), null); assert.equal(one.getItem('deathfog.online'), null); two.clear(); assert.equal(two.length, 0); assert.equal(real.getItem('deathfog.trail'), 'old');
});
test('nobody is dressed like the first player', () => { for (const first of ['orange', 'teal', 'lime']) { const tops = [2, 3, 4].map((n) => { const b = shelf(box(), `p${n}.`, aloneFor(n)); furnish(b, n, first); return JSON.parse(b.getItem('deathfog.me')).look.jacket; }); assert.equal(new Set([first, ...tops]).size, 4); } });
test('the QR code is the one another program makes', () => { // tests_js/party_qr.json: made with python-qrcode, level M
  for (const { text, mask, rows } of JSON.parse(readFileSync(new URL('./party_qr.json', import.meta.url)))) assert.deepEqual(qrOf(text, mask).map((r) => r.map((d) => (d ? '1' : '0')).join('')), rows, `${text.length} letters, mask ${mask}`);
  assert.throws(() => qrOf('x'.repeat(300)));
});
test('the game asks for its seat before any script of its own', () => { for (const f of ['index.html', 'game.html']) { const html = readFileSync(new URL(`../site/v3/${f}`, import.meta.url), 'utf8'); assert.ok(html.indexOf('__party') > 0 && html.indexOf('__party') < html.indexOf('type="module"'), f); } });
test('a new party begins with the usual settings, and the others keep their skater', () => {
  const real = box({ 'deathfog.me': '{"look":{"jacket":"rose"}}', 'party1.deathfog.me': '{"look":{"jacket":"teal"}}', 'party1.x': '1', 'party2.deathfog.me': 'mine', 'party2.x': '1' }), one = shelf(real, 'party1.', aloneFor(1)), two = shelf(real, 'party2.', aloneFor(2));
  furnish(one, 1, 'rose'); assert.equal(JSON.parse(one.getItem('deathfog.me')).look.jacket, 'teal'); furnish(one, 1, 'rose', true); furnish(two, 2, 'rose', true);
  assert.equal(JSON.parse(one.getItem('deathfog.me')).look.jacket, 'rose'); assert.equal(one.length, 0); assert.equal(two.getItem('deathfog.me'), 'mine'); assert.equal(two.getItem('x'), null);
});
test('clips of a seat have a database of their own', async () => { const seen = [], c = cellar({ open: (...a) => seen.push(a), databases: async () => [{ name: 'a' }, { name: 'party2.b' }] }, 'party2.'); c.open('clips', 3); c.open('clips'); assert.deepEqual(seen, [['party2.clips', 3], ['party2.clips']]); assert.deepEqual(await c.databases(), [{ name: 'b' }]); });
