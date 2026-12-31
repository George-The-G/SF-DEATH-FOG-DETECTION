/** Outfits and the clothes editor (site/v3/game/open/outfits.js, rack.js): what a player makes is kept, can be handed on as a code, and can't bring in anything the table doesn't know. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PIECES, READY, codeOf, createCloset, fromCode, lookOf, putOn, same, shuffled } from '../../site/v3/game/open/outfits.js';
import { PARTS, createRack } from '../../site/v3/game/open/rack.js';
import { TABS, FRESH, cleanLook, wornOf } from '../../site/v3/game/open/gear.js';
import { createMe } from '../../site/v3/game/open/me.js';

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const button = (dataset) => ({ dataset });

test('every row of Look stands under one garment, or is the fabric', () => {
  const keys = PARTS.flatMap((p) => p.rows.flatMap(([, ...l]) => l.map((r) => r[0]))); assert.deepEqual([...keys, 'fabric'].sort(), TABS[0].rows.map((r) => r.key).sort());
});

test('an outfit is put on whole, travels as a code and is seen by the others', () => {
  const me = createMe({ storage: store() }); for (const [name, look] of READY) { assert.deepEqual(putOn(look, me.choose), [], name); assert.ok(same(lookOf(me.chosen), look), name); assert.ok(same(fromCode(codeOf(look)), look), name); assert.ok(same(cleanLook(me.look), look), name); const { kit } = wornOf(cleanLook(me.look)); assert.equal(kit.neck, look.neck ?? null); assert.equal(kit.toplen, look.toplen ?? null); }
  putOn({}, me.choose); assert.ok(same(lookOf(me.chosen), {})); assert.deepEqual(putOn({ jacket: 'gold' }, me.choose), ['jacket']);
  for (const s of ['', 'hello', 'DF1.%%%', 'DF1.' + btoa('[1]'), 'DF1.' + 'A'.repeat(5000), null]) assert.equal(fromCode(s), null); assert.deepEqual(fromCode('DF1.' + btoa(JSON.stringify({ top: '<b>', neck: 'constructor', sleeves: 9, strength: 1, legs: 'shorts' }))), { legs: 'shorts', sleeves: 1 });
});

test('another garment comes as it is cut', () => { const me = createMe({}); me.choose('neck', 'vee'); me.choose('sleeves', 0.3); me.choose('rise', 0.9); me.choose('top', 'tee'); assert.equal(me.chosen('neck'), null); assert.equal(me.chosen('sleeves'), null); assert.equal(me.chosen('rise'), 0.9); assert.equal(createMe({}).chosen('leglen'), null);
  me.choose('neck', 'vee'); me.choose('sleeves', 0.3); me.choose('top', 'tee'); assert.equal(me.chosen('neck'), 'vee', 'the one he wears already stays as he made it'); assert.equal(me.chosen('sleeves'), 0.3); });

test('surprises are outfits, only in colours he has', () => { let s = 5; const dice = () => (s = (s * 16807) % 2147483647) / 2147483647; const seen = new Set(); for (let i = 0; i < 60; i++) { const l = shuffled(0, dice); assert.deepEqual(putOn(l, createMe({}).choose), []); seen.add(codeOf(l)); } assert.ok(seen.size > 50); });

test('what was made is kept under its name, and a blocked or damaged store does no harm', () => {
  const s = store(), a = createCloset(s); assert.ok(a.save('  My   shell ', { top: 'shell', neck: 'vee' })); assert.ok(a.save('My shell', { top: 'shell' })); assert.deepEqual(createCloset(s).list, [{ name: 'My shell', look: { top: 'shell' } }]); a.drop(0); assert.equal(createCloset(s).list.length, 0);
  s.setItem('deathfog.outfits', '[{"name":3},{"name":"x","look":{"top":"evil"}},null]'); assert.deepEqual(createCloset(s).list, [{ name: 'x', look: {} }]); const none = createCloset(null); assert.equal(none.save('a', {}), false); assert.equal(none.list.length, 1); for (let i = 0; i < 40; i++) a.save(`n${i}`, {}); assert.equal(a.list.length, 24);
});

test('the editor: pointing at him opens that setting, a setting lights up its part and draws the picture there, names are written safely', () => {
  const me = createMe({ storage: store() }); let drawn = 0; const r = createRack({ get: me.chosen, choose: me.choose, F: { cloth: true }, storage: store(), redraw: () => drawn++, clip: null });
  assert.equal(r.aim, null); assert.ok(r.tap('cuffs')); assert.equal(r.part, 'top'); assert.equal(r.row, 'cuffs'); assert.deepEqual(r.frame(0.01).names, ['cuffs']); assert.ok(r.frame(0).amount > 0.3); assert.ok(r.look(new Float64Array(51).fill(1), 1).tall < 1.5); assert.equal(r.tap(null), false);
  for (let i = 0; i < 90; i++) r.frame(1 / 60); assert.equal(r.frame(0.01).amount, 0); assert.equal(r.hover('ankles'), 'Leg ends'); assert.deepEqual(r.frame(0.01), { names: ['ankles'], amount: 0.2 }); r.hover(null);
  r.click(button({ key: 'neck', v: 'vee' })); assert.equal(me.chosen('neck'), 'vee'); r.click(button({ cut: 'neck' })); assert.equal(me.chosen('neck'), null); for (const p of PARTS) { r.click(button({ part: p.id })); assert.ok(r.html().includes(`data-part="${p.id}" aria-pressed="true"`)); }
  r.closet.save('<img src=x>', {}); r.click(button({ part: 'outfit' })); assert.ok(!r.html().includes('<img')); r.click(button({ wear: 'r1' })); assert.equal(me.chosen('top'), 'shell'); assert.ok(drawn > 6); me.choose('top', 'suit'); r.click(button({ part: 'bottoms' })); assert.ok(r.html().includes('one piece')); assert.equal(r.tap('legs'), false);
});
assert.ok(PIECES.every((k) => k in FRESH || k === 'jacket'));
