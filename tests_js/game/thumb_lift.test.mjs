// The realistic skater on the page: a U drawn on the glass comes round after the thumb has lifted. The physics tests hand over thumb.intent() on every tick; only ui/input.js decides whether the game does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInput } from '../../site/v3/game/ui/input.js';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { deckOf, newThumb } from '../../site/v3/game/ui/hand.js';
import { REAL_LESSONS, pathOf, along } from '../../site/v3/game/ui/lessons.js';

const W = 390, H = 844, G = 0.06, ny = 1 / Math.hypot(1, G);
const world = { minute: 0, surface: (x, z, a, b, o) => Object.assign(o, { y: -x * G, nx: G * ny, ny, nz: 0, wet: 0, onRoad: true, edge: 0, node: 0 }), collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: () => null };
/** A page that has every element asked for, of the size of a phone, and does nothing; `all` are the elements with what they listen to. */
function page() {
  const all = [], el = () => { const on = {}, own = { on, hidden: false, style: { setProperty() {} }, dataset: {}, children: new Proxy([], { get: (o, k) => (/^\d+$/.test(String(k)) ? (o[k] ||= el()) : o[k]) }), clientWidth: W, clientHeight: H, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener: (n, f) => { (on[n] ||= []).push(f); }, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }), querySelector: () => el(), querySelectorAll: () => [], getAttribute: () => null, className: '', textContent: '' };
    const e = new Proxy(own, { get: (o, k) => (k in o ? o[k] : /^(first|last)(Element)?Child$|^parent/.test(String(k)) ? (o[k] = el()) : typeof k === 'string' ? () => el() : undefined), set: (o, k, v) => { o[k] = v; return true; } }); all.push(e); return e; };
  let now = 0; const add = () => {}, body = el(), doc = { body, documentElement: el(), createElement: el, createElementNS: el, addEventListener: add, removeEventListener: add, hidden: false };
  const win = { document: doc, navigator: { getGamepads: () => [] }, location: { search: '' }, localStorage: { getItem: () => null, setItem() {} }, performance: { now: () => now }, getComputedStyle: () => ({ getPropertyValue: () => '', paddingBottom: '0px' }), addEventListener: add, removeEventListener: add, requestAnimationFrame: add, cancelAnimationFrame: add, matchMedia: () => ({ matches: true, addEventListener: add }), innerWidth: W, innerHeight: H };
  doc.defaultView = win; return { win, doc, body, all, at: (t) => { now = t; } };
}
test('a U comes round after the thumb has lifted', () => {
  const g = page(), input = createInput({ win: g.win, doc: g.doc, root: g.body, isTouch: true, slides: true, sim2: true }); input.show(true); input.setKind?.('skater');
  const b = createBody(world, 'skater'); b.s.stance = 1; b.place(0, 0, 0, 12); input.frame(b.s);
  const el = g.all.find((e) => /df-thumb/.test(e.className) && e.on.pointerdown), say = (n, x, y, t) => { for (const f of el.on[n] || []) f({ pointerId: 1, clientX: x, clientY: y, offsetX: x, offsetY: y, timeStamp: t, preventDefault() {} }); };
  const place = input.place(), { pts } = pathOf(REAL_LESSONS.find((q) => q.id === 'slide180'), place || deckOf(newThumb(), W, H), 1), end = pts[pts.length - 1][2]; let lifted = false, i; say('pointerdown', pts[0][0], pts[0][1], 1000);
  for (let ms = 0; ms < end + 2500; ms += 1000 / 60) {
    const t = 1000 + ms; g.at(t); if (!lifted) { const [x, y] = along(pts, ms); say('pointermove', x, y, t); if (ms >= end) { say('pointerup', x, y, t); lifted = true; } }
    input.frame(b.s); i = input.read(); assert.ok(i.intent, `no intent ${Math.round(ms)} ms in`); b.step(i, {});
  }
  assert.ok(b.s.fakie, `he rides on the other way round, not at ${Math.round(b.sim.s.slide * 57.3)} degrees`);
  input.destroy?.();
});
