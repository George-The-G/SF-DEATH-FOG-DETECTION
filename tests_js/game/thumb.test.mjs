import test from 'node:test';
import assert from 'node:assert/strict';
import { createThumb, flickFlip, THUMB } from '../../site/v3/game/ui/thumb.js';
import { TUNE } from '../../site/v3/game/sim/rider.js';

const W = 390, H = 844, TOP = 675, TICK = 1000 / 60;
/* a thumb with a clock: go() moves it in straight lines at 120 touches a second and collects what each tick sends */
function hand(opts) {
  const c = createThumb(opts); c.size(W, H, TOP); let t = 1000, x = 0, y = 0, due = 0; const sent = [];
  const run = (ms, f) => { const n = Math.max(1, Math.round(ms / (TICK / 2))); for (let i = 1; i <= n; i++) { t += TICK / 2; f(i / n); due += 0.5; while (due >= 1) { due--; sent.push(c.read(t)); } } };
  return { c, sent, down(a, b, id = 1) { x = a; y = b; c.down(id, x, y, t); }, go(a, b, ms, id = 1) { const x0 = x, y0 = y; run(ms, (k) => { x = x0 + (a - x0) * k; y = y0 + (b - y0) * k; c.move(id, x, y, t); }); },
    wait(ms) { run(ms, () => {}); }, up(id = 1) { c.up(id, t); }, last: () => sent[sent.length - 1], clear() { sent.length = 0; } };
}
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
  const h = hand(); h.down(195, 780); h.go(195, 720, 500); assert.ok(h.last().thr > 90 && h.last().thr / 127 < TUNE.kickThr);
  h.go(195, 840, 600); assert.equal(h.last().thr, -127); assert.equal(any(h, 1), 0);
});

test('a swipe down above the deck is one push, again only after coming back up; taps and slow or sideways moves are none', () => {
  const h = hand(); h.down(195, 480); h.go(195, 620, 120); h.wait(50); assert.equal(any(h, 16), 1); assert.equal(any(h, 1 | 2 | 4), 0);
  h.go(195, 500, 260); h.clear(); h.go(195, 630, 120); h.up(); h.wait(50); assert.equal(any(h, 16), 1); assert.equal(any(h, 2 | 4), 0);
  for (const [x, y, ms] of [[195, 620, 900], [330, 540, 120], [195, 500, 60]]) { const n = hand(); n.down(195, 480); n.go(x, y, ms); n.up(); n.wait(60); assert.equal(any(n, 16), 0, `${x} ${y} ${ms}`); }
  for (const x of [20, 195, 370]) { const n = hand(); n.down(x, 770); n.wait(70); n.up(); n.wait(60); n.down(x, 740, 2); n.go(x, 800, 80, 2); assert.equal(any(n, 16), 0, 'the deck is only for steering'); }
});

test('a push swipe that ends on the deck and rests there steers', () => {
  const h = hand(); h.down(195, 520); h.go(195, 745, 160); h.wait(40); h.go(196, 746, 120); h.clear(); h.go(196 + THUMB.reach, 746, 400); assert.equal(h.last().steer, 127); assert.equal(any(h, 16 | 1), 0);
});

test('a tuck stays while the thumb eases off or steers, and ends below the middle or on lifting', () => {
  const h = hand(); h.down(195, 760); h.go(195, 730, 200); assert.ok(h.c.view.tucked); h.go(195, 758, 200); h.go(240, 758, 300); assert.ok(h.last().thr > 90 && h.last().steer > 20); assert.ok(h.c.view.tucked);
  h.go(240, 785, 200); h.wait(30); assert.ok(h.last().thr < 0); assert.ok(!h.c.view.tucked);
  h.go(240, 735, 300); h.up(); h.wait(30); assert.equal(h.last().thr, 0);
});

test('a thumb that stays down through a pop steers again on landing', () => {
  const h = hand(); h.down(195, 760); h.go(195, 600, 110); h.c.feel(true); h.wait(200); h.go(195, 755, 300); h.c.feel(false); h.wait(50); h.clear();
  h.go(195 + THUMB.reach, 755, 400); assert.ok(h.last().steer > 110); assert.equal(any(h, 1 | 2 | 4 | 16), 0);
  const up = hand(); up.down(195, 760); up.go(195, 560, 110); up.c.feel(true); up.wait(300); up.c.feel(false); up.wait(50); up.clear(); up.go(195, 660, 110); up.wait(40); assert.equal(any(up, 16), 1, 'or pushes from above the deck');
});

test('a fast swipe to a side slides until the thumb comes back; a slow one only carves', () => {
  const h = hand(); h.down(160, 760); h.go(260, 760, 90); h.wait(300); assert.equal(h.last().btn, 4); assert.ok(h.last().steer > 100);
  h.go(215, 760, 250); assert.equal(h.last().btn, 4); assert.ok(h.last().steer < 40, 'nearer the middle eases it');
  h.go(180, 760, 250); assert.equal(h.last().btn, 0);
  const s = hand(); s.down(160, 760); s.go(260, 760, 500); assert.equal(any(s, 4), 0);
});

test('lifting off lets go of the slide in the same tick', () => { const h = hand(); h.down(160, 760); h.go(260, 760, 90); h.wait(60); assert.equal(h.last().btn, 4); h.up(); h.clear(); h.wait(20); assert.equal(h.last().btn, 0); });

test('swipe up pops once, and a harder one or a crouch before it sends more', () => {
  const pop = (ms) => { const h = hand(); h.down(195, 780); h.wait(100); h.go(195, 560, ms); h.up(); h.c.feel(true); h.wait(60); assert.equal(any(h, 1), 1); assert.equal(any(h, 2), 0, 'straight up is no flip'); return h.sent[h.sent.findIndex((i) => i.btn & 1) + 1].thr; };
  assert.ok(pop(100) > pop(300));
});

test('flick and let go picks the flip by its direction', () => {
  for (const [dx, dy, name] of [[60, -60, 'kickflip'], [-60, -60, 'heelflip'], [80, -8, 'shove-it'], [-80, -8, '360 flip'], [5, 80, 'impossible']]) assert.equal(flickFlip(dx, dy).name, name);
  assert.equal(flickFlip(60, -60, -1).name, 'heelflip', 'a regular rider mirrors it'); assert.equal(flickFlip(8, -80), null);
  const h = hand(); h.down(195, 760); h.go(270, 640, 110); h.c.feel(true); h.up(); h.wait(60); assert.equal(any(h, 1), 1); assert.equal(any(h, 2), 1);
});

test('swipe up, hold and move turns the body; a flick then a hold does both', () => {
  const h = hand(); h.down(195, 760); h.go(195, 600, 110); h.c.feel(true); h.go(250, 600, 150); h.wait(150); assert.ok(h.last().steer > 90); h.up(); h.wait(50); assert.equal(any(h, 2), 0, 'held too long for a flick');
  const f = hand(); f.down(195, 760); f.go(120, 640, 100); f.c.feel(true); f.up(); f.wait(60); assert.equal(any(f, 2), 1); f.down(200, 600, 2); f.wait(200); assert.ok(f.last().steer < -90, 'turns the way of the flick'); f.c.feel(false); f.wait(40); assert.equal(f.last().steer, 0);
});

test('a turn held into the swipe carries into the air', () => { const h = hand(); h.down(120, 760); h.go(200, 760, 400); h.go(206, 610, 100); h.c.feel(true); h.up(); h.wait(120); assert.ok(h.last().steer > 90); });

test('cancel forgets everything', () => { const h = hand(); h.down(160, 760); h.go(260, 760, 90); h.c.cancel(); h.wait(50); assert.deepEqual(h.last(), { steer: 0, thr: 0, btn: 0 }); });

test('lifting out of a slide and touching again keeps pulling the same way, until the thumb moves', () => {
  const h = hand(); h.down(160, 760); h.go(260, 760, 90); h.up(); h.wait(100); h.down(260, 760, 2); h.wait(200); assert.equal(h.last().steer, 127); assert.equal(h.last().btn, 0);
  h.go(220, 760, 200, 2); assert.ok(h.last().steer < 0);
  const late = hand(); late.down(160, 760); late.go(260, 760, 90); late.up(); late.wait(600); late.down(260, 760, 2); late.wait(100); assert.equal(late.last().steer, 0);
});

test('the right one of two sticks: down crouches, sideways slides, a flick up pops anywhere, and it never steers or pushes', () => {
  const right = () => hand({ right: true });
  const c = right(); c.down(330, 700); c.go(330, 760, 200); assert.ok(c.last().thr > 90 && c.last().thr / 127 < TUNE.kickThr); assert.equal(c.last().steer, 0);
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
