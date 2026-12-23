import test from 'node:test';
import assert from 'node:assert/strict';
import { createThumb, flickFlip, FLIPS, THUMB } from '../../site/v3/game/ui/thumb.js';
import { TUNE } from '../../site/v3/game/sim/rider.js';
import { TRICKS, pickFlip } from '../../site/v3/game/sim/tricks.js';

const W = 390, H = 844, TOP = 675, TICK = 1000 / 60;
/* a thumb with a clock: go() moves it in straight lines at 120 touches a second and collects what each tick sends */
function hand(opts) {
  const c = createThumb(opts); c.size(W, H, TOP); let t = 1000, x = 0, y = 0, due = 0; const sent = [];
  const run = (ms, f) => { const n = Math.max(1, Math.round(ms / (TICK / 2))); for (let i = 1; i <= n; i++) { t += TICK / 2; f(i / n); due += 0.5; while (due >= 1) { due--; sent.push(c.read(t)); } } };
  return { c, sent, down(a, b, id = 1) { x = a; y = b; c.down(id, x, y, t); }, go(a, b, ms, id = 1) { const x0 = x, y0 = y; run(ms, (k) => { x = x0 + (a - x0) * k; y = y0 + (b - y0) * k; c.move(id, x, y, t); }); },
    wait(ms) { run(ms, () => {}); }, up(id = 1) { c.up(id, t); }, last: () => sent[sent.length - 1], clear() { sent.length = 0; } };
}
const pushes = (h) => h.sent.filter((i, k, a) => (i.btn & 16) && !(k && a[k - 1].btn & 16)).length;
const any = (h, bit) => h.sent.filter((i) => i.btn & bit).length;

test('a thumb that rests or creeps does nothing sudden, and steering is finer near the middle', () => {
  const h = hand(); h.down(195, 760); h.wait(200); assert.deepEqual(h.last(), { steer: 0, thr: 0, btn: 0 });
  h.go(195 + THUMB.reach / 2, 760, 400); const half = h.last(); assert.ok(half.steer > 25 && half.steer < 60, `half way: ${half.steer}`);
  h.go(195 + THUMB.reach, 760, 400); assert.equal(h.last().steer, 127); assert.equal(any(h, 4 | 1 | 2 | 16), 0);
});

test('past the end the middle comes along, so turning back is felt at once', () => {
  const h = hand(); h.down(120, 760); h.go(330, 760, 1500); assert.equal(h.last().steer, 127);
  h.go(330 - THUMB.reach * 1.5, 760, 900); assert.ok(h.last().steer < -30);
});

test('up is a crouch that never pushes, down stands tall and brakes', () => {
  const h = hand(); h.down(195, 780); h.go(195, 706, 500); assert.ok(h.last().thr > 90 && h.last().thr / 127 < TUNE.kickThr);
  h.go(195, 840, 600); h.wait(700); assert.equal(h.last().thr, -127); assert.equal(any(h, 1), 0);
});

test('a swipe down above the deck is one push, again only after coming back up; taps and slow or sideways moves are none', () => {
  const h = hand(); h.down(195, 480); h.go(195, 620, 120); h.wait(50); assert.equal(pushes(h), 1); assert.equal(any(h, 1 | 2 | 4), 0);
  h.go(195, 500, 260); h.clear(); h.go(195, 630, 120); h.up(); h.wait(50); assert.equal(pushes(h), 1); assert.equal(any(h, 2 | 4), 0);
  for (const [x, y, ms] of [[195, 620, 900], [330, 540, 120], [195, 500, 60]]) { const n = hand(); n.down(195, 480); n.go(x, y, ms); n.up(); n.wait(60); assert.equal(any(n, 16), 0, `${x} ${y} ${ms}`); }
  for (const x of [20, 195, 370]) { const n = hand(); n.down(x, 770); n.wait(70); n.up(); n.wait(60); n.down(x, 740, 2); n.go(x, 800, 80, 2); assert.equal(any(n, 16), 0, 'the deck is only for steering'); }
});

test('a longer swipe is a harder push, and a small quick one a weak one', () => {
  const go = (px, ms) => { const h = hand(); h.down(60, 420); h.go(60, 420 + px, ms); h.up(); h.wait(100); return Math.max(...h.sent.filter((i) => i.btn & 16).map((i) => i.thr)); };
  const soft = go(62, 130), mid = go(200, 220), hard = go(340, 440); assert.ok(soft > 0 && soft < 20, String(soft)); assert.ok(mid > soft + 20 && hard > mid + 20 && hard === 100, `${soft} ${mid} ${hard}`); assert.ok(go(340, 150) < hard && go(70, 60) < 20);
});

test('a push swipe that ends on the deck and rests there steers', () => {
  const h = hand(); h.down(195, 520); h.go(195, 745, 160); h.wait(40); h.go(196, 746, 120); h.clear(); h.go(196 + THUMB.reach, 746, 400); assert.equal(h.last().steer, 127); assert.equal(any(h, 16 | 1), 0);
});

test('the body is as low or as tall as the thumb is far, and stays at any height in between', () => {
  const h = hand(); h.down(195, 740); const at = (dy) => { h.go(195, 740 - dy, 200); h.wait(900); return h.last().thr; }, got = [-40, -20, 0, 20, 35, 50, 70].map(at);
  for (let i = 1; i < got.length; i++) assert.ok(got[i] > got[i - 1] + 8, JSON.stringify(got)); assert.equal(got[2], 0); assert.ok(got[4] > 35 && got[4] < 65, 'half way is a crouch'); assert.ok(h.c.view.tucked);
  h.up(); h.wait(30); assert.ok(h.last().thr > 90, 'kept a moment, for a pop out of it'); h.wait(400); assert.equal(h.last().thr, 0);
});

test('standing tall is no brake until the thumb is held right back, still and upright', () => {
  const brakes = (h) => h.sent.some((i) => i.thr / 127 < -TUNE.tall);
  const h = hand(); h.down(195, 700); h.go(195, 780, 150); h.wait(250); assert.ok(!brakes(h)); assert.ok(h.last().thr < -55, 'but standing right up'); h.wait(500); assert.equal(h.last().thr, -127, 'held, it brakes'); h.go(195, 750, 100); h.wait(30); assert.ok(h.last().thr / 127 >= -TUNE.tall, 'and lets go at once');
  const s = hand(); s.down(195, 700); s.go(140, 780, 250); s.wait(900); assert.ok(!brakes(s), 'wound up for a stand-up slide'); s.go(270, 780, 110); s.wait(400); assert.equal(s.last().btn, 4); s.go(195, 780, 200); s.wait(500); assert.ok(!brakes(s), 'nor just after one');
});

test('a small pull back is enough for a stand-up slide', () => {
  const h = hand(); h.down(160, 720); h.go(165, 750, 120); h.go(260, 750, 90); h.wait(100); assert.equal(h.last().btn, 4); assert.ok(h.last().thr <= -26, String(h.last().thr));
});

test('every flip has its own whole swipe, mirrored for a regular rider, and is told in the same words', () => {
  const to = { 1: [[80, -80, 110]], 2: [[-80, -80, 110]], 3: [[110, 0, 110]], 4: [[-110, 0, 110]], 5: [[0, -100, 90], [0, -30, 90]] };
  for (const stance of [1, -1]) for (const f of FLIPS) for (const wob of [-10, 0, 10]) {
    const h = hand(); h.c.stance = stance; h.down(195, 560); h.wait(60); for (const [dx, dy, ms] of to[f.id]) h.go(195 + dx * stance, 560 + dy + (f.id === 5 ? 0 : wob), ms); h.c.feel(true); h.up(); h.wait(60);
    const i = h.sent.filter((q) => q.btn & 2); assert.equal(i.length, 1, `${f.name} ${stance} ${wob}`); assert.equal(TRICKS[pickFlip(i[0].steer, i[0].thr)].name, f.name); assert.equal(any(h, 1), 1); assert.equal(any(h, 16 | 4), 0);
  }
  const low = hand(); low.down(195, 660); low.go(300, 660, 110); low.up(); low.wait(60); assert.equal(any(low, 1 | 2), 0, 'a slide begun a little high is not a flip');
});

test('a thumb that stays down through a pop steers again on landing', () => {
  const h = hand(); h.down(195, 640); h.go(195, 500, 110); h.c.feel(true); h.wait(200); h.go(195, 755, 300); h.c.feel(false); h.wait(50); h.clear();
  h.go(195 + THUMB.reach, 755, 400); assert.ok(h.last().steer > 110); assert.equal(any(h, 1 | 2 | 4 | 16), 0);
  const up = hand(); up.down(195, 640); up.go(195, 480, 110); up.c.feel(true); up.wait(300); up.c.feel(false); up.wait(50); up.clear(); up.go(195, 600, 110); up.wait(40); assert.equal(pushes(up), 1, 'or pushes from above the deck');
});

test('a fast swipe to a side slides until the thumb comes back; a slow one only carves', () => {
  const h = hand(); h.down(160, 760); h.go(260, 760, 90); h.wait(300); assert.equal(h.last().btn, 4); assert.ok(h.last().steer > 100);
  h.go(215, 760, 250); assert.equal(h.last().btn, 4); assert.ok(h.last().steer < 40, 'nearer the middle eases it');
  h.go(180, 760, 250); assert.equal(h.last().btn, 0);
  const s = hand(); s.down(160, 760); s.go(260, 760, 500); assert.equal(any(s, 4), 0);
});

test('lifting off lets go of the slide in the same tick', () => { const h = hand(); h.down(160, 760); h.go(260, 760, 90); h.wait(60); assert.equal(h.last().btn, 4); h.up(); h.clear(); h.wait(20); assert.equal(h.last().btn, 0); });

test('swipe up pops once, and a harder one or a crouch before it sends more', () => {
  const pop = (ms) => { const h = hand(); h.down(195, 660); h.wait(100); h.go(195, 440, ms); h.up(); h.c.feel(true); h.wait(60); assert.equal(any(h, 1), 1); assert.equal(any(h, 2), 0, 'straight up is no flip'); return h.sent[h.sent.findIndex((i) => i.btn & 1) + 1].thr; };
  assert.ok(pop(100) > pop(300));
});

test('flick and let go picks the flip by its direction', () => {
  for (const [dx, dy, name] of [[60, -60, 'kickflip'], [-60, -60, 'heelflip'], [80, -8, 'shove-it'], [-80, -8, '360 flip'], [5, 80, 'impossible']]) assert.equal(flickFlip(dx, dy).name, name);
  assert.equal(flickFlip(60, -60, -1).name, 'heelflip', 'a regular rider mirrors it'); assert.equal(flickFlip(8, -80), null);
  const h = hand(); h.down(195, 640); h.go(270, 520, 110); h.c.feel(true); h.up(); h.wait(60); assert.equal(any(h, 1), 1); assert.equal(any(h, 2), 1);
});

test('swipe up, hold and move turns the body; a flick then a hold does both', () => {
  const h = hand(); h.down(195, 640); h.go(195, 480, 110); h.c.feel(true); h.go(250, 480, 150); h.wait(150); assert.ok(h.last().steer > 90); h.up(); h.wait(50); assert.equal(any(h, 2), 0, 'held too long for a flick');
  const f = hand(); f.down(195, 640); f.go(120, 520, 100); f.c.feel(true); f.up(); f.wait(60); assert.equal(any(f, 2), 1); f.down(200, 600, 2); f.wait(200); assert.ok(f.last().steer < -90, 'turns the way of the flick'); f.c.feel(false); f.wait(40); assert.equal(f.last().steer, 0);
});

test('a steering thumb never pushes or pops, however it strays over the line, and straying alone breaks nothing loose', () => {
  for (const [x, y, ms] of [[195, 480, 110], [200, 640, 60], [230, 560, 400], [195, 600, 900]]) { const h = hand(); h.down(195, 760); h.wait(60); h.go(x, y, ms); h.wait(100); h.go(195, 760, 110); h.up(); h.wait(400); assert.equal(any(h, 1 | 2 | 16 | 4), 0, `${x} ${y} ${ms}`); }
});

test('a thumb thrown off the steering area still pops, flips and pushes; one that slows down or lifts gently does not', () => {
  const run = (path, wait = 0) => { const h = hand(); h.down(195, 740); h.wait(80); for (const [x, y, ms] of path) h.go(x, y, ms); h.wait(wait); h.up(); h.wait(300); return h; };
  assert.equal(any(run([[195, 480, 200]]), 1), 1, 'straight up: an ollie'); assert.equal(any(run([[195, 480, 200]]), 2), 0);
  const flip = run([[210, 560, 130], [275, 500, 60]]); assert.equal(any(flip, 1), 1); assert.equal(any(flip, 2), 1, 'a hook at the end: a flip');
  assert.equal(any(run([[195, 480, 200]], 100), 1 | 2), 0, 'it came to rest first'); assert.equal(any(run([[195, 480, 900]]), 1 | 2), 0, 'slow'); assert.equal(any(run([[195, 640, 80]]), 1 | 2), 0, 'never left the steering area');
  const p = hand(); p.down(380, 690); p.go(385, 810, 150); p.up(); p.wait(300); assert.equal(pushes(p), 1, 'a stroke begun just under the line'); assert.equal(any(p, 1 | 2 | 4), 0);
});

test('a shorter steering area leaves more room for tricks and makes the same thumb do more', () => {
  const at = (tall) => { const c = createThumb(); c.size(390, 844, 844 - 253 * tall, tall); c.down(1, 195, 760, 0); c.move(1, 215, 740, 300); for (let t = 300; t < 900; t += 16) c.read(t); return c.read(900); };
  const long = at(1), street = at(0.6); assert.ok(street.steer > long.steer * 1.2 && street.thr > long.thr * 1.3, JSON.stringify([long, street]));
});

test('forward is low and back is tall all through a slide, and it never ends the slide', () => {
  for (const d of [1, -1]) {
    const h = hand(); h.down(195 - d * 40, 740); h.wait(80); h.go(195 + d * 60, 740, 90); h.wait(120); assert.equal(h.last().btn, 4); assert.ok(h.last().steer * d > 90); assert.equal(h.last().thr, 64, 'level is a squat');
    const x = 195 + d * 60; h.clear(); h.go(x, 670, 250); h.wait(30); assert.equal(h.last().thr, 102, 'forward puts a hand down'); h.go(x, 796, 350); h.wait(30); assert.ok(h.last().thr < 0 && h.last().thr > -32, 'back stands up, with no brake'); h.go(x, 740, 250); h.wait(30); assert.ok(h.last().thr > 30);
    assert.ok(h.sent.every((i) => i.btn === 4)); h.go(195 - d * 60, 740, 500); assert.equal(h.last().btn, 0);
  }
  const low = hand(); low.down(160, 740); low.go(160, 670, 200); low.wait(100); low.go(260, 670, 90); low.wait(150); assert.equal(low.last().thr, 102, 'a tuck goes straight into a hand down');
  const far = hand(); far.down(195, 740); far.go(195, 420, 500); far.wait(50); assert.equal(far.last().thr, 102); far.go(195, 500, 150); far.wait(50); assert.equal(far.last().thr, 102, 'easing back from far over the line is still forward');
  const roll = hand(); roll.down(195, 700); roll.go(195, 500, 400); roll.go(195, 640, 300); roll.wait(900); assert.ok(roll.sent.every((i) => i.thr >= 0), 'and never the air brake while rolling'); roll.go(195, 772, 200); roll.wait(700); assert.ok(roll.last().thr < -100, 'behind where it came down is'); roll.go(195, 720, 100); roll.wait(50); assert.ok(roll.last().thr > -90, 'and easing off it is felt at once');
  for (const y of [830, 836, 840]) { const f = hand(); f.down(160, y); f.wait(200); f.go(190, y, 200); f.wait(50); assert.ok(f.last().thr >= 0, `no brake for touching down at ${y}`); f.go(190, 815, 150); f.go(190, 843, 150); f.wait(700); assert.ok(f.last().thr < -100, `and a way back from ${y}`); }
  const edge = hand(); edge.down(160, 835); edge.wait(50); assert.ok(Math.abs(edge.last().thr) < 90); const near = hand(); near.down(160, 815); near.go(160, 842, 150); near.wait(700); assert.ok(near.last().thr < -100, 'at the foot of the screen there is still room to go right back');
});

test('out of a stand-up slide the rider rolls on tall, without the air brake until the thumb asks again', () => {
  const h = hand(); h.down(160, 740); h.go(160, 796, 200); h.go(260, 796, 90); h.wait(100); assert.equal(h.last().btn, 4); h.go(200, 796, 300); h.wait(60); assert.equal(h.last().btn, 0); assert.ok(h.last().thr / 127 >= -TUNE.tall && h.last().thr < 0, String(h.last().thr));
});

test('cancel forgets everything', () => { const h = hand(); h.down(160, 760); h.go(260, 760, 90); h.c.cancel(); h.wait(50); assert.deepEqual(h.last(), { steer: 0, thr: 0, btn: 0 }); });

test('lifting out of a slide and touching again keeps pulling the same way, until the thumb moves', () => {
  const h = hand(); h.down(160, 760); h.go(260, 760, 90); h.up(); h.wait(100); h.down(260, 760, 2); h.wait(200); assert.equal(h.last().steer, 127); assert.equal(h.last().btn, 0);
  h.go(220, 760, 200, 2); assert.ok(h.last().steer < 0);
  const late = hand(); late.down(160, 760); late.go(260, 760, 90); late.up(); late.wait(600); late.down(260, 760, 2); late.wait(100); assert.equal(late.last().steer, 0);
});

test('the right one of two sticks: down crouches, sideways slides, a flick up pops anywhere, and it never steers or pushes', () => {
  const right = () => hand({ right: true });
  const c = right(); c.down(330, 700); c.go(330, 772, 200); assert.ok(c.last().thr > 90 && c.last().thr / 127 < TUNE.kickThr); assert.equal(c.last().steer, 0);
  c.go(330, 620, 110); assert.equal(any(c, 1), 1);
  const s = right(); s.down(330, 720); s.go(270, 720, 70); s.wait(50); assert.equal(s.last().btn, 4); assert.ok(s.last().steer < -40);
  const slow = right(); slow.down(330, 720); slow.go(270, 720, 600); assert.deepEqual(slow.last(), { steer: 0, thr: 0, btn: 0 });
  const tap = right(); tap.down(370, 770); tap.wait(60); tap.up(); tap.wait(60); assert.equal(any(tap, 16), 0);
});

test('small moves trim a slide, past the mark it grips, and easing out again soon after slides again without a swipe', () => {
  const h = hand(); h.down(160, 760); h.go(260, 760, 90); h.wait(100); const full = h.last().steer; h.go(254, 760, 200); const trim = h.last(); assert.equal(trim.btn, 4); assert.ok(full - trim.steer > 5 && full - trim.steer < 35, `${full} ${trim.steer}`);
  h.go(200, 760, 400); assert.equal(h.last().btn, 0); assert.equal(h.c.view.grip, null); h.go(240, 760, 250); assert.equal(h.last().btn, 4);
  h.go(200, 760, 400); h.wait(700); h.go(240, 760, 250); assert.equal(h.last().btn, 0, 'later it takes a swipe');
});

test('a fast swipe back throws a held slide to the other side', () => { const h = hand(); h.down(160, 760); h.go(260, 760, 90); h.wait(300); h.clear(); h.go(150, 760, 80); h.wait(60); assert.deepEqual([h.last().steer, h.last().btn], [-127, 4]); });

test('easing back while the board goes round catches it, trims it, and a fast move throws it back', () => {
  const h = hand(); h.down(160, 760); h.go(260, 760, 90); h.up(); h.wait(80); h.down(260, 760, 2); h.wait(100); h.clear(); h.go(232, 760, 60, 2); h.wait(50); assert.equal(h.last().btn, 4); assert.ok(Math.abs(h.last().steer) < 30);
  h.go(120, 760, 80, 2); assert.equal(h.last().steer, -127); assert.equal(h.last().btn, 4); h.up(2); h.wait(30); assert.equal(h.last().btn, 0);
});

test('a slow swipe swings the stick over slowly and a quick one quickly, into the same lean and the same height', () => {
  const go = (ms) => { const h = hand(); h.down(160, 740); h.wait(100); h.clear(); h.go(250, 740, ms); h.wait(200); const a = h.sent, k = a.findIndex((i) => i.btn & 4); return { ticks: a.findIndex((i) => i.steer > 120) - a.findIndex((i) => i.steer > 5), last: h.last(), k }; };
  const slow = go(130), quick = go(40); assert.ok(slow.ticks >= quick.ticks + 3, `${slow.ticks} ${quick.ticks}`); assert.deepEqual(slow.last, quick.last);
});
