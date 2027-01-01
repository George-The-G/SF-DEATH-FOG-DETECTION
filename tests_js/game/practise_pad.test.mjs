// Practising a trick with a controller in hand (ui/practise.js, ui/lessons.js): there is no thumb path, so the bar says the buttons, and the move still counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPractise } from '../../site/v3/game/ui/practise.js';
import { createLessons, REAL_LESSONS } from '../../site/v3/game/ui/lessons.js';
import { padLesson } from '../../site/v3/game/ui/pad.js';

/** Enough of a page for the two of them. */
function page() {
  const node = () => { const kids = new Map(), n = { hidden: false, textContent: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, append() {}, appendChild() {}, remove() {},
    getContext: () => null, querySelector: (s) => { if (!kids.has(s)) kids.set(s, node()); return kids.get(s); }, querySelectorAll: (s) => s.split(', ').map((q) => n.querySelector(q)) }; n.firstChild = n.lastChild = null; Object.defineProperty(n, 'firstChild', { get: () => n.querySelector('b') }); return n; };
  const made = [], body = node(), doc = { body, createElement: () => { const n = node(); made.push(n); return n; }, createElementNS: () => node(), defaultView: { performance: { now: () => page.t }, matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({}) } };
  page.t = 0; return { doc, body, made };
}

test('with a controller the bar says the buttons, and there is no path to show or hide', () => {
  const { doc, body, made } = page(); body.dataset.dfPad = 'on'; let began = 0;
  const pr = createPractise({ doc, where: () => null, onBegin: () => began++, can: () => true }), el = made.find((n) => n.className === 'df-practise');
  pr.begin(REAL_LESSONS.find((q) => q.id === 'kickflip')); pr.frame({ stance: -1, speed: 5 });
  const how = el.querySelector('.how');
  assert.equal(began, 1); assert.equal(el.hidden, false); assert.equal(how.hidden, false); assert.equal(how.textContent, padLesson('kickflip', -1));
  assert.ok(el.querySelector('[data-p="hint"]').hidden && el.querySelector('[data-p="swipes"]').hidden);
  pr.did(REAL_LESSONS.find((q) => q.id === 'kickflip')); pr.frame({ stance: -1, speed: 5 }); assert.equal(how.textContent, 'Got it!');
  page.t = 2000; pr.frame({ stance: -1, speed: 5 }); assert.equal(how.textContent, padLesson('kickflip', -1));
});

test('with a controller a move still counts, though nothing is drawn; with no thumb and no controller nothing does', () => {
  const grabbing = { state: 2, speed: 8, grab: 11, edging: true, stance: 1, sh: 0, tuck: 0, low: 0 };
  for (const on of ['on', '']) {
    const { doc, body } = page(); body.dataset.dfPad = on; const done = [];
    const l = createLessons({ doc, where: () => null, list: REAL_LESSONS, onDid: (q) => done.push(q.id) });
    for (let k = 0; k < 30; k++) l.frame(grabbing);
    assert.deepEqual(done, on ? ['grab'] : []);
  }
});

test('a key or a mouse after the controller leaves the bar, with Done still on it', () => {
  const { doc, body, made } = page(); body.dataset.dfPad = 'on';
  const pr = createPractise({ doc, where: () => null }), el = made.find((n) => n.className === 'df-practise');
  pr.begin(REAL_LESSONS.find((q) => q.id === 'squat')); pr.frame({ stance: 1 }); body.dataset.dfPad = ''; pr.frame({ stance: 1 });
  assert.equal(el.hidden, false); assert.equal(el.querySelector('.how').hidden, false);
});
