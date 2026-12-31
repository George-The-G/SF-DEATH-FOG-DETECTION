/** The core a rider picks for his wheels: what it does to the ride against the wheels solved in 3D, what it leaves to wear, and how it travels. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../../site/v3/game/skater/workshop.js';
import { mountBoard, wornWheel, gives, GIVES } from '../../site/v3/game/skater/hardware.js';
import { createGarage } from '../../site/v3/game/open/garage.js';
import { createBench } from '../../site/v3/game/open/bench.js';

const T = JSON.parse(readFileSync(new URL('../../tools/gear-lab/tables/core_sizes.json', import.meta.url), 'utf8')).wheels;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const wheels = (o) => ({ ...W.freshBuild('single').wheels, ...o }), board = (o, dia = 80) => { const b = W.freshBuild('single'); Object.assign(b.wheels, { dia }, o); return b; }, picked = ([, , coreDia, coreW, face, disc]) => ({ coreDia, coreW, face, disc });

test('cores: size and width change how a wheel gives as they do in the solves', () => {
  for (const [key, at] of [['down', 'down'], ['flex', 'side']]) { let sum = 0, n = 0; for (const c of T.filter((q) => !q.set && !q.form)) { const usual = T.find((q) => q.R === c.R && q.patch === c.patch && q.dia === 34 && q.width === 28 && !q.set && !q.form), w = wheels({ dia: 2 * c.R, patch: c.patch, lip: 'beveled', coreDia: c.dia, coreW: c.width }); Object.assign(w, W.lipped(w)); const off = W.wheelShape(w)[key] / (c[at] / usual[at]) - 1; near(off, 0, 0.12, `${key} ${c.R} ${c.patch} ${c.dia} ${c.width}`); sum += off * off; n++; } assert.ok(Math.sqrt(sum / n) < 0.035, `${key}: ${Math.sqrt(sum / n)}`); }
});

test('cores: valleys and spokes make a wheel a little softer, as solved, and a small core has no spokes', () => {
  const of = (o) => W.wheelShape(wheels({ dia: 80, ...o }));
  for (const c of T.filter((q) => q.form && q.form !== 'plain')) { const plain = T.find((q) => q.form === 'plain' && q.dia === c.dia), o = { coreDia: c.dia, coreW: c.width, [c.form.startsWith('spokes') ? 'disc' : 'face']: c.form }, a = of(o), b = of({ ...o, face: 'flat', disc: 'closed' }); near(a.down / b.down, c.down / plain.down, 0.04, `${c.form} ${c.dia} down`); near(a.flex / b.flex, c.side / plain.side, 0.04, `${c.form} ${c.dia} sideways`); }
  assert.deepEqual(of({ coreDia: 34, disc: 'spokes3' }), of({ coreDia: 34 }));
});

test('cores: a bigger one makes a firmer wheel with less to wear, also when it is worn', () => {
  const [a, b] = [W.CORES[0], W.CORES[3]].map((c) => W.specOf(board(picked(c)))), x = mountBoard(a).wheel, y = mountBoard(b).wheel; assert.ok(y.onRough > x.onRough && y.relaxLen < x.relaxLen && y.crr < x.crr && y.left.ring < x.left.ring - 8e-3);
  let last = 9; for (const gone of [0, 2, 5, 8, 11, 13]) { const w = wornWheel(b, gone * 1e-3, gone * 1e-3); assert.ok(w.down > 0 && w.down <= last, `${gone} mm gone gives no more than before`); last = w.down; } assert.ok(gives(GIVES.down, 0.5, 30) < gives(GIVES.down, 7.5, 30));
});

test('cores: every ready made one is a valid board, comes back from the packed numbers and rides online; a board from before has the usual core', () => {
  for (const c of W.CORES) { const o = picked(c), b = W.cleanBuild(board(o)); for (const k in o) assert.equal(b.wheels[k], o[k], `${c[1]} ${k}`); const own = W.packOwn({ lb: 180, build: b }); assert.ok(W.soundOwn(own)); const q = W.unpack(own.slice(2)).wheels; for (const k in o) assert.equal(q[k], o[k]); }
  const old = W.pack(board({})).slice(0, W.KEPT.at(-2)), q = W.unpack(old).wheels; assert.deepEqual([q.face, q.disc], ['flat', 'closed']); assert.equal(W.soundOwn([180, 1, ...old]), false, 'an older page is told to reload');
});

/** The board page's wheels with just enough of a page round them to see what a moving slider redraws. */
function page() {
  const garage = createGarage(null), parts = {}, root = { querySelector: (q) => (q === '[data-cores]' || q === '[data-middle]' ? (parts[q] ??= { innerHTML: '' }) : null), querySelectorAll: () => [] }, bench = createBench({ garage, redraw() {} });
  bench.click({ dataset: { do: 'new' } }); bench.tap({ shape: 'single' }); bench.click({ dataset: { do: 'part', v: 'wheels' } }); bench.into(root); return { garage, bench, parts, w: () => garage.bench.build.wheels, slide: (b, v) => bench.input({ dataset: { b, at: 'wheels' }, value: String(v) }, false), core: (v) => bench.click({ dataset: { do: 'core', v } }) };
}
const top = (html, key) => +html.match(new RegExp(`<input type="range" data-b="${key}"[^>]* max="([^"]+)"`))[1], button = (html, id) => html.match(new RegExp(`<button[^>]*data-v="${id}"[^>]*>`))[0];

test('cores: while a slider moves, the ready made cores and the spokes follow', () => {
  const p = page(), cores = () => p.parts['[data-cores]'].innerHTML, middle = () => p.parts['[data-middle]'].innerHTML; p.slide('dia', 72); assert.match(button(cores(), 'open'), /disabled/); p.slide('dia', 80); assert.doesNotMatch(button(cores(), 'open'), /disabled/); p.slide('dia', 70); assert.match(button(cores(), 'open'), /disabled/);
  p.core('small'); p.slide('dia', 72); assert.match(button(cores(), 'small'), /aria-pressed="true"/); assert.ok(!middle().includes('data-b="disc"')); p.slide('coreDia', 50); assert.match(button(cores(), 'small'), /aria-pressed="false"/); assert.ok(middle().includes('data-b="disc"')); p.slide('coreDia', 34); assert.ok(!middle().includes('data-b="disc"'));
});

test('cores: none is bigger than its wheel has room for, and one saved before keeps its size', () => {
  const p = page(); p.slide('dia', 72); p.slide('coreDia', 58); assert.equal(p.w().coreDia, 56); assert.equal(top(p.bench.html(), 'coreDia'), 56); p.slide('dia', 58); assert.equal(p.w().coreDia, 42); p.slide('dia', 72); assert.equal(p.w().coreDia, 56, 'the same move back gives it back');
  p.slide('patch', 28); p.slide('width', 30); p.slide('coreW', 48); assert.equal(p.w().coreW, 28); p.slide('patch', 60); p.slide('coreW', 48); assert.equal(p.w().coreW, 48); p.slide('patch', 28); p.slide('width', 30); assert.equal(p.w().coreW, 28);
  const old = board({ coreDia: 50, coreW: 45, width: 40, patch: 36 }, 60), q = W.cleanBuild(old); assert.deepEqual([q.wheels.coreDia, q.wheels.coreW], [50, 45]); p.garage.put(q); assert.equal(top(p.bench.html(), 'coreDia'), 50); p.slide('reb', 70); assert.equal(p.w().coreDia, 50); p.slide('dia', 62); assert.equal(p.w().coreDia, 50); p.slide('dia', 58); assert.equal(p.w().coreDia, 48);
});
