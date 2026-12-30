// Control during a slide (biomech.js CONTROL, slide_sense.js OVER): `turn` says how fast his shoulders go round, the board follows, and nothing holds an angle for him.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { createPose } from '../../site/v3/game/render/pose.js';
import { J } from '../../site/v3/game/render/rig.js';
import { createThumb } from '../../site/v3/game/ui/thumb.js';

const DEG = 180 / Math.PI, G = 0.07, ny = 1 / Math.hypot(1, G);
const hill = { minute: 0, surface: (x, z, a, b, o) => Object.assign(o, { y: -x * G, nx: G * ny, ny, nz: 0, wet: 0, onRoad: true, edge: 0, node: 0 }), collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: () => null };
const HOW = [['standing', -50], ['crouched', 30], ['glove down', 110]];
/** A slide from a swipe, then `turn(ms since the swipe)` in rad/s, + further round. Returns every tick the board's angle (0 straight, 180 the other way round) and his shoulders', both against the road, and how long he was past his balance until the board is straight again. */
function slide(turn, { board = 'ryan_zm1', v = 13, up = 0, dir = 1, stance = 1, skill = 0.55, ms = 1900, mid = null, see = null } = {}) {
  let b = createBody(hill, 'skater'); const th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }), out = { ang: [], sh: [], lost: 0, b }; let run = 0, round = false;
  b.setPreset(board); b.s.skill = skill; b.s.stance = th.stance = stance; b.place(0, 0, 0, v); th.size(390, 844, 590, 1); th.down(1, 195, 700, 0);
  for (let k = 1; k * 1000 / 60 < 500 + ms; k++) {
    const t = k * 1000 / 60; th.move(1, 195 + dir * 100 * Math.min(1, Math.max(0, (t - 500) / 60)), 700 - up * Math.min(1, t / 300), t);
    th.feel(false, b.s.on); const i = th.read(t), intent = { ...th.intent(t, b.s.speed), turn: t > 500 ? (turn(t - 500) === undefined ? undefined : dir * turn(t - 500)) : 0 };
    if (mid && k === mid) { const a = b.save(); b.step({ intent }, {}); b.load(a); }
    b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent }, {}); const s = b.sim.s, r = b.sim.bio.s;
    run = b.s.speed > 3 && Math.max(Math.abs(r.tipLat), Math.abs(r.tipLon)) > 1 ? run + 1 : 0; if (s.fakie && s.slide * dir > -0.14) round = true; if (!round) out.lost = Math.max(out.lost, run); // riding on backwards afterwards is another matter: the race board wobbles then
    if (see) see(b, t - 500);
    if (t > 500) { out.ang.push(((s.fakie ? Math.PI * dir : 0) + s.slide) * dir * DEG); out.sh.push(out.ang[out.ang.length - 1] + r.psiUpper * dir * DEG); }
  }
  out.at = (t) => out.ang[Math.round(t * 0.06) - 1]; return out;
}
const all = (see) => { for (const board of ['ryan_zm1', 'freeride', 'cruiser']) for (const [how, up] of HOW) for (const v of [10, 16]) for (const dir of [1, -1]) see({ board, up, v, dir }, `${board}, ${how}, ${v} m/s, to ${dir}`); };

test('he turns the board further or back, as far as his shoulders go, and it stays about there', () => all((o, name) => {
  const still = slide(() => 0, o), more = slide((t) => (t > 600 && t < 900 ? 2 : 0), o), less = slide((t) => (t > 600 && t < 1000 ? -2 : 0), o);
  assert.ok(more.at(1300) > still.at(1300) + 3 && less.at(1300) < still.at(1300) - 3, `${name}: ${less.at(1300).toFixed(0)}, ${still.at(1300).toFixed(0)}, ${more.at(1300).toFixed(0)} degrees`);
  assert.ok(Math.max(still.lost, more.lost, less.lost) <= 12, name);
}));

test('his shoulders move first, then the board: the player can read the turn on his body', () => all((o, name) => {
  const still = slide(() => 0, o), more = slide((t) => (t > 600 ? 3 : 0), o), first = (a, b, by) => a.findIndex((x, i) => i > 36 && x - b[i] > by); // the way he turns: the board first recoils about 5 degrees from his shoulders
  const body = first(more.sh, still.sh, 5), board = first(more.ang, still.ang, 5); assert.ok(body > 0 && body < board, `${name}: shoulders after ${body} ticks, board after ${board}`);
}));

test('shoulders that keep going carry the slide on into a 180; turned back before square they catch it', () => { let fell = 0; all((o, name) => {
  const on = slide((t) => (t > 400 ? 4 : 0), { ...o, ms: 2600 }), hold = slide((t) => (t < 400 ? 0 : t < 600 ? 3 : t < 850 ? -4 : 0), o);
  if (on.lost > 12) fell++; assert.ok(Math.max(...on.ang) > 160, `${name}: only ${Math.max(...on.ang).toFixed(0)} degrees`);
  assert.ok(Math.max(...hold.ang) < 105 && hold.at(1800) < 88 && hold.lost <= 12, `${name}: ran on to ${Math.max(...hold.ang).toFixed(0)}`);
}); assert.ok(fell <= 2, `${fell} of 36 lose their balance on the way round`); });

test('a pendulum: past square he stops where his shoulders stop, slides on there, and swings back to regular', () => {
  let held = 0, back = 0, fell = 0, n = 0;
  all((o, name) => {
    const v = o.v + 3, end = (t) => (t < 400 ? 0 : t < 1000 ? 5 : t < 1800 ? 0 : -5), p = slide(end, { ...o, v, ms: 3400 }); n++;
    if (Math.min(p.at(1500), p.at(1750)) > 98 && Math.abs(p.at(1750) - p.at(1400)) < 25) held++; if (p.at(3300) < 45) back++; if (p.lost > 12) fell++;
    const q = slide((t) => (t < 400 ? 0 : t < 900 ? 5 : -5), { ...o, v, ms: 2900 }); if (q.lost > 12) fell++; assert.ok(q.at(2800) < 60, `${name}: turned back at once he ends at ${q.at(2800).toFixed(0)} degrees`);
  });
  assert.ok(held >= 0.8 * n && back >= 0.9 * n && fell <= 3, `${held} of ${n} stay past square, ${back} come back, ${fell} lose their balance`);
});

test('glove down he rides on backwards in the turn with his hand on the road, and shoulders turned back break the board loose again', () => {
  let n = 0, back = 0; for (const board of ['ryan_zm1', 'freeride', 'cruiser']) for (const dir of [1, -1]) for (const stance of [1, -1]) {
    const pose = createPose(), mem = { j: new Float32Array(51) }; let down = 0, ticks = 0, bend = 0, drawn = 0; const p = slide((t) => (t < 400 ? 0 : t < 1600 ? 5 : t < 2100 ? 0 : -5), { board, up: 110, v: 16, dir, stance, ms: 4200, see: (b, t) => { pose(mem, b.s, 1 / 60, b.s.slide); if (t > 1500 && t < 2100) { ticks++; drawn += Math.min(mem.j[J.HANDN * 3 + 1], mem.j[J.HANDT * 3 + 1]) < 0.12; down += b.sim.bio.s.gloveLoad > 5; bend += b.sim.s.latA * dir; } } });
    n++; if (p.at(4100) < 45) back++; assert.ok(drawn > 0.7 * ticks, `${board}, to ${dir}: his hand is drawn on the road for ${drawn} of ${ticks} ticks`); assert.ok(p.at(1900) > 125 && down > 0.7 * ticks && bend / ticks < -2, `${board}, to ${dir}: at ${p.at(1900).toFixed(0)} degrees, hand down ${down} of ${ticks} ticks, ${(bend / ticks).toFixed(1)} m/s2 the other way`);
  }
  assert.ok(back >= 0.9 * n, `${back} of ${n} come back to regular`);
});

test('a ride saved in the middle goes on exactly the same', () => {
  const turn = (t) => (t < 400 ? 0 : t < 1000 ? 5 : -4), a = slide(turn, { up: 110 });
  for (const mid of [60, 72, 90, 100]) assert.deepEqual(slide(turn, { up: 110, mid }).ang, a.ang);
});

test('swinging with a glove down, the same hand stays on the road, also while the other end of the board leads', () => {
  for (const stance of [1, -1]) for (const dir of [1, -1]) {
    const pose = createPose(), mem = { j: new Float32Array(51) }, down = [0, 0]; let past = 0;
    slide((t) => (t < 400 ? 0 : t < 900 ? 5 : -4), { up: 110, stance, dir, see: (b, t) => {
      pose(mem, b.s, 1 / 60, b.s.slide); if (t < 500) return; if (b.s.fakie) past++;
      if (b.s.bio.gloveLoad > 60) [J.HANDN, J.HANDT].forEach((h, i) => { if (mem.j[h * 3 + 1] < 0.12) down[i]++; });
    } });
    assert.ok(past > 5 && Math.max(...down) > 20 && Math.min(...down) <= 2, `${stance > 0 ? 'goofy' : 'regular'}, to ${dir}: hands on the road for ${down} ticks, ${past} past square`);
  }
});

test('lifting the thumb in the middle of a 180 leaves him whole', () => {
  for (const up of [30, 110]) for (let end = 500; end < 1500; end += 50) {
    const r = slide((t) => (t < 300 ? 0 : t < end ? 5 : undefined), { up, dir: 1 });
    assert.ok(r.ang.every(Number.isFinite), `lifted after ${end} ms`);
  }
});
