import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { createTrees, CROWN_AT, FEET, guessKind, KINDS, LUSH, modelOf, packStand, QUALITY, RISE, ROOM, WIDEN, readStand, standing } from '../../site/v3/game/render/trees.js';
import { STAND, STAND_BYTES, STAND_FOR } from '../../site/v3/city/stand_files.js';
import { loadWorld } from '../../site/v3/game/world/index.js';
import * as own from '../../site/v3/city/laser_files.js';

const THREE = process.env.THREE_PATH ? await import(pathToFileURL(process.env.THREE_PATH)) : null, skip = !THREE && 'THREE_PATH not set', EX = 1.5, HOLD = 190; // HOLD: of quality 'low'

/** 6,000 trees on 2 x 2 km, on flat ground, every ninth in the way of something. */
function wood(n = 6000, crowd = 60) {
  let s = 7; const rnd = () => ((s = Math.imul(s, 48271) & 0x7fffffff) / 0x7fffffff), T = { x: [], z: [], h: [], r: [] };
  for (let i = 0; i < n; i++) { T.x.push(rnd() * 2000); T.z.push(rnd() * 2000); T.h.push(2 + rnd() ** 3 * 40); T.r.push(1 + rnd() * 5); }
  return { list: T, spot: (i) => (i % 9 ? [T.x[i], 10, T.z[i], T.h[i], T.r[i]] : null), kind: (i) => (i % 3 ? undefined : i % KINDS.length), crowd: () => crowd, street: (x) => Math.abs(x - 1000) };
}
const run = (steps) => { let s; do s = steps.next(); while (!s.done); return s.value; };
/** What the shader's grown() needs of tree k of a square: the distance at which it is gone. */
const goes = (c, k) => { const [, , , h] = c.aTree.array.subarray(k * 4, k * 4 + 4), r = c.aMore.array[k * 4] / 25; return HOLD * Math.sqrt(r * h * EX) / Math.sqrt((c.aMore.array[k * 4 + 3] + 1) / 256); };
const squares = (G) => G.group.children.filter((c) => c.name === 'trees'), settle = (G, eye, clock) => { for (let i = 0; i < 4000; i++) { clock.t += .1; if (!G.update(eye)) return; } assert.fail('never finished'); };

test('the file of standing trees belongs to the city it is used with', () => {
  assert.deepEqual(STAND_FOR, [own.FILE, own.GROUND, own.TREES], 'the city is new: run spikes/pointcloud/trees_stand.mjs again');
  const raw = gunzipSync(readFileSync(new URL(`../../site/v3/${STAND}`, import.meta.url))); assert.equal(raw.length, STAND_BYTES);
  const S = readStand(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)); assert.ok(S.n > 250000);
  const seen = new Set(S.kind); assert.deepEqual([...seen].sort((a, b) => a - b), KINDS.slice(0, 9).map((_, k) => k), 'the city has its own nine kinds; the rest grow on levels outside it'); assert.ok(S.h.every((h) => h > 0 && h < 64)); assert.ok(S.r.every((r) => r > 0 && r <= 10.2));
});

test('packing and reading keeps every tree in its place', () => {
  const S = run(standing(wood())); for (let i = 0; i < S.n; i++) { S.x[i] = 2000 + S.x[i] * 8; S.z[i] = -17000 + S.z[i] * 8; } // over the whole square that fits
  const P = readStand(packStand(S).buffer); assert.equal(P.n, S.n);
  const at = new Map(); for (let i = 0; i < P.n; i++) at.set(`${P.x[i]} ${P.z[i]}`, i);
  for (let i = 0; i < S.n; i++) { const j = at.get(`${Math.round(S.x[i] * 4) / 4} ${Math.round(S.z[i] * 4) / 4}`); assert.notEqual(j, undefined); assert.equal(P.kind[j], S.kind[i]); assert.equal(P.wood[j], S.wood[i]); assert.equal(P.room[j], S.room[i]); assert.ok(Math.abs(P.y[j] - S.y[i]) < .06); assert.ok(Math.abs(P.h[j] - S.h[i]) < .13); assert.ok(Math.abs(P.r[j] - S.r[i]) < .021); }
  S.z[5] = 0; assert.throws(() => packStand(S), /outside/); S.z[5] = -9000;
  assert.throws(() => readStand(new Uint8Array(50).buffer)); assert.throws(() => readStand(packStand(S).slice(0, 900).buffer));
});

test('a guess is a kind, and the same one every time', () => {
  for (let i = 0; i < 3000; i++) { const a = [i * 7.5, -i * 3, 1 + i % 50, 1 + i % 9, i % 90], k = guessKind(...a); assert.ok(k >= 0 && k < KINDS.length); assert.equal(k, guessKind(...a)); }
});

test('from any height, no tree is left out before it has shrunk to nothing', { skip }, () => {
  const parent = new THREE.Group(), clock = { t: 100 }, G = createTrees({ THREE, parent, world: { trees: wood() }, quality: 'low', now: () => clock.t }), eye = { x: 200, y: 20, z: 1000 }; settle(G, eye, clock);
  let drawn = 0, all = 0; assert.equal(squares(G).reduce((n, c) => n + c.geometry.attributes.aTree.count, 0), run(standing(wood())).n);
  for (let i = 0; i < 120; i++) { // out of the wood, up to 6 km
    eye.x = 200 + i * 30; eye.y = 20 + i ** 2 * .42; clock.t += .02; G.update(eye);
    for (const m of squares(G)) { const c = m.geometry.attributes, n = m.visible ? m.geometry.instanceCount : 0, A = c.aTree.array; drawn += n; all += c.aTree.count; for (let k = n; k < c.aTree.count; k++) { const d = Math.hypot(A[k * 4] - eye.x, A[k * 4 + 1] - eye.y, A[k * 4 + 2] - eye.z); assert.ok(d > goes(c, k) * .999, `tree ${k} is missing at ${d.toFixed(0)} m, ${eye.y.toFixed(0)} m up`); } }
  }
  assert.ok(drawn < all * .8, 'from far away fewer are drawn'); G.dispose(); assert.equal(parent.children.length, 0);
});

test('undergrowth stands in woods only, never on a street', { skip }, () => {
  const world = (crowd) => ({ trees: wood(9000, crowd), surface: (x, z, a, b, out) => { out.y = 10; out.onRoad = x > 1000; }, collide: () => ({ hits: 0 }) }), eye = { x: 1000, y: 20, z: 1000 };
  const low = (crowd) => { const clock = { t: 5 }, G = createTrees({ THREE, parent: new THREE.Group(), world: world(crowd), quality: 'high', now: () => clock.t }); settle(G, eye, clock); return G.group.children.filter((c) => /-low$/.test(c.name) && c.visible).flatMap((c) => Array.from({ length: c.geometry.instanceCount }, (_, k) => c.geometry.attributes.aTree.array[k * 4])); };
  const X = low(60); assert.ok(X.length > 50); assert.ok(X.every((x) => x <= 1000)); assert.equal(low(5).length, 0);
});

test('a page that stays open for hours keeps its trees, and stops asking for pictures', { skip }, (ctx) => {
  let ms = 9.99e6; ctx.mock.method(performance, 'now', () => (ms += .01)); // the default clock, past 10,000 s
  const G = createTrees({ THREE, parent: new THREE.Group(), world: { trees: wood(800) }, quality: 'low' }), eye = { x: 1000, y: 20, z: 1000 }; for (let i = 0; i < 400; i++) { ms += 16; G.update(eye); }
  ms += 60000; assert.equal(G.update(eye), false); assert.ok(squares(G).reduce((n, c) => n + (c.visible ? c.geometry.instanceCount : 0), 0) > 100); G.dispose();
});

test('beside the thickest wood of the city, near trees never fall back to the plain body', () => {
  const raw = gunzipSync(readFileSync(new URL(`../../site/v3/${STAND}`, import.meta.url))), S = readStand(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  for (const { plain, most } of Object.values(QUALITY)) { // with too many trees around, the change to the plain body moves closer: up to 31 m on a phone, once
    const C = plain + 12, M = new Map(), key = (a, b) => a * 100003 + b; for (let i = 0; i < S.n; i++) { const k = key(Math.floor(S.x[i] / C), Math.floor(S.z[i] / C)); let l = M.get(k); if (!l) M.set(k, l = []); l.push(i); }
    for (let q = 0; q < S.n; q += 97) { const x = S.x[q], z = S.z[q], a = Math.floor(x / C), b = Math.floor(z / C); let n = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of M.get(key(a + i, b + j)) || []) if ((S.x[t] - x) ** 2 + (S.z[t] - z) ** 2 < C * C) n++; assert.ok(n <= most, `${n} trees within ${C} m of ${x}, ${z}`); }
  }
});

test('a tree that grows to fill its wood stays a speck: never large near a street', () => {
  const { hold } = QUALITY.low; // the shader's grown(), for the tree that stays longest and any other
  for (const size of [1, 3, 8, 16, 24]) for (const rank of [0, 1, 20, 255]) for (let far = 1; far < 1 / Math.sqrt((rank + 1) / 256); far *= 1.1) {
    const d = far * hold * size, w = 2 * size * LUSH * far ** WIDEN, h = size * far ** RISE; assert.ok(w / d < .02 && h / d < .02, `${w.toFixed(0)} m wide at ${d.toFixed(0)} m`); // 0.02: about 1 degree
  }
  assert.ok(hold * 1 >= 190, 'and nearer than this nothing grows at all');
});

test('plain trees have a trunk at every distance', { skip }, () => {
  const clock = { t: 5 }, G = createTrees({ THREE, parent: new THREE.Group(), world: { trees: wood(3000) }, quality: 'low', now: () => clock.t }), eye = { x: 0, y: 20, z: 0 }; settle(G, eye, clock);
  const rings = (g) => new Set(Array.from(g.attributes.position.array).filter((_, i) => i % 3 === 1)), models = new Set(); for (const c of squares(G)) if (c.visible) { models.add(c.material.name); assert.ok(rings(c.geometry).has(-1) && rings(c.geometry).has(-2)); } assert.equal(models.size, 2); G.dispose();
});

test('a tree of a wood knows how much room it has to the next street, and no more than that', () => {
  const S = run(standing(wood())), seen = new Set(); for (let i = 0; i < S.n; i++) if (S.wood[i]) { const d = Math.abs(S.x[i] - 1000), k = S.room[i]; seen.add(k); assert.ok(d >= ROOM[k] && (k === ROOM.length - 1 || d < ROOM[k + 1]), `${d} m, class ${k}`); } else assert.equal(S.room[i], 0);
  assert.equal(seen.size, ROOM.length); assert.equal(ROOM.length, 8, 'three bits');
  const raw = gunzipSync(readFileSync(new URL(`../../site/v3/${STAND}`, import.meta.url))), C = readStand(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)); assert.equal(new Set(C.room).size, 8, 'the file was made before trees knew this: run trees_stand.mjs again');
});

/// The parts of a kind's model that hang together by their corners: a trunk, a bough, a lump of leaves. pts: x, height, z, height over the lump's middle, x and z in trunk widths.
function partsOf(kind, fine) {
  const { position: { array: P }, aLimb: { array: L }, aShade: { array: S } } = modelOf(THREE, kind, fine, true).attributes, n = P.length / 3, ids = new Map(), up = [], parts = new Map();
  const top = (i) => { while (up[i] !== i) i = up[i]; return i; }, own = Array.from({ length: n }, (_, i) => { const k = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2], L[i * 3 + 2], S[i * 2 + 1]].map((v) => v.toFixed(4)).join(); if (!ids.has(k)) { ids.set(k, up.length); up.push(up.length); } return ids.get(k); });
  for (let i = 0; i < n; i += 3) for (const j of [1, 2]) up[top(own[i + j])] = top(own[i]);
  for (let i = 0; i < n; i++) { const k = top(own[i]); if (!parts.has(k)) parts.set(k, []); parts.get(k).push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2], L[i * 3 + 2], L[i * 3], L[i * 3 + 1]]); }
  return [...parts.values()];
}
const high = new Function('yRel', 'hasM', 'measured', 'usual', 'clamp', 'smoothstep', `return ${CROWN_AT}`), clampTo = (v, a, b) => Math.min(b, Math.max(a, v)), step = (a, b, v) => { const t = clampTo((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/// How many parts of a tree neither reach the ground nor touch, by their boxes, a part that does. foot: where its crown was measured to start.
function hanging(parts, kind, h, r, foot) {
  const lift = KINDS[kind] === 'column' ? h : Math.min(1.92 * Math.sqrt(r * h), 1.3 * h), thick = .07 + .011 * h; // as in the shader
  const boxes = parts.map((pts) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const q of pts) [q[0] * r + q[4] * thick, high(q[1], 1, foot, FEET[kind], clampTo, step) * h + q[3] * lift, q[2] * r + q[5] * thick].forEach((v, k) => { b[k] = Math.min(b[k], v); b[k + 3] = Math.max(b[k + 3], v); }); return b; });
  const held = boxes.map((b) => b[1] <= 0), next = boxes.filter((_, i) => held[i]);
  while (next.length) { const a = next.pop(); boxes.forEach((b, i) => { if (!held[i] && [0, 1, 2].every((k) => a[k] <= b[k + 3] && b[k] <= a[k + 3])) { held[i] = true; next.push(b); } }); }
  return held.filter((v) => !v).length;
}
test('on every level, each crown and bough hangs on a trunk that reaches the ground', { skip }, async () => {
  const src = readFileSync(new URL('../../site/v3/game/render/trees.js', import.meta.url), 'utf8'); assert.match(src, /measured = aMorph\.x, usual = uFoot\[kind\], yLocal = \(\$\{CROWN_AT\}\) \* H \+ at\.z \* lift;/, 'the shader moves wood and leaves by this same line');
  const models = KINDS.map((_, k) => [partsOf(k, true), partsOf(k, false)]);
  for (const id of readdirSync(new URL('../../site/v3/game/tracks/', import.meta.url))) {
    const file = new URL(`../../site/v3/game/tracks/${id}/stand.bin`, import.meta.url); if (!existsSync(file)) continue;
    const raw = readFileSync(file), b = raw[0] === 0x1f ? gunzipSync(raw) : raw, S = readStand(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), seen = new Set();
    const { terrain } = await loadWorld({ base: '', dataDir: `game/tracks/${id}/`, buildings: null, read: async (p) => { const q = readFileSync(new URL(`../../site/v3/${p}`, import.meta.url)); return q.buffer.slice(q.byteOffset, q.byteOffset + q.length); } });
    for (let i = 0; i < S.n; i++) {
      const over = S.y[i] - .04 * S.h[i] - terrain.at(S.x[i], S.z[i]); assert.ok(!(over > .06), `${id}: a tree of ${S.h[i]} m at ${S.x[i]}, ${S.z[i]} has its foot ${over} m in the air: node tools/tracks/clear_road.mjs ${id} --seat`); // .04: FOOT
      const k = S.kind[i], foot = S.foot ? S.foot[i] / 255 : FEET[k], key = [k, Math.round(S.h[i]), S.r[i].toFixed(1), Math.round(foot * 32)].join(); if (seen.has(key)) continue; seen.add(key); // trees alike are looked at once
      for (const parts of models[k]) assert.equal(hanging(parts, k, S.h[i], S.r[i], foot), 0, `${id}: a ${KINDS[k]} of ${S.h[i]} m at ${S.x[i]}, ${S.z[i]} has parts in the air`);
    }
  }
});
test('the city keeps its own models: only the trunk of the slim round kind is longer in a level', { skip }, () => {
  KINDS.forEach((name, k) => { for (const fine of [true, false]) {
    const city = modelOf(THREE, k, fine).attributes, level = modelOf(THREE, k, fine, true).attributes, tops = new Set();
    for (const a of Object.keys(city)) { const p = city[a].array, q = level[a].array; assert.equal(p.length, q.length); p.forEach((v, i) => { if (v !== q[i]) { assert.ok(name === 'column' && (a === 'position' ? i % 3 === 1 : false) && city.aShade.array[Math.floor(i / 3) * 2 + 1] === 1, `${name} ${a}`); tops.add(`${v.toFixed(2)} ${q[i].toFixed(2)}`); } }); }
    assert.deepEqual([...tops], name === 'column' ? ['0.20 0.34'] : []);
  } });
});
