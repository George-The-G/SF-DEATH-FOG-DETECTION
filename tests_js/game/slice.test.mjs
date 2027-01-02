/* Slices of your own ride (open/slice.js): what he was asked and what he did is kept with the ride, a few seconds of it come back from a file, and ride again as they were. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody, dress } from '../../site/v3/game/skater/player2.js';
import { createRideReel, openRide, closeRide } from '../../site/v3/game/core/reel.js';
import { createInputLog, cleanInput } from '../../site/v3/game/core/inputlog.js';
import { createThumbUi } from '../../site/v3/game/ui/thumb_ui.js';
import { createFlickUi } from '../../site/v3/game/ui/flick_ui.js';
import { WHY, createFinger } from '../../site/v3/game/core/why.js';
import { sliceOf, openSlice, sliceable, SLICE_MOST } from '../../site/v3/game/open/slice.js';
import { createFilm } from '../../site/v3/game/core/clip.js';
import { street } from '../../site/v3/animations/street.js';

/* somebody weaving down a hill, with a slide every few seconds, and a game of nobody else around him */
function rider(why = true) {
  const body = createBody(street('good', 0.07), 'skater'), reel = createRideReel({ why }), none = { near: (x, z, r, out) => { out.length = 0; return out; }, view() {} }, g = { tick: 0, mode: { body, actors: [] }, parts: { npc: none, traffic: none, net: { peers: (t, out) => { out.length = 0; } } } }, hashes = [];
  body.s.stance = 1; body.place(0, 0, 0, 11); body.s.stance = 1;
  const input = (t) => { const q = t % 240, slide = q > 90 && q < 150; return cleanInput({ steer: 0, thr: 0, btn: 0, intent: { leanTarget: slide ? 0.8 : 0.4 * Math.sin(t / 30), heightTarget: slide ? 0.2 : 0.6, gloveIntent: slide ? 0.7 : 0, kickUrgency: q > 90 && q < 98 ? 1 : 0, turn: slide ? 0.3 : undefined } }); };
  return { body, reel, g, hashes, ride(n) { for (; n > 0; n--) { const i = input(g.tick); body.step(i, { tick: g.tick, wetMinute: 0, cars: null }, () => {}); g.tick++; reel.tick(g, true, () => 'here', i, g.tick % 2 ? [100, 700] : null); hashes[g.tick] = body.hash(); } } };
}
const about = { outfit: { style: null, kit: null }, color: 1 };

test('a ride keeps what he was asked and what his body did, and is stored without the rows', () => {
  const r = rider(); r.ride(900); const clip = openRide(structuredClone(r.reel.take(about))), W = WHY.length, at = (k, row) => clip.why[row * W + WHY.indexOf(k)]; assert.equal(clip.why.length, 900 * W); assert.ok(sliceable(clip));
  assert.ok(Math.abs(at('leanTarget', 120) - 0.8) < 0.01); assert.ok(Math.abs(at('gloveIntent', 120) - 0.7) < 0.01); assert.equal(at('thumbX', 120), 100); assert.ok(Number.isNaN(at('thumbX', 121))); assert.ok(Number.isNaN(at('turn', 10))); assert.equal(at('on', 120), 1);
  for (const k of ['legs', 'waist', 'feet', 'arms']) for (let i = 0; i < 900; i++) assert.ok(at(k, i) >= 0 && at(k, i) <= 1.001, `${k} ${at(k, i)}`); assert.ok(Array.from({ length: 900 }, (_, i) => at('gloveLoad', i)).some((v) => v > 20), 'his hand was down');
  const kept = closeRide(clip); assert.equal(kept.why, undefined); assert.equal(openRide(kept).why.length, 900 * W);
});

test('the finger kept with a ride is the first one down, and a pause lets go of it, in both ways to steer', () => {
  const f = createFinger(); f.touch(0, 7, 230, 700); f.touch(0, 8, 20, 100); f.touch(1, 8, 30, 100); assert.deepEqual(f.at, [230, 700]); f.touch(3, 7, 0, 0); assert.equal(f.at, null); f.touch(0, 9, 120, 700); f.touch(1, 9, 150, 700); assert.deepEqual(f.at, [150, 700]); f.touch(2, 9, 0, 0); assert.equal(f.at, null);
  for (const create of [createThumbUi, createFlickUi]) { // a page with every element asked for, that does nothing
    const all = [], el = () => { const own = { on: {}, hidden: false, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} }, dataset: {}, clientWidth: 390, clientHeight: 844, getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844 }), addEventListener: (n, g) => { (own.on[n] ||= []).push(g); } }; const e = new Proxy(own, { get: (o, k) => (k in o ? o[k] : /^(first|last)(Element)?Child$|^parent/.test(String(k)) ? (o[k] = el()) : typeof k === 'string' ? () => el() : undefined), set: (o, k, v) => { o[k] = v; return true; } }); all.push(e); return e; };
    const doc = { createElement: el, createElementNS: el, body: el(), documentElement: el() }, win = { document: doc, addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => '', paddingLeft: '0', paddingBottom: '0' }), innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false, addEventListener() {} }), ResizeObserver: class { observe() {} disconnect() {} }, navigator: {}, performance }; doc.defaultView = win;
    const kept = createFinger(), ui = create({ doc, root: doc.body, win, state: { button() {} }, onTouch: kept.touch }); ui.show(true); const glass = all.filter((e) => e.on.pointerdown), say = (n, id, x) => { for (const g of glass[0].on[n] || []) g({ pointerId: id, clientX: x, clientY: 700, offsetX: x, offsetY: 700, timeStamp: 10, button: 0, preventDefault() {} }); };
    say('pointerdown', 1, 230); assert.equal(kept.at?.[0], 230, create.name); ui.release(); assert.equal(kept.at, null, create.name); say('pointerdown', 2, 120); say('pointermove', 2, 150); assert.equal(kept.at?.[0], 150, create.name);
  }
});

test('without it a ride is stored as before, and no slice is offered', () => { const r = rider(false); r.ride(400); const c = r.reel.take(about); assert.equal(c.keys.why, undefined); assert.equal(c.parts[0].why, undefined); assert.equal(sliceable(openRide(c)), false); assert.equal(sliceOf(openRide(c)), null); });

test('keeping it changes nothing in how he rides', () => { const a = rider(true), b = rider(false); a.ride(700); b.ride(700); assert.deepEqual(a.hashes, b.hashes); });

test('a slice comes back from its file with the same rows, and rides again exactly', () => {
  const r = rider(); r.ride(1500); const clip = openRide(r.reel.take(about)), q = sliceOf(clip, { row: 1000, size: [390, 844, 590] }), file = JSON.stringify(q), s = openSlice(JSON.parse(file)); assert.ok(file.length < 900000, `${file.length}`);
  assert.equal(s.n - s.first, 481); const from = 1000 - 240 - s.first, M = clip.keys.me.length; for (const row of [0, 200, s.n - 1]) for (let k = 0; k < M; k++) { const a = s.me[row * M + k], b = clip.me[(from + row) * M + k]; assert.ok(Object.is(a, b) || Math.abs(a - b) < 0.003, `${clip.keys.me[k]} ${a} ${b}`); }
  const again = createBody(street('good', 0.07), 'skater'); again.load(s.again.start); let n = 0, tick = 760 - s.again.skip + 1; createInputLog(s.again.log.runs, s.again.log.minds).replay((i) => { again.step(i, { tick: tick++, wetMinute: 0, cars: null }, () => {}); n++; if (n >= s.again.skip) assert.equal(again.hash(), r.hashes[761 + n - s.again.skip], `tick ${n}`); }); assert.equal(n, s.again.skip + 480);
});

test('a slice never goes across a cut or a way back, and is as long as what was chosen', () => {
  const r = rider(); r.ride(700); const state = r.body.save(); r.ride(200); r.body.load(state); r.g.tick -= 200; r.reel.undo(200); r.ride(400); const clip = openRide(r.reel.take(about)); assert.equal(clip.n, 1100);
  const q = sliceOf(clip, { row: 720 }); assert.ok(q.n - q.first <= 482); Object.assign(clip, { a: 900, b: 1000 }); assert.equal(sliceOf(clip, { row: 950 }).n - sliceOf(clip, { row: 950 }).first, 101); Object.assign(clip, { a: 0, b: 1099 });
  clip.cut[750] = 1; const c = sliceOf(clip, { row: 760 }); assert.equal(c.first, 0); const e = sliceOf(clip, { row: 745 }); assert.equal(e.n - e.first, 245);
  { const s = openSlice(JSON.parse(JSON.stringify(e))), b = createBody(street('good', 0.07), 'skater'); b.load(s.again.start); let n = 0; createInputLog(s.again.log.runs, s.again.log.minds).replay((i) => { b.step(i, { tick: 0, wetMinute: 0, cars: null }, () => {}); n++; }); assert.ok(Math.abs(b.s.x - clip.me[749 * clip.keys.me.length + 1]) < 0.01, 'through the way back'); }
  const all = openRide(closeRide(clip), true); assert.ok(sliceOf(all, { row: 850 })); assert.ok(createFilm(all, dress).at(3)); assert.ok(SLICE_MOST >= 481);
});
