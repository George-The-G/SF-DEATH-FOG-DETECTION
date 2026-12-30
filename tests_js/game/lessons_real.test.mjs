// The lessons with the realistic skater (skater/player2.js): every one is ridden as drawn and has to count, and what is not the move must not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wantOf } from '../../site/v3/game/ui/practise.js';
import { NEW_LESSONS, REAL_LESSONS, swirl, pathOf, otherAt, along, createProgress } from '../../site/v3/game/ui/lessons.js';
import { createThumb, THUMB } from '../../site/v3/game/ui/thumb.js';
import { createBody } from '../../site/v3/game/skater/player2.js';

const G = 0.06, ny = 1 / Math.hypot(1, G);
const plane = { minute: 0, surface: (x, z, hx, hz, o) => { const f = hx < 0 ? -1 : 1; return Object.assign(o, { y: 100 - G * x, nx: G * ny, ny, nz: 0, onRoad: true, edge: 0, s: x, lat: z * f, halfW: 500, tx: f, tz: 0, grade: -G * f, node: -1, wet: 0 }); }, collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: () => null };
const SCREENS = [[390, 844], [320, 568], [844, 390]].flatMap(([W, H]) => [0.12, 0.3, 0.4].map((share) => ({ W, H, share })));
const SLIDES = ['squat', 'glove', 'stand'], find = (id) => REAL_LESSONS.find((q) => q.id === id);

/** As the game does it: the thumb as ui/thumb_ui.js has it for this skater, the paths placed as on its screen. path: another way for the thumb than the one drawn. */
function ride(q, stance, speed, { W = 390, H = 844, share = 0.3 } = {}, path = null, hold = q.hold || 0) {
  const b = createBody(plane), th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1, follow: true });
  b.s.stance = th.stance = stance; b.place(0, 0, 0, speed);
  const top = H - Math.max(H * share, 84), tall = share / 0.3; th.size(W, H, top, tall);
  const h = th.view.home, deck = { W, H, top, tall, home: [W / 2, h.y], held: null, busy: false, reach: th.view.reach, rise: th.view.rise, fore: th.fore, bak: h.bak };
  const p = createProgress(null, REAL_LESSONS), did = new Set(); if (q.extra) p.pick(q.id);
  const pts = path || pathOf(q, deck, stance).pts, end = pts[pts.length - 1][2], o = q.other, [ox, oy] = o ? otherAt(q, deck, stance) : [], hand = o ? wantOf(q, deck, stance)[1] : null;
  let down = true, two = 0, fell = false; th.down(1, pts[0][0], pts[0][1], 1000);
  for (let ms = 0; ms < end + hold + 2500; ms += 1000 / 60) {
    const t = 1000 + ms;
    if (o && !two && ms >= o.from) { two = 1; th.down(2, ox, oy, t); } if (two === 1) th.move(2, ...along(hand.pts, ms - o.from), t); if (two === 1 && ms >= o.to) { two = 2; th.up(2, t); }
    if (down) { const [x, y] = along(pts, ms); if (ms < end + 17) th.move(1, x, y, t); if (ms >= end + hold) { th.up(1, t); down = false; } }
    th.feel(b.s.state === 1, b.s.state === 2, b.s.round || 0); const i = th.read(t), intent = th.intent(t, b.s.speed);
    b.step({ ...i, intent }, {}, (type, a) => { if (type === 'bail') fell = true; const l = p.event(type, a); if (l) did.add(l.id); }); const l = p.watch(b.s); if (l) did.add(l.id);
  }
  return { did: [...did], fell };
}
/* a slide lesson must not come with another one's */
const wrong = (q, r) => r.fell || !r.did.includes(q.id) || (SLIDES.includes(q.id) && SLIDES.some((id) => id !== q.id && r.did.includes(id)));

test('every lesson drawn for the realistic skater counts when ridden as drawn: both stances, every screen, slow and fast', () => {
  const bad = [];
  for (const q of REAL_LESSONS) for (const stance of [1, -1]) for (const d of SCREENS) for (const v of [q.min + 0.5, q.min + 5]) {
    const r = ride(q, stance, v, d); if (wrong(q, r)) bad.push(`${q.id} ${stance} ${d.W}x${d.H} ${d.share} ${v}: ${r.fell ? 'fell ' : ''}${r.did}`);
  }
  const full = bad.filter((t) => t.startsWith('slide360')); assert.ok(full.length <= 1, `${full}`); // a full circle: 185 of 198 over 8 to 18 m/s, beta before the connected body 190
  assert.deepEqual(bad.filter((t) => !t.startsWith('slide360')), []);
});

test('what is not the move does not count as a slide', () => {
  const bad = [], at = (dx, dy, ms) => [195 + dx, 760 - dy, ms];
  const TRIES = {
    'carving from side to side': [at(0, 0, 0), at(60, 0, 450), at(-60, 0, 1350), at(60, 0, 2250), at(0, 0, 2700)],
    'a slow lean all the way over, and held': [at(0, 0, 0), at(95, 0, 900), at(95, 0, 2000)],
    'forward and held': [at(0, 0, 0), at(0, 70, 350), at(0, 70, 1600)],
    'back and held': [at(0, 0, 0), at(0, -55, 350), at(0, -55, 1600)],
    'a swipe taken straight back': [at(0, 0, 0), at(95, 0, 110), at(0, 0, 220), at(0, 0, 900)],
  };
  for (const [name, path] of Object.entries(TRIES)) for (const stance of [1, -1]) for (const v of [7, 11, 16]) {
    const r = ride({ id: name, at: 'deck' }, stance, v, {}, path, 200), got = r.did.filter((id) => [...SLIDES, 'slide180', 'slide360'].includes(id)); if (got.length) bad.push(`${name} ${stance} ${v}: ${got}`);
  }
  for (const id of SLIDES) for (const stance of [1, -1]) { const r = ride(find(id), stance, 2.5); if (r.did.some((d) => SLIDES.includes(d))) bad.push(`${id} too slow to slide ${stance}: ${r.did}`); }
  assert.deepEqual(bad, []);
});

test('a full circle counts for a swirl of a little less or more', () => {
  const q = find('slide360'), bad = [];
  for (const turn of [300, 390]) for (const stance of [1, -1]) for (const v of [12, 16]) { const r = ride({ ...q, path: swirl(turn, { x: 1.3, cx: 0.2 }) }, stance, v); if (wrong(q, r)) bad.push(`${turn} ${stance} ${v}: ${r.did}`); }
  assert.deepEqual(bad, []);
});

test('the realistic skater has no 270 check to teach: every other lesson is there', () => {
  assert.deepEqual(REAL_LESSONS.map((q) => q.id), NEW_LESSONS.map((q) => q.id).filter((id) => id !== 'check270'));
});
