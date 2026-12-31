// Riding switch out of a slide with the thumb still held out there: the other thumb pushes with the foot on its side, mongo too, and he rides on in switch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThumb } from '../../site/v3/game/ui/thumb.js';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { FOOT } from '../../site/v3/game/skater/rider.js';

const G = 0.05, ny = 1 / Math.hypot(1, G), W = 390, H = 844, TICK = 1000 / 60, PUSHES = [2300, 4300];
const plane = { minute: 0, surface: (x, z, hx, hz, o) => { const f = hx < 0 ? -1 : 1; return Object.assign(o, { y: 100 - G * x, nx: G * ny, ny, nz: 0, onRoad: true, edge: 0, s: x, lat: z * f, halfW: 500, tx: f, tz: 0, grade: -G * f, node: -1, wet: 0 }); }, collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: () => null };

/** One sweep into switch to `way`, the thumb stays out there (shaking a little) or lifts, then the other thumb swipes down on `side`, twice. */
function ride(stance, way, side, held) {
  const b = createBody(plane), th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1, follow: true }); b.s.stance = th.stance = stance; b.place(0, 0, 0, 9); th.size(W, H, H * 0.7, 1);
  const y = th.view.home.y, out = { mongo: [], pushes: 0, slid: 0, regular: 0, hand: 0, before: null, steer: 0 }; let up = false, foot = 0;
  const at = (ms) => W / 2 + (W / 2 - 8) * way * (ms < 400 ? -0.35 : -0.35 + 1.35 * Math.min(1, (ms - 400) / 120)); th.down(1, at(0), y - 70, 0);
  for (let ms = 0; ms < 6200; ms += TICK) {
    if (!up) { th.move(1, at(ms) + Math.sin(ms) * 0.7, (ms > 450 ? y + 10 : y - 70) + Math.cos(ms) * 0.7, ms); if (!held && ms > 1900) { up = true; th.up(1, ms); } }
    PUSHES.forEach((from, i) => { const u = ms - from, x = side < 0 ? 50 : W - 50; if (u >= 0 && u < TICK) th.down(2 + i, x, 300, ms); else if (u > 0 && u < 230) th.move(2 + i, x, 300 + 200 * Math.min(1, u / 180), ms); else if (u >= 230 && u < 230 + TICK) th.up(2 + i, ms); });
    th.feel(b.s.state === 1, b.s.state === 2, b.s.round || 0, b.s.slide || 0); const i = th.read(ms); b.step({ ...i, intent: th.intent(ms, b.s.speed) }, {}, () => {});
    if (ms < PUSHES[0]) { out.before = b.s.fakie; continue; }
    const f = b.rider.m.foot; if (f === FOOT.DOWN && foot !== f) { out.pushes++; out.mongo.push(b.s.mongo); } foot = f; if (b.s.state === 2) out.slid++; if (!b.s.fakie) out.regular++; if (i.btn & 128) out.hand++; if (ms > PUSHES[0] + 400) out.steer = Math.max(out.steer, Math.abs(i.steer));
  }
  return out;
}

test('in switch the other thumb pushes with either foot, whether the first one is still held out or not', () => {
  for (const stance of [1, -1]) for (const way of [1, -1]) for (const side of [-1, 1]) for (const held of [true, false]) {
    const r = ride(stance, way, side, held), said = `stance ${stance}, slid ${way}, swipe ${side}, held ${held}: ${JSON.stringify(r)}`, mongo = side * stance < 0 ? 1 : 0; // goofy, his left foot leads in switch
    assert.equal(r.before, true, said); assert.deepEqual(r.mongo, [mongo, mongo], said); assert.equal(r.slid + r.regular + r.hand, 0, said); assert.ok(r.steer < 20, said); // a thumb that only trembles does not steer
  }
});
