/** The thumb shown with an example (site/v3/game/ui/hand.js): it has to be the thumb that makes the move, on any screen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRICKS } from '../../site/v3/game/sim/tricks.js';
import { createStrokes } from '../../site/v3/game/ui/hand.js';
import { createRider, MOVE } from '../../site/v3/game/skater/rider.js';
import { createCourse } from '../../spikes/active_rider/course.js';
import { WATCH, HOW } from '../../spikes/active_rider/watch.js';

test('every example says how it is done, step by step in the order of the strokes', () => { for (const k in WATCH) { const how = HOW[k]; assert.ok(how?.length, k); how.forEach(([ms, say], i) => assert.ok(say && ms >= (i ? how[i - 1][0] : 0) && ms < (WATCH[k].ticks * 1000) / 60, `${k}: ${say}`)); } });

const NAME = { 'Shove-it': 'Pop shove-it', 'Run it out': 'Ollie', 'Knee slide': 'Ollie' }; // without the staged fall these two land
const SCREENS = [[390, 844], [320, 568], [844, 390], [1280, 720]];
test('every move to watch comes out of the strokes shown, both stances, on every screen', () => {
  for (const k in WATCH) for (const stance of [1, -1]) for (const [W, H] of SCREENS) {
    const d = WATCH[k], say = `${k}, stance ${stance}, ${W} by ${H}`; if (!d.strokes) { assert.ok(d.note, `${k} says why it shows no thumb`); continue; }
    const grabbed = new Set(), top = H * 0.7, r = createRider(createCourse({ bumps: [], halfW: 14, grade: 0.02 })), h = createStrokes(d.strokes, { W, H, top, stance }), said = []; r.opt.stance = stance; r.place(0, 0, 0, d.v); let kicks = 0, was = 0, slid = 0, mongo = 0, lifts = 0, down = false;
    for (let t = 0; t < d.ticks; t++) {
      const i = h.read((t * 1000) / 60, r.m.move === MOVE.AIR || r.m.move === MOVE.POP), p = i.btn & 16; if (p && !was) kicks++; was = p; if (down && !h.hand.down) lifts++; down = h.hand.down;
      if (down) assert.ok(h.hand.x >= 0 && h.hand.x <= W && h.hand.y >= 0 && h.hand.y <= H, `${say}: the thumb stays on the screen`); r.step(i, (o) => said.push(o.name)); if (r.s.on) slid++; mongo = Math.max(mongo, r.m.mongo); if (r.m.grab) grabbed.add(TRICKS[r.m.grab].name);
    }
    const mine = d.strokes.filter((q) => q.at !== 'other').length; assert.equal(lifts, mine, say); assert.equal(h.hand.n, mine, say); assert.ok(h.end < (d.ticks * 1000) / 60, `${say}: over before the example is`);
    if (/ush/.test(k)) { assert.equal(kicks, 3, say); assert.equal(mongo, k === 'Push' ? 0 : 1, say); assert.ok(r.s.speed > 3, `${say}: ${r.s.speed}`); } else if (h.hand.other) { assert.ok([...grabbed].at(-1) === k.replace(' g', 'g'), `${say}: ${[...grabbed]}`); assert.equal(h.hand.other.n, 1, say); } else if (k === 'Sit down') assert.ok(slid > 45, `${say}: ${slid}`); else assert.equal(said[0], NAME[k] || k, say);
  }
});
