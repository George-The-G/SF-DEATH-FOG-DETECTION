/* Events with friends on the player's side: joining, starting on time, what is said about the others, and how it ended. The relay's side is in net.test.mjs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch } from '../../site/v3/game/open/match.js';
import { verdict, lineUp, seatOf, isOver } from '../../site/v3/game/modes/together.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { PEER_ID } from '../../site/v3/game/net/client.js';

const route = makeRoute({ id: 'hill', name: 'Hill', zone: '', color: '', poly: [[0, 50, 0], [500, 25, 0], [1000, 0, 0]] });
function table(me = 1) {
  const T = { t: 1000, sent: [], log: [], free: true, mode: {}, up: true }, net = { player: me, up: true, target: () => T.t, party: { who: new Map([[2, null]]) }, say: (o) => T.sent.push(o), peers: () => T.peers };
  const menu = { showNotice: (...a) => { T.log.push(['notice', a[0], a[1], a[2]]); T.go = a[3]; }, endPassing: () => T.log.push(['end']) };
  T.match = createMatch({ menu, hud: { toast: (x) => T.log.push(['toast', x]) }, world: {}, routes: [route], title: (id) => ({ race: 'Race', film: 'Film car', bus_line: 'Bus line' }[id] || id), go: { net: () => (T.up ? net : null), names: () => 'Someone', free: () => T.free, mode: () => T.mode, tick: () => T.t, start: (c) => { T.log.push(['start', c.modeId, c.match?.k]); T.started = c; }, ride: (r) => T.log.push(['ride', r.id]) } });
  T.news = (o) => T.match.news('match', { n: 7, mode: 'race', route: 'hill', by: 2, at: T.t + 600, state: 'wait', team: 0, who: [[2, 'Ann', 'in', 0, 0, 0]], ...o }); T.kinds = () => T.log.map((l) => l[0]); return T;
}
const BOTH = (a = 'ride', b = 'ride', more = [[], []]) => [[2, 'Ann', a, ...(more[0].length ? more[0] : [0, 0, 0])], [1, 'Me', b, ...(more[1].length ? more[1] : [0, 0, 0])]];

test('a friend offers, one tap joins, and it begins on the tick the relay names, not before', () => {
  const T = table(); T.news(); assert.deepEqual(T.log[0], ['notice', 'Race, Hill', 'Ann wants you along', 'Join']); T.go(); assert.deepEqual(T.sent, [{ t: 'match_in', n: 7 }]);
  T.news({ who: BOTH('in', 'in') }); assert.match(T.match.label, /Not now · starts in 10 s/); T.news({ state: 'on', at: T.t + 60, who: BOTH() }); T.match.tick(); assert.ok(!T.kinds().includes('start')); T.t += 60; T.match.tick(); T.match.tick(); assert.deepEqual(T.log.filter((l) => l[0] === 'start'), [['start', 'race', 1]]); assert.equal(T.match.playing, 7); assert.equal(T.match.label, '');
});
test('an offer can also be taken from the crew list, and beginning something else alone takes you out of it', () => {
  const T = table(); T.news(); assert.deepEqual([T.match.open.name, T.match.open.words], ['Race', 'Ann, Hill, in 10 s']); T.match.open.act(); assert.equal(T.sent.at(-1).t, 'match_in'); T.news({ who: BOTH('in', 'in') }); assert.equal(T.match.open.note, 'Call it off'); T.t += 800; assert.equal(T.match.open, null, 'and a lobby that was never closed closes by itself'); assert.equal(T.match.label, ''); T.t -= 800;
  T.match.quit('roam'); assert.equal(T.sent.length, 1); T.match.quit('car'); assert.deepEqual(T.sent.at(-1), { t: 'match_out', n: 7 });
});
test('whoever did not join is left where they are, and a tap that comes too late says so', () => {
  const T = table(); T.news(); T.news({ state: 'on', who: [[2, 'Ann', 'ride', 0, 0, 0], [3, 'Bo', 'ride', 0, 0, 0]] }); assert.equal(T.log.at(-1)[0], 'end'); T.t += 999; T.match.tick(); assert.ok(!T.kinds().includes('start')); T.go(); assert.equal(T.sent.length, 0); assert.match(T.log.at(-1)[1], /left already/);
});
test('someone who cannot be moved in time drops out, so that nobody waits for them', () => {
  const T = table(); T.news(); T.free = false; T.news({ state: 'on', at: T.t, who: BOTH() }); T.match.tick(); assert.equal(T.sent.length, 0); T.t += 601; T.match.tick(); assert.deepEqual(T.sent, [{ t: 'match_out', n: 7 }]); T.free = true; T.match.tick(); assert.ok(!T.kinds().includes('start'));
});
test('in a race the place follows who is further down, and at the end the relay’s times decide', () => {
  const T = table(); T.news(); T.news({ state: 'on', at: T.t, who: BOTH() }); T.match.tick(); const s = { x: 100, z: 0 }, ann = { id: PEER_ID + 2, x: 60, z: 0 }; T.match.frame(s, [ann], 0.5); assert.equal(T.match.frame(s, [ann], 0.5), '1st of 2'); ann.x = 140; assert.equal(T.match.frame(s, [ann], 0.5), '2nd of 2');
  assert.equal(T.match.done({ title: 'You are down', score: 50, timeMs: 61000 }), true); assert.deepEqual(T.sent.at(-1), { t: 'match_done', n: 7, score: 50, timeMs: 61000 }); assert.match(T.log.at(-1)[2], /waiting for Ann/); T.match.quit(); assert.equal(T.sent.length, 1, 'riding on afterwards is not leaving');
  T.news({ state: 'on', at: T.t, who: BOTH() }); assert.equal(T.sent.length, 2, 'said again when the relay had not heard it'); T.news({ state: 'over', who: BOTH('done', 'done', [[10, 62000, 1], [50, 61000, 1]]) }); assert.deepEqual(T.log.at(-1), ['notice', 'You won', '1. You 1:01.0 · 2. Ann 1:02.0', 'Go again']); assert.match(T.match.last, /^Race: You won/);
  T.go(); assert.deepEqual(T.sent.at(-1), { t: 'match', mode: 'race', route: 'hill' });
});
test('leaving for something else says so once; nobody joining means alone; a bus is boarded together', () => {
  const T = table(); T.news(); T.news({ state: 'on', at: T.t, who: BOTH() }); T.match.tick(); T.match.quit(); T.match.quit(); assert.deepEqual(T.sent, [{ t: 'match_out', n: 7 }]); assert.equal(T.match.done({}), false);
  const C = table(); C.news(); C.news({ state: 'on', at: C.t, who: BOTH() }); C.match.tick(); C.up = false; assert.equal(C.match.done({ score: 1 }), false, 'offline: your own result, nobody to wait for');
  const A = table(); A.match.offer('bus_line', 'hill'); A.news({ mode: 'bus_line', by: 1, who: [[1, 'Me', 'in', 0, 0, 0]] }); assert.match(A.match.label, /Start now · 1 in/); A.match.press(); assert.equal(A.sent.at(-1).t, 'match_go'); A.news({ mode: 'bus_line', by: 1, state: 'over', why: 'alone', who: [[1, 'Me', 'in', 0, 0, 0]] }); A.free = false; A.match.tick(); assert.equal(A.log.at(-1)[0], 'toast', 'not under a clip'); A.free = true; A.match.tick(); assert.deepEqual(A.log.at(-1), ['start', 'bus_line', undefined]);
  const B = table(); B.news({ mode: 'ride' }); B.news({ mode: 'ride', state: 'on', at: B.t, who: BOTH() }); B.match.tick(); assert.deepEqual(B.log.at(-1), ['ride', 'hill']); const n = B.log.length; B.news({ mode: 'ride', state: 'over', who: BOTH() }); assert.equal(B.log.length, n, 'nothing to say about it');
});
test('the car stops filming when nobody is left to film', () => {
  const T = table(2); let wraps = 0; T.mode = { show() {}, wrap() { wraps++; } }; T.news({ mode: 'film', by: 1 }); T.news({ mode: 'film', state: 'on', at: T.t, who: BOTH() }); T.match.tick(); assert.deepEqual(T.log.at(-1), ['start', 'film_crew', 0]);
  T.news({ mode: 'film', state: 'over', team: 90000, who: BOTH('ride', 'done') }); T.news({ mode: 'film', state: 'over', team: 90000, who: BOTH('ride', 'done') }); assert.equal(wraps, 1); assert.deepEqual(T.log.at(-1), ['notice', 'That is a wrap, rank B', '90,000 points together · You filmed Me', 'Swap and film again']);
});
test('the car films the friend in the picture, by the connection, from the start until it is over', () => {
  const T = table(2), out = {}, ann = { id: PEER_ID + 1, x: 10, z: 0, y: 0, h: 0, speed: 8, state: 1, name: 'Me' }; T.mode = { show() {}, wrap() {} }; T.peers = [ann]; assert.equal(T.match.camera.filming, false); T.news({ mode: 'film', by: 1 }); T.news({ mode: 'film', state: 'on', at: T.t, who: BOTH() }); T.match.tick();
  const car = { x: 0, z: 0, y: 0, h: 0, yaw: 0, state: 1, kind: 'car' }; assert.equal(T.match.camera.filming, true); T.match.frame(car, [ann], 0.5); assert.equal(T.match.camera.subject(out), false, 'not while counting in'); T.t += 200; assert.equal(T.match.camera.subject(out), true); assert.equal(out.name, 'Me');
  ann.kind = 'bus'; assert.equal(T.match.camera.subject(out), false); ann.kind = 'skater'; T.mode.done = true; assert.equal(T.match.camera.filming, false);
  const S = table(); S.news({ mode: 'film' }); S.news({ mode: 'film', state: 'on', at: S.t, who: BOTH() }); S.match.tick(); assert.equal(S.match.camera.filming, false, 'who is filmed does not film');
});
test('results in words, seats and the start line', () => {
  const q = (id, name, state, score, timeMs) => ({ id, name, k: id - 1, state, score, timeMs });
  assert.deepEqual(verdict('car', [q(1, 'Me', 'done', 10, 9), q(2, 'Ann', 'done', 2000, 9), q(3, 'Bo', 'out', 0, 0)], 0, 1), { title: 'Ann won', words: '1. Ann 2,000 · 2. You 10 · Bo did not finish' }); assert.equal(verdict('race', [q(1, 'Me', 'out', 0, 0)], 0, 1).title, 'Nobody finished');
  assert.match(verdict('group', [q(1, 'Me', 'done', 1000, 9), q(2, 'Ann', 'done', 500, 9)], 250, 1).words, /^1,750 points together · 250 of them/); assert.equal(seatOf('film', 1), 'run'); assert.equal(seatOf('anything new', 3), 'anything new');
  assert.equal(isOver('film', [{ k: 0, state: 'ride' }, { k: 1, state: 'done' }]), true); assert.equal(isOver('race', [{ k: 0, state: 'ride' }, { k: 1, state: 'done' }]), false);
  const world = { surface: () => ({ halfW: 4, lat: 0 }) }, s = { x: 0, z: 0, h: 0 }; for (const [kind, w] of [['skater', 3.4], ['car', 2.8], ['bus', 2.4]]) { const zs = [0, 1, 2, 3, 4, 5].map((k) => lineUp(world, s, kind, { k, n: 6 }).z); assert.ok(zs.every((z) => Math.abs(z) <= w + 1e-9)); assert.ok(zs[0] < 0 && zs[5] > 0); }
});
test('nobody is held up: gone while the line was down, back after it was over, or out of the crew', () => {
  const T = table(); T.news(); T.news({ state: 'on', at: T.t, who: BOTH() }); T.match.tick(); T.up = false; T.match.quit('roam'); T.up = true; T.sent.length = 0; T.news({ state: 'on', at: T.t, who: BOTH() }); assert.deepEqual(T.sent, [{ t: 'match_out', n: 7 }]);
  const A = table(); A.news(); A.news({ state: 'on', at: A.t, who: BOTH() }); A.match.tick(); A.news({ state: 'on', at: A.t, who: BOTH('ride', 'out') }); assert.equal(A.match.done({ score: 9 }), false, 'out already: the ordinary result');
  const B = table(); B.news({ who: BOTH('in', 'in') }); assert.ok(B.match.label); B.match.news('match_none', {}); assert.equal(B.match.label, ''); assert.equal(B.match.open, null);
  const C = table(); C.news(); C.news({ state: 'on', at: C.t, who: BOTH() }); C.t += 900; C.match.tick(); assert.ok(!C.kinds().includes('start')); assert.equal(C.sent.at(-1).t, 'match_out', 'a page that slept through the start');
  const D = table(); D.news(); D.news({ state: 'on', at: D.t, who: BOTH() }); D.match.tick(); D.t += 180 + 60 * 60; D.match.done({ score: 5, timeMs: 30000 }); assert.equal(D.sent.at(-1).timeMs, 60000, 'a pause does not stop the race');
});
