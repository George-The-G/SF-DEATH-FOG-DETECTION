/* The events on generated levels (tracks/): each one works from the top of every level in the list, with no hand work for a new one. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as W from '../../site/v3/game/world/index.js';
import * as race from '../../site/v3/game/modes/race.js';
import * as film from '../../site/v3/game/modes/film.js';
import * as friend from '../../site/v3/game/modes/film_friend.js';
import * as car from '../../site/v3/game/modes/car.js';
import { endZones, parkedAt } from '../../site/v3/game/world/endzone.js';
import { roadFor, runOf } from '../../site/v3/game/world/level.js';
import { spotRoute } from '../../site/v3/game/modes/roam.js';
import { createParking } from '../../site/v3/game/world/parking.js';
import { createClimb } from '../../site/v3/game/traffic/climb.js';
import { createCrowd } from '../../site/v3/game/npc/crowd.js';
import { createNpc } from '../../site/v3/game/npc/skaters.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createBody as createPlayerBody } from '../../site/v3/game/skater/player.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { createGame } from '../../site/v3/game/core/game.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { angDiff, atan2 } from '../../site/v3/game/core/dmath.js';
import { BTN, TICK_HZ } from '../../site/v3/game/core/const.js';
import { WAIT } from '../../site/v3/game/ui/message.js';
import { createPath, createRider, onNewSkater } from '../../tools/game/playtest/bots.mjs';

const base = new URL('../../site/v3/', import.meta.url).href, read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const list = JSON.parse(readFileSync(new URL('../../site/v3/game/tracks/catalog.json', import.meta.url), 'utf8')).tracks.sort((a, b) => (b.id === 'jamison-creek') - (a.id === 'jamison-creek')), LEVELS = []; // LEVELS[0] stays the same road however many levels there are
for (const { id } of list) { const dir = `game/tracks/${id}/`; LEVELS.push({ id, d: await W.loadWorld({ base, dataDir: dir, buildings: `${dir}buildings.bin`, read }) }); }

function make({ d }, mode, { route = d.routes[0], real = false, per5 = 0, seed = 5, full = 'medium' } = {}) {
  const world = W.createWorld(d), session = makeSession({ seed, density: 2, todStartMin: 960 }), run = runOf(d, route); world.real = real; world.endZones = endZones(world, d.routes); createParking(world, d.routes, parkedAt(world.endZones)); // as app.js does
  const traffic = createClimb({ graph: d.graph, session, world, run, per5 }), npc = createNpc({ graph: d.graph, session, world, traffic, routes: d.routes, crowds: true }), crowd = createCrowd({ graph: d.graph, session, world, traffic, size: 24, crowds: true, run }); crowd.set(full);
  return createGame({ parts: { world, graph: d.graph, session, net: createLoopback(), traffic, npc, crowd, createBody, createPlayerBody, createScore }, mode, route: makeRoute(route) });
}
const skate = (g, kind = 'drifter') => { const r = g.route, bot = onNewSkater(createRider(kind, createPath(r.px.map((x, i) => ({ x, z: r.pz[i] }))), 1)); return () => bot.next(g.mode.body.s); };
/* the same, but he does what the game says beside the road ("Pause, then Reset"), 2 s after it says so: measured ground falls away there as steeply as in real life, and climbing back takes up to 24 s */
const heeds = (g, next = skate(g)) => { let off = 0; return () => { const i = next(); off = g.mode.body.s.onRoad ? 0 : off + 1; if (off < (WAIT + 2) * TICK_HZ) return i; off = 0; return { ...i, btn: BTN.RESPAWN }; }; };
const steer = (b, x, z) => Math.max(-127, Math.min(127, Math.round(angDiff(atan2(z - b.z, x - b.x), b.h) * 200)));
const chase = (g) => { const b = g.mode.body.s, q = g.mode.lens.target, want = q.speed + (Math.hypot(q.x - b.x, q.z - b.z) - 9) * 0.8; return { steer: steer(b, q.x, q.z), thr: b.speed < want ? 127 : b.speed > want + 2 ? -127 : 0, btn: 0 }; };
/* down the road, into any car close ahead */
const ram = (g, m = { s: 0 }) => () => {
  const b = g.mode.body.s, v = {}; m.s = g.route.project(b.x, b.z, Math.max(0, m.s - 40), m.s + 120, {}).s; let aim = g.route.at(m.s + 8 + b.speed * 0.6, {}), best = 45;
  for (const id of g.parts.traffic.near(b.x, b.z, 45, [])) { g.parts.traffic.view(id, 0, v); const d = Math.hypot(v.x - b.x, v.z - b.z); if (d < best && d > 3 && Math.abs(angDiff(atan2(v.z - b.z, v.x - b.x), b.h)) < 0.5) { best = d; aim = { x: v.x, z: v.z }; } }
  const turn = steer(b, aim.x, aim.z); return { steer: turn, thr: b.speed > (Math.abs(turn) > 60 ? 9 : 17) ? -20 : 127, btn: 0 };
};
const go = (g, next, secs, each = () => {}) => { for (let t = 0; t < secs * TICK_HZ && !g.mode.done; t++) { g.step(next(g)); each(); } return g.mode.result; };

for (const L of LEVELS) {
  test(`${L.id}: the film car finds a skater on the chosen run and films, also with few of them`, () => {
    for (const route of L.d.routes) {
      const g = make(L, film, { route, full: 'light' }); for (let t = 0; t < 4 * TICK_HZ; t++) g.step(chase(g)); const b = g.mode.body.s; assert.ok(Math.hypot(b.x - g.route.start.x, b.z - g.route.start.z) < 450, 'begins by the top');
      const r = go(g, chase, 400); assert.ok(r); assert.ok(parseInt(r.rows[0][1], 10) > 60, `${route.id}: in the shot ${r.rows[0][1]}`);
    }
  });
  test(`${L.id}: the bumper car has cars to hit though traffic is off, and is put back on the road`, () => {
    const g = make(L, car); let out = 0, worst = 0; const r = go(g, ram(g), 100, () => { const s = g.mode.body.s; out = s.onRoad || s.air > 0.05 ? 0 : out + 1; worst = Math.max(worst, out); });
    assert.ok(r.rows[0][1] >= 3, `${r.rows[0][1]} crashes`); assert.ok(worst < 2 * TICK_HZ, `${worst} ticks beside the road`); assert.equal(g.parts.traffic.per5, 0, 'the setting is not touched');
  });
}
test('cars and skaters keep to the chosen road, and to the longest run that covers it', () => {
  const d = { routes: [{ id: 'low', length: 2, edges: [[1, 1]] }, { id: 'full', length: 5, edges: [[0, 1], [1, 1]] }, { id: 'apart', length: 3, edges: [[7, -1]] }, { id: 'bit', length: 1, edges: [[7, -1]] }] }, of = (id) => runOf(d, { id }).id;
  assert.deepEqual(['low', 'full', 'apart', 'bit', 'a spot on the map'].map(of), ['full', 'full', 'apart', 'apart', 'full']); assert.equal(runOf(d).id, 'full');
  for (const L of LEVELS) if (L.id !== 'mage-pill-18bb56') for (const r of L.d.routes) assert.equal(runOf(L.d, r), runOf(L.d), `${L.id}: as before`);
});
test('whoever begins at a spot on the map, or beside a friend, has the cars and skaters of the road that is there', () => {
  for (const L of LEVELS) { const routes = L.d.routes.map(makeRoute); for (const r of routes) for (const part of [0, 0.5, 0.95]) { const q = r.at(r.length * part, {}), road = roadFor(L.d, routes, spotRoute(q.x + 3, q.z - 3, 1)); assert.equal(road, runOf(L.d, r), `${r.id} at ${part}`); } for (const r of routes) assert.equal(roadFor(L.d, routes, r), runOf(L.d, r)); }
});
test('on a level of several roads the map has pins for the ends of each', () => {
  for (const t of list) { const roads = t.routes.filter((r) => !r.of); if (roads.length > 1) for (const r of roads) assert.ok(r.checkpoints?.length >= 2, `${t.id}: ${r.name}`); }
});
test('the cars of the bumper car are gone when the next game begins', () => {
  const g = make(LEVELS[0], car), t = g.parts.traffic; g.step({ steer: 0, thr: 0, btn: 0 }); assert.ok(t.debug.row.length > 0); createGame({ parts: g.parts, mode: friend, route: g.route }); t.step(); assert.equal(t.debug.row.filter((i) => Math.hypot(t.view(i, 1, {}).x - g.route.start.x, t.view(i, 1, {}).z - g.route.start.z) > 300).length, 0);
});
for (const real of [false, true]) {
  test(`a race stays a race on the longest road, ${real ? 'real speeds' : 'original physics'}`, () => {
    const L = LEVELS.reduce((a, q) => (q.d.routes[0].length > a.d.routes[0].length ? q : a)), g = make(L, race, { real, per5: 40 }); let far = 0;
    const r = go(g, heeds(g), Math.max(1500, g.route.length / 6), () => { far = Math.max(far, g.mode.pack.riders[0].s - g.mode.status.progress * g.route.length); });
    assert.ok(r, `${L.id}: got down`); assert.ok(far < 330, `${L.id}: the leader was ${Math.round(far)} m ahead`); for (const q of g.mode.pack.riders) assert.ok(q.s > 0.8 * g.route.length, `${q.name} got only ${Math.round(q.s)} m`);
  });
  test(`a friend to film stays near all the way down, ${real ? 'real speeds' : 'original physics'}`, () => {
    const g = make(LEVELS[0], friend, { real, per5: 20 }); let filming = 0, n = 0; const r = go(g, skate(g), 900, () => { n++; if (g.mode.film.filming) filming++; });
    assert.ok(r); assert.equal(r.title, 'You both got down'); assert.ok(filming > 0.5 * n, `filmed ${Math.round(100 * filming / n)}% of the way`); assert.ok(r.score > 0);
  });
}
test('a game saved half way carries on the same', () => {
  for (const mode of [film, friend, car]) {
    const a = make(LEVELS[0], mode), next = mode === film ? chase : mode === car ? ram(a) : skate(a), sent = []; for (let t = 0; t < 1200; t++) a.step(next(a)); const kept = JSON.parse(JSON.stringify(a.save())), b = make(LEVELS[0], mode); b.load(kept); assert.equal(b.hash(), a.hash(), mode.meta.id);
    for (let t = 0; t < 600; t++) { const i = next(a); sent.push(i); a.step(i); b.step(i); } assert.equal(b.hash(), a.hash(), `${mode.meta.id} after`);
  }
});
test('a friend to film comes along when you cut a corner', () => {
  const g = make(LEVELS[0], friend), next = skate(g), R = g.route; go(g, next, 20); const b = g.mode.body, turn = (q) => { let most = 0; const o = R.at(q, {}); for (let d = 10; d <= 120; d += 10) { const e = R.at(q + d, {}); most = Math.max(most, Math.abs(angDiff(atan2(e.tz, e.tx), atan2(o.tz, o.tx)))); } return most; };
  let to = R.project(b.s.x, b.s.z, 0, R.length, {}).s + 300; while (turn(to) > 0.6) to += 10; // on a fairly straight piece, wherever the road begins: this rider can't ride out of a hairpin
  const a = R.at(to, {}); b.place(a.x, a.z, atan2(a.tz, a.tx), 8);
  go(g, next, 3); let filming = 0; go(g, next, 37, () => { if (g.mode.film.filming) filming++; }); assert.ok(filming > 6 * TICK_HZ, `filmed ${filming} ticks after the cut`); // 2 s if they stay behind
});
test('the film car goes back to the top when nobody comes, and the shoot ends', () => {
  const g = make(LEVELS[0], film), R = g.route; g.parts.crowd.near = (x, z, r, out) => { out.length = 0; return out; }; const a = R.at(R.length - 100, {}); for (let t = 0; t < 200; t++) g.step({ steer: 0, thr: 0, btn: 0 }); g.mode.body.place(a.x, a.z, 0, 0);
  const still = () => ({ steer: 0, thr: 0, btn: 0 }); go(g, still, 12); const b = g.mode.body.s; assert.ok(Math.hypot(b.x - R.start.x, b.z - R.start.z) < 60, 'back at the top'); assert.ok(go(g, still, 140), 'the shoot ends');
});
