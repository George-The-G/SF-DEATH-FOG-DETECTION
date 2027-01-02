/* Generated levels with others (docs/game/NETWORK.md, "Levels"): a session for each level, one traffic for everybody, events with friends, and all in one car on the way back up. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { labOn, IDLE } from './online_lab.mjs';
import { loadCity, levels } from '../../server/relay/world.mjs';
import { LEVEL_ROOM } from '../../server/relay/city.mjs';
import { checkRun } from '../../server/relay/check.mjs';
import { PEER_ID } from '../../site/v3/game/net/client.js';
import { crewLink, takeLink } from '../../site/v3/game/net/invite.js';
import { levelUrl } from '../../site/v3/game/net/server.js';
import { createSwitch } from '../../site/v3/game/net/switch.js';
import { createHilltop } from '../../site/v3/game/open/hilltop.js';
import { buildPlayUrl, isOnline } from '../../site/v3/game/tracks/registry.js';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
import { TOGETHER } from '../../site/v3/game/open/gear.js';
import { seatOf, isOver, verdict } from '../../site/v3/game/modes/together.js';
import { createPath, createRider, onNewSkater } from '../../tools/game/playtest/bots.mjs';

const ids = await levels(true), level = 'jamison-creek', open = (o = {}) => loadCity({ level, walls: false, ...o });
const city = await open(), whole = await open({ walls: true }), route = [...city.routes.values()].reduce((a, r) => (r.length < a.length ? r : a)), modeOf = (id) => city.F.modes.find((m) => m.meta.id === id);
const lab = labOn({ city, load: (o) => open({ walls: true, ...o }), /* a phone has all that stops its rider, the relay does not */ mode: modeOf('roam'), route }), room = (o = {}) => lab({ more: { todStartMin: LEVEL_ROOM.todStartMin }, ...o, limit: { ...LEVEL_ROOM.limit, ...o.limit } });
const skate = (kind = 'drifter') => { const bot = onNewSkater(createRider(kind, createPath(route.px.map((x, i) => ({ x, z: route.pz[i] }))), 1)); return (g) => bot.next(g.mode.body.s); };
const cars = (d) => d.online.parts.traffic, CREW = '0123456789abcdef';
/* do they all have the same cars at the same tick, for the next two seconds? */
async function same(L, all) { const at = new Map(); let n = 0, odd = 0; for (let i = 0; i < 120; i++) { await L.run(1 / 60); for (const d of all) { const k = Math.floor((d.online.tick - 1) / 6), h = cars(d).hash(), q = at.get(k); if (!q) at.set(k, { [d.name]: h }); else { q[d.name] = h; const v = Object.values(q); if (v.length === all.length) { n++; if (v.some((x) => x !== v[0])) odd++; } } } } assert.ok(n > 10); return odd === 0; }
async function crew(L, names, o = {}) { const all = []; for (const n of names) { const d = { news: [] }; all.push(Object.assign(await L.join(n, { ...o, more: { onMatch: (_, m) => d.news.unshift(m), crowd: 8, crowds: true } }), d)); all.at(-1).online.net.joinParty(CREW); await L.run(0.5); } return all; }

test('the relay knows every level of the list, as the page loads it, and nothing that is not in it', async () => {
  assert.ok(ids.length >= 4 && ids.includes(level)); const on = await levels(); assert.ok(on.every((id) => ids.includes(id))); assert.equal(isOnline({ online: true }), true); for (const none of [null, {}, { online: 'yes' }, { online: 1 }]) assert.equal(isOnline(none), false, 'off unless it is switched on');
  for (const id of ids) assert.equal(JSON.parse(await readFile(new URL(`../../site/v3/game/tracks/${id}/meta.json`, import.meta.url), 'utf8')).online === true, on.includes(id), `${id}: page and server say the same`); assert.equal(city.data.worldId, whole.data.worldId); assert.ok(whole.data.walls); assert.ok(!city.data.walls); assert.equal(city.world.parking !== undefined, true); assert.ok(city.world.endZones.length); assert.equal(typeof cars({ online: { parts: { traffic: city.F.createTraffic({ graph: city.data.graph, session: { seed: 1 }, world: city.world }) } } }).set, 'function');
  assert.equal(levelUrl('wss://x/relay', level), `wss://x/relay?level=${level}`); assert.equal(levelUrl('', level), '');
});
test('the uphill traffic is everybody’s: whoever changes it changes it for all, and nobody else can say so', async () => {
  const L = room({ limit: { hashEvery: 60 } }), [a, b] = await crew(L, ['Ann', 'Bo']); assert.equal(cars(a).per5, 0); a.online.cars(60); await L.run(2);
  assert.deepEqual([cars(a).per5, cars(b).per5], [60, 60]); assert.ok(cars(a).debug.row.length > 5); assert.ok(await same(L, [a, b])); const c = (await crew(L, ['Cy']))[0]; assert.equal(cars(c).per5, 60, 'and whoever comes later'); assert.ok(await same(L, [a, b, c]));
  b.online.cars(0); await L.run(2); assert.equal(cars(a).per5, 0); const few = cars(a).debug.row.length; assert.ok(few < 5, `${few} left, those in sight`); const n = L.room.stats.events; b.online.net.send('CARS', { cars: 99, floor: 0, at: [] }); b.online.cars(1000); b.online.cars('x'); await L.run(1); assert.equal(L.room.stats.events, n); assert.equal(cars(a).per5, 0);
  a.begin(modeOf('car')); await L.run(1); assert.ok(cars(b).debug.row.length > 0, 'the bumper car needs some'); assert.equal(cars(b).per5, 0); const many = cars(b).debug.row.length; a.begin(modeOf('roam')); await L.run(1); assert.ok(cars(b).debug.row.length < many); assert.ok(await same(L, [a, b, c])); assert.equal(L.room.stats.resyncs, 0);
});
test('at the top of the highest level friends see each other where they are, on a board and in a car', async () => {
  let best = { y: -1e9 }; for (const id of ids) { const c = await open({ level: id }), g = c.data.graph; for (let i = 0; i < g.py.length; i++) if (g.py[i] > best.y) best = { y: g.py[i], x: g.px[i], z: g.pz[i], id, c }; } assert.ok(best.y > 1200, `${best.id} ${best.y}`);
  const top = [...best.c.routes.values()][0], high = labOn({ city: best.c, load: (o) => loadCity({ level: best.id, walls: false, ...o }), mode: modeOf('roam'), route: top }), L = high({ more: { todStartMin: LEVEL_ROOM.todStartMin }, limit: LEVEL_ROOM.limit });
  const [a, b] = await crew(L, ['Ann', 'Bo'], { newSkater: true }), seen = (d) => d.online.net.peers(d.game.tick, [])[0], put = () => [a, b].forEach((d, k) => d.game.mode.put(best.x + 2 * k, best.z, 0, 0)), right = (what, figure) => {
    for (const [d, o] of [[a, b], [b, a]]) { const p = seen(d), s = o.game.mode.body.s; assert.ok(s.y > best.y - 20, `${what}: up there, ${s.y}`); assert.ok(p, what); assert.equal(!!p.figure, figure, what); assert.ok(Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < 3, `${what}: seen at ${p.y}, is at ${s.y}`); } };
  put(); await L.run(2); right('on a board', true); for (const d of [a, b]) d.online.net.kind = 'car'; await L.run(2); right('in a car', false);
});
test('no car comes or goes in sight of anybody', async () => {
  const L = room(), [a, b] = await crew(L, ['Ann', 'Bo']); b.game.mode.put(route.at(route.length / 2, {}).x, route.at(route.length / 2, {}).z, 0, 0); await L.run(1); a.online.cars(100); for (let i = 0; i < 90 && cars(a).per5 !== 100; i++) await L.run(1 / 60); const t = cars(a), near = (d) => t.near(d.game.mode.body.s.x, d.game.mode.body.s.z, 200, []).length; assert.ok(t.debug.row.length > 10); assert.equal(near(a), 0); assert.equal(near(b), 0);
});
test('a level’s session is over soon after the last one has left', async () => {
  const L = room(), a = await L.join('Ann'), go = (d) => { d.online.leave(); L.devices.splice(L.devices.indexOf(d), 1); }; await L.run(30); go(a); await L.run(5); const b = await L.join('Bo'); assert.ok(b.online.tick > 1800, 'back after a moment: the same one'); go(b); await L.run(17); assert.ok((await L.join('Cy')).online.tick < 600);
});
test('a run with traffic is confirmed, ridden at real speeds and not otherwise', { timeout: 600000 }, async () => {
  for (const real of [true, false]) {
    const L = room({ checker: { check: async (job) => checkRun(whole, structuredClone(job)) } }), a = await L.join('Ann', { newSkater: true }); a.online.cars(20); await L.run(2);
    a.drive = skate(); a.online.parts.world.real = real; a.begin(modeOf('run')); for (let i = 0; i < 900 && !a.results.length; i++) await L.run(1); assert.equal(a.results[0].checked, real, a.results[0].why);
  }
});
test('the realistic skater’s run is confirmed on the board it was ridden on, and on no other', { timeout: 300000 }, async () => {
  const jobs = [], L = room({ checker: { check: async (job) => { jobs.push(structuredClone(job)); return checkRun(whole, job); } } }), a = await L.join('Ann', { newSkater: true, sim2: true }); await L.run(2); a.drive = skate(); a.online.parts.world.real = true; a.begin(modeOf('run'));
  const b = a.game.mode.body; b.s.stance = -1; Object.assign(b.s, TOGETHER, { kit: null }); b.setPreset('ryan_zm1'); // as app.js does online
  const bot = a.drive; a.drive = (g) => { const i = bot(g); return { ...i, intent: { leanTarget: i.steer / 127, heightTarget: i.thr > 0 ? 0.2 : 0.6 } }; }; // as the thumb gives it
  for (let i = 0; i < 900 && !a.results.length; i++) await L.run(1); assert.equal(a.results[0].checked, true, a.results[0].why); const [j] = jobs; assert.ok(j.minds.length > 0); assert.equal(checkRun(whole, { ...structuredClone(j), minds: [] }).ok, false, 'without what the thumb asked it is another ride'); assert.deepEqual([j.skater, j.preset, j.stance], [2, 'ryan_zm1', -1]);
  assert.equal(checkRun(whole, { ...structuredClone(j), preset: 'cruiser' }).ok, false); for (const preset of ['toString', 'mine', 3]) assert.match(checkRun(whole, { ...structuredClone(j), preset }).why, /board/);
});
test('a run on a board of his own is confirmed with that board and weight, and with no other', { timeout: 300000 }, async () => {
  const jobs = [], L = room({ checker: { check: async (job) => { jobs.push(structuredClone(job)); return checkRun(whole, job); } } }), a = await L.join('Ann', { newSkater: true, sim2: true }), build = freshBuild('none'); build.rear.bs.duro += 1; build.wheels.dia += 0.7; await L.run(2); a.drive = skate('grip'); a.online.parts.world.real = true;
  let lb = 0; const go = async (more = () => {}) => { a.results.length = 0; a.begin(modeOf('run')); const b = a.game.mode.body; Object.assign(b.s, TOGETHER, { kit: null }); b.setPreset(null, { build, lb }); for (let i = 0; i < 900 && !a.results.length; i++) { await L.run(1); if (i === 5) more(b); } return a.results[0]; };
  /* this simple computer rider gets caught in one bend with about every second board, whatever it is, so a few weights are tried until he comes down */
  let r, q; for (lb of [240, 235, 245, 220]) if ((r = await go())) break; assert.equal(r?.checked, true, r?.why); const [j] = jobs, other = (i, v) => { const own = [...j.own]; own[i] = v; return checkRun(whole, { ...structuredClone(j), own }); }; assert.equal(j.own[0], lb);
  assert.equal(other(0, 180).ok, false); assert.equal(checkRun(whole, { ...structuredClone(j), own: null }).ok, false); assert.match(other(0, 20).why, /reload/); assert.match(other(3, 400).why, /reload/); for (const own of ['x', {}, [240], j.own.map(String)]) assert.match(checkRun(whole, { ...structuredClone(j), own }).why, /reload/);
  for (const now of [200, 180, 220]) if ((q = await go((b) => b.setPreset(null, { build, lb: now })))) break; assert.equal(q?.checked, null, 'he changed his board on the way'); assert.equal(jobs.length, 1);
});
test('a film of the crowd is not handed in: the crowd is on this device only', { timeout: 300000 }, async () => {
  const runs = [], L = room({ checker: { check: async (job) => { runs.push(job); return checkRun(whole, job); } } }), a = await L.join('Ann', { more: { crowd: 14, crowds: true } }); a.begin(modeOf('film')); for (let i = 0; i < 400 && !a.game.mode.done; i++) await L.run(1); await L.run(2); assert.equal(a.game.mode.result.unchecked, true); assert.equal(runs.length, 0); assert.equal(a.results.length, 0);
});
test('on a level whose roads lie apart everybody has skaters to film on the road they chose, and the same cars as the others', { timeout: 300000 }, async () => {
  const far = await open({ level: 'mage-pill-18bb56' }), routes = [...far.routes.values()].filter((r) => !r.of), on = (r) => far.data.routes.find((q) => q.id === r.id), long = far.data.run; assert.equal(routes.length, 3);
  const L = labOn({ city: far, load: (o) => loadCity({ level: 'mage-pill-18bb56', walls: false, ...o }), mode: modeOf('roam'), route: routes[0] })({ more: { todStartMin: LEVEL_ROOM.todStartMin }, limit: LEVEL_ROOM.limit }), all = await crew(L, ['Ann', 'Bo', 'Cy']), seen = {};
  const begin = (d, r, mode) => { d.game.dispose(); d.game = d.online.start({ mode: modeOf(mode), route: r, on: on(r) }); };
  for (const [k, d] of all.entries()) { d.online.parts.crowd.set('medium'); begin(d, routes[k], 'film'); assert.equal(d.online.parts.crowd.full, 'medium', 'as full as it was'); } await L.run(20);
  for (const [k, d] of all.entries()) { const r = routes[k], c = d.online.parts.crowd, s = r.start; let n = 0, off = 0; for (const i of c.near(s.x, s.z, 400, [])) { const q = c.view(i, 1, {}); n++; if (r.project(q.x, q.z).d > 12) off++; } seen[r.name] = n; assert.ok(n >= 2, `${r.name}: ${n} skaters`); assert.equal(off, 0, r.name); }
  assert.ok(await same(L, all), JSON.stringify(seen)); all[0].online.cars(60); await L.run(2); assert.ok(cars(all[0]).debug.row.length > 3); assert.ok(await same(L, all)); assert.equal(L.room.stats.resyncs, 0); assert.equal(long, far.data.routes.reduce((a, r) => (r.length > a.length ? r : a)), 'the cars keep to the longest');
});
test('filming a real friend from your own board: one films, the others ride, and points come only with them in the picture', async () => {
  const L = room(), [a, b] = await crew(L, ['Ann', 'Bo'], { newSkater: true }); a.online.net.say({ t: 'match', mode: 'film_friend', route: route.id }); await L.run(1); b.online.net.say({ t: 'match_in', n: b.news[0].n }); await L.run(1.5); const m = a.news[0]; assert.equal(m.state, 'on'); assert.equal(m.who[0][1], 'Ann');
  for (const [d, k] of [[a, 0], [b, 1]]) { const bot = skate(), from = L.t + (k ? 0 : 5000); d.drive = (g) => (L.t < from ? IDLE : bot(g)); d.game.dispose(); d.game = d.online.start({ mode: modeOf(seatOf('film_friend', k)), route, match: { id: m.n, k, n: 2 } }); }
  await L.run(25); assert.ok(a.news[0].team > 0, `points ${a.news[0].team}`); assert.match(verdict('film_friend', m.who.map(([id, name], k) => ({ id, name, k, state: 'done', score: 0, timeMs: 0 })), 1000, b.online.net.player).words, /Ann filmed you/);
});
test('back up in one car: one drives, the other sits in it and is at the top with them; no pose of the passenger, who is not thrown out for it', { timeout: 300000 }, async () => {
  const L = room(), [a, b] = await crew(L, ['Ann', 'Bo']); a.online.net.say({ t: 'match', mode: 'drive_up', route: route.id }); await L.run(1); b.online.net.say({ t: 'match_in', n: b.news[0].n }); await L.run(1.5); const m = a.news[0]; assert.equal(m.state, 'on'); assert.equal(m.who[0][1], 'Ann', 'whoever took the car drives');
  a.drive = IDLE; const up = route.px.map((x, i) => ({ x, z: route.pz[i] })).reverse(), bot = createRider('drifter', createPath(up), 1), out = [];
  a.drive = (g) => { const s = g.mode.body.s, i = bot.next(s); return { steer: i.steer, thr: s.speed > 10 ? 0 : 110, btn: 0 }; }; b.drive = (g) => { const p = b.online.net.peers(g.tick, out).find((q) => q.id === PEER_ID + a.online.net.player); g.mode.show(p || null); return IDLE; };
  for (const [d, k] of [[a, 0], [b, 1]]) { d.game.dispose(); d.game = d.online.start({ mode: modeOf(seatOf('drive_up', k)), route, match: { id: m.n, k, n: 2, line: false } }); }
  await L.run(80); const p = a.game.mode.body.s, q = b.game.mode.body.s; assert.equal(a.news[0].state, 'on', 'the passenger is still in it'); assert.ok(route.length - 200 > 0 && a.game.mode.status.progress > 0.02, `driven ${a.game.mode.status.progress}`); assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 25, `${Math.hypot(p.x - q.x, p.z - q.z)} m apart`); assert.equal(b.game.mode.body.kind, 'car');
  const o = []; assert.equal(a.online.net.peers(a.game.tick, o).length, 0, 'the car is not drawn twice'); const h = b.game.mode.hash(); b.game.mode.load(b.game.mode.save()); assert.equal(b.game.mode.hash(), h);
  a.online.net.say({ t: 'match_out', n: m.n }); await L.run(1); assert.equal(b.news[0].state, 'over'); b.game.mode.wrap(); assert.equal(b.game.mode.done, true); assert.equal(isOver('drive_up', [{ k: 0, state: 'ride' }, { k: 1, state: 'out' }]), true);
});
test('a link to a level opens that level the way it is open here, and nothing about the sender', () => {
  const page = `https://x.y/v3/game.html${new URL(buildPlayUrl({ id: level }, { routeId: route.id, beta: true }), 'https://x.y/').search}&name=Ann&seed=3`, u = new URL(crewLink(page, CREW)); assert.equal(u.searchParams.get('track'), level); assert.equal(u.searchParams.get('friends'), '1'); assert.equal(u.searchParams.get('beta'), '1'); assert.equal(u.searchParams.get('name'), null); assert.equal(u.searchParams.get('seed'), null);
  const t = takeLink(u.search); assert.equal(t.code, CREW); assert.doesNotMatch(t.search, /crew/); assert.equal(new URLSearchParams(t.search).get('track'), level); assert.match(buildPlayUrl({ id: level }), /friends=1/, 'for everyone');
});
test('hours used up: it says so, you ride on alone, and it asks again only when you do', async () => {
  let dials = 0, up = false; const said = [], s = createSwitch({ always: true, dial: async () => { dials++; if (!up) throw Object.assign(new Error('used up'), { spent: true }); return { net: { up: true, names: new Map() }, leave() {} }; }, onChange: (e) => said.push(e && e.message) });
  await s.open(); assert.equal(s.state, 'spent'); assert.equal(s.label(), 'used up for today'); await s.open(); s.rest(); await s.open(); assert.equal(dials, 1); up = true; s.toggle(); await new Promise((ok) => setTimeout(ok, 5)); assert.equal(s.state, 'on'); s.spent(); assert.equal(s.session, null); assert.equal(s.state, 'spent');
});
test('the slider at the top: your own number when you are the first one there, everybody’s after that, sent only when moved', () => {
  let shared = null, panel = null; const sent = [], T = { per5: 0, set(n) { this.per5 = n; } }, menu = { showPanel: (o) => { panel = o; }, hide() {} }, go = { parts: () => ({ traffic: T }), at: () => ({ x: 0, z: 0 }), hold() {}, resume() {}, changed() {}, shared: () => shared }, h = createHilltop({ menu, go }); h.set({ traffic: 40 });
  h.apply(); assert.equal(T.per5, 40); T.per5 = 0; shared = { id: 1, alone: true, cars: (n) => sent.push(n) }; h.apply(); h.apply(); assert.deepEqual(sent, [40]); assert.equal(T.per5, 0, 'the relay says when'); T.per5 = 15; assert.match(h.label, /^15 cars/); h.open({ head: '' }); const s = panel.sections.find((q) => q.slide); assert.equal(s.slide.value, 15); assert.match(s.title, /everyone/); panel.onButton(); assert.deepEqual(sent, [40]);
  h.open({ head: '' }); panel.onSlide('traffic', 70); panel.onButton(); assert.deepEqual(sent, [40, 70]); shared = { ...shared, id: 2, alone: false }; h.apply(); assert.deepEqual(sent, [40, 70], 'others were here first');
});
