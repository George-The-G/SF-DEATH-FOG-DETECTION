/* Single parts of a board: taken off, kept by name, put on another (site/v3/game/open/parts.js), and the shelf on the board page. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../../site/v3/game/skater/workshop.js';
import * as P from '../../site/v3/game/open/parts.js';
import { createGarage } from '../../site/v3/game/open/garage.js';
import { createBench } from '../../site/v3/game/open/bench.js';

const SHAPES = ['double', 'single', 'none'], ENDS = ['front', 'rear'];
function page(shape = 'single', kept = null) {
  const garage = createGarage(kept), bench = createBench({ garage, redraw() {} }), DO = (d, v) => bench.click({ dataset: { do: d, v } });
  DO('new'); bench.tap({ shape }); return { garage, bench, DO, b: () => garage.bench.build, set: (b, at, v) => bench.input({ dataset: { b, at }, value: String(v) }, true), name: (v) => { DO('askPart'); bench.input({ dataset: { b: 'part' }, value: v }, false); DO('keepPart'); } };
}

test('a part goes from one board to any other whole, and nothing else of that board changes', () => {
  for (const kind in P.KINDS) for (const from of SHAPES) for (const to of SHAPES) for (const end of ENDS) {
    const a = W.freshBuild(from), b = W.cleanBuild(W.freshBuild(to)), part = P.take(kind, a, end), c = P.putOn(kind, b, end, part); assert.deepEqual(P.take(kind, c, end), part, `${kind} ${from} ${to}`);
    for (const k in P.KINDS) for (const e of ENDS) if (k !== kind || (e !== end && (k === 'trucks' || k === 'bushings'))) assert.deepEqual(P.take(k, c, e), P.take(k, b, e), `${kind} leaves ${k} ${e}`);
    assert.deepEqual([c.footF, c.footR, c.front.riser, c.rear.riser, c.weights], [b.footF, b.footR, b.front.riser, b.rear.riser, b.weights]);
  }
});

test('every number of a board is in exactly one part, but for those that are the board\'s or his own', () => {
  const b = W.freshBuild('single'), n = Object.keys(P.take('deck', b)).length + 2 * (Object.keys(P.take('trucks', b)).length + 2 + 2 * W.BUSHING.length) + W.WHEELS.length;
  assert.equal(n, W.DECK.length - 2 + 2 * (W.TRUCK.length - 2 + W.MEASURES.length + W.STACK.length + 2 * W.BUSHING.length) + W.WHEELS.length);
});

test('ready-made parts are whole, and a new board says which ones it has', () => {
  for (const kind in P.READY) { assert.equal(new Set(P.READY[kind].map((q) => q[0])).size, P.READY[kind].length); for (const [id, name, part] of P.READY[kind]) { assert.deepEqual(P.cleanPart(kind, part), part, id); assert.ok(name); } }
  for (const shape of SHAPES) { const p = page(shape); for (const part of Object.keys(P.KINDS)) { p.DO('part', part); assert.doesNotMatch(p.bench.html(), /Your own setup/, `${shape} ${part}`); } }
});

test('damaged or half written parts come out whole', () => {
  for (const kind in P.KINDS) for (const bad of [null, 7, [], { bs: 3 }, { angle: 'x', dia: 1e9, shape: 'boat', length: NaN }]) { const q = P.cleanPart(kind, bad); assert.deepEqual(P.cleanPart(kind, q), q); }
  const o = P.cleanParts({ trucks: [{ name: ' A ', part: { angle: 47 } }, { name: 'A', part: {} }, null, { name: '', part: {} }, { name: 'B' }], wheels: 'x' }); assert.deepEqual(o.trucks.map((q) => q.name), ['A']); assert.equal(o.trucks[0].part.angle, 47); assert.deepEqual(o.wheels, []);
});

test('a truck is saved by name, put on another board, replaced, and deleted on the second tap', () => {
  const p = page('single'); p.DO('part', 'trucks'); p.set('angle', 'front', 47); p.set('hanger', 'front', 150); assert.match(p.bench.html(), /Your own setup/); p.name('My <50s>'); assert.deepEqual(p.garage.parts('trucks').map((q) => q.name), ['My 50s']); assert.doesNotMatch(p.bench.html(), /Your own setup/);
  p.DO('save'); const again = page('double', JSON.parse(JSON.stringify(p.garage.data))); again.DO('part', 'trucks'); again.DO('end', 'rear'); const front = structuredClone(again.b().front); again.DO('putMine', 'My 50s'); assert.deepEqual([again.b().rear.angle, again.b().rear.hanger], [47, 150]); assert.deepEqual(again.b().front, front);
  again.set('angle', 'rear', 40); again.DO('askPart'); assert.match(again.bench.html(), /value="My 50s"[^>]*>.*>Replace</, 'the one he changed is offered again'); again.DO('keepPart'); assert.equal(again.garage.parts('trucks').length, 1); assert.equal(again.garage.parts('trucks')[0].part.angle, 40);
  again.DO('new'); again.bench.tap({ shape: 'none' }); again.DO('part', 'trucks'); again.DO('end', 'rear'); again.DO('askPart'); assert.match(again.bench.html(), /data-b="part"[^>]* value=""/, 'another board does not write over it'); again.DO('noPart'); again.DO('putMine', 'My 50s');
  again.DO('dropPart', 'My 50s'); assert.equal(again.garage.parts('trucks').length, 1); assert.match(again.bench.html(), /Delete\?/); again.DO('dropPart', 'My 50s'); assert.equal(again.garage.parts('trucks').length, 0); assert.equal(again.b().rear.angle, 40, 'the board keeps it');
});

test('no name, no room: nothing is kept, and it says so', () => {
  const p = page(); p.DO('part', 'wheels'); p.name('  '); assert.match(p.bench.html(), /Give it a name first/); for (let i = 0; i < P.MOST_PARTS; i++) assert.ok(p.garage.keepPart('wheels', 'front', `W${i}`)); p.name('One more'); assert.match(p.bench.html(), /No room/); p.name('W3'); assert.equal(p.garage.parts('wheels').length, P.MOST_PARTS);
  const e = (key) => ({ key, target: { dataset: { b: 'part' }, value: 'x' }, preventDefault() {} }); assert.equal(p.bench.key(e('Enter')), false); p.DO('askPart'); assert.ok(p.bench.key(e('Escape'))); assert.equal(p.bench.key(e('Escape')), false);
});

test('other wheels off the shelf are new ones; the same again stay as worn as they are', () => {
  const p = page(); p.DO('part', 'wheels'); p.b().worn[0].out = 3; p.DO('putReady', 'freeride'); assert.equal(p.b().worn[0].out, 3); p.DO('putReady', 'race'); assert.equal(p.b().worn[0].out, 0);
});

test('the fine tuning is shut at first and, once opened, open on every part and next time; what a setting does is a tap on its name', () => {
  const p = page(), fine = /<details class="fine" data-g="fine" open>/, toggle = (open) => p.bench.toggled({ matches: () => true, dataset: { g: 'fine' }, open }); assert.doesNotMatch(p.bench.html(), fine); toggle(true); p.DO('part', 'trucks'); assert.match(p.bench.html(), fine);
  assert.match(page('none', JSON.parse(JSON.stringify(p.garage.data))).bench.html(), fine); toggle(false); assert.equal('fine' in p.garage.data, false);
  assert.match(p.bench.html(), /<p hidden>How steep/); p.DO('why', 'front|angle'); assert.match(p.bench.html(), /<p>How steep/); assert.equal(p.bench.at.key, 'angle', 'and the picture shows it'); p.DO('why', 'front|angle'); assert.match(p.bench.html(), /<p hidden>How steep/);
});
