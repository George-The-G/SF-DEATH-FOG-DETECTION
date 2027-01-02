/* Roads that others ask for: the list in a link (overworld_asked.js), marking them (overworld_ask.js), and what George's tool makes of them (overworld_inbox.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { alike, fileText, findLists, heading, lineText, likest, measured, pack, plain, read, streetView, textLine, thinned, together, unpack } from '../../site/v3/overworld_asked.js';
import { settle } from '../../site/v3/overworld_ask.js';
import { judge, judgeAll, orderOf, stepsOf } from '../../site/v3/overworld_inbox.js';
import { between, inkOf, latOf, lonOf, mercX, mercY, metresOf } from '../../site/v3/overworld_heights.js';

const M = 1 / 110574, line = (from, to, x = 0) => Array.from({ length: 41 }, (_, i) => [37 - (from + (to - from) * i / 40) * M, -122 + x * M / Math.cos(37 * Math.PI / 180) + Math.sin(i) * 1e-5]); // straight south, metres from its top, x metres east
const asked = (l, more = {}) => ({ name: 'Mine', note: '', points: [{ at: l[0], name: 'Gate', stop: false, way: false }, { at: l[20], name: 'Bend', stop: true, way: false }, { at: l.at(-1), name: '', stop: false, way: false }], line: l, length: measured(l).at(-1)[3], drop: 120, ...more });
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b}`);

test('a list comes back out of its link, its file and a pasted message', async () => {
  const list = { by: 'Ana "A" <b>', note: 'Früh am Morgen 🛹', roads: [asked(line(0, 3000)), asked(line(0, 900, 5000), { name: 'Other' })] }, code = await pack(list);
  assert.match(code, /^z[\w-]+$/); const got = await unpack(code);
  assert.deepEqual([got.by, got.note, got.roads.length, got.roads[0].points.map((p) => [p.name, p.stop])], [list.by, list.note, 2, [['Gate', false], ['Bend', true], ['', false]]]);
  assert.equal(alike(got.roads[0].line, list.roads[0].line).kind, 'same');
  const text = `Hi! https://x.dev/v3/request.html#r=${code} and again https://x.dev/v3/request.html#r=${code}, thanks`;
  assert.equal((await findLists(text)).lists.length, 1, 'the same link twice is one list'); assert.equal((await findLists(fileText(list))).lists[0].roads[1].name, 'Other');
  assert.match((await findLists('hello')).bad[0], /no list/); assert.match((await findLists(`#r=${code.slice(0, 40)}`)).bad[0], /not complete/);
});

test('a line that is not that of its points, or far too long, is dropped', () => {
  const l = line(0, 3000), sent = (pts, ln) => read({ v: 1, r: [{ n: 'x', p: pts.map((p) => [...p, 0, '']), l: lineText(ln) }] }).roads[0].line.length;
  assert.ok(sent([l[0], l.at(-1)], l) > 1); assert.equal(sent([l[0], line(0, 4000).at(-1)], l), 0); assert.equal(sent([l[0], l.at(-1)], line(0, 3000, 900)), 0);
  assert.equal(read({ v: 1, r: [{ p: [[...l[0], 0, ''], [...line(0, 3000, 900)[20], 2, ''], [...l.at(-1), 0, '']], l: lineText(l) }] }).roads[0].line.length, 0, 'nor one that leaves out where it was sent through');
  const many = read({ v: 1, r: Array.from({ length: 20 }, () => ({ p: [[...line(0, 40000)[0], 0, ''], [...line(0, 40000).at(-1), 0, '']], l: lineText(line(0, 40000)) })) }).roads.filter((r) => r.line.length); assert.equal(many.length, 7, 'and a list has 300 km of lines at most');
  const zig = Array.from({ length: 40 }, (_, i) => [37 + (i % 2), -122]); assert.equal(sent([zig[0], zig.at(-1)], zig), 0);
});

test('ten long roads stay a link that messengers take', async () => {
  const wiggle = (k) => Array.from({ length: 600 }, (_, i) => [37 + k * 0.1 - i * 15 * M, -122 + Math.sin(i / 9 + k) * 0.0011 + Math.sin(i / 31) * 0.002]);
  const code = await pack({ by: 'Ana', note: '', roads: Array.from({ length: 10 }, (_, k) => asked(wiggle(k))) }); assert.ok(code.length < 8000, `${code.length} characters`);
});

test('what a stranger sends is cut down to plain numbers and text', async () => {
  const evil = { v: 1, b: 'a\u202Eb\nc\u0000', n: 5, r: [{ n: '<img src=x onerror=alert(1)>'.repeat(9), p: [[37, -122, 1, {}], [999, 0], ['37', '-122'], [37.01, -122, 3, 'x'], [37.02, -122, 1, 'y']], l: '\u0001zz', m: Infinity, d: 'NaN', __proto__: { x: 1 }, extra: 1 }, { p: [[1, 2]] }, null] };
  const got = read(evil), r = got.roads[0]; assert.equal(got.by, 'a b c'); assert.equal(got.note, ''); assert.equal(got.roads.length, 1); assert.equal([...r.name].length <= 80, true);
  assert.deepEqual([r.points.length, r.points[0].stop, r.points[1].stop, r.points[1].way, r.line, r.length, r.drop], [3, false, true, true, [], 0, 0]);
  assert.throws(() => read({ v: 2, r: [] }), /newer/); assert.throws(() => read([]), /not a list/); assert.throws(() => read({ v: 1, r: [] }), /no road/);
  assert.equal(read({ v: 1, r: Array.from({ length: 500 }, () => ({ p: Array.from({ length: 50 }, (_, i) => [37 - i / 1000, -122, 1, '']) })) }).roads.length, 40); assert.equal(plain('  a  b '), 'a b');
  const bomb = new Response(new Blob([new Uint8Array(5e6)]).stream().pipeThrough(new CompressionStream('deflate-raw'))); await assert.rejects(unpack(`z${Buffer.from(await bomb.arrayBuffer()).toString('base64url')}`), /too large/);
});

test('Street View is only a link to Google, and nothing of it is loaded', async () => {
  assert.equal(streetView([37.1, -122.2], 90), 'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=37.100000%2C-122.200000&heading=90');
  assert.deepEqual([heading([37, -122], [38, -122]), heading([37, -122], [37, -121]), heading([37, -122], [36, -122])], [0, 90, 180]);
  for (const f of ['overworld_ask.js', 'overworld_asked.js', 'overworld_inbox.js']) { const js = await readFile(new URL(`../../site/v3/${f}`, import.meta.url), 'utf8'); assert.ok(!/<iframe|maps\.googleapis|streetviewpixels|<img/.test(js), f); for (const a of js.match(/<a [^>]*target="_blank"[^>]*>/g) || []) assert.match(a, /noopener noreferrer/); }
  for (const f of ['request.html', 'overworld_ask.js']) assert.ok(!/Death ?Fog/i.test((await readFile(new URL(`../../site/v3/${f}`, import.meta.url), 'utf8')).replace(/deathfog-beta/g, '')), `${f} does not name the game`);
});

test('a line as text and thinned stays the same road', () => {
  const l = line(0, 4000), t = textLine(lineText(l)); assert.equal(t.length, l.length); near(t[20][0], l[20][0], 1e-5); assert.ok(thinned(l, 3).length < l.length); assert.equal(alike(thinned(l, 8), l).kind, 'same'); assert.deepEqual(textLine('~'), []);
});

test('how a road lies to one that is there', () => {
  const have = line(0, 5000), kind = (l) => alike(l, have).kind;
  assert.deepEqual([kind(line(100, 4950, 8)), kind(line(1000, 3000)), kind(line(-3000, 6000)), kind(line(3000, 9000)), kind(line(0, 5000, 200)), kind(line(0, 5000, 3000))], ['same', 'part', 'longer', 'shares', 'near', 'new']);
  assert.equal(alike(have.slice().reverse(), have).up, true); near(alike(line(3000, 9000), have).metres, 2000, 120);
  assert.equal(alike(line(0, 10700), line(0, 10000)).kind, 'longer', '700 m more is not the same road'); assert.equal(alike(line(0, 10000), line(0, 10700)).kind, 'part'); assert.equal(alike(line(-600, 9400), line(0, 10000)).kind, 'shares');
  const across = Array.from({ length: 41 }, (_, i) => [37 - 2500 * M, -122.02 + i * 0.001]); assert.equal(alike(across, have).kind, 'near', 'a crossing is not the same road');
  assert.equal(likest(line(0, 5000), [{ line: line(4000, 9000), n: 1 }, { line: have, n: 2 }]).of.n, 2, 'the most alike');
});

test('real levels: none is another, and each is itself', async () => {
  const cat = JSON.parse(await readFile(new URL('../../site/v3/game/tracks/catalog.json', import.meta.url), 'utf8')).tracks.filter((t) => t.path_ll?.length > 1); assert.ok(cat.length > 5);
  for (const a of cat) for (const b of cat) assert.equal(alike(a.path_ll, b.path_ll).kind === 'same', a === b, `${a.id} and ${b.id}`);
});

test('a suggestion for each way two roads can meet', () => {
  const levels = [{ id: 'hill', name: 'Hill', road: 'hill-run', roadName: 'Hill', line: line(0, 5000) }], best = (l, more) => judge({ key: 'a', ...asked(l, more) }, levels).best;
  assert.equal(best(line(0, 5000)), 'marks:hill/hill-run'); assert.equal(best(line(0, 5000), { points: asked(line(0, 5000)).points.filter((p) => !p.stop) }), 'leave'); assert.equal(best(line(1000, 3000)), 'stops:hill/hill-run');
  assert.equal(best(line(-3000, 6000)), 'longer:hill/hill-run'); assert.equal(best(line(3000, 9000)), 'road:hill'); assert.equal(best(line(0, 5000, 200)), 'new'); assert.equal(best(line(0, 5000, 9000)), 'new'); assert.equal(best(line(0, 5000).reverse()), 'leave');
  assert.equal(judge({ key: 'a', ...asked(line(-3000, 6000)) }, levels, [], new Set(['hill/hill-run'])).best, 'road:hill', 'a road is made longer once');
  const city = line(0, 1500).map(([la, lo]) => [la + 0.76, lo - 0.44]); assert.equal(best(city), 'leave'); assert.match(judge({ key: 'a', ...asked(city) }, levels).say.join(), /San Francisco/);
  const first = { key: 'b', by: 'Ana', joins: true, ...asked(line(0, 3000, 9000), { name: 'First' }) }, j = judge({ key: 'a', ...asked(line(2000, 6000, 9000)) }, levels, [first]); assert.equal(j.best, 'with:b'); assert.match(j.say.join(), /First from Ana/);
  assert.equal(judge({ key: 'a', ...asked(line(0, 3000, 9000)) }, levels, [first]).best, 'leave'); assert.match(judge({ key: 'a', ...asked(line(0, 900)), line: [] }, levels).say[0], /not compared/);
});

test('the chosen roads become steps for the build list', () => {
  const r = (key, l) => ({ key, ...asked(l, { name: key }) }), roads = [r('a', line(0, 3000)), r('b', line(2000, 6000)), r('c', line(0, 900)), r('d', line(0, 900)), r('e', line(0, 800))], pick = { a: 'new', b: 'with:a', c: 'stops:hill/run', d: 'leave', e: 'with:d' };
  const s = stepsOf(roads, (k) => pick[k]); assert.deepEqual(s.map((q) => q.keys), [['a', 'b'], ['c'], ['e']], 'one that goes with a road left out is its own level');
  assert.equal(s[0].body.more[0].name, 'b'); assert.deepEqual(s[0].body.spots.map((q) => q.name), ['Bend']); assert.deepEqual(s[1].body.spots.map((q) => q.name), ['Gate', 'Bend', 'Bottom of c']); assert.equal(s[1].body.road, 'run');
  assert.deepEqual(orderOf({ ...roads[0], points: roads[0].points.map((p) => ({ ...p, way: p.stop })) }).waypoints.length, 3);
  assert.doesNotThrow(() => stepsOf(roads.slice(0, 2), (k) => ({ a: 'with:b', b: 'with:a' })[k]));
});

test('checkpoints follow the road when it changes', () => {
  const l = line(0, 3000), p = (at, more) => ({ at, name: '', stop: true, way: false, ...more }), east = (at, m) => [at[0], at[1] + m * M];
  const got = settle([p(east(l[0], 20), { stop: false }), p(east(l[30], 20)), p(l[10]), p(east(l[15], 900)), p(l.at(-1), { stop: false })], l);
  assert.deepEqual(got.slice(1, -1).map((q) => !!q.off), [false, true, false]); assert.deepEqual(got[0].at, l[0]); near(got[3].at[1], l[30][1], 2e-5);
});

test('parallel streets belong in one level, as long as they fit', () => {
  const street = (x, long = 1500) => line(0, long, x); assert.deepEqual(together([street(0), street(9000), street(150), street(300)]), [[0, 2, 3], [1]]);
  assert.deepEqual(together([street(0), street(800), street(400)]), [[0, 1, 2]], 'also through one between them'); assert.deepEqual(together([street(0), []]), [[0], [1]]);
  assert.deepEqual(together([street(0, 15000), street(150, 15000)]), [[0], [1]], 'not 30 km of road'); assert.equal(together(Array.from({ length: 24 }, (_, i) => street(i * 100, 900)))[0].length, 21, 'nor more roads than a level takes');
});

test('a road near one that is asked for too is suggested for the same level', () => {
  const levels = [{ id: 'hill', name: 'Hill', road: 'hill-run', roadName: 'Hill', line: line(0, 5000) }], far = { key: 'a', ...asked(line(0, 1500, 9200)) }, mate = { key: 'b', by: 'Ana', joins: true, ...asked(line(0, 1500, 9000), { name: 'First' }) };
  let j = judge(far, levels, [mate], new Set(), mate); assert.equal(j.best, 'with:b'); assert.match(j.say.join(), /close to First from Ana/); assert.equal(j.does.filter((d) => d[0] === 'with:b').length, 1); assert.equal(judge(far, levels, [mate]).best, 'new', 'not when they do not fit');
  j = judge({ key: 'a', ...asked(line(0, 1500, 200)) }, levels, [], new Set(), { ...mate, joins: false, into: { id: 'hill', name: 'Hill' } }); assert.equal(j.best, 'road:hill'); assert.equal(j.does.filter((d) => d[0] === 'road:hill').length, 1);
  assert.equal(judge({ key: 'a', ...asked(line(0, 5000)) }, levels, [], new Set(), mate).best, 'marks:hill/hill-run', 'a road that is there already stays that');
});

test('heights, places, and the roads and names out of the topographic map', () => {
  near(latOf(mercY(37.3)), 37.3, 1e-9); near(lonOf(mercX(-121.6)), -121.6, 1e-9);
  const h = metresOf([128, 0, 128, 255, 131, 232, 0, 255, 0, 0, 0, 255, 128, 100, 0, 255]); assert.deepEqual([...h], [0.5, 1000, -90, 100]); near(between(h, 0.5, 0.5, 2), (0.5 + 1000 - 90 + 100) / 4, 1e-3); near(between(h, 1, 0, 2), 1000, 1e-3);
  const n = 32, px = new Uint8Array(n * n * 4).fill(240), put = (y, c) => { for (let x = 0; x < n; x++) px.set(c, (y * n + x) * 4); }; put(8, [90, 70, 75]); put(24, [200, 150, 90]); const ink = inkOf(px, n), at = (y) => ink[(y * n + 16) * 4];
  assert.ok(at(8) > 240, 'a road'); assert.equal(at(24), 0, 'no contour line'); assert.equal(at(16), 0, 'no land'); assert.ok(ink[(9 * n + 16) * 4 + 1] > 60, 'dark beside the road');
});

test('the map over real hills is for asking only, and its lists stay readable', async () => {
  const js = await readFile(new URL('../../site/v3/overworld.js', import.meta.url), 'utf8'), html = await readFile(new URL('../../site/v3/overworld.html', import.meta.url), 'utf8');
  assert.match(html, /data-layer="relief" hidden/, 'hidden for players, who are never told road names'); assert.equal(js.match(/layer\('relief'\)\.hidden = false/g)?.length, 1); assert.ok(js.indexOf("layer('relief').hidden = false") > js.indexOf('async function askRoads'));
});

test('the suggestions for a whole list fit into levels', () => {
  const levels = [{ id: 'hill', name: 'Hill', road: 'hill-run', roadName: 'Hill', line: line(0, 5000) }], all = (lines, picks = {}, lv = []) => { const roads = lines.map((l, i) => ({ key: `k${i}`, choice: picks[i], ...asked(l, { name: `R${i}` }) })), { seen, chosen } = judgeAll(roads, lv); return { seen, best: roads.map((r) => chosen(r.key)), sizes: stepsOf(roads, chosen).filter((s) => s.url === '/api/batch').map((s) => s.keys.length) }; };
  const forked = Array.from({ length: 24 }, (_, i) => [...line(0, 400), ...line(400, 900, 60 + i * 45)]); assert.deepEqual(all(forked).sizes, [21, 3], 'roads that share a stretch, no more than a level takes');
  assert.deepEqual(all(Array.from({ length: 24 }, (_, i) => line(0, 900, i * 100))).sizes, [21, 3]);
  const beside = [line(0, 900, 200), line(0, 5000), line(0, 900, -200)]; let j = all(beside, {}, levels); assert.deepEqual(j.best, ['road:hill', 'marks:hill/hill-run', 'road:hill'], 'beside one that is there, wherever in the list that is'); assert.match(j.seen.get('k0').say.join(), /is in the level Hill/);
  assert.deepEqual(all(beside, { 1: 'leave' }, levels).best, ['new', 'leave', 'with:k0']); assert.deepEqual(all([beside[0], beside[2]], {}, levels).best, ['new', 'with:k0']);
});
