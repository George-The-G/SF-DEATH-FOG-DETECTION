/* The city measured by laser, on beta only (site/v3/city/laser.js): node --test tests_js/game/laser.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { landmarkParts } from '../../site/v3/city/landmarks.js';
import { COLS, filesOf, loadLaser, loadLaserGround, parseGround, parse, parseTrees, parseWires, plantTrees, hangWires, simple, solidOf, together, unpack, wallsOf, build } from '../../site/v3/city/laser.js';
import { columns, lay, marks, parseRoads, stations } from '../../site/v3/city/laser_roads.js';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { ride } from '../../tools/game/playtest/feel.mjs';

const site = new URL('../../site/v3/', import.meta.url), text = (p) => readFileSync(new URL(p, site), 'utf8'), buf = (u) => { const b = readFileSync(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const NAME = process.env.LASER_VARIANT || '', read = async (p) => buf(new URL(p, site)), { BYTES, FILE, GROUND, GROUND_BYTES, ROADS, ROADS_BYTES, TREES, TREES_BYTES, WIRES, WIRES_BYTES } = await filesOf(read, NAME); // the city's own files, or those of a variant (beta.py)
const L = await loadLaser(read, NAME), land = await loadLaserGround(read, NAME), today = await loadWorld({ base: site, read: async (u) => buf(new URL(u)) }), data = await loadWorld({ base: site.href + '?', read: async (u) => { const p = u.slice(u.indexOf('?') + 1); return land.get(p) || read(p); } });
const beta = createWorld({ ...data, graph: { ...data.graph, passages: L.passages }, walls: L.walls() });

test('the files are the ones their names say, and small enough for the repository', () => {
  for (const [file, bytes] of [[FILE, BYTES], [TREES, TREES_BYTES], [ROADS, ROADS_BYTES], [WIRES, WIRES_BYTES], [GROUND, GROUND_BYTES]]) { const raw = gunzipSync(readFileSync(new URL(file, site))); assert.equal(raw.length, bytes); assert.ok(file.includes(createHash('sha1').update(raw).digest('hex').slice(0, 10))); assert.ok(statSync(new URL(file, site)).size < 5e6); }
});

test('a missing, cut or foreign file is refused, so that the page shows today\'s city', async () => {
  const whole = new Uint8Array(await read(FILE)), raw = gunzipSync(whole);
  await assert.rejects(loadLaser(async () => { throw new Error('404'); })); await assert.rejects(loadLaser(async () => whole.slice(0, whole.length >> 1).buffer)); await assert.rejects(loadLaser(async () => new Uint8Array(BYTES).buffer));
  assert.throws(() => parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length - 5000)));
});

test('a variant is read from its own list of files, and a wrong or missing one is refused', async () => {
  const own = await filesOf(read), asked = [], from = (s) => async (p) => { asked.push(p); if (p === 'lasercity/try/some-idea.json') { if (!s) throw new Error('404'); return new TextEncoder().encode(JSON.stringify(s)).buffer; } return read(p); };
  const V = await loadLaser(from({ ...own, squares: [2, 532], note: 'x' }), 'some-idea'); assert.equal(V.name, 'some-idea'); assert.equal(V.squares.length, (await loadLaser(read)).squares.length); assert.deepEqual(asked, ['lasercity/try/some-idea.json', own.FILE]);
  for (const s of [null, { ...own, FILE: undefined }, { ...own, BYTES: own.BYTES + 1 }, { ...own, TREES: 'https://example.com/trees.bin' }, { ...own, FILE: 'lasercity/../secret.bin' }]) await assert.rejects(loadLaser(from(s), 'some-idea'));
  await assert.rejects(loadLaser(read, '../x')); await assert.rejects(loadLaserGround(read, 'no-such-variant'));
});

test('streets and ground: the same streets as today on other heights, with the same weather, bridges on their decks, and nothing by halves', async () => {
  const a = today.graph, b = data.graph, key = (g, e) => [g.edgeStreet[e], g.edgeClass[e], g.edgeFlags[e], ...[g.polyOff[e], g.polyOff[e + 1] - 1].flatMap((p) => [Math.round(g.px[p]), Math.round(g.pz[p])]), Math.round(g.edgeLen[e])].join(), cols = (g, e) => Array.from(g.wetCol.subarray(g.wetOff[e], g.wetOff[e + 1])).join();
  assert.notEqual(today.worldId, data.worldId); assert.equal(a.nEdges, b.nEdges); assert.deepEqual([...land.keys()].filter((f) => !f.startsWith('game/data/')), []); assert.equal(land.size, 6);
  const mine = new Map(); for (let e = 0; e < b.nEdges; e++) mine.set(key(b, e), e); let found = 0, wet = 0; for (let e = 0; e < a.nEdges; e++) { const f = mine.get(key(a, e)); if (f === undefined) continue; found++; if (cols(a, e) === cols(b, f)) wet++; }
  assert.ok(found > a.nEdges * .97, `${found} of ${a.nEdges} streets found again`); assert.ok(wet > found * .999, `${wet} of ${found} with the same weather`);
  let far = 0, steep = 0, all = 0; for (let p = 0; p < b.py.length; p++) assert.ok(Number.isFinite(b.py[p]) && b.py[p] > -8 && b.py[p] < 300); for (let e = 0; e < b.nEdges; e++) for (let p = b.polyOff[e]; p < b.polyOff[e + 1] - 1; p++) { const l = Math.hypot(b.px[p + 1] - b.px[p], b.pz[p + 1] - b.pz[p]); all += l; if (l > 2 && Math.abs(b.py[p + 1] - b.py[p]) / l > .36) steep += l; }
  assert.ok(steep < all * .001, `${steep.toFixed(0)} m too steep`); for (let x = 4000; x < 14000; x += 130) for (let z = -13000; z < -1500; z += 130) if (Math.abs((data.terrain.at(x, z) || 0) - (today.terrain.at(x, z) || 0)) > 25) far++; assert.ok(far < 20, `${far} spots over 25 m from today's ground`);
  const raw = gunzipSync(readFileSync(new URL(GROUND, site))); assert.throws(() => parseGround(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length - 5000))); await assert.rejects(loadLaserGround(async () => { throw new Error('404'); })); await assert.rejects(loadLaserGround(async () => new ArrayBuffer(64)));
});

test('every part is a sound building part, inside its square or just over the edge', () => {
  let n = 0; for (const q of L.squares) for (let k = 0; k < q.parts.length; k += COLS, n++) {
    const [x, z, , w, d, h, r] = q.parts.subarray(k, k + COLS); assert.ok(w > 0 && d > 0 && w < 600 && d < 600 && h >= 0 && h + r < 340 && h + r > 0, `${x} ${z}: ${w} x ${d} x ${h} + ${r}`); assert.ok(x > q.x0 - 400 && x < q.x0 + 900 && -z > q.y0 - 400 && -z < q.y0 + 900);
  }
  assert.ok(n > 400000); assert.ok(L.squares.reduce((s, q) => s + simple(q).length / COLS, 0) < n * .6);
});

test('solids: they come out as they were packed, stand with their building, and a tall one keeps its shape far off', () => {
  // two buildings of one flat part each, 10 x 8 m, at 100, 50 and 140, 50 (pack.py), and behind them one solid on the second (pack_solids)
  const u32 = (n) => [n & 255, n >> 8 & 255, 0, 0], part = (...b) => [...u32(b.length), ...b], zz = (v) => { let n = v < 0 ? -2 * v - 1 : 2 * v; const out = []; while (n > 127) { out.push(n & 127 | 128); n >>= 7; } return [...out, n]; };
  const recipes = [...part(...zz(400), ...zz(200), 0, 20, 16, 0, 0, ...zz(160), ...zz(0), 0, 20, 16, 100, 0), ...part(1, 1), ...part(), ...part(90, 120, 0, 0), ...part()], kind = 4 + 17 * 0 + 102 * 1;
  const plain = unpack(Uint8Array.from(recipes), 2), q = unpack(Uint8Array.from([...recipes, ...part(1, 1, ...zz(12), ...zz(-7), 6, 5, 16, 20, 60, kind & 255, kind >> 8)]), 2);
  assert.equal(plain.parts.length, 2 * COLS); assert.equal(q.parts.length, 3 * COLS); assert.deepEqual([...q.parts.subarray(0, 2 * COLS)], [...plain.parts]);
  const [x, z, a, w, d, h, r, t, id] = q.parts.subarray(2 * COLS); assert.deepEqual([x, z, w, d, h, r, id], [146, -46.5, 6, 5, 10, 30, 1]); assert.ok(Math.abs(a - Math.PI / 4) < 1e-6); assert.deepEqual(solidOf(t), { share: .25, power: 2, profile: 1 });
  const far = simple(q); assert.ok([...Array(far.length / COLS).keys()].some((k) => far[k * COLS + 7] === t && far[k * COLS + 5] + far[k * COLS + 6] === 40), 'the dome is still a dome'); assert.throws(() => unpack(Uint8Array.from([...recipes, ...part(1, 9, 0, 0, 6, 5, 16, 20, 60, 0, 0)]), 2));
  const W = wallsOf([q]); assert.equal(W.nb, 3); assert.equal(W.top[2], 40); assert.ok(W.hw[2] < 3, 'the wall of a round one does not reach out to the corners of its box');
  const city = L.squares.reduce((s, sq) => { for (let k = 0; k < sq.parts.length; k += COLS) if (sq.parts[k + 7] >= 16) { s[0]++; s[solidOf(sq.parts[k + 7]).profile + 1]++; } return s; }, [0, 0, 0, 0]); assert.ok((NAME && !city[0]) || (city[0] > 5000 && city.every((v) => v > 100)), `solids in the city, by profile: ${city}`);
});

test('the lights of the three towers downtown sit on the measured towers: within 5 m of a tall part, and not far over its top', () => {
  const near = (x, z, r) => { const out = []; for (const q of L.squares) for (let k = 0; k < q.parts.length; k += COLS) { const [px, pz, a, w, d, h, r0, , id] = q.parts.subarray(k, k + COLS), dx = x - px, dz = z - pz, u = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) - w / 2, v = Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) - d / 2; if (Math.max(u, v) < r) out.push({ gap: Math.max(u, v), top: q.foot[id] + h + r0 }); } return out; };
  const lights = landmarkParts(true).dots; let n = 0;
  for (const [x, z, high, count] of [[12999, -11162.7, 250, 12], [12479.3, -11757, 200, 1], [12206.3, -12555.5, 125, 6]]) { const mine = lights.filter((d) => Math.hypot(d[0] - x, d[2] - z) < 30); assert.equal(mine.length, count);
    for (const [lx, y, lz] of mine) { const tall = near(lx, lz, 5).filter((p) => p.top > high); assert.ok(tall.length, `no tower within 5 m of the light at ${lx.toFixed(0)} ${lz.toFixed(0)}`); const top = Math.max(...tall.map((p) => p.top)); assert.ok(y < top + 3, `${y} m, over the top at ${top.toFixed(0)}`); n++; } }
  assert.equal(n, 19);
});

test('lane marks on ground freeways lie on the road, in step along it, and cover most of its lanes', () => {
  const raw = gunzipSync(readFileSync(new URL(ROADS, site))), list = parseRoads(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)).filter((R) => R.ground && !R.foot); let n = 0, solid = 0, road = 0;
  for (const R of list) {
    const laid = lay(R, beta), M = marks(R, laid); n += M.length; road += laid.reduce((s, p) => s + (p.k ? 0 : p.to - p.from), 0);
    for (const { q } of M) { assert.ok(q.flat().every(Number.isFinite)); const l = Math.hypot(q[2][0] - q[0][0], q[2][2] - q[0][2]); solid += l; assert.ok(l < 14, `${l} m long`); assert.ok(Math.abs(Math.hypot(q[1][0] - q[0][0], q[1][2] - q[0][2]) - .18) < .1); }
  }
  assert.ok(n > 10000 && solid > road, `${n} marks, ${solid.toFixed(0)} m on ${road.toFixed(0)} m of road`);
  // a straight, tilted, two-way road of 4 lanes, 40 m long: the yellow line in the middle, two solid white ones, and dashes of 3.5 m in step
  const flat = { surface: (x, z, a, b, o) => Object.assign(o, { y: -5, onRoad: false }) }, R = { lanes: 4, both: true, ground: true, s: [[0, 0, 0, -8, 8, .5, 3], [40, 0, 4, -8, 8, .5, 3]] }, M = marks(R, lay(R, flat)), mean = (m, c) => m.q.reduce((s, p) => s + p[c], 0) / 4;
  const at = (o) => M.filter((m) => Math.abs(-mean(m, 2) - o) < .01), long = (o) => at(o).reduce((s, m) => s + m.q[2][0] - m.q[0][0], 0); assert.ok(at(0).length && at(0).every((m) => m.yellow)); assert.equal(M.filter((m) => m.yellow).length, at(0).length);
  for (const o of [0, -7.2, 7.2]) assert.ok(Math.abs(long(o) - 40) < 1e-6, `solid at ${o}: ${long(o)}`); for (const o of [-3.6, 3.6]) assert.ok(Math.abs(long(o) - 14) < 1e-6, `dashes at ${o}: ${long(o)}`);
  for (const m of M) for (const [x, y, z] of m.q) assert.ok(Math.abs(y - (x * .1 - z * .05 + .1)) < 1e-6, `off the road: ${x} ${y} ${z}`);
});

test('a ground freeway keeps its height under a street bridge, and inside a hill it is not drawn', () => {
  const R = { lanes: 2, both: false, ground: true, free: true, s: [[0, 0, 0, -4, 4, 0, 3], [60, 0, 0, -4, 4, 0, 3]] }, on = (bridge, dirt) => ({ surface: (x, z, a, b, o) => { const r = x > 20 && x < 30; return Object.assign(o, { y: r ? bridge : dirt, onRoad: r }); }, terrain: { at: () => dirt } });
  const top = (w) => Math.max(...lay(R, w).flatMap(({ q }) => q.map((p) => p[1]))); assert.equal(top(on(7, -1)), 0); assert.ok(lay(R, on(.5, -1)).length < lay(R, on(7, -1)).length, 'a street at the same height is drawn instead'); assert.equal(top(on(-1, 1)), 1.25, 'and so does the ground'); assert.equal(lay(R, on(20, 20)).length, 0);
  assert.equal(Math.max(...lay({ ...R, free: false }, on(7, -1)).flatMap(({ q }) => q.map((p) => p[1]))), 7.25, 'a file without the mark is drawn as before');
});

test('trees: sound numbers, none on a street or in a wall, nearest first, and the game\'s own stay without the file', async () => {
  const raw = gunzipSync(readFileSync(new URL(TREES, site))), T = parseTrees(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), n = T.x.length; assert.ok(n > 200000 && n < 600000, `${n} trees`);
  for (const [x0, y0, a, k] of T.squares) for (let i = a; i < a + k; i++) assert.ok(T.x[i] >= x0 && T.x[i] <= x0 + 500 && -T.z[i] >= y0 && -T.z[i] <= y0 + 500 && T.h[i] > 0 && T.h[i] <= 62 && T.r[i] > 0 && T.r[i] <= 9.5, `tree ${i}`);
  const trees = plantTrees(T, beta), o = {}; let seen = 0;
  for (const [x, z] of [[9400, -7300], [9800, -9200], [12250, -11500], [6500, -8300]]) {
    const near = trees.near(x, z, 230); let last = 0; seen += near.length;
    for (const [tx, y, tz] of near) { const d = Math.hypot(tx - x, tz - z); assert.ok(d >= last - 1e-6 && d < 230); last = d; assert.ok(!beta.surface(tx, tz, 0, 0, o).onRoad, `on a street: ${tx} ${tz}`); assert.equal(o.y, y); assert.equal(beta.collide(tx, tz, .3, o).hits, 0); }
  }
  assert.ok(seen > 400, `${seen} trees near four places`);
  const bad = await loadLaser(async (p) => { if (p === TREES) throw new Error('404'); return read(p); }, NAME); await assert.rejects(bad.trees(beta));
});

test('freeways: sound ribbons, no column on a street, and room to skate under them', () => {
  const raw = gunzipSync(readFileSync(new URL(ROADS, site))), list = parseRoads(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), o = {}; let km = 0, posts = 0, under = 0, low = 0, flat = 0; const odd = []; assert.ok(list.length > 300);
  for (const R of list) {
    const at = stations(R.s); for (let i = 0; i < R.s.length; i++) {
      const q = R.s[i]; assert.ok(q.every(Number.isFinite) && q[3] < q[4] && q[4] - q[3] < 34 && Math.abs(q[5]) <= 1.3 && [0, 1, 2, 3].includes(q[6]), String(q)); const up = q[2] - beta.surface(q[0], -q[1], 0, 0, o).y; if (!R.ground && (up < -6 || up > 75) && !odd.some((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 60)) odd.push(q); if (i && !R.foot) km += Math.hypot(q[0] - R.s[i - 1][0], q[1] - R.s[i - 1][1]) / 1000;
      const [x, y, z] = at[i]((q[3] + q[4]) / 2, 0), s = beta.surface(x, z, 0, 0, o); if (s.onRoad && y > s.y + 1) { under++; if (!R.ground && y - 1.4 - s.y < 2.2) low++; }
    }
    if (R.ground) { flat++; for (const { q } of lay(R, beta)) for (const [x, y, z, g] of q) assert.ok(y > g && [x, y, z].every(Number.isFinite), `ground over the road: ${x} ${z}`); }
    for (const [x, z, y0, y1] of columns(R, beta)) { posts++; assert.ok(y1 > y0); assert.ok(!beta.surface(x, z, 0, 0, o).onRoad, `column on a street: ${x} ${z}`); }
  }
  assert.ok(flat > 200, `${flat} on the ground`); assert.ok(km > 80 && posts > 300, `${km} km, ${posts} columns`); assert.ok(odd.length <= 4, `${odd.length} places far off the ground: ${odd.map((q) => q.slice(0, 3).join(" ")).join(", ")}`); /* real ones: a ramp that dives under another, a footbridge in a cut, the cliff at the Yerba Buena tunnel */ assert.ok(low <= under * .1, `${low} of ${under} crossings are too low to skate under`); assert.throws(() => parseRoads(new ArrayBuffer(16)));
});

test('wires: sound numbers, high over the streets, and no pole on a street or in a wall', () => {
  const raw = gunzipSync(readFileSync(new URL(WIRES, site))), W = parseWires(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), over = hangWires(W, beta), o = {}; let low = 0, n = 0, poles = 0; assert.ok(W.wires.length > 20000 && W.poles.length > 3000, `${W.wires.length} ${W.poles.length}`);
  for (const w of W.wires) { assert.ok(w.every(Number.isFinite) && Math.hypot(w[3] - w[0], w[5] - w[2]) < 400, String(w)); const x = (w[0] + w[3]) / 2, z = (w[2] + w[5]) / 2; beta.surface(x, z, 0, 0, o); if (o.onRoad) { n++; if ((w[1] + w[4]) / 2 - o.y < 3.5) low++; } }
  assert.ok(low < n * .02, `${low} of ${n} wires over streets hang low`);
  for (const [x, z] of [[12000, -5000], [6000, -10500], [10000, -5000]]) for (const [px, y, pz, top] of over.near(x, z, 230).poles) { poles++; assert.ok(!beta.surface(px, pz, 0, 0, o).onRoad && top > y + 2.9); assert.equal(beta.collide(px, pz, .1, o).hits, 0); }
  assert.ok(poles > 20, `${poles} poles near three places`); assert.throws(() => parseWires(new ArrayBuffer(16)));
});

test('the middle of every street is free', () => {
  const g = data.graph, o = {}; let n = 0, hit = 0; for (let e = 0; e < g.nEdges; e++) if (!(g.edgeFlags[e] & 2)) for (let p = g.polyOff[e]; p < g.polyOff[e + 1] - 1; p++) for (const t of [0, .5]) { n++; if (beta.collide(g.px[p] + (g.px[p + 1] - g.px[p]) * t, g.pz[p] + (g.pz[p + 1] - g.pz[p]) * t, .35, o, g.py[p]).hits) hit++; }
  assert.ok(n > 100000); assert.equal(hit, 0);
});

test('a rider gets down every route, as in today\'s city', () => {
  let done = 0; for (const r of data.routes) {
    const R = makeRoute(r), points = R.px.map((x, i) => ({ x, z: R.pz[i] })), a = ride({ createBody, world: beta, points, rider: 'grip', seed: 3, maxSecs: 900 }).summary, b = ride({ createBody, world: createWorld(data), points, rider: 'grip', seed: 3, maxSecs: 900 }).summary;
    done += a.finished; assert.equal(a.finished, b.finished, `${r.id}: ${JSON.stringify(a)} but today ${JSON.stringify(b)}`);
  }
  assert.ok(done > data.routes.length / 2, `${done} of ${data.routes.length} finished`);
});

test('walls: solid from outside, and the same boxes as the picture', () => {
  const W = wallsOf(L.squares); let tried = 0; const o = {}; for (let i = 0; i < W.nb && tried < 300; i += 97) { if (W.hw[i] < 3 || W.hd[i] < 3 || L.passages.includes(i)) continue; tried++; assert.ok(beta.collide(W.x[i], W.z[i], .35, o, 1e4).hits > 0, `part ${i}`); }
  assert.ok(tried > 200);
});

test('only beta loads it, and the wall shader still has the places it changes', () => {
  assert.match(text('app.js'), /LASER = BUILT\.laser \? /); assert.match(text('app.js'), /laser: \(\) => DRAWN/); assert.equal(text('app.js').split("import('./city/laser.js')").length, 4); assert.equal(text('app.js').split('playCity()').length, 3); assert.match(text('app.js'), /const PLAYP = BETA && QP.get\('play'\) .*\n.*city: playCity\(\)/); // the third time for the playground, which only beta opens
  assert.match(text('app.js'), /LAND = BUILT\.laser \? /); assert.ok(!/laser\.js/.test(text('city/join.js') + text('index.html'))); assert.match(text('game/app.js'), /laserManifest \? await optional\(import\('\.\.\/city\/laser\.js'\)/); assert.equal(text('game/app.js').split("laser.js'").length, 2); // the game itself loads it only for a level outside the city
  const vs = text('game/render/city.js'); for (const s of ['vRoofAt = p.xz * sc.xz; vSize = sc.xzy;', 'instanceMatrix[3].xz', 'if (p.y < .5) p.y =']) assert.ok(vs.includes(s), s);
  const mat = { isShaderMaterial: true, vertexShader: 'void main(){ hs(instanceMatrix[3].xz); vRoofAt = p.xz * sc.xz; vSize = sc.xzy; }', uniforms: {}, clone() { return { ...this }; } }, m = together(mat, true);
  assert.equal(m.uniforms, mat.uniforms); assert.match(m.vertexShader, /attribute vec2 aHome[\s\S]*hs\(aHome\)[\s\S]*vTop = 1000\.;\s*\}$/);
});

const T3 = process.env.THREE_PATH;
test('squares with roof colors of their own keep them far off, the others look as before', { skip: T3 && existsSync(T3) ? false : 'needs THREE_PATH' }, async () => {
  const THREE = await import(pathToFileURL(T3).href), { build } = await import('../../site/v3/city/laser.js'), box = (id, x) => [x, 20, 0, 10, 10, 8, 0, 0, id], square = (x0, roof) => ({ x0, y0: 0, parts: [...box(0, x0 + 20), ...box(1, x0 + 60)], home: new Float32Array([x0 + 20, 0, x0 + 60, 0]), foot: new Float32Array(2), roof });
  const g = build([square(0, new Uint8Array([200, 40, 40, 0, 0, 0])), square(500, null)], { THREE }), [red, plain] = g.userData.lod, own = red.near.filter((o) => o.geometry.attributes.aRoof); assert.ok(own.length); assert.ok(plain.near.every((o) => !o.geometry.attributes.aRoof)); assert.equal(own[0].count, 2); assert.deepEqual([...own[0].geometry.attributes.aRoof.array.slice(0, 6)], [200, 40, 40, 0, 0, 0]);
  for (const t of g.userData.lod) { for (const m of t.near) m.visible = false; for (const m of t.far) m.visible = true; } const far = g.userData.lod[0].far; assert.equal(far.reduce((n, o) => n + o.count, 0), 2); const c = far[0].instanceColor.array; assert.ok(c[0] > 2 * c[1], 'red'); assert.ok(Math.abs(c[4] - c[3]) < 0.3, 'as before');
});

let THREE = null; for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) try { THREE = await import(p); break; } catch { /* not installed */ }
test('fewer corners, the same buildings: every triangle that can be seen from a side is still there, and a box needs 12 corners', { skip: !THREE && 'three is not installed (set THREE_PATH)' }, () => {
  const q = [...L.squares].sort((a, b) => b.parts.length - a.parts.length).slice(0, 1), meshes = (old) => { const g = L.build({ THREE, old }); const t = g.userData.lod.find((o) => o.q.parts.length === q[0].parts.length); return [...t.near, ...t.far]; }, now = meshes(false), was = meshes(true);
  assert.equal(now.length, was.length); let boxes = 0;
  const face = (m, i, turn) => { // one triangle, as the shader turns it, in words: its corners and its normal
    const { position: P, normal: N } = m.geometry.attributes, X = m.geometry.index; return [0, 1, 2].map((k) => { const v = X ? X.getX(i + k) : i + k; let [x, y, z, a, b, c] = [P.getX(v), P.getY(v), P.getZ(v), N.getX(v), N.getY(v), N.getZ(v)]; if (b < -.5) { b = 0; if (turn) { x = -x; z = -z; a = -a; c = -c; } } return [x, y, z, a, b, c].map((n) => (n + 0).toFixed(4).replace('-0.0000', '0.0000')).join(); }).sort().join('|'); };
  const all = (m, turns) => new Set(turns.flatMap((t) => Array.from({ length: (m.geometry.index || m.geometry.attributes.position).count / 3 }, (_, i) => face(m, i * 3, t))));
  now.forEach((m, i) => {
    const o = was[i]; assert.equal(m.count, o.count); assert.equal(o.geometry.index, null); assert.ok(m.geometry.index); assert.ok(m.geometry.attributes.position.count < o.geometry.attributes.position.count);
    const box = [...Array(m.geometry.attributes.normal.count).keys()].some((k) => m.geometry.attributes.normal.getY(k) < -.5 && !m.userData.solid); if (box) { boxes++; assert.equal(m.geometry.attributes.position.count, 12); }
    assert.deepEqual([...all(m, box ? [false, true] : [false])].sort(), [...all(o, [false])].sort());
  }); assert.ok(boxes > 0);
});

test('the game\'s own wall shader turns the two walls of a box to the camera; pitched roofs and solids keep theirs', () => {
  const src = text('game/render/city.js'), line = 'vec3 p = position, n = normal;', at = src.indexOf(line); assert.ok(at > 0, 'the line that together() looks for'); assert.equal(src.split(line).length, 2);
  const vertexShader = src.slice(src.lastIndexOf('void main(){', at), src.indexOf('`', at)); assert.ok(vertexShader.startsWith('void main(){'));
  const mat = { isShaderMaterial: true, vertexShader, uniforms: {}, clone() { return { ...this }; } }, box = together(mat).vertexShader; assert.match(box, /void turned\([\s\S]*void main\(\)\{[\s\S]*n = normal; turned\(p, n\);/); assert.ok(box.indexOf('turned(p, n);') < box.indexOf('normal.x') || !/[^t]normal\.[xz]/.test(box.slice(0, box.indexOf('turned(p, n);'))));
  for (const other of [together(mat, true), together(mat, false, true)]) assert.ok(!other.vertexShader.includes('turned('));
  assert.match(text('app.js'), /old: QP\.get\('corners'\) === 'old'/);
});
