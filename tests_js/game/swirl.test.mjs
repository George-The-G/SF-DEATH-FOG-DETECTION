/** One gesture for every spin of the new skater: a U is a 180, a full circle a 360, three quarters of one held there a 270, and no other way of moving the thumb in a slide spins him.
    Ridden with many hand-like strokes: never the same size, speed or place, a little shaky. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { newThumb } from '../../site/v3/game/ui/hand.js';
import { createSlider } from '../../site/v3/game/skater/slide.js';
import { createCourse } from '../../spikes/active_rider/course.js';

const road = createCourse({ bumps: [], halfW: 1e6, grade: 0.08 }), TICK = 1000 / 60, N = 120, X = 220;
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, R = (a, b) => a + (b - a) * rnd(), side = () => (rnd() < 0.5 ? 1 : -1);
/** legs: [x, y, ms] from the first point on. Returns how he went round: '180', '270', '360' or 'none'. */
function ride(legs, { lift = true } = {}) {
  const th = newThumb(), b = createSlider(road), ev = [], said = []; th.size(440, 840, 588, 1); Object.assign(b.opt, { weigh: 1, body: 1 }); b.place(0, 0, 0, R(11, 17)); // slower than that he may slide to a stop and roll away backwards, which is no 180
  let [x, y] = legs[0], t = 0, top = 0, k = 0; ev.push([0, 0, x, y]);
  for (const [X1, Y1, ms] of legs.slice(1)) { const n = Math.max(1, Math.round(ms / 8)), still = x === X1 && y === Y1 ? 0 : 1; for (let i = 1; i <= n; i++) { t += ms / n; ev.push([t, 1, x + ((X1 - x) * i) / n + still * R(-1, 1), y + ((Y1 - y) * i) / n + still * R(-1, 1)]); } x = X1; y = Y1; }
  if (lift) ev.push([t + 4, 2]);
  for (let T = 0; T < t + 2500; T += TICK) {
    while (k < ev.length && ev[k][0] <= T) { const [a, what, px, py] = ev[k++]; if (what === 0) th.down(1, px, py, a); else if (what === 1) th.move(1, px, py, a); else th.up(1, a); }
    th.feel(false, b.s.on); b.step(th.read(T), (e) => said.push(e.name)); top = Math.max(top, Math.abs(b.s.turned));
  }
  return top === 2 ? '360' : said.includes('270 check') || (b.s.hung && top === 1) ? '270' : top === 1 ? '180' : 'none';
}
const arc = (cx, cy, rx, ry, from, turn, ms) => Array.from({ length: 60 }, (_, i) => { const a = ((from - (turn * (i + 1)) / 60) * Math.PI) / 180; return [cx + rx * Math.cos(a), cy - ry * Math.sin(a), ms / 60]; });
/* a quick swipe out, held a moment or not, then round. turn: degrees past straight out, stay: ms it then rests there */
const round = (turn, stay = 0) => () => {
  const m = side(), up = rnd() < 0.6 ? 1 : -1, rx = R(65, 110) * m, ry = R(45, 85) * up, cx = R(190, 250), cy = R(650, 720), to = R(...turn), P = arc(cx, cy, rx, ry, 45, to - 45, (to - 45) * R(1.4, 3)), [x, y] = P[0], held = rnd() < 0.5 ? R(50, 400) : 0;
  return ride([[cx, cy + 20], [cx - 20 * m, cy - ry * 0.8, R(150, 350)], [x, y, R(70, 130)], ...(held ? [[x, y, held]] : []), ...P, ...(stay ? [[...P.at(-1).slice(0, 2), stay]] : [])]);
};
const share = (f, want) => { let n = 0; for (let i = 0; i < N; i++) if (f() === want) n++; return n / N; };

test('a U and a lift is a 180, a full circle a 360, lifted or not, and three quarters of one held there a 270', () => {
  const q = { U: share(round([120, 170]), '180'), circle: share(round([300, 400]), '360'), 'circle, stay': share(round([340, 400], 900), '360'), 'three quarters, stay': share(round([235, 290], 900), '270') };
  for (const k in q) assert.ok(q[k] > (k === 'three quarters, stay' ? 0.85 : 0.92), `${k}: ${JSON.stringify(q)}`);
});
test('standing up in a slide, coming home and throwing it to the other side never spin him', () => {
  const out = () => { const d = side(), x = X + d * R(70, 130), y = R(595, 650); return [d, x, y, [[X, R(690, 780)], [X, y, R(150, 400)]]]; };
  const kinds = {
    'a check, home': () => { const [, x, , a] = out(), y = R(610, 740); return [...a.slice(0, 1), [X, y, R(100, 300)], [x, y, R(70, 140)], [x, y, R(150, 900)], [X + R(-15, 15), y + R(-30, 40), R(120, 500)], [X, 740, R(200, 900)]]; },
    'crouch, stand up, home': () => { const [, x, y, a] = out(), z = R(735, 800); return [...a, [x, y + R(0, 30), R(70, 140)], [x + R(-15, 15), z, R(180, 600)], [x, z, R(0, 500)], [X + R(-15, 15), z - R(0, 70), R(150, 500)], [X, 720, 600]]; },
    'out and down in one': () => { const [, x, , a] = out(); return [...a, [x, R(700, 790), R(100, 250)], [x, 790, R(100, 400)], [x, 790, 700]]; },
    'over to the other side': () => { const [, x, y, a] = out(), w = 2 * X - x; return [...a, [x, y, R(70, 140)], [x, y + R(-30, 30), R(200, 600)], [w, y + R(-30, 30), R(110, 250)], [w, y, 500], [X, y, 300]]; },
    'stand up, over to the other side': () => { const [, x, y, a] = out(), z = R(735, 800), w = 2 * X - x; return [...a, [x, y + R(0, 30), R(70, 140)], [x + R(-15, 15), z, R(180, 600)], [w, z + R(-25, 25), R(110, 300)], [w, z - R(0, 60), R(200, 600)], [X, z, 800]]; },
  };
  for (const k in kinds) { const spun = 1 - share(() => ride(kinds[k](), { lift: false }), 'none'); assert.ok(spun <= (/^stand/.test(k) ? 0.02 : 0), `${k}: ${spun}`); }
});
test('a J and a lift, or out and snapped straight back, does not spin him', () => { // shapes George made, which did at first
  const j = (d, x, y, up) => [[X + R(-10, 10), R(730, 780)], [X + R(-5, 15), up, R(250, 450)], [X + R(-10, 5), up + R(0, 6), R(100, 300)], [X - d * R(-5, 12), y - R(25, 45), R(150, 280)], [X + d * 25, y - R(5, 15), R(40, 70)], [x, y, R(90, 170)]];
  const kinds = {
    J: () => { const d = side(); return j(d, X + d * R(75, 150), R(750, 795), R(610, 640)); },
    'out and back': () => { const d = side(), x = X + d * R(70, 110), y = R(750, 790); return [...j(d, x, y, R(610, 640)), [x, y + 1, R(0, 60) + 1], [x - d * R(45, 90), y + R(-5, 25), R(90, 260)]]; },
  };
  for (const k in kinds) { const spun = 1 - share(() => ride(kinds[k]()), 'none'); assert.ok(spun <= 0.02, `${k}: ${spun}`); }
});
test('a 270 is held for as long as the thumb stays, and lifting it lets go of it', () => {
  const c = arc(220, 690, 90, 65, 45, 215, 480), run = (stay) => { const th = newThumb(), b = createSlider(road), ang = []; th.size(440, 840, 588, 1); b.place(0, 0, 0, 14); const pts = [[0, 220, 700], [200, 220, 644]]; let t = 300; for (let i = 1; i < 12; i++) pts.push([200 + i * 8.5, 220 + i * 5.6, 644]); for (const [x, y, ms] of c) pts.push([t += ms, x, y]); const end = t + stay; let k = 0;
    for (let T = 0; T < 4200; T += TICK) { while (k < pts.length && pts[k][0] <= T) { const [a, x, y] = pts[k]; if (k) th.move(1, x, y, a); else th.down(1, x, y, a); k++; } if (k === pts.length && T > end && T - TICK <= end) th.up(1, T); th.feel(false, b.s.on); b.step(th.read(T)); ang.push([T - t, Math.abs(b.s.slide) * 57.3, b.s.on, b.s.turned]); } return ang; };
  const long = run(2000).filter(([t]) => t > 900 && t < 1900); assert.ok(long.every(([, a, on, n]) => on && a > 35 && Math.abs(n) === 1), JSON.stringify(long[0])); assert.ok(run(700).filter(([t]) => t > 2200).every(([, a]) => a < 20));
});
test('touching the screen again after a 180 only catches the board, whenever that is: no second half turn', () => {
  for (const v of [6, 9, 13]) for (let wait = 50; wait < 1200; wait += 50) {
    const th = newThumb(), b = createSlider(road), ev = [[0, 0, 195, 710], [250, 1, 195, 650]]; th.size(390, 844, 590, 1); b.place(0, 0, 0, v); let k = 0, top = 0;
    for (let i = 1; i <= 12; i++) ev.push([250 + i * 8, 1, 195 + i * 7, 650 + i]); for (let i = 1; i <= 20; i++) ev.push([346 + i * 9, 1, 279 + Math.sin(i / 6) * 10, 662 + i * 6]); ev.push([530, 2], [530 + wait, 0, 195, 700]);
    for (let T = 0; T < 4000; T += TICK) { while (k < ev.length && ev[k][0] <= T) { const [t, what, x, y] = ev[k++]; if (what === 0) th.down(1, x, y, t); else if (what === 1) th.move(1, x, y, t); else th.up(1, t); } th.feel(false, b.s.on); b.step(th.read(T)); top = Math.max(top, Math.abs(b.s.turned)); }
    assert.equal(top, 1, `${v} m/s, touched again after ${wait} ms`);
  }
});
test('a second thumb resting on the deck may take over from the first, before any slide', () => {
  const th = newThumb(); th.size(390, 844, 590, 1); th.down(1, 120, 720, 0); th.down(2, 270, 700, 100); th.move(2, 271, 701, 400); th.up(1, 500); let i; // it threw here once, and the game stood still
  for (let t = 516; t < 900; t += 16) { th.move(2, 270 + (t - 516) / 4, 700, t); th.feel(false, false); i = th.read(t); } assert.ok(Number.isFinite(i.steer) && !(i.btn & 2));
});
