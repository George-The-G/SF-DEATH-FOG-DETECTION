/** The gear test (tools/gear-test): every setting there is gets measured and described, and the verdicts mean what the guide says. Whether the texts still match the ride takes minutes: `node tools/gear-test/gear.mjs check`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { settings, BASES, baseOf } from '../../site/v3/game/open/settings.js';
import { MEASURES, slide, SWIPES } from '../../site/v3/game/open/rides.js';
import { judge } from '../../tools/gear-test/judge.mjs';
import { EFFECTS } from '../../site/v3/game/open/effects.js';
import * as W from '../../site/v3/game/skater/workshop.js';
import { TABS } from '../../site/v3/game/open/gear.js';

const claims = JSON.parse(readFileSync(new URL('../../tools/gear-test/claims.json', import.meta.url), 'utf8'));

test('every setting is measured, described and checked', () => {
  const keys = settings().map((s) => s.key), sorted = (o) => Object.keys(o).sort(); assert.deepEqual(sorted(EFFECTS), [...keys].sort()); assert.deepEqual(sorted(claims), [...keys].sort());
  const groups = { deck: W.DECK, truck: W.TRUCK, measure: W.MEASURES, stack: W.STACK, bushing: W.BUSHING, wheels: W.WHEELS, weights: W.WEIGHT }; for (const g in groups) for (const f of groups[g]) if (f.soon) assert.ok(!keys.includes(`${g}.${f.key}`)); else assert.ok(keys.includes(`${g}.${f.key}`), `${g}.${f.key} is not measured`);
  for (const r of TABS.flatMap((t) => t.rows)) if (r.kind !== 'color') assert.ok(keys.includes(`gear.${r.key}`), `gear.${r.key} is not measured`);
  for (const [k, list] of Object.entries(claims)) { assert.ok(list.length, k); for (const c of list) assert.ok(c.is || MEASURES.some((q) => q.key === c.measure), `${k}: ${c.measure}`); }
});

test('the texts show only with the skater they were measured on', () => { // the page needs a browser, so its source is read
  const page = readFileSync(new URL('../../site/v3/game/open/wardrobe.js', import.meta.url), 'utf8'); assert.match(page, /\$\{F\?\.sim2 && effectOf\(/);
});

test('the same slide twice is the same slide', () => {
  const b = baseOf(Object.keys(BASES)[0]); assert.deepEqual(slide(b, SWIPES[0]), slide(b, SWIPES[0]));
});

test('verdicts and claims', () => {
  const flat = Object.fromEntries(MEASURES.map((q) => [q.key, 1])), made = (ds, real) => ({ real, ways: { '': { a: ds.map((d, i) => ({ v: i, usual: i < 3, m: { ...flat, topMph: 40 + d } })) } } }), feel = MEASURES.find((q) => q.key === 'topMph').feel;
  assert.equal(judge(made([0, 0, 0, 0])).verdict, 'nothing'); assert.equal(judge(made([0, 0.1 * feel, 0.2 * feel, 0.3 * feel])).verdict, 'too little'); assert.equal(judge(made([0, 0, 0.5 * feel, 3 * feel])).verdict, 'only at the ends');
  const j = judge(made([0, feel, 2 * feel, 3 * feel], { topMph: -1 })); assert.equal(j.verdict, 'clear'); assert.match(j.notes[0], /unlike real gear/);
  assert.equal(j.broken({ measure: 'topMph', sign: 1 }), ''); assert.ok(j.broken({ measure: 'topMph', sign: -1 })); assert.ok(j.broken({ is: 'little' })); assert.equal(j.broken({ measure: 'topMph', at: { 0: 40 } }), ''); assert.ok(j.broken({ measure: 'topMph', at: { 0: 60 } })); assert.ok(j.broken({ measure: 'nope', sign: 1 }));
});
