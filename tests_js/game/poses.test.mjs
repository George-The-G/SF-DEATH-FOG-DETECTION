/** The rides to watch on the skating test page (spikes/active_rider/poses.js): the thumb drawn has to be the thumb that makes the move, on any screen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { RIDES, HOW, alone } from '../../spikes/active_rider/poses.js';
import { createStrokes } from '../../site/v3/game/ui/hand.js';
import { createSlider } from '../../site/v3/game/skater/slide.js';
import { createCourse } from '../../spikes/active_rider/course.js';
import { createRider } from '../../site/v3/game/skater/rider.js';

const SCREENS = [[390, 844], [320, 568], [844, 390], [1280, 720]], MPH = 2.237;
function watch(k, [W, H]) {
  const d = RIDES[k], s = createSlider(createCourse({ bumps: [], halfW: 24, grade: 0.08 }), { slick: d.slick ?? 0.4 }), h = createStrokes(d.strokes, { W, H, top: H * 0.7 }), p = {}, o = { said: [], right: 0, left: 0, deep: 0, tall: 0, leanR: 0, leanL: 0, lifts: 0, end: 0 }; s.opt.weigh = 1; s.place(0, 0, 0, d.v / MPH);
  let down = false, most = 0; for (let t = 0; t < d.ticks; t++) {
    const i = alone(h.read((t * 1000) / 60, false, s.s.on)); if (down && !h.hand.down) o.lifts++; down = h.hand.down; if (down) assert.ok(h.hand.x >= 0 && h.hand.x <= W && h.hand.y >= 0 && h.hand.y <= H, `${k} ${W}: the thumb stays on the screen`);
    s.step(i, (e) => o.said.push(e.name)); s.show(p); const a = (p.slide * 180) / Math.PI; if (Math.abs(a) > most) { most = Math.abs(a); o.low = p.deep; } if (Math.abs(a) > 45) o[a > 0 ? 'right' : 'left']++; o.deep = Math.max(o.deep, p.deep); if (t > 60) o.tall = Math.min(o.tall, p.deep); o.leanR = Math.max(o.leanR, p.push); o.leanL = Math.min(o.leanL, p.push); if (t === 105) o.held = p.deep;
  }
  o.first = h.end; return o;
}
const SPIN = { hook: /180/, long: /180/, three: /360/, part: /270/ }, UP = { heel: 1, toe: -1, save: 1 }, LOW = { gheel: 1, gtoe: -1, stale: 1, nose: -1 }, MID = { squat: 1, melon: 1, indy: -1, tail: 1 };
test('every ride to watch comes out of the thumb shown, on every screen', () => {
  for (const k in RIDES) for (const S of SCREENS) {
    if (RIDES[k].fall) continue; /* falls, which the slide alone does not: below */ const o = watch(k, S), say = `${k} on ${S}: ${JSON.stringify(o)}`; assert.ok(o.first < (RIDES[k].ticks * 1000) / 60 && o.lifts === 1, say);
    if (SPIN[k]) assert.match(o.said.join(), SPIN[k], say); else assert.doesNotMatch(o.said.join(), /180|270|360/, say);
    if (UP[k]) assert.ok(o[UP[k] > 0 ? 'right' : 'left'] > 40 && o.held < 0 && o.deep > 0.75, say); // out of a crouch, standing in the slide
    if (LOW[k]) assert.ok(o[LOW[k] > 0 ? 'right' : 'left'] > 40 && o.held > 0.88, say);
    if (MID[k]) assert.ok(o[MID[k] > 0 ? 'right' : 'left'] > 40 && o.held > 0.45 && o.held < 0.88, say);
    if (k === 'check' || k === 'corner' || k === 'ice' || k === 'kick') assert.ok(o.right > 15 && !o.left, say);
    if (k === 'corner') assert.ok(o.leanR > 0.7, `${say}: carves after it`);
    if (k === 'tuck' || k === 'puck' || k === 'flow') assert.ok(!o.right && !o.left && o.deep > 0.95 && o.leanR > 0.2 && o.leanL < -0.2, say);
    if (k === 'flow') assert.ok(o.tall < -0.1, say);
  }
});
test('the examples of falls are those falls, and no other example is one', () => {
  for (const k in RIDES) for (const [W, H] of SCREENS) { const d = RIDES[k], r = createRider(createCourse({ bumps: [], halfW: 24, grade: 0.08 }), { slick: d.slick ?? 0.4 }), h = createStrokes(d.strokes, { W, H, top: H * 0.7 }); let most = 0, fell = ''; r.opt.skill = d.skill ?? 0.6; r.place(0, 0, 0, d.v / MPH);
    for (let t = 0; t < d.ticks; t++) { const i = alone(h.read((t * 1000) / 60, false, r.s.on)); r.step({ steer: i.steer, thr: i.thr, btn: i.btn & 14 }, (e) => { if (!e.name) fell = e.fell; }); most = Math.max(most, r.slider.spilt(), r.slider.skidded()); }
    if (d.save) assert.ok(!fell && r.s.saved === 1, `${k} ${W}: saved`); else if (d.fall) assert.equal(fell, d.fall, `${k} ${W}`); else assert.ok(!fell && most < 0.85, `${k} ${W}: ${fell} ${most}`); }
});
test('every ride says how it is done, in the order of the strokes, and a grab shows the other thumb that asks for it', () => {
  const WAY = { melon: 0, stale: 3, indy: 4, nose: 1, tail: 2 };
  for (const k in RIDES) {
    const d = RIDES[k], how = HOW[k]; assert.ok(how?.length, k); how.forEach(([ms, say], i) => assert.ok(say && ms >= (i ? how[i - 1][0] : 0) && ms < (d.ticks * 1000) / 60, `${k}: ${say}`)); assert.equal(!!d.grab, k in WAY, k); if (!d.grab) continue;
    for (const [W, H] of SCREENS) { const h = createStrokes(d.strokes, { W, H, top: H * 0.7 }), ways = []; for (let t = 0; t < d.ticks; t++) { const i = h.read((t * 1000) / 60), b = i.btn; if (b & 128) ways.push((b & 3) | (b & 8 ? 4 : 0)); } assert.ok(ways.length > 60 && ways.at(-1) === WAY[k], `${k} ${W}: ${ways.length} ${ways.at(-1)}`); }
  }
});
