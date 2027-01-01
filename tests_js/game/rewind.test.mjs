/* Going back in time (core/rewind.js): the moment one goes back to is exact, alone and with others, and a saved ride shows the best take or every try. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPast, picks, PAST, GRID } from '../../site/v3/game/core/rewind.js';
import { createRideReel, openRide, closeRide } from '../../site/v3/game/core/reel.js';
import { createFilm } from '../../site/v3/game/core/clip.js';
import { physicsId } from '../../site/v3/game/core/ride.js';
import { cleanInput } from '../../site/v3/game/core/inputlog.js';
import { createBody as realBody } from '../../site/v3/game/skater/player2.js';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
import { createGarage } from '../../site/v3/game/open/garage.js';
import { gameFor } from '../../tools/game/playtest/ride.mjs';

const W = await import('../../site/v3/game/world/index.js'), session = { v: 1, seed: 77, epochMs: 1760000000000, weatherId: 'none', todStartMin: 1290, todRate: 1, density: 1, worldId: '' };
session.worldId = (await W.loadWorld({ base: new URL('../../site/v3/', import.meta.url).href, read: async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } })).worldId;
const thumb = (t) => cleanInput({ steer: 0, thr: t < 700 && t % 60 < 18 ? 76 : 0, btn: t < 700 && t % 60 < 18 ? 16 : 0, ...(t > 700 ? { intent: { leanTarget: 0.5 * Math.sin(t / 50), heightTarget: 0.4 } } : {}) });
const fresh = async (about) => (await gameFor({ session, ...about }, undefined, physicsId(realBody))).game;
const RUN = { modeId: 'run', route: { id: 'potrero' }, city: false };

test('alone: any moment comes back exactly, cars and all, also right after the board was changed, and again after going back', async () => {
  for (const about of [RUN, { modeId: 'roam', route: { x: 0, z: 0, h: 0 }, city: true }]) {
    const g = await fresh(about), past = createPast(), hash = new Map(); let t = 0;
    const ride = (n) => { for (; n > 0; n--, t++) { const i = thumb(t); if (t === 1111) { g.mode.body.s.slick = 0.7; past.changed(); } g.step(i); g.takeEvents(); past.tick(g, i, true); hash.set(past.last, g.hash()); } };
    ride(2000); assert.ok(past.last - past.first >= PAST.seconds * 60 - 1 && past.last - past.first < PAST.seconds * 60 + 130);
    for (const row of [past.last - 7, past.last - 200, 1111, 1110, past.first + 3]) { const was = past.last; assert.equal(past.snap(row), row); assert.equal(past.back(g, row), was - row); assert.equal(g.hash(), hash.get(row), `${about.modeId} at ${row}`); assert.equal(past.last, row); }
    ride(500); const row = past.last - 480; past.back(g, row); assert.equal(g.hash(), hash.get(row)); assert.equal(past.back(g, past.first - 1), 0);
  }
});

test('with others: only the player goes back, on the grid, and in an event the clock runs on', async () => {
  const g = await fresh(RUN), past = createPast(); g.parts.net.online = true; let t = 0; const seen = new Map(), ride = (n) => { for (; n > 0; n--, t++) { const i = thumb(t); g.step(i); g.takeEvents(); past.tick(g, i, true); const s = g.mode.body.s; seen.set(past.last, { x: s.x, z: s.z, speed: s.speed, body: g.mode.body.hash(), timeMs: g.mode.status.timeMs }); } };
  ride(1500); const city = g.parts.traffic.hash(), tick = g.tick, row = past.snap(past.last - 301), undone = past.last - row, told = g.mode.save().block.own.slice(4); assert.ok(Math.abs(past.last - 301 - row) <= GRID / 2);
  assert.equal(past.back(g, row, { now: g.tick + 90 }), undone); const s = g.mode.body.s, q = seen.get(row); assert.deepEqual([s.x, s.z, s.speed, g.mode.body.hash()], [q.x, q.z, q.speed, q.body]);
  assert.equal(g.tick, tick); assert.equal(g.parts.traffic.hash(), city); assert.ok(Math.abs(g.mode.status.timeMs - q.timeMs - (undone + 90) * 1000 / 60) <= 1); assert.deepEqual(g.mode.save().block.own.slice(4), told, 'what the cars were told last still counts'); ride(100); assert.equal(past.last, row + 100);
});

test('a spot: back to the very same moment, as often as you like, also long after it is too far back to be chosen or the past was cleared', async () => {
  for (const about of [RUN, { modeId: 'roam', route: { x: 0, z: 0, h: 0 }, city: true }]) {
    const g = await fresh(about), past = createPast(5); let t = 0; const ride = (n) => { for (; n > 0; n--, t++) { const i = thumb(t); g.step(i); g.takeEvents(); past.tick(g, i, true); } };
    ride(700); const row = past.last - 130; past.back(g, row, { keep: true }); const hash = g.hash(), at = { ...past.body(row, {}) }, m = past.mark(g, row), first = past.first; past.cut(row); assert.equal(g.hash(), hash, 'marking changes nothing');
    for (const n of [40, 900, 3]) { ride(n); if (n === 900) { assert.ok(past.first > row); past.tick(g, thumb(0), false); } assert.ok(past.recall(g, m)); past.back(g, m.row); assert.equal(g.hash(), hash, about.modeId); assert.deepEqual([past.first, past.last], [first, row]); assert.equal(past.body(row, {}).x, at.x); }
    ride(60); const h = g.hash(), last = past.last; ride(50); past.back(g, last); assert.equal(g.hash(), h, 'and from there one goes back as ever'); past.back(g, row - 90); assert.equal(past.last, row - 90);
    past.recall(g, m); past.back(g, m.row); assert.equal(g.hash(), hash); assert.equal(past.recall(await fresh(about), m), false);
  }
});

test('a spot with others: only the player goes back, and in an event the clock has run on', async () => {
  const g = await fresh(RUN), past = createPast(5); g.parts.net.online = true; let t = 0; const ride = (n) => { for (; n > 0; n--, t++) { const i = thumb(t); g.step(i); g.takeEvents(); past.tick(g, i, true); } };
  ride(700); const row = past.snap(past.last - 100), ago = past.last - row, q = past.body(row, {}), m = past.mark(g, row), from = g.tick - ago; past.back(g, row); const ms = g.mode.status.timeMs;
  for (const n of [500, 80]) { ride(n); const city = g.parts.traffic.hash(), tick = g.tick; past.recall(g, m); past.back(g, m.row, { now: tick }); assert.equal(g.tick, tick); assert.equal(g.parts.traffic.hash(), city); assert.ok(Math.abs(g.mode.body.s.x - q.x) < 1e-3); assert.ok(Math.abs(g.mode.status.timeMs - ms - (tick - from) * 1000 / 60) <= 1); }
});

test('in an event no way of going back wins time: after a return to a spot, and past the place one went back to before', async () => {
  const g = await fresh(RUN), past = createPast(20); g.parts.net.online = true; let t = 0; const ride = (n) => { for (; n > 0; n--, t++) { const i = thumb(t); g.step(i); g.takeEvents(); past.tick(g, i, true); } };
  ride(900); const ahead = g.tick * 1000 / 60 - g.mode.status.timeMs, right = (what) => assert.ok(Math.abs(g.tick * 1000 / 60 - g.mode.status.timeMs - ahead) <= 2, what), back = (n) => past.back(g, past.snap(past.last - n), { now: g.tick });
  const m = past.mark(g, past.snap(past.last - 60)); ride(600); past.recall(g, m); past.back(g, m.row, { now: g.tick }); right('at the spot'); ride(120); back(300); right('before the spot'); ride(60); back(180); right('further back again'); ride(30); back(30); right('and near');
});

test('the wheels are as worn as they were, alone, with others and at a spot, and the garage hears of it', async () => {
  for (const online of [false, true]) {
    const g = await fresh(RUN), past = createPast(), build = freshBuild('single'), b = g.mode.body, worn = [], sum = () => b.wear.worn.reduce((n, q) => n + Object.values(q).reduce((k, v) => k + v, 0), 0); g.parts.net.online = online; b.setPreset(null, { build, lb: 200 });
    for (let t = 0; t < 900; t++) { const k = t % 200, i = cleanInput({ steer: k > 60 ? 127 : 0, thr: k > 60 ? -80 : 0, btn: 0 }); if (!k) { b.place(b.s.x, b.s.z, b.s.h, 15); past.changed(); } g.step(i); g.takeEvents(); past.tick(g, i, true); worn.push(sum()); }
    const row = past.snap(past.last - 500), now = sum(), garage = createGarage({ on: 'b1', boards: [{ id: 'b1', ...build }] }), kept = () => garage.riding.worn.reduce((n, q) => n + Object.values(q).reduce((k, v) => k + v, 0), 0), tell = () => garage.wear({ ...b.wear, set: garage.riding.sets }); tell(); assert.ok(Math.abs(kept() - now) < 0.01); past.back(g, row, { keep: true }); const m = past.mark(g, row); past.cut(row);
    assert.ok(now > worn[row] * 1.2 && worn[row] > 0, `${now} ${worn[row]}`); assert.equal(sum(), worn[row]); tell(); assert.ok(Math.abs(kept() - worn[row]) < 0.01);
    for (let t = 0; t < 300; t++) { const i = cleanInput({ steer: 127, thr: -80, btn: 0 }); g.step(i); g.takeEvents(); past.tick(g, i, true); } past.recall(g, m); past.back(g, m.row); assert.equal(sum(), worn[row]);
  }
});

test('in a car or a menu nothing is kept, and what is drawn is what was there', async () => {
  const g = await fresh(RUN), past = createPast(), at = []; for (let t = 0; t < 900; t++) { const i = thumb(t); g.step(i); g.takeEvents(); past.tick(g, i, true); at.push(g.mode.body.s.x); }
  const o = past.body(700.5, {}); assert.ok(Math.abs(o.x - (at[700] + at[701]) / 2) < 1e-3); assert.equal(o.figure.length, g.mode.body.s.figure.length); assert.equal(o.kind, 'skater');
  past.tick(g, thumb(900), false); assert.equal(past.ready, false); assert.equal(past.back(g, 800), 0);
});

test('the moments drawn stay put, are thick near the choice and never stand in each other', async () => {
  const past = { first: 0, last: 1200, way: (r) => r * 12 / 60 }, a = picks(past, 900), b = picks(past, 903); assert.ok(a.length > 15 && a.length <= 40);
  assert.ok(b.filter((r) => a.includes(r)).length > b.length * 0.8, 'small moves change little'); assert.ok(a.every((r) => r % GRID === 0));
  const near = a.filter((r) => Math.abs(r - 900) <= 48).length, far = a.filter((r) => Math.abs(r - 900) > 600).length; assert.ok(near >= 8 && far <= 10, `${near}, ${far}`);
  assert.deepEqual(picks({ ...past, way: () => 5 }, 900), [], 'standing still there is nothing to draw beside him');
  const sorted = [...a].sort((x, y) => x - y); for (let k = 1; k < sorted.length; k++) assert.ok(past.way(sorted[k]) - past.way(sorted[k - 1]) > 0.55);
});

/* a skater rolling along x, one tick 0.1 m */
function pretend() {
  const s = { id: 1, x: 0, y: 0, z: 0, h: 0, yaw: 0, vx: 6, vz: 0, speed: 6, air: 0, slide: 0, state: 0, stance: 1, figure: new Float32Array(4) }, none = { near: (x, z, r, out) => { out.length = 0; return out; }, view() {} };
  return { s, g: { tick: 0, mode: { body: { s, kind: 'skater' } }, parts: { npc: none, crowd: null, traffic: none, net: { peers: (t, out) => { out.length = 0; return out; } } } } };
}
test('a saved ride has the best take, and every try with the way back between them', () => {
  const { s, g } = pretend(), reel = createRideReel(), go = (n, z = 0) => { for (; n > 0; n--) { g.tick++; s.x += 0.1; s.z = z; reel.tick(g, true); } }, back = (n) => { g.tick -= n; s.x -= 0.1 * n; s.z = 0; reel.undo(n); };
  go(700); back(300); go(200, 0.5); back(150); go(1000, 1); const clip = structuredClone(reel.take()); assert.equal(clip.n, 400 + 50 + 1000); assert.equal(clip.raw, 1900);
  const best = openRide(clip), w = clip.keys.me.length; assert.equal(best.n, 1450); for (let r = 1; r < best.n; r++) assert.ok(Math.abs(best.me[r * w + 1] - best.me[(r - 1) * w + 1] - 0.1) < 0.01, `row ${r}`);
  assert.equal(best.cut.reduce((a, b) => a + b, 0), 0, 'no seam where he rode on'); assert.ok(Math.abs(createFilm(best).at(399.5).me.x - 40.05) < 0.01);
  const every = openRide(clip, true); assert.ok(every.n > 1900 && every.n < 2100); assert.equal(every.tries[0], 1); assert.equal(every.tries[every.n - 1], 3); assert.ok(every.fast.reduce((a, b) => a + b, 0) > 50); createFilm(every).at(720.5);
  let last = every.me[1]; for (let r = 1; r < every.n; r++) { const x = every.me[r * w + 1]; assert.ok(Math.abs(x - last) < 2.2, `jump at ${r}`); last = x; }
  every.a = 10; every.b = 500; const kept = closeRide(every); assert.equal(kept.n, 1450); assert.deepEqual([kept.a, kept.b], [0, 1449]); assert.deepEqual([openRide(kept, true).a, openRide(kept, true).b], [10, 500]); assert.equal(openRide(kept).b, 1449); assert.equal(kept.me, undefined);
});
test('a saved ride with a spot: the best take is the one up to it, whatever was tried since', () => {
  const { s, g } = pretend(), reel = createRideReel(), go = (n, z = 0) => { for (; n > 0; n--) { g.tick++; s.x += 0.1; s.z = z; reel.tick(g, true); } }, to = (x) => { s.x = x; s.z = 0; }; const smooth = (c, n) => { const o = openRide(c), w = c.keys.me.length; assert.equal(o.n, n); for (let r = 1; r < n; r++) assert.ok(Math.abs(o.me[r * w + 1] - o.me[(r - 1) * w + 1] - 0.1) < 0.01, `row ${r}`); };
  go(700); const spot = reel.mark(100); to(60); reel.undo(100); go(800, 1); to(60); reel.back(spot); go(50, 2); to(30); reel.undo(350); go(20, 3); to(60); reel.back(spot); go(300, 4); const clip = structuredClone(reel.take()); smooth(clip, 900); assert.equal(clip.back.length, 4); assert.ok(openRide(clip, true).n > 1870);
  reel.undo(300); to(60); const again = reel.mark(); go(10); to(60); reel.back(again); go(5); smooth(reel.take(), 605); // marked right after going back
  s.x = 500; go(400); to(60); reel.back(spot); go(10); const c = reel.take(); assert.equal(c.n, 610); openRide(c); openRide(c, true); // from another ride
  const short = createRideReel({ keep: 1200 }); s.x = 0; g.tick += 9; for (let k = 0; k < 400; k++) { g.tick++; s.x += 0.1; short.tick(g, true); } const old = short.mark(); for (let k = 0; k < 3000; k++) { g.tick++; s.x += 0.01; short.tick(g, true); } short.back(old); for (let k = 0; k < 400; k++) { g.tick++; s.x += 0.1; short.tick(g, true); } assert.equal(openRide(short.take()).n, 400, 'too long ago');
});
test('a ride without going back is stored as before', () => { const { s, g } = pretend(), reel = createRideReel(); for (let k = 0; k < 900; k++) { g.tick++; s.x += 0.1; reel.tick(g, true); } const c = reel.take(); assert.equal(c.back, undefined); assert.equal(openRide(c).n, 900); assert.equal(closeRide(openRide(c)).cuts, undefined); });

test('how far back is a setting', async () => {
  const g = await fresh(RUN), past = createPast(5), long = createPast(1000); for (let t = 0; t < 900; t++) { const i = thumb(t); g.step(i); g.takeEvents(); past.tick(g, i, true); long.tick(g, i, true); }
  const kept = past.last - past.first; assert.ok(kept >= 5 * 60 - 1 && kept <= 5 * 60 + 240, `${kept} ticks`); assert.equal(long.last - long.first, 899);
});
