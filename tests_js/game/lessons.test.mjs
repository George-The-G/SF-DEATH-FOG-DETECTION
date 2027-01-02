/* Every path a lesson draws is ridden here exactly as drawn, and has to do the trick it teaches. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { wantOf } from '../../site/v3/game/ui/practise.js';
import { CATEGORIES, under, LESSONS, NEW_LESSONS, REAL_LESSONS, pathOf, otherAt, along, createProgress } from '../../site/v3/game/ui/lessons.js';
import { createThumb, THUMB } from '../../site/v3/game/ui/thumb.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createBody as newBody } from '../../site/v3/game/skater/player.js';

const G = 0.06;
const plane = { minute: 0, surface(x, z, hx, hz, o) { const l = Math.sqrt(1 + G * G), f = hx < 0 ? -1 : 1; return Object.assign(o, { y: 100 - G * x, nx: G / l, ny: 1 / l, nz: 0, onRoad: true, edge: 0, s: x, lat: z * f, halfW: 500, tx: f, tz: 0, grade: -G * f, node: -1, wet: 0 }); }, collide(x, z, r, o) { o.x = x; o.z = z; o.nx = 0; o.nz = 0; o.hits = 0; o.wedged = false; return o; }, nearestRoad: () => null };
const LONG = 0.3;
export function place(W, H, share, held = null) { // as in ui/thumb_ui.js
  const top = H - Math.max(H * share, 84), tall = share / LONG;
  return { W, H, top, home: [W / 2, (top + H) / 2 + 6], held, busy: false, reach: THUMB.reach * (0.5 + 0.5 * tall), rise: Math.max(THUMB.rise * tall, THUMB.riseMin), tall };
}
/* the lessons this path did, and whether the skater fell */
export function ride(q, deck, stance, speed, slow = 1, { make = createBody, thumb = createThumb(), list = LESSONS } = {}) {
  const b = make(plane), c = thumb, p = createProgress(null, list), did = new Set(); let fell = false; b.s.stance = stance; b.place(0, 0, 0, speed); b.s.stance = stance; c.stance = stance; c.size(deck.W, deck.H, deck.top, deck.tall);
  if (q.extra) p.pick(q.id); const { pts, end } = pathOf(q, deck, stance), over = end * slow, hold = q.hold || 0; let down = true, t = 1000; c.down(1, pts[0][0], pts[0][1], t);
  const o = q.other, [ox, oy] = o ? otherAt(q, deck, stance) : [], hand = o ? wantOf(q, deck, stance)[1] : null; let two = 0; // the other thumb goes the way practise.js draws it
  for (let ms = 0; ms < over + hold + 2500; ms += 1000 / 60) {
    t = 1000 + ms; if (o && !two && ms >= o.from) { two = 1; c.down(2, ox, oy, t); } if (o && two === 1) c.move(2, ...along(hand.pts, ms - o.from), t); if (o && two === 1 && ms >= o.to) { two = 2; c.up(2, t); } if (down) { const [x, y] = along(pts, ms / slow); if (ms < over + 17) c.move(1, x, y, t); if (ms >= over + hold) { c.up(1, t); down = false; } }
    c.feel(b.s.state === 1, b.s.state === 2); b.step(c.read(t), { tick: 0 }, (type, a) => { if (type === 'bail') fell = true; const l = p.event(type, a); if (l) did.add(l.id); }); const l = p.watch(b.s); if (l) did.add(l.id);
  }
  return { did: [...did], fell };
}

test('every drawn path does its trick, for both stances, on tall and short decks, large and small phones', () => {
  const bad = [];
  for (const q of LESSONS) for (const stance of [1, -1]) for (const [W, H] of [[390, 844], [320, 568], [844, 390]]) for (const share of [0.12, 0.3, 0.4]) for (const v of [q.min + 0.5, q.min + 5]) {
    const r = ride(q, place(W, H, share), stance, v); if (!r.did.includes(q.id) || r.fell) bad.push(`${q.id} ${stance} ${W}x${H} ${share} ${v}: ${r.fell ? 'fell ' : ''}${r.did}`);
  }
  assert.deepEqual(bad, []);
});

test('a small slow thumb may be a little off and a fifth slower or quicker', () => {
  const bad = []; for (const q of LESSONS) for (const slow of [0.85, 1.2]) { const r = ride(q, place(390, 844, 0.3), 1, q.min + 2, slow); if (!r.did.includes(q.id) || r.fell) bad.push(`${q.id} ${slow}: ${r.did}`); }
  assert.deepEqual(bad, []);
});
test('paths stay on the screen and begin where their swipe is read', () => {
  for (const q of LESSONS) for (const [W, H] of [[390, 844], [320, 568], [844, 390]]) for (const share of [0.12, 0.3, 0.4]) {
    const deck = place(W, H, share), { pts } = pathOf(q, deck, 1), on = pts[0][1] >= deck.top; assert.equal(on, q.at === 'deck', `${q.id} ${W}x${H} ${share}`);
    for (const [x, y] of pts) assert.ok(x > 8 && x < W - 8 && y > H * 0.28 && y < H + 1, `${q.id} ${W}x${H} ${share}: ${x},${y}`);
  }
});
test('lessons come in order, one can be picked, and what is learned is kept', () => {
  const m = {}, storage = { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; let p = createProgress(storage);
  assert.equal(p.now.id, 'push'); p.did('kickflip'); assert.equal(p.now.id, 'push', 'any trick counts, the order stays');
  p.did('push'); p.did('push'); assert.equal(p.did('push').id, 'push'); assert.equal(p.did('push'), null, 'learned once'); assert.equal(p.now.id, 'steer');
  p.pick('kickflip'); p = createProgress(storage); assert.equal(p.now.id, 'kickflip', 'kept'); assert.equal(p.count(p.now), 1);
  p.did('kickflip'); assert.equal(p.did('kickflip').id, 'kickflip'); assert.equal(p.now.id, 'steer', 'then on with the order');
  p.pick('push'); assert.equal(p.did('push'), null); p.did('push'); assert.equal(p.did('push').id, 'push', 'a learned one can be practised again'); assert.ok(p.done(p.now) === false);
  p.setHints(false); assert.equal(createProgress(storage).hints, false);
  m['deathfog.lessons'] = '{"n":7,"pick":"x"}'; assert.equal(createProgress(storage).now.id, 'push'); m['deathfog.lessons'] = 'oops'; assert.equal(createProgress(storage).now.id, 'push');
  assert.equal(createProgress(null).hints, true);
});
test('every path drawn for the new skater does its trick with him', () => {
  const bad = [], c = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }); // as in ui/thumb_ui.js
  for (const q of NEW_LESSONS) for (const stance of [1, -1]) for (const [W, H] of [[390, 844], [320, 568], [844, 390]]) for (const share of [0.12, 0.3, 0.4]) for (const v of [q.min + 0.5, q.min + 5]) {
    const d = place(W, H, share); c.size(W, H, d.top, d.tall); const h = c.view.home, deck = { ...d, home: [W / 2, h.y], fore: c.fore, bak: h.bak };
    const r = ride(q, deck, stance, v, 1, { make: newBody, list: NEW_LESSONS, thumb: Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }) }); if (!r.did.includes(q.id) || r.fell) bad.push(`${q.id} ${stance} ${W}x${H} ${share} ${v}: ${r.fell ? 'fell ' : ''}${r.did}`);
  }
  assert.deepEqual(bad, []);
});

test('the names of the grabs are one cross, always over the thumb; what they cover up there is told to make room', async () => {
  const { spot, lit, NAMES } = await import('../../site/v3/game/ui/grabs.js'), WIDE = 186; assert.deepEqual(NAMES, { mid: 'Melon', up: 'Nose', down: 'Tail', right: 'Stale', left: 'Indy' });
  for (const [W, H, free] of [[390, 664, 276], [390, 844, 276], [844, 390, 156], [667, 375, 156]]) for (let x = 20; x <= W - 20; x += 5) for (let y = Math.ceil(H * 0.28); y <= H * 0.95; y += 5) {
    const { l, t, under } = spot(x, y, W, H), say = `${W}x${H} at ${x},${y}: ${l},${t} ${under}`; assert.ok(l >= 2 && l + WIDE <= W - 2 && t >= 4, say); assert.ok(t + 78 <= y - 24, `clear of the thumb, ${say}`);
    assert.equal(!under, t >= free, say); if (under) assert.ok(under.startsWith('left') ? l + WIDE <= W / 2 : l >= W / 2, `one half stays free, ${say}`); assert.equal(under.includes('top'), t < 112, say);
  }
  assert.deepEqual([0, 1, 2, 3, 4].map((w) => lit(w, 0, false)), ['mid', 'up', 'down', 'mid', 'left']); assert.equal(lit(3, 0, true), 'right'); assert.equal(lit(3, 0, null), 'right'); assert.equal(lit(0, 14, false), 'right', 'what he does is lit');
});

test('the names of the grabs keep quiet: none before the slide, faint in it, gone once a grab is held; in full for one who learns', async () => {
  const { amount } = await import('../../site/v3/game/ui/grabs.js');
  assert.equal(amount({ sliding: false }), 'ring'); assert.equal(amount({ sliding: true }), 'faint'); assert.equal(amount({ sliding: true, held: 300 }), 'faint'); assert.equal(amount({ sliding: true, held: 900 }), 'ring');
  assert.equal(amount({ sliding: true, hints: false }), 'ring'); for (const sliding of [true, false]) assert.equal(amount({ sliding, held: 900, full: true, hints: false }), 'full');
});

test("the single grabs can be picked, and are never asked for", () => {
  const p = createProgress(null, NEW_LESSONS), extra = NEW_LESSONS.filter((q) => q.extra); assert.deepEqual(extra.map((q) => q.id), ['melon', 'tail', 'stale', 'nose', 'indy']); for (const q of NEW_LESSONS) if (!q.extra) for (let i = 0; i < 4; i++) p.did(q.id); assert.equal(p.now, null, 'the single grabs are never asked for');
});

test('every lesson is under a heading of the Tricks page, and no heading is empty', () => {
  const shelves = CATEGORIES.map((c) => c.id);
  for (const list of [LESSONS, NEW_LESSONS, REAL_LESSONS]) for (const q of list) assert.ok(shelves.includes(q.cat), `${q.id}: ${q.cat}`);
  for (const id of shelves) assert.ok(REAL_LESSONS.some((q) => q.cat === id), id);
});

test('stand-up, squat and glove-down slides stand under one heading, in that order', () => {
  for (const list of [NEW_LESSONS, REAL_LESSONS]) assert.deepEqual(under(list, CATEGORIES.find((c) => c.id === 'stance')).map((q) => q.id), ['stand', 'squat', 'glove']);
});
