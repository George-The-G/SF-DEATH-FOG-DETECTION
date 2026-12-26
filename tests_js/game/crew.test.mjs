/* Riding with friends on the player's side: the link, where "Go to" puts you, and when you are taken to a friend. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { takeLink, crewLink, newCrew, readCrew, keepCrew } from '../../site/v3/game/net/invite.js';
import { isParty } from '../../site/v3/game/net/protocol.js';
import { besideOf } from '../../site/v3/game/world/beside.js';
import { createCrew } from '../../site/v3/game/open/crew.js';
import { PEER_ID } from '../../site/v3/game/net/client.js';
import { loadCity } from '../../server/relay/world.mjs';

const store = () => { const m = new Map(), s = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; return () => s; };

test('the link carries the crew and nothing else about the sender', () => {
  const code = newCrew(); assert.ok(isParty(code)); assert.notEqual(code, newCrew());
  const url = crewLink('https://x.dev/v3/?beta=1&city=today&route=potrero&name=George#a', code); assert.equal(url, `https://x.dev/v3/?beta=1&crew=${code}`);
  assert.deepEqual(takeLink(new URL(url).search), { code, search: '?beta=1' }); assert.deepEqual(takeLink(`?crew=${code}`), { code, search: '' }); for (const q of ['', '?crew=', '?crew=<b>', '?crew=ab']) assert.equal(takeLink(q), null);
  const s = store(); keepCrew(s, code, 1000); assert.deepEqual(readCrew(s, 2000), { code, fresh: true }); assert.equal(readCrew(s, 1e9).fresh, false); keepCrew(s, null); assert.equal(readCrew(s).code, null); assert.equal(readCrew(() => { throw new Error('blocked'); }).code, null);
});

test('"Go to" lands a little uphill of a friend on every run, on the street, facing down to them', async () => {
  const { world, routes } = await loadCity(); let n = 0, close = 0;
  for (const r of routes.values()) for (let s = 40; s < r.length - 20; s += 45) {
    const a = r.at(s, {}), at = { x: a.x, z: a.z, h: Math.atan2(a.tz, a.tx), speed: 9 }, q = besideOf(world, at), high = (p) => world.surface(p.x, p.z, 0, 0, {}).y, far = Math.hypot(q.x - at.x, q.z - at.z); n++;
    assert.ok(far < 30, `${r.id} ${s}: ${far} m off`); assert.ok(high(q) > high(at) - 0.6, `${r.id} ${s}: below them`); assert.equal(world.collide(q.x, q.z, 0.4, {}).hits, 0); assert.ok(world.nearestRoad(q.x, q.z, 1));
    if (far > 6) { close++; assert.ok((at.x - q.x) * Math.cos(q.h) + (at.z - q.z) * Math.sin(q.h) > 0, `${r.id} ${s}: faces away`); }
  }
  assert.ok(n > 60 && close > n * 0.9, `${close} of ${n}`); assert.equal(besideOf(world, { x: 1e6, z: 1e6, h: 1 }).x, 1e6);
});

function table({ code = null, at = 0 } = {}) {
  const storage = store(), log = []; if (code) keepCrew(storage, code, at); const net = { party: { code: null, who: new Map() }, names: new Map(), spots: new Map(), joinParty(c) { net.party.code = c; log.push(['join', c]); }, askParty: (id) => log.push(['ask', id]), acceptParty: (id) => log.push(['yes', id]), where: (id) => net.spots.get(id) || null };
  const world = { nearestRoad: () => null }, menu = { showNotice: (...a) => { log.push(['notice', ...a.slice(0, 2)]); menu.go = a[3]; }, showPanel: (p) => { menu.panel = p; }, hide() {} };
  const crew = createCrew({ win: {}, menu, hud: { toast: (t) => log.push(['toast', t]) }, world, storage, go: { net: () => net, online() {}, ready: () => true, to: (q) => log.push(['to', q.x]), base: () => 'https://x.dev/' } });
  const came = (id, name, x) => { net.names.set(id, name); if (x !== undefined) net.spots.set(id, { x, z: 0, h: 0 }); net.party.who.set(id, null); crew.news('party', { came: [id], left: [] }); };
  return { crew, net, log, menu, came, storage, me: { x: 0, z: 0 } };
}
test('a link takes you to your friend by itself, once, as soon as they are on the street', () => {
  const T = table({ code: 'abcdefgh0123', at: Date.now() }); T.crew.connected(); assert.deepEqual(T.log, [['join', 'abcdefgh0123']]); T.came(4, 'Ann'); T.crew.frame(T.me, [], 0.1); assert.ok(!T.log.some((l) => l[0] === 'to'));
  T.net.spots.set(4, { x: 500, z: 0, h: 0 }); T.crew.frame(T.me, [], 0.1); T.crew.frame(T.me, [], 0.1); assert.equal(T.log.filter((l) => l[0] === 'to').length, 1); assert.equal(readCrew(T.storage).fresh, false);
  T.came(5, 'Bo', 900); T.crew.frame(T.me, [], 0.1); assert.equal(T.log.filter((l) => l[0] === 'to').length, 1); assert.ok(T.log.some((l) => l[0] === 'notice' && l[1] === 'Bo')); T.menu.go(); assert.deepEqual(T.log.findLast((l) => l[0] === 'to'), ['to', 900]);
});
test('a friend who comes late is offered, not forced on you, and coming back is no news', () => {
  const T = table({ code: 'abcdefgh0123', at: Date.now() }); T.crew.connected(); T.crew.frame(T.me, [], 60); T.came(4, 'Ann', 500); T.crew.frame(T.me, [], 0.1); assert.ok(!T.log.some((l) => l[0] === 'to')); assert.equal(T.log.filter((l) => l[0] === 'notice').length, 1);
  T.net.party.who.clear(); T.came(4, 'Ann', 500); assert.equal(T.log.filter((l) => l[0] === 'notice').length, 1);
});
test('someone who rides beside you for a moment can be asked, and not again right away', () => {
  const T = table(), p = [{ id: PEER_ID + 7, name: 'Cy', kind: 'skater', x: 5, z: 0 }]; T.crew.frame(T.me, p, 0.5); assert.equal(T.crew.near, null); T.crew.frame(T.me, p, 0.6); assert.deepEqual(T.crew.near, { id: 7, name: 'Cy' });
  T.crew.ask(); assert.equal(T.log[0][0], 'join'); assert.ok(isParty(T.log[0][1])); assert.deepEqual(T.log[1], ['ask', 7]); T.crew.frame(T.me, p, 5); assert.equal(T.crew.near, null); T.crew.frame(T.me, p, 60); T.crew.frame(T.me, p, 2); assert.ok(T.crew.near);
  T.came(7, 'Cy', 5); T.crew.frame(T.me, p, 2); T.crew.frame(T.me, p, 2); assert.equal(T.crew.near, null, 'already in the crew'); assert.ok(T.crew.has(PEER_ID + 7)); T.crew.news('party_ask', { id: 9, name: 'Di' }); T.menu.go(); assert.deepEqual(T.log.at(-1), ['yes', 9]);
});
