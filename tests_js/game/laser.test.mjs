/* The city measured by laser, on beta only (site/v3/city/laser.js): node --test tests_js/game/laser.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { COLS, loadLaser, parse, parseTrees, plantTrees, simple, together, wallsOf } from '../../site/v3/city/laser.js';
import { BYTES, FILE, ROADS, ROADS_BYTES, TREES, TREES_BYTES } from '../../site/v3/city/laser_files.js';
import { columns, parseRoads, stations } from '../../site/v3/city/laser_roads.js';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { ride } from '../../tools/game/playtest/feel.mjs';

const site = new URL('../../site/v3/', import.meta.url), text = (p) => readFileSync(new URL(p, site), 'utf8'), buf = (u) => { const b = readFileSync(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const read = async (p) => buf(new URL(p, site)), L = await loadLaser(read), data = await loadWorld({ base: site, read: async (u) => buf(new URL(u)) });
const beta = createWorld({ ...data, graph: { ...data.graph, passages: L.passages }, walls: L.walls() });

test('the files are the ones their names say, and small enough for the repository', () => {
  for (const [file, bytes] of [[FILE, BYTES], [TREES, TREES_BYTES], [ROADS, ROADS_BYTES]]) { const raw = gunzipSync(readFileSync(new URL(file, site))); assert.equal(raw.length, bytes); assert.ok(file.includes(createHash('sha1').update(raw).digest('hex').slice(0, 10))); assert.ok(statSync(new URL(file, site)).size < 5e6); }
});

test('a missing, cut or foreign file is refused, so that the page shows today\'s city', async () => {
  const whole = new Uint8Array(await read(FILE)), raw = gunzipSync(whole);
  await assert.rejects(loadLaser(async () => { throw new Error('404'); })); await assert.rejects(loadLaser(async () => whole.slice(0, whole.length >> 1).buffer)); await assert.rejects(loadLaser(async () => new Uint8Array(BYTES).buffer));
  assert.throws(() => parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length - 5000)));
});

test('every part is a sound building part, inside its square or just over the edge', () => {
  let n = 0; for (const q of L.squares) for (let k = 0; k < q.parts.length; k += COLS, n++) {
    const [x, z, , w, d, h, r] = q.parts.subarray(k, k + COLS); assert.ok(w > 0 && d > 0 && w < 600 && d < 600 && h >= 0 && h + r < 340 && h + r > 0, `${x} ${z}: ${w} x ${d} x ${h} + ${r}`); assert.ok(x > q.x0 - 400 && x < q.x0 + 900 && -z > q.y0 - 400 && -z < q.y0 + 900);
  }
  assert.ok(n > 400000); assert.ok(L.squares.reduce((s, q) => s + simple(q).length / COLS, 0) < n * .6);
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
  const bad = await loadLaser(async (p) => { if (p === TREES) throw new Error('404'); return read(p); }); await assert.rejects(bad.trees(beta));
});

test('freeways: sound ribbons, no column on a street, and room to skate under them', () => {
  const raw = gunzipSync(readFileSync(new URL(ROADS, site))), list = parseRoads(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), o = {}; let km = 0, posts = 0, under = 0, low = 0, odd = 0; assert.ok(list.length > 300);
  for (const R of list) {
    const at = stations(R.s); for (let i = 0; i < R.s.length; i++) {
      const q = R.s[i]; assert.ok(q.every(Number.isFinite) && q[3] < q[4] && q[4] - q[3] < 34 && Math.abs(q[5]) <= 1.3 && [0, 1, 2, 3].includes(q[6]), String(q)); const up = q[2] - beta.surface(q[0], -q[1], 0, 0, o).y; if (up < -6 || up > 75) odd++; if (i && !R.foot) km += Math.hypot(q[0] - R.s[i - 1][0], q[1] - R.s[i - 1][1]) / 1000;
      const [x, y, z] = at[i]((q[3] + q[4]) / 2, 0), s = beta.surface(x, z, 0, 0, o); if (s.onRoad && y > s.y + 1) { under++; if (y - 1.4 - s.y < 2.2) low++; }
    }
    for (const [x, z, y0, y1] of columns(R, beta)) { posts++; assert.ok(y1 > y0); assert.ok(!beta.surface(x, z, 0, 0, o).onRoad, `column on a street: ${x} ${z}`); }
  }
  assert.ok(km > 30 && posts > 300, `${km} km, ${posts} columns`); assert.ok(odd <= 2, `${odd} stations far off the ground`); assert.ok(low <= under * .1, `${low} of ${under} crossings are too low to skate under`); assert.throws(() => parseRoads(new ArrayBuffer(16)));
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
  assert.match(text('app.js'), /LASER = featOn\('lasercity', true\) \? /); assert.match(text('app.js'), /laser: \(\) => DRAWN/); assert.equal(text('app.js').split('city/laser.js').length, 2); assert.ok(!/laser\.js/.test(text('city/join.js') + text('game/app.js') + text('index.html')));
  const vs = text('game/render/city.js'); for (const s of ['vRoofAt = p.xz * sc.xz; vSize = sc.xzy;', 'instanceMatrix[3].xz', 'if (p.y < .5) p.y =']) assert.ok(vs.includes(s), s);
  const mat = { isShaderMaterial: true, vertexShader: 'void main(){ hs(instanceMatrix[3].xz); vRoofAt = p.xz * sc.xz; vSize = sc.xzy; }', uniforms: {}, clone() { return { ...this }; } }, m = together(mat, true);
  assert.equal(m.uniforms, mat.uniforms); assert.match(m.vertexShader, /attribute vec2 aHome[\s\S]*hs\(aHome\)[\s\S]*vTop = 1000\.;\s*\}$/);
});
