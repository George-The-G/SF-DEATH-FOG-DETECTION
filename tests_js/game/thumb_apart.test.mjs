/** The new skater's thumb: a flick is a trick; a tuck, a lean out of one or a hand down never is. Made with hand-like strokes (slow at both ends, a little shaky, 60 or 120 readings a second), many of each. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { newThumb } from '../../site/v3/game/ui/hand.js';
import { createRider, MOVE, LEFT, RIGHT } from '../../site/v3/game/skater/rider.js';
import { createCourse } from '../../spikes/active_rider/course.js';

const W = 390, H = 844, TOP = H * 0.7, HOME = TOP + 150, TICK = 1000 / 60, DEG = Math.PI / 180, N = 250;
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, R = (a, b) => a + (b - a) * rnd(), side = () => (rnd() < 0.5 ? -1 : 1);
const ease = (k) => k * k * k * (10 - 15 * k + 6 * k * k);
/** legs: [x, y, ms] from the first point on; cut: the share of the last one at which the thumb lifts. */
function ride(legs, cut = 1, { stance = 1, v = 6 } = {}) {
  const c = newThumb(), r = createRider(createCourse({ bumps: [], halfW: 400, grade: 0 })), hz = rnd() < 0.5 ? TICK : TICK / 2, ev = [], said = []; c.size(W, H, TOP, 1); c.stance = r.opt.stance = stance; r.place(0, 0, 0, v);
  let [x, y] = legs[0], t = 0, low = 0, pops = 0, slid = 0, lit = 0, asked = null; ev.push([0, 0, x, y]);
  legs.slice(1).forEach(([X, Y, ms], i, all) => { const end = i === all.length - 1 ? ms * cut : ms; for (let u = hz; u <= end + 1; u += hz) { const k = ease(Math.min(1, u / ms)); ev.push([t + u, 1, x + (X - x) * k + R(-0.5, 0.5), y + (Y - y) * k + R(-0.5, 0.5)]); } t += end; x = X; y = Y; });
  const lift = t + R(0, 18); ev.push([lift, 2]); let i = 0, left = null;
  for (let T = 0; T < lift + 1500; T += TICK) {
    while (i < ev.length && ev[i][0] <= T) { const [a, k, px, py] = ev[i++]; if (k === 0) c.down(1, px, py, a); else if (k === 1) c.move(1, px, py, a); else c.up(1, a); }
    c.feel(r.m.move === MOVE.AIR || r.m.move === MOVE.POP); const q = c.read(T); if (q.btn & 1) { pops++; asked ??= T; } if (q.btn & 4) slid++; if (T < lift - 60 && c.view.trick) lit++; low = Math.max(low, q.thr); r.step(q, (o) => said.push(o.name)); if (left === null && r.m.move === MOVE.AIR) left = T;
  }
  return { pops, slid, low, said, lit, wait: left === null ? null : left - asked, r };
}
const out = (x, y) => [[x + R(-6, 6), y + R(-8, 8), R(150, 500)], [x, y + R(-12, 12), 40]];

test('tucks, leans and hands down never pop, also when the thumb goes far over the line or lands just above it', () => {
  const kinds = {
    'a tuck past the line': () => { const x = R(120, 270), y = TOP - R(-15, 120); return [[x, HOME + R(-40, 50)], [x + R(-20, 20), y, R(90, 400)], ...out(x, y)]; },
    'a tuck with a thumb that lands near the line': () => { const x = R(120, 270), y = TOP - R(-20, 38); return [[x, y], [x + R(-15, 15), y - R(0, 60), R(60, 300)], ...out(x, y - 30)]; },
    'a lean out of a tuck': () => { const y = TOP - R(-15, 80), d = side() * R(50, 130); return [[195, HOME], [195, y, R(120, 400)], [195 + d, y - R(-20, 50), R(110, 500)], [195 + d, y, 300], [195, y, R(150, 400)]]; },
    'a quick tuck, a little to one side': () => { const y = TOP - R(20, 120), d = side() * R(60, 115); return [[195, HOME], [195 + d, y, R(130, 220)], ...out(195 + d, y)]; },
    'a hand down': () => { const y = TOP - R(-20, 60), d = side() * R(80, 150); return [[195, HOME], [195, y, R(120, 350)], [195 + d, y - R(-20, 40), R(80, 170)], [195 + d, y - R(-10, 30), R(200, 700)], [195, y + R(0, 60), R(200, 400)]]; },
    'a hand down with a thumb that lands near the line': () => { const y = TOP - R(-15, 38), d = side() * R(80, 150); return [[195, y], [195, y - R(-5, 10), R(60, 300)], [195 + d, y - R(-20, 40), R(80, 170)], [195 + d, y - R(-10, 30), R(200, 700)], [195, y + R(0, 60), R(200, 400)]]; },
  };
  for (const k in kinds) for (let i = 0; i < N; i++) { const q = ride(kinds[k](), 1, { stance: side() }); assert.equal(q.pops, 0, `${k}, ${i}`); assert.ok(q.low > 70, `${k}, ${i}: gets low (${q.low})`); if (/tuck/.test(k) && !/lean/.test(k)) assert.equal(q.slid, 0, `${k}, ${i}: no slide`); }
});

test('a flick is the trick it was meant to be, from below the line, out of a tuck, and from above it', () => {
  const from = { 'below the line': () => [[R(150, 240), HOME + R(-60, 20)]], 'a held tuck': () => { const x = R(150, 240); return [[x, HOME], [x, TOP + 10, 250], [x, TOP, R(150, 500)]]; }, 'just over the line': () => [[R(150, 240), TOP - R(5, 38)]], 'above the line': () => [[R(150, 240), TOP - R(50, 110)]] };
  const to = { Ollie: () => R(-13, 13), Kickflip: () => R(32, 52), Heelflip: () => -R(32, 52) };
  for (const f in from) for (const name in to) {
    let good = 0; for (let i = 0; i < N; i++) { const legs = from[f](), a = to[name]() * DEG, o = legs.at(-1), up = Math.max(0, o[1] - TOP) + (o[1] > TOP - 4 ? R(90, 190) : R(110, 200)), len = up / (o[1] > TOP - 4 ? Math.cos(a) : 1); const q = ride([...legs, [o[0] + Math.sin(a) * len, o[1] - Math.cos(a) * len, R(110, 230) * Math.max(1, len / 220)]], R(0.65, 0.95)); if (q.pops === 1 && (q.said[0] === name || q.said[0] === null)) good++; }
    assert.ok(good / N > 0.88, `${name} from ${f}: ${((good / N) * 100).toFixed(0)}%`);
  }
});

test('the sign: named while a lift would do it and after it did, and not in a held tuck', () => {
  const c = newThumb(); c.size(W, H, TOP, 1); const go = (t) => { c.read(t); return c.view.trick; }; let t = 0; c.down(1, 195, HOME, t);
  for (; t < 160; t += 8) c.move(1, 195, HOME - 200 * (t / 160), t); assert.equal(go(t), 'ollie', 'up fast and over the line'); c.move(1, 195, HOME - 200, t); for (let k = 0; k < 20; k++) { t += TICK; go(t); } assert.equal(go(t), '', 'held there it is a tuck'); assert.ok(c.read(t).thr > 90); c.up(1, t); assert.equal(c.read(t + TICK).btn & 1, 0);
});

test('a pop leaves the ground within a fifth of a second of being asked for', () => {
  for (const legs of [[[195, HOME], [195, HOME - 300, 190]], [[195, TOP - 60], [195, TOP - 230, 170]], [[195, HOME], [195, TOP, 250], [195, TOP, 350], [195, TOP - 190, 170]]]) { const q = ride(legs, 0.75); assert.equal(q.said[0], 'Ollie'); assert.ok(q.wait <= 200, `${q.wait} ms`); }
});

test('the foot on the side of the swipe pushes, the one behind if it is in the middle', () => {
  const foot = (x) => { const c = newThumb(); c.size(W, H, TOP, 1); c.down(1, x, 380, 0); for (let t = 8; t <= 200; t += 8) c.move(1, x, 380 + t, t); return c.read(208).btn; };
  assert.equal(foot(46), 16 | LEFT); assert.equal(foot(W - 46), 16 | RIGHT); assert.equal(foot(W / 2), 16);
  for (const stance of [1, -1]) for (const fakie of [false, true]) for (const bit of [LEFT, RIGHT, 0]) for (const v of [0, 3]) {
    const r = createRider(createCourse({ bumps: [], halfW: 400, grade: 0 })); r.opt.stance = stance; r.place(0, 0, 0, v); r.s.fakie = fakie; if (fakie) r.s.psi = Math.PI; if (!v) for (let t = 0; t < 30; t++) r.step({ steer: 0, thr: 0, btn: 0 }); const v0 = r.s.speed;
    let mongo = 0, top = 0; for (let t = 0; t < 150; t++) { r.step({ steer: 0, thr: t < 12 ? 70 : 0, btn: t < 12 ? 16 | bit : 0 }); mongo = Math.max(mongo, r.m.mongo); top = Math.max(top, r.s.speed); assert.ok(!r.s.on, 'never a slide'); }
    const behind = (stance > 0) !== fakie ? LEFT : RIGHT, say = `stance ${stance}, fakie ${fakie}, ${bit}, ${v}`; assert.equal(mongo, bit && bit !== behind ? 1 : 0, say); assert.ok(top > v0 + 0.5, `${say}: ${top}`); assert.equal(r.m.foot, 0, say); assert.equal(r.m.mongo, 0, say);
  }
});

test('slide grabs: a second finger while the first holds a slide, by the way it moves; never a trick, and nothing without a slide', () => {
  const HOLD = 128, go = (way, { slide = true, stance = 1, side = 1 } = {}) => {
    const c = newThumb(), r = createRider(createCourse({ bumps: [], halfW: 400, grade: 0.04 })), said = [], ids = new Set(); c.size(W, H, TOP, 1); c.stance = r.opt.stance = stance; r.place(0, 0, 0, 13); let held = 0, btn = 0; c.down(1, 195, HOME, 0);
    for (let t = 0; t < 2600; t += TICK) {
      if (t < 200) c.move(1, 195, HOME - 90 * ease(t / 200), t); else if (slide && t < 330) c.move(1, 195 + side * 110 * Math.min(1, (t - 200) / 110), HOME - 90, t);
      if (t >= 800 && t < 800 + TICK) c.down(2, 120, 500, t); if (t > 830 && t < 1000) c.move(2, 120 + way[0] * Math.min(1, (t - 830) / 90), 500 + way[1] * Math.min(1, (t - 830) / 90), t); if (t >= 1500 && t < 1500 + TICK) c.up(2, t);
      c.feel(r.m.move === MOVE.AIR || r.m.move === MOVE.POP); const q = c.read(t); btn |= q.btn; if (q.btn & HOLD) held++; r.step(q, (o) => said.push(o.name)); if (r.m.grab) ids.add(r.m.grab); if (t > 1540) assert.equal(r.m.grab, 0, 'let go with the finger'); if (slide) assert.ok(r.m.move === MOVE.RIDE, 'no pop, no fall');
    }
    return { ids: [...ids], held, btn };
  };
  const ways = { still: [0, 0], up: [0, -120], down: [0, 120], right: [120, 0], left: [-120, 0] }, heel = { still: 11, up: 12, down: 13, right: 14, left: 10 }, toe = { ...heel, right: 11 }; // the same on both edges and in both stances; a stalefish on the toes can't be done, he keeps the melon. Goofy: a slide to the right is on the heels
  for (const k in ways) { assert.deepEqual(go(ways[k]).ids, [heel[k]], `heels, ${k}`); assert.deepEqual(go(ways[k], { side: -1 }).ids, [toe[k]], `toes, ${k}`); assert.deepEqual(go(ways[k], { stance: -1, side: -1 }).ids, [heel[k]], `heels, regular, ${k}`); assert.equal(go(ways[k], { slide: false }).held, 0, `no slide, ${k}`); }
});

test('a carve so hard that the wheels let go is a slide too: the second finger grabs in it, and in an ordinary carve it does not', () => {
  for (const sliding of [true, false]) { const c = newThumb(); c.size(W, H, TOP, 1); c.stance = 1; c.down(1, 195, HOME, 0); for (let t = 0; t < 900; t += TICK) { c.move(1, 195 + Math.min(110, t * 0.15), HOME, t); c.feel(false, sliding); c.read(t); } c.down(2, 120, 500, 900); let held = 0; for (let t = 900; t < 1300; t += TICK) { c.feel(false, sliding); if (c.read(t).btn & 128) held++; } assert.equal(held > 10, sliding, `${sliding}: ${held}`); }
});

test('the other thumb may rest there before the slide, come with it or during it; it lets go when lifted, and long after the slide it can push again', () => {
  for (const early of [-700, -200, 0, 60, 400]) for (const y of [440, HOME]) {
    const c = newThumb(), r = createRider(createCourse({ bumps: [], halfW: 400, grade: 0.05 })); c.size(W, H, TOP, 1); c.stance = 1; r.opt.stance = 1; r.place(0, 0, 0, 9); let on = 0, slid = 0, two = false, late = 0, pushed = 0; c.down(1, 250, HOME, 0);
    for (let t = 0; t < 4600; t += TICK) {
      if (t < 200) c.move(1, 250, HOME - 60 * ease(t / 200), t); else if (t >= 900 && t < 1030) c.move(1, 250 + 110 * Math.min(1, (t - 900) / 110), HOME - 60, t); else if (t > 1900 && t < 2200) c.move(1, 360 - 110 * Math.min(1, (t - 1900) / 200), HOME - 60, t);
      if (!two && t >= 900 + early) { two = true; c.down(2, 60, y, t); } else if (two && t < 2900) c.move(2, 60 + Math.sin(t) * 2, y + Math.cos(t) * 2, t); // a thumb never lies quite still
      if (y === 440 && t > 2900 && t < 3150) c.move(2, 60, y + 160 * (t - 2900) / 250, t);
      c.feel(r.m.move === MOVE.AIR || r.m.move === MOVE.POP, r.s.on); const q = c.read(t); if (q.btn & 16) pushed++; r.step(q); if (r.s.on) slid++; if (r.m.grab) on++; if (r.m.grab && !r.s.on) late++;
    }
    assert.ok(slid > 40 && on > slid * 0.4, `${early} ${y}: held ${on} of ${slid}`); assert.ok(late <= 2, `${late} ticks after it`); if (y === 440) assert.ok(pushed > 0, `${early}: no push after it`);
  }
});

test('a long swipe is a big push, quick or slow, and a short one a small push', () => {
  const push = (px, ms) => { const c = newThumb(); c.size(W, H, TOP, 1); let f = 0; c.down(1, 344, 300, 0); for (let t = TICK; t < 900; t += TICK) { if (t - TICK < ms) c.move(1, 344, 300 + px * Math.min(1, t / ms), t); else c.up(1, t); const i = c.read(t); if (i.btn & 16) f = Math.max(f, i.thr); } return f; };
  for (const ms of [90, 150, 250, 400]) { assert.ok(push(200, ms) >= 74, `long, ${ms} ms: ${push(200, ms)}`); if (ms < 200) assert.ok(push(70, ms) < 30 && push(70, ms) > 0, `short, ${ms} ms: ${push(70, ms)}`); }
});
