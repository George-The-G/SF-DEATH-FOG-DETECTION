/* Riding with friends on the player's side: the link, where "Go to" puts you, and when you are taken to a friend. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { takeLink, crewLink, newCrew, readCrew, keepCrew } from '../../site/v3/game/net/invite.js';
import { placesOf, placeLink, placeFor } from '../../site/v3/game/net/places.js';
import { readFileSync } from 'node:fs';
import { isParty } from '../../site/v3/game/net/protocol.js';
import { besideOf } from '../../site/v3/game/world/beside.js';
import { createCrew, findMate } from '../../site/v3/game/open/crew.js';
import { PEER_ID } from '../../site/v3/game/net/client.js';
import { loadCity } from '../../server/relay/world.mjs';
import { setUnits } from '../../site/v3/game/core/units.js';
setUnits('metric'); // the words expected here are in metres; units.test.mjs has both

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

function table({ code = null, at = 0, link = null, up = true, travel = null, win = {} } = {}) {
  const storage = store(), log = []; let t = 1e6; if (code) keepCrew(storage, code, at); const net = { player: 50, session: { seed: 1 }, party: { code: null, who: new Map() }, names: new Map(), spots: new Map(), joinParty(c) { if (c !== net.party.code) net.party.who.clear(); net.party.code = c; log.push(['join', c]); }, askParty: (id) => log.push(['ask', id]), acceptParty: (id) => log.push(['yes', id]), where: (id) => net.spots.get(id) || null, onMap: (id) => id === net.above };
  const T = { net, log, storage, up, paused: false, me: { x: 0, z: 0 }, wait: (ms) => { t += ms; }, sheet: async () => {} }, menu = T.menu = { passing: false, showNotice: (...a) => { log.push(['notice', ...a.slice(0, 2)]); menu.passing = true; menu.go = a[3]; menu.lost = a[5]; }, showPanel: (p) => { menu.panel = p; }, hide() {} };
  const crew = T.crew = createCrew({ link, now: () => t, win: { ...win, matchMedia: () => ({ matches: true }), navigator: { share: () => T.sheet() } }, menu, hud: { toast: (x) => log.push(['toast', x]) }, world: { nearestRoad: () => null }, storage, go: { net: () => (T.up ? net : null), online: () => log.push(['online']), ready: () => T.ready !== false, paused: () => T.paused, to: (q) => log.push(['to', q.x]), travel, base: () => 'https://x.dev/' } });
  /* as the relay has it: a new arrival has no place yet */
  T.came = (id, name) => { net.names.set(id, name); net.party.who.set(id, null); crew.news('party', { came: [id], left: [] }); }; T.stands = (id, x) => net.spots.set(id, { x, z: 0, h: 0 }); T.n = (k) => log.filter((l) => l[0] === k).length; T.go = (dt = 0.1, peers = []) => crew.frame(T.me, peers, dt); return T;
}
const CODE = 'abcdefgh0123';
test('a link takes you to your friend by itself, once, as soon as they are on the street', () => {
  const T = table({ code: CODE, at: Date.now() }); T.crew.connected(); assert.deepEqual(T.log, [['join', CODE]]); T.came(4, 'Ann'); T.go(); assert.equal(T.n('to'), 0);
  T.stands(4, 500); T.go(); T.go(); assert.equal(T.n('to'), 1); assert.equal(readCrew(T.storage).fresh, false); assert.equal(T.n('notice'), 0);
  T.came(5, 'Bo'); T.go(); assert.equal(T.n('notice'), 0, 'nowhere to go yet'); T.stands(5, 900); T.go(); assert.equal(T.n('to'), 1); assert.deepEqual(T.log.at(-1), ['notice', 'Bo', 'is in your crew, 900 m away']); T.menu.go(); assert.deepEqual(T.log.findLast((l) => l[0] === 'to'), ['to', 900]);
});
test('two who open the same link at once do not swap places', () => {
  const T = table({ code: CODE, at: Date.now() }); T.crew.connected(); T.came(60, 'Bo'); T.stands(60, 500); T.go(); assert.deepEqual([T.n('to'), T.n('notice')], [0, 0]); T.stands(60, 10); T.go(25); T.go(); assert.deepEqual([T.n('to'), T.n('notice')], [0, 0]);
});
test('a friend who comes late is offered, not forced on you, and coming back is no news', () => {
  const T = table({ code: CODE, at: Date.now() }); T.crew.connected(); T.go(60); T.came(4, 'Ann'); T.go(); T.stands(4, 500); T.go(); assert.deepEqual([T.n('to'), T.n('notice')], [0, 1]);
  T.menu.passing = false; T.net.party.who.clear(); T.came(4, 'Ann'); T.go(); assert.equal(T.n('notice'), 1);
});
test('a line that drops before you are taken to your friend does not lose the way', () => {
  const T = table({ code: CODE, at: Date.now() }); T.crew.connected(); T.came(4, 'Ann'); T.up = false; T.go(); T.up = true; T.net.party.who.clear(); T.crew.connected(); T.go(); T.came(4, 'Ann'); T.stands(4, 500); T.go(); assert.equal(T.n('to'), 1);
});
test('where nothing can be kept the link still counts, and turns Online on', () => {
  const T = table({ link: CODE, up: false }); T.go(); T.go(); assert.equal(T.n('online'), 1); T.up = true; T.crew.connected(); assert.deepEqual(T.log.at(-1), ['join', CODE]);
});
test('someone who rides beside you for a moment can be asked, and not again right away', () => {
  const T = table(), p = [{ id: PEER_ID + 7, name: 'Cy', kind: 'skater', x: 5, z: 0 }]; T.go(0.5, p); assert.equal(T.crew.near, null); T.go(0.6, p); assert.deepEqual(T.crew.near, { id: 7, name: 'Cy' });
  T.crew.ask(); assert.equal(T.log[0][0], 'join'); assert.ok(isParty(T.log[0][1])); assert.deepEqual(T.log[1], ['ask', 7]); T.go(5, p); assert.equal(T.crew.near, null); T.go(60, p); T.go(2, p); assert.ok(T.crew.near);
  T.came(7, 'Cy'); T.stands(7, 5); T.go(2, p); T.go(2, p); assert.equal(T.crew.near, null, 'already in the crew'); assert.ok(T.crew.has(PEER_ID + 7)); assert.equal(T.n('notice'), 0, 'they are right here');
});
test('asking someone who has just asked you is a yes', () => {
  const T = table(), p = [{ id: PEER_ID + 9, name: 'Di', kind: 'skater', x: 5, z: 0 }]; T.net.names.set(9, 'Di'); T.crew.news('party_ask', { id: 9, name: 'Di' }); T.go(2, p); T.crew.ask(); assert.deepEqual(T.log.at(-1), ['yes', 9]); assert.equal(T.crew.code, null);
});
test('an invitation waits for a pause or another notice to end, stands in the panel, and runs out', () => {
  const T = table(); T.net.names.set(9, 'Di').set(8, 'Ed'); T.menu.passing = true; T.crew.news('party_ask', { id: 9, name: 'Di' }); T.crew.news('party_ask', { id: 8, name: 'Ed' }); T.go(); assert.equal(T.n('notice'), 0); assert.equal(T.crew.label, 'Join Di');
  T.crew.show(() => {}); assert.deepEqual(T.menu.panel.sections[0].cards.map((c) => c.name), ['Di', 'Ed']); T.menu.passing = false; T.go(); assert.deepEqual(T.log.at(-1).slice(0, 2), ['notice', 'Di']); T.menu.go(); assert.deepEqual(T.log.at(-1), ['yes', 9]);
  T.wait(60e3); T.menu.passing = false; T.go(); assert.equal(T.n('notice'), 1); assert.equal(T.crew.label, 'Friends');
});
test('the crew is kept before the share sheet opens, given up if nothing was sent, and the panel keeps up', async () => {
  const T = table(); T.crew.connected(); T.paused = true; T.crew.show(() => {}); let kept = null; T.sheet = async () => { kept = readCrew(T.storage).code; throw Object.assign(new Error(), { name: 'AbortError' }); }; assert.equal(await T.crew.share(), ''); assert.ok(isParty(kept)); assert.equal(T.crew.code, null);
  T.sheet = async () => {}; assert.equal(await T.crew.share(), 'Link sent'); T.came(4, 'Ann'); assert.equal(T.menu.panel.sections[0].cards[0].name, 'Ann'); T.menu.panel.onButton('leave'); assert.equal(T.menu.panel.sections.length, 0); assert.equal(T.menu.panel.tag, 'You left the crew.'); assert.equal(readCrew(T.storage).code, null);
  const O = table({ code: CODE, up: false }); O.crew.show(() => {}); assert.match(O.menu.panel.tag, /not online/); O.menu.panel.onButton('online'); assert.equal(O.n('online'), 1);
});
test('a call to regroup: one tap comes, who is in a run hears of it afterwards, and old calls are gone', () => {
  const T = table({ code: CODE }), call = (id) => T.crew.news('regroup', { id }); T.crew.connected(); T.came(4, 'Ann'); T.stands(4, 900); T.go(); T.menu.passing = false; T.log.length = 0;
  T.ready = false; call(4); T.go(); T.wait(200e3); T.go(); assert.equal(T.n('notice'), 0); T.ready = true; T.go(); assert.deepEqual(T.log.at(-1), ['notice', 'Ann calls you', '900 m away'], 'after a long run too'); T.menu.go(); assert.equal(T.n('to'), 1); T.menu.passing = false; T.go(); assert.equal(T.n('notice'), 1, 'once');
  call(4); T.go(); assert.equal(T.n('notice'), 2); T.menu.lost(); T.menu.passing = false; T.go(); assert.equal(T.n('notice'), 3, 'other news took its place: again'); T.menu.passing = false; T.go(); assert.equal(T.n('notice'), 3, 'closed: not again');
  T.ready = false; call(4); T.wait(601e3); T.ready = true; T.go(); assert.equal(T.n('notice'), 3, 'too long ago'); T.stands(4, 20); call(4); T.go(); assert.equal(T.n('notice'), 3, 'already there'); call(9); T.go(); assert.equal(T.n('notice'), 3, 'not a friend');
  assert.deepEqual(T.crew.mates.map((q) => [q.id, q.name, q.p.x]), [[4, 'Ann', 20]]);
});
test('calling the crew: said only once the relay confirms it, and offered again when it does not', () => {
  const T = table({ code: CODE }); T.crew.connected(); T.came(4, 'Ann'); T.stands(4, 20); T.go(); T.net.regroup = () => T.log.push(['call']); T.net.up = false; assert.equal(T.crew.canCall, false); T.net.up = true; assert.equal(T.crew.canCall, true); T.log.length = 0;
  T.crew.regroup(); assert.equal(T.crew.canCall, false); assert.deepEqual(T.log, [['call']]); T.wait(4e3); T.go(); assert.match(T.log.at(-1).join(' '), /did not go out/); assert.equal(T.crew.canCall, true);
  T.crew.regroup(); T.crew.news('regroup', { id: T.net.player }); assert.match(T.log.at(-1).join(' '), /Called Ann/); assert.equal(T.crew.canCall, false); T.wait(16e3); T.go(); assert.equal(T.crew.canCall, true);
});
test('Teleport under Pause: one friend at once, several to pick from, nobody who is not on the street', () => {
  const T = table({ code: CODE }); let back = 0; T.crew.connected(); assert.equal(T.crew.teleportLabel, ''); T.came(4, 'Ann'); assert.equal(T.crew.teleportLabel, '', 'no place yet'); T.stands(4, 500); assert.equal(T.crew.teleportLabel, 'Teleport to Ann');
  T.crew.teleport(() => back++); assert.deepEqual(T.log.findLast((l) => l[0] === 'to'), ['to', 500]); assert.equal(back, 0);
  T.came(5, 'Bo'); T.stands(5, 900); assert.equal(T.crew.teleportLabel, 'Teleport to a friend'); T.crew.teleport(() => back++); assert.equal(T.n('to'), 1); assert.deepEqual(T.menu.panel.sections[0].cards.map((c) => c.name), ['Ann', 'Bo']); T.menu.panel.onPick('mate', '5'); assert.deepEqual(T.log.findLast((l) => l[0] === 'to'), ['to', 900]);
  T.net.above = 5; assert.equal(T.crew.teleportLabel, 'Teleport to Ann', 'Bo looks at the map'); T.menu.panel.onPick('mate', '5'); assert.deepEqual([T.n('to'), back], [2, 1], 'gone since the list came up: back to Pause'); T.net.spots.delete(4); T.crew.teleport(() => back++); assert.deepEqual([T.n('to'), back], [2, 2]);
});
test('a friend out of the picture is at the edge on their side, with an arrow that says which way to look', () => {
  const eye = (x, z) => ({ x, y: 0, z }), f = (x, z, px, was) => findMate(eye(x, z), { x: px, y: 0 }, was);
  assert.equal(f(2, -50, 0.1).edge, ''); let q = f(40, -5, 3); assert.equal(q.edge, 'right'); assert.ok(q.turn > 1 && q.turn < Math.PI / 2); q = f(-30, 40, 0.5); assert.equal(q.edge, 'left', 'behind, although the picture would put them in it'); assert.ok(q.turn < -Math.PI / 2);
  assert.equal(f(1, 50, 0, 'left').edge, 'left', 'dead behind it stays where it was'); assert.equal(f(-1, 50, 0, 'right').edge, 'right'); assert.equal(f(20, 50, 0, 'left').edge, 'right');
});
test('a friend who looks at the map is nobody to go to, and says so', () => {
  const T = table({ code: CODE }); T.crew.connected(); T.came(4, 'Ann'); T.stands(4, 900); T.net.above = 4; T.go(); assert.equal(T.n('notice'), 0); assert.equal(T.crew.goTo(4), false); assert.equal(T.n('to'), 0); assert.equal(T.crew.spot(4), null); assert.equal(T.crew.mates[0].map, true);
  T.crew.news('regroup', { id: 4 }); assert.equal(T.crew.caller, null); T.net.above = 0; assert.deepEqual(T.crew.caller, { id: 4, name: 'Ann' }); assert.ok(T.crew.spot(4)); assert.equal(T.crew.caller, null, 'answered');
});

/* to another level with the crew */
const LEVELS = [{ id: 'sf', name: 'San Francisco', area: '' }, { id: 'tuna-canyon', name: 'Tuna Canyon Road', area: 'Los Angeles' }], soon = () => new Promise((r) => setTimeout(r, 5));
const trips = (win = {}) => { const T = table({ code: CODE, travel: { here: 'sf', places: async () => LEVELS, open: (id, code) => T.log.push(['open', id, code]) }, win }); T.net.up = true; T.net.travel = (to) => T.log.push(['travel', to]); T.crew.connected(); T.came(4, 'Ann'); T.stands(4, 20); T.go(); T.menu.passing = false; T.log.length = 0; return T; };
test('changing the level: the crew hears of it before one leaves, with the same crew', async () => {
  const T = trips(); T.crew.show(() => {}); assert.ok(T.menu.panel.buttons.some((b) => b.id === 'level')); T.menu.panel.onButton('level'); await soon(); assert.deepEqual(T.menu.panel.sections[0].cards.map((c) => c.note), ['You are here', '']);
  T.menu.panel.onPick('level', 'tuna-canyon'); assert.equal(T.n('travel'), 1); await soon(); assert.equal(T.n('open'), 0, 'not before the relay has it'); T.crew.news('travel', { id: T.net.player, to: 'tuna-canyon' }); await soon(); assert.deepEqual(T.log.at(-1), ['open', 'tuna-canyon', CODE]);
});
test('a friend who goes to another level: one tap follows, without telling the others again', async () => {
  const T = trips(); T.ready = false; T.crew.news('travel', { id: 4, to: 'tuna-canyon' }); T.net.party.who.clear(); T.net.names.delete(4); await soon(); T.go(); assert.equal(T.n('notice'), 0, 'not in a run'); assert.equal(T.crew.label, 'Go to Tuna Canyon Road'); T.ready = true; T.go(); assert.deepEqual(T.log.at(-1), ['notice', 'Tuna Canyon Road', 'Ann went there']);
  T.menu.go(); await soon(); assert.deepEqual([T.log.at(-1), T.n('travel')], [['open', 'tuna-canyon', CODE], 0]);
  for (const to of ['sf', 'nowhere', '../x']) { const Q = trips(); Q.crew.news('travel', { id: 4, to }); await soon(); Q.go(); assert.equal(Q.n('notice'), 0, to); }
  const L = trips(); L.crew.news('travel', { id: 4, to: 'tuna-canyon' }); await soon(); L.wait(601e3); L.go(); assert.equal(L.n('notice'), 0, 'too long ago');
});
test('on a split screen the whole screen goes, and its own departure is no news there', async () => {
  const went = [], seat = { n: 2, travel: (id, tell) => went.push([id, typeof tell]), moving: () => true }, T = trips({ __seat: seat }); assert.equal(typeof seat.tell, 'function'); T.crew.news('travel', { id: 4, to: 'tuna-canyon' }); await soon(); T.go(); assert.equal(T.n('notice'), 0);
  T.crew.show(() => {}); T.menu.panel.onButton('level'); await soon(); T.menu.panel.onPick('level', 'tuna-canyon'); await soon(); assert.deepEqual([went, T.n('open')], [[['tuna-canyon', 'function']], 0]);
});
test('the places to go to: the city and every level with online play, each with a link into the same crew', () => {
  const list = placesOf(JSON.parse(readFileSync(new URL('../../site/v3/game/tracks/catalog.json', import.meta.url)))); assert.equal(list[0].id, 'sf'); assert.ok(list.length > 5 && list.every((p) => p.name && p.area && !p.name.includes('(')));
  assert.equal(placeLink('sf', CODE, 'https://x.dev/v3/game.html?track=a&beta=1'), `https://x.dev/v3/?beta=1&crew=${CODE}`);
  const u = new URL(placeLink('tuna-canyon', CODE, 'https://x.dev/v3/?beta=1')); assert.equal(u.pathname, '/v3/game.html'); assert.equal(u.searchParams.get('track'), 'tuna-canyon'); assert.equal(u.searchParams.get('friends'), '1'); assert.equal(takeLink(u.search).code, CODE);
  assert.equal(new URL(placeFor('tuna-canyon', CODE, 'https://x.dev/v3/?beta=1&feat=-sim2')).searchParams.get('feat'), '-sim2'); assert.deepEqual(placesOf({ tracks: [{ id: 'off', name: 'Off', lat: 37, lon: -122 }] }).map((p) => p.id), ['sf']);
});
test('a trip ends with its crew, and who is offline says that nobody was told', async () => {
  const T = trips(); T.crew.news('travel', { id: 4, to: 'tuna-canyon' }); await soon(); assert.equal(T.crew.label, 'Go to Tuna Canyon Road'); T.net.party.code = 'zyxwvuts9876'; T.net.party.who.clear(); T.crew.news('party', { came: [], left: [4] }); assert.equal(T.crew.label, 'Friends');
  const seat = { n: 1 }, Q = trips({ __seat: seat }); Q.net.up = false; assert.equal(await seat.tell('tuna-canyon'), false); assert.equal(Q.n('travel'), 0); Q.net.up = true; const p = seat.tell('tuna-canyon'); Q.crew.news('travel', { id: Q.net.player, to: 'tuna-canyon' }); assert.equal(await p, true);
});
