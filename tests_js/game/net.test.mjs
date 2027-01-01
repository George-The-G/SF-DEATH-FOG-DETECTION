/* Multiplayer without sockets: a real room, real clients and real games on the small test map, joined by a pretend network with delay and jitter. */
import { inLine } from '../../server/relay/line.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRoom, LIMIT } from '../../server/relay/room.mjs';
import { checkRun } from '../../server/relay/check.mjs';
import { labOn, IDLE, breathe } from './online_lab.mjs';
import { loadCity } from '../../server/relay/world.mjs';
import { buildCity, levelIds, makeParts } from '../../server/relay/city.mjs';
import { mapFiles } from '../../server/cloud/files.mjs';
import { F as cloudF } from '../../server/cloud/parts.mjs';
import { loadParts, PARTS, MODES } from '../../site/v3/game/wire.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { createCityClock } from '../../site/v3/game/net/sync.js';
import { readFile } from 'node:fs/promises';
import { join, relayUrl } from '../../site/v3/game/net/online.js';
import { createSwitch } from '../../site/v3/game/net/switch.js';
import { createClient, PEER_ID } from '../../site/v3/game/net/client.js';
import * as P from '../../site/v3/game/net/protocol.js';
import { createPast } from '../../site/v3/game/core/rewind.js';
import { NIGHT } from '../../site/v3/game/net/night.js';
import { cityHash } from '../../site/v3/game/net/sync.js';
import { seatOf } from '../../site/v3/game/modes/together.js';
import { rng } from '../../site/v3/game/core/rng.js';
import { createMe } from '../../site/v3/game/open/me.js';
import { cleanLook, wornOf, FRESH, TOGETHER } from '../../site/v3/game/open/gear.js';
import { blend, dress } from '../../site/v3/game/skater/player.js';
import { createPath, createRider, onNewSkater } from '../../tools/game/playtest/bots.mjs';
import { NET, STATE, TICK_HZ, EV } from '../../site/v3/game/core/const.js';

const city = await loadCity({ town: true }), town = await loadCity({ town: true }), run = city.F.modes.find((m) => m.meta.id === 'run'), free = city.F.modes.find((m) => m.meta.id === 'freeskate'), route = [...city.routes.values()][0];

const lab = labOn({ city, load: (o) => loadCity({ town: true, ...o }), mode: free, route });
/// Every device's city against the relay's, at the same tick.
async function same(L, ds) {
  const want = Math.floor((Math.max(...ds.map((d) => d.online.tick), L.room.now) + 30) / 6) * 6 + 1, got = new Map();
  for (const d of ds) { const f = d.game.step; d.game.step = (i) => { f(i); if (d.game.tick === want) got.set(d.name, cityHash(d.online.parts).join()); }; }
  await L.run(2.5); const relay = L.room.peek(want); assert.ok(relay);
  assert.equal(got.size, ds.length, 'every device got there'); for (const [name, h] of got) assert.equal(h, relay, `${name} differs from the relay`);
}
const rider = () => { const pr = {}, i = { steer: 0, thr: 0, btn: 0 }; let s = 0; return (g) => { const b = g.mode.body.s; route.project(b.x, b.z, Math.max(0, s - 20), s + 60, pr); s = Math.max(s, pr.s); const a = route.at(s + 6 + b.speed), d = Math.atan2(a.z - b.z, a.x - b.x) - b.h, e = Math.atan2(Math.sin(d), Math.cos(d)); i.steer = Math.max(-127, Math.min(127, Math.round(e * 160))); i.thr = b.speed > 9 ? -60 : 127; return i; }; };

test('pose survives the trip in 25 bytes', () => {
  const d = new DataView(new ArrayBuffer(P.POSE_BYTES)), s = { x: -7123.456, y: 187.31, z: 4099.99, air: 2.34, h: -3.0, yaw: 2.9, speed: 17.3, pitch: 0.2, lean: -0.4, state: STATE.AIR, trick: 21, flip: 0.4, grab: 0, chargeLvl: 2, burst: 9, boosting: true, crouch: 0.5, tuck: 0, kick: 0.3, wobble: 0.6, bal: -0.5 };
  P.packPose(d, 0, 70000, s, 'bus'); const o = P.unpackPose(d, 0, 65400);
  assert.equal(o.tick, 70000); assert.equal(P.unpackPose(d, 0, 100000).tick, 70000); assert.equal(o.kind, 'bus'); assert.equal(o.state, STATE.AIR); assert.equal(o.trick, 21); assert.equal(o.boosting, true); assert.equal(o.chargeLvl, 2);
  for (const [k, e] of [['x', 0.01], ['z', 0.01], ['y', 0.01], ['air', 0.06], ['h', 1e-3], ['yaw', 1e-3], ['speed', 0.13], ['pitch', 0.01], ['lean', 0.01], ['bal', 0.01], ['kick', 0.04]]) assert.ok(Math.abs(o[k] - s[k]) <= e, `${k} ${o[k]}`);
  assert.ok(Math.abs(o.slide - (2.9 + 3 - 2 * Math.PI)) < 1e-3); P.packPose(d, 0, 5, { ...s, grab: 11, x: NaN, y: Infinity }); const g = P.unpackPose(d, 0, 5); assert.equal(g.grab, 11); assert.equal(g.trick, 0); assert.equal(g.x, 0);
  for (const y of [-430, -50.01, -0.01, 0, 605.35, 605.36, 655.35, 655.36, 1283, 8848.86]) { P.packPose(d, 0, 5, { ...s, y }); assert.ok(Math.abs(P.unpackPose(d, 0, 5).y - y) < 0.006, `height ${y}`); } // any road on earth, and below the sea
});
test('events are rebuilt field by field, and names are cleaned', () => {
  assert.deepEqual(P.cleanEvent('PASS', { node: 3, at: 9, player: 7, x: 1 }, 10), { node: 3, at: 9 });
  assert.deepEqual(P.cleanEvent('BLOCK_ON', { node: 3, edge: 2, x: 1.5, z: -4, q: 1 }, 10), { node: 3, edge: 2, x: 1.5, z: -4 }); assert.deepEqual(P.cleanEvent('BLOCK_ON', { node: 3, x: 1, z: null }, 10), { node: 3 }); // where the blocker stands
  for (const [t, p] of [['toString', { node: 1 }], ['OCCUPY', { node: 10 }], ['OCCUPY', { node: 1.5 }], ['OCCUPY', null], ['PASS', { node: 1 }]]) assert.equal(P.cleanEvent(t, p, 10), null);
  assert.equal(P.cleanName('  <b>Al\u202e\n&"x" '), 'bAlx'); assert.equal(P.cleanName('', 'Z'), 'Z'); assert.equal(P.cleanName('x'.repeat(99)).length, P.MAX_NAME); assert.equal(P.MAX_NAME, 32);
  assert.equal(P.cleanName('  Mia \t of   the Mission '), 'Mia of the Mission'); assert.equal(Array.from(P.cleanName('\u{1F6F9}'.repeat(40))).length, 32); assert.equal(P.cleanName('Jos\u00e9 \u5c0f\u660e'), 'Jos\u00e9 \u5c0f\u660e');
  for (const blank of ['   ', '\u3164\u3164', '\u2800', '\u200d\ufeff', '<>', '\u0301\u0301', '\ud800']) assert.equal(P.cleanName(blank, 'Z'), 'Z', JSON.stringify(blank));
  assert.ok(P.cleanName('a' + '\u0352'.repeat(30)).length <= 3); assert.ok(!/[<>&"]/.test(P.cleanName('<img src=x onerror="a&b">')));
  assert.ok(P.ownsWho(3, 3) && P.ownsWho(3, 2e6 + 48) && P.ownsWho(3, 2e6 + 63)); assert.ok(!P.ownsWho(3, 2e6 + 64) && !P.ownsWho(3, 4) && !P.ownsWho(3, 1e6));
  assert.equal(relayUrl('1', { protocol: 'http:', host: 'pi:8787' }), 'ws://pi:8787/relay'); assert.equal(relayUrl('ws://a/relay', {}), 'ws://a/relay');
});
test('the page and the relay use the same fog night', () => {
  const m = readFileSync(new URL('../../site/v3/game/app.js', import.meta.url), 'utf8'), own = /const NIGHT = (\{[^}]*\})/.exec(m);
  if (own) for (const [k, v] of Object.entries(NIGHT)) assert.ok(own[1].includes(`${k}: ${typeof v === 'string' ? `'${v}'` : v}`), k); else assert.match(m, /net\/night\.js/);
});

test('two players see each other on the same hill, in the same traffic', async () => {
  const L = lab({ ms: 45, jitter: 30 }), a = await L.join('Ann', { drive: rider() }); await L.run(3); const b = await L.join('Bo', { drive: rider() }); // Bo joins a running city
  assert.equal(a.online.session.seed, b.online.session.seed); await L.run(1); assert.ok(b.online.tick > 200); assert.equal(b.online.stale, false); let worst = 0, jump = 0, seen = 0, last = null; const trail = [];
  const f = b.frame; b.frame = () => { f(); const s = b.game.mode.body.s; trail.push([b.game.tick, s.x, s.z]); const o = a.game.parts.net.peers(a.game.tick, []); if (!o.length || trail.length < 60) return; seen++; const q = o[0]; if (last) jump = Math.max(jump, Math.hypot(q.x - last.x, q.z - last.z)); last = { x: q.x, z: q.z }; let near = 1e9; for (const [k, x, z] of trail.slice(-90)) near = Math.min(near, Math.hypot(x - q.x, z - q.z)); worst = Math.max(worst, near); };
  await L.run(12); assert.ok(seen > 600, `${seen}`); assert.ok(worst < 0.4, `drawn ${worst} m off Bo's line`); assert.ok(jump < 0.45, `moved ${jump} m in a frame`); assert.ok(b.game.mode.body.s.speed > 3);
  assert.equal(a.game.parts.net.peers(a.game.tick, [])[0].name, 'Bo'); assert.equal(a.game.parts.net.peers(a.game.tick, [])[0].id, PEER_ID + b.online.net.player);
  await same(L, [a, b]); assert.ok(Math.abs(a.game.tick - b.game.tick) <= 3); assert.equal(L.room.stats.resyncs, 0);
});

test('others see what you set up: on joining, later on, after a change and after a reconnection', async () => {
  const kept = (gear, look) => createMe({ storage: { getItem: (k) => (k === 'deathfog.me' ? JSON.stringify({ v: 1, gear, look }) : null), setItem() {} } }), ann = kept({ top: 'tee', pants: 'red', board: 'race', arms: 0.9 }, { jacket: 'teal', deck: 'red' }), bo = kept({}, {});
  const L = lab(), a = await L.join('Ann', { more: { look: ann.look } }), b = await L.join('Bo', { more: { look: bo.look } }); await L.run(2); const seen = (d) => d.game.parts.net.peers(d.game.tick, [])[0].look;
  assert.deepEqual(seen(b), { top: 'tee', pants: 'red', board: 'race', arms: 0.9, jacket: 'teal', deck: 'red' }, 'Bo came later'); assert.deepEqual(seen(a), {}, 'nothing chosen is said as nothing');
  const w = wornOf(seen(b)), own = ann.dressUp({}); for (const k of ['color', 'deck', 'pants', 'hat', 'skin', 'kit']) assert.deepEqual(w[k], own[k], k); assert.deepEqual(w.style, ann.style); assert.equal(wornOf(seen(b)), w);
  assert.equal(wornOf(seen(a)).color, 0xff7a2f, 'orange top and blue trousers, whatever their number'); assert.equal(wornOf(seen(a)).pants, 0x2f5fb8);
  let sent = 0; const say = L.room.message; L.room.message = (c, p, m) => { if (typeof m === 'string' && m.includes('"t":"look"')) sent++; return say(c, p, m); };
  b.online.net.dress(bo.look); await L.run(1); assert.equal(sent, 0, 'nothing is sent when nothing changed');
  bo.choose('helmet', 'cap'); bo.choose('shoes', 'pink'); b.online.net.dress(bo.look); await L.run(1); assert.equal(sent, 1); assert.deepEqual(seen(a), { helmet: 'cap', shoes: 'pink' });
  for (let i = 0; i < 20; i++) b.online.net.dress({ hat: i % 2 ? 'red' : 'pink', arms: i / 20 }); await L.run(4); assert.deepEqual(seen(a), { hat: 'red', arms: 0.95 }, 'the last one arrives in the end');
  L.cut(); b.online.net.dress({ skin: 's5' }); await L.run(3); assert.deepEqual(seen(a), { skin: 's5' }, 'a new connection brings the latest');
  let old = null; const conn = { waiting: () => 0, close() {}, send() {} }; old = L.room.message(conn, null, JSON.stringify({ t: 'hello', v: P.PROTO, worldId: city.data.worldId, weatherId: city.weatherId, name: 'Old' })); assert.equal(old.look, null, 'a page that says nothing of clothes keeps the colours of its number');
});
test('a look is rebuilt from what the table knows, whatever is sent', () => {
  for (const o of [undefined, null, 'x', 7, [], { helmet: '<img>', top: ['tee'], arms: 'x', skin: { a: 1 }, jacket: '__proto__', extra: 'y', strength: 1, trucks: 1, stance: 'regular' }]) assert.deepEqual(cleanLook(o), {});
  assert.deepEqual(cleanLook({ arms: 9, height: -4, width: NaN, helmet: 'cap' }), { arms: 1, height: 0, helmet: 'cap' }); assert.deepEqual(cleanLook({ ...FRESH }), {}); assert.ok(wornOf({}).kit);
});
test('a name can be changed while online, and the relay has the last word on it', async () => {
  const L = lab(), a = await L.join('Ann'), b = await L.join('Bo'); await L.run(2); const bo = () => a.game.parts.net.peers(a.game.tick, [])[0].name;
  b.online.net.rename('<i>Bobby</i>\u202e' + '!'.repeat(60)); await L.run(1); assert.equal(bo(), 'iBobby/i' + '!'.repeat(24)); assert.equal(b.online.net.names.size, 1, 'we are not counted among the others');
  b.online.net.rename(''); await L.run(1); assert.equal(bo(), `Skater ${b.online.net.player}`);
  const got = [], off = L.room.stats.bytes; for (let i = 0; i < 20; i++) b.online.net.rename(`n${i}`); await L.run(1); got.push(bo()); assert.ok(/^n[0-4]$/.test(got[0]), `a flood is cut short, not passed on: ${got[0]}`); await L.run(2.5); assert.equal(bo(), 'n19', 'and the last one follows when allowed'); assert.ok(L.room.stats.bytes > off);
  L.cut(); await L.run(3); assert.equal(a.game.parts.net.peers(a.game.tick, [])[0].name, 'n19', 'a new connection brings the latest');
});

const G = city.data.graph, NODE = 4 * 9 + 4, X = G.nodeX[NODE], Z = G.nodeZ[NODE], PUSH = { steer: 0, thr: 127, btn: 0 }, people = (d) => d.online.parts.traffic.junctions.people();
/// Put a device's skater in the middle of a junction and wait until its raised hand holds a car.
async function hold(L, d) { d.game.mode.body.place(X, Z, 0, 0); const h = {}; for (let i = 0; i < 120; i++) { await L.run(0.5); if (d.game.mode.block?.gesture || d.game.mode.body.s.gesture) { d.online.parts.traffic.heldAt(NODE, h); if (h.cars + h.waymos) return h; } } throw new Error('no car came'); }

test('online, going from the open world into a run and back leaves the city the same for everyone', async () => { // the bus needs real streets: open.test.mjs
  const roam = city.F.modes.find((m) => m.meta.id === 'roam'), L = lab(), a = await L.join('Ann', { mode: roam, drive: rider() }), b = await L.join('Bo'); await L.run(3);
  assert.equal(b.game.parts.net.peers(b.game.tick, []).length, 1); a.begin(run); await L.run(4); a.begin(roam); await same(L, [a, b]); assert.equal(L.room.stats.resyncs, 0);
});

test('one player blocks a junction, the other rides through, and both are paid', async () => {
  const L = lab(), a = await L.join('Ann'), b = await L.join('Bo'), c = await L.join('Cy'); await L.run(6); await hold(L, a);
  assert.ok(people(b).some((p) => p.who === a.online.net.player && p.node === NODE), 'Bo sees her there'); b.drive = () => PUSH;
  const arms = [[-25, 2, 0], [25, -2, Math.PI], [-2, -25, Math.PI / 2], [2, 25, -Math.PI / 2]];
  for (const [dx, dz, h] of [...arms, ...arms, ...arms]) { b.game.mode.body.place(X + dx, Z + dz, h, 12); await L.run(5); if (b.of(EV.PASS_SCORE).length) break; } // whichever arm has room beside the queue, which moves on
 
  const got = a.of(EV.BLOCK_SCORE), pass = b.of(EV.PASS_SCORE); assert.equal(got.length, 1); assert.ok(got[0].a >= 500); assert.equal(pass.length, 1); assert.equal(c.of(EV.BLOCK_SCORE).length + c.of(EV.PASS_SCORE).length, 0);
  assert.equal(c.game.parts.net.peers(c.game.tick, []).length, 2); await same(L, [a, b, c]);
});
test('a blocker who drops out, or falls silent, does not hold the cars for ever', async () => {
  const L = lab(), a = await L.join('Ann'), b = await L.join('Bo'); await L.run(6); await hold(L, a); a.active = false; await L.run(5); // paused
  assert.equal(people(b).some((p) => p.who === a.online.net.player), false); assert.equal(b.game.parts.net.peers(b.game.tick, []).length, 0, 'and is not drawn');
  a.active = true; await L.run(2); assert.ok(people(b).some((p) => p.who === a.online.net.player), 'back in the street: she says so again'); await same(L, [a, b]);
  a.online.leave(); L.devices.splice(L.devices.indexOf(a), 1); await L.run(2); assert.equal(people(b).some((p) => p.who === a.online.net.player), false); assert.ok(b.toasts.includes('Ann left')); assert.equal(L.room.size, 1);
});
test('a lost connection comes back as the same player, in the same city', async () => {
  const L = lab(), b = await L.join('Bo'), a = await L.join('Ann', { drive: rider() }); await L.run(3); const id = a.online.net.player; L.down = true; L.cut(); await L.run(4); assert.ok(a.toasts.some((x) => /lost/.test(x))); const at = a.game.tick; assert.ok(at > 300, 'still riding');
  L.down = false; await L.run(14); assert.equal(a.online.net.player, id); assert.ok(a.toasts.includes('Back online')); assert.equal(a.resets, 0); await same(L, [a, b]);
});
test('a connection that drops twice in quick succession still ends up in the right city', async () => {
  const L = lab({ ms: 30 }), a = await L.join('Ann'), b = await L.join('Bo'); await L.run(5); // Bo joined last, so L.cut is his line
  const line = L.cut; L.cut(); await L.run(0.75); assert.equal(b.online.net.up, true); assert.notEqual(L.cut, line); L.cut(); await L.run(8); assert.equal(b.toasts.filter((x) => x === 'Back online').length, 2); assert.equal(b.online.stale, false); await same(L, [a, b]);
});
test('a hiccup of 400 ms on the line is not too late for anything', async () => {
  const L = lab({ ms: 30 }), a = await L.join('Ann'), b = await L.join('Bo'); await L.run(6); const before = L.room.stats.snapshots, had = L.room.stats.events; L.ms = 400;
  for (let k = 0; k < 4; k++) { a.game.mode.body.place(X, Z, 0, 0); await L.run(1); a.game.mode.body.place(X + 60, Z, 0, 0); await L.run(1); } L.ms = 30; await L.run(3);
  assert.ok(L.room.stats.events > had); for (const d of [a, b]) assert.ok(d.online.net.least >= 0 && d.online.net.least < 12, `${d.name} had ${d.online.net.least} ticks to spare`); assert.equal(L.room.stats.snapshots, before); await same(L, [a, b]);
});
test('late events and a wrong city are repaired from the relay', async () => {
  const L = lab({ ms: 30 }), a = await L.join('Ann', { drive: rider() }), b = await L.join('Bo'); await L.run(6); L.ms = 720; for (let k = 0; k < 6; k++) { a.game.parts.net.send(NET.OCCUPY, { node: a.game.mode.body.s.node >= 0 ? a.game.mode.body.s.node : NODE }); await L.run(1); }
  L.ms = 30; await L.run(12); await same(L, [a, b]);
  b.online.parts.traffic.occupy(77, 3); await L.run(16); assert.ok(L.room.stats.resyncs >= 1); await same(L, [a, b]);
});
test('a new session after the relay restarts begins the mode again', async () => {
  const L = lab(), a = await L.join('Ann'); await L.run(2); L.down = true; L.cut(); await L.run(65); L.down = false; await L.run(14); assert.equal(a.resets, 1); await same(L, [a]);
});
test('the relay stamps who sent an event, and refuses far, foreign, malformed and too many', async () => {
  const L = lab(), a = await L.join('Ann'), b = await L.join('Bo'); await L.run(6); const seen = []; b.game.parts.net.onOrdered((e) => seen.push(e)); a.game.mode.body.place(X, Z, 0, 0); await L.run(1); seen.length = 0;
  const me = a.online.net.player, him = b.online.net.player, far = G.nNodes - 1, raw = (o) => a.online.net.say({ t: 'ev', ...o }); assert.ok(Math.hypot(G.nodeX[far] - X, G.nodeZ[far] - Z) > LIMIT.reach);
  raw({ type: 'VACATE', from: him, p: { node: NODE, from: him } }); raw({ type: 'VACATE', p: { node: NODE, player: him } }); raw({ type: 'VACATE', p: { node: NODE, player: 1e6 } }); raw({ type: 'OCCUPY', p: { node: far } }); raw({ type: 'NOPE', p: { node: NODE } }); raw({ type: 'OCCUPY', p: { node: NODE, player: 2e6 + 16 * me + 3 } }); raw({ type: 'BLOCK_ON', p: { node: NODE, player: 2e6 + 16 * me + 3 } }); await L.run(1);
  assert.deepEqual(seen.map((e) => [e.type, e.from, e.payload.player]), [['VACATE', me, undefined], ['OCCUPY', me, 2e6 + 16 * me + 3]]);
  seen.length = 0; for (let i = 0; i < 500; i++) raw({ type: 'VACATE', p: { node: 1 } }); await L.run(1); assert.ok(seen.length <= LIMIT.burst + LIMIT.events + 1, `${seen.length}`);
  a.online.leave(); L.devices.shift(); seen.length = 0; await L.run(1); assert.ok(seen.some((e) => e.type === 'VACATE' && e.payload.player === 2e6 + 16 * me + 3), 'the crew goes too');
});
test('a page whose cars drive by other rules is told to reload, and the others stay', async () => {
  const L = lab(), a = await L.join('Ann'), b = await L.join('Bo'); await L.run(2); const T = b.online.parts.traffic, hash = T.hash; T.hash = () => hash() ^ 1; await L.run(75);
  assert.equal(b.old, 1); assert.ok(b.toasts.some((t) => /Reload the page/.test(t))); assert.equal(b.online.net.up, false); assert.equal(L.room.size, 1); assert.equal(a.old, 0); assert.ok(!a.toasts.some((t) => /Reload/.test(t)));
  const at = b.game.tick; await L.run(2); assert.ok(b.game.tick > at, 'Bo rides on');
});
test('other maps, other versions and a full session are refused', async () => {
  const L = lab({ limit: { players: 1 } }), ask = (o) => { let got = null; const conn = { waiting: () => 0, close() {}, send(m) { got = JSON.parse(m); } }; const p = L.room.message(conn, null, JSON.stringify({ t: 'hello', v: P.PROTO, worldId: city.data.worldId, weatherId: city.weatherId, name: 'x', ...o })); return [got.t, got.code, !!p]; };
  assert.deepEqual(ask({ v: 99 }), ['refuse', 'version', false]); assert.deepEqual(ask({ worldId: 'x' }), ['refuse', 'map', false]); assert.deepEqual(ask({ weatherId: 'x' }), ['refuse', 'map', false]); assert.deepEqual(ask({}), ['welcome', undefined, true]); assert.deepEqual(ask({}), ['refuse', 'full', false]);
  await assert.rejects(L.join('Ann', { more: { weatherId: 'other' } }), /Reload the page/); L.down = true; await assert.rejects(L.join('Bo', { more: { timeoutMs: 1000 } }), /no answer/);
  for (const bad of ['{', '[]', '{"t":"ev"}']) assert.throws(() => L.room.message({ send() {}, close() {}, waiting: () => 0 }, null, bad));
});

// @sec: checking runs
let states = []; // the rider's state before each tick of the first hill run below
const checker = { jobs: [], check(job) { this.jobs.push(structuredClone(job)); return Promise.resolve(checkRun(town, job)); } };
test('a finished hill run is replayed and confirmed, with another player blocking on the way', async () => {
  const L = lab({ checker, jitter: 25 }), a = await L.join('Ann', { mode: run, drive: rider() }), b = await L.join('Bo'); await L.run(6); assert.equal(a.online.stale, false);
  const ride = rider(); states = []; a.begin(run); a.drive = (g) => { states.push(g.mode.body.s.state); return ride(g); }; b.game.mode.body.place(route.at(200).x, route.at(200).z, 0, 0);
  for (let i = 0; i < 240 && !(a.results.length && b.results.length); i++) await L.run(1); assert.equal(a.results.length, 1, `at ${a.game.mode.status.progress}`); const r = a.results[0]; assert.equal(r.checked, true, r.why); assert.equal(r.score, a.game.mode.result.score); assert.ok(r.timeMs > 20000); assert.equal(b.results[0].checked, true, 'everyone hears about it');
});
test('a changed score, time, input, event or start is not confirmed', () => {
  // the input to change: near the middle, with a second of riding after it. A fallen rider's steering does nothing, so changing that is still the same run
  const j = checker.jobs.at(-1), all = j.runs, mid = states.length / 2, rides = (at) => { for (let k = 0; k <= 60; k++) if (states[at + k] !== STATE.RIDE) return false; return true; };
  let k = -1; for (let i = 0, at = 0; i < all.length; at += all[i], i += 4) if (rides(at) && (k < 0 || at <= mid)) k = i; assert.ok(k >= 0, 'he rides somewhere');
  const cache = {}, t = (f) => { const o = structuredClone(j); f(o); return checkRun(town, o, cache); }; assert.equal(t(() => {}).ok, true);
  assert.match(t((o) => { o.claim.score += 1000; }).why, /score/); assert.match(t((o) => { o.claim.timeMs -= 500; }).why, /score|time/); assert.match(t((o) => { o.claim.hash ^= 1; }).why, /end state/); assert.equal(t((o) => { o.runs[k + 1] = o.runs[k + 1] > 0 ? -127 : 127; }).ok, false);
  assert.match(t((o) => { o.runs.length = Math.floor(o.runs.length / 8) * 4; }).why, /do not finish/); assert.match(t((o) => { o.mode = 'nope'; }).why, /unknown/); assert.match(t((o) => { o.runs.push(100, 0, 0, 0); }).why, /after the finish/); assert.throws(() => t((o) => { o.runs[1] = 500; }));
});
test('a regular-stance rider is confirmed too; a stance the run was not ridden in, or changed on the way, is not', async () => {
  const L = lab({ checker }), a = await L.join('Ann'); await L.run(6); const ride = async (turn) => { a.results.length = 0; a.begin(run); a.game.mode.body.s.stance = -1; a.drive = rider(); if (turn) { await L.run(3); a.game.mode.body.s.stance = 1; } for (let i = 0; i < 240 && !a.results.length; i++) await L.run(1); return a.results[0]; };
  const r = await ride(false); assert.equal(r.checked, true, r.why); const j = checker.jobs.at(-1); assert.equal(j.stance, -1); assert.equal(checkRun(town, { ...j, stance: 1 }).ok, false); for (const bad of [0, 2, '1', NaN]) assert.match(checkRun(town, { ...j, stance: bad }).why, /stance/);
  const n = checker.jobs.length; assert.equal((await ride(true)).checked, null); assert.equal(checker.jobs.length, n, 'not replayed at all');
});
test('a run with a pause in it, or played in slow motion, is not confirmed', async () => {
  const L = lab({ checker }), a = await L.join('Ann'); await L.run(3); a.begin(run); a.drive = rider(); await L.run(5); a.active = false; await L.run(8); a.active = true;
  for (let i = 0; i < 240 && !a.results.length; i++) await L.run(1); assert.equal(a.results[0].checked, null); assert.match(a.results[0].why, /gap/);
  a.results.length = 0; const now = a.online.net.target(); a.online.net.say({ t: 'run_start', tick: now, mode: 'run', route: route.id }); await L.run(20); // claims to have played 5 s in 20 s
  a.online.net.sendRun({ tick: now, mode: 'run', route: route.id, score: 1e6, timeMs: 5000, hash: 1, whole: true }, P.packInputs([300, 0, 0, 0])); await L.run(1); assert.equal(a.results[0].checked, false); assert.match(a.results[0].why, /as long/);
});

test('one player cannot fill the run checker', async () => {
  const jobs = [], lines = []; let done; const slow = { waiting: 0, check(j) { jobs.push(j.player); return new Promise((ok) => { done = ok; }); } }, L = lab({ checker: slow, log: (x) => lines.push(x) }), a = await L.join('Ann'), b = await L.join('Bo'); await L.run(3); lines.length = 0;
  const hand = (d) => { const tick = d.online.net.target(); d.online.net.say({ t: 'run_start', tick, mode: 'run', route: route.id }); d.online.net.sendRun({ tick, mode: 'run', route: route.id, score: 1, timeMs: 1, hash: 1, whole: true }, P.packInputs([1, 0, 0, 0])); };
  for (let i = 0; i < 2000; i++) hand(a); hand(b); await L.run(1); assert.deepEqual(jobs, [a.online.net.player, b.online.net.player]); assert.equal(lines.length, 0); done({ ok: null, why: 'x' }); await L.run(1); assert.equal(lines.length, 1);
});

test('over real sockets: the page is served, nothing outside it is, and two devices play', async (t) => {
  let relay; try { ({ startRelay: relay } = await import('../../server/relay/relay.mjs')); } catch (e) { if (e.code === 'ERR_MODULE_NOT_FOUND') return t.skip('run npm ci in server/relay first'); throw e; }
  const { webSocketOpener } = await import('../../site/v3/game/net/client.js'), http = await import('node:http'), r = await relay({ port: 0, town: true, log: () => {} }), nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const get = (path, headers = {}) => new Promise((ok, no) => { http.get({ port: r.port, path, headers }, (q) => { let n = 0; q.on('data', (b) => { n += b.length; }); q.on('end', () => ok({ code: q.statusCode, n, h: q.headers })); }).on('error', no); }); // raw paths, not tidied like fetch does
  try {
    const home = await get('/'); assert.equal(home.code, 302); assert.match(home.h.location, /online=1/); const page = await get('/game.html'); assert.equal(page.code, 200); assert.match(page.h['content-type'], /text\/html/); assert.equal((await get('/game.html', { 'if-none-match': page.h.etag })).code, 304);
    const zip = await get('/game/main.js', { 'accept-encoding': 'gzip' }); assert.equal(zip.h['content-encoding'], 'gzip'); assert.ok(zip.n > 1000); assert.equal((await get('/status')).code, 200);
    for (const p of ['/../../AGENTS.md', '/..%2f..%2fAGENTS.md', '/%2e%2e/%2e%2e/AGENTS.md', '/..%5c..%5cAGENTS.md', '/game', '/nope.js', '/.git/config', '/game.html%00.js']) assert.equal((await get(p)).code, 404, p); assert.equal((await get('/%')).code, 400);
    if (typeof WebSocket !== 'function') return;
    const two = await Promise.all(['Ann', 'Bo'].map(async (name) => { const own = await loadCity({ town: true }); return join({ url: `ws://127.0.0.1:${r.port}/relay`, open: webSocketOpener(`ws://127.0.0.1:${r.port}/relay`), F: own.F, data: own.data, world: own.world, weatherId: own.weatherId, name }); })), games = two.map((o) => o.start({ mode: free, route })), out = [];
    for (let i = 0; i < 240; i++) { two.forEach((o, k) => { o.pump(true); while (games[k].tick < o.net.target()) games[k].step(PUSH); }); await nap(8); } games[0].parts.net.peers(games[0].tick, out); assert.equal(out.length, 1); assert.equal(out[0].name, 'Bo'); assert.equal(two[0].stale, false); two.forEach((o) => o.leave());
    const w = new WebSocket(`ws://127.0.0.1:${r.port}/relay`), shut = new Promise((ok) => { w.onclose = ok; }); w.onopen = () => w.send('nonsense'); await shut; assert.equal((await get('/status')).code, 200, 'nonsense only costs its sender');
  } finally { await r.close(); }
});
test('the relay stops itself when it uses too much memory', async (t) => {
  let relay; try { ({ startRelay: relay } = await import('../../server/relay/relay.mjs')); } catch (e) { if (e.code === 'ERR_MODULE_NOT_FOUND') return t.skip('run npm ci in server/relay first'); throw e; }
  const lines = []; let r; await new Promise((ok) => { relay({ port: 0, town: true, check: false, maxMemory: 1, log: (x) => lines.push(x), quit: ok }).then((x) => { r = x; }); }); await r.close(); assert.match(lines.join(), /over the limit of 1/);
});
test('the installer only looks unless told to install, and refuses ports Home Assistant uses', { skip: process.platform !== 'linux' }, () => {
  const sh = fileURLToPath(new URL('../../server/relay/install.sh', import.meta.url)), run = (...a) => spawnSync('bash', [sh, ...a], { encoding: 'utf8' });
  for (const p of ['8123', '1883', '80']) { const r = run('--port', p); assert.equal(r.status, 1); assert.match(r.stdout, new RegExp(`STOP  Port ${p} `)); assert.match(r.stdout, /Nothing was changed/); }
  assert.match(run('--install', '--port', '8123').stdout, /Not safe to install/); assert.equal(run('--port', '1;ls').status, 2); assert.equal(run('--nope').status, 2);
});

test('the hosted relay is built from the same parts as the page', async () => {
  const real = await loadParts(), names = ['world', 'body', 'score', 'traffic', 'npc'].flatMap((k) => PARTS[k].need);
  for (const k of names) assert.equal(cloudF[k], real[k], k);
  assert.equal(cloudF.modes.length, MODES.length); assert.deepEqual(cloudF.modes, real.modes);
});

test('the hosted relay leaves out the walls and still moves the same city', async () => {
  const base = new URL('../../site/v3/', import.meta.url).href, read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const hashes = []; for (const walls of [true, false]) {
    const c = await buildCity({ F: cloudF, base, read, walls }); assert.equal(!!c.data.walls, walls);
    const session = makeSession({ seed: 7, epochMs: 0, worldId: c.data.worldId, weatherId: c.weatherId, density: 2, todStartMin: 1290 }), parts = makeParts(c, session, { player: -1, send() {}, onOrdered: () => () => {} });
    createCityClock(parts, () => {}).run(40 * TICK_HZ + 1); hashes.push(cityHash(parts).join());
  }
  assert.equal(hashes[0], hashes[1]);
});

test('the city and every online level load from exactly the files the hosted server gets, on the same ground as the page', async () => {
  const base = new URL('../../site/v3/', import.meta.url).href, disk = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const list = new Set((await mapFiles()).map((f) => base + f)), missing = [], read = async (u) => { if (!list.has(u)) { missing.push(u.slice(base.length)); throw new Error(`the server does not have ${u}`); } return disk(u); };
  const ids = await levelIds({ base, read }); assert.ok(ids.length); let measured = 0;
  for (const level of ['', ...ids]) {
    const c = await buildCity({ F: cloudF, base, read, level }); assert.ok(c.data.walls, level); if (!level) continue;
    const page = await cloudF.loadWorld({ base, read: disk, drawn: true, dataDir: `game/tracks/${level}/`, buildings: null }), r = c.data.routes[0].poly; if (page.terrain.near) measured++;
    assert.equal(!!c.data.terrain.near, !!page.terrain.near, level); for (let i = 0; i < r.length; i += 7) assert.equal(c.data.terrain.at(r[i][0] + 9, r[i][2]), page.terrain.at(r[i][0] + 9, r[i][2]), level);
  }
  assert.ok(measured, 'levels with measured ground are among them'); assert.deepEqual(missing.filter((f) => !/laser\.json$|buildings\.bin$/.test(f)), []); // these two a level may be without
});

test('a player with nobody near sends fewer poses, and all of them when someone is close', async () => {
  const sent = async (n) => { const L = lab(); for (let i = 0; i < n; i++) await L.join(`P${i}`); await L.run(1); const before = L.room.stats.poses; await L.run(5); return (L.room.stats.poses - before) / n / 5; };
  const alone = await sent(1), pair = await sent(2); assert.ok(alone > 1.7 && alone < 2.3, `${alone} a second alone`); assert.ok(pair > 9.5 && pair < 10.5, `${pair} a second together`);
});

test('the Online switch is off at first, is remembered, and keeps one session at a time', async () => {
  const kept = {}, storage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, made = []; let bad = false, wait = [];
  const dial = () => new Promise((ok, no) => { wait.push(() => { if (bad) no(new Error('no answer')); else { const s = { left: 0, net: { up: true, names: new Map() }, leave() { this.left++; } }; made.push(s); ok(s); } }); });
  const settle = async () => { for (const f of wait) f(); wait = []; await breathe(); }, make = () => createSwitch({ dial, storage: () => storage }), a = make();
  const blocked = createSwitch({ dial, storage: () => { throw new Error('blocked'); } }); assert.equal(blocked.wanted, false); blocked.toggle(); assert.equal(blocked.wanted, true, 'blocked storage only means that it is not remembered'); blocked.rest(); wait = [];
  await a.open(); assert.equal(wait.length, 0, 'nothing is dialled until the player asks'); assert.equal(a.label(), 'off');
  a.toggle(); assert.equal(a.label(), 'joining'); a.open(); assert.equal(wait.length, 1); await settle(); assert.equal(a.session, made[0]); made[0].net.names.set(2, 'Bo'); assert.equal(a.label(), 'on, 2 here');
  a.rest(); assert.equal(made[0].left, 1); assert.equal(a.session, null); a.open(); a.toggle(); await settle(); assert.equal(made[1].left, 1, 'an answer that came too late is let go'); assert.equal(a.session, null); assert.equal(make().wanted, false);
  a.toggle(); bad = true; await settle(); assert.equal(a.label(), 'no answer'); assert.equal(make().wanted, true); bad = false; a.toggle(); await settle(); assert.equal(a.state, 'on', 'pressing it again after a failure tries again');
  const n = made.length; a.old(); assert.equal(a.label(), 'reload the page'); assert.equal(made[n - 1].left, 1); a.rest(); a.open(); a.toggle(); a.toggle(); await settle(); assert.equal(made.length, n, 'only a reload helps now'); assert.equal(a.session, null); assert.equal(make().wanted, true);
});

// @sec: the new skater
const newRider = (pops = true) => { const r = onNewSkater(createRider('drifter', createPath(Array.from(route.px, (x, i) => ({ x, z: route.pz[i] }))), 3), { pops }); return (g) => r.next(g.mode.body.s); };
test('the whole body of the new skater survives the trip, next to a pose of today’s', async () => {
  const L = lab(), a = await L.join('Ann', { drive: newRider(), newSkater: true }); await L.run(9); const s = a.game.mode.body.s, d = new DataView(new ArrayBuffer(P.UP_BYTES)), e = new DataView(new ArrayBuffer(P.POSE_BYTES));
  assert.equal(s.figure.length, P.FIGURE, 'the figure has grown: raise FIGURE and PROTO'); s.stance = -1; assert.equal(P.packBody(d, 0, 600, s, 'skater'), P.UP_BYTES); P.packPose(e, 0, 600, s, 'bus'); const got = [];
  P.readPoses(P.packPoses([{ id: 300, raw: new Uint8Array(d.buffer) }, { id: 2, raw: new Uint8Array(e.buffer) }]), 600, (id, p) => got.push([id, p])); assert.deepEqual(got.map((g) => g[0]), [300, 2]); const [[, p], [, q]] = got;
  for (let i = 0; i < P.FIGURE; i++) assert.ok(Math.abs(p.figure[i] - s.figure[i]) < 4e-4, `${i}: ${p.figure[i]} for ${s.figure[i]}`); assert.equal(p.stance, -1); assert.equal(p.fakie, !!s.fakie); assert.ok(Math.abs(p.slide - s.slide) < 1e-3 && Math.abs(p.low - s.low) < 0.01); assert.equal(q.figure, undefined); assert.equal(q.kind, 'bus');
  s.figure[P.LYING] = 0.5; for (let i = P.LYING + 1; i < P.FIGURE; i++) s.figure[i] = 4 + Math.sin(i); const f = new DataView(new ArrayBuffer(P.BODY_BYTES)); assert.equal(P.packBody(f, 0, 600, s, 'skater'), P.BODY_BYTES); got.length = 0; P.readPoses(P.packPoses([{ id: 4, raw: new Uint8Array(f.buffer) }, { id: 2, raw: new Uint8Array(e.buffer) }]), 600, (id, p) => got.push([id, p])); assert.deepEqual(got.map((g) => g[0]), [4, 2], 'a fall, longer than a byte can say'); for (let i = 0; i < P.FIGURE; i++) assert.ok(Math.abs(got[0][1].figure[i] - s.figure[i]) < 4e-4);
  for (const n of [0, 24, 26, 184, P.BODY_BYTES - 1]) assert.equal(P.isPose(n), false); let n = 0; P.readPoses(new Uint8Array([1, 0, 0, 200, 1, 2]), 5, () => n++); assert.equal(n, 0, 'cut short');
});
test('between two poses a board turns the short way round, also over a landing, and hips known to one only are his', () => {
  const at = (more, f = {}) => ({ state: STATE.AIR, fakie: false, ...more, figure: Object.assign(new Float32Array(P.FIGURE), f) }), BOARD = 34, HIP = 15; let out = { yaw: 0, h: 0 };
  let o = blend(at({}, { [BOARD + 3]: 3.5 }), at({}, { [BOARD + 3]: 6 }), 0.5, out); assert.ok(Math.abs(o[BOARD + 3] - 4.75) < 1e-5);
  o = blend(at({}, { [BOARD + 3]: 6.2, [BOARD + 2]: 3.1 }), at({ state: STATE.RIDE }), 0.5, out); assert.ok(o[BOARD + 3] > 6.2 && o[BOARD + 2] > 3.1, 'not all the way back');
  o = blend(at({}, { [HIP - 1]: 1, [HIP]: 0.85 }), at({}), 0.9, out); assert.ok(Math.abs(o[HIP] - 0.85) < 1e-6);
  out = { yaw: 1.3, h: 0 }; blend(at({}), at({ fakie: true }), 0.3, out); assert.equal(out.fakie, false); out.yaw = 1.9; blend(at({}), at({ fakie: true }), 0.6, out); assert.equal(out.fakie, true); assert.ok(Math.abs(out.slide - (1.9 - Math.PI)) < 1e-9);
});
test('two new skaters and one of today’s ride together and see each other’s whole body where it was', async () => {
  const ride = newRider(); let n = 0; const sliding = (g) => { const i = ride(g), k = ++n % 300; return k > 180 && k < 225 ? { steer: 120, thr: 40, btn: 4 } : i; }; // and a slide now and then
  const L = lab({ ms: 45, jitter: 30 }), a = await L.join('Ann', { newSkater: true }), b = await L.join('Bo', { newSkater: true, drive: sliding }), c = await L.join('Cy', { drive: rider() }), p0 = { ...route.at(8) }, p1 = { ...route.at(12) };
  b.game.mode.body.place(p0.x, p0.z, Math.atan2(p1.z - p0.z, p1.x - p0.x), 10); await L.run(2);
  const trail = new Map(), f = b.frame; let seen = 0, off = 0, states = new Set(); b.frame = () => { f(); const s = b.game.mode.body.s; trail.set(b.game.tick, { x: s.x, z: s.z, foot: s.figure[16], state: s.state }); states.add(s.state);
    const list = a.game.parts.net.peers(a.game.tick, []), o = list.find((p) => p.name === 'Bo'); assert.ok(!list.find((p) => p.name === 'Cy')?.figure); if (!o || !o.figure || trail.size < 60) return; seen++; dress(o); assert.ok(o.body && o.deckAt && Number.isFinite(o.air));
    let best = 1e9; for (const t of trail.values()) best = Math.min(best, Math.hypot(t.x - o.x, t.z - o.z)); off = Math.max(off, best); };
  await L.run(14); assert.ok(seen > 600, `${seen}`); assert.ok(off < 0.4, `${off} m off his line`); assert.ok(states.has(STATE.AIR) && states.has(STATE.SLIDE), [...states].join());
  assert.equal(c.game.parts.net.peers(c.game.tick, []).length, 2); await same(L, [a, b, c]);
});
test('one player goes back in time: the others see him stand outside of it, fly back along his way and ride on, and the city is the same for everyone', async () => {
  const L = lab({ ms: 45, jitter: 20 }), a = await L.join('Ann', { newSkater: true }), b = await L.join('Bo', { newSkater: true, drive: newRider() }), p0 = route.at(8), p1 = { ...route.at(12) }, past = createPast(), q = { ...p0 }; b.game.mode.body.place(q.x, q.z, Math.atan2(p1.z - q.z, p1.x - q.x), 10); a.game.mode.body.place(q.x + 3, q.z, 0, 0);
  const net = b.online.net, trail = [], seen = [], normal = b.frame, step = b.game.step; b.game.step = (i) => { step(i); past.tick(b.game, i, true); const s = b.game.mode.body.s; trail.push([s.x, s.z]); }; let at = null;
  const look = () => { const o = a.game.parts.net.peers(a.game.tick, []).find((p) => p.name === 'Bo'); if (o) seen.push({ x: o.x, z: o.z, warp: !!o.warp, vx: o.vx, off: trail.reduce((m, t) => Math.min(m, Math.hypot(t[0] - o.x, t[1] - o.z)), 1e9) }); };
  await L.run(8); const now = past.last, to = past.snap(now - 240); a.frame = ((f) => () => { f(); look(); })(a.frame); assert.ok(past.way(now) - past.way(to) > 20, 'he rode');
  b.active = false; at = now; b.frame = () => { normal(); net.beam(past.body(at, { kind: 'skater' })); }; const poses = L.room.stats.poses; await L.run(4); const held = seen.at(-1), end = past.body(now, {}); assert.ok(L.room.stats.poses - poses < 90, 'no more messages than riding'); assert.ok(held.warp, 'they see that he is outside of time'); assert.ok(Math.hypot(held.x - end.x, held.z - end.z) < 0.2, 'where he stopped, also after seconds');
  const n0 = seen.length; b.frame = () => { normal(); at = Math.max(to, at - 6); net.beam(past.body(at, { kind: 'skater' })); }; await L.run(1.5); const back = seen.slice(n0), there = past.body(to, {}); assert.ok(back.every((p) => p.off < 0.6 && p.warp), 'along his own way');
  for (let i = 1; i < back.length; i++) assert.ok(Math.hypot(back[i].x - back[i - 1].x, back[i].z - back[i - 1].z) < 4, 'he flies, he does not jump'); assert.ok(Math.hypot(back.at(-1).x - there.x, back.at(-1).z - there.z) < 0.2);
  b.frame = normal; assert.equal(past.back(b.game, to), now - to); b.active = true; await L.run(3); assert.equal(seen.at(-1).warp, false); const s = b.game.mode.body.s; assert.ok(Math.hypot(s.x - there.x, s.z - there.z) > 5, 'on he rides from there'); await same(L, [a, b]);
});
test('who goes back in time takes what he did since along on every other screen, once each time, also back at a spot, and not when he cancels', async () => {
  const L = lab({ ms: 45, jitter: 20 }), a = await L.join('Ann', { newSkater: true }), b = await L.join('Bo', { newSkater: true, drive: newRider() }), p0 = route.at(8), p1 = route.at(12), past = createPast(); b.game.mode.body.place(p0.x, p0.z, Math.atan2(p1.z - p0.z, p1.x - p0.x), 10); a.game.mode.body.place(p0.x + 3, p0.z, 0, 0);
  const net = b.online.net, normal = b.frame, step = b.game.step; b.game.step = (i) => { step(i); past.tick(b.game, i, true); }; let drawn = [], said = 0;
  a.frame = ((f) => () => { f(); const n = a.game.parts.net, list = n.peers(a.game.tick, []); n.undone((id, after, upTo) => { said++; assert.equal(id, PEER_ID + net.player); drawn = drawn.filter((w) => !(w > after && w <= upTo)); }); const o = list.find((p) => p.name === 'Bo'); if (o && !o.warp) drawn.push(o.when); })(a.frame);
  const still = async (row, secs, say, lost = false) => { b.active = false; net.undoing(say ? past.when(row) : undefined); b.frame = () => { normal(); if (!lost) net.beam(past.body(row, { kind: 'skater' })); }; await L.run(secs); b.frame = normal; }, on = async (secs) => { b.active = true; await L.run(secs); };
  await L.run(6); const t0 = drawn.length; assert.ok(t0 > 200); await still(past.last, 1, false); await on(1); assert.equal(said, 0, 'looked and cancelled'); await L.run(3);
  const to = past.snap(past.last - 180), tick = past.when(to), spot = past.mark(b.game, to), stopped = b.game.tick; assert.ok(tick <= stopped - 170 && tick > stopped - 190);
  await still(to, 1, true); past.back(b.game, to); await on(4); const gap = (x, y) => drawn.filter((w) => w > x && w <= y).length; assert.equal(said, 1); assert.equal(gap(tick, stopped), 0); assert.ok(gap(0, tick) > 200 && gap(stopped, 1e9) > 100, 'what was before and what came after stay');
  for (let k = 2; k < 5; k++) { const end = b.game.tick; past.recall(b.game, spot); await still(spot.row, 0.5, true, k === 4); past.back(b.game, spot.row); await on(1.5); assert.equal(said, k, k === 4 ? 'again, and nobody heard him stand there' : 'the same spot again'); assert.equal(gap(tick, end), 0); assert.ok(gap(end, 1e9) > 30); }
});
test('a new skater who takes a bus is a bus to the others, with nothing of his body left', async () => {
  const L = lab(), a = await L.join('Ann', { newSkater: true }), b = await L.join('Bo', { newSkater: true }); await L.run(2); const him = () => a.game.parts.net.peers(a.game.tick, []).find((p) => p.name === 'Bo'); assert.ok(him().figure);
  const net = b.online.net; net.kind = 'bus'; await L.run(2); const p = him(); assert.equal(p.kind, 'bus'); assert.ok(!p.figure); net.kind = 'skater'; await L.run(2); assert.ok(him().figure);
});
test('a run on the new skater is replayed with him and confirmed, in either stance, and with today’s skater it is not', async () => {
  const L = lab({ checker, jitter: 25 }), a = await L.join('Ann', { newSkater: true }); await L.run(3);
  for (const stance of [1, -1]) {
    a.results.length = 0; a.begin(run); a.game.mode.body.s.stance = stance; a.drive = newRider(); for (let i = 0; i < 300 && !a.results.length; i++) await L.run(1); assert.equal(a.results.length, 1, 'he gets down');
    assert.equal(a.results[0].checked, true, a.results[0].why); const j = checker.jobs.at(-1); assert.equal(j.skater, 1); assert.equal(j.stance, stance); assert.equal(checkRun(town, { ...j, skater: 0 }).ok, false); assert.equal(checkRun(town, { ...j, stance: -stance }).ok, false);
  }
});

test('a run with more inputs than can be handed in says that it is too long, not that the connection had a gap', async () => {
  const L = lab({ checker }), a = await L.join('Ann', { newSkater: true, sim2: true }); await L.run(3); const go = newRider(), r = rng(5, 1, 0), n0 = checker.jobs.length; a.begin(run); let n = 0; Object.assign(a.game.mode.body.s, TOGETHER, { kit: null }); a.game.mode.body.setPreset(null); // as app.js does online
  a.drive = (g) => (n++ < 32000 ? { steer: 0, thr: 0, btn: 0, intent: { heightTarget: r.int(100) / 100, foreAftTarget: r.int(100) / 100, twistTarget: r.int(100) / 100, gloveIntent: r.int(100) / 100, grabIntent: 0, footBrake: r.int(100) / 100, kickUrgency: r.int(100) / 100, leanTarget: 0, push: r.int(2) / 100, turn: r.int(5) } } : go(g));
  for (let i = 0; i < 900 && !a.results.length; i++) await L.run(1); assert.equal(a.results.length, 1, 'he gets down'); assert.equal(a.results[0].checked, null); assert.equal(a.results[0].why, 'too long to check'); assert.equal(checker.jobs.length, n0); assert.equal(a.online.net.up, true);
});

// @sec: friends
const CODE = 'abcdefgh0123', OTHER = 'zyxwvuts9876', mates = (d) => [...d.online.net.party.who.keys()].sort((a, b) => a - b).map((id) => d.online.net.names.get(id));
test('friends with the same link are one crew, whoever comes and goes', async () => {
  const L = lab(), a = await L.join('Ann'), b = await L.join('Bo'), c = await L.join('Cy'); await L.run(1); a.online.net.joinParty(CODE); await L.run(0.5); assert.equal(a.online.net.party.code, CODE); assert.deepEqual(mates(a), []);
  b.online.net.joinParty(CODE); await L.run(0.5); assert.deepEqual([mates(a), mates(b), mates(c)], [['Bo'], ['Ann'], []]); const at = a.online.net.where(b.online.net.player); assert.ok(Math.hypot(at.x - b.game.mode.body.s.x, at.z - b.game.mode.body.s.z) < 3);
  L.cut(); await L.run(3); c.online.net.joinParty(CODE); await L.run(0.5); assert.deepEqual(mates(a), ['Bo', 'Cy']); L.cut(); await L.run(3); assert.deepEqual([mates(a), mates(c)], [['Bo', 'Cy'], ['Ann', 'Bo']], 'a lost line brings Cy back into it');
  b.online.net.joinParty(null); await L.run(0.5); assert.deepEqual([mates(a), mates(b)], [['Cy'], []]); assert.equal(b.online.net.party.code, null);
  a.online.leave(); L.devices.splice(L.devices.indexOf(a), 1); await L.run(1); assert.deepEqual(mates(c), []);
});
test('leaving, changing crews and a quick reconnection tell nobody that a friend left who did not', async () => {
  const L = lab(), a = await L.join('Ann'), b = await L.join('Bo'), c = await L.join('Cy'), left = []; for (const d of [a, b, c]) d.partied = (what, m) => { for (const id of m.left || []) left.push([d.name, d.online.net.names.get(id)]); };
  await L.run(1); a.online.net.joinParty(CODE); b.online.net.joinParty(CODE); c.online.net.joinParty(OTHER); await L.run(0.5); c.online.net.askParty(b.online.net.player); await L.run(0.5); b.online.net.acceptParty(c.online.net.player); await L.run(0.5); assert.deepEqual(left, [['Ann', 'Bo']]); assert.deepEqual(mates(b), ['Cy']);
  left.length = 0; b.online.net.joinParty(null); assert.deepEqual(mates(b), []); await L.run(0.5); assert.deepEqual(left, [['Cy', 'Bo']]);
  /* Ann's phone calls again before the relay has noticed that the old line is dead */
  const room = createRoom({ city, now: () => 0, density: 0, seed: 1 }), sit = (token) => { const got = [], conn = { send: (m) => got.push(m), close() {}, waiting: () => 0 }, p = room.message(conn, null, JSON.stringify({ t: 'hello', v: P.PROTO, worldId: city.data.worldId, weatherId: city.weatherId, token })); return { p, got, token: JSON.parse(got[0]).token, say: (o) => room.message(conn, p, JSON.stringify(o)) }; };
  const x = sit(), y = sit(); x.say({ t: 'party', code: CODE }); y.say({ t: 'party', code: CODE }); const n = y.got.length, z = sit(x.token); assert.equal(z.p.id, x.p.id); assert.equal(z.p.party, CODE); assert.ok(!y.got.slice(n).some((m) => /"party"/.test(m)));
});
test('a paused friend is still where they were last seen', async () => {
  const L = lab(), a = await L.join('Ann'); await L.run(1); a.active = false; await L.run(5); const b = await L.join('Bo'); a.online.net.joinParty(CODE); b.online.net.joinParty(CODE); await L.run(0.5);
  const at = b.online.net.where(a.online.net.player), s = a.game.mode.body.s; assert.ok(at && Math.hypot(at.x - s.x, at.z - s.z) < 0.1);
});
test('asking someone into the crew takes their yes, and only from nearby', async () => {
  const L = lab(), a = await L.join('Ann'), b = await L.join('Bo'), c = await L.join('Cy'); await L.run(1); const heard = []; const id = (d) => d.online.net.player;
  for (const d of [a, b, c]) d.partied = (what, m) => heard.push([d.name, what, m.name ?? m.why]);
  a.online.net.askParty(id(b)); await L.run(0.5); assert.equal(heard.length, 0, 'without a crew there is nothing to ask into'); a.online.net.joinParty(CODE); a.online.net.askParty(id(b)); a.online.net.askParty(id(b)); await L.run(0.5);
  assert.deepEqual(heard.filter((h) => h[1] === 'party_ask'), [['Bo', 'party_ask', 'Ann']], 'asked once'); assert.deepEqual(mates(a), []);
  c.online.net.acceptParty(id(a)); await L.run(0.5); assert.deepEqual(mates(a), [], 'nobody asked Cy'); assert.ok(heard.some((h) => h[0] === 'Cy' && h[2] === 'gone'));
  b.online.net.acceptParty(id(a)); await L.run(0.5); assert.deepEqual([mates(a), mates(b)], [['Bo'], ['Ann']]); assert.equal(b.online.net.party.code, CODE);
  c.game.mode.body.place(a.game.mode.body.s.x + 300, a.game.mode.body.s.z, 0, 0); await L.run(1); heard.length = 0; a.online.net.askParty(id(c)); await L.run(0.5); assert.equal(heard.length, 0, 'too far off');
});
test('a crew holds six, and nonsense opens none', async () => {
  const room = createRoom({ city, now: () => 0, density: 0, seed: 1 }), sit = () => { const got = [], conn = { send: (m) => got.push(m), close() {}, waiting: () => 0 }; const p = room.message(conn, null, JSON.stringify({ t: 'hello', v: P.PROTO, worldId: city.data.worldId, weatherId: city.weatherId })); return { say: (o) => room.message(conn, p, JSON.stringify(o)), last: () => got.map((m) => JSON.parse(m)).filter((m) => m.t === 'party').at(-1), p }; };
  const all = Array.from({ length: 7 }, sit); for (const s of all) s.say({ t: 'party', code: CODE }); assert.equal(all[5].last().who.length, 5); assert.deepEqual([all[6].last().why, all[6].last().code], ['full', null]);
  all[6].say({ t: 'party', code: OTHER }); all[6].say({ t: 'party', code: CODE }); assert.equal(all[6].last().code, OTHER, 'and stays where they were');
  for (const code of ['', 'short', 5, {}, 'ABCDEFGH0123', '<script>abcd', undefined]) all[6].say({ t: 'party', code }); assert.equal(all[6].p.party, OTHER); all[6].say({ t: 'party', yes: '__proto__' }); all[6].say({ t: 'party_ask', id: null }); assert.equal(all[6].p.party, OTHER);
});

/// Two or more friends in one crew. news: what each heard about events, the latest first.
async function crewOf(L, names, more) {
  const ds = []; for (const n of names) { const news = [], d = await L.join(n, { more: { onMatch: (k, m) => (k === 'match_now' ? (d.now = m) : news.unshift(m)) }, ...more }); d.news = news; d.online.net.joinParty('abcdefgh0123'); ds.push(d); }
  await L.run(1); for (const d of ds) d.say = (o) => d.online.net.say(o); return ds;
}
/// Everyone goes at the tick the relay named, as open/match.js does.
async function setOff(L, ds) {
  const m = ds[0].news[0]; assert.equal(m.state, 'on'); const go = new Map(); for (const d of ds) { const k = m.who.findIndex((q) => q[0] === d.online.net.player), f = d.frame, id = seatOf(m.mode, k); d.frame = () => { if (!go.has(d) && d.online.net.target() >= m.at) { go.set(d, d.online.net.target()); d.mode = d.online.net && city.F.modes.find((x) => x.meta.id === id); d.game.dispose(); d.game = d.online.start({ mode: d.mode, route, match: { id: m.n, k, n: m.who.length } }); } f(); }; }
  const at = L.devices.map((d) => d); at.length = 0; for (const [i, d] of ds.entries()) L.devices[L.devices.indexOf(d)] = ds[i]; await L.run(2); assert.equal(go.size, ds.length); return { m, go };
}
const finish = (d, m) => { const r = d.game.mode.result; d.say({ t: 'match_done', n: m.n, score: r.score, timeMs: r.timeMs }); };
test('a race with a friend: offered, joined, begun on the same tick side by side, and both times checked', async () => {
  const L = lab({ checker, jitter: 25 }), [a, b, c] = await crewOf(L, ['Ann', 'Bo', 'Cy']); await L.run(3); a.say({ t: 'match', mode: 'race', route: route.id }); await L.run(1);
  const w = b.news[0]; assert.equal(w.state, 'wait'); assert.equal(w.by, a.online.net.player); assert.deepEqual(w.who.map((q) => q[1]), ['Ann']); b.say({ t: 'match_in', n: w.n }); await L.run(0.5); assert.equal(c.news[0].who.length, 2); assert.equal(c.news[0].state, 'wait');
  a.say({ t: 'match_go', n: w.n }); await L.run(0.3); a.drive = rider(); b.drive = rider(); const { m, go } = await setOff(L, [a, b]); assert.ok(Math.abs(go.get(a) - go.get(b)) <= 3); assert.equal(a.game.mode.actors.length, 0, 'no computer rivals');
  const s = a.game.mode.body.s, o = b.game.mode.body.s, off = Math.hypot(s.x - o.x, s.z - o.z); assert.ok(off > 0.9 && off < 1.4, `${off} m apart`);
  c.say({ t: 'match', mode: 'run', route: route.id }); await L.run(0.5); assert.equal(c.news[0].t, 'match_no', 'one event at a time');
  for (let i = 0; i < 240 && !(a.game.mode.done && b.game.mode.done); i++) { await L.run(1); for (const d of [a, b]) if (d.game.mode.done && !d.told) { d.told = true; finish(d, m); } } await L.run(3);
  const e = a.news[0]; assert.equal(e.state, 'over'); assert.deepEqual(e.who.map((q) => q[2]), ['done', 'done']); assert.deepEqual(e.who.map((q) => q[5]), [1, 1], JSON.stringify([a.results, b.results])); assert.equal(e.who[0][4], a.game.mode.result.timeMs);
  const j = checker.jobs.at(-1); assert.equal(j.match.n, 2); assert.equal(checkRun(town, { ...j, match: undefined }).ok, false, 'alone it is another race');
});
test('every event in the city can be offered, and one nobody joins goes ahead alone', async () => {
  const L = lab(), [a, b] = await crewOf(L, ['Ann', 'Bo']); const ids = ['ride', ...city.F.modes.map((m) => m.meta).filter((m) => !m.hidden && m.id !== 'freeskate').map((m) => m.id)]; assert.ok(ids.length >= 8);
  for (const mode of ids) { a.say({ t: 'match', mode, route: route.id }); await L.run(1.5); const w = b.news[0]; assert.equal(w.mode, mode); assert.equal(w.state, 'wait'); a.say({ t: 'match_go', n: w.n }); await L.run(1.5); assert.equal(a.news[0].why, 'alone'); }
  a.news.length = 0; for (const bad of [{ mode: 'roam' }, { mode: 'film_crew' }, { mode: 'run', route: 'x' }, { mode: {} }, { mode: '__proto__' }]) { a.say({ t: 'match', route: route.id, ...bad }); await L.run(1.5); } assert.equal(a.news.length, 0);
  a.say({ t: 'match', mode: 'run', route: route.id }); await L.run(1); b.say({ t: 'match', mode: 'run', route: route.id }); await L.run(0.3); assert.equal(b.news[0].state, 'on', 'the same offer twice is a yes, and with everyone in there is nothing to wait for');
  b.say({ t: 'match_done', n: b.news[0].n, score: -1, timeMs: 5 }); b.say({ t: 'match_done', n: 1, score: 1, timeMs: 5 }); await L.run(2); assert.equal(b.news[0].who[1][2], 'ride');
});
test('a friend who drops out does not hold up the rest, one whose line drops for a moment is still in', async () => {
  const L = lab(), [a, b] = await crewOf(L, ['Ann', 'Bo']); a.say({ t: 'match', mode: 'car', route: route.id }); await L.run(1); b.say({ t: 'match_in', n: b.news[0].n }); await L.run(0.4); const { m } = await setOff(L, [a, b]);
  L.cut(); await L.run(4); assert.equal(a.news[0].state, 'on'); assert.equal(b.online.net.up, true); assert.deepEqual(a.news[0].who.map((q) => q[2]), ['ride', 'ride']);
  a.say({ t: 'match_done', n: m.n, score: 70, timeMs: 90000 }); await L.run(1); assert.equal(b.news[0].who[0][2], 'done'); b.online.leave(); L.devices.splice(L.devices.indexOf(b), 1); await L.run(14); assert.equal(a.news[0].state, 'over'); assert.equal(a.news[0].who[1][2], 'out');
});
test('a film: one drives, a friend rides, the relay counts the picture, and then they swap', async () => {
  const L = lab(), [a, b] = await crewOf(L, ['Ann', 'Bo']); await L.run(2); a.say({ t: 'match', mode: 'film', route: route.id }); await L.run(1); b.say({ t: 'match_in', n: b.news[0].n }); await L.run(0.4); b.drive = rider(); a.drive = rider(); const { m } = await setOff(L, [a, b]);
  assert.equal(a.game.mode.body.kind, 'car'); assert.equal(b.mode.meta.id, 'run'); a.drive = (g) => { const s = g.mode.body.s, o = b.game.mode.body.s; const d = Math.hypot(o.x - s.x, o.z - s.z), e = Math.atan2(Math.sin(Math.atan2(o.z - s.z, o.x - s.x) - s.h), Math.cos(Math.atan2(o.z - s.z, o.x - s.x) - s.h)); return { steer: Math.max(-127, Math.min(127, Math.round(e * 160))), thr: d > 9 ? 90 : -60, btn: 0 }; };
  await L.run(20); assert.ok(a.now.team > 3000, `${a.now?.team}`); assert.equal(a.now.team, b.now.team); b.say({ t: 'match_out', n: m.n }); await L.run(1); assert.equal(a.news[0].state, 'over'); assert.ok(a.news[0].team >= a.now.team);
  b.say({ t: 'match', mode: 'film', route: route.id }); await L.run(1); a.say({ t: 'match_in', n: a.news[0].n }); await L.run(0.5); assert.equal(a.news[0].state, 'on'); assert.equal(a.news[0].who[0][1], 'Bo', 'Bo drives now');
});
test('a group run with friends: they take places in the crew, riding close pays everyone, and the runs are still confirmed', async () => {
  const L = lab({ checker }), [a, b] = await crewOf(L, ['Ann', 'Bo']); await L.run(3); a.say({ t: 'match', mode: 'group', route: route.id }); await L.run(1); b.say({ t: 'match_in', n: b.news[0].n }); await L.run(0.4); a.drive = rider(); b.drive = rider(); const { m } = await setOff(L, [a, b]); assert.equal(a.game.mode.actors.length, 4);
  for (let i = 0; i < 240 && !(a.game.mode.done && b.game.mode.done); i++) { await L.run(1); for (const d of [a, b]) if (d.game.mode.done && !d.told) { d.told = true; finish(d, m); } } await L.run(3);
  const e = a.news[0]; assert.equal(e.state, 'over'); assert.ok(e.team > 500, `${e.team}`); assert.deepEqual(e.who.map((q) => q[5]), [1, 1], JSON.stringify([a.results, b.results]));
});
test('leaving the crew, a slow friend and taking turns at the wheel', async () => {
  const L = lab(), [a, b, c] = await crewOf(L, ['Ann', 'Bo', 'Cy']); a.say({ t: 'match', mode: 'car', route: route.id }); await L.run(1); b.say({ t: 'match_in', n: b.news[0].n }); await L.run(0.5); b.online.net.joinParty(null); await L.run(0.5); assert.equal(b.news[0].t, 'match_none'); assert.equal(a.news[0].who.length, 1); b.online.net.joinParty('abcdefgh0123'); await L.run(1); assert.equal(b.news[0].state, 'wait');
  b.say({ t: 'match_in', n: b.news[0].n }); c.say({ t: 'match_in', n: b.news[0].n }); await L.run(3); const n = a.news[0].n; a.say({ t: 'match_done', n, score: 1, timeMs: 1000 }); await L.run(1); a.say({ t: 'match', mode: 'film', route: route.id }); await L.run(1); assert.equal(a.news[0].t, 'match_no'); await L.run(122); a.say({ t: 'match', mode: 'film', route: route.id }); await L.run(1); assert.equal(a.news[0].mode, 'film'); assert.equal(a.news[0].state, 'wait');
  const wheel = []; for (let i = 0; i < 4; i++) { for (const d of [b, c]) d.say({ t: 'match_in', n: a.news[0].n }); await L.run(3); assert.equal(a.news[0].state, 'on'); wheel.push(a.news[0].who[0][1]); for (const d of [b, c, a]) d.say({ t: 'match_out', n: a.news[0].n }); await L.run(3); a.say({ t: 'match', mode: 'film', route: route.id }); await L.run(1); } assert.deepEqual(wheel, ['Ann', 'Bo', 'Cy', 'Ann']);
});
test('who goes to another level tells the crew and nobody else, and hears that it is out', async () => {
  const L = lab(), [a, b] = await crewOf(L, ['Ann', 'Bo']), c = await L.join('Cy'), heard = []; for (const [n, q] of [['a', a], ['b', b], ['c', c]]) q.partied = (k, m) => k === 'travel' && heard.push([n, m.id, m.to]); await L.run(1);
  const id = a.online.net.player; a.online.net.travel('tuna-canyon'); c.online.net.travel('tuna-canyon'); for (const bad of ['../x', '', 7, null, 'A B', 'x'.repeat(90)]) a.online.net.travel(bad); await L.run(1); assert.deepEqual(heard.sort(), [['a', id, 'tuna-canyon'], ['b', id, 'tuna-canyon']]);
});
test('a call to regroup reaches the crew and nobody else, and not too often', async () => {
  const L = lab(), [a, b] = await crewOf(L, ['Ann', 'Bo']), c = await L.join('Cy'), heard = { a: [], b: [], c: [] }; b.partied = (k, m) => k === 'regroup' && heard.b.push(m.id); a.partied = (k, m) => k === 'regroup' && heard.a.push(m.id); c.partied = (k) => k === 'regroup' && heard.c.push(1); await L.run(1);
  a.online.net.regroup(); a.online.net.regroup(); c.online.net.regroup(); await L.run(1); assert.deepEqual(heard, { a: [a.online.net.player], b: [a.online.net.player], c: [] }); await L.run(10); a.online.net.regroup(); await L.run(1); assert.equal(heard.b.length, 2);
});
test('looking at the map: still in the crew and told of its moves, and the city is right again on the way down', async () => {
  const L = lab(), [a, b] = await crewOf(L, ['Ann', 'Bo']); await L.run(3); let up = true; a.active = false; const pump = a.online.pump; a.online.pump = (on) => { if (up) a.online.doze(); else pump(on); return 1; }; await L.run(40);
  assert.equal(a.online.net.up, true); assert.equal(a.online.net.party.who.has(b.online.net.player), true); assert.ok(a.online.net.where(b.online.net.player)); assert.equal(a.online.stale, true); assert.equal(b.online.net.party.who.has(a.online.net.player), true); assert.equal(b.online.net.onMap(a.online.net.player), true, 'and Bo knows'); assert.equal(a.online.net.onMap(b.online.net.player), false); L.cut(); await L.run(60);
  up = false; await L.run(5); assert.equal(a.online.stale, false); assert.equal(b.online.net.onMap(a.online.net.player), true, 'not on the street yet'); assert.ok(Math.abs(a.online.tick - b.online.tick) < 60); a.active = true; a.begin(free); await L.run(3); assert.equal(b.online.net.onMap(a.online.net.player), false);
});

test('runs that come in together are checked one after the other, and none is refused', async () => {
  let at = 0, most = 0; const order = [], check = inLine(async (j) => { most = Math.max(most, ++at); await new Promise((ok) => setTimeout(ok, 2)); at--; if (j === 3) throw new Error('gone'); if (j === 5) return new Promise(() => {}); order.push(j); return { ok: true }; }, { ms: 40 }), log = console.log; console.log = () => {};
  try {
    const r = await Promise.all([...Array(21).keys()].map(check)); assert.equal(most, 1); assert.deepEqual(order, [...Array(20).keys()].filter((j) => j !== 3 && j !== 5)); assert.equal(r[20].why, 'busy'); assert.equal(r[3].why, 'the checker stopped'); assert.equal(r[5].why, 'the checker stopped'); assert.equal(check.count(), 0); const one = check(30); assert.equal(check.count(), 1); assert.equal((await one).ok, true); assert.equal(check.count(), 0);
  } finally { console.log = log; }
});
